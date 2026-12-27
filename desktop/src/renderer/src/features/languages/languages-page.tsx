import { ChevronRight, FolderOpen, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { InstallButton } from '@/components/capability-status';
import { Button, Icon, Notice, PageTitle, Segmented, StatusBadge } from '@/components/ui';
import type {
  Capability,
  CapabilityView,
  DatasetReference,
  Evaluation,
  ModelStatus,
  SignLanguage,
  SpokenLanguage,
} from '@/lib/engine-types';
import { capabilityLabel, formatBytes, readinessLabel } from '@/lib/labels';
import { useApp } from '@/state/app-state';
import { PhraseLibrary } from './phrase-library';

const tabs = [
  { value: 'sign', label: 'Sign languages' },
  { value: 'spoken', label: 'Spoken languages' },
  { value: 'models', label: 'Models and voices' },
] as const;

export function LanguagesPage() {
  const { languages, refresh, notify } = useApp();
  const [tab, setTab] = useState<(typeof tabs)[number]['value']>('sign');

  const importPack = async () => {
    const result = await window.gestura.packs.importFolder();
    if (!result.ok) notify('problem', `The language pack was not added. ${result.message}`);
    else if (result.value) {
      notify('success', `${result.value.name} was added.`);
      await refresh();
    }
  };

  return (
    <>
      <header className="page-head">
        <PageTitle>Languages</PageTitle>
        <Button icon={FolderOpen} onClick={() => void importPack()}>
          Add language pack
        </Button>
      </header>
      <p className="page-intro">
        Sign languages are complete languages with their own grammar. Each one needs its own
        recordings and models, so support differs from language to language.
      </p>
      <div>
        <Segmented label="Show" value={tab} options={tabs} onChange={setTab} />
      </div>
      {languages.problems.length > 0 && (
        <Notice tone="problem" title="Some language packs could not be loaded">
          <ul>
            {languages.problems.map((problem) => (
              <li key={problem.location}>{`${problem.location}: ${problem.message}`}</li>
            ))}
          </ul>
        </Notice>
      )}
      {tab === 'models' ? (
        <Models />
      ) : (
        <section>
          <h2 className="visually-hidden">{tabs.find((t) => t.value === tab)?.label}</h2>
          <ul className="list">
            {tab === 'sign'
              ? languages.sign.map((language) => (
                  <LanguageItem key={language.id} kind="sign" language={language}>
                    <SignDetails language={language} />
                  </LanguageItem>
                ))
              : languages.spoken.map((language) => (
                  <LanguageItem key={language.id} kind="spoken" language={language}>
                    <Notes capabilities={Object.values(language.capabilities)} />
                  </LanguageItem>
                ))}
          </ul>
        </section>
      )}
    </>
  );
}

function LanguageItem({
  kind,
  language,
  children,
}: {
  kind: 'spoken' | 'sign';
  language: SpokenLanguage | SignLanguage;
  children: ReactNode;
}) {
  const { api, refresh, notify } = useApp();
  // Two steps always work together, so one line stands for both.
  const shown: Capability[] =
    kind === 'sign' ? ['text_to_sign', 'sign_to_text'] : ['speech_recognition', 'speech_synthesis'];
  const views = shown.map(
    (name) => (language.capabilities as Record<Capability, CapabilityView>)[name],
  );
  const remove = () =>
    api
      ?.removePack(kind, language.id)
      .then(refresh)
      .catch((error: Error) => notify('problem', error.message));

  return (
    <li>
      <details className="language">
        <summary>
          <Icon of={ChevronRight} />
          <div>
            <h3>{language.name}</h3>
            <p className="muted small" lang={language.id}>
              {language.endonym}
            </p>
          </div>
          <div className="capabilities small">
            {views.map((view) => (
              <div key={view.capability}>
                <span>{`${capabilityLabel[view.capability]}: ${readinessLabel[view.readiness].toLowerCase()}`}</span>
                <StatusBadge status={view.status} />
              </div>
            ))}
          </div>
        </summary>
        <div className="details">
          {children}
          {language.variants.length > 0 && (
            <div>
              <h4>Regional variants</h4>
              <p>{language.variants.map((variant) => variant.name).join(', ')}</p>
            </div>
          )}
          <Evaluations evaluations={language.evaluations} />
          <Datasets datasets={language.datasets} />
          <p className="muted small">
            {`Language pack ${language.pack_version}, code ${language.iso_639_3}${language.user_installed ? ', added by you' : ''}`}
          </p>
          {language.user_installed && (
            <div>
              <Button compact tone="danger" icon={Trash2} onClick={remove}>
                Remove this language pack
              </Button>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

function Notes({ capabilities }: { capabilities: CapabilityView[] }) {
  return (
    <dl className="facts">
      {capabilities.map((view) => (
        <div key={view.capability} style={{ display: 'contents' }}>
          <dt>{capabilityLabel[view.capability]}</dt>
          <dd>{view.notes}</dd>
        </div>
      ))}
    </dl>
  );
}

function SignDetails({ language }: { language: SignLanguage }) {
  return (
    <>
      <p>{language.linguistic_notes}</p>
      <Notes capabilities={Object.values(language.capabilities)} />
      <PhraseLibrary language={language} />
    </>
  );
}

function Evaluations({ evaluations }: { evaluations: Evaluation[] }) {
  if (evaluations.length === 0) {
    return (
      <div>
        <h4>Test results</h4>
        <p>Nobody has tested the quality for this language yet.</p>
      </div>
    );
  }
  return (
    <div>
      <h4>Test results</h4>
      <table className="table small">
        <thead>
          <tr>
            <th>Model</th>
            <th>Measured</th>
            <th>Result</th>
            <th>Tested with</th>
          </tr>
        </thead>
        <tbody>
          {evaluations.map((e) => (
            <tr key={`${e.model}-${e.metric}-${e.dataset}`}>
              <td>{e.model}</td>
              <td>{e.metric === 'wer' ? 'Wrong words' : e.metric}</td>
              <td>{`${e.value}${e.unit}`}</td>
              <td>{`${e.samples} sentences from ${e.dataset}. ${e.conditions}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const commercial = {
  allowed: 'Commercial use allowed',
  not_allowed: 'No commercial use',
  unknown: 'Commercial use unclear',
};

function Datasets({ datasets }: { datasets: DatasetReference[] }) {
  if (datasets.length === 0) return null;
  return (
    <div>
      <h4>Known research data for this language</h4>
      <p className="muted small">Listed for developers. None of it is included in Gestura.</p>
      <ul className="plain">
        {datasets.map((dataset) => (
          <li key={dataset.name}>
            {dataset.url ? (
              <button
                type="button"
                className="link"
                onClick={() => void window.gestura.app.openExternal(dataset.url as string)}
              >
                {dataset.name}
              </button>
            ) : (
              <strong>{dataset.name}</strong>
            )}
            <p>{dataset.content}</p>
            <p className="small muted">
              {`${dataset.licence}${/[.]$/.test(dataset.licence) ? '' : '.'} ${commercial[dataset.commercial_use]}.${dataset.licence_confirmed ? '' : ' Licence not yet confirmed at the source.'}${dataset.notes ? ` ${dataset.notes}` : ''}`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

const licenceUse = {
  allowed: '',
  not_allowed: 'No commercial use.',
  review_required: 'Check the licence before commercial use.',
};

function Models() {
  const { models } = useApp();
  const groups = [
    { kind: 'speech_recognition', title: 'Speech to text' },
    { kind: 'speech_synthesis', title: 'Voices' },
  ] as const;
  return groups.map(({ kind, title }) => (
    <section className="section" key={kind}>
      <h2>{title}</h2>
      <ul className="list">
        {models
          .filter((model) => model.entry.kind === kind)
          .map((model) => (
            <ModelItem key={model.entry.id} model={model} />
          ))}
      </ul>
    </section>
  ));
}

function ModelItem({ model }: { model: ModelStatus }) {
  const { api, languages, refresh, notify } = useApp();
  const { entry } = model;
  const names = entry.languages.map(
    (id) => languages.spoken.find((language) => language.id === id)?.name ?? id,
  );
  const remove = () =>
    api
      ?.removeModel(entry.id)
      .then(() => {
        notify('info', `${entry.name} was removed.`);
        return refresh();
      })
      .catch((error: Error) => notify('problem', error.message));

  return (
    <li className="model">
      <div>
        <h3>{entry.name}</h3>
        <p>{entry.summary}</p>
        <p className="small muted">{names.join(', ')}</p>
        <p className="small muted">
          {[
            `Licence: ${entry.licence.name}.`,
            entry.licence.notes,
            licenceUse[entry.licence.commercial_use],
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
        {model.error && <p role="alert">{model.error}</p>}
      </div>
      {model.state === 'installed' ? (
        <div className="row">
          <span className="small">{`Installed, ${formatBytes(model.installed_bytes)}`}</span>
          <Button compact icon={Trash2} onClick={remove} aria-label={`Remove ${entry.name}`}>
            Remove
          </Button>
        </div>
      ) : (
        <InstallButton modelId={entry.id} />
      )}
    </li>
  );
}
