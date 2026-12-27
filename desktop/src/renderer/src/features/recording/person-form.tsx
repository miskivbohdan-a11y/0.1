import type { NewPerson } from '@shared/recording';
import { type FormEvent, useState } from 'react';
import { Button, Dialog, Switch } from '@/components/ui';
import type { Words } from './words';

export function PersonForm({
  words,
  onSave,
  onClose,
}: {
  words: Words;
  onSave: (person: NewPerson) => Promise<void>;
  onClose: () => void;
}) {
  const [agreed, setAgreed] = useState({
    adult: false,
    signed: false,
    train: false,
    show: false,
    share: false,
  });
  const [refused, setRefused] = useState(false);
  const toggle = (name: keyof typeof agreed) => (on: boolean) => {
    setRefused(false);
    setAgreed((current) => ({ ...current, [name]: on }));
  };

  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!agreed.adult || !agreed.signed || !agreed.train) return setRefused(true);
    await onSave({
      isAdult: true,
      consentSignedOn: String(form.get('signedOn')),
      mayTrain: true,
      mayShow: agreed.show,
      mayShare: agreed.share,
      hand: form.get('hand') as NewPerson['hand'],
      region: String(form.get('region') ?? ''),
      learned: form.get('learned') as NewPerson['learned'],
    });
  };

  return (
    <Dialog title={words.formTitle} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <Switch label={words.isAdult} checked={agreed.adult} onChange={toggle('adult')} />
        <Switch
          label={words.signed}
          detail={words.signedDetail}
          checked={agreed.signed}
          onChange={toggle('signed')}
        />
        <Switch label={words.mayTrain} checked={agreed.train} onChange={toggle('train')} />
        <Switch label={words.mayShow} checked={agreed.show} onChange={toggle('show')} />
        <Switch label={words.mayShare} checked={agreed.share} onChange={toggle('share')} />
        <div className="field">
          <label htmlFor="signedOn">{words.signedOn}</label>
          <input
            id="signedOn"
            name="signedOn"
            type="date"
            className="input"
            defaultValue={today}
            max={today}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="hand">{words.hand}</label>
          <select id="hand" name="hand" className="select">
            <option value="right">{words.right}</option>
            <option value="left">{words.left}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="learned">{words.learned}</label>
          <select id="learned" name="learned" className="select" defaultValue="not_said">
            <option value="childhood">{words.childhood}</option>
            <option value="later">{words.later}</option>
            <option value="not_said">{words.notSaid}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="region">{words.region}</label>
          <input id="region" name="region" className="input" maxLength={100} />
        </div>
        {refused && <p role="alert">{words.needsConsent}</p>}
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
