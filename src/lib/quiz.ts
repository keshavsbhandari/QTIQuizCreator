import { fixLatexDeep, repairJsonBackslashes } from './math';
import type { Quiz } from './types';

/** The JSON format the AI is asked for; shown in the prompt and the help. */
export const QUIZ_FORMAT_EXAMPLE = {
  title: 'Quiz title',
  description: 'Short description shown to students',
  questions: [
    {
      question: 'Question text',
      options: [
        ['Correct option', '*', 'Why it is correct'],
        ['Wrong option', '', 'Why it is wrong'],
      ],
    },
  ],
};

/** Parses pasted JSON, tolerating ```json fences and chat text around the object. */
export function parseQuizJSON(raw: string): unknown {
  let text = raw.trim();
  const fenced = text.match(/^```[\w-]*\s*\n([\s\S]*?)\n?```\s*$/);
  if (fenced?.[1] !== undefined) {
    text = fenced[1].trim();
  }
  // LaTeX the AI did not escape (\frac read as a form feed, \( as no escape at all) is put back.
  const attempts = [text];
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start && (start > 0 || end < text.length - 1)) {
    attempts.push(text.slice(start, end + 1));
  }
  let first: Error | null = null;
  for (const attempt of [...attempts, ...attempts.map(repairJsonBackslashes)]) {
    try {
      return fixLatexDeep(JSON.parse(attempt));
    } catch (error) {
      first ??= error as Error;
    }
  }
  throw new Error(`This is not valid JSON: ${first!.message}`);
}

export interface Validation {
  /** A normalized copy, usable only when `problems` is empty. */
  quiz: Quiz | null;
  problems: string[];
}

export function validateQuiz(input: string | unknown): Validation {
  let data: unknown;
  if (typeof input === 'string') {
    if (!input.trim()) {
      return { quiz: null, problems: [] };
    }
    try {
      data = parseQuizJSON(input);
    } catch (error) {
      return { quiz: null, problems: [(error as Error).message] };
    }
  } else {
    data = structuredClone(input);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { quiz: null, problems: ['The JSON must be an object with "title", "description" and "questions".'] };
  }
  const raw = data as Record<string, unknown>;
  const problems: string[] = [];

  if (typeof raw.title !== 'string' || !raw.title.trim()) {
    problems.push('"title" is missing or empty.');
  }
  if (raw.description != null && typeof raw.description !== 'string') {
    problems.push('"description" must be text.');
  }
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) {
    problems.push('"questions" must be a non-empty list.');
    return { quiz: null, problems };
  }

  const quiz: Quiz = {
    title: typeof raw.title === 'string' ? raw.title.trim() : '',
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
    questions: [],
  };

  raw.questions.forEach((entry: unknown, qi: number) => {
    const label = `Question ${qi + 1}`;
    const q = entry as Record<string, unknown> | null;
    if (!q || typeof q.question !== 'string' || !q.question.trim()) {
      problems.push(`${label}: the "question" text is missing.`);
      return;
    }
    if (!Array.isArray(q.options) || q.options.length < 2) {
      problems.push(`${label}: needs at least 2 options.`);
      return;
    }
    let correct = 0;
    const seen = new Set<string>();
    const options: Quiz['questions'][number]['options'] = [];
    q.options.forEach((option: unknown, oi: number) => {
      const where = `${label}, option ${oi + 1}`;
      if (!Array.isArray(option) || typeof option[0] !== 'string' || !option[0].trim()) {
        problems.push(`${where}: must be ["text", "*" or "", "feedback"].`);
        return;
      }
      const text = option[0];
      const key = text.trim().toLowerCase();
      if (seen.has(key)) {
        problems.push(`${where}: repeats another option ("${text.trim()}").`);
      }
      seen.add(key);
      const marker = typeof option[1] === 'string' ? option[1].trim() : '';
      if (marker === '*') {
        correct++;
      } else if (marker !== '') {
        problems.push(`${where}: the second item must be "*" or "".`);
      }
      options.push([text, marker === '*' ? '*' : '', typeof option[2] === 'string' ? option[2] : '']);
    });
    if (correct !== 1) {
      problems.push(`${label}: mark exactly 1 correct option with "*" (found ${correct}).`);
    }
    quiz.questions.push({ question: q.question, options });
  });

  return { quiz: problems.length ? null : quiz, problems };
}

/** Images are tied to a question by its text, so they survive re-pasting the same quiz. */
export function questionKey(question: { question: string }): string {
  return question.question.trim().replace(/\s+/g, ' ');
}

/** The quiz as JSON in the format the AI writes, for a quiz edited in the preview. */
export function quizToJson(quiz: Quiz): string {
  return JSON.stringify(
    {
      title: quiz.title,
      description: quiz.description,
      questions: quiz.questions.map(q => ({ question: q.question, options: q.options.map(o => [o[0], o[1], o[2]]) })),
    },
    null,
    2,
  );
}
