import { equationImageMath, fixLatexText, hasMath, repairJsonBackslashes, splitMath } from './math';
import { parseQuizJSON, validateQuiz } from './quiz';
import { formatRichText } from './richtext';

const stub = (code: string, language: string) => `[${language}|${code}]`;

it('finds inline, display and bare-environment equations', () => {
  expect(splitMath('Solve \\(x+1=3\\) and $$y=2$$ or \\[z\\]')).toEqual([
    { text: 'Solve ' }, { tex: 'x+1=3', display: false }, { text: ' and ' }, { tex: 'y=2', display: true },
    { text: ' or ' }, { tex: 'z', display: true },
  ]);
  expect(splitMath('\\begin{cases} x=1 \\\\ y=2 \\end{cases}')).toEqual([{ tex: '\\begin{cases} x=1 \\\\ y=2 \\end{cases}', display: true }]);
  expect(hasMath('It costs $5 and $10.')).toBe(false);
});

it('writes equations as LaTeX for Canvas, without line breaks around a display one', () => {
  const html = formatRichText('Solve:\n$$\\begin{aligned}\n2x &= 8 \\\\\nx &= 4\n\\end{aligned}$$\nfor \\(x < 5\\).', stub, 'python');
  expect(html).toBe('<p>Solve:$$\\begin{aligned}\n2x &amp;= 8 \\\\\nx &amp;= 4\n\\end{aligned}$$for \\(x &lt; 5\\).</p>');
});

it('can write equations as Canvas equation images', () => {
  const html = equationImageMath('x^2', false);
  expect(html).toContain('class="equation_image"');
  expect(html).toContain('src="/equation_images/x%255E2?scale=1"');
  expect(html).toContain('data-equation-content="x^2"');
});

it('leaves equations in code alone', () => {
  expect(formatRichText('Use `\\(x\\)` here', stub, 'python')).toContain('>\\(x\\)</code>');
  expect(formatRichText('```bash\necho $$x$$\n```', stub, 'python')).toBe('[bash|echo $$x$$]');
});

it('draws Markdown tables with column alignment', () => {
  const html = formatRichText('Use the table:\n| x | f(x) |\n|:--|--:|\n| 1 | \\(3\\) |\n| 2 |\nThen answer.', stub, 'python');
  expect(html).toMatch(/^<p>Use the table:<\/p><table style="[^"]*"><thead><tr><th style="[^"]*text-align:left;">x<\/th><th style="[^"]*text-align:right;">f\(x\)<\/th><\/tr><\/thead>/);
  expect(html).toContain('<td style="border:1px solid #c7c7cf;padding:5px 12px;text-align:right;">\\(3\\)</td>');
  expect(html).toContain('<tr><td style="border:1px solid #c7c7cf;padding:5px 12px;text-align:left;">2</td><td style="border:1px solid #c7c7cf;padding:5px 12px;text-align:right;"></td></tr>');
  expect(html).toMatch(/<\/table><p>Then answer\.<\/p>$/);
});

it('does not take a line with a bar for a table', () => {
  expect(formatRichText('If |x| = 3\nthen x = 3 or -3', stub, 'python')).toBe('<p>If |x| = 3<br>then x = 3 or -3</p>');
});

it('repairs LaTeX the AI forgot to escape in its JSON', () => {
  expect(repairJsonBackslashes('{"a": "\\(x\\) \\n \\u00e9 \\v"}')).toBe('{"a": "\\\\(x\\\\) \\n \\u00e9 \\\\v"}');
  const raw = '{"title":"T","questions":[{"question":"What is \\(\\frac{1}{2} \\times 4\\)?\\nPick one.","options":[["\\(2\\)","*",""],["\\(\\theta \\neq 0\\)","",""]]}]}';
  const { quiz } = validateQuiz(raw);
  expect(quiz?.questions[0]?.question).toBe('What is \\(\\frac{1}{2} \\times 4\\)?\nPick one.');
  expect(quiz?.questions[0]?.options[1]?.[0]).toBe('\\(\\theta \\neq 0\\)');
});

it('puts back \\begin and \\right even in valid JSON', () => {
  const data = parseQuizJSON('{"q": "$$\\begin{cases} x \\right. \\end{cases}$$"}') as { q: string };
  expect(data.q).toBe('$$\\begin{cases} x \\right. \\end{cases}$$');
  expect(fixLatexText('line one\nnext line\ttab')).toBe('line one\nnext line\ttab');
});
