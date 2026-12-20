// The page where a Classic Quiz is taken, made to read like BetterColab's notebook: one column of question
// cards, a rail of ticks at the left (one per question), light or dark, and a small dock at the bottom right
// that switches the page between light and dark, code between bright and dark, or turns the look off to show
// Canvas as it is.
// Every rule is under html[data-qqc-look], so taking that mark off gives Canvas back. Canvas's own parts stay
// where they are and keep working: its timer, its question list, flags, autosave and Submit.

export type LookTheme = 'light' | 'dark';

/** Kept by the extension (chrome.storage), so the choice follows the student from quiz to quiz. */
export const LOOK_OFF_KEY = 'canvasLookOff';
export const LOOK_THEME_KEY = 'canvasLookTheme';
export const LOOK_CODE_KEY = 'canvasLookCode';
export const LOOK_TIME_KEY = 'canvasLookTimeHidden';
export const LOOK_WIDTH_KEY = 'canvasLookWidth';

/** The parts of Canvas's take page named here, as a real Canvas draws them. */
export const TAKE = {
  form: '#submit_quiz_form',
  questions: '#questions',
  question: '.question_holder > .display_question',
  name: '.question_name',
  /** Canvas's list of the questions, beside them. */
  list: '#question_list',
} as const;

/** Whether the quiz shows one question at a time (a page each), not all of them on one page. */
export const isOneAtATime = (doc: Document) => !!doc.querySelector(`${TAKE.form}.one_question_at_a_time`);

/** A teacher previewing the quiz (Canvas offers "Keep Editing This Quiz"), not a student taking it. */
export const isInstructorPreview = (doc: Document) => !!doc.querySelector('#preview_mode_link');

/** Whether this is the page where a quiz is taken (or previewed). */
export const isTakePage = (doc: Document) => !!doc.querySelector(`${TAKE.form} ${TAKE.questions} .display_question`);

const L = 'html[data-qqc-look]';
const D = 'html[data-qqc-look][data-qqc-theme="dark"]';
/** Set on a code block in a question whose colours are the other way round from the student's choice: to "bright" or "dark". */
export const CODE_FLIP_ATTR = 'data-qqc-code-flip';

const LIGHT = '--qq-text:#1a1a18;--qq-text2:#55554f;--qq-text3:#6f6f69;--qq-edge:#e2e1dc;--qq-card:#ffffff;--qq-sunk:#f0eff3;--qq-accent:#534ab7;--qq-on-accent:#ffffff;--qq-bg:#f6f6f9;--qq-good:#15803d;--qq-flag:#b45309;';
const DARK = '--qq-text:#ececf1;--qq-text2:#b4b4be;--qq-text3:#9a9aa6;--qq-edge:#33333b;--qq-card:#1f1f24;--qq-sunk:#2a2a31;--qq-accent:#a8a0f5;--qq-on-accent:#16142a;--qq-bg:#17171a;--qq-good:#4ade80;--qq-flag:#fbbf24;';
const UI = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Canvas's page around the quiz: its background and text, light or dark. */
const PAGE = ['body', '#main', '#wrapper', '#not_right_side', '#content-wrapper', '#content', '#right-side-wrapper', '#right-side', '#left-side', '.ic-app-nav-toggle-and-crumbs'];
const under = (scope: string, list: string[]) => list.map(s => `${scope} ${s}`).join(', ');

/** The summary rail's width, and the room kept between it and the questions. */
const PANEL_WIDTH = 248;
const PANEL_GAP = 32;

/** The column's width as it comes, and the narrowest it may be set to with the grip at its right edge. */
export const COLUMN_WIDTH = 820;
export const COLUMN_MIN = 560;
/** Room kept at each side of the column when it is set wide: the rail at the left, the grip at the right. */
const COLUMN_MARGIN = 64;

/** A width the student set, or null for the column's own. */
export function columnWidth(value: unknown): number | null {
  const w = Number(value);
  return value !== null && value !== undefined && Number.isFinite(w) && w >= COLUMN_MIN ? Math.round(w) : null;
}

export const LOOK_CSS = `
${L} { ${LIGHT} --qq-ui: ${UI}; }
${D} { ${DARK} color-scheme: dark; }
${under(L, PAGE)} { background: var(--qq-bg) !important; color: var(--qq-text); }
${L} #content, ${L} #right-side { font-family: var(--qq-ui); }
/* While a quiz is taken, Canvas's side bar, course menu and breadcrumbs are out of the way: the quiz has the page. */
${L} #header.ic-app-header, ${L} #left-side, ${L} .ic-app-nav-toggle-and-crumbs { display: none !important; }
${L} #wrapper, ${L} #main { margin-left: 0 !important; }
/* Canvas keeps its page to 1366px, at the left of a wider window: here the quiz has the whole window, so its
   column stands in the middle of it. */
${L} #wrapper, ${L} .ic-Layout-wrapper, ${L} #main { max-width: none !important; }
${D} .ic-app-nav-toggle-and-crumbs { border-color: var(--qq-edge) !important; }
${D} .ic-app-nav-toggle-and-crumbs a, ${D} #left-side a, ${D} #right-side a { color: var(--qq-text2) !important; }
${D} #left-side .active, ${D} #left-side a:hover { color: var(--qq-text) !important; }
${D} #content a { color: var(--qq-accent); }

/* One central column: the quiz's header, its questions and Submit. */
${L} #content .quiz-header, ${L} ${TAKE.form} { max-width: var(--qq-col, ${COLUMN_WIDTH}px); margin-left: auto; margin-right: auto; }
${L} #content .quiz-header { box-sizing: border-box; margin-top: 8px; margin-bottom: 20px; padding: 20px 22px; border: 1px solid var(--qq-edge); border-radius: 14px;
  background: var(--qq-card); box-shadow: 0 12px 32px -20px rgba(0,0,0,.3); color: var(--qq-text2); font-size: 14px; }
${L} #content .quiz-header h1 { margin: 0 0 6px; color: var(--qq-text); font: 650 26px/1.25 var(--qq-ui); letter-spacing: -0.01em; }
${L} #content .quiz-header h2 { margin: 16px 0 6px; color: var(--qq-accent); font: 600 11.5px/1 var(--qq-ui); text-transform: uppercase; letter-spacing: .06em; }
${L} #content .quiz-header .alert { margin: 8px 0; border: 1px solid var(--qq-edge); border-radius: 10px; background: var(--qq-sunk); color: var(--qq-text2); box-shadow: none; }
${L} #content .quiz-header #quiz-instructions { color: var(--qq-text); font-size: 15px; line-height: 1.6; }

${L} ${TAKE.questions} { padding: 0 !important; border: 0 !important; background: transparent !important; }
${L} .question_holder { margin: 0 0 18px; }
${L} ${TAKE.question} { box-sizing: border-box; margin: 0 !important; width: auto !important; border: 1px solid var(--qq-edge) !important; border-radius: 14px;
  background: var(--qq-card) !important; box-shadow: 0 12px 32px -20px rgba(0,0,0,.3); color: var(--qq-text); scroll-margin-top: 24px; }
${L} ${TAKE.question}:focus { outline: none; }
${L} ${TAKE.question}:focus-visible { outline: 2px solid var(--qq-accent); outline-offset: 3px; }
${L} ${TAKE.question} > .header { display: flex; align-items: center; gap: 10px; padding: 18px 56px 4px 22px !important; border: 0 !important; background: transparent !important; }
${L} ${TAKE.question} ${TAKE.name} { color: var(--qq-accent); font: 600 11.5px/1.2 var(--qq-ui); text-transform: uppercase; letter-spacing: .06em; }
${L} ${TAKE.question}.answered ${TAKE.name}::after { content: "Answered"; margin-left: 10px; padding: 2px 8px; border-radius: 999px; color: var(--qq-good);
  background: color-mix(in srgb, var(--qq-good) 12%, transparent); font-weight: 600; letter-spacing: .02em; text-transform: none; }
${L} ${TAKE.question} .question_points_holder { float: none; margin-left: auto; padding: 4px 10px; border-radius: 999px; background: var(--qq-sunk); color: var(--qq-text2); font: 500 12px/1.2 var(--qq-ui); }
${L} ${TAKE.question} .flag_question { left: auto !important; right: 16px; top: 15px !important; color: var(--qq-text3); }
${L} ${TAKE.question}.marked .flag_question { color: var(--qq-flag); }
${L} ${TAKE.question} > .text { padding: 6px 22px 20px !important; color: var(--qq-text); }
${L} ${TAKE.question} .question_text { font-size: 15.5px; line-height: 1.6; }

/* The answers: each a row that can be pressed, the chosen one in the accent. */
${L} ${TAKE.question} .answers fieldset { margin: 0; padding: 0; border: 0; }
${L} ${TAKE.question} .answers .answer { margin: 8px 0; padding: 0 !important; border: 1px solid var(--qq-edge) !important; border-radius: 10px; background: var(--qq-card);
  transition: border-color .15s, background-color .15s; }
${L} ${TAKE.question} .answers .answer:hover { border-color: color-mix(in srgb, var(--qq-accent) 45%, var(--qq-edge)) !important; }
${L} ${TAKE.question} .answers .answer:has(input:checked) { border-color: var(--qq-accent) !important; background: color-mix(in srgb, var(--qq-accent) 9%, var(--qq-card)); }
${L} ${TAKE.question} .answers label.answer_row { display: flex; align-items: flex-start; gap: 12px; width: auto; margin: 0; padding: 11px 14px; color: var(--qq-text); cursor: pointer; }
${L} ${TAKE.question} .answers .answer_input { flex: none; margin: 0; padding: 2px 0 0; }
${L} ${TAKE.question} .answers .answer_label { flex: 1; width: auto; min-width: 0; margin: 0; padding: 0; }
${L} ${TAKE.question} input[type="radio"], ${L} ${TAKE.question} input[type="checkbox"] { width: 16px; height: 16px; margin: 0; accent-color: var(--qq-accent); }
/* Code in a sentence and tables carry the export's bright colours inline: in dark, the page's own. */
${D} #content .user_content code:not(pre code) { background: var(--qq-sunk) !important; color: var(--qq-text) !important; }
${D} #content .user_content th { background: var(--qq-sunk) !important; color: var(--qq-text) !important; }
${D} #content .user_content th, ${D} #content .user_content td { border-color: var(--qq-edge) !important; }
/* Matching: a prompt and its menu side by side in the row; a file to upload in a sunk box. */
${L} ${TAKE.question}.matching_question .answers .answer { padding: 0 14px 10px !important; }
${D} #content .file-upload-box { border-color: var(--qq-edge) !important; background: var(--qq-sunk) !important; color: var(--qq-text); }
${D} #content input[type="text"], ${D} #content input[type="number"], ${D} #content select, ${D} #content textarea { border-color: var(--qq-edge); background: var(--qq-sunk); color: var(--qq-text); }

/* One question at a time: Previous and Next under the card. */
${L} ${TAKE.questions} > .button-container { display: flex; gap: 10px; margin: 0 0 22px; }
${L} ${TAKE.questions} > .button-container::after { content: none; }
${L} ${TAKE.questions} .previous-question, ${L} ${TAKE.questions} .next-question { float: none; display: inline-flex; align-items: center; gap: 6px; margin: 0;
  padding: 9px 16px; border: 1px solid var(--qq-edge); border-radius: 10px; background: var(--qq-card); color: var(--qq-text); font: 600 14px/1.2 var(--qq-ui); text-shadow: none; box-shadow: none; }
${L} ${TAKE.questions} .next-question { margin-left: auto; }
${L} ${TAKE.questions} .next-question.btn-primary { border-color: var(--qq-accent); background: var(--qq-accent); color: var(--qq-on-accent); }
${L} ${TAKE.questions} .previous-question:hover, ${L} ${TAKE.questions} .next-question:hover { border-color: var(--qq-accent); }

/* Saving and Submit. */
${L} ${TAKE.form} > .form-actions { display: flex; flex-direction: column-reverse; align-items: center; justify-content: center; gap: 10px; width: auto; margin: 0; padding: 10px 0 32px; border: 0; background: transparent; text-align: center; }
${L} #last_saved_indicator { color: var(--qq-text3); font-size: 13px; }
${L} #submit_quiz_button { padding: 10px 18px; border: 0; border-radius: 10px; background: var(--qq-accent) !important; color: var(--qq-on-accent) !important; font: 600 14px/1.2 var(--qq-ui); text-shadow: none; }
${L} #submit_quiz_button:hover { filter: brightness(1.06); }

/* For a student, the summary takes the place of Canvas's side column (which stays, hidden, for Canvas's own
   use), and the quiz stands in the middle of the page. The summary is a rail at the right of the questions
   where there is room, and a card above them where there is not. */
${L}[data-qqc-summary] #right-side-wrapper { display: none !important; }
.qqc-panel { display: none; }
${L} .qqc-panel { display: block; position: fixed; z-index: 30; top: 120px; width: ${PANEL_WIDTH}px; box-sizing: border-box; padding: 16px; border: 1px solid var(--qq-edge); border-radius: 14px;
  background: var(--qq-card); box-shadow: 0 12px 32px -20px rgba(0,0,0,.3); color: var(--qq-text); font: 14px/1.4 var(--qq-ui); }
${L} .qqc-panel[data-inline] { position: static; width: auto; max-width: var(--qq-col, ${COLUMN_WIDTH}px); margin: 0 auto 18px; }
${L} .qqc-panel[data-inline] dl { grid-template-columns: repeat(3, 1fr); }
.qqc-panel h3, .qqc-panel .label { margin: 0; color: var(--qq-accent); font: 600 11.5px/1 var(--qq-ui) !important; text-transform: uppercase; letter-spacing: .06em; }
.qqc-panel .time { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.qqc-panel .clock { margin: 8px 0 16px; color: var(--qq-text); font: 600 30px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
.qqc-panel .clock[data-hidden] { color: var(--qq-text3); font: 500 14px/1.4 var(--qq-ui); letter-spacing: 0; }
.qqc-panel .hide { all: unset; padding: 2px 8px; border-radius: 999px; color: var(--qq-text2); font: 500 12px/1.4 var(--qq-ui); cursor: pointer; }
.qqc-panel .hide:hover { background: var(--qq-sunk); color: var(--qq-accent); }
.qqc-panel .hide:focus-visible { outline: 2px solid var(--qq-accent); }
.qqc-panel .bar { display: flex; height: 6px; margin: 10px 0 12px; overflow: hidden; border-radius: 999px; background: var(--qq-sunk); }
.qqc-panel .bar span { display: block; height: 100%; transition: width .2s; }
.qqc-panel .bar .a { background: var(--qq-good); }
.qqc-panel dl { display: grid; gap: 8px; margin: 0; }
.qqc-panel dl > div { display: grid; grid-template-columns: 10px 1fr auto; align-items: baseline; gap: 8px; }
.qqc-panel dl > div::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--dot); transform: translateY(-1px); }
.qqc-panel .answered { --dot: var(--qq-good); } .qqc-panel .flagged { --dot: var(--qq-flag); } .qqc-panel .open { --dot: color-mix(in srgb, var(--qq-text) 30%, transparent); }
.qqc-panel dt { color: var(--qq-text2); }
.qqc-panel dd { margin: 0; text-align: right; color: var(--qq-text); font-variant-numeric: tabular-nums; }
.qqc-panel dd b { font-weight: 650; }
.qqc-panel dd small { display: block; color: var(--qq-text3); font-size: 12px; }
@media (prefers-reduced-motion: reduce) { .qqc-panel .bar span { transition: none; } }

/* Canvas's side column: its question list and timer, as a card. */
${L} #right-side > div { padding: 16px; border: 1px solid var(--qq-edge); border-radius: 14px; background: var(--qq-card); }
${L} #right-side h3 { color: var(--qq-accent); font: 600 11.5px/1 var(--qq-ui) !important; text-transform: uppercase; letter-spacing: .06em; }
${L} #right-side #question_list { margin: 8px 0 14px; padding: 0; list-style: none; }
${L} #right-side #question_list a { display: block; padding: 3px 6px; border-radius: 6px; text-decoration: none; }
${L} #right-side #question_list a:hover { background: var(--qq-sunk); }
${D} #right-side .btn { border-color: var(--qq-edge); background: var(--qq-sunk); color: var(--qq-text); }

/* A code block in a question, written in the other colours: turned round (its hues kept). Dark code is
   rarely black, so turned bright it is lifted; bright code turned dark stops short of black. */
${L} [${CODE_FLIP_ATTR}="bright"], ${L} [${CODE_FLIP_ATTR}="bright"] .qqc-copy { filter: invert(1) hue-rotate(180deg) brightness(1.15); }
${L} [${CODE_FLIP_ATTR}="dark"], ${L} [${CODE_FLIP_ATTR}="dark"] .qqc-copy { filter: invert(.92) hue-rotate(180deg); }

/* What the extension draws, in dark. */
${D} .qqc-ready { border-color: color-mix(in srgb, var(--qq-good) 40%, transparent); background: color-mix(in srgb, var(--qq-good) 12%, var(--qq-card)); color: var(--qq-text); }
${D} .qqc-ready span { color: var(--qq-text2); }
${D} .qqc-switch { color: var(--qq-accent); }

/* The rail: a tick for each question, at the left of the cards. */
.qqc-rail { position: fixed; z-index: 30; margin: 0; padding: 6px; border: 1px solid transparent; border-radius: 12px; font: 13px/1.3 ${UI}; }
.qqc-rail[hidden] { display: none; }
.qqc-rail ol { display: grid; margin: 0; padding: 0; list-style: none; }
.qqc-rail button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: var(--qq-row, 9px); cursor: pointer; border-radius: 6px; }
.qqc-rail .line { flex: none; width: 10px; height: 2px; border-radius: 2px; background: color-mix(in srgb, var(--qq-text) 26%, transparent); transition: width .15s, background-color .15s; }
.qqc-rail [data-state="answered"] .line { width: 15px; background: color-mix(in srgb, var(--qq-good) 75%, transparent); }
.qqc-rail [data-state="flagged"] .line { width: 15px; background: var(--qq-flag); }
.qqc-rail [aria-current="true"] .line { width: 22px; background: var(--qq-accent); }
.qqc-rail .name, .qqc-rail .state { display: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qqc-rail:hover, .qqc-rail:focus-within { width: 244px; border-color: var(--qq-edge); background: var(--qq-card); box-shadow: 0 18px 40px -18px rgba(0,0,0,.35); }
.qqc-rail:hover button, .qqc-rail:focus-within button { height: 28px; padding: 0 8px; }
.qqc-rail:hover .name, .qqc-rail:focus-within .name { display: block; flex: 1; color: var(--qq-text); }
.qqc-rail:hover .state, .qqc-rail:focus-within .state { display: block; color: var(--qq-text3); font-size: 12px; }
.qqc-rail button:hover, .qqc-rail button:focus-visible { background: var(--qq-sunk); }
.qqc-rail button:disabled { cursor: default; opacity: .55; }
.qqc-rail button:disabled:hover { background: none; }
.qqc-rail [aria-current="true"] .name { color: var(--qq-accent); font-weight: 600; }
.qqc-rail [data-state="answered"] .state { color: var(--qq-good); }
.qqc-rail [data-state="flagged"] .state { color: var(--qq-flag); }

/* The grip at the right edge of the column: dragged, it sets the column's width (the left edge mirrors the right,
   about the middle); the arrow keys too, and a double press puts back the width it comes at. */
.qqc-wgrip { position: fixed; z-index: 31; display: grid; place-items: center; box-sizing: border-box; width: 14px; height: 48px; margin: 0; padding: 0;
  border: 1px solid var(--qq-edge); border-radius: 999px; background: var(--qq-card); color: var(--qq-text3); cursor: ew-resize; touch-action: none;
  opacity: .6; transition: opacity .15s, border-color .15s, color .15s; }
.qqc-wgrip::before { content: ""; width: 2px; height: 18px; border-radius: 2px; background: currentColor; box-shadow: 4px 0 0 currentColor; translate: -2px 0; }
.qqc-wgrip[hidden] { display: none; }
.qqc-wgrip[data-on], .qqc-wgrip:hover, .qqc-wgrip:focus-visible, .qqc-wgrip[data-dragging] { opacity: 1; }
.qqc-wgrip:hover, .qqc-wgrip[data-dragging] { border-color: var(--qq-accent); color: var(--qq-accent); }
.qqc-wgrip:focus-visible { outline: 2px solid var(--qq-accent); outline-offset: 2px; }
.qqc-wgrip .say { position: absolute; left: 50%; bottom: calc(100% + 6px); translate: -50% 0; padding: 3px 8px; border-radius: 6px; background: var(--qq-text); color: var(--qq-card);
  font: 600 11px/1.4 ${UI}; white-space: nowrap; pointer-events: none; }
.qqc-wgrip:not([data-dragging]) .say { display: none; }
html[data-qqc-resizing], html[data-qqc-resizing] * { cursor: ew-resize !important; user-select: none !important; }

/* The dock, bottom right; it has its own colours, since it stays when the look is off. */
.qqc-dock { --d-card: var(--qq-card, #ffffff); --d-edge: var(--qq-edge, #e2e1dc); --d-text: var(--qq-text2, #55554f); --d-sunk: var(--qq-sunk, #f0eff3); --d-accent: var(--qq-accent, #534ab7);
  position: fixed; right: 20px; bottom: 20px; z-index: 1000; display: flex; gap: 2px; padding: 4px; border: 1px solid var(--d-edge); border-radius: 999px;
  background: var(--d-card); box-shadow: 0 14px 34px -16px rgba(0,0,0,.35); font: 13px/1 ${UI}; }
.qqc-dock button { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; color: var(--d-text); cursor: pointer; }
.qqc-dock button:hover { background: var(--d-sunk); color: var(--d-accent); }
.qqc-dock button:focus-visible { outline: 2px solid var(--d-accent); outline-offset: 1px; }
.qqc-dock button[aria-pressed="true"] { color: var(--d-accent); }
.qqc-dock button[hidden] { display: none; }
.qqc-dock svg { width: 18px; height: 18px; }

@media (prefers-reduced-motion: reduce) {
  ${L} ${TAKE.question} .answers .answer, .qqc-rail .line, .qqc-wgrip { transition: none; }
}
`;

const svg = (body: string) => `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  moon: svg('<path d="M15.6 12.4A6.4 6.4 0 0 1 7.6 4.4a6.4 6.4 0 1 0 8 8z"/>'),
  sun: svg('<circle cx="10" cy="10" r="3.4"/><path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3 6 14M14 6l1.3-1.3"/>'),
  cards: svg('<rect x="4" y="3.5" width="12" height="5.5" rx="1.8"/><rect x="4" y="11" width="12" height="5.5" rx="1.8"/>'),
  // Code: brackets on a dark tile, or on a bright one.
  codeDark: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="3" fill="currentColor"/><path d="m8 8-2 2 2 2M12 8l2 2-2 2" stroke="var(--d-card)"/>'),
  codeLight: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="3"/><path d="m8 8-2 2 2 2M12 8l2 2-2 2"/>'),
};

const luminance = (color: string) => {
  const m = color.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?/);
  if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return null;
  return (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
};

/**
 * Code blocks in the quiz's questions and instructions carry their colours inline (Canvas strips classes), in
 * the theme the teacher picked. Each one whose colours are the other way round from `code` is marked to be
 * turned round; the rest are left as written.
 */
export function markCodeBlocks(doc: Document, code: LookTheme) {
  doc.querySelectorAll<HTMLElement>(`${TAKE.questions} pre, .quiz-header pre`).forEach(pre => {
    // Not the hidden notes of interactive parts.
    if (pre.closest('.qqc-widget, [data-qqc-hidden], .original_question_text')) return;
    // The block's own box: the pre, or the box around a numbered block (a table of numbers and code).
    let box: HTMLElement | null = pre;
    let light: number | null = null;
    for (let i = 0; box && i < 6; i++, box = box.parentElement) {
      if (box.matches('.question_text, .user_content, .text, .answers')) break;
      if (box.style.background || box.style.backgroundColor) {
        light = luminance(doc.defaultView!.getComputedStyle(box).backgroundColor);
        if (light !== null) break;
      }
    }
    if (!box || light === null) return;
    const to = (light < 0.5) !== (code === 'dark') ? (code === 'dark' ? 'dark' : 'bright') : null;
    if (to === null) box.removeAttribute(CODE_FLIP_ATTR);
    else if (box.getAttribute(CODE_FLIP_ATTR) !== to) box.setAttribute(CODE_FLIP_ATTR, to);
  });
}

export interface LookChoice {
  off: boolean;
  theme: LookTheme;
  /** Code bright or dark, on its own: code blocks, the code runner and code in the answer editor. */
  code: LookTheme;
  /** The student hid the clock in the summary. */
  timeHidden?: boolean;
  /** The column's width the student set with the grip, in pixels; null (or left out) for the width it comes at. */
  width?: number | null;
}

export interface LookStore {
  load(): Promise<LookChoice>;
  save(change: Partial<LookChoice>): void;
}

export interface LookOptions {
  store: LookStore;
  /** Told the theme the page now has (light whenever the look is off), for what the extension draws. */
  onTheme?: (theme: LookTheme) => void;
  /** Told the code's colours now (null when the look is off: code as written). */
  onCode?: (code: LookTheme | null) => void;
}

export interface Look {
  /** The theme the page has now. */
  theme(): LookTheme;
  /** Code's colours now; null when the look is off. */
  code(): LookTheme | null;
  /** Looks at the questions again (Canvas drew more, or an answer or flag changed). */
  refresh(): void;
}

type State = 'answered' | 'flagged' | 'open';
const STATE_WORDS: Record<State, string> = { answered: 'Answered', flagged: 'Flagged', open: 'Not answered' };

/** A question on the rail: its name and marks, and how to go to it (null where Canvas does not let you). */
interface Entry {
  key: Element;
  name: string;
  answered: boolean;
  flagged: boolean;
  /** Its points, where the page shows them (one question at a time: only the one on the page). */
  points: number | null;
  current: boolean;
  go: (() => void) | null;
}

const stateOfEntry = (e: Entry): State => (e.flagged ? 'flagged' : e.answered ? 'answered' : 'open');

/** A question's name in Canvas's list ("Question 3"), without the words only read aloud. */
function listName(li: Element): string {
  const copy = li.cloneNode(true) as Element;
  copy.querySelectorAll('.screenreader-only').forEach(n => n.remove());
  return copy.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

const marksOf = (el: Element) => ({ answered: el.classList.contains('answered'), flagged: el.classList.contains('marked') });
const pointsOf = (card: Element | undefined) => {
  const n = Number.parseFloat(card?.querySelector('.question_points')?.textContent ?? '');
  return Number.isFinite(n) ? n : null;
};

/** Canvas's clock text ("1 Hour, 4 Minutes, 9 Seconds") as 1:04:09; null where it reads otherwise. */
export function clockOf(text: string): string | null {
  const parts: Record<string, number> = {};
  for (const m of text.matchAll(/(\d+)\s*(day|hour|minute|second)s?/gi)) parts[m[2]!.toLowerCase()] = Number(m[1]);
  if (!Object.keys(parts).length) return null;
  const h = (parts.day ?? 0) * 24 + (parts.hour ?? 0);
  const mm = String(parts.minute ?? 0).padStart(h ? 2 : 1, '0');
  const ss = String(parts.second ?? 0).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const pts = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} ${n === 1 ? 'pt' : 'pts'}`;

interface Panel {
  draw(entries: Entry[]): void;
  show(on: boolean): void;
  place(): void;
  hideTime(hidden: boolean): void;
}

/**
 * The summary for a student, in place of Canvas's side column: Canvas's clock, read each second and set large,
 * and how many questions (and points, where the page shows them) are answered, flagged and not answered yet.
 */
function startPanel(doc: Document, store: LookStore): Panel {
  const win = doc.defaultView!;
  const panel = doc.createElement('section');
  panel.className = 'qqc-panel';
  panel.setAttribute('aria-label', 'Your progress');
  panel.innerHTML = `<div class="time"><span class="label"></span><button type="button" class="hide"></button></div>
<div class="clock" role="timer" aria-live="off"></div>
<h3>Your progress</h3><div class="bar" aria-hidden="true"><span class="a"></span></div>
<dl><div class="answered"><dt>Answered</dt><dd></dd></div><div class="flagged"><dt>Flagged</dt><dd></dd></div><div class="open"><dt>Not answered</dt><dd></dd></div></dl>`;
  doc.body.append(panel);
  const q = <T extends Element>(sel: string) => panel.querySelector<T>(sel)!;
  let timeHidden = false;

  const tick = () => {
    const running = doc.querySelector('.time_running');
    const words = running?.textContent?.trim() ?? '';
    q<HTMLElement>('.time').hidden = !running;
    q<HTMLElement>('.clock').hidden = !running;
    if (!running) return;
    q('.label').textContent = doc.querySelector('.time_header')?.textContent?.replace(/:\s*$/, '').trim() || 'Time';
    const clock = q<HTMLElement>('.clock');
    clock.toggleAttribute('data-hidden', timeHidden);
    clock.textContent = timeHidden ? 'Hidden' : clockOf(words) ?? words;
    clock.setAttribute('aria-label', timeHidden ? 'Time hidden' : words);
    const hide = q<HTMLButtonElement>('.hide');
    hide.textContent = timeHidden ? 'Show' : 'Hide';
    hide.setAttribute('aria-label', timeHidden ? 'Show the time' : 'Hide the time');
  };
  q('.hide').addEventListener('click', () => {
    timeHidden = !timeHidden;
    store.save({ timeHidden });
    tick();
  });
  tick();
  win.setInterval(tick, 1000);

  return {
    draw(entries) {
      const total = entries.length;
      const known = entries.every(e => e.points !== null);
      const sum = (list: Entry[]) => list.reduce((n, e) => n + (e.points ?? 0), 0);
      const answered = entries.filter(e => e.answered);
      const flagged = entries.filter(e => e.flagged);
      const open = entries.filter(e => !e.answered);
      const line = (list: Entry[], ofAll: boolean) =>
        `<b>${list.length}</b>${ofAll ? ` of ${total}` : ''}${known ? `<small>${pts(sum(list))}${ofAll ? ` of ${pts(sum(entries))}` : ''}</small>` : ''}`;
      q('.answered dd').innerHTML = line(answered, true);
      q('.flagged dd').innerHTML = line(flagged, false);
      q('.open dd').innerHTML = line(open, false);
      q<HTMLElement>('.bar .a').style.width = total ? `${(answered.length / total) * 100}%` : '0';
      panel.setAttribute('aria-label', `Your progress: ${plural(answered.length, 'question')} answered of ${total}, ${flagged.length} flagged`);
    },
    show(on) {
      doc.documentElement.toggleAttribute('data-qqc-summary', on);
    },
    /** At the right of the questions where there is room, else above them. */
    place() {
      const form = doc.querySelector<HTMLElement>(TAKE.form);
      if (!form) return;
      const box = (doc.querySelector(TAKE.questions) ?? form).getBoundingClientRect();
      const room = win.innerWidth - box.right - PANEL_GAP - 16 >= PANEL_WIDTH;
      if (room) {
        panel.removeAttribute('data-inline');
        if (panel.parentElement !== doc.body) doc.body.append(panel);
        panel.style.left = `${box.right + PANEL_GAP}px`;
      } else {
        panel.setAttribute('data-inline', '');
        panel.style.left = '';
        if (panel.nextElementSibling !== form) form.before(panel);
      }
    },
    hideTime(hidden) {
      timeHidden = hidden;
      tick();
    },
  };
}

interface Grip {
  /** Puts the grip at the right edge of the column (hidden where the look is off or there is no room to set it). */
  place(): void;
  /** The width the student chose, as loaded. */
  use(width: number | null): void;
}

/**
 * The grip at the right edge of the quiz's column, as in BetterColab's notebook: dragged, the column grows or
 * narrows about its middle; the left and right arrow keys move it by 80px, and a double press puts back the
 * width it comes at. The width is kept, so it follows the student from quiz to quiz. `moved` is told after
 * each change, so the rail and the summary follow the column's edges.
 */
function startGrip(doc: Document, store: LookStore, isOff: () => boolean, moved: () => void): Grip {
  const win = doc.defaultView!;
  const html = doc.documentElement;
  const grip = doc.createElement('button');
  grip.type = 'button';
  grip.className = 'qqc-wgrip';
  grip.hidden = true;
  grip.title = 'Drag to make the quiz wider or narrower. Double-click for the usual width.';
  grip.setAttribute('aria-label', "The quiz's width: drag, the left and right arrow keys, or double-click for the usual width");
  const say = doc.createElement('span');
  say.className = 'say';
  grip.append(say);
  doc.body.append(grip);
  let width: number | null = null;
  let dragging = false;

  const widest = () => Math.max(COLUMN_MIN, win.innerWidth - 2 * COLUMN_MARGIN);
  /** The column's box: the quiz's header and its form, one above the other. */
  const column = () => {
    const parts = [doc.querySelector('#content .quiz-header'), doc.querySelector(TAKE.form)]
      .filter((el): el is Element => !!el)
      .map(el => el.getBoundingClientRect())
      .filter(r => r.width > 0);
    if (!parts.length) return null;
    return { left: Math.min(...parts.map(r => r.left)), right: Math.max(...parts.map(r => r.right)),
      top: Math.min(...parts.map(r => r.top)), bottom: Math.max(...parts.map(r => r.bottom)) };
  };

  const place = () => {
    const box = column();
    // Where the window is too narrow to set a width, the column already takes all of it.
    if (isOff() || !box || win.innerWidth < COLUMN_MIN + 2 * COLUMN_MARGIN) {
      grip.hidden = true;
      return;
    }
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, win.innerHeight);
    if (bottom - top < 60) {
      grip.hidden = true;
      return;
    }
    grip.hidden = false;
    // Halfway down the window, kept within the part of the column that is on screen.
    const middle = Math.min(Math.max(win.innerHeight / 2, top + 30), bottom - 30);
    grip.style.left = `${Math.round(Math.min(win.innerWidth - 18, box.right + 8))}px`;
    grip.style.top = `${Math.round(middle - 24)}px`;
  };

  /** Sets the column's width (null: the width it comes at), and keeps it when `keep`. */
  const set = (to: number | null, keep: boolean) => {
    const w = to === null ? null : Math.round(Math.min(widest(), Math.max(COLUMN_MIN, to)));
    width = w === COLUMN_WIDTH ? null : w;
    if (width === null) html.style.removeProperty('--qq-col');
    else html.style.setProperty('--qq-col', `${width}px`);
    say.textContent = width === null ? `Usual width (${COLUMN_WIDTH}px)` : `${width}px`;
    grip.setAttribute('aria-valuenow', String(width ?? COLUMN_WIDTH));
    if (keep) store.save({ width });
    moved();
    place();
  };

  grip.addEventListener('pointerdown', e => {
    const box = column();
    if (!box || e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    dragging = true;
    grip.setAttribute('data-dragging', '');
    html.setAttribute('data-qqc-resizing', '');
    const middle = (box.left + box.right) / 2;
    // Where the grip was taken hold of, so the column does not jump to the pointer.
    const held = e.clientX - box.right;
    const move = (m: PointerEvent) => set(2 * (m.clientX - held - middle), false);
    const up = () => {
      grip.removeEventListener('pointermove', move);
      dragging = false;
      grip.removeAttribute('data-dragging');
      html.removeAttribute('data-qqc-resizing');
      set(width, true);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up, { once: true });
    grip.addEventListener('pointercancel', up, { once: true });
  });
  grip.addEventListener('dblclick', () => set(null, true));
  grip.addEventListener('keydown', e => {
    const by = e.key === 'ArrowRight' ? 80 : e.key === 'ArrowLeft' ? -80 : 0;
    if (!by) return;
    e.preventDefault();
    const box = column();
    set((box ? box.right - box.left : width ?? COLUMN_WIDTH) + by, true);
  });
  // Brought out while the pointer is over the column or near the grip.
  doc.addEventListener('pointermove', e => {
    if (dragging || grip.hidden) return;
    const box = column();
    const near = !!box && e.clientY >= box.top && e.clientY <= box.bottom && e.clientX >= box.left && e.clientX <= box.right + 40;
    grip.toggleAttribute('data-on', near);
  }, { passive: true });
  grip.setAttribute('role', 'slider');
  grip.setAttribute('aria-orientation', 'horizontal');
  grip.setAttribute('aria-valuemin', String(COLUMN_MIN));
  grip.setAttribute('aria-valuenow', String(COLUMN_WIDTH));

  return {
    place() {
      grip.setAttribute('aria-valuemax', String(widest()));
      place();
    },
    use(saved) {
      set(saved, false);
    },
  };
}

/** Puts the look on the take page: its stylesheet, the rail, the dock, and the student's last choice. */
export function startLook(doc: Document, options: LookOptions): Look {
  const html = doc.documentElement;
  const win = doc.defaultView!;
  if (!doc.getElementById('qqc-look-style')) {
    const style = doc.createElement('style');
    style.id = 'qqc-look-style';
    style.textContent = LOOK_CSS;
    (doc.head ?? html).append(style);
  }
  let off = false;
  let theme: LookTheme = 'light';
  let code: LookTheme = 'dark';

  // ---- the dock ----
  const dock = doc.createElement('div');
  dock.className = 'qqc-dock';
  dock.setAttribute('role', 'toolbar');
  dock.setAttribute('aria-label', 'QTIQuiz Creator');
  const themeButton = doc.createElement('button');
  themeButton.type = 'button';
  themeButton.className = 'qqc-dock-theme';
  const lookButton = doc.createElement('button');
  lookButton.type = 'button';
  lookButton.className = 'qqc-dock-look';
  lookButton.innerHTML = ICONS.cards;
  const codeButton = doc.createElement('button');
  codeButton.type = 'button';
  codeButton.className = 'qqc-dock-code';
  dock.append(themeButton, codeButton, lookButton);
  // Student View's bar sits along the foot of the page: the dock goes above it.
  const bar = doc.querySelector<HTMLElement>('#masquerade_bar, .ic-alert-masquerade-student-view');
  if (bar && bar.offsetHeight) dock.style.bottom = `${bar.offsetHeight + 16}px`;
  doc.body.append(dock);

  // ---- the rail ----
  const rail = doc.createElement('nav');
  rail.className = 'qqc-rail';
  rail.setAttribute('aria-label', 'Questions');
  rail.hidden = true;
  const list = doc.createElement('ol');
  rail.append(list);
  doc.body.append(rail);
  let shown: Entry[] = [];

  // ---- the summary, for students: where Canvas's side card was ----
  const panel = isInstructorPreview(doc) ? null : startPanel(doc, options.store);

  // ---- the grip that sets the column's width; the rail and the summary follow its edges ----
  const grip = startGrip(doc, options.store, () => off, () => {
    panel?.place();
    place();
  });

  /** The question card on this page, brought into view (one question at a time: the only one). */
  const goToCard = (card: HTMLElement) => () => {
    const reduce = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    if (!card.hasAttribute('tabindex')) card.tabIndex = -1;
    card.focus({ preventScroll: true });
  };

  const entries = (): Entry[] => {
    const cards = Array.from(doc.querySelectorAll<HTMLElement>(TAKE.question));
    if (isOneAtATime(doc)) {
      // Canvas lists every question beside the one on this page, with its marks and a link to its page.
      return Array.from(doc.querySelectorAll<HTMLElement>(`${TAKE.list} li.list_question:not(.text_only)`)).map((li, i) => {
        const current = li.classList.contains('current_question');
        const link = li.querySelector<HTMLAnchorElement>('a[href]');
        return {
          key: li,
          name: listName(li) || `Question ${i + 1}`,
          ...marksOf(li),
          points: current ? pointsOf(cards[0]) : null,
          current,
          // Canvas's own link, so Canvas goes to that page as it does from its list (its autosave keeps the
          // answer). None where the quiz locks questions once answered.
          go: current && cards[0] ? goToCard(cards[0]) : link ? () => link.click() : null,
        };
      });
    }
    // Text between questions ("Spacer" to Canvas) is not a question.
    return cards.filter(card => !card.classList.contains('text_only_question')).map((card, i) => ({
      key: card,
      name: card.querySelector(TAKE.name)?.textContent?.trim() || `Question ${i + 1}`,
      ...marksOf(card),
      points: pointsOf(card),
      current: false,
      go: goToCard(card),
    }));
  };

  const drawRail = () => {
    const now = entries();
    if (now.length !== shown.length || now.some((e, i) => e.key !== shown[i]!.key)) {
      list.replaceChildren(...now.map(() => {
        const item = doc.createElement('li');
        const button = doc.createElement('button');
        button.type = 'button';
        button.innerHTML = '<span class="line"></span><span class="name"></span><span class="state"></span>';
        button.addEventListener('click', () => shown[Array.from(list.children).indexOf(item)]?.go?.());
        item.append(button);
        return item;
      }));
    }
    shown = now;
    shown.forEach((entry, i) => {
      const button = list.children[i]?.querySelector('button');
      if (!button) return;
      const state = stateOfEntry(entry);
      button.dataset.state = state;
      button.disabled = !entry.go;
      button.querySelector('.name')!.textContent = entry.name;
      button.querySelector('.state')!.textContent = STATE_WORDS[state];
      const locked = entry.go ? '' : ', locked';
      button.setAttribute('aria-label', `${entry.name}: ${STATE_WORDS[state].toLowerCase()}${locked}`);
    });
    place();
    panel?.draw(shown);
    panel?.place();
  };

  /** At the left of the cards, where there is room; tighter rows on a long quiz. */
  const place = () => {
    const column = doc.querySelector(TAKE.questions);
    const nav = doc.querySelector('#header, .ic-app-header');
    if (off || shown.length < 2 || !column) {
      rail.hidden = true;
      return;
    }
    const left = column.getBoundingClientRect().left - 40;
    const navRight = nav ? nav.getBoundingClientRect().right : 0;
    const row = Math.max(4, Math.min(9, Math.floor((win.innerHeight - 240) / shown.length)));
    rail.style.setProperty('--qq-row', `${row}px`);
    rail.style.left = `${Math.max(left, navRight + 6)}px`;
    rail.style.top = '120px';
    rail.hidden = left < navRight + 6;
  };

  /**
   * The question being read: one question at a time, the one on this page; otherwise the last card that
   * starts above a line a third of the way down.
   */
  const markCurrent = () => {
    let at = shown.findIndex(e => e.current);
    if (at < 0) {
      const line = win.innerHeight / 3;
      at = 0;
      shown.forEach((e, i) => {
        if (e.key.getBoundingClientRect().top <= line) at = i;
      });
    }
    shown.forEach((_, i) => {
      list.children[i]?.querySelector('button')?.setAttribute('aria-current', String(i === at));
    });
  };

  // ---- light, dark and off ----
  const apply = () => {
    html.toggleAttribute('data-qqc-look', !off);
    if (off) html.removeAttribute('data-qqc-theme');
    else html.dataset.qqcTheme = theme;
    const dark = theme === 'dark';
    themeButton.hidden = off;
    themeButton.innerHTML = dark ? ICONS.sun : ICONS.moon;
    themeButton.title = dark ? 'Light' : 'Dark';
    themeButton.setAttribute('aria-label', dark ? 'Switch to light' : 'Switch to dark');
    const darkCode = code === 'dark';
    codeButton.hidden = off;
    codeButton.innerHTML = darkCode ? ICONS.codeDark : ICONS.codeLight;
    codeButton.title = darkCode ? 'Code: dark' : 'Code: bright';
    codeButton.setAttribute('aria-label', darkCode ? 'Make code bright' : 'Make code dark');
    markCodeBlocks(doc, code);
    panel?.show(!off);
    panel?.place();
    grip.place();
    lookButton.setAttribute('aria-pressed', String(!off));
    lookButton.title = off ? 'Turn on the QTIQuiz look' : 'Show Canvas as it is';
    lookButton.setAttribute('aria-label', lookButton.title);
    options.onTheme?.(off ? 'light' : theme);
    options.onCode?.(off ? null : code);
    drawRail();
    markCurrent();
  };
  themeButton.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    options.store.save({ theme });
    apply();
  });
  codeButton.addEventListener('click', () => {
    code = code === 'dark' ? 'light' : 'dark';
    options.store.save({ code });
    apply();
  });
  lookButton.addEventListener('click', () => {
    off = !off;
    options.store.save({ off });
    apply();
  });

  let frame = 0;
  const onScroll = () => {
    if (frame) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      markCurrent();
      grip.place();
    });
  };
  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('resize', () => {
    panel?.place();
    place();
    grip.place();
    markCurrent();
  });
  // Canvas marks a question answered or flagged by its class, on the card and in its list: the rail follows.
  // Only those: the answer editor inside a card changes its classes as the student types.
  const marks = new MutationObserver(records => {
    if (records.some(r => (r.target as Element).matches?.(`${TAKE.question}, li.list_question`))) drawRail();
  });
  for (const part of [doc.querySelector(TAKE.questions), doc.querySelector(TAKE.list)]) {
    if (part) marks.observe(part, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  apply();
  void options.store.load().then(saved => {
    off = saved.off;
    theme = saved.theme;
    code = saved.code;
    panel?.hideTime(saved.timeHidden === true);
    grip.use(columnWidth(saved.width));
    apply();
  });

  return {
    theme: () => (off ? 'light' : theme),
    code: () => (off ? null : code),
    refresh: () => {
      markCodeBlocks(doc, code);
      drawRail();
      markCurrent();
    },
  };
}
