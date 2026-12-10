// Minimal Canvas LMS REST client for the calls this server needs (Classic Quizzes API).
// Docs: https://canvas.instructure.com/doc/api/

import { arrangeOptions, formatRichText } from './quiz.js';

export class CanvasError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export function canvasFromEnv(env = process.env, fetchImpl = globalThis.fetch) {
  const baseUrl = (env.CANVAS_BASE_URL || '').trim();
  const token = (env.CANVAS_API_TOKEN || '').trim();
  if (!baseUrl || !token) {
    throw new CanvasError(
      'Canvas is not configured. Set CANVAS_BASE_URL (e.g. https://canvas.yourschool.edu) and CANVAS_API_TOKEN ' +
      '(Canvas → Account → Settings → New Access Token) in this MCP server\'s environment. ' +
      'Without them you can still use validate_quiz and export_qti_zip.'
    );
  }
  return new CanvasClient(baseUrl, token, fetchImpl);
}

export class CanvasClient {
  constructor(baseUrl, token, fetchImpl = globalThis.fetch) {
    let url;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new CanvasError(`CANVAS_BASE_URL is not a valid URL: ${baseUrl}`);
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !local) {
      throw new CanvasError('CANVAS_BASE_URL must use https:// so the API token is not sent in clear text.');
    }
    this.origin = url.origin;
    this.token = token;
    this.fetch = fetchImpl;
  }

  async request(method, path, body) {
    const url = path.startsWith('http') ? path : `${this.origin}/api/v1${path}`;
    if (!url.startsWith(this.origin + '/')) {
      throw new CanvasError(`Refusing to send the Canvas token to another host: ${url}`);
    }
    const response = await this.fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!response.ok) {
      const detail = data?.errors
        ? (Array.isArray(data.errors) ? data.errors.map(e => e.message || JSON.stringify(e)).join('; ') : JSON.stringify(data.errors))
        : (typeof data === 'string' ? data.slice(0, 300) : response.statusText);
      const hint = {
        401: ' Check CANVAS_API_TOKEN: it may be wrong, expired, or revoked.',
        403: ' Your Canvas account may not have permission for this (you need a teacher/designer role in the course).',
        404: ' Check the course id and CANVAS_BASE_URL.'
      }[response.status] || '';
      throw new CanvasError(`Canvas ${method} ${path} failed (${response.status}): ${detail}.${hint}`, response.status);
    }
    return { data, link: response.headers.get('link') };
  }

  // Follows Canvas pagination (Link: <...>; rel="next").
  async getAll(path, maxPages = 20) {
    const results = [];
    let next = path + (path.includes('?') ? '&' : '?') + 'per_page=100';
    for (let page = 0; next && page < maxPages; page++) {
      const { data, link } = await this.request('GET', next);
      results.push(...(Array.isArray(data) ? data : []));
      const match = link && link.match(/<([^>]+)>;\s*rel="next"/);
      next = match ? match[1] : null;
    }
    return results;
  }

  async listCourses({ teachingOnly = true } = {}) {
    const query = ['state[]=available', 'state[]=unpublished', 'include[]=term'];
    if (teachingOnly) {
      query.push('enrollment_type=teacher');
    }
    let courses = await this.getAll(`/courses?${query.join('&')}`);
    if (teachingOnly) {
      // enrollment_type=teacher misses designer/TA roles; include them too
      const designer = await this.getAll(`/courses?state[]=available&state[]=unpublished&include[]=term&enrollment_type=designer`);
      const ta = await this.getAll(`/courses?state[]=available&state[]=unpublished&include[]=term&enrollment_type=ta`);
      const byId = new Map();
      for (const course of [...courses, ...designer, ...ta]) {
        if (!byId.has(course.id)) {
          byId.set(course.id, course);
        }
      }
      courses = [...byId.values()];
    }
    return courses.map(c => ({
      id: c.id,
      name: c.name,
      course_code: c.course_code,
      term: c.term?.name || null,
      state: c.workflow_state
    }));
  }

  async listQuizzes(courseId) {
    const quizzes = await this.getAll(`/courses/${encodeURIComponent(courseId)}/quizzes`);
    return quizzes.map(q => ({
      id: q.id,
      title: q.title,
      published: q.published,
      question_count: q.question_count,
      points_possible: q.points_possible,
      due_at: q.due_at,
      url: q.html_url
    }));
  }

  async listPages(courseId, searchTerm) {
    const search = searchTerm ? `?search_term=${encodeURIComponent(searchTerm)}` : '';
    const pages = await this.getAll(`/courses/${encodeURIComponent(courseId)}/pages${search}`);
    return pages.map(p => ({ title: p.title, page_url: p.url, published: p.published, updated_at: p.updated_at }));
  }

  async getPage(courseId, pageUrl) {
    const { data } = await this.request('GET', `/courses/${encodeURIComponent(courseId)}/pages/${encodeURIComponent(pageUrl)}`);
    return { title: data.title, text: htmlToText(data.body || ''), url: data.html_url };
  }

  // Creates an unpublished Classic Quiz, adds each question, then publishes if asked.
  async createQuiz(courseId, quiz, settings = {}) {
    const {
      pointsPerQuestion = 1,
      quizType = 'assignment',
      published = false,
      shuffleAnswers = false,
      allowedAttempts = 1,
      timeLimitMinutes = null,
      dueAt = null,
      showCorrectAnswers = true,
      keepOrder = false,
      random
    } = settings;
    const course = encodeURIComponent(courseId);

    const { data: created } = await this.request('POST', `/courses/${course}/quizzes`, {
      quiz: {
        title: quiz.title,
        description: quiz.description.trim() ? formatRichText(quiz.description) : '',
        quiz_type: quizType,
        shuffle_answers: shuffleAnswers,
        allowed_attempts: allowedAttempts,
        time_limit: timeLimitMinutes,
        due_at: dueAt,
        show_correct_answers: showCorrectAnswers,
        published: false
      }
    });

    const added = [];
    try {
      for (const [index, question] of quiz.questions.entries()) {
        const answers = arrangeOptions(question, { keepOrder, random }).map(option => ({
          answer_text: option.text,
          answer_html: formatRichText(option.text),
          answer_weight: option.correct ? 100 : 0,
          answer_comments: option.feedback,
          answer_comments_html: option.feedback.trim() ? formatRichText(option.feedback) : ''
        }));
        const { data } = await this.request('POST', `/courses/${course}/quizzes/${created.id}/questions`, {
          question: {
            question_name: `Question ${index + 1}`,
            question_text: formatRichText(question.question),
            question_type: 'multiple_choice_question',
            points_possible: pointsPerQuestion,
            position: index + 1,
            answers
          }
        });
        added.push(data.id);
      }
      if (published) {
        await this.request('PUT', `/courses/${course}/quizzes/${created.id}`, { quiz: { published: true } });
      }
    } catch (error) {
      error.partial = { quizId: created.id, url: created.html_url, questionsAdded: added.length };
      throw error;
    }

    return {
      quiz_id: created.id,
      url: created.html_url,
      questions_added: added.length,
      points_possible: added.length * pointsPerQuestion,
      published
    };
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function htmlToText(html) {
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|pre|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
