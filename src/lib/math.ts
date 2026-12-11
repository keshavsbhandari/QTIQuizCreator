// Equations in quiz text are LaTeX: \( … \) inline, and $$ … $$ (or \[ … \]) on a line of their own.
// A bare \begin{aligned} … \end{aligned} counts as one on its own line too. Canvas draws them with
// MathJax; the preview draws them with KaTeX (see katex-math.ts). Kept free of page code for tests.

import { escapeHtml } from './html';

/** Writes one equation as HTML. `display` is an equation on its own line. */
export type RenderMath = (tex: string, display: boolean) => string;

export type MathPart = { text: string } | { tex: string; display: boolean };

const MATH = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|(\\begin\{([a-zA-Z]+\*?)\}[\s\S]*?\\end\{\5\})/g;

/** Splits text into plain text and equations. */
export function splitMath(text: string): MathPart[] {
  const parts: MathPart[] = [];
  let last = 0;
  for (const match of text.matchAll(MATH)) {
    const tex = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim();
    if (!tex) {
      continue;
    }
    if (match.index > last) {
      parts.push({ text: text.slice(last, match.index) });
    }
    parts.push({ tex, display: match[1] === undefined });
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    parts.push({ text: text.slice(last) });
  }
  return parts;
}

export function hasMath(text: string): boolean {
  return splitMath(text).some(part => 'tex' in part);
}

/** For Canvas: the LaTeX as text, which Canvas's MathJax draws. */
export const latexMath: RenderMath = (tex, display) =>
  display ? `$$${escapeHtml(tex)}$$` : `\\(${escapeHtml(tex)}\\)`;

/**
 * For Canvas: the image its own equation editor makes. Canvas draws the picture from the LaTeX on its
 * server, so it shows even where MathJax is off, and the LaTeX stays in the page for screen readers.
 */
export const equationImageMath: RenderMath = (tex, display) => {
  const src = `/equation_images/${encodeURIComponent(encodeURIComponent(tex))}?scale=1`;
  const img = `<img class="equation_image" title="${escapeHtml(tex)}" src="${escapeHtml(src)}" alt="LaTeX: ${escapeHtml(tex)}" data-equation-content="${escapeHtml(tex)}">`;
  return display ? `<span style="display:block;text-align:center;margin:6px 0;">${img}</span>` : img;
};

// ---- LaTeX the AI forgot to escape in its JSON ----

/**
 * JSON needs every backslash doubled, and the AI sometimes forgets: "\(x\)" is not valid JSON.
 * Doubles each backslash, inside strings, that does not start a JSON escape.
 */
export function repairJsonBackslashes(json: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i]!;
    if (!inString) {
      inString = c === '"';
      out += c;
      continue;
    }
    if (c === '"') {
      inString = false;
      out += c;
    } else if (c === '\\') {
      const next = json[i + 1] ?? '';
      const valid = '"\\/bfnrt'.includes(next) && next !== '' || (next === 'u' && /^[0-9a-fA-F]{4}$/.test(json.slice(i + 2, i + 6)));
      if (valid) {
        out += c + next;
        i++;
      } else {
        out += '\\\\';
      }
    } else {
      out += c;
    }
  }
  return out;
}

// LaTeX commands whose backslash JSON read as a line break, tab or return: \neq, \nu, \theta, \right…
const AFTER_NEWLINE = /\n(?=(?:eq|e|abla|u|ot|eg|i|otin|leq|geq|mid|parallel|subseteq|exists|ewline|cong|sim|leftarrow|rightarrow|Leftarrow|Rightarrow|earrow|warrow|atural|prec|succ)(?![a-zA-Z]))/g;

function fixMath(tex: string): string {
  return tex.replace(/\t(?=[a-zA-Z])/g, '\\t').replace(/\r(?=[a-zA-Z])/g, '\\r').replace(AFTER_NEWLINE, '\\n');
}

/**
 * Puts back LaTeX that JSON turned into control characters: \frac and \begin always (a form feed or
 * backspace is never meant), \times, \right and \neq inside equations. Code blocks are left alone.
 */
export function fixLatexText(text: string): string {
  if (!/[\f\b\t\r\n]/.test(text)) {
    return text;
  }
  const fixed = text.replace(/\f/g, '\\f').replace(/\x08/g, '\\b');
  return fixed.split(/(```[\s\S]*?```)/).map((piece, i) => {
    if (i % 2) {
      return piece;
    }
    return piece
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex: string) => `\\(${fixMath(tex)}\\)`)
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex: string) => `\\[${fixMath(tex)}\\]`)
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => `$$${fixMath(tex)}$$`)
      .replace(/\\begin\{([a-zA-Z]+\*?)\}[\s\S]*?\\end\{\1\}/g, env => fixMath(env));
  }).join('');
}

/** fixLatexText on every string in parsed JSON. */
export function fixLatexDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return fixLatexText(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map(fixLatexDeep) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fixLatexDeep(v)])) as T;
  }
  return value;
}

/** Ready-made equations for the editor: what each looks like, and the LaTeX it puts in. */
export const EQUATION_TEMPLATES: { label: string; tex: string }[] = [
  { label: 'Inline equation', tex: '\\( x^2 + 1 \\)' },
  { label: 'Equation on its own line', tex: '$$ \\frac{a}{b} = c $$' },
  { label: 'Lines lined up at =', tex: '$$\\begin{aligned}\n2x + 3 &= 11 \\\\\n2x &= 8 \\\\\nx &= 4\n\\end{aligned}$$' },
  { label: 'Lines on the left', tex: '$$\\begin{array}{l}\ny = 2x + 1 \\\\\ny - 1 = 2x\n\\end{array}$$' },
  { label: 'Lines centered', tex: '$$\\begin{gathered}\na^2 + b^2 = c^2 \\\\\nc = \\sqrt{a^2 + b^2}\n\\end{gathered}$$' },
  { label: 'Lines on the right', tex: '$$\\begin{array}{r}\n125 \\\\\n+\\ 38 \\\\\n\\hline\n163\n\\end{array}$$' },
  { label: 'System of equations', tex: '$$\\begin{cases}\nx + y = 5 \\\\\n2x - y = 1\n\\end{cases}$$' },
  { label: 'With conditions', tex: '$$f(x) = \\begin{cases}\nx^2 & \\text{if } x \\ge 0 \\\\\n-x & \\text{if } x < 0\n\\end{cases}$$' },
];

/** A table for the editor to start from. */
export const TABLE_TEMPLATE = '| x | f(x) |\n|---|---|\n| 1 | 3 |\n| 2 | 5 |';
