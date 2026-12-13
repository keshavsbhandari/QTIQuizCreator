import { bandCounts, cleanPlan, planFromSettings, planShape, usesPlan, type PlanRow, buildPrompt, chatLink, DEFAULT_PROMPT_FIELDS, MAX_PROMPT_URL, openCount, pickDifficulty, setBand, splitDifficulty, WAIT_FOR_MATERIAL, WAIT_FOR_TEXT, buildPromptParts, GUIDES_HEADING, imagesFor, QUESTION_KINDS, type PromptFields } from './prompt';
import { cleanDraft, DEFAULT_DRAFT } from './storage';

const build = (changes: Partial<PromptFields>) => buildPrompt({ ...DEFAULT_PROMPT_FIELDS, ...changes });

it('uses the chosen counts and quotes the title as JSON', () => {
  const prompt = build({ title: 'Unit "1"', numQuestions: '5', numOptions: '3' });
  expect(prompt).toContain('Number of questions: 5');
  expect(prompt).toContain('"title": "Unit \\"1\\""');
  expect(prompt.match(/\["Option \d text"/g)).toHaveLength(3);
  expect(prompt).toContain('```python ... ```');
});

it('clamps silly counts', () => {
  const prompt = build({ numQuestions: '0', numOptions: 'abc' });
  expect(prompt).toContain('Number of questions: 1');
  expect(prompt).toContain('Options per question: 4');
});

describe('splitDifficulty', () => {
  it('always adds up to the number of questions', () => {
    for (let n = 1; n <= 100; n++) {
      for (const d of ['recall', 'balanced', 'challenging'] as const) {
        const parts = splitDifficulty(n, d);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(n);
        expect(parts.every(p => p >= 0)).toBe(true);
      }
    }
  });

  it('leans the way the difficulty says', () => {
    expect(splitDifficulty(10, 'recall')).toEqual([6, 3, 1]);
    expect(splitDifficulty(10, 'balanced')).toEqual([3, 5, 2]);
    expect(splitDifficulty(10, 'challenging')).toEqual([1, 4, 5]);
  });

  it('writes the split into the prompt', () => {
    const prompt = build({ numQuestions: '10', difficulty: 'challenging' });
    expect(prompt).toContain('- 1 recall question (');
    expect(prompt).toContain('- 4 conceptual questions (');
    expect(prompt).toContain('- 5 challenging questions (');
  });
});

describe('source of the material', () => {
  it('waits for attached files', () => {
    const prompt = build({ source: 'files' });
    expect(prompt.startsWith(WAIT_FOR_MATERIAL)).toBe(true);
    expect(prompt).toContain('based on the files I attach');
    expect(prompt).toContain('Use only the material I give you');
  });

  it('waits for pasted text', () => {
    const prompt = build({ source: 'text' });
    expect(prompt.startsWith(WAIT_FOR_TEXT)).toBe(true);
    expect(prompt).toContain('based on the text I paste');
  });

  it('writes straight away for a topic', () => {
    const prompt = build({ source: 'topic', topic: 'Binary search trees' });
    expect(prompt).not.toContain('Please attach');
    expect(prompt).not.toContain('Please paste');
    expect(prompt.startsWith('Write a multiple-choice quiz')).toBe(true);
    expect(prompt).toContain('based on this topic: Binary search trees');
    expect(prompt).toContain('Stay within the topic');
  });

  it('adds the focus only when given', () => {
    expect(build({ focus: '' })).not.toContain('Focus on:');
    expect(build({ focus: ' base cases ' })).toContain('Focus on: base cases\n');
  });
});

describe('kinds of questions', () => {
  it('describes each chosen kind, in the chosen code language', () => {
    const prompt = build({ kinds: ['code-output', 'find-bug', 'complete-code'], codeLanguage: 'java' });
    expect(prompt).toContain('show a short Java snippet (at most 12 lines) and ask what it prints');
    expect(prompt).toContain('short Java snippet with exactly one bug');
    expect(prompt).toContain('show Java code with a blank (____)');
    expect(prompt).toContain('```java ... ```');
    expect(prompt).not.toContain('Concept questions');
  });

  it('leaves code out when no code kind is chosen', () => {
    const prompt = build({ kinds: ['definitions'], codeLanguage: 'java' });
    expect(prompt).toContain('Definition questions');
    expect(prompt).not.toContain('Java');
  });

  it('falls back to the defaults when nothing is chosen', () => {
    const prompt = build({ kinds: [] });
    expect(prompt).toContain('Concept questions');
    expect(prompt).toContain('Application questions');
  });
});

it('sets the course level', () => {
  expect(build({ level: 'advanced' })).toContain('for an advanced course');
  expect(build({ level: 'intro' })).toContain('for an introductory (first-year) course');
});

it('asks for another quiz language but keeps the JSON keys', () => {
  expect(build({ quizLanguage: 'English' })).not.toContain('Language:');
  const prompt = build({ quizLanguage: 'Nepali', kinds: ['code-output'] });
  expect(prompt).toContain('in Nepali');
  expect(prompt).toContain('Keep the JSON keys and the "*" marker exactly as shown, and keep code');
});

it('includes extra instructions and the quality rules', () => {
  const prompt = build({ extra: 'Use file-system examples.' });
  expect(prompt).toContain('Extra instructions:\nUse file-system examples.');
  for (const rule of ['exactly one answer that is clearly correct', 'common misconceptions', 'about the same length', 'No "all of the above"', 'Feedback teaches']) {
    expect(prompt).toContain(rule);
  }
  expect(build({ extra: '  ' })).not.toContain('Extra instructions');
});

describe('chatLink', () => {
  const prompt = buildPrompt(DEFAULT_PROMPT_FIELDS);

  it('puts the whole prompt in the link for each site', () => {
    for (const [site, base] of [['chatgpt', 'https://chatgpt.com/?q='], ['claude', 'https://claude.ai/new?q=']] as const) {
      const { url, prefilled } = chatLink(site, prompt);
      expect(prefilled).toBe(true);
      expect(url.startsWith(base)).toBe(true);
      expect(decodeURIComponent(url.slice(base.length))).toBe(prompt);
    }
  });

  it('keeps even the longest choices within the link limit', () => {
    const longest = build({
      title: 'Recursion and the call stack', description: 'Week 6 check-in', focus: 'base cases, stack frames, tail calls',
      kinds: ['concepts', 'scenario', 'definitions', 'code-output', 'find-bug', 'complete-code'],
      quizLanguage: 'Chinese (Simplified)', numOptions: '10', extra: 'Use examples about file systems.',
    });
    expect(chatLink('claude', longest).prefilled).toBe(true);
  });

  it('opens the site without a prompt when the link would be too long', () => {
    const long = 'x'.repeat(MAX_PROMPT_URL);
    expect(chatLink('chatgpt', long)).toEqual({ url: 'https://chatgpt.com/', prefilled: false });
    expect(chatLink('claude', long)).toEqual({ url: 'https://claude.ai/new', prefilled: false });
  });
});

it('cleans a broken saved draft', () => {
  const broken = { ...DEFAULT_DRAFT, source: 'pdf', difficulty: 7, kinds: ['concepts', 'essay'], title: null } as unknown as typeof DEFAULT_DRAFT;
  const clean = cleanDraft(broken);
  expect(clean.source).toBe('files');
  expect(clean.difficulty).toBe('balanced');
  expect(clean.kinds).toEqual(['concepts']);
  expect(clean.title).toBe('');
  expect(cleanDraft({ ...DEFAULT_DRAFT, kinds: 'x' } as unknown as typeof DEFAULT_DRAFT).kinds).toEqual(DEFAULT_DRAFT.kinds);
});

it('asks for the JSON in a code block, so copied code keeps its indentation', () => {
  expect(build({})).toContain('Reply with only the JSON inside one ```json code block in the chat itself, not a canvas or artifact (so code keeps its indentation)');
});

it('asks the AI to trace code before writing options, only for code questions', () => {
  expect(build({ kinds: ['code-output'] })).toContain('Trace the code line by line before writing the options');
  // Generic: a quiz with no code kind may still get code from its extra instructions.
  expect(build({ kinds: ['concepts'] })).toContain('line by line');
});

it('asks for JSON that parses, plain text, LaTeX for all math, every question in full and none that lean on the material', () => {
  const prompt = build({ numQuestions: '12' });
  expect(prompt).toContain('The JSON must parse');
  expect(prompt).toContain('no **bold**, headings, bullet lists, links, citations or source markers');
  expect(prompt).toContain('write all math as LaTeX, even one variable or exponent');
  expect(prompt).toContain('Write all 12 questions in full');
  expect(prompt).toContain('students see only the question');
  expect(prompt).toContain('Markdown table');
});

it('sends the guides for code, math, tables with every prompt, whatever the subject', () => {
  const { request, guides } = buildPromptParts({ ...DEFAULT_PROMPT_FIELDS, kinds: ['definitions'], topic: 'The French Revolution' });
  expect(guides.startsWith(GUIDES_HEADING)).toBe(true);
  for (const part of ['- Code:', 'line by line', '- Math:', '\\begin{cases} for a system of equations', '- Tables:']) {
    expect(guides).toContain(part);
  }
  expect(guides).not.toContain('- Images:');
  expect(request).not.toContain(GUIDES_HEADING);
});

it('asks for images when they are on, or when a picture kind needs them', () => {
  expect(build({ images: 'diagrams' })).toContain('<!-- question N -->');
  expect(build({ images: 'diagrams' })).not.toContain('"type": "picture"');
  expect(build({ images: 'pictures' })).toContain('"type": "picture"');
  expect(build({ images: 'diagrams' })).toContain('then the diagrams (see Images below)');
  expect(imagesFor({ images: 'none', kinds: ['label-diagram'] })).toBe('diagrams');
  expect(imagesFor({ images: 'none', kinds: ['identify-picture'] })).toBe('pictures');
  expect(imagesFor({ images: 'none', kinds: ['concepts'] })).toBe('none');
});

it('has a line in the prompt for every kind of question', () => {
  for (const kind of QUESTION_KINDS) {
    const prompt = build({ kinds: [kind.value] });
    expect(prompt.split('Kinds of questions')[1]!.split('\n')[1]!.length).toBeGreaterThan(30);
  }
  expect(new Set(QUESTION_KINDS.map(k => k.value)).size).toBe(QUESTION_KINDS.length);
});

describe('a custom difficulty mix', () => {
  const fields = (changes: Partial<PromptFields> = {}): PromptFields => ({ ...structuredClone(DEFAULT_PROMPT_FIELDS), ...changes });

  it('starts from the mix as it stands, so no count jumps', () => {
    const d = fields({ numQuestions: '15', difficulty: 'balanced' });
    const before = bandCounts(d);
    pickDifficulty(d, 'custom');
    expect(d.difficulty).toBe('custom');
    expect(d.customMix).toEqual(before);
    expect(bandCounts(d)).toEqual(before);
  });

  it('sets the question count to the sum of its bands', () => {
    const d = fields({ numQuestions: '10', difficulty: 'custom', customMix: [3, 5, 2] });
    setBand(d, 2, 6);
    expect(d.customMix).toEqual([3, 5, 6]);
    expect(d.numQuestions).toBe('14');
    expect(bandCounts(d)).toEqual([3, 5, 6]);
    // Emptied while being retyped: counted as none.
    setBand(d, 0, Number.NaN);
    expect(d.numQuestions).toBe('11');
  });

  it('scales to a new question count, and always adds up to it', () => {
    expect(splitDifficulty(20, 'custom', [2, 0, 3])).toEqual([8, 0, 12]);
    for (let n = 1; n <= 100; n++) {
      expect(splitDifficulty(n, 'custom', [1, 4, 2]).reduce((a, b) => a + b, 0)).toBe(n);
    }
  });

  it('splits as balanced when it holds nothing usable', () => {
    expect(splitDifficulty(10, 'custom', [0, 0, 0])).toEqual([3, 5, 2]);
    expect(splitDifficulty(10, 'custom', undefined)).toEqual([3, 5, 2]);
    expect(splitDifficulty(10, 'custom', [-1, 2, 3])).toEqual([3, 5, 2]);
  });

  it('writes its counts into the prompt', () => {
    const prompt = build({ numQuestions: '9', difficulty: 'custom', customMix: [0, 2, 7] });
    expect(prompt).toContain('- 0 recall questions');
    expect(prompt).toContain('- 2 conceptual questions');
    expect(prompt).toContain('- 7 challenging questions');
  });

  it('survives a draft saved before it, or broken', () => {
    expect(cleanDraft({ ...DEFAULT_DRAFT, difficulty: 'custom', customMix: [1, 2, 3] }).customMix).toEqual([1, 2, 3]);
    expect(cleanDraft({ ...DEFAULT_DRAFT, difficulty: 'custom', customMix: 'x' as unknown as [number, number, number] }).customMix).toEqual([3, 5, 2]);
    expect(cleanDraft({ ...DEFAULT_DRAFT, customMix: [1, 2.5, 3] }).customMix).toEqual([3, 5, 2]);
    const old = { ...DEFAULT_DRAFT } as Partial<typeof DEFAULT_DRAFT>;
    delete old.customMix;
    delete old.numOpen;
    delete old.openLength;
    const clean = cleanDraft(old as typeof DEFAULT_DRAFT);
    expect(clean.customMix).toEqual([3, 5, 2]);
    expect(clean.numOpen).toBe('2');
    expect(clean.openLength).toBe('short');
  });
});

describe('open-ended questions', () => {
  it('are none unless that kind is chosen, and at most all of them', () => {
    expect(openCount({ kinds: ['concepts'], numOpen: '3' }, 10)).toBe(0);
    expect(openCount({ kinds: ['concepts', 'open'], numOpen: '3' }, 10)).toBe(3);
    expect(openCount({ kinds: ['open'], numOpen: '30' }, 10)).toBe(10);
    expect(openCount({ kinds: ['open'], numOpen: '' }, 10)).toBe(2);
  });

  it('asks for exactly that many, and options only for the rest', () => {
    const prompt = build({ numQuestions: '15', numOptions: '4', kinds: ['concepts', 'open'], numOpen: '3' });
    expect(prompt).toContain('Write a quiz of multiple-choice and open-ended questions');
    expect(prompt).toContain('Number of questions: 15 (3 open-ended, 12 multiple choice)');
    expect(prompt).toContain('Options per multiple-choice question: 4, exactly one correct');
    expect(prompt).toContain('Open-ended questions (exactly 3): ask for a short written answer (2 to 5 sentences)');
    expect(prompt).toContain('An open-ended question has "answer"');
  });

  it('can be the whole quiz', () => {
    const prompt = build({ numQuestions: '5', kinds: ['open'], numOpen: '5' });
    expect(prompt).toContain('Write a quiz of open-ended questions');
    expect(prompt).toContain('Number of questions: 5, all open-ended');
    expect(prompt).not.toContain('Options per');
  });

  it('can be essays, graded against the points a full answer makes', () => {
    const prompt = build({ kinds: ['open'], numOpen: '2', openLength: 'essay' });
    expect(prompt).toContain('Open-ended questions (exactly 2): ask for an essay (3 to 5 paragraphs)');
    expect(prompt).toContain('the points a full answer makes, one per line (separated by \\n)');
  });

  it('leaves a quiz without them as it was', () => {
    const prompt = build({ numQuestions: '10', numOpen: '4', openLength: 'essay' });
    expect(prompt).toContain('Write a multiple-choice quiz');
    expect(prompt).toContain('Number of questions: 10\nOptions per question: 4');
    expect(prompt).not.toContain('open-ended');
  });
});

describe('the question plan', () => {
  const fields = (changes: Partial<PromptFields> = {}): PromptFields => ({ ...structuredClone(DEFAULT_PROMPT_FIELDS), ...changes });

  it('starts from the settings: the count, recall first, the kinds in turn, open-ended last', () => {
    const plan = planFromSettings(fields({ numQuestions: '10', difficulty: 'balanced', kinds: ['concepts', 'code-output', 'open'], numOpen: '2', openLength: 'essay' }));
    expect(plan).toHaveLength(10);
    expect(plan.map(row => row.band)).toEqual(['recall', 'recall', 'recall', 'conceptual', 'conceptual', 'conceptual', 'conceptual', 'conceptual', 'challenging', 'challenging']);
    expect(plan.slice(0, 4).map(row => row.kind)).toEqual(['concepts', 'code-output', 'concepts', 'code-output']);
    expect(plan.map(row => row.format)).toEqual([...Array(8).fill('options'), 'essay', 'essay']);
    // A written answer goes to a question about ideas, not to one about what code prints.
    expect(plan.slice(8).map(row => row.kind)).toEqual(['concepts', 'concepts']);
    expect(plan.every(row => row.note === '')).toBe(true);
  });

  it('adds up to its count, difficulty mix, open-ended questions and kinds', () => {
    const plan: PlanRow[] = [
      { kind: 'math', band: 'recall', format: 'options', note: '' },
      { kind: 'compare', band: 'challenging', format: 'essay', note: '' },
      { kind: 'math', band: 'challenging', format: 'short', note: '' },
    ];
    expect(planShape(plan)).toEqual({ questions: 3, bands: [1, 0, 2], open: 2, kinds: ['math', 'compare', 'open'] });
  });

  it('sets the prompt only while it is on and has questions', () => {
    const plan: PlanRow[] = [
      { kind: 'definitions', band: 'recall', format: 'options', note: '  Newton’s   first law ' },
      { kind: 'compare', band: 'challenging', format: 'essay', note: '' },
    ];
    expect(usesPlan({ planOn: false, plan })).toBe(false);
    expect(usesPlan({ planOn: true, plan: [] })).toBe(false);
    const off = build({ planOn: false, plan, numQuestions: '10' });
    expect(off).toContain('Number of questions: 10');
    expect(off).not.toContain('Plan, in this order:');

    const on = build({ planOn: true, plan, numQuestions: '10', kinds: ['concepts'] });
    expect(on).toContain('Write a quiz of multiple-choice and open-ended questions');
    expect(on).toContain('Number of questions: 2 (1 open-ended, 1 multiple choice)');
    expect(on).toContain('Plan, in this order:\n1. recall, definitions: Newton’s first law\n2. challenging, compare and contrast, essay');
    expect(on).toContain('Essay: 3 to 5 paragraphs');
    expect(on).not.toContain('Short answer:');
    // The kinds the plan uses are described, not the ones in the settings; no mixed difficulty list.
    expect(on).toContain('The kinds in the plan:\n- Definition questions');
    expect(on).toContain('- Comparison questions');
    expect(on).not.toContain('Concept questions');
    expect(on).not.toContain('Difficulty:');
    expect(on).toContain('An open-ended question has "answer"');
  });

  it('is read back safely: rows that make no sense are dropped, and it is off without rows', () => {
    const raw = [
      { kind: 'concepts', band: 'recall', format: 'options', note: 'ok' },
      { kind: 'open', band: 'recall', format: 'short', note: '' },
      { kind: 'concepts', band: 'hard', format: 'options', note: '' },
      { kind: 'concepts', band: 'recall', format: 'options', note: 7 },
      null,
      { kind: 'concepts', band: 'recall', format: 'options', note: 'x'.repeat(400) },
    ];
    const plan = cleanPlan(raw);
    expect(plan.map(row => row.note.length)).toEqual([2, 0, 300]);
    expect(cleanPlan('nope')).toEqual([]);
    expect(cleanDraft({ ...DEFAULT_DRAFT, planOn: true, plan: [] }).planOn).toBe(false);
    expect(cleanDraft({ ...DEFAULT_DRAFT, planOn: true, plan: raw as PlanRow[] }).plan).toHaveLength(3);
    expect(cleanDraft({ ...DEFAULT_DRAFT, planOn: 'yes' as unknown as boolean, plan: raw as PlanRow[] }).planOn).toBe(false);
  });
});
