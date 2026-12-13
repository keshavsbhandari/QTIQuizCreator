import { describe, expect, it } from 'vitest';
import { isAddAnswer, mergeAdd, mergeRedo } from './redo';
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

it('when the answer is the whole quiz again, only the question asked about changes, and none is doubled', () => {
  const keys = [questionKey(quiz.questions[1]!)];
  // The whole quiz back, the second one rewritten, without numbers.
  const out = mergeRedo(quiz, reply([q('One?'), q('New two?'), q('Three?')]), keys);
  if ('error' in out) throw new Error(out.error);
  expect(out.quiz.questions.map(x => x.question)).toEqual(['One?', 'New two?', 'Three?']);
  expect(out.replaced).toEqual([1]);
});

it('with numbers, the numbered one is used, wherever it is in the answer', () => {
  const keys = [questionKey(quiz.questions[1]!)];
  const out = mergeRedo(quiz, reply([q('One again?', 1), q('New two?', 2)]), keys);
  if ('error' in out) throw new Error(out.error);
  expect(out.quiz.questions.map(x => x.question)).toEqual(['One?', 'New two?', 'Three?']);
});

it('never puts in a copy of another question', () => {
  const keys = [questionKey(quiz.questions[1]!)];
  const out = mergeRedo(quiz, reply([q('One?', 2)]), keys);
  expect(out).toHaveProperty('error');
});

describe('adding a question', () => {
  const add = (after: number, questions: object[]) => JSON.stringify({ update: true, add_after: after, title: 'T', questions });

  it('goes after the question asked about, found by its text', () => {
    expect(isAddAnswer(add(1, [q('New?')]))).toBe(true);
    expect(isAddAnswer(reply([q('New?', 1)]))).toBe(false);
    // The quiz changed meanwhile: "One?" is now second, so the new one goes third.
    const moved: Quiz = { ...quiz, questions: [quiz.questions[2]!, quiz.questions[0]!, quiz.questions[1]!] };
    const out = mergeAdd(moved, add(1, [q('New?')]), questionKey(quiz.questions[0]!));
    if ('error' in out) throw new Error(out.error);
    expect(out.quiz.questions.map(x => x.question)).toEqual(['Three?', 'One?', 'New?', 'Two?']);
    expect(out.added).toEqual([2]);
  });

  it('at the start, at the place named, or at the end', () => {
    const first = mergeAdd(quiz, add(0, [q('New?')]), '');
    if ('error' in first) throw new Error(first.error);
    expect(first.quiz.questions[0]!.question).toBe('New?');
    const named = mergeAdd(quiz, add(2, [q('New?')]), null);
    if ('error' in named) throw new Error(named.error);
    expect(named.quiz.questions.map(x => x.question)).toEqual(['One?', 'Two?', 'New?', 'Three?']);
    const end = mergeAdd(quiz, JSON.stringify({ update: true, add_after: 'x', questions: [q('New?')] }), 'gone');
    if ('error' in end) throw new Error(end.error);
    expect(end.quiz.questions.at(-1)!.question).toBe('New?');
  });

  it('never adds a copy of a question already there', () => {
    expect(mergeAdd(quiz, add(1, [q('Two?')]), null)).toHaveProperty('error');
  });
});
