import { CircleHelp, Volume2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { formatTime, reasonText } from '@/lib/labels';
import type { Transcript, Utterance } from '@/sessions/transcript';
import { useSpokenLanguage } from '@/state/app-state';
import { useLanguageNames } from './language-select';
import { Button, DemoTag, Icon } from './ui';

type Props = {
  utterance: Utterance;
  transcript: Transcript;
  onAskRepeat?: () => void;
  onSpeak?: () => void;
  speaking?: boolean;
  showLanguage?: boolean;
};

/** One sentence. Unclear ones ask for confirmation before anything else happens with them. */
export function UtteranceView({
  utterance,
  transcript,
  onAskRepeat,
  onSpeak,
  speaking,
  showLanguage,
}: Props) {
  const language = useSpokenLanguage(utterance.language);
  const languageName = useLanguageNames();
  const [editing, setEditing] = useState(false);
  const unsupported = utterance.reasons.includes('language_not_supported');

  if (utterance.state === 'unconfirmed') {
    return (
      <div className="utterance unconfirmed">
        <p className="question">
          <Icon of={CircleHelp} />
          {unsupported ? 'Not understood' : 'Is this right?'}
        </p>
        {editing ? (
          <EditForm
            utterance={utterance}
            onSave={(text) => transcript.confirm(utterance, text)}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            {utterance.text && (
              <p className="utterance-text" lang={language?.locale}>
                {utterance.text}
              </p>
            )}
            <p className="small">
              {utterance.reasons.map((reason) => reasonText[reason]).join(' ')}
              {utterance.confidence !== null &&
                ` Confidence ${Math.round(utterance.confidence * 100)}%.`}
            </p>
            <div className="row">
              {utterance.text && (
                <>
                  <Button compact tone="primary" onClick={() => transcript.confirm(utterance)}>
                    Yes, use it
                  </Button>
                  <Button compact onClick={() => setEditing(true)}>
                    Correct it
                  </Button>
                </>
              )}
              {onAskRepeat && (
                <Button
                  compact
                  onClick={() => {
                    transcript.remove(utterance.key);
                    onAskRepeat();
                  }}
                >
                  Ask to repeat
                </Button>
              )}
              <Button compact onClick={() => transcript.remove(utterance.key)}>
                Remove
              </Button>
            </div>
          </>
        )}
        {utterance.demo && <DemoTag />}
      </div>
    );
  }

  return (
    <div className="utterance">
      <p className="utterance-text" lang={language?.locale}>
        {utterance.text}
      </p>
      <div className="utterance-meta">
        <span>{formatTime(utterance.at)}</span>
        {showLanguage && <span>{languageName(utterance.language)}</span>}
        {utterance.edited && <span>Corrected by hand</span>}
        {utterance.demo && <DemoTag />}
        {onSpeak && (
          <Button compact icon={Volume2} onClick={onSpeak} disabled={speaking}>
            {speaking ? 'Speaking' : 'Speak'}
          </Button>
        )}
      </div>
    </div>
  );
}

function EditForm({
  utterance,
  onSave,
  onCancel,
}: {
  utterance: Utterance;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(utterance.text);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) onSave(text);
  };
  return (
    <form onSubmit={submit} className="type-form">
      <textarea
        className="input"
        aria-label="Corrected text"
        value={text}
        rows={2}
        // biome-ignore lint/a11y/noAutofocus: the person just pressed "Correct it"
        autoFocus
        onChange={(event) => setText(event.target.value)}
      />
      <div className="row">
        <Button compact tone="primary" type="submit" disabled={!text.trim()}>
          Save
        </Button>
        <Button compact onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
