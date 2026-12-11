import { buildPrompt, chatLink, DEFAULT_PROMPT_FIELDS, MAX_PROMPT_URL, splitDifficulty, WAIT_FOR_MATERIAL, WAIT_FOR_TEXT, buildPromptParts, GUIDES_HEADING, imagesFor, QUESTION_KINDS, type PromptFields } from './prompt';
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
  expect(build({})).toContain('Reply with only the JSON inside one ```json code block in the chat itself, not in a canvas or artifact');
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
