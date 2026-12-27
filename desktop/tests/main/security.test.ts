import { externalUrlSchema, historyEntrySchema, newPhraseSchema } from '@shared/ipc';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ protocol: {}, shell: {}, systemPreferences: {} }));

const { resolveAsset } = await import('../../src/main/protocol');
const { contentSecurityPolicy, guardPermissions, sameOrigin } = await import(
  '../../src/main/security'
);

describe('app:// files', () => {
  it.each([
    ['app://gestura/', '/app/index.html'],
    ['app://gestura/assets/a.js', '/app/assets/a.js'],
  ])('serves %s', (url, path) => expect(resolveAsset('/app', url)).toBe(path));

  it.each([
    'app://gestura/..%2f..%2fetc%2fpasswd.html',
    'app://other/index.html',
    'app://gestura/file.exe',
    'app://gestura/%00.js',
    'app://gestura/%E0%A4%A',
  ])('refuses %s', (url) => expect(resolveAsset('/app', url)).toBeNull());

  it('keeps encoded dots inside the folder', () =>
    expect(resolveAsset('/app', 'app://gestura/%2e%2e/secret.js')).toBe('/app/secret.js'));
});

describe('permissions', () => {
  function guard(consent: Record<string, string>) {
    const handlers: Record<string, (...args: never[]) => unknown> = {};
    const session = {
      setPermissionRequestHandler: (h: never) => (handlers.request = h),
      setPermissionCheckHandler: (h: never) => (handlers.check = h),
      setDevicePermissionHandler: (h: never) => (handlers.device = h),
    };
    const settings = { consent: (kind: string) => consent[kind] ?? 'ask' };
    guardPermissions(session as never, settings as never, 'app://gestura');
    return (permission: string, mediaTypes: string[], requestingUrl = 'app://gestura/') => {
      const callback = vi.fn();
      const request = handlers.request as unknown as (...args: unknown[]) => void;
      request(null, permission, callback, { mediaTypes, requestingUrl });
      return callback.mock.calls[0]?.[0];
    };
  }

  it('allows only what the user agreed to', () => {
    const ask = guard({ microphone: 'granted', camera: 'denied' });
    expect(ask('media', ['audio'])).toBe(true);
    expect(ask('media', ['video'])).toBe(false);
    expect(ask('media', ['audio', 'video'])).toBe(false);
    expect(ask('media', [])).toBe(false);
  });

  it('refuses other permissions and other origins', () => {
    const ask = guard({ microphone: 'granted', camera: 'granted' });
    for (const other of ['geolocation', 'notifications', 'clipboard-read', 'display-capture']) {
      expect(ask(other, [])).toBe(false);
    }
    expect(ask('media', ['audio'], 'https://evil.example/')).toBe(false);
  });
});

it('compares custom scheme origins correctly', () => {
  expect(sameOrigin('app://gestura/x', 'app://gestura')).toBe(true);
  expect(sameOrigin('app://evil/x', 'app://gestura')).toBe(false);
  expect(sameOrigin('not a url', 'app://gestura')).toBe(false);
});

it('has a policy without inline or remote scripts', () => {
  const scripts = contentSecurityPolicy.split('; ').find((d) => d.startsWith('script-src'));
  expect(scripts).toBe("script-src 'self' 'wasm-unsafe-eval'");
});

describe('message validation', () => {
  it.each(['http://a.example', 'file:///etc/passwd', 'javascript:alert(1)', 'app://gestura'])(
    'does not open %s',
    (url) => expect(externalUrlSchema.safeParse(url).success).toBe(false),
  );

  it('requires consent and plain ids for recordings', () => {
    const phrase = {
      signLanguage: 'bfi',
      videoHandle: crypto.randomUUID(),
      id: 'hello',
      writtenLanguage: 'en',
      meanings: ['Hello'],
      variant: null,
      context: null,
      signerCredit: 'A',
      consentConfirmed: true,
      consentReference: null,
      reviewer: null,
      licence: 'CC BY 4.0',
    };
    expect(newPhraseSchema.safeParse(phrase).success).toBe(true);
    for (const change of [{ consentConfirmed: false }, { id: '../x' }, { signLanguage: 'a/b' }]) {
      expect(newPhraseSchema.safeParse({ ...phrase, ...change }).success).toBe(false);
    }
  });

  it('refuses unknown history fields such as audio', () => {
    const entry = {
      channel: 'speech',
      language: 'uk',
      targetLanguage: null,
      text: 'a',
      confidence: null,
      edited: false,
    };
    expect(historyEntrySchema.safeParse(entry).success).toBe(true);
    expect(historyEntrySchema.safeParse({ ...entry, audio: 'x' }).success).toBe(false);
  });
});
