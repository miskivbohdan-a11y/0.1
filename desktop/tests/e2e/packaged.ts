// Checks an installed or unpacked build: npm run test:packaged -- /opt/Gestura/gestura
// With GESTURA_EXPECT_ENCRYPTION=1 it also needs a system key store and checks encrypted history.
// The release build refuses Node's debugger, so this talks to its window only.
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { chromium, type Page } from '@playwright/test';
import { openDatabase } from '../../src/main/storage/database.ts';

const executable = process.argv[2];
if (!executable) throw new Error('Give the path of the program.');
const expectEncryption = process.env.GESTURA_EXPECT_ENCRYPTION === '1';
const userData = mkdtempSync(join(tmpdir(), 'gestura-packaged-'));
if (expectEncryption) {
  // Stands for a user who allowed the camera earlier: a system dialog cannot be clicked from here.
  const database = openDatabase(join(userData, 'gestura.db'));
  database.exec("INSERT INTO media_consent (kind, access) VALUES ('camera', 'granted')");
  database.close();
}
const camera = process.env.GESTURA_TEST_PERSON_VIDEO;
/** A folder with lesson-1.mp4, lesson-2.webm and an .srt for each, showing the same two messages. */
const lesson = process.env.GESTURA_TEST_LESSON;
const shots = process.env.GESTURA_TEST_OUTPUT;
if (shots) mkdirSync(shots, { recursive: true });
const started = performance.now();

/** From films and video files to a model that works in live translation. */
async function trainOnLessons(page: Page, folder: string, save: (name: string) => Promise<void>) {
  const shot = async (name: string) => {
    await save(name);
    const { violations } = await new AxeBuilder({ page }).setLegacyMode(true).analyze();
    const found = violations.map((v) => `${name}: ${v.id} ${v.nodes[0]?.html}`);
    if (found.length > 0) throw new Error(found.join('\n'));
  };
  const checkLargeText = async (name: string) => {
    await page.evaluate(() => window.gestura.settings.update({ textScale: 2 }));
    await page.waitForTimeout(300);
    await save(`${name}-large`);
    const overflow = await page.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth);
    await page.evaluate(() => window.gestura.settings.update({ textScale: 1 }));
    if (overflow > 1) throw new Error(`${name}: too wide with large text by ${overflow} pixels`);
  };
  const main = page.getByRole('main');
  const button = (name: string | RegExp) => main.getByRole('button', { name, exact: true });
  const clips = () => page.evaluate(async () => (await window.gestura.training.state()).clips);
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  await button('Підготувати записи (2)').click();
  await main.getByText('Готово до навчання: 2 з 2').waitFor({ timeout: 60_000 });
  await shot('train-videos');

  for (const [index, file] of ['lesson-1.mp4', 'lesson-2.webm'].entries()) {
    await button('Додати відео').click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Назва').fill(`Урок ${index + 1}`);
    await form.getByLabel('Автор або канал').fill('Тестовий автор');
    await form.getByLabel('Чому вам можна').selectOption('cc-by-nc');
    await form.getByRole('button', { name: 'Зберегти' }).click();
    await form.getByText('Підтвердьте, що ви це перевірили').waitFor();
    await form.getByRole('switch').click();
    if (index === 0) await shot('train-source');
    await form.getByRole('button', { name: 'Зберегти' }).click();
    await main.getByLabel('Виберіть файл відео').setInputFiles(join(folder, file));
    const subtitles = file.replace(/\.\w+$/, '.srt');
    await main.getByLabel('Субтитри').setInputFiles(join(folder, subtitles));
    await main.getByLabel('Код людини на відео').fill(`L${index + 1}`);
    const before = performance.now();
    // The message of the first lesson may still be on screen, so the clips themselves are counted.
    const expected = (await clips()).length + 10;
    await button('Додати всі як фрагменти (10)').click();
    while ((await clips()).length < expected) {
      if (performance.now() - before > 120_000) throw new Error('The clips were not added.');
      await page.waitForTimeout(500);
    }
    await page.getByText('Додано фрагментів: 10, пропущено: 0').first().waitFor();
    console.log(`${file}: 10 clips in ${Math.round(performance.now() - before)} ms`);
    if (index === 0) {
      await main
        .getByRole('button', { name: /^Нове слово/ })
        .first()
        .click();
      await page.waitForTimeout(1800);
      await shot('train-cut');
      await checkLargeText('train-cut');
      await button('Додати фрагмент').click();
      await page.getByText('Фрагмент додано').waitFor({ timeout: 30_000 });
    }
    await main.getByRole('button', { name: 'До списку', disabled: false }).click();
  }
  const measured = await clips();
  if (measured.length !== 23) throw new Error(`Expected 23 clips, found ${measured.length}`);
  console.log(
    'clips',
    measured.map(({ signer, hands, face, body }) => [signer, hands, face, body].join(' ')),
  );

  await main.getByText('Фрази', { exact: true }).click();
  await shot('train-messages');
  await checkLargeText('train-messages');
  await main.getByText('Навчання', { exact: true }).click();
  const begin = performance.now();
  await button('Навчити модель').click();
  await main.getByText('Перше припущення правильне').waitFor({ timeout: 300_000 });
  console.log(`trained in ${Math.round(performance.now() - begin)} ms`);
  await shot('train-result');
  await checkLargeText('train-result');
  const use = main.getByRole('switch', { name: 'Використовувати в живому перекладі' });
  await use.click();
  await page.getByRole('button', { name: 'Live translation', exact: true }).click();
  await main.getByText('Signing to text', { exact: true }).click();
  await main.getByText('Your own model, experimental').waitFor();
  await shot('train-live');
  console.log('films and lessons became clips, and the trained model is in use');
}

const app = spawn(
  executable,
  [
    ...process.argv.slice(3), // the project folder, to check a development build
    '--remote-debugging-port=0',
    '--use-fake-device-for-media-stream',
    ...(camera ? [`--use-file-for-fake-video-capture=${camera}`] : []),
    // A virtual display has no desktop, so Electron cannot tell which key store to use.
    ...(expectEncryption && process.platform === 'linux'
      ? ['--password-store=gnome-libsecret']
      : []),
  ],
  {
    env: { ...process.env, GESTURA_USER_DATA: userData },
    stdio: ['ignore', 'inherit', 'pipe'],
  },
);
const ended = new Promise<number | null>((resolve) => app.once('exit', resolve));
let log = '';
let view: Page | undefined;
try {
  const endpoint = await new Promise<string>((resolve, reject) => {
    app.stderr.on('data', (chunk) => {
      log += chunk;
      const found = /DevTools listening on (ws:\S+)/.exec(log);
      if (found?.[1]) resolve(found[1]);
    });
    void ended.then((code) => reject(new Error(`The app ended with code ${code}.\n${log}`)));
    setTimeout(() => reject(new Error(`The app did not start.\n${log}`)), 30_000).unref();
  });
  const browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  const page = context?.pages()[0] ?? (await context?.waitForEvent('page'));
  if (!page) throw new Error('No window opened.');
  view = page;
  page.on('pageerror', (error) => console.error('page error:', error.message));
  await page.getByText('Working offline').waitFor({ timeout: 30_000 });
  console.log(`engine ready after ${Math.round(performance.now() - started)} ms`);
  await page.getByRole('button', { name: 'Live translation', exact: true }).click();
  await page.getByLabel('Type a sentence to sign').fill('Доброго дня');
  await page.getByRole('button', { name: 'Sign it' }).click();
  await page.getByText('No USL recordings yet').waitFor();
  const info = await page.evaluate(() => window.gestura.app.info());
  if (!info.packaged && process.argv.length < 4) throw new Error('This is a development build.');
  console.log('window, engine and translation routing work', info);

  if (expectEncryption) {
    const secret = 'My appointment is at ten';
    await page.evaluate(() => window.gestura.settings.update({ historyEnabled: true }));
    await page.getByRole('button', { name: 'Conversation', exact: true }).click();
    await page.getByLabel('Type a reply').fill(secret);
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await page.getByRole('main').getByText(secret).waitFor();
    for (const name of ['gestura.db', 'gestura.db-wal']) {
      const file = join(userData, name);
      if (existsSync(file) && readFileSync(file).includes(secret)) {
        throw new Error(`${name} holds readable history.`);
      }
    }
    await page.getByRole('button', { name: 'Delete all history' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete all history' }).click();
    await page.getByText('Nothing saved yet').waitFor();
    console.log('history is encrypted on disk, readable in the app, and deleted on request');

    const shot = async (name: string) => {
      if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });
    };
    const films = () => {
      const folder = join(userData, 'recordings');
      return existsSync(folder) ? readdirSync(folder) : [];
    };
    const button = (name: string) =>
      page.getByRole('main').getByRole('button', { name, exact: true });
    await page.getByRole('button', { name: 'Record phrases', exact: true }).click();
    await button('Додати людину').click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Зберегти' }).click();
    await form.getByText('Без цих трьох підтверджень').waitFor();
    for (const name of [/18 років/, /підписала форму/, /навчання моделі/]) {
      await form.getByRole('switch', { name }).click();
    }
    await shot('person');
    await form.getByRole('button', { name: 'Зберегти' }).click();
    await page.getByText('Запишіть код P001').waitFor();
    await button('Увімкнути камеру').click();
    await button('Записати').waitFor({ timeout: 30_000 });
    if (camera) await page.getByText('Обидві руки').waitFor({ timeout: 30_000 });
    await shot('studio');

    const film = async () => {
      await page.keyboard.press('F8');
      await page.getByText('Триває запис').waitFor();
      await page.waitForTimeout(2500);
      await shot('filming');
      await page.keyboard.press('F8');
      await button('Залишити').waitFor();
    };
    await film();
    await shot('review');
    if (films().length > 0) throw new Error('A film was stored before anyone chose to keep it.');
    await button('Зняти ще раз').click();
    await page.getByText('Триває запис').waitFor();
    await page.waitForTimeout(2500);
    await page.keyboard.press('F8');
    await button('Залишити').click();
    await page.getByText('Записано 1 з').waitFor();
    await film();
    await page.keyboard.press('F8');
    await page.getByText('Записано 2 з').waitFor();
    if (films().length !== 2) throw new Error(`Expected two films, found ${films()}`);
    for (const name of films()) {
      const start = readFileSync(join(userData, 'recordings', name)).subarray(0, 4);
      if (start.toString('hex') === '1a45dfa3') throw new Error('A film is not encrypted.');
    }
    const measured = await page.evaluate(async () => {
      const { takes } = await window.gestura.recordings.state();
      return Promise.all(
        takes.map(async ({ id, itemId, fps, durationMs, width, height, hands, face, body }) => ({
          ...{ itemId, fps, durationMs, width, height, hands, face, body },
          bytes: (await window.gestura.recordings.readTake(id)).byteLength,
        })),
      );
    });
    console.log('two phrases filmed and stored encrypted', measured);
    await page.getByRole('button', { name: /^Добрий день/ }).click();
    await button('Переглянути запис 1').click();
    await page.locator('video.film').waitFor();
    await page.waitForFunction(
      () => (document.querySelector<HTMLVideoElement>('video.film')?.currentTime ?? 0) > 0.3,
    );
    await shot('playback');
    if (process.env.GESTURA_KEEP_FILM) {
      const bytes = await page.evaluate(async () => {
        const { takes } = await window.gestura.recordings.state();
        return [...(await window.gestura.recordings.readTake(takes[0]?.id ?? ''))];
      });
      writeFileSync(process.env.GESTURA_KEEP_FILM, Buffer.from(bytes));
    }

    if (lesson) await trainOnLessons(page, lesson, shot);
    await page.getByRole('button', { name: 'Record phrases', exact: true }).click();
    await page.getByLabel('Людина', { exact: true }).selectOption({ label: 'P001' });
    await button('Видалити людину й відео').click();
    await form.getByRole('button', { name: 'Видалити людину й відео' }).click();
    await page.getByText('P001 і всі відео цієї людини видалено').waitFor();
    if (films().length > 0) throw new Error('Films were left after withdrawal.');
    const left = await page.evaluate(async () => (await window.gestura.training.state()).clips);
    if (left.some((clip) => clip.takeId)) throw new Error('Clips were left after withdrawal.');
    console.log('kept films play, and withdrawal deletes all of them');
  }
  await browser.close();
} catch (error) {
  if (shots) await view?.screenshot({ path: join(shots, 'failed.png') }).catch(() => {});
  console.error(log);
  throw error;
} finally {
  if (app.exitCode === null && app.kill()) await ended;
  rmSync(userData, { recursive: true, force: true });
}

// Playwright would keep the process alive for its longest time limit.
process.exit(0);
