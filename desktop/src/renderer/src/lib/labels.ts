import type { Capability, Readiness, Reason, SupportStatus } from './engine-types';

export const statusLabel: Record<SupportStatus, string> = {
  production_ready: 'Production ready',
  experimental: 'Experimental',
  planned: 'Planned',
  unavailable: 'Unavailable',
};

export const capabilityLabel: Record<Capability, string> = {
  speech_recognition: 'Speech to text',
  speech_synthesis: 'Text to speech',
  sign_recognition: 'Recognising signing',
  sign_to_text: 'Signing to text',
  text_to_sign: 'Text to signing',
  sign_generation: 'Signed video',
};

export const readinessLabel: Record<Readiness, string> = {
  ready: 'Installed',
  needs_model: 'Not installed',
  needs_recordings: 'No recordings yet',
  no_provider: 'No model available',
};

/** Why a text needs a person's attention. */
export const reasonText: Partial<Record<Reason, string>> = {
  low_confidence: 'The words were not clear.',
  too_short: 'The sound was very short.',
  repetitive_output: 'The text repeats itself, which often means a mistake.',
  implausible_rate: 'The text is too long for the time spoken.',
  language_not_supported: 'This sounds like a language Gestura does not support.',
  language_mismatch: 'This may be another language.',
  poor_tracking: 'Hands or face were out of view.',
  not_in_list:
    'Gestura did not recognise one of the messages it knows. Please sign it again, or write it.',
  no_text_in_language:
    'Gestura recognised a message, but it has no text in this language. Add one under Train.',
};

export function formatBytes(bytes: number): string {
  const megabytes = bytes / 1e6;
  return megabytes >= 1000 ? `${(megabytes / 1000).toFixed(1)} GB` : `${Math.round(megabytes)} MB`;
}

export function formatDuration(milliseconds: number): string {
  return milliseconds >= 1000
    ? `${(milliseconds / 1000).toFixed(1)} s`
    : `${Math.round(milliseconds)} ms`;
}

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
export const formatTime = (at: number) => time.format(at);
