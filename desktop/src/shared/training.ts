/** Material for models that people train on their own computer. */
import { z } from 'zod';

export const languageIdSchema = z.string().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/);
export const messageIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const share = z.number().min(0).max(1);

/** Why a video may be used. A public video without one of these reasons may not. */
export const sourceBases = [
  'own',
  'permission',
  'cc-by',
  'cc-by-sa',
  'cc-by-nc',
  'public_domain',
] as const;
export type SourceBasis = (typeof sourceBases)[number];

export const newSourceSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    creator: z.string().trim().min(1).max(200),
    url: z
      .url({ protocol: /^https$/ })
      .max(2000)
      .nullable(),
    signLanguage: languageIdSchema,
    basis: z.enum(sourceBases),
    /** Where the permission can be found, for example the date of an email. */
    evidence: z.string().trim().max(500),
    rightsChecked: z.literal(true),
  })
  .strict()
  .refine((source) => source.basis !== 'permission' || source.evidence !== '', {
    path: ['evidence'],
  });
export type NewSource = z.infer<typeof newSourceSchema>;
export type Source = NewSource & { id: number; createdAt: number };

export const messageTextsSchema = z
  .record(languageIdSchema, z.string().trim().min(1).max(300))
  .refine((texts) => Object.keys(texts).length > 0);
export type MessageTexts = z.infer<typeof messageTextsSchema>;
/** A meaning people added themselves, in addition to the lists of the language pack. */
export type OwnMessage = { id: string; signLanguage: string; texts: MessageTexts };

export const newClipSchema = z
  .object({
    /** Exactly one origin: a video from outside, or a film made under Record phrases. */
    sourceId: z.number().int().positive().nullable(),
    takeId: z.uuid().nullable(),
    signLanguage: languageIdSchema,
    /** Null: signing outside the list, or movement without signing. */
    messageId: messageIdSchema.nullable(),
    /** The same code for the same person in every video. Never a name. */
    signer: z.string().trim().min(1).max(40),
    startMs: z.number().int().min(0),
    endMs: z.number().int().min(0),
    hands: share,
    face: share,
    body: share,
  })
  .strict()
  .refine((clip) => (clip.sourceId === null) !== (clip.takeId === null));
export type NewClip = z.infer<typeof newClipSchema>;
export type Clip = NewClip & { id: string };

export const MAX_CLIP_BYTES = 16 * 1024 * 1024;
export const clipFramesSchema = z
  .instanceof(Uint8Array)
  .refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= MAX_CLIP_BYTES);

export type TrainingState = {
  storage: 'ready' | 'unavailable' | 'locked';
  sources: Source[];
  messages: OwnMessage[];
  clips: Clip[];
};

export type TrainingBridge = {
  state(): Promise<TrainingState>;
  addSource(source: NewSource): Promise<number>;
  removeSource(id: number): Promise<void>;
  addMessage(signLanguage: string, texts: MessageTexts): Promise<string>;
  changeMessage(id: string, texts: MessageTexts): Promise<void>;
  removeMessage(id: string): Promise<void>;
  addClip(clip: NewClip, frames: Uint8Array): Promise<string>;
  readClip(id: string): Promise<Uint8Array<ArrayBuffer>>;
  removeClip(id: string): Promise<void>;
};
