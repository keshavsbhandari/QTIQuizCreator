import { parseQuizJSON, questionKey, quizToJson, validateQuiz } from './quiz';

const good = {
  title: 'T',
  description: 'D',
  questions: [{ question: 'Q1', options: [['a', '*', 'yes'], ['b', '', 'no']] }],
};

describe('parseQuizJSON', () => {
  it('accepts fenced JSON and chat text around it', () => {
    expect(parseQuizJSON('```json\n' + JSON.stringify(good) + '\n```')).toEqual(good);
    expect(parseQuizJSON('Here you go:\n' + JSON.stringify(good) + '\nGood luck!')).toEqual(good);
  });
  it('reports invalid JSON plainly', () => {
    expect(() => parseQuizJSON('not json')).toThrow(/not valid JSON/);
  });
});

describe('validateQuiz', () => {
  it('returns a normalized quiz when valid', () => {
    const { quiz, problems } = validateQuiz(JSON.stringify({ ...good, questions: [{ question: 'Q', options: [['a', ' * ', 'f'], ['b']] }] }));
    expect(problems).toEqual([]);
    expect(quiz?.questions[0]?.options).toEqual([['a', '*', 'f'], ['b', '', '']]);
  });
  it('treats an empty box as nothing to check', () => {
    expect(validateQuiz('   ')).toEqual({ quiz: null, problems: [] });
  });
  it('lists every problem by question', () => {
    const { quiz, problems } = validateQuiz({
      title: '',
      questions: [
        { question: 'q1', options: [['a', '', ''], ['b', '', '']] },
        { question: 'q2', options: [['a', '*', ''], ['A', '*', '']] },
        { question: '', options: [] },
        { question: 'q4', options: [['only', '*', '']] },
        { question: 'q5', options: [['a', 'x', ''], ['b', '*', '']] },
      ],
    });
    expect(quiz).toBeNull();
    expect(problems).toEqual([
      '"title" is missing or empty.',
      'Question 1: mark exactly 1 correct option with "*" (found 0).',
      'Question 2, option 2: repeats another option ("A").',
      'Question 2: mark exactly 1 correct option with "*" (found 2).',
      'Question 3: the "question" text is missing.',
      'Question 4: needs at least 2 options.',
      'Question 5, option 1: the second item must be "*" or "".',
    ]);
  });
  it('needs a questions list', () => {
    expect(validateQuiz({ title: 't' }).problems).toEqual(['"questions" must be a non-empty list.']);
  });
});

it('questionKey ignores spacing differences', () => {
  expect(questionKey({ question: '  What is\n  x? ' })).toBe(questionKey({ question: 'What is x?' }));
});

it('reads a ```json reply whose questions hold their own code fences, keeping indentation', () => {
  const reply = [
    '```json',
    '{',
    '  "title": "Unit 6",',
    '  "description": "",',
    '  "questions": [{',
    '    "question": "What does it return?\\n\\n```python\\ndef f(n):\\n    if n == 0:\\n        return 0\\n    return n + f(n - 1)\\n```",',
    '    "options": [["6", "*", "3+2+1+0"], ["3", "", "Only the first call"]]',
    '  }]',
    '}',
    '```',
  ].join('\n');
  const { quiz, problems } = validateQuiz(reply);
  expect(problems).toEqual([]);
  expect(quiz?.questions[0]?.question).toContain('def f(n):\n    if n == 0:\n        return 0');
});

describe('quizToJson', () => {
  it('writes a quiz back in the format it was read from, unchanged', () => {
    const quiz = {
      title: 'Edited',
      description: 'With "quotes" and a\nnew line',
      questions: [
        { question: 'What prints?\n\n```python\nprint(1)\n```', options: [['1', '*', 'Yes'], ['2', '', '']] as [string, string, string][] },
      ],
    };
    const json = quizToJson(quiz);
    expect(validateQuiz(json)).toEqual({ quiz, problems: [] });
    expect(JSON.parse(json).questions[0].options[0]).toEqual(['1', '*', 'Yes']);
  });
});
