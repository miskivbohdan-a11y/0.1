import { type RefObject, useEffect, useMemo, useRef } from 'react';
import { Microphone } from '@/audio/microphone';
import { DemoSession } from '@/demo/demo-session';
import type { DemoLine } from '@/demo/script';
import { EngineApiError } from '@/lib/engine-api';
import { CameraSession, type SignUtterance } from '@/sessions/camera-session';
import { type FinalTranscript, SpeechSession } from '@/sessions/speech-session';
import type { TrackedFrame } from '@/vision/tracker';
import { useApp } from './app-state';

/** Always calls the newest version of a callback without restarting the session. */
function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export function useSpeechSession(onFinal: (transcript: FinalTranscript) => void): SpeechSession {
  const { api } = useApp();
  const latest = useLatest({ api, onFinal });
  const session = useMemo(
    () =>
      new SpeechSession({
        requestPermission: () => window.gestura.media.request('microphone'),
        openMicrophone: Microphone.open,
        openSocket: () => {
          const { api } = latest.current;
          if (!api) throw new EngineApiError('engine_not_ready', 'The engine is still starting.');
          return { socket: api.socket('/v1/speech/stream'), token: api.token };
        },
        onFinal: (transcript) => latest.current.onFinal(transcript),
      }),
    [latest],
  );
  // Leaving the page always turns the microphone off.
  useEffect(() => () => void session.stop(), [session]);
  return session;
}

export function useCameraSession(handlers: {
  onUtterance: (utterance: SignUtterance) => void;
  onFrame: (frame: TrackedFrame | null) => void;
  /** False keeps the engine out: the picture is only filmed, not interpreted. */
  interpret?: boolean;
}): CameraSession {
  const { api } = useApp();
  const latest = useLatest({ api, handlers });
  const session = useMemo(
    () =>
      new CameraSession({
        requestPermission: () => window.gestura.media.request('camera'),
        openSocket: () => {
          const { api, handlers } = latest.current;
          if (handlers.interpret === false) return null;
          return api && { socket: api.socket('/v1/sign/stream'), token: api.token };
        },
        onUtterance: (utterance) => latest.current.handlers.onUtterance(utterance),
        onFrame: (frame) => latest.current.handlers.onFrame(frame),
      }),
    [latest],
  );
  useEffect(() => () => session.stop(), [session]);
  return session;
}

export function useDemoSession(
  lines: readonly DemoLine[],
  onLine: (line: DemoLine) => void,
): DemoSession {
  const latest = useLatest(onLine);
  const session = useMemo(
    () => new DemoSession(lines, (line) => latest.current(line)),
    [lines, latest],
  );
  useEffect(() => () => void session.stop(), [session]);
  return session;
}
