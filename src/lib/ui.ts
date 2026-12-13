// Page helpers shared by the full page and the side panel.

import { typesetMath } from './katex-math';
import { buildQtiZip, renderQuestionHtml, toFileName } from './qti';
import { formatRichText } from './richtext';
import { cleanPoints, cleanScoring, pointsLabel, questionPoints, totalOf, type ScoringSettings } from './scoring';
import type { Settings } from './storage';
import { CODE_THEMES } from './themes';
import type { Quiz, QuizImage, QuizQuestion, RenderCode } from './types';
import { hydrateWidgets, sandboxUrl } from './widgets/hydrate';
import { INTERACTIVE_KINDS } from './widgets/spec';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props) as HTMLElementTagNameMap[K];
  node.append(...children);
  return node;
}

// ---- page appearance: light (the default) or dark, kept in localStorage so every page agrees ----

export const PAGE_THEME_KEY = 'qtiq:page-theme';
export type PageTheme = 'light' | 'dark';

export function pageTheme(): PageTheme {
  return localStorage.getItem(PAGE_THEME_KEY) === 'dark' ? 'dark' : 'light';
}

export function applyPageTheme(value: PageTheme = pageTheme()) {
  document.documentElement.dataset.theme = value;
}

// ---- small UI pieces ----

let toastTimer: number | undefined;
export function toast(message: string) {
  const box = $('toast');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (box.hidden = true), 3200);
}

export function fillSelect(select: HTMLSelectElement, options: { value: string; label: string }[], value: string) {
  select.replaceChildren(...options.map(o => el('option', { value: o.value, textContent: o.label })));
  select.value = value;
}

export function setupCodeThemeSelect(select: HTMLSelectElement, value: string) {
  const group = (label: string, dark: boolean) =>
    el('optgroup', { label }, ...CODE_THEMES.filter(t => t.dark === dark).map(t => el('option', { value: t.id, textContent: t.label })));
  select.replaceChildren(group('Light', false), group('Dark', true));
  select.value = value;
}

/** Fills a status box: ready, or the problems to fix. Empty input clears it. */
export function renderStatusBox(box: HTMLElement, hasInput: boolean, quiz: Quiz | null, problems: string[]) {
  box.className = 'status';
  box.replaceChildren();
  if (!hasInput) {
    return;
  }
  if (quiz) {
    box.classList.add('ok');
    const n = quiz.questions.length;
    box.textContent = `Ready: “${quiz.title}”, ${n} question${n === 1 ? '' : 's'}.`;
    return;
  }
  box.classList.add('bad');
  const shown = problems.slice(0, 8);
  box.append(
    el('strong', {}, problems.length === 1 ? 'Fix this before exporting:' : `Fix these ${problems.length} problems before exporting:`),
    el('ul', {}, ...shown.map(p => el('li', {}, p))),
  );
  if (problems.length > shown.length) {
    box.append(el('div', {}, `…and ${problems.length - shown.length} more.`));
  }
}

/**
 * One question as Canvas will show it, with the correct answer marked and the feedback under each
 * option. `head` is the row with "Question N", where a page can add its own buttons.
 */
export function questionCard(
  question: QuizQuestion,
  index: number,
  render: RenderCode,
  language: string,
  images: { src: string; alt: string }[] = [],
): { item: HTMLLIElement; head: HTMLDivElement } {
  const body = el('div', { className: 'canvas-html' });
  // The same HTML the export writes, except images point at local copies.
  body.innerHTML = renderQuestionHtml(question, render, language, images);
  typesetMath(body);
  // The interactive part, live, as students with the extension get it on Canvas.
  hydrateWidgets(body, { sandboxUrl: sandboxUrl(), theme: pageTheme() });

  const answers = el('ul', { className: 'answers' });
  for (const [text, marker, feedback] of question.options) {
    const item = el('li', { className: marker === '*' ? 'answer correct' : 'answer' });
    const content = el('div', { className: 'canvas-html' });
    content.innerHTML = formatRichText(text, render, language);
    typesetMath(content);
    item.append(content);
    if (feedback.trim()) {
      const fb = el('div', { className: 'feedback canvas-html' });
      fb.innerHTML = formatRichText(feedback, render, language);
      typesetMath(fb);
      item.append(fb);
    }
    if (marker === '*') {
      item.setAttribute('aria-label', 'Correct answer');
    }
    answers.append(item);
  }

  const head = el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`));
  if (question.interactive) {
    const kind = INTERACTIVE_KINDS.find(k => k.kind === question.interactive!.kind);
    const tag = el('span', { className: 'interactive-tag', textContent: kind?.label ?? 'Interactive' });
    tag.title = `${kind?.note ?? ''}. Students with the extension use it live on Canvas; others see a short note.`;
    head.append(tag);
  }
  if (!question.options.length) {
    // Open-ended: a written answer, graded by hand; the model answer shows to students after they submit.
    head.append(el('span', { className: 'open-tag' }, 'Written answer'));
    const model = el('div', { className: 'canvas-html' });
    model.innerHTML = question.answer?.trim() ? formatRichText(question.answer, render, language) : '<p><em>No model answer yet.</em></p>';
    typesetMath(model);
    const open = el('div', { className: 'open-answer' }, el('div', { className: 'open-label' }, 'Model answer · students see it after they submit'), model);
    const item = el('li', { className: 'question open' }, head, body, open);
    return { item, head };
  }
  const item = el('li', { className: 'question' }, head, body, answers);
  return { item, head };
}

/** "name.zip · 5 questions · 100 points, weighted by difficulty, 1 set by hand · 1 image" */
export function exportSummary(quiz: Quiz, name: string, scoring: Partial<ScoringSettings>, imageCount = 0): string {
  const total = totalOf(questionPoints(quiz, scoring));
  const how = { each: '', even: ', split evenly', weighted: ', weighted by difficulty' }[cleanScoring(scoring).scoring];
  const pinned = quiz.questions.filter(q => cleanPoints(q.points) !== null).length;
  return `${toFileName(name)}.zip · ${quiz.questions.length} questions · ${pointsLabel(total)}${how}` +
    (pinned ? `, ${pinned} set by hand` : '') +
    (imageCount ? ` · ${imageCount} image${imageCount === 1 ? '' : 's'}` : '');
}

/** Builds the QTI zip and saves it through the browser's download. */
export async function downloadQuizZip(quiz: Quiz, name: string, settings: Settings, render: RenderCode, images: QuizImage[] = [], setup?: unknown) {
  const bytes = await buildQtiZip(quiz, name, {
    renderCode: render,
    defaultLanguage: settings.defaultLanguage,
    pointsPerQuestion: settings.pointsPerQuestion,
    scoring: settings.scoring,
    totalPoints: settings.totalPoints,
    allowedAttempts: settings.allowedAttempts,
    shuffleAnswers: settings.shuffleAnswers,
    equations: settings.equations,
    studentNotice: settings.studentNotice,
    extensionLink: settings.extensionLink,
    images,
    setup,
  });
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
  const link = el('a', { href: url, download: `${toFileName(name)}.zip` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
