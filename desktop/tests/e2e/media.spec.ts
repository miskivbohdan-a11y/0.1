import { expect, models, open, personVideo, test } from './launch';

test.describe('permission refused', () => {
  test.use({ allowMedia: false });
  test('the camera stays off and the reason is shown', async ({ page }) => {
    await open(page, 'Live translation');
    await page.getByText('Signing to text').click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page.getByText('The camera is not allowed')).toBeVisible();
    await expect(page.getByText('Camera off').first()).toBeVisible();
    // The page cannot go around the question either.
    const error = await page.evaluate(() =>
      navigator.mediaDevices.getUserMedia({ video: true }).then(
        () => 'opened',
        (e: Error) => e.name,
      ),
    );
    expect(error).toBe('NotAllowedError');
  });
});

test.describe('microphone', () => {
  test.use({ withModels: true });
  test.skip(!models, 'set GESTURA_TEST_MODELS to a folder with installed models');

  test('refused microphone', async ({ page, app }) => {
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = (async () => ({ response: 1 })) as never;
    });
    await open(page, 'Live translation');
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.getByText('The microphone is not allowed')).toBeVisible();
  });

  test('real speech becomes captions', async ({ page }) => {
    await open(page, 'Live translation');
    await page.getByText('Captions only').click();
    await page.getByLabel('Spoken language').selectOption('en');
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.getByText('Microphone on')).toBeVisible();
    const transcript = page.getByRole('log');
    await expect(transcript).toContainText(/good morning, how can i help you today/i);
    await expect(transcript).toContainText(/take a seat in the waiting room/i);
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByText('Microphone off')).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByText('Microphone on')).toBeVisible();
    await page.keyboard.press('F8');
    await expect(page.getByRole('button', { name: 'Start listening' })).toBeVisible();
    await expect(page.getByText('Microphone off')).toBeVisible();
  });

  test('a conversation: speech is read, a typed reply is spoken', async ({ page }) => {
    await open(page, 'Conversation');
    await page.getByLabel('Spoken language').selectOption('en');
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.getByRole('log')).toContainText(/how can i help you/i);
    await page.getByRole('button', { name: 'Stop' }).click();
    await page.getByLabel('Type a reply').fill('Hello, I have an appointment.');
    const spoken = page.waitForResponse((r) => r.url().endsWith('/v1/speech/synthesize'));
    await page.getByRole('button', { name: 'Say it' }).click();
    expect((await spoken).status()).toBe(200);
    await expect(page.getByRole('button', { name: 'Speaking' })).toBeVisible();
  });
});

test.describe('camera', () => {
  test('without a person nothing is claimed', async ({ page }) => {
    await open(page, 'Live translation');
    await page.getByText('Signing to text').click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page.getByText('Camera on').first()).toBeVisible();
    await expect(page.getByText('Gestura cannot translate USL yet')).toBeVisible();
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('Camera off').first()).toBeVisible();
  });

  test.describe('with a person', () => {
    test.use({ camera: personVideo ?? null });
    test.skip(!personVideo, 'set GESTURA_TEST_PERSON_VIDEO to a film of a person');
    test('hands, face and body are followed', async ({ page }) => {
      await open(page, 'Live translation');
      await page.getByText('Signing to text').click();
      await page.getByRole('button', { name: /^Start/ }).click();
      await expect(page.getByText('Both hands')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.readouts')).toContainText(/Tracking\d+ fps/);
    });
  });
});
