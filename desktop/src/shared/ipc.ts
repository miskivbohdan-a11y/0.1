/**
 * The complete contract between the sandboxed window and the main process.
 * The main process validates every argument with the schemas below.
 */
import { z } from 'zod';
import type { RecordingBridge } from './recording';
import type { Settings, SettingsPatch } from './settings';
import type { TrainingBridge } from './training';

// --- Engine -----------------------------------------------------------------------------------

export type EngineState =
  | { status: 'starting' }
  | { status: 'ready'; baseUrl: string; token: string; version: string }
  | { status: 'failed'; message: string };

// --- Media permissions ------------------------------------------------------------------------

export const mediaKindSchema = z.enum(['microphone', 'camera']);
export type MediaKind = z.infer<typeof mediaKindSchema>;

/**
 * `ask` nobody has decided yet, `denied` refused inside Gestura,
 * `blocked` refused by the operating system, which only its own settings can change.
 */
export type MediaAccess = 'ask' | 'granted' | 'denied' | 'blocked';
export type MediaStatus = Record<MediaKind, MediaAccess>;

// --- History ----------------------------------------------------------------------------------

export const historyEntrySchema = z
  .object({
    channel: z.enum(['speech', 'sign', 'typed']),
    language: z.string().min(1).max(20),
    targetLanguage: z.string().max(20).nullable(),
    text: z.string().min(1).max(5000),
    confidence: z.number().min(0).max(1).nullable(),
    edited: z.boolean(),
  })
  .strict();
export type NewHistoryEntry = z.infer<typeof historyEntrySchema>;
export type HistoryEntry = NewHistoryEntry & { id: number; createdAt: number };

export const historyQuerySchema = z
  .object({
    before: z.number().int().positive().nullable(),
    limit: z.number().int().min(1).max(200),
  })
  .strict();
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

export type HistoryStatus = {
  enabled: boolean;
  /** False when the operating system offers no secure place for the encryption key. */
  encryptionAvailable: boolean;
  count: number;
};

// --- Phrase recordings ------------------------------------------------------------------------

const languageId = z.string().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/);

export const newPhraseSchema = z
  .object({
    signLanguage: languageId,
    videoHandle: z.uuid(),
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    writtenLanguage: languageId,
    meanings: z.array(z.string().trim().min(1).max(300)).min(1).max(20),
    variant: z.string().max(30).nullable(),
    context: z.string().max(500).nullable(),
    signerCredit: z.string().trim().min(1).max(200),
    consentConfirmed: z.literal(true),
    consentReference: z.string().max(300).nullable(),
    /** Null keeps the recording as a draft, which is never played. */
    reviewer: z.string().trim().min(1).max(200).nullable(),
    licence: z.string().trim().min(1).max(200),
  })
  .strict();
export type NewPhrase = z.infer<typeof newPhraseSchema>;

export type ChosenVideo = { handle: string; fileName: string };

export const externalUrlSchema = z.url({ protocol: /^https$/ }).max(2000);

// --- App --------------------------------------------------------------------------------------

export type AppInfo = { version: string; platform: string; electron: string; packaged: boolean };
export type AppMetrics = { cpuPercent: number; memoryBytes: number };

/** Expected failures travel as values, because Electron flattens thrown errors to strings. */
export type Result<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

export type GesturaBridge = {
  engine: {
    state(): Promise<EngineState>;
    restart(): Promise<void>;
    onState(listener: (state: EngineState) => void): () => void;
  };
  settings: {
    get(): Promise<Settings>;
    update(patch: SettingsPatch): Promise<Settings>;
    onChange(listener: (settings: Settings) => void): () => void;
  };
  media: {
    status(): Promise<MediaStatus>;
    request(kind: MediaKind): Promise<MediaStatus>;
    revoke(kind: MediaKind): Promise<MediaStatus>;
  };
  history: {
    status(): Promise<HistoryStatus>;
    list(query: HistoryQuery): Promise<HistoryEntry[]>;
    add(entry: NewHistoryEntry): Promise<boolean>;
    remove(id: number): Promise<void>;
    clear(): Promise<void>;
  };
  packs: { importFolder(): Promise<Result<{ name: string } | null>> };
  phrases: {
    chooseVideo(): Promise<ChosenVideo | null>;
    add(phrase: NewPhrase): Promise<Result<{ playable: boolean }>>;
  };
  recordings: RecordingBridge;
  training: TrainingBridge;
  app: {
    info(): Promise<AppInfo>;
    metrics(): Promise<AppMetrics>;
    openExternal(url: string): Promise<void>;
  };
};
