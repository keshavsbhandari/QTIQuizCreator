// The extension on Canvas: a Classic Quizzes page, as Canvas draws one, served at an instructure.com
// address so the extension's content scripts run on it. Canvas's editor (TinyMCE) is stood in for by a
// small fake with the same calls the bridge makes.
import { chromium, expect, test, type BrowserContext, type Frame, type Page } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTERACTIVE_TEMPLATES, widgetFallbackHtml } from '../src/lib/widgets/spec';
import { studentNoticeHtml } from '../src/lib/widgets/notice';
import { isCanvasPage, shouldRunHere } from '../src/lib/canvas/hosts';
import type { Quiz } from '../src/lib/types';

const EXT = join(dirname(fileURLToPath(import.meta.url)), '..', '.output', 'chrome-mv3');
const URL_TAKE = 'https://school.instructure.com/courses/1/quizzes/2/take';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A question as Canvas draws it on the take page (read from a real Classic Quiz): its name, points and flag,
// hidden, disabled copies of its text, then the text, then the answers.
const question = (id: number, kind: string, html: string, answers: string) => `
<div class="quiz_sortable question_holder" id="question_${id}_holder">
  <div class="display_question question ${kind}" id="question_${id}">
    <a class="flag_question" role="checkbox" tabindex="0" aria-checked="false"><span class="screenreader-only">Flag question: Question ${id}</span></a>
    <div class="header"><span class="name question_name" role="heading" aria-level="2">Question ${id}</span>
      <span class="question_points_holder"><span class="points question_points">1</span> pts</span></div>
    <div class="text">
      <div class="original_question_text" style="display: none;">
        <textarea disabled="" style="display: none;" name="text_after_answers" class="textarea_text_after_answers"></textarea>
        <textarea disabled="" style="display: none;" name="question_text" class="textarea_question_text">${esc(html)}</textarea>
      </div>
      <div id="question_${id}_question_text" class="question_text user_content enhanced">${html}</div>
      <div class="answers">${answers}</div>
      <div class="after_answers"></div>
    </div>
  </div>
</div>`;

// An essay's answer box: Canvas sends only an empty mount with the saved answer on it; React then draws
// its editor (TinyMCE 5) and the textarea inside (see the script in takePage).
// A multiple-choice answer, as Canvas draws each choice.
const choice = (id: number, value: string, label: string) => `<div class="answer"><label class="answer_row user_content enhanced">
  <span class="answer_input"><input type="radio" class="question_input" name="question_${id}" value="${value}" id="question_${id}_answer_${value}"></span>
  <div class="answer_label" id="question_${id}_answer_${value}_label">${label}</div></label></div>`;
const choices = (id: number, ...labels: string[]) =>
  `<fieldset><legend class="screenreader-only">Group of answer choices</legend>${labels.map((l, i) => choice(id, String(i), l)).join('')}</fieldset>`;

const essay = (id: number, saved = '') => `<div class="form-control textarea-question-holder">
  <div class="question_input_mount" data-textarea-name="question_${id}" data-default-content="${esc(saved)}"></div></div>`;

// Code blocks as the exporter writes them, colours inline: one in a dark theme, one in a bright theme with
// line numbers (a table of numbers and code in a box).
const DARK_CODE = '<pre style="font-family:Consolas,monospace;margin:0 0 12px;padding:12px 14px;background:#1e1e2e;color:#cdd6f4;border-radius:8px;">print("dark")\nprint(1)</pre>';
const BRIGHT_CODE = '<div style="background:#ffffff;color:#24292f;border-radius:8px;overflow-x:auto;margin:0;">' +
  '<table style="border-collapse:collapse;border:none;margin:0;width:100%;background:transparent;"><tbody><tr>' +
  '<td style="padding:0;border:none;width:1%;"><pre style="margin:0;padding:12px 10px 12px 14px;background:transparent;color:#8c959f;">1\n2</pre></td>' +
  '<td style="padding:0;border:none;"><pre style="margin:0;padding:12px 14px;background:transparent;color:#24292f;">a = "bright"\nprint(a)</pre></td>' +
  '</tr></tbody></table></div>';

function takePage(saved = '<p>Saved earlier</p>', preview = false): string {
  const explorer = question(1, 'multiple_choice_question',
    `<p>Use the launcher. Which angle gives the longest range?</p>${widgetFallbackHtml(INTERACTIVE_TEMPLATES.explorer)}`,
    choices(1, '30°', '45°'));
  const code = question(2, 'essay_question',
    `<p>Run the code. What does it print, and why?</p>${DARK_CODE}${BRIGHT_CODE}${widgetFallbackHtml(INTERACTIVE_TEMPLATES.code)}`, essay(2, saved));
  // Canvas took the wrapper's class and box off here: only our lines are left among the question's.
  const page = question(3, 'essay_question',
    `<p>Play with the mixer.</p>${widgetFallbackHtml(INTERACTIVE_TEMPLATES.html).replace(/<div class="qqc-widget"[^>]*>/, '').replace(/<\/div>$/, '')}`, essay(3));
  // Text between questions: Canvas names it "Spacer" and hides its header.
  const spacer = `<div class="quiz_sortable question_holder" id="question_9_holder"><div class="display_question question text_only_question" id="question_9">
<div class="header" style="display: none;"><span class="name question_name">Spacer</span></div>
<div class="text"><div class="question_text user_content enhanced"><p>Part B</p></div><div class="answers"></div></div></div></div>`;
  const math = question(4, 'multiple_choice_question', '<p>What is \\(x^2\\) at x = 3?</p><pre>line one\nline two</pre>', choices(4, '6', '9'));
  const quiz: Quiz = { title: 'Launch', description: '', questions: [{ question: 'Q', options: [], answer: '', interactive: INTERACTIVE_TEMPLATES.explorer }] };
  const notice = studentNoticeHtml(quiz);
  // The quiz's description, as Canvas shows it above the questions (Canvas keeps the box and its styles);
  // the second time with the box taken off, in case a Canvas cleans it more strictly.
  const instructions = `<header class="quiz-header"><div id="quiz-instructions" class="user_content enhanced">${notice}<p>Week 4 check.</p></div></header>
<div id="stripped-instructions" class="user_content"><p>Read this first.</p>${notice.replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '')}<p>Good luck.</p></div>`;
  // Canvas's own rules for text read aloud only, and for the flag (an icon, 20px, left of the question).
  return `<!doctype html><html><head><title>Quiz</title><style>.screenreader-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.display_question { position: relative; } .flag_question { position: absolute; left: -30px; top: 0; display: block; width: 20px; height: 20px; }</style></head><body class="ic-app">
<div id="application" class="ic-app"><header id="header" class="ic-app-header" style="position: fixed; left: 0; top: 0; bottom: 0; width: 84px;"></header>
<div id="wrapper" class="ic-Layout-wrapper" style="margin-left: 84px; max-width: 1366px;"><div class="ic-app-nav-toggle-and-crumbs no-print"><button type="button" id="courseMenuToggle">☰</button><nav aria-label="breadcrumbs"><a href="/courses/1">Course</a> › <a href="/courses/1/quizzes">Quizzes</a></nav></div><div id="not_right_side" style="display: flex;"><div id="content" class="ic-Layout-contentMain" style="flex: 1; padding: 24px 48px;">${instructions}
<form id="submit_quiz_form" class="all_questions"><div id="questions" class="assessing">${explorer}${code}${page}${spacer}${math}</div>
<div class="form-actions"><span id="last_saved_indicator"></span><button type="button" id="submit_quiz_button" class="btn submit_button quiz_submit">Submit Quiz</button></div></form></div>
${sideCard([1, 2, 3, 4, 9], preview)}</div></div></div>
<script>
  // Canvas marks a question answered when its answer box changes.
  document.addEventListener('change', e => e.target.closest?.('.question')?.classList.add('answered'));
  // and flagged (class "marked") when its flag is pressed.
  document.addEventListener('click', e => {
    const flag = e.target.closest?.('.flag_question');
    if (!flag) return;
    const on = flag.closest('.question').classList.toggle('marked');
    flag.setAttribute('aria-checked', String(on));
  });
  // React draws Canvas's editor into each mount a moment after the page loads, and TinyMCE is ready a
  // moment after that: until then tinymce.get() finds nothing and the textarea is empty.
  window.tinyContent = {};
  window.changes = 0;
  window.tinyReady = false;
  setTimeout(() => {
    document.querySelectorAll('.question_input_mount').forEach((mount, n) => {
      mount.innerHTML = '<style>.rce-wrapper textarea { width: 100%; }</style><div class="canvas-rce__skins--root rce-wrapper"><div>' +
        '<div class="tox tox-tinymce">[Canvas editor]</div>' +
        '<textarea class="question_input" name="' + mount.dataset.textareaName + '" id="question_input_' + n + '" data-rich_text="true" style="display: none;"></textarea></div></div>';
    });
    setTimeout(() => { window.tinyReady = true; }, 300);
  }, 200);
  // Canvas's editor, as far as the bridge uses it.
  window.tinymce = { majorVersion: '5', get(id) {
    const textarea = document.getElementById(id);
    if (!window.tinyReady || !textarea) return null;
    return {
      getContent: () => window.tinyContent[id] ?? textarea.closest('.question_input_mount').dataset.defaultContent,
      setContent: html => { window.tinyContent[id] = html; },
      save() { textarea.value = window.tinyContent[id]; },
      fire(name) { if (name === 'change') window.changes++; },
    };
  } };
</script></body></html>`;
}

// Canvas's side card on the take page: its list of the questions, and its clock, counting each second.
const sideCard = (ids: number[], preview = false) => `<div id="right-side-wrapper" style="width: 280px;"><aside id="right-side"><div>
${preview ? '<a id="preview_mode_link" href="/courses/1/quizzes/2/edit" class="btn button-sidebar-wide">Keep Editing This Quiz</a><br>' : ''}<h3>Questions</h3>
<ul id="question_list">${ids.map(id => `<li id="list_question_${id}" class="list_question"><a class="jump_to_question_link" href="#question_${id}">Question ${id}</a></li>`).join('')}</ul>
<div id="quiz-time-elapsed"><span class="time_header">Time Elapsed:</span><div class="time_running">1 Hour, 4 Minutes, 9 Seconds</div></div></div></aside></div>
<script>{ let s = 3849; setInterval(() => { s++; const t = document.querySelector('.time_running'); if (t) t.textContent = Math.floor(s / 3600) + ' Hour, ' + Math.floor(s % 3600 / 60) + ' Minutes, ' + s % 60 + ' Seconds'; }, 1000); }</script>`;

// A quiz that shows one question at a time (read from Canvas's source, take_quiz.html.erb and its partials):
// one card on the page, Previous and Next under it, and Canvas's list of every question beside it, with
// links to their pages; with "Lock questions after answering", no links and no flag.
const URL_ONE = 'https://school.instructure.com/courses/1/quizzes/3/take/questions/';
function onePage(current: number, locked = false): string {
  const ids = [11, 12, 13];
  const marks: Record<number, string> = { 11: ' answered', 13: ' marked' };
  const items = ids.map((id, i) => {
    const classes = `list_question${marks[id] ?? ''}${id <= current ? ' seen' : ''}${id === current ? ' current_question' : ''}`;
    const inner = `<i class="placeholder icon-question"><span class="screenreader-only icon-text">Haven't Answered Yet</span></i>Question ${i + 1}
      <span class="screenreader-only marked-status"></span>`;
    return `<li id="list_question_${id}" class="${classes}">${locked ? `<span>${inner}</span>` : `<a href="${URL_ONE}${id}" class="no-warning">${inner}</a>`}</li>`;
  }).join('');
  let card = question(current, 'matching_question', `<p>Match each word to its meaning. (Question ${current - 10})</p>`,
    `<fieldset><div class="answer"><div class="pull-left" style="width: 40%; margin-top: 10px;"><label for="m1">mean</label></div>
<div class="pull-left" style="width: 40%; margin-top: 10px;"><select id="m1" class="question_input"><option value="">[ Choose ]</option><option>average</option></select></div><div class="clear"></div></div></fieldset>`)
    .replace(`>Question ${current}<`, `>Question ${current - 10}<`);
  if (locked) card = card.replace(/<a class="flag_question"[\s\S]*?<\/a>/, '');
  const prev = current > 11 && !locked
    ? `<button type="button" class="Button submit_button previous-question" aria-label="Previous Question">Previous</button>` : '';
  const next = current < 13
    ? `<input type="hidden" name="last_question_id" value="${current}"><button type="button" class="Button submit_button  next-question btn-secondary" aria-label="Next Question">Next</button>` : '';
  return `<!doctype html><html><head><title>Quiz</title><style>.screenreader-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.display_question { position: relative; } .flag_question { position: absolute; left: -30px; top: 0; display: block; width: 20px; height: 20px; }
#not_right_side { display: flex; } #content { flex: 1; } #right-side-wrapper { width: 260px; }</style></head><body class="ic-app">
<div id="application" class="ic-app"><header id="header" class="ic-app-header" style="position: fixed; left: 0; top: 0; bottom: 0; width: 84px;"></header>
<div id="wrapper" class="ic-Layout-wrapper" style="margin-left: 84px; max-width: 1366px;"><div id="not_right_side"><div id="content" class="ic-Layout-contentMain" style="padding: 24px 48px;">
<header class="quiz-header"><h1>Week 5</h1></header>
<form id="submit_quiz_form" class="one_question_at_a_time${locked ? ' cant_go_back' : ''}${current === 13 ? ' last_page' : ''}"><div id="questions" class="assessing">${card}
<div class="button-container clearfix">${prev}${next}</div></div>
<div class="form-actions"><span id="last_saved_indicator"></span><button type="button" id="submit_quiz_button" class="btn submit_button quiz_submit">Submit Quiz</button></div></form></div>
<div id="right-side-wrapper"><aside id="right-side"><div><h3>Questions</h3><ul id="question_list"${locked ? ' class="read_only"' : ''}>${items}</ul></div></aside></div></div></div></div>
<script>
  // Canvas's own script: a flag marks the question and its line in the list.
  document.addEventListener('click', e => {
    const flag = e.target.closest?.('.flag_question');
    if (!flag) return;
    const question = flag.closest('.question');
    const on = question.classList.toggle('marked');
    document.getElementById('list_' + question.id).classList.toggle('marked', on);
  });
</script></body></html>`;
}

let context: BrowserContext;
let extId: string;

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
  extId = worker.url().split('/')[2]!;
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

test('the notice also becomes a "ready" line on the quiz\'s own page, before Take the Quiz', async () => {
  const quiz: Quiz = { title: 'Launch', description: '', questions: [{ question: 'Q', options: [], answer: '' }] };
  // As a real Canvas shows the quiz's description there (a teacher sees teacher-version, a student student-version).
  const show = `<!doctype html><html><head><title>Quiz</title></head><body class="ic-app"><div id="content" class="ic-Layout-contentMain"><div id="quiz_show">
<header class="quiz-header"><h1 id="quiz_title">Launch</h1><div class="description user_content student-version enhanced">${studentNoticeHtml(quiz)}<p>Week 4 check.</p></div></header>
<a href="/courses/1/quizzes/2/take" class="btn btn-primary" id="take_quiz_link">Take the Quiz</a></div></div></body></html>`;
  await context.route('https://school.instructure.com/courses/1/quizzes/2', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: show }));
  const page = await context.newPage();
  await page.goto('https://school.instructure.com/courses/1/quizzes/2');
  const description = page.locator('.quiz-header .description');
  await expect(description.locator('.qqc-ready')).toContainText('QTIQuiz Creator is on');
  await expect(description.locator('.qqc-notice')).toBeHidden();
  await expect(description.getByText('Week 4 check.')).toBeVisible();
  // The look is for the page where the quiz is taken only.
  await expect(page.locator('.qqc-dock, .qqc-rail')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-qqc-look', /.*/);
  await page.close();
});

test('allowed on every .edu, it runs only on Canvas pages there, and leaves other school sites alone', async () => {
  const html = (body: string) => `<!doctype html><html><head><title>Page</title></head><body>${body}</body></html>`;
  const pages: Record<string, string> = {
    // As canvas.txstate.edu draws a page: #application with Canvas's layout, and its settings in ENV.
    'https://canvas.school.edu/courses/1/quizzes/2': html('<div id="application"><header class="ic-app-header"></header><div id="content" class="ic-Layout-contentMain">Quiz</div></div><script>ENV = {"ASSET_HOST":"https://example.cloudfront.net","DOMAIN_ROOT_ACCOUNT_ID":"30000000000410"};</script>'),
    // A Canvas page without the layout (such as a submission shown inside SpeedGrader): ENV is still there.
    'https://canvas.school.edu/courses/1/quizzes/2/history?headless=1': html('<div id="questions">Quiz</div><script>ENV = {"DOMAIN_ROOT_ACCOUNT_ID":"1","current_user_id":"2"};</script>'),
    // Other school sites: an id that happens to match, a script that sets its own ENV.
    'https://www.school.edu/admissions': html('<div id="application">Apply now</div><script>ENV = {"theme":"dark"};</script>'),
    'https://library.school.edu/': html('<main>Library</main>'),
  };
  for (const [url, body] of Object.entries(pages)) {
    await context.route(url, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body }));
  }
  const page = await context.newPage();
  const check = () => page.evaluate(`(() => { const isCanvasPage = ${isCanvasPage}; return (${shouldRunHere})(document); })()`);
  const seen: Record<string, unknown> = {};
  for (const url of Object.keys(pages)) {
    await page.goto(url);
    seen[url] = await check();
  }
  expect(seen).toEqual({
    'https://canvas.school.edu/courses/1/quizzes/2': true,
    'https://canvas.school.edu/courses/1/quizzes/2/history?headless=1': true,
    'https://www.school.edu/admissions': false,
    'https://library.school.edu/': false,
  });
  // On instructure.com it always runs: Canvas's own, and New Quizzes' frames.
  await page.goto(URL_TAKE);
  expect(await check()).toBe(true);
  await page.close();
});

test('turned on, it starts in tabs already open; a tab that has it already is left as it is', async () => {
  // Chrome's question cannot be answered here, so the worker runs the scripts as it does once allowed.
  const page = await open();
  const [worker] = context.serviceWorkers();
  const started = await worker!.evaluate(async url => {
    const tabs = await chrome.tabs.query({ url });
    for (const tab of tabs) {
      await chrome.scripting.executeScript({ target: { tabId: tab.id!, allFrames: true }, files: ['content-scripts/canvas-bridge.js'], world: 'MAIN' });
      await chrome.scripting.executeScript({ target: { tabId: tab.id!, allFrames: true }, files: ['content-scripts/canvas.js'] });
    }
    return tabs.length;
  }, URL_TAKE);
  expect(started).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  await expect(page.locator('nav.qqc-rail')).toHaveCount(1);
  await expect(page.locator('.qqc-dock')).toHaveCount(1);
  await page.close();
});

test('one click turns it on for every school Canvas on .edu: in the toolbar popup and the Canvas tab', async () => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.getByText('Taking a quiz on your school\'s Canvas?')).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Turn on for school Canvas (.edu)' })).toBeVisible();
  await expect(popup.locator('a.powered-by')).toHaveAttribute('href', 'https://decktly.app');
  await popup.close();
  const app = await context.newPage();
  await app.goto(`chrome-extension://${extId}/options.html`);
  await app.click('.view-tab[data-view="canvas"]');
  await expect(app.locator('#canvasEdu')).toHaveText('Turn on for every school Canvas on .edu');
  await expect(app.locator('#canvasEduState')).toHaveText('');
  await app.close();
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
  // Canvas's editor was not ready when the box appeared: the saved answer came from the mount.
  await expect(host.locator('.ProseMirror')).toContainText('Saved earlier');
  await expect(page.locator('#question_2 .question_input_mount')).toBeHidden();
  // One editor per answer, none for the hidden copies of the question, and outside React's mount.
  await expect(page.locator('.qqc-editor-host')).toHaveCount(2);
  await expect(page.locator('#question_2 .original_question_text .qqc-editor-host')).toHaveCount(0);
  await expect(page.locator('.question_input_mount .qqc-editor-host')).toHaveCount(0);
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
  // Pressed, the equation opens to be edited (and Escape leaves it as it was).
  await host.locator('.math-inline').click();
  await expect(host.locator('.pop textarea')).toHaveValue('v^2/g');
  await page.keyboard.press('Escape');
  await expect(host.locator('.pop')).toHaveCount(0);
  await expect.poll(() => page.locator('#question_input_0').inputValue()).toContain('equation_image');
  const html = await page.locator('#question_input_0').inputValue();
  expect(html).toContain('<h2>Why</h2>');
  expect(html).toContain('data-equation-content="v^2/g"');
  expect(html).toContain('<pre');
  expect(html).toContain('print(1)');
  // Canvas's editor got the same answer, and was told it changed (so Canvas saves it).
  expect(await page.evaluate(() => (window as unknown as { tinyContent: Record<string, string> }).tinyContent.question_input_0)).toBe(html);
  expect(await page.evaluate(() => (window as unknown as { changes: number }).changes)).toBeGreaterThan(0);
  await expect(page.locator('#question_2')).toHaveClass(/\banswered\b/);

  // "+ Values" puts what the code runner shows into the answer.
  await page.locator('#question_2 qqc-interactive').getByRole('button', { name: '▶ Run' }).click();
  await host.getByRole('button', { name: /interactive part shows/ }).click();
  await expect(host.locator('.ProseMirror')).toContainText('It printed: 111');

  // Back to Canvas's editor, and back again.
  await page.locator('#question_2 .qqc-switch').click();
  await expect(page.locator('#question_2 .question_input_mount')).toBeVisible();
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
    // As a real Canvas gave back an answer the editor saved: images, centered line and code kept as written.
    body: takePage('<p>Energy: <img class="equation_image" title="E=mc^2" src="/equation_images/E%253Dmc%255E2?scale=1" alt="LaTeX: E=mc^2" data-equation-content="E=mc^2"> inline.</p>' +
      '<p style="text-align:center;"><img class="equation_image" title="\\frac{1}{2}" src="/equation_images/%255Cfrac%257B1%257D%257B2%257D?scale=1" alt="LaTeX: \\frac{1}{2}" data-equation-content="\\frac{1}{2}"></p>' +
      '<pre><code class="language-javascript">let a = 1;\nconsole.log(a);</code></pre>' +
      '<ul style="list-style:none;"><li><p>☑ checked</p></li><li><p>☐ open</p></li></ul>'),
  }));
  await page.goto(URL_TAKE + '?saved');
  const host = page.locator('#question_2 .qqc-editor-host');
  await expect(host.locator('.math-inline math')).toHaveCount(1);
  await expect(host.locator('.math-block math')).toHaveCount(1);
  await expect(host.locator('pre')).toContainText('console.log(a);');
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

test('the take page gets the QTIQuiz look: question cards, a rail of the questions, and a dock', async () => {
  const page = await open();
  await expect(page.locator('html')).toHaveAttribute('data-qqc-look', '');
  await expect(page.locator('html')).toHaveAttribute('data-qqc-theme', 'light');
  // Each question a card.
  await expect(page.locator('#question_1')).toHaveCSS('border-radius', '14px');
  // The rail: a tick for each question, which follows Canvas's own marks.
  const rail = page.locator('nav.qqc-rail');
  await expect(rail).toBeVisible();
  const ticks = rail.locator('button');
  await expect(ticks).toHaveCount(4);
  await expect(ticks.nth(0)).toHaveAttribute('data-state', 'open');
  await page.locator('#question_1 .answer', { hasText: '45°' }).click();
  await expect(page.locator('#question_1')).toHaveClass(/answered/);
  await expect(ticks.nth(0)).toHaveAttribute('data-state', 'answered');
  await expect(ticks.nth(0)).toHaveAttribute('aria-label', 'Question 1: answered');
  // The chosen answer is drawn in the accent.
  await expect(page.locator('#question_1 .answer', { hasText: '45°' })).toHaveCSS('border-top-color', 'rgb(83, 74, 183)');
  await page.locator('#question_4 .flag_question').click();
  await expect(ticks.nth(3)).toHaveAttribute('data-state', 'flagged');
  // Pointed at, it lists the questions by name; a press goes to one.
  await rail.hover();
  await expect(ticks.nth(3).locator('.name')).toHaveText('Question 4');
  await expect(ticks.nth(3).locator('.state')).toHaveText('Flagged');
  await ticks.nth(3).click();
  await expect(page.locator('#question_4')).toBeFocused();
  await expect(page.locator('#question_4')).toBeInViewport();
  // Canvas's own parts are still there and still work.
  await expect(page.locator('#submit_quiz_button')).toBeVisible();
  await expect(page.locator('.qqc-dock button')).toHaveCount(3);
  // The quiz has the page: Canvas's side bar and breadcrumbs are out of the way, and nothing is left room for.
  await expect(page.locator('#header')).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'breadcrumbs' })).toBeHidden();
  expect(await page.locator('#wrapper').evaluate(el => el.getBoundingClientRect().left - el.parentElement!.getBoundingClientRect().left)).toBe(0);
  // Submit sits in the middle, under the questions.
  const middle = (box: { x: number; width: number } | null) => box!.x + box!.width / 2;
  expect(Math.abs(middle(await page.locator('#submit_quiz_button').boundingBox()) - middle(await page.locator('#questions').boundingBox()))).toBeLessThan(2);
  await page.close();
});

test('the quiz stands in the middle of a wide window, and the grip at its right edge sets its width', async () => {
  const page = await open();
  // Canvas keeps its page to 1366px: the quiz is not held to the left of a wider window.
  await page.setViewportSize({ width: 2000, height: 1000 });
  const middle = (box: { x: number; width: number } | null) => box!.x + box!.width / 2;
  const questions = page.locator('#questions');
  await expect.poll(async () => Math.abs(middle(await questions.boundingBox()) - 1000)).toBeLessThan(2);
  expect((await questions.boundingBox())!.width).toBe(820);
  // The grip at the right edge: dragged 100px out, the column grows by 200px about its middle.
  const grip = page.getByRole('slider', { name: /quiz's width/ });
  await expect(grip).toBeVisible();
  const at = (await grip.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 50, at.y + at.height / 2, { steps: 3 });
  await page.mouse.move(at.x + at.width / 2 + 100, at.y + at.height / 2, { steps: 3 });
  await expect(grip.locator('.say')).toHaveText('1020px');
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/canvas-width.png` });
  await page.mouse.up();
  await expect.poll(async () => (await questions.boundingBox())!.width).toBe(1020);
  expect(Math.abs(middle(await questions.boundingBox()) - 1000)).toBeLessThan(2);
  // The summary moves out with the column's edge, and the grip with it.
  const panel = page.locator('.qqc-panel');
  expect((await panel.boundingBox())!.x).toBeGreaterThan((await questions.boundingBox())!.x + 1020);
  expect((await grip.boundingBox())!.x).toBeGreaterThan((await questions.boundingBox())!.x + 1020);
  // The arrow keys move it too; the width is kept from quiz to quiz.
  await grip.focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await questions.boundingBox())!.width).toBe(940);
  await page.reload();
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  await expect.poll(async () => (await questions.boundingBox())!.width).toBe(940);
  // A double press puts back the usual width.
  await grip.dblclick();
  await expect.poll(async () => (await questions.boundingBox())!.width).toBe(820);
  await page.reload();
  await expect.poll(async () => (await questions.boundingBox())!.width).toBe(820);
  // With the look off, no grip.
  await page.getByRole('button', { name: 'Show Canvas as it is' }).click();
  await expect(grip).toBeHidden();
  await page.getByRole('button', { name: 'Turn on the QTIQuiz look' }).click();
  await expect(grip).toBeVisible();
  await page.close();
});

test('the dock switches light and dark, and turns the look off; the choice is kept from quiz to quiz', async () => {
  const page = await open();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-qqc-theme', 'light');
  await page.getByRole('button', { name: 'Switch to dark' }).click();
  await expect(html).toHaveAttribute('data-qqc-theme', 'dark');
  await expect(page.locator('#question_1')).toHaveCSS('background-color', 'rgb(31, 31, 36)');
  // The interactive parts and the answer editor go dark with the page.
  await expect(page.locator('#question_1 qqc-interactive')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#question_2 .qqc-editor-host')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  await expect(html).toHaveAttribute('data-qqc-theme', 'dark');
  await expect(page.locator('#question_1 qqc-interactive')).toHaveAttribute('data-theme', 'dark');
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/canvas-dark.png`, fullPage: true });
  // Off: Canvas as it is, with the dock left to turn it back on.
  await page.getByRole('button', { name: 'Show Canvas as it is' }).click();
  await expect(html).not.toHaveAttribute('data-qqc-look', /.*/);
  await expect(html).not.toHaveAttribute('data-qqc-theme', /.*/);
  await expect(page.locator('#question_1')).not.toHaveCSS('border-radius', '14px');
  await expect(page.locator('nav.qqc-rail')).toBeHidden();
  await expect(page.locator('#header')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'breadcrumbs' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Switch to light' })).toBeHidden();
  await expect(page.locator('#question_2 .qqc-editor-host')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  await expect(html).not.toHaveAttribute('data-qqc-look', /.*/);
  // Back on, and back to light, for the other tests.
  await page.getByRole('button', { name: 'Turn on the QTIQuiz look' }).click();
  await expect(html).toHaveAttribute('data-qqc-look', '');
  await page.getByRole('button', { name: 'Switch to light' }).click();
  await expect(html).toHaveAttribute('data-qqc-theme', 'light');
  await page.close();
});

test('code can be bright or dark on its own: code blocks, the code runner and code in the answer editor', async () => {
  const page = await open();
  const dark = page.locator('#question_2 pre', { hasText: 'print("dark")' });
  const bright = page.locator('#question_2 div', { has: page.locator('pre', { hasText: 'a = "bright"' }) }).last();
  const runner = page.locator('#question_2 qqc-interactive');
  const editor = page.locator('#question_2 .qqc-editor-host');
  const toDark = 'invert(0.92) hue-rotate(180deg)';
  const toBright = 'invert(1) hue-rotate(180deg) brightness(1.15)';
  // Dark, to start: the block written dark is left as it is; the bright one is turned round.
  await expect(page.getByRole('button', { name: 'Make code bright' })).toBeVisible();
  await expect(dark).toHaveCSS('filter', 'none');
  await expect(bright).toHaveCSS('filter', toDark);
  await expect(runner).toHaveAttribute('data-code', 'dark');
  await expect(editor).toHaveAttribute('data-code', 'dark');
  await expect(runner.locator('.code')).toHaveCSS('background-color', 'rgb(22, 21, 31)');
  // Bright: the other way round, kept for the next quiz.
  await page.getByRole('button', { name: 'Make code bright' }).click();
  await expect(dark).toHaveCSS('filter', toBright);
  await expect(bright).toHaveCSS('filter', 'none');
  await expect(runner).toHaveAttribute('data-code', 'light');
  await expect(editor).toHaveAttribute('data-code', 'light');
  await expect(runner.locator('.code')).toHaveCSS('background-color', 'rgb(246, 248, 250)');
  // The page's light or dark does not change code's.
  await page.getByRole('button', { name: 'Switch to dark' }).click();
  await expect(runner.locator('.code')).toHaveCSS('background-color', 'rgb(246, 248, 250)');
  await page.reload();
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Make code dark' })).toBeVisible();
  await expect(dark).toHaveCSS('filter', toBright);
  await expect(page.locator('#question_2 .qqc-editor-host')).toHaveAttribute('data-code', 'light');
  // The look off: code as written.
  await page.getByRole('button', { name: 'Show Canvas as it is' }).click();
  await expect(dark).toHaveCSS('filter', 'none');
  await expect(bright).toHaveCSS('filter', 'none');
  await expect(runner).not.toHaveAttribute('data-code', /.*/);
  await expect(page.getByRole('button', { name: 'Make code dark' })).toBeHidden();
  // Back as the other tests expect it.
  await page.getByRole('button', { name: 'Turn on the QTIQuiz look' }).click();
  await page.getByRole('button', { name: 'Make code dark' }).click();
  await page.getByRole('button', { name: 'Switch to light' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-qqc-theme', 'light');
  await page.close();
});

test('one question at a time: the rail lists every question from Canvas\'s list and goes to its page', async () => {
  const page = await context.newPage();
  await page.route(`${URL_ONE}*`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: onePage(Number(route.request().url().split('/').pop())) }));
  await page.goto(`${URL_ONE}12`);
  const rail = page.locator('nav.qqc-rail');
  await expect(rail).toBeVisible();
  const ticks = rail.locator('button');
  await expect(ticks).toHaveCount(3);
  // The one on this page is current; the others carry Canvas's marks.
  await expect(ticks.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(ticks.nth(0)).toHaveAttribute('aria-current', 'false');
  await expect(ticks.nth(0)).toHaveAttribute('data-state', 'answered');
  await expect(ticks.nth(2)).toHaveAttribute('data-state', 'flagged');
  await rail.hover();
  await expect(ticks.nth(0).locator('.name')).toHaveText('Question 1');
  // Flagged here: the rail follows Canvas's list.
  await page.locator('#question_12 .flag_question').click();
  await expect(ticks.nth(1)).toHaveAttribute('data-state', 'flagged');
  // Previous and Next as buttons of the look, Next at the right.
  await expect(page.locator('.previous-question')).toHaveCSS('border-radius', '10px');
  await expect(page.locator('.next-question')).toHaveCSS('border-radius', '10px');
  const prevBox = (await page.locator('.previous-question').boundingBox())!;
  const nextBox = (await page.locator('.next-question').boundingBox())!;
  expect(nextBox.x).toBeGreaterThan(prevBox.x + 200);
  // Matching: the prompt and its menu inside the answer's row.
  await expect(page.locator('#question_12 .answers .answer')).toHaveCSS('padding-left', '14px');
  // A press goes to that question's page, by Canvas's own link.
  await rail.hover();
  await ticks.nth(2).click();
  await expect(page).toHaveURL(`${URL_ONE}13`);
  await expect(page.locator('nav.qqc-rail button').nth(2)).toHaveAttribute('aria-current', 'true');
  await page.close();
});

test('one question at a time, locked once answered: the rail shows where you are but goes nowhere', async () => {
  const page = await context.newPage();
  await page.route(`${URL_ONE}*`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: onePage(Number(route.request().url().split('/').pop()), true) }));
  await page.goto(`${URL_ONE}12`);
  const ticks = page.locator('nav.qqc-rail button');
  await expect(ticks).toHaveCount(3);
  await expect(ticks.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(ticks.nth(0)).toBeDisabled();
  await expect(ticks.nth(2)).toBeDisabled();
  await expect(ticks.nth(1)).toBeEnabled();
  await expect(ticks.nth(0)).toHaveAttribute('aria-label', 'Question 1: answered, locked');
  await page.close();
});

test('for a student, a summary takes the place of Canvas\'s side card: time, answered, flagged, not answered', async () => {
  const page = await open();
  const panel = page.locator('.qqc-panel');
  await expect(panel).toBeVisible();
  // Canvas's card stays on the page for Canvas, out of sight, and the quiz stands in the middle.
  await expect(page.locator('#right-side #question_list')).toBeHidden();
  const content = (await page.locator('#content').boundingBox())!;
  const form = (await page.locator('#submit_quiz_form').boundingBox())!;
  expect(Math.abs(form.x + form.width / 2 - (content.x + content.width / 2))).toBeLessThan(2);
  // No room at the right of the questions in this window: the summary is above them.
  await expect(panel).toHaveAttribute('data-inline', '');
  expect((await panel.boundingBox())!.y).toBeLessThan(form.y);
  // A wider window: a rail at the right of the questions.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect(panel).not.toHaveAttribute('data-inline', /.*/);
  const questions = (await page.locator('#questions').boundingBox())!;
  expect((await panel.boundingBox())!.x).toBeGreaterThan(questions.x + questions.width);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/canvas-summary.png` });
  await page.setViewportSize({ width: 1100, height: 1000 });
  // Canvas's clock, read each second and set large.
  await expect(panel.locator('.label')).toHaveText('Time Elapsed');
  await expect(panel.locator('.clock')).toHaveText(/^1:0[4-5]:\d\d$/);
  const first = await panel.locator('.clock').textContent();
  await expect(panel.locator('.clock')).not.toHaveText(first!);
  // Four questions of a point each; the text between them is not one.
  await expect(panel.locator('.answered dd')).toHaveText('0 of 40 pts of 4 pts');
  await expect(panel.locator('.open dd')).toHaveText('44 pts');
  await page.locator('#question_1 .answer', { hasText: '45°' }).click();
  await page.locator('#question_4 .flag_question').click();
  await expect(panel.locator('.answered dd')).toHaveText('1 of 41 pt of 4 pts');
  await expect(panel.locator('.flagged dd')).toHaveText('11 pt');
  await expect(panel.locator('.open dd')).toHaveText('33 pts');
  await expect(panel.locator('.bar .a')).toHaveAttribute('style', /width: 25%/);
  // The time can be hidden, and stays hidden from quiz to quiz.
  await panel.getByRole('button', { name: 'Hide the time' }).click();
  await expect(panel.locator('.clock')).toHaveText('Hidden');
  await page.reload();
  await expect(page.locator('.qqc-panel .clock')).toHaveText('Hidden');
  await page.locator('.qqc-panel').getByRole('button', { name: 'Show the time' }).click();
  await expect(page.locator('.qqc-panel .clock')).toHaveText(/^1:0\d:\d\d$/);
  // With the look off, Canvas's own card is back.
  await page.getByRole('button', { name: 'Show Canvas as it is' }).click();
  await expect(page.locator('.qqc-panel')).toBeHidden();
  await expect(page.locator('#right-side #question_list')).toBeVisible();
  await page.getByRole('button', { name: 'Turn on the QTIQuiz look' }).click();
  await page.close();
});

test('a teacher previewing the quiz keeps Canvas\'s own side card', async () => {
  const page = await context.newPage();
  await page.route(URL_TAKE, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: takePage(undefined, true) }));
  await page.goto(URL_TAKE);
  await expect(page.locator('qqc-interactive')).toHaveCount(3);
  await expect(page.locator('html')).toHaveAttribute('data-qqc-look', '');
  await expect(page.locator('.qqc-panel')).toHaveCount(0);
  await expect(page.locator('#right-side #question_list')).toBeVisible();
  await expect(page.locator('#preview_mode_link')).toBeVisible();
  await page.close();
});

// A teacher editing a question on the quiz's edit page: Canvas's editor holds the question's HTML, with
// its equations as LaTeX text (a $$ block in the same paragraph, as Canvas keeps it) and the export's code.
const URL_EDIT = 'https://school.instructure.com/courses/1/quizzes/2/edit';
const QUESTION_HTML = '<p>Using \\(\\sigma = \\sqrt{\\frac{1}{n}\\sum (x_i - \\bar{x})^2}\\), which step is wrong?' +
  '$$\\begin{aligned} \\bar{x} &amp;= 5 &amp;&amp; \\text{Step 1} \\end{aligned}$$</p>' +
  `${DARK_CODE}${BRIGHT_CODE}${widgetFallbackHtml(INTERACTIVE_TEMPLATES.explorer)}` +
  '<table><tbody><tr><th>n</th><th>x</th></tr><tr><td>1</td><td>2</td></tr></tbody></table><p>Pick one.</p>';
// An answer row of Canvas's question form, as its edit page draws one (its other kinds' parts left out).
const editAnswer = (text: string, correct: boolean, comment: string) => `<div class="answer answer_for_none${correct ? ' correct_answer' : ''}">
<table style="width: 100%;"><tbody><tr><td class="answer_select" style="width: 30px;"><div style="width: 30px;" class="answer_box">
<button class="select_answer_link no-hover" title="${correct ? 'This answer is set as correct' : 'Click to set this answer as correct'}" style="border: none; padding: 0; background: none">
<img class="answer_image" alt="${correct ? 'This answer is set as correct' : 'Click to set this answer as correct'}"></button></div></td>
<td><div class="select_answer answer_type"><label>${correct ? 'Correct Answer' : 'Possible Answer'}</label><input type="text" style="width: 200px;" name="answer_text" aria-label="Possible Answer" value="${text}"><input type="hidden" name="answer_html"><span class="answer_html" style="display:inline-block;width:100%;"></span></div></td>
<td style="width: 40px;"><div class="question_actions"><a href="#" class="edit_html" title="Toggle editing answer text as HTML">✎</a><a href="#" class="delete_answer_link" title="Delete this Answer">🗑</a></div></td>
</tr></tbody></table>
<div class="answer_comments comment${comment ? '' : ' empty'}"><div class="comment_top"></div><span class="comment_focus" title="Click to enter comments"><span class="ellipsis" aria-hidden="true">...</span></span>
<span class="details">Comments, if the student chooses this answer:</span><div class="answer_comment_html comment_html">${comment}</div></div></div>`;

function editPage(): string {
  const escaped = QUESTION_HTML.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<!doctype html><html><head><title>Edit Quiz</title></head><body><div id="content"><div id="questions_tab">
<div id="questions"><div class="quiz_sortable question_holder"><form class="question_form">
<div class="question selectable multiple_choice_question ready">
<div class="header"><input type="text" name="question_name" aria-label="Question name" value="Question 8">
<select class="question_type" name="question_type" aria-label="Question type"><option value="multiple_choice_question">Multiple Choice</option><option value="essay_question">Essay Question</option></select>
<div class="question_points_holder form-control"><div class="form-control__wrapper"><label for="question_points" class="form-control__label">pts:</label>
<input class="float_value form-control__input" id="question_points" type="text" name="question_points" aria-label="Question point value" value="1"></div></div></div>
<div class="links"></div><div class="clear"></div>
<div class="text"><div class="multiple_choice_question_explanation explanation subheader">Enter your question and multiple answers, then select the one correct answer.</div>
<b class="question_header">Question:</b>
<div class="form-control question-text">
<div class="question_content_mount"><div class="canvas-rce__skins--root rce-wrapper"><div><div class="tox tox-tinymce">[Canvas editor]</div>
<textarea id="question_content_0" class="question_content form-control__input" name="question_text" style="display: none;">${escaped}</textarea></div></div></div>
</div>
<b class="answers_header" role="heading">Answers:</b>
<div class="form_answers">${editAnswer('Step 2', false, 'Step 2 is right: 5 from each value gives -3, -1, 1, 3.')}${editAnswer('Step 3', true, 'Right. (-3)² is 9, not -9.')}${editAnswer('Step 4', false, '')}</div>
<div class="add_answer" style="text-align: right;"><a href="#" class="add_answer_link icon-add">Add Another Answer</a></div>
${['correct', 'incorrect', 'neutral'].map(k => `<div class="question_comment question_${k}_comment comment empty"><div class="comment_top"></div><a href="#" class="comment_focus" title="Click to enter comments"><span class="ellipsis" aria-hidden="true">...</span><i class="icon-edit"></i></a><span class="details">${k} comments</span><div class="comment_html"></div></div>`).join('')}
<div class="clear"></div>
<div class="button-container"><button type="button" class="btn btn-small cancel_link">Cancel</button><button type="submit" class="btn btn-small submit_button btn-primary">Update Question</button></div>
</div></div>
</form></div></div>
<form class="question_form" id="question_form_template" style="display: none;"><div class="question_content_mount"></div></form></div></div>
<script>
  window.tinyContent = { question_content_0: document.getElementById('question_content_0').value };
  window.changes = 0;
  window.tinymce = { majorVersion: '5', get(id) {
    const textarea = document.getElementById(id);
    if (!textarea) return null;
    return {
      getContent: () => window.tinyContent[id],
      setContent: html => { window.tinyContent[id] = html; },
      save() { textarea.value = window.tinyContent[id]; },
      fire(name) { if (name === 'change') window.changes++; },
    };
  } };
  // Canvas's EditorToggle, for a comment (pressed) or an answer's text (its pencil): a new box each time,
  // a textarea editor-toggle-<n> in a div its editor is drawn into a moment later, and Done after it,
  // which reads the editor there and then and puts what it holds back in place of the box.
  let toggles = 0;
  document.addEventListener('click', e => {
    const open = e.target.closest('div.answer_comments, a.comment_focus, .edit_html');
    if (!open) return;
    e.preventDefault();
    const comment = open.closest('.question_comment, .answer_comments');
    const answer = open.closest('.answer');
    const el = comment ? comment.querySelector('.comment_html') : answer.querySelector('.answer_html');
    if (!el) return;
    const t = el.toggler ??= (() => {
      const t = { editing: false, box: document.createElement('div'), done: document.createElement('div') };
      t.done.className = 'edit_html_done_wrapper';
      t.done.innerHTML = '<a href="#" class="btn edit_html_done">Done</a>';
      t.done.firstChild.addEventListener('click', ev => { ev.preventDefault(); t.display(); });
      t.edit = () => {
        const id = 'editor-toggle-' + (++toggles);
        t.id = id;
        t.box.className = 'ic-RichContentEditor';
        t.box.innerHTML = '<textarea class="editor-toggle" id="' + id + '"></textarea>';
        el.before(t.box);
        el.remove();
        t.box.after(t.done);
        const text = answer?.querySelector('input[name="answer_text"]')?.value ?? '';
        window.tinyContent[id] = el.innerHTML.trim() || (comment ? '' : text.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
        setTimeout(() => {
          t.box.innerHTML = '<div class="rce-wrapper"><div class="tox tox-tinymce">[Canvas editor]</div><textarea class="editor-toggle" id="' + id + '" style="display: none;"></textarea></div>';
        }, 80);
        comment?.classList.remove('empty');
        t.editing = true;
      };
      t.display = () => {
        el.innerHTML = window.tinyContent[t.id];
        t.box.before(el);
        t.box.remove();
        t.done.remove();
        if (comment && !el.innerHTML) comment.classList.add('empty');
        t.editing = false;
        window.doneCount = (window.doneCount ?? 0) + 1;
      };
      return t;
    })();
    if (!t.editing) t.edit();
    else if (open.matches('.edit_html')) t.display();
  });
  // Update Question: Canvas reads its editor there and then.
  document.querySelector('form.question_form').addEventListener('submit', e => {
    e.preventDefault();
    window.saved = window.tinymce.get('question_content_0').getContent();
  });
</script></body></html>`;
}

test('a teacher edits question text as students see it: equations drawn, code and interactive parts kept as they are', async () => {
  const page = await context.newPage();
  await page.route(URL_EDIT, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: editPage() }));
  await page.goto(URL_EDIT);
  const host = page.locator('.qqc-question-host');
  await expect(host).toHaveCount(1);
  await expect(page.locator('.question_content_mount').first()).toBeHidden();
  const box = host.locator('.ProseMirror');
  // The equations are drawn, not LaTeX: one in the line and the $$ block, out of its paragraph.
  await expect(box.locator('.math-inline math')).toHaveCount(1);
  await expect(box.locator('.math-block math')).toHaveCount(1);
  // (KaTeX keeps the LaTeX for screen readers; the delimiters are gone.)
  await expect(box).not.toContainText('\\(');
  await expect(box).not.toContainText('$$');
  // The table is a table; the colored code, the numbered code and the interactive part are kept, marked so.
  await expect(box.locator('table th')).toHaveCount(2);
  await expect(box.locator('.keep')).toHaveCount(3);
  await expect(box.locator('.keep-tag').last()).toHaveText('Interactive part · kept as it is');
  await expect(box.locator('.keep pre', { hasText: 'qqc-widget:v1:' })).toHaveCount(0);
  // The form around it has the same look: a card, the right answer marked green, Update Question in the accent.
  await expect(page.locator('html')).toHaveAttribute('data-qqc-edit', '');
  await expect(page.locator('.question_form > .question')).toHaveCSS('border-radius', '14px');
  await expect(page.locator('.answer.correct_answer')).toHaveCSS('background-color', 'rgb(239, 250, 243)');
  await expect(page.locator('.answer_image').first()).toBeHidden();
  await expect(page.getByRole('button', { name: 'Update Question' })).toHaveCSS('background-color', 'rgb(83, 74, 183)');
  await expect(page.locator('#question_form_template')).toBeHidden();
  if (process.env.SHOT) await page.locator('.question_form').first().screenshot({ path: `${process.env.SHOT}/canvas-question-edit.png` });

  // An equation pressed opens to be edited, and stays open to write in.
  await box.locator('.math-block').click();
  const latex = host.locator('.pop textarea');
  await expect(latex).toBeVisible();
  await expect(latex).toHaveValue(/\\begin\{aligned\}/);
  await latex.fill('\\begin{aligned} \\bar{x} &= 6 \\end{aligned}');
  await page.keyboard.press('Control+Enter');
  await expect(latex).toHaveCount(0);

  // A change typed, and Update Question pressed straight away: Canvas saves the change.
  await box.locator('p', { hasText: 'Pick one.' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Show $x^2$ too.');
  await page.getByRole('button', { name: 'Update Question' }).click();
  const savedNow = () => page.evaluate(() => (window as unknown as { saved?: string }).saved ?? '');
  await expect.poll(savedNow).toContain('Pick one. Show \\(x^2\\) too.');
  const saved = await savedNow();
  // Equations go back as LaTeX text, for Canvas's MathJax, as the export writes them.
  expect(saved).toContain('\\(\\sigma = \\sqrt{\\frac{1}{n}\\sum (x_i - \\bar{x})^2}\\)');
  expect(saved).toContain('$$\\begin{aligned} \\bar{x} &amp;= 6 \\end{aligned}$$');
  expect(saved).not.toContain('equation_image');
  // What was kept comes back exactly as it was.
  expect(saved).toContain(DARK_CODE);
  expect(saved).toContain(BRIGHT_CODE);
  // (as the browser writes the same HTML: &#9881; is ⚙)
  const asWritten = (html: string) => page.evaluate(h => Object.assign(document.createElement('template'), { innerHTML: h }).innerHTML, html);
  expect(saved).toContain(await asWritten(widgetFallbackHtml(INTERACTIVE_TEMPLATES.explorer)));
  expect(await page.evaluate(() => (window as unknown as { changes: number }).changes)).toBeGreaterThan(0);

  // Canvas's own editor, for its HTML view, and back; the choice is kept.
  const changes = () => page.evaluate(() => (window as unknown as { changes: number }).changes);
  const before = await changes();
  await page.getByRole('button', { name: 'Edit the HTML in Canvas’s editor instead' }).click();
  await expect(page.locator('.question_content_mount').first()).toBeVisible();
  await expect(host).toBeHidden();
  // The question as it stands went to Canvas's editor on the way; then a change is made there.
  await expect.poll(changes).toBeGreaterThan(before);
  await page.evaluate(() => ((window as unknown as { tinyContent: Record<string, string> }).tinyContent.question_content_0 += '<p>Added in Canvas.</p>'));
  await page.getByRole('button', { name: 'Edit as students see it' }).click();
  await expect(box).toContainText('Added in Canvas.');
  await page.close();
});

test('a teacher writes an answer’s comment and text in the same editor as the question, and Done keeps what was typed', async () => {
  const page = await context.newPage();
  await page.route(URL_EDIT, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: editPage() }));
  await page.goto(URL_EDIT);
  await expect(page.locator('.qqc-question-host')).toHaveCount(1);
  const right = page.locator('.answer.correct_answer');

  // The right answer's comment, pressed: ours in place of Canvas's editor, with its tools, the comment in it.
  await right.locator('.answer_comments').click();
  const host = right.locator('.qqc-comment-host');
  await expect(host).toHaveCount(1);
  await expect(right.locator('.ic-RichContentEditor')).toBeHidden();
  await expect(host.getByRole('toolbar', { name: 'Writing tools' })).toBeVisible();
  await expect(host.getByRole('button', { name: 'Equation in the line' })).toBeVisible();
  const box = host.getByRole('textbox', { name: 'Comment for this answer' });
  await expect(box).toContainText('Right. (-3)² is 9, not -9.');
  // The cursor is in it, and presses in it stay in it (Canvas's box takes them as "open me").
  await expect(box).toBeFocused();
  await box.locator('p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' So $\\sigma = \\sqrt{5}$.');
  await expect(box.locator('.math-inline math')).toHaveCount(1);

  // Done straight after typing: what was typed reaches Canvas's editor first, then Canvas closes it.
  await page.getByRole('link', { name: 'Done' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { doneCount?: number }).doneCount ?? 0)).toBe(1);
  await expect(right.locator('.answer_comment_html')).toContainText('So \\(\\sigma = \\sqrt{5}\\).');
  await expect(right.locator('.answer_comment_html')).toContainText('Right. (-3)² is 9, not -9.');
  // Ours goes with Canvas's box, and comes back with it the next time.
  await expect(host).toHaveCount(0);
  await right.locator('.answer_comments').click();
  await expect(host).toHaveCount(1);
  await expect(host.getByRole('textbox', { name: 'Comment for this answer' })).toContainText('So');
  await page.getByRole('link', { name: 'Done' }).click();
  await expect(host).toHaveCount(0);

  // A comment for the whole question.
  await page.locator('.question_incorrect_comment .comment_focus').click();
  await expect(page.locator('.question_incorrect_comment').getByRole('textbox', { name: 'Comment for a wrong answer' })).toBeVisible();
  await page.getByRole('link', { name: 'Done' }).click();
  await expect(page.locator('.qqc-comment-host')).toHaveCount(0);
  await page.close();
});

test('each answer of a multiple choice question is written in the answer editor, saved as text or as HTML', async () => {
  const page = await context.newPage();
  await page.route(URL_EDIT, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: editPage() }));
  await page.goto(URL_EDIT);
  const hosts = page.locator('.form_answers .qqc-option-host');
  await expect(hosts).toHaveCount(3);
  const right = page.locator('.answer.correct_answer');
  const host = right.locator('.qqc-option-host');
  await expect(host.getByRole('toolbar', { name: 'Writing tools' })).toBeVisible();
  await expect(host.getByRole('button', { name: 'Equation in the line' })).toBeVisible();
  await expect(host.getByRole('textbox', { name: 'Answer text' })).toHaveText('Step 3');
  // Its pencil (Canvas's own editor for it) is not needed; its one-line box is kept, out of sight.
  await expect(right.locator('.edit_html')).toBeHidden();
  const input = right.locator('input[name="answer_text"]');
  const keptInPage = () => input.evaluate(el => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none');
  expect(await keptInPage()).toBe(true);

  // Plain words stay plain text, as Canvas keeps a plain answer.
  const box = host.getByRole('textbox', { name: 'Answer text' });
  await box.locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' is wrong');
  await expect(input).toHaveValue('Step 3 is wrong');
  await expect(right.locator('.select_answer .answer_html')).toHaveJSProperty('innerHTML', '');
  // An equation (or any formatting) makes it HTML, with the equation as LaTeX text for Canvas's MathJax.
  await page.keyboard.type(': $(-3)^2 = 9$');
  await expect(box.locator('.math-inline math')).toHaveCount(1);
  await expect.poll(() => right.locator('.select_answer .answer_html').evaluate(el => el.innerHTML)).toContain('\\((-3)^2 = 9\\)');
  await expect(right.locator('input[name="answer_html"]')).toHaveValue(/\\\(\(-3\)\^2 = 9\\\)/);
  expect(await keptInPage()).toBe(true);
  if (process.env.SHOT) await page.locator('.form_answers').screenshot({ path: `${process.env.SHOT}/canvas-answer-editors.png` });

  // Canvas's editor chosen: the answers go back to Canvas's boxes, and come back with ours.
  await page.getByRole('button', { name: 'Edit the HTML in Canvas’s editor instead' }).click();
  await expect(hosts).toHaveCount(0);
  await expect(right.locator('.edit_html')).toBeVisible();
  await expect(input).not.toHaveClass(/qqc-kept-input/);
  await page.getByRole('button', { name: 'Edit as students see it' }).click();
  await expect(hosts).toHaveCount(3);
  await page.close();
});

// The quiz's list of questions past 25: Canvas sends each as a teaser (its name and text) and turns
// "Show Question Details" off; pressing a teaser's name loads the question and draws it in full.
const URL_LIST = 'https://school.instructure.com/courses/1/quizzes/3/edit';
const MANY = 27;
const fullQuestion = (n: number) => `<div class="display_question question multiple_choice_question" id="question_${n}">
<div class="header"><span class="name question_name" role="heading" aria-level="2">Question ${n}</span>
<span class="question_points_holder"><span class="points question_points">1</span> pts</span></div>
<div class="links"><a href="#" class="edit_question_link no-hover" title="Edit this Question">✎</a><a href="#" class="delete_question_link no-hover" title="Delete this Question">🗑</a></div>
<div class="text"><div id="question_${n}_question_text" class="question_text user_content">What is ${n} + 1?</div>
<div class="answers">${[n, n + 1, n + 2].map((a, i) => `<div class="answer answer_for_none${i === 1 ? ' correct_answer' : ''}" id="answer_${n}${i}">
<div class="select_answer answer_type"><input id="answer-${n}${i}" type="radio" class="question_input" disabled>&nbsp;<label for="answer-${n}${i}"><div class="answer_text">${a}</div><div class="answer_html"></div></label></div>
<div class="quiz_comment${i === 1 ? '' : ' empty'}"><div class="answer_comment">${i === 1 ? 'One more than ' + n + '.' : ''}</div><div class="answer_comment_html"></div></div></div>`).join('')}</div>
<div class="question_comments"><div class="quiz_comment question_neutral_comment"><div class="neutral_comments_header comments_header">General answer comments</div><div class="question_comment_text neutral_comments">Count on by one.</div></div></div>
</div></div>`;
const teaser = (n: number) => `<div class="quiz_sortable question_holder question_teaser" id="question_teaser_${n}">
<div class="display_question question" id="question_${n}"><div class="header"><a href="#" class="question_name name question_teaser_link" title="Click to show full question details">Question ${n}</a></div>
<div class="links"><a href="#" class="edit_teaser_link no-hover" title="Edit this Question">✎</a><a href="#" class="delete_question_link no-hover" title="Delete this Question">🗑</a></div>
<div class="text"><div class="teaser question_text user_content">What is ${n} + 1?</div></div></div></div>`;

function listPage(): string {
  const full = Object.fromEntries(Array.from({ length: MANY }, (_, i) => [i + 1, fullQuestion(i + 1)]));
  return `<!doctype html><html><head><title>Edit Quiz</title><style>
#questions.brief .question_holder .display_question .answer, #questions.brief .question_holder .display_question .quiz_comment { display: none; }
#questions .answer { opacity: .5; } #questions .answer.correct_answer { opacity: 1; }
body { margin: 0; } #content { padding: 20px; }
</style></head><body><div id="content"><div id="questions_tab">
<div id="show_question_details_wrap"><input type="checkbox" id="show_question_details" disabled> <label for="show_question_details">Show Question Details</label>
<span id="question-detail-disabled" class="hint">NOTE: Question details not available when more than 25.</span></div>
<div id="questions" class="question_editing brief show_correct_answers" style="border-width:0">${Array.from({ length: MANY }, (_, i) => teaser(i + 1)).join('')}</div>
<div style="text-align: center;" class="add_question question_editing"><a href="#" class="add_question_link btn">New Question</a> <a href="#" class="add_question_group_link btn">New Question Group</a></div>
</div></div>
<script>
  const full = ${JSON.stringify(full)};
  window.inFlight = 0; window.maxInFlight = 0;
  // Canvas: a teaser's name pressed loads the question, then draws it in its place and puts the cursor on its name.
  document.getElementById('questions').addEventListener('click', e => {
    const link = e.target.closest('.question_teaser_link');
    if (!link) return;
    e.preventDefault();
    const teaser = link.closest('.question_teaser');
    teaser.querySelector('.teaser.question_text').textContent = 'Loading Question...';
    window.maxInFlight = Math.max(window.maxInFlight, ++window.inFlight);
    setTimeout(() => {
      window.inFlight--;
      const n = teaser.id.replace('question_teaser_', '');
      const holder = document.createElement('div');
      holder.className = 'quiz_sortable question_holder';
      holder.innerHTML = full[n];
      teaser.after(holder);
      teaser.remove();
      const name = holder.querySelector('.question_name');
      name.tabIndex = 0;
      name.focus();
    }, 60);
  });
</script></body></html>`;
}

test('past 25 questions, every question is loaded and shown with its answers, in cards, without moving the page', async () => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.route(URL_LIST, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: listPage() }));
  await page.goto(URL_LIST);
  await expect(page.locator('html')).toHaveAttribute('data-qqc-edit', '');
  await expect(page.locator('.qqc-list-bar')).toHaveText(`${MANY} questions · every question shown with its answers`, { timeout: 15000 });
  await expect(page.locator('.question_teaser')).toHaveCount(0);
  await expect(page.locator('#questions')).not.toHaveClass(/brief/);
  // Canvas is asked for a few at a time, and the page stays where it was while they come in.
  expect(await page.evaluate(() => (window as unknown as { maxInFlight: number }).maxInFlight)).toBeLessThanOrEqual(4);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // Every answer and comment shown, in cards: the right answer green and marked, none faded.
  await expect(page.locator('#questions .answer')).toHaveCount(MANY * 3);
  const last = page.locator(`#question_${MANY}`);
  await expect(last.locator('.answer').first()).toBeVisible();
  await expect(last.locator('.answer').first()).toHaveCSS('opacity', '1');
  await expect(last).toHaveCSS('border-radius', '14px');
  await expect(last.locator('.answer.correct_answer')).toHaveCSS('background-color', 'rgb(239, 250, 243)');
  await expect(last.locator('.answer.correct_answer .quiz_comment')).toContainText(`One more than ${MANY}.`);
  await expect(last.locator('.question_neutral_comment')).toBeVisible();
  // Canvas's note about 25 is not needed.
  await expect(page.locator('#show_question_details_wrap')).toBeHidden();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/canvas-question-list.png` });
  await page.close();
});
