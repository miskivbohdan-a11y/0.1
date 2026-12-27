import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { KeyVault } from './key-vault';

/**
 * An encryption key that is itself encrypted by the operating system.
 * Gives null when this computer offers no safe place for it.
 */
export class SecretKey {
  #key: Promise<Buffer | null> | null = null;

  constructor(
    private readonly db: DatabaseSync,
    private readonly vault: KeyVault,
    private readonly name: string,
    /** The old key is lost for good. True allows a new key, false keeps what is stored. */
    private readonly onUnreadable: () => boolean,
  ) {}

  get(): Promise<Buffer | null> {
    this.#key ??= this.#load();
    return this.#key;
  }

  async #load(): Promise<Buffer | null> {
    if (!(await this.vault.available())) return null;
    const row = this.db.prepare('SELECT value FROM secrets WHERE name = ?').get(this.name);
    if (row) {
      try {
        const secret = await this.vault.unwrap(Buffer.from(row.value as Uint8Array));
        return Buffer.from(secret, 'base64');
      } catch {
        if (!this.onUnreadable()) return null;
      }
    }
    const key = randomBytes(32);
    const wrapped = await this.vault.wrap(key.toString('base64'));
    this.db
      .prepare('INSERT OR REPLACE INTO secrets (name, value) VALUES (?, ?)')
      .run(this.name, wrapped);
    return key;
  }
}
