import type { NewPerson, RecordingState } from '@shared/recording';
import { Download, Trash2, UserPlus } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { SignSelect } from '@/components/language-select';
import { Button, Dialog, Empty, Notice, PageTitle, Segmented } from '@/components/ui';
import type { RecordingList } from '@/lib/engine-types';
import { useApp } from '@/state/app-state';
import { PersonForm } from './person-form';
import { Studio } from './studio';
import { type PageLanguage, pageLanguageFor, pageLanguages, pageWords } from './words';

export function RecordingPage() {
  const { api, settings, updateSettings, demo, notify } = useApp();
  const signLanguage = settings.signSource;
  const [lists, setLists] = useState<RecordingList[] | null>(null);
  const [state, setState] = useState<RecordingState | null>(null);
  const [chosenLanguage, setChosenLanguage] = useState<PageLanguage | null>(null);
  const [personId, setPersonId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'person' | 'withdraw' | 'export' | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => setState(await window.gestura.recordings.state()), []);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    let current = true;
    setLists(null);
    api
      ?.recordingLists(signLanguage)
      .then((found) => current && setLists(found))
      .catch(() => current && setLists([]));
    return () => {
      current = false;
    };
  }, [api, signLanguage]);

  const list = lists?.[0];
  const language = chosenLanguage ?? pageLanguageFor(list?.written_language);
  const words = pageWords[language];
  const person = state?.people.find((p) => p.id === personId);

  const addPerson = async (input: NewPerson) => {
    const id = await window.gestura.recordings.addPerson(input);
    await reload();
    setPersonId(id);
    setDialog(null);
    notify('success', words.personAdded(`P${String(id).padStart(3, '0')}`));
  };
  const withdraw = async () => {
    if (!person) return;
    setBusy(true);
    try {
      await window.gestura.recordings.removePerson(person.id);
      setPersonId(null);
      setDialog(null);
      await reload();
      notify('success', words.withdrawn(person.code));
      if (person.exported) notify('problem', words.withdrawExported(person.code));
    } finally {
      setBusy(false);
    }
  };
  const exportAll = async () => {
    setBusy(true);
    try {
      const result = await window.gestura.recordings.export();
      if (!result) return;
      setDialog(null);
      await reload();
      notify('success', words.exported(result.takes, result.folder));
    } catch (error) {
      notify('problem', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  let content: ReactNode = null;
  if (demo) content = <Empty title={words.leaveDemo} />;
  else if (state && state.storage !== 'ready') {
    const locked = state.storage === 'locked';
    content = (
      <Notice tone="problem" title={locked ? words.locked : words.unavailable}>
        <p>{locked ? words.lockedText : words.unavailableText}</p>
      </Notice>
    );
  } else if (state && lists && !list) {
    content = (
      <Empty title={words.noList}>
        <p>{words.noListText}</p>
      </Empty>
    );
  } else if (state && list) {
    content = (
      <>
        <div className="row people">
          <select
            className="select"
            aria-label={words.person}
            value={personId ?? ''}
            onChange={(event) => setPersonId(Number(event.target.value) || null)}
          >
            <option value="">{words.choosePerson}</option>
            {state.people.map(({ id, code }) => (
              <option key={id} value={id}>
                {code}
              </option>
            ))}
          </select>
          <Button icon={UserPlus} onClick={() => setDialog('person')}>
            {words.addPerson}
          </Button>
          {person && (
            <Button icon={Trash2} onClick={() => setDialog('withdraw')}>
              {words.withdraw}
            </Button>
          )}
          {state.takes.length > 0 && (
            <Button icon={Download} onClick={() => setDialog('export')}>
              {words.export}
            </Button>
          )}
        </div>
        {list.review.status !== 'approved' && <Notice title={words.draft} />}
        {person ? (
          <Studio
            // A new person starts with the camera off and their own progress.
            key={`${person.id}-${list.id}`}
            list={list}
            person={person}
            takes={state.takes}
            language={language}
            onChange={reload}
          />
        ) : (
          <Empty title={words.noPeople}>
            <p>{words.noPeopleText}</p>
          </Empty>
        )}
      </>
    );
  }

  return (
    <div className="recording" lang={language}>
      <header className="page-head">
        <PageTitle key={language}>{words.title}</PageTitle>
        <div className="row">
          <SignSelect
            label="Sign language to record"
            value={signLanguage}
            disabled={false}
            onChange={(id) => updateSettings({ signSource: id })}
          />
          <Segmented
            label={words.pageLanguage}
            value={language}
            options={pageLanguages}
            onChange={setChosenLanguage}
          />
        </div>
      </header>
      <p className="page-intro">{words.intro}</p>
      {content}
      {dialog === 'person' && (
        <PersonForm words={words} onSave={addPerson} onClose={() => setDialog(null)} />
      )}
      {dialog === 'withdraw' && person && (
        <Dialog title={words.withdrawTitle(person.code)} onClose={() => setDialog(null)}>
          <div className="section">
            <p>{words.withdrawText}</p>
            {person.exported && <p>{words.withdrawExported(person.code)}</p>}
            <div className="row">
              <Button tone="danger" disabled={busy} onClick={() => void withdraw()}>
                {words.withdraw}
              </Button>
              <Button onClick={() => setDialog(null)}>{words.cancel}</Button>
            </div>
          </div>
        </Dialog>
      )}
      {dialog === 'export' && (
        <Dialog title={words.export} onClose={() => setDialog(null)}>
          <div className="section">
            <p>{words.exportWarning}</p>
            <div className="row">
              <Button tone="primary" disabled={busy} onClick={() => void exportAll()}>
                {words.exportGo}
              </Button>
              <Button onClick={() => setDialog(null)}>{words.cancel}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
