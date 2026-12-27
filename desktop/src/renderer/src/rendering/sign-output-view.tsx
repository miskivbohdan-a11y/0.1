import { Button, DemoTag, Empty, Notice } from '@/components/ui';
import type { Reason, SignLanguage } from '@/lib/engine-types';
import type { Utterance } from '@/sessions/transcript';
import { useSpokenLanguage } from '@/state/app-state';
import { HumanRecordingPlayer } from './human-recording';
import type { SignOutput } from './use-sign-output';

function explain(reason: Reason | null, abbreviation: string): { title: string; detail: string } {
  switch (reason) {
    case 'no_recordings':
      return {
        title: `No ${abbreviation} recordings yet`,
        detail: `Gestura shows signing only from approved recordings of human signers. Add some under Languages.`,
      };
    case 'no_phrase_match':
      return {
        title: 'No recording says this',
        detail: `Gestura cannot translate free text into ${abbreviation}. It does not join single signs together, because that would not be ${abbreviation}.`,
      };
    default:
      return { title: 'This could not be signed', detail: 'Try other words or show the text.' };
  }
}

/** Shows sign output of any kind. New kinds, such as a reviewed avatar, are added here. */
export function SignOutputView({
  output,
  language,
  onChoose,
}: {
  output: SignOutput;
  language: SignLanguage | undefined;
  /** The user picked one of the similar phrases instead. */
  onChoose: (source: Utterance, meaning: string) => void;
}) {
  const abbreviation = language?.abbreviation ?? 'signing';
  if (output.state === 'empty') {
    return (
      <Empty title="Signed videos appear here">
        <p>Start speaking or type a sentence.</p>
      </Empty>
    );
  }
  if (output.state === 'demo') {
    return (
      <>
        <div className="stage demo-card">
          <div className="stage-message">
            <strong>A recorded signer would appear here</strong>
            <span>This is a placeholder. No signing is shown in the demo.</span>
          </div>
        </div>
        <SourceText source={output.source} />
        <div>
          <DemoTag />
        </div>
      </>
    );
  }
  if (output.state === 'working') return <SourceText source={output.source} />;
  if (output.state === 'failed') {
    return (
      <>
        <SourceText source={output.source} />
        <Notice tone="problem" title="Signing could not be shown">
          <p>{output.message}</p>
        </Notice>
      </>
    );
  }

  const { outcome, source } = output;
  if (outcome.status === 'ok' && outcome.output) {
    return (
      <>
        <HumanRecordingPlayer recording={outcome.output} />
        <SourceText source={source} />
      </>
    );
  }
  if (outcome.suggestions.length > 0) {
    return (
      <>
        <SourceText source={source} />
        <Notice title="No recording says exactly this">
          <p>These are similar, but may mean something different. Choose one only if it fits.</p>
          <div className="suggestions">
            {outcome.suggestions.map((suggestion) => (
              <Button
                key={suggestion.phrase_id}
                onClick={() => onChoose(source, suggestion.meaning)}
              >
                {suggestion.meaning}
              </Button>
            ))}
          </div>
        </Notice>
      </>
    );
  }
  const { title, detail } = explain(outcome.reason, abbreviation);
  return (
    <>
      <SourceText source={source} />
      <Notice title={title}>
        <p>{detail}</p>
      </Notice>
    </>
  );
}

/** The written message in large letters. It is always there, whatever happens with signing. */
function SourceText({ source }: { source: Utterance }) {
  const language = useSpokenLanguage(source.language);
  return (
    <p className="big-text" lang={language?.locale}>
      {source.text}
    </p>
  );
}
