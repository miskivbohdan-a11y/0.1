import { z } from 'zod';

const languageId = z.string().min(1).max(20);

/** User preferences. Kept in the local database, never sent anywhere. */
export const settingsSchema = z.object({
  theme: z.enum(['system', 'light', 'dark']),
  highContrast: z.boolean(),
  reduceMotion: z.boolean(),
  textScale: z.number().min(1).max(2),

  /** Spoken language to listen for, or "auto". */
  spokenInput: languageId,
  /** Written and spoken language that signing is translated into. */
  spokenTarget: languageId,
  /** Sign language the camera watches for. */
  signSource: languageId,
  /** Sign language to show. */
  signTarget: languageId,
  /** Chosen regional variant for each language id. */
  variants: z.record(languageId, z.string().max(30)),

  microphoneId: z.string().max(200).nullable(),
  cameraId: z.string().max(200).nullable(),
  recognitionModel: z.string().max(80).nullable(),
  /** Chosen voice for each spoken language, as "model" or "model#speaker". */
  voices: z.record(languageId, z.string().max(120)),
  speechRate: z.number().min(0.5).max(2),
  speakAutomatically: z.boolean(),

  historyEnabled: z.boolean(),
  /** Days to keep history. 0 keeps it until deleted. */
  historyRetentionDays: z.union([z.literal(0), z.literal(7), z.literal(30), z.literal(90)]),
});

export type Settings = z.infer<typeof settingsSchema>;

export const settingsPatchSchema = settingsSchema.partial().strict();
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export const defaultSettings: Settings = {
  theme: 'system',
  highContrast: false,
  reduceMotion: false,
  textScale: 1,
  spokenInput: 'uk',
  spokenTarget: 'uk',
  signSource: 'ukl',
  signTarget: 'ukl',
  variants: {},
  microphoneId: null,
  cameraId: null,
  recognitionModel: null,
  voices: {},
  speechRate: 1,
  speakAutomatically: false,
  historyEnabled: false,
  historyRetentionDays: 30,
};

/** Keeps every readable preference and uses the default for the rest. */
export function restoreSettings(stored: unknown): Settings {
  const source = typeof stored === 'object' && stored !== null ? stored : {};
  const valid = Object.entries(source).filter(([key, value]) => {
    const field = settingsSchema.shape[key as keyof Settings];
    return field?.safeParse(value).success;
  });
  return { ...defaultSettings, ...Object.fromEntries(valid) };
}
