import { describe, expect, it } from 'vitest';
import { EXAMPLES, exampleFor, exampleKey } from './examples';
import { buildPrompt, chatLink, DEFAULT_PROMPT_FIELDS, PLAN_KINDS, planShape, QUESTION_KINDS, splitDifficulty } from './prompt';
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
    // Each comes with its own plan, as many questions as it says, every note in the prompt.
    expect(example.values.planOn).toBe(true);
    expect(example.values.plan).toHaveLength(Number(example.values.numQuestions));
    expect(prompt).toContain('Plan, in this order:');
    for (const row of example.values.plan!) {
      expect(prompt).toContain(row.note);
    }
    // Its kinds are the ones the plan uses, so turning the plan off asks for the same kinds.
    expect(new Set(planShape(example.values.plan!).kinds)).toEqual(new Set(example.values.kinds));
    // Short enough for Claude to open with the prompt already written; the one with every kind is not.
    expect(chatLink('claude', prompt).prefilled).toBe(!all);
  });

  it('has one example with every kind of question, open-ended and pictures included', () => {
    const all = EXAMPLES.find(e => e.department === 'All features')!;
    expect(all.values.kinds).toEqual(QUESTION_KINDS.map(k => k.value));
    expect(all.values.images).toBe('pictures');
    const prompt = buildPrompt({ ...DEFAULT_PROMPT_FIELDS, ...all.values });
    // Its plan has one question of every kind, and both kinds of written answer.
    expect(new Set(all.values.plan!.map(row => row.kind))).toEqual(new Set(PLAN_KINDS.map(k => k.value)));
    expect(all.values.plan!.some(row => row.format === 'short')).toBe(true);
    expect(all.values.plan!.some(row => row.format === 'essay')).toBe(true);
    expect(prompt).toContain('Short answer: 2 to 5 sentences');
    expect(prompt).toContain('Essay: 3 to 5 paragraphs');
    expect(prompt).toContain('"answer" (a model answer) in place of "options"');
    expect(prompt).toContain('"type": "picture"');
  });

  it('finds an example by its key only', () => {
    expect(exampleFor(exampleKey(0))).toBe(EXAMPLES[0]);
    expect(exampleFor('example:99')).toBeUndefined();
    expect(exampleFor('Computer Science')).toBeUndefined();
  });
});
