// Colors code blocks while they are written, with the same highlight.js the quiz uses: each block's
// text is highlighted, and the classes on the result are laid over the text as decorations.

import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { highlightCode } from '../highlight';

function decorate(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'codeBlock') return true;
    const text = node.textContent;
    if (!text || text.length > 20_000) return false;
    const { html } = highlightCode(text, String(node.attrs.language || 'auto'));
    const holder = document.createElement('template');
    holder.innerHTML = html;
    let offset = 0;
    const walk = (parent: Node, classes: string[]) => {
      for (const child of Array.from(parent.childNodes)) {
        if (child.nodeType === 3) {
          const len = (child as Text).data.length;
          if (classes.length && len) {
            decorations.push(Decoration.inline(pos + 1 + offset, pos + 1 + offset + len, { class: classes.join(' ') }));
          }
          offset += len;
        } else if (child.nodeType === 1) {
          walk(child, [...classes, ...(child as Element).className.split(/\s+/).filter(Boolean)]);
        }
      }
    };
    walk(holder.content, []);
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

const KEY = new PluginKey('qqcCodeHighlight');

export const CodeHighlight = Extension.create({
  name: 'codeHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: KEY,
        state: {
          init: (_, { doc }) => decorate(doc),
          apply: (tr, old) => (tr.docChanged ? decorate(tr.doc) : old.map(tr.mapping, tr.doc)),
        },
        props: { decorations: state => KEY.getState(state) },
      }),
    ];
  },
});
