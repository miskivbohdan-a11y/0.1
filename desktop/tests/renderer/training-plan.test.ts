import type { Clip, TrainingState } from '@shared/training';
import { describe, expect, it } from 'vitest';
import {
  collectMessages,
  findMessage,
  readiness,
  signerKey,
  unpreparedTakes,
} from '@/features/training/plan';
import { trainingWords } from '@/features/training/words';
import type { RecordingList } from '@/lib/engine-types';
import { parseSubtitles } from '@/lib/subtitles';
import { COMPACT_FLOATS, compactFrames, FRAME_FLOATS } from '@/vision/landmarks';

const list = {
  items: [
    { id: 'help', kind: 'phrase', texts: { uk: 'Допоможіть!', de: 'Helfen Sie mir!' } },
    { id: 'pain', kind: 'phrase', texts: { uk: 'Мені боляче.', de: 'Ich habe Schmerzen.' } },
    { id: 'other', kind: 'other_signing', texts: { uk: 'Інше' } },
  ],
} as unknown as RecordingList;
const clip = (changes: Partial<Clip> = {}): Clip => ({
  id: crypto.randomUUID(),
  sourceId: 1,
  takeId: null,
  signLanguage: 'ukl',
  messageId: 'help',
  signer: 'L1',
  startMs: 0,
  endMs: 1000,
  hands: 1,
  face: 1,
  body: 1,
  ...changes,
});
const many = (count: number, changes: Partial<Clip>) =>
  Array.from({ length: count }, () => clip(changes));

describe('training plan', () => {
  it('counts clips and people for each message of one language', () => {
    const clips = [
      clip(),
      clip({ signer: 'l1' }),
      clip({ sourceId: null, takeId: 'x', signer: 'L1' }),
      clip({ signLanguage: 'gsg' }),
      clip({ messageId: null }),
    ];
    const messages = collectMessages([list], [], clips, 'ukl');
    expect(messages.map(({ id, clips, people }) => [id, clips, people])).toEqual([
      ['help', 3, 2],
      ['pain', 0, 0],
    ]);
    expect(signerKey(clip())).not.toBe(signerKey(clip({ takeId: 'x' })));
  });

  it('finds a meaning only by its whole text', () => {
    const own = [{ id: 'own-1', signLanguage: 'ukl', texts: { uk: 'Лікар' } }];
    const messages = collectMessages([list], own, [], 'ukl');
    expect(findMessage(messages, ' допоможіть ')?.id).toBe('help');
    expect(findMessage(messages, 'HELFEN SIE MIR')?.id).toBe('help');
    expect(findMessage(messages, 'лікар')?.id).toBe('own-1');
    expect(findMessage(messages, 'Допоможіть мені')).toBeUndefined();
    expect(findMessage(messages, '?!')).toBeUndefined();
  });

  it('says what is missing before training', () => {
    const check = (clips: Clip[]) =>
      readiness(collectMessages([list], [], clips, 'ukl'), clips, 'ukl');
    expect(check(many(9, {})).canTrain).toBe(false);
    const alone = [...many(12, {}), ...many(12, { messageId: 'pain' })];
    expect(check(alone)).toMatchObject({ canTrain: true, canTest: false, people: 1 });
    expect(check([...alone, clip({ signer: 'L2', messageId: null })])).toMatchObject({
      canTest: true,
      outside: 1,
    });
    expect(check([...many(5, {}), ...many(3, { messageId: 'pain' })]).tooFew).toHaveLength(1);
  });

  it('prepares each film once', () => {
    const takes = [
      { id: 'a', signLanguage: 'ukl' },
      { id: 'b', signLanguage: 'ukl' },
      { id: 'c', signLanguage: 'gsg' },
    ];
    const state = { clips: [clip({ sourceId: null, takeId: 'a' })] } as TrainingState;
    expect(unpreparedTakes(takes, state, 'ukl').map((take) => take.id)).toEqual(['b']);
  });

  it('has every text in all three languages', () => {
    const keys = (value: object): string[] =>
      Object.entries(value).flatMap(([key, inner]) =>
        typeof inner === 'object' ? keys(inner).map((k) => `${key}.${k}`) : [key],
      );
    expect(keys(trainingWords.uk)).toEqual(keys(trainingWords.en));
    expect(keys(trainingWords.de)).toEqual(keys(trainingWords.en));
  });
});

describe('subtitles', () => {
  it('reads SRT with a BOM, Windows line ends and several lines', () => {
    const srt =
      '\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Добрий</i>\r\nдень\r\n\r\n2\r\n01:00:00,000 --> 01:00:01,250\r\nДякую\r\n';
    expect(parseSubtitles(srt)).toEqual([
      { startMs: 1500, endMs: 3000, text: 'Добрий день' },
      { startMs: 3_600_000, endMs: 3_601_250, text: 'Дякую' },
    ]);
  });

  it('reads WebVTT and skips what has no text or time', () => {
    const vtt =
      'WEBVTT\n\nNOTE x\n\nintro\n00:01.000 --> 00:02.500 align:start\nHilfe\n\n00:03.000 --> 00:04.000\n\n00:06.000 --> 00:05.000\nfalsch\n';
    expect(parseSubtitles(vtt)).toEqual([{ startMs: 1000, endMs: 2500, text: 'Hilfe' }]);
    expect(parseSubtitles('just text')).toEqual([]);
  });
});

describe('stored frames', () => {
  it('leave out the face points and keep everything else', () => {
    const frame = Float32Array.from({ length: FRAME_FLOATS }, (_, index) => index);
    const [compact, second] = [compactFrames([frame]), compactFrames([frame, frame])];
    expect(compact).toHaveLength(COMPACT_FLOATS);
    expect([compact[0], compact[259], compact[260], compact[311]]).toEqual([0, 259, 1694, 1745]);
    expect(second.slice(COMPACT_FLOATS)).toEqual(compact);
  });
});
