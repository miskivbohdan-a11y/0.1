/** Types of the engine API. The Python side is the source: see engine/gestura/api. */

export type SupportStatus = 'production_ready' | 'experimental' | 'planned' | 'unavailable';
export type Readiness = 'ready' | 'needs_model' | 'needs_recordings' | 'no_provider';
export type SpokenCapability = 'speech_recognition' | 'speech_synthesis';
export type SignCapability =
  'sign_recognition' | 'sign_to_text' | 'text_to_sign' | 'sign_generation';
export type Capability = SpokenCapability | SignCapability;

export type OutcomeStatus = 'ok' | 'uncertain' | 'unavailable';
export type Reason =
  | 'unknown_language'
  | 'no_provider'
  | 'model_not_installed'
  | 'no_recordings'
  | 'no_phrase_match'
  | 'provider_failed'
  | 'empty_input'
  | 'low_confidence'
  | 'too_short'
  | 'repetitive_output'
  | 'implausible_rate'
  | 'language_not_supported'
  | 'language_mismatch'
  | 'similar_phrases_only'
  | 'source_not_confirmed'
  | 'poor_tracking'
  | 'not_in_list'
  | 'no_text_in_language';

export type CapabilityView = {
  capability: Capability;
  status: SupportStatus;
  readiness: Readiness;
  provider: string | null;
  models: string[];
  installed_models: string[];
  notes: string;
};

export type Variant = { id: string; name: string; notes: string | null };

export type DatasetReference = {
  name: string;
  url: string | null;
  content: string;
  licence: string;
  licence_confirmed: boolean;
  commercial_use: 'allowed' | 'not_allowed' | 'unknown';
  notes: string | null;
};

export type Evaluation = {
  capability: Capability;
  metric: string;
  value: number;
  unit: string;
  dataset: string;
  samples: number;
  model: string;
  date: string;
  conditions: string;
  human: { native_signers: number; method: string; report_url: string | null } | null;
};

type LanguageBase<C extends Capability> = {
  id: string;
  name: string;
  endonym: string;
  iso_639_3: string;
  pack_version: string;
  /** Place in menus. Below 100: one of the main languages. */
  priority: number;
  user_installed: boolean;
  variants: Variant[];
  datasets: DatasetReference[];
  evaluations: Evaluation[];
  capabilities: Record<C, CapabilityView>;
};

export type SpokenLanguage = LanguageBase<SpokenCapability> & {
  locale: string;
  direction: 'ltr' | 'rtl';
  prompts: { please_repeat: string; did_you_mean: string };
};

export type SignLanguage = LanguageBase<SignCapability> & {
  abbreviation: string;
  region: string;
  written_languages: string[];
  linguistic_notes: string;
  automatic_identification: boolean;
  playable_phrases: number;
};

export type RecordingItem = {
  id: string;
  kind: 'phrase' | 'other_signing' | 'no_signing';
  group: string;
  texts: Record<string, string>;
  hint: Record<string, string> | null;
  takes: number | null;
};
export type RecordingList = {
  id: string;
  sign_language: string;
  written_language: string;
  title: Record<string, string>;
  situation: Record<string, string>;
  review: { status: 'draft' | 'approved' | 'rejected'; reviewer: string | null };
  takes_per_person: number;
  groups: Record<string, Record<string, string>>;
  items: RecordingItem[];
};

export type TrainingReport = {
  signers: number;
  clips: number;
  messages: number;
  left_out: string[];
  tested: number;
  accuracy: number | null;
  answered: number | null;
  precision: number | null;
  false_alarms: number | null;
  threshold: number | null;
  labels: { id: string; clips: number; signers: number; tested: number; found: number }[];
};
export type SourceCredit = { title: string; creator: string; url: string | null; basis: string };
export type ModelCard = {
  sign_language: string;
  created_at: string;
  messages: { id: string; texts: Record<string, string> }[];
  sources: SourceCredit[];
  commercial_use: boolean;
  report: TrainingReport;
  enabled: boolean;
};
export type TrainingJob = {
  id: string;
  sign_language: string;
  state: 'collecting' | 'training' | 'done' | 'failed';
  clips: number;
  progress: number;
  error: string | null;
  card: ModelCard | null;
};

export type Languages = {
  spoken: SpokenLanguage[];
  sign: SignLanguage[];
  problems: { location: string; message: string }[];
};

export type Mode =
  'captions' | 'speech_to_sign' | 'text_to_sign' | 'sign_to_text' | 'sign_to_speech';

export type Route = {
  mode: Mode;
  spoken_language: string;
  sign_language: string | null;
  stages: CapabilityView[];
  status: SupportStatus;
  runnable: boolean;
  common_pair: boolean;
};

export type ModelStatus = {
  entry: {
    id: string;
    kind: 'speech_recognition' | 'speech_synthesis';
    name: string;
    summary: string;
    languages: string[];
    download_bytes: number;
    reports_confidence: boolean;
    detects_language: boolean;
    speakers: Record<string, number>;
    licence: {
      name: string;
      commercial_use: 'allowed' | 'not_allowed' | 'review_required';
      notes: string | null;
    };
  };
  state: 'not_installed' | 'downloading' | 'installing' | 'installed' | 'failed';
  received_bytes: number;
  installed_bytes: number;
  error: string | null;
};

export type HumanRecording = {
  kind: 'human_recording';
  sign_language: string;
  phrase_id: string;
  video_path: string;
  meaning: string;
  signer_credit: string;
  reviewer: string;
  variant: string | null;
  context: string | null;
};

export type TextToSignOutcome = {
  status: OutcomeStatus;
  reason: Reason | null;
  output: HumanRecording | null;
  suggestions: { phrase_id: string; meaning: string; similarity: number }[];
  processing_ms: number;
};

export type MovementCues = {
  hands_used: number;
  head_shake: boolean;
  head_nod: boolean;
  brows_raised: boolean;
  mouth_movement: boolean;
};

export type SignToTextOutcome = {
  status: OutcomeStatus;
  reason: Reason | null;
  text: string | null;
  confidence: number | null;
  duration_ms: number;
  processing_ms: number;
  cues: MovementCues;
  quality: { hands: number; face: number; upper_body: number };
};

export type SynthesisResult = {
  audio_wav_base64: string;
  duration_ms: number;
  processing_ms: number;
  model_id: string;
  skipped_characters: string;
};

export type PhraseView = {
  phrase: {
    id: string;
    meanings: Record<string, string[]>;
    variant: string | null;
    context: string | null;
    signer: { credit: string };
    review: { status: 'draft' | 'approved' | 'rejected'; reviewer: string | null };
    licence: string;
  };
  user_added: boolean;
  playable: boolean;
};

export type EngineMetrics = {
  cpu_percent: number;
  memory_bytes: number;
  latency: Record<string, { count: number; median_ms: number; p95_ms: number }>;
};

export type SpeechMessage =
  | { type: 'ready'; model_id: string | null }
  | { type: 'speech'; active: boolean }
  | { type: 'interim'; id: number; text: string }
  | {
      type: 'final';
      id: number;
      text: string;
      language: string | null;
      confidence: number | null;
      uncertain_reasons: Reason[];
      model_id: string;
      audio_ms: number;
      processing_ms: number;
      latency_ms: number;
    }
  | { type: 'utterance_failed'; id: number; code: string }
  | { type: 'stopped' }
  | { type: 'error'; code: string; message: string };

export type SignMessage =
  | { type: 'ready' }
  | { type: 'signing'; active: boolean }
  | { type: 'utterance'; id: number; outcome: SignToTextOutcome }
  | { type: 'stopped' }
  | { type: 'error'; code: string; message: string };
