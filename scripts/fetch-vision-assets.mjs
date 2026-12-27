// Copies the MediaPipe runtime and downloads the two small models that ship with the app, so it
// works offline and never loads code from the internet. Neither model is kept in the repository.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const target = join(root, 'desktop/src/renderer/public/mediapipe');
const models = [
  {
    name: 'MediaPipe landmark model (14 MB)',
    path: join(target, 'holistic_landmarker.task'),
    url: 'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task',
    sha256: 'e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8',
  },
  {
    name: 'Silero speech detector (0.6 MB)',
    path: join(root, 'engine/gestura/resources/silero_vad.onnx'),
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx',
    sha256: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6',
  },
];

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

await mkdir(join(target, 'wasm'), { recursive: true });
for (const name of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
  await copyFile(
    join(root, 'node_modules/@mediapipe/tasks-vision/wasm', name),
    join(target, 'wasm', name),
  );
}

for (const model of models) {
  const existing = await readFile(model.path).catch(() => null);
  if (existing && sha256(existing) === model.sha256) continue;
  console.log(`Downloading the ${model.name}`);
  const response = await fetch(model.url);
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== model.sha256) throw new Error('The model does not match its checksum.');
  await writeFile(model.path, data);
}
console.log('Vision and speech detection assets are ready.');
