// Ready-made step 1 settings, one per department, listed under "Examples" next to saved settings.
// Each asks for 10 questions on a topic, so the AI can write the quiz without any files.
// Unlike a saved preset, an example also fills in the title, description, topic and focus.

import type { PromptFields } from './prompt';

export type ExampleValues = Omit<PromptFields, 'quizLanguage' | 'codeLanguage'> & Partial<Pick<PromptFields, 'codeLanguage'>>;

export interface Example {
  department: string;
  values: ExampleValues;
}

const TEN = { source: 'topic', numQuestions: '10', numOptions: '4' } as const;

export const EXAMPLES: Example[] = [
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
      kinds: ['concepts', 'code-output', 'find-bug', 'complete-code'],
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
      kinds: ['math', 'concepts', 'scenario'],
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
      kinds: ['concepts', 'scenario', 'math'],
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
      kinds: ['concepts', 'definitions', 'scenario'],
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
      kinds: ['concepts', 'definitions'],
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
      kinds: ['concepts', 'scenario'],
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
      kinds: ['definitions', 'scenario'],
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
      kinds: ['concepts', 'scenario'],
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
      kinds: ['concepts', 'scenario'],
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
      kinds: ['scenario', 'concepts'],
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
