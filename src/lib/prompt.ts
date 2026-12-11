// The prompt for ChatGPT, Claude or Gemini, built from the teacher's choices in step 1.

import { hasMath } from './math';
import type { Quiz } from './types';

const quizHasMath = (quiz: Quiz) => quiz.questions.some(q => hasMath(q.question) || q.options.some(o => hasMath(o[0]) || hasMath(o[2])));

export type Source = 'files' | 'topic' | 'text';
export type Difficulty = 'recall' | 'balanced' | 'challenging';
export type Level = 'intro' | 'intermediate' | 'advanced';
export type QuestionKind = 'concepts' | 'scenario' | 'definitions' | 'math' | 'code-output' | 'find-bug' | 'complete-code';

export interface PromptFields {
  title: string;
  description: string;
  source: Source;
  /** The topic, when the source is "topic". */
  topic: string;
  /** Optional: what to focus on. */
  focus: string;
  numQuestions: string;
  numOptions: string;
  difficulty: Difficulty;
  level: Level;
  kinds: QuestionKind[];
  /** Programming language for code questions (an id from LANGUAGES). */
  codeLanguage: string;
  /** Language the quiz is written in. */
  quizLanguage: string;
  extra: string;
}

export const DEFAULT_PROMPT_FIELDS: PromptFields = {
  title: '',
  description: '',
  source: 'files',
  topic: '',
  focus: '',
  numQuestions: '10',
  numOptions: '4',
  difficulty: 'balanced',
  level: 'intro',
  kinds: ['concepts', 'scenario'],
  codeLanguage: 'python',
  quizLanguage: 'English',
  extra: '',
};

/** The fields a saved preset keeps: everything except what changes every quiz. */
export const PRESET_FIELDS = ['source', 'numQuestions', 'numOptions', 'difficulty', 'level', 'kinds', 'codeLanguage', 'quizLanguage', 'extra'] as const;
export type PresetValues = Pick<PromptFields, (typeof PRESET_FIELDS)[number]>;

export const QUIZ_LANGUAGES = [
  'English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian', 'Hindi', 'Nepali', 'Bengali', 'Urdu',
  'Arabic', 'Chinese (Simplified)', 'Japanese', 'Korean', 'Vietnamese', 'Turkish',
];

export const CODE_KINDS: QuestionKind[] = ['code-output', 'find-bug', 'complete-code'];

const CODE_LANGUAGE_NAMES: Record<string, string> = {
  python: 'Python', java: 'Java', cpp: 'C++', c: 'C', csharp: 'C#', javascript: 'JavaScript', typescript: 'TypeScript',
  go: 'Go', rust: 'Rust', kotlin: 'Kotlin', swift: 'Swift', php: 'PHP', ruby: 'Ruby', r: 'R', matlab: 'MATLAB',
  sql: 'SQL', bash: 'Bash', json: 'JSON', xml: 'HTML', css: 'CSS', yaml: 'YAML', plaintext: 'pseudocode',
};

const LEVELS: Record<Level, string> = {
  intro: 'an introductory (first-year) course',
  intermediate: 'an intermediate course',
  advanced: 'an advanced course',
};

/** Share of recall / conceptual / challenging questions for each difficulty. */
const DIFFICULTY_MIX: Record<Difficulty, [number, number, number]> = {
  recall: [0.6, 0.3, 0.1],
  balanced: [0.3, 0.5, 0.2],
  challenging: [0.1, 0.4, 0.5],
};

/** Splits n questions by the difficulty mix; the counts always add up to n. */
export function splitDifficulty(n: number, difficulty: Difficulty): [recall: number, conceptual: number, challenging: number] {
  const shares = DIFFICULTY_MIX[difficulty];
  const exact = shares.map(share => share * n);
  const counts = exact.map(Math.floor);
  let left = n - counts.reduce((a, b) => a + b, 0);
  // Largest remainder first; ties go to the middle (conceptual) band.
  const order = [1, 0, 2].sort((a, b) => (exact[b]! - counts[b]!) - (exact[a]! - counts[a]!));
  for (let i = 0; left > 0; i = (i + 1) % 3, left--) {
    counts[order[i]!]!++;
  }
  return counts as [number, number, number];
}

function kindLines(kinds: QuestionKind[], language: string): string[] {
  const lang = CODE_LANGUAGE_NAMES[language] ?? language;
  const lines: Record<QuestionKind, string> = {
    concepts: 'Concept questions: test understanding of ideas and why they work, not memorized wording.',
    scenario: 'Application questions: put an idea into a short, realistic scenario and ask what happens or what to do.',
    definitions: 'Definition questions: test key terms and what they mean.',
    math: 'Math problems: a short calculation or equation to solve. Work it out step by step before writing the options, and base the wrong answers on common slips (a sign error, the order of operations, a dropped term).',
    'code-output': `Code-tracing questions: show a short ${lang} snippet (at most 12 lines) and ask what it prints or returns. Base the wrong answers on common tracing mistakes.`,
    'find-bug': `Debugging questions: show a short ${lang} snippet with exactly one bug and ask which change fixes it.`,
    'complete-code': `Completion questions: show ${lang} code with a blank (____) and ask which option completes it correctly.`,
  };
  const chosen = kinds.length ? kinds : DEFAULT_PROMPT_FIELDS.kinds;
  return chosen.map(kind => `- ${lines[kind]}`);
}

/**
 * Rules every request to the chat shares, after its own first ones: JSON that parses, plain text (chat
 * sites add bold, lists and search citations that Canvas would show as is), math as LaTeX and tables.
 * The ways to lay out several lines of math go in only when the quiz has math (see wantsMath): they
 * are long, and the prompt has to fit in a link. Examples read as in the text; JSON doubles each backslash.
 */
export function formatRules(first: number, fullMath = true): string {
  let i = first;
  const rules = [
    'The JSON must parse: straight double quotes, \\" for a double quote inside text, no comments and no trailing commas.',
    'Text is plain sentences: no **bold**, headings, bullet lists, links, citations or source markers such as [1].',
    String.raw`Write all math as LaTeX, even one variable or exponent in a sentence: \( … \) inside a sentence, $$ … $$ for an equation on its own line. Never plain text or Unicode (not x², √x or f′(x), but \(x^2\), \(\sqrt{x}\), \(f'(x)\)), never a single $; chemical formulas such as H₂O may stay text. In the JSON every backslash is doubled: "\\(x^2\\)".`,
    ...(fullMath ? [String.raw`Several lines of math go in one $$ … $$ block, each line ending with \\: \begin{aligned} with & before each = to line them up at the = sign; \begin{array}{l}, {c} or {r} for lines on the left, centered or on the right; \begin{cases} for a system of equations, or a function with conditions, e.g. f(x) = \begin{cases} x^2 & \text{if } x \ge 0 \\ -x & \text{if } x < 0 \end{cases}.`] : []),
    'Data goes in a Markdown table: a header row, then a |---|---| row, then one row per line.',
  ];
  return rules.map(rule => `${i++}. ${rule}`).join('\n');
}

const MATH_WORDS = /\b(math|algebra|equation|calculus|derivative|integral|geometry|trigonometr|statistic|probabilit|matri(x|ces)|vector|physics|formula|polynomial|logarithm|calculation|quadratic)/i;

/** Whether the quiz will have math worth the full LaTeX rules: Math problems is ticked, or the subject says so. */
export function wantsMath(fields: Pick<PromptFields, 'kinds' | 'title' | 'description' | 'topic' | 'focus' | 'extra'>): boolean {
  return fields.kinds.includes('math') || MATH_WORDS.test([fields.title, fields.description, fields.topic, fields.focus, fields.extra].join(' '));
}

function clampCount(value: string, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Sent first when the material comes later: ChatGPT sends a prompt from a link right away. */
export const WAIT_FOR_MATERIAL =
  'I will attach the material in my next message. If it is not attached to this conversation yet, ' +
  'reply only with "Please attach your material and I will write the quiz." and wait for it.';

export const WAIT_FOR_TEXT =
  'I will paste the material in my next message. If it is not in this conversation yet, ' +
  'reply only with "Please paste your material and I will write the quiz." and wait for it.';

export function buildPrompt(fields: PromptFields): string {
  const title = fields.title.trim() || 'Your quiz title';
  const description = fields.description.trim() || 'A short description for students';
  const questions = clampCount(fields.numQuestions, 10, 1, 100);
  const optionCount = clampCount(fields.numOptions, 4, 2, 10);
  const [recall, conceptual, challenging] = splitDifficulty(questions, fields.difficulty);
  const kinds = fields.kinds.length ? fields.kinds : DEFAULT_PROMPT_FIELDS.kinds;
  const hasCode = kinds.some(kind => CODE_KINDS.includes(kind));
  const english = !fields.quizLanguage || fields.quizLanguage === 'English';
  const topic = fields.topic.trim();

  const material = {
    files: 'the files I attach (slides, notes, readings)',
    text: 'the text I paste',
    topic: topic ? `this topic: ${topic}` : 'the topic in the title',
  }[fields.source];

  const exampleOptions = Array.from({ length: optionCount }, (_, i) =>
    `        ["Option ${i + 1} text", "${i === 0 ? '*' : ''}", "Why option ${i + 1} is right or wrong"]`,
  ).join(',\n');

  const parts: string[] = [];
  if (fields.source === 'files') {
    parts.push(WAIT_FOR_MATERIAL);
  } else if (fields.source === 'text') {
    parts.push(WAIT_FOR_TEXT);
  }

  parts.push(`Write a multiple-choice quiz for ${LEVELS[fields.level]}, based on ${material}.

Title: ${title}
Description: ${description}${fields.focus.trim() ? `\nFocus on: ${fields.focus.trim()}` : ''}
Number of questions: ${questions}
Options per question: ${optionCount}, exactly one correct

Difficulty:
- ${recall} recall question${recall === 1 ? '' : 's'} (facts and terms straight from the material)
- ${conceptual} conceptual question${conceptual === 1 ? '' : 's'} (explain, compare, apply)
- ${challenging} challenging question${challenging === 1 ? '' : 's'} (multi-step reasoning, edge cases, common misconceptions)

Kinds of questions (mix them across the quiz):
${kindLines(kinds, fields.codeLanguage).join('\n')}`);

  if (!english) {
    parts.push(`Language: write all quiz text (title, description, questions, options, feedback) in ${fields.quizLanguage}. ` +
      `Keep the JSON keys and the "*" marker exactly as shown${hasCode ? ', and keep code and code comments as they would appear in a real program' : ''}.`);
  }

  if (fields.extra.trim()) {
    parts.push(`Extra instructions:\n${fields.extra.trim()}`);
  }

  const grounding = fields.source === 'topic'
    ? '- Stay within the topic and what such a course normally covers. Do not invent facts.'
    : '- Use only the material I give you. Do not add facts it does not contain.';

  parts.push(`Quality rules:
${grounding}
- Each question has exactly one answer that is clearly correct; check every question before you reply.
- Wrong options are plausible and based on common misconceptions, not jokes.
- Keep the options of a question about the same length and style, so the longest one is not a giveaway.
- No "all of the above", "none of the above" or trick wording. Avoid negative questions; if you must use one, write NOT in capitals.
- Feedback teaches: say why the option is right, or what mistake leads to it.
- Do not repeat a question or test the same fact twice.
- Each question stands on its own: students see only the question, not your material, slides, pages or figures, so do not refer to them.
- Write all ${questions} questions in full, with no placeholders and nothing left out.${hasCode ? `
- For code questions, work out what the code really does, line by line, before writing the options. Make sure no wrong option is also true, and that the code runs as shown except for an intended bug.` : ''}`);

  parts.push(`Reply with only the JSON inside one \`\`\`json code block in the chat itself, not in a canvas or artifact (so the code keeps its indentation when copied), in exactly this format:
{
  "title": ${JSON.stringify(title)},
  "description": ${JSON.stringify(description)},
  "questions": [
    {
      "question": "Question text",
      "options": [
${exampleOptions}
      ]
    }
  ]
}

Rules for the JSON:
1. Each option is [text, marker, feedback]. The correct option's marker is "*"; the others are "".
2. Put code in a fenced block with its language, e.g. \`\`\`${hasCode ? fields.codeLanguage || 'python' : 'python'} ... \`\`\`, and short code in \`backticks\`. Write \\n for line breaks inside JSON strings.
${formatRules(3, wantsMath(fields))}`);

  return parts.join('\n\n');
}

/** The chat sites. ChatGPT and Claude take a prompt in the link; Gemini opens empty, and the prompt is pasted. */
export const CHAT_SITES: Record<'chatgpt' | 'claude' | 'gemini', { label: string; url?: (prompt: string) => string; home: string }> = {
  chatgpt: { label: 'ChatGPT', url: (prompt: string) => `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`, home: 'https://chatgpt.com/' },
  claude: { label: 'Claude', url: (prompt: string) => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`, home: 'https://claude.ai/new' },
  gemini: { label: 'Gemini', home: 'https://gemini.google.com/app' },
};

export type ChatSite = keyof typeof CHAT_SITES;

/** Browsers and these sites handle links of this length; past it, open the site and paste. */
export const MAX_PROMPT_URL = 8000;

export function chatLink(site: ChatSite, prompt: string): { url: string; prefilled: boolean } {
  const target = CHAT_SITES[site];
  const url = target.url?.(prompt);
  return url && url.length <= MAX_PROMPT_URL ? { url, prefilled: true } : { url: target.home, prefilled: false };
}

/**
 * Asks the chat to rewrite some questions of a quiz. The reply holds only the new questions, in the
 * same order, marked "update": true so the app swaps them in instead of replacing the whole quiz.
 */
export function buildRedoPrompt(quiz: Quiz, indexes: number[], note: string, codeLanguage = 'python'): string {
  const chosen = [...new Set(indexes)].sort((a, b) => a - b).filter(i => quiz.questions[i]);
  const numbers = chosen.map(i => i + 1);
  const list = numbers.length === 1 ? `question ${numbers[0]}` : `questions ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
  const current = JSON.stringify(
    { questions: chosen.map(i => ({ number: i + 1, question: quiz.questions[i]!.question, options: quiz.questions[i]!.options })) },
    null, 2);
  const others = quiz.questions.filter((_, i) => !chosen.includes(i)).map(q => `- ${q.question.split('\n')[0]!.slice(0, 140)}`);
  const parts = [`Please rewrite ${list} of the quiz "${quiz.title}". Keep the same topic, level and number of options, with exactly one correct answer each.`];
  if (note.trim()) {
    parts.push(`What to change: ${note.trim()}`);
  } else {
    parts.push('Write a better question on the same idea: clearer wording, plausible wrong options, and feedback that teaches.');
  }
  parts.push(`The ${chosen.length === 1 ? 'question' : 'questions'} to rewrite:\n\`\`\`json\n${current}\n\`\`\``);
  if (others.length) {
    parts.push(`Do not repeat these other questions of the quiz:\n${others.join('\n')}`);
  }
  parts.push(`Reply with only the JSON inside one \`\`\`json code block in the chat itself, not in a canvas or artifact, holding only the ${chosen.length === 1 ? 'new question' : `${chosen.length} new questions, in the same order`}, in exactly this format:
{
  "update": true,
  "title": ${JSON.stringify(quiz.title)},
  "questions": [
    {
      "number": ${numbers[0]},
      "question": "Question text",
      "options": [
        ["Option text", "*", "Why it is right"],
        ["Option text", "", "Why it is wrong"]
      ]
    }
  ]
}

Rules for the JSON:
1. Each option is [text, marker, feedback]. The correct option's marker is "*"; the others are "".
2. Put code in a fenced block with its language, e.g. \`\`\`${codeLanguage || 'python'} ... \`\`\`, and short code in \`backticks\`. Write \\n for line breaks inside JSON strings.
3. "number" is the number of the question it replaces.
${formatRules(4, quizHasMath(quiz))}`);
  return parts.join('\n\n');
}

/**
 * Asks the chat for one new question, to go into the quiz at a given place. The request ends with
 * the line the teacher completes: what the new question should be about.
 */
export function buildAddPrompt(quiz: Quiz, after: number, codeLanguage = 'python'): string {
  const where = after <= 0 ? 'at the start' : after >= quiz.questions.length ? 'at the end' : `after question ${after}`;
  const optionCount = quiz.questions[0]?.options.length ?? 4;
  const existing = quiz.questions.map((q, i) => `${i + 1}. ${q.question.split('\n')[0]!.slice(0, 140)}`);
  const language = codeLanguage && codeLanguage !== 'auto' ? ` If it has code, mark the code block as \`\`\`${codeLanguage}.` : '';
  return `Please write one new question for the quiz "${quiz.title}", to go ${where}. Match the other questions: the same level, ${optionCount} options, exactly one correct answer, and feedback for every option that teaches.${language}

The quiz so far (do not repeat these):
${existing.join('\n')}

Reply with only the JSON inside one \`\`\`json code block in the chat itself, not in a canvas or artifact, in exactly this format:
{
  "update": true,
  "add_after": ${Math.max(0, Math.min(after, quiz.questions.length))},
  "title": ${JSON.stringify(quiz.title)},
  "questions": [
    {
      "question": "Question text",
      "options": [
        ["Option text", "*", "Why it is right"],
        ["Option text", "", "Why it is wrong"]
      ]
    }
  ]
}

Rules for the JSON:
1. Each option is [text, marker, feedback]. The correct option's marker is "*"; the others are "".
2. Put code in a fenced block with its language, and short code in \`backticks\`. Write \\n for line breaks inside JSON strings.
${formatRules(3, quizHasMath(quiz))}

What the new question should be about: `;
}

/**
 * Asks the chat for a picture (ChatGPT, Gemini) or an SVG diagram (any chat) for one question. The
 * question and its answers go along for context; the request ends with the line the teacher
 * completes: what it should show.
 */
export function buildImagePrompt(quiz: Quiz, index: number, kind: 'picture' | 'diagram'): string {
  const question = quiz.questions[index]!;
  const answers = question.options.map(option => `- ${option[0].replace(/\s+/g, ' ').trim().slice(0, 200)}`).join('\n');
  const context = `The question (${quiz.title ? `from the quiz "${quiz.title}", ` : ''}number ${index + 1}):
${question.question.trim()}

Its answers (do not show which one is right):
${answers}`;
  if (kind === 'picture') {
    return `Please make one picture for this quiz question. It should help students picture the question without giving away the answer: no answer, no option letters, and text only where a label is needed. A wide (landscape) picture, clear on a white page.

${context}

What the picture should show: `;
  }
  return `Please draw one diagram for this quiz question, as SVG in one \`\`\`svg code block in the chat itself, not in a canvas or artifact. Give the <svg> a viewBox, a width of 600 to 900 and a white background; use dark lines and labels of at least 16px; put a short description of the diagram in a <title>. No scripts, outside images or web fonts. It must not give away the answer.

${context}

What the diagram should show: `;
}
