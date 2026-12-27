import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NewPerson, NewTake } from '@shared/recording';
import { type NewClip, type NewSource, newClipSchema, newSourceSchema } from '@shared/training';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/main/storage/database';
import type { KeyVault } from '../../src/main/storage/key-vault';
import { RecordingStore } from '../../src/main/storage/recording-store';
import { TrainingStore } from '../../src/main/storage/training-store';

const source: NewSource = {
  title: 'Урок 1: лікарня',
  creator: 'Приклад каналу',
  url: 'https://example.org/lesson',
  signLanguage: 'ukl',
  basis: 'permission',
  evidence: 'Лист від 3 березня',
  rightsChecked: true,
};
const clip = (sourceId: number | null, changes: Partial<NewClip> = {}): NewClip => ({
  sourceId,
  takeId: null,
  signLanguage: 'ukl',
  messageId: 'help',
  signer: 'L1',
  startMs: 100,
  endMs: 2100,
  hands: 0.9,
  face: 1,
  body: 1,
  ...changes,
});
const frames = Buffer.from('movement of a person');
const vault = (broken = false): KeyVault => ({
  available: async () => true,
  wrap: async (secret) => Buffer.from(`wrapped:${secret}`),
  unwrap: async (wrapped) => {
    if (broken) throw new Error('locked');
    return wrapped.toString().slice('wrapped:'.length);
  },
});

describe('training material', () => {
  let folder: string;
  let file: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'gestura-training-'));
    file = join(folder, 'test.db');
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('needs a reason why a video may be used', () => {
    const valid = (changes: object) => newSourceSchema.safeParse({ ...source, ...changes }).success;
    expect(valid({})).toBe(true);
    expect(valid({ evidence: ' ' })).toBe(false);
    expect(valid({ basis: 'cc-by', evidence: '' })).toBe(true);
    expect(valid({ basis: 'youtube' })).toBe(false);
    expect(valid({ rightsChecked: false })).toBe(false);
    expect(valid({ url: 'file:///etc/passwd' })).toBe(false);
  });

  it('accepts a clip from exactly one origin', () => {
    expect(newClipSchema.safeParse(clip(1)).success).toBe(true);
    expect(newClipSchema.safeParse(clip(null)).success).toBe(false);
    expect(newClipSchema.safeParse(clip(1, { takeId: randomUUID() })).success).toBe(false);
  });

  it('stores everything encrypted and reads it back', async () => {
    const database = openDatabase(file);
    const store = new TrainingStore(database, vault());
    const id = await store.addSource(source, 5);
    const message = await store.addMessage('ukl', { uk: 'Таємна фраза' });
    const clipId = await store.addClip(clip(id, { messageId: message }), frames);

    const state = await store.state();
    expect(state.storage).toBe('ready');
    expect(state.sources).toEqual([{ ...source, id, createdAt: 5 }]);
    expect(state.messages).toEqual([
      { id: message, signLanguage: 'ukl', texts: { uk: 'Таємна фраза' } },
    ]);
    expect(state.clips).toEqual([{ ...clip(id, { messageId: message }), id: clipId }]);
    expect(await store.readClip(clipId)).toEqual(frames);

    database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const raw = readFileSync(file);
    for (const secret of ['Урок 1', 'Таємна', 'movement of', 'Лист від']) {
      expect(raw.includes(Buffer.from(secret))).toBe(false);
    }
    database.close();
  });

  it('deletes clips together with their video or message', async () => {
    const store = new TrainingStore(openDatabase(file), vault());
    const [first, second] = [await store.addSource(source), await store.addSource(source)];
    const own = await store.addMessage('ukl', { uk: 'Слово' });
    await store.addClip(clip(first), frames);
    await store.addClip(clip(second, { messageId: own }), frames);
    const kept = await store.addClip(clip(second), frames);
    store.removeSource(first);
    await store.removeMessage(own);
    const state = await store.state();
    expect(state.clips.map((item) => item.id)).toEqual([kept]);
    expect(state.messages).toEqual([]);
    store.removeClip(kept);
    await expect(store.readClip(kept)).rejects.toThrow('no longer exists');
  });

  it('deletes clips when a filmed person withdraws', async () => {
    const database = openDatabase(file);
    const films = new RecordingStore(database, vault(), join(folder, 'films'));
    const training = new TrainingStore(database, vault());
    const person: NewPerson = {
      isAdult: true,
      consentSignedOn: '2026-12-27',
      mayTrain: true,
      mayShow: false,
      mayShare: false,
      hand: 'right',
      region: '',
      learned: 'childhood',
    };
    const take = (personId: number): NewTake => ({
      personId,
      signLanguage: 'ukl',
      listId: 'hospital-reception',
      itemId: 'help',
      kind: 'phrase',
      text: 'Допоможіть!',
      writtenLanguage: 'uk',
      durationMs: 2000,
      width: 1280,
      height: 720,
      fps: 30,
      hands: 1,
      face: 1,
      body: 1,
    });
    const film = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]);
    const [a, b] = [await films.addPerson(person), await films.addPerson(person)];
    const [filmA, filmB] = [await films.addTake(take(a), film), await films.addTake(take(b), film)];
    await training.addClip(clip(null, { takeId: filmA, signer: 'P001' }), frames);
    await training.addClip(clip(null, { takeId: filmB, signer: 'P002' }), frames);
    await films.removePerson(a);
    expect((await training.state()).clips.map((item) => item.takeId)).toEqual([filmB]);
    await films.removeTake(filmB);
    expect((await training.state()).clips).toEqual([]);
  });

  it('says that the key is locked instead of starting over', async () => {
    const database = openDatabase(file);
    await new TrainingStore(database, vault()).addSource(source);
    const locked = new TrainingStore(database, vault(true));
    expect((await locked.state()).storage).toBe('locked');
    await expect(locked.addSource(source)).rejects.toThrow('no protected storage');
  });
});
