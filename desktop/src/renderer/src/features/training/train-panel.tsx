import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Notice, Switch } from '@/components/ui';
import type { ModelCard, TrainingJob } from '@/lib/engine-types';
import { textIn } from '@/lib/languages';
import { useApp } from '@/state/app-state';
import type { SectionProps } from './material';
import { MIN_CLIPS, MIN_TESTED, readiness, signerKey } from './plan';

const percent = (share: number | null) => (share === null ? '–' : `${Math.round(share * 100)} %`);

export function TrainPanel({ words, language, signLanguage, messages, state }: SectionProps) {
  const { api, refresh, notify } = useApp();
  const [card, setCard] = useState<ModelCard | null>(null);
  const [job, setJob] = useState<TrainingJob | null>(null);
  const [loading, setLoading] = useState<{ done: number; all: number } | null>(null);
  const loadingStopped = useRef(false);

  const reload = useCallback(async () => {
    if (!api) return;
    setCard(await api.phraseModel(signLanguage));
    await refresh();
  }, [api, signLanguage, refresh]);
  useEffect(() => {
    let current = true;
    void api?.phraseModel(signLanguage).then((found) => current && setCard(found));
    // A training that was started earlier keeps running while people look at other pages.
    void api?.training().then((running) => {
      if (current && running?.sign_language === signLanguage && running.state === 'training') {
        setJob(running);
      }
    });
    return () => {
      current = false;
      loadingStopped.current = true;
    };
  }, [api, signLanguage]);

  const running = job?.state === 'training';
  useEffect(() => {
    if (!running || !api) return;
    const timer = setInterval(async () => {
      const next = await api.training().catch(() => null);
      setJob(next);
      if (next?.state === 'training') return;
      if (next?.state === 'done') await reload();
      else if (next?.error !== 'stopped') notify('problem', words.trainingFailed);
    }, 1000);
    return () => clearInterval(timer);
  }, [running, api, reload, notify, words]);

  const clips = state.clips.filter((clip) => clip.signLanguage === signLanguage);
  const plan = readiness(messages, state.clips, signLanguage);

  const train = async () => {
    if (!api) return;
    loadingStopped.current = false;
    setLoading({ done: 0, all: clips.length });
    try {
      const used = new Set(clips.map((clip) => clip.sourceId));
      const created = await api.createTraining({
        sign_language: signLanguage,
        messages: messages
          .filter((message) => message.clips > 0)
          .map(({ id, texts }) => ({ id, texts })),
        sources: state.sources
          .filter((source) => used.has(source.id))
          .map(({ title, creator, url, basis }) => ({ title, creator, url, basis })),
      });
      for (const [index, clip] of clips.entries()) {
        if (loadingStopped.current) {
          await api.cancelTraining(created.id);
          return;
        }
        const frames = await window.gestura.training.readClip(clip.id);
        await api.addTrainingClip(
          created.id,
          { signer: signerKey(clip), message: clip.messageId },
          new Uint8Array(frames),
        );
        setLoading({ done: index + 1, all: clips.length });
      }
      setJob(await api.startTraining(created.id));
    } catch (error) {
      notify('problem', error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(null);
    }
  };
  const stop = () => {
    loadingStopped.current = true;
    if (job && running) void api?.cancelTraining(job.id);
  };
  const enable = async (on: boolean) => {
    if (!api) return;
    try {
      setCard(await api.enablePhraseModel(signLanguage, on));
      await refresh();
    } catch (error) {
      notify('problem', error instanceof Error ? error.message : String(error));
    }
  };
  const remove = async () => {
    await api?.removePhraseModel(signLanguage);
    await reload();
  };

  const busy = loading !== null || running;
  return (
    <>
      <section className="section" aria-labelledby="have">
        <h2 id="have">{words.now}</h2>
        <p>{words.have(plan.ready.length, clips.length, plan.people)}</p>
        <ul className="warnings">
          {plan.tooFew.length > 0 && <li>{words.tooFew(plan.tooFew.length)}</li>}
          {!plan.canTrain && <li>{words.needMessages}</li>}
          {plan.canTrain && plan.people < 2 && <li>{words.needPeople}</li>}
          {plan.canTrain && plan.people >= 2 && !plan.canTest && (
            <li>{words.needMore(MIN_TESTED)}</li>
          )}
          {plan.canTrain && plan.outside === 0 && <li>{words.needOutside}</li>}
        </ul>
        {busy ? (
          <div className="row" role="status">
            <progress
              className="progress"
              aria-label={loading ? words.collecting : words.training}
              max={1}
              value={loading ? loading.done / Math.max(1, loading.all) : (job?.progress ?? 0)}
            />
            <span>{loading ? words.collecting : words.training}</span>
            <Button compact onClick={stop}>
              {words.stop}
            </Button>
          </div>
        ) : (
          <div>
            <Button tone="primary" disabled={!plan.canTrain || !api} onClick={() => void train()}>
              {card ? words.again : words.train}
            </Button>
          </div>
        )}
      </section>
      <section className="section" aria-labelledby="model">
        <h2 id="model">{words.model}</h2>
        {card ? (
          <Result
            card={card}
            words={words}
            language={language}
            changed={trainedClips(card, messages, plan.outside) !== clips.length}
            onEnable={enable}
            onRemove={remove}
          />
        ) : (
          <p className="muted">{words.noModel}</p>
        )}
      </section>
    </>
  );
}

/** All clips the training looked at, with those it left out because there were too few. */
const trainedClips = (card: ModelCard, messages: SectionProps['messages'], outside: number) =>
  card.report.clips +
  (outside < MIN_CLIPS ? outside : 0) +
  messages
    .filter((message) => card.report.left_out.includes(message.id))
    .reduce((sum, message) => sum + message.clips, 0);

function Result({
  card,
  words,
  language,
  changed,
  onEnable,
  onRemove,
}: Pick<SectionProps, 'words' | 'language'> & {
  card: ModelCard;
  changed: boolean;
  onEnable: (on: boolean) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const { report } = card;
  const date = new Date(card.created_at).toLocaleDateString(language, { dateStyle: 'medium' });
  const name = (id: string) =>
    textIn(card.messages.find((message) => message.id === id)?.texts ?? {}, language);
  return (
    <div className="card section">
      <p>{words.trainedOn(date, report.clips, report.signers)}</p>
      {changed && <p>{words.oldModel}</p>}
      {report.accuracy !== null && (
        <>
          <dl className="facts">
            <dt>{words.resultRight}</dt>
            <dd>{percent(report.accuracy)}</dd>
            {report.threshold !== null && (
              <>
                <dt>{words.resultAnswers}</dt>
                <dd>{percent(report.answered)}</dd>
                <dt>{words.resultPrecise}</dt>
                <dd>{percent(report.precision)}</dd>
                {report.false_alarms !== null && (
                  <>
                    <dt>{words.resultFalse}</dt>
                    <dd>{percent(report.false_alarms)}</dd>
                  </>
                )}
              </>
            )}
          </dl>
          <p className="small muted">{words.resultNote(report.tested)}</p>
        </>
      )}
      {report.threshold === null ? (
        <Notice title={words.notUsable}>
          <p>{report.tested < MIN_TESTED ? words.notTested : words.notReliable}</p>
        </Notice>
      ) : (
        <Switch
          label={words.usable}
          detail={words.usableDetail}
          checked={card.enabled}
          onChange={(on) => void onEnable(on)}
        />
      )}
      {!card.commercial_use && <p>{words.nonCommercial}</p>}
      <details>
        <summary>{words.weak}</summary>
        <ul className="plain">
          {report.labels.map((label) => (
            <li key={label.id}>
              {`${name(label.id)}: ${label.tested > 0 ? words.found(label.found, label.tested) : words.untested}`}
            </li>
          ))}
        </ul>
      </details>
      {card.sources.length > 0 && (
        <details>
          <summary>{words.credits}</summary>
          <ul className="plain">
            {card.sources.map((source) => (
              <li key={`${source.title}-${source.creator}`}>
                {`${source.title}, ${source.creator} (${words.bases[source.basis as keyof typeof words.bases]})${source.url ? `, ${source.url}` : ''}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div>
        <Button compact tone="danger" onClick={() => void onRemove()}>
          {words.deleteModel}
        </Button>
      </div>
    </div>
  );
}
