// Ready-made step 1 settings, one per department, listed under "Examples" next to saved settings.
// Each asks for 10 questions on a topic, so the AI can write the quiz without any files.
// Unlike a saved preset, an example also fills in the title, description, topic and focus.

import { QUESTION_KINDS, type PromptFields } from './prompt';

/** What an example sets. Left out, the custom mix and the open-ended count and length take their defaults. */
export type ExampleValues = Omit<PromptFields, 'quizLanguage' | 'codeLanguage' | 'customMix' | 'numOpen' | 'openLength'>
  & Partial<Pick<PromptFields, 'codeLanguage' | 'customMix' | 'numOpen' | 'openLength'>>;

export interface Example {
  department: string;
  values: ExampleValues;
}

const TEN = { source: 'topic', numQuestions: '10', numOptions: '4', images: 'none' } as const;

export const EXAMPLES: Example[] = [
  {
    department: 'All features',
    // One question of every kind, so it has more than the other examples' ten: its prompt is too long for
    // a link, so "Open in" copies it to paste; "Add to" beside the chat is not affected.
    values: {
      ...TEN,
      numQuestions: '26',
      title: 'Data Science Basics: Every Kind of Question',
      description: 'A sample quiz with every kind of question, equations, code, a table, diagrams, a picture, written answers and interactive parts',
      topic: 'Introductory data science: statistics, Python, tables and charts, and how data is collected and used',
      focus: 'mean and standard deviation; a line through two points; Python loops and lists; reading a table and a chart; sampling and bias',
      difficulty: 'balanced',
      level: 'intro',
      kinds: QUESTION_KINDS.map(k => k.value),
      images: 'pictures',
      codeLanguage: 'python',
      extra: 'Write exactly one question of each kind above. Use each of these at least once: an equation in a sentence, steps lined up at =, a system of equations, a function with conditions, Python code, a table, two diagrams (a bar chart, a labeled scatter plot), one picture, and one interactive part of each kind (an explorer, a data set, a code runner and a page).',
    },
  },
  {
    department: 'Computer Science',
    values: {
      ...TEN,
      title: 'Week 4: Loops and Functions',
      description: 'for and while loops, writing functions, parameters and return values',
      topic: 'Python loops and functions for first-year programming students',
      focus: 'off-by-one errors, range(), return vs print, scope of variables',
      difficulty: 'balanced',
      level: 'intro',
      kinds: ['concepts', 'code-output', 'find-bug', 'complete-code', 'complexity'],
      codeLanguage: 'python',
      extra: 'Keep every code snippet under 10 lines.',
    },
  },
  {
    department: 'Mathematics',
    values: {
      ...TEN,
      title: 'Algebra: Systems, Steps and Piecewise Functions',
      description: 'Solving systems of equations, checking a worked solution step by step, and functions defined in pieces',
      topic: 'Systems of linear equations, multi-step equation solving, and piecewise functions',
      focus: 'solving 2×2 and 3×3 systems by elimination and substitution; finding the wrong step in a worked solution; evaluating and reading piecewise functions; inequalities and their solution sets',
      difficulty: 'balanced',
      level: 'intermediate',
      kinds: ['math', 'wrong-step', 'concepts', 'read-data'],
      extra: 'Write every formula as LaTeX. Show each system of equations as a cases block, each worked solution as an aligned block lined up at the = sign, and each piecewise function as a cases block with its conditions. Include one question with a table of values. Make wrong options the results of common mistakes.',
    },
  },
  {
    department: 'Physics',
    values: {
      ...TEN,
      title: "Newton's Laws of Motion",
      description: 'Force, mass and acceleration, and forces in pairs',
      topic: "Newton's three laws of motion",
      focus: 'free-body diagrams, net force, F = ma, action and reaction pairs, friction',
      difficulty: 'balanced',
      level: 'intro',
      kinds: ['concepts', 'scenario', 'math', 'units'],
      images: 'diagrams',
      extra: 'Include three short calculations with SI units, with the formulas as LaTeX. Use \\(g = 9.8\\ \\text{m/s}^2\\).',
    },
  },
  {
    department: 'Chemistry',
    values: {
      ...TEN,
      title: 'Chemical Bonding',
      description: 'Ionic, covalent and metallic bonds, and molecular shape',
      topic: 'Chemical bonding and molecular geometry',
      focus: 'electronegativity, Lewis structures, VSEPR shapes, polarity',
      difficulty: 'balanced',
      level: 'intro',
      kinds: ['concepts', 'definitions', 'scenario', 'units'],
      extra: 'Write chemical formulas as text with Unicode subscripts, such as H₂O and CO₂; write equations and calculations as LaTeX.',
    },
  },
  {
    department: 'Biology',
    values: {
      ...TEN,
      title: 'Cell Structure and Function',
      description: 'Organelles and what they do, in plant and animal cells',
      topic: 'Eukaryotic and prokaryotic cell structure',
      focus: 'organelle functions, the cell membrane, differences between plant, animal and bacterial cells',
      difficulty: 'recall',
      level: 'intro',
      kinds: ['concepts', 'definitions', 'label-diagram'],
      images: 'diagrams',
      extra: '',
    },
  },
  {
    department: 'History',
    values: {
      ...TEN,
      title: 'The Industrial Revolution',
      description: 'Causes, inventions and how it changed work and cities',
      topic: 'The Industrial Revolution in Britain, 1760–1850',
      focus: 'causes, key inventions, factory work, urbanization, social reform',
      difficulty: 'balanced',
      level: 'intermediate',
      kinds: ['concepts', 'cause-effect', 'order', 'open'],
      extra: 'Ask about causes and effects, not only dates and names.',
    },
  },
  {
    department: 'English & Literature',
    values: {
      ...TEN,
      title: 'Literary Devices',
      description: 'Recognizing figurative language and its effect',
      topic: 'Literary devices in poetry and prose',
      focus: 'metaphor, simile, personification, irony, foreshadowing, alliteration, imagery',
      difficulty: 'balanced',
      level: 'intro',
      kinds: ['definitions', 'scenario', 'passage', 'open'],
      extra: 'For scenario questions, write a short original example sentence and ask which device it uses. Do not quote published works.',
    },
  },
  {
    department: 'Economics',
    values: {
      ...TEN,
      title: 'Supply and Demand',
      description: 'How markets set prices, and what shifts them',
      topic: 'Supply, demand and market equilibrium',
      focus: 'shifts vs movements along a curve, equilibrium, price controls, elasticity',
      difficulty: 'balanced',
      level: 'intro',
      kinds: ['concepts', 'scenario', 'read-data'],
      extra: 'Use everyday markets, such as coffee, concert tickets and rent.',
    },
  },
  {
    department: 'Psychology',
    values: {
      ...TEN,
      title: 'Research Methods in Psychology',
      description: 'How psychologists design studies and read results',
      topic: 'Research methods in psychology',
      focus: 'independent and dependent variables, correlation vs causation, sampling, ethics, validity',
      difficulty: 'challenging',
      level: 'intermediate',
      kinds: ['concepts', 'scenario', 'compare'],
      extra: 'Describe a short made-up study in each scenario question.',
    },
  },
  {
    department: 'Nursing & Health Sciences',
    values: {
      ...TEN,
      title: 'Safe Medication Administration',
      description: 'The rights of medication administration and dosage checks',
      topic: 'Safe medication administration in nursing practice',
      focus: 'the rights of medication administration, dosage calculation, allergies, reporting errors',
      difficulty: 'challenging',
      level: 'intermediate',
      kinds: ['scenario', 'concepts', 'best-choice'],
      extra: 'Use realistic clinical scenarios without patient names. Include two dosage calculations.',
    },
  },
];

/** The value an example has in the settings list; kept apart from the names of saved settings. */
export const exampleKey = (index: number) => `example:${index}`;

export function exampleFor(key: string): Example | undefined {
  const match = /^example:(\d+)$/.exec(key);
  return match ? EXAMPLES[Number(match[1])] : undefined;
}

export const exampleName = (example: Example) => `${example.department}: ${example.values.title}`;
