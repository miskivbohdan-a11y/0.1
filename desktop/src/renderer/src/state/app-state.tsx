import type { EngineState } from '@shared/ipc';
import type { Settings, SettingsPatch } from '@shared/settings';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EngineApi } from '@/lib/engine-api';
import type { Languages, ModelStatus, SignLanguage, SpokenLanguage } from '@/lib/engine-types';

export type Notice = { id: number; tone: 'info' | 'success' | 'problem'; text: string };

type AppState = {
  engine: EngineState;
  /** Null until the engine is running. */
  api: EngineApi | null;
  settings: Settings;
  updateSettings: (patch: SettingsPatch) => void;
  languages: Languages;
  models: ModelStatus[];
  /** Reloads languages and models after something was installed or removed. */
  refresh: () => Promise<void>;
  demo: boolean;
  setDemo: (on: boolean) => void;
  notices: Notice[];
  notify: (tone: Notice['tone'], text: string) => void;
  dismissNotice: (id: number) => void;
};

const Context = createContext<AppState | null>(null);
const noLanguages: Languages = { spoken: [], sign: [], problems: [] };
const NOTICE_MS = 8000;

export function useApp(): AppState {
  const state = useContext(Context);
  if (!state) throw new Error('useApp must be used inside AppStateProvider');
  return state;
}

export function AppStateProvider({
  initialSettings,
  children,
}: {
  initialSettings: Settings;
  children: ReactNode;
}) {
  const [engine, setEngine] = useState<EngineState>({ status: 'starting' });
  const [settings, setSettings] = useState(initialSettings);
  const [languages, setLanguages] = useState(noLanguages);
  const [models, setModels] = useState<ModelStatus[]>([]);
  // Demo mode is never remembered, so nobody opens the app and mistakes samples for results.
  const [demo, setDemo] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const nextNotice = useRef(1);

  useEffect(() => {
    void window.gestura.engine.state().then(setEngine);
    const stopEngine = window.gestura.engine.onState(setEngine);
    const stopSettings = window.gestura.settings.onChange(setSettings);
    return () => {
      stopEngine();
      stopSettings();
    };
  }, []);

  const baseUrl = engine.status === 'ready' ? engine.baseUrl : null;
  const token = engine.status === 'ready' ? engine.token : null;
  const api = useMemo(
    () => (baseUrl && token ? new EngineApi(baseUrl, token) : null),
    [baseUrl, token],
  );

  const notify = useCallback((tone: Notice['tone'], text: string) => {
    const id = nextNotice.current++;
    setNotices((current) => [...current.slice(-3), { id, tone, text }]);
    // Problems stay until dismissed, because reading speed differs.
    if (tone !== 'problem') {
      setTimeout(() => setNotices((all) => all.filter((n) => n.id !== id)), NOTICE_MS);
    }
  }, []);
  const dismissNotice = useCallback(
    (id: number) => setNotices((current) => current.filter((n) => n.id !== id)),
    [],
  );

  const refresh = useCallback(async () => {
    if (!api) return;
    const [nextLanguages, nextModels] = await Promise.all([api.languages(), api.models()]);
    setLanguages(nextLanguages);
    setModels(nextModels);
  }, [api]);

  useEffect(() => {
    refresh().catch(() => {}); // The engine state already tells the user what is wrong.
  }, [refresh]);

  const installing = models.some((m) => m.state === 'downloading' || m.state === 'installing');
  useEffect(() => {
    if (!api || !installing) return;
    const timer = setInterval(async () => {
      try {
        const next = await api.models();
        setModels(next);
        for (const model of next) {
          const before = models.find((m) => m.entry.id === model.entry.id);
          if (before?.state === model.state) continue;
          if (model.state === 'installed') {
            notify('success', `${model.entry.name} is installed.`);
            void refresh();
          } else if (model.state === 'failed') {
            notify('problem', `${model.entry.name}: ${model.error}`);
          }
        }
      } catch {
        // Try again on the next tick.
      }
    }, 700);
    return () => clearInterval(timer);
  }, [api, installing, models, notify, refresh]);

  const updateSettings = useCallback(
    (patch: SettingsPatch) => {
      setSettings((current) => ({ ...current, ...patch }));
      window.gestura.settings.update(patch).catch(() => {
        notify('problem', 'This setting could not be saved.');
        void window.gestura.settings.get().then(setSettings);
      });
    },
    [notify],
  );

  const value = useMemo(
    () => ({
      engine,
      api,
      settings,
      updateSettings,
      languages,
      models,
      refresh,
      demo,
      setDemo,
      notices,
      notify,
      dismissNotice,
    }),
    [
      engine,
      api,
      settings,
      updateSettings,
      languages,
      models,
      refresh,
      demo,
      notices,
      notify,
      dismissNotice,
    ],
  );
  return <Context value={value}>{children}</Context>;
}

export function useSpokenLanguage(id: string): SpokenLanguage | undefined {
  return useApp().languages.spoken.find((language) => language.id === id);
}

export function useSignLanguage(id: string): SignLanguage | undefined {
  return useApp().languages.sign.find((language) => language.id === id);
}
