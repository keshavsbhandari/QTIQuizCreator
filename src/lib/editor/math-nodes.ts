// Equations in the answer editor, as Decktly's notes have them: one in the line ($x^2$) and one on
// its own line ($$ … $$). Each is drawn with KaTeX as MathML (no fonts to load, so it draws the
// same on Canvas as in the extension) and opens a small box to edit its LaTeX when pressed.
//
// In the HTML sent to Canvas an equation is Canvas's own equation image (what Canvas's editor
// makes), so graders see it drawn; that HTML is read back into an equation when the answer reopens.

import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import katex from 'katex';

export function drawTex(into: HTMLElement, tex: string, display: boolean) {
  if (!tex.trim()) {
    into.textContent = display ? 'Empty equation: press to write it' : '∅';
    into.classList.add('empty');
    return;
  }
  into.classList.remove('empty');
  try {
    katex.render(tex, into, { displayMode: display, throwOnError: true, strict: 'ignore', trust: false, output: 'mathml' });
    into.classList.remove('bad');
  } catch {
    into.textContent = tex;
    into.classList.add('bad');
    into.title = 'This LaTeX has a mistake';
  }
}

/** LaTeX from an element Canvas or our editor wrote. */
function texOf(el: HTMLElement): string {
  return (
    el.getAttribute('data-latex') ??
    el.getAttribute('data-equation-content') ??
    el.getAttribute('alt')?.replace(/^LaTeX:\s*/, '') ??
    el.getAttribute('title') ??
    ''
  );
}

type Open = (view: EditorView, pos: number, tex: string, display: boolean, anchor: HTMLElement) => void;

/** The box that edits an equation, given by each editor (it owns its popovers): one page can have several. */
const mathBoxes = new WeakMap<EditorView, Open>();
export const setMathBox = (view: EditorView, open: Open) => mathBoxes.set(view, open);

function view(display: boolean) {
  return ({ node, getPos, editor }: { node: PMNode; getPos: () => number | undefined; editor: { view: EditorView; isEditable: boolean } }) => {
    const dom = document.createElement(display ? 'div' : 'span');
    dom.className = display ? 'math-block' : 'math-inline';
    dom.contentEditable = 'false';
    const draw = document.createElement('span');
    dom.append(draw);
    drawTex(draw, String(node.attrs.latex ?? ''), display);
    const open = (e: Event) => {
      if (!editor.isEditable) return;
      e.preventDefault();
      // Not on to the editor, whose "pressed outside the box" would close the box just opened.
      e.stopPropagation();
      const pos = getPos();
      if (pos !== undefined) mathBoxes.get(editor.view)?.(editor.view, pos, String(node.attrs.latex ?? ''), display, dom);
    };
    dom.addEventListener('mousedown', open);
    return {
      dom,
      update(next: PMNode) {
        if (next.type !== node.type) return false;
        node = next;
        drawTex(draw, String(next.attrs.latex ?? ''), display);
        return true;
      },
      selectNode: () => dom.classList.add('picked'),
      deselectNode: () => dom.classList.remove('picked'),
      ignoreMutation: () => true,
      stopEvent: (e: Event) => e.type === 'mousedown',
    };
  };
}

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { latex: { default: '' } };
  },
  parseHTML() {
    return [
      { tag: 'span[data-type="math-inline"]', getAttrs: el => ({ latex: texOf(el as HTMLElement) }) },
      // Canvas's own equation images, in the line.
      { tag: 'img.equation_image', getAttrs: el => ({ latex: texOf(el as HTMLElement) }) },
    ];
  },
  renderHTML({ HTMLAttributes, node }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'math-inline', 'data-latex': node.attrs.latex }), `\\(${node.attrs.latex}\\)`];
  },
  renderText: ({ node }) => `$${node.attrs.latex}$`,
  addNodeView() {
    return view(false) as never;
  },
  addInputRules() {
    // $x^2$ typed in a line becomes an equation (not $$, which starts a block).
    return [
      new InputRule({
        find: /(?<!\$)\$([^$\s][^$]*?)\$$/,
        handler: ({ state, range, match }) => {
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex: match[1] }));
        },
      }),
    ];
  },
});

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { latex: { default: '' } };
  },
  parseHTML() {
    return [
      { tag: 'div[data-type="math-block"]', getAttrs: el => ({ latex: texOf(el as HTMLElement) }) },
      // An equation image on a line of its own, as the export and Canvas's editor center it.
      {
        tag: 'p',
        priority: 60,
        getAttrs: el => {
          const p = el as HTMLElement;
          const imgs = p.querySelectorAll('img.equation_image');
          return imgs.length === 1 && !p.textContent?.trim() && p.childElementCount === 1 ? { latex: texOf(imgs[0] as HTMLElement) } : false;
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes, node }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'math-block', 'data-latex': node.attrs.latex }), `$$${node.attrs.latex}$$`];
  },
  renderText: ({ node }) => `$$${node.attrs.latex}$$`,
  addNodeView() {
    return view(true) as never;
  },
  addInputRules() {
    // $$ then a space on an empty line: an equation block, opened to write.
    return [
      new InputRule({
        find: /^\$\$\s$/,
        handler: ({ state, range }) => {
          const tr = state.tr.delete(range.from, range.to);
          const $pos = tr.doc.resolve(range.from);
          // The empty line becomes the equation.
          tr.replaceRangeWith($pos.before(), $pos.after(), this.type.create({ latex: '' }));
          tr.setMeta('qqcOpenMath', $pos.before());
        },
      }),
    ];
  },
});
