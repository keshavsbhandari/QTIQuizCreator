// The prompt for ChatGPT, Claude or Gemini, built from the teacher's choices in step 1. It has two
// parts: the request (what quiz to write) and the guides (how to write code, math, tables and images),
// which go with every prompt, whatever the subject, so a quiz that turns out to need math or code
// still comes back right. The app shows the guides folded away under the prompt.

import type { Quiz } from './types';

export type Source = 'files' | 'topic' | 'text';
/** The three set mixes, or "custom": as many of each band as the teacher says (see customMix). */
export type Difficulty = 'recall' | 'balanced' | 'challenging' | 'custom';
/** How long an open-ended answer is: a few sentences, or an essay of a few paragraphs. */
export type OpenLength = 'short' | 'essay';
export type Level = 'intro' | 'intermediate' | 'advanced';
export type ImageMode = 'none' | 'diagrams' | 'pictures';

export interface KindChoice {
  value: string;
  /** As the document shows it, in lower case; the form starts it with a capital. */
  label: string;
  note: string;
  group: 'Ideas and words' | 'Numbers and data' | 'Pictures' | 'Code' | 'Interactive';
}

/** Every kind of question, grouped as the menus show them. */
export const QUESTION_KINDS = [
  { value: 'concepts', label: 'concepts', note: 'Why ideas work, not memorized wording', group: 'Ideas and words' },
  { value: 'scenario', label: 'apply to a scenario', note: 'A short, realistic situation', group: 'Ideas and words' },
  { value: 'definitions', label: 'definitions', note: 'Key terms and what they mean', group: 'Ideas and words' },
  { value: 'compare', label: 'compare and contrast', note: 'How two related ideas differ', group: 'Ideas and words' },
  { value: 'cause-effect', label: 'cause and effect', note: 'What leads to what', group: 'Ideas and words' },
  { value: 'order', label: 'put steps in order', note: 'Steps of a process, events in time', group: 'Ideas and words' },
  { value: 'best-choice', label: 'best approach', note: 'Several work; one is best, and why', group: 'Ideas and words' },
  { value: 'true-statement', label: 'which statement is true', note: 'Four claims, one true', group: 'Ideas and words' },
  { value: 'passage', label: 'read a short passage', note: 'Meaning, evidence or claim of a few lines', group: 'Ideas and words' },
  { value: 'open', label: 'open-ended (written answer)', note: 'A few sentences, graded by hand in Canvas', group: 'Ideas and words' },
  { value: 'math', label: 'math problems', note: 'Calculations and equations, drawn as math', group: 'Numbers and data' },
  { value: 'wrong-step', label: 'find the wrong step', note: 'A worked solution with one mistake', group: 'Numbers and data' },
  { value: 'read-data', label: 'read a table or chart', note: 'What the numbers show', group: 'Numbers and data' },
  { value: 'estimate', label: 'estimate', note: 'A sensible size or order of magnitude', group: 'Numbers and data' },
  { value: 'units', label: 'units and conversions', note: 'Convert, or find the unit of a result', group: 'Numbers and data' },
  { value: 'label-diagram', label: 'label a diagram', note: 'A diagram with parts marked A, B, C…', group: 'Pictures' },
  { value: 'identify-picture', label: 'what is in the picture', note: 'Identify a specimen, artwork, device…', group: 'Pictures' },
  { value: 'code-output', label: 'what does this code print?', note: 'Trace a short snippet', group: 'Code' },
  { value: 'find-bug', label: 'find the bug', note: 'One bug, which change fixes it', group: 'Code' },
  { value: 'complete-code', label: 'complete the code', note: 'Fill in the blank', group: 'Code' },
  { value: 'which-code', label: 'which code does this', note: 'Four snippets, one does the task', group: 'Code' },
  { value: 'complexity', label: 'running time', note: 'Big-O of a short snippet', group: 'Code' },
  { value: 'explore-model', label: 'explore a model (sliders)', note: 'Sliders change a model; students read values and a graph', group: 'Interactive' },
  { value: 'explore-data', label: 'explore a data set', note: 'A table students sort and chart, then answer from', group: 'Interactive' },
  { value: 'run-code', label: 'run and change code', note: 'JavaScript students edit and run before answering', group: 'Interactive' },
  { value: 'simulation', label: 'interactive simulation', note: 'A small HTML and JavaScript page to play with', group: 'Interactive' },
] as const satisfies readonly KindChoice[];

export type QuestionKind = (typeof QUESTION_KINDS)[number]['value'];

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
  /**
   * With difficulty "custom": how many recall, conceptual and challenging questions. Scaled to the
   * question count when that changes, so the bands always add up to it (see splitDifficulty).
   */
  customMix: [recall: number, conceptual: number, challenging: number];
  level: Level;
  kinds: QuestionKind[];
  /** How many questions are open-ended, when that kind is chosen; the rest have options. */
  numOpen: string;
  /** How long an open-ended answer is. */
  openLength: OpenLength;
  /**
   * Whether the teacher's own plan sets the quiz question by question. While it does, the question
   * count, difficulty mix, kinds and open-ended count all come from it (see planShape).
   */
  planOn: boolean;
  /** The plan, kept while it is off so turning it on again brings it back. */
  plan: PlanRow[];
  /** Whether the chat adds images to the questions where they help (see imageGuide). */
  images: ImageMode;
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
  customMix: [3, 5, 2],
  level: 'intro',
  kinds: ['concepts', 'scenario'],
  numOpen: '2',
  openLength: 'short',
  planOn: false,
  plan: [],
  images: 'none',
  codeLanguage: 'python',
  quizLanguage: 'English',
  extra: '',
};

/** The fields a saved preset keeps: everything except what changes every quiz. */
export const PRESET_FIELDS = ['source', 'numQuestions', 'numOptions', 'difficulty', 'customMix', 'level', 'kinds', 'numOpen', 'openLength', 'planOn', 'plan', 'images', 'codeLanguage', 'quizLanguage', 'extra'] as const;
export type PresetValues = Pick<PromptFields, (typeof PRESET_FIELDS)[number]>;

/** Fields newer than some saved presets and the examples: loading one that lacks them puts these back. */
export const NEWER_FIELDS = (): Pick<PromptFields, 'customMix' | 'numOpen' | 'openLength' | 'planOn' | 'plan'> => ({
  customMix: [...DEFAULT_PROMPT_FIELDS.customMix],
  numOpen: DEFAULT_PROMPT_FIELDS.numOpen,
  openLength: DEFAULT_PROMPT_FIELDS.openLength,
  planOn: false,
  plan: [],
});

// ---- the plan: the quiz question by question ----

export type Band = 'recall' | 'conceptual' | 'challenging';
/** A question with options, or one answered in writing: a short answer or an essay. */
export type Format = 'options' | OpenLength;

/** One planned question: its kind, how hard it is, how it is answered, and what it should test. */
export interface PlanRow {
  kind: QuestionKind;
  band: Band;
  format: Format;
  /** What the question should test or be about, in a few words (optional). */
  note: string;
}

export const BANDS: Band[] = ['recall', 'conceptual', 'challenging'];
export const FORMATS: Format[] = ['options', 'short', 'essay'];
/** Most questions a plan holds, as the question count. */
export const MAX_PLAN = 100;
/** A plan's kinds: every kind but open-ended, which a row's format says instead. */
export const PLAN_KINDS = QUESTION_KINDS.filter(kind => kind.value !== 'open');

/**
 * The plan the settings describe, to start from: the question count, recall first and challenging
 * last as the difficulty mix says, the chosen kinds in turn, and the open-ended questions at the end.
 */
export function planFromSettings(fields: PromptFields): PlanRow[] {
  const n = clampCount(fields.numQuestions, 10, 1, MAX_PLAN);
  const [recall, conceptual] = splitDifficulty(n, fields.difficulty, fields.customMix);
  const open = openCount(fields, n);
  const chosen = fields.kinds.filter(kind => kind !== 'open');
  const kinds: QuestionKind[] = chosen.length ? chosen : ['concepts'];
  // A written answer suits a question about ideas more than, say, one about what code prints.
  const ideas = kinds.filter(kind => QUESTION_KINDS.find(k => k.value === kind)?.group === 'Ideas and words');
  const writtenKinds: QuestionKind[] = ideas.length ? ideas : ['concepts'];
  return Array.from({ length: n }, (_, i) => {
    const written = i >= n - open;
    return {
      kind: written ? writtenKinds[(i - (n - open)) % writtenKinds.length]! : kinds[i % kinds.length]!,
      band: i < recall ? 'recall' : i < recall + conceptual ? 'conceptual' : 'challenging',
      format: written ? fields.openLength : 'options',
      note: '',
    };
  });
}

/** What a plan adds up to: the count, the difficulty mix, the open-ended count and the kinds it uses. */
export function planShape(plan: readonly PlanRow[]): { questions: number; bands: [number, number, number]; open: number; kinds: QuestionKind[] } {
  const bands: [number, number, number] = [0, 0, 0];
  for (const row of plan) {
    bands[BANDS.indexOf(row.band)]!++;
  }
  const kinds = [...new Set(plan.map(row => row.kind))];
  const open = plan.filter(row => row.format !== 'options').length;
  return { questions: plan.length, bands, open, kinds: open ? [...kinds, 'open'] : kinds };
}

/** A plan read back from storage or a file: rows that make no sense are dropped, notes kept short. */
export function cleanPlan(raw: unknown): PlanRow[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.slice(0, MAX_PLAN).flatMap(row => {
    const { kind, band, format, note } = (row ?? {}) as Partial<Record<keyof PlanRow, unknown>>;
    if (!PLAN_KINDS.some(k => k.value === kind) || !BANDS.includes(band as Band) || !FORMATS.includes(format as Format)) {
      return [];
    }
    return [{ kind: kind as QuestionKind, band: band as Band, format: format as Format, note: typeof note === 'string' ? note.slice(0, 300) : '' }];
  });
}

/** Whether the plan sets the quiz: it is on and has questions. */
export const usesPlan = (fields: Pick<PromptFields, 'planOn' | 'plan'>) => !!fields.planOn && Array.isArray(fields.plan) && fields.plan.length > 0;

export const QUIZ_LANGUAGES = [
  'English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian', 'Hindi', 'Nepali', 'Bengali', 'Urdu',
  'Arabic', 'Chinese (Simplified)', 'Japanese', 'Korean', 'Vietnamese', 'Turkish',
];

export const CODE_KINDS: QuestionKind[] = ['code-output', 'find-bug', 'complete-code', 'which-code', 'complexity'];
/** Kinds whose questions carry an "interactive" part, drawn by the extension on Canvas. */
export const INTERACTIVE_QUESTION_KINDS: QuestionKind[] = ['explore-model', 'explore-data', 'run-code', 'simulation'];

/** The images a quiz gets: as chosen, or what a picture kind needs when "none" was left on. */
export function imagesFor(fields: Pick<PromptFields, 'images' | 'kinds'>): ImageMode {
  if (fields.images !== 'none') {
    return fields.images;
  }
  if (fields.kinds.includes('identify-picture')) {
    return 'pictures';
  }
  return fields.kinds.includes('label-diagram') ? 'diagrams' : 'none';
}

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

/** Share of recall / conceptual / challenging questions for each set difficulty. */
const DIFFICULTY_MIX: Record<Exclude<Difficulty, 'custom'>, [number, number, number]> = {
  recall: [0.6, 0.3, 0.1],
  balanced: [0.3, 0.5, 0.2],
  challenging: [0.1, 0.4, 0.5],
};

/**
 * Splits n questions by the difficulty mix (for "custom", in proportion to its counts); the counts
 * always add up to n. A custom mix with nothing in it splits as "balanced" does.
 */
export function splitDifficulty(n: number, difficulty: Difficulty, custom?: readonly number[]): [recall: number, conceptual: number, challenging: number] {
  const counts3 = difficulty === 'custom' && Array.isArray(custom) && custom.length === 3 && custom.every(c => Number.isFinite(c) && c >= 0) ? custom : null;
  const total = counts3 ? counts3.reduce((a, b) => a + b, 0) : 0;
  const shares = counts3 && total > 0 ? counts3.map(c => c / total) : DIFFICULTY_MIX[difficulty === 'custom' ? 'balanced' : difficulty];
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

/** The question count as the prompt reads it. */
export const questionCount = (d: Pick<PromptFields, 'numQuestions'>) => Math.min(100, Math.max(1, Number.parseInt(d.numQuestions, 10) || 10));

/** The counts each band gets now. */
export const bandCounts = (d: Pick<PromptFields, 'numQuestions' | 'difficulty' | 'customMix'>) => splitDifficulty(questionCount(d), d.difficulty, d.customMix);

/**
 * One band of a custom mix set to n: the mix becomes the counts as they stand with that one changed,
 * and the question count their sum (when there is at least one question).
 */
export function setBand(d: PromptFields, band: number, n: number) {
  const counts = [...bandCounts(d)] as [number, number, number];
  counts[band] = Math.min(100, Math.max(0, Number.isFinite(n) ? n : 0));
  d.customMix = counts;
  const total = counts.reduce((a, b) => a + b, 0);
  if (total > 0) {
    d.numQuestions = String(Math.min(100, total));
  }
}

/** Switching to custom starts from the mix as it stands, so no count jumps. */
export function pickDifficulty(d: PromptFields, value: Difficulty) {
  if (value === 'custom' && d.difficulty !== 'custom') {
    d.customMix = [...bandCounts(d)];
  }
  d.difficulty = value;
}

/** How many of the questions are open-ended: none unless that kind is chosen, and at most all of them. */
export function openCount(fields: Pick<PromptFields, 'kinds' | 'numOpen'>, questions: number): number {
  return fields.kinds.includes('open') ? Math.min(questions, clampCount(fields.numOpen, 2, 1, 100)) : 0;
}

/** The plan's own way of saying how a written question is answered (the format legend). */
const FORMAT_LEGEND: Record<OpenLength, string> = {
  short: 'Short answer: 2 to 5 sentences, no options; give "answer": a model answer, or the points a full answer makes.',
  essay: 'Essay: 3 to 5 paragraphs that explain, argue or analyse, no options; give "answer": the points a full answer makes, one per line (separated by \\n).',
};

const OPEN_LINES: Record<OpenLength, string> = {
  short: 'a short written answer (2 to 5 sentences) with no options; in place of "options", give "answer": a model answer, or the points a full answer makes, for grading by hand.',
  essay: 'an essay (3 to 5 paragraphs) that explains, argues or analyses, with no options; in place of "options", give "answer": the points a full answer makes, one per line (separated by \\n), for grading by hand.',
};

function kindLines(kinds: QuestionKind[], language: string, open: { count: number; length: OpenLength }): string[] {
  const lang = CODE_LANGUAGE_NAMES[language] ?? language;
  const lines: Record<QuestionKind, string> = {
    concepts: 'Concept questions: test understanding of ideas and why they work, not memorized wording.',
    scenario: 'Application questions: put an idea into a short, realistic scenario and ask what happens or what to do.',
    definitions: 'Definition questions: test key terms and what they mean.',
    compare: 'Comparison questions: ask how two related ideas, methods or cases differ, or what they share.',
    'cause-effect': 'Cause-and-effect questions: ask what leads to an outcome, or what follows from a change.',
    order: 'Order questions: list 3 to 5 steps or events, numbered, in a mixed order, and ask which order is right.',
    'best-choice': 'Judgment questions: describe a situation and ask which approach is best; the other options could work but are weaker, and the feedback says why.',
    'true-statement': 'Statement questions: give claims about one idea as the options and ask which one is true.',
    open: `Open-ended questions (exactly ${open.count}): ask for ${OPEN_LINES[open.length] ?? OPEN_LINES.short}`,
    passage: 'Passage questions: give a short original passage (2 to 4 sentences, not quoted from a published work) and ask about its meaning, evidence or claim.',
    math: 'Math problems: a short calculation or equation to solve. Work it out step by step before writing the options, and base the wrong answers on common slips (a sign error, the order of operations, a dropped term).',
    'wrong-step': 'Worked-solution questions: show a solution in numbered steps, lined up at the = sign, with exactly one wrong step, and ask which step is wrong.',
    'read-data': 'Data questions: give a small table of values and ask what it shows or what follows from it.',
    estimate: 'Estimation questions: ask for a sensible estimate or order of magnitude, with options far enough apart that only one is reasonable.',
    units: 'Unit questions: ask for a conversion, or the unit of a result; base the wrong answers on unit slips.',
    'label-diagram': 'Diagram questions: show a diagram with parts marked A, B, C… and ask what one marked part is or does.',
    'identify-picture': 'Picture questions: show a picture (a specimen, an artwork, a place, an instrument…) and ask what it shows or what it is an example of.',
    'code-output': `Code-tracing questions: show a short ${lang} snippet (at most 12 lines) and ask what it prints or returns. Base the wrong answers on common tracing mistakes.`,
    'find-bug': `Debugging questions: show a short ${lang} snippet with exactly one bug and ask which change fixes it.`,
    'complete-code': `Completion questions: show ${lang} code with a blank (____) and ask which option completes it correctly.`,
    'which-code': `Code-writing questions: describe a small task and give short ${lang} snippets as the options; exactly one does the task correctly.`,
    complexity: `Complexity questions: show a short ${lang} snippet and ask for its running time in big-O; work it out before writing the options.`,
    'explore-model': 'Model questions: give the question an "interactive" explorer (see Interactive parts below) with sliders for the quantities of a formula or model, readouts and, where it helps, a graph; ask something students find by moving the sliders (which setting gives the largest value, what happens as one grows, a value they read off), as a choice or a written answer.',
    'explore-data': 'Data-set questions: give the question an "interactive" data table (see Interactive parts below) of 6 to 20 rows of realistic, internally consistent values, with a chart; ask what the data shows, a trend, a comparison or an outlier students find by sorting or charting it.',
    'run-code': 'Run-the-code questions: give the question an "interactive" code runner (see Interactive parts below) with short JavaScript students can change and run; ask what happens when they change it in a stated way, or have them find and explain a behaviour. Trace the code yourself first.',
    simulation: 'Simulation questions: give the question an "interactive" page (see Interactive parts below): one small self-contained HTML page with inline CSS and JavaScript that simulates the idea (a pendulum, a market, a population, a circuit…) with controls; ask what students observe or conclude from it.',
  };
  const chosen = kinds.length ? kinds : DEFAULT_PROMPT_FIELDS.kinds;
  return chosen.map(kind => `- ${lines[kind]}`);
}

/** The plan in the prompt: one short line per question, then what its words mean. */
function planSection(plan: readonly PlanRow[]): string {
  const label = (kind: QuestionKind) => QUESTION_KINDS.find(k => k.value === kind)?.label ?? kind;
  const rows = plan.map((row, i) => {
    const parts = [row.band, label(row.kind), ...(row.format === 'options' ? [] : [row.format === 'essay' ? 'essay' : 'short answer'])];
    const note = row.note.trim().replace(/\s+/g, ' ');
    return `${i + 1}. ${parts.join(', ')}${note ? `: ${note}` : ''}`;
  });
  const formats = (['short', 'essay'] as const).filter(format => plan.some(row => row.format === format)).map(format => FORMAT_LEGEND[format]);
  return [
    'Plan, in this order:',
    ...rows,
    'Recall: facts from the material. Conceptual: explain, compare, apply. Challenging: multi-step reasoning, edge cases, misconceptions.',
    ...formats,
  ].join('\n');
}

/** The guides' heading: the app splits the prompt here to fold the guides away. */
export const GUIDES_HEADING = 'Guides (follow each one that applies to a question):';

/**
 * How to write code, math, tables and images, for every request to the chat whatever its subject.
 * The math examples are as they read in the text; the JSON doubles each backslash.
 */
/** How to write an "interactive" part, added to the guides when a quiz asks for one. */
export const INTERACTIVE_GUIDE = String.raw`- Interactive parts: a question can carry "interactive", one of these objects (students without the extension see a short note instead, so the question must still read sensibly):
  Explorer: {"kind": "explorer", "title": "…", "prompt": "what to try", "params": [{"name": "v0", "label": "Launch speed", "min": 5, "max": 40, "step": 1, "value": 20, "unit": "m/s"}], "outputs": [{"label": "Range", "expr": "v0^2*sin(2*deg(theta))/9.81", "unit": "m", "digits": 1}], "plot": {"curves": [{"expr": "x*tan(deg(theta)) - 9.81*x^2/(2*(v0*cos(deg(theta)))^2)", "label": "Path"}], "x": {"min": 0, "max": 170, "label": "Distance (m)"}, "y": {"min": 0, "max": 85, "label": "Height (m)"}, "points": [{"x": "…", "y": "…", "label": "Top"}]}}. 1 to 8 params; "expr" is a formula of the param names (and x in a curve) with + - * / ^, parentheses and sin cos tan asin acos atan sqrt abs exp ln log min max round floor ceil deg (degrees to radians) pi e; no other names, no code. Give "y" min and max so the axes stay put while sliders move.
  Data: {"kind": "data", "title": "…", "prompt": "…", "columns": ["Year", "Sales"], "rows": [[2020, 15.2], [2021, 18.9]], "chart": {"type": "bar" or "line" or "scatter", "x": "Year", "y": ["Sales"]}}; numbers as JSON numbers.
  Code runner: {"kind": "code", "title": "…", "prompt": "…", "language": "javascript", "code": "console.log(…)"}: JavaScript only, printing with console.log, at most about 30 lines.
  Page: {"kind": "html", "title": "…", "prompt": "…", "height": 360, "html": "<!doctype html>…"}: one self-contained page with inline <style> and <script>; no outside files, fonts, images or network requests (it runs with no network); at most about 150 lines.
  The answer to the question must need the interactive part, and the part must not show the answer outright. In the JSON, escape quotes and line breaks inside "code" and "html" (" and 
).`;

export function buildGuides(codeLanguage = 'python', images: ImageMode = 'none', interactive = false): string {
  const fence = '```';
  const lines = [
    GUIDES_HEADING,
    `- Code: put it in a fenced block with its language, e.g. ${fence}${codeLanguage && codeLanguage !== 'auto' ? codeLanguage : 'python'} ... ${fence}, short code in \`backticks\`, and \\n for line breaks in the JSON. Trace the code line by line before writing the options: no wrong option may also be true, and it runs as shown except for an intended bug.`,
    String.raw`- Math: write all math as LaTeX, even one variable or exponent in a sentence: \( … \) inside a sentence, $$ … $$ for an equation on its own line. Never plain text or Unicode (not x², √x or f′(x), but \(x^2\), \(\sqrt{x}\), \(f'(x)\)), never a single $; chemical formulas such as H₂O may stay text. In the JSON every backslash is doubled: "\\(x^2\\)".`,
    String.raw`- Several lines of math: one $$ … $$ block, each line ending with \\: \begin{aligned} with & before each = to line them up; \begin{array}{l}, {c} or {r} for lines on the left, centered or on the right; \begin{cases} for a system of equations or a function with conditions, e.g. f(x) = \begin{cases} x^2 & \text{if } x \ge 0 \\ -x & \text{if } x < 0 \end{cases}.`,
    '- Tables: a Markdown table, with a header row, then a |---|---| row, then one row per line.',
  ];
  if (interactive) {
    lines.push(INTERACTIVE_GUIDE);
  }
  if (images !== 'none') {
    lines.push(`- Images: give an image to the questions where seeing one helps (at most about one in three, and every question that needs one), adding "image": {"type": "diagram", "shows": "what it shows"}.${images === 'pictures' ? ' Use "type": "picture" where a photo-like picture helps more; make no picture now, I will ask for each one afterwards.' : ''} After the JSON block, add one ${fence}xml block per diagram holding its SVG code (xml, not svg, so the chat shows the code rather than drawing it), its first line <!-- question N --> (N = the question's number): a viewBox, a width of 600 to 900, a white background, dark lines, labels of at least 16px and a <title>; no scripts, outside images or web fonts. An image never gives the answer away.`);
  }
  return lines.join('\n');
}

const JSON_RULES = [
  'The JSON must parse: straight double quotes, \\" for a double quote inside text, no comments and no trailing commas.',
  'Text is plain sentences: no **bold**, headings, bullet lists, links, citations or source markers such as [1].',
];

const INTERACTIVE_RULE = 'A question with an interactive part adds "interactive": {…} beside "question" (see Interactive parts under Guides); it may have options or be open-ended.';

const OPEN_RULE = 'An open-ended question has "answer" (a model answer) in place of "options": {"question": "…", "answer": "…"}.';

const numbered = (rules: string[]) => rules.map((rule, i) => `${i + 1}. ${rule}`).join('\n');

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

/** The whole prompt: the request, then the guides. */
export function buildPrompt(fields: PromptFields): string {
  const { request, guides } = buildPromptParts(fields);
  return `${request}\n\n${guides}`;
}

/** The request for this quiz, and the guides that go with every prompt. */
export function buildPromptParts(fields: PromptFields): { request: string; guides: string } {
  const title = fields.title.trim() || 'Your quiz title';
  const description = fields.description.trim() || 'A short description for students';
  const plan = usesPlan(fields) ? fields.plan : null;
  const shape = plan ? planShape(plan) : null;
  const questions = shape ? shape.questions : clampCount(fields.numQuestions, 10, 1, 100);
  const optionCount = clampCount(fields.numOptions, 4, 2, 10);
  const [recall, conceptual, challenging] = shape ? shape.bands : splitDifficulty(questions, fields.difficulty, fields.customMix);
  const kinds = shape ? shape.kinds : fields.kinds.length ? fields.kinds : DEFAULT_PROMPT_FIELDS.kinds;
  const open = shape ? shape.open : openCount({ kinds, numOpen: fields.numOpen ?? DEFAULT_PROMPT_FIELDS.numOpen }, questions);
  const withOptions = questions - open;
  const hasCode = kinds.some(kind => CODE_KINDS.includes(kind));
  const images = imagesFor({ images: fields.images ?? 'none', kinds });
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

  const counts = !open
    ? `Number of questions: ${questions}\nOptions per question: ${optionCount}, exactly one correct`
    : withOptions
      ? `Number of questions: ${questions} (${open} open-ended, ${withOptions} multiple choice)\nOptions per multiple-choice question: ${optionCount}, exactly one correct`
      : `Number of questions: ${questions}, all open-ended`;
  parts.push(`Write a ${open ? (withOptions ? 'quiz of multiple-choice and open-ended questions' : 'quiz of open-ended questions') : 'multiple-choice quiz'} for ${LEVELS[fields.level]}, based on ${material}.

Title: ${title}
Description: ${description}${fields.focus.trim() ? `\nFocus on: ${fields.focus.trim()}` : ''}
${counts}

${plan ? planSection(plan) : `Difficulty:
- ${recall} recall question${recall === 1 ? '' : 's'} (facts and terms straight from the material)
- ${conceptual} conceptual question${conceptual === 1 ? '' : 's'} (explain, compare, apply)
- ${challenging} challenging question${challenging === 1 ? '' : 's'} (multi-step reasoning, edge cases, common misconceptions)

Kinds of questions (mix them across the quiz):
${kindLines(kinds, fields.codeLanguage, { count: open, length: fields.openLength ?? 'short' }).join('\n')}`}${plan ? `\n\nThe kinds in the plan:\n${kindLines(kinds.filter(kind => kind !== 'open'), fields.codeLanguage, { count: 0, length: 'short' }).join('\n')}` : ''}`);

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
- Each question stands on its own: students see only the question, not your material or figures, so never refer to them.
- Write all ${questions} questions in full, with no placeholders and nothing left out.`);

  parts.push(`Reply with only the JSON inside one \`\`\`json code block${images === 'none' ? '' : ', then the diagrams (see Images below),'} in the chat itself, not a canvas or artifact (so code keeps its indentation), in exactly this format:
{
  "title": ${JSON.stringify(title)},
  "description": ${JSON.stringify(description)},
  "questions": [
    {
      "question": "Question text",
      "level": "recall|conceptual|challenging",
      "options": [
${exampleOptions}
      ]
    }
  ]
}

Rules for the JSON:
${numbered(['Each option is [text, marker, feedback]. The correct option\'s marker is "*"; the others are "".', ...(kinds.includes('open') ? [OPEN_RULE] : []), ...(kinds.some(kind => INTERACTIVE_QUESTION_KINDS.includes(kind)) ? [INTERACTIVE_RULE] : []), ...JSON_RULES])}`);

  return { request: parts.join('\n\n'), guides: buildGuides(hasCode ? fields.codeLanguage : 'python', images, kinds.some(kind => INTERACTIVE_QUESTION_KINDS.includes(kind))) };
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
    { questions: chosen.map(i => {
      const q = quiz.questions[i]!;
      return { number: i + 1, question: q.question, ...(q.options.length ? { options: q.options } : { answer: q.answer ?? '' }), ...(q.interactive ? { interactive: q.interactive } : {}) };
    }) },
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
      "level": "recall|conceptual|challenging",
      "options": [
        ["Option text", "*", "Why it is right"],
        ["Option text", "", "Why it is wrong"]
      ]
    }
  ]
}

Rules for the JSON:
${numbered(['Each option is [text, marker, feedback]. The correct option\'s marker is "*"; the others are "".', '"number" is the number of the question it replaces.', ...(chosen.some(i => !quiz.questions[i]!.options.length) ? [`${OPEN_RULE} Keep an open-ended question open-ended.`] : []), ...(chosen.some(i => quiz.questions[i]!.interactive) ? ['Keep a question\'s "interactive" part (improve it if asked), so the question still needs it.'] : []), ...JSON_RULES])}

${buildGuides(codeLanguage, 'none', chosen.some(i => quiz.questions[i]!.interactive))}`);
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
  return `Please write one new question for the quiz "${quiz.title}", to go ${where}. Match the other questions: the same level, ${optionCount} options, exactly one correct answer, and feedback for every option that teaches.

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
      "level": "recall|conceptual|challenging",
      "options": [
        ["Option text", "*", "Why it is right"],
        ["Option text", "", "Why it is wrong"]
      ]
    }
  ]
}

Rules for the JSON:
${numbered(['Each option is [text, marker, feedback]. The correct option\'s marker is "*"; the others are "".', ...JSON_RULES])}

${buildGuides(codeLanguage)}

What the new question should be about: `;
}

/**
 * Asks the chat for a picture (ChatGPT, Gemini) or an SVG diagram (any chat) for one question. The
 * question and its answers go along for context; the request ends with the line the teacher
 * completes: what it should show.
 */
export function buildImagePrompt(quiz: Quiz, index: number, kind: 'picture' | 'diagram', shows = ''): string {
  const question = quiz.questions[index]!;
  const answers = question.options.map(option => `- ${option[0].replace(/\s+/g, ' ').trim().slice(0, 200)}`).join('\n');
  const context = `The question (${quiz.title ? `from the quiz "${quiz.title}", ` : ''}number ${index + 1}):
${question.question.trim()}

Its answers (do not show which one is right):
${answers}`;
  if (kind === 'picture') {
    return `Please make one picture for this quiz question. It should help students picture the question without giving away the answer: no answer, no option letters, and text only where a label is needed. A wide (landscape) picture, clear on a white page.

${context}

What the picture should show: ${shows}`;
  }
  return `Please draw one diagram for this quiz question, as SVG code in one \`\`\`xml code block in the chat itself (xml, not svg, so the chat shows the code rather than drawing it), not in a canvas or artifact. Give the <svg> a viewBox, a width of 600 to 900 and a white background; use dark lines and labels of at least 16px; put a short description of the diagram in a <title>. No scripts, outside images or web fonts. It must not give away the answer.

${context}

What the diagram should show: ${shows}`;
}
