// The question plan: the quiz question by question, each with its kind, how hard it is, how it is
// answered (options, a short answer or an essay) and, if the teacher likes, what it should test. It
// opens filled in from the settings, so it is edited rather than written; while it is on, it is what
// the prompt asks for (see planSection in lib/prompt).

import { BANDS, MAX_PLAN, PLAN_KINDS, planFromSettings, planShape, type Band, type Format, type PlanRow, type PromptFields, type QuestionKind } from '@/lib/prompt';
import { el } from '@/lib/ui';
import { closeMenu, menuOpenFor, openMenu, type Choice } from './slot-menu';

const BAND_CHOICES: Choice<Band>[] = [
  { value: 'recall', label: 'Recall', note: 'Facts and terms straight from the material' },
  { value: 'conceptual', label: 'Conceptual', note: 'Explain, compare, apply' },
  { value: 'challenging', label: 'Challenging', note: 'Multi-step reasoning, edge cases, misconceptions' },
];

const KIND_CHOICES: Choice<QuestionKind>[] = PLAN_KINDS.map(kind => ({ ...kind }));

/** How a question is answered, worded to read on in the row's sentence: "…, with 4 options." */
const formatChoices = (options: string): Choice<Format>[] => [
  { value: 'options', label: `with ${Number.parseInt(options, 10) || 4} options`, note: 'Multiple choice, one correct' },
  { value: 'short', label: 'as a short answer', note: '2 to 5 sentences, graded by hand' },
  { value: 'essay', label: 'as an essay', note: '3 to 5 paragraphs, graded by hand' },
];

/** What the plan adds up to, in a line: "12 questions · 3 recall · 6 conceptual · 3 challenging · 2 open-ended". */
export function planSummary(plan: readonly PlanRow[]): string {
  const { questions, bands, open } = planShape(plan);
  return [
    `${questions} question${questions === 1 ? '' : 's'}`,
    ...bands.map((n, i) => `${n} ${BANDS[i]}`),
    ...(open ? [`${open} open-ended`] : []),
  ].join(' · ');
}

/** Turns the plan on, starting it from the settings when there is none yet. */
export function startPlan(fields: PromptFields) {
  if (!fields.plan.length) {
    fields.plan = planFromSettings(fields);
  }
  fields.planOn = true;
}

/**
 * Opens the plan in a dialog. Every change goes into fields.plan straight away and calls `changed`;
 * `closed` runs when the dialog is shut.
 */
export function openPlanEditor(fields: PromptFields, changed: () => void, closed: () => void) {
  const dialog = el('dialog', { className: 'try plan-dialog' });
  dialog.setAttribute('aria-labelledby', 'planTitle');
  const summary = el('span', { className: 'fine' });
  // The difficulty mix as one bar, recall to challenging, under the title.
  const bar = el('div', { className: 'plan-bar' });
  bar.setAttribute('aria-hidden', 'true');
  const list = el('ol', { className: 'plan-rows' });
  const add = el('button', { type: 'button', className: 'small plan-add', textContent: '+ Add a question' });
  const refill = el('button', { type: 'button', className: 'small', textContent: 'Fill again from the settings' });
  refill.title = 'Start over from the question count, difficulty and kinds in the settings';
  const done = el('button', { type: 'button', className: 'main', textContent: 'Done' });
  const shut = el('button', { type: 'button', className: 'small plan-close', textContent: '×' });
  shut.setAttribute('aria-label', 'Close the plan');

  dialog.append(
    el('div', { className: 'try-head' },
      el('div', { className: 'try-title' }, el('strong', { id: 'planTitle', textContent: 'Question plan' }), summary, bar),
      shut),
    el('div', { className: 'plan-body' },
      el('p', { className: 'fine plan-hint', textContent: 'One line per question, in order. Click a colored word to change it; the dots are for what it should test, if you like.' }),
      list,
      add),
    el('div', { className: 'try-foot' }, el('span', { className: 'fine', textContent: 'Kept as you go.' }), refill, done),
  );

  const formats = formatChoices(fields.numOptions);

  function drawSummary() {
    summary.textContent = planSummary(fields.plan);
    const { bands } = planShape(fields.plan);
    bar.replaceChildren(...BANDS.map((band, i) => {
      const part = el('span', { className: `plan-bar-part ${band}` });
      part.style.flexGrow = String(bands[i]);
      part.hidden = !bands[i];
      return part;
    }));
  }

  function update() {
    drawSummary();
    add.disabled = fields.plan.length >= MAX_PLAN;
    changed();
  }

  /**
   * A colored word in a row's sentence that opens its choices, as in the config.md document.
   * `set` changes the row; the rows are then drawn again with the focus back on it.
   */
  function pick<T extends string>(n: number, part: string, label: string, choices: Choice<T>[], current: T, tone: string, set: (value: T) => void): HTMLElement {
    const key = `plan-${n}-${part}`;
    const shown = choices.find(choice => choice.value === current)?.label ?? current;
    const slot = el('button', { type: 'button', className: `slot ${tone}`, textContent: shown });
    slot.dataset.part = part;
    slot.setAttribute('aria-haspopup', 'listbox');
    slot.setAttribute('aria-expanded', 'false');
    slot.setAttribute('aria-label', `Question ${n}: ${label.toLowerCase()}, ${shown}`);
    slot.addEventListener('click', () => {
      if (menuOpenFor(key)) {
        closeMenu();
        return;
      }
      openMenu(slot, choices, current, value => {
        set(value);
        render({ row: n - 1, part });
        update();
      }, `Question ${n}: ${label.toLowerCase()}`, key);
    });
    return slot;
  }

  /** Draws the rows again (after a move, an add or a removal), then puts the focus back where it was. */
  function render(focus?: { row: number; part: string }) {
    const plan = fields.plan;
    list.replaceChildren(...plan.map((row, i) => {
      const n = i + 1;
      const kind = pick(n, 'kind', 'Kind', KIND_CHOICES, row.kind, 'choice', value => (row.kind = value));
      const band = pick(n, 'band', 'Difficulty', BAND_CHOICES, row.band, `band ${row.band}`, value => (row.band = value));
      const format = pick(n, 'format', 'Answered', formats, row.format, row.format === 'options' ? 'lang' : 'lang written', value => (row.format = value));
      const note = el('span', { className: 'slot text plan-note' });
      note.contentEditable = 'plaintext-only';
      note.setAttribute('role', 'textbox');
      note.setAttribute('aria-label', `Question ${n}: what it should test`);
      note.dataset.part = 'note';
      note.dataset.placeholder = '· · ·';
      note.textContent = row.note;
      note.addEventListener('input', () => {
        let text = note.textContent ?? '';
        if (text.includes('\n')) {
          text = text.replace(/\n/g, ' ');
          note.textContent = text;
        }
        if (!text.trim() && note.childNodes.length) {
          note.textContent = '';
          text = '';
        }
        row.note = text.slice(0, 300);
        update();
      });
      note.addEventListener('keydown', event => {
        // Enter goes on to the next question's note, as a list of lines would.
        if (event.key === 'Enter') {
          event.preventDefault();
          list.children[i + 1]?.querySelector<HTMLElement>('[data-part="note"]')?.focus();
        }
      });
      const more = el('button', { type: 'button', className: 'small plan-more', textContent: '⋯' });
      more.dataset.part = 'more';
      more.setAttribute('aria-haspopup', 'listbox');
      more.setAttribute('aria-expanded', 'false');
      more.setAttribute('aria-label', `Question ${n}: move, copy or remove`);
      more.title = 'Move, copy or remove';
      more.addEventListener('click', () => {
        const key = `plan-${n}-more`;
        if (menuOpenFor(key)) {
          closeMenu();
          return;
        }
        const actions: Choice<'up' | 'down' | 'copy' | 'remove'>[] = [
          ...(i > 0 ? [{ value: 'up' as const, label: 'Move up' }] : []),
          ...(i < plan.length - 1 ? [{ value: 'down' as const, label: 'Move down' }] : []),
          ...(plan.length < MAX_PLAN ? [{ value: 'copy' as const, label: 'Copy below', note: 'The same kind, difficulty and format' }] : []),
          ...(plan.length > 1 ? [{ value: 'remove' as const, label: 'Remove' }] : []),
        ];
        openMenu(more, actions, null, action => {
          let to = i;
          if (action === 'up') {
            [plan[i - 1], plan[i]] = [plan[i]!, plan[i - 1]!];
            to = i - 1;
          } else if (action === 'down') {
            [plan[i + 1], plan[i]] = [plan[i]!, plan[i + 1]!];
            to = i + 1;
          } else if (action === 'copy') {
            plan.splice(i + 1, 0, { ...row, note: '' });
            to = i + 1;
          } else {
            plan.splice(i, 1);
            to = Math.min(i, plan.length - 1);
          }
          render({ row: to, part: action === 'copy' ? 'note' : 'more' });
          update();
        }, `Question ${n}`, key);
      });
      const item = el('li', { className: `plan-row ${row.band}` },
        el('span', { className: 'plan-num', textContent: String(n) }),
        el('p', { className: 'plan-line' }, band, ' question: ', kind, ', ', format, '. Tests ', note, '.'),
        more);
      return item;
    }));
    if (focus) {
      list.children[focus.row]?.querySelector<HTMLElement>(`[data-part="${focus.part}"]:not(:disabled)`)?.focus();
    }
  }

  add.addEventListener('click', () => {
    const last = fields.plan.at(-1);
    fields.plan.push(last ? { ...last, note: '' } : { kind: 'concepts', band: 'conceptual', format: 'options', note: '' });
    render({ row: fields.plan.length - 1, part: 'note' });
    update();
    list.lastElementChild?.scrollIntoView({ block: 'nearest' });
  });
  refill.addEventListener('click', () => {
    if (confirm('Replace the plan with one made from the settings? Its notes will be lost.')) {
      fields.plan = planFromSettings(fields);
      render();
      update();
    }
  });
  done.addEventListener('click', () => dialog.close());
  shut.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    closeMenu();
    dialog.remove();
    closed();
  });

  render();
  drawSummary();
  add.disabled = fields.plan.length >= MAX_PLAN;
  document.body.append(dialog);
  dialog.showModal();
  list.querySelector<HTMLElement>('.slot')?.focus();
}
