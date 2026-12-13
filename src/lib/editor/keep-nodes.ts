// What the editor shows but does not rewrite: parts of a question it has no way to edit without losing
// something, kept exactly as they came, and saved back exactly so. The export's colored code blocks (with
// their line numbers), interactive parts, pictures and embedded frames. They can be moved and deleted.
// Also: equations written as LaTeX text (\( … \), $$ … $$), read into the editor's own equations.

import { mergeAttributes, Node } from '@tiptap/core';
import { splitMath } from '../math';
import { MARKER_PREFIX } from '../widgets/spec';

/** Where the HTML of a kept part rides in the editor's own HTML, until it is written back as it was. */
export const KEEP_ATTR = 'data-qqc-keep';

/** A block the editor cannot rewrite as it is: the export's colored code, an interactive part, a frame. */
const isMarker = (el: Element) => el.tagName === 'PRE' && !!el.textContent?.includes(MARKER_PREFIX);

function keepableBlock(el: HTMLElement): boolean {
  if (el.matches('iframe, video, audio, object, embed')) return true;
  // An interactive part: its box (with or without the class Canvas may drop), or its marker alone.
  if (el.matches('div.qqc-widget') || isMarker(el)) return true;
  if (el.matches('div') && Array.from(el.children).some(isMarker)) return true;
  // The export's code with line numbers: a box holding a table of numbers and code.
  if (el.matches('div') && el.querySelector(':scope > table pre')) return true;
  // The export's colored code: its words or its box colored inline (the editor's own code is neither).
  if (el.matches('pre') && (el.querySelector('span[style*="color"]') || /background/.test(el.getAttribute('style') ?? ''))) return true;
  return false;
}

function keptView(html: string, inline: boolean) {
  const dom = document.createElement(inline ? 'span' : 'div');
  dom.className = inline ? 'keep-inline' : 'keep';
  dom.contentEditable = 'false';
  const body = document.createElement(inline ? 'span' : 'div');
  body.className = 'keep-body';
  body.innerHTML = html;
  if (!inline) {
    const tag = document.createElement('span');
    tag.className = 'keep-tag';
    const marker = Array.from(body.querySelectorAll('pre')).filter(isMarker);
    tag.textContent = marker.length ? 'Interactive part · kept as it is' : 'Kept as it is';
    // Its marker is code for the extension, not for reading here.
    marker.forEach(pre => pre.remove());
    if (!body.textContent?.trim() && marker.length) body.textContent = 'Students see it working here.';
    dom.append(tag);
  }
  dom.append(body);
  return { dom };
}

export const KeepBlock = Node.create({
  name: 'keepBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { html: { default: '', rendered: false } };
  },
  parseHTML() {
    return [
      { tag: `div[${KEEP_ATTR}]`, priority: 100, getAttrs: el => ({ html: (el as HTMLElement).getAttribute(KEEP_ATTR) ?? '' }) },
      ...['div', 'pre', 'iframe', 'video', 'audio', 'object', 'embed'].map(tag => ({
        tag,
        priority: 90,
        getAttrs: (el: HTMLElement) => (keepableBlock(el) ? { html: el.outerHTML } : false),
      })),
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { [KEEP_ATTR]: node.attrs.html })];
  },
  addNodeView() {
    return ({ node }) => keptView(String(node.attrs.html), false);
  },
});

/** A picture in a line (not an equation, which the editor draws itself). */
export const KeepInline = Node.create({
  name: 'keepInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { html: { default: '', rendered: false } };
  },
  parseHTML() {
    return [
      { tag: `span[${KEEP_ATTR}]`, priority: 100, getAttrs: el => ({ html: (el as HTMLElement).getAttribute(KEEP_ATTR) ?? '' }) },
      { tag: 'img', priority: 40, getAttrs: el => ((el as HTMLElement).classList.contains('equation_image') ? false : { html: (el as HTMLElement).outerHTML }) },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { [KEEP_ATTR]: node.attrs.html })];
  },
  addNodeView() {
    return ({ node }) => keptView(String(node.attrs.html), true);
  },
});

/** Puts each kept part back as it came, in HTML the editor wrote. */
export function restoreKept(body: HTMLElement) {
  body.querySelectorAll(`[${KEEP_ATTR}]`).forEach(el => {
    const template = el.ownerDocument.createElement('template');
    template.innerHTML = el.getAttribute(KEEP_ATTR) ?? '';
    el.replaceWith(template.content);
  });
}

/** Text in which equations are not looked for. */
const NOT_MATH = 'pre, code, script, style, textarea, .qqc-widget, [data-type^="math"], .MathJax, .MathJax_Display, mjx-container, .katex, math';

/**
 * Equations written as LaTeX text (\( … \) in a line, $$ … $$ or \[ … \] on their own), as the export and
 * Canvas's MathJax have them, made into the editor's own equations.
 */
export function latexTextToNodes(html: string): string {
  if (!/\\\(|\\\[|\$\$|\\begin\{/.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(n.parentElement?.closest(NOT_MATH))) texts.push(n as Text);
  }
  for (const text of texts) {
    const parts = splitMath(text.data);
    if (!parts.some(p => 'tex' in p)) continue;
    const pieces = parts.map(part => {
      if ('text' in part) return doc.createTextNode(part.text);
      const el = doc.createElement(part.display ? 'div' : 'span');
      el.setAttribute('data-type', part.display ? 'math-block' : 'math-inline');
      el.setAttribute('data-latex', part.tex);
      return el;
    });
    text.replaceWith(...pieces);
  }
  return doc.body.innerHTML;
}
