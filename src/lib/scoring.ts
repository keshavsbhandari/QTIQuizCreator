// How many points each question is worth. Three ways: the same points each; a total split evenly;
// or a total weighted by how hard each question is and whether it is written. A question the teacher
// gave points by hand keeps them, and in the two "total" ways the others share what is left.
// Points are whole numbers where they can be, and a total always comes out exact.

import type { QuestionLevel, Quiz, QuizQuestion } from './types';

export type Scoring = 'each' | 'even' | 'weighted';

export interface ScoringSettings {
  scoring: Scoring;
  pointsPerQuestion: number;
  totalPoints: number;
}

export const SCORINGS: { value: Scoring; label: string; note: string }[] = [
  { value: 'each', label: 'Same points each', note: 'Every question worth the same' },
  { value: 'even', label: 'A total, split evenly', note: 'Whole points, adding up to the total' },
  { value: 'weighted', label: 'A total, weighted by difficulty', note: 'Harder and written questions worth more' },
];

export const LEVELS: QuestionLevel[] = ['recall', 'conceptual', 'challenging'];

/** Recall 1, conceptual 2, challenging 3; a written answer counts twice. A question without a level counts as conceptual. */
export const LEVEL_WEIGHT: Record<QuestionLevel, number> = { recall: 1, conceptual: 2, challenging: 3 };
export const WRITTEN_WEIGHT = 2;

export const MAX_POINTS = 1000;

export function questionWeight(question: Pick<QuizQuestion, 'level' | 'options'>): number {
  return LEVEL_WEIGHT[question.level ?? 'conceptual'] * (question.options.length ? 1 : WRITTEN_WEIGHT);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Points as people write them: 7, 6.5, 0.67. */
export const formatPoints = (n: number) => String(round2(n));

/** "1 point", "6.5 points". */
export const pointsLabel = (n: number) => `${formatPoints(n)} point${round2(n) === 1 ? '' : 's'}`;

/** A points value from storage or a box: a positive number up to MAX_POINTS, to 2 decimals; anything else is null. */
export function cleanPoints(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number.parseFloat(raw) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) {
    return null;
  }
  return round2(Math.min(MAX_POINTS, n));
}

/**
 * Shares `total` among questions by `weights`, in the largest step (1, then 0.5, then 0.01) that
 * adds up exactly and leaves none at 0. The steps left over go to the heaviest questions, then the
 * earliest.
 */
export function split(total: number, weights: number[]): number[] {
  if (!weights.length) {
    return [];
  }
  // All weightless: share alike.
  const w = weights.some(x => x > 0) ? weights.map(x => Math.max(0, x)) : weights.map(() => 1);
  const sum = w.reduce((a, b) => a + b, 0);
  for (const step of [1, 0.5, 0.01]) {
    const units = Math.round(total / step);
    if (Math.abs(units * step - total) > 1e-9) {
      continue;
    }
    const ideal = w.map(x => (units * x) / sum);
    const given = ideal.map(Math.floor);
    let left = units - given.reduce((a, b) => a + b, 0);
    const order = ideal
      .map((x, i) => ({ i, rest: x - Math.floor(x), weight: w[i]! }))
      .sort((a, b) => b.rest - a.rest || b.weight - a.weight || a.i - b.i);
    for (const { i } of order) {
      if (left <= 0) break;
      given[i]!++;
      left--;
    }
    if (given.every(n => n > 0) || step === 0.01) {
      return given.map(n => round2(n * step));
    }
  }
  return weights.map(() => 0);
}

/** The settings as read back, with anything broken put back to the defaults. */
export function cleanScoring(raw: Partial<ScoringSettings>): ScoringSettings {
  return {
    scoring: raw.scoring === 'even' || raw.scoring === 'weighted' ? raw.scoring : 'each',
    pointsPerQuestion: cleanPoints(raw.pointsPerQuestion) ?? 1,
    totalPoints: cleanPoints(raw.totalPoints) ?? 100,
  };
}

/** Each question's points, in order. */
export function questionPoints(quiz: Pick<Quiz, 'questions'>, settings: Partial<ScoringSettings>): number[] {
  const { scoring, pointsPerQuestion, totalPoints } = cleanScoring(settings);
  const pinned = quiz.questions.map(q => cleanPoints(q.points));
  if (scoring === 'each') {
    return pinned.map(p => p ?? pointsPerQuestion);
  }
  const free = quiz.questions.map((q, i) => ({ q, i })).filter(({ i }) => pinned[i] === null);
  const left = Math.max(0, totalPoints - pinned.reduce<number>((a, p) => a + (p ?? 0), 0));
  const shares = split(round2(left), free.map(({ q }) => (scoring === 'weighted' ? questionWeight(q) : 1)));
  const points = pinned.map(p => p ?? 0);
  free.forEach(({ i }, k) => (points[i] = shares[k] ?? 0));
  return points;
}

export const totalOf = (points: number[]) => round2(points.reduce((a, b) => a + b, 0));
