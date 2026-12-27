import { useCallback, useRef, useState } from 'react';
import type { TextToSignOutcome } from '@/lib/engine-types';
import type { Utterance } from '@/sessions/transcript';
import { useApp } from '@/state/app-state';

export type SignOutput =
  | { state: 'empty' }
  | { state: 'working'; source: Utterance }
  | { state: 'demo'; source: Utterance }
  | { state: 'done'; source: Utterance; outcome: TextToSignOutcome }
  | { state: 'failed'; source: Utterance; message: string };

/** Sends settled text to the text-to-sign service. Only the newest request may show a result. */
export function useSignOutput() {
  const { api, settings } = useApp();
  const [output, setOutput] = useState<SignOutput>({ state: 'empty' });
  const latest = useRef(0);

  const show = useCallback(
    async (source: Utterance) => {
      const request = ++latest.current;
      if (source.demo) {
        setOutput({ state: 'demo', source });
        return;
      }
      if (!api) return;
      setOutput({ state: 'working', source });
      try {
        const outcome = await api.textToSign({
          text: source.text,
          written_language: source.language,
          sign_language: settings.signTarget,
          variant: settings.variants[settings.signTarget] ?? null,
          source_confirmed: source.state === 'settled',
        });
        if (request === latest.current) setOutput({ state: 'done', source, outcome });
      } catch (error) {
        if (request === latest.current) {
          setOutput({ state: 'failed', source, message: (error as Error).message });
        }
      }
    },
    [api, settings.signTarget, settings.variants],
  );

  const clear = useCallback(() => {
    latest.current++;
    setOutput({ state: 'empty' });
  }, []);

  return { output, show, clear };
}
