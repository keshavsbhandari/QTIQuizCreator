// End-to-end tests: a real MCP client talks to the server, which talks to a mock Canvas API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import JSZip from 'jszip';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/index.js';

const TOKEN = 'test-token';
const requests = [];
let failQuestionAt = null;
let canvas;
let baseUrl;
let outDir;

const quiz = {
  title: 'Ch 1 & 2: "Pointers" <basics>',
  description: 'Tests a < b & more',
  questions: [
    {
      question: 'What prints?\n\n```cpp\nvector<int> v{1,2};\ncout << v.size();\n```',
      options: [['1', '', 'fb-one'], ['2', '*', 'fb-two'], ['0', '', 'fb-zero'], ['vector<int>', '', 'fb-type ]]> edge']]
    },
    { question: 'Second?', options: [['a', '', ''], ['b', '', ''], ['c', ' * ', 'right']] }
  ]
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

before(async () => {
  outDir = await mkdtemp(path.join(tmpdir(), 'qti-mcp-test-'));
  canvas = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      const url = new URL(req.url, baseUrl);
      const entry = { method: req.method, path: url.pathname, query: url.search, auth: req.headers.authorization, body: body ? JSON.parse(body) : null };
      requests.push(entry);
      if (entry.auth !== `Bearer ${TOKEN}`) {
        return send(res, 401, { errors: [{ message: 'Invalid access token.' }] });
      }
      const p = url.pathname;
      if (p === '/api/v1/courses') {
        const role = url.searchParams.get('enrollment_type');
        if (role === 'teacher' && url.searchParams.get('page') !== '2') {
          return send(res, 200, [{ id: 101, name: 'Data Structures', course_code: 'CS2308', term: { name: 'Fall 2026' }, workflow_state: 'available' }],
            { Link: `<${baseUrl}/api/v1/courses?enrollment_type=teacher&page=2&per_page=100>; rel="next"` });
        }
        if (role === 'teacher') {
          return send(res, 200, [{ id: 102, name: 'Algorithms', course_code: 'CS3358', workflow_state: 'unpublished' }]);
        }
        if (role === 'ta') {
          return send(res, 200, [{ id: 101, name: 'Data Structures', course_code: 'CS2308', workflow_state: 'available' }]);
        }
        return send(res, 200, []);
      }
      if (p === '/api/v1/courses/101/pages' && req.method === 'GET') {
        return send(res, 200, [{ title: 'Week 1: Arrays', url: 'week-1-arrays', published: true }]);
      }
      if (p === '/api/v1/courses/101/pages/week-1-arrays') {
        return send(res, 200, { title: 'Week 1: Arrays', html_url: `${baseUrl}/courses/101/pages/week-1-arrays`, body: '<h2>Arrays</h2><p>An array stores items &amp; is <b>contiguous</b>.</p><ul><li>O(1) access</li></ul>' });
      }
      if (p === '/api/v1/courses/101/quizzes' && req.method === 'POST') {
        return send(res, 200, { id: 555, html_url: `${baseUrl}/courses/101/quizzes/555`, ...entry.body.quiz });
      }
      if (p === '/api/v1/courses/101/quizzes' && req.method === 'GET') {
        return send(res, 200, [{ id: 555, title: 'Existing', published: false, question_count: 2, points_possible: 2, html_url: `${baseUrl}/courses/101/quizzes/555` }]);
      }
      if (p === '/api/v1/courses/101/quizzes/555/questions') {
        const count = requests.filter(r => r.path === p).length;
        if (failQuestionAt === count) {
          return send(res, 500, { errors: [{ message: 'boom' }] });
        }
        return send(res, 200, { id: 9000 + count });
      }
      if (p === '/api/v1/courses/101/quizzes/555' && req.method === 'PUT') {
        return send(res, 200, { id: 555, published: true });
      }
      send(res, 404, { errors: [{ message: 'The specified resource does not exist.' }] });
    });
  });
  await new Promise(resolve => canvas.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${canvas.address().port}`;
});

after(async () => {
  canvas.close();
  await rm(outDir, { recursive: true, force: true });
});

async function connect(env) {
  const server = createServer({ env: { QTI_OUTPUT_DIR: outDir, ...env } });
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

const call = (client, name, args) => client.callTool({ name, arguments: args });
const textOf = result => result.content.map(c => c.text).join('\n');

test('lists tools and the write_quiz prompt', async () => {
  const client = await connect({});
  const tools = (await client.listTools()).tools.map(t => t.name).sort();
  assert.deepEqual(tools, ['create_canvas_quiz', 'export_qti_zip', 'list_course_pages', 'list_courses', 'list_quizzes', 'read_course_page', 'validate_quiz']);
  const prompt = await client.getPrompt({ name: 'write_quiz', arguments: { topic: 'arrays', num_questions: '5', course_id: '101' } });
  const body = prompt.messages[0].content.text;
  assert.match(body, /Number of questions: 5/);
  assert.match(body, /Canvas course 101/);
});

test('validate_quiz accepts fenced JSON and reports problems by question', async () => {
  const client = await connect({});
  const ok = await call(client, 'validate_quiz', { quiz: 'Here you go:\n```json\n' + JSON.stringify(quiz) + '\n```' });
  assert.ok(!ok.isError, textOf(ok));
  assert.match(textOf(ok), /2 question/);

  const bad = await call(client, 'validate_quiz', { quiz: { title: 't', questions: [
    { question: 'q1', options: [['a', '', ''], ['b', '', '']] },
    { question: 'q2', options: [['a', '*', ''], ['A', '*', '']] }
  ] } });
  assert.ok(bad.isError);
  assert.match(textOf(bad), /Question 1: must have exactly 1 correct option marked "\*" \(found 0\)/);
  assert.match(textOf(bad), /Question 2, option 2: duplicates another option/);
  assert.match(textOf(bad), /Question 2: .*found 2/);
});

test('export_qti_zip writes a well-formed zip with correct scoring and feedback', async () => {
  const client = await connect({});
  const result = await call(client, 'export_qti_zip', { quiz, file_name: 'Unit 01: Quiz/A', points_per_question: 2 });
  assert.ok(!result.isError, textOf(result));
  const file = path.join(outDir, 'Unit 01_ Quiz_A.zip');
  const zip = await JSZip.loadAsync(await readFile(file));
  const assessment = await zip.file('assessment.xml').async('string');
  const meta = await zip.file('assessment_meta.xml').async('string');

  for (const name of ['assessment.xml', 'assessment_meta.xml', 'imsmanifest.xml']) {
    const xmlPath = path.join(outDir, name);
    await import('node:fs/promises').then(fs => zip.file(name).async('string').then(s => fs.writeFile(xmlPath, s)));
    execFileSync('xmllint', ['--noout', xmlPath]); // throws if not well-formed
  }
  assert.match(meta, /<points_possible>4\.0<\/points_possible>/);
  assert.match(assessment, /<code class="language-cpp">vector&lt;int&gt; v\{1,2\};\ncout &lt;&lt; v.size\(\);<\/code>/);

  const items = assessment.split('<item ').slice(1);
  items.forEach((item, qi) => {
    const choice = {};
    for (const m of item.matchAll(/<response_label ident="([^"]+)">\s*<material>\s*<mattext[^>]*><!\[CDATA\[<p>([\s\S]*?)<\/p>/g)) {
      choice[m[1]] = m[2];
    }
    const correctId = item.match(/continue="No">\s*<conditionvar>\s*<varequal[^>]*>([^<]+)/)[1];
    assert.equal(choice[correctId], ['2', 'c'][qi]);
    const feedback = [...item.matchAll(/<itemfeedback ident="([^"]+)_fb">[\s\S]*?<!\[CDATA\[<p>([\s\S]*?)<\/p>/g)];
    const rules = [...item.matchAll(/continue="Yes">\s*<conditionvar>\s*<varequal[^>]*>([^<]+)/g)].map(m => m[1]);
    assert.deepEqual(rules.sort(), feedback.map(f => f[1]).sort());
    const expected = { '1': 'fb-one', '2': 'fb-two', '0': 'fb-zero', 'vector&lt;int&gt;': 'fb-type ]]&gt; edge', c: 'right' };
    for (const [, id, text] of feedback) {
      assert.equal(text, expected[choice[id]]);
    }
  });
});

test('Canvas tools explain missing configuration', async () => {
  const client = await connect({});
  const result = await call(client, 'list_courses', {});
  assert.ok(result.isError);
  assert.match(textOf(result), /CANVAS_BASE_URL/);
});

test('list_courses follows pagination and merges teaching roles', async () => {
  const client = await connect({ CANVAS_BASE_URL: baseUrl, CANVAS_API_TOKEN: TOKEN });
  const out = textOf(await call(client, 'list_courses', {}));
  assert.match(out, /101: Data Structures \(CS2308, Fall 2026\)/);
  assert.match(out, /102: Algorithms \(CS3358, unpublished\)/);
  assert.equal(out.match(/101:/g).length, 1);
});

test('reads course pages as text', async () => {
  const client = await connect({ CANVAS_BASE_URL: baseUrl, CANVAS_API_TOKEN: TOKEN });
  assert.match(textOf(await call(client, 'list_course_pages', { course_id: 101 })), /week-1-arrays: Week 1: Arrays/);
  const page = textOf(await call(client, 'read_course_page', { course_id: '101', page_url: 'week-1-arrays' }));
  assert.match(page, /An array stores items & is contiguous\./);
  assert.match(page, /- O\(1\) access/);
});

test('create_canvas_quiz creates the quiz, questions with feedback, then publishes', async () => {
  requests.length = 0;
  failQuestionAt = null;
  const client = await connect({ CANVAS_BASE_URL: baseUrl, CANVAS_API_TOKEN: TOKEN });
  const result = await call(client, 'create_canvas_quiz', { course_id: 101, quiz, points_per_question: 2, publish: true, time_limit_minutes: 15 });
  assert.ok(!result.isError, textOf(result));
  assert.match(textOf(result), /2 questions, 4 points, published/);

  const [createQuiz, q1, q2, publish] = requests;
  assert.equal(createQuiz.body.quiz.published, false);
  assert.equal(createQuiz.body.quiz.time_limit, 15);
  assert.equal(createQuiz.body.quiz.title, quiz.title);
  assert.equal(createQuiz.body.quiz.description, '<p>Tests a &lt; b &amp; more</p>');

  const answers = q1.body.question.answers;
  assert.equal(q1.body.question.points_possible, 2);
  assert.equal(q1.body.question.question_type, 'multiple_choice_question');
  assert.match(q1.body.question.question_text, /<pre><code class="language-cpp">vector&lt;int&gt;/);
  assert.equal(answers.length, 4);
  assert.deepEqual(answers.filter(a => a.answer_weight === 100).map(a => a.answer_text), ['2']);
  const fb = Object.fromEntries(answers.map(a => [a.answer_text, a.answer_comments]));
  assert.deepEqual(fb, { '1': 'fb-one', '2': 'fb-two', '0': 'fb-zero', 'vector<int>': 'fb-type ]]> edge' });
  assert.equal(answers.find(a => a.answer_text === 'vector<int>').answer_html, '<p>vector&lt;int&gt;</p>');
  assert.equal(q2.body.question.answers.find(a => a.answer_weight === 100).answer_text, 'c');
  assert.equal(publish.method, 'PUT');
  assert.equal(publish.body.quiz.published, true);
  assert.ok(requests.every(r => r.auth === `Bearer ${TOKEN}`));
});

test('correct answer position varies', async () => {
  const positions = new Set();
  const client = await connect({ CANVAS_BASE_URL: baseUrl, CANVAS_API_TOKEN: TOKEN });
  for (let i = 0; i < 30; i++) {
    requests.length = 0;
    await call(client, 'create_canvas_quiz', { course_id: 101, quiz });
    positions.add(requests[1].body.question.answers.findIndex(a => a.answer_weight === 100));
  }
  assert.equal(positions.size, 4);
});

test('create_canvas_quiz reports a partial failure without publishing', async () => {
  requests.length = 0;
  failQuestionAt = 2;
  const client = await connect({ CANVAS_BASE_URL: baseUrl, CANVAS_API_TOKEN: TOKEN });
  const result = await call(client, 'create_canvas_quiz', { course_id: 101, quiz, publish: true });
  failQuestionAt = null;
  assert.ok(result.isError);
  assert.match(textOf(result), /1 of 2 questions added/);
  assert.match(textOf(result), /courses\/101\/quizzes\/555/);
  assert.ok(!requests.some(r => r.method === 'PUT'));
});

test('bad token and plain-http hosts are rejected', async () => {
  const wrong = await connect({ CANVAS_BASE_URL: baseUrl, CANVAS_API_TOKEN: 'nope' });
  const result = await call(wrong, 'list_quizzes', { course_id: 101 });
  assert.ok(result.isError);
  assert.match(textOf(result), /401.*Check CANVAS_API_TOKEN/);

  const insecure = await connect({ CANVAS_BASE_URL: 'http://canvas.example.edu', CANVAS_API_TOKEN: TOKEN });
  assert.match(textOf(await call(insecure, 'list_courses', {})), /must use https/);
});
