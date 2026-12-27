import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { Button } from './ui';

/** Text entry that also works while the microphone is off or missing. Enter sends. */
export function TypeForm({
  label,
  placeholder,
  action,
  lang,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  action: string;
  lang?: string;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const send = () => {
    if (!text.trim()) return;
    onSubmit(text.trim());
    setText('');
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };
  return (
    <form
      className="type-form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        send();
      }}
    >
      <textarea
        className="input"
        rows={1}
        maxLength={2000}
        aria-label={label}
        placeholder={placeholder}
        lang={lang}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <Button type="submit" disabled={!text.trim()}>
        {action}
      </Button>
    </form>
  );
}
