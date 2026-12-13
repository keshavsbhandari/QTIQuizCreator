// Step 1 as a document: the quiz settings read as a few lines of a config, like an editor shows
// code: a gutter of line numbers, quiet section labels, and each setting a slot colored by its kind
// (text, number, choice, tag, language). Text slots are edited in place; the others open a small menu. The form is still there,
// behind the Document/Form switch, and both edit the same draft.

import { LANGUAGES } from '@/lib/highlight';
import { bandCounts, CODE_KINDS, pickDifficulty, QUESTION_KINDS, QUIZ_LANGUAGES, setBand, type Difficulty, type ImageMode, type Level, type OpenLength, type PromptFields, type QuestionKind, type Source } from '@/lib/prompt';
import { el } from '@/lib/ui';

interface Choice<T extends string> {
  value: T;
  label: string;
  note?: string;
  /** A heading above the first choice of each group, in a long menu. */
  group?: string;
}

const SOURCES: Choice<Source>[] = [
  { value: 'files', label: 'the files I attach', note: 'Slides, notes or readings, attached in the chat' },
  { value: 'topic', label: 'a topic', note: 'The AI writes from what such a course covers' },
  { value: 'text', label: 'text I paste', note: 'Pasted into the chat after the prompt' },
];

const DIFFICULTIES: Choice<Difficulty>[] = [
  { value: 'recall', label: 'mostly recall', note: 'Facts and terms straight from the material' },
  { value: 'balanced', label: 'balanced', note: 'Some recall, mostly explaining and applying' },
  { value: 'challenging', label: 'challenging', note: 'Multi-step reasoning and edge cases' },
  { value: 'custom', label: 'custom', note: 'Say how many of each yourself' },
];

const OPEN_LENGTHS: Choice<OpenLength>[] = [
  { value: 'short', label: 'short answers', note: '2 to 5 sentences, with a model answer to grade by' },
  { value: 'essay', label: 'essays', note: 'A few paragraphs, with the points a full answer makes' },
];

/** The difficulty bands, in the order splitDifficulty counts them. */
const BANDS = ['recall', 'conceptual', 'challenging'] as const;


const LEVELS: Choice<Level>[] = [
  { value: 'intro', label: 'an intro', note: 'First-year' },
  { value: 'intermediate', label: 'an intermediate' },
  { value: 'advanced', label: 'an advanced' },
];

const KINDS: Choice<QuestionKind>[] = QUESTION_KINDS.map(k => ({ ...k }));

const IMAGE_CHOICES: Choice<ImageMode>[] = [
  { value: 'none', label: 'none', note: 'Text only; add an image to any question later' },
  { value: 'diagrams', label: 'diagrams where they help', note: 'Drawn by the chat in the same reply, on any chat' },
  { value: 'pictures', label: 'pictures or diagrams where they help', note: 'Pictures are made one by one afterwards in ChatGPT or Gemini' },
];

/** A picture kind needs images: adding one with images off turns them on. */
export function imagesForKind(kind: QuestionKind, images: ImageMode): ImageMode {
  if (images === 'none' && kind === 'label-diagram') {
    return 'diagrams';
  }
  if (images !== 'pictures' && kind === 'identify-picture') {
    return 'pictures';
  }
  return images;
}

const CODE_LANGUAGES: Choice<string>[] = LANGUAGES.filter(l => l.id !== 'auto').map(l => ({ value: l.id, label: l.label }));
const QUIZ_LANGUAGE_CHOICES: Choice<string>[] = QUIZ_LANGUAGES.map(l => ({ value: l, label: l }));

type TextField = 'title' | 'description' | 'topic' | 'focus' | 'numQuestions' | 'numOptions' | 'numOpen' | 'extra';

const TEXT_SLOTS: Record<TextField, { label: string; placeholder: string; multiline?: boolean; number?: [number, number] }> = {
  title: { label: 'Quiz title', placeholder: 'Unit 6: Recursion' },
  description: { label: 'Description for students', placeholder: 'A line for students: what the quiz covers' },
  topic: { label: 'Topic', placeholder: 'Recursion in Python: base cases and the call stack' },
  focus: { label: 'Focus on', placeholder: 'anything in particular (optional)' },
  numQuestions: { label: 'How many questions', placeholder: '10', number: [1, 100] },
  numOptions: { label: 'Options per question', placeholder: '4', number: [2, 10] },
  numOpen: { label: 'How many open-ended questions', placeholder: '2', number: [1, 100] },
  extra: { label: 'Extra instructions', placeholder: 'Anything else, e.g. use examples about file systems, or avoid chapter 3.2', multiline: true },
};

export interface ConfigDoc {
  /** Draws the document again from the draft (after a load, or a change made in the form). */
  render(): void;
}

/**
 * The document, drawn into root. `changed` runs after every edit: `structural` when the document's
 * shape may change (so the form and other views catch up).
 */
export function createConfigDoc(root: HTMLElement, draft: () => PromptFields, changed: () => void): ConfigDoc {
  let menu: HTMLElement | null = null;

  function closeMenu(focusBack = false) {
    if (!menu) {
      return;
    }
    const anchor = menu.dataset.anchor ? root.querySelector<HTMLElement>(`[data-slot="${menu.dataset.anchor}"]`) : null;
    menu.remove();
    menu = null;
    root.querySelectorAll('[aria-expanded="true"]').forEach(node => node.setAttribute('aria-expanded', 'false'));
    if (focusBack) {
      anchor?.focus();
    }
  }

  function openMenu<T extends string>(anchor: HTMLElement, choices: Choice<T>[], current: T | null, pick: (value: T) => void, label: string) {
    closeMenu();
    const list = el('div', { className: 'slot-menu' });
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', label);
    list.dataset.anchor = anchor.dataset.slot ?? '';
    let group = '';
    for (const choice of choices) {
      if (choice.group && choice.group !== group) {
        group = choice.group;
        const heading = el('div', { className: 'slot-group', textContent: group });
        heading.setAttribute('role', 'presentation');
        list.append(heading);
      }
      const option = el('button', { type: 'button', className: 'slot-option' }, el('span', {}, choice.label));
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(choice.value === current));
      if (choice.note) {
        option.append(el('small', {}, choice.note));
      }
      option.addEventListener('click', () => {
        closeMenu();
        pick(choice.value);
      });
      list.append(option);
    }
    list.addEventListener('keydown', event => {
      const options = [...list.querySelectorAll<HTMLButtonElement>('.slot-option')];
      const at = options.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        options[(at + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      } else if (event.key === 'Tab') {
        closeMenu();
      }
    });
    document.body.append(list);
    menu = list;
    anchor.setAttribute('aria-expanded', 'true');
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(300, innerWidth - 16);
    list.style.width = `${width}px`;
    list.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
    const below = innerHeight - rect.bottom;
    if (below < 220 && rect.top > below) {
      list.style.bottom = `${innerHeight - rect.top + 6}px`;
      list.style.maxHeight = `${Math.max(140, rect.top - 16)}px`;
    } else {
      list.style.top = `${rect.bottom + 6}px`;
      list.style.maxHeight = `${Math.max(140, below - 16)}px`;
    }
    (list.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.querySelector<HTMLElement>('.slot-option'))?.focus();
  }

  document.addEventListener('pointerdown', event => {
    if (menu && !menu.contains(event.target as Node) && !(event.target as HTMLElement).closest?.('[aria-haspopup]')) {
      closeMenu();
    }
  });
  addEventListener('resize', () => closeMenu());
  addEventListener('scroll', event => {
    if (menu && !menu.contains(event.target as Node)) {
      closeMenu();
    }
  }, true);

  // ---- slots ----

  function textSlot(field: TextField): HTMLElement {
    const spec = TEXT_SLOTS[field];
    const slot = el('span', { className: `slot text${spec.multiline ? ' multiline' : ''}${spec.number ? ' number' : ''}` });
    slot.contentEditable = 'plaintext-only';
    slot.spellcheck = !spec.number;
    slot.setAttribute('role', 'textbox');
    slot.setAttribute('aria-label', spec.label);
    if (spec.multiline) {
      slot.setAttribute('aria-multiline', 'true');
    }
    slot.dataset.slot = field;
    slot.dataset.placeholder = spec.placeholder;
    slot.textContent = draft()[field];
    if (spec.number) {
      slot.inputMode = 'numeric';
    }
    slot.addEventListener('input', () => {
      let text = slot.textContent ?? '';
      if (!spec.multiline && text.includes('\n')) {
        text = text.replace(/\n/g, ' ');
        slot.textContent = text;
      }
      // An emptied slot can keep a stray line break; empty it so its placeholder shows.
      if (!text.trim() && slot.childNodes.length) {
        slot.textContent = '';
        text = '';
      }
      draft()[field] = text;
      changed();
      if (field === 'numQuestions') {
        renderSplit();
      }
    });
    slot.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !spec.multiline) {
        event.preventDefault();
        focusNext(slot);
      } else if (spec.number && event.key.length === 1 && !/\d/.test(event.key) && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
      }
    });
    slot.addEventListener('blur', () => {
      if (spec.number) {
        const [min, max] = spec.number;
        const n = Number.parseInt(slot.textContent ?? '', 10);
        const value = Number.isFinite(n) ? String(Math.min(max, Math.max(min, n))) : spec.placeholder;
        if (value !== slot.textContent) {
          slot.textContent = value;
          draft()[field] = value;
          changed();
          renderSplit();
        }
      }
    });
    return slot;
  }

  function choiceSlot<T extends string>(field: string, label: string, choices: Choice<T>[], current: T, pick: (value: T) => void, kind = 'choice'): HTMLElement {
    const slot = el('button', { type: 'button', className: `slot ${kind}`, textContent: choices.find(c => c.value === current)?.label ?? current });
    slot.dataset.slot = field;
    slot.setAttribute('aria-haspopup', 'listbox');
    slot.setAttribute('aria-expanded', 'false');
    slot.setAttribute('aria-label', `${label}: ${slot.textContent}`);
    slot.addEventListener('click', () => {
      if (menu?.dataset.anchor === field) {
        closeMenu();
        return;
      }
      openMenu(slot, choices, current, value => {
        pick(value);
        changed();
        render();
        root.querySelector<HTMLElement>(`[data-slot="${field}"]`)?.focus();
      }, label);
    });
    return slot;
  }

  function focusNext(from: HTMLElement) {
    const slots = [...root.querySelectorAll<HTMLElement>('.slot')];
    slots[slots.indexOf(from) + 1]?.focus();
  }

  const comment = (text: string) => el('span', { className: 'md-comment' }, text);
  const line = (...parts: (Node | string)[]) => el('p', { className: 'md-line' }, ...parts);
  const heading = (text: string) => el('h4', { className: 'md-section' }, text);

  function renderSplit() {
    const counts = bandCounts(draft());
    const box = root.querySelector('[data-split]');
    if (box) {
      box.textContent = counts.map((n, i) => `${n} ${BANDS[i]}`).join(' · ');
    }
    // A custom mix: its counts follow a new question count, except the one being typed in.
    root.querySelectorAll<HTMLElement>('[data-band]').forEach(slot => {
      if (slot !== document.activeElement) {
        slot.textContent = String(counts[Number(slot.dataset.band)]);
      }
    });
  }

  /** One band of a custom mix, typed in place: the question count becomes their sum. */
  function bandSlot(band: number): HTMLElement {
    const name = BANDS[band]!;
    const slot = el('span', { className: 'slot text number' });
    slot.contentEditable = 'plaintext-only';
    slot.spellcheck = false;
    slot.inputMode = 'numeric';
    slot.setAttribute('role', 'textbox');
    slot.setAttribute('aria-label', `How many ${name} questions`);
    slot.dataset.slot = `band-${name}`;
    slot.dataset.band = String(band);
    slot.dataset.placeholder = '0';
    slot.textContent = String(bandCounts(draft())[band]);
    slot.addEventListener('input', () => {
      const d = draft();
      setBand(d, band, Number.parseInt(slot.textContent ?? '', 10));
      const count = root.querySelector<HTMLElement>('[data-slot="numQuestions"]');
      if (count && count.textContent !== d.numQuestions) {
        count.textContent = d.numQuestions;
      }
      changed();
      renderSplit();
    });
    slot.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        focusNext(slot);
      } else if (event.key.length === 1 && !/\d/.test(event.key) && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
      }
    });
    slot.addEventListener('blur', () => renderSplit());
    return slot;
  }

  function render() {
    closeMenu();
    const d = draft();
    const hasCode = d.kinds.some(kind => CODE_KINDS.includes(kind));
    const hasOpen = d.kinds.includes('open');

    const kinds = el('ul', { className: 'md-list' });
    for (const kind of d.kinds) {
      const choice = KINDS.find(k => k.value === kind)!;
      const remove = el('button', { type: 'button', className: 'slot-x', textContent: '×', disabled: d.kinds.length === 1 });
      remove.setAttribute('aria-label', `Remove ${choice.label}`);
      remove.title = d.kinds.length === 1 ? 'A quiz needs at least one kind' : 'Remove';
      remove.addEventListener('click', () => {
        d.kinds = d.kinds.filter(k => k !== kind);
        changed();
        render();
        root.querySelector<HTMLElement>('[data-slot="add-kind"]')?.focus();
      });
      const token = el('span', { className: 'slot kind' }, choice.label, remove);
      token.dataset.slot = `kind-${kind}`;
      kinds.append(el('li', {}, token));
    }
    const missing = KINDS.filter(k => !d.kinds.includes(k.value));
    if (missing.length) {
      const add = el('button', { type: 'button', className: 'slot add', textContent: '+ add a kind' });
      add.dataset.slot = 'add-kind';
      add.setAttribute('aria-haspopup', 'listbox');
      add.setAttribute('aria-expanded', 'false');
      add.addEventListener('click', () => {
        if (menu?.dataset.anchor === 'add-kind') {
          closeMenu();
          return;
        }
        openMenu(add, missing, null, value => {
          d.kinds = [...d.kinds, value];
          d.images = imagesForKind(value, d.images);
          changed();
          render();
          root.querySelector<HTMLElement>('[data-slot="add-kind"]')?.focus();
        }, 'Add a kind of question');
      });
      kinds.append(el('li', {}, add));
    }

    const source = [
      line('Based on ', choiceSlot('source', 'What the quiz is on', SOURCES, d.source, v => (d.source = v)), d.source === 'topic' ? ': ' : '.', ...(d.source === 'topic' ? [textSlot('topic')] : [])),
      line('Focus on ', textSlot('focus')),
    ];

    const doc = el('div', { className: 'doc' },
      el('h3', { className: 'md-line md-title' }, textSlot('title')),
      el('p', { className: 'md-line md-quote' }, textSlot('description')),
      heading('Source'),
      ...source,
      heading('Questions'),
      hasOpen
        ? line(textSlot('numQuestions'), ' questions: ', textSlot('numOpen'), ' open-ended, the rest with ', textSlot('numOptions'), ' options each, one correct.')
        : line(textSlot('numQuestions'), ' questions with ', textSlot('numOptions'), ' options each, one correct.'),
      d.difficulty === 'custom'
        ? line(choiceSlot('difficulty', 'Difficulty', DIFFICULTIES, d.difficulty, v => pickDifficulty(d, v)), ' difficulty: ', bandSlot(0), ' recall · ', bandSlot(1), ' conceptual · ', bandSlot(2), ' challenging.')
        : line(choiceSlot('difficulty', 'Difficulty', DIFFICULTIES, d.difficulty, v => pickDifficulty(d, v)), ' difficulty ', comment('')),
      line('For ', choiceSlot('level', 'Course level', LEVELS, d.level, v => (d.level = v)), ' course.'),
      line('Images: ', choiceSlot('images', 'Images', IMAGE_CHOICES, d.images, v => (d.images = v)), '.'),
      heading('Kinds of questions'),
      el('div', { className: 'md-line' }, kinds),
      ...(hasOpen ? [line('Open-ended as ', choiceSlot('openLength', 'Open-ended answers', OPEN_LENGTHS, d.openLength, v => (d.openLength = v)), '.')] : []),
      ...(hasCode ? [line('Code in ', choiceSlot('codeLanguage', 'Code language', CODE_LANGUAGES, d.codeLanguage, v => (d.codeLanguage = v), 'lang'), '.')] : []),
      line('Written in ', choiceSlot('quizLanguage', 'Quiz language', QUIZ_LANGUAGE_CHOICES, d.quizLanguage, v => (d.quizLanguage = v), 'lang'), '.'),
      heading('Extra'),
      line(textSlot('extra')),
    );
    doc.querySelector('.md-comment')?.setAttribute('data-split', '');
    const legend = el('span', { className: 'doc-legend', 'aria-hidden': 'true' } as Record<string, unknown>,
      ...[['text', 'text'], ['number', 'number'], ['choice', 'choice'], ['kind', 'tag'], ['lang', 'language']].map(([kind, name]) => el('span', { className: `key ${kind}` }, name!)));
    root.replaceChildren(
      el('div', { className: 'doc-bar' }, el('span', { className: 'doc-file' }, 'config.md'), legend),
      doc,
      el('p', { className: 'doc-hint fine' }, 'Click a colored part to change it. Enter moves to the next one.'),
    );
    renderSplit();
  }

  render();
  return { render };
}
