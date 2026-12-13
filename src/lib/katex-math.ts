// Draws the equations in quiz HTML on the page, the way Canvas's MathJax does after import:
// it finds \( … \), $$ … $$, \[ … \] and bare \begin{…} environments in the text and draws each
// with KaTeX, which is bundled with the extension (no code from the web).
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { splitMath } from './math';

const SKIP = 'code, pre, script, style, textarea, .katex';

function draw(tex: string, display: boolean): HTMLElement {
  const holder = document.createElement('span');
  holder.className = display ? 'math display' : 'math';
  katex.render(tex, holder, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, output: 'htmlAndMathml' });
  return holder;
}

/** Draws every equation inside `root`. */
export function typesetMath(root: HTMLElement): void {
  if (!/\\\(|\\\[|\$\$|\\begin\{/.test(root.textContent ?? '')) {
    return;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest(SKIP)) {
      nodes.push(node as Text);
    }
  }
  for (const node of nodes) {
    const parts = splitMath(node.data);
    if (!parts.some(part => 'tex' in part)) {
      continue;
    }
    node.replaceWith(...parts.map(part => ('tex' in part ? draw(part.tex, part.display) : document.createTextNode(part.text))));
  }
}

/** HTML with its equations drawn, for previews. */
export function mathHtml(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html;
  const wrap = document.createElement('div');
  wrap.append(template.content);
  typesetMath(wrap);
  const fragment = document.createDocumentFragment();
  fragment.append(...wrap.childNodes);
  return fragment;
}
