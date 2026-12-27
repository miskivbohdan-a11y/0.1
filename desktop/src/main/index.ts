import { join } from 'node:path';
import { events } from '@shared/channels';
import { app, BrowserWindow, nativeTheme, session } from 'electron';
import { engineLaunchCommand } from './engine/launch';
import { EngineSupervisor } from './engine/supervisor';
import { registerIpc } from './ipc';
import { registerAppScheme, serveApp } from './protocol';
import { APP_ORIGIN, guardNavigation, guardPermissions } from './security';
import { openDatabase } from './storage/database';
import { HistoryStore } from './storage/history-store';
import { systemKeyVault } from './storage/key-vault';
import { RecordingStore } from './storage/recording-store';
import { SettingsStore } from './storage/settings-store';
import { TrainingStore } from './storage/training-store';

// Tests and portable setups can keep their data apart from the real profile.
if (process.env.GESTURA_USER_DATA) app.setPath('userData', process.env.GESTURA_USER_DATA);

// Tracking needs WebGL. Without a usable graphics card Chromium would switch it off completely.
// Its software version counts as unsafe for foreign web pages, and this app never loads any.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

const devServer = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
const origin = devServer ? new URL(devServer).origin : APP_ORIGIN;

let window: BrowserWindow | null = null;

registerAppScheme();
guardNavigation(app, origin);

function createWindow(): BrowserWindow {
  const created = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 880,
    minHeight: 600,
    show: false,
    title: 'Gestura',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b1626' : '#f3f6f9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  created.once('ready-to-show', () => created.show());
  created.on('closed', () => {
    window = null;
  });
  void created.loadURL(devServer ?? `${APP_ORIGIN}/`);
  return created;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  void app.whenReady().then(start);
}

function start(): void {
  const database = openDatabase(join(app.getPath('userData'), 'gestura.db'));
  const settings = new SettingsStore(database);
  const history = new HistoryStore(database, systemKeyVault);
  const recordings = new RecordingStore(
    database,
    systemKeyVault,
    join(app.getPath('userData'), 'recordings'),
  );
  history.prune(settings.get().historyRetentionDays);

  const engine = new EngineSupervisor({
    launch: () => engineLaunchCommand(app.getPath('userData')),
    allowedOrigins: [origin],
    onState: (state) => window?.webContents.send(events.engineState, state),
    log: (line) => process.stderr.write(`[engine] ${line}\n`),
  });

  serveApp(session.defaultSession.protocol, join(import.meta.dirname, '../renderer'));
  // The spell checker would download dictionaries from Google. Switching it off is not enough:
  // the download starts as long as a language is chosen.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  guardPermissions(session.defaultSession, settings, origin);
  const training = new TrainingStore(database, systemKeyVault);
  registerIpc({
    origin,
    window: () => window,
    engine,
    settings,
    history,
    recordings,
    training,
  });

  engine.start();
  window = createWindow();
  app.on('activate', () => {
    window ??= createWindow();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  let finished = false;
  app.on('before-quit', (event) => {
    if (finished) return;
    event.preventDefault();
    void engine.stop().finally(() => {
      finished = true;
      database.close();
      app.quit();
    });
  });
}
