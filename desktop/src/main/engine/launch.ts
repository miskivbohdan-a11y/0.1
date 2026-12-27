import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { app } from 'electron';

export type LaunchCommand = { command: string; args: string[]; env: NodeJS.ProcessEnv };

/** Packaged builds carry their own Python; development uses the virtual environment from uv. */
export function engineLaunchCommand(dataDir: string): LaunchCommand {
  const windows = process.platform === 'win32';
  const root = app.isPackaged ? process.resourcesPath : app.getAppPath();
  const engine = join(root, 'engine');
  const python = app.isPackaged
    ? join(engine, 'python', windows ? 'python.exe' : join('bin', 'python3'))
    : join(engine, '.venv', windows ? join('Scripts', 'python.exe') : join('bin', 'python'));
  if (!existsSync(python)) {
    throw new Error(
      app.isPackaged
        ? 'The speech engine is missing from this installation. Install Gestura again.'
        : 'The engine is not set up. Run "npm run setup" in the project folder.',
    );
  }

  // A minimal environment: variables such as PYTHONSTARTUP must not change the engine.
  // biome-ignore format: compact list
  const inherited = [
    'PATH', 'HOME', 'LANG', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'USERPROFILE', 'APPDATA',
    'LOCALAPPDATA', 'HTTPS_PROXY', 'https_proxy', 'NO_PROXY', 'no_proxy', 'SSL_CERT_FILE',
  ];
  const env: NodeJS.ProcessEnv = { PYTHONUTF8: '1', PYTHONNOUSERSITE: '1' };
  for (const name of inherited) if (process.env[name]) env[name] = process.env[name];
  if (app.isPackaged) {
    env.PYTHONPATH = [join(engine, 'app'), join(engine, 'site-packages')].join(delimiter);
    env.PYTHONDONTWRITEBYTECODE = '1';
  }

  return {
    command: python,
    args: ['-m', 'gestura', 'serve'],
    env: {
      ...env,
      GESTURA_DATA_DIR: join(dataDir, 'engine'),
      GESTURA_PACKS_DIR: join(root, 'language-packs'),
    },
  };
}
