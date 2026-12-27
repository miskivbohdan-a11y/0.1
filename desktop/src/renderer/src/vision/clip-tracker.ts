import type { WorkerRequest, WorkerResponse } from './holistic.worker';
import { compactFrames, visibleParts } from './landmarks';
import { grabFrame, openLandmarkWorker } from './tracker';

export type MeasuredClip = {
  frames: Float32Array<ArrayBuffer>;
  count: number;
  durationMs: number;
  hands: number;
  face: number;
  body: number;
};

/** Slow computers measure this many pictures for each second of video. Fast ones measure all. */
const WANTED_FPS = 15;
/** The tracker gets a moment to find the person before the clip begins. */
const LEAD_IN_MS = 300;
const TIMEOUT_MS = 10_000;

/**
 * Measures movement in a part of a video file. It plays the part, slowly enough for this computer
 * to follow, so a clip gives the model the same kind of data as the live camera.
 */
export class ClipTracker {
  readonly #worker: Worker;
  readonly #video = document.createElement('video');
  #url: string | null = null;
  #clock = 0;
  #processingMs = 40;

  private constructor(worker: Worker) {
    this.#worker = worker;
    this.#video.muted = true;
    this.#video.playsInline = true;
  }

  static async open(): Promise<ClipTracker> {
    return new ClipTracker(await openLandmarkWorker());
  }

  async load(file: Blob): Promise<void> {
    if (this.#url) URL.revokeObjectURL(this.#url);
    this.#url = URL.createObjectURL(file);
    await new Promise<void>((resolve, reject) => {
      this.#video.onloadeddata = () => resolve();
      this.#video.onerror = () => reject(new Error('This video cannot be read.'));
      this.#video.src = this.#url as string;
    });
    this.#video.onerror = null;
  }

  /** `endMs` null: up to the end of the file. */
  async measure(startMs: number, endMs: number | null): Promise<MeasuredClip> {
    const video = this.#video;
    const lead = Math.max(0, startMs - LEAD_IN_MS) / 1000;
    if (Math.abs(video.currentTime - lead) > 0.001 || video.ended) {
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = lead;
      });
    }
    const frames: Float32Array[] = [];
    let last = -1;
    await new Promise<void>((resolve, reject) => {
      let busy = false;
      let over = false;
      let callback = 0;
      let quiet = setTimeout(() => finish(new Error('The video stopped.')), TIMEOUT_MS);
      const finish = (error?: Error) => {
        clearTimeout(quiet);
        video.cancelVideoFrameCallback(callback);
        video.pause();
        video.onended = null;
        if (error) reject(error);
        else resolve();
      };
      video.onended = () => {
        over = true;
        if (!busy) finish();
      };
      this.#worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
        busy = false;
        if (data.type === 'failed') return finish(new Error(data.message));
        if (data.type === 'frame') {
          this.#processingMs += 0.2 * (data.processingMs - this.#processingMs);
          this.#pace();
          const timeMs = last;
          if (timeMs >= startMs) {
            data.data[0] = timeMs - startMs;
            frames.push(data.data);
          }
        }
        if (over) finish();
      };
      const next = () => {
        callback = video.requestVideoFrameCallback(async (_now, { mediaTime }) => {
          clearTimeout(quiet);
          quiet = setTimeout(() => finish(new Error('The video stopped.')), TIMEOUT_MS);
          const timeMs = mediaTime * 1000;
          if (endMs !== null && timeMs > endMs) {
            over = true;
            video.pause();
            if (!busy) finish();
            return;
          }
          next();
          if (busy || timeMs <= last) return;
          busy = true;
          last = timeMs;
          const image = await grabFrame(video);
          this.#clock += 1000 / WANTED_FPS;
          const request: WorkerRequest = { type: 'frame', image, timeMs: this.#clock };
          this.#worker.postMessage(request, [image]);
        });
      };
      next();
      this.#pace();
      video.play().catch(finish);
    });

    const seen = { hands: 0, face: 0, body: 0 };
    for (const frame of frames) {
      const parts = visibleParts(frame);
      seen.hands += Number(parts.hands > 0);
      seen.face += Number(parts.face);
      seen.body += Number(parts.body);
    }
    const share = (count: number) => Math.round((count / Math.max(1, frames.length)) * 100) / 100;
    return {
      frames: compactFrames(frames),
      count: frames.length,
      durationMs: frames.at(-1)?.[0] ?? 0,
      hands: share(seen.hands),
      face: share(seen.face),
      body: share(seen.body),
    };
  }

  #pace(): void {
    const possible = 1000 / (this.#processingMs * 1.4) / WANTED_FPS;
    this.#video.playbackRate = Math.min(1, Math.max(0.1, possible));
  }

  close(): void {
    this.#video.pause();
    this.#video.removeAttribute('src');
    this.#video.load();
    if (this.#url) URL.revokeObjectURL(this.#url);
    this.#worker.terminate();
  }
}
