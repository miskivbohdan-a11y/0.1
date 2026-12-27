import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, open, test } from './launch';

const secret = 'My appointment is at ten';

// Playwright starts Electron on Linux without a key store, so there this covers the refusal.
// packaged.ts covers encryption with a real key store.
test('history is off at first, encrypted when on, and can be deleted', async ({ app, page }) => {
  const say = async () => {
    await open(page, 'Conversation');
    await page.getByLabel('Type a reply').fill(secret);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('log')).toContainText(secret);
  };
  const count = () => page.evaluate(async () => (await window.gestura.history.status()).count);

  await say();
  expect(await count()).toBe(0);
  await open(page, 'History');
  const { encryptionAvailable } = await page.evaluate(() => window.gestura.history.status());
  if (!encryptionAvailable) {
    // Without a system key store nothing may be written, not even unencrypted.
    await expect(page.getByText('History is not available on this computer')).toBeVisible();
    await page.evaluate(() => window.gestura.settings.update({ historyEnabled: true }));
    await say();
    await expect(page.getByText(/History was not saved/)).toBeVisible();
    expect(await count()).toBe(0);
    return;
  }

  await page.getByRole('button', { name: 'Turn on history' }).click();
  await say();
  await expect.poll(count).toBe(1);
  await open(page, 'History');
  await expect(page.getByRole('main')).toContainText(secret);
  const folder = await app.evaluate(({ app: electron }) => electron.getPath('userData'));
  for (const file of ['gestura.db', 'gestura.db-wal']) {
    try {
      expect(readFileSync(join(folder, file)).includes(secret)).toBe(false);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  await page.getByRole('button', { name: 'Delete all history' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete all history' }).click();
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  expect(await count()).toBe(0);
});

test('people are not filmed where films cannot be protected', async ({ page }) => {
  test.skip(process.platform !== 'linux', 'only Linux can lack a key store');
  await open(page, 'Record phrases');
  await expect(page.getByText('На цьому комп’ютері записувати не можна')).toBeVisible();
  await page.getByText('English', { exact: true }).click();
  await expect(page.getByText('Recording is not possible on this computer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add person' })).toHaveCount(0);
  await open(page, 'Train');
  await expect(page.getByText('На цьому комп’ютері навчання неможливе')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Додати відео' })).toHaveCount(0);
});
