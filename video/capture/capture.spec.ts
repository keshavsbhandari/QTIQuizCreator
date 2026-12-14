// The film's captures: every state the film shows, taken from the built extension (npm run build first).
//   npx playwright test --config video/capture/playwright.config.ts            wide, 1280×720 at 2× → qtiquiz-45s/assets
//   TALL=1 npx playwright test --config video/capture/playwright.config.ts     tall, 540×960 at 2× → qtiquiz-45s-tall/assets
// Each capture is a real screen of the app or of a Canvas page with the extension on; where the film's cursor
// points is measured here and written to build/rects.json, in page pixels.
import { chromium, expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readQuizZip, takePage, URL_TAKE, type ZipItem } from '../../store/shots/canvas-page';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const EXT = join(ROOT, '.output', 'chrome-mv3');
const TALL = !!process.env.TALL;
const PROJECT = join(ROOT, 'video', TALL ? 'qtiquiz-45s-tall' : 'qtiquiz-45s');
const OUT = join(PROJECT, 'assets');
const W = TALL ? 540 : 1280;
const H = TALL ? 960 : 720;
const QUIZ = readFileSync(join(ROOT, 'store', 'showcase-quiz.json'), 'utf8');
const DRAFT = JSON.parse(readFileSync(join(ROOT, 'store', 'showcase-draft.json'), 'utf8'));

let context: BrowserContext;
let extId: string;
let items: ZipItem[] = [];
let notice = '';
const rects: Record<string, [number, number, number, number]> = {};

test.beforeAll(async () => {
  mkdirSync(join(PROJECT, 'build'), { recursive: true });
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    acceptDownloads: true,
    viewport: { width: W, height: H },
    deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker');
  extId = worker.url().split('/')[2]!;
  await context.addInitScript(() => {
    if (location.protocol === 'chrome-extension:') {
      sessionStorage.setItem('qtiq:tab-started', '1');
      localStorage.setItem('qtiq:tour-done', '1');
    }
  });
  await new Promise(resolve => setTimeout(resolve, 1500));
  for (const p of context.pages()) if (p.url().includes('options.html')) await p.close();
});

test.afterAll(async () => {
  writeFileSync(join(PROJECT, 'build', 'rects.json'), JSON.stringify(rects, null, 1) + '\n');
  await context.close();
});

const shot = async (page: Page, name: string, settle = 500) => {
  await page.waitForTimeout(settle);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
};

/** Where a control is on the screen just taken, in page pixels. */
async function rect(name: string, locator: Locator) {
  const b = (await locator.boundingBox())!;
  rects[name] = [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
}

/** Scrolls so the element's top sits `above` pixels under the top of the window. */
async function scrollTo(page: Page, locator: Locator, above = 24) {
  await locator.evaluate((el, above) => {
    let box: Element | null = el.parentElement;
    // The nearest scrolling box, else the page.
    while (box && !(box.scrollHeight > box.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    const top = el.getBoundingClientRect().top;
    if (box && box !== document.body && box !== document.documentElement) box.scrollTop += top - box.getBoundingClientRect().top - above;
    else scrollBy(0, top - above);
  }, above);
  await page.waitForTimeout(400);
}

/** Moves a launcher's angle slider, as dragging it would. */
async function setAngle(scope: Locator, angle: number) {
  await scope.locator('input[type="range"]').nth(1).evaluate((input, angle) => {
    (input as HTMLInputElement).value = String(angle);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, angle);
}

test('the app', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/options.html`);
  await page.waitForSelector('body[data-ready="true"]');
  await page.evaluate(async ({ draft }) => {
    const settings = (await chrome.storage.local.get('qtiq:settings'))['qtiq:settings'] ?? {};
    await chrome.storage.local.set({
      'qtiq:settings': { ...settings, scoring: 'weighted', totalPoints: 60, codeTheme: 'github-dark' },
      'qtiq:draft': { ...draft, json: '', quizName: 'projectile-motion', keep: true },
    });
  }, { draft: DRAFT });
  await page.reload();
  await page.waitForSelector('body[data-ready="true"]');
  await page.waitForTimeout(800);

  // Step 1: the settings as a document, then the plan, question by question.
  const editPlan = page.locator('button.slot.add', { hasText: 'Edit plan' });
  await shot(page, 'build');
  await rect('editPlan', editPlan);
  await editPlan.click();
  await shot(page, 'plan', 900);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // Step 2, waiting for the quiz; then the quiz from the chat, and Preview comes on top.
  if (TALL) {
    // In the side panel, Write and Quiz are tabs: step 2 and Preview are under Quiz.
    const openIn = page.getByRole('button', { name: 'Open in Claude' });
    await scrollTo(page, openIn, 640);
    await rect('openClaude', openIn);
    await rect('quizTab', page.locator('.view-tab[data-view="quiz"]'));
    await shot(page, 'write-end');
    await page.click('.view-tab[data-view="quiz"]');
    await page.waitForTimeout(500);
    await page.evaluate(() => scrollTo(0, 0));
  }
  await shot(page, 'ready-0');
  await page.locator('#json').evaluate((box, text) => {
    (box as HTMLTextAreaElement).value = text;
    box.dispatchEvent(new Event('input'));
  }, QUIZ);
  await expect(page.locator('#questions > li')).toHaveCount(6);
  await page.waitForTimeout(1400);
  if (TALL) await scrollTo(page, page.locator('#previewBody'), 0);
  else await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'preview-top', 600);
  await rect('pill', page.locator('#previewCount'));
  await rect('q1points', page.locator('.score-tags[data-score-for="1"] .points-tag'));

  // The launcher, played with in Preview.
  const launcher = page.locator('#questions > li').first().locator('qqc-interactive');
  await scrollTo(page, launcher, TALL ? 12 : 8);
  for (const angle of [20, 30, 45, 60, 70]) {
    await setAngle(launcher, angle);
    await shot(page, `launch-${angle}`, 250);
  }
  await rect('angle', launcher.locator('input[type="range"]').nth(1));
  await setAngle(launcher, 45);

  // The code question, colored.
  await scrollTo(page, page.locator('#questions > li').nth(1), TALL ? 12 : 16);
  await shot(page, 'code');

  await page.evaluate(() => scrollTo(0, 0));
  if (TALL) await scrollTo(page, page.locator('#previewBody'), 0);
  await page.waitForTimeout(400);
  // Points by hand: question 1 set to 20; the others share the rest.
  const q1points = page.locator('.score-tags[data-score-for="1"] .points-tag');
  await q1points.click();
  await shot(page, 'points-1', 300);
  await page.keyboard.type('20');
  await shot(page, 'points-2', 200);
  await page.keyboard.press('Enter');
  await shot(page, 'points-3', 700);
  // Back to the scoring, for the captures that follow.
  await page.locator('.score-tags[data-score-for="1"] .points-tag').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  // Until the toasts have gone.
  await page.waitForTimeout(5000);

  // Export: the scoring, and Download.
  if (!TALL) {
    await page.click('#foldBuild');
    await page.waitForTimeout(900);
  }
  await scrollTo(page, page.locator('#download'), H - 230);
  await shot(page, 'export-0');
  await rect('download', page.locator('#download'));
  const downloading = page.waitForEvent('download');
  await page.click('#download');
  ({ items, notice } = readQuizZip((await (await downloading).path())!));
  await shot(page, 'export-1', 600);

  // Try it, on the code question.
  if (!TALL) {
    await page.click('#foldPreview');
    await page.waitForTimeout(900);
  } else {
    await scrollTo(page, page.locator('#tryQuiz'), 200);
  }
  await page.click('#tryQuiz');
  const dialog = page.locator('dialog.try');
  const next = dialog.locator('.try-foot .main');
  await dialog.getByText('Just run a timer').click();
  await next.click();
  await dialog.getByText('One question at a time').click();
  await next.click();
  await dialog.getByText('Keep trying until it is right').click();
  await next.click();
  await dialog.locator('.try-option', { hasText: '45°' }).first().click();
  await next.click();
  await page.waitForTimeout(1200);
  await dialog.evaluate(d => { for (const el of [d, ...d.querySelectorAll('*')]) if (el.scrollTop) el.scrollTop = 0; });
  await shot(page, 'try-0', 600);
  const right = dialog.locator('.try-option', { hasText: '60 17' }).first();
  await rect('tryRight', right);
  await right.click();
  await shot(page, 'try-1', 900);
  await page.close();
});

test('on Canvas', async () => {
  expect(items).toHaveLength(6);
  await context.route('https://school.instructure.com/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: takePage(items, notice) }));
  const page = await context.newPage();
  await page.goto(URL_TAKE);
  await expect(page.locator('qqc-interactive')).toHaveCount(2);
  await page.waitForTimeout(1500);

  // The top: the notice turned into the "ready" line, and the student's summary.
  await shot(page, 'canvas-top');

  // The launcher on Canvas, as a student moves it, then the answer.
  const holder = (n: number) => page.locator(`#question_${n}`).locator('xpath=ancestor::div[contains(@class,"question_holder")][1]');
  const launcher = page.locator('#question_1 qqc-interactive');
  await scrollTo(page, launcher, TALL ? 12 : 8);
  for (const angle of [30, 45, 60]) {
    await setAngle(launcher, angle);
    await shot(page, `canvas-launch-${angle}`, 250);
  }
  await setAngle(launcher, 45);
  await scrollTo(page, holder(1), 12);
  await page.locator('#question_1 .answer', { hasText: '45°' }).first().click();
  await page.locator('#question_2 .answer', { hasText: '60 17' }).first().click();

  // The written answer, typed into the answer editor: a heading, a sentence, an equation.
  await scrollTo(page, holder(5), 12);
  const editor = page.locator('#question_5 [contenteditable="true"]').first();
  await shot(page, 'essay-0');
  await rect('editor', editor);
  await editor.click();
  await page.keyboard.type('Why 45° goes farthest');
  await shot(page, 'essay-1', 200);
  await page.keyboard.press('Enter');
  await page.keyboard.type('The range is $R = \\frac{v_0^2 \\sin 2\\theta}{g}$');
  await shot(page, 'essay-2', 200);
  await page.keyboard.type(', largest when 2θ = 90°.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- Air resistance lowers the best angle.');
  await editor.evaluate(el => (el as HTMLElement).blur());
  await shot(page, 'essay-3', 400);

  // Dark, from the dock, on the code question.
  await scrollTo(page, holder(2), 12);
  await shot(page, 'canvas-light');
  const moon = page.locator('.qqc-dock button').first();
  await rect('moon', moon);
  await moon.click();
  await shot(page, 'canvas-dark', 600);
  await page.close();
});
