// Loads the built extension in Chromium and uses the page like a teacher would.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import type JSZipType from 'jszip';

// Playwright's ESM loader trips over JSZip's CommonJS build; load it with require.
const JSZip = createRequire(import.meta.url)('jszip') as typeof JSZipType;

const EXT = join(dirname(fileURLToPath(import.meta.url)), '..', '.output', 'chrome-mv3');
// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const QUIZ = {
  title: 'Loops & lists',
  description: 'Week 3',
  questions: [
    {
      question: 'What does this print?\n\n```python\n# sum evens\ntotal = 0\nfor i in range(5):\n    if i % 2 == 0:\n        total += i\nprint(total)\n```',
      options: [['6', '*', 'Right: 0 + 2 + 4.'], ['4', '', 'Misses 0? No, misses 2.'], ['10', '', 'Adds every number.'], ['`None`', '', 'print shows the value.']],
    },
    { question: 'Which keyword starts a loop in `Python`?', options: [['for', '*', ''], ['loop', '', ''], ['repeat', '', '']] },
  ],
};

let context: BrowserContext;
let extId: string;

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    // A Chromium of your own (e.g. where Playwright's download is not available): PW_CHROMIUM=/path/to/chrome.
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    headless: true,
    acceptDownloads: true,
    // Above the side panel's width the cards are a deck: show() brings Build or Preview on top. The
    // deck has its own test.
    viewport: { width: 960, height: 900 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  let [worker] = context.serviceWorkers();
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
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test.afterAll(async () => {
  await context.close();
});

/** Pastes into step 2. Wide, the paste box is in Build, which a shown quiz folds under Preview. */
async function paste(page: Page, json: string) {
  // As if pasted onto step 2 (whose JSON box is tucked away), without racing the cards as they slide.
  await page.locator('#json').evaluate((box, text) => {
    (box as HTMLTextAreaElement).value = text;
    box.dispatchEvent(new Event('input'));
  }, json);
}

/** Wide, brings a card of the deck on top. */
async function show(page: Page, card: 'Build' | 'Preview') {
  await page.waitForTimeout(300); // The pasted quiz is checked after a short pause.
  if (((await page.locator(`#panel${card}`).getAttribute('class')) ?? '').includes('folded')) {
    await page.click(`#fold${card}`);
  }
  await expect(page.locator(`#panel${card}`)).not.toHaveClass(/\bfolded\b/);
  // The cards slide; a click before they settle lands on the one moving away.
  await page.waitForFunction(() => ['panelBuild', 'panelPreview'].every(id => document.getElementById(id)!.getAnimations().length === 0));
}

async function openApp(): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/options.html`);
  await expect(page.locator('body[data-ready="true"]')).toBeVisible();
  return page;
}

test('step 1 as a document: colored slots edit the same settings, and the prompt can be rewritten', async () => {
  const page = await openApp();
  await page.evaluate(() => localStorage.setItem('qtiq:write-view', 'doc'));
  await page.reload();
  await expect(page.locator('body[data-ready="true"]')).toBeVisible();
  const doc = page.locator('#docView');
  await expect(doc).toBeVisible();
  await expect(page.locator('#formView')).toBeHidden();
  const prompt = page.locator('#promptText');
  await page.locator('.more', { hasText: 'See and edit the prompt' }).locator('> summary').click();

  // Text slots are typed in place; the prompt and the form follow.
  const title = doc.getByRole('textbox', { name: 'Quiz title' });
  await title.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Unit 9: Sorting');
  await expect(prompt).toContainText('Title: Unit 9: Sorting');
  await page.keyboard.press('Enter'); // On to the next slot.
  await expect(doc.getByRole('textbox', { name: 'Description for students' })).toBeFocused();

  // Numbers take digits only, and are kept in range.
  const count = doc.getByRole('textbox', { name: 'How many questions' });
  await count.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('1x2');
  await expect(prompt).toContainText('Number of questions: 12');
  await count.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('500');
  await title.click();
  await expect(count).toHaveText('100');

  // Choices open a menu.
  await doc.getByRole('button', { name: /^Difficulty:/ }).click();
  await page.getByRole('option', { name: /challenging/ }).click();
  await expect(prompt).toContainText('challenging question');
  await expect(doc.getByRole('button', { name: /^Difficulty:/ })).toHaveText('challenging');
  await doc.getByRole('button', { name: /^What the quiz is on:/ }).click();
  await page.getByRole('option', { name: /a topic/ }).click();
  await doc.getByRole('textbox', { name: 'Topic' }).click();
  await page.keyboard.type('Merge sort');
  await expect(prompt).toContainText('this topic: Merge sort');

  // Kinds are tags: added from a menu, removed with ×. A code kind brings the code language line.
  await expect(doc.getByRole('button', { name: /^Code language:/ })).toHaveCount(0);
  await doc.getByRole('button', { name: '+ add a kind' }).click();
  await page.getByRole('option', { name: /find the bug/ }).click();
  await expect(doc.getByRole('button', { name: /^Code language:/ })).toBeVisible();
  await expect(prompt).toContainText('Debugging questions');
  await doc.getByRole('button', { name: 'Remove find the bug' }).click();
  await expect(doc.getByRole('button', { name: /^Code language:/ })).toHaveCount(0);

  // Each kind of input has its own color.
  const color = (sel: string) => doc.locator(sel).first().evaluate(e => getComputedStyle(e).color);
  const colors = new Set([await color('.slot.text'), await color('.slot.number'), await color('.slot.choice'), await color('.slot.kind'), await color('.slot.lang')]);
  expect(colors.size).toBe(5);

  // The form shows the same settings.
  await page.click('.write-mode [data-mode="form"]');
  await expect(page.locator('#title')).toHaveValue('Unit 9: Sorting');
  await expect(page.locator('#numQuestions')).toHaveValue('100');
  await expect(page.locator('input[name="difficulty"][value="challenging"]')).toBeChecked();
  await page.fill('#title', 'Unit 9: Searching');
  await page.click('.write-mode [data-mode="doc"]');
  await expect(title).toHaveText('Unit 9: Searching');

  // A saved config or an example loads into the document.
  await page.selectOption('#preset', { index: 1 });
  await expect(title).not.toHaveText('Unit 9: Searching');

  // The prompt itself can be rewritten; that version is used until it is reset.
  await prompt.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\nAlso: one question on bubble sort.');
  await expect(page.locator('#promptEdited')).toBeVisible();
  await page.click('#copyPrompt');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Also: one question on bubble sort.');
  await page.click('#promptReset');
  await expect(page.locator('#promptEdited')).toBeHidden();
  await expect(prompt).not.toContainText('bubble sort');

  await page.waitForTimeout(400); // The last change is saved after a pause; then start the next test afresh.
  await page.evaluate(async () => {
    localStorage.setItem('qtiq:write-view', 'form');
    await chrome.storage.local.remove('qtiq:draft');
  });
  await page.close();
});

test('builds the prompt from the form', async () => {
  const page = await openApp();
  await page.fill('#title', 'Unit 3 quiz');
  await page.fill('#numQuestions', '6');
  await expect(page.locator('#promptText')).toContainText('Title: Unit 3 quiz');
  await expect(page.locator('#promptText')).toContainText('Number of questions: 6');
  await page.click('#copyPrompt');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Unit 3 quiz');
  await page.close();
});

test('step 1 choices change the prompt and can be saved', async () => {
  const page = await openApp();
  const prompt = page.locator('#promptText');
  const choose = (name: string, value: string) => page.click(`label:has(input[name="${name}"][value="${value}"])`);

  // Files by default: the topic box stays hidden and the AI is told to wait.
  await expect(page.locator('#topicField')).toBeHidden();
  await expect(prompt).toContainText('Please attach your material');

  await choose('source', 'topic');
  await expect(page.locator('#topicField')).toBeVisible();
  await page.fill('#topic', 'Hash tables');
  await expect(prompt).toContainText('based on this topic: Hash tables');
  await expect(prompt).not.toContainText('Please attach');

  await page.fill('#numQuestions', '10');
  await choose('difficulty', 'challenging');
  await expect(page.locator('#difficultySplit')).toHaveText('1 recall · 4 conceptual · 5 challenging');
  await choose('level', 'advanced');
  await expect(prompt).toContainText('for an advanced course');

  // Code language only matters once a code question kind is on.
  await expect(page.locator('#codeLanguageField')).toBeHidden();
  await choose('kind', 'code-output');
  await expect(page.locator('#codeLanguageField')).toBeVisible();
  await page.selectOption('#codeLanguage', 'java');
  await expect(prompt).toContainText('short Java snippet');
  await page.selectOption('#quizLanguage', 'Spanish');
  await expect(prompt).toContainText('in Spanish');

  // Save these choices, change them, then load them back.
  await page.click('#savePreset');
  await page.fill('#presetName', 'Data structures weekly');
  await page.press('#presetName', 'Enter');
  await expect(page.locator('#toast')).toContainText('Saved “Data structures weekly”');
  await choose('difficulty', 'recall');
  await choose('source', 'files');
  await expect(page.locator('#difficultySplit')).toHaveText('6 recall · 3 conceptual · 1 challenging');

  await page.reload();
  await page.waitForSelector('body[data-ready="true"]');
  // The draft itself survives a reload.
  await expect(page.locator('input[name="difficulty"][value="recall"]')).toBeChecked();
  await page.selectOption('#preset', 'Data structures weekly');
  await expect(page.locator('input[name="difficulty"][value="challenging"]')).toBeChecked();
  await expect(page.locator('input[name="source"][value="topic"]')).toBeChecked();
  await expect(page.locator('input[name="kind"][value="code-output"]')).toBeChecked();
  await expect(page.locator('#codeLanguage')).toHaveValue('java');
  // The topic is not part of a preset: it changes every quiz.
  await expect(page.locator('#topic')).toHaveValue('Hash tables');

  await page.click('#deletePreset');
  await expect(page.locator('#preset optgroup')).toHaveCount(1);
  await expect(page.locator('#preset option')).toHaveCount(12);

  // An example fills in everything for one department, and cannot be deleted.
  await page.selectOption('#preset', { label: 'Biology: Cell Structure and Function' });
  await expect(page.locator('#title')).toHaveValue('Cell Structure and Function');
  await expect(page.locator('#topic')).toHaveValue('Eukaryotic and prokaryotic cell structure');
  await expect(page.locator('#numQuestions')).toHaveValue('10');
  await expect(page.locator('input[name="difficulty"][value="recall"]')).toBeChecked();
  await expect(page.locator('#deletePreset')).toBeHidden();
  await expect(prompt).toContainText('organelle functions');
  // It comes with its own plan, question by question.
  await expect(page.locator('input[name="planOn"][value="mine"]')).toBeChecked();
  await expect(prompt).toContainText('Plan, in this order:');
  // Saving it under a name of your own keeps its settings.
  await page.click('#savePreset');
  await expect(page.locator('#presetName')).toHaveValue('Biology quiz');
  await page.press('#presetName', 'Escape');
  await page.fill('#title', '');
  await page.fill('#description', '');
  await page.fill('#topic', 'Hash tables');
  await page.fill('#focus', '');

  // Put step 1 back for the tests that follow.
  await choose('planOn', 'auto');
  await choose('source', 'files');
  await choose('difficulty', 'balanced');
  await choose('level', 'intro');
  // The Biology example asked for concepts and definitions; back to concepts and scenarios.
  await choose('kind', 'definitions');
  await choose('kind', 'scenario');
  await page.selectOption('#quizLanguage', 'English');
  await page.close();
});

test('opens ChatGPT and Claude with the prompt written in', async () => {
  // Never reach the real sites from tests.
  await context.route(/^https:\/\/(chatgpt\.com|claude\.ai)\//, route => route.fulfill({ body: 'stub', contentType: 'text/plain' }));
  const page = await openApp();
  await page.fill('#title', 'Recursion');
  for (const [button, base] of [['#openChatGPT', 'https://chatgpt.com/?q='], ['#openClaude', 'https://claude.ai/new?q=']] as const) {
    const opened = context.waitForEvent('page');
    await page.click(button);
    const tab = await opened;
    await tab.waitForLoadState();
    expect(tab.url().startsWith(base)).toBe(true);
    const prompt = decodeURIComponent(tab.url().slice(base.length));
    expect(prompt).toContain('Title: Recursion');
    expect(prompt).toContain('Please attach your material');
    // The prompt is copied too, for a site that opens with an empty box.
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(prompt);
    await tab.close();
  }
  await expect(page.locator('#toast')).toContainText('Attach your material in Claude');
  await context.unroute(/^https:\/\/(chatgpt\.com|claude\.ai)\//);
  await page.close();
});

test('shows problems for a broken quiz and blocks export', async () => {
  const page = await openApp();
  await paste(page, JSON.stringify({ title: 'x', questions: [{ question: 'q', options: [['a', '', ''], ['b', '', '']] }] }));
  await expect(page.locator('#status.bad')).toContainText('Question 1: mark exactly 1 correct option');
  await expect(page.locator('#download')).toBeDisabled();
  await page.close();
});

test('colors code inline, follows the chosen theme and line numbers, and exports images', async () => {
  const page = await openApp();
  await paste(page, 'Here is the quiz:\n```json\n' + JSON.stringify(QUIZ, null, 2) + '\n```');
  await expect(page.locator('#status.ok')).toContainText('2 questions');
  const questions = page.locator('#questions > li');
  await expect(questions).toHaveCount(2);

  // Code is colored with inline styles only: no classes for Canvas to strip.
  const firstBody = questions.nth(0).locator('.canvas-html').first();
  const html = await firstBody.innerHTML();
  expect(html).not.toContain('class=');
  expect(html).toMatch(/<span style="color:#[0-9a-f]{6}/);
  expect(await firstBody.locator('pre').innerText()).toContain('for i in range(5):\n    if i % 2 == 0:');
  // inline `code` in an option
  await expect(questions.nth(0).locator('.answer code')).toHaveText('None');

  // Theme choice changes the colors that will be written into the quiz.
  await page.selectOption('#codeTheme', 'github');
  await expect(firstBody.locator('pre').first()).toHaveAttribute('style', /background:#ffffff/);
  const githubKeyword = await firstBody.locator('span', { hasText: /^for$/ }).first().getAttribute('style');
  await page.selectOption('#codeTheme', 'monokai');
  await expect(firstBody.locator('pre').first()).toHaveAttribute('style', /background:#272822/);
  const monokaiKeyword = await firstBody.locator('span', { hasText: /^for$/ }).first().getAttribute('style');
  expect(githubKeyword).not.toBe(monokaiKeyword);

  // Line numbers: a gutter with one number per line, multi-line tokens intact.
  await show(page, 'Build');
  await page.check('#lineNumbers', { force: true });
  await page.selectOption('#fontSize', '16');
  // Read back in Preview: under Build, its text is hidden.
  await show(page, 'Preview');
  const table = firstBody.locator('table');
  await expect(table).toHaveCount(1);
  expect(await table.locator('pre').first().innerText()).toBe('1\n2\n3\n4\n5\n6');
  await expect(table.locator('pre').nth(1)).toHaveAttribute('style', /font-size:16px/);

  // Attach an image to question 1 and describe it.
  const chooser = page.waitForEvent('filechooser');
  await questions.nth(0).getByRole('button', { name: 'Add image' }).click();
  // Outside a chat, Upload is the way in (the chat ones have their own tests).
  await questions.nth(0).getByRole('button', { name: 'Upload a picture' }).click();
  await (await chooser).setFiles({ name: 'loop trace.png', mimeType: 'image/png', buffer: PNG });
  await expect(questions.nth(0).locator('.image')).toHaveCount(1);
  await questions.nth(0).locator('.image input').fill('Trace table of the loop');
  await questions.nth(0).locator('.image input').press('Tab');
  await expect(questions.nth(0).locator('.canvas-html img')).toHaveCount(1);

  // Export settings, then download.
  await show(page, 'Build');
  await page.fill('#quizName', 'week3: loops');
  await page.fill('#pointsPerQuestion', '2');
  await page.locator('#pointsPerQuestion').press('Tab');
  await expect(page.locator('#exportNote')).toHaveText('week3_ loops.zip · 2 questions · 4 points · 1 image');
  const downloading = page.waitForEvent('download');
  await page.click('#download');
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('week3_ loops.zip');
  const zip = await JSZip.loadAsync(readFileSync((await download.path())!));

  const assessment = await zip.file('assessment.xml')!.async('string');
  const manifest = await zip.file('imsmanifest.xml')!.async('string');
  const meta = await zip.file('assessment/assessment_meta.xml')!.async('string');
  expect(zip.file('web_resources/Uploaded Media/q01-loop-trace.png')).not.toBeNull();
  expect(assessment).toContain('<img src="$IMS-CC-FILEBASE$/Uploaded%20Media/q01-loop-trace.png" alt="Trace table of the loop"');
  expect(manifest).toContain('<file href="web_resources/Uploaded Media/q01-loop-trace.png"/>');
  expect(meta).toContain('<points_possible>4.0</points_possible>');
  // The exported code matches the preview: Monokai, line numbers, 16px, inline styles only.
  expect(assessment).toContain('background:#272822');
  expect(assessment).toContain('font-size:16px');
  expect(assessment).not.toMatch(/class="hljs/);

  const dir = mkdtempSync(join(tmpdir(), 'qti-e2e-'));
  for (const [name, xml] of Object.entries({ assessment, manifest, meta })) {
    writeFileSync(join(dir, `${name}.xml`), xml);
    execFileSync('xmllint', ['--noout', join(dir, `${name}.xml`)]);
  }

  // Everything is still there after reopening the page.
  await page.reload();
  await expect(page.locator('body[data-ready="true"]')).toBeVisible();
  await expect(page.locator('#questions > li')).toHaveCount(2);
  await expect(page.locator('#codeTheme')).toHaveValue('monokai');
  await expect(page.locator('#lineNumbers')).toBeChecked();
  await expect(page.locator('#questions > li').nth(0).locator('.image input')).toHaveValue('Trace table of the loop');

  // Changing the question text detaches its image, and the page says so.
  await paste(page, JSON.stringify({ ...QUIZ, questions: [{ ...QUIZ.questions[0]!, question: 'Edited question' }, QUIZ.questions[1]!] }));
  await expect(page.locator('#orphans')).toContainText('1 image belongs to a question that is no longer in this quiz');
  await page.getByRole('button', { name: 'Remove them' }).click();
  await expect(page.locator('#orphans')).toBeHidden();
  await page.close();
});

test('Paste: a copied picture goes onto the question, by its button or by Ctrl+V on the question', async () => {
  const page = await openApp();
  await paste(page, JSON.stringify(QUIZ));
  await show(page, 'Preview');
  const questions = page.locator('#questions > li');
  await expect(questions).toHaveCount(2);

  // Nothing copied that is a picture: the button says so.
  await page.evaluate(() => navigator.clipboard.writeText('just words'));
  await questions.nth(0).getByRole('button', { name: 'Paste a picture into question 1' }).click();
  await expect(page.locator('#toast')).toContainText('Nothing to paste');

  // A copied picture (Copy image in the chat).
  await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 120 });
    canvas.getContext('2d')!.fillRect(0, 0, 200, 120);
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  });
  await questions.nth(0).getByRole('button', { name: 'Paste a picture into question 1' }).click();
  await expect(questions.nth(0).locator('.image')).toHaveCount(1);
  expect(await questions.nth(0).locator('.image img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(200);

  // Ctrl+V with the pointer on question 2: an SVG's code becomes its diagram.
  await questions.nth(1).hover();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '<svg viewBox="0 0 300 150"><title>Pasted diagram</title></svg>');
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(questions.nth(1).locator('.image input')).toHaveValue('Pasted diagram');
  // Images stay with their questions' text: later tests use the same quiz, so take these away.
  for (const n of [0, 1]) {
    await questions.nth(n).getByRole('button', { name: 'Remove' }).click();
    await expect(questions.nth(n).locator('.image')).toHaveCount(0);
  }
  await page.close();
});

test('code snippet tab copies Canvas HTML', async () => {
  const page = await openApp();
  await page.click('.view-tab[data-view="snippet"]');
  await page.fill('#snippetCode', 'import java.util.ArrayList;\n\npublic class Hi {\n  public static void main(String[] args) {\n    ArrayList<String> names = new ArrayList<>();\n    System.out.println(names.size());\n  }\n}');
  await expect(page.locator('#snippetDetected')).toContainText('Detected: Java');
  await expect(page.locator('#snippetPreview pre').last()).toContainText('public class Hi');
  // The snippet tab's theme control changes the shared code style.
  await page.selectOption('#snippetTheme', 'nord');
  await expect(page.locator('#snippetPreview > *').first()).toHaveAttribute('style', /background:#2e3440/);
  await page.click('.view-tab[data-view="quiz"]');
  await expect(page.locator('#codeTheme')).toHaveValue('nord');
  await page.click('.view-tab[data-view="snippet"]');
  await page.click('#copySnippetSource');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/^<(pre|div) style="/);
  expect(copied).not.toContain('class=');
  await page.close();
});

test('page is light by default and the theme button switches to dark', async () => {
  const page = await openApp();
  const html = page.locator('html');
  const pageColor = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect(html).toHaveAttribute('data-theme', 'light');
  expect(await pageColor()).toBe('rgb(238, 240, 247)');
  await expect(page.locator('#themeToggle')).toHaveAttribute('aria-label', 'Switch to dark theme');

  await page.click('#themeToggle');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  expect(await pageColor()).toBe('rgb(13, 13, 19)');
  await expect(page.locator('#themeToggle')).toHaveAttribute('aria-label', 'Switch to light theme');

  // Kept after a reload, then back to light.
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.click('#themeToggle');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.close();
});

test('wide, the cards are a deck: Preview slides over Build, leaving only its strip, and a click swaps them', async () => {
  const page = await openApp();
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.reload();
  await page.waitForSelector('body[data-ready="true"]');
  await paste(page, '');
  const build = page.locator('#panelBuild');
  const preview = page.locator('#panelPreview');
  const folded = /\bfolded\b/;
  const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const settled = () => page.waitForFunction(() => document.getElementById('panelPreview')!.getAnimations().length === 0 && document.getElementById('panelBuild')!.getAnimations().length === 0);

  // No quiz: Build is open in two columns; Preview is slid away right, to its strip, and stays there.
  await expect(build).not.toHaveClass(folded);
  await expect(preview).toHaveClass(folded);
  await expect(page.locator('#foldPreview')).toHaveAttribute('aria-disabled', 'true');
  await settled();
  expect((await box('#panelPreview')).x).toBeGreaterThan(1150);
  expect((await box('.part-paste')).x - (await box('.part-write')).x).toBeGreaterThan(300);
  await expect(page.locator('#previewBody')).toHaveJSProperty('inert', true);
  await page.click('#foldPreview', { force: true });
  await expect(preview).toHaveClass(folded);

  // A quiz: Preview slides over Build from the right, covering all of it but its strip, which brings
  // it back. Download is right there.
  await paste(page, JSON.stringify(QUIZ));
  await expect(preview).not.toHaveClass(folded);
  await expect(build).toHaveClass(folded);
  await expect(preview).toHaveCSS('z-index', '2');
  await settled();
  const over = await box('#panelPreview');
  const buildStrip = await box('#foldBuild');
  expect(over.x).toBeGreaterThanOrEqual(buildStrip.x + buildStrip.width);
  expect(over.x).toBeLessThan(buildStrip.x + buildStrip.width + 24);
  await expect(page.locator('#buildBody')).toHaveCSS('visibility', 'hidden');
  expect((await box('#panelBuild')).width).toBeGreaterThan(1000);
  await expect(page.locator('#buildBody')).toHaveJSProperty('inert', true);
  const downloading = page.waitForEvent('download');
  await page.click('#previewDownload');
  expect((await downloading).suggestedFilename()).toMatch(/\.zip$/);

  // A click on Build's strip brings it forward; Preview slides back to its strip. No dragging.
  await page.click('#foldBuild');
  await expect(build).not.toHaveClass(folded);
  await expect(preview).toHaveClass(folded);
  await expect(page.locator('#buildBody')).toHaveCSS('visibility', 'visible');
  await page.click('#foldPreview');
  await expect(preview).not.toHaveClass(folded);
  await expect(build).toHaveClass(folded);

  // Narrower, down to the side panel's width, it stays a deck: Preview is never pushed under Build,
  // and nothing on the page scrolls sideways.
  for (const width of [900, 720]) {
    await page.setViewportSize({ width, height: 860 });
    await expect(preview).toHaveClass(/\bdeck-front\b/);
    await expect(preview).not.toHaveClass(folded);
    await expect(build).toHaveClass(folded);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.click('#foldBuild');
  await expect(build).not.toHaveClass(folded);
  await expect(preview).toHaveClass(folded);

  // Slid away, Preview takes no room: the page ends with Build however long the quiz, at every
  // deck width (between 701 and 980, an older rule once let it keep its full height).
  const long = { title: 'Long', description: '', questions: Array.from({ length: 30 }, (_, i) => ({ question: `Question ${i + 1}: which one?`, options: [['Yes', '*', 'Right'], ['No', '', 'Wrong'], ['Maybe', '', 'Wrong']] })) };
  await paste(page, JSON.stringify(long));
  for (const width of [880, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await show(page, 'Build');
    await expect(preview).toHaveClass(folded);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - (document.getElementById('panelBuild')!.getBoundingClientRect().bottom + scrollY))).toBeLessThan(80);
  }
  await paste(page, '');
  await page.close();
});

test('a question can be deleted, and Undo edit brings it back', async () => {
  const page = await openApp();
  await paste(page, JSON.stringify(QUIZ));
  await show(page, 'Preview');
  const items = page.locator('#questions > li');
  const n = await items.count();
  const quiz = JSON.parse(JSON.stringify(QUIZ)) as { questions: { question: string }[] };
  const second = quiz.questions[1]!.question;
  await page.getByRole('button', { name: 'Delete question 2' }).click();
  await expect(items).toHaveCount(n - 1);
  await expect(page.locator('#toast')).toContainText('Deleted question 2');
  await expect(page.locator('#questions')).not.toContainText(second.replace(/`/g, ''));
  await page.click('#undoEdit');
  await expect(items).toHaveCount(n);
  await expect(items.nth(1)).toContainText(second.replace(/`/g, ''));
  await page.close();
});

test('a new question can be asked for between two, and lands there', async () => {
  const page = await openApp();
  await paste(page, JSON.stringify(QUIZ));
  await show(page, 'Preview');
  const items = page.locator('#questions > li');
  const n = await items.count();
  // Shown when pointed at; with no chat open, the request is copied.
  const between = page.getByRole('button', { name: 'Add a question after question 1' });
  await expect(between).toHaveCSS('opacity', '0');
  await items.nth(1).hover({ position: { x: 100, y: 2 } });
  await between.hover();
  await expect(between).toHaveCSS('opacity', '1');
  await between.click();
  await expect(page.locator('#toast')).toContainText('The request is copied');
  const request = await page.evaluate(() => navigator.clipboard.readText());
  expect(request).toContain('to go after question 1');
  expect(request).toContain('"add_after": 1');
  expect(request.trimEnd()).toMatch(/What the new question should be about:$/);
  await expect(between).toHaveClass(/waiting/);

  // The answer, pasted in step 2: the new question goes second, the rest stay as they were.
  await show(page, 'Build');
  await paste(page, JSON.stringify({ update: true, add_after: 1, title: 'Loops & lists', questions: [
    { question: 'What does break do in a loop?', options: [['Leaves the loop', '*', 'Right.'], ['Skips one turn', '', 'That is continue.'], ['Restarts it', '', 'No.']] },
  ] }));
  await expect(page.locator('#toast')).toContainText('Added question 2');
  await expect(items).toHaveCount(n + 1);
  await expect(items.nth(1)).toContainText('What does break do in a loop?');
  expect(JSON.parse(await page.inputValue('#json')).questions).toHaveLength(n + 1);
  await page.close();
});

test('quizzes are kept in Saved: open, new, download, open the zip again, delete', async () => {
  const page = await openApp();
  await paste(page, JSON.stringify(QUIZ));
  await show(page, 'Preview');
  // Kept by default, and it says so; with it, everything around it: step 1, the export settings.
  await expect(page.locator('#savedText')).toHaveText(/Saved in this browser/);
  await show(page, 'Build');
  await page.fill('#title', 'Week 3: loops');
  await page.fill('#pointsPerQuestion', '3');
  await page.waitForTimeout(900);
  await page.click('.view-tab[data-view="saved"]');
  const list = page.locator('#savedList > li');
  await expect(list.filter({ hasText: QUIZ.title })).toHaveCount(1);
  await expect(list.filter({ hasText: QUIZ.title })).toContainText('open now');

  // New quiz: empty, and the old one is still in Saved.
  await page.click('#newQuiz2');
  await expect(page.locator('#toast')).toContainText('Your last one is in Saved');
  expect(await page.inputValue('#json')).toBe('');
  expect(await page.inputValue('#title')).toBe('');
  await page.click('.view-tab[data-view="saved"]');
  const entry = list.filter({ hasText: QUIZ.title });
  await expect(entry).not.toContainText('open now');

  // Download it, then open that zip: the quiz comes back, as its own saved copy.
  const downloading = page.waitForEvent('download');
  await entry.getByRole('button', { name: `Download ${QUIZ.title}` }).click();
  const zipPath = await (await downloading).path();
  await page.setInputFiles('#zipFile', zipPath);
  await expect(page.locator('#toast')).toContainText('is open');
  expect(JSON.parse(await page.inputValue('#json')).title).toBe(QUIZ.title);
  await expect(page.locator('#questions > li')).toHaveCount(QUIZ.questions.length);
  await page.click('.view-tab[data-view="saved"]');
  await expect(list.filter({ hasText: QUIZ.title })).toHaveCount(2);

  // A zip from elsewhere is refused, and says why.
  await page.setInputFiles('#zipFile', { name: 'other.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') });
  await expect(page.locator('#toast')).toContainText('not a zip');

  // The zip brought step 1 and the export settings back too.
  await expect(page.locator('#title')).toHaveValue('Week 3: loops');
  await expect(page.locator('#pointsPerQuestion')).toHaveValue('3');

  // Open the first copy again, then delete the other: two clicks, as there is no undo.
  await list.filter({ hasText: QUIZ.title }).filter({ hasNotText: 'open now' }).getByRole('button', { name: `Open ${QUIZ.title}` }).click();
  await page.click('.view-tab[data-view="saved"]');
  const other = list.filter({ hasText: QUIZ.title }).filter({ hasNotText: 'open now' });
  await other.getByRole('button', { name: `Delete ${QUIZ.title}` }).click();
  await expect(other.getByRole('button', { name: `Delete ${QUIZ.title}` })).toHaveText('Delete for good?');
  await other.getByRole('button', { name: `Delete ${QUIZ.title}` }).click();
  await expect(list.filter({ hasText: QUIZ.title })).toHaveCount(1);

  // Don't keep: it leaves Saved.
  await page.click('.view-tab[data-view="quiz"]');
  await page.click('#savedKeep');
  await expect(page.locator('#savedText')).toHaveText('Not kept in this browser.');
  await page.click('.view-tab[data-view="saved"]');
  await expect(list.filter({ hasText: QUIZ.title })).toHaveCount(0);
  await page.click('.view-tab[data-view="quiz"]');
  await page.click('#savedKeep');
  await page.evaluate(() => chrome.storage.local.set({ 'qtiq:settings': { pointsPerQuestion: 1 } }));
  await page.close();
});

test('a new tab starts a new quiz; a reload, or the panel handing its work to a tab, does not', async () => {
  const page = await openApp();
  await paste(page, JSON.stringify(QUIZ));
  await page.waitForTimeout(900); // Saved after a pause.
  await page.close();
  const fresh = await context.newPage();
  await fresh.goto(`chrome-extension://${extId}/options.html?fresh`);
  await expect(fresh.locator('body[data-ready="true"]')).toBeVisible();
  await expect(fresh.locator('#toast')).toContainText('A new quiz');
  expect(await fresh.inputValue('#json')).toBe('');
  await fresh.click('.view-tab[data-view="saved"]');
  await expect(fresh.locator('#savedList > li').filter({ hasText: QUIZ.title }).first()).toBeVisible();
  // Work in it, then reload: still there.
  await fresh.click('.view-tab[data-view="quiz"]');
  await paste(fresh, JSON.stringify(QUIZ));
  await fresh.waitForTimeout(400);
  await fresh.reload();
  await expect(fresh.locator('body[data-ready="true"]')).toBeVisible();
  expect(await fresh.inputValue('#json')).not.toBe('');
  // The panel's "open in a tab" carries the work over.
  const carried = await context.newPage();
  await carried.goto(`chrome-extension://${extId}/options.html?continue&fresh`);
  await expect(carried.locator('body[data-ready="true"]')).toBeVisible();
  expect(await carried.inputValue('#json')).not.toBe('');
  await carried.close();
  await fresh.close();
});

test('step 2: the answer is pasted onto a zone; the JSON is tucked away', async () => {
  const page = await openApp();
  await expect(page.locator('#json')).toBeHidden();
  await expect(page.locator('#jsonMore')).not.toHaveAttribute('open', '');
  const zone = page.getByRole('group', { name: "Paste the AI's answer here" });
  await expect(zone).toBeVisible();
  // A paste onto the zone brings the quiz in, extra text around it and all.
  await zone.evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, 'Here is your quiz:\n```json\n' + JSON.stringify(QUIZ) + '\n```');
  await expect(page.locator('#status')).toContainText('Ready');
  // The button reads the clipboard.
  await page.evaluate(text => navigator.clipboard.writeText(text), JSON.stringify({ ...QUIZ, title: 'From the clipboard' }));
  await show(page, 'Build');
  await page.getByRole('button', { name: "Paste the AI's answer" }).click();
  await expect(page.locator('#status')).toContainText('From the clipboard');
  // Pasted by hand: no tag for a chat or model, which are not known.
  await expect(page.locator('#quizHeadText .made-by')).toHaveCount(0);
  // The JSON is there for those who want it.
  await page.click('#jsonMore > summary');
  await expect(page.locator('#json')).toBeVisible();
  await page.close();
});

test('Try it: the choices step by step, remembered; one at a time with retries; code the student can restyle', async () => {
  const page = await openApp();
  await page.evaluate(() => {
    localStorage.removeItem('qtiq:try');
    localStorage.removeItem('qtiq:try-code');
  });
  await paste(page, JSON.stringify(QUIZ));
  await page.click('#tryQuiz');
  const dialog = page.locator('dialog.try');
  await expect(dialog).toBeVisible();
  const next = dialog.locator('.try-foot .main');

  // The tour of choices: time, layout, then what a wrong answer does (which depends on the layout).
  await expect(dialog).toContainText('Step 1 of 3');
  await dialog.getByText('Just run a timer').click();
  await next.click();
  await dialog.getByText('All questions at once').click();
  await next.click();
  await expect(dialog.locator('h2')).toHaveText('Feedback');
  await dialog.getByRole('button', { name: 'Back' }).click();
  await dialog.getByText('One question at a time').click();
  await next.click();
  await expect(dialog.locator('h2')).toHaveText('When an answer is wrong');
  await dialog.getByText('Keep trying until it is right').click();
  await next.click();

  // Playing: a clock, one question. A wrong answer is a hint and cannot be picked again; Next waits for the right one.
  await expect(dialog.locator('.try-clock')).toBeVisible();
  await expect(dialog.locator('.try-question')).toHaveCount(1);
  const first = QUIZ.questions[0]!;
  const wrong = first.options.find(o => o[1] !== '*')!;
  const right = first.options.find(o => o[1] === '*')!;
  await dialog.locator('.try-option', { hasText: wrong[0] }).first().click();
  await expect(dialog.locator('.try-verdict')).toContainText('try again');
  await expect(next).toBeDisabled();
  await dialog.locator('.try-option', { hasText: right[0] }).first().click();
  await expect(dialog.locator('.try-verdict')).toContainText('Right, this time');
  await next.click();
  for (let i = 1; i < QUIZ.questions.length; i++) {
    const answer = QUIZ.questions[i]!.options.find(o => o[1] === '*')!;
    await dialog.locator('.try-option', { hasText: answer[0] }).first().click();
    await next.click();
  }
  // Results: the first try is what counts.
  await expect(dialog.locator('.try-score strong')).toHaveText(`${QUIZ.questions.length - 1} of ${QUIZ.questions.length}`);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // Next time: the choices from last time, with "don't ask again".
  await page.click('#tryQuiz');
  await expect(dialog).toContainText('Use your choices from last time?');
  await expect(dialog.locator('.try-summary')).toContainText('Keep trying until it is right');
  await dialog.locator('#trySkipAsk').check();
  await dialog.getByRole('button', { name: 'Use them' }).click();
  await expect(dialog.locator('.try-question')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close the try' }).click();
  // And after that, it starts straight away.
  await page.click('#tryQuiz');
  await expect(dialog.locator('.try-question')).toHaveCount(1);
  await expect(dialog).not.toContainText('Use your choices');

  // Code: the student's light or dark, line numbers and indent apply to every block, and are kept.
  const code = dialog.locator('.try-code').first();
  if (await code.count()) {
    const before = await code.locator('pre').first().getAttribute('style');
    await dialog.getByRole('button', { name: /code theme/ }).first().click();
    expect(await code.locator('pre').first().getAttribute('style')).not.toBe(before);
    await dialog.getByRole('combobox', { name: 'Indent' }).first().selectOption('2');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('qtiq:try-code')!).indent)).toBe(2);
    await dialog.getByRole('button', { name: 'Default' }).first().click();
  }
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.removeItem('qtiq:try'));
  await page.close();
});

test('the tour runs on first open with ?tour, from Help any time, and once skipped stays away', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/options.html`);
  await page.evaluate(() => localStorage.removeItem('qtiq:toured'));
  await page.goto(`chrome-extension://${extId}/options.html?tour`);
  const card = page.locator('.tour-card');
  await expect(card).toContainText('Welcome to QTIQuiz Creator');
  await card.getByRole('button', { name: 'Next' }).click();
  await expect(card).toContainText('1. Describe the quiz');
  await expect(page.locator('.tour-spot')).toBeVisible();
  await card.getByRole('button', { name: 'Skip the tour' }).click();
  await expect(card).toHaveCount(0);
  await page.goto(`chrome-extension://${extId}/options.html?tour`);
  await expect(page.locator('body[data-ready="true"]')).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.click('.view-tab[data-view="help"]');
  await page.click('#startTour');
  await expect(card).toContainText('Welcome');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  // The Tour tab runs it too.
  await page.getByRole('button', { name: 'Tour', exact: true }).click();
  await expect(card).toContainText('Welcome');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);

  // Support: why it exists, and the tip codes, shipped with the extension.
  await page.click('.view-tab[data-view="support"]');
  await expect(page.locator('#view-support')).toContainText('Why this exists');
  for (const img of await page.locator('#view-support img').all()) {
    expect(await img.evaluate(i => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  // Powered by Decktly.app, as in BetterColab: a link to Decktly, on Support and Help.
  await expect(page.locator('#view-support a.powered-by')).toHaveAttribute('href', 'https://decktly.app');
  await expect(page.getByRole('img', { name: 'Powered by Decktly.app' }).first()).toBeVisible();
  await page.click('.view-tab[data-view="help"]');
  await expect(page.locator('#view-help a.powered-by')).toBeVisible();
  await page.close();
});

test('the preview can be edited: questions, answers, the correct one, title; and undone', async () => {
  const page = await openApp();
  await page.setViewportSize({ width: 1280, height: 900 });
  await paste(page, JSON.stringify(QUIZ));
  await show(page, 'Preview');
  const first = page.locator('#questions > li').first();
  const json = async () => JSON.parse(await page.locator('#json').inputValue());

  await page.click('button[aria-label="Edit question 2"]');
  const editor = page.locator('.question.editing');
  await expect(editor).toBeVisible();
  // While one question is open, the others wait.
  await expect(page.locator('button[aria-label="Edit question 1"]')).toBeDisabled();

  await editor.getByLabel('Question 2 text', { exact: true }).fill('Which keyword starts a counting loop in `Python`?');
  await editor.getByLabel('Answer B', { exact: true }).fill('while');
  await editor.getByLabel('B is the correct answer', { exact: true }).check({ force: true });
  await editor.getByLabel('Feedback for answer B', { exact: true }).fill('while repeats until a condition fails.');
  await editor.getByRole('button', { name: 'Add an answer' }).click();
  await editor.getByLabel('Answer D', { exact: true }).fill('do');
  await editor.getByRole('button', { name: 'Remove answer C' }).click();

  // Two answers the same is caught before saving.
  await editor.getByLabel('Answer C', { exact: true }).fill('for');
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(editor.locator('.edit-error')).toContainText('Answer C: repeats another option');
  await editor.getByLabel('Answer C', { exact: true }).fill('do');
  await editor.getByRole('button', { name: 'Save' }).click();

  await expect(editor).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('Saved question 2.');
  const second = page.locator('#questions > li').nth(1);
  await expect(second).toContainText('counting loop');
  await expect(second.locator('.answer.correct')).toContainText('while');
  // The JSON is the edited quiz, so the export uses it.
  const edited = await json();
  expect(edited.questions[1]).toEqual({
    question: 'Which keyword starts a counting loop in `Python`?',
    options: [['for', '', ''], ['while', '*', 'while repeats until a condition fails.'], ['do', '', '']],
  });
  await expect(page.locator('#status')).toContainText('Ready');

  // Title and description.
  await page.click('#editDetails');
  await page.getByLabel('Quiz title', { exact: true }).last().fill('Loops, edited');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator('#quizTitle')).toHaveText('Loops, edited');
  expect((await json()).title).toBe('Loops, edited');

  // Delete a question, then undo all three edits, one at a time.
  await page.click('button[aria-label="Edit question 1"]');
  await page.locator('.question.editing').getByRole('button', { name: 'Delete question' }).click();
  await expect(page.locator('#questions > li')).toHaveCount(1);
  await expect(page.locator('#undoEdit')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await page.click('#undoEdit');
  }
  await expect(page.locator('#undoEdit')).toBeHidden();
  expect(await json()).toEqual(QUIZ);
  await expect(first).toContainText('What does this print?');

  // Escape closes an editor without saving.
  await page.click('button[aria-label="Edit question 1"]');
  await page.locator('.question.editing textarea').first().fill('Changed my mind');
  await page.keyboard.press('Escape');
  await expect(page.locator('.question.editing')).toHaveCount(0);
  expect(await json()).toEqual(QUIZ);
  await page.close();
});

test('an image stays with its question when the question is edited', async () => {

  const page = await openApp();
  await page.setViewportSize({ width: 1280, height: 900 });
  await paste(page, JSON.stringify(QUIZ));
  await show(page, 'Preview'); // The same quiz as before: it does not come on top by itself.
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#questions > li').nth(1).getByRole('button', { name: 'Add image' }).click();
  await page.locator('#questions > li').nth(1).getByRole('button', { name: 'Upload a picture' }).click();
  await (await chooser).setFiles({ name: 'loop.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('#questions > li').nth(1).locator('.image')).toHaveCount(1);

  await page.click('button[aria-label="Edit question 2"]');
  await page.getByLabel('Question 2 text', { exact: true }).fill('Which keyword starts a for loop?');
  await page.locator('.question.editing').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#questions > li').nth(1).locator('.image')).toHaveCount(1);
  await expect(page.locator('#orphans')).toBeHidden();

  // Undo puts the text back, and the image with it.
  await page.click('#undoEdit');
  await expect(page.locator('#questions > li').nth(1)).toContainText('Which keyword starts a loop');
  await expect(page.locator('#questions > li').nth(1).locator('.image')).toHaveCount(1);
  await page.locator('#questions > li').nth(1).getByRole('button', { name: 'Remove' }).click();
  await paste(page, '');
  await page.close();
});


test('equations and tables: drawn in the preview, written for Canvas, and inserted from the editor', async () => {
  const page = await openApp();
  const math = {
    title: 'Algebra',
    description: 'Linear equations',
    questions: [
      {
        question: 'Solve the system:\n$$\\begin{cases}\nx + y = 5 \\\\\n2x - y = 1\n\\end{cases}$$\nWhat is \\(x\\)?',
        options: [['\\(x = 2\\)', '*', 'Add the two lines: \\(3x = 6\\).'], ['\\(x = 3\\)', '', 'Check the second line.']],
      },
      {
        question: 'Which rule fits the table?\n| x | f(x) |\n|:-:|--:|\n| 1 | 3 |\n| 2 | 5 |',
        options: [['\\(f(x) = 2x + 1\\)', '*', ''], ['\\(f(x) = x + 2\\)', '', '']],
      },
    ],
  };
  await paste(page, JSON.stringify(math, null, 2));
  await show(page, 'Preview');
  const questions = page.locator('#questions > li');
  await expect(questions).toHaveCount(2);
  // Drawn with KaTeX: the system on its own line, inline math in the answers.
  await expect(questions.nth(0).locator('.canvas-html .math.display .katex-display')).toHaveCount(1);
  await expect(questions.nth(0).locator('.answer .katex')).toHaveCount(3); // Two answers and a feedback.
  // No LaTeX left as text (outside what KaTeX drew, which keeps it for screen readers).
  const leftover = await questions.nth(0).locator('.canvas-html').first().evaluate(box => {
    const copy = box.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.katex').forEach(k => k.remove());
    return copy.textContent;
  });
  expect(leftover).toBe('Solve the system:What is ?');
  // The table, with its columns lined up as asked.
  const table = questions.nth(1).locator('.canvas-html table').first();
  await expect(table.locator('th')).toHaveText(['x', 'f(x)']);
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.locator('td').nth(1)).toHaveAttribute('style', /text-align:right/);

  // The export: LaTeX that Canvas's MathJax draws, or Canvas equation images.
  await show(page, 'Build');
  await expect(page.locator('#equationsField')).toBeVisible();
  const assessment = async () => {
    const downloading = page.waitForEvent('download');
    await page.click('#download');
    const zip = await JSZip.loadAsync(readFileSync((await (await downloading).path())!));
    return zip.file('assessment.xml')!.async('string');
  };
  const latex = await assessment();
  expect(latex).toContain('$$\\begin{cases}\nx + y = 5 \\\\\n2x - y = 1\n\\end{cases}$$');
  expect(latex).toContain('\\(x = 2\\)');
  expect(latex).toMatch(/<table style="[^"]*"><thead>/);
  await page.selectOption('#equations', 'image');
  const pictures = await assessment();
  expect(pictures).toContain('<img class="equation_image" title="x = 2" src="/equation_images/x%2520%253D%25202?scale=1"');
  expect(pictures).not.toContain('\\(x = 2\\)');
  await page.selectOption('#equations', 'latex');

  // Editing: Insert puts an equation where the cursor was, and the question shows how it will look.
  await show(page, 'Preview');
  await page.getByRole('button', { name: 'Edit question 2' }).click();
  const text = page.getByLabel('Question 2 text');
  await text.evaluate(area => (area as HTMLTextAreaElement).setSelectionRange(0, 0));
  await page.getByLabel('Insert an equation or a table').selectOption({ label: 'With conditions' });
  await expect(text).toHaveValue(/^\$\$f\(x\) = \\begin\{cases\}[\s\S]*\\end\{cases\}\$\$\nWhich rule/);
  await expect(page.locator('.edit-look .katex-display')).toHaveCount(1);
  await expect(page.locator('.edit-look table')).toHaveCount(1);
  // Into an answer, the last field typed in.
  const answer = page.getByRole('textbox', { name: 'Answer B', exact: true });
  await answer.click();
  await answer.press('End');
  await page.getByLabel('Insert an equation or a table').selectOption({ label: 'Inline equation' });
  await expect(answer).toHaveValue('\\(f(x) = x + 2\\)\\( x^2 + 1 \\)');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.close();
});

test('a custom difficulty mix and open-ended questions (how many, short or essay), in the document and the form', async () => {
  const page = await openApp();
  await page.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await page.reload();
  await expect(page.locator('body[data-ready="true"]')).toBeVisible();
  await show(page, 'Build');
  await page.locator('.write-mode button[data-mode="doc"]').click();
  const doc = page.locator('#docView');
  const prompt = page.locator('#promptText');
  await page.locator('.more', { hasText: 'See and edit the prompt' }).locator('> summary').click();
  await expect(prompt).toContainText('Number of questions: 10');

  // Custom starts from the mix as it was; a band typed in sets the question count to their sum.
  await doc.getByRole('button', { name: /^Difficulty:/ }).click();
  await page.getByRole('option', { name: /custom/ }).click();
  const challenging = doc.getByRole('textbox', { name: 'How many challenging questions' });
  await expect(doc.getByRole('textbox', { name: 'How many recall questions' })).toHaveText('3');
  await expect(challenging).toHaveText('2');
  await challenging.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('6');
  await expect(doc.getByRole('textbox', { name: 'How many questions' })).toHaveText('14');
  await expect(prompt).toContainText('Number of questions: 14');
  await expect(prompt).toContainText('- 6 challenging questions');
  // A new question count rescales the mix, and it still adds up.
  const count = doc.getByRole('textbox', { name: 'How many questions' });
  await count.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('28');
  await expect(challenging).toHaveText('12');
  await expect(prompt).toContainText('- 6 recall questions');

  // Open-ended: the Questions line says how many, and a choice of short answers or essays appears.
  await expect(doc.getByRole('textbox', { name: 'How many open-ended questions' })).toHaveCount(0);
  await page.locator('[data-slot="add-kind"]').click();
  await page.locator('.slot-menu').getByRole('option', { name: /open-ended/ }).click();
  const open = doc.getByRole('textbox', { name: 'How many open-ended questions' });
  await expect(open).toHaveText('2');
  await open.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('4');
  await expect(prompt).toContainText('Number of questions: 28 (4 open-ended, 24 multiple choice)');
  await doc.getByRole('button', { name: /^Open-ended answers:/ }).click();
  await page.getByRole('option', { name: /essays/ }).click();
  await expect(prompt).toContainText('Open-ended questions (exactly 4): ask for an essay');

  // The form shows the same, and edits it the same way.
  await page.locator('.write-mode button[data-mode="form"]').click();
  await expect(page.locator('input[name="difficulty"][value="custom"]')).toBeChecked();
  await expect(page.locator('#customMix')).toBeVisible();
  await expect(page.locator('#difficultySplit')).toBeHidden();
  await expect(page.locator('#mixChallenging')).toHaveValue('12');
  await page.locator('#mixRecall').fill('0');
  await expect(page.locator('#numQuestions')).toHaveValue('22');
  await expect(prompt).toContainText('- 0 recall questions');
  await expect(page.locator('#numOpen')).toHaveValue('4');
  await expect(page.locator('input[name="openLength"][value="essay"]')).toBeChecked();
  await page.locator('#openLengthField label', { hasText: 'Short answers' }).click();
  await expect(prompt).toContainText('ask for a short written answer');
  // Without open-ended, its fields go, and the prompt is a multiple-choice quiz again.
  await page.locator('#kindChips label', { hasText: 'Open-ended' }).click();
  await expect(page.locator('#numOpenField')).toBeHidden();
  await expect(page.locator('#openLengthField')).toBeHidden();
  await expect(prompt).toContainText('Write a multiple-choice quiz');
  await page.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await page.close();
});

test('a question plan: made from the settings, edited row by row, the source of the prompt while on, and in every example', async () => {
  const page = await openApp();
  await page.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await page.reload();
  await expect(page.locator('body[data-ready="true"]')).toBeVisible();
  await show(page, 'Build');
  await page.locator('.write-mode button[data-mode="doc"]').click();
  const doc = page.locator('#docView');
  const prompt = page.locator('#promptText');
  await page.locator('.more', { hasText: 'See and edit the prompt' }).locator('> summary').click();
  await expect(doc.getByRole('button', { name: /^Question plan:/ })).toHaveText('the AI mixes them');

  // Turned on, it opens filled in from the settings: 10 questions, recall first.
  await doc.getByRole('button', { name: /^Question plan:/ }).click();
  await page.getByRole('option', { name: /my own/ }).click();
  const dialog = page.locator('dialog.plan-dialog');
  await expect(dialog).toBeVisible();
  const rows = dialog.locator('.plan-row');
  await expect(rows).toHaveCount(10);
  await expect(dialog.locator('.try-title .fine')).toHaveText('10 questions · 3 recall · 5 conceptual · 2 challenging');
  // Each question reads as a sentence; its colored words open menus, its dots take a note.
  await expect(rows.first().locator('.plan-line')).toHaveText('Recall question: concepts, with 4 options. Tests .');
  await expect(rows.nth(9).locator('.plan-line')).toContainText('Challenging question:');
  await expect(dialog.getByRole('textbox', { name: 'Question 10: what it should test' })).toBeEmpty();

  // Each row is edited in place; the summary and the prompt follow.
  await dialog.getByRole('button', { name: /^Question 10: answered/ }).click();
  await dialog.getByRole('option', { name: /as an essay/ }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Question 10: answered/ })).toBeFocused();
  await dialog.getByRole('button', { name: /^Question 10: kind/ }).click();
  // Escape closes the menu, not the plan.
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('listbox')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /^Question 10: kind/ }).click();
  await dialog.getByRole('option', { name: /compare and contrast/ }).click();
  await dialog.getByRole('textbox', { name: 'Question 10: what it should test' }).fill('recursion vs a loop');
  await expect(rows.nth(9).locator('.plan-line')).toHaveText('Challenging question: compare and contrast, as an essay. Tests recursion vs a loop.');
  await expect(dialog.locator('.try-title .fine')).toHaveText('10 questions · 3 recall · 5 conceptual · 2 challenging · 1 open-ended');
  await expect(prompt).toContainText('10. challenging, compare and contrast, essay: recursion vs a loop');
  // Moved up, removed, added: the rows renumber.
  // One ⋯ per row moves, copies or removes it; the rows renumber.
  const more = (n: number) => dialog.getByRole('button', { name: `Question ${n}: move, copy or remove` });
  await more(10).click();
  await expect(dialog.getByRole('option')).toHaveText(['Move up', 'Copy belowThe same kind, difficulty and format', 'Remove']);
  await dialog.getByRole('option', { name: 'Move up' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Question 9: what it should test' })).toHaveText('recursion vs a loop');
  await expect(more(9)).toBeFocused();
  await more(1).click();
  await dialog.getByRole('option', { name: 'Remove' }).click();
  await expect(rows).toHaveCount(9);
  await more(8).click();
  await dialog.getByRole('option', { name: /Copy below/ }).click();
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(8).locator('.plan-line')).toHaveText('Challenging question: compare and contrast, as an essay. Tests .');
  await expect(dialog.getByRole('textbox', { name: 'Question 9: what it should test' })).toBeFocused();
  await more(9).click();
  await dialog.getByRole('option', { name: 'Remove' }).click();
  await expect(rows).toHaveCount(9);
  await dialog.getByRole('button', { name: '+ Add a question' }).click();
  await expect(rows).toHaveCount(10);
  await expect(dialog.getByRole('textbox', { name: 'Question 10: what it should test' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);

  // While on, the plan sets the count, difficulty and kinds: those lines step aside for its summary.
  await expect(doc.getByRole('button', { name: /^Question plan:/ })).toHaveText('my own, question by question');
  await expect(doc.locator('[data-slot="edit-plan"]')).toBeFocused();
  await expect(doc).toContainText('10 questions · 2 recall · 5 conceptual · 3 challenging · 1 open-ended');
  await expect(doc.getByRole('textbox', { name: 'How many questions' })).toHaveCount(0);
  await expect(doc.locator('[data-slot="add-kind"]')).toHaveCount(0);
  await expect(prompt).toContainText('Number of questions: 10 (1 open-ended, 9 multiple choice)');
  await expect(prompt).toContainText('Plan, in this order:');
  await expect(prompt).not.toContainText('Difficulty:');

  // The form says the same; the AI mixing them brings the settings back, and the plan is kept for later.
  await page.locator('.write-mode button[data-mode="form"]').click();
  await expect(page.locator('input[name="planOn"][value="mine"]')).toBeChecked();
  await expect(page.locator('#planSummary')).toContainText('10 questions · 2 recall');
  await expect(page.locator('#numQuestionsField')).toBeHidden();
  await expect(page.locator('#difficultyField')).toBeHidden();
  await expect(page.locator('#kindsFromPlan')).toBeVisible();
  await page.locator('label', { hasText: 'The AI mixes them' }).click();
  await expect(page.locator('#numQuestionsField')).toBeVisible();
  await expect(page.locator('#kindChips')).toBeVisible();
  await expect(prompt).toContainText('Difficulty:');
  await expect(prompt).not.toContainText('Plan, in this order:');
  await page.locator('label', { hasText: 'My own plan' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Question 8: what it should test' })).toHaveText('recursion vs a loop');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#editPlan')).toBeFocused();

  // Every example comes with its own plan.
  const physics = await page.locator('#preset option', { hasText: 'Physics' }).getAttribute('value');
  await page.selectOption('#preset', physics!);
  await expect(page.locator('#planSummary')).toContainText('10 questions · 3 recall · 5 conceptual · 2 challenging');
  await expect(prompt).toContainText('1. recall, concepts: the first law');
  await expect(prompt).toContainText('10. challenging, apply to a scenario: a lift speeding up');
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    localStorage.setItem('qtiq:write-view', 'form');
    await chrome.storage.local.remove('qtiq:draft');
  });
  await page.close();
});

test('scoring: the same each, a total split evenly or weighted by difficulty; a question’s difficulty and points changed in Preview', async () => {
  const page = await openApp();
  const mc = (question: string, level: string) => ({ question, level, options: [['Yes', '*', 'Right'], ['No', '', 'Wrong']] });
  await paste(page, JSON.stringify({
    title: 'Forces',
    description: '',
    questions: [mc('What is inertia?', 'recall'), mc('A book at rest?', 'conceptual'), mc('A lift speeding up?', 'challenging'), { question: 'Explain the third law.', level: 'recall', answer: 'Pairs of forces.' }],
  }));
  await show(page, 'Build');
  const note = page.locator('#exportNote');
  // The same points each, by default.
  await expect(page.locator('#scoring')).toHaveValue('each');
  await expect(page.locator('#totalPoints')).toBeHidden();
  await expect(note).toContainText('4 questions · 4 points');
  // Preview says what the quiz is worth, too.
  await expect(page.locator('#previewCount')).toHaveText('4 questions · 4 points');
  // A total, split evenly.
  await page.selectOption('#scoring', 'even');
  await expect(page.locator('#pointsPerQuestion')).toBeHidden();
  await expect(page.locator('#totalPoints')).toHaveValue('100');
  await expect(note).toContainText('4 questions · 100 points, split evenly');
  // A total, weighted: recall 1, conceptual 2, challenging 3, and the written recall one counts twice (2): of 8.
  await page.selectOption('#scoring', 'weighted');
  await expect(page.locator('#scoringNote')).toContainText('recall 1, conceptual 2, challenging 3');
  await page.fill('#totalPoints', '40');
  await page.locator('#totalPoints').press('Tab');
  await expect(note).toContainText('40 points, weighted by difficulty');

  await show(page, 'Preview');
  const tags = page.locator('#questions .points-tag');
  await expect(page.locator('#questions .level-tag')).toHaveText(['recall', 'conceptual', 'challenging', 'recall']);
  await expect(tags).toHaveText(['5 pts', '10 pts', '15 pts', '10 pts']);
  await expect(page.locator('#previewCount')).toHaveText('4 questions · 40 points');

  // A question's difficulty, from its menu: the points follow (weights 3, 2, 3, 2 of 10).
  await page.getByRole('button', { name: 'Question 1 difficulty: recall' }).click();
  await page.getByRole('option', { name: /^challenging/ }).click();
  await expect(page.getByRole('button', { name: 'Question 1 difficulty: challenging' })).toBeFocused();
  await expect(tags).toHaveText(['12 pts', '8 pts', '12 pts', '8 pts']);

  // Points set by hand stay; the others share the rest (24 over 3, 3, 2).
  await page.getByRole('button', { name: /^Question 2: 8 points\. Change/ }).click();
  const box = page.getByRole('spinbutton', { name: /^Question 2: points/ });
  await expect(box).toHaveAttribute('placeholder', '8');
  await box.fill('16');
  await box.press('Enter');
  await expect(page.locator('#toast')).toContainText('Question 2 is worth 16 points. The others share the rest.');
  await expect(tags).toHaveText(['9 pts', '16 pts', '9 pts', '6 pts']);
  await expect(page.locator('#previewCount')).toHaveText('4 questions · 40 points');
  await expect(tags.nth(1)).toHaveClass(/pinned/);
  await expect(tags.nth(1)).toBeFocused();
  expect(await page.locator('#json').inputValue()).toContain('"points": 16');
  // Escape leaves it as it was.
  await tags.nth(1).click();
  await box.fill('3');
  await box.press('Escape');
  await expect(tags.nth(1)).toHaveText('16 pts');

  // The zip: each question its own points, the quiz their total.
  await show(page, 'Build');
  await expect(note).toContainText('40 points, weighted by difficulty, 1 set by hand');
  const downloading = page.waitForEvent('download');
  await page.click('#download');
  const zip = await JSZip.loadAsync(readFileSync((await (await downloading).path())!));
  const assessment = await zip.file('assessment.xml')!.async('string');
  const meta = await zip.file('assessment/assessment_meta.xml')!.async('string');
  expect([...assessment.matchAll(/<fieldlabel>points_possible<\/fieldlabel>\s*<fieldentry>([^<]+)<\/fieldentry>/g)].map(m => m[1])).toEqual(['9', '16', '9', '6']);
  expect(meta).toContain('<points_possible>40.0</points_possible>');

  // Emptied, a question follows the scoring again.
  await show(page, 'Preview');
  await tags.nth(1).click();
  await box.fill('');
  await box.press('Enter');
  await expect(page.locator('#toast')).toContainText('Question 2 follows the scoring again.');
  await expect(tags).toHaveText(['12 pts', '8 pts', '12 pts', '8 pts']);
  // Undo edit brings back the points set by hand.
  await page.click('#undoEdit');
  await expect(tags.nth(1)).toHaveText('16 pts');

  // Back to the same points each, for the tests that follow.
  await show(page, 'Build');
  await page.selectOption('#scoring', 'each');
  await expect(page.locator('#pointsPerQuestion')).toBeVisible();
  await page.close();
});

test('kinds of questions come in groups, a picture kind turns images on, and the guides fold under the prompt', async () => {
  const page = await openApp();
  await page.evaluate(() => chrome.storage.local.remove('qtiq:draft'));
  await page.reload();
  await expect(page.locator('body[data-ready="true"]')).toBeVisible();
  await page.locator('.write-mode button[data-mode="doc"]').click();
  await page.locator('[data-slot="add-kind"]').click();
  const menu = page.locator('.slot-menu');
  await expect(menu.locator('.slot-group')).toHaveText(['Ideas and words', 'Numbers and data', 'Pictures', 'Code', 'Interactive']);
  await menu.getByRole('option', { name: /label a diagram/ }).click();
  await expect(page.locator('[data-slot="images"]')).toHaveText('diagrams where they help');
  const prompt = page.locator('#promptText');
  const guides = page.locator('#guidesText');
  await page.locator('.more', { hasText: 'See and edit the prompt' }).locator('> summary').click();
  await expect(prompt).toContainText('Diagram questions: show a diagram with parts marked');
  await expect(prompt).not.toContainText('Guides (follow');
  await expect(guides).toBeHidden();
  await page.locator('#guidesFold > summary').click();
  await expect(guides).toContainText('- Math: write all math as LaTeX');
  await expect(guides).toContainText('<!-- question N -->');
  // The guides can be rewritten too, and put back.
  await guides.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Keep diagrams simple.');
  await expect(page.locator('#promptEdited')).toBeVisible();
  await page.locator('#promptReset').click();
  await expect(guides).not.toContainText('Keep diagrams simple.');
  // The form shows the same kinds, grouped.
  await page.locator('.write-mode button[data-mode="form"]').click();
  await expect(page.locator('.kind-group-name')).toHaveText(['Ideas and words', 'Numbers and data', 'Pictures', 'Code', 'Interactive']);
  await expect(page.locator('input[name="kind"][value="label-diagram"]')).toBeChecked();
  await expect(page.locator('input[name="images"][value="diagrams"]')).toBeChecked();
  await page.close();
});

test('open-ended questions: a written answer with a model answer, in the preview, the editor and Try it', async () => {
  const page = await openApp();
  await page.evaluate(() => {
    localStorage.setItem('qtiq:try', JSON.stringify({ choices: { time: 'none', layout: 'one', oneWrong: 'hint', allWrong: 'feedback' }, skipAsk: true }));
  });
  await paste(page, JSON.stringify({ title: 'Mixed', description: 'd', questions: [
    { question: 'Which is a mammal?', options: [['Whale', '*', 'Yes.'], ['Shark', '', 'A fish.']] },
    { question: 'Explain why whales are mammals.', answer: 'They breathe air, are warm-blooded and nurse their young.' },
  ] }));
  const open = page.locator('#questions > li').nth(1);
  await expect(open.locator('.open-tag')).toHaveText('Written answer');
  await expect(open.locator('.open-answer')).toContainText('They breathe air');
  await expect(open.locator('.answers')).toHaveCount(0);

  // The editor: a model answer in place of the answers.
  await page.getByRole('button', { name: 'Edit question 2' }).click();
  const model = page.getByLabel('Model answer for question 2');
  await expect(model).toHaveValue('They breathe air, are warm-blooded and nurse their young.');
  await expect(page.locator('.edit-options')).toHaveCount(0);
  await model.fill('Air, warm blood, milk.');
  await page.locator('#questions .editing').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#questions > li').nth(1).locator('.open-answer')).toContainText('Air, warm blood, milk.');
  expect(JSON.parse(await page.locator('#json').inputValue()).questions[1]).toEqual({ question: 'Explain why whales are mammals.', answer: 'Air, warm blood, milk.' });

  // Try it: a box to write in; the model answer once shown; the score counts the other question only.
  await page.click('#tryQuiz');
  const dialog = page.locator('dialog.try');
  await dialog.locator('.try-option', { hasText: 'Whale' }).click();
  await dialog.locator('.try-foot .main').click();
  await dialog.getByLabel('Your answer to question 2').fill('They breathe air.');
  await dialog.getByRole('button', { name: 'Show the model answer' }).click();
  await expect(dialog.locator('.try-feedback')).toContainText('Air, warm blood, milk.');
  await dialog.locator('.try-foot .main').click();
  await expect(dialog.locator('.try-score strong')).toHaveText('1 of 1');
  await expect(dialog.locator('.try-score')).toContainText('1 written, graded by hand');
  await expect(dialog.locator('.try-review li.written')).toContainText('They breathe air.');
  await page.close();
});
