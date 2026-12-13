import { describe, expect, it } from 'vitest';
import { EXAMPLES, exampleFor, exampleKey } from './examples';
import { buildPrompt, chatLink, DEFAULT_PROMPT_FIELDS, QUESTION_KINDS, splitDifficulty } from './prompt';
import { cleanDraft, DEFAULT_DRAFT } from './storage';

describe('department examples', () => {
  it('has ten departments and one with every feature, each named once', () => {
    expect(EXAMPLES).toHaveLength(11);
    expect(new Set(EXAMPLES.map(e => e.department)).size).toBe(11);
  });

  it.each(EXAMPLES.map(e => [e.department, e] as const))('%s: 10 questions on a topic, valid settings', (_, example) => {
    const fields = { ...DEFAULT_PROMPT_FIELDS, ...example.values };
    // Every value survives the draft's own checks unchanged.
    expect(cleanDraft({ ...DEFAULT_DRAFT, ...example.values })).toEqual({ ...DEFAULT_DRAFT, ...example.values });
    const all = example.department === 'All features';
    expect(example.values.numQuestions).toBe(all ? String(QUESTION_KINDS.length) : '10');
    expect(example.values.source).toBe('topic');
    const prompt = buildPrompt(fields);
    expect(prompt).toContain(example.values.title);
    expect(prompt).toContain(example.values.topic);
    expect(prompt).toContain(example.values.focus);
    const [recall, conceptual, challenging] = splitDifficulty(10, example.values.difficulty);
    expect(recall + conceptual + challenging).toBe(10);
    // Short enough for Claude to open with the prompt already written; the one with every kind is not.
    expect(chatLink('claude', prompt).prefilled).toBe(!all);
  });

  it('has one example with every kind of question, open-ended and pictures included', () => {
    const all = EXAMPLES.find(e => e.department === 'All features')!;
    expect(all.values.kinds).toEqual(QUESTION_KINDS.map(k => k.value));
    expect(all.values.images).toBe('pictures');
    const prompt = buildPrompt({ ...DEFAULT_PROMPT_FIELDS, ...all.values });
    expect(prompt).toContain('Open-ended questions (exactly 2):');
    expect(prompt).toContain('"answer" (a model answer) in place of "options"');
    expect(prompt).toContain('"type": "picture"');
  });

  it('finds an example by its key only', () => {
    expect(exampleFor(exampleKey(0))).toBe(EXAMPLES[0]);
    expect(exampleFor('example:99')).toBeUndefined();
    expect(exampleFor('Computer Science')).toBeUndefined();
  });
});
