import type { MediaAccess, MediaKind, MediaStatus } from '@shared/ipc';
import { externalUrlSchema } from '@shared/ipc';
import { type App, type Session, shell, systemPreferences } from 'electron';
import type { SettingsStore } from './storage/settings-store';

export const APP_ORIGIN = 'app://gestura';

export const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'", // WebAssembly for on-device landmark detection
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Combines the operating system's answer with the user's answer inside Gestura. */
export function mediaAccess(settings: SettingsStore, kind: MediaKind): MediaAccess {
  if (process.platform === 'darwin' || process.platform === 'win32') {
    const system = systemPreferences.getMediaAccessStatus(kind);
    if (system === 'denied' || system === 'restricted') return 'blocked';
  }
  return settings.consent(kind);
}

export function mediaStatus(settings: SettingsStore): MediaStatus {
  return {
    microphone: mediaAccess(settings, 'microphone'),
    camera: mediaAccess(settings, 'camera'),
  };
}

/** Refuses every browser permission except media the user has agreed to. */
export function guardPermissions(session: Session, settings: SettingsStore, origin: string): void {
  const allowed = (requester: string, kinds: readonly string[]) =>
    sameOrigin(requester, origin) &&
    kinds.length > 0 &&
    kinds.every(
      (kind) =>
        (kind === 'audio' && mediaAccess(settings, 'microphone') === 'granted') ||
        (kind === 'video' && mediaAccess(settings, 'camera') === 'granted'),
    );

  session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const kinds = 'mediaTypes' in details ? (details.mediaTypes ?? []) : [];
    callback(permission === 'media' && allowed(details.requestingUrl, kinds));
  });
  session.setPermissionCheckHandler((_contents, permission, requester, details) => {
    if (permission !== 'media') return false;
    return allowed(requester, details.mediaType ? [details.mediaType] : []);
  });
  session.setDevicePermissionHandler(() => false);
}

function sameOrigin(url: string, origin: string): boolean {
  // Custom schemes report "null" from URL.origin, so compare scheme and host.
  try {
    const [left, right] = [new URL(url), new URL(origin)];
    return left.protocol === right.protocol && left.host === right.host;
  } catch {
    return false;
  }
}

/** No page may open windows, leave the app or embed other content. */
export function guardNavigation(app: App, origin: string): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => {
      if (!sameOrigin(event.url, origin)) event.preventDefault();
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });
}

export async function openExternal(url: unknown): Promise<void> {
  await shell.openExternal(externalUrlSchema.parse(url));
}

export { sameOrigin };
