import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import type { EngineState } from '@shared/ipc';
import type { LaunchCommand } from './launch';

const START_TIMEOUT = 30_000;
const MAX_CRASHES = 3;
const CRASH_WINDOW = 60_000;

type Options = {
  launch: () => LaunchCommand;
  allowedOrigins: string[];
  onState: (state: EngineState) => void;
  log?: (line: string) => void;
};

/** Starts the Python engine, restarts it after crashes and stops it with the app. */
export class EngineSupervisor {
  readonly #options: Options;
  readonly #token = randomBytes(32).toString('hex');
  readonly #adminToken = randomBytes(32).toString('hex');
  #child: ChildProcess | null = null;
  #state: EngineState = { status: 'starting' };
  #crashes: number[] = [];
  #stopping = false;

  constructor(options: Options) {
    this.#options = options;
  }

  get state(): EngineState {
    return this.#state;
  }

  #setState(state: EngineState): void {
    this.#state = state;
    this.#options.onState(state);
  }

  start(): void {
    this.#stopping = false;
    this.#setState({ status: 'starting' });
    let launch: LaunchCommand;
    try {
      launch = this.#options.launch();
    } catch (error) {
      this.#setState({ status: 'failed', message: (error as Error).message });
      return;
    }

    const child = spawn(launch.command, launch.args, {
      env: {
        ...launch.env,
        GESTURA_ENGINE_TOKEN: this.#token,
        GESTURA_ENGINE_ADMIN_TOKEN: this.#adminToken,
        GESTURA_ALLOWED_ORIGINS: this.#options.allowedOrigins.join(','),
        GESTURA_EXIT_WITH_PARENT: '1',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.#child = child;
    child.stdin?.on('error', () => {}); // The pipe closes when the engine exits.

    const timeout = setTimeout(() => child.kill(), START_TIMEOUT);
    createInterface({ input: child.stdout as NodeJS.ReadableStream }).on('line', (line) => {
      const port = parseListening(line);
      if (port) void this.#confirm(child, `http://127.0.0.1:${port}`, timeout);
    });
    createInterface({ input: child.stderr as NodeJS.ReadableStream }).on('line', (line) =>
      this.#options.log?.(line),
    );
    child.once('error', () => {}); // "close" follows and handles it.
    child.once('close', () => {
      clearTimeout(timeout);
      if (this.#child === child) this.#exited();
    });
  }

  async #confirm(child: ChildProcess, baseUrl: string, timeout: NodeJS.Timeout): Promise<void> {
    const deadline = Date.now() + START_TIMEOUT;
    while (this.#child === child && child.exitCode === null && Date.now() < deadline) {
      try {
        const response = await fetch(`${baseUrl}/v1/health`, {
          headers: { authorization: `Bearer ${this.#token}` },
        });
        if (response.ok) {
          const { version } = (await response.json()) as { version: string };
          clearTimeout(timeout);
          if (this.#child !== child) return;
          this.#setState({ status: 'ready', baseUrl, token: this.#token, version });
          return;
        }
      } catch {
        // Not accepting connections yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  #exited(): void {
    this.#child = null;
    if (this.#stopping) return;
    const now = Date.now();
    this.#crashes = [...this.#crashes.filter((time) => now - time < CRASH_WINDOW), now];
    if (this.#crashes.length >= MAX_CRASHES) {
      const message = 'The speech and translation engine stopped several times in a row.';
      this.#setState({ status: 'failed', message });
    } else {
      this.start();
    }
  }

  async restart(): Promise<void> {
    await this.stop();
    this.#crashes = [];
    this.start();
  }

  async stop(): Promise<void> {
    this.#stopping = true;
    const child = this.#child;
    this.#child = null;
    if (!child || child.exitCode !== null) return;
    const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
    child.stdin?.end(); // Asks the engine to finish; see _stop_with_parent in __main__.py.
    const force = setTimeout(() => child.kill('SIGKILL'), 3000);
    await closed;
    clearTimeout(force);
  }

  /** Calls that carry file paths use a token the page never receives. */
  async adminPost<T>(path: string, body: unknown): Promise<T> {
    if (this.#state.status !== 'ready') {
      throw new EngineRequestError('engine_not_ready', 'The engine is not running.');
    }
    const response = await fetch(this.#state.baseUrl + path, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.#adminToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as T & { code: string; message: string };
    if (!response.ok) throw new EngineRequestError(result.code, result.message);
    return result;
  }
}

export class EngineRequestError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function parseListening(line: string): number | null {
  try {
    const message = JSON.parse(line) as { event?: unknown; port?: unknown };
    return message.event === 'listening' && typeof message.port === 'number' ? message.port : null;
  } catch {
    return null;
  }
}
