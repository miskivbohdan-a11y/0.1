import { type NewSource, type SourceBasis, sourceBases } from '@shared/training';
import { type FormEvent, useState } from 'react';
import { Button, Dialog, Switch } from '@/components/ui';
import type { Words } from './words';

export function SourceForm({
  words,
  signLanguage,
  onSave,
  onClose,
}: {
  words: Words;
  signLanguage: string;
  onSave: (source: NewSource) => Promise<void>;
  onClose: () => void;
}) {
  const [basis, setBasis] = useState<SourceBasis | ''>('');
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!basis || !checked) return setRefused(true);
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    await onSave({
      title: text('title'),
      creator: text('creator'),
      url: text('url') || null,
      signLanguage,
      basis,
      evidence: text('evidence'),
      rightsChecked: true,
    });
  };

  return (
    <Dialog title={words.addVideo} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <div className="field">
          <label htmlFor="title">{words.sourceTitle}</label>
          <input id="title" name="title" className="input" maxLength={200} required />
        </div>
        <div className="field">
          <label htmlFor="creator">{words.creator}</label>
          <input id="creator" name="creator" className="input" maxLength={200} required />
        </div>
        <div className="field">
          <label htmlFor="url">{words.link}</label>
          <input
            id="url"
            name="url"
            type="url"
            pattern="https://.*"
            placeholder="https://"
            className="input"
            maxLength={2000}
          />
        </div>
        <div className="field">
          <label htmlFor="basis">{words.basis}</label>
          <select
            id="basis"
            className="select"
            value={basis}
            required
            onChange={(event) => setBasis(event.target.value as SourceBasis)}
          >
            <option value="" />
            {sourceBases.map((value) => (
              <option key={value} value={value}>
                {words.bases[value]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="evidence">{words.evidence}</label>
          <input
            id="evidence"
            name="evidence"
            className="input"
            maxLength={500}
            pattern=".*\S.*"
            required={basis === 'permission'}
            aria-describedby="evidence-hint"
          />
          <p id="evidence-hint" className="small muted">
            {words.evidenceHint}
          </p>
        </div>
        <Switch
          label={words.rightsChecked}
          detail={words.rightsDetail}
          checked={checked}
          onChange={(on) => {
            setRefused(false);
            setChecked(on);
          }}
        />
        {refused && <p role="alert">{words.rightsMissing}</p>}
        <div className="row">
          <Button tone="primary" type="submit">
            {words.save}
          </Button>
          <Button onClick={onClose}>{words.cancel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
