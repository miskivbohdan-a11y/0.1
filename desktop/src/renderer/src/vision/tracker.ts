import type { WorkerRequest, WorkerResponse } from './holistic.worker';

export type TrackedFrame = {
  data: Float32Array<ArrayBuffer>;
  aspect: number;
  processingMs: number;
};

const INPUT_WIDTH = 640;

export async function openLandmarkWorker(): Promise<Worker> {
  const worker = new Worker(new URL('./holistic.worker.ts', import.meta.url), { type: 'module' });
  await new Promise<void>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === 'ready') resolve();
      else if (data.type === 'failed') reject(new Error(data.message));
    };
    worker.onerror = (event) => reject(new Error(event.message || 'Tracking could not start.'));
    const assetsUrl = new URL('/mediapipe', location.href).href;
    worker.postMessage({ type: 'init', assetsUrl } satisfies WorkerRequest);
  }).catch((error) => {
    worker.terminate();
    throw error;
  });
  return worker;
}

/** A picture small enough for the model. */
export function grabFrame(video: HTMLVideoElement): Promise<ImageBitmap> {
  const { videoWidth, videoHeight } = video;
  return createImageBitmap(video, {
    resizeWidth: Math.min(INPUT_WIDTH, videoWidth),
    resizeHeight: Math.round(videoHeight * Math.min(1, INPUT_WIDTH / videoWidth)),
  });
}

/** Feeds a video element to the landmark worker, one frame at a time, skipping what is too much. */
export class LandmarkTracker {
  readonly #worker: Worker;
  readonly #video: HTMLVideoElement;
  #callback = 0;
  #busy = false;
  #closed = false;
  #lastTime = 0;

  private constructor(video: HTMLVideoElement, worker: Worker) {
    this.#video = video;
    this.#worker = worker;
  }

  static async start(
    video: HTMLVideoElement,
    handlers: {
      onFrame: (frame: TrackedFrame) => void;
      onCameraFrame: () => void;
      onFailure: (message: string) => void;
    },
  ): Promise<LandmarkTracker> {
    const worker = await openLandmarkWorker();
    const tracker = new LandmarkTracker(video, worker);

    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      tracker.#busy = false;
      if (tracker.#closed) return;
      if (data.type === 'frame') handlers.onFrame(data);
      else if (data.type === 'failed') handlers.onFailure(data.message);
    };
    tracker.#schedule(handlers.onCameraFrame);
    return tracker;
  }

  #schedule(onCameraFrame: () => void): void {
    this.#callback = this.#video.requestVideoFrameCallback(async (now) => {
      if (this.#closed) return;
      this.#schedule(onCameraFrame);
      onCameraFrame();
      if (this.#busy || !this.#video.videoWidth) return;
      this.#busy = true;
      try {
        const image = await grabFrame(this.#video);
        // MediaPipe requires strictly increasing timestamps.
        this.#lastTime = Math.max(now, this.#lastTime + 1);
        const request: WorkerRequest = { type: 'frame', image, timeMs: this.#lastTime };
        this.#worker.postMessage(request, [image]);
      } catch {
        this.#busy = false; // The camera stopped between two frames.
      }
    });
  }

  close(): void {
    this.#closed = true;
    this.#video.cancelVideoFrameCallback(this.#callback);
    this.#worker.terminate();
  }
}
