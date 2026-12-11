import { escapeHtml } from './html';
import type { RenderCode } from './types';

const INLINE_CODE_STYLE =
  "font-family:Consolas,Menlo,Monaco,'Courier New',monospace;font-size:0.92em;" +
  'background:#f1f1f4;color:#1a1a18;padding:1px 5px;border-radius:4px;';

const FENCE = /```([\w+#.-]*)[^\S\r\n]*\r?\n?([\s\S]*?)```/g;

function plainParagraph(segment: string): string {
  const trimmed = segment.trim();
  if (!trimmed) {
    return '';
  }
  const html = escapeHtml(trimmed)
    .replace(/`([^`\n]+)`/g, (_, code: string) => `<code style="${INLINE_CODE_STYLE}">${code}</code>`)
    .replace(/\r?\n/g, '<br>');
  return `<p>${html}</p>`;
}

/**
 * Text from the quiz JSON as Canvas-safe HTML: paragraphs, `inline code`,
 * and ```lang fenced blocks drawn by `renderCode`. Everything else is escaped.
 */
export function formatRichText(text: string, renderCode: RenderCode, defaultLanguage: string): string {
  let html = '';
  let last = 0;
  for (const match of text.matchAll(FENCE)) {
    html += plainParagraph(text.slice(last, match.index));
    const code = (match[2] ?? '').replace(/\r?\n$/, '');
    html += renderCode(code, match[1] || defaultLanguage);
    last = match.index + match[0].length;
  }
  html += plainParagraph(text.slice(last));
  return html;
}
