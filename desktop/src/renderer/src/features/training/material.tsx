import type { Person, Take } from '@shared/recording';
import type { NewSource, Source, TrainingState } from '@shared/training';
import { Mail, Plus, Scissors, Square, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Empty, Notice } from '@/components/ui';
import type { PageLanguage } from '@/features/recording/words';
import { useApp } from '@/state/app-state';
import { ClipTracker } from '@/vision/clip-tracker';
import { ClipStudio } from './clip-studio';
import { type Message, unpreparedTakes } from './plan';
import { SourceForm } from './source-form';
import { letters, type Words } from './words';

export type SectionProps = {
  words: Words;
  language: PageLanguage;
  signLanguage: string;
  messages: Message[];
  state: TrainingState;
  onChange: () => Promise<void>;
};

export function Material(props: SectionProps & { takes: Take[]; people: Person[] }) {
  const { words, language, signLanguage, state, onChange } = props;
  const [open, setOpen] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'source' | 'letter' | null>(null);
  const [removing, setRemoving] = useState<Source | null>(null);

  const sources = state.sources.filter((source) => source.signLanguage === signLanguage);
  const opened = sources.find((source) => source.id === open);
  if (opened) return <ClipStudio {...props} source={opened} onClose={() => setOpen(null)} />;

  const add = async (source: NewSource) => {
    const id = await window.gestura.training.addSource(source);
    await onChange();
    setDialog(null);
    setOpen(id);
  };
  const remove = async (source: Source) => {
    await window.gestura.training.removeSource(source.id);
    setRemoving(null);
    await onChange();
  };

  return (
    <>
      <Films {...props} />
      <section className="section" aria-labelledby="videos">
        <div className="section-head">
          <h2 id="videos">{words.videosTitle}</h2>
          <div className="row">
            <Button icon={Mail} onClick={() => setDialog('letter')}>
              {words.letter}
            </Button>
            <Button tone="primary" icon={Plus} onClick={() => setDialog('source')}>
              {words.addVideo}
            </Button>
          </div>
        </div>
        <Notice title={words.rulesTitle}>
          <p>{words.rules}</p>
        </Notice>
        {sources.length === 0 ? (
          <Empty title={words.noVideos}>
            <p>{words.noVideosText}</p>
          </Empty>
        ) : (
          <ul className="list">
            {sources.map((source) => (
              <li key={source.id} className="source">
                <div>
                  <h3>{source.title}</h3>
                  <p className="small muted">
                    {`${source.creator} · ${words.bases[source.basis]} · ${words.clips(
                      state.clips.filter((clip) => clip.sourceId === source.id).length,
                    )}`}
                  </p>
                </div>
                <div className="row">
                  <Button icon={Scissors} onClick={() => setOpen(source.id)}>
                    {words.cut}
                  </Button>
                  <Button
                    icon={Trash2}
                    aria-label={`${words.delete}: ${source.title}`}
                    onClick={() => setRemoving(source)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {dialog === 'source' && (
        <SourceForm
          words={words}
          signLanguage={signLanguage}
          onSave={add}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'letter' && (
        <Dialog title={words.letter} onClose={() => setDialog(null)}>
          <div className="section">
            <p>{words.letterHint}</p>
            <textarea
              className="input letter"
              aria-label={words.letter}
              readOnly
              rows={16}
              value={letters[language]}
              onFocus={(event) => event.target.select()}
            />
            <div className="row">
              <Button onClick={() => setDialog(null)}>{words.close}</Button>
            </div>
          </div>
        </Dialog>
      )}
      {removing && (
        <Dialog title={words.deleteSourceTitle(removing.title)} onClose={() => setRemoving(null)}>
          <div className="section">
            <p>{words.deleteText}</p>
            <div className="row">
              <Button tone="danger" onClick={() => void remove(removing)}>
                {words.delete}
              </Button>
              <Button onClick={() => setRemoving(null)}>{words.cancel}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Films({
  words,
  signLanguage,
  state,
  onChange,
  takes,
  people,
}: SectionProps & { takes: Take[]; people: Person[] }) {
  const { notify } = useApp();
  const [progress, setProgress] = useState<{ done: number; all: number } | null>(null);
  const stopped = useRef(false);
  useEffect(
    () => () => {
      stopped.current = true;
    },
    [],
  );
  const own = takes.filter((take) => take.signLanguage === signLanguage);
  const waiting = unpreparedTakes(own, state, signLanguage);

  const prepare = async () => {
    stopped.current = false;
    let failed = 0;
    setProgress({ done: 0, all: waiting.length });
    let tracker: ClipTracker | null = null;
    try {
      tracker = await ClipTracker.open();
      for (const [index, take] of waiting.entries()) {
        if (stopped.current) break;
        try {
          const bytes = await window.gestura.recordings.readTake(take.id);
          await tracker.load(new Blob([bytes], { type: 'video/webm' }));
          const clip = await tracker.measure(0, null);
          const code = people.find((person) => person.id === take.personId)?.code;
          if (!code || clip.count < 5) throw new Error('unusable');
          await window.gestura.training.addClip(
            {
              sourceId: null,
              takeId: take.id,
              signLanguage,
              messageId: take.kind === 'phrase' ? take.itemId : null,
              signer: code,
              startMs: 0,
              endMs: Math.round(clip.durationMs),
              hands: clip.hands,
              face: clip.face,
              body: clip.body,
            },
            new Uint8Array(clip.frames.buffer),
          );
        } catch {
          failed++;
        }
        setProgress({ done: index + 1, all: waiting.length });
      }
    } catch {
      failed = waiting.length;
    } finally {
      tracker?.close();
      setProgress(null);
      await onChange();
      if (failed > 0) notify('problem', words.failedFilms(failed));
    }
  };

  return (
    <section className="section" aria-labelledby="films">
      <h2 id="films">{words.filmsTitle}</h2>
      {own.length === 0 ? (
        <p className="muted">{words.noFilms}</p>
      ) : (
        <p>{words.films(own.length - waiting.length, own.length)}</p>
      )}
      {progress ? (
        <div className="row" role="status">
          <progress
            className="progress"
            max={progress.all}
            value={progress.done}
            aria-label={words.preparing(progress.done, progress.all)}
          />
          <span>{words.preparing(progress.done, progress.all)}</span>
          <Button
            compact
            icon={Square}
            onClick={() => {
              stopped.current = true;
            }}
          >
            {words.stop}
          </Button>
        </div>
      ) : (
        waiting.length > 0 && (
          <div>
            <Button tone="primary" onClick={() => void prepare()}>
              {words.prepare(waiting.length)}
            </Button>
          </div>
        )
      )}
    </section>
  );
}
