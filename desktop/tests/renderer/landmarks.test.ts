import { expect, it } from 'vitest';
import { FRAME_FLOATS, packFrame, visibleParts } from '@/vision/landmarks';

const points = (count: number) =>
  Array.from({ length: count }, () => ({ x: 0.5, y: 0.25, z: 0.1, visibility: 0.9 }));

it('writes the layout the engine reads', () => {
  const frame = packFrame(
    {
      leftHandLandmarks: [],
      rightHandLandmarks: [points(21)],
      poseLandmarks: [points(33)],
      faceLandmarks: [points(478)],
      faceBlendshapes: [],
    },
    1234,
    2,
  );
  expect(frame).toHaveLength(FRAME_FLOATS);
  expect(frame[0]).toBe(1234);
  expect(frame[1]).toBe(2 + 4 + 8);
  expect([...frame.slice(65, 67)]).toEqual([1, 0.25]); // x is scaled by the aspect ratio
  expect(frame[2]).toBe(0); // the missing hand stays empty
  expect(visibleParts(frame)).toEqual({ hands: 1, face: true, body: true });
});
