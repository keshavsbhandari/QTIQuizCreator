// Swapping questions the chat rewrote into the quiz (see buildRedoPrompt).

import { parseQuizJSON, questionKey, validateQuiz } from './quiz';
import type { Quiz } from './types';

export interface RedoMerge {
  quiz: Quiz;
  /** The questions replaced (indexes), in the order the new ones came. */
  replaced: number[];
  /** Old and new text of each replaced question, so its images can follow it. */
  renames: { from: string; to: string }[];
  /** New questions with no place to go. */
  extra: number;
}

/**
 * Puts the rewritten questions in place of the ones asked about. The places come from the request
 * (the keys of the questions asked about, found in the quiz as it is now) or, failing that, from the
 * "number" each rewritten question carries.
 */
export function mergeRedo(quiz: Quiz, json: string, pendingKeys: string[] | null): RedoMerge | { error: string } {
  let raw: unknown;
  try {
    raw = parseQuizJSON(json);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const data = (raw && typeof raw === 'object' ? raw : {}) as { questions?: unknown; title?: unknown };
  const numbers = Array.isArray(data.questions)
    ? data.questions.map(q => Number((q as { number?: unknown } | null)?.number))
    : [];
  const { quiz: update, problems } = validateQuiz({ ...data, title: typeof data.title === 'string' && data.title.trim() ? data.title : quiz.title });
  if (!update) {
    return { error: problems[0] ?? 'The rewritten questions could not be read.' };
  }

  let targets: number[] = [];
  const keys = quiz.questions.map(questionKey);
  const fromKeys = (pendingKeys ?? []).map(key => keys.indexOf(key));
  if (pendingKeys?.length && fromKeys.every(i => i >= 0)) {
    targets = fromKeys;
  } else if (numbers.length && numbers.every(n => Number.isInteger(n) && n >= 1 && n <= quiz.questions.length)) {
    targets = numbers.map(n => n - 1);
  }
  if (!targets.length) {
    return { error: 'These rewritten questions do not say which questions they replace.' };
  }

  // Which answer goes where: the one numbered for that place. Without numbers, in order when the
  // answer has just as many questions; when it is the whole quiz again, the question at that place.
  const byNumber = new Map<number, Quiz['questions'][number]>();
  update.questions.forEach((question, i) => {
    const n = numbers[i];
    if (n !== undefined && Number.isInteger(n) && !byNumber.has(n)) {
      byNumber.set(n, question);
    }
  });
  const whole = update.questions.length === quiz.questions.length && update.questions.length > targets.length;
  const next: Quiz = { ...quiz, questions: [...quiz.questions] };
  const replaced: number[] = [];
  const renames: { from: string; to: string }[] = [];
  let skipped = 0;
  targets.forEach((at, i) => {
    const question =
      byNumber.get(at + 1) ??
      (update.questions.length === targets.length ? update.questions[i] : whole ? update.questions[at] : undefined);
    const key = question && questionKey(question);
    // Never a second copy of a question that is already in the quiz.
    if (!question || next.questions.some((other, j) => j !== at && questionKey(other) === key)) {
      skipped += 1;
      return;
    }
    renames.push({ from: questionKey(next.questions[at]!), to: key! });
    // Points the teacher set by hand stay with the question when the chat rewrites it.
    const points = next.questions[at]!.points;
    next.questions[at] = points !== undefined && question.points === undefined ? { ...question, points } : question;
    replaced.push(at);
  });
  if (!replaced.length) {
    return { error: skipped ? 'The answer did not have a new version of the questions asked about.' : 'Nothing to replace.' };
  }
  return { quiz: next, replaced, renames, extra: Math.max(0, update.questions.length - replaced.length) };
}

export interface AddMerge {
  quiz: Quiz;
  /** Where the new questions went (indexes in the new quiz). */
  added: number[];
}

/** Whether a chat's answer is a new question to add (see buildAddPrompt), not rewritten ones. */
export function isAddAnswer(json: string): boolean {
  try {
    const data = parseQuizJSON(json) as { add_after?: unknown } | null;
    return !!data && typeof data === 'object' && 'add_after' in data;
  } catch {
    return false;
  }
}

/**
 * Puts new questions into the quiz after the question asked about (found by its text, as the quiz may
 * have changed since), or else at the place the answer names, or else at the end. A question that is
 * already in the quiz is not added again.
 */
export function mergeAdd(quiz: Quiz, json: string, afterKey: string | null): AddMerge | { error: string } {
  let raw: unknown;
  try {
    raw = parseQuizJSON(json);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const data = (raw && typeof raw === 'object' ? raw : {}) as { questions?: unknown; title?: unknown; add_after?: unknown };
  const { quiz: update, problems } = validateQuiz({ ...data, title: typeof data.title === 'string' && data.title.trim() ? data.title : quiz.title });
  if (!update) {
    return { error: problems[0] ?? 'The new question could not be read.' };
  }
  const keys = quiz.questions.map(questionKey);
  let at = quiz.questions.length;
  // -1: the start; -2: not known (no request, or that question is gone).
  const known = afterKey === null ? -2 : afterKey === '' ? -1 : keys.indexOf(afterKey) >= 0 ? keys.indexOf(afterKey) : -2;
  const named = Number(data.add_after);
  if (known >= -1) {
    at = known + 1;
  } else if (afterKey !== null && afterKey !== '') {
    at = quiz.questions.length; // The question it was to follow is gone: at the end.
  } else if (Number.isInteger(named) && named >= 0 && named <= quiz.questions.length) {
    at = named;
  }
  const fresh = update.questions.filter(q => !keys.includes(questionKey(q)));
  if (!fresh.length) {
    return { error: 'That question is already in the quiz.' };
  }
  const questions = [...quiz.questions];
  questions.splice(at, 0, ...fresh);
  return { quiz: { ...quiz, questions }, added: fresh.map((_, i) => at + i) };
}
