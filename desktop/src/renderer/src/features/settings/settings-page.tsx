import type { AppInfo, AppMetrics, HistoryStatus, MediaKind, MediaStatus } from '@shared/ipc';
import type { Settings } from '@shared/settings';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button, PageTitle, Select, Switch } from '@/components/ui';
import type { EngineMetrics } from '@/lib/engine-types';
import { formatBytes, formatDuration } from '@/lib/labels';
import { useApp } from '@/state/app-state';
import { ClearHistoryButton } from '../history/clear-history';

export function SettingsPage() {
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <div className="settings">
        <Appearance />
        <Speech />
        <Privacy />
        <Devices />
        <Shortcuts />
        <Performance />
        <About />
      </div>
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      <h2>{title}</h2>
      <ul className="list">{children}</ul>
    </section>
  );
}

function Appearance() {
  const { settings, updateSettings } = useApp();
  return (
    <Group title="Appearance">
      <li>
        <Select
          label="Theme"
          value={settings.theme}
          onChange={(event) => updateSettings({ theme: event.target.value as Settings['theme'] })}
        >
          <option value="system">Same as computer</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </Select>
        <Select
          label="Text size"
          value={String(settings.textScale)}
          onChange={(event) => updateSettings({ textScale: Number(event.target.value) })}
        >
          {[1, 1.15, 1.3, 1.5, 1.75, 2].map((scale) => (
            <option key={scale} value={scale}>{`${Math.round(scale * 100)}%`}</option>
          ))}
        </Select>
      </li>
      <li>
        <Switch
          label="High contrast"
          checked={settings.highContrast}
          onChange={(highContrast) => updateSettings({ highContrast })}
        />
      </li>
      <li>
        <Switch
          label="No animations"
          detail="Your computer's setting is always respected as well."
          checked={settings.reduceMotion}
          onChange={(reduceMotion) => updateSettings({ reduceMotion })}
        />
      </li>
    </Group>
  );
}

function Speech() {
  const { settings, updateSettings, models, languages } = useApp();
  const installed = models.filter((m) => m.state === 'installed');
  const recognisers = installed.filter((m) => m.entry.kind === 'speech_recognition');
  const voices = installed.filter((m) => m.entry.kind === 'speech_synthesis');
  return (
    <Group title="Speech">
      <li>
        <Select
          label="Speech model"
          value={settings.recognitionModel ?? ''}
          onChange={(event) => updateSettings({ recognitionModel: event.target.value || null })}
        >
          <option value="">Best installed model</option>
          {recognisers.map(({ entry }) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </Select>
      </li>
      <li>
        {languages.spoken.map((language) => {
          const options = voices
            .filter((voice) => voice.entry.languages.includes(language.id))
            .flatMap(({ entry }) => {
              const speakers = Object.keys(entry.speakers);
              const [group, ...rest] = entry.name.split(': ');
              return speakers.length > 0
                ? speakers.map((name) => ({
                    value: `${entry.id}#${name}`,
                    label: name.charAt(0).toUpperCase() + name.slice(1),
                  }))
                : [{ value: entry.id, label: rest.join(': ') || group }];
            });
          if (options.length === 0) return null;
          return (
            <Select
              key={language.id}
              label={`${language.name} voice`}
              value={settings.voices[language.id] ?? options[0]?.value}
              onChange={(event) =>
                updateSettings({
                  voices: { ...settings.voices, [language.id]: event.target.value },
                })
              }
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          );
        })}
        {voices.length === 0 && <p className="muted">No voices are installed yet.</p>}
        <Select
          label="Speaking speed"
          value={String(settings.speechRate)}
          onChange={(event) => updateSettings({ speechRate: Number(event.target.value) })}
        >
          <option value="0.75">Slow</option>
          <option value="1">Normal</option>
          <option value="1.25">Fast</option>
        </Select>
      </li>
      <li>
        <Switch
          label="Speak translated signing automatically"
          detail="Only text that is certain or that you confirmed is spoken."
          checked={settings.speakAutomatically}
          onChange={(speakAutomatically) => updateSettings({ speakAutomatically })}
        />
      </li>
    </Group>
  );
}

const accessText = {
  ask: 'Not decided. Gestura asks before the first use.',
  granted: 'Allowed. It is on only while a session runs.',
  denied: 'Not allowed.',
  blocked: "Blocked in your computer's privacy settings.",
};

function Privacy() {
  const { settings, updateSettings } = useApp();
  const [media, setMedia] = useState<MediaStatus | null>(null);
  const [history, setHistory] = useState<HistoryStatus | null>(null);
  const loadHistory = useCallback(() => void window.gestura.history.status().then(setHistory), []);
  useEffect(() => {
    void window.gestura.media.status().then(setMedia);
    loadHistory();
  }, [loadHistory]);

  const access = (kind: MediaKind, label: string) => {
    const status = media?.[kind] ?? 'ask';
    return (
      <div className="setting-line">
        <div>
          <p className="switch-label">{label}</p>
          <p className="small muted">{accessText[status]}</p>
        </div>
        <div>
          {status === 'granted' ? (
            <Button
              compact
              onClick={() => void window.gestura.media.revoke(kind).then(setMedia)}
              aria-label={`Withdraw permission: ${label}`}
            >
              Withdraw permission
            </Button>
          ) : (
            status !== 'blocked' && (
              <Button
                compact
                onClick={() => void window.gestura.media.request(kind).then(setMedia)}
                aria-label={`Allow: ${label}`}
              >
                Allow
              </Button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <Group title="Privacy">
      <li>
        <p>
          Speech, video and translation are processed on this computer. Gestura uses no online AI
          service. It connects to the internet only when you download a model.
        </p>
        <p>Audio and video are never saved, and nothing is used to train AI models.</p>
      </li>
      <li>
        {access('microphone', 'Microphone')}
        {access('camera', 'Camera')}
      </li>
      <li>
        <Switch
          label="Save history"
          detail={
            history?.encryptionAvailable === false
              ? 'Not available: this computer has no secure place for the encryption key.'
              : 'Keeps the text of conversations on this computer, encrypted.'
          }
          checked={settings.historyEnabled && history?.encryptionAvailable !== false}
          disabled={history?.encryptionAvailable === false}
          onChange={(historyEnabled) => updateSettings({ historyEnabled })}
        />
        <Select
          label="Delete automatically"
          value={String(settings.historyRetentionDays)}
          onChange={(event) =>
            updateSettings({
              historyRetentionDays: Number(event.target.value) as Settings['historyRetentionDays'],
            })
          }
        >
          <option value="7">After 7 days</option>
          <option value="30">After 30 days</option>
          <option value="90">After 90 days</option>
          <option value="0">Never</option>
        </Select>
        {(history?.count ?? 0) > 0 && (
          <div className="row">
            <ClearHistoryButton onCleared={loadHistory} />
            <span className="small muted">{`${history?.count} saved`}</span>
          </div>
        )}
      </li>
    </Group>
  );
}

function Devices() {
  const { settings, updateSettings } = useApp();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    const load = () => void navigator.mediaDevices.enumerateDevices().then(setDevices);
    load();
    navigator.mediaDevices.addEventListener('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener('devicechange', load);
  }, []);

  const select = (kind: MediaDeviceKind, label: string, key: 'microphoneId' | 'cameraId') => {
    // Names stay hidden until the permission is granted; "default" repeats a listed device.
    const options = devices.filter(
      (d) => d.kind === kind && d.deviceId && d.deviceId !== 'default',
    );
    return (
      <Select
        label={label}
        value={settings[key] ?? ''}
        onChange={(event) => updateSettings({ [key]: event.target.value || null })}
      >
        <option value="">Default device</option>
        {options.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId}>
            {device.label || `${label} ${index + 1}`}
          </option>
        ))}
      </Select>
    );
  };
  return (
    <Group title="Devices">
      <li>
        {select('audioinput', 'Microphone', 'microphoneId')}
        {select('videoinput', 'Camera', 'cameraId')}
      </li>
    </Group>
  );
}

function Shortcuts() {
  return (
    <Group title="Keyboard">
      <li>
        <dl className="shortcuts">
          <dt>
            <kbd>F8</kbd>
          </dt>
          <dd>Start or stop listening, or the camera</dd>
          <dt>
            <kbd>F9</kbd>
          </dt>
          <dd>Pause or resume</dd>
          <dt>
            <kbd>Alt</kbd> + <kbd>1</kbd> to <kbd>8</kbd>
          </dt>
          <dd>Open a page from the menu</dd>
          <dt>
            <kbd>Enter</kbd>
          </dt>
          <dd>Send typed text. Shift + Enter starts a new line.</dd>
        </dl>
      </li>
    </Group>
  );
}

const latencyLabel: Record<string, string> = {
  caption_latency: 'Caption delay after the last word',
  speech_recognition: 'Speech to text',
  speech_synthesis: 'Text to speech',
  text_to_sign: 'Finding a recording',
  sign_to_text: 'Checking signing',
};

function Performance() {
  const { api } = useApp();
  const [app, setApp] = useState<AppMetrics | null>(null);
  const [engine, setEngine] = useState<EngineMetrics | null>(null);
  useEffect(() => {
    const load = () => {
      void window.gestura.app.metrics().then(setApp);
      api
        ?.metrics()
        .then(setEngine)
        .catch(() => setEngine(null));
    };
    load();
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [api]);

  const usage = (metrics: { cpu: number; memory: number } | null) =>
    metrics ? `${metrics.cpu.toFixed(0)}% of one core, ${formatBytes(metrics.memory)}` : '–';
  return (
    <Group title="Performance">
      <li>
        <dl className="facts">
          <dt>App window</dt>
          <dd>{usage(app && { cpu: app.cpuPercent, memory: app.memoryBytes })}</dd>
          <dt>Speech engine</dt>
          <dd>{usage(engine && { cpu: engine.cpu_percent, memory: engine.memory_bytes })}</dd>
          {Object.entries(engine?.latency ?? {}).map(([name, value]) => (
            <div key={name} style={{ display: 'contents' }}>
              <dt>{latencyLabel[name] ?? name}</dt>
              <dd>
                {`Usually ${formatDuration(value.median_ms)}, slowest 5% over ${formatDuration(value.p95_ms)} (${value.count} measured)`}
              </dd>
            </div>
          ))}
        </dl>
        <p className="small muted">Measured since the app started. Never sent anywhere.</p>
      </li>
    </Group>
  );
}

function About() {
  const { engine } = useApp();
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => void window.gestura.app.info().then(setInfo), []);
  return (
    <Group title="About">
      <li>
        <dl className="facts">
          <dt>Gestura</dt>
          <dd>{info?.version ?? '–'}</dd>
          <dt>Engine</dt>
          <dd>{engine.status === 'ready' ? engine.version : 'Not running'}</dd>
          <dt>System</dt>
          <dd>{info ? `${info.platform}, Electron ${info.electron}` : '–'}</dd>
        </dl>
        <p>
          Gestura does not replace a qualified interpreter. Use one for medical, legal and other
          important conversations.
        </p>
      </li>
    </Group>
  );
}
