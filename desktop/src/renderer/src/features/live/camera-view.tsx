import { Check, X } from 'lucide-react';
import { type ReactNode, type RefObject, useCallback, useRef } from 'react';
import { Icon, Notice } from '@/components/ui';
import type { CameraState } from '@/sessions/camera-session';
import { drawFrame } from '@/vision/landmarks';
import type { TrackedFrame } from '@/vision/tracker';

/** Draws tracking lines outside React, because they change with every frame. */
export function useTrackingOverlay() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useCallback((frame: TrackedFrame | null) => {
    const element = canvas.current;
    if (!element) return;
    if (!frame) {
      element.getContext('2d')?.clearRect(0, 0, element.width, element.height);
      return;
    }
    const width = Math.round(720 * frame.aspect);
    if (element.width !== width) {
      element.width = width;
      element.height = 720;
    }
    drawFrame(element, frame.data, frame.aspect, {
      hand: '#5bd8d5',
      body: 'rgb(255 255 255 / 70%)',
    });
  }, []);
  return { canvas, draw };
}

const english = {
  camera: 'Your camera',
  starting: 'Starting the camera',
  off: 'The camera is off',
  promise: 'Video stays on this computer and is not saved.',
  on: 'Camera on',
  moving: 'Movement seen',
  follows: 'What the camera can follow',
  hands: 'Hands',
  oneHand: 'One hand',
  bothHands: 'Both hands',
  face: 'Face',
  body: 'Upper body',
  inView: 'in view',
  notInView: 'not in view',
  trackingFailed: 'Movement tracking could not start',
};
export type CameraWords = typeof english;

export function CameraView({
  state,
  video,
  canvas,
  words = english,
  children,
}: {
  state: CameraState;
  video: RefObject<HTMLVideoElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  words?: CameraWords;
  /** Shown on top of the picture. */
  children?: ReactNode;
}) {
  const live = state.status === 'running';
  return (
    <>
      <div className="stage camera">
        <video ref={video} muted playsInline hidden={!live} aria-label={words.camera} />
        <canvas ref={canvas} hidden={!live} aria-hidden />
        {!live && (
          <div className="stage-message">
            <strong>{state.status === 'starting' ? words.starting : words.off}</strong>
            {state.status === 'idle' && <span>{words.promise}</span>}
          </div>
        )}
        {live && (
          <div className="stage-flag">
            <span className="live-light" aria-hidden />
            {words.on}
          </div>
        )}
        {live && state.signing && <div className="stage-flag right">{words.moving}</div>}
        {children}
      </div>
      {live && !state.trackingProblem && (
        <ul className="tracking-list small" aria-label={words.follows}>
          <Tracked
            on={(state.visible?.hands ?? 0) > 0}
            label={handsLabel(state, words)}
            words={words}
          />
          <Tracked on={state.visible?.face ?? false} label={words.face} words={words} />
          <Tracked on={state.visible?.body ?? false} label={words.body} words={words} />
        </ul>
      )}
      {state.trackingProblem && (
        <Notice tone="problem" title={words.trackingFailed}>
          <p>{state.trackingProblem}</p>
        </Notice>
      )}
    </>
  );
}

function handsLabel(state: CameraState, words: CameraWords): string {
  const hands = state.visible?.hands ?? 0;
  return hands === 1 ? words.oneHand : hands === 2 ? words.bothHands : words.hands;
}

function Tracked({ on, label, words }: { on: boolean; label: string; words: CameraWords }) {
  return (
    <li className={on ? '' : 'muted'}>
      <Icon of={on ? Check : X} />
      {label}
      <span className="visually-hidden">{on ? words.inView : words.notInView}</span>
    </li>
  );
}
