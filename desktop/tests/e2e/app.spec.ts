import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { expect, open, test } from './launch';

const pages = [
  'Dashboard',
  'Live translation',
  'Conversation',
  'Languages',
  'History',
  'Settings',
  'Record phrases',
  'Train',
];

test('the page is isolated from the computer and the internet', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const blocked = async (action: () => unknown) => {
      try {
        await action();
        return false;
      } catch {
        return true;
      }
    };
    const bridge = window.gestura;
    return {
      node:
        typeof (window as { require?: unknown }).require +
        typeof (window as { process?: unknown }).process,
      // Playwright's own calls may use eval, so the attempt runs from a timer of the page.
      eval: await new Promise((resolve) =>
        setTimeout(() => blocked(() => new Function('return 1')()).then(resolve)),
      ),
      internet: await blocked(() => fetch('https://example.com')),
      newWindow: window.open('https://example.com') === null,
      badSetting: await blocked(() => bridge.settings.update({ textScale: 99 } as never)),
      badLink: await blocked(() => bridge.app.openExternal('file:///etc/passwd')),
      engineWithoutToken: await bridge.engine
        .state()
        .then((s) => (s.status === 'ready' ? fetch(`${s.baseUrl}/v1/languages`) : null))
        .then((r) => r?.status),
    };
  });
  expect(result).toEqual({
    node: 'undefinedundefined',
    eval: true,
    internet: true,
    newWindow: true,
    badSetting: true,
    badLink: true,
    engineWithoutToken: 401,
  });
});

test('every page opens by keyboard and passes the accessibility check', async ({
  page,
  errors,
}) => {
  test.setTimeout(90_000);
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((t) => window.gestura.settings.update({ theme: t }), theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const [index, name] of pages.entries()) {
      await page.keyboard.press(`Alt+${index + 1}`);
      const item = page.getByRole('navigation').getByRole('button', { name, exact: true });
      await expect(item).toHaveAttribute('aria-current', 'page');
      const { violations } = await new AxeBuilder({ page }).setLegacyMode(true).analyze();
      const found = violations.map((v) => `${name}, ${theme}: ${v.id} ${v.nodes[0]?.html}`);
      expect.soft(found).toEqual([]);
    }
  }
  expect(errors).toEqual([]);
});

test('large text and high contrast keep every page usable', async ({ page }) => {
  await page.evaluate(() => window.gestura.settings.update({ textScale: 2, highContrast: true }));
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  for (const name of pages) {
    await open(page, name);
    await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
    const overflow = await page
      .locator('main')
      .evaluate((main) => main.scrollWidth - main.clientWidth);
    expect.soft(overflow, name).toBeLessThanOrEqual(1);
  }
});

test('language choices are independent and kept', async ({ page }) => {
  await open(page, 'Live translation');
  await page.getByLabel('Spoken language').selectOption('de');
  await page.getByLabel('Sign language to show').selectOption('sgg');
  await page.getByText('Signing to text').click();
  await page.reload();
  const kept = await page.evaluate(() => window.gestura.settings.get());
  expect(kept).toMatchObject({ spokenInput: 'de', signTarget: 'sgg', signSource: 'ukl' });
});

test('the main languages come first', async ({ page }) => {
  await open(page, 'Live translation');
  const main = (label: string) =>
    page.getByLabel(label).locator('optgroup').first().locator('option').allTextContents();
  expect(await main('Sign language to show')).toEqual([
    'Ukrainian Sign Language (USL)',
    'German Sign Language (DGS)',
    'International Sign (IS)',
  ]);
  expect((await main('Spoken language')).map((name) => name.split(' ')[0])).toEqual([
    'Ukrainian',
    'German',
    'English',
  ]);
});

test('missing models are offered, never pretended', async ({ page }) => {
  await open(page, 'Live translation');
  await expect(page.getByRole('button', { name: 'Start listening' })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Install/ }).first()).toBeVisible();
  // Typing works without any model, and says honestly that no recording exists.
  await page.getByLabel('Type a sentence to sign').fill('Доброго дня');
  await page.getByRole('button', { name: 'Sign it' }).click();
  await expect(page.getByText('No USL recordings yet')).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);
});

test('demo mode is labelled everywhere and never saved', async ({ page }) => {
  await page.getByRole('button', { name: 'Try with sample data' }).click();
  await expect(page.getByText(/Demo mode: everything you see is sample text/)).toBeVisible();
  await open(page, 'Conversation');
  await page.getByRole('button', { name: 'Play sample' }).click();
  await expect(page.getByText('Доброго ранку. Чим я можу допомогти?').first()).toBeVisible();
  await expect(page.getByText('No signing is shown in the demo')).toBeVisible();
  await page.getByRole('button', { name: 'Leave demo' }).click();
  await expect(page.getByText('Доброго ранку. Чим я можу допомогти?')).toHaveCount(0);
  expect(await page.evaluate(() => window.gestura.history.status())).toMatchObject({ count: 0 });
});

test('the engine restarts after a crash', async ({ page, app }) => {
  test.skip(process.platform === 'win32', 'uses pgrep');
  const found = execFileSync('pgrep', ['-P', String(app.process().pid), '-f', 'gestura serve']);
  process.kill(Number(found.toString().trim()), 'SIGKILL');
  await expect(page.getByText('Engine is starting')).toBeVisible();
  await expect(page.getByText('Working offline')).toBeVisible({ timeout: 30_000 });
});
