import type { ChosenVideo } from '@shared/ipc';
import { FileVideo, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Button, Dialog, Switch } from '@/components/ui';
import type { PhraseView, SignLanguage } from '@/lib/engine-types';
import { useApp } from '@/state/app-state';

export function PhraseLibrary({ language }: { language: SignLanguage }) {
  const { api, refresh, notify } = useApp();
  const [phrases, setPhrases] = useState<PhraseView[]>([]);
  const [adding, setAdding] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the count changes when phrases do
  useEffect(() => {
    api
      ?.phrases(language.id)
      .then(setPhrases)
      .catch(() => {});
  }, [api, language.id, language.playable_phrases]);

  const reload = async () => {
    if (api) setPhrases(await api.phrases(language.id));
    await refresh();
  };
  const remove = (id: string) =>
    api
      ?.removePhrase(language.id, id)
      .then(reload)
      .catch((error: Error) => notify('problem', error.message));

  return (
    <div className="section">
      <div className="section-head">
        <h4>{`${language.abbreviation} recordings`}</h4>
        <Button compact icon={Plus} onClick={() => setAdding(true)}>
          Add recording
        </Button>
      </div>
      {phrases.length === 0 ? (
        <p>
          None yet. A recording shows one complete phrase, signed by a person who agreed to it and
          approved by a native signer.
        </p>
      ) : (
        <ul className="plain">
          {phrases.map(({ phrase, playable, user_added }) => (
            <li key={phrase.id} className="row">
              <span>
                <strong>{Object.values(phrase.meanings).flat().join(' / ')}</strong>
                <br />
                <span className="small muted">
                  {`Signed by ${phrase.signer.credit}. ${playable ? `Approved by ${phrase.review.reviewer}.` : 'Draft: not shown until a native signer approves it.'}`}
                </span>
              </span>
              {user_added && (
                <Button
                  compact
                  icon={Trash2}
                  onClick={() => remove(phrase.id)}
                  aria-label={`Remove recording ${phrase.id}`}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <AddRecording
          language={language}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            void reload();
          }}
        />
      )}
    </div>
  );
}

function AddRecording({
  language,
  onClose,
  onAdded,
}: {
  language: SignLanguage;
  onClose: () => void;
  onAdded: () => void;
}) {
  const { languages, notify } = useApp();
  const [video, setVideo] = useState<ChosenVideo | null>(null);
  const [consent, setConsent] = useState(false);
  const [approved, setApproved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const meanings = field('meanings')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (!video) return setProblem('Choose a video file.');
    if (!consent) return setProblem("Recordings need the signer's consent.");
    const result = await window.gestura.phrases.add({
      signLanguage: language.id,
      videoHandle: video.handle,
      id: `phrase-${crypto.randomUUID().slice(0, 8)}`,
      writtenLanguage: field('writtenLanguage'),
      meanings,
      variant: field('variant') || null,
      context: field('context') || null,
      signerCredit: field('signer'),
      consentConfirmed: true,
      consentReference: field('consentReference') || null,
      reviewer: approved ? field('reviewer') : null,
      licence: field('licence'),
    });
    if (!result.ok) return setProblem(result.message);
    notify(
      'success',
      result.value.playable ? 'The recording is ready to use.' : 'Saved as a draft.',
    );
    onAdded();
  };

  return (
    <Dialog title={`Add a ${language.abbreviation} recording`} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <div className="row">
          <Button
            icon={FileVideo}
            onClick={() => void window.gestura.phrases.chooseVideo().then((v) => v && setVideo(v))}
          >
            Choose video
          </Button>
          <span className="small">{video?.fileName ?? 'MP4 or WebM'}</span>
        </div>
        <div className="field">
          <label htmlFor="meanings">What the recording says, one wording per line</label>
          <textarea id="meanings" name="meanings" className="input" rows={3} required />
          <p className="small muted">
            Gestura plays the recording only when a sentence matches one of these completely.
          </p>
        </div>
        <div className="field">
          <label htmlFor="writtenLanguage">Written in</label>
          <select
            id="writtenLanguage"
            name="writtenLanguage"
            className="select"
            defaultValue={language.written_languages[0]}
          >
            {languages.spoken.map((spoken) => (
              <option key={spoken.id} value={spoken.id}>
                {spoken.name}
              </option>
            ))}
          </select>
        </div>
        {language.variants.length > 0 && (
          <div className="field">
            <label htmlFor="variant">Regional variant</label>
            <select id="variant" name="variant" className="select">
              <option value="">Used everywhere</option>
              {language.variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="context">When this phrase fits (optional)</label>
          <input id="context" name="context" className="input" maxLength={500} />
        </div>
        <div className="field">
          <label htmlFor="signer">Signer, as they want to be named</label>
          <input id="signer" name="signer" className="input" required maxLength={200} />
        </div>
        <Switch
          label="The signer agreed to this use"
          detail="They know who will see the recording and how to withdraw it."
          checked={consent}
          onChange={setConsent}
        />
        <div className="field">
          <label htmlFor="consentReference">Where the written consent is kept (optional)</label>
          <input id="consentReference" name="consentReference" className="input" maxLength={300} />
        </div>
        <div className="field">
          <label htmlFor="licence">Licence of the recording</label>
          <input id="licence" name="licence" className="input" required maxLength={200} />
        </div>
        <Switch
          label="A native signer approved it"
          detail="Without approval the recording is kept as a draft and never shown."
          checked={approved}
          onChange={setApproved}
        />
        {approved && (
          <div className="field">
            <label htmlFor="reviewer">Name of the native signer who approved it</label>
            <input id="reviewer" name="reviewer" className="input" required maxLength={200} />
          </div>
        )}
        {problem && <p role="alert">{problem}</p>}
        <div className="row">
          <Button tone="primary" type="submit">
            Save recording
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}
