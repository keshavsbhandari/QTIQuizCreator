// The Chrome Web Store screenshots, 1280×800, taken from the built extension (npm run build first):
//   npx playwright test --config store/shots/playwright.config.ts
// The quiz is store/showcase-quiz.json and step 1's settings store/showcase-draft.json. The Canvas pages are
// laid out as Canvas lays out a Classic Quiz (see e2e/canvas.spec.ts), with the questions taken from the zip
// the app downloads, so they show exactly what an imported quiz carries.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POWERED_SVG } from '../../src/lib/decktly';
import { readQuizZip, takePage, URL_TAKE, type ZipItem } from './canvas-page';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const EXT = join(ROOT, '.output', 'chrome-mv3');
const OUT = join(ROOT, 'store', 'screenshots');
const QUIZ = readFileSync(join(ROOT, 'store', 'showcase-quiz.json'), 'utf8');
const DRAFT = JSON.parse(readFileSync(join(ROOT, 'store', 'showcase-draft.json'), 'utf8'));
const W = 1280;
const H = 800;

let context: BrowserContext;
let extId: string;
/** The questions as the zip carries them, for the Canvas pages. */
let items: ZipItem[] = [];
let notice = '';

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    acceptDownloads: true,
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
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
  await context.close();
});

async function openApp(): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/options.html`);
  await page.waitForSelector('body[data-ready="true"]');
  return page;
}

const shot = (page: Page, name: string) => page.screenshot({ path: join(OUT, name) });

test('the app', async () => {
  const page = await openApp();
  // The quiz and its settings, as the chat would have left them: scored by difficulty, 60 points.
  await page.evaluate(async ({ draft, json }) => {
    const settings = (await chrome.storage.local.get('qtiq:settings'))['qtiq:settings'] ?? {};
    await chrome.storage.local.set({
      'qtiq:settings': { ...settings, scoring: 'weighted', totalPoints: 60, codeTheme: 'github-dark' },
      'qtiq:draft': { ...draft, json, quizName: 'projectile-motion', keep: true },
    });
  }, { draft: DRAFT, json: QUIZ });
  await page.reload();
  await page.waitForSelector('body[data-ready="true"]');
  await expect(page.locator('#questions > li')).toHaveCount(6);
  await page.waitForTimeout(1200);

  // 1. Preview: the quiz as Canvas will show it, the launcher drawn, code colored.
  await shot(page, '1-preview.png');

  // 2. Build: step 1 as a short document, and the plan, question by question.
  await page.click('#foldBuild');
  await page.waitForTimeout(900);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  await shot(page, '2-build.png');

  // The zip, as the teacher downloads it: its questions go onto the Canvas pages below.
  const downloading = page.waitForEvent('download');
  await page.click('#download');
  ({ items, notice } = readQuizZip((await (await downloading).path())!));
  expect(items).toHaveLength(6);

  // 3. Try it: the quiz taken as a student would, one question at a time.
  await page.click('#foldPreview');
  await page.waitForTimeout(900);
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
  await dialog.locator('.try-option', { hasText: '60 17' }).first().click();
  await page.waitForTimeout(2000);
  await dialog.evaluate(d => { for (const el of [d, ...d.querySelectorAll('*')]) if (el.scrollTop) el.scrollTop = 0; });
  await page.waitForTimeout(600);
  await shot(page, '3-try-it.png');
  await dialog.getByRole('button', { name: 'Close the try' }).click();
  await page.close();
});

/** A student's answer to the written question, as Canvas saved it. */
const ESSAY_ANSWER = '<h3>Why 45° goes farthest</h3><p>The range is \\(R = \\dfrac{v_0^2 \\sin 2\\theta}{g}\\). For a fixed launch speed only \\(\\sin 2\\theta\\) changes, and it is largest when \\(2\\theta = 90^\\circ\\).</p>' +
  '<ul><li>30° and 60° give the same range, since \\(\\sin 60^\\circ = \\sin 120^\\circ\\).</li><li>With air resistance the ball slows on its way, so the best angle drops below 45°.</li></ul>' +
  '<pre><code class="language-python">best = max(range(5, 90, 5), key=lambda a: flight_range(28, a))\nprint(best)  # 45</code></pre>';

test('on Canvas', async () => {
  expect(items).toHaveLength(6);
  await context.route('https://school.instructure.com/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: takePage(items, notice, { 5: ESSAY_ANSWER }) }));
  const page = await context.newPage();
  await page.goto(URL_TAKE);
  await expect(page.locator('qqc-interactive')).toHaveCount(2);
  await page.waitForTimeout(1500);
  // A student partway through: the first two answered.
  await page.locator('#question_1 .answer', { hasText: '45°' }).first().click();
  await page.locator('#question_2 .answer', { hasText: '60 17' }).first().click();
  const scrollToQuestion = async (n: number, above = 24) => {
    await page.evaluate(([n, above]) => {
      const top = document.getElementById(`question_${n}`)!.closest('.question_holder')!.getBoundingClientRect().top;
      scrollTo(0, scrollY + top - above);
    }, [n, above]);
    await page.waitForTimeout(900);
  };

  // 4. The quiz on Canvas: the launcher drawn in the question, a rail of the questions, the dock.
  await scrollToQuestion(1);
  await shot(page, '4-canvas-quiz.png');

  // 5. The written answer, in the answer editor: equations, a list and code.
  await scrollToQuestion(5);
  await shot(page, '5-canvas-answer-editor.png');

  // Spare: dark, from the dock, on the code question.
  await page.locator('.qqc-dock button').first().click();
  await scrollToQuestion(2);
  await shot(page, '6-canvas-dark.png');
  await page.close();
});

// ---- the promo tiles and the store icon ----

const dataUrl = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

test('promo tiles', async () => {
  const icon = dataUrl(join(ROOT, 'src', 'public', 'icon', '128.png'));
  const canvasShot = dataUrl(join(OUT, '4-canvas-quiz.png'));
  const previewShot = dataUrl(join(OUT, '1-preview.png'));
  const page = await context.newPage();
  const style = `<style>
    * { box-sizing: border-box; margin: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Helvetica, Arial, sans-serif; overflow: hidden; }
    .tile { position: relative; overflow: hidden; color: #fff;
      background: radial-gradient(120% 140% at 0% 0%, #7a6cf0 0%, #534ab7 42%, #2c2577 100%); }
    .glow { position: absolute; border-radius: 50%; filter: blur(60px); opacity: .55; }
    .name { font-weight: 800; letter-spacing: -0.02em; }
    .tag { color: #e6e3ff; font-weight: 500; }
    .chips { display: flex; gap: 10px; flex-wrap: wrap; }
    .chip { padding: 7px 14px; border-radius: 999px; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.28); font-weight: 600; }
    .chip.to { background: #fff; color: #3b2fb0; border-color: #fff; }
    .card { position: absolute; border-radius: 18px; overflow: hidden; background: #fff;
      box-shadow: 0 30px 80px rgba(12, 8, 60, .55), 0 0 0 1px rgba(255,255,255,.35); }
    .card img { display: block; width: 100%; }
    .pb svg { display: block; width: 100%; height: auto; border-radius: 6px; box-shadow: 0 6px 18px rgba(12,8,60,.3); }
    .icon { background: #fff; border-radius: 22%; box-shadow: 0 10px 30px rgba(12,8,60,.35); display: grid; place-items: center; }
  </style>`;

  // Marquee, 1400×560.
  await page.setViewportSize({ width: 1400, height: 560 });
  await page.setContent(`${style}<div class="tile" style="width:1400px;height:560px;">
    <div class="glow" style="width:520px;height:520px;background:#a99bff;right:-120px;top:-180px;"></div>
    <div class="glow" style="width:420px;height:420px;background:#2bb3a3;left:-160px;bottom:-220px;opacity:.35"></div>
    <div style="position:absolute;left:72px;top:92px;width:560px;">
      <div style="display:flex;align-items:center;gap:20px;margin-bottom:30px;">
        <div class="icon" style="width:92px;height:92px;"><img src="${icon}" width="76" height="76"></div>
        <div class="name" style="font-size:46px;">QTIQuiz Creator</div>
      </div>
      <div class="name" style="font-size:40px;line-height:1.12;margin-bottom:18px;">AI helps you create<br>your Canvas quiz.</div>
      <div class="tag" style="font-size:21px;line-height:1.45;margin-bottom:30px;">Colored code, equations and interactive parts students explore, in a QTI zip Canvas imports.</div>
      <div class="chips" style="font-size:16px;"><span class="chip">ChatGPT</span><span class="chip">Claude</span><span class="chip">Gemini</span><span class="chip to">→ Canvas</span></div>
      <div class="pb" style="margin-top:34px;width:236px;">${POWERED_SVG}</div>
    </div>
    <div class="card" style="width:640px;left:700px;top:64px;transform:rotate(-2.5deg);"><img src="${canvasShot}"></div>
  </div>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(ROOT, 'store', 'promo-marquee-1400x560.png') });

  // Small tile, 440×280.
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(`${style}<div class="tile" style="width:440px;height:280px;">
    <div class="glow" style="width:260px;height:260px;background:#a99bff;right:-90px;top:-110px;"></div>
    <div class="card" style="width:250px;left:214px;top:118px;transform:rotate(-3deg);border-radius:10px;"><img src="${previewShot}"></div>
    <div style="position:absolute;left:28px;top:30px;width:300px;">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
        <div class="icon" style="width:50px;height:50px;"><img src="${icon}" width="42" height="42"></div>
        <div class="name" style="font-size:23px;">QTIQuiz Creator</div>
      </div>
      <div class="name" style="font-size:22px;line-height:1.15;margin-bottom:10px;">AI helps you create<br>Canvas quizzes.</div>
      <div class="tag" style="font-size:13px;line-height:1.4;width:180px;">Code, equations and interactive parts, in one QTI zip.</div>
    </div>
    <div class="pb" style="position:absolute;left:28px;bottom:16px;width:150px;">${POWERED_SVG}</div>
  </div>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(ROOT, 'store', 'promo-small-440x280.png') });

  // Store icon: 128×128, the artwork 96×96 with transparent padding.
  await page.setViewportSize({ width: 128, height: 128 });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style><div style="width:128px;height:128px;display:grid;place-items:center"><img src="${icon}" width="96" height="96"></div>`);
  await page.screenshot({ path: join(ROOT, 'store', 'store-icon-128.png'), omitBackground: true });
  await page.close();
});
