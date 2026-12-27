import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type NewPerson, type NewTake, newPersonSchema } from '@shared/recording';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/main/storage/database';
import type { KeyVault } from '../../src/main/storage/key-vault';
import { toCsv } from '../../src/main/storage/recording-export';
import { RecordingStore } from '../../src/main/storage/recording-store';

const person: NewPerson = {
  isAdult: true,
  consentSignedOn: '2026-12-27',
  mayTrain: true,
  mayShow: false,
  mayShare: false,
  hand: 'left',
  region: 'Полтава',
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
  hands: 0.9,
  face: 1,
  body: 1,
});
const film = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.from('readable picture data'),
]);
const vault = (options: { available?: boolean; broken?: boolean } = {}): KeyVault => ({
  available: async () => options.available ?? true,
  wrap: async (secret) => Buffer.from(`wrapped:${secret}`),
  unwrap: async (wrapped) => {
    if (options.broken) throw new Error('locked');
    return wrapped.toString().slice('wrapped:'.length);
  },
});

describe('recordings', () => {
  let folder: string;
  let films: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'gestura-recordings-'));
    films = join(folder, 'recordings');
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('needs age, a signed form and permission to train', () => {
    for (const missing of ['isAdult', 'mayTrain'] as const) {
      expect(newPersonSchema.safeParse({ ...person, [missing]: false }).success).toBe(false);
    }
    expect(newPersonSchema.safeParse({ ...person, consentSignedOn: '' }).success).toBe(false);
    expect(newPersonSchema.safeParse({ ...person, name: 'Somebody' }).success).toBe(false);
  });

  it('stores films and details encrypted and reads them back', async () => {
    const database = openDatabase(join(folder, 'test.db'));
    const store = new RecordingStore(database, vault(), films);
    const id = await store.addPerson(person);
    const takeId = await store.addTake(take(id), film);
    expect(await store.readTake(takeId)).toEqual(film);
    const state = await store.state();
    expect(state.people[0]).toMatchObject({ code: 'P001', region: 'Полтава', exported: false });
    expect(state.takes[0]).toMatchObject({ id: takeId, itemId: 'help' });

    database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    expect(readFileSync(join(films, `${takeId}.sealed`)).includes('readable')).toBe(false);
    expect(readFileSync(join(folder, 'test.db')).includes('Полтава')).toBe(false);
    database.close();
  });

  it('refuses films of people without consent and files that are no film', async () => {
    const store = new RecordingStore(openDatabase(':memory:'), vault(), films);
    await expect(store.addTake(take(1), film)).rejects.toThrow('nobody');
    const id = await store.addPerson(person);
    await expect(store.addTake(take(id), Buffer.from('MZ program'))).rejects.toThrow('WebM');
    await store.removePerson(id);
    await expect(store.addTake(take(id), film)).rejects.toThrow('nobody');
  });

  it('deletes every film on withdrawal and never gives the code to someone else', async () => {
    const store = new RecordingStore(openDatabase(':memory:'), vault(), films);
    const first = await store.addPerson(person);
    await store.addTake(take(first), film);
    await store.addTake(take(first), film);
    const second = await store.addPerson(person);
    const other = await store.addTake(take(second), film);
    await store.removePerson(first);
    expect(readdirSync(films)).toEqual([`${other}.sealed`]);
    expect((await store.state()).people.map((p) => p.code)).toEqual(['P002']);
    await store.removePerson(second);
    expect(await store.addPerson(person)).toBe(3);
  });

  it('stores nothing without a key store', async () => {
    const store = new RecordingStore(openDatabase(':memory:'), vault({ available: false }), films);
    expect((await store.state()).storage).toBe('unavailable');
    await expect(store.addPerson(person)).rejects.toThrow('protected');
  });

  it('keeps recordings when their key cannot be read', async () => {
    const database = openDatabase(':memory:');
    const store = new RecordingStore(database, vault(), films);
    const takeId = await store.addTake(take(await store.addPerson(person)), film);
    const locked = new RecordingStore(database, vault({ broken: true }), films);
    expect(await locked.state()).toEqual({ storage: 'locked', people: [], takes: [] });
    expect(await new RecordingStore(database, vault(), films).readTake(takeId)).toEqual(film);
  });

  it('exports readable films with permissions and the codes of people who withdrew', async () => {
    const store = new RecordingStore(openDatabase(':memory:'), vault(), films);
    const gone = await store.addPerson(person);
    await store.removePerson(gone);
    const id = await store.addPerson(person);
    await store.addTake(take(id), film);
    const now = new Date('2026-12-27T10:00:00Z');
    const result = await store.export(folder, now);
    expect(result).toEqual({ folder: join(folder, 'gestura-recordings-2026-12-27'), takes: 1 });
    const [name] = readdirSync(join(result.folder, 'videos', 'P002'));
    expect(name).toMatch(/^help_[0-9a-f]{8}\.webm$/);
    expect(readFileSync(join(result.folder, 'videos', 'P002', String(name)))).toEqual(film);
    const read = (file: string) => readFileSync(join(result.folder, file), 'utf8');
    expect(read('takes.csv')).toContain('Допоможіть!');
    expect(read('people.csv')).toContain('P002,2026-12-27,true,false,false,left,Полтава');
    expect(read('withdrawn.csv')).toContain('P001,');
    expect((await store.state()).people[0]?.exported).toBe(true);
    expect((await store.export(folder, now)).folder).toMatch(/-2$/); // never overwrites
  });

  it('writes CSV that cannot run as a formula', () => {
    expect(toCsv([{ a: '=1+1', b: 'x, "y"' }])).toBe('\uFEFFa,b\r\n\'=1+1,"x, ""y"""\r\n');
  });
});
