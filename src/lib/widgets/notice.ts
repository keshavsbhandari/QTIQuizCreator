// The notice at the top of an exported quiz that asks students to turn on the extension before they
// start. Canvas shows a quiz's description on the page with "Take the Quiz" and above the questions,
// and runs no scripts in it, so the notice is plain HTML with inline styles. With the extension on,
// the Canvas content script hides it and shows a short "ready" line in its place.

import { escapeHtml } from '../html';
import { DECKTLY_URL, POWERED_TEXT } from '../decktly';
import type { Quiz } from '../types';

/** When the exported quiz carries the notice. */
export type StudentNotice = 'auto' | 'always' | 'never';

export const NOTICE_CLASS = 'qqc-notice';
/** The notice's heading; the content script finds the notice by it. */
export const NOTICE_HEAD = 'Before you start: turn on the QTIQuiz Creator extension';
/** The last line of the notice, so it can be found whole even if Canvas drops its box. */
export const NOTICE_END = 'This box is from QTIQuiz Creator.';
/** Where students find the extension when the teacher gives no link of their own. */
export const DEFAULT_EXTENSION_LINK = 'https://chromewebstore.google.com/detail/qtiquiz-creator/glhjhfoglpmmmigpafjgpfoedkophico';

// The same test as quiz.ts's isOpen, here so the Canvas content script does not pull in the quiz reader.
const isOpen = (q: { options: unknown[] }) => q.options.length === 0;

const countOf = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Whether the quiz has what only the extension draws: interactive parts or written answers. */
export function quizWantsExtension(quiz: Quiz): boolean {
  return quiz.questions.some(q => q.interactive || isOpen(q));
}

export function includeNotice(quiz: Quiz, notice: StudentNotice | undefined): boolean {
  if (notice === 'never') return false;
  return notice === 'always' || quizWantsExtension(quiz);
}

/** What the quiz holds that the extension draws, in words for students. */
export function noticeReason(quiz: Quiz): string {
  const interactive = quiz.questions.filter(q => q.interactive).length;
  const written = quiz.questions.filter(isOpen).length;
  const parts = [
    interactive ? `${countOf(interactive, 'interactive part')} to explore` : '',
    written ? `${countOf(written, 'written answer')}, with an editor for equations, code and lists` : '',
  ].filter(Boolean);
  return parts.length ? `This quiz has ${parts.join(' and ')}.` : 'This quiz is made to be taken with it.';
}

/** The notice as HTML for the quiz's description. `link` is where students get the extension. */
export function studentNoticeHtml(quiz: Quiz, link = DEFAULT_EXTENSION_LINK): string {
  const href = /^https:\/\//.test(link.trim()) ? link.trim() : DEFAULT_EXTENSION_LINK;
  const p = 'margin:0 0 8px;';
  return `<div class="${NOTICE_CLASS}" style="border:2px solid #d97706;border-radius:10px;padding:14px 16px;margin:0 0 14px;background:#fffbeb;color:#3b2a06;">` +
    `<p style="${p}font-size:1.05em;"><strong>⚠ ${escapeHtml(NOTICE_HEAD)}</strong></p>` +
    `<p style="${p}">${escapeHtml(noticeReason(quiz))} They work in Chrome (or Edge or Brave) with the free QTIQuiz Creator extension turned on. Without it, interactive parts show only a short note, and equations, code and the answer boxes may not look right.</p>` +
    `<ol style="margin:0 0 8px;padding-left:22px;">` +
    `<li>Open this quiz in Chrome, Edge or Brave on a computer.</li>` +
    `<li>Install <a href="${escapeHtml(href)}" target="_blank" rel="noopener">QTIQuiz Creator</a> and make sure it is turned on. If this page's address does not end in instructure.com, also click its icon in Chrome's toolbar and turn it on for your school's Canvas.</li>` +
    `<li>Reload this page. When this box turns into a green “QTIQuiz Creator is on” line, start the quiz.</li>` +
    `</ol>` +
    `<p style="margin:0;font-size:0.85em;color:#6b5a2c;">${escapeHtml(NOTICE_END)} It goes away by itself once the extension is on. <a href="${DECKTLY_URL}" target="_blank" rel="noopener" style="color:#6b5a2c;">${POWERED_TEXT}</a></p>` +
    `</div>`;
}
