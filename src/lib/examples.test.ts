import { describe, expect, it } from 'vitest';
import { EXAMPLES, exampleFor, exampleKey } from './examples';
import { buildPrompt, chatLink, DEFAULT_PROMPT_FIELDS, splitDifficulty } from './prompt';
import { cleanDraft, DEFAULT_DRAFT } from './storage';

describe('department examples', () => {
  it('has ten, one per department', () => {
    expect(EXAMPLES).toHaveLength(10);
    expect(new Set(EXAMPLES.map(e => e.department)).size).toBe(10);
  });

  it.each(EXAMPLES.map(e => [e.department, e] as const))('%s: 10 questions on a topic, valid settings', (_, example) => {
    const fields = { ...DEFAULT_PROMPT_FIELDS, ...example.values };
    // Every value survives the draft's own checks unchanged.
    expect(cleanDraft({ ...DEFAULT_DRAFT, ...example.values })).toEqual({ ...DEFAULT_DRAFT, ...example.values });
    expect(example.values.numQuestions).toBe('10');
    expect(example.values.source).toBe('topic');
    const prompt = buildPrompt(fields);
    expect(prompt).toContain(example.values.title);
    expect(prompt).toContain(example.values.topic);
    expect(prompt).toContain(example.values.focus);
    const [recall, conceptual, challenging] = splitDifficulty(10, example.values.difficulty);
    expect(recall + conceptual + challenging).toBe(10);
    // Short enough for Claude to open with the prompt already written.
    expect(chatLink('claude', prompt).prefilled).toBe(true);
  });

  it('finds an example by its key only', () => {
    expect(exampleFor(exampleKey(0))).toBe(EXAMPLES[0]);
    expect(exampleFor('example:99')).toBeUndefined();
    expect(exampleFor('Computer Science')).toBeUndefined();
  });
});
