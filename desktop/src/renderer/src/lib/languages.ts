/** Matches gestura.speech_recognition.service.AUTO in the engine. */
export const AUTO = 'auto';

/** A text in the wanted language, or in any language it has. */
export const textIn = (texts: Record<string, string>, language: string): string =>
  texts[language] ?? Object.values(texts)[0] ?? '';
