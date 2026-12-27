/** Finds hands, face and upper body in camera frames, away from the interface thread. */
import { FilesetResolver, HolisticLandmarker } from '@mediapipe/tasks-vision';
import { packFrame } from './landmarks';

export type WorkerRequest =
  { type: 'init'; assetsUrl: string } | { type: 'frame'; image: ImageBitmap; timeMs: number };
export type WorkerResponse =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'frame'; data: Float32Array<ArrayBuffer>; aspect: number; processingMs: number }
  | { type: 'failed'; message: string };

const reply = (message: WorkerResponse, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer });

let landmarker: HolisticLandmarker | null = null;

/** Without a real graphics card the browser imitates one, which is slower than using the processor. */
function hasGraphicsCard(): boolean {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  if (!gl) return false;
  const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  return !/swiftshader|llvmpipe|software|basic render/i.test(renderer);
}

async function initialise(assetsUrl: string): Promise<void> {
  const files = await FilesetResolver.forVisionTasks(`${assetsUrl}/wasm`, true);
  let failure: unknown;
  for (const delegate of hasGraphicsCard() ? (['GPU', 'CPU'] as const) : (['CPU'] as const)) {
    try {
      landmarker = await HolisticLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: `${assetsUrl}/holistic_landmarker.task`, delegate },
        canvas: new OffscreenCanvas(1, 1),
        runningMode: 'VIDEO',
        outputFaceBlendshapes: true,
      });
      reply({ type: 'ready', delegate });
      return;
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'init') {
      await initialise(data.assetsUrl);
      return;
    }
    const { image, timeMs } = data;
    const aspect = image.width / image.height;
    const started = performance.now();
    const result = landmarker?.detectForVideo(image, timeMs);
    image.close();
    if (!result) return;
    const frame = packFrame(result, timeMs, aspect);
    const processingMs = performance.now() - started;
    reply({ type: 'frame', data: frame, aspect, processingMs }, [frame.buffer]);
  } catch (error) {
    reply({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
  }
};
