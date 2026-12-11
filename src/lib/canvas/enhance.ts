// What the extension does on Canvas pages, for students taking a quiz and teachers building one:
// - draws the interactive parts written into questions (explorers, data, code, pages);
// - draws equations Canvas left as LaTeX text, and gives code blocks a Copy button;
// - swaps the box for an essay (open-ended) answer for the answer editor, which writes into
//   Canvas's own box as it goes, so Canvas saves and submits the answer exactly as before.
// Nothing is sent anywhere: the page's own form does the saving.

import katex from 'katex';
import { createAnswerEditor, type AnswerEditor } from '../editor/answer-editor';
import { splitMath } from '../math';
import { hydrateWidgets, HYDRATE_CSS, HIDDEN_ATTR, type Hydrated } from '../widgets/hydrate';
import { setEditLook } from './edit-look';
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
 * Puts the answer editor over a question's text, as you would see it: equations drawn, code colored,
 * tables and lists as they are. It writes back to Canvas's editor as you type, so Canvas's own
 * "Update Question" saves it; equations go back as LaTeX text, as the export writes them.
 */
function enhanceQuestionText(textarea: HTMLTextAreaElement) {
  if (textarea.dataset.qqcQuestion !== undefined) return;
  textarea.dataset.qqcQuestion = '';
  const form = textarea.closest('form');
  // Canvas draws its editor with React into .question_content_mount: ours goes before that, not in it.
  const canvasBox = textarea.closest<HTMLElement>('.question_content_mount')
    ?? textarea.closest<HTMLElement>('.rce-wrapper, .ic-RichContentEditor')
    ?? textarea;
  const host = document.createElement('div');
  host.className = 'qqc-editor-host qqc-question-host';
  const switcher = document.createElement('button');
  switcher.type = 'button';
  switcher.className = 'qqc-switch';
  canvasBox.before(host, switcher);

  const plain = () => localStorage.getItem(PLAIN_QUESTION_EDITOR_KEY) === '1';
  const showOurs = (ours: boolean) => {
    host.toggleAttribute(HIDDEN_ATTR, !ours);
    canvasBox.toggleAttribute(HIDDEN_ATTR, ours);
    switcher.textContent = ours ? 'Edit the HTML in Canvas’s editor instead' : 'Edit as students see it';
  };

  let timer: number | undefined;
  let pending = false;
  let editor: AnswerEditor | undefined;
  const write = () => {
    clearTimeout(timer);
    pending = false;
    if (!editor || host.hasAttribute(HIDDEN_ATTR)) return;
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
  // "Update Question" pressed straight after typing: Canvas reads its editor there and then, so the
  // question is held a moment while what was typed reaches Canvas's editor, then sent on.
  document.addEventListener('submit', e => {
    if (!form || e.target !== form || !form.isConnected || !pending) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    write();
    const by = (e as SubmitEvent).submitter;
    setTimeout(() => form.requestSubmit(by && form.contains(by) ? by as HTMLButtonElement : undefined), 60);
  }, true);

  void (async () => {
    const start = (await getCanvasEditor(textarea.id)) || textarea.value || '';
    editor = createAnswerEditor(host, {
      content: start,
      label: 'Question text',
      placeholder: 'Write the question…  (type / for headings, lists, code, equations and tables)',
      minHeight: 160,
      mathAsText: true,
      onChange: sync,
    });
    showOurs(!plain());
    switcher.addEventListener('click', async () => {
      const toOurs = host.hasAttribute(HIDDEN_ATTR);
      localStorage.setItem(PLAIN_QUESTION_EDITOR_KEY, toOurs ? '0' : '1');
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
    if (editLook !== null && document.querySelector('.question_holder > form.question_form')) setEditLook(document, editLook);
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
    if (records.every(r => (r.target as Element).closest?.('qqc-interactive, .qqc-editor-host, .qqc-ready, [data-qqc-hidden], .qqc-rail, .qqc-dock, .qqc-panel'))) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      run();
    }, 250);
  }).observe(document.body, { childList: true, subtree: true });
}
