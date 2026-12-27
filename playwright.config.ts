import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'desktop/tests/e2e',
  outputDir: process.env.GESTURA_TEST_OUTPUT ?? 'test-results',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1, // one microphone, one camera, one speech engine at a time
  reporter: 'list',
});
