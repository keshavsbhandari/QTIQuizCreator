// "View questions" on ChatGPT and Claude replies, and the side panel it opens. The chat sites are
// stub pages served at their real addresses, so the content script runs as it would there.
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type JSZipType from 'jszip';

const JSZip = createRequire(import.meta.url)('jszip') as typeof JSZipType;
const EXT = join(dirname(fileURLToPath(import.meta.url)), '..', '.output', 'chrome-mv3');

const QUIZ = {
  title: 'Recursion',
  description: 'Base cases',
  questions: [
    {
      question: 'What does this return?\n\n```python\ndef f(n):\n    if n == 0:\n        return 0\n    return n + f(n - 1)\n\nprint(f(3))\n```',
      options: [['6', '*', '3 + 2 + 1 + 0'], ['3', '', 'Only the first call'], ['0', '', 'Only the base case']],
    },
    { question: 'What stops a recursive function?', options: [['A loop', '', 'No'], ['A base case', '*', 'Yes']] },
  ],
};
const QUIZ_JSON = JSON.stringify(QUIZ, null, 2);
// Not quite a quiz: no correct answer marked.
const BROKEN_JSON = JSON.stringify({ title: 'Broken', questions: [{ question: 'Q?', options: [['a', '', ''], ['b', '', '']] }] });

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** A page shaped like ChatGPT's (or claude.ai's): a user message, then a reply whose quiz streams in. */
function chatPage(site: 'chatgpt' | 'claude'): string {
  const user = site === 'chatgpt' ? 'data-user-message-bubble' : 'data-testid="user-message"';
  const reply = site === 'chatgpt' ? 'data-chatgpt-assistant-response' : 'data-testid="assistant-message"';
  return `<!doctype html><html><body style="margin:0;font-family:sans-serif">
    <main id="scroller" style="height:100vh;overflow:auto;padding:20px">
      <div ${user}><p>Here is a quiz I wrote earlier:</p><pre><code>${escape(QUIZ_JSON)}</code></pre></div>
      <div ${reply}><div data-response-body>
        <p>Here is your quiz:</p>
        <pre id="quizBlock" style="min-height:300px;background:#222;color:#eee;padding:12px"><div>json</div><button>Copy code</button><code id="quizCode"></code></pre>
        <p>And some code:</p>
        <pre><code>def f(n):\n    return n</code></pre>
      </div></div>
      <div style="height:3000px"></div>
    </main>
    <script>
      const full = ${JSON.stringify(QUIZ_JSON)};
      const code = document.getElementById('quizCode');
      code.textContent = full.slice(0, 200);
      setTimeout(() => (code.textContent = full.slice(0, 600)), 700);
      setTimeout(() => (code.textContent = full), 1600);
    </script>
  </body></html>`;
}

let context: BrowserContext;
let worker: Worker;
let extId: string;

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    acceptDownloads: true,
    viewport: { width: 1100, height: 800 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  [worker] = context.serviceWorkers() as [Worker];
  worker ??= await context.waitForEvent('serviceworker');
  extId = worker.url().split('/')[2]!;
  // Never reach the real sites.
  await context.route(/^https:\/\/chatgpt\.com\//, route => route.fulfill({ body: chatPage('chatgpt'), contentType: 'text/html' }));
  await context.route(/^https:\/\/claude\.ai\//, route => route.fulfill({ body: chatPage('claude'), contentType: 'text/html' }));
});

test.afterAll(async () => {
  await context.close();
});

const panelQuiz = () => worker.evaluate(async () => (await chrome.storage.session.get('qtiq:panel'))['qtiq:panel'] as { json: string; site: string } | undefined);

async function openPanel(): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/sidepanel.html`);
  await expect(page.locator('body[data-ready="true"]')).toBeAttached();
  return page;
}

test('ChatGPT: the button appears once the quiz has streamed in, only on the quiz', async () => {
  const page = await context.newPage();
  await page.goto('https://chatgpt.com/c/test');
  const buttons = page.locator('qtiq-quiz-buttons button');

  // Half a quiz is not a quiz yet.
  await page.waitForTimeout(900);
  await expect(buttons).toHaveCount(0);

  // The whole quiz: one button, on the reply's quiz block. Not on the user's message, not on other code.
  await expect(buttons).toHaveCount(1);
  await expect(buttons).toHaveText('View questions (2)');
  await expect(buttons).toBeVisible();

  // It sits over the top right of its block.
  const block = await page.locator('#quizBlock').boundingBox();
  const button = await buttons.boundingBox();
  expect(button!.x + button!.width).toBeGreaterThan(block!.x + block!.width - 40);
  expect(button!.y).toBeGreaterThan(block!.y);
  expect(button!.y + button!.height).toBeLessThan(block!.y + block!.height);

  await buttons.click();
  await expect.poll(panelQuiz).toEqual(expect.objectContaining({ json: QUIZ_JSON, site: 'ChatGPT' }));

  // Scrolled out of view, it hides; back in view, it returns.
  await page.locator('#scroller').evaluate(el => el.scrollTo(0, 1500));
  await expect(buttons).toBeHidden();
  await page.locator('#scroller').evaluate(el => el.scrollTo(0, 0));
  await expect(buttons).toBeVisible();

  // A reply edited into something else loses its button.
  await page.locator('#quizCode').evaluate(el => (el.textContent = 'print("hi")'));
  await expect(buttons).toHaveCount(0);
  await page.close();
});

test('Claude: the button works there too', async () => {
  const page = await context.newPage();
  await page.goto('https://claude.ai/chat/test');
  const buttons = page.locator('qtiq-quiz-buttons button');
  await expect(buttons).toHaveCount(1);
  await buttons.click();
  await expect.poll(panelQuiz).toEqual(expect.objectContaining({ json: QUIZ_JSON, site: 'Claude' }));
  await page.close();
});

test('side panel shows the quiz, follows new ones, and exports a zip', async () => {
  await worker.evaluate(json => chrome.storage.session.set({ 'qtiq:panel': { json, site: 'Claude', at: 1 } }), QUIZ_JSON);
  const panel = await openPanel();
  await expect(panel.locator('#source')).toHaveText('From Claude');
  await expect(panel.locator('#status')).toContainText('Ready: “Recursion”, 2 questions.');
  await expect(panel.locator('#questions > li')).toHaveCount(2);
  await expect(panel.locator('#questions .answer.correct')).toHaveCount(2);
  // Code is colored with inline styles, as Canvas needs, and keeps its indentation.
  const code = panel.locator('#questions > li').first().locator('pre').last();
  await expect(code).toContainText('    if n == 0:');
  expect(await panel.locator('#questions [class*="hljs"]').count()).toBe(0);

  // A theme picked here is saved for the full page too.
  await panel.selectOption('#codeTheme', 'monokai');
  await expect.poll(() => code.evaluate(el => getComputedStyle(el.closest('div[style], pre')!).backgroundColor)).toBe('rgb(39, 40, 34)');
  await expect.poll(() => worker.evaluate(async () => ((await chrome.storage.local.get('qtiq:settings'))['qtiq:settings'] as { codeTheme: string }).codeTheme)).toBe('monokai');

  await panel.fill('#pointsPerQuestion', '2');
  await panel.locator('#pointsPerQuestion').dispatchEvent('change');
  await panel.fill('#quizName', 'Week 6');
  await expect(panel.locator('#exportNote')).toHaveText('Week 6.zip · 2 questions · 4 points');

  const download = panel.waitForEvent('download');
  await panel.click('#download');
  const file = await download;
  expect(file.suggestedFilename()).toBe('Week 6.zip');
  const zip = await JSZip.loadAsync(readFileSync((await file.path())!));
  const assessment = Object.keys(zip.files).find(name => name.endsWith('.xml') && !name.includes('meta') && !name.includes('manifest'))!;
  const xml = await zip.file(assessment)!.async('string');
  expect(xml).toContain('What stops a recursive function?');
  expect(xml).toContain('background:#272822');

  // A quiz sent while the panel is open replaces the one shown; its problems block export.
  await worker.evaluate(json => chrome.storage.session.set({ 'qtiq:panel': { json, site: 'ChatGPT', at: 2 } }), BROKEN_JSON);
  await expect(panel.locator('#source')).toHaveText('From ChatGPT');
  await expect(panel.locator('#status')).toContainText('Fix this before exporting');
  await expect(panel.locator('#download')).toBeDisabled();
  await expect(panel.locator('#questions > li')).toHaveCount(0);
  await expect(panel.locator('#quizName')).toHaveValue('');
  await panel.close();

  await worker.evaluate(() => chrome.storage.local.set({ 'qtiq:settings': {} }));
});

test('Open in editor loads the quiz into the full page', async () => {
  await worker.evaluate(json => chrome.storage.session.set({ 'qtiq:panel': { json, site: 'ChatGPT', at: 3 } }), QUIZ_JSON);
  const panel = await openPanel();
  await panel.click('#openEditor');
  // A new tab is announced before it has its address, so look for it by address once it has one.
  let editor: Page | undefined;
  await expect.poll(() => (editor = context.pages().find(page => page.url().includes('options.html')))).toBeTruthy();
  editor = editor!;
  await expect(editor.locator('body[data-ready="true"]')).toBeAttached();
  await expect(editor.locator('#json')).toHaveValue(QUIZ_JSON);
  await expect(editor.locator('#status')).toContainText('Ready: “Recursion”, 2 questions.');
  await expect(editor.locator('#questions > li')).toHaveCount(2);

  // With the editor already open, a second quiz goes into it too.
  await worker.evaluate(json => chrome.storage.session.set({ 'qtiq:panel': { json, site: 'Claude', at: 4 } }), BROKEN_JSON);
  await expect(panel.locator('#source')).toHaveText('From Claude');
  await panel.click('#openEditor');
  await expect(editor.locator('#json')).toHaveValue(BROKEN_JSON);
  await expect(editor.locator('#status')).toContainText('Fix this before exporting');
  expect(await worker.evaluate(async () => Object.keys(await chrome.storage.local.get('qtiq:incoming')))).toEqual([]);
  await panel.close();
  await editor.close();
});

test('side panel without a quiz says how to get one', async () => {
  await worker.evaluate(() => chrome.storage.session.clear());
  const panel = await openPanel();
  await expect(panel.locator('#empty')).toBeVisible();
  await expect(panel.locator('#empty')).toContainText('click View questions');
  await expect(panel.locator('#loaded')).toBeHidden();
  await panel.close();
});
