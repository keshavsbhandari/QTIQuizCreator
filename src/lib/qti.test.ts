import JSZip from 'jszip';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ASSESSMENT_IDENT, buildQtiZip, META_PATH, openProjectZip, toFileName, toIdentifier, unattachedImages, type ExportOptions } from './qti';
import { questionKey, quizToJson, validateQuiz } from './quiz';
import type { Quiz, QuizImage } from './types';

const quiz = validateQuiz({
  title: 'Ch 1 & 2: "Pointers" <basics>',
  description: 'Tests a < b & more',
  questions: [
    {
      question: 'What prints?\n\n```cpp\nvector<int> v{1,2};\n```',
      options: [['1', '', 'fb-one'], ['2', '*', 'fb-two'], ['0', '', 'fb-zero'], ['vector<int>', '', 'fb-type ]]> edge']],
    },
    { question: 'Second?', options: [['a', '', ''], ['b', '', ''], ['c', '*', 'right']] },
  ],
}).quiz as Quiz;

const options: ExportOptions = {
  renderCode: (code, language) => `<pre data-lang="${language}">${code.replace(/</g, '&lt;')}</pre>`,
  defaultLanguage: 'python',
  pointsPerQuestion: 2,
  allowedAttempts: 1,
  shuffleAnswers: false,
};

function image(questionKey: string, name: string, alt = ''): QuizImage {
  return { id: name, questionKey, name, type: 'image/png', alt, data: new Blob([new Uint8Array([137, 80, 78, 71])]), addedAt: Date.now() };
}

async function unzip(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const text = (name: string) => zip.file(name)!.async('string');
  return { zip, assessment: await text('assessment.xml'), manifest: await text('imsmanifest.xml'), meta: await text(META_PATH) };
}

function choicesOf(item: string) {
  const choices: Record<string, string> = {};
  for (const m of item.matchAll(/<response_label ident="([^"]+)">\s*<material>\s*<mattext[^>]*><!\[CDATA\[<p>([\s\S]*?)<\/p>/g)) {
    choices[m[1]!] = m[2]!;
  }
  return choices;
}

it('scores the correct option and links every feedback to its own option', async () => {
  const { assessment } = await unzip(await buildQtiZip(quiz, 'q', options));
  const items = assessment.split('<item ').slice(1);
  const expected: Record<string, string> = { '1': 'fb-one', '2': 'fb-two', '0': 'fb-zero', 'vector&lt;int&gt;': 'fb-type ]]&gt; edge', c: 'right' };
  items.forEach((item, qi) => {
    const choices = choicesOf(item);
    const correctId = item.match(/continue="No">\s*<conditionvar>\s*<varequal[^>]*>([^<]+)/)![1]!;
    expect(choices[correctId]).toBe(['2', 'c'][qi]);
    const rules = [...item.matchAll(/continue="Yes">\s*<conditionvar>\s*<varequal[^>]*>([^<]+)/g)].map(m => m[1]);
    const feedback = [...item.matchAll(/<itemfeedback ident="([^"]+)_fb">[\s\S]*?<!\[CDATA\[<p>([\s\S]*?)<\/p>/g)];
    expect(rules.sort()).toEqual(feedback.map(f => f[1]).sort());
    for (const [, id, text] of feedback) {
      expect(text).toBe(expected[choices[id!]!]);
    }
  });
  expect(assessment).toContain('<pre data-lang="cpp">vector&lt;int> v{1,2};</pre>');
});

it('puts the correct answer in every position over many exports', async () => {
  const positions = new Set<number>();
  for (let i = 0; i < 40; i++) {
    const { assessment } = await unzip(await buildQtiZip(quiz, 'q', options));
    const item = assessment.split('<item ')[1]!;
    const ids = Object.keys(choicesOf(item));
    const correctId = item.match(/continue="No">\s*<conditionvar>\s*<varequal[^>]*>([^<]+)/)![1]!;
    positions.add(ids.indexOf(correctId));
  }
  expect(positions.size).toBe(4);
});

it('writes points, attempts and shuffle settings into the quiz metadata', async () => {
  const { meta, assessment } = await unzip(await buildQtiZip(quiz, 'q', { ...options, allowedAttempts: -1, shuffleAnswers: true }));
  expect(meta.match(/<points_possible>4\.0<\/points_possible>/g)).toHaveLength(2);
  expect(meta).toContain('<allowed_attempts>-1</allowed_attempts>');
  expect(meta).toContain('<shuffle_answers>true</shuffle_answers>');
  expect(meta).toContain('<title>Ch 1 &amp; 2: &quot;Pointers&quot; &lt;basics&gt;</title>');
  expect(assessment).toContain('<fieldentry>unlimited</fieldentry>');
  expect(assessment.match(/<fieldentry>2<\/fieldentry>/g)).toHaveLength(2);
});

it('packages attached images into web_resources and references them from the question', async () => {
  const images = [
    image('What prints? ```cpp vector<int> v{1,2}; ```', 'My Diagram (1).PNG', 'A "vector" diagram'),
    image('Second?', 'chart.png'),
    image('Second?', 'chart.png'),
    image('A question that was removed', 'old.png'),
  ];
  const { zip, assessment, manifest } = await unzip(await buildQtiZip(quiz, 'q', { ...options, images }));
  const files = Object.keys(zip.files).filter(name => name.startsWith('web_resources/') && !zip.files[name]!.dir).sort();
  expect(files).toEqual([
    'web_resources/Uploaded Media/q01-My-Diagram-1.png',
    'web_resources/Uploaded Media/q02-chart-2.png',
    'web_resources/Uploaded Media/q02-chart.png',
  ]);
  expect(assessment).toContain('<img src="$IMS-CC-FILEBASE$/Uploaded%20Media/q01-My-Diagram-1.png" alt="A &quot;vector&quot; diagram" style="max-width:100%;height:auto;">');
  for (const file of files) {
    expect(manifest).toContain(`<file href="${file}"/>`);
  }
  expect(manifest).toContain('type="webcontent"');
  expect(unattachedImages(quiz, images).map(i => i.name)).toEqual(['old.png']);
});

it('produces well-formed XML', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'qti-'));
  const { assessment, manifest, meta } = await unzip(await buildQtiZip(quiz, 'q', { ...options, images: [image('Second?', 'x.png')] }));
  for (const [name, xml] of Object.entries({ assessment, manifest, meta })) {
    const file = path.join(dir, `${name}.xml`);
    writeFileSync(file, xml);
    execFileSync('xmllint', ['--noout', file]);
  }
});

it('puts the settings file where Canvas reads it: under the assessment\'s ident, as the manifest says', async () => {
  const { zip, assessment, manifest, meta } = await unzip(await buildQtiZip(quiz, 'q', options));
  // Canvas matches the manifest's href against "<migration id>/assessment_meta.xml"; anywhere else, the
  // description (and the notice to students) is dropped on import.
  expect(assessment).toContain(`<assessment ident="${ASSESSMENT_IDENT}"`);
  expect(META_PATH).toBe(`${ASSESSMENT_IDENT}/assessment_meta.xml`);
  expect(manifest).toMatch(/type="associatedcontent\/imscc_xmlv1p1\/learning-application-resource" href="assessment\/assessment_meta.xml">\s*<file href="assessment\/assessment_meta.xml"\/>/);
  expect(zip.file('assessment_meta.xml')).toBeNull();
  expect(meta).toContain('<quiz identifier=');
});

it('makes safe identifiers and file names', () => {
  expect(toIdentifier('Unit 01: Quiz/A')).toBe('Unit_01_Quiz_A');
  expect(toIdentifier('2024 quiz')).toBe('quiz_2024_quiz');
  expect(toFileName('Unit 01: Quiz/A')).toBe('Unit 01_ Quiz_A');
  expect(toFileName('...')).toBe('quiz');
});

describe('the zip opens again as a project', () => {
  it('gives back the quiz, its name and its images; Canvas sees only a comment', async () => {
    const quiz: Quiz = { title: 'Ünits — “quoted” -- dashes', description: 'D', questions: [
      { question: 'Q1 with `code`?', options: [['a', '*', 'yes'], ['b', '', 'no']] },
      { question: 'Q2?', options: [['c', '', 'no'], ['d', '*', 'yes']] },
    ] };
    const image = { id: 'i1', questionKey: questionKey(quiz.questions[1]!), name: 'pic.png', type: 'image/png', alt: 'A picture', data: new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), addedAt: 1 };
    const bytes = await buildQtiZip(quiz, 'My quiz', { renderCode: (c: string) => `<pre>${c}</pre>`, defaultLanguage: 'python', pointsPerQuestion: 1, allowedAttempts: 1, shuffleAnswers: false, images: [image] });
    const meta = await (await JSZip.loadAsync(bytes)).file(META_PATH)!.async('string');
    expect(meta).toMatch(/^<\?xml[^>]*\?>\n<!-- qtiquiz-project:[A-Za-z0-9+/=]+ -->\n<quiz /);
    const opened = await openProjectZip(bytes);
    expect(opened.quiz).toEqual(quiz);
    expect(opened.name).toBe('My quiz');
    expect(opened.images).toHaveLength(1);
    expect(opened.images[0]).toMatchObject({ questionKey: image.questionKey, name: 'pic.png', alt: 'A picture' });
    expect(new Uint8Array(await opened.images[0]!.data.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it('still opens a zip from an earlier version, with the meta file at the top', async () => {
    const quiz: Quiz = { title: 'Old', description: '', questions: [{ question: 'Q?', options: [['a', '*', ''], ['b', '', '']] }] };
    const zip = await JSZip.loadAsync(await buildQtiZip(quiz, 'Old', { renderCode: (c: string) => `<pre>${c}</pre>`, defaultLanguage: 'python', pointsPerQuestion: 1, allowedAttempts: 1, shuffleAnswers: false }));
    const old = new JSZip();
    old.file('assessment_meta.xml', await zip.file(META_PATH)!.async('string'));
    expect((await openProjectZip(await old.generateAsync({ type: 'uint8array' }))).quiz).toEqual(quiz);
  });

  it('says so for a zip from elsewhere, or a file that is not a zip', async () => {
    const other = new JSZip();
    other.file('assessment_meta.xml', '<?xml version="1.0"?><quiz/>');
    await expect(openProjectZip(await other.generateAsync({ type: 'uint8array' }))).rejects.toThrow('not made by QTIQuiz Creator');
    await expect(openProjectZip(new Uint8Array([1, 2, 3]))).rejects.toThrow('not a zip');
  });
});

it('keeps an image request on a question through validation and back to JSON', async () => {
  const { validateQuiz, quizToJson } = await import('./quiz');
  const json = JSON.stringify({ title: 'T', questions: [{ question: 'A?', options: [['a', '*', ''], ['b', '', '']], image: { type: 'picture', shows: ' a jar of marbles ' } }, { question: 'B?', options: [['a', '*', ''], ['b', '', '']], image: { type: 'video', shows: 'x' } }] });
  const { quiz } = validateQuiz(json);
  expect(quiz!.questions[0]!.image).toEqual({ type: 'picture', shows: 'a jar of marbles' });
  expect(quiz!.questions[1]!.image).toBeUndefined();
  expect(validateQuiz(quizToJson(quiz!)).quiz!.questions[0]!.image).toEqual({ type: 'picture', shows: 'a jar of marbles' });
});

it('exports an open-ended question as a Canvas essay question, its model answer as general feedback', async () => {
  const json = JSON.stringify({ title: 'Mixed', questions: [
    { question: 'Pick one?', options: [['a', '*', 'Yes'], ['b', '', 'No']] },
    { question: 'Explain why \\(x^2 \\ge 0\\).', answer: 'A square is never negative.' },
    { question: 'Describe the chart.', type: 'open' },
  ] });
  const { quiz: mixed, problems } = validateQuiz(json);
  expect(problems).toEqual([]);
  expect(mixed!.questions[1]).toEqual({ question: 'Explain why \\(x^2 \\ge 0\\).', options: [], answer: 'A square is never negative.' });
  expect(mixed!.questions[2]!.answer).toBe('');
  const { assessment } = await unzip(await buildQtiZip(mixed!, 'mixed', options));
  const items = assessment.split('<item ').slice(1);
  expect(items[0]).toContain('<fieldentry>multiple_choice_question</fieldentry>');
  expect(items[1]).toContain('<fieldentry>essay_question</fieldentry>');
  expect(items[1]).toContain('<response_str ident="response1" rcardinality="Single">');
  expect(items[1]).toContain('<itemfeedback ident="general_fb">');
  expect(items[1]).toContain('A square is never negative.');
  expect(items[2]).toContain('<fieldentry>essay_question</fieldentry>');
  expect(items[2]).not.toContain('general_fb');
  const dir = mkdtempSync(path.join(tmpdir(), 'qti-'));
  writeFileSync(path.join(dir, 'a.xml'), assessment);
  execFileSync('xmllint', ['--noout', path.join(dir, 'a.xml')]);
  // And back to JSON in the same shape the AI writes.
  expect(JSON.parse(quizToJson(mixed!)).questions[1]).toEqual({ question: 'Explain why \\(x^2 \\ge 0\\).', answer: 'A square is never negative.' });
});
