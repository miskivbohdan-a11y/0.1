import { expect, models, open, personVideo, test } from './launch';

// Measures instead of judging: numbers depend on the computer. Run it alone, on an idle machine.
test.use({ withModels: true, camera: personVideo ?? null });
test.skip(!process.env.GESTURA_MEASURE || !models || !personVideo, 'set GESTURA_MEASURE=1');

test('measure', async ({ page }) => {
  const usage = async (label: string) => {
    const values = await page.evaluate(async () => {
      const state = await window.gestura.engine.state();
      if (state.status !== 'ready') return null;
      const headers = { authorization: `Bearer ${state.token}` };
      const read = async () => ({
        app: await window.gestura.app.metrics(),
        engine: await (await fetch(`${state.baseUrl}/v1/metrics`, { headers })).json(),
      });
      await read(); // processor use counts from the previous reading
      await new Promise((resolve) => setTimeout(resolve, 6000));
      return read();
    });
    console.log(label, JSON.stringify(values));
  };
  await usage('idle');
  await open(page, 'Live translation');
  await page.getByLabel('Spoken language').selectOption('en');
  await page.getByRole('button', { name: 'Start listening' }).click();
  await usage('listening');
  await expect(page.getByRole('log')).toContainText(/waiting room/i);
  await page.getByText('Signing to text').click();
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page.getByText('Both hands')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4000);
  await usage('camera');
  console.log(await page.locator('.readouts').innerText());
});
