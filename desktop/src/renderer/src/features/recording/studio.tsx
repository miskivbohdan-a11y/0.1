import type { NewTake, Person, Take } from '@shared/recording';
import { Check, Circle, Play, RotateCcw, SkipForward, Square, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DeviceLight } from '@/components/controls';
import { Button, Icon, Notice } from '@/components/ui';
import { CameraView, useTrackingOverlay } from '@/features/live/camera-view';
import type { RecordingItem, RecordingList } from '@/lib/engine-types';
import { textIn } from '@/lib/languages';
import { useStore } from '@/sessions/store';
import { type Footage, TakeRecorder } from '@/sessions/take-recorder';
import { useApp } from '@/state/app-state';
import { useCameraSession } from '@/state/use-sessions';
import type { TrackedFrame } from '@/vision/tracker';
import { countTakes, nextItem, progress, qualityWarnings, wantedTakes } from './plan';
import { cameraWords, type PageLanguage, pageWords } from './words';

const COUNTDOWN = 3;
const MAX_TAKE_MS = 15_000;

type Phase =
  | { name: 'ready' }
  | { name: 'countdown'; left: number }
  | { name: 'recording' }
  | { name: 'review'; take: NewTake; video: Blob; url: string }
  | { name: 'saving' };
type Film = { id: string; url: string };

export function Studio({
  list,
  person,
  takes,
  language,
  onChange,
}: {
  list: RecordingList;
  person: Person;
  takes: Take[];
  language: PageLanguage;
  onChange: () => Promise<void>;
}) {
  const { settings, notify } = useApp();
  const words = pageWords[language];
  const counts = useMemo(() => countTakes(takes, list, person.id), [takes, list, person.id]);
  const [item, setItem] = useState<RecordingItem>(
    () => nextItem(list, counts) ?? (list.items[0] as RecordingItem),
  );
  const [phase, setPhase] = useState<Phase>({ name: 'ready' });
  const [film, setFilm] = useState<Film | null>(null);

  const video = useRef<HTMLVideoElement>(null);
  const recorder = useRef<TakeRecorder | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const { canvas, draw } = useTrackingOverlay();
  const camera = useCameraSession({
    interpret: false,
    onUtterance: () => {},
    onFrame: (frame: TrackedFrame | null) => {
      draw(frame);
      if (frame) recorder.current?.track(frame);
    },
  });
  const cameraState = useStore(camera);
  const live = cameraState.status === 'running';

  const startCamera = () => {
    if (!video.current) return;
    void camera.start(video.current, {
      cameraId: settings.cameraId,
      signLanguage: list.sign_language,
      writtenLanguage: list.written_language,
      variant: null,
    });
  };

  const record = () => {
    setFilm(null);
    setPhase({ name: 'countdown', left: COUNTDOWN });
  };

  const stop = async () => {
    const running = recorder.current;
    recorder.current = null;
    if (!running) return;
    setPhase({ name: 'saving' });
    let footage: Footage;
    try {
      footage = await running.stop();
    } catch {
      setPhase({ name: 'ready' });
      notify('problem', words.interrupted);
      return;
    }
    const { video: blob, ...measured } = footage;
    const take: NewTake = {
      personId: person.id,
      signLanguage: list.sign_language,
      listId: list.id,
      itemId: item.id,
      kind: item.kind,
      text: item.texts[list.written_language] ?? '',
      writtenLanguage: list.written_language,
      ...measured,
    };
    setPhase({ name: 'review', take, video: blob, url: URL.createObjectURL(blob) });
  };

  const keep = async () => {
    if (phase.name !== 'review') return;
    const { take, video: blob } = phase;
    setPhase({ name: 'saving' });
    try {
      await window.gestura.recordings.addTake(take, new Uint8Array(await blob.arrayBuffer()));
    } catch {
      notify('problem', words.notSaved);
      setPhase({ name: 'ready' });
      return;
    }
    const after = new Map(counts).set(item.id, (counts.get(item.id) ?? 0) + 1);
    await onChange();
    const next = nextItem(list, after, item.id);
    if (next) setItem(next);
    setPhase({ name: 'ready' });
  };

  // Countdown, then the film itself with a limit.
  useEffect(() => {
    if (phase.name === 'countdown') {
      const timer = setTimeout(() => {
        if (phase.left > 1) setPhase({ name: 'countdown', left: phase.left - 1 });
        else if (video.current) {
          recorder.current = new TakeRecorder(video.current);
          setPhase({ name: 'recording' });
        }
      }, 1000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [phase]);
  const latest = useRef({ stop, keep, record, phase, live });
  latest.current = { stop, keep, record, phase, live };
  useEffect(() => {
    if (phase.name !== 'recording') return;
    const timer = setTimeout(() => void latest.current.stop(), MAX_TAKE_MS);
    return () => clearTimeout(timer);
  }, [phase.name]);

  // A camera that goes away ends the take. Half a phrase must not be kept by accident.
  useEffect(() => {
    if (live) return;
    recorder.current?.cancel();
    recorder.current = null;
    setPhase((current) =>
      current.name === 'countdown' || current.name === 'recording' ? { name: 'ready' } : current,
    );
  }, [live]);
  useEffect(() => () => recorder.current?.cancel(), []);

  const reviewUrl = phase.name === 'review' ? phase.url : null;
  useEffect(() => () => void (reviewUrl && URL.revokeObjectURL(reviewUrl)), [reviewUrl]);
  const filmUrl = film?.url ?? null;
  useEffect(() => () => void (filmUrl && URL.revokeObjectURL(filmUrl)), [filmUrl]);

  // One key is enough for the whole round, and the focus follows the main button.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'F8') return;
      event.preventDefault();
      const { phase, live, record, stop, keep } = latest.current;
      if (phase.name === 'ready' && live) record();
      else if (phase.name === 'recording') void stop();
      else if (phase.name === 'review') void keep();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the button changes
  useEffect(() => {
    if (live) main.current?.querySelector('button')?.focus();
  }, [phase.name, live]);

  const choose = (next: RecordingItem) => {
    setItem(next);
    setFilm(null);
  };
  const play = async (id: string) => {
    const bytes = await window.gestura.recordings.readTake(id);
    setFilm({ id, url: URL.createObjectURL(new Blob([bytes], { type: 'video/webm' })) });
  };
  const remove = async (id: string) => {
    setFilm(null);
    await window.gestura.recordings.removeTake(id);
    await onChange();
  };

  const idle = phase.name === 'ready';
  const { done, all } = progress(list, counts);
  const films = takes.filter(
    (take) =>
      take.personId === person.id &&
      take.listId === list.id &&
      take.signLanguage === list.sign_language &&
      take.itemId === item.id,
  );
  const warnings = phase.name === 'review' ? qualityWarnings(phase.take, words) : [];
  const shown = reviewUrl ?? filmUrl;
  const problem =
    cameraState.problem &&
    words.problem(cameraState.problem.title, cameraState.problem.detail, cameraState.problem.code);

  return (
    <>
      {problem && (
        <Notice tone="problem" title={problem.title}>
          <p>{problem.detail}</p>
        </Notice>
      )}
      <div className="workspace studio">
        <section className="pane sign" aria-label={words.signThis}>
          <div className="pane-head">
            <p className="small">{words.signThis}</p>
            <h2 className="big-text" aria-live="polite">
              {textIn(item.texts, language)}
            </h2>
            {item.hint && <p>{textIn(item.hint, language)}</p>}
          </div>
          <div className="pane-body">
            <CameraView
              state={cameraState}
              video={video}
              canvas={canvas}
              words={cameraWords[language]}
            >
              {phase.name === 'countdown' && (
                <div className="countdown" role="status">
                  <span>{words.getReady}</span>
                  <strong>{phase.left}</strong>
                </div>
              )}
              {phase.name === 'recording' && (
                <div className="filming" role="status">
                  <span className="live-light" aria-hidden />
                  {words.recording}
                </div>
              )}
              {shown && (
                <video key={shown} className="film" src={shown} autoPlay loop muted playsInline />
              )}
            </CameraView>
            {phase.name === 'review' && (
              <div role="status">
                <p>
                  <strong>{words.review}</strong>
                </p>
                {warnings.length > 0 && (
                  <ul className="warnings">
                    {warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {idle && films.length > 0 && (
              <div className="section">
                <h3>{words.filmsOf(person.code)}</h3>
                <ul className="row">
                  {films.map((take, index) => (
                    <li key={take.id} className="row film-item">
                      <Button
                        compact
                        icon={Play}
                        aria-label={words.play(index + 1)}
                        aria-pressed={film?.id === take.id}
                        onClick={() => void play(take.id)}
                      >
                        {index + 1}
                      </Button>
                      <Button
                        compact
                        icon={Trash2}
                        aria-label={words.remove(index + 1)}
                        onClick={() => void remove(take.id)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        <section className="pane" aria-label={words.phrases}>
          <div className="pane-head">
            <h2>{textIn(list.title, language)}</h2>
            <p>{done === all ? words.complete(person.code) : words.progress(done, all)}</p>
            <progress className="progress" value={done} max={all} aria-label={words.phrases} />
          </div>
          <PhraseList
            list={list}
            language={language}
            counts={counts}
            chosen={item.id}
            disabled={!idle}
            onChoose={choose}
          />
        </section>
      </div>

      <div className="controls">
        <div className="controls-main" ref={main}>
          {!live && idle && (
            <Button
              tone="primary"
              disabled={cameraState.status === 'starting'}
              onClick={startCamera}
            >
              {cameraState.status === 'starting' ? cameraWords[language].starting : words.cameraOn}
            </Button>
          )}
          {live && idle && (
            <>
              <Button key="record" tone="primary" icon={Circle} onClick={record}>
                {words.record}
              </Button>
              <Button
                icon={SkipForward}
                onClick={() => choose(nextItem(list, counts, item.id) ?? item)}
              >
                {words.skip}
              </Button>
              <Button onClick={() => camera.stop()}>{words.cameraOff}</Button>
            </>
          )}
          {phase.name === 'countdown' && (
            <Button key="cancel" onClick={() => setPhase({ name: 'ready' })}>
              {words.cancel}
            </Button>
          )}
          {phase.name === 'recording' && (
            <Button key="stop" tone="primary" icon={Square} onClick={() => void stop()}>
              {words.stop}
            </Button>
          )}
          {phase.name === 'review' && (
            <>
              <Button key="keep" tone="primary" icon={Check} onClick={() => void keep()}>
                {words.keep}
              </Button>
              <Button icon={RotateCcw} onClick={live ? record : () => setPhase({ name: 'ready' })}>
                {words.again}
              </Button>
            </>
          )}
        </div>
        <DeviceLight
          on={live}
          label={live ? cameraWords[language].on : cameraWords[language].off}
        />
      </div>
    </>
  );
}

function PhraseList({
  list,
  language,
  counts,
  chosen,
  disabled,
  onChoose,
}: {
  list: RecordingList;
  language: PageLanguage;
  counts: ReadonlyMap<string, number>;
  chosen: string;
  disabled: boolean;
  onChoose: (item: RecordingItem) => void;
}) {
  const current = useRef<HTMLButtonElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the chosen phrase
  useEffect(() => void current.current?.scrollIntoView({ block: 'nearest' }), [chosen]);
  const groups = [...new Set(list.items.map((item) => item.group))];
  return (
    <div className="pane-body phrase-list">
      {groups.map((group) => (
        <div key={group} className="section">
          <h3>{textIn(list.groups[group] ?? {}, language)}</h3>
          <ul>
            {list.items
              .filter((item) => item.group === group)
              .map((item) => {
                const count = counts.get(item.id) ?? 0;
                const wanted = wantedTakes(list, item);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      ref={item.id === chosen ? current : undefined}
                      className="phrase"
                      aria-current={item.id === chosen ? 'true' : undefined}
                      disabled={disabled}
                      onClick={() => onChoose(item)}
                    >
                      <span>{textIn(item.texts, language)}</span>
                      <span className="small count">
                        {count >= wanted && <Icon of={Check} />}
                        {`${count}/${wanted}`}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}
