import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  type HistoryEntry,
  type HistoryQuery,
  historyEntrySchema,
  type NewHistoryEntry,
} from '@shared/ipc';
import type { KeyVault } from './key-vault';
import { SecretKey } from './secret-key';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Translation history. Texts are encrypted with AES-256-GCM. The key is itself encrypted by the
 * operating system. If that is not possible, nothing is written.
 */
export class HistoryStore {
  readonly #db: DatabaseSync;
  readonly #key: SecretKey;

  constructor(database: DatabaseSync, vault: KeyVault) {
    this.#db = database;
    this.#key = new SecretKey(database, vault, 'history-key', () => {
      this.clear(); // The old entries can never be read again.
      return true;
    });
  }

  async encryptionAvailable(): Promise<boolean> {
    return (await this.#key.get()) !== null;
  }

  count(): number {
    return Number(this.#db.prepare('SELECT count(*) AS n FROM history').get()?.n ?? 0);
  }

  async add(entry: NewHistoryEntry, now = Date.now()): Promise<boolean> {
    const key = await this.#key.get();
    if (!key) return false;
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    const payload = Buffer.concat([cipher.update(JSON.stringify(entry), 'utf8'), cipher.final()]);
    this.#db
      .prepare('INSERT INTO history (created_at, nonce, tag, payload) VALUES (?, ?, ?, ?)')
      .run(now, nonce, cipher.getAuthTag(), payload);
    return true;
  }

  async list({ before, limit }: HistoryQuery): Promise<HistoryEntry[]> {
    const key = await this.#key.get();
    if (!key) return [];
    const rows = this.#db
      .prepare('SELECT * FROM history WHERE id < ? ORDER BY id DESC LIMIT ?')
      .all(before ?? Number.MAX_SAFE_INTEGER, limit);
    return rows.flatMap((row) => {
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, row.nonce as Uint8Array);
        decipher.setAuthTag(row.tag as Uint8Array);
        const json = Buffer.concat([decipher.update(row.payload as Uint8Array), decipher.final()]);
        const entry = historyEntrySchema.parse(JSON.parse(json.toString('utf8')));
        return [{ ...entry, id: Number(row.id), createdAt: Number(row.created_at) }];
      } catch {
        return []; // A damaged row must not hide the others.
      }
    });
  }

  remove(id: number): void {
    this.#db.prepare('DELETE FROM history WHERE id = ?').run(id);
  }

  clear(): void {
    this.#db.exec('DELETE FROM history; PRAGMA wal_checkpoint(TRUNCATE);');
  }

  prune(retentionDays: number, now = Date.now()): void {
    if (retentionDays > 0) {
      this.#db.prepare('DELETE FROM history WHERE created_at < ?').run(now - retentionDays * DAY);
    }
  }
}
