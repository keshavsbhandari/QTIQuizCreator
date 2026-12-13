// The look of a Classic Quiz being edited: the list of its questions, and a question being edited, in
// the same cards, inputs and buttons as the take page's look (look.ts), over Canvas's own page, which is
// otherwise left as it is.
// Read from Canvas's edit page: form.question_form > .question > .header (name, type, points) and .text
// (the question, .form_answers .answer rows, .answer_comments, .add_answer, three .question_comment boxes
// and .button-container). The hidden form Canvas copies for each new question is left alone.

/** On <html> while a quiz is edited with the look on. */
export const EDIT_LOOK_ATTR = 'data-qqc-edit';

const E = `html[${EDIT_LOOK_ATTR}] .question_holder > form.question_form`;
const UI = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const H = `html[${EDIT_LOOK_ATTR}]`;
/** The list of the quiz's questions, each drawn as Canvas shows it (not being edited). */
const L = `${H} #questions .question_holder > .display_question`;

export const EDIT_LOOK_CSS = `
${H} { --e-text:#1a1a18; --e-text2:#55554f; --e-text3:#6f6f69; --e-edge:#e2e1dc; --e-card:#ffffff; --e-sunk:#f6f6f9; --e-accent:#534ab7;
  --e-soft:#efedfb; --e-good:#15803d; --e-good-soft:#effaf3; --e-good-edge:#b7e4c7; --e-bad:#b91c1c; --e-bad-soft:#fdf2f2; --e-bad-edge:#f4c7c7; }
${E} { margin: 10px 0 18px; font-family: ${UI}; }
${E} > .question { box-sizing: border-box; border: 1px solid var(--e-edge) !important; border-radius: 14px; background: var(--e-card) !important;
  box-shadow: 0 1px 2px rgba(20,20,40,.05), 0 8px 24px rgba(20,20,40,.06); overflow: hidden; padding: 0 !important; color: var(--e-text); }

/* The question's name, kind and points. */
${E} .header { display: flex !important; align-items: center; flex-wrap: wrap; gap: 10px; padding: 14px 18px !important; margin: 0 !important;
  background: var(--e-sunk) !important; border-bottom: 1px solid var(--e-edge); }
${E} .header .question_points_holder { margin: 0 0 0 auto !important; }
${E} .header .question_points_holder .form-control__label { padding-left: 0 !important; color: var(--e-text3); font: 600 12px/1 ${UI}; text-transform: uppercase; letter-spacing: .05em; }
${E} input[type="text"], ${E} select, ${E} .header input { box-sizing: border-box; height: 36px; margin: 0; padding: 0 12px; border: 1px solid var(--e-edge) !important;
  border-radius: 10px !important; background: var(--e-card); color: var(--e-text); font: 14px/1.2 ${UI}; box-shadow: none; transition: border-color .15s, box-shadow .15s; }
${E} select { padding-right: 30px; }
${E} .header input[name="question_name"] { width: 160px !important; font-weight: 600; }
${E} .header input[name="question_points"] { width: 64px !important; text-align: center; }
${E} input[type="text"]:focus, ${E} select:focus { outline: none; border-color: var(--e-accent) !important; box-shadow: 0 0 0 3px var(--e-soft); }
${E} > .question > .links { display: none; }
${E} > .question > .text { padding: 16px 18px 18px !important; margin: 0 !important; }

/* What to do, and the headings over the question and its answers. */
${E} .explanation { margin: 0 0 12px; color: var(--e-text3); font: 13px/1.5 ${UI}; }
${E} .question_header, ${E} .answers_header { display: block; margin: 18px 0 8px; color: var(--e-accent); font: 600 11.5px/1 ${UI}; text-transform: uppercase; letter-spacing: .06em; }
${E} .question_header { margin-top: 4px; }

/* Each answer a card; the right one green, with a filled mark in place of Canvas's arrow. */
${E} .form_answers .answer { position: relative; margin: 0 0 10px !important; padding: 10px 12px 10px 8px !important; border: 1px solid var(--e-edge) !important;
  border-radius: 12px; background: var(--e-card) !important; transition: border-color .15s, background .15s, box-shadow .15s; }
${E} .form_answers .answer:hover { border-color: #c9c4f0 !important; }
${E} .form_answers .answer.correct_answer { border-color: var(--e-good-edge) !important; background: var(--e-good-soft) !important; box-shadow: inset 3px 0 0 var(--e-good); }
${E} .form_answers .answer > table { width: 100%; border-collapse: collapse; }
${E} .form_answers .answer td { vertical-align: middle; padding: 0 4px; }
${E} .answer_select { width: 34px !important; }
${E} .answer_box { width: auto !important; text-align: center; }
${E} .select_answer_link { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50% !important; cursor: pointer; }
${E} .select_answer_link:hover { background: var(--e-soft) !important; }
${E} .select_answer_link .answer_image { display: none; }
${E} .select_answer_link::before { content: ""; box-sizing: border-box; width: 18px; height: 18px; border: 2px solid #b4b4be; border-radius: 50%; background: var(--e-card); }
${E} .select_answer_link:hover::before { border-color: var(--e-accent); }
${E} .correct_answer .select_answer_link::before { border-color: var(--e-good); background: var(--e-good); box-shadow: inset 0 0 0 3px var(--e-card); }
${E} > .question.multiple_answers_question .select_answer_link::before { border-radius: 5px; }
${E} .answer_type label, ${E} .short_answer_header { margin: 0 10px 0 0; color: var(--e-text2); font: 600 12px/1 ${UI}; text-transform: uppercase; letter-spacing: .05em; }
${E} .correct_answer .answer_type label, ${E} .correct_answer .short_answer_header { color: var(--e-good); }
${E} .select_answer input[name="answer_text"]:not(.qqc-kept-input) { width: min(100%, 420px) !important; }
/* An answer written in the answer editor: its label over it, the editor the width of the card. */
${E} .select_answer:has(> .qqc-option-host) { display: flex !important; flex-direction: column; align-items: stretch; gap: 6px; }
${E} .select_answer > .qqc-option-host { margin: 0; }
${E} .question_actions { display: flex; gap: 2px; justify-content: flex-end; }
${E} .question_actions a { display: inline-grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; color: var(--e-text3) !important; text-decoration: none; }
${E} .question_actions a:hover { background: var(--e-sunk); color: var(--e-accent) !important; }
${E} .question_actions a.delete_answer_link:hover { color: var(--e-bad) !important; }

/* Comments: a soft box under an answer, and three for the whole question. */
${E} .comment .comment_top { display: none; }
/* Canvas fades a comment not written yet: the pills say what each is for, so they stay clear. */
${E} .comment { opacity: 1 !important; }
${E} .answer_comments { box-sizing: border-box; margin: 8px 0 0 38px !important; padding: 8px 12px !important; border: 1px solid var(--e-bad-edge) !important;
  border-radius: 10px; background: var(--e-bad-soft) !important; color: var(--e-text); font: 14px/1.5 ${UI}; }
${E} .correct_answer .answer_comments { border-color: var(--e-good-edge) !important; background: #fff !important; }
${E} .comment .details { display: block; margin-bottom: 2px; color: var(--e-text3); font: 600 11px/1.4 ${UI}; text-transform: uppercase; letter-spacing: .05em; }
${E} .comment.empty .details { display: none; }
${E} .comment .comment_focus { color: var(--e-text3) !important; text-decoration: none; cursor: pointer; }
${E} .comment .ellipsis { display: none; }
${E} .comment.empty .comment_focus::before { font: 500 13px/1 ${UI}; }
${E} .answer_comments.empty .comment_focus::before { content: "Add a comment for this answer"; }
${E} .question_comment { box-sizing: border-box; display: inline-flex !important; align-items: center; width: auto !important; height: auto !important; min-height: 34px;
  margin: 14px 8px 0 0 !important; padding: 6px 14px !important; border: 1px solid var(--e-edge) !important; border-radius: 999px; background: var(--e-sunk) !important;
  color: var(--e-text2); vertical-align: top; }
${E} .question_comment:not(.empty) { display: block !important; width: 100% !important; border-radius: 12px; padding: 10px 14px !important; }
${E} .question_correct_comment { border-color: var(--e-good-edge) !important; background: var(--e-good-soft) !important; }
${E} .question_incorrect_comment { border-color: var(--e-bad-edge) !important; background: var(--e-bad-soft) !important; }
${E} .question_correct_comment.empty .comment_focus::before { content: "＋ Comment for a right answer"; color: var(--e-good); }
${E} .question_incorrect_comment.empty .comment_focus::before { content: "＋ Comment for a wrong answer"; color: var(--e-bad); }
${E} .question_neutral_comment.empty .comment_focus::before { content: "＋ Comment for any answer"; color: var(--e-text2); }
${E} .comment.empty .comment_focus .icon-edit { display: none; }

/* Add an answer, and the form's own buttons. */
${E} .add_answer { margin: 4px 0 0; text-align: left !important; }
${E} .add_answer_link { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: 1px dashed #c9c4f0; border-radius: 10px;
  color: var(--e-accent) !important; font: 600 13px/1 ${UI}; text-decoration: none !important; }
${E} .add_answer_link:hover { background: var(--e-soft); border-style: solid; }
${E} .button-container { display: flex; justify-content: flex-end; gap: 8px; margin: 18px -18px -18px !important; padding: 12px 18px !important;
  border-top: 1px solid var(--e-edge); background: var(--e-sunk); }
${E} .button-container .btn { margin: 0; padding: 9px 18px; border: 1px solid var(--e-edge); border-radius: 10px; background: var(--e-card) !important;
  color: var(--e-text) !important; font: 600 14px/1.2 ${UI}; text-shadow: none; box-shadow: none; }
${E} .button-container .btn:hover { border-color: #c9c4f0; }
${E} .button-container .btn-primary { border-color: var(--e-accent); background: var(--e-accent) !important; color: #fff !important; }
${E} .button-container .btn-primary:hover { filter: brightness(1.06); }
${E} .qqc-switch { margin: 6px 0 0; }
/* ---- the list of questions ---- */
${H} #show_question_details_wrap, ${H} #question-detail-disabled { display: none !important; }
${H} .qqc-list-bar { display: flex; align-items: center; gap: 8px; max-width: 100%; box-sizing: border-box; margin: 6px 0 14px; padding: 9px 14px;
  border: 1px solid var(--e-edge); border-radius: 12px; background: var(--e-sunk); color: var(--e-text2); font: 500 13px/1.3 ${UI}; }
${H} .qqc-list-bar::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--e-good); flex: none; }
${H} .qqc-list-bar.busy::before { background: var(--e-accent); animation: qqc-pulse 1s ease-in-out infinite alternate; }
@keyframes qqc-pulse { to { opacity: .3; } }
${H} #questions .question_holder { margin: 0 0 14px; }
${L} { position: relative; box-sizing: border-box; margin: 0 !important; padding: 0 !important; border: 1px solid var(--e-edge) !important; border-radius: 14px;
  background: var(--e-card) !important; box-shadow: 0 1px 2px rgba(20,20,40,.05), 0 6px 18px rgba(20,20,40,.05); overflow: hidden; color: var(--e-text);
  font-family: ${UI}; font-size: 15px !important; transition: box-shadow .15s, border-color .15s; }
${L}:hover { border-color: #cfcaf2 !important; box-shadow: 0 1px 2px rgba(20,20,40,.06), 0 10px 28px rgba(83,74,183,.10); }
${L} > .header { display: flex !important; align-items: center; gap: 10px; min-height: 0; margin: 0 !important; padding: 12px 96px 12px 18px !important;
  border: 0 !important; border-bottom: 1px solid var(--e-edge) !important; background: var(--e-sunk) !important; }
${L} .question_name { color: var(--e-text) !important; font: 650 15px/1.3 ${UI} !important; text-decoration: none !important; }
${L} a.question_name:hover { color: var(--e-accent) !important; }
${L} .question_points_holder { margin-left: auto; padding: 4px 10px; border: 1px solid var(--e-edge); border-radius: 999px; background: var(--e-card);
  color: var(--e-text2); font: 600 12px/1 ${UI}; white-space: nowrap; }
${L} > .links { position: absolute; top: 9px; right: 12px; display: flex !important; gap: 2px; margin: 0; padding: 0; }
${L} > .links a { display: inline-grid !important; place-items: center; width: 32px; height: 32px; border-radius: 9px; color: var(--e-text3) !important;
  text-decoration: none; opacity: .75; }
${L}:hover > .links a { opacity: 1; }
${L} > .links a:hover { background: var(--e-card); color: var(--e-accent) !important; box-shadow: 0 0 0 1px var(--e-edge); }
${L} > .links a.delete_question_link:hover { color: var(--e-bad) !important; }
${L} > .links img { width: 16px; height: 16px; }
${L} > .text { margin: 0 !important; padding: 16px 18px 18px !important; }
${L} .question_text { color: var(--e-text); font: 15px/1.6 ${UI}; }
${L} .teaser.question_text { cursor: pointer; }

/* Its answers: one row each, the right one green with a filled mark. */
${L} .answers { display: grid; gap: 8px; margin: 14px 0 0; }
${L} .answers .answer { opacity: 1 !important; margin: 0 !important; padding: 9px 12px !important; border: 1px solid var(--e-edge) !important; border-radius: 11px;
  background: var(--e-card) !important; color: var(--e-text); font: 14.5px/1.5 ${UI}; }
${L} .answers .answer.correct_answer { border-color: var(--e-good-edge) !important; background: var(--e-good-soft) !important; box-shadow: inset 3px 0 0 var(--e-good); }
${L} .answer_arrow { display: none !important; }
${L} .answer .select_answer { display: flex; align-items: flex-start; gap: 0; margin: 0; }
${L} .answer .select_answer > input { display: none; }
${L} .answer .select_answer label { display: flex; align-items: flex-start; gap: 10px; flex: 1; margin: 0; color: inherit; font: inherit; cursor: default; }
${L} .answer .select_answer label::before { content: ""; flex: none; box-sizing: border-box; width: 18px; height: 18px; margin-top: 2px; border: 2px solid #b4b4be;
  border-radius: 50%; background: var(--e-card); }
${L}.multiple_answers_question .answer .select_answer label::before { border-radius: 5px; }
${L} .answer.correct_answer .select_answer label::before { border-color: var(--e-good); background: var(--e-good); box-shadow: inset 0 0 0 3px var(--e-card); }
${L} .answer.correct_answer .select_answer label::after { content: "Correct"; margin-left: auto; padding: 3px 8px; border-radius: 999px; background: #fff;
  color: var(--e-good); font: 700 10.5px/1.2 ${UI}; text-transform: uppercase; letter-spacing: .06em; box-shadow: 0 0 0 1px var(--e-good-edge); }
${L} .answer .answer_text, ${L} .answer .answer_html { flex: 1; }
${L} .answer .answer_html p:first-child { margin-top: 0; }
${L} .answer .answer_html p:last-child { margin-bottom: 0; }
${L} .answer .quiz_comment:not(.empty) { margin: 8px 0 0 28px; padding: 7px 11px; border: 0; border-radius: 9px; background: var(--e-sunk); color: var(--e-text2);
  font: 13.5px/1.5 ${UI}; }
${L} .answer .quiz_comment.empty { display: none; }

/* The question's comments: a colored edge says which students read each. */
${L} .question_comments { display: grid; gap: 8px; margin: 14px 0 0; }
${L} .question_comments .quiz_comment { margin: 0 !important; padding: 9px 12px 9px 14px; border: 1px solid var(--e-edge); border-left-width: 3px; border-radius: 10px;
  background: var(--e-sunk); color: var(--e-text); font: 14px/1.5 ${UI}; }
${L} .question_comments .question_correct_comment { border-left-color: var(--e-good); }
${L} .question_comments .question_incorrect_comment { border-left-color: var(--e-bad); }
${L} .question_comments .question_neutral_comment { border-left-color: var(--e-accent); }
${L} .comments_header { margin: 0 0 2px; color: var(--e-text3); font: 600 11px/1.4 ${UI}; text-transform: uppercase; letter-spacing: .05em; }
${L} .bottom_links { padding: 0 18px 12px; }
${L} .bottom_links a { color: var(--e-text3); font: 12.5px ${UI}; }
${L} .bottom_links a:hover { color: var(--e-accent); }

/* Groups, and the buttons that add a question. */
${H} #questions .group_top { margin: 0 0 12px; padding: 12px 16px !important; border: 1px solid var(--e-edge) !important; border-radius: 14px;
  background: var(--e-soft) !important; font-family: ${UI}; }
${H} .add_question { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin: 6px 0 0 !important; padding: 14px;
  border: 1px dashed #c9c4f0; border-radius: 14px; }
${H} .add_question .btn { margin: 0 !important; padding: 9px 16px; border: 1px solid var(--e-edge); border-radius: 10px; background: var(--e-card);
  color: var(--e-accent); font: 600 14px/1.2 ${UI}; text-shadow: none; box-shadow: none; }
${H} .add_question .btn:hover { border-color: var(--e-accent); background: var(--e-soft); }
`;


/** Puts the edit look on the page (once), or takes it off. */
export function setEditLook(doc: Document, on: boolean) {
  if (on && !doc.getElementById('qqc-edit-look-style')) {
    const style = doc.createElement('style');
    style.id = 'qqc-edit-look-style';
    style.textContent = EDIT_LOOK_CSS;
    (doc.head ?? doc.documentElement).append(style);
  }
  doc.documentElement.toggleAttribute(EDIT_LOOK_ATTR, on);
}
