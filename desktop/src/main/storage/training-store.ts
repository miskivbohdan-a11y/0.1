import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  type Clip,
  type MessageTexts,
  messageTextsSchema,
  type NewClip,
  type NewSource,
  newClipSchema,
  newSourceSchema,
  type OwnMessage,
  type Source,
  type TrainingState,
} from '@shared/training';
import type { KeyVault } from './key-vault';
import { open, openJson, seal, sealJson } from './sealed';
import { SecretKey } from './secret-key';

/**
 * Movement measured in videos, for training. The videos themselves are not kept, but movement can
 * still give a person away, so everything here is encrypted.
 */
export class TrainingStore {
  readonly #db: DatabaseSync;
  readonly #key: SecretKey;

  constructor(database: DatabaseSync, vault: KeyVault) {
    this.#db = database;
    this.#key = new SecretKey(database, vault, 'training-key', () => !this.#hasData());
  }

  #hasData(): boolean {
    return Boolean(
      this.#db
        .prepare(
          `SELECT 1 FROM training_sources UNION SELECT 1 FROM training_messages
           UNION SELECT 1 FROM training_clips LIMIT 1`,
        )
        .get(),
    );
  }

  async #requireKey(): Promise<Buffer> {
    const key = await this.#key.get();
    if (!key) throw new Error('training: no protected storage');
    return key;
  }

  async state(): Promise<TrainingState> {
    const key = await this.#key.get();
    if (!key) {
      const storage = this.#hasData() ? 'locked' : 'unavailable';
      return { storage, sources: [], messages: [], clips: [] };
    }
    const rows = (table: string) =>
      this.#db.prepare(`SELECT * FROM ${table} ORDER BY created_at, rowid`).all();
    return {
      storage: 'ready',
      sources: rows('training_sources').map(
        (row): Source => ({
          ...newSourceSchema.parse(openJson(key, row.payload)),
          id: Number(row.id),
          createdAt: Number(row.created_at),
        }),
      ),
      messages: rows('training_messages').map(
        (row): OwnMessage => ({
          id: String(row.id),
          signLanguage: String(row.sign_language),
          texts: messageTextsSchema.parse(openJson(key, row.payload)),
        }),
      ),
      clips: this.#db
        .prepare('SELECT id, payload FROM training_clips ORDER BY created_at, rowid')
        .all()
        .map(
          (row): Clip => ({
            ...newClipSchema.parse(openJson(key, row.payload)),
            id: String(row.id),
          }),
        ),
    };
  }

  async addSource(source: NewSource, now = Date.now()): Promise<number> {
    const payload = sealJson(await this.#requireKey(), source);
    const { lastInsertRowid } = this.#db
      .prepare('INSERT INTO training_sources (created_at, payload) VALUES (?, ?)')
      .run(now, payload);
    return Number(lastInsertRowid);
  }

  /** The database deletes the clips of this source as well. */
  removeSource(id: number): void {
    this.#db.prepare('DELETE FROM training_sources WHERE id = ?').run(id);
  }

  async addMessage(signLanguage: string, texts: MessageTexts, now = Date.now()): Promise<string> {
    const id = `own-${randomBytes(6).toString('hex')}`;
    this.#db
      .prepare(
        'INSERT INTO training_messages (id, created_at, sign_language, payload) VALUES (?, ?, ?, ?)',
      )
      .run(id, now, signLanguage, sealJson(await this.#requireKey(), texts));
    return id;
  }

  async changeMessage(id: string, texts: MessageTexts): Promise<void> {
    this.#db
      .prepare('UPDATE training_messages SET payload = ? WHERE id = ?')
      .run(sealJson(await this.#requireKey(), texts), id);
  }

  async removeMessage(id: string): Promise<void> {
    const { clips } = await this.state();
    for (const clip of clips) if (clip.messageId === id) this.removeClip(clip.id);
    this.#db.prepare('DELETE FROM training_messages WHERE id = ?').run(id);
  }

  async addClip(clip: NewClip, frames: Uint8Array, now = Date.now()): Promise<string> {
    const key = await this.#requireKey();
    const id = randomUUID();
    this.#db
      .prepare(
        `INSERT INTO training_clips (id, source_id, take_id, created_at, payload, frames)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, clip.sourceId, clip.takeId, now, sealJson(key, clip), seal(key, frames));
    return id;
  }

  async readClip(id: string): Promise<Buffer> {
    const row = this.#db.prepare('SELECT frames FROM training_clips WHERE id = ?').get(id);
    if (!row) throw new Error('training: this clip no longer exists');
    return open(await this.#requireKey(), row.frames as Uint8Array);
  }

  removeClip(id: string): void {
    this.#db.prepare('DELETE FROM training_clips WHERE id = ?').run(id);
  }
}
