import { expect, it } from 'vitest';
import { mergeRedo } from './redo';
import { questionKey } from './quiz';
import type { Quiz } from './types';

const quiz: Quiz = {
  title: 'T', description: '',
  questions: ['One?', 'Two?', 'Three?'].map(q => ({ question: q, options: [['a', '*', ''], ['b', '', '']] })),
};
const reply = (questions: object[]) => JSON.stringify({ update: true, title: 'T', questions });
const q = (text: string, number?: number) => ({ ...(number ? { number } : {}), question: text, options: [['x', '*', 'yes'], ['y', '', 'no']] });

it('puts rewritten questions where the request asked, by their text', () => {
  const out = mergeRedo(quiz, reply([q('New one?'), q('New three?')]), [questionKey(quiz.questions[0]!), questionKey(quiz.questions[2]!)]);
  if ('error' in out) throw new Error(out.error);
  expect(out.quiz.questions.map(x => x.question)).toEqual(['New one?', 'Two?', 'New three?']);
  expect(out.replaced).toEqual([0, 2]);
  expect(out.renames[1]).toEqual({ from: 'Three?', to: 'New three?' });
});

it('falls back to the numbers the reply carries', () => {
  const out = mergeRedo(quiz, reply([q('New two?', 2)]), null);
  if ('error' in out) throw new Error(out.error);
  expect(out.quiz.questions[1]!.question).toBe('New two?');
});

it('says what is wrong', () => {
  expect(mergeRedo(quiz, reply([q('Where?')]), null)).toEqual({ error: expect.stringContaining('do not say') });
  expect('error' in mergeRedo(quiz, reply([{ question: 'Bad', options: [['a', '', ''], ['b', '', '']] }]), ['One?'])).toBe(true);
});
