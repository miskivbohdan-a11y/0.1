import { useCallback, useEffect, useRef, useState } from 'react';
import { EngineApiError } from '@/lib/engine-api';
import { useApp } from './app-state';

/** Speaks text aloud with an installed voice and reports when it starts and ends. */
export function useSpeaker() {
  const { api, settings, notify } = useApp();
  const [speaking, setSpeaking] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const stop = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    setSpeaking(null);
  }, []);
  useEffect(() => stop, [stop]);

  const speak = useCallback(
    async (key: string, text: string, language: string) => {
      stop();
      if (!api) return;
      setSpeaking(key);
      try {
        const result = await api.synthesize({
          text,
          language,
          voice: settings.voices[language] ?? null,
          speed: settings.speechRate,
        });
        if (result.skipped_characters) {
          const letters = [...result.skipped_characters].join(' ');
          notify('info', `The voice left out characters it cannot pronounce: ${letters}`);
        }
        const bytes = Uint8Array.from(atob(result.audio_wav_base64), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
        const element = new Audio(url);
        audio.current = element;
        await new Promise<void>((resolve, reject) => {
          element.onended = () => resolve();
          element.onpause = () => resolve();
          element.onerror = () => reject(new Error('The sound could not be played.'));
          element.play().catch(reject);
        }).finally(() => URL.revokeObjectURL(url));
      } catch (error) {
        const known = error instanceof EngineApiError || error instanceof Error;
        notify('problem', known ? error.message : 'The text could not be spoken.');
      } finally {
        setSpeaking((current) => (current === key ? null : current));
      }
    },
    [api, settings.voices, settings.speechRate, notify, stop],
  );

  return { speaking, speak, stop };
}
