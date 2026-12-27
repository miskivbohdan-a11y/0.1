/** Writes the binary frame layout described in engine/gestura/sign_recognition/landmarks.py. */
import type { HolisticLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';

export const LAYOUT_VERSION = 1;
export const FRAME_FLOATS = 1746;

const LEFT = { flag: 1, offset: 2, points: 21 };
const RIGHT = { flag: 2, offset: 65, points: 21 };
const POSE = { flag: 4, offset: 128, points: 33 };
const FACE = { flag: 8, offset: 260, points: 478 };
const BLENDSHAPES = { flag: 16, offset: 1694, count: 52 };

/**
 * Frames for storage, without the 478 face points: they could identify a person and training does
 * not use them. The engine reads this form with LandmarkSequence.from_compact.
 */
export const COMPACT_FLOATS = 312;
export function compactFrames(frames: readonly Float32Array[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(frames.length * COMPACT_FLOATS);
  frames.forEach((frame, index) => {
    const at = index * COMPACT_FLOATS;
    out.set(frame.subarray(0, FACE.offset), at);
    out.set(frame.subarray(BLENDSHAPES.offset), at + FACE.offset);
  });
  return out;
}

export type VisibleParts = { hands: number; face: boolean; body: boolean };

export function packFrame(
  result: Pick<
    HolisticLandmarkerResult,
    | 'leftHandLandmarks'
    | 'rightHandLandmarks'
    | 'poseLandmarks'
    | 'faceLandmarks'
    | 'faceBlendshapes'
  >,
  timeMs: number,
  aspect: number,
): Float32Array<ArrayBuffer> {
  const frame = new Float32Array(FRAME_FLOATS);
  let flags = 0;

  const write = (
    part: { flag: number; offset: number; points: number },
    landmarks: NormalizedLandmark[] | undefined,
    stride: 3 | 4,
  ) => {
    if (!landmarks || landmarks.length < part.points) return;
    flags |= part.flag;
    for (let index = 0; index < part.points; index++) {
      const point = landmarks[index] as NormalizedLandmark;
      const at = part.offset + index * stride;
      // MediaPipe scales x and z by the width. Multiplying makes the image height the unit.
      frame[at] = point.x * aspect;
      frame[at + 1] = point.y;
      frame[at + 2] = point.z * aspect;
      if (stride === 4) frame[at + 3] = point.visibility;
    }
  };

  write(LEFT, result.leftHandLandmarks[0], 3);
  write(RIGHT, result.rightHandLandmarks[0], 3);
  write(POSE, result.poseLandmarks[0], 4);
  write(FACE, result.faceLandmarks[0], 3);
  const shapes = result.faceBlendshapes[0]?.categories;
  if (shapes && shapes.length >= BLENDSHAPES.count) {
    flags |= BLENDSHAPES.flag;
    for (let index = 0; index < BLENDSHAPES.count; index++) {
      frame[BLENDSHAPES.offset + index] = shapes[index]?.score ?? 0;
    }
  }
  frame[0] = timeMs;
  frame[1] = flags;
  return frame;
}

export function visibleParts(frame: Float32Array): VisibleParts {
  const flags = frame[1] ?? 0;
  return {
    hands: Number((flags & LEFT.flag) !== 0) + Number((flags & RIGHT.flag) !== 0),
    face: (flags & FACE.flag) !== 0,
    body: (flags & POSE.flag) !== 0,
  };
}

const HAND_LINES = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 13, 17],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [0, 17, 18, 19, 20],
];
const BODY_LINES = [
  [15, 13, 11, 12, 14, 16],
  [11, 23],
  [12, 24],
];
/** Outline, brows, eyes and lips: enough to see that the face is followed. */
const FACE_LINES = [
  [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152,
    148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10,
  ],
  [70, 63, 105, 66, 107],
  [336, 296, 334, 293, 300],
  [61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91, 61],
]; // Point numbers follow the MediaPipe face mesh.

/** Draws tracking feedback. It shows what the camera measures, not what the signing means. */
export function drawFrame(
  canvas: HTMLCanvasElement,
  frame: Float32Array,
  aspect: number,
  colours: { hand: string; body: string },
): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  const flags = frame[1] ?? 0;

  const lines = (
    offset: number,
    stride: number,
    groups: number[][],
    colour: string,
    size: number,
  ) => {
    context.strokeStyle = colour;
    context.lineWidth = (size * height) / 480;
    for (const group of groups) {
      context.beginPath();
      group.forEach((point, index) => {
        const x = ((frame[offset + point * stride] ?? 0) / aspect) * width;
        const y = (frame[offset + point * stride + 1] ?? 0) * height;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
    }
  };

  if (flags & POSE.flag) lines(POSE.offset, 4, BODY_LINES, colours.body, 3);
  if (flags & FACE.flag) lines(FACE.offset, 3, FACE_LINES, colours.body, 1.5);
  if (flags & LEFT.flag) lines(LEFT.offset, 3, HAND_LINES, colours.hand, 3);
  if (flags & RIGHT.flag) lines(RIGHT.offset, 3, HAND_LINES, colours.hand, 3);
}
