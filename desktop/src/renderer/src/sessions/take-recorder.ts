import { visibleParts } from '@/vision/landmarks';
import type { TrackedFrame } from '@/vision/tracker';

export type Footage = {
  video: Blob;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  hands: number | null;
  face: number | null;
  body: number | null;
};

/** Cheap to encode, so that filming does not cost pictures on a slow computer. */
const FORMAT = 'video/webm;codecs=vp8';
const BITS_PER_SECOND = 6_000_000;
const MIN_CHECKED_FRAMES = 3;

/** Films one take from a camera that is already on. Without sound. */
export class TakeRecorder {
  readonly #element: HTMLVideoElement;
  readonly #recorder: MediaRecorder;
  readonly #chunks: Blob[] = [];
  readonly #startedAt = performance.now();
  readonly #firstFrame: number;
  #seen = { frames: 0, hands: 0, face: 0, body: 0 };

  constructor(element: HTMLVideoElement) {
    this.#element = element;
    this.#firstFrame = element.getVideoPlaybackQuality().totalVideoFrames;
    this.#recorder = new MediaRecorder(element.srcObject as MediaStream, {
      mimeType: FORMAT,
      videoBitsPerSecond: BITS_PER_SECOND,
    });
    this.#recorder.ondataavailable = ({ data }) => this.#chunks.push(data);
    this.#recorder.start();
  }

  track(frame: TrackedFrame): void {
    const parts = visibleParts(frame.data);
    this.#seen.frames++;
    this.#seen.hands += Number(parts.hands > 0);
    this.#seen.face += Number(parts.face);
    this.#seen.body += Number(parts.body);
  }

  async stop(): Promise<Footage> {
    const durationMs = Math.round(performance.now() - this.#startedAt);
    const frames = this.#element.getVideoPlaybackQuality().totalVideoFrames - this.#firstFrame;
    const { videoWidth: width, videoHeight: height } = this.#element;
    await new Promise<void>((resolve, reject) => {
      this.#recorder.onstop = () => resolve();
      this.#recorder.onerror = () => reject(new Error('The film could not be written.'));
      this.#recorder.stop();
    });
    const { frames: checked, hands, face, body } = this.#seen;
    const share = (count: number) =>
      checked < MIN_CHECKED_FRAMES ? null : Math.round((count / checked) * 100) / 100;
    return {
      video: new Blob(this.#chunks, { type: 'video/webm' }),
      durationMs,
      width,
      height,
      fps: Math.round((frames / durationMs) * 10_000) / 10,
      hands: share(hands),
      face: share(face),
      body: share(body),
    };
  }

  cancel(): void {
    this.#recorder.ondataavailable = null;
    if (this.#recorder.state !== 'inactive') this.#recorder.stop();
  }
}
