import { describe, expect, it } from 'vitest';
import { cleanChoices, describeChoices, DEFAULT_CHOICES, formatClock, indentUnit, reindent, shuffled, suggestedMinutes } from './practice';

describe('try choices', () => {
  it('cleans what was stored, keeping only known values', () => {
    expect(cleanChoices(null)).toEqual(DEFAULT_CHOICES);
    expect(cleanChoices({ time: 'timed', minutes: '7', layout: 'all', allWrong: 'until-right', oneWrong: 'nope' }))
      .toEqual({ time: 'timed', minutes: 7, layout: 'all', oneWrong: 'hint', allWrong: 'until-right' });
    expect(cleanChoices({ minutes: 9999 }).minutes).toBe(180);
  });
  it('describes them in words, with the wrong-answer choice that fits the layout', () => {
    expect(describeChoices({ ...DEFAULT_CHOICES, time: 'timed', minutes: 1 })).toEqual(['Timed: 1 minute', 'One question at a time', 'Show a hint, then go on']);
    expect(describeChoices({ ...DEFAULT_CHOICES, layout: 'all', allWrong: 'until-right' })[2]).toBe('Keep trying until all are right');
  });
  it('suggests about a minute a question', () => {
    expect(suggestedMinutes(0)).toBe(1);
    expect(suggestedMinutes(12)).toBe(12);
  });
});

describe('helpers', () => {
  it('shuffles without losing anything', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = shuffled([1, 2, 3, 4, 5], random);
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it('formats a clock', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(3723)).toBe('1:02:03');
  });
  it('re-indents code to another step, keeping its shape', () => {
    const code = 'def f(n):\n    if n:\n        return 1\n    return 0';
    expect(indentUnit(code)).toBe(4);
    expect(reindent(code, 2)).toBe('def f(n):\n  if n:\n    return 1\n  return 0');
    expect(reindent('a\n\tb', 2)).toBe('a\n  b');
    expect(reindent('no indent', 2)).toBe('no indent');
  });
});

import { findTheme, themeOfKind } from './themes';
it('finds a light or dark partner for every theme', () => {
  for (const id of ['github-dark-dimmed', 'monokai', 'xcode', 'github', 'nord']) {
    expect(findTheme(themeOfKind(id, true)).dark).toBe(true);
    expect(findTheme(themeOfKind(id, false)).dark).toBe(false);
  }
  expect(themeOfKind('github-dark-dimmed', true)).toBe('github-dark-dimmed');
});
