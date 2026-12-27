import { z } from 'zod';

const languageId = z.string().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const share = z.number().min(0).max(1).nullable();

/** What a person agreed to on paper. There is no field for a name on purpose. */
export const newPersonSchema = z
  .object({
    isAdult: z.literal(true),
    consentSignedOn: z.iso.date(),
    mayTrain: z.literal(true),
    mayShow: z.boolean(),
    mayShare: z.boolean(),
    hand: z.enum(['right', 'left']),
    region: z.string().trim().max(100),
    learned: z.enum(['childhood', 'later', 'not_said']),
  })
  .strict();
export type NewPerson = z.infer<typeof newPersonSchema>;
export type Person = NewPerson & { id: number; code: string; exported: boolean };

export const personCode = (id: number) => `P${String(id).padStart(3, '0')}`;

export const newTakeSchema = z
  .object({
    personId: z.number().int().positive(),
    signLanguage: languageId,
    listId: slug,
    itemId: slug,
    kind: z.enum(['phrase', 'other_signing', 'no_signing']),
    text: z.string().min(1).max(300),
    writtenLanguage: languageId,
    durationMs: z.number().int().min(0).max(120_000),
    width: z.number().int().positive().max(10_000),
    height: z.number().int().positive().max(10_000),
    fps: z.number().min(0).max(1000),
    /** Share of tracked frames in which each part was seen. Null when tracking did not run. */
    hands: share,
    face: share,
    body: share,
  })
  .strict();
export type NewTake = z.infer<typeof newTakeSchema>;
export type Take = NewTake & { id: string; createdAt: number };

export const MAX_TAKE_BYTES = 100 * 1024 * 1024;
export const takeVideoSchema = z
  .instanceof(Uint8Array)
  .refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= MAX_TAKE_BYTES);

export type RecordingState = {
  /** `unavailable`: no protected key store. `locked`: recordings exist but their key cannot be read. */
  storage: 'ready' | 'unavailable' | 'locked';
  people: Person[];
  takes: Take[];
};
export type ExportResult = { folder: string; takes: number };

export type RecordingBridge = {
  state(): Promise<RecordingState>;
  addPerson(person: NewPerson): Promise<number>;
  removePerson(id: number): Promise<void>;
  addTake(take: NewTake, video: Uint8Array): Promise<string>;
  readTake(id: string): Promise<Uint8Array<ArrayBuffer>>;
  removeTake(id: string): Promise<void>;
  /** Null when no folder was chosen. */
  export(): Promise<ExportResult | null>;
};
