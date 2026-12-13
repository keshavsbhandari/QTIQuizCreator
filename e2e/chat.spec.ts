// "View questions" on ChatGPT and Claude replies, and the side panel it opens. The chat sites are
// stub pages served at their real addresses, so the content script runs as it would there.
import { chromium, expect, test, type BrowserContext, type Locator, type Page, type Worker } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type JSZipType from 'jszip';
import { deflateSync } from 'node:zlib';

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

/** A plain 300×300 PNG, the size of a picture a chat makes (small ones are icons and get no button). */
function png(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const b of bytes) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8-bit
  header[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x7a)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PICTURE = png(300, 300);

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
    <form><div class="ProseMirror" contenteditable="true" id="composer" style="min-height:40px;border:1px solid #888"></div>
      <button type="button" data-testid="send-button" onclick="window.sentCount = (window.sentCount || 0) + 1">Send</button></form>
  </body></html>`;
}

let context: BrowserContext;
let worker: Worker;
let extId: string;

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    // A Chromium of your own (e.g. where Playwright's download is not available): PW_CHROMIUM=/path/to/chrome.
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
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
  // A new tab starts a new quiz; the tests carry work from page to page, so they say they have started
  // (one test leaves this out with ?fresh).
  await context.addInitScript(() => {
    if (location.protocol === 'chrome-extension:' && !location.search.includes('fresh')) {
      sessionStorage.setItem('qtiq:tab-started', '1');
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
  await context.route(/^https:\/\/claude\.ai\//, route =>
    route.fulfill({ body: route.request().url().endsWith('/new') ? composePage() : chatPage('claude'), contentType: 'text/html' }));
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
  // The icon's click on a chat comes to the extension, which opens or closes the panel as the shortcut does.
  expect(await worker.evaluate(() => chrome.sidePanel.getPanelBehavior())).toEqual({ openPanelOnActionClick: false });
  const command = await worker.evaluate(async () => (await chrome.commands.getAll()).find(c => c.name === 'open-side-panel'));
  expect(command?.description).toBe('Open QTIQuiz Creator beside ChatGPT, Claude or Gemini');
  expect(command?.shortcut).toMatch(/Q/);

  // Help names the default shortcut for both Windows and Mac.
  const page = await openApp();
  await page.click('.view-tab[data-view="help"]');
  await expect(page.locator('#shortcut')).toHaveText('Alt+Shift+Q on Windows, ⌥⇧Q (Option+Shift+Q) on a Mac');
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
  // The request, then the guides folded under it.
  const prompt = `${await panel.locator('#promptText').textContent()} ${await panel.locator('#guidesText').textContent()}`;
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
    reply.setAttribute('data-message-model-slug', 'gpt-5-thinking');
    reply.append(pre);
    document.getElementById('thread')!.append(reply);
    code.textContent = full.slice(0, 300);
    setTimeout(() => (code.textContent = full), 600);
  }, QUIZ_JSON);
  await expect(panel.locator('#json')).toHaveValue(QUIZ_JSON, { timeout: 8000 });
  // Tagged with the chat and the model that wrote it, here and in Saved.
  await expect(panel.locator('#quizHeadText .made-by')).toHaveText('ChatGPT · GPT-5 Thinking');
  await expect(panel.locator('#savedList li').first().locator('.made-by')).toHaveText('ChatGPT · GPT-5 Thinking');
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

test('redo: selected questions go to the chat from the top-right button, and only they change', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'ChatGPT', Date.now());
  const panel = await openApp();
  await expect(panel.locator('#questions > li')).toHaveCount(2);
  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/compose');

  // Select questions with Redo; the button at the top right appears and counts them.
  const send = panel.locator('#redoSend');
  await expect(send).toBeHidden();
  await panel.getByRole('button', { name: 'Redo question 1 with the AI' }).click();
  await panel.getByRole('button', { name: 'Redo question 2 with the AI' }).click();
  await expect(send).toHaveText('Redo 2 in ChatGPT');
  await panel.getByRole('button', { name: 'Redo question 1 with the AI' }).click(); // Unselect.
  await expect(send).toHaveText('Redo 1 in ChatGPT');
  await expect(panel.getByRole('button', { name: 'Redo question 2 with the AI' })).toHaveAttribute('aria-pressed', 'true');
  await send.click();
  await expect(panel.locator('#toast')).toContainText('in the ChatGPT message box');
  await expect(send).toBeHidden();
  const typed = await chat.locator('#composer').innerText();
  expect(typed).toContain('rewrite question 2');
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

test('the panel is only for chats: elsewhere it is off, and the icon shows where it works, with the tour', async () => {
  const chat = await context.newPage();
  await chat.goto('https://claude.ai/chat/x');
  const other = await context.newPage();
  await other.goto('https://example.com/');
  // The extension sees the address of chat tabs only; the newest tab it cannot see is example.com.
  const popups = () => worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    const chat = tabs.find(t => t.url?.startsWith('https://claude.ai/'));
    const other = tabs.filter(t => !t.url).sort((a, b) => b.id! - a.id!)[0];
    return [
      await chrome.action.getPopup({ tabId: chat!.id! }),
      await chrome.action.getPopup({ tabId: other!.id! }),
      (await chrome.sidePanel.getOptions({ tabId: chat!.id! })).enabled && (await chrome.sidePanel.getOptions({ tabId: chat!.id! })).path,
      (await chrome.sidePanel.getOptions({ tabId: other!.id! })).enabled,
    ];
  });
  await expect.poll(popups).toEqual(['', expect.stringMatching(/popup\.html$/), 'options.html', false]);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.evaluate(() => localStorage.removeItem('qtiq:popup-seen'));
  await popup.reload();
  // The first time, a welcome; the tour is the main thing to do.
  await expect(popup.locator('h1')).toHaveText('Welcome!');
  await expect(popup.locator('main')).toContainText('It opens beside ChatGPT, Claude or Gemini');
  await expect(popup.getByRole('button', { name: 'Gemini' })).toBeVisible();
  await expect(popup.getByRole('button', { name: /Open the app here/ })).toHaveCount(0);
  // After that, a reminder, with the tour still offered.
  await popup.reload();
  await expect(popup.locator('h1')).toHaveText('Just a reminder');
  await expect(popup.locator('body')).toHaveClass(/again/);
  // The tour starts in a tab.
  const touring = context.waitForEvent('page');
  await popup.getByRole('button', { name: /Take the tour again/ }).click();
  const tour = await touring;
  await expect(tour).toHaveURL(/options\.html\?tour/);
  await expect(tour.locator('.tour-card')).toContainText('Welcome');
  await tour.close();
  // As a page, for the shortcut when the popup cannot open. (The tour button closed the popup.)
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/popup.html?page`);
  await expect(page.locator('body')).toHaveClass(/page/);
  await page.close();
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
  // A wide tab is a deck; with a quiz, Build is under Preview.
  if ((await tab.locator('#panelBuild').getAttribute('class'))?.includes('folded')) {
    await tab.click('#foldBuild');
  }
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

test('Add image: a diagram from the chat lands on that question only, and a newer one replaces it', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'Claude', Date.now());
  const panel = await openApp();
  await expect(panel.locator('#questions > li')).toHaveCount(2);
  // Away from a chat: only Upload, and a note on where the AI can make one.
  await panel.locator('[data-question="2"]').click();
  await expect(panel.locator('.image-choices')).toContainText('open the app in the side panel');
  await expect(panel.locator('.image-choices button', { hasText: 'Draw a diagram' })).toHaveCount(0);
  await panel.locator('.image-choices button', { hasText: 'Cancel' }).click();

  const chat = await context.newPage();
  await chat.goto('https://claude.ai/new');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to Claude');
  await panel.locator('[data-question="2"]').click();
  // Claude makes no pictures, but draws diagrams.
  await expect(panel.locator('.image-choices button', { hasText: 'Make a picture' })).toHaveCount(0);
  await expect(panel.locator('.image-choices')).toContainText('Claude can’t make pictures');
  await panel.locator('.image-choices button', { hasText: 'Draw a diagram in Claude' }).click();
  await expect(panel.locator('#toast')).toContainText('it will appear on question 2');
  await expect(panel.locator('#questions > li').nth(1)).toContainText('Waiting for the diagram');
  const typed = await chat.locator('#composer').innerText();
  expect(typed).toContain('```xml');
  expect(typed).toContain('What stops a recursive function?');
  expect(typed).toContain('- A base case');
  expect(typed.trimEnd().endsWith('What the diagram should show:')).toBe(true);

  // The reply: an SVG code block. It goes to question 2 by itself, cleaned, with its title as the description.
  const reply = (svg: string) => chat.evaluate(code => {
    const pre = document.createElement('pre');
    const el = document.createElement('code');
    el.textContent = code;
    pre.append(el);
    const div = document.createElement('div');
    div.setAttribute('data-testid', 'assistant-message');
    div.append(pre);
    document.getElementById('thread')!.append(div);
  }, svg);
  await reply('<svg viewBox="0 0 200 100" onload="alert(1)"><title>A call stack, three calls deep</title><script>alert(2)</script><rect width="200" height="100" fill="#fff"/></svg>');
  const images = panel.locator('#questions > li').nth(1).locator('.image');
  await expect(images).toHaveCount(1, { timeout: 8000 });
  await expect(images.locator('input')).toHaveValue('A call stack, three calls deep');
  await expect(panel.locator('#toast')).toContainText('Added the diagram from Claude to question 2');
  await expect(panel.locator('#questions > li').first().locator('.image')).toHaveCount(0);
  await expect(chat.locator('qtiq-quiz-buttons [data-qtiq="add-image"]')).toHaveText('✓ Added to question 2');
  const stored = await images.locator('img').evaluate(async img => (await fetch((img as HTMLImageElement).src)).text());
  expect(stored).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(stored).toContain('width="200" height="100"');
  expect(stored).not.toMatch(/script|onload/);

  // A newer diagram replaces it; it stays the only one.
  await reply('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><title>Second try</title></svg>');
  await expect(images.locator('input')).toHaveValue('Second try', { timeout: 8000 });
  await expect(images).toHaveCount(1);
  // The older one's button can bring it back, by a click.
  await chat.locator('qtiq-quiz-buttons [data-qtiq="add-image"]').first().click();
  await expect(images.locator('input')).toHaveValue('A call stack, three calls deep', { timeout: 8000 });
  await expect(images).toHaveCount(1);
  await chat.close();
  await panel.close();
});

test('Add image: a picture made in ChatGPT comes back to the question', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'ChatGPT', Date.now());
  const panel = await openApp();
  await expect(panel.locator('#questions > li')).toHaveCount(2);
  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/compose');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to ChatGPT');
  await panel.locator('[data-question="1"]').click();
  await expect(panel.locator('.image-choices button', { hasText: 'Draw a diagram in ChatGPT' })).toBeVisible();
  // Picture requests ask for the picture hosts; the test grants them up front so no dialog shows.
  await panel.evaluate(() => { chrome.permissions.request = () => Promise.resolve(true); });
  await panel.locator('.image-choices button', { hasText: 'Make a picture in ChatGPT' }).click();
  await expect(panel.locator('#questions > li').first()).toContainText('Waiting for the picture');
  await expect(panel.locator('#toast')).toContainText('it will appear on question 1');
  await expect(chat.locator('#composer')).toContainText('What the picture should show:');

  // The picture shows up in the reply (an image of this site), and goes to question 1 once it settles.
  await chat.route('https://chatgpt.com/backend-api/estuary/content*', route => route.fulfill({ body: PICTURE, contentType: 'image/png' }));
  await chat.evaluate(() => {
    const img = document.createElement('img');
    img.src = 'https://chatgpt.com/backend-api/estuary/content?id=file_1';
    img.width = 300;
    const div = document.createElement('div');
    div.setAttribute('data-chatgpt-assistant-response', '');
    div.append(img);
    document.getElementById('thread')!.append(div);
  });
  const images = panel.locator('#questions > li').first().locator('.image');
  await expect(images).toHaveCount(1, { timeout: 10000 });
  await expect(panel.locator('#toast')).toContainText('Added the picture from ChatGPT to question 1');
  const size = await images.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth);
  expect(size).toBe(300);
  await chat.close();
  await panel.close();
});

/** Starts a drag on the chat page and returns what it carries, as Chrome would hand it to the panel. */
async function dragFrom(chat: Page, selector: string): Promise<Record<string, string>> {
  return chat.evaluate(sel => {
    const element = document.querySelector('qtiq-quiz-buttons')?.shadowRoot?.querySelector(sel) ?? document.querySelector(sel)!;
    const transfer = new DataTransfer();
    element.dispatchEvent(new DragEvent('dragstart', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    return Object.fromEntries(transfer.types.map(type => [type, transfer.getData(type)]));
  }, selector);
}

/** Drops what a drag carried onto an element of the panel. */
async function dropOn(panel: Page, target: Locator, data: Record<string, string>) {
  await target.evaluate((element, carried) => {
    const transfer = new DataTransfer();
    for (const [type, value] of Object.entries(carried)) {
      transfer.setData(type, value);
    }
    for (const type of ['dragenter', 'dragover', 'drop']) {
      element.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }
  }, data);
}

test('a picture or diagram dragged from the chat goes onto the question it is dropped on', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'ChatGPT', Date.now());
  const panel = await openApp();
  const questions = panel.locator('#questions > li');
  await expect(questions).toHaveCount(2);
  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/compose');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to ChatGPT');

  // Any large picture in the chat, with no request made: dragged, it carries its bytes.
  await chat.route('https://chatgpt.com/backend-api/estuary/content*', route => route.fulfill({ body: PICTURE, contentType: 'image/png' }));
  await chat.evaluate(() => {
    const img = document.createElement('img');
    img.id = 'made';
    img.src = 'https://chatgpt.com/backend-api/estuary/content?id=file_9';
    const div = document.createElement('div');
    div.setAttribute('data-chatgpt-assistant-response', '');
    div.append(img);
    document.getElementById('thread')!.append(div);
    return img.decode();
  });
  const picture = await dragFrom(chat, '#made');
  expect(JSON.parse(picture['application/x-qtiq-image']!)).toEqual(expect.objectContaining({ site: 'ChatGPT', data: expect.stringMatching(/^data:image\/png/) }));
  await dropOn(panel, questions.nth(1), picture);
  await expect(questions.nth(1).locator('.image')).toHaveCount(1);
  await expect(panel.locator('#toast')).toContainText('Added the picture to question 2');
  expect(await questions.nth(1).locator('.image img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(300);

  // A diagram asked for question 1: its button is also a handle. Dropped on question 2, it goes there.
  await panel.locator('[data-question="1"]').click();
  await panel.locator('.image-choices button', { hasText: 'Draw a diagram in ChatGPT' }).click();
  await expect(questions.first()).toContainText('Waiting for the diagram · or drag it here');
  await expect(questions.first()).toHaveClass(/\bawaiting-image\b/);
  await chat.evaluate(() => {
    const pre = document.createElement('pre');
    pre.append(Object.assign(document.createElement('code'), { textContent: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><title>A stack of calls</title></svg>' }));
    const div = document.createElement('div');
    div.setAttribute('data-chatgpt-assistant-response', '');
    div.append(pre);
    document.getElementById('thread')!.append(div);
  });
  const button = chat.locator('qtiq-quiz-buttons [data-qtiq="add-image"]');
  await expect(button).toHaveAttribute('draggable', 'true');
  const diagram = await dragFrom(chat, '[data-qtiq="add-image"]');
  expect(diagram['text/plain']).toContain('<svg');
  await dropOn(panel, questions.nth(1), diagram);
  await expect(questions.nth(1).locator('.image input')).toHaveValue('A stack of calls');
  // From the chat, it replaced the chat's picture there.
  await expect(questions.nth(1).locator('.image')).toHaveCount(1);

  // Not a picture: nothing changes, and the panel says why.
  await dropOn(panel, questions.nth(1), { 'text/plain': 'just words' });
  await expect(panel.locator('#toast')).toContainText('That is not a picture or an SVG diagram');
  await chat.close();
  await panel.close();
});

test('Gemini: a picture only the page can read, under the chat\'s own layer, drags through a handle', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'Gemini', Date.now());
  const panel = await openApp();
  const questions = panel.locator('#questions > li');
  await expect(questions).toHaveCount(2);
  const chat = await context.newPage();
  await chat.goto('https://gemini.google.com/app');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to Gemini');

  // As Gemini shows a picture it made: a blob: address, a layer of buttons over it.
  await chat.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#3a7';
    context.fillRect(0, 0, 320, 240);
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'));
    const img = Object.assign(document.createElement('img'), { id: 'made', src: URL.createObjectURL(blob), draggable: false });
    const box = Object.assign(document.createElement('div'), { style: 'position:relative;width:320px' });
    const shade = Object.assign(document.createElement('div'), { style: 'position:absolute;inset:0' });
    box.append(img, shade);
    document.getElementById('thread')!.append(box);
    await img.decode();
  });
  const handle = chat.locator('qtiq-quiz-buttons [data-qtiq="drag-picture"]');
  // With no panel beside the chat there is no handle.
  await chat.mouse.move(150, 0);
  await chat.locator('#made').hover({ force: true });
  await chat.waitForTimeout(400);
  await expect(handle).toHaveCount(0);

  // The panel beside it (as the side panel connects): the pointer on the picture brings the handle.
  const chatId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://gemini.google.com/*' }))[0]!.id!);
  await panel.evaluate(id => {
    (window as unknown as { side: chrome.runtime.Port }).side = chrome.runtime.connect({ name: `qtiq-panel:${id}` });
  }, chatId);
  await chat.waitForTimeout(3100); // The chat page asks again after a few seconds.
  await chat.mouse.move(100, 100);
  await chat.locator('#made').hover({ force: true });
  await expect(handle).toBeVisible();
  await expect(handle).toHaveText('Drag to a question');
  const carried = await dragFrom(chat, '[data-qtiq="drag-picture"]');
  const sent = JSON.parse(carried['application/x-qtiq-image']!);
  expect(sent.site).toBe('Gemini');
  expect(sent.url).toMatch(/^blob:https:\/\/gemini\.google\.com\//);
  // (Earlier tests left a chat image on these questions: from the chat, the new one replaces it.)
  const width = (n: number) => questions.nth(n).locator('.image img').first().evaluate(img => (img as HTMLImageElement).naturalWidth).catch(() => 0);
  await dropOn(panel, questions.nth(1), carried);
  await expect.poll(() => width(1)).toBe(320);
  await expect(questions.nth(1).locator('.image')).toHaveCount(1);

  // Only its address arrives (as from Chrome's own drag of the picture): the panel asks the chat for it.
  await dropOn(panel, questions.nth(0), { 'text/uri-list': sent.url });
  await expect.poll(() => width(0)).toBe(320);
  await panel.evaluate(() => (window as unknown as { side: chrome.runtime.Port }).side.disconnect());
  await chat.close();
  await panel.close();
});

test('Gemini: a diagram it draws in a frame of its own, with no code on the page, comes back to the question', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await sendFromChat(QUIZ_JSON, 'Gemini', Date.now());
  const panel = await openApp();
  const questions = panel.locator('#questions > li');
  await expect(questions).toHaveCount(2);
  const chat = await context.newPage();
  await chat.goto('https://gemini.google.com/app');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to Gemini');
  await panel.locator('[data-question="2"]').click();
  await panel.locator('.image-choices button', { hasText: 'Draw a diagram in Gemini' }).click();
  await expect(panel.locator('#toast')).toContainText('it will appear on question 2');
  await expect(questions.nth(1)).toContainText('Waiting for the diagram');

  // As Gemini shows an SVG reply: a script in a sealed frame draws it a moment later.
  await chat.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.cssText = 'width:700px;height:400px;border:0';
    frame.srcdoc = '<!doctype html><body><div id="app-root"></div><script>setTimeout(function () {'
      + 'document.getElementById("app-root").innerHTML = \'<svg viewBox="0 0 640 360" width="640" height="360"><title>A cart pushed along a track</title><rect width="640" height="360" fill="#fff"/></svg>\';'
      + '}, 300);</' + 'script></body>';
    const block = document.createElement('svg-code-block');
    block.append(frame);
    const reply = document.createElement('model-response');
    reply.append(block);
    document.getElementById('thread')!.append(reply);
  });
  const images = questions.nth(1).locator('.image');
  await expect(images.locator('input')).toHaveValue('A cart pushed along a track', { timeout: 10000 });
  await expect(images).toHaveCount(1);
  await expect(panel.locator('#toast')).toContainText('Added the diagram from Gemini to question 2');
  await expect(chat.locator('qtiq-quiz-buttons [data-qtiq="add-image"]')).toHaveText('✓ Added to question 2');
  await chat.close();
  await panel.close();
});

test('beside a chat there is one button; the content script put in again does not run twice', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  const panel = await openApp();
  const chat = await context.newPage();
  await chat.goto('https://gemini.google.com/app');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to Gemini');
  await expect(panel.locator('#openChats')).toBeHidden();
  // As the panel does for a chat that does not answer (opened before an update): the script goes in again.
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://gemini.google.com/*' });
    await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, files: ['content-scripts/chat.js'] });
  });
  await expect(chat.locator('qtiq-quiz-buttons')).toHaveCount(1);
  await panel.locator('#sendToChat').click();
  await expect(panel.locator('#toast')).toContainText('The prompt is in Gemini');
  const typed = await chat.locator('#composer').innerText();
  expect(typed.split('Write a multiple-choice quiz').length - 1).toBe(1);
  await chat.close();
  await panel.close();
});

const IMAGE_QUIZ = JSON.stringify({
  title: 'Shapes and sizes',
  description: 'With a diagram and a picture',
  questions: [
    { question: 'Which angle is marked A?', options: [['30°', '*', 'Yes.'], ['60°', '', 'No.']], image: { type: 'diagram', shows: 'a triangle with angle A marked' } },
    { question: 'About how many marbles are in the jar?', options: [['100', '*', 'Yes.'], ['1000', '', 'No.']], image: { type: 'picture', shows: 'a glass jar of marbles' } },
    { question: 'What is two plus two?', options: [['4', '*', 'Yes.'], ['5', '', 'No.']] },
  ],
}, null, 2);

const TRIANGLE = '<!-- question 1 -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><title>A triangle with angle A</title><rect width="600" height="400" fill="#fff"/><path d="M50 350 L550 350 L300 50 Z" stroke="#000" fill="none"/></svg>';

test('a quiz with images: its diagrams come in the same reply, then the pictures are made one by one', async () => {
  await worker.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  const panel = await openApp();
  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/compose');
  await expect(panel.locator('#sendToChat')).toHaveText('Add to ChatGPT');
  await panel.locator('input[name="images"][value="pictures"]').check({ force: true });
  await panel.locator('.more', { hasText: 'See and edit the prompt' }).locator('> summary').click();
  await panel.locator('#guidesFold > summary').click();
  await expect(panel.locator('#guidesText')).toContainText('"type": "picture"');
  await panel.locator('#sendToChat').click();
  await expect(panel.locator('#toast')).toContainText('The prompt is in ChatGPT');

  // The JSON settles first; the diagram's code block comes after it in the same reply.
  await chat.evaluate(([json, svg]) => {
    const reply = document.createElement('div');
    reply.setAttribute('data-chatgpt-assistant-response', '');
    const quizPre = document.createElement('pre');
    quizPre.append(Object.assign(document.createElement('code'), { textContent: json }));
    reply.append(quizPre);
    document.getElementById('thread')!.append(reply);
    setTimeout(() => {
      const svgPre = document.createElement('pre');
      const code = Object.assign(document.createElement('code'), { textContent: svg!.slice(0, 40) });
      svgPre.append(code);
      reply.append(svgPre);
      setTimeout(() => (code.textContent = svg!), 700);
    }, 1800);
  }, [IMAGE_QUIZ, TRIANGLE]);
  await expect(panel.locator('#questions > li')).toHaveCount(3, { timeout: 10000 });
  const first = panel.locator('#questions > li').nth(0);
  await expect(first.locator('.image')).toHaveCount(1, { timeout: 10000 });
  await expect(first.locator('.image input')).toHaveValue('A triangle with angle A');
  const wanted = panel.locator('#wantedImages');
  await expect(wanted).toContainText('Question 2 asks for a picture.');

  // One click: the request for question 2 goes into the chat and is sent; the picture comes back.
  await panel.evaluate(() => { chrome.permissions.request = () => Promise.resolve(true); });
  await wanted.getByRole('button', { name: 'Make it in ChatGPT' }).click();
  await expect(chat.locator('#composer')).toContainText('What the picture should show: a glass jar of marbles');
  // The question the picture is for comes into view, marked as the place to drop it.
  await expect(panel.locator('#questions > li').nth(1)).toHaveClass(/\bawaiting-image\b/);
  await expect(panel.locator('#questions > li').nth(1)).toBeInViewport();
  await expect.poll(() => chat.evaluate(() => (window as unknown as { sentCount?: number }).sentCount ?? 0)).toBe(1);
  await expect(wanted).toContainText('Making the picture for question 2 in ChatGPT');
  await chat.route('https://chatgpt.com/backend-api/estuary/content*', route => route.fulfill({ body: PICTURE, contentType: 'image/png' }));
  await chat.evaluate(() => {
    const img = document.createElement('img');
    img.src = 'https://chatgpt.com/backend-api/estuary/content?id=file_2';
    img.width = 300;
    const div = document.createElement('div');
    div.setAttribute('data-chatgpt-assistant-response', '');
    div.append(img);
    document.getElementById('thread')!.append(div);
  });
  await expect(panel.locator('#questions > li').nth(1).locator('.image')).toHaveCount(1, { timeout: 10000 });
  await expect(panel.locator('#toast')).toContainText('All the images are in');
  await expect(wanted).toBeHidden();
  await expect(panel.locator('#questions > li').nth(2).locator('.image')).toHaveCount(0);
  await chat.close();
  await panel.close();
});

test('a panel left open when its tab leaves the chat closes, and until then the icon there closes it', async () => {
  // Off everywhere but beside a chat, so Chrome has no panel of its own to keep showing on another site.
  expect(await worker.evaluate(() => chrome.sidePanel.getOptions({}))).toEqual(expect.objectContaining({ enabled: false }));
  const chat = await context.newPage();
  await chat.goto('https://claude.ai/chat/x');
  const chatId = await worker.evaluate(async () => (await chrome.tabs.query({})).find(t => t.url?.startsWith('https://claude.ai/'))!.id!);
  // A panel beside it, connected as the real one is (an extension page stands in for it).
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/popup.html?page`);
  await panel.evaluate(id => {
    const w = window as unknown as { told: string[]; port: chrome.runtime.Port };
    w.told = [];
    w.port = chrome.runtime.connect({ name: `qtiq-panel:${id}` });
    w.port.onMessage.addListener((m: { type: string }) => w.told.push(m.type));
  }, chatId);
  const popupOf = () => worker.evaluate(id => chrome.action.getPopup({ tabId: id }), chatId);
  // While it is open, the icon there comes to the extension, which closes it (as the shortcut does).
  await expect.poll(popupOf).toBe('');
  // The tab goes to another site: the panel is told to close, and is off there.
  await chat.goto('https://example.com/');
  await expect.poll(() => panel.evaluate(() => (window as unknown as { told: string[] }).told)).toContain('qtiq:close-panel');
  await expect.poll(() => worker.evaluate(async id => (await chrome.sidePanel.getOptions({ tabId: id })).enabled, chatId)).toBe(false);
  // Gone: the icon on that tab shows where the app works again.
  await panel.evaluate(() => (window as unknown as { port: chrome.runtime.Port }).port.disconnect());
  await expect.poll(popupOf).toMatch(/popup\.html$/);
  await panel.close();
  await chat.close();
});
