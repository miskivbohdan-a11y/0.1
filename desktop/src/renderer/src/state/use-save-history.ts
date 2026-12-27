import { useCallback } from 'react';
import type { Utterance } from '@/sessions/transcript';
import { useApp } from './app-state';

/** Saves settled text when the user has switched history on. Demo text is never saved. */
export function useSaveHistory() {
  const { settings, notify } = useApp();
  return useCallback(
    (utterance: Utterance, targetLanguage: string | null) => {
      if (!settings.historyEnabled || utterance.demo) return;
      window.gestura.history
        .add({
          channel: utterance.channel,
          language: utterance.language,
          targetLanguage,
          text: utterance.text,
          confidence: utterance.confidence,
          edited: utterance.edited,
        })
        .then((saved) => {
          if (!saved) {
            notify('problem', 'History was not saved: this computer has no secure key storage.');
          }
        })
        .catch(() => notify('problem', 'History could not be saved.'));
    },
    [settings.historyEnabled, notify],
  );
}
