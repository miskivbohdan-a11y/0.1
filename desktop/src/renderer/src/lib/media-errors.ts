import type { MediaKind, MediaStatus } from '@shared/ipc';
import { EngineApiError } from './engine-api';

/** A problem described in words the user can act on. */
export type Problem = { code: string; title: string; detail: string };

const names: Record<MediaKind, string> = { microphone: 'microphone', camera: 'camera' };

export function permissionProblem(kind: MediaKind, status: MediaStatus): Problem | null {
  const name = names[kind];
  switch (status[kind]) {
    case 'granted':
      return null;
    case 'blocked':
      return {
        code: 'blocked_by_system',
        title: `Your computer blocks the ${name}`,
        detail: `Allow Gestura to use the ${name} in your computer's privacy settings, then try again.`,
      };
    default:
      return {
        code: 'permission_denied',
        title: `The ${name} is not allowed`,
        detail: `Gestura only uses the ${name} with your permission. Press Start to be asked again. You can also type instead.`,
      };
  }
}

export function describeFailure(error: unknown, kind: MediaKind): Problem {
  const name = names[kind];
  if (error instanceof EngineApiError) {
    return { code: error.code, title: 'The engine reported a problem', detail: error.message };
  }
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
      return {
        code: 'blocked_by_system',
        title: `The ${name} is blocked`,
        detail: `Check your computer's privacy settings for the ${name}, then try again.`,
      };
    case 'NotFoundError':
    case 'OverconstrainedError':
      return {
        code: 'device_missing',
        title: `No ${name} found`,
        detail: `Connect a ${name} or choose another one in Settings.`,
      };
    case 'NotReadableError':
      return {
        code: 'device_busy',
        title: `The ${name} is busy`,
        detail: `Close other apps that use the ${name}, then try again.`,
      };
    default:
      return {
        code: 'unexpected',
        title: `The ${name} could not start`,
        detail: error instanceof Error ? error.message : 'Try again.',
      };
  }
}
