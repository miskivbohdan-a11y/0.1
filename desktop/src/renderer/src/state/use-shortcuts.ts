import { useEffect, useRef } from 'react';
import type { SessionStatus } from '@/sessions/speech-session';

type Controls = { pause(): void; resume(): unknown; stop(): unknown };

/** F8 starts or stops, F9 pauses or resumes. Function keys never collide with typing. */
export function useSessionShortcuts(
  status: SessionStatus,
  session: Controls,
  start: () => void,
): void {
  const latest = useRef({ status, session, start });
  latest.current = { status, session, start };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { status, session, start } = latest.current;
      if (event.key === 'F8') {
        event.preventDefault();
        if (status === 'idle') start();
        else void session.stop();
      } else if (event.key === 'F9') {
        event.preventDefault();
        if (status === 'running') session.pause();
        else if (status === 'paused') void session.resume();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
