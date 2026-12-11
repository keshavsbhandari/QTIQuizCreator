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

  const next: Quiz = { ...quiz, questions: [...quiz.questions] };
  const replaced: number[] = [];
  const renames: { from: string; to: string }[] = [];
  update.questions.slice(0, targets.length).forEach((question, i) => {
    const at = targets[i]!;
    renames.push({ from: questionKey(next.questions[at]!), to: questionKey(question) });
    next.questions[at] = question;
    replaced.push(at);
  });
  return { quiz: next, replaced, renames, extra: Math.max(0, update.questions.length - targets.length) };
}
