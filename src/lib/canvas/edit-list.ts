// The list of a Classic Quiz's questions, where a teacher edits the quiz: every question shown in full,
// with its answers and comments, however many there are.
//
// Canvas shows a question's answers only with "Show Question Details" ticked, and past 25 questions it
// does not draw them at all: each question comes as a short "teaser" (its name and text), loaded in full
// when its name is pressed. Here each teaser's name is pressed for the teacher, a few at a time, so Canvas
// loads each from its own server, the way the press would, and draws it as it does any other question.
// Nothing is sent anywhere else; the page's own code does the loading.

/** The quiz's questions as Canvas draws them where the quiz is edited. */
export function isQuizEditPage(doc: Document): boolean {
  return !!doc.querySelector('#questions.question_editing, .question_holder > form.question_form');
}

/** How many question loads Canvas is asked for at once. */
const AT_ONCE = 4;
/** A load given up on after this long (Canvas says "Loading Question Failed..." on its own). */
const GIVE_UP_MS = 20000;

interface Loading { teaser: Element; since: number }
const loading: Loading[] = [];
const tried = new WeakSet<Element>();
let guarding = false;
let total = 0;
let lookAgain: ReturnType<typeof setTimeout> | undefined;

/**
 * Canvas puts the cursor on each question it loads, which scrolls the page to it. While questions are
 * being loaded here, the page is kept where the teacher has it, and the cursor where it was.
 */
function keepThePagePut(doc: Document) {
  if (guarding) return;
  guarding = true;
  const view = doc.defaultView ?? window;
  // The browser scrolls to what is focused before it says so; its scroll events come a frame later. So
  // where the page was is kept as it scrolls, and put back when a loaded question takes the cursor.
  let at = { x: view.scrollX, y: view.scrollY };
  view.addEventListener('scroll', () => (at = { x: view.scrollX, y: view.scrollY }), { passive: true });
  let restoring = false;
  doc.addEventListener('focusin', e => {
    if (!loading.length || restoring) return;
    const target = e.target as HTMLElement | null;
    if (!target?.matches?.('.display_question .question_name')) return;
    const back = at;
    const before = e.relatedTarget as HTMLElement | null;
    queueMicrotask(() => {
      restoring = true;
      if (before?.isConnected && !before.matches('.display_question .question_name')) before.focus({ preventScroll: true });
      else target.blur();
      restoring = false;
      view.scrollTo(back.x, back.y);
    });
  }, true);
}

/** The bar over the list: how many questions there are, and how many are still loading. */
function drawBar(doc: Document, questions: HTMLElement) {
  let bar = doc.querySelector<HTMLElement>('.qqc-list-bar');
  if (!bar) {
    bar = doc.createElement('div');
    bar.className = 'qqc-list-bar';
    bar.setAttribute('role', 'status');
    questions.before(bar);
  }
  const count = questions.querySelectorAll('.question_holder > .display_question').length;
  const left = questions.querySelectorAll('.question_teaser').length;
  const words = `${count} question${count === 1 ? '' : 's'}`;
  const text = left && total
    ? `${words} · loading answers ${total - left} of ${total}…`
    : `${words} · every question shown with its answers`;
  if (bar.textContent !== text) bar.textContent = text;
  bar.classList.toggle('busy', left > 0);
}

/** Shows every question in full: Canvas's details on, and each teaser loaded. Called again as the page changes. */
export function showAllQuestions(doc: Document) {
  const questions = doc.querySelector<HTMLElement>('#questions.question_editing');
  if (!questions) return;
  // "Show Question Details", ticked (and done by hand where Canvas turns the box off past 25).
  const details = doc.querySelector<HTMLInputElement>('#show_question_details');
  if (details && !details.disabled && !details.checked) {
    details.checked = true;
    details.dispatchEvent(new Event('change', { bubbles: true }));
  }
  questions.classList.remove('brief');

  keepThePagePut(doc);
  const now = Date.now();
  for (let i = loading.length - 1; i >= 0; i--) {
    const { teaser, since } = loading[i]!;
    if (!teaser.isConnected || now - since > GIVE_UP_MS || /fail/i.test(teaser.querySelector('.teaser.question_text')?.textContent ?? '')) loading.splice(i, 1);
  }
  const waiting = Array.from(questions.querySelectorAll('.question_teaser'))
    .filter(t => !tried.has(t) && (t as HTMLElement).style.display !== 'none');
  if (waiting.length && !loading.length && !total) total = waiting.length;
  for (const teaser of waiting) {
    if (loading.length >= AT_ONCE) break;
    const link = teaser.querySelector<HTMLElement>('.question_teaser_link');
    if (!link) continue;
    tried.add(teaser);
    loading.push({ teaser, since: now });
    link.click();
  }
  // Loads that end do not always change the page where it is watched: look again until all are in.
  if (loading.length && lookAgain === undefined) {
    lookAgain = setTimeout(() => {
      lookAgain = undefined;
      showAllQuestions(doc);
    }, 400);
  }
  drawBar(doc, questions);
}
