// A Classic Quiz's take page, as Canvas lays it out (see e2e/canvas.spec.ts), for the store screenshots and the
// film's captures: the questions are read from the zip the app downloads, so they are what an import carries.
import { execFileSync } from 'node:child_process';

export interface ZipItem {
  html: string;
  choices: string[];
  essay: boolean;
  points: string;
}

/** The questions and the description (the notice for students) of a downloaded QTI zip. */
export function readQuizZip(zipPath: string): { items: ZipItem[]; notice: string } {
  const items: ZipItem[] = [];
  let notice = '';
  const listed = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).split('\n').filter(n => n.endsWith('.xml'));
  const read = (name: string) => execFileSync('unzip', ['-p', zipPath, name], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const cdata = (s: string) => s.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '');
  for (const name of listed) {
    const text = read(name);
    for (const item of text.split('<item ').slice(1)) {
      const mats = [...item.matchAll(/<mattext texttype="text\/html">([\s\S]*?)<\/mattext>/g)].map(m => cdata(m[1]!));
      const essay = item.includes('essay_question');
      const points = /<fieldlabel>points_possible<\/fieldlabel>\s*<fieldentry>([^<]+)</.exec(item)?.[1] ?? '1';
      items.push({ html: mats[0]!, choices: essay ? [] : mats.slice(1, 5), essay, points });
    }
    const description = /<description>([\s\S]*?)<\/description>/.exec(text)?.[1];
    if (description) notice = description.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  }
  return { items, notice };
}


export const URL_TAKE = 'https://school.instructure.com/courses/7/quizzes/12/take';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const canvasQuestion = (id: number, kind: string, points: string, html: string, answers: string) => `
<div class="quiz_sortable question_holder" id="question_${id}_holder">
  <div class="display_question question ${kind}" id="question_${id}">
    <a class="flag_question" role="checkbox" tabindex="0" aria-checked="false"><span class="screenreader-only">Flag question: Question ${id}</span></a>
    <div class="header"><span class="name question_name" role="heading" aria-level="2">Question ${id}</span>
      <span class="question_points_holder"><span class="points question_points">${points}</span> pts</span></div>
    <div class="text">
      <div class="original_question_text" style="display: none;"><textarea disabled="" style="display: none;" name="question_text" class="textarea_question_text">${esc(html)}</textarea></div>
      <div id="question_${id}_question_text" class="question_text user_content enhanced">${html}</div>
      <div class="answers">${answers}</div>
      <div class="after_answers"></div>
    </div>
  </div>
</div>`;

const canvasChoices = (id: number, labels: string[]) => `<fieldset><legend class="screenreader-only">Group of answer choices</legend>${labels.map((label, i) => `<div class="answer"><label class="answer_row user_content enhanced">
  <span class="answer_input"><input type="radio" class="question_input" name="question_${id}" value="${i}" id="question_${id}_answer_${i}"></span>
  <div class="answer_label" id="question_${id}_answer_${i}_label">${label}</div></label></div>`).join('')}</fieldset>`;

const canvasEssay = (id: number, saved = '') => `<div class="form-control textarea-question-holder">
  <div class="question_input_mount" data-textarea-name="question_${id}" data-default-content="${esc(saved)}"></div></div>`;

export function takePage(items: ZipItem[], notice: string, saved: Record<number, string> = {}): string {
  const questions = items.map((item, i) => canvasQuestion(i + 1, item.essay ? 'essay_question' : 'multiple_choice_question', item.points, item.html,
    item.essay ? canvasEssay(i + 1, saved[i + 1]) : canvasChoices(i + 1, item.choices))).join('');
  const side = `<div id="right-side-wrapper" style="width: 280px;"><aside id="right-side"><div><h3>Questions</h3>
<ul id="question_list">${items.map((_, i) => `<li id="list_question_${i + 1}" class="list_question"><a class="jump_to_question_link" href="#question_${i + 1}">Question ${i + 1}</a></li>`).join('')}</ul>
<div id="quiz-time-elapsed"><span class="time_header">Time Elapsed:</span><div class="time_running">0 Hours, 6 Minutes, 12 Seconds</div></div></div></aside></div>`;
  return `<!doctype html><html><head><title>Quiz: Projectile Motion, in Python</title><style>
body { margin: 0; font-family: "Lato Extended", Lato, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #2d3b45; }
.screenreader-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.display_question { position: relative; } .flag_question { position: absolute; left: -30px; top: 0; display: block; width: 20px; height: 20px; }
.ic-app-header { background: #394b58; }
</style></head><body class="ic-app">
<div id="application" class="ic-app"><header id="header" class="ic-app-header" style="position: fixed; left: 0; top: 0; bottom: 0; width: 84px;"></header>
<div id="wrapper" class="ic-Layout-wrapper" style="margin-left: 84px;"><div class="ic-app-nav-toggle-and-crumbs no-print"><button type="button" id="courseMenuToggle">☰</button><nav aria-label="breadcrumbs"><a href="/courses/7">PHYS 1301</a> › <a href="/courses/7/quizzes">Quizzes</a></nav></div>
<div id="not_right_side" style="display: flex;"><div id="content" class="ic-Layout-contentMain" style="flex: 1; padding: 24px 48px;">
<h1 id="quiz_title">Projectile Motion, in Python</h1>
<header class="quiz-header"><div id="quiz-instructions" class="user_content enhanced">${notice}</div></header>
<form id="submit_quiz_form" class="all_questions"><div id="questions" class="assessing">${questions}</div>
<div class="form-actions"><span id="last_saved_indicator">Quiz saved at 10:42am</span><button type="button" id="submit_quiz_button" class="btn submit_button quiz_submit">Submit Quiz</button></div></form></div>
${side}</div></div></div>
<script>
  document.addEventListener('change', e => e.target.closest?.('.question')?.classList.add('answered'));
  window.tinyContent = {};
  window.tinyReady = false;
  setTimeout(() => {
    document.querySelectorAll('.question_input_mount').forEach((mount, n) => {
      mount.innerHTML = '<div class="canvas-rce__skins--root rce-wrapper"><div><div class="tox tox-tinymce">[Canvas editor]</div>' +
        '<textarea class="question_input" name="' + mount.dataset.textareaName + '" id="question_input_' + n + '" data-rich_text="true" style="display: none;"></textarea></div></div>';
    });
    setTimeout(() => { window.tinyReady = true; }, 300);
  }, 200);
  window.tinymce = { majorVersion: '5', get(id) {
    const textarea = document.getElementById(id);
    if (!window.tinyReady || !textarea) return null;
    return {
      getContent: () => window.tinyContent[id] ?? textarea.closest('.question_input_mount').dataset.defaultContent,
      setContent: html => { window.tinyContent[id] = html; },
      save() { textarea.value = window.tinyContent[id]; },
      fire() {},
    };
  } };
</script></body></html>`;
}

