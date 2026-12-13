import { describe, expect, it } from 'vitest';
import { buildQtiZip, META_PATH } from './qti';
import { quizToJson, validateQuiz } from './quiz';
import { mergeRedo } from './redo';
import { cleanScoring, questionPoints, questionWeight, split, totalOf } from './scoring';
import { buildPrompt, DEFAULT_PROMPT_FIELDS } from './prompt';
import JSZip from 'jszip';
import type { QuestionLevel, Quiz, QuizQuestion } from './types';

const mc = (level?: QuestionLevel, points?: number): QuizQuestion => ({ question: `Q ${Math.random()}`, options: [['a', '*', ''], ['b', '', '']], ...(level ? { level } : {}), ...(points ? { points } : {}) });
const written = (level?: QuestionLevel): QuizQuestion => ({ question: `W ${Math.random()}`, options: [], answer: '', ...(level ? { level } : {}) });
const quizOf = (questions: QuizQuestion[]): Quiz => ({ title: 'T', description: '', questions });

describe('splitting a total', () => {
  it('in whole points that add up exactly, the extra ones to the first', () => {
    const shares = split(100, Array(15).fill(1));
    expect(totalOf(shares)).toBe(100);
    expect(shares.filter(p => p === 7)).toHaveLength(10);
    expect(shares.filter(p => p === 6)).toHaveLength(5);
    expect(shares.slice(0, 10).every(p => p === 7)).toBe(true);
  });

  it('gives the points left over to the heaviest questions', () => {
    // 10 over weights 1, 1, 1, 2: ideal 2, 2, 2, 4.
    expect(split(10, [1, 1, 1, 2])).toEqual([2, 2, 2, 4]);
    // 10 over weights 1, 2, 3: 1.67, 3.33, 5 → the spare point goes to the heavier of the two with the same rest.
    expect(split(10, [1, 2, 3])).toEqual([2, 3, 5]);
  });

  it('uses halves, then hundredths, rather than give a question nothing', () => {
    expect(split(3, [1, 1, 1, 1, 1, 1])).toEqual([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    const tiny = split(1, [1, 1, 1]);
    expect(totalOf(tiny)).toBe(1);
    expect(tiny).toEqual([0.34, 0.33, 0.33]);
    expect(split(7.5, [1, 1, 1])).toEqual([2.5, 2.5, 2.5]);
  });

  it('shares alike when no question has any weight, and nothing among no questions', () => {
    expect(split(4, [0, 0])).toEqual([2, 2]);
    expect(split(10, [])).toEqual([]);
  });
});

describe('points for each question', () => {
  it('the same each: p points apiece, unless one was set by hand', () => {
    expect(questionPoints(quizOf([mc(), mc(), mc(undefined, 5)]), { scoring: 'each', pointsPerQuestion: 2 })).toEqual([2, 2, 5]);
  });

  it('a total split evenly, whatever the difficulty', () => {
    const points = questionPoints(quizOf([mc('recall'), mc('challenging'), written('challenging')]), { scoring: 'even', totalPoints: 30 });
    expect(points).toEqual([10, 10, 10]);
  });

  it('a total weighted: recall 1, conceptual 2, challenging 3, written twice; unlabeled counts as conceptual', () => {
    expect(questionWeight(mc('recall'))).toBe(1);
    expect(questionWeight(mc())).toBe(2);
    expect(questionWeight(written('challenging'))).toBe(6);
    const points = questionPoints(quizOf([mc('recall'), mc('conceptual'), mc('challenging'), written('recall')]), { scoring: 'weighted', totalPoints: 80 });
    // Weights 1, 2, 3, 2 of 8.
    expect(points).toEqual([10, 20, 30, 20]);
  });

  it('keeps points set by hand; the others share what is left of the total', () => {
    const quiz = quizOf([mc(), mc(undefined, 40), mc(), mc()]);
    expect(questionPoints(quiz, { scoring: 'even', totalPoints: 100 })).toEqual([20, 40, 20, 20]);
    // Set past the total: the rest get nothing, and the quiz is worth what was set.
    const over = quizOf([mc(undefined, 80), mc(undefined, 30), mc()]);
    expect(totalOf(questionPoints(over, { scoring: 'weighted', totalPoints: 100 }))).toBe(110);
  });

  it('puts broken settings back to the defaults', () => {
    expect(cleanScoring({ scoring: 'nope' as never, pointsPerQuestion: -1, totalPoints: Number.NaN })).toEqual({ scoring: 'each', pointsPerQuestion: 1, totalPoints: 100 });
    expect(questionPoints(quizOf([mc(), mc()]), {})).toEqual([1, 1]);
  });
});

describe('difficulty and points in the quiz', () => {
  it('are read from the chat’s JSON when they make sense, and written back', () => {
    const { quiz } = validateQuiz({
      title: 'T',
      questions: [
        { question: 'A?', level: 'Challenging ', points: 4, options: [['a', '*', ''], ['b', '', '']] },
        { question: 'B?', level: 'recall|conceptual|challenging', points: -3, options: [['a', '*', ''], ['b', '', '']] },
        { question: 'C?', level: 'recall', points: '2.5', answer: 'x' },
      ],
    });
    expect(quiz!.questions.map(q => [q.level, q.points])).toEqual([['challenging', 4], [undefined, undefined], ['recall', 2.5]]);
    const again = validateQuiz(quizToJson(quiz!)).quiz!;
    expect(again.questions.map(q => [q.level, q.points])).toEqual([['challenging', 4], [undefined, undefined], ['recall', 2.5]]);
  });

  it('the prompt asks the chat to label each question', () => {
    expect(buildPrompt(DEFAULT_PROMPT_FIELDS)).toContain('"level": "recall|conceptual|challenging",');
  });

  it('points set by hand stay when the chat rewrites the question', () => {
    const quiz = quizOf([{ question: 'One?', options: [['a', '*', ''], ['b', '', '']], points: 7 }, { question: 'Two?', options: [['a', '*', ''], ['b', '', '']] }]);
    const out = mergeRedo(quiz, JSON.stringify({ update: true, title: 'T', questions: [{ question: 'New one?', level: 'recall', options: [['x', '*', ''], ['y', '', '']] }] }), ['One?']);
    if ('error' in out) throw new Error(out.error);
    expect(out.quiz.questions[0]).toMatchObject({ question: 'New one?', level: 'recall', points: 7 });
  });

  it('go into the Canvas zip: each question its own points, the quiz their total', async () => {
    const quiz = quizOf([
      { question: 'One?', level: 'recall', options: [['a', '*', ''], ['b', '', '']] },
      { question: 'Two?', level: 'challenging', options: [['a', '*', ''], ['b', '', '']] },
      { question: 'Three?', level: 'recall', options: [], answer: 'x' },
    ]);
    const bytes = await buildQtiZip(quiz, 'Q', { renderCode: c => c, defaultLanguage: 'python', pointsPerQuestion: 1, scoring: 'weighted', totalPoints: 10, allowedAttempts: 1, shuffleAnswers: false });
    const zip = await JSZip.loadAsync(bytes);
    const assessment = await zip.file('assessment.xml')!.async('string');
    const meta = await zip.file(META_PATH)!.async('string');
    // Weights 1, 3, 2 of 6: 1.67, 5, 3.33 → 2, 5, 3.
    const points = [...assessment.matchAll(/<fieldlabel>points_possible<\/fieldlabel>\s*<fieldentry>([^<]+)<\/fieldentry>/g)].map(m => m[1]);
    expect(points).toEqual(['2', '5', '3']);
    expect(meta).toContain('<points_possible>10.0</points_possible>');
  });
});
