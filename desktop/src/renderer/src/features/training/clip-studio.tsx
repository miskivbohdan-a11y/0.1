import type { Source } from '@shared/training';
import { ArrowLeft, Play, Plus, Trash2 } from 'lucide-react';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { Button, Icon, Notice, Switch } from '@/components/ui';
import { textIn } from '@/lib/languages';
import { type Cue, parseSubtitles } from '@/lib/subtitles';
import { useApp } from '@/state/app-state';
import { ClipTracker } from '@/vision/clip-tracker';
import type { SectionProps } from './material';
import { findMessage } from './plan';

const MIN_MS = 300;
const MAX_MS = 15_000;
type Range = { startMs: number; endMs: number };

const clock = (ms: number) => {
  const seconds = ms / 1000;
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
};

/** Cuts a video into clips. Only the measured movement of each clip is kept. */
export function ClipStudio({
  words,
  language,
  signLanguage,
  messages,
  state,
  onChange,
  source,
  onClose,
}: SectionProps & { source: Source; onClose: () => void }) {
  const { notify } = useApp();
  const [file, setFile] = useState<{ blob: File; url: string } | null>(null);
  const [unplayable, setUnplayable] = useState(false);
  const [cues, setCues] = useState<Cue[]>([]);
  const [start, setStart] = useState<number | null>(null);
  const [end, setEnd] = useState<number | null>(null);
  const [meaning, setMeaning] = useState('');
  const [outside, setOutside] = useState(false);
  const [signer, setSigner] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const video = useRef<HTMLVideoElement>(null);
  const tracker = useRef<ClipTracker | null>(null);
  const stopped = useRef(false);
  const url = file?.url ?? null;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  useEffect(
    () => () => {
      stopped.current = true;
      tracker.current?.close();
    },
    [],
  );

  const chooseVideo = (event: ChangeEvent<HTMLInputElement>) => {
    const blob = event.target.files?.[0];
    if (!blob) return;
    tracker.current?.close();
    tracker.current = null;
    setUnplayable(false);
    setStart(null);
    setEnd(null);
    setFile({ blob, url: URL.createObjectURL(blob) });
  };
  const chooseSubtitles = async (event: ChangeEvent<HTMLInputElement>) => {
    const found = parseSubtitles((await event.target.files?.[0]?.text()) ?? '');
    setCues(found);
    setProblem(found.length === 0 ? words.noCues : null);
  };

  const range: Range | null =
    start !== null && end !== null && end - start >= MIN_MS && end - start <= MAX_MS
      ? { startMs: start, endMs: end }
      : null;
  const now = () => Math.round((video.current?.currentTime ?? 0) * 1000);
  const replay = (part: Range) => {
    const player = video.current;
    if (!player) return;
    player.currentTime = part.startMs / 1000;
    const watch = () => {
      if (player.currentTime * 1000 < part.endMs) return;
      player.pause();
      player.removeEventListener('timeupdate', watch);
    };
    player.addEventListener('timeupdate', watch);
    void player.play();
  };
  const use = (cue: Cue) => {
    setStart(cue.startMs);
    setEnd(cue.endMs);
    setMeaning(cue.text);
    setOutside(false);
    replay(cue);
  };

  /** Measures one part and stores it. False when the hands were out of view. */
  const store = async (part: Range, messageId: string | null): Promise<boolean> => {
    if (!file) return false;
    if (!tracker.current) {
      const opened = await ClipTracker.open();
      await opened.load(file.blob);
      tracker.current = opened;
    }
    const clip = await tracker.current.measure(part.startMs, part.endMs);
    if (clip.count < 5 || (messageId !== null && clip.hands < 0.3)) return false;
    await window.gestura.training.addClip(
      {
        sourceId: source.id,
        takeId: null,
        signLanguage,
        messageId,
        signer,
        ...part,
        hands: clip.hands,
        face: clip.face,
        body: clip.body,
      },
      new Uint8Array(clip.frames.buffer),
    );
    return true;
  };
  /** The id of a meaning. New ones are remembered in the language of this page. */
  const messageFor = async (text: string, added: Map<string, string>) => {
    const key = text.trim().toLowerCase();
    const known = findMessage(messages, text)?.id ?? added.get(key);
    if (known) return known;
    const id = await window.gestura.training.addMessage(signLanguage, {
      [language]: text.trim().slice(0, 300),
    });
    added.set(key, id);
    return id;
  };

  const addOne = async () => {
    if (!range) return setProblem(words.range);
    if (!outside && !meaning.trim()) return setProblem(words.needMeaning);
    if (!signer.trim()) return setProblem(words.needSigner);
    setProblem(null);
    setBusy(words.measuring);
    video.current?.pause();
    try {
      const id = outside ? null : await messageFor(meaning, new Map());
      if (await store(range, id)) {
        notify('success', words.clipSaved);
        setStart(null);
        setEnd(null);
        setMeaning('');
      } else setProblem(words.noHands);
    } catch {
      setProblem(words.clipFailed);
    } finally {
      setBusy(null);
      await onChange();
    }
  };
  const addAll = async () => {
    if (!signer.trim()) return setProblem(words.needSigner);
    setProblem(null);
    stopped.current = false;
    video.current?.pause();
    const added = new Map<string, string>();
    let saved = 0;
    let skipped = 0;
    for (const [index, cue] of cues.entries()) {
      if (stopped.current) break;
      setBusy(words.preparing(index + 1, cues.length));
      const length = cue.endMs - cue.startMs;
      try {
        const fits = length >= MIN_MS && length <= MAX_MS;
        const part = { startMs: cue.startMs, endMs: cue.endMs };
        if (fits && (await store(part, await messageFor(cue.text, added)))) saved++;
        else skipped++;
      } catch {
        skipped++;
      }
    }
    setBusy(null);
    await onChange();
    notify(saved > 0 ? 'success' : 'problem', words.addedAll(saved, skipped));
  };
  const remove = async (id: string) => {
    await window.gestura.training.removeClip(id);
    await onChange();
  };

  const clips = state.clips.filter((clip) => clip.sourceId === source.id);
  const signers = [...new Set(state.clips.filter((c) => c.sourceId).map((clip) => clip.signer))];
  const nameOf = (id: string | null) => {
    const message = messages.find((m) => m.id === id);
    return message ? textIn(message.texts, language) : words.outside;
  };

  return (
    <section className="section clip-studio" aria-labelledby="source">
      <div>
        <Button compact icon={ArrowLeft} disabled={busy !== null} onClick={onClose}>
          {words.back}
        </Button>
      </div>
      <h2 id="source">{source.title}</h2>
      <div className="files">
        <div className="field">
          <label htmlFor="video-file">{words.chooseFile}</label>
          <input
            id="video-file"
            type="file"
            accept="video/mp4,video/webm,.mp4,.webm,.m4v"
            className="input"
            disabled={busy !== null}
            aria-describedby="video-hint"
            onChange={chooseVideo}
          />
          <p id="video-hint" className="small muted">
            {words.chooseFileHint}
          </p>
        </div>
        <div className="field">
          <label htmlFor="subtitle-file">{words.subtitles}</label>
          <input
            id="subtitle-file"
            type="file"
            accept=".srt,.vtt"
            className="input"
            disabled={busy !== null}
            aria-describedby="subtitle-hint"
            onChange={(event) => void chooseSubtitles(event)}
          />
          <p id="subtitle-hint" className="small muted">
            {words.subtitlesHint}
          </p>
        </div>
      </div>
      {unplayable && <Notice tone="problem" title={words.badVideo} />}
      {file && !unplayable && (
        <div className="cutting">
          <div className="section">
            <video
              ref={video}
              src={file.url}
              controls
              muted
              playsInline
              aria-label={source.title}
              onError={() => setUnplayable(true)}
            />
            <div className="row">
              <Button onClick={() => setStart(now())}>{words.markStart}</Button>
              <Button onClick={() => setEnd(now())}>{words.markEnd}</Button>
              <Button icon={Play} disabled={!range} onClick={() => range && replay(range)}>
                {words.replay}
              </Button>
            </div>
            <p>
              {`${words.start}: ${start === null ? '–' : clock(start)} · ${words.end}: ${end === null ? '–' : clock(end)}`}
            </p>
          </div>
          <div className="section">
            <div className="field">
              <label htmlFor="meaning">{words.meaning}</label>
              <input
                id="meaning"
                className="input"
                list="known-messages"
                maxLength={300}
                value={meaning}
                disabled={outside}
                aria-describedby="meaning-hint"
                onChange={(event) => setMeaning(event.target.value)}
              />
              <datalist id="known-messages">
                {messages.map((message) => (
                  <option key={message.id} value={textIn(message.texts, language)} />
                ))}
              </datalist>
              <p id="meaning-hint" className="small muted">
                {words.meaningHint}
              </p>
            </div>
            <Switch label={words.outside} checked={outside} onChange={setOutside} />
            <div className="field">
              <label htmlFor="signer">{words.signer}</label>
              <input
                id="signer"
                className="input"
                list="known-signers"
                maxLength={40}
                value={signer}
                aria-describedby="signer-hint"
                onChange={(event) => setSigner(event.target.value)}
              />
              <datalist id="known-signers">
                {signers.map((code) => (
                  <option key={code} value={code} />
                ))}
              </datalist>
              <p id="signer-hint" className="small muted">
                {words.signerHint}
              </p>
            </div>
            <div className="row">
              <Button
                tone="primary"
                icon={Plus}
                disabled={busy !== null}
                onClick={() => void addOne()}
              >
                {words.addClip}
              </Button>
              {busy && <span role="status">{busy}</span>}
            </div>
          </div>
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      {file && cues.length > 0 && (
        <div className="section">
          <h3>{words.cues}</h3>
          <div className="row">
            <Button disabled={busy !== null} onClick={() => void addAll()}>
              {words.addAll(cues.length)}
            </Button>
            <span className="small muted">{words.addAllHint}</span>
          </div>
          <ul className="list cues">
            {cues.map((cue) => (
              <li key={`${cue.startMs}-${cue.text}`}>
                <button
                  type="button"
                  className="phrase"
                  disabled={busy !== null}
                  onClick={() => use(cue)}
                >
                  <span>{cue.text}</span>
                  <span className="small count">
                    {clock(cue.startMs)}
                    <Icon of={Play} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {clips.length > 0 && (
        <div className="section">
          <h3>{words.clipsHere}</h3>
          <ul className="list cues">
            {clips.map((clip) => (
              <li key={clip.id} className="source">
                <div>
                  <p>{nameOf(clip.messageId)}</p>
                  <p className="small muted">{`${clock(clip.startMs)}–${clock(clip.endMs)} · ${clip.signer}`}</p>
                </div>
                <Button
                  compact
                  icon={Trash2}
                  disabled={busy !== null}
                  aria-label={words.deleteClip(nameOf(clip.messageId))}
                  onClick={() => void remove(clip.id)}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
