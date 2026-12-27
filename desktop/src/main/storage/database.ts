import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Append only: each entry upgrades the database by one version. */
const migrations = [
  `CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL) STRICT;
   CREATE TABLE media_consent (kind TEXT PRIMARY KEY, access TEXT NOT NULL) STRICT;
   CREATE TABLE secrets (name TEXT PRIMARY KEY, value BLOB NOT NULL) STRICT;
   CREATE TABLE history (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     created_at INTEGER NOT NULL,
     nonce BLOB NOT NULL,
     tag BLOB NOT NULL,
     payload BLOB NOT NULL
   ) STRICT;
   CREATE INDEX history_created_at ON history (created_at);`,
  // AUTOINCREMENT never gives a code to a second person.
  `CREATE TABLE recording_people (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     created_at INTEGER NOT NULL,
     payload BLOB,
     exported_at INTEGER,
     removed_at INTEGER
   ) STRICT;
   CREATE TABLE recording_takes (
     id TEXT PRIMARY KEY,
     person_id INTEGER NOT NULL REFERENCES recording_people (id),
     created_at INTEGER NOT NULL,
     payload BLOB NOT NULL
   ) STRICT;
   CREATE INDEX recording_takes_person ON recording_takes (person_id);`,
  // Clips disappear together with the video or the film they were measured in.
  `CREATE TABLE training_sources (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     created_at INTEGER NOT NULL,
     payload BLOB NOT NULL
   ) STRICT;
   CREATE TABLE training_messages (
     id TEXT PRIMARY KEY,
     created_at INTEGER NOT NULL,
     sign_language TEXT NOT NULL,
     payload BLOB NOT NULL
   ) STRICT;
   CREATE TABLE training_clips (
     id TEXT PRIMARY KEY,
     source_id INTEGER REFERENCES training_sources (id) ON DELETE CASCADE,
     take_id TEXT UNIQUE REFERENCES recording_takes (id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL,
     payload BLOB NOT NULL,
     frames BLOB NOT NULL,
     CHECK ((source_id IS NULL) <> (take_id IS NULL))
   ) STRICT;
   CREATE INDEX training_clips_source ON training_clips (source_id);`,
];

export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  // secure_delete overwrites deleted rows, so cleared history does not linger in the file.
  database.exec('PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON; PRAGMA foreign_keys = ON;');
  const row = database.prepare('PRAGMA user_version').get() as { user_version: number };
  if (row.user_version > migrations.length) {
    database.close();
    throw new Error('This data was created by a newer version of Gestura.');
  }
  for (let version = row.user_version; version < migrations.length; version++) {
    database.exec(`BEGIN; ${migrations[version]} PRAGMA user_version = ${version + 1}; COMMIT;`);
  }
  return database;
}
