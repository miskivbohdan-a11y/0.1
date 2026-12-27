import type { MediaStatus } from '@shared/ipc';
import { describe, expect, it, vi } from 'vitest';
import { SpeechSession } from '@/sessions/speech-session';

class FakeSocket {
  readyState: number = WebSocket.OPEN;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  send(data: unknown) {
    this.sent.push(typeof data === 'string' ? JSON.parse(data) : data);
  }
  close() {
    this.readyState = WebSocket.CLOSED;
  }
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const options = { language: 'uk', model: null, microphoneId: null };
const tick = () => new Promise((resolve) => setTimeout(resolve));
const final = (text: string, uncertain_reasons: string[] = []) => ({
  type: 'final',
  text,
  uncertain_reasons,
  language: 'uk',
  confidence: 0.9,
  latency_ms: 300,
});

function setup(overrides: { microphone?: MediaStatus['microphone']; openError?: Error } = {}) {
  const socket = new FakeSocket();
  const close = vi.fn();
  const onFinal = vi.fn();
  const openSocket = vi.fn(() => ({ socket: socket as unknown as WebSocket, token: 't' }));
  let ended = () => {};
  const session = new SpeechSession({
    requestPermission: async () => ({
      microphone: overrides.microphone ?? 'granted',
      camera: 'ask',
    }),
    openMicrophone: async (_device, _onBlock, onEnded) => {
      if (overrides.openError) throw overrides.openError;
      ended = onEnded;
      return { close };
    },
    openSocket,
    onFinal,
  });
  const begin = async () => {
    const started = session.start(options);
    await tick();
    socket.onopen?.();
    socket.receive({ type: 'ready' });
    await started;
  };
  return { session, socket, close, onFinal, openSocket, begin, unplug: () => ended() };
}

describe('speech session', () => {
  it('starts, pauses, resumes and stops', async () => {
    const { session, socket, close, begin } = setup();
    await begin();
    expect(socket.sent[0]).toMatchObject({ type: 'start', token: 't', language: 'uk' });
    expect(session.snapshot().status).toBe('running');

    session.pause();
    expect(session.snapshot().status).toBe('paused');
    expect(close).toHaveBeenCalledTimes(1); // the device is really off, not just ignored
    expect(socket.sent.at(-1)).toEqual({ type: 'flush' });

    await session.resume();
    expect(session.snapshot().status).toBe('running');
    const stopped = session.stop();
    expect(close).toHaveBeenCalledTimes(2);
    socket.receive({ type: 'stopped' });
    await stopped;
    expect(session.snapshot().status).toBe('idle');
  });

  it.each([
    ['denied', 'permission_denied'],
    ['blocked', 'blocked_by_system'],
  ] as const)('never connects when the microphone is %s', async (microphone, code) => {
    const { session, openSocket } = setup({ microphone });
    await session.start(options);
    expect(session.snapshot()).toMatchObject({ status: 'idle', problem: { code } });
    expect(openSocket).not.toHaveBeenCalled();
  });

  it.each([
    ['NotFoundError', 'device_missing'],
    ['NotReadableError', 'device_busy'],
    ['NotAllowedError', 'blocked_by_system'],
  ])('explains %s', async (name, code) => {
    const { session, begin } = setup({ openError: new DOMException('', name) });
    await begin();
    expect(session.snapshot()).toMatchObject({ status: 'idle', problem: { code } });
  });

  it('reports a missing model, a lost sentence, a lost engine and an unplugged microphone', async () => {
    const missing = setup();
    const started = missing.session.start(options);
    await tick();
    missing.socket.receive({ type: 'error', code: 'model_not_installed', message: 'Install it' });
    missing.socket.onclose?.();
    await started;
    expect(missing.session.snapshot().problem?.code).toBe('model_not_installed');

    const lost = setup();
    await lost.begin();
    lost.socket.receive({ type: 'utterance_failed' });
    expect(lost.session.snapshot()).toMatchObject({
      status: 'running',
      problem: { code: 'utterance_failed' },
    });
    lost.session.dismissProblem();
    lost.socket.onclose?.();
    expect(lost.session.snapshot().problem?.code).toBe('engine_unreachable');

    const unplugged = setup();
    await unplugged.begin();
    unplugged.unplug();
    expect(unplugged.session.snapshot()).toMatchObject({
      status: 'idle',
      problem: { code: 'device_missing' },
    });
  });

  it('passes on uncertain speech without text, but not empty certain speech', async () => {
    const { socket, onFinal, begin } = setup();
    await begin();
    socket.receive(final(''));
    expect(onFinal).not.toHaveBeenCalled();
    socket.receive(final('', ['language_not_supported']));
    expect(onFinal).toHaveBeenCalledTimes(1);
  });
});
