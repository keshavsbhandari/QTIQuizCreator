import { escapeHtml } from './html';
import { latexMath, splitMath, type RenderMath } from './math';
import type { RenderCode } from './types';

const INLINE_CODE_STYLE =
  "font-family:Consolas,Menlo,Monaco,'Courier New',monospace;font-size:0.92em;" +
  'background:#f1f1f4;color:#1a1a18;padding:1px 5px;border-radius:4px;';

const CELL_STYLE = 'border:1px solid #c7c7cf;padding:5px 12px;';
const HEAD_STYLE = `${CELL_STYLE}background:#f1f1f5;color:#1a1a18;font-weight:600;`;
const TABLE_STYLE = 'border-collapse:collapse;margin:8px 0;';

const FENCE = /```([\w+#.-]*)[^\S\r\n]*\r?\n?([\s\S]*?)```/g;
const INLINE_CODE = /`([^`\n]+)`/g;
/** Stand-ins for pieces already made into HTML, so escaping and line breaks leave them alone. */
const MARK = /(\d+)/g;
const DISPLAY_MARK = /(?:<br>)*(\d+)(?:<br>)*/g;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function cells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'));
}

/** A Markdown table: a header row, a |---| row, then the rows. Styled inline, which Canvas keeps. */
function table(lines: string[], inline: (text: string) => string): string {
  const head = cells(lines[0]!);
  const align = cells(lines[1]!).map(rule => (rule.startsWith(':') && rule.endsWith(':') ? 'center' : rule.endsWith(':') ? 'right' : 'left'));
  const width = head.length;
  const cell = (tag: 'th' | 'td', text: string, i: number) =>
    `<${tag} style="${tag === 'th' ? HEAD_STYLE : CELL_STYLE}text-align:${align[i] ?? 'left'};">${inline(text)}</${tag}>`;
  const rows = lines.slice(2).map(line => {
    const row = cells(line).slice(0, width);
    while (row.length < width) row.push('');
    return `<tr>${row.map((text, i) => cell('td', text, i)).join('')}</tr>`;
  });
  return `<table style="${TABLE_STYLE}"><thead><tr>${head.map((text, i) => cell('th', text, i)).join('')}</tr></thead>` +
    `<tbody>${rows.join('')}</tbody></table>`;
}

function plainSegment(segment: string, renderMath: RenderMath): string {
  if (!segment.trim()) {
    return '';
  }
  const made: string[] = [];
  const keep = (html: string, display = false) => `${made.push(html) - 1}${display ? '' : ''}`;
  // Inline code first (it may hold anything), then equations.
  let text = segment.replace(INLINE_CODE, (_, code: string) => keep(`<code style="${INLINE_CODE_STYLE}">${escapeHtml(code)}</code>`));
  text = splitMath(text).map(part => ('tex' in part ? keep(renderMath(part.tex, part.display), part.display) : part.text)).join('');

  const restore = (html: string): string =>
    html.replace(/(\d+)[]/g, (_, n: string) => made[Number(n)] ?? '');
  const inline = (piece: string) => restore(escapeHtml(piece));
  const paragraph = (lines: string[]) => {
    const body = lines.join('\n').trim();
    if (!body) {
      return '';
    }
    // An equation on its own line needs no line breaks around it.
    const html = escapeHtml(body).replace(/\r?\n/g, '<br>').replace(DISPLAY_MARK, '$1');
    return `<p>${restore(html)}</p>`;
  };

  const lines = text.split(/\r?\n/);
  let html = '';
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.includes('|') && TABLE_RULE.test(lines[i + 1] ?? '') && lines[i + 1]!.includes('|')) {
      let end = i + 2;
      while (end < lines.length && lines[end]!.includes('|') && lines[end]!.trim()) end++;
      html += paragraph(lines.slice(start, i)) + table(lines.slice(i, end), inline);
      start = end;
      i = end - 1;
    }
  }
  return html + paragraph(lines.slice(start));
}

/**
 * Text from the quiz JSON as Canvas-safe HTML: paragraphs, `inline code`, ```lang fenced blocks drawn
 * by `renderCode`, Markdown tables, and equations drawn by `renderMath` (by default as LaTeX for
 * Canvas's MathJax). Everything else is escaped.
 */
export function formatRichText(text: string, renderCode: RenderCode, defaultLanguage: string, renderMath: RenderMath = latexMath): string {
  let html = '';
  let last = 0;
  for (const match of text.matchAll(FENCE)) {
    html += plainSegment(text.slice(last, match.index), renderMath);
    const code = (match[2] ?? '').replace(/\r?\n$/, '');
    html += renderCode(code, match[1] || defaultLanguage);
    last = match.index + match[0].length;
  }
  html += plainSegment(text.slice(last), renderMath);
  return html;
}
