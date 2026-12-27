import type { RecordingState } from '@shared/recording';
import type { TrainingState } from '@shared/training';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { SignSelect } from '@/components/language-select';
import { Empty, Notice, PageTitle, Segmented } from '@/components/ui';
import { type PageLanguage, pageLanguageFor, pageLanguages } from '@/features/recording/words';
import type { RecordingList } from '@/lib/engine-types';
import { useApp } from '@/state/app-state';
import { Material } from './material';
import { MessageTable } from './message-table';
import { collectMessages } from './plan';
import { TrainPanel } from './train-panel';
import { trainingWords } from './words';

type Tab = 'material' | 'messages' | 'train';

export function TrainingPage() {
  const { api, settings, updateSettings, demo } = useApp();
  const signLanguage = settings.signSource;
  const [lists, setLists] = useState<RecordingList[]>([]);
  const [state, setState] = useState<TrainingState | null>(null);
  const [films, setFilms] = useState<RecordingState | null>(null);
  const [chosenLanguage, setChosenLanguage] = useState<PageLanguage | null>(null);
  const [tab, setTab] = useState<Tab>('material');

  const reload = useCallback(async () => {
    const [training, recordings] = await Promise.all([
      window.gestura.training.state(),
      window.gestura.recordings.state(),
    ]);
    setState(training);
    setFilms(recordings);
  }, []);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    let current = true;
    api
      ?.recordingLists(signLanguage)
      .then((found) => current && setLists(found))
      .catch(() => current && setLists([]));
    return () => {
      current = false;
    };
  }, [api, signLanguage]);

  const sign = useApp().languages.sign.find((l) => l.id === signLanguage);
  const language = chosenLanguage ?? pageLanguageFor(sign?.written_languages[0]);
  const words = trainingWords[language];
  const messages = useMemo(
    () => collectMessages(lists, state?.messages ?? [], state?.clips ?? [], signLanguage),
    [lists, state, signLanguage],
  );

  let content: ReactNode = null;
  if (demo) content = <Empty title={words.leaveDemo} />;
  else if (state && state.storage !== 'ready') {
    const locked = state.storage === 'locked';
    content = (
      <Notice tone="problem" title={locked ? words.locked : words.unavailable}>
        <p>{locked ? words.lockedText : words.unavailableText}</p>
      </Notice>
    );
  } else if (state && films) {
    const shared = { words, language, signLanguage, messages, state, onChange: reload };
    content = (
      <>
        <div>
          <Segmented
            label={words.title}
            value={tab}
            options={(['material', 'messages', 'train'] as const).map((value) => ({
              value,
              label: words.tabs[value],
            }))}
            onChange={setTab}
          />
        </div>
        {tab === 'material' && (
          <Material key={signLanguage} {...shared} takes={films.takes} people={films.people} />
        )}
        {tab === 'messages' && <MessageTable {...shared} />}
        {tab === 'train' && <TrainPanel key={signLanguage} {...shared} />}
      </>
    );
  }

  return (
    <div className="training" lang={language}>
      <header className="page-head">
        <PageTitle key={language}>{words.title}</PageTitle>
        <div className="row">
          <SignSelect
            label="Sign language to train"
            value={signLanguage}
            onChange={(id) => updateSettings({ signSource: id })}
          />
          <Segmented
            label="Language of this page"
            value={language}
            options={pageLanguages}
            onChange={setChosenLanguage}
          />
        </div>
      </header>
      <p className="page-intro">{words.intro}</p>
      {content}
    </div>
  );
}
