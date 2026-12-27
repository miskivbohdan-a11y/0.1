import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NewHistoryEntry } from '@shared/ipc';
import { defaultSettings, restoreSettings, settingsPatchSchema } from '@shared/settings';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/main/storage/database';
import { HistoryStore } from '../../src/main/storage/history-store';
import type { KeyVault } from '../../src/main/storage/key-vault';
import { SettingsStore } from '../../src/main/storage/settings-store';

const DAY = 86_400_000;
const all = { before: null, limit: 100 };

function entry(text: string): NewHistoryEntry {
  return {
    channel: 'speech',
    language: 'uk',
    targetLanguage: 'ukl',
    text,
    confidence: 0.9,
    edited: false,
  };
}

function vault(options: { available?: boolean; reset?: boolean } = {}): KeyVault {
  return {
    available: async () => options.available ?? true,
    wrap: async (secret) => Buffer.from(`wrapped:${secret}`),
    unwrap: async (wrapped) => {
      if (options.reset) throw new Error('credential store was reset');
      return wrapped.toString().slice('wrapped:'.length);
    },
  };
}

describe('settings', () => {
  it('keeps changes', () => {
    const database = openDatabase(':memory:');
    new SettingsStore(database).update({ theme: 'dark', textScale: 1.5 });
    expect(new SettingsStore(database).get()).toEqual({
      ...defaultSettings,
      theme: 'dark',
      textScale: 1.5,
    });
  });

  it('replaces only unreadable values with defaults', () => {
    expect(restoreSettings({ theme: 'neon', textScale: 1.3, old: 1 })).toEqual({
      ...defaultSettings,
      textScale: 1.3,
    });
    expect(restoreSettings(null)).toEqual(defaultSettings);
  });

  it('refuses unknown keys, so the page cannot store consent', () => {
    expect(settingsPatchSchema.safeParse({ consent: 'granted' }).success).toBe(false);
  });

  it('asks for camera and microphone separately', () => {
    const store = new SettingsStore(openDatabase(':memory:'));
    store.setConsent('microphone', 'granted');
    expect([store.consent('microphone'), store.consent('camera')]).toEqual(['granted', 'ask']);
  });

  it('starts with history switched off', () => {
    expect(defaultSettings.historyEnabled).toBe(false);
  });
});

describe('history', () => {
  let folder: string;
  let database: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'gestura-'));
    database = openDatabase(join(folder, 'test.db'));
  });
  afterEach(() => {
    if (database.isOpen) database.close();
    rmSync(folder, { recursive: true });
  });

  const rawFiles = () =>
    readdirSync(folder).map((name) => readFileSync(join(folder, name)).toString('latin1'));

  it('returns entries newest first, in pages', async () => {
    const history = new HistoryStore(database, vault());
    for (const text of ['one', 'two', 'three']) await history.add(entry(text));
    const first = await history.list({ before: null, limit: 2 });
    expect(first.map((e) => e.text)).toEqual(['three', 'two']);
    const next = await history.list({ before: first[1]?.id ?? null, limit: 2 });
    expect(next.map((e) => e.text)).toEqual(['one']);
  });

  it('writes no readable text to disk', async () => {
    const history = new HistoryStore(database, vault());
    await history.add(entry('PRIVATE-DIAGNOSIS'));
    for (const content of rawFiles()) {
      expect(content).not.toContain('PRIVATE-DIAGNOSIS');
    }
  });

  it('can be read again after a restart', async () => {
    await new HistoryStore(database, vault()).add(entry('hello'));
    expect(await new HistoryStore(database, vault()).list(all)).toMatchObject([{ text: 'hello' }]);
  });

  it('stores nothing when the key cannot be protected', async () => {
    const history = new HistoryStore(database, vault({ available: false }));
    expect(await history.add(entry('secret'))).toBe(false);
    expect(await history.encryptionAvailable()).toBe(false);
    expect(history.count()).toBe(0);
  });

  it('starts empty when the credential store was reset', async () => {
    await new HistoryStore(database, vault()).add(entry('lost'));
    const history = new HistoryStore(database, vault({ reset: true }));
    expect(await history.list(all)).toEqual([]);
    expect(await history.add(entry('new'))).toBe(true);
  });

  it('skips a damaged entry and shows the rest', async () => {
    const history = new HistoryStore(database, vault());
    await history.add(entry('good'));
    await history.add(entry('bad'));
    database.exec("UPDATE history SET payload = x'00' WHERE id = 2");
    expect((await history.list(all)).map((e) => e.text)).toEqual(['good']);
  });

  it('deletes single entries, old entries and everything', async () => {
    const history = new HistoryStore(database, vault());
    const now = 100 * DAY;
    await history.add(entry('old'), now - 31 * DAY);
    await history.add(entry('recent'), now - DAY);
    await history.add(entry('today'), now);
    history.prune(0, now);
    expect(history.count()).toBe(3);
    history.prune(30, now);
    expect((await history.list(all)).map((e) => e.text)).toEqual(['today', 'recent']);
    history.remove(3);
    expect(history.count()).toBe(1);
    history.clear();
    expect(history.count()).toBe(0);
  });
});

it('refuses data from a newer version instead of damaging it', () => {
  const folder = mkdtempSync(join(tmpdir(), 'gestura-'));
  const path = join(folder, 'test.db');
  const database = openDatabase(path);
  database.exec('PRAGMA user_version = 99');
  database.close();
  expect(() => openDatabase(path)).toThrow('newer version');
  rmSync(folder, { recursive: true });
});
