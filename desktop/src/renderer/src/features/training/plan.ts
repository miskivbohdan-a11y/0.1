import type { Clip, MessageTexts, OwnMessage, TrainingState } from '@shared/training';
import type { RecordingList } from '@/lib/engine-types';

/** Same numbers as in engine/gestura/training/trainer.py. */
export const MIN_CLIPS = 4;
export const MIN_TESTED = 20;

export type Message = {
  id: string;
  texts: MessageTexts;
  own: boolean;
  clips: number;
  people: number;
};

/** Every meaning a clip can have: those from the lists and those people added. */
export function collectMessages(
  lists: RecordingList[],
  own: OwnMessage[],
  clips: Clip[],
  signLanguage: string,
): Message[] {
  const counts = new Map<string, { clips: number; people: Set<string> }>();
  for (const clip of clips) {
    if (clip.signLanguage !== signLanguage || !clip.messageId) continue;
    const entry = counts.get(clip.messageId) ?? { clips: 0, people: new Set() };
    entry.clips++;
    entry.people.add(signerKey(clip));
    counts.set(clip.messageId, entry);
  }
  const listed = new Map(
    lists
      .flatMap((list) => list.items)
      .filter((item) => item.kind === 'phrase')
      .map((item) => [item.id, { id: item.id, texts: item.texts, own: false }]),
  );
  const added = own
    .filter((message) => message.signLanguage === signLanguage)
    .map(({ id, texts }) => ({ id, texts, own: true }));
  return [...listed.values(), ...added].map((message) => ({
    ...message,
    clips: counts.get(message.id)?.clips ?? 0,
    people: counts.get(message.id)?.people.size ?? 0,
  }));
}

/**
 * The test must keep people apart, so the same person needs the same key in every clip. Codes from
 * Record phrases and codes typed for videos cannot collide.
 */
export const signerKey = (clip: Pick<Clip, 'takeId' | 'signer'>) =>
  `${clip.takeId ? 'film' : 'video'}:${clip.signer.toLowerCase()}`;

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Finds a meaning by its full text in any language. Never by similarity: near is not the same. */
export function findMessage(messages: Message[], text: string): Message | undefined {
  const wanted = plain(text);
  if (!wanted) return undefined;
  return messages.find((message) =>
    Object.values(message.texts).some((known) => plain(known) === wanted),
  );
}

export type Readiness = {
  /** Messages with enough clips. */
  ready: Message[];
  tooFew: Message[];
  people: number;
  outside: number;
  canTrain: boolean;
  canTest: boolean;
};

export function readiness(messages: Message[], clips: Clip[], signLanguage: string): Readiness {
  const own = clips.filter((clip) => clip.signLanguage === signLanguage);
  const ready = messages.filter((message) => message.clips >= MIN_CLIPS);
  const people = new Set(own.map(signerKey)).size;
  const usable = ready.reduce((sum, message) => sum + message.clips, 0);
  return {
    ready,
    tooFew: messages.filter((message) => message.clips > 0 && message.clips < MIN_CLIPS),
    people,
    outside: own.filter((clip) => clip.messageId === null).length,
    canTrain: ready.length >= 2,
    canTest: people >= 2 && usable >= MIN_TESTED,
  };
}

/** Takes from Record phrases that have not been measured yet. */
export function unpreparedTakes<T extends { id: string; signLanguage: string }>(
  takes: T[],
  { clips }: TrainingState,
  signLanguage: string,
) {
  const done = new Set(clips.map((clip) => clip.takeId));
  return takes.filter((take) => take.signLanguage === signLanguage && !done.has(take.id));
}
