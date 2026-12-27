import type { DatabaseSync } from 'node:sqlite';
import type { MediaKind } from '@shared/ipc';
import {
  restoreSettings,
  type Settings,
  type SettingsPatch,
  settingsSchema,
} from '@shared/settings';

export type Consent = 'ask' | 'granted' | 'denied';

export class SettingsStore {
  readonly #db: DatabaseSync;
  #current: Settings;

  constructor(database: DatabaseSync) {
    this.#db = database;
    this.#current = this.#load();
  }

  #load(): Settings {
    const row = this.#db.prepare('SELECT value FROM settings WHERE id = 1').get();
    return restoreSettings(row ? JSON.parse(String(row.value)) : {});
  }

  get(): Settings {
    return this.#current;
  }

  update(patch: SettingsPatch): Settings {
    this.#current = settingsSchema.parse({ ...this.#current, ...patch });
    this.#db
      .prepare(
        'INSERT INTO settings (id, value) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value',
      )
      .run(JSON.stringify(this.#current));
    return this.#current;
  }

  /** Consent is stored apart from settings so that the page cannot grant it to itself. */
  consent(kind: MediaKind): Consent {
    const row = this.#db.prepare('SELECT access FROM media_consent WHERE kind = ?').get(kind);
    return row?.access === 'granted' || row?.access === 'denied' ? row.access : 'ask';
  }

  setConsent(kind: MediaKind, access: Consent): void {
    this.#db
      .prepare(
        'INSERT INTO media_consent (kind, access) VALUES (?, ?) ON CONFLICT (kind) DO UPDATE SET access = excluded.access',
      )
      .run(kind, access);
  }
}
