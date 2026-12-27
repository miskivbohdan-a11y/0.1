import { idleSpeech, type SpeechSource, type SpeechState } from '@/sessions/speech-session';
import { Store } from '@/sessions/store';
import type { DemoLine } from './script';

const LETTER_MS = 45;
const PAUSE_MS = 1400;

/** Plays scripted lines through the same interface as a real session. Uses no devices. */
export class DemoSession extends Store<SpeechState> implements SpeechSource {
  readonly #lines: readonly DemoLine[];
  readonly #onLine: (line: DemoLine) => void;
  #next = 0;
  #typed = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(lines: readonly DemoLine[], onLine: (line: DemoLine) => void) {
    super(idleSpeech);
    this.#lines = lines;
    this.#onLine = onLine;
  }

  async start(): Promise<void> {
    if (this.snapshot().status !== 'idle') return;
    this.#next = 0;
    this.#typed = 0;
    this.set({ ...idleSpeech, status: 'running' });
    this.#schedule(500);
  }

  #schedule(delay: number): void {
    this.#timer = setTimeout(() => this.#step(), delay);
  }

  #step(): void {
    const line = this.#lines[this.#next];
    if (!line) {
      this.set(idleSpeech);
      return;
    }
    if (this.#typed < line.text.length) {
      this.#typed += 3;
      this.set({ interim: line.text.slice(0, this.#typed), speaking: true });
      this.#schedule(LETTER_MS * 3);
      return;
    }
    this.#next++;
    this.#typed = 0;
    this.set({ interim: '', speaking: false });
    this.#onLine(line);
    this.#schedule(PAUSE_MS);
  }

  pause(): void {
    if (this.snapshot().status !== 'running') return;
    clearTimeout(this.#timer);
    this.set({ status: 'paused', speaking: false });
  }

  async resume(): Promise<void> {
    if (this.snapshot().status !== 'paused') return;
    this.set({ status: 'running' });
    this.#schedule(300);
  }

  async stop(): Promise<void> {
    clearTimeout(this.#timer);
    this.set(idleSpeech);
  }

  dismissProblem(): void {}
}
