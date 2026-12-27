import type { MediaStatus } from '@shared/ipc';
import type { SignMessage, SignToTextOutcome } from '@/lib/engine-types';
import { describeFailure, type Problem, permissionProblem } from '@/lib/media-errors';
import { RateMeter } from '@/lib/rate-meter';
import { LAYOUT_VERSION, type VisibleParts, visibleParts } from '@/vision/landmarks';
import { LandmarkTracker, type TrackedFrame } from '@/vision/tracker';
import type { SessionStatus } from './speech-session';
import { Store } from './store';

export type SignUtterance = { id: number; at: number; outcome: SignToTextOutcome };

export type CameraState = {
  status: SessionStatus;
  problem: Problem | null;
  /** Set when the picture works but landmark tracking does not. */
  trackingProblem: string | null;
  signing: boolean;
  visible: VisibleParts | null;
  cameraFps: number;
  trackingFps: number;
  trackingMs: number | null;
};

export type CameraOptions = {
  cameraId: string | null;
  signLanguage: string;
  writtenLanguage: string;
  variant: string | null;
};

export type CameraDependencies = {
  requestPermission: () => Promise<MediaStatus>;
  openSocket: () => { socket: WebSocket; token: string } | null;
  onUtterance: (utterance: SignUtterance) => void;
  /** Called for every tracked frame, for drawing. Not part of React state on purpose. */
  onFrame: (frame: TrackedFrame | null) => void;
};

export const idleCamera: CameraState = {
  status: 'idle',
  problem: null,
  trackingProblem: null,
  signing: false,
  visible: null,
  cameraFps: 0,
  trackingFps: 0,
  trackingMs: null,
};

/**
 * Webcam → on-device landmarks → engine. Video frames never leave this window: only landmark
 * coordinates go to the local engine.
 */
export class CameraSession extends Store<CameraState> {
  readonly #deps: CameraDependencies;
  readonly #cameraRate = new RateMeter();
  readonly #trackingRate = new RateMeter();
  #options: CameraOptions | null = null;
  #video: HTMLVideoElement | null = null;
  #stream: MediaStream | null = null;
  #tracker: LandmarkTracker | null = null;
  #socket: WebSocket | null = null;
  #ready = false;
  #timer: ReturnType<typeof setInterval> | undefined;
  #attempt = 0;

  constructor(dependencies: CameraDependencies) {
    super(idleCamera);
    this.#deps = dependencies;
  }

  async start(video: HTMLVideoElement, options: CameraOptions): Promise<void> {
    if (this.snapshot().status !== 'idle') return;
    const attempt = ++this.#attempt;
    this.#video = video;
    this.#options = options;
    this.set({ ...idleCamera, status: 'starting' });
    try {
      const problem = permissionProblem('camera', await this.#deps.requestPermission());
      if (attempt !== this.#attempt) return;
      if (problem) {
        this.set({ ...idleCamera, problem });
        return;
      }
      if (!(await this.#openCamera(attempt))) return;
      this.set({ status: 'running' });
      this.#timer = setInterval(() => this.#publishRates(), 500);
      this.#connect(options, attempt);
      await this.#startTracking(video, attempt);
    } catch (error) {
      if (attempt === this.#attempt) this.#reset(describeFailure(error, 'camera'));
    }
  }

  async #openCamera(attempt: number): Promise<boolean> {
    const cameraId = this.#options?.cameraId;
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        ...(cameraId && { deviceId: { exact: cameraId } }),
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
    });
    if (attempt !== this.#attempt || !this.#video) {
      for (const track of stream.getTracks()) track.stop();
      return false;
    }
    this.#stream = stream;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (attempt === this.#attempt && this.snapshot().status === 'running') {
        this.#reset({
          code: 'device_missing',
          title: 'The camera was disconnected',
          detail: 'Connect it again or choose another one in Settings.',
        });
      }
    });
    this.#video.srcObject = stream;
    await this.#video.play();
    return true;
  }

  #connect(options: CameraOptions, attempt: number): void {
    const connection = this.#deps.openSocket();
    if (!connection) return; // Preview and tracking also work without the engine.
    const { socket, token } = connection;
    this.#socket = socket;
    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          type: 'start',
          token,
          sign_language: options.signLanguage,
          written_language: options.writtenLanguage,
          variant: options.variant,
          layout_version: LAYOUT_VERSION,
        }),
      );
    socket.onmessage = (event) => {
      if (attempt !== this.#attempt) return;
      const message = JSON.parse(event.data as string) as SignMessage;
      if (message.type === 'ready') this.#ready = true;
      else if (message.type === 'signing') this.set({ signing: message.active });
      else if (message.type === 'utterance') {
        this.#deps.onUtterance({ id: message.id, at: Date.now(), outcome: message.outcome });
      }
    };
    socket.onclose = () => {
      this.#ready = false;
    };
  }

  async #startTracking(video: HTMLVideoElement, attempt: number): Promise<void> {
    try {
      const tracker = await LandmarkTracker.start(video, {
        onCameraFrame: () => this.#cameraRate.tick(),
        onFrame: (frame) => {
          this.#trackingRate.tick();
          this.#deps.onFrame(frame);
          this.set({ visible: visibleParts(frame.data), trackingMs: frame.processingMs });
          if (this.#ready && this.#socket?.readyState === WebSocket.OPEN) {
            this.#socket.send(frame.data);
          }
        },
        onFailure: (message) => this.set({ trackingProblem: message }),
      });
      if (attempt === this.#attempt) this.#tracker = tracker;
      else tracker.close();
    } catch (error) {
      if (attempt === this.#attempt) {
        this.set({ trackingProblem: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  #publishRates(): void {
    this.set({
      cameraFps: this.#cameraRate.perSecond(),
      trackingFps: this.#trackingRate.perSecond(),
    });
  }

  /** Turns the camera itself off, so its light goes out. Tracking stays loaded. */
  pause(): void {
    if (this.snapshot().status !== 'running') return;
    this.set({ status: 'paused', signing: false, visible: null });
    this.#closeCamera();
    if (this.#socket?.readyState === WebSocket.OPEN) {
      this.#socket.send(JSON.stringify({ type: 'flush' }));
    }
  }

  async resume(): Promise<void> {
    if (this.snapshot().status !== 'paused') return;
    const attempt = this.#attempt;
    this.set({ status: 'starting' });
    try {
      if (await this.#openCamera(attempt)) this.set({ status: 'running' });
    } catch (error) {
      if (attempt === this.#attempt) this.#reset(describeFailure(error, 'camera'));
    }
  }

  stop(): void {
    if (this.snapshot().status !== 'idle') this.#reset(null);
  }

  dismissProblem(): void {
    this.set({ problem: null });
  }

  #closeCamera(): void {
    for (const track of this.#stream?.getTracks() ?? []) track.stop();
    this.#stream = null;
    if (this.#video) this.#video.srcObject = null;
    this.#deps.onFrame(null);
  }

  #reset(problem: Problem | null): void {
    this.#attempt++;
    clearInterval(this.#timer);
    this.#closeCamera();
    this.#tracker?.close();
    this.#tracker = null;
    this.#socket?.close();
    this.#socket = null;
    this.#ready = false;
    this.#cameraRate.reset();
    this.#trackingRate.reset();
    this.set({ ...idleCamera, problem });
  }
}
