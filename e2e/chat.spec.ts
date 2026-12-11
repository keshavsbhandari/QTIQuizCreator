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

/** A chat with an earlier quiz in it and an empty message box, as ProseMirror draws it on both sites. */
function composePage(): string {
  return `<!doctype html><html><body style="margin:0;font-family:sans-serif">
    <main id="thread" style="padding:20px">
      <div data-chatgpt-assistant-response><div data-response-body><pre><code>${escape(BROKEN_JSON.replace('Broken', 'Old quiz'))}</code></pre></div></div>
    </main>
    <form><div class="ProseMirror" contenteditable="true" id="composer" style="min-height:40px;border:1px solid #888"></div></form>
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
  // Most tests fill in the form; the document has its own test.
  await context.addInitScript(() => {
    if (location.protocol === 'chrome-extension:' && !localStorage.getItem('qtiq:write-view')) {
      localStorage.setItem('qtiq:write-view', 'form');
    }
  });
  // The install opens the app in a tab, with its tour; it would take quizzes meant for the tests' pages.
  const welcome = context.pages().find(p => p.url().includes('options.html'))
    ?? (await context.waitForEvent('page', { timeout: 5000 }).catch(() => null));
  if (welcome?.url().includes('options.html') || welcome?.url() === 'about:blank') {
    await welcome.close();
  }
  // Never reach the real sites.
  await context.route(/^https:\/\/chatgpt\.com\//, route =>
    route.fulfill({ body: route.request().url().endsWith('/compose') ? composePage() : chatPage('chatgpt'), contentType: 'text/html' }));
  await context.route(/^https:\/\/claude\.ai\//, route => route.fulfill({ body: chatPage('claude'), contentType: 'text/html' }));
  await context.route(/^https:\/\/gemini\.google\.com\//, route => route.fulfill({ body: composePage(), contentType: 'text/html' }));
  await context.route(/^https:\/\/example\.com\//, route => route.fulfill({ body: '<!doctype html><title>Elsewhere</title><p>Not a chat</p>', contentType: 'text/html' }));
});

test.afterAll(async () => {
  await context.close();
});

/**
 * The last quiz the background passed on. Read from a listener, not from storage: the side panel, if
 * Chrome opens one, takes the quiz out of storage as soon as it arrives.
 */
const sentQuiz = () => worker.evaluate(() => (self as unknown as { lastSent?: { json: string; site: string } }).lastSent);

test.beforeAll(async () => {
  await worker.evaluate(() => {
    chrome.storage.session.onChanged.addListener(changes => {
      const sent = changes['qtiq:panel']?.newValue;
      if (sent) {
        (self as unknown as { lastSent: unknown }).lastSent = sent;
      }
    });
  });
});

const sendFromChat = (json: string, site: string, at: number) =>
  worker.evaluate(([json, site, at]) => chrome.storage.session.set({ 'qtiq:panel': { json, site, at } }), [json, site, at] as const);

/** The app as the side panel shows it: the same page, in a narrow window. */
async function openApp(width = 400): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 860 });
  await page.goto(`chrome-extension://${extId}/options.html`);
  await expect(page.locator('body[data-ready="true"]')).toBeAttached();
  return page;
}

/** Marks a page's conversation as one the app wrote into, as an insert from the panel does. */
const ours = (page: Page) => page.addInitScript(() => sessionStorage.setItem('qtiq:conversations', JSON.stringify([location.pathname])));

test('ChatGPT: no buttons in a chat the app never wrote into', async () => {
  const page = await context.newPage();
  await page.goto('https://chatgpt.com/c/test');
  await page.waitForTimeout(2200); // The whole quiz has streamed in.
  await expect(page.locator('qtiq-quiz-buttons button')).toHaveCount(0);
  await page.close();
});

test('ChatGPT: the button appears once the quiz has streamed in, only on the quiz', async () => {
  const page = await context.newPage();
  await ours(page);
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
  await expect.poll(sentQuiz).toEqual(expect.objectContaining({ json: QUIZ_JSON, site: 'ChatGPT' }));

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
  await ours(page);
  await page.goto('https://claude.ai/chat/test');
  const buttons = page.locator('qtiq-quiz-buttons button');
  await expect(buttons).toHaveCount(1);
  await buttons.click();
  await expect.poll(sentQuiz).toEqual(expect.objectContaining({ json: QUIZ_JSON, site: 'Claude' }));
  await page.close();
});

test('the toolbar icon and a keyboard shortcut open the app in the side panel', async () => {
  expect(await worker.evaluate(() => chrome.sidePanel.getPanelBehavior())).toEqual({ openPanelOnActionClick: true });
  const command = await worker.evaluate(async () => (await chrome.commands.getAll()).find(c => c.name === 'open-side-panel'));
  expect(command?.description).toBe('Open QTIQuiz Creator beside ChatGPT, Claude or Gemini');
  expect(command?.shortcut).toMatch(/Q/);

  // Help shows the shortcut Chrome actually assigned.
  const page = await openApp();
  await page.click('.view-tab[data-view="help"]');
  await expect(page.locator('#shortcut')).toHaveText(command!.shortcut!);
  await page.close();
});

test('a quiz sent from a chat opens in the app, ready to export; a newer one replaces it', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'Claude', 1);
  const page = await openApp();
  await expect(page.locator('#json')).toHaveValue(QUIZ_JSON);
  await expect(page.locator('.view-tab[data-view="quiz"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#status')).toContainText('Ready: “Recursion”, 2 questions.');
  await expect(page.locator('#toast')).toContainText('“Recursion” from Claude is ready');
  await expect(page.locator('#questions > li')).toHaveCount(2);
  await expect(page.locator('#questions .answer.correct')).toHaveCount(2);
  // Taken once: it is cleared, so opening the panel again later does not load it over new work.
  await expect.poll(() => worker.evaluate(async () => Object.keys(await chrome.storage.session.get('qtiq:panel')))).toEqual([]);

  // Code keeps its indentation and inline colors.
  await expect(page.locator('#questions > li').first().locator('pre').last()).toContainText('    if n == 0:');
  expect(await page.locator('#questions [class*="hljs"]').count()).toBe(0);

  const download = page.waitForEvent('download');
  await page.click('#download');
  const zip = await JSZip.loadAsync(readFileSync((await (await download).path())!));
  const files = await Promise.all(Object.values(zip.files).filter(f => !f.dir).map(f => f.async('string')));
  expect(files.some(text => text.includes('What stops a recursive function?'))).toBe(true);

  // A quiz sent while the app is open replaces the one shown; its problems block export.
  await sendFromChat(BROKEN_JSON, 'ChatGPT', 2);
  await expect(page.locator('#json')).toHaveValue(BROKEN_JSON);
  await expect(page.locator('#status')).toContainText('Fix this before exporting');
  await expect(page.locator('#download')).toBeDisabled();
  await page.close();
});

test('in the narrow panel, Write and Quiz are separate tabs', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  const page = await openApp();
  // Nothing pasted yet: it starts on Write, with only step 1.
  await expect(page.locator('.view-tab[data-view="write"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.part-write')).toBeVisible();
  await expect(page.locator('.part-paste')).toBeHidden();
  await expect(page.locator('.part-preview')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);

  await page.click('#goQuiz');
  await expect(page.locator('.view-tab[data-view="quiz"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.part-write')).toBeHidden();
  await expect(page.locator('.part-paste')).toBeVisible();
  await expect(page.locator('.part-preview')).toBeVisible();
  await expect(page.locator('.part-export')).toBeVisible();
  // Paste, then preview, then export: the preview comes before export in the panel.
  const y = async (sel: string) => (await page.locator(sel).boundingBox())!.y;
  expect(await y('.part-paste')).toBeLessThan(await y('.part-preview'));
  expect(await y('.part-preview')).toBeLessThan(await y('.part-export'));

  // Wide again: one Quiz view with everything, and no Write tab.
  await page.click('.view-tab[data-view="write"]');
  await page.setViewportSize({ width: 1200, height: 860 });
  await expect(page.locator('.view-tab[data-view="write"]')).toBeHidden();
  await expect(page.locator('.view-tab[data-view="quiz"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.part-write')).toBeVisible();
  await expect(page.locator('.part-preview')).toBeVisible();
  await expect(page.locator('#openTab')).toBeHidden();
  await page.close();
});

test('from the panel, the prompt goes into the chat beside it, and the quiz in the reply comes back', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  const panel = await openApp();
  await panel.fill('#title', 'Unit 6');
  // No chat in front: only the Open buttons.
  await expect(panel.locator('#sendToChat')).toBeHidden();

  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/compose');
  await chat.locator('#composer').evaluate(el => (el.textContent = 'My notes:'));
  const send = panel.locator('#sendToChat');
  await expect(send).toBeVisible();
  await expect(send).toHaveText('Add to ChatGPT');
  await expect(panel.locator('#openChats')).toBeHidden(); // One button, for the chat that is open.

  await send.click();
  await expect(panel.locator('#toast')).toContainText('The prompt is in ChatGPT');
  const typed = await chat.locator('#composer').innerText();
  // Added after what was there, once, and not sent.
  expect(typed.startsWith('My notes:')).toBe(true);
  const prompt = (await panel.locator('#promptText').textContent())!;
  const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
  expect(squash(typed)).toBe(squash(`My notes: ${prompt}`));
  await expect(panel.locator('.view-tab[data-view="quiz"]')).toHaveAttribute('aria-current', 'page');

  // The reply streams in; once its quiz is whole and settled, the panel shows it without a click.
  // The older quiz already on the page is left alone.
  await chat.evaluate(full => {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    pre.append(code);
    const reply = document.createElement('div');
    reply.setAttribute('data-chatgpt-assistant-response', '');
    reply.append(pre);
    document.getElementById('thread')!.append(reply);
    code.textContent = full.slice(0, 300);
    setTimeout(() => (code.textContent = full), 600);
  }, QUIZ_JSON);
  await expect(panel.locator('#json')).toHaveValue(QUIZ_JSON, { timeout: 8000 });
  await expect(panel.locator('#questions > li')).toHaveCount(2);
  await expect(panel.locator('#toast')).toContainText('“Recursion” from ChatGPT');

  // In this chat, the quiz now has its button.
  await expect(chat.locator('qtiq-quiz-buttons button')).toHaveText('View questions (2)');

  // Away from the chat, the button goes, and the buttons to open each chat come back.
  await panel.bringToFront();
  await expect(send).toBeHidden();
  await expect(panel.locator('#openChats')).toHaveJSProperty('hidden', false);
  await chat.close();
  await panel.close();
});

test('Gemini: the panel adds the prompt there too', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  const panel = await openApp();
  const chat = await context.newPage();
  await chat.goto('https://gemini.google.com/app');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to Gemini');
  await panel.locator('#sendToChat').click();
  await expect(panel.locator('#toast')).toContainText('The prompt is in Gemini');
  expect(await chat.locator('#composer').innerText()).toContain('multiple-choice quiz');
  await chat.close();
  await panel.close();
});

test('redo: picked questions go to the chat, and only they change when the answer comes back', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'ChatGPT', Date.now());
  const panel = await openApp();
  await expect(panel.locator('#questions > li')).toHaveCount(2);
  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/compose');

  // Pick question 2; the bar says what will happen and sends the request into the chat's message box.
  await panel.getByRole('button', { name: 'Redo question 2 with the AI' }).click();
  await expect(panel.locator('#redoCount')).toHaveText('Redo question 2');
  await panel.fill('#redoNote', 'make it harder');
  await panel.locator('#redoSend').click();
  await expect(panel.locator('#toast')).toContainText('The request is in ChatGPT');
  const typed = await chat.locator('#composer').innerText();
  expect(typed).toContain('rewrite question 2');
  expect(typed).toContain('make it harder');
  expect(typed).toContain('"update": true');
  await expect(panel.locator('#questions > li').nth(1)).toContainText('Waiting for the chat');

  // The answer: one rewritten question. Its button says Update, and the panel swaps it in by itself.
  const update = JSON.stringify({ update: true, title: 'Recursion', questions: [
    { number: 2, question: 'Which part of a recursive function ends the recursion?', options: [['The base case', '*', 'It returns without calling again.'], ['The recursive call', '', 'That keeps it going.'], ['The parameters', '', 'They only carry values.']] },
  ] }, null, 2);
  await chat.evaluate(full => {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = full;
    pre.append(code);
    const reply = document.createElement('div');
    reply.setAttribute('data-chatgpt-assistant-response', '');
    reply.append(pre);
    document.getElementById('thread')!.append(reply);
  }, update);
  await expect(chat.locator('qtiq-quiz-buttons button')).toHaveText('Update questions (1)');
  await expect(panel.locator('#questions > li').nth(1)).toContainText('Which part of a recursive function ends the recursion?', { timeout: 8000 });
  await expect(panel.locator('#questions > li').first()).toContainText('What does this return?');
  await expect(panel.locator('#toast')).toContainText('Updated question 2 from ChatGPT');
  await expect(panel.locator('#questions > li')).toHaveCount(2);
  // Undo edit puts the old one back.
  await panel.click('#undoEdit');
  await expect(panel.locator('#questions > li').nth(1)).toContainText('What stops a recursive function?');
  await chat.close();
  await panel.close();
});

test('the toolbar icon opens the panel on a chat, and a popup that says so anywhere else', async () => {
  const chat = await context.newPage();
  await chat.goto('https://claude.ai/chat/x');
  const other = await context.newPage();
  await other.goto('https://example.com/');
  // The extension sees the address of chat tabs only; the newest tab it cannot see is example.com.
  const popups = () => worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    const chat = tabs.find(t => t.url?.startsWith('https://claude.ai/'));
    const other = tabs.filter(t => !t.url).sort((a, b) => b.id! - a.id!)[0];
    return [await chrome.action.getPopup({ tabId: chat!.id! }), await chrome.action.getPopup({ tabId: other!.id! })];
  });
  await expect.poll(popups).toEqual(['', expect.stringMatching(/popup\.html$/)]);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.locator('main')).toContainText('It works beside ChatGPT, Claude and Gemini');
  await expect(popup.getByRole('button', { name: 'Gemini' })).toBeVisible();
  await popup.close();
  await other.close();
  await chat.close();
});

test('the panel and a tab stay in step', async () => {
  const panel = await openApp();
  const tab = await openApp(960);
  // Headless, every page claims focus; in Chrome only the one being typed in has it.
  await panel.evaluate(() => {
    document.hasFocus = () => false;
  });
  await tab.fill('#title', 'Shared title');
  await expect(panel.locator('#title')).toHaveValue('Shared title');

  // The page theme follows too.
  await tab.click('#themeToggle');
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'dark');
  await tab.click('#themeToggle');
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'light');
  await panel.close();
  await tab.close();
});
