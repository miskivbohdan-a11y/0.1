import {
  CircleAlert,
  CircleCheck,
  GraduationCap,
  Hand,
  History,
  House,
  Info,
  Languages,
  type LucideIcon,
  MessagesSquare,
  Settings as SettingsIcon,
  Video,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Logo } from '@/components/logo';
import { Button, Icon } from '@/components/ui';
import { ConversationPage } from '@/features/conversation/conversation-page';
import { DashboardPage } from '@/features/dashboard/dashboard-page';
import { HistoryPage } from '@/features/history/history-page';
import { LanguagesPage } from '@/features/languages/languages-page';
import { type LiveMode, LivePage } from '@/features/live/live-page';
import { RecordingPage } from '@/features/recording/recording-page';
import { SettingsPage } from '@/features/settings/settings-page';
import { TrainingPage } from '@/features/training/training-page';
import { useApp } from '@/state/app-state';
import { type Navigate, NavigationContext, type PageId } from '@/state/navigation';

const pages: { id: PageId; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: House },
  { id: 'live', label: 'Live translation', icon: Hand },
  { id: 'conversation', label: 'Conversation', icon: MessagesSquare },
  { id: 'languages', label: 'Languages', icon: Languages },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
  { id: 'recording', label: 'Record phrases', icon: Video },
  { id: 'training', label: 'Train', icon: GraduationCap },
];

export function App() {
  const { demo, setDemo } = useApp();
  const [page, setPage] = useState<PageId>('dashboard');
  const [liveMode, setLiveMode] = useState<LiveMode>('speech');
  useAppearance();

  const navigate = useCallback<Navigate>((next, options) => {
    if (options?.liveMode) setLiveMode(options.liveMode);
    setPage(next);
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.altKey ? pages[Number(event.key) - 1] : undefined;
      if (target) {
        event.preventDefault();
        navigate(target.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const workspace = ['live', 'conversation', 'recording'].includes(page);
  return (
    <NavigationContext value={navigate}>
      <div className="shell">
        <a className="skip-link" href="#content">
          Skip to content
        </a>
        {demo && (
          <div className="demo-banner" role="status">
            <span>Demo mode: everything you see is sample text. Nothing is being translated.</span>
            <button type="button" className="link" onClick={() => setDemo(false)}>
              Leave demo
            </button>
          </div>
        )}
        <nav className="nav" aria-label="Main">
          <div className="brand">
            <Logo />
            <span>Gestura</span>
          </div>
          <ul>
            {pages.map(({ id, label, icon }) => (
              <li key={id}>
                <button
                  type="button"
                  className="nav-item"
                  aria-current={page === id ? 'page' : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon of={icon} />
                  {label}
                </button>
              </li>
            ))}
          </ul>
          <EngineStatus />
        </nav>
        <main id="content" className={`page ${workspace ? 'fixed' : ''}`} tabIndex={-1}>
          <EngineProblem />
          <ErrorBoundary key={page}>
            {page === 'dashboard' && <DashboardPage />}
            {page === 'live' && <LivePage key={liveMode} initialMode={liveMode} />}
            {page === 'conversation' && <ConversationPage />}
            {page === 'languages' && <LanguagesPage />}
            {page === 'history' && <HistoryPage />}
            {page === 'settings' && <SettingsPage />}
            {page === 'recording' && <RecordingPage />}
            {page === 'training' && <TrainingPage />}
          </ErrorBoundary>
        </main>
      </div>
      <Notices />
    </NavigationContext>
  );
}

function useAppearance() {
  const { settings } = useApp();
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const dark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark);
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.contrast = settings.highContrast ? 'high' : 'normal';
    root.dataset.motion = settings.reduceMotion ? 'reduced' : 'normal';
    root.style.fontSize = `${settings.textScale * 100}%`;
  }, [
    settings.theme,
    settings.highContrast,
    settings.reduceMotion,
    settings.textScale,
    systemDark,
  ]);
}

function EngineStatus() {
  const { engine } = useApp();
  const text = {
    starting: 'Engine is starting',
    ready: 'Working offline',
    failed: 'Engine stopped',
  }[engine.status];
  const tone = { starting: '', ready: 'good', failed: 'bad' }[engine.status];
  return (
    <div className="nav-foot">
      <div className="engine-state small" role="status">
        <span className={`dot ${tone}`} aria-hidden />
        <span className="engine-text">{text}</span>
      </div>
    </div>
  );
}

function EngineProblem() {
  const { engine } = useApp();
  if (engine.status !== 'failed') return null;
  return (
    <div className="notice problem" role="alert">
      <Icon of={CircleAlert} />
      <div>
        <p className="notice-title">Speech and translation are not available</p>
        <p>{engine.message}</p>
        <Button compact onClick={() => void window.gestura.engine.restart()}>
          Start again
        </Button>
      </div>
    </div>
  );
}

const noticeIcon = { info: Info, success: CircleCheck, problem: CircleAlert };

function Notices() {
  const { notices, dismissNotice } = useApp();
  return (
    <div className="notices" role="status" aria-live="polite">
      {notices.map((notice) => (
        <div key={notice.id} className={`notice ${notice.tone}`}>
          <Icon of={noticeIcon[notice.tone]} />
          <p>{notice.text}</p>
          <Button compact aria-label="Close message" onClick={() => dismissNotice(notice.id)}>
            <Icon of={X} />
          </Button>
        </div>
      ))}
    </div>
  );
}
