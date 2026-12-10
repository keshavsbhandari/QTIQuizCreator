#!/usr/bin/env node
// QTIQuiz Creator MCP server: lets Claude write a multiple-choice quiz, check it,
// and put it into Canvas (through the API, or as a QTI zip to import).

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { QUIZ_FORMAT, validateQuiz, buildQtiZip, toFileName, summarizeQuiz } from './quiz.js';
import { canvasFromEnv } from './canvas.js';

const quizInput = z
  .union([z.string(), z.record(z.string(), z.any())])
  .describe(`The quiz, as an object or a JSON string, in this format:\n${QUIZ_FORMAT}`);

const courseId = z
  .union([z.number().int().positive(), z.string().regex(/^\d+$/)])
  .describe('Canvas course id (the number in the course URL, /courses/<id>). Use list_courses to find it.');

const text = value => ({ content: [{ type: 'text', text: value }] });
const fail = value => ({ content: [{ type: 'text', text: value }], isError: true });

function checked(quiz) {
  const { quiz: normalized, problems } = validateQuiz(quiz);
  if (problems.length) {
    return { error: fail(`The quiz has ${problems.length} problem(s); fix them and try again:\n- ${problems.join('\n- ')}`) };
  }
  return { quiz: normalized };
}

async function defaultOutputDir(env) {
  if (env.QTI_OUTPUT_DIR) {
    return env.QTI_OUTPUT_DIR;
  }
  const downloads = path.join(homedir(), 'Downloads');
  try {
    if ((await stat(downloads)).isDirectory()) {
      return downloads;
    }
  } catch {
    // fall back below
  }
  return process.cwd();
}

export function createServer({ env = process.env, fetchImpl = globalThis.fetch, random } = {}) {
  const server = new McpServer({ name: 'qti-quiz-creator', version: '0.1.0' });
  const canvas = () => canvasFromEnv(env, fetchImpl);

  server.registerPrompt(
    'write_quiz',
    {
      title: 'Write a multiple-choice quiz',
      description: 'Write a Canvas-ready multiple-choice quiz from course material, then check it and put it into Canvas.',
      argsSchema: {
        topic: z.string().describe('What the quiz covers, or which attached files / Canvas pages to base it on'),
        title: z.string().optional().describe('Quiz title'),
        num_questions: z.string().optional().describe('Number of questions (default 10)'),
        num_options: z.string().optional().describe('Options per question (default 4)'),
        difficulty: z.string().optional().describe('Difficulty mix, e.g. "4 easy, 4 moderate, 2 hard"'),
        course_id: z.string().optional().describe('Canvas course id to create the quiz in')
      }
    },
    ({ topic, title, num_questions, num_options, difficulty, course_id }) => {
      const n = num_questions || '10';
      const k = num_options || '4';
      const destination = course_id
        ? `create it in Canvas course ${course_id} with create_canvas_quiz (leave it unpublished unless I say otherwise)`
        : 'ask me whether to create it in Canvas (create_canvas_quiz; list_courses finds the course) or export a QTI zip (export_qti_zip)';
      return {
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: `Write a multiple-choice quiz.

Topic / source material: ${topic}
${title ? `Title: ${title}\n` : ''}Number of questions: ${n}
Options per question: ${k}
Difficulty mix: ${difficulty || 'about 40% recall, 40% conceptual understanding, 20% critical thinking or edge cases'}

Guidelines:
- Base every question strictly on the source material. If it is a Canvas page, read it first with read_course_page.
- Exactly one correct option per question; the other options must be plausible but clearly wrong to someone who knows the material.
- Write feedback for every option explaining why it is right or wrong.
- No repeated questions or options; no "all of the above" / "none of the above".
- Put code in fenced blocks with a language (\`\`\`python ... \`\`\`).

Format:
${QUIZ_FORMAT}

Then:
1. Call validate_quiz and fix anything it reports.
2. Show me the questions with the correct answers marked.
3. ${destination}.`
          }
        }]
      };
    }
  );

  server.registerTool(
    'validate_quiz',
    {
      title: 'Check a quiz',
      description: 'Checks quiz JSON before it goes to Canvas: one correct option per question, no empty or duplicate options, valid structure. Returns the problems to fix, or a summary when it is ready.',
      inputSchema: { quiz: quizInput },
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async ({ quiz }) => {
      const result = checked(quiz);
      return result.error || text(`Quiz is valid.\n${summarizeQuiz(result.quiz)}`);
    }
  );

  server.registerTool(
    'export_qti_zip',
    {
      title: 'Export a QTI zip',
      description: 'Writes the quiz as a QTI 1.2 .zip that Canvas imports under Settings → Import Course Content → "QTI .zip file". Works without a Canvas token. Answer order is shuffled so the correct answer is not always first.',
      inputSchema: {
        quiz: quizInput,
        file_name: z.string().min(1).describe('Name for the zip and quiz identifier, e.g. "unit01-quiz"'),
        output_dir: z.string().optional().describe('Folder to save into. Defaults to QTI_OUTPUT_DIR or ~/Downloads.'),
        points_per_question: z.number().positive().default(1),
        allowed_attempts: z.number().int().min(-1).default(1).describe('-1 for unlimited'),
        shuffle_answers: z.boolean().default(false).describe('Let Canvas reshuffle answers for each student')
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
    },
    async ({ quiz, file_name, output_dir, points_per_question, allowed_attempts, shuffle_answers }) => {
      const result = checked(quiz);
      if (result.error) {
        return result.error;
      }
      const dir = output_dir ? path.resolve(output_dir.replace(/^~(?=$|\/)/, homedir())) : await defaultOutputDir(env);
      await mkdir(dir, { recursive: true });
      const target = path.join(dir, `${toFileName(file_name)}.zip`);
      const zip = await buildQtiZip(result.quiz, file_name, {
        pointsPerQuestion: points_per_question,
        allowedAttempts: allowed_attempts,
        shuffleAnswers: shuffle_answers,
        random
      });
      await writeFile(target, zip);
      return text(`Saved ${target} (${result.quiz.questions.length} questions, ${result.quiz.questions.length * points_per_question} points).\n` +
        'Import it in Canvas: course → Settings → Import Course Content → Content Type "QTI .zip file". The quiz arrives unpublished under Quizzes.');
    }
  );

  server.registerTool(
    'list_courses',
    {
      title: 'List my Canvas courses',
      description: 'Lists the Canvas courses you teach (teacher, TA or designer role) with their ids. Needs CANVAS_BASE_URL and CANVAS_API_TOKEN.',
      inputSchema: {
        include_student_courses: z.boolean().default(false).describe('Also list courses where you are not teaching staff')
      },
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async ({ include_student_courses }) => {
      const courses = await canvas().listCourses({ teachingOnly: !include_student_courses });
      if (!courses.length) {
        return text('No courses found for this Canvas account.');
      }
      return text(courses.map(c => `${c.id}: ${c.name} (${c.course_code}${c.term ? `, ${c.term}` : ''}${c.state === 'unpublished' ? ', unpublished' : ''})`).join('\n'));
    }
  );

  server.registerTool(
    'list_quizzes',
    {
      title: 'List quizzes in a course',
      description: 'Lists the Classic Quizzes in a Canvas course, to check what already exists before creating a new one.',
      inputSchema: { course_id: courseId },
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async ({ course_id }) => {
      const quizzes = await canvas().listQuizzes(course_id);
      if (!quizzes.length) {
        return text('This course has no Classic Quizzes yet.');
      }
      return text(quizzes.map(q => `${q.id}: ${q.title} (${q.question_count ?? '?'} questions, ${q.points_possible ?? 0} pts, ${q.published ? 'published' : 'unpublished'}) ${q.url}`).join('\n'));
    }
  );

  server.registerTool(
    'list_course_pages',
    {
      title: 'List course pages',
      description: 'Lists the wiki pages in a Canvas course so their content can be used as quiz source material.',
      inputSchema: {
        course_id: courseId,
        search_term: z.string().optional().describe('Only pages whose title contains this text')
      },
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async ({ course_id, search_term }) => {
      const pages = await canvas().listPages(course_id, search_term);
      if (!pages.length) {
        return text('No pages found.');
      }
      return text(pages.map(p => `${p.page_url}: ${p.title}${p.published ? '' : ' (unpublished)'}`).join('\n'));
    }
  );

  server.registerTool(
    'read_course_page',
    {
      title: 'Read a course page',
      description: 'Returns the text of a Canvas course page, to write quiz questions from it.',
      inputSchema: {
        course_id: courseId,
        page_url: z.string().min(1).describe('The page_url from list_course_pages')
      },
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async ({ course_id, page_url }) => {
      const page = await canvas().getPage(course_id, page_url);
      return text(`# ${page.title}\n${page.url}\n\n${page.text}`);
    }
  );

  server.registerTool(
    'create_canvas_quiz',
    {
      title: 'Create the quiz in Canvas',
      description: 'Creates a Classic Quiz in a Canvas course with all questions, answers and per-answer feedback. ' +
        'The quiz is created unpublished unless publish is true. Answer order is shuffled so the correct answer is not always first. ' +
        'Validate the quiz first and confirm the course with the user.',
      inputSchema: {
        course_id: courseId,
        quiz: quizInput,
        points_per_question: z.number().positive().default(1),
        quiz_type: z.enum(['assignment', 'practice_quiz']).default('assignment').describe('"assignment" is graded; "practice_quiz" is not'),
        publish: z.boolean().default(false).describe('Publish immediately so students can see it'),
        shuffle_answers: z.boolean().default(false).describe('Let Canvas reshuffle answers for each student'),
        allowed_attempts: z.number().int().min(-1).default(1).describe('-1 for unlimited'),
        time_limit_minutes: z.number().int().positive().optional(),
        due_at: z.string().optional().describe('ISO 8601 due date, e.g. 2026-12-20T23:59:00-06:00'),
        show_correct_answers: z.boolean().default(true)
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
    },
    async args => {
      const result = checked(args.quiz);
      if (result.error) {
        return result.error;
      }
      try {
        const created = await canvas().createQuiz(args.course_id, result.quiz, {
          pointsPerQuestion: args.points_per_question,
          quizType: args.quiz_type,
          published: args.publish,
          shuffleAnswers: args.shuffle_answers,
          allowedAttempts: args.allowed_attempts,
          timeLimitMinutes: args.time_limit_minutes ?? null,
          dueAt: args.due_at ?? null,
          showCorrectAnswers: args.show_correct_answers,
          random
        });
        return text(`Created "${result.quiz.title}" in course ${args.course_id}: ${created.questions_added} questions, ${created.points_possible} points, ` +
          `${created.published ? 'published' : 'unpublished (publish it in Canvas when ready)'}.\n${created.url}`);
      } catch (error) {
        if (error.partial) {
          return fail(`${error.message}\nThe quiz was created but is incomplete: ${error.partial.questionsAdded} of ${result.quiz.questions.length} questions added. ` +
            `It is unpublished; fix or delete it in Canvas: ${error.partial.url}`);
        }
        throw error;
      }
    }
  );

  return server;
}

// Run over stdio when started directly (not when imported by tests).
// realpath so it also starts through the npx / npm bin symlink.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
