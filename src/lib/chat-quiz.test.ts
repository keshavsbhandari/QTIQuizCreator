import { diagramNumber, quizInText } from './chat-quiz';
import { buildPrompt, DEFAULT_PROMPT_FIELDS } from './prompt';

const quiz = JSON.stringify({
  title: 'Recursion',
  description: '',
  questions: [
    { question: 'What stops recursion?', options: [['A base case', '*', 'Yes'], ['A loop', '', 'No']] },
    { question: 'Where do calls wait?', options: [['The heap', '', 'No'], ['The call stack', '*', 'Yes']] },
  ],
}, null, 2);

it('finds a quiz and counts its questions', () => {
  expect(quizInText(quiz)).toEqual({ title: 'Recursion', questions: 2, update: false, diagrams: 0 });
  expect(quizInText(JSON.stringify({ ...JSON.parse(quiz), update: true }))?.update).toBe(true);
});

it('finds a quiz with a code block header or fences around it', () => {
  expect(quizInText(`json\nCopy code\n${quiz}`)?.questions).toBe(2);
  expect(quizInText('```json\n' + quiz + '\n```')?.questions).toBe(2);
});

it('waits while the reply is still streaming in', () => {
  expect(quizInText(quiz.slice(0, quiz.length - 20))).toBeNull();
});

it('ignores code that is not a quiz', () => {
  expect(quizInText('def f(n):\n    return n')).toBeNull();
  expect(quizInText('{"questions": [], "options": []}')).toBeNull();
  expect(quizInText('{"questions": "none", "options": 1}')).toBeNull();
  expect(quizInText('[{"questions": 1, "options": 2}]')).toBeNull();
});

it('ignores the example JSON in the prompt itself', () => {
  expect(quizInText(buildPrompt(DEFAULT_PROMPT_FIELDS))).toBeNull();
});

it('still finds a quiz that has problems, so the panel can show them', () => {
  const broken = JSON.stringify({ title: 'T', questions: [{ question: 'Q', options: [['a', '', ''], ['b', '', '']] }] });
  expect(quizInText(broken)?.questions).toBe(1);
});

it('counts the diagrams a quiz says come with it, and reads the question an SVG block is for', () => {
  const quiz = JSON.stringify({ title: 'T', questions: [
    { question: 'A?', options: [['a', '*', ''], ['b', '', '']], image: { type: 'diagram', shows: 'a triangle' } },
    { question: 'B?', options: [['a', '*', ''], ['b', '', '']], image: { type: 'picture', shows: 'a cell' } },
    { question: 'C?', options: [['a', '*', ''], ['b', '', '']] },
  ] });
  expect(quizInText(quiz)?.diagrams).toBe(1);
  expect(diagramNumber('<!-- question 12 -->\n<svg></svg>')).toBe(12);
  expect(diagramNumber('<!--Question 3-->')).toBe(3);
  expect(diagramNumber('<svg></svg>')).toBe(0);
});
