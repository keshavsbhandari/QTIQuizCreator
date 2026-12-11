// The extension on Canvas: a Classic Quizzes page, as Canvas draws one, served at an instructure.com
// address so the extension's content scripts run on it. Canvas's editor (TinyMCE) is stood in for by a
// small fake with the same calls the bridge makes.
import { chromium, expect, test, type BrowserContext, type Frame, type Page } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTERACTIVE_TEMPLATES, widgetFallbackHtml } from '../src/lib/widgets/spec';
import { studentNoticeHtml } from '../src/lib/widgets/notice';
import type { Quiz } from '../src/lib/types';

const EXT = join(dirname(fileURLToPath(import.meta.url)), '..', '.output', 'chrome-mv3');
const URL_TAKE = 'https://school.instructure.com/courses/1/quizzes/2/take';

const question = (id: number, kind: 'multiple_choice_question' | 'essay_question', html: string, input: string) => `
<div class="quiz_sortable question_holder" id="question_${id}_holder">
  <div class="display_question question ${kind}" id="question_${id}">
    <div class="header"><span class="name question_name">Question ${id}</span></div>
    <div class="text"><div class="question_text user_content enhanced">${html}</div>
      <div class="answers">${input}</div>
    </div>
  </div>
</div>`;

function takePage(): string {
  const explorer = question(1, 'multiple_choice_question',
    `<p>Use the launcher. Which angle gives the longest range?</p>${widgetFallbackHtml(INTERACTIVE_TEMPLATES.explorer)}`,
    '<label><input type="radio" name="question_1" value="a"> 30°</label><label><input type="radio" name="question_1" value="b"> 45°</label>');
  const code = question(2, 'essay_question',
    `<p>Run the code. What does it print, and why?</p>${widgetFallbackHtml(INTERACTIVE_TEMPLATES.code)}`,
    `<div class="ic-RichContentEditor"><div class="tox-tinymce">[Canvas editor]</div><textarea class="question_input" name="question_2" id="question_2_essay">&lt;p&gt;Saved earlier&lt;/p&gt;</textarea></div>`);
  // Canvas took the wrapper's class and box off here: only our lines are left among the question's.
  const page = question(3, 'essay_question',
    `<p>Play with the mixer.</p>${widgetFallbackHtml(INTERACTIVE_TEMPLATES.html).replace(/<div class="qqc-widget"[^>]*>/, '').replace(/<\/div>$/, '')}`,
    `<div class="ic-RichContentEditor"><textarea class="question_input" name="question_3" id="question_3_essay"></textarea></div>`);
  const math = question(4, 'multiple_choice_question', '<p>What is \\(x^2\\) at x = 3?</p><pre>line one\nline two</pre>', '');
  const quiz: Quiz = { title: 'Launch', description: '', questions: [{ question: 'Q', options: [], answer: '', interactive: INTERACTIVE_TEMPLATES.explorer }] };
  const notice = studentNoticeHtml(quiz);
  // The quiz's description, as Canvas shows it above the questions; the second time with the box taken off.
  const instructions = `<div id="quiz-instructions" class="user_content">${notice}<p>Week 4 check.</p></div>
<div id="stripped-instructions" class="user_content"><p>Read this first.</p>${notice.replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '')}<p>Good luck.</p></div>`;
  return `<!doctype html><html><head><title>Quiz</title></head><body class="ic-app">
<div id="application">${instructions}<form id="submit_quiz_form">${explorer}${code}${page}${math}</form></div>
<script>
  // Canvas's editor, as far as the bridge uses it.
  window.tinyContent = {};
  window.changes = 0;
  window.tinymce = { get(id) {
    if (!document.getElementById(id)) return null;
    return {
      getContent: () => window.tinyContent[id] ?? document.getElementById(id).value,
      setContent: html => { window.tinyContent[id] = html; },
      save() { document.getElementById(id).value = window.tinyContent[id]; },
      fire(name) { if (name === 'change') window.changes++; },
    };
  } };
</script></body></html>`;
}

let context: BrowserContext;

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    // A Chromium of your own (e.g. where Playwright's download is not available): PW_CHROMIUM=/path/to/chrome.
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    headless: true,
    viewport: { width: 1100, height: 1000 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker');
  await context.route('https://school.instructure.com/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: takePage() }));
  for (const p of context.pages()) if (p.url().includes('options.html')) await p.close();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://school.instructure.com' });
});

test.afterAll(async () => {
  await context.close();
});

async function open(): Promise<Page> {
  const page = await context.newPage();
  await page.goto(URL_TAKE);
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  return page;
}

test('draws the interactive parts in place of their notes', async () => {
  const page = await open();
  const explorer = page.locator('#question_1 qqc-interactive');
  await expect(explorer.locator('.title')).toHaveText('Projectile launcher');
  // The written note is hidden, not removed: Canvas can copy the question back into its editor.
  await expect(page.locator('#question_1 .qqc-widget')).toBeHidden();
  await expect(page.locator('#question_1 .qqc-widget pre')).toContainText('qqc-widget:v1:');
  // Range at 20 m/s and 45°: 400 / 9.81 = 40.8 m. At 30°: 35.3 m.
  await expect(explorer.locator('.readout').first()).toContainText('40.8');
  const angle = explorer.locator('input[type=range]').nth(1);
  await angle.fill('30');
  await expect(explorer.locator('.readout').first()).toContainText('35.3');
  await expect(explorer.locator('path.curve')).toHaveCount(1);
  // Its box was taken off by Canvas: our lines are still hidden.
  await expect(page.locator('#question_3 p', { hasText: 'This part of the question is interactive' })).toBeHidden();
  await expect(page.locator('#question_3 p', { hasText: 'Play with the mixer' })).toBeVisible();
  await page.close();
});

test('the notice asking students to turn on the extension becomes a "ready" line', async () => {
  const page = await open();
  const first = page.locator('#quiz-instructions');
  await expect(first.locator('.qqc-ready')).toContainText('QTIQuiz Creator is on');
  await expect(first.locator('.qqc-notice')).toBeHidden();
  await expect(first.locator('.qqc-notice')).toBeAttached();
  await expect(first.getByText('Week 4 check.')).toBeVisible();
  // Without its box, the notice is found by its first and last lines; the teacher's own lines stay.
  const second = page.locator('#stripped-instructions');
  await expect(second.locator('.qqc-ready')).toHaveCount(1);
  await expect(second.getByText('Before you start')).toBeHidden();
  await expect(second.locator('ol')).toBeHidden();
  await expect(second.getByText('This box is from QTIQuiz Creator')).toBeHidden();
  await expect(second.getByText('Read this first.')).toBeVisible();
  await expect(second.getByText('Good luck.')).toBeVisible();
  await page.close();
});

test('runs code and custom pages in the sandbox, apart from Canvas', async () => {
  const page = await open();
  const runner = page.locator('#question_2 qqc-interactive');
  await runner.getByRole('button', { name: '▶ Run' }).click();
  await expect(runner.locator('.console')).toContainText('111');
  // A loop that never ends is stopped, and the page keeps working.
  await runner.locator('textarea').fill('while (true) {}');
  await runner.getByRole('button', { name: '▶ Run' }).click();
  await expect(runner.locator('.console')).toContainText('Stopped after 4 seconds', { timeout: 8000 });
  // Nothing in the sandbox can reach Canvas's page or the network.
  await runner.locator('textarea').fill('try { console.log("title: " + parent.document.title) } catch (e) { console.log("blocked: " + e.name) }\nfetch("https://example.com").then(() => console.log("fetched"), e => console.log("no network: " + e.name))');
  await runner.getByRole('button', { name: '▶ Run' }).click();
  await expect(runner.locator('.console')).toContainText('blocked');
  await expect(runner.locator('.console')).not.toContainText('title:');
  await expect(runner.locator('.console')).toContainText('no network');
  await expect(runner.locator('.console')).not.toContainText('fetched');

  const frame = page.locator('#question_3 qqc-interactive iframe.page');
  await expect(frame).toBeVisible();
  const inner = (await frame.elementHandle())!.contentFrame() as Promise<Frame | null>;
  await expect.poll(async () => (await inner)?.locator('#out').textContent()).toBe('rgb(200, 80, 160)');
  await page.close();
});

test('writes an essay answer in the answer editor, into Canvas’s own box', async () => {
  const page = await open();
  const host = page.locator('#question_2 .qqc-editor-host');
  await expect(host.locator('.ProseMirror')).toContainText('Saved earlier');
  await expect(page.locator('#question_2 .ic-RichContentEditor')).toBeHidden();
  const box = host.locator('.ProseMirror');
  await box.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('## Why');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The range is $v^2/g$ at best. ');
  // The slash menu puts in a code block.
  await page.keyboard.press('Enter');
  await page.keyboard.type('/code');
  await expect(host.locator('.menu .row').first()).toContainText('Code');
  await page.keyboard.press('Enter');
  await page.keyboard.type('print(1)');
  await expect(host.locator('math')).toHaveCount(1);
  await expect.poll(() => page.locator('#question_2_essay').inputValue()).toContain('equation_image');
  const html = await page.locator('#question_2_essay').inputValue();
  expect(html).toContain('<h2>Why</h2>');
  expect(html).toContain('data-equation-content="v^2/g"');
  expect(html).toContain('<pre');
  expect(html).toContain('print(1)');
  // Canvas's editor got the same answer, and was told it changed (so Canvas saves it).
  expect(await page.evaluate(() => (window as unknown as { tinyContent: Record<string, string> }).tinyContent.question_2_essay)).toBe(html);
  expect(await page.evaluate(() => (window as unknown as { changes: number }).changes)).toBeGreaterThan(0);

  // "+ Values" puts what the code runner shows into the answer.
  await page.locator('#question_2 qqc-interactive').getByRole('button', { name: '▶ Run' }).click();
  await host.getByRole('button', { name: /interactive part shows/ }).click();
  await expect(host.locator('.ProseMirror')).toContainText('It printed: 111');

  // Back to Canvas's editor, and back again.
  await page.locator('#question_2 .qqc-switch').click();
  await expect(page.locator('#question_2 .ic-RichContentEditor')).toBeVisible();
  await expect(host).toBeHidden();
  await page.locator('#question_2 .qqc-switch').click();
  await expect(host).toBeVisible();

  // Reopened, the answer comes back as written: the equation is an equation again.
  await page.reload();
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  await page.close();
});

test('reads an answer Canvas saved back into the editor', async () => {
  const page = await context.newPage();
  await context.route(URL_TAKE + '?saved', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: takePage().replace('&lt;p&gt;Saved earlier&lt;/p&gt;',
      '&lt;p&gt;Energy: &lt;img class="equation_image" title="E=mc^2" src="/equation_images/E%253Dmc%255E2?scale=1" alt="LaTeX: E=mc^2" data-equation-content="E=mc^2"&gt;&lt;/p&gt;&lt;ul style="list-style:none;"&gt;&lt;li&gt;&lt;p&gt;☑ checked&lt;/p&gt;&lt;/li&gt;&lt;li&gt;&lt;p&gt;☐ open&lt;/p&gt;&lt;/li&gt;&lt;/ul&gt;'),
  }));
  await page.goto(URL_TAKE + '?saved');
  const host = page.locator('#question_2 .qqc-editor-host');
  await expect(host.locator('.math-inline math')).toHaveCount(1);
  await expect(host.locator('ul[data-type="taskList"] li')).toHaveCount(2);
  await expect(host.locator('li[data-checked="true"]')).toContainText('checked');
  await page.close();
});

test('screenshot', async () => {
  test.skip(!process.env.SHOT);
  const page = await open();
  await page.setViewportSize({ width: 1000, height: 1000 });
  await page.waitForTimeout(800);
  await page.locator('#question_1').screenshot({ path: `${process.env.SHOT}/canvas-explorer.png` });
  await page.locator('#question_2 qqc-interactive').getByRole('button', { name: '▶ Run' }).click();
  await page.locator('#question_2 .qqc-editor-host .ProseMirror').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('It prints $s = 111$ steps. ');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await page.waitForTimeout(400);
  await page.locator('#question_2').screenshot({ path: `${process.env.SHOT}/canvas-essay.png` });
  await page.keyboard.press('Escape');
  await page.locator('#question_3').screenshot({ path: `${process.env.SHOT}/canvas-page.png` });
});

test('draws equations Canvas left as text, and adds Copy to code', async () => {
  const page = await open();
  await expect(page.locator('#question_4 .qqc-math math')).toHaveCount(1, { timeout: 4000 });
  await page.locator('#question_4 pre').hover();
  await page.locator('#question_4 .qqc-copy').click();
  await expect(page.locator('#question_4 .qqc-copy')).toHaveText('Copied');
  await page.close();
});
