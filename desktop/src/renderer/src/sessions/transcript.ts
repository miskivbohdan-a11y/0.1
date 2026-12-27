import { useCallback, useMemo, useRef, useState } from 'react';
import type { Reason } from '@/lib/engine-types';

export type Channel = 'speech' | 'sign' | 'typed';

export type Utterance = {
  key: string;
  channel: Channel;
  text: string;
  /** Written language of the text. */
  language: string;
  confidence: number | null;
  reasons: Reason[];
  /** `unconfirmed` text is never translated, spoken or saved until a person confirms it. */
  state: 'settled' | 'unconfirmed';
  edited: boolean;
  at: number;
  demo: boolean;
};

export type NewUtterance = Omit<Utterance, 'key' | 'state' | 'edited' | 'at'>;

let counter = 0;

/** Holds the utterances of one session. `onSettled` fires once for each text that can be used. */
export function useTranscript(onSettled: (utterance: Utterance) => void) {
  const [utterances, setUtterances] = useState<Utterance[]>([]);
  const settled = useRef(onSettled);
  settled.current = onSettled;

  const add = useCallback((input: NewUtterance): Utterance => {
    const utterance: Utterance = {
      ...input,
      key: `u${++counter}`,
      state: input.reasons.length > 0 ? 'unconfirmed' : 'settled',
      edited: false,
      at: Date.now(),
    };
    setUtterances((current) => [...current, utterance]);
    if (utterance.state === 'settled') settled.current(utterance);
    return utterance;
  }, []);

  /** Accepts the text, or a corrected version of it. */
  const confirm = useCallback((utterance: Utterance, text = utterance.text) => {
    const clean = text.trim();
    if (!clean) return;
    const confirmed: Utterance = {
      ...utterance,
      text: clean,
      state: 'settled',
      edited: utterance.edited || clean !== utterance.text,
    };
    setUtterances((current) => current.map((u) => (u.key === confirmed.key ? confirmed : u)));
    settled.current(confirmed);
  }, []);

  const remove = useCallback((key: string) => {
    setUtterances((current) => current.filter((u) => u.key !== key));
  }, []);

  const clear = useCallback(() => setUtterances([]), []);

  return useMemo(
    () => ({ utterances, add, confirm, remove, clear }),
    [utterances, add, confirm, remove, clear],
  );
}

export type Transcript = ReturnType<typeof useTranscript>;
