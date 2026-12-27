import { useState } from 'react';
import { PageTitle, Segmented } from '@/components/ui';
import { SignToText } from './sign-to-text';
import { SpeechWorkspace } from './speech-workspace';

export type LiveMode = 'speech' | 'sign' | 'captions';

const modes = [
  { value: 'speech', label: 'Speech to signing' },
  { value: 'sign', label: 'Signing to text' },
  { value: 'captions', label: 'Captions only' },
] as const;

export function LivePage({ initialMode }: { initialMode: LiveMode }) {
  const [mode, setMode] = useState<LiveMode>(initialMode);
  return (
    <>
      <header className="page-head">
        <PageTitle>Live translation</PageTitle>
        <Segmented label="What to translate" value={mode} options={modes} onChange={setMode} />
      </header>
      {/* A new key ends the old session, so no device stays on when the mode changes. */}
      {mode === 'sign' ? (
        <SignToText />
      ) : (
        <SpeechWorkspace key={mode} captionsOnly={mode === 'captions'} />
      )}
    </>
  );
}
