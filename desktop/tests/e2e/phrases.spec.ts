import type { ElectronApplication, Page } from '@playwright/test';
import { expect, open, test, testCard } from './launch';

/** The fixture is a test card that says "not sign language". It checks playback only. */
async function addRecording(
  app: ElectronApplication,
  page: Page,
  meaning: string,
  approved: boolean,
) {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never;
  }, testCard);
  await page.getByRole('button', { name: 'Add recording' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('button', { name: 'Choose video' }).click();
  await expect(form.getByText('test-card.webm')).toBeVisible();
  await form.getByLabel(/What the recording says/).fill(meaning);
  await form.getByLabel(/^Signer/).fill('Nobody (test card)');
  await form.getByLabel('Licence of the recording').fill('Test only');
  await form.getByRole('button', { name: 'Save recording' }).click();
  await expect(form.getByRole('alert')).toContainText('consent');
  await form.getByRole('switch', { name: 'The signer agreed to this use' }).click();
  if (approved) {
    await form.getByRole('switch', { name: 'A native signer approved it' }).click();
    await form.getByLabel(/Name of the native signer/).fill('Test reviewer');
  }
  await form.getByRole('button', { name: 'Save recording' }).click();
  await expect(form).toHaveCount(0);
}

test('recordings play for the same meaning only, and drafts never', async ({ app, page }) => {
  await open(page, 'Languages');
  await page.getByRole('heading', { name: 'British Sign Language' }).click();
  await addRecording(app, page, 'Where is the exit?', true);
  await addRecording(app, page, 'I need a doctor', false);
  await expect(page.getByText(/Draft: not shown/)).toBeVisible();

  await open(page, 'Live translation');
  await page.getByLabel('Spoken language').selectOption('en');
  await page.getByLabel('Sign language to show').selectOption('bfi');
  const type = async (text: string) => {
    await page.getByLabel('Type a sentence to sign').fill(text);
    await page.getByRole('button', { name: 'Sign it' }).click();
  };
  const video = page.locator('video');

  await type('where is the exit');
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.2);
  await expect(page.getByText(/Nobody \(test card\)/)).toBeVisible();

  await type('Where is the exam?');
  await expect(page.getByText('No recording says exactly this')).toBeVisible();
  await expect(video).toHaveCount(0);

  await type('I need a doctor');
  await expect(page.getByText('No recording says this')).toBeVisible();
  await expect(video).toHaveCount(0);

  // The same words in another sign language must not use the BSL recording.
  await page.getByLabel('Sign language to show').selectOption('ase');
  await type('Where is the exit?');
  await expect(page.getByText('No ASL recordings yet')).toBeVisible();
});
