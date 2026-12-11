// What the extension does on Canvas pages, for students taking a quiz and teachers building one:
// - draws the interactive parts written into questions (explorers, data, code, pages);
// - draws equations Canvas left as LaTeX text, and gives code blocks a Copy button;
// - swaps the box for an essay (open-ended) answer for the answer editor, which writes into
//   Canvas's own box as it goes, so Canvas saves and submits the answer exactly as before.
// Nothing is sent anywhere: the page's own form does the saving.

import katex from 'katex';
import { createAnswerEditor, type AnswerEditor } from '../editor/answer-editor';
import { escapeHtml } from '../html';
import { splitMath } from '../math';
import { hydrateWidgets, HYDRATE_CSS, HIDDEN_ATTR, type Hydrated } from '../widgets/hydrate';
import { setEditLook } from './edit-look';
import { isQuizEditPage, showAllQuestions } from './edit-list';
import { isTakePage, startLook, type LookChoice, type LookStore, type LookTheme } from './look';
import { NOTICE_CLASS, NOTICE_END, NOTICE_HEAD } from '../widgets/notice';

export const PLAIN_EDITOR_KEY = 'qqc:canvas-plain-editor';
/** The teacher's choice of Canvas's own editor for question text, kept on this browser. */
export const PLAIN_QUESTION_EDITOR_KEY = 'qqc:canvas-plain-question-editor';
const BRIDGE = 'qqc-bridge';

export interface CanvasOptions {
  sandboxUrl: string;
  /** Where the student's choice of look is kept; kept for this page only without one. */
  lookStore?: LookStore;
}

const PAGE_CSS = `
${HYDRATE_CSS}
.qqc-copy-wrap { position: relative; }
.qqc-copy { position: absolute; top: 6px; right: 6px; font: 600 11px/1 system-ui, sans-serif; padding: 5px 9px; border-radius: 7px;
  border: 1px solid rgba(120,120,140,.35); background: rgba(255,255,255,.92); color: #333; cursor: pointer; opacity: 0; transition: opacity .15s; }
.qqc-copy-wrap:hover .qqc-copy, .qqc-copy:focus-visible { opacity: 1; }
:is(.qqc-math, .qqc-math-display) math { font-family: "STIX Two Math", "Cambria Math", "Latin Modern Math", math; }
.qqc-math-display { display: block; text-align: center; margin: 8px 0; overflow-x: auto; }
.qqc-editor-host { display: block; margin: 8px 0 4px; }
.qqc-switch { all: unset; cursor: pointer; font: 500 12px system-ui, sans-serif; color: #5b4bdb; margin: 2px 0 8px; display: inline-block; }
.qqc-switch:hover { text-decoration: underline; }
.qqc-ready { margin: 0 0 14px; padding: 10px 14px; border-radius: 10px; border: 1px solid #86efac; background: #f0fdf4; color: #14532d;
  font: 14px/1.45 system-ui, sans-serif; }
.qqc-ready span { display: block; margin-top: 2px; font-size: 12px; color: #3f6b4f; }
.qqc-kept-input { position: absolute !important; width: 1px !important; height: 1px !important; padding: 0 !important; border: 0 !important; margin: 0 !important;
  opacity: 0 !important; pointer-events: none !important; clip-path: inset(50%) !important; }
`;

function addPageStyle() {
  if (document.getElementById('qqc-page-style')) return;
  const style = document.createElement('style');
  style.id = 'qqc-page-style';
  style.textContent = PAGE_CSS;
  (document.head ?? document.documentElement).append(style);
}

// ---- equations Canvas did not draw ----

const TEXT_AREAS = '.question_text, .answer_text, .answer_html, .quiz_comment, .user_content, .question .text, .description, [data-testid="question-content"], .fs-question, .user_content.enhanced';
const SKIP = 'pre, code, textarea, script, style, .MathJax, .MathJax_Display, mjx-container, .katex, math, [contenteditable="true"], qqc-interactive, .qqc-editor-host';

/** LaTeX left as text (Canvas's MathJax is off, or did not reach this part) drawn as MathML. */
export function drawLeftoverMath(root: ParentNode) {
  const areas = root.querySelectorAll<HTMLElement>(TEXT_AREAS);
  for (const area of areas) {
    if (!/\\\(|\\\[|\$\$|\\begin\{/.test(area.textContent ?? '')) continue;
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.parentElement?.closest(SKIP)) nodes.push(n as Text);
    }
    for (const node of nodes) {
      const parts = splitMath(node.data);
      if (!parts.some(p => 'tex' in p)) continue;
      node.replaceWith(...parts.map(p => {
        if (!('tex' in p)) return document.createTextNode(p.text);
        const span = document.createElement('span');
        span.className = p.display ? 'qqc-math-display' : 'qqc-math';
        try {
          katex.render(p.tex, span, { displayMode: p.display, throwOnError: false, strict: 'ignore', trust: false, output: 'mathml' });
        } catch {
          span.textContent = p.tex;
        }
        return span;
      }));
    }
  }
}

// ---- code blocks ----

export function addCopyButtons(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('.question_text pre, .user_content pre, [data-testid="question-content"] pre').forEach(pre => {
    if (pre.dataset.qqcCopy !== undefined || pre.closest('[contenteditable="true"], [data-qqc-hidden], .qqc-widget')) return;
    pre.dataset.qqcCopy = '';
    if ((pre.textContent ?? '').trim().split('\n').length < 2) return;
    pre.classList.add('qqc-copy-wrap');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'qqc-copy';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy the code');
    button.addEventListener('click', async e => {
      e.preventDefault();
      const code = Array.from(pre.childNodes).filter(n => n !== button).map(n => n.textContent ?? '').join('');
      try {
        await navigator.clipboard.writeText(code);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Select and copy';
      }
      setTimeout(() => (button.textContent = 'Copy'), 1600);
    });
    pre.append(button);
  });
}

// ---- essay answers ----

/** Asks the page's own script (canvas-bridge, in the page's world) to put HTML in Canvas's editor. */
function setCanvasEditor(id: string, html: string) {
  window.postMessage({ source: BRIDGE, type: 'set', id, html }, location.origin);
}

/** Canvas's editor's HTML, from the page's world; null when there is no such editor. */
function getCanvasEditor(id: string): Promise<string | null> {
  return new Promise(resolve => {
    const nonce = Math.random().toString(36).slice(2);
    const done = (value: string | null) => {
      removeEventListener('message', on);
      clearTimeout(timer);
      resolve(value);
    };
    const on = (e: MessageEvent) => {
      if (e.source === window && e.data?.source === BRIDGE && e.data.type === 'content' && e.data.nonce === nonce) done(typeof e.data.html === 'string' ? e.data.html : null);
    };
    const timer = setTimeout(() => done(null), 800);
    addEventListener('message', on);
    window.postMessage({ source: BRIDGE, type: 'get', id, nonce }, location.origin);
  });
}

/**
 * The essay boxes of a Classic Quiz being taken (or previewed): the one named question_<id>. Each
 * question also holds hidden, disabled copies of its text (name="question_text"), which are not answers.
 */
function essayBoxes(root: ParentNode): HTMLTextAreaElement[] {
  return Array.from(root.querySelectorAll<HTMLTextAreaElement>('.question.essay_question textarea'))
    .filter(t => !t.disabled && /^question_\d+$/.test(t.name));
}

const editors = new Map<HTMLTextAreaElement, AnswerEditor>();

/** Code's bright or dark on what the extension draws; as each draws it without one. */
function setCode(host: HTMLElement, code: LookTheme | null) {
  if (code) host.dataset.code = code;
  else delete host.dataset.code;
}

function enhanceEssay(textarea: HTMLTextAreaElement, widgets: Hydrated[], theme: () => LookTheme, code: () => LookTheme | null) {
  if (textarea.dataset.qqcEssay !== undefined) return;
  textarea.dataset.qqcEssay = '';
  const question = textarea.closest('.question') ?? textarea.parentElement!;
  // Canvas's editor: its whole box (toolbar, frame, status bar), or the bare field where it has none.
  // On a quiz, Canvas draws its editor with React into .question_input_mount: ours goes before that, not in it.
  const mount = textarea.closest<HTMLElement>('.question_input_mount');
  const canvasBox = mount
    ?? (textarea.closest('.ic-RichContentEditor, .rce-wrapper, .tox-tinymce') as HTMLElement | null)
    ?? (textarea.parentElement?.querySelector('.tox-tinymce')?.parentElement as HTMLElement | null)
    ?? textarea;
  const host = document.createElement('div');
  host.className = 'qqc-editor-host';
  setCode(host, code());
  const switcher = document.createElement('button');
  switcher.type = 'button';
  switcher.className = 'qqc-switch';
  canvasBox.before(host, switcher);

  const plain = () => localStorage.getItem(PLAIN_EDITOR_KEY) === '1';
  const showOurs = (ours: boolean) => {
    // Hidden the same way as the notes: a page's display rule cannot bring either back.
    host.toggleAttribute(HIDDEN_ATTR, !ours);
    canvasBox.toggleAttribute(HIDDEN_ATTR, ours);
    switcher.textContent = ours ? 'Use Canvas’s editor instead' : 'Use the QTIQuiz answer editor';
  };

  const ownWidgets = widgets.filter(w => question.contains(w.host));
  let timer: number | undefined;
  const sync = (editor: AnswerEditor) => {
    clearTimeout(timer);
    editor.setStatus('Saving to Canvas…', 'busy');
    timer = window.setTimeout(() => {
      const html = editor.canvasHtml();
      textarea.value = html;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(new Event('change', { bubbles: true }));
      setCanvasEditor(textarea.id, html);
      editor.setStatus('In Canvas’s answer box');
    }, 350);
  };

  void (async () => {
    // Canvas's editor may not be ready yet; the saved answer is also on the mount Canvas draws it into.
    const start = (await getCanvasEditor(textarea.id)) || textarea.value || mount?.dataset.defaultContent || '';
    // Read now, not when the box was found: the student's light or dark may have come in meanwhile.
    const editor = createAnswerEditor(host, {
      theme: theme(),
      content: start,
      label: 'Your answer',
      minHeight: 200,
      onChange: sync,
      extraTools: ownWidgets.length
        ? [{
          label: 'Put what the interactive part shows into the answer',
          text: '＋ Values',
          run: ed => {
            for (const w of ownWidgets) {
              const said = w.handle.describe();
              if (!said) continue;
              if (w.spec.kind === 'code') {
                const [, code = '', printed = ''] = /^My code:\n([\s\S]*?)(?:\nIt printed:\n([\s\S]*))?$/.exec(said) ?? [];
                ed.insertCode(code, 'javascript');
                if (printed) ed.insertText(`It printed: ${printed}`);
              } else {
                ed.insertText(said);
              }
            }
          },
        }]
        : [],
    });
    editors.set(textarea, editor);
    if (start.trim()) editor.setStatus('In Canvas’s answer box');
    showOurs(!plain());
    switcher.addEventListener('click', async () => {
      const toOurs = host.hasAttribute(HIDDEN_ATTR);
      localStorage.setItem(PLAIN_EDITOR_KEY, toOurs ? '0' : '1');
      if (toOurs) {
        // Whatever was written in Canvas's editor meanwhile comes along.
        const now = (await getCanvasEditor(textarea.id)) ?? textarea.value;
        if (now.trim() && now !== editor.canvasHtml()) editor.setCanvasHtml(now);
      }
      showOurs(toOurs);
    });
  })();
}

// ---- question text, where a teacher edits a quiz ----

/**
 * The question text box of each question being edited: Canvas's editor holds its equations as LaTeX
 * text and its code as colored HTML. Not the hidden form Canvas copies for each new question.
 */
function questionTextBoxes(root: ParentNode): HTMLTextAreaElement[] {
  return Array.from(root.querySelectorAll<HTMLTextAreaElement>('form.question_form textarea.question_content'))
    .filter(t => !t.closest('#question_form_template, .question_form_template'));
}

/**
 * Canvas's smaller editors on a question being edited, each opened by a press and closed with its Done:
 * the comment on an answer, the three comments on the question, and an answer's text (its pencil).
 * Canvas makes a new box for each opening (a textarea named editor-toggle-<n>, in a div its editor is
 * drawn into); only those whose editor is drawn are taken, so ours goes in place of all of it.
 */
function toggleBoxes(root: ParentNode): HTMLTextAreaElement[] {
  return Array.from(root.querySelectorAll<HTMLTextAreaElement>('form.question_form textarea[id^="editor-toggle-"]'))
    .filter(t => !t.closest('#question_form_template, .question_form_template') && !!t.closest('.ic-RichContentEditor')?.querySelector('.tox-tinymce'));
}

/** What each of Canvas's smaller editors is for, as its label and the line shown while it is empty. */
function toggleWords(textarea: HTMLTextAreaElement): { label: string; placeholder: string } {
  const tools = '  (type / for lists, code, equations and tables)';
  if (textarea.closest('.answer_comments')) return { label: 'Comment for this answer', placeholder: `What a student who picks this answer reads…${tools}` };
  if (textarea.closest('.question_correct_comment')) return { label: 'Comment for a right answer', placeholder: `What a student who answers right reads…${tools}` };
  if (textarea.closest('.question_incorrect_comment')) return { label: 'Comment for a wrong answer', placeholder: `What a student who answers wrong reads…${tools}` };
  if (textarea.closest('.question_comment')) return { label: 'Comment for any answer', placeholder: `What every student reads after answering…${tools}` };
  return { label: 'Answer text', placeholder: `The answer as students see it…${tools}` };
}

/** One of the answer editors writing to a Canvas editor: whether it has typing not written yet, and writing it now. */
interface Writer { form: HTMLFormElement | null; pending(): boolean; write(): void }
const writers = new Set<Writer>();
let holdingSaves = false;

/**
 * Canvas reads its editor there and then when "Update Question" or Done (or an answer's pencil) is
 * pressed. Pressed straight after typing, the press is held a moment while what was typed reaches
 * Canvas's editor, then made again.
 */
function holdSavesForTyping() {
  if (holdingSaves) return;
  holdingSaves = true;
  document.addEventListener('submit', e => {
    const form = e.target as HTMLFormElement;
    const late = Array.from(writers).filter(w => w.form === form && w.pending());
    if (!late.length || !form.isConnected) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    late.forEach(w => w.write());
    const by = (e as SubmitEvent).submitter;
    setTimeout(() => form.requestSubmit(by && form.contains(by) ? by as HTMLButtonElement : undefined), 60);
  }, true);
  document.addEventListener('click', e => {
    const button = (e.target as Element | null)?.closest?.<HTMLElement>('.edit_html_done, .edit_html');
    if (!button) return;
    const late = Array.from(writers).filter(w => w.pending());
    if (!late.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    late.forEach(w => w.write());
    setTimeout(() => button.click(), 60);
  }, true);
}

interface RichPlace {
  /** Canvas's editor, all of it, which ours goes before and stands in for. */
  canvasBox: HTMLElement;
  hostClass: string;
  label: string;
  placeholder: string;
  minHeight: number;
  /** What to start from when Canvas's editor and its box are both empty. */
  fallback?: () => string;
  /** Keeps presses and keys in ours from Canvas's handlers on the box around it. */
  contain?: boolean;
  /** Opened by a press, to write in: the cursor goes in. */
  focus?: boolean;
}

/**
 * Puts the answer editor over one of Canvas's editors where a teacher edits a question, as students
 * would see it: equations drawn, code colored, tables and lists as they are. It writes back to Canvas's
 * editor as you type, so Canvas's own Done and "Update Question" save it; equations go back as LaTeX
 * text, as the export writes them. Gives back what takes it away again.
 */
function putRichEditor(textarea: HTMLTextAreaElement, place: RichPlace): () => void {
  const { canvasBox } = place;
  const host = document.createElement('div');
  host.className = `qqc-editor-host ${place.hostClass}`;
  const switcher = document.createElement('button');
  switcher.type = 'button';
  switcher.className = 'qqc-switch';
  canvasBox.before(host, switcher);
  if (place.contain) {
    // Canvas's comment box takes every press in it as "open me" (and stops what it would do), and Enter
    // or Space as a press. Ours handles its own, inside it.
    for (const type of ['click', 'keyup'] as const) host.addEventListener(type, e => e.stopPropagation());
  }

  const plain = () => localStorage.getItem(PLAIN_QUESTION_EDITOR_KEY) === '1';
  const showOurs = (ours: boolean) => {
    host.toggleAttribute(HIDDEN_ATTR, !ours);
    canvasBox.toggleAttribute(HIDDEN_ATTR, ours);
    switcher.textContent = ours ? 'Edit the HTML in Canvas’s editor instead' : 'Edit as students see it';
  };

  let timer: number | undefined;
  let pending = false;
  let editor: AnswerEditor | undefined;
  let gone = false;
  const write = () => {
    clearTimeout(timer);
    pending = false;
    if (!editor || gone || host.hasAttribute(HIDDEN_ATTR)) return;
    const html = editor.canvasHtml();
    textarea.value = html;
    setCanvasEditor(textarea.id, html);
    editor.setStatus('In Canvas’s editor');
  };
  const sync = (ed: AnswerEditor) => {
    clearTimeout(timer);
    ed.setStatus('Writing to Canvas…', 'busy');
    pending = true;
    timer = window.setTimeout(write, 300);
  };
  const writer: Writer = { form: textarea.closest('form'), pending: () => pending, write };
  writers.add(writer);
  holdSavesForTyping();

  void (async () => {
    const start = (await getCanvasEditor(textarea.id)) || textarea.value || place.fallback?.() || '';
    if (gone) return;
    editor = createAnswerEditor(host, {
      content: start,
      label: place.label,
      placeholder: place.placeholder,
      minHeight: place.minHeight,
      mathAsText: true,
      onChange: sync,
    });
    showOurs(!plain());
    if (place.focus && !plain()) editor.focus();
    switcher.addEventListener('click', async () => {
      const toOurs = host.hasAttribute(HIDDEN_ATTR);
      localStorage.setItem(PLAIN_QUESTION_EDITOR_KEY, toOurs ? '0' : '1');
      syncOptions();
      if (toOurs) {
        // Whatever was changed in Canvas's editor meanwhile comes along.
        const now = (await getCanvasEditor(textarea.id)) ?? textarea.value;
        if (now !== editor!.canvasHtml()) editor!.setCanvasHtml(now);
      } else {
        write();
      }
      showOurs(toOurs);
    });
  })();

  return () => {
    gone = true;
    clearTimeout(timer);
    writers.delete(writer);
    editor?.destroy();
    host.remove();
    switcher.remove();
    // Canvas puts the same box back the next time it is opened.
    canvasBox.removeAttribute(HIDDEN_ATTR);
  };
}

function enhanceQuestionText(textarea: HTMLTextAreaElement) {
  if (textarea.dataset.qqcQuestion !== undefined) return;
  textarea.dataset.qqcQuestion = '';
  putRichEditor(textarea, {
    // Canvas draws its editor with React into .question_content_mount: ours goes before that, not in it.
    canvasBox: textarea.closest<HTMLElement>('.question_content_mount')
      ?? textarea.closest<HTMLElement>('.rce-wrapper, .ic-RichContentEditor')
      ?? textarea,
    hostClass: 'qqc-question-host',
    label: 'Question text',
    placeholder: 'Write the question…  (type / for headings, lists, code, equations and tables)',
    minHeight: 160,
  });
}

/** Canvas's smaller editors open now, each with what takes ours away when Canvas closes it. */
const toggles = new Map<HTMLTextAreaElement, () => void>();

function enhanceToggle(textarea: HTMLTextAreaElement) {
  if (toggles.has(textarea)) return;
  const answer = textarea.closest('.answer');
  const inComment = !!textarea.closest('.comment');
  toggles.set(textarea, putRichEditor(textarea, {
    canvasBox: textarea.closest<HTMLElement>('.ic-RichContentEditor')!,
    hostClass: inComment ? 'qqc-comment-host' : 'qqc-answer-host',
    ...toggleWords(textarea),
    minHeight: inComment ? 90 : 70,
    // An answer's text opened for the first time: Canvas starts its editor from the plain text box.
    fallback: () => (!inComment && answer ? escapeHtml(answer.querySelector<HTMLInputElement>('input[name="answer_text"]')?.value ?? '') : ''),
    contain: true,
    focus: true,
  }));
}

/** Done closes Canvas's editor and takes its box away: ours goes with it. */
function dropClosedToggles() {
  for (const [textarea, drop] of toggles) {
    if (textarea.isConnected) continue;
    drop();
    toggles.delete(textarea);
  }
}

// ---- each answer of a multiple choice (or multiple answers) question being edited ----

/**
 * The answers whose text can be rich: Canvas keeps HTML for these two kinds only. Canvas's own answer
 * editor (its pencil) open on one is left to it.
 */
function optionRows(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(
    'form.question_form .question:is(.multiple_choice_question, .multiple_answers_question) .form_answers .answer',
  )).filter(row => !row.closest('#question_form_template, .question_form_template, #form_answer_template')
    && !!row.querySelector('.select_answer input[name="answer_text"]')
    && !row.querySelector('textarea[id^="editor-toggle-"]'));
}

/**
 * An answer as Canvas keeps it: plain text, unless it has more than one line of plain words (an
 * equation, formatting, code, a list), when it is HTML. Equations are LaTeX text, so they count as more.
 */
export function answerAsCanvasKeeps(html: string): { text: string; html: string } {
  const template = document.createElement('template');
  template.innerHTML = html;
  const nodes = Array.from(template.content.childNodes).filter(n => n.nodeType !== Node.TEXT_NODE || n.textContent!.trim());
  const plainLine = nodes.length === 0 || (nodes.length === 1 && (nodes[0] as Element).tagName === 'P' && !(nodes[0] as Element).children.length);
  const text = (template.content.textContent ?? '').replace(/\s+/g, ' ').trim();
  return plainLine && !/\\\(|\\\[|\$\$/.test(text) ? { text, html: '' } : { text, html };
}

/** The answer editors on each answer, each with what takes it away again. */
const options = new Map<HTMLElement, () => void>();

/**
 * Puts the answer editor on an answer, with all its tools, in place of Canvas's one-line box. Canvas
 * reads an answer from that box (only while it can be seen) and from the HTML beside it: the box is kept,
 * out of sight but there, and both are written as you type, so Update Question saves the answer.
 */
function enhanceOption(row: HTMLElement) {
  if (options.has(row)) return;
  const column = row.querySelector<HTMLElement>('.select_answer')!;
  const input = column.querySelector<HTMLInputElement>('input[name="answer_text"]')!;
  const shown = column.querySelector<HTMLElement>('.answer_html');
  const kept = column.querySelector<HTMLInputElement>('input[name="answer_html"]');
  const pencil = row.querySelector<HTMLElement>('.edit_html');
  const host = document.createElement('div');
  host.className = 'qqc-editor-host qqc-option-host';
  input.after(host);
  for (const type of ['click', 'keyup'] as const) host.addEventListener(type, e => e.stopPropagation());
  const start = shown?.innerHTML.trim() || escapeHtml(input.value);
  input.classList.add('qqc-kept-input');
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  // Canvas hides the box when the answer is HTML; kept in the page, it is read either way.
  input.style.removeProperty('display');
  shown?.setAttribute(HIDDEN_ATTR, '');
  pencil?.setAttribute(HIDDEN_ATTR, '');

  const editor = createAnswerEditor(host, {
    content: start,
    label: 'Answer text',
    placeholder: 'Write the answer…  (type / for code, equations and tables)',
    minHeight: 40,
    mathAsText: true,
    onChange: ed => {
      const answer = answerAsCanvasKeeps(ed.canvasHtml());
      input.value = answer.text;
      if (shown) shown.innerHTML = answer.html;
      if (kept) kept.value = answer.html;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
  });
  options.set(row, () => {
    editor.destroy();
    host.remove();
    input.classList.remove('qqc-kept-input');
    input.removeAttribute('tabindex');
    input.removeAttribute('aria-hidden');
    shown?.removeAttribute(HIDDEN_ATTR);
    pencil?.removeAttribute(HIDDEN_ATTR);
  });
}

/**
 * Keeps an editor on each answer that can have one: answers taken away, or whose question is now of a
 * kind without rich answers, lose theirs, and all do while the teacher has chosen Canvas's editor.
 */
function syncOptions() {
  const plain = localStorage.getItem(PLAIN_QUESTION_EDITOR_KEY) === '1';
  for (const [row, drop] of options) {
    if (!plain && row.isConnected && row.closest('.question:is(.multiple_choice_question, .multiple_answers_question)')) continue;
    drop();
    options.delete(row);
  }
  if (!plain) optionRows(document).forEach(enhanceOption);
}

// ---- the page, kept up as Canvas draws more of it ----

/**
 * The exported quiz asks students to turn on the extension before they start. With it on, that notice
 * is hidden (not removed: Canvas's editor may copy the page back) and a short line says all is ready.
 */
export function markNotices(root: ParentNode) {
  for (const head of root.querySelectorAll('strong, b')) {
    if (!head.textContent?.includes(NOTICE_HEAD)) continue;
    if (head.closest('[contenteditable="true"], .mce-content-body, [data-qqc-hidden]')) continue;
    let parts: Element[];
    const box = head.closest(`.${NOTICE_CLASS}`);
    if (box) {
      parts = [box];
    } else {
      // Canvas dropped the box: the notice is its heading's paragraph and those after it, to its last line.
      const first = head.closest('p') ?? head;
      parts = [first];
      for (let next = first.nextElementSibling; next && parts.length < 8; next = next.nextElementSibling) {
        parts.push(next);
        if (next.textContent?.includes(NOTICE_END)) break;
      }
      if (!parts.at(-1)?.textContent?.includes(NOTICE_END)) parts = [first];
    }
    const ready = document.createElement('div');
    ready.className = 'qqc-ready';
    ready.setAttribute('role', 'status');
    ready.innerHTML = '<strong>✓ QTIQuiz Creator is on.</strong> Interactive parts, equations and the answer editor are ready: you can start the quiz.' +
      '<span>Students without the extension see a notice asking them to turn it on first.</span>';
    parts[0]!.before(ready);
    for (const part of parts) part.setAttribute(HIDDEN_ATTR, '');
  }
}

export function enhanceCanvas(options: CanvasOptions) {
  addPageStyle();
  let widgets: Hydrated[] = [];
  // Where a quiz is taken: the look (question cards, the rail, the dock), whose light or dark the
  // interactive parts and the answer editor follow.
  let theme: LookTheme = 'light';
  let code: LookTheme | null = null;
  let kept: LookChoice = { off: false, theme: 'light', code: 'dark' };
  const store: LookStore = options.lookStore ?? { load: async () => kept, save: change => (kept = { ...kept, ...change }) };
  // Where a quiz is edited: its questions' forms get the same look, unless it was turned off ("Show Canvas as it is").
  let editLook: boolean | null = null;
  const look = isTakePage(document)
    ? startLook(document, {
      store,
      onTheme: now => {
        theme = now;
        widgets.forEach(w => w.handle.setTheme(now));
        editors.forEach(e => e.setTheme(now));
      },
      onCode: now => {
        code = now;
        widgets.forEach(w => setCode(w.host, now));
        document.querySelectorAll<HTMLElement>('.qqc-editor-host').forEach(h => setCode(h, now));
      },
    })
    : null;
  // Where Canvas loads MathJax, equations are its to draw; elsewhere (a school that turned it off,
  // New Quizzes' frames) they are drawn here, after a moment, so MathJax always goes first.
  let mathTurn = false;
  const mathJaxHere = () => !!document.querySelector('script[src*="mathjax" i], .MathJax, mjx-container');
  const run = () => {
    widgets = widgets.filter(w => w.host.isConnected);
    const drawn = hydrateWidgets(document, { sandboxUrl: options.sandboxUrl, theme });
    drawn.forEach(w => setCode(w.host, code));
    widgets.push(...drawn);
    markNotices(document);
    addCopyButtons(document);
    if (mathTurn && !mathJaxHere()) drawLeftoverMath(document);
    essayBoxes(document).forEach(t => enhanceEssay(t, widgets, () => theme, () => code));
    questionTextBoxes(document).forEach(enhanceQuestionText);
    dropClosedToggles();
    toggleBoxes(document).forEach(enhanceToggle);
    syncOptions();
    if (editLook !== null && isQuizEditPage(document)) {
      setEditLook(document, editLook);
      if (editLook) showAllQuestions(document);
    }
    look?.refresh();
  };
  run();
  if (!look) {
    void store.load().then(choice => {
      editLook = !choice.off;
      run();
    });
  }
  setTimeout(() => {
    mathTurn = true;
    run();
  }, 1500);
  let queued = false;
  new MutationObserver(records => {
    if (queued) return;
    // Our own drawing changes the page too; only what Canvas adds is looked at again.
    if (records.every(r => (r.target as Element).closest?.('qqc-interactive, .qqc-editor-host, .qqc-ready, .qqc-list-bar, [data-qqc-hidden], .qqc-rail, .qqc-dock, .qqc-panel'))) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      run();
    }, 250);
  }).observe(document.body, { childList: true, subtree: true });
}
