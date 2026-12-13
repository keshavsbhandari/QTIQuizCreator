// "Try it": take the quiz as a student would, before exporting it. A few questions first (timing,
// one at a time or all at once, what happens after a wrong answer), remembered for next time.
// Code blocks get their own controls (light or dark, line numbers, indent), for every block at once.

import { createCodeRenderer, type CodeStyle } from '@/lib/code-html';
import {
  ALL_WRONG_LABELS, cleanChoices, CODE_VIEW_KEY, DEFAULT_CHOICES, DEFAULT_CODE_VIEW, describeChoices, formatClock,
  LAYOUT_LABELS, ONE_WRONG_LABELS, reindent, shuffled, suggestedMinutes, TIME_LABELS, TRY_KEY,
  type CodeView, type TryChoices, type TryMemory,
} from '@/lib/practice';
import { renderQuestionHtml } from '@/lib/qti';
import { formatRichText } from '@/lib/richtext';
import { typesetMath } from '@/lib/katex-math';
import { createAnswerEditor } from '@/lib/editor/answer-editor';
import { hydrateWidgets, sandboxUrl } from '@/lib/widgets/hydrate';
import { pageTheme } from '@/lib/ui';
import { findTheme, themeOfKind } from '@/lib/themes';
import type { Quiz, QuizQuestion, RenderCode } from '@/lib/types';
import { el } from '@/lib/ui';

export interface TryContext {
  quiz: Quiz;
  /** How the teacher set code to look: the start, and what "Default" goes back to. */
  codeStyle: CodeStyle;
  language: string;
  images: (question: QuizQuestion) => { src: string; alt: string }[];
}

interface QuestionState {
  /** The options in the order shown (indexes into the question's options). */
  order: number[];
  /** The first answer given: what the score counts. */
  first: number | null;
  /** The answer picked now. */
  picked: number | null;
  /** Wrong answers already tried. */
  tried: Set<number>;
  /** Answered for good: nothing more to pick. */
  done: boolean;
  /** What was written, for an open-ended question: as text, and as the editor's HTML. */
  written: string;
  writtenHtml: string;
}

function loadMemory(): TryMemory | null {
  try {
    const raw = JSON.parse(localStorage.getItem(TRY_KEY) ?? 'null') as Partial<TryMemory> | null;
    return raw?.choices ? { choices: cleanChoices(raw.choices), skipAsk: raw.skipAsk === true } : null;
  } catch {
    return null;
  }
}

function saveMemory(memory: TryMemory) {
  localStorage.setItem(TRY_KEY, JSON.stringify(memory));
}

function loadCodeView(): CodeView {
  try {
    return { ...DEFAULT_CODE_VIEW, ...(JSON.parse(localStorage.getItem(CODE_VIEW_KEY) ?? '{}') as Partial<CodeView>) };
  } catch {
    return { ...DEFAULT_CODE_VIEW };
  }
}

const LETTERS = 'ABCDEFGHIJ';
const isRight = (question: QuizQuestion, option: number | null) => option !== null && question.options[option]?.[1] === '*';

export function openTry(ctx: TryContext) {
  const { quiz } = ctx;
  const dialog = el('dialog', { className: 'try' });
  dialog.setAttribute('aria-label', `Try “${quiz.title}”`);
  const head = el('header', { className: 'try-head' });
  const body = el('div', { className: 'try-body' });
  const foot = el('footer', { className: 'try-foot' });
  dialog.append(head, body, foot);
  document.body.append(dialog);

  let memory = loadMemory();
  let choices: TryChoices = memory?.choices ?? { ...DEFAULT_CHOICES, minutes: suggestedMinutes(quiz.questions.length) };
  let codeView = loadCodeView();
  let states: QuestionState[] = [];
  let current = 0;
  let startedAt = 0;
  let endedAt = 0;
  let timeUp = false;
  let checks = 0;
  let timer: number | undefined;
  let screen: 'remembered' | 'tour' | 'play' | 'results' = 'tour';
  let step = 0;

  const close = () => dialog.close();
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    dialog.remove();
  });

  // ---- code, as the person trying the quiz wants it ----

  function renderer(): RenderCode {
    const style: CodeStyle = {
      ...ctx.codeStyle,
      themeId: codeView.dark === null ? ctx.codeStyle.themeId : themeOfKind(ctx.codeStyle.themeId, codeView.dark),
      lineNumbers: codeView.lineNumbers ?? ctx.codeStyle.lineNumbers,
    };
    const base = createCodeRenderer(style);
    return (code, language) => `<div class="try-code">${base(codeView.indent ? reindent(code, codeView.indent) : code, language)}</div>`;
  }

  function setCodeView(next: Partial<CodeView>) {
    codeView = { ...codeView, ...next };
    localStorage.setItem(CODE_VIEW_KEY, JSON.stringify(codeView));
    const scroll = body.scrollTop;
    render();
    body.scrollTop = scroll;
  }

  /** The controls on each code block. A change applies to every block, and is kept for next time. */
  function addCodeControls(root: HTMLElement) {
    const dark = codeView.dark ?? findTheme(ctx.codeStyle.themeId).dark;
    const numbers = codeView.lineNumbers ?? ctx.codeStyle.lineNumbers;
    const changed = codeView.dark !== null || codeView.lineNumbers !== null || codeView.indent !== null;
    for (const block of root.querySelectorAll<HTMLElement>('.try-code')) {
      const theme = el('button', { type: 'button', className: 'code-tool', textContent: dark ? 'Light' : 'Dark', title: `Show code on a ${dark ? 'light' : 'dark'} background` });
      theme.setAttribute('aria-label', dark ? 'Light code theme' : 'Dark code theme');
      theme.addEventListener('click', () => setCodeView({ dark: !dark }));
      const lines = el('button', { type: 'button', className: 'code-tool', textContent: '1 2 3', title: 'Line numbers' });
      lines.setAttribute('aria-label', 'Line numbers');
      lines.setAttribute('aria-pressed', String(numbers));
      lines.addEventListener('click', () => setCodeView({ lineNumbers: !numbers }));
      const indent = el('select', { className: 'code-tool', title: 'Indent' });
      indent.setAttribute('aria-label', 'Indent');
      indent.append(
        el('option', { value: '', textContent: 'Indent: as written' }),
        ...[2, 4, 8].map(n => el('option', { value: String(n), textContent: `Indent: ${n} spaces` })),
      );
      indent.value = codeView.indent ? String(codeView.indent) : '';
      indent.addEventListener('change', () => setCodeView({ indent: indent.value ? Number(indent.value) : null }));
      const tools = el('div', { className: 'code-tools' }, theme, lines, indent);
      if (changed) {
        const reset = el('button', { type: 'button', className: 'code-tool', textContent: 'Default', title: 'As the teacher set it' });
        reset.addEventListener('click', () => setCodeView({ ...DEFAULT_CODE_VIEW }));
        tools.append(reset);
      }
      // A click in the tools is not a click on the answer the code is in.
      tools.addEventListener('click', event => event.stopPropagation());
      block.prepend(tools);
    }
  }

  function rich(html: string): HTMLElement {
    const box = el('div', { className: 'canvas-html' });
    box.innerHTML = html;
    typesetMath(box);
    addCodeControls(box);
    hydrateWidgets(box, { sandboxUrl: sandboxUrl(), theme: pageTheme() });
    return box;
  }

  // ---- screens ----

  function headBar(title: string, extra: Node[] = []) {
    const x = el('button', { type: 'button', className: 'small quiet try-close', textContent: 'Close' });
    x.setAttribute('aria-label', 'Close the try');
    x.addEventListener('click', close);
    head.replaceChildren(el('div', { className: 'try-title' }, el('strong', {}, title), el('span', { className: 'fine' }, quiz.title)), ...extra, x);
  }

  function render() {
    if (screen === 'remembered') {
      renderRemembered();
    } else if (screen === 'tour') {
      renderTour();
    } else if (screen === 'play') {
      renderPlay();
    } else {
      renderResults();
    }
  }

  function renderRemembered() {
    headBar('Try the quiz');
    const skip = el('input', { type: 'checkbox', id: 'trySkipAsk' });
    body.replaceChildren(
      el('div', { className: 'try-intro' },
        el('h2', {}, 'Use your choices from last time?'),
        el('ul', { className: 'try-summary' }, ...describeChoices(choices).map(line => el('li', {}, line))),
        el('label', { className: 'check' }, skip, el('span', {}, 'Don’t ask again: start with these next time')),
      ),
    );
    const use = el('button', { type: 'button', className: 'main', textContent: 'Use them' });
    use.addEventListener('click', () => {
      saveMemory({ choices, skipAsk: skip.checked });
      start();
    });
    const change = el('button', { type: 'button', textContent: 'Change them, step by step' });
    change.addEventListener('click', () => {
      screen = 'tour';
      step = 0;
      render();
    });
    foot.replaceChildren(change, use);
    use.focus();
  }

  function choiceList<T extends string>(name: string, labels: Record<T, string>, notes: Record<T, string>, value: T, set: (v: T) => void, extra?: Partial<Record<T, HTMLElement>>) {
    const group = el('div', { className: 'try-choices' });
    group.setAttribute('role', 'radiogroup');
    for (const key of Object.keys(labels) as T[]) {
      const input = el('input', { type: 'radio', name, value: key, checked: key === value });
      input.addEventListener('change', () => {
        set(key);
        renderTour();
      });
      const card = el('label', { className: 'try-choice' }, input, el('span', {}, el('strong', {}, labels[key]), el('small', {}, notes[key])));
      const more = extra?.[key];
      if (more && key === value) {
        card.querySelector('span')!.append(more);
      }
      group.append(card);
    }
    return group;
  }

  function steps(): { title: string; build: () => HTMLElement }[] {
    const minutes = el('input', { type: 'number', min: '1', max: '180', value: String(choices.minutes), className: 'try-minutes' });
    minutes.setAttribute('aria-label', 'Minutes');
    minutes.addEventListener('input', () => {
      choices = cleanChoices({ ...choices, minutes: minutes.value });
    });
    minutes.addEventListener('click', event => event.preventDefault());
    const minutesRow = el('span', { className: 'try-minutes-row' }, minutes, ' minutes');
    return [
      {
        title: 'How long?',
        build: () => choiceList('time', TIME_LABELS, {
          timed: 'A countdown. When it runs out, the try ends.',
          stopwatch: 'No limit, but you see how long it takes.',
          none: 'No clock at all.',
        }, choices.time, v => (choices.time = v), { timed: minutesRow }),
      },
      {
        title: 'How should the questions appear?',
        build: () => choiceList('layout', LAYOUT_LABELS, {
          one: 'One question, then the next, like flash cards.',
          all: 'Every question on one page, like the Canvas quiz.',
        }, choices.layout, v => (choices.layout = v)),
      },
      choices.layout === 'one'
        ? {
          title: 'When an answer is wrong',
          build: () => choiceList('oneWrong', ONE_WRONG_LABELS, {
            hint: 'See the feedback and the right answer, then the next question.',
            retry: 'The feedback is a hint; pick again until you get it.',
            'move-on': 'Only see that it was wrong. The answers come at the end.',
          }, choices.oneWrong, v => (choices.oneWrong = v)),
        }
        : {
          title: 'Feedback',
          build: () => choiceList('allWrong', ALL_WRONG_LABELS, {
            feedback: 'Each answer shows right or wrong, with its feedback, as you pick it.',
            'until-right': 'Check them all at once; fix the wrong ones and check again.',
          }, choices.allWrong, v => (choices.allWrong = v)),
        },
    ];
  }

  function renderTour() {
    const list = steps();
    step = Math.min(step, list.length - 1);
    const now = list[step]!;
    headBar('Try the quiz', [el('span', { className: 'try-step fine' }, `Step ${step + 1} of ${list.length}`)]);
    const dots = el('div', { className: 'try-dots' }, ...list.map((_, i) => el('span', { className: i === step ? 'on' : i < step ? 'done' : '' })));
    const content = el('div', { className: 'try-intro' }, dots, el('h2', {}, now.title), now.build());
    const last = step === list.length - 1;
    if (last) {
      const skip = el('input', { type: 'checkbox', id: 'trySkipAsk', checked: memory?.skipAsk ?? false });
      skip.addEventListener('change', () => {
        memory = { choices, skipAsk: skip.checked };
      });
      content.append(el('label', { className: 'check' }, skip, el('span', {}, 'Don’t ask again: start with these next time')));
    }
    body.replaceChildren(content);
    const back = el('button', { type: 'button', textContent: 'Back', disabled: step === 0 });
    back.addEventListener('click', () => {
      step--;
      renderTour();
    });
    const next = el('button', { type: 'button', className: 'main', textContent: last ? 'Start' : 'Next' });
    next.addEventListener('click', () => {
      if (last) {
        saveMemory({ choices, skipAsk: memory?.skipAsk ?? false });
        memory = loadMemory();
        start();
      } else {
        step++;
        renderTour();
      }
    });
    foot.replaceChildren(back, next);
    (body.querySelector<HTMLInputElement>('input[type="radio"]:checked') ?? next).focus();
  }

  function start() {
    states = quiz.questions.map(question => ({
      order: shuffled(question.options.map((_, i) => i)),
      first: null,
      picked: null,
      tried: new Set<number>(),
      done: false,
      written: '',
      writtenHtml: '',
    }));
    current = 0;
    checks = 0;
    timeUp = false;
    startedAt = Date.now();
    endedAt = 0;
    screen = 'play';
    clearInterval(timer);
    if (choices.time !== 'none') {
      timer = window.setInterval(tick, 1000);
    }
    render();
    body.scrollTop = 0;
  }

  function elapsed() {
    return ((endedAt || Date.now()) - startedAt) / 1000;
  }

  function clockText() {
    return choices.time === 'timed' ? formatClock(choices.minutes * 60 - elapsed()) : formatClock(elapsed());
  }

  function tick() {
    if (choices.time === 'timed' && elapsed() >= choices.minutes * 60) {
      timeUp = true;
      finish();
      return;
    }
    const clock = head.querySelector('.try-clock');
    if (clock) {
      clock.textContent = clockText();
    }
  }

  function finish() {
    clearInterval(timer);
    endedAt = Date.now();
    screen = 'results';
    render();
    body.scrollTop = 0;
  }

  function pick(index: number, option: number) {
    const state = states[index]!;
    const question = quiz.questions[index]!;
    if (state.done) {
      return;
    }
    const right = isRight(question, option);
    state.picked = option;
    if (choices.layout === 'all' && choices.allWrong === 'until-right') {
      // Free to change until checked.
      render();
      return;
    }
    if (state.first === null) {
      state.first = option;
    }
    if (!right) {
      state.tried.add(option);
    }
    state.done = right || !(choices.layout === 'one' && choices.oneWrong === 'retry');
    const scroll = body.scrollTop;
    render();
    body.scrollTop = scroll;
    if (choices.layout === 'one' && state.done) {
      foot.querySelector<HTMLButtonElement>('.main')?.focus();
    }
  }

  /** All at once, until right: marks every answer; the right ones are done. */
  function checkAll() {
    checks++;
    for (const [index, state] of states.entries()) {
      if (!quiz.questions[index]!.options.length) {
        // Written answers are not marked: checking shows the model answer.
        state.done = true;
        continue;
      }
      if (state.done || state.picked === null) {
        continue;
      }
      if (state.first === null) {
        state.first = state.picked;
      }
      if (isRight(quiz.questions[index]!, state.picked)) {
        state.done = true;
      } else {
        state.tried.add(state.picked);
      }
    }
    if (states.every(s => s.done)) {
      finish();
      return;
    }
    render();
    body.querySelector('.try-question.wrong, .try-question.unanswered')?.scrollIntoView({ block: 'start' });
  }

  /** Whether the right answer is shown for this question now. */
  function reveals(state: QuestionState, question: QuizQuestion) {
    if (!state.done) {
      return false;
    }
    if (isRight(question, state.picked)) {
      return true;
    }
    return choices.layout === 'one' ? choices.oneWrong === 'hint' : choices.allWrong === 'feedback';
  }

  /** An open-ended question: written in a box; the model answer shows once it is done. */
  function openBlock(index: number, code: RenderCode): HTMLElement {
    const question = quiz.questions[index]!;
    const state = states[index]!;
    // The answer editor students get on Canvas: headings, lists, code, equations, tables.
    const box = el('div', { className: 'try-written' });
    const editor = createAnswerEditor(box, {
      content: state.writtenHtml,
      theme: pageTheme(),
      label: `Your answer to question ${index + 1}`,
      minHeight: 140,
      onChange: ed => {
        state.written = ed.text();
        state.writtenHtml = ed.isEmpty() ? '' : ed.html();
      },
    });
    if (state.done) {
      editor.tiptap.setEditable(false);
    }
    const parts: Node[] = [
      el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`), el('span', { className: 'open-tag' }, 'Written answer')),
      rich(renderQuestionHtml(question, code, ctx.language, ctx.images(question))),
      box,
    ];
    if (state.done) {
      parts.push(el('p', { className: 'fine' }, 'Model answer (in Canvas, you grade this one by hand):'),
        el('div', { className: 'try-feedback good' }, rich(formatRichText(question.answer?.trim() || 'No model answer.', code, ctx.language))));
    } else if (!(choices.layout === 'all' && choices.allWrong === 'until-right')) {
      const show = el('button', { type: 'button', className: 'small', textContent: 'Show the model answer' });
      show.addEventListener('click', () => {
        state.done = true;
        const scroll = body.scrollTop;
        render();
        body.scrollTop = scroll;
      });
      parts.push(show);
    }
    return el('section', { className: `try-question${state.done && choices.allWrong === 'until-right' && checks ? ' right' : ''}` }, ...parts);
  }

  function questionBlock(index: number, code: RenderCode): HTMLElement {
    const question = quiz.questions[index]!;
    const state = states[index]!;
    if (!question.options.length) {
      return openBlock(index, code);
    }
    const untilRight = choices.layout === 'all' && choices.allWrong === 'until-right';
    const showAnswer = reveals(state, question);
    const options = el('div', { className: 'try-options' });
    options.setAttribute('role', 'radiogroup');
    options.setAttribute('aria-label', `Answers to question ${index + 1}`);
    state.order.forEach((option, shown) => {
      const [text, marker, feedback] = question.options[option]!;
      const input = el('input', { type: 'radio', name: `try-q${index}`, value: String(option), checked: state.picked === option });
      const triedWrong = state.tried.has(option);
      input.disabled = state.done || (triedWrong && !untilRight);
      input.addEventListener('change', () => pick(index, option));
      const label = el('label', { className: 'try-option' }, input, el('span', { className: 'letter' }, LETTERS[shown] ?? '?'), rich(formatRichText(text, code, ctx.language)));
      const right = marker === '*';
      const pickedNow = state.picked === option;
      if ((showAnswer && right) || (pickedNow && state.done && right)) {
        label.classList.add('right');
      } else if (triedWrong && (pickedNow || !untilRight)) {
        label.classList.add('wrong');
      }
      // Feedback: on the answers tried, unless the answers stay hidden; on the right one once shown.
      const hideFeedback = choices.layout === 'one' && choices.oneWrong === 'move-on' && !right;
      const showFeedback = feedback.trim() && !untilRight && !hideFeedback && ((triedWrong) || (right && (showAnswer || (pickedNow && state.done))));
      const wrap = el('div', { className: 'try-option-wrap' }, label);
      if (showFeedback) {
        wrap.append(el('div', { className: `try-feedback ${right ? 'good' : ''}` }, rich(formatRichText(feedback, code, ctx.language))));
      }
      options.append(wrap);
    });

    const status = el('p', { className: 'try-verdict', role: 'status' });
    if (state.picked !== null && !untilRight) {
      const right = isRight(question, state.picked);
      status.textContent = right
        ? (state.first === state.picked ? 'Right.' : 'Right, this time.')
        : state.done
          ? (showAnswer ? 'Not quite. The right answer is marked.' : 'Not quite.')
          : 'Not quite. Read the hint and try again.';
      status.classList.add(right ? 'good' : 'bad');
    } else if (untilRight && checks > 0) {
      if (state.done) {
        status.textContent = 'Right.';
        status.classList.add('good');
      } else if (state.picked === null) {
        status.textContent = 'Answer this one.';
        status.classList.add('bad');
      } else if (state.tried.has(state.picked)) {
        status.textContent = 'Not yet: pick another answer.';
        status.classList.add('bad');
      }
    }

    const section = el('section', { className: 'try-question' },
      el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`)),
      rich(renderQuestionHtml(question, code, ctx.language, ctx.images(question))),
      options,
      status,
    );
    if (untilRight && checks > 0) {
      section.classList.add(state.done ? 'right' : state.picked === null ? 'unanswered' : state.tried.has(state.picked) ? 'wrong' : '');
    }
    return section;
  }

  function renderPlay() {
    const n = quiz.questions.length;
    const extra: Node[] = [];
    if (choices.time !== 'none') {
      const clock = el('span', { className: `try-clock${choices.time === 'timed' ? ' countdown' : ''}`, textContent: clockText() });
      clock.setAttribute('aria-label', choices.time === 'timed' ? 'Time left' : 'Time taken');
      extra.push(clock);
    }
    const answered = states.filter(s => s.done || s.picked !== null || s.written.trim()).length;
    extra.push(el('span', { className: 'try-step fine' }, choices.layout === 'one' ? `${current + 1} of ${n}` : `${answered} of ${n} answered`));
    const settings = el('button', { type: 'button', className: 'small quiet', textContent: 'Choices' });
    settings.addEventListener('click', () => {
      clearInterval(timer);
      screen = 'tour';
      step = 0;
      render();
    });
    extra.push(settings);
    headBar('Try the quiz', extra);
    const code = renderer();

    if (choices.layout === 'one') {
      body.replaceChildren(questionBlock(current, code));
      const state = states[current]!;
      const last = current === n - 1;
      const back = el('button', { type: 'button', textContent: 'Back', disabled: current === 0 });
      back.addEventListener('click', () => {
        current--;
        renderPlay();
      });
      const next = el('button', { type: 'button', className: 'main', textContent: last ? 'See results' : 'Next', disabled: !state.done });
      next.addEventListener('click', () => {
        if (last) {
          finish();
        } else {
          current++;
          renderPlay();
          body.scrollTop = 0;
        }
      });
      foot.replaceChildren(back, next);
      return;
    }

    body.replaceChildren(...quiz.questions.map((_, index) => questionBlock(index, code)));
    if (choices.allWrong === 'until-right') {
      const check = el('button', { type: 'button', className: 'main', textContent: checks ? 'Check again' : 'Check answers' });
      check.addEventListener('click', checkAll);
      foot.replaceChildren(el('span', { className: 'fine' }, checks ? `${states.filter(s => s.done).length} of ${n} right` : 'Answer them all, then check.'), check);
    } else {
      const done = el('button', { type: 'button', className: 'main', textContent: 'See results' });
      done.addEventListener('click', finish);
      foot.replaceChildren(el('span', { className: 'fine' }, `${answered} of ${n} answered`), done);
    }
  }

  function renderResults() {
    // Written answers are graded by hand, so the score counts only the questions with options.
    const n = quiz.questions.filter(q => q.options.length).length;
    const written = quiz.questions.length - n;
    const right = states.filter((s, i) => isRight(quiz.questions[i]!, s.first)).length;
    headBar(timeUp ? 'Time’s up' : 'Results');
    const code = renderer();
    const summary = el('div', { className: 'try-score' },
      el('strong', {}, `${right} of ${n}`),
      el('span', {}, `right on the first try${choices.time !== 'none' ? ` · ${formatClock(elapsed())}` : ''}${checks > 1 ? ` · ${checks} checks` : ''}${written ? ` · ${written} written, graded by hand` : ''}`),
    );
    const review = el('ol', { className: 'try-review' });
    quiz.questions.forEach((question, index) => {
      const state = states[index]!;
      if (!question.options.length) {
        const item = el('li', { className: 'written' },
          el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`), el('span', { className: 'try-mark' }, 'Written answer')),
          rich(renderQuestionHtml(question, code, ctx.language, ctx.images(question))),
          el('p', { className: 'fine' }, 'Your answer:'),
          state.writtenHtml ? el('div', { className: 'try-written-answer' }, rich(state.writtenHtml)) : el('p', { className: 'try-written-answer' }, 'Not answered'),
          el('p', { className: 'fine' }, 'Model answer:'),
          el('div', { className: 'try-feedback good' }, rich(formatRichText(question.answer?.trim() || 'No model answer.', code, ctx.language))),
        );
        review.append(item);
        return;
      }
      const good = isRight(question, state.first);
      const correct = question.options.findIndex(o => o[1] === '*');
      const item = el('li', { className: good ? 'good' : 'bad' },
        el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`), el('span', { className: 'try-mark' }, good ? 'Right' : state.first === null ? 'Not answered' : 'Wrong')),
        rich(renderQuestionHtml(question, code, ctx.language, ctx.images(question))),
      );
      if (!good && state.first !== null) {
        item.append(el('p', { className: 'fine' }, 'Your answer:'), rich(formatRichText(question.options[state.first]![0], code, ctx.language)));
      }
      item.append(el('p', { className: 'fine' }, 'Right answer:'), rich(formatRichText(question.options[correct]?.[0] ?? '', code, ctx.language)));
      const feedback = question.options[correct]?.[2] ?? '';
      if (feedback.trim()) {
        item.append(el('div', { className: 'try-feedback good' }, rich(formatRichText(feedback, code, ctx.language))));
      }
      review.append(item);
    });
    body.replaceChildren(summary, review);
    const again = el('button', { type: 'button', className: 'main', textContent: 'Try again' });
    again.addEventListener('click', start);
    const change = el('button', { type: 'button', textContent: 'Change choices' });
    change.addEventListener('click', () => {
      screen = 'tour';
      step = 0;
      render();
    });
    const done = el('button', { type: 'button', textContent: 'Close' });
    done.addEventListener('click', close);
    foot.replaceChildren(change, done, again);
  }

  dialog.showModal();
  if (memory?.skipAsk) {
    start();
  } else {
    screen = memory ? 'remembered' : 'tour';
    render();
  }
}
