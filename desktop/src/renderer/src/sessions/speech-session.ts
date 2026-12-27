import type { MediaStatus } from '@shared/ipc';
import type { MicrophoneBlock } from '@/audio/microphone';
import type { SpeechMessage } from '@/lib/engine-types';
import { describeFailure, type Problem, permissionProblem } from '@/lib/media-errors';
import { Store } from './store';

export type SessionStatus = 'idle' | 'starting' | 'running' | 'paused' | 'stopping';
export type FinalTranscript = Extract<SpeechMessage, { type: 'final' }>;

export type SpeechState = {
  status: SessionStatus;
  problem: Problem | null;
  /** Someone is talking right now. Shown visually, since a sound cue would not reach everyone. */
  speaking: boolean;
  /** Microphone level from 0 to 1. */
  level: number;
  interim: string;
  latencyMs: number | null;
};

export type SpeechOptions = {
  language: string;
  model: string | null;
  microphoneId: string | null;
};

export type SpeechDependencies = {
  requestPermission: () => Promise<MediaStatus>;
  openMicrophone: (
    deviceId: string | null,
    onBlock: (block: MicrophoneBlock) => void,
    onEnded: () => void,
  ) => Promise<{ close(): void }>;
  openSocket: () => { socket: WebSocket; token: string };
  onFinal: (transcript: FinalTranscript) => void;
};

/** What the interface needs from a speech source, whether real or demo. */
export interface SpeechSource extends Store<SpeechState> {
  start(options: SpeechOptions): Promise<void>;
  pause(): void;
  resume(): Promise<void>;
  stop(): Promise<void>;
  dismissProblem(): void;
}

export const idleSpeech: SpeechState = {
  status: 'idle',
  problem: null,
  speaking: false,
  level: 0,
  interim: '',
  latencyMs: null,
};

const STOP_TIMEOUT = 15_000;

/** Microphone → engine → transcripts. */
export class SpeechSession extends Store<SpeechState> implements SpeechSource {
  readonly #deps: SpeechDependencies;
  #options: SpeechOptions | null = null;
  #microphone: { close(): void } | null = null;
  #socket: WebSocket | null = null;
  #stopped: (() => void) | null = null;
  /** Changes with every start and stop, so late results of an old attempt are ignored. */
  #attempt = 0;

  constructor(dependencies: SpeechDependencies) {
    super(idleSpeech);
    this.#deps = dependencies;
  }

  async start(options: SpeechOptions): Promise<void> {
    if (this.snapshot().status !== 'idle') return;
    const attempt = ++this.#attempt;
    this.#options = options;
    this.set({ ...idleSpeech, status: 'starting' });
    try {
      const problem = permissionProblem('microphone', await this.#deps.requestPermission());
      if (attempt !== this.#attempt) return;
      if (problem) {
        this.set({ ...idleSpeech, problem });
        return;
      }
      await this.#connect(options, attempt);
      if (attempt !== this.#attempt) return;
      await this.#openMicrophone(attempt);
    } catch (error) {
      if (attempt === this.#attempt) this.#fail(describeFailure(error, 'microphone'));
    }
  }

  #connect(options: SpeechOptions, attempt: number): Promise<void> {
    const { socket, token } = this.#deps.openSocket();
    this.#socket = socket;
    return new Promise((resolve, reject) => {
      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            type: 'start',
            token,
            language: options.language,
            model: options.model,
          }),
        );
      socket.onmessage = (event) => {
        if (attempt !== this.#attempt) return;
        const message = JSON.parse(event.data as string) as SpeechMessage;
        if (message.type === 'ready') resolve();
        else this.#receive(message);
      };
      socket.onclose = () => {
        reject(new Error('The engine closed the connection.'));
        if (attempt !== this.#attempt) return;
        if (this.#stopped) this.#stopped();
        else if (!this.snapshot().problem) {
          this.#fail({
            code: 'engine_unreachable',
            title: 'The connection to the engine was lost',
            detail: 'Gestura restarts it automatically. Wait a moment, then press Start.',
          });
        }
      };
    });
  }

  #receive(message: SpeechMessage): void {
    switch (message.type) {
      case 'speech':
        this.set({ speaking: message.active });
        break;
      case 'interim':
        this.set({ interim: message.text });
        break;
      case 'final':
        this.set({ interim: '', latencyMs: message.latency_ms });
        if (message.text || message.uncertain_reasons.length > 0) this.#deps.onFinal(message);
        break;
      case 'utterance_failed':
        this.set({
          interim: '',
          problem: {
            code: 'utterance_failed',
            title: 'A sentence was lost',
            detail: 'Something was said but could not be turned into text. Please say it again.',
          },
        });
        break;
      case 'stopped':
        this.#stopped?.();
        break;
      case 'error':
        this.#fail({
          code: message.code,
          title: 'Listening could not start',
          detail: message.message,
        });
        break;
    }
  }

  async #openMicrophone(attempt: number): Promise<void> {
    const microphone = await this.#deps.openMicrophone(
      this.#options?.microphoneId ?? null,
      ({ pcm, level }) => {
        if (attempt !== this.#attempt || this.#socket?.readyState !== WebSocket.OPEN) return;
        this.#socket.send(pcm);
        this.set({ level });
      },
      () => {
        if (attempt === this.#attempt) {
          this.#fail({
            code: 'device_missing',
            title: 'The microphone was disconnected',
            detail: 'Connect it again or choose another one in Settings.',
          });
        }
      },
    );
    if (attempt !== this.#attempt) {
      microphone.close();
      return;
    }
    this.#microphone = microphone;
    this.set({ status: 'running' });
  }

  /** Turns the microphone off. What was said so far is still transcribed. */
  pause(): void {
    if (this.snapshot().status !== 'running') return;
    this.#closeMicrophone();
    this.#send('flush');
    this.set({ status: 'paused', speaking: false, level: 0 });
  }

  async resume(): Promise<void> {
    if (this.snapshot().status !== 'paused') return;
    const attempt = this.#attempt;
    this.set({ status: 'starting' });
    try {
      await this.#openMicrophone(attempt);
    } catch (error) {
      if (attempt === this.#attempt) this.#fail(describeFailure(error, 'microphone'));
    }
  }

  async stop(): Promise<void> {
    const { status } = this.snapshot();
    if (status === 'idle' || status === 'stopping') return;
    this.#closeMicrophone();
    if (status === 'starting' || this.#socket?.readyState !== WebSocket.OPEN) {
      this.#reset(null);
      return;
    }
    this.set({ status: 'stopping', speaking: false, level: 0 });
    // The last words are still being transcribed, so wait for the engine to finish.
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, STOP_TIMEOUT);
      this.#stopped = () => {
        clearTimeout(timeout);
        resolve();
      };
      this.#send('stop');
    });
    this.#reset(null);
  }

  dismissProblem(): void {
    this.set({ problem: null });
  }

  #send(type: 'flush' | 'stop'): void {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify({ type }));
  }

  #closeMicrophone(): void {
    this.#microphone?.close();
    this.#microphone = null;
  }

  #fail(problem: Problem): void {
    this.#reset(problem);
  }

  #reset(problem: Problem | null): void {
    this.#attempt++;
    this.#stopped = null;
    this.#closeMicrophone();
    this.#socket?.close();
    this.#socket = null;
    this.set({ ...idleSpeech, latencyMs: this.snapshot().latencyMs, problem });
  }
}
