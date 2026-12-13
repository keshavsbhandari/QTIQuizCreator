// The editor students write open-ended answers in: on Canvas (in place of its own box) and in the
// app's Try it. It follows Decktly's note editor: a strip of tools, a slash menu of blocks, Markdown
// as you type (# heading, - list, 1. list, > quote, ``` code, $x^2$ equation), equations drawn as
// they are written, colored code, tables and checklists.
//
// Built on TipTap's framework-free core (the engine Decktly's editor uses), in a shadow root so the
// page's styles do not reach it. Everything is bundled; nothing is fetched.

import { Editor, type AnyExtension } from '@tiptap/core';
import { CodeBlock } from '@tiptap/extension-code-block';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { NodeSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import { LANGUAGES } from '../highlight';
import { escapeHtml } from '../html';
import { equationImageMath, latexMath } from '../math';
import { CodeHighlight } from './code-highlight';
import { EDITOR_CSS } from './editor-css';
import { drawTex, MathBlock, MathInline, setMathBox } from './math-nodes';
import { KeepBlock, KeepInline, latexTextToNodes, restoreKept } from './keep-nodes';

export interface AnswerEditorOptions {
  /** HTML to start from: a saved answer, as Canvas or this editor wrote it. */
  content?: string;
  placeholder?: string;
  theme?: 'light' | 'dark';
  /** The label read out for the writing area. */
  label?: string;
  minHeight?: number;
  onChange?: (editor: AnswerEditor) => void;
  /** Tools of the host's own, at the end of the strip (e.g. "Put the explorer's values in"). */
  extraTools?: { label: string; text: string; run: (editor: AnswerEditor) => void }[];
  /**
   * Equations written for Canvas as LaTeX text (\( … \), $$ … $$), which Canvas's MathJax draws, as the
   * export writes them; otherwise as Canvas's equation images.
   */
  mathAsText?: boolean;
}

export interface AnswerEditor {
  /** The answer as HTML Canvas keeps: inline styles, equations as Canvas equation images (or LaTeX text). */
  canvasHtml(): string;
  /** Puts HTML from Canvas in, in place of what is there. */
  setCanvasHtml(html: string): void;
  html(): string;
  text(): string;
  isEmpty(): boolean;
  words(): number;
  /** Puts text in at the end, a paragraph per line. */
  insertText(text: string): void;
  insertCode(code: string, language?: string): void;
  setStatus(text: string, tone?: 'ok' | 'busy' | 'bad'): void;
  setTheme(theme: 'light' | 'dark'): void;
  focus(): void;
  destroy(): void;
  readonly tiptap: Editor;
}

// Icons drawn after Lucide (ISC license), inlined so nothing is fetched.
const I: Record<string, string> = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  bold: '<path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"/>',
  italic: '<line x1="19" x2="10" y1="4" y2="4"/><line x1="14" x2="5" y1="20" y2="20"/><line x1="15" x2="9" y1="4" y2="20"/>',
  underline: '<path d="M6 4v6a6 6 0 0 0 12 0V4"/><line x1="4" x2="20" y1="20" y2="20"/>',
  strike: '<path d="M16 4H9a3 3 0 0 0-2.83 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><line x1="4" x2="20" y1="12" y2="12"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  link: '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>',
  text: '<path d="M13 4v16"/><path d="M17 4v16"/><path d="M19 4H9.5a4.5 4.5 0 0 0 0 9H13"/>',
  bullets: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  numbers: '<path d="M10 12h11"/><path d="M10 18h11"/><path d="M10 6h11"/><path d="M4 10h2"/><path d="M4 6h1v4"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>',
  checks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  quote: '<path d="M17 6H3"/><path d="M21 12H8"/><path d="M21 18H8"/><path d="M3 12v6"/>',
  codeblock: '<path d="m10 9-3 3 3 3"/><path d="m14 15 3-3-3-3"/><rect x="3" y="3" width="18" height="18" rx="2"/>',
  table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
  sigma: '<path d="M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2"/>',
  formula: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 17c2 0 2.8-1 2.8-2.8V10c0-2 1-3.3 3.2-3"/><path d="M9 11.2h5.7"/>',
  rule: '<path d="M5 12h14"/>',
  full: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  sliders: '<path d="M2 4h7M13 4h9M2 12h3M9 12h13M2 20h11M17 20h5"/><circle cx="11" cy="4" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="15" cy="20" r="2"/>',
};
const svg = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[name] ?? ''}</svg>`;

interface Block {
  id: string;
  label: string;
  hint: string;
  icon: string;
  /** Shown in place of an icon (headings). */
  mark?: string;
  words: string;
  run: (e: Editor) => void;
  on?: (e: Editor) => boolean;
}

const BLOCKS: Block[] = [
  { id: 'text', label: 'Text', hint: 'A plain paragraph', icon: 'text', words: 'text paragraph plain', run: e => void e.chain().focus().setParagraph().run(), on: e => e.isActive('paragraph') && !e.isActive('bulletList') && !e.isActive('orderedList') && !e.isActive('taskList') && !e.isActive('blockquote') },
  { id: 'h1', label: 'Heading 1', hint: 'A section', icon: '', mark: 'H1', words: 'heading 1 title h1 section', run: e => void e.chain().focus().toggleHeading({ level: 1 }).run(), on: e => e.isActive('heading', { level: 1 }) },
  { id: 'h2', label: 'Heading 2', hint: 'A part of a section', icon: '', mark: 'H2', words: 'heading 2 h2 subsection', run: e => void e.chain().focus().toggleHeading({ level: 2 }).run(), on: e => e.isActive('heading', { level: 2 }) },
  { id: 'h3', label: 'Heading 3', hint: 'A smaller part', icon: '', mark: 'H3', words: 'heading 3 h3', run: e => void e.chain().focus().toggleHeading({ level: 3 }).run(), on: e => e.isActive('heading', { level: 3 }) },
  { id: 'bullets', label: 'Bulleted list', hint: 'Points in no order', icon: 'bullets', words: 'bullet list points unordered', run: e => void e.chain().focus().toggleBulletList().run(), on: e => e.isActive('bulletList') },
  { id: 'numbers', label: 'Numbered list', hint: 'Steps in order', icon: 'numbers', words: 'numbered list ordered steps', run: e => void e.chain().focus().toggleOrderedList().run(), on: e => e.isActive('orderedList') },
  { id: 'checks', label: 'Checklist', hint: 'Things to tick off', icon: 'checks', words: 'checklist todo task tick', run: e => void e.chain().focus().toggleTaskList().run(), on: e => e.isActive('taskList') },
  { id: 'quote', label: 'Quote', hint: 'Words set apart', icon: 'quote', words: 'quote blockquote cite', run: e => void e.chain().focus().toggleBlockquote().run(), on: e => e.isActive('blockquote') },
  { id: 'code', label: 'Code', hint: 'Code, kept as typed and colored', icon: 'codeblock', words: 'code block snippet program', run: e => void e.chain().focus().toggleCodeBlock().run(), on: e => e.isActive('codeBlock') },
  { id: 'equation', label: 'Equation', hint: 'On its own line, in LaTeX', icon: 'formula', words: 'equation math latex formula block display', run: e => insertMath(e, true) },
  { id: 'inline-math', label: 'Equation in the line', hint: 'LaTeX inside a sentence (or type $x^2$)', icon: 'sigma', words: 'inline math latex equation formula', run: e => insertMath(e, false) },
  { id: 'table', label: 'Table', hint: 'Three by three, to grow', icon: 'table', words: 'table grid rows columns', run: e => void e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { id: 'rule', label: 'Divider', hint: 'A line across the page', icon: 'rule', words: 'divider rule line separator', run: e => void e.chain().focus().setHorizontalRule().run() },
];

/** The blocks a typed slash offers: those whose name or words start with it, then those that hold it. */
function blocksFor(query: string): Block[] {
  const q = query.trim().toLowerCase();
  if (!q) return BLOCKS;
  const starts = BLOCKS.filter(b => b.label.toLowerCase().startsWith(q) || b.words.split(' ').some(w => w.startsWith(q)));
  return [...starts, ...BLOCKS.filter(b => !starts.includes(b) && `${b.label} ${b.words}`.toLowerCase().includes(q))];
}

let pendingMath: { display: boolean } | null = null;
function insertMath(e: Editor, display: boolean) {
  pendingMath = { display };
  const type = display ? 'mathBlock' : 'mathInline';
  e.chain().focus().insertContent({ type, attrs: { latex: '' } }).run();
}

const MATH_CHIPS = ['\\frac{a}{b}', 'x^{2}', 'x_{i}', '\\sqrt{x}', '\\pi', '\\theta', '\\alpha', '\\Delta', '\\sum_{i=1}^{n}', '\\int_{a}^{b}', '\\le', '\\ge', '\\ne', '\\approx', '\\infty', '\\cdot', '\\times', '\\rightarrow', '\\vec{v}', '\\text{ m/s}'];

/** A checklist written for Canvas: "☑ done" / "☐ not yet" (Canvas keeps no checkboxes). Read back here as a checklist. */
const TICK = /^\s*([☐☑])\s?/;
const tickOf = (li: Element) => TICK.exec(li.textContent ?? '')?.[1];
function withoutTick(li: HTMLElement): HTMLElement {
  const copy = li.cloneNode(true) as HTMLElement;
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (n.data.trim()) {
      n.data = n.data.replace(TICK, '');
      break;
    }
  }
  return copy;
}

const CanvasTaskList = TaskList.extend({
  parseHTML() {
    return [
      ...(this.parent?.() ?? []),
      { tag: 'ul', priority: 60, getAttrs: el => (Array.from((el as HTMLElement).children).every(li => li.tagName === 'LI' && tickOf(li)) && (el as HTMLElement).children.length ? {} : false) },
    ];
  },
});
const CanvasTaskItem = TaskItem.extend({
  addAttributes() {
    const parent = (this.parent?.() ?? {}) as Record<string, object>;
    return {
      ...parent,
      checked: {
        ...parent.checked,
        // Ours: data-checked. Written for Canvas: a ☑ at the start.
        parseHTML: (el: HTMLElement) => (el.hasAttribute('data-checked') ? ['', 'true'].includes(el.getAttribute('data-checked')!) : tickOf(el) === '☑'),
      },
    };
  },
  parseHTML() {
    return [
      ...(this.parent?.() ?? []),
      { tag: 'li', priority: 60, getAttrs: el => (tickOf(el as HTMLElement) ? {} : false), contentElement: el => withoutTick(el as HTMLElement) },
    ];
  },
}).configure({ nested: true });

/** The code's language, written on the block so its label shows. */
const LabeledCodeBlock = CodeBlock.extend({
  renderHTML({ node, HTMLAttributes }) {
    const lang = String(node.attrs.language || '');
    return ['pre', { ...HTMLAttributes, 'data-language': lang && lang !== 'auto' ? lang : '' }, ['code', { class: lang ? `language-${lang}` : null }, 0]];
  },
});

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const CANVAS_PRE = "background:#f6f8fa;color:#24292f;border:1px solid #d0d7de;border-radius:8px;padding:10px 12px;font-family:Consolas,Menlo,Monaco,'Courier New',monospace;font-size:13px;line-height:1.5;white-space:pre;overflow-x:auto;";
const CANVAS_CELL = 'border:1px solid #c7c7cf;padding:5px 10px;vertical-align:top;';

/** The editor's HTML as Canvas keeps it. Parts kept as they came go back exactly so. */
export function toCanvasHtml(html: string, mathAsText = false): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const body = doc.body;
  body.querySelectorAll('span[data-type="math-inline"]').forEach(el => {
    const tex = el.getAttribute('data-latex') ?? '';
    el.outerHTML = mathAsText ? latexMath(tex, false) : equationImageMath(tex, false);
  });
  body.querySelectorAll('div[data-type="math-block"]').forEach(el => {
    const tex = el.getAttribute('data-latex') ?? '';
    el.outerHTML = mathAsText ? `<p>${latexMath(tex, true)}</p>` : `<p style="text-align:center;">${equationImageMath(tex, false)}</p>`;
  });
  body.querySelectorAll('pre').forEach(pre => {
    pre.setAttribute('style', CANVAS_PRE);
    pre.removeAttribute('data-language');
  });
  body.querySelectorAll('table').forEach(t => {
    t.setAttribute('style', 'border-collapse:collapse;margin:8px 0;');
    t.querySelector('colgroup')?.remove();
  });
  body.querySelectorAll('td, th').forEach(c => {
    const p = c.querySelectorAll(':scope > p');
    if (p.length === 1) p[0]!.replaceWith(...Array.from(p[0]!.childNodes));
    c.setAttribute('style', CANVAS_CELL + (c.tagName === 'TH' ? 'background:#f1f1f5;font-weight:600;text-align:left;' : ''));
    ['colspan', 'rowspan'].forEach(a => c.getAttribute(a) === '1' && c.removeAttribute(a));
    c.removeAttribute('colwidth');
  });
  body.querySelectorAll('ul[data-type="taskList"]').forEach(ul => {
    ul.removeAttribute('data-type');
    ul.setAttribute('style', 'list-style:none;padding-left:0.3em;');
    ul.querySelectorAll(':scope > li').forEach(li => {
      const mark = li.getAttribute('data-checked') === 'true' ? '☑' : '☐';
      const content = li.querySelector(':scope > div');
      li.replaceChildren(...Array.from(content?.childNodes ?? []));
      const first = li.querySelector('p') ?? li;
      first.prepend(`${mark} `);
      li.removeAttribute('data-checked');
      li.removeAttribute('data-type');
    });
  });
  body.querySelectorAll('a').forEach(a => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  body.querySelectorAll('p:empty').forEach(p => p.remove());
  restoreKept(body);
  return body.innerHTML;
}

export function createAnswerEditor(host: HTMLElement, options: AnswerEditorOptions = {}): AnswerEditor {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  root.replaceChildren();
  host.dataset.theme = options.theme ?? 'light';
  const shell = h('div', { className: 'ed' });
  const bar = h('div', { className: 'bar', role: 'toolbar' });
  bar.setAttribute('aria-label', 'Writing tools');
  const scroll = h('div', { className: 'scroll' });
  const mount = h('div');
  scroll.append(mount);
  const words = h('span');
  const status = h('span', { className: 'status' });
  const hint = h('span', { className: 'hint' });
  hint.innerHTML = 'Type <b>/</b> for blocks · <b>$x^2$</b> for math · <b>```</b> for code';
  const foot = h('div', { className: 'foot' }, words, h('span', { className: 'grow' }), hint, status);
  shell.append(bar, scroll, foot);
  root.append(h('style', { textContent: EDITOR_CSS }), shell);
  scroll.style.setProperty('--min-h', `${options.minHeight ?? 180}px`);

  let api: AnswerEditor;
  const wordCount = (): number => (editor.storage as { characterCount?: { words?: () => number } }).characterCount?.words?.() ?? 0;
  const editor = new Editor({
    element: mount,
    injectCSS: false,
    content: latexTextToNodes(options.content || ''),
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        link: { openOnClick: false, autolink: true, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } },
      }),
      LabeledCodeBlock.configure({ defaultLanguage: null }),
      CodeHighlight,
      CanvasTaskList,
      CanvasTaskItem,
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: options.placeholder ?? 'Write your answer…  (type / for headings, lists, code, equations and tables)' }),
      CharacterCount,
      MathInline,
      MathBlock,
      KeepBlock,
      KeepInline,
    ] as AnyExtension[],
    editorProps: {
      attributes: { 'aria-label': options.label ?? 'Your answer', 'aria-multiline': 'true', role: 'textbox', spellcheck: 'true' },
      handleKeyDown: (_view, event) => slashKey(event),
    },
    onTransaction: ({ transaction }) => {
      const openAt = transaction.getMeta('qqcOpenMath');
      if (typeof openAt === 'number') queueMicrotask(() => openMathAt(openAt));
      refresh();
    },
    onSelectionUpdate: () => refresh(),
    onUpdate: () => options.onChange?.(api),
    onFocus: () => refresh(),
    onBlur: () => setTimeout(() => !root.activeElement && closeSlash(), 120),
  });

  // ---- the tool strip ----
  const tools: { b: HTMLButtonElement; on?: () => boolean; off?: () => boolean }[] = [];
  const tool = (label: string, icon: string, run: () => void, on?: () => boolean, off?: () => boolean, mark?: string) => {
    const b = h('button', { type: 'button', className: 'tool', title: label });
    b.setAttribute('aria-label', label);
    if (mark) b.textContent = mark;
    else b.innerHTML = svg(icon);
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', run);
    bar.append(b);
    tools.push({ b, on, off });
    return b;
  };
  const sep = () => bar.append(h('span', { className: 'sep' }));
  const block = (id: string) => BLOCKS.find(b => b.id === id)!;

  tool('Undo (Ctrl+Z)', 'undo', () => editor.chain().focus().undo().run(), undefined, () => !editor.can().undo());
  tool('Redo (Ctrl+Shift+Z)', 'redo', () => editor.chain().focus().redo().run(), undefined, () => !editor.can().redo());
  sep();
  for (const id of ['text', 'h1', 'h2', 'h3', 'bullets', 'numbers', 'checks', 'quote', 'code']) {
    const b = block(id);
    tool(b.label, b.icon, () => b.run(editor), b.on && (() => b.on!(editor)), undefined, b.mark);
  }
  sep();
  tool('Bold (Ctrl+B)', 'bold', () => editor.chain().focus().toggleBold().run(), () => editor.isActive('bold'));
  tool('Italic (Ctrl+I)', 'italic', () => editor.chain().focus().toggleItalic().run(), () => editor.isActive('italic'));
  tool('Underline (Ctrl+U)', 'underline', () => editor.chain().focus().toggleUnderline().run(), () => editor.isActive('underline'));
  tool('Strike through', 'strike', () => editor.chain().focus().toggleStrike().run(), () => editor.isActive('strike'));
  tool('Code in a line', 'code', () => editor.chain().focus().toggleCode().run(), () => editor.isActive('code'));
  const linkBtn = tool('Link', 'link', () => openLinkBox(linkBtn), () => editor.isActive('link'));
  sep();
  tool('Equation in the line', 'sigma', () => insertMath(editor, false));
  tool('Equation on its own line', 'formula', () => insertMath(editor, true));
  tool('Table', 'table', () => block('table').run(editor), () => editor.isActive('table'));
  tool('Divider', 'rule', () => block('rule').run(editor));
  const context = h('span', { className: 'cells' });
  context.hidden = true;
  bar.append(context);
  for (const extra of options.extraTools ?? []) {
    const b = h('button', { type: 'button', className: 'cell', textContent: extra.text, title: extra.label });
    b.setAttribute('aria-label', extra.label);
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', () => extra.run(api));
    bar.append(b);
  }
  bar.append(h('span', { className: 'grow' }));
  const full = tool('Full screen (Esc leaves)', 'full', () => toggleFull(), () => host.classList.contains('full'));
  const toggleFull = (on = !host.classList.contains('full')) => {
    host.classList.toggle('full', on);
    full.setAttribute('aria-pressed', String(on));
    editor.commands.focus();
  };
  shell.addEventListener('keydown', e => {
    if (e.key === 'Escape' && host.classList.contains('full') && !slash && !root.querySelector('.pop')) toggleFull(false);
  });

  const cell = (label: string, run: () => void) => {
    const b = h('button', { type: 'button', className: 'cell', textContent: label });
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', run);
    return b;
  };
  let contextKey = '';
  const drawContext = () => {
    const inTable = editor.isActive('table');
    const inCode = editor.isActive('codeBlock');
    const key = inTable ? 'table' : inCode ? `code:${editor.getAttributes('codeBlock').language ?? ''}` : '';
    if (key === contextKey) return;
    contextKey = key;
    context.hidden = !key;
    if (inTable) {
      context.replaceChildren(
        cell('Row +', () => editor.chain().focus().addRowAfter().run()),
        cell('Column +', () => editor.chain().focus().addColumnAfter().run()),
        cell('Row −', () => editor.chain().focus().deleteRow().run()),
        cell('Column −', () => editor.chain().focus().deleteColumn().run()),
        cell('Remove table', () => editor.chain().focus().deleteTable().run()),
      );
    } else if (inCode) {
      const lang = String(editor.getAttributes('codeBlock').language || '');
      const b = cell(`Language: ${LANGUAGES.find(l => l.id === lang)?.label ?? (lang || 'detect')}`, () => openLanguageBox(b));
      context.replaceChildren(b);
    }
  };

  const refresh = () => {
    for (const t of tools) {
      if (t.on) t.b.setAttribute('aria-pressed', String(t.on()));
      if (t.off) t.b.disabled = t.off();
    }
    drawContext();
    const n = wordCount();
    words.textContent = `${n} word${n === 1 ? '' : 's'}`;
    updateSlash();
  };

  // ---- popovers: an equation, a link, a code language ----
  let pop: HTMLElement | null = null;
  const closePop = (refocus = true) => {
    pop?.remove();
    pop = null;
    if (refocus) editor.commands.focus();
  };
  const place = (box: HTMLElement, anchor: Element) => {
    const a = anchor.getBoundingClientRect();
    const s = scroll.getBoundingClientRect();
    box.style.top = `${a.bottom - s.top + 6}px`;
    box.style.left = `${Math.max(8, Math.min(a.left - s.left, s.width - Math.min(420, s.width * 0.92) - 8))}px`;
  };
  const anchorOutside = (anchor: Element) => (bar.contains(anchor) ? scroll.firstElementChild ?? anchor : anchor);

  function openMathAt(pos: number) {
    const node = editor.state.doc.nodeAt(pos);
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
    if (!node || !dom || !/^math/.test(node.type.name)) return;
    openMath(editor.view, pos, String(node.attrs.latex ?? ''), node.type.name === 'mathBlock', dom);
  }

  const openMath = (view: EditorView, pos: number, tex: string, display: boolean, anchor: HTMLElement) => {
    closePop(false);
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    const area = h('textarea', { value: tex, rows: display ? 3 : 2, spellcheck: false, placeholder: display ? 'e.g. R = \\frac{v_0^2 \\sin 2\\theta}{g}' : 'e.g. x^2 + 1' });
    area.setAttribute('aria-label', 'LaTeX');
    const preview = h('div', { className: 'preview' });
    const draw = () => drawTex(preview, area.value, display);
    draw();
    const chips = h('div', { className: 'chips' }, ...MATH_CHIPS.map(c => {
      const b = h('button', { type: 'button', textContent: c.replace(/\{[a-z0-9=]*\}/g, '{}') });
      b.title = c;
      b.addEventListener('mousedown', e => e.preventDefault());
      b.addEventListener('click', () => {
        area.setRangeText(c, area.selectionStart, area.selectionEnd, 'end');
        area.focus();
        draw();
      });
      return b;
    }));
    const done = h('button', { type: 'button', className: 'go', textContent: 'Done' });
    const remove = h('button', { type: 'button', className: 'del', textContent: 'Remove' });
    const commit = () => {
      const latex = area.value.trim();
      const node = editor.state.doc.nodeAt(pos);
      if (node && /^math/.test(node.type.name)) {
        const tr = editor.state.tr;
        if (latex) tr.setNodeMarkup(pos, undefined, { latex });
        else tr.delete(pos, pos + node.nodeSize);
        editor.view.dispatch(tr);
      }
      closePop();
      if (latex) editor.commands.setTextSelection(Math.min(pos + 1, editor.state.doc.content.size));
    };
    done.addEventListener('click', commit);
    remove.addEventListener('click', () => {
      area.value = '';
      commit();
    });
    area.addEventListener('input', draw);
    area.addEventListener('keydown', e => {
      e.stopPropagation();
      // In the line, Enter is done; on its own line, Enter is a new line and Ctrl+Enter is done.
      if (e.key === 'Enter' && (display ? e.ctrlKey || e.metaKey : !e.shiftKey)) {
        e.preventDefault();
        commit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        // A new equation left empty goes; an old one keeps what it had.
        if (!tex) {
          area.value = '';
          commit();
        } else {
          closePop();
        }
      }
    });
    pop = h('div', { className: 'pop', role: 'dialog' },
      h('label', { textContent: display ? 'Equation (LaTeX) · Ctrl+Enter when done' : 'Equation (LaTeX) · Enter when done' }), area, chips, preview,
      h('div', { className: 'acts' }, h('span', { textContent: 'Drawn as you type' }), remove, done));
    pop.setAttribute('aria-label', 'Edit the equation');
    scroll.append(pop);
    place(pop, anchor);
    area.focus();
    area.select();
  };
  setMathBox(editor.view, openMath);

  // A new equation from the strip or the slash menu opens to be written.
  editor.on('transaction', ({ transaction }) => {
    if (!pendingMath || !transaction.docChanged) return;
    const want = pendingMath.display ? 'mathBlock' : 'mathInline';
    pendingMath = null;
    let at = -1;
    const near = editor.state.selection.from;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === want && !node.attrs.latex && (at < 0 || Math.abs(pos - near) < Math.abs(at - near))) at = pos;
    });
    if (at >= 0) queueMicrotask(() => openMathAt(at));
  });

  const openLinkBox = (anchor: Element) => {
    closePop(false);
    const had = String(editor.getAttributes('link').href ?? '');
    const input = h('input', { type: 'url', value: had, placeholder: 'https://…' });
    input.setAttribute('aria-label', 'Link address');
    const done = h('button', { type: 'button', className: 'go', textContent: 'Done' });
    const remove = h('button', { type: 'button', className: 'del', textContent: 'Remove link' });
    const commit = () => {
      const href = input.value.trim();
      const chain = editor.chain().focus().extendMarkRange('link');
      if (href && /^(https?:|mailto:)/i.test(href)) chain.setLink({ href }).run();
      else if (href) chain.setLink({ href: `https://${href}` }).run();
      else chain.unsetLink().run();
      closePop();
    };
    done.addEventListener('click', commit);
    remove.addEventListener('click', () => {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      closePop();
    });
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') (e.preventDefault(), commit());
      if (e.key === 'Escape') (e.preventDefault(), closePop());
    });
    pop = h('div', { className: 'pop', role: 'dialog' }, h('label', { textContent: 'Link' }), input, h('div', { className: 'acts' }, h('span'), had ? remove : '', done));
    scroll.append(pop);
    place(pop, anchorOutside(anchor));
    input.focus();
  };

  const openLanguageBox = (anchor: Element) => {
    closePop(false);
    const select = h('select');
    select.setAttribute('aria-label', 'Language of the code');
    for (const l of LANGUAGES) select.append(h('option', { value: l.id === 'auto' ? '' : l.id, textContent: l.label }));
    select.value = String(editor.getAttributes('codeBlock').language || '');
    select.addEventListener('change', () => {
      editor.chain().focus().updateAttributes('codeBlock', { language: select.value || null }).run();
      closePop();
    });
    select.addEventListener('keydown', e => (e.stopPropagation(), e.key === 'Escape' && closePop()));
    pop = h('div', { className: 'pop', role: 'dialog' }, h('label', { textContent: 'Language' }), select);
    scroll.append(pop);
    place(pop, anchorOutside(anchor));
    select.focus();
  };

  root.addEventListener('mousedown', e => {
    if (pop && !e.composedPath().includes(pop)) closePop(false);
  });

  // ---- the slash menu ----
  let slash: { from: number; to: number; query: string } | null = null;
  let closedAt: number | null = null;
  let pick = 0;
  const menu = h('div', { className: 'menu', role: 'listbox' });
  menu.setAttribute('aria-label', 'Blocks');

  function closeSlash() {
    slash = null;
    menu.remove();
  }
  function updateSlash() {
    const { state } = editor;
    const { $from, empty } = state.selection;
    if (!editor.isFocused || !empty || $from.parent.type.name === 'codeBlock') return closeSlash();
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
    const m = /(?:^|\s)\/([A-Za-z0-9 ]{0,24})$/.exec(before);
    if (!m || m[1]!.endsWith('  ')) return closeSlash();
    const from = $from.pos - m[1]!.length - 1;
    if (closedAt === from) return closeSlash();
    closedAt = null;
    if (slash?.query !== m[1]) pick = 0;
    slash = { from, to: $from.pos, query: m[1]! };
    drawSlash();
  }
  function drawSlash() {
    if (!slash) return;
    const items = blocksFor(slash.query);
    pick = Math.min(pick, Math.max(0, items.length - 1));
    menu.replaceChildren(
      ...(items.length
        ? items.map((b, i) => {
          const row = h('button', { type: 'button', className: 'row', role: 'option' });
          row.setAttribute('aria-selected', String(i === pick));
          const ic = h('span', { className: 'ic' });
          if (b.mark) ic.textContent = b.mark;
          else ic.innerHTML = svg(b.icon);
          row.append(ic, h('span', {}, h('b', { textContent: b.label }), h('small', { textContent: b.hint })));
          row.addEventListener('mousedown', e => e.preventDefault());
          row.addEventListener('click', () => take(b));
          return row;
        })
        : [h('p', { className: 'none', textContent: 'No block is called that.' })]),
    );
    if (!menu.isConnected) scroll.append(menu);
    const at = editor.view.coordsAtPos(slash.from);
    const s = scroll.getBoundingClientRect();
    menu.style.top = `${at.bottom - s.top + 6}px`;
    menu.style.left = `${Math.max(8, Math.min(at.left - s.left, s.width - 280))}px`;
    menu.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function take(b: Block) {
    if (!slash) return;
    const { from, to } = slash;
    closeSlash();
    editor.chain().focus().deleteRange({ from, to }).run();
    b.run(editor);
  }
  function slashKey(e: KeyboardEvent): boolean {
    if (!slash) return false;
    const items = blocksFor(slash.query);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length);
      drawSlash();
      return true;
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && items.length) {
      take(items[pick]!);
      return true;
    }
    if (e.key === 'Escape') {
      closedAt = slash.from;
      closeSlash();
      return true;
    }
    return false;
  }

  api = {
    canvasHtml: () => (editor.isEmpty ? '' : toCanvasHtml(editor.getHTML(), options.mathAsText)),
    setCanvasHtml: html => void editor.commands.setContent(latexTextToNodes(html)),
    html: () => editor.getHTML(),
    text: () => editor.getText(),
    isEmpty: () => editor.isEmpty,
    words: () => wordCount(),
    insertText(text) {
      const paragraphs = text.split(/\n/).map(line => (line.trim() ? `<p>${escapeHtml(line)}</p>` : '')).join('');
      editor.chain().focus('end').insertContent(paragraphs).run();
    },
    insertCode(code, language = '') {
      editor.chain().focus('end').insertContent({ type: 'codeBlock', attrs: { language: language || null }, content: code ? [{ type: 'text', text: code }] : [] }).run();
    },
    setStatus(text, tone = 'ok') {
      status.textContent = text;
      status.style.setProperty('--status', tone === 'busy' ? '#d29922' : tone === 'bad' ? '#c0392b' : '#22a06b');
    },
    setTheme: theme => (host.dataset.theme = theme),
    focus: () => editor.commands.focus(),
    destroy() {
      editor.destroy();
      root.replaceChildren();
    },
    tiptap: editor,
  };
  refresh();
  return api;
}
