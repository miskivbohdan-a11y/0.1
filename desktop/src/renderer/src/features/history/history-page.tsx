import type { HistoryEntry, HistoryStatus } from '@shared/ipc';
import { Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useLanguageNames } from '@/components/language-select';
import { Button, Empty, Notice, PageTitle } from '@/components/ui';
import { formatTime } from '@/lib/labels';
import { useApp } from '@/state/app-state';
import { ClearHistoryButton } from './clear-history';

const PAGE = 50;
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const channelLabel = { speech: 'Spoken', sign: 'Signed', typed: 'Typed' };

export function HistoryPage() {
  const { settings, updateSettings } = useApp();
  const languageName = useLanguageNames();
  const [status, setStatus] = useState<HistoryStatus | null>(null);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);

  const load = useCallback(async () => {
    setStatus(await window.gestura.history.status());
    setEntries(await window.gestura.history.list({ before: null, limit: PAGE }));
  }, []);
  useEffect(() => void load(), [load]);

  const more = async () => {
    const before = entries.at(-1)?.id ?? null;
    const next = await window.gestura.history.list({ before, limit: PAGE });
    setEntries((current) => [...current, ...next]);
  };
  const remove = async (id: number) => {
    await window.gestura.history.remove(id);
    setEntries((current) => current.filter((entry) => entry.id !== id));
    setStatus(await window.gestura.history.status());
  };

  if (!status) return <PageTitle>History</PageTitle>;
  const days = Map.groupBy(entries, (entry) => day.format(entry.createdAt));

  return (
    <>
      <header className="page-head">
        <PageTitle>History</PageTitle>
        {status.count > 0 && <ClearHistoryButton onCleared={() => void load()} />}
      </header>
      {!status.encryptionAvailable ? (
        <Notice title="History is not available on this computer">
          <p>
            Gestura encrypts history with a key kept by your operating system. No secure key storage
            was found, so nothing is saved. On Linux, GNOME Keyring or KWallet provides it.
          </p>
        </Notice>
      ) : (
        !settings.historyEnabled && (
          <Notice title="History is off">
            <p>New sentences are not saved. Turn it on to keep encrypted text on this computer.</p>
            <Button compact onClick={() => updateSettings({ historyEnabled: true })}>
              Turn on history
            </Button>
          </Notice>
        )
      )}
      {status.encryptionAvailable && settings.historyEnabled && entries.length === 0 && (
        <Empty title="Nothing saved yet">
          <p>Sentences from your next conversation appear here. Audio and video are never saved.</p>
        </Empty>
      )}
      {[...days].map(([label, items]) => (
        <section className="section" key={label}>
          <h2>{label}</h2>
          <ul className="list">
            {items.map((entry) => (
              <li key={entry.id} className="history-entry">
                <span className="muted small">{formatTime(entry.createdAt)}</span>
                <div>
                  <p lang={entry.language}>{entry.text}</p>
                  <p className="muted small">
                    {`${channelLabel[entry.channel]}, ${languageName(entry.language)}${entry.edited ? ', corrected by hand' : ''}`}
                  </p>
                </div>
                <Button
                  compact
                  icon={Trash2}
                  aria-label={`Delete: ${entry.text.slice(0, 60)}`}
                  onClick={() => void remove(entry.id)}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {entries.length < status.count && entries.length > 0 && (
        <div>
          <Button onClick={() => void more()}>Show older</Button>
        </div>
      )}
    </>
  );
}
