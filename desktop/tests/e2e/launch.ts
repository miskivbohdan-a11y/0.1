import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test';

export const root = resolve(import.meta.dirname, '../../..');
const fixtures = resolve(import.meta.dirname, '../fixtures');
export const testCard = join(fixtures, 'test-card.webm');

/** A folder with installed models. Without it, the tests that need speech are skipped. */
export const models = process.env.GESTURA_TEST_MODELS;
/** An MJPEG or Y4M film of a person with visible hands, for the tracking test. */
export const personVideo = process.env.GESTURA_TEST_PERSON_VIDEO;

export type Options = {
  /** Answer to Gestura's own camera and microphone question. */
  allowMedia: boolean;
  withModels: boolean;
  camera: string | null;
  /** Runs a packaged build in place of the development build. */
  executable: string | undefined;
};
type Fixtures = Options & { app: ElectronApplication; page: Page; errors: string[] };

export const test = base.extend<Fixtures>({
  allowMedia: [true, { option: true }],
  withModels: [false, { option: true }],
  camera: [null, { option: true }],
  executable: [process.env.GESTURA_TEST_EXECUTABLE, { option: true }],

  // biome-ignore lint/correctness/noEmptyPattern: Playwright needs the pattern
  errors: async ({}, use) => {
    await use([]);
  },

  app: async ({ allowMedia, withModels, camera, executable }, use) => {
    const userData = mkdtempSync(join(tmpdir(), 'gestura-e2e-'));
    if (withModels && models) {
      mkdirSync(join(userData, 'engine'));
      symlinkSync(resolve(models), join(userData, 'engine', 'models'));
    }
    const app = await _electron.launch({
      executablePath: executable,
      chromiumSandbox: true,
      args: [
        ...(executable ? [] : [root]),
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${join(fixtures, 'speech-en.wav')}%noloop`,
        ...(camera ? [`--use-file-for-fake-video-capture=${camera}`] : []),
      ],
      env: { ...(process.env as Record<string, string>), GESTURA_USER_DATA: userData },
    });
    // Native dialogs cannot be clicked from a test, so the answer is given here.
    await app.evaluate(
      ({ dialog }, response) => {
        dialog.showMessageBox = (async () => ({ response, checkboxChecked: false })) as never;
      },
      allowMedia ? 0 : 1,
    );
    await use(app);
    await app.close();
    rmSync(userData, { recursive: true, force: true });
  },

  page: async ({ app, errors }, use) => {
    const page = await app.firstWindow();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.getByText('Working offline').waitFor({ timeout: 30_000 });
    await use(page);
  },
});
export { expect } from '@playwright/test';

export const open = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
