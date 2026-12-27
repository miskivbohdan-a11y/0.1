import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  type ExportResult,
  type NewPerson,
  type NewTake,
  newPersonSchema,
  newTakeSchema,
  type Person,
  personCode,
  type RecordingState,
  type Take,
} from '@shared/recording';
import type { KeyVault } from './key-vault';
import { exportReadme, toCsv } from './recording-export';
import { open, seal } from './sealed';
import { SecretKey } from './secret-key';

const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

/**
 * Films of signers for a future recognition model. Unlike everything else in Gestura, video is
 * kept here on purpose, so each person needs recorded consent and every file is encrypted.
 * Names are never asked for: a code links a person to their paper form.
 */
export class RecordingStore {
  readonly #db: DatabaseSync;
  readonly #folder: string;
  readonly #key: SecretKey;

  constructor(database: DatabaseSync, vault: KeyVault, folder: string) {
    this.#db = database;
    this.#folder = folder;
    // Hours of other people's work must not vanish because a key store was locked.
    this.#key = new SecretKey(database, vault, 'recordings-key', () => !this.#hasData());
  }

  #hasData(): boolean {
    return Boolean(
      this.#db.prepare('SELECT 1 FROM recording_people WHERE payload IS NOT NULL LIMIT 1').get(),
    );
  }

  async #requireKey(): Promise<Buffer> {
    const key = await this.#key.get();
    if (!key) throw new Error('recordings: no protected storage');
    return key;
  }

  async state(): Promise<RecordingState> {
    const key = await this.#key.get();
    if (!key) {
      return { storage: this.#hasData() ? 'locked' : 'unavailable', people: [], takes: [] };
    }
    const people = this.#db
      .prepare('SELECT * FROM recording_people WHERE payload IS NOT NULL ORDER BY id')
      .all()
      .map((row): Person => {
        const id = Number(row.id);
        const details = JSON.parse(open(key, row.payload as Uint8Array).toString('utf8'));
        return {
          ...newPersonSchema.parse(details),
          id,
          code: personCode(id),
          exported: row.exported_at !== null,
        };
      });
    const takes = this.#db
      .prepare('SELECT * FROM recording_takes ORDER BY created_at')
      .all()
      .map((row): Take => {
        const details = JSON.parse(open(key, row.payload as Uint8Array).toString('utf8'));
        return {
          ...newTakeSchema.parse(details),
          id: String(row.id),
          createdAt: Number(row.created_at),
        };
      });
    return { storage: 'ready', people, takes };
  }

  async addPerson(person: NewPerson, now = Date.now()): Promise<number> {
    const payload = seal(await this.#requireKey(), Buffer.from(JSON.stringify(person)));
    const { lastInsertRowid } = this.#db
      .prepare('INSERT INTO recording_people (created_at, payload) VALUES (?, ?)')
      .run(now, payload);
    return Number(lastInsertRowid);
  }

  /** Withdrawal: every film goes. The bare code stays, so that exported copies can be found. */
  async removePerson(id: number, now = Date.now()): Promise<void> {
    const takes = this.#db.prepare('SELECT id FROM recording_takes WHERE person_id = ?').all(id);
    for (const take of takes) await this.removeTake(String(take.id));
    this.#db
      .prepare('UPDATE recording_people SET payload = NULL, removed_at = ? WHERE id = ?')
      .run(now, id);
    this.#db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  }

  #path(id: string): string {
    return join(this.#folder, `${id}.sealed`);
  }

  async addTake(take: NewTake, video: Uint8Array, now = Date.now()): Promise<string> {
    if (!WEBM.equals(video.subarray(0, WEBM.length)))
      throw new Error('recordings: not a WebM film');
    const key = await this.#requireKey();
    const person = this.#db
      .prepare('SELECT 1 FROM recording_people WHERE id = ? AND payload IS NOT NULL')
      .get(take.personId);
    if (!person) throw new Error('recordings: nobody with this code has agreed');
    const id = randomUUID();
    await mkdir(this.#folder, { recursive: true });
    const partial = `${this.#path(id)}.partial`;
    try {
      await writeFile(partial, seal(key, video), { mode: 0o600 });
      await rename(partial, this.#path(id));
      this.#db
        .prepare(
          'INSERT INTO recording_takes (id, person_id, created_at, payload) VALUES (?, ?, ?, ?)',
        )
        .run(id, take.personId, now, seal(key, Buffer.from(JSON.stringify(take))));
    } catch (error) {
      await rm(partial, { force: true });
      await rm(this.#path(id), { force: true });
      throw error;
    }
    return id;
  }

  async readTake(id: string): Promise<Buffer> {
    return open(await this.#requireKey(), await readFile(this.#path(id)));
  }

  async removeTake(id: string): Promise<void> {
    await rm(this.#path(id), { force: true });
    this.#db.prepare('DELETE FROM recording_takes WHERE id = ?').run(id);
  }

  /** Writes readable copies into a new folder inside `parent`. */
  async export(parent: string, now = new Date()): Promise<ExportResult> {
    const { people, takes } = await this.state();
    const day = now.toISOString().slice(0, 10);
    let folder = join(parent, `gestura-recordings-${day}`);
    for (let copy = 2; existsSync(folder); copy++) {
      folder = join(parent, `gestura-recordings-${day}-${copy}`);
    }
    await mkdir(folder);
    const rows: Record<string, unknown>[] = [];
    for (const take of takes) {
      const code = personCode(take.personId);
      const file = `videos/${code}/${take.itemId}_${take.id.slice(0, 8)}.webm`;
      await mkdir(join(folder, 'videos', code), { recursive: true });
      await writeFile(join(folder, file), await this.readTake(take.id), { flag: 'wx' });
      rows.push({
        file,
        person: code,
        sign_language: take.signLanguage,
        list: take.listId,
        item: take.itemId,
        kind: take.kind,
        text: take.text,
        written_language: take.writtenLanguage,
        recorded_at: new Date(take.createdAt).toISOString(),
        duration_ms: take.durationMs,
        width: take.width,
        height: take.height,
        camera_fps: take.fps,
        hands_seen: take.hands,
        face_seen: take.face,
        body_seen: take.body,
        reviewer: '',
        meaning_is_clear: '',
        remarks: '',
      });
    }
    await writeFile(join(folder, 'takes.csv'), toCsv(rows));
    await writeFile(
      join(folder, 'people.csv'),
      toCsv(
        people.map((person) => ({
          person: person.code,
          consent_signed_on: person.consentSignedOn,
          may_train: person.mayTrain,
          may_show_in_app: person.mayShow,
          may_share_with_researchers: person.mayShare,
          dominant_hand: person.hand,
          region: person.region,
          learned: person.learned,
        })),
      ),
    );
    const removed = this.#db
      .prepare('SELECT id, removed_at FROM recording_people WHERE payload IS NULL ORDER BY id')
      .all();
    await writeFile(
      join(folder, 'withdrawn.csv'),
      toCsv(
        removed.map((row) => ({
          person: personCode(Number(row.id)),
          withdrawn_at: new Date(Number(row.removed_at)).toISOString(),
        })),
        ['person', 'withdrawn_at'],
      ),
    );
    await writeFile(join(folder, 'README.txt'), exportReadme);
    this.#db
      .prepare('UPDATE recording_people SET exported_at = ? WHERE payload IS NOT NULL')
      .run(now.getTime());
    return { folder, takes: takes.length };
  }
}
