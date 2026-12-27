import type { EngineState } from '@shared/ipc';
import { afterEach, expect, it } from 'vitest';
import { EngineSupervisor } from '../../src/main/engine/supervisor';

/** A small stand-in for the Python engine with the same start-up protocol. */
const script = (behaviour: string) => `
  const http = require('node:http');
  const server = http.createServer((request, response) => {
    const renderer = request.headers.authorization === 'Bearer ' + process.env.GESTURA_ENGINE_TOKEN;
    const admin = request.headers.authorization === 'Bearer ' + process.env.GESTURA_ENGINE_ADMIN_TOKEN;
    response.statusCode = renderer || admin ? 200 : 401;
    response.end(JSON.stringify({ version: '9.9.9', admin }));
  });
  process.stdin.resume().on('end', () => process.exit(0));
  ${behaviour}
`;
const listen =
  "server.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ event: 'listening', port: server.address().port })));";

let supervisor: EngineSupervisor;
const states: EngineState[] = [];

function start(code: string) {
  states.length = 0;
  supervisor = new EngineSupervisor({
    launch: () => ({ command: process.execPath, args: ['-e', code], env: {} }),
    allowedOrigins: ['app://gestura'],
    onState: (state) => states.push(state),
  });
  supervisor.start();
}

async function until(status: EngineState['status']) {
  await expect.poll(() => supervisor.state.status, { timeout: 8000 }).toBe(status);
  return supervisor.state;
}

afterEach(() => supervisor.stop());

it('reports the address once the engine answers', async () => {
  start(script(listen));
  const state = await until('ready');
  expect(state).toMatchObject({ version: '9.9.9' });
  expect(state.status === 'ready' && state.token).toHaveLength(64);
});

it('uses a different token for calls with file paths', async () => {
  start(script(listen));
  await until('ready');
  expect(await supervisor.adminPost('/x', {})).toMatchObject({ admin: true });
});

it('restarts after a crash', async () => {
  // Stops shortly after starting, so the supervisor has to start it again.
  start(script(`${listen} setTimeout(() => process.exit(1), 700);`));
  await until('ready');
  await expect
    .poll(() => states.filter((s) => s.status === 'ready').length, { timeout: 8000 })
    .toBeGreaterThan(1);
});

it('gives up after repeated crashes and can be restarted by hand', async () => {
  start('process.exit(1)');
  expect(await until('failed')).toMatchObject({
    message: expect.stringContaining('several times'),
  });
  void supervisor.restart();
  await expect.poll(() => states.filter((s) => s.status === 'starting').length).toBe(4);
});

it('explains a missing installation', () => {
  supervisor = new EngineSupervisor({
    launch: () => {
      throw new Error('The engine is not set up.');
    },
    allowedOrigins: [],
    onState: () => {},
  });
  supervisor.start();
  expect(supervisor.state).toEqual({ status: 'failed', message: 'The engine is not set up.' });
});
