import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildPromptParts, DEFAULT_PROMPT_FIELDS } from '../prompt';
import { buildQtiZip, META_PATH, type ExportOptions } from '../qti';
import { quizToJson, validateQuiz } from '../quiz';
import type { Quiz } from '../types';
import { DEFAULT_EXTENSION_LINK, includeNotice, NOTICE_CLASS, NOTICE_END, NOTICE_HEAD, noticeReason, studentNoticeHtml } from './notice';
import { decodeMarker, INTERACTIVE_TEMPLATES } from './spec';

const explorer = INTERACTIVE_TEMPLATES.explorer;

const raw = {
  title: 'Launch',
  description: 'Week 4',
  questions: [
    { question: 'Use the launcher. Best angle?', options: [['30°', '', ''], ['45°', '*', ''], ['60°', '', '']], interactive: explorer },
    { question: 'Explain why.', answer: 'sin 2θ peaks at 90°.' },
  ],
};
const quiz = validateQuiz(raw).quiz as Quiz;
const plain = validateQuiz({ title: 'Plain', questions: [{ question: 'Q?', options: [['a', '*', ''], ['b', '', '']] }] }).quiz as Quiz;

const options: ExportOptions = {
  renderCode: code => `<pre>${code}</pre>`,
  defaultLanguage: 'python',
  pointsPerQuestion: 1,
  allowedAttempts: 1,
  shuffleAnswers: false,
};

async function files(q: Quiz, more: Partial<ExportOptions> = {}) {
  const zip = await JSZip.loadAsync(await buildQtiZip(q, 'launch', { ...options, ...more }));
  return { assessment: await zip.file('assessment.xml')!.async('string'), meta: await zip.file(META_PATH)!.async('string') };
}

const unescape = (xml: string) => xml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

describe('interactive parts in a quiz', () => {
  it('are checked with the quiz, and kept through JSON', () => {
    expect(quiz.questions[0]!.interactive?.kind).toBe('explorer');
    const again = validateQuiz(quizToJson(quiz)).quiz!;
    expect(again.questions[0]!.interactive).toEqual(quiz.questions[0]!.interactive);
    const bad = validateQuiz({ ...raw, questions: [{ ...raw.questions[0], interactive: { kind: 'explorer', params: [] } }] });
    expect(bad.quiz).toBeNull();
    expect(bad.problems.join(' ')).toMatch(/Question 1, interactive part/);
  });

  it('go into the export as a note with the part inside, after the question text', async () => {
    const { assessment } = await files(quiz);
    const html = unescape(assessment);
    expect(html).toContain('This part of the question is interactive');
    const marker = /qqc-widget:v1:[A-Za-z0-9_\-\r\n]+/.exec(html)![0];
    expect(decodeMarker(marker)).toEqual(quiz.questions[0]!.interactive);
    expect(html.indexOf('Use the launcher')).toBeLessThan(html.indexOf('qqc-widget:v1:'));
  });

  it('bring the guide into the prompt only when an interactive kind is chosen', () => {
    expect(buildPromptParts({ ...DEFAULT_PROMPT_FIELDS, kinds: ['concepts'] }).guides).not.toMatch(/Interactive parts/);
    const parts = buildPromptParts({ ...DEFAULT_PROMPT_FIELDS, kinds: ['explore-model'] });
    expect(parts.guides).toMatch(/Interactive parts/);
    expect(parts.request).toMatch(/interactive/i);
  });
});

describe('the notice for students', () => {
  it('is in the quiz description when the quiz has interactive parts or written answers', async () => {
    expect(includeNotice(quiz, undefined)).toBe(true);
    expect(includeNotice(quiz, 'auto')).toBe(true);
    expect(includeNotice(quiz, 'never')).toBe(false);
    expect(includeNotice(plain, 'auto')).toBe(false);
    expect(includeNotice(plain, 'always')).toBe(true);

    const meta = unescape((await files(quiz)).meta);
    const description = /<description>([\s\S]*?)<\/description>/.exec(meta)![1]!;
    expect(description.indexOf(NOTICE_HEAD)).toBeGreaterThan(-1);
    // Before the teacher's own description, so students read it first.
    expect(description.indexOf(NOTICE_HEAD)).toBeLessThan(description.indexOf('Week 4'));
    expect(description).toContain(`class="${NOTICE_CLASS}"`);
    expect(description).toContain(NOTICE_END);
    expect(description).toContain(DEFAULT_EXTENSION_LINK);
    // Its last line says what it is powered by, as a plain link (Canvas keeps links, not SVG).
    expect(description).toMatch(/<a href="https:\/\/decktly\.app"[^>]*>Powered by Decktly\.app<\/a><\/p>/);

    expect(unescape((await files(plain)).meta)).not.toContain(NOTICE_HEAD);
    expect(unescape((await files(quiz, { studentNotice: 'never' })).meta)).not.toContain(NOTICE_HEAD);
  });

  it('says what the quiz has, and links where the teacher says', () => {
    expect(noticeReason(quiz)).toBe('This quiz has 1 interactive part to explore and 1 written answer, with an editor for equations, code and lists.');
    expect(studentNoticeHtml(quiz, 'https://example.edu/get-it')).toContain('href="https://example.edu/get-it"');
    // Only an https link; anything else falls back to the store.
    expect(studentNoticeHtml(quiz, 'javascript:alert(1)')).toContain(`href="${DEFAULT_EXTENSION_LINK}"`);
    expect(studentNoticeHtml(quiz)).not.toMatch(/<script|on\w+=/i);
  });
});
