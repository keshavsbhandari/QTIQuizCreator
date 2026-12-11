import './style.css';
import { createCodeRenderer, renderCodeBlock } from '@/lib/code-html';
import { LANGUAGES } from '@/lib/highlight';
import { addImage, listImages, removeImage, updateImage } from '@/lib/images';
import { buildPrompt, buildRedoPrompt, chatLink, CHAT_SITES, CODE_KINDS, PRESET_FIELDS, QUIZ_LANGUAGES, splitDifficulty, type ChatSite, type PromptFields, type QuestionKind } from '@/lib/prompt';
import { unattachedImages } from '@/lib/qti';
import { mergeRedo } from '@/lib/redo';
import { $, applyPageTheme, downloadQuizZip, el, exportSummary, fillSelect, PAGE_THEME_KEY, pageTheme, questionCard, renderStatusBox, setupCodeThemeSelect, toast } from '@/lib/ui';
import { EXAMPLES, exampleFor, exampleKey, exampleName } from '@/lib/examples';
import { PANEL_KEY, REDO_KEY, type ChatAnswer, type InsertPromptMessage, type PanelQuiz, type PendingRedo, type PingMessage } from '@/lib/chat-quiz';
import { openTry } from './try';
import { createConfigDoc, type ConfigDoc } from './configdoc';
import { startTour, TOURED_KEY } from './tour';
import { loadDraft, loadPresets, loadSettings, onDraftChanged, onSettingsChanged, saveDraft, savePresets, saveSettings, type Draft, type Preset, type Settings } from '@/lib/storage';
import { parseQuizJSON, questionKey, quizToJson, validateQuiz } from '@/lib/quiz';
import type { OptionTuple, Quiz, QuizImage, QuizQuestion, RenderCode } from '@/lib/types';

// ---- page appearance: light by default, or dark ----

applyPageTheme();

function renderThemeToggle() {
  const next = pageTheme() === 'dark' ? 'light' : 'dark';
  const label = `Switch to ${next} theme`;
  const button = $('themeToggle');
  button.setAttribute('aria-label', label);
  button.title = label;
}

// ---- state ----

let settings: Settings;
let draft: Draft;
let images: QuizImage[] = [];
let quiz: Quiz | null = null;
let problems: string[] = [];
const objectUrls = new Map<string, string>();

const TEXT_FIELDS = ['title', 'description', 'topic', 'focus', 'numQuestions', 'numOptions', 'extra'] as const;
const RADIO_FIELDS = ['source', 'difficulty', 'level'] as const;
let presets: Preset[] = [];

function renderer(): RenderCode {
  return createCodeRenderer({ themeId: settings.codeTheme, lineNumbers: settings.lineNumbers, fontSize: settings.fontSize });
}

let draftTimer: number | undefined;
function persistDraft() {
  clearTimeout(draftTimer);
  draftTimer = window.setTimeout(flushDraft, 250);
}

/** Saves a pending draft change now, so closing or reloading the tab keeps it. */
function flushDraft() {
  if (draftTimer !== undefined) {
    clearTimeout(draftTimer);
    draftTimer = undefined;
    void saveDraft(draft);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushDraft();
  }
});
window.addEventListener('pagehide', flushDraft);

function persistSettings() {
  void saveSettings(settings);
}

function imageUrl(image: QuizImage): string {
  let url = objectUrls.get(image.id);
  if (!url) {
    url = URL.createObjectURL(image.data);
    objectUrls.set(image.id, url);
  }
  return url;
}

function forgetImageUrl(id: string) {
  const url = objectUrls.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrls.delete(id);
  }
}

// ---- views ----

/**
 * In a narrow window (the side panel), the Quiz view is split in two: Write holds step 1, Quiz the rest.
 * A wide window shows it all under Quiz.
 */
const narrow = window.matchMedia('(max-width: 700px)');
let currentView = 'quiz';

function showView(view: string) {
  if (view === 'write' && !narrow.matches) {
    view = 'quiz';
  }
  currentView = view;
  for (const tab of document.querySelectorAll<HTMLButtonElement>('.view-tab')) {
    if (tab.dataset.view === view) {
      tab.setAttribute('aria-current', 'page');
    } else {
      tab.removeAttribute('aria-current');
    }
  }
  const section = view === 'write' ? 'quiz' : view;
  for (const element of document.querySelectorAll<HTMLElement>('main > .view')) {
    element.hidden = element.id !== `view-${section}`;
  }
  document.body.dataset.part = view === 'write' ? 'write' : 'quiz';
  if (view === 'snippet') {
    renderSnippet();
  }
}

// ---- step 1: prompt ----

/** The prompt that goes to the chat: the teacher's own edit of it, or the one built from the settings. */
function currentPrompt(): string {
  return draft.promptEdit.trim() ? draft.promptEdit : buildPrompt(draft);
}

function renderPrompt() {
  const box = $('promptText');
  // Not while it is being typed in: that would move the caret.
  if (document.activeElement !== box) {
    box.textContent = currentPrompt();
  }
  $('promptEdited').hidden = !draft.promptEdit.trim();
  $('topicField').hidden = draft.source !== 'topic';
  $('codeLanguageField').hidden = !draft.kinds.some(kind => CODE_KINDS.includes(kind));
  const n = Math.min(100, Math.max(1, Number.parseInt(draft.numQuestions, 10) || 10));
  const [recall, conceptual, challenging] = splitDifficulty(n, draft.difficulty);
  $('difficultySplit').textContent = `${recall} recall · ${conceptual} conceptual · ${challenging} challenging`;
  renderChatHint();
}

let configDoc: ConfigDoc | null = null;
const WRITE_MODE_KEY = 'qtiq:write-view';

/** Document or form: two ways to edit the same settings. */
function setWriteMode(mode: string) {
  const doc = mode !== 'form';
  localStorage.setItem(WRITE_MODE_KEY, doc ? 'doc' : 'form');
  $('docView').hidden = !doc;
  $('formView').hidden = doc;
  for (const button of document.querySelectorAll<HTMLButtonElement>('.write-mode button')) {
    button.setAttribute('aria-pressed', String((button.dataset.mode === 'doc') === doc));
  }
  if (doc) {
    configDoc?.render();
  }
}

/** Puts the draft's step 1 values into the form and the document. */
function fillPromptForm() {
  if (!$('docView').contains(document.activeElement)) {
    configDoc?.render();
  }
  fillForm();
}

function fillForm() {
  for (const field of TEXT_FIELDS) {
    $<HTMLInputElement | HTMLTextAreaElement>(field).value = draft[field];
  }
  for (const name of RADIO_FIELDS) {
    for (const radio of document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)) {
      radio.checked = radio.value === draft[name];
    }
  }
  for (const box of document.querySelectorAll<HTMLInputElement>('input[name="kind"]')) {
    box.checked = draft.kinds.includes(box.value as QuestionKind);
  }
  $<HTMLSelectElement>('codeLanguage').value = draft.codeLanguage;
  $<HTMLSelectElement>('quizLanguage').value = draft.quizLanguage;
}

function promptChanged() {
  persistDraft();
  renderPrompt();
}

// ---- presets: saved step 1 choices ----

function renderPresets(selected = '') {
  const select = $<HTMLSelectElement>('preset');
  const examples = el('optgroup');
  examples.label = 'Examples: 10 questions on a topic';
  examples.append(...EXAMPLES.map((example, i) => el('option', { value: exampleKey(i), textContent: exampleName(example) })));
  const saved = el('optgroup');
  saved.label = 'Your saved settings';
  saved.append(...presets.map(p => el('option', { value: p.name, textContent: p.name })));
  select.replaceChildren(
    el('option', { value: '', textContent: presets.length ? 'Saved settings and examples…' : 'Examples, or your saved settings…' }),
    ...(presets.length ? [saved] : []),
    examples,
  );
  select.value = selected;
  $('deletePreset').hidden = !selected || !!exampleFor(selected);
}

function applyPreset(name: string) {
  const example = exampleFor(name);
  if (example) {
    // An example fills in everything, title and topic too; the quiz and code languages stay as they are.
    Object.assign(draft, structuredClone(example.values));
    draft.promptEdit = '';
    fillPromptForm();
    promptChanged();
    $('deletePreset').hidden = true;
    toast(`Loaded the ${example.department} example. Change anything, then send it.`);
    return;
  }
  const preset = presets.find(p => p.name === name);
  if (!preset) {
    return;
  }
  Object.assign(draft, structuredClone(preset.values));
  draft.promptEdit = '';
  fillPromptForm();
  promptChanged();
  $('deletePreset').hidden = false;
  toast(`Loaded “${name}”.`);
}

async function savePresetAs(name: string) {
  const values = Object.fromEntries(PRESET_FIELDS.map(key => [key, structuredClone(draft[key])])) as Preset['values'];
  presets = [...presets.filter(p => p.name !== name), { name, values }].sort((a, b) => a.name.localeCompare(b.name));
  await savePresets(presets);
  renderPresets(name);
  toast(`Saved “${name}”.`);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function openChat(site: ChatSite) {
  const prompt = currentPrompt();
  const copied = await copyText(prompt);
  const { url, prefilled } = chatLink(site, prompt);
  window.open(url, '_blank', 'noopener');
  const name = CHAT_SITES[site].label;
  if (!prefilled) {
    toast(copied ? `The prompt is long, so paste it into ${name} (it is copied).` : `Copy the prompt and paste it into ${name}.`);
  } else if (site === 'chatgpt') {
    toast('ChatGPT sends the prompt right away. Attach your material when it asks.');
  } else {
    toast(`Attach your material in ${name} and send.`);
  }
}

// ---- the chat in this window ----

/** The ChatGPT, Claude or Gemini tab in front, next to the side panel, if there is one. */
let chatTab: { id: number; site: string } | null = null;

async function findChatTab() {
  let found: typeof chatTab = null;
  try {
    // The active tab of this window; its content script answers only on the chat sites.
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id !== undefined) {
      const answer = (await chrome.tabs.sendMessage(tab.id, { type: 'qtiq:ping' } satisfies PingMessage)) as ChatAnswer | undefined;
      found = answer?.site ? { id: tab.id, site: answer.site } : null;
    }
  } catch {
    // Not a chat, or a chat page opened before the extension was last loaded.
  }
  chatTab = found;
  // With a chat in front, one button for it; otherwise, a button to open each chat.
  const button = $('sendToChat');
  button.hidden = !chatTab;
  button.textContent = chatTab ? `Add to ${chatTab.site}` : '';
  $('openChats').hidden = !!chatTab;
  renderChatHint();
  renderRedo();
}

function renderChatHint() {
  const material = draft.source === 'topic' ? '' : `Attach${draft.source === 'text' ? ' or paste' : ''} your material, then send. `;
  $('chatHint').textContent = chatTab
    ? `The prompt goes into the message box of the ${chatTab.site} tab; nothing is sent until you send it. ${material}When the quiz arrives, it opens here.`
    : `${material || 'The AI writes the quiz straight away. '}The prompt is also copied, in case the site opens with an empty message box. When the reply arrives, click View questions on its code block, or paste it into step 2.`;
}

/** Puts text in the message box of the chat in front; false if that did not work. */
async function insertInChat(text: string): Promise<boolean> {
  if (!chatTab) {
    return false;
  }
  try {
    const answer = (await chrome.tabs.sendMessage(chatTab.id, { type: 'qtiq:insert-prompt', text } satisfies InsertPromptMessage)) as ChatAnswer;
    return !!answer?.ok;
  } catch {
    return false;
  }
}

async function sendToChat() {
  const target = chatTab;
  if (!target) {
    return;
  }
  const text = currentPrompt();
  if (await insertInChat(text)) {
    toast(`The prompt is in ${target.site}. ${draft.source === 'topic' ? 'Send it' : 'Attach your material and send'}; the quiz will open here.`);
    showView('quiz');
    window.scrollTo(0, 0);
  } else {
    const copied = await copyText(text);
    toast(copied ? `Could not reach the ${target.site} message box. The prompt is copied: paste it there.` : `Could not reach the ${target.site} message box. Copy the prompt from “See and edit the prompt”.`);
  }
}

// ---- step 2: validation and preview ----

function renderStatus() {
  renderStatusBox($('status'), !!draft.json.trim(), quiz, problems);
}

function imageCard(image: QuizImage): HTMLElement {
  const alt = el('input', { type: 'text', value: image.alt, placeholder: 'Describe the image' });
  alt.setAttribute('aria-label', `Description of ${image.name}`);
  alt.addEventListener('change', async () => {
    image.alt = alt.value.trim();
    await updateImage(image);
  });
  const remove = el('button', { type: 'button', className: 'small quiet', textContent: 'Remove' });
  remove.addEventListener('click', async () => {
    await removeImage(image.id);
    forgetImageUrl(image.id);
    images = images.filter(i => i.id !== image.id);
    renderPreview();
  });
  return el('div', { className: 'image' },
    el('img', { src: imageUrl(image), alt: '' }),
    alt,
    el('div', { className: 'image-actions' }, el('span', { title: image.name }, image.name), remove),
  );
}

let pendingImageKey: string | null = null;

// ---- glass that catches the light: interactive glass brightens where the pointer is ----

const LIT = '.strip, button.main, .icon-button, .views, .segmented';

function setupGlassLight() {
  let frame = 0;
  let last: PointerEvent | null = null;
  document.addEventListener('pointermove', event => {
    last = event;
    if (frame) {
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      const target = last && (last.target as Element | null)?.closest<HTMLElement>(LIT);
      if (target && last) {
        const box = target.getBoundingClientRect();
        target.style.setProperty('--mx', `${last.clientX - box.left}px`);
        target.style.setProperty('--my', `${last.clientY - box.top}px`);
      }
    });
  }, { passive: true });
}

// ---- the deck: Build and Preview ----
// Wide, the cards lie side by side like a deck, each one over the edge of the one before it. One is
// open; the others are just their strips. A quiz brings Preview on top. A strip is dragged to
// reorder the deck. Narrower, the cards stack one under the other and fold in place.

type Card = 'build' | 'preview';
const DECK_KEY = 'qtiq:deck-order';
const wide = window.matchMedia('(min-width: 981px)');
const panels = (): Record<Card, HTMLElement> => ({ build: $('panelBuild'), preview: $('panelPreview') });
const strips = (): Record<Card, HTMLElement> => ({ build: $('foldBuild'), preview: $('foldPreview') });

let order: Card[] = loadOrder();
/** The open card in the deck. */
let active: Card = 'build';
/** Stacked (narrow): folded by the person. With no quiz, Preview is always folded. */
let previewFoldedByUser = false;
let buildFoldedByUser = false;
let hadQuiz = false;

function loadOrder(): Card[] {
  const saved = localStorage.getItem(DECK_KEY);
  return saved === 'preview,build' ? ['preview', 'build'] : ['build', 'preview'];
}

function renderFolds() {
  if (quiz && !hadQuiz) {
    // A new quiz: Preview comes on top.
    active = 'preview';
    previewFoldedByUser = false;
  }
  if (!quiz) {
    active = 'build';
  }
  hadQuiz = !!quiz;
  const deck = wide.matches;
  const folded: Record<Card, boolean> = deck
    ? { build: active !== 'build', preview: active !== 'preview' }
    : { preview: !quiz || previewFoldedByUser, build: buildFoldedByUser && !(!quiz || previewFoldedByUser) };
  const n = quiz?.questions.length ?? 0;
  for (const card of ['build', 'preview'] as const) {
    const panel = panels()[card];
    const strip = strips()[card];
    panel.classList.toggle('folded', folded[card]);
    strip.setAttribute('aria-expanded', String(!folded[card]));
    // Without a quiz there is nothing to show, and Build has to stay open.
    strip.setAttribute('aria-disabled', String(!quiz));
    // In the deck, each card lies over the one before it.
    // In the deck, the second card lies over the first, from the right. Open, it covers most of
    // the first, whose strip and edge still show; shut, it slides away right to its strip.
    const place = order.indexOf(card);
    panel.classList.toggle('deck-back', deck && place === 0);
    panel.classList.toggle('deck-front', deck && place === 1);
    // What is covered or slid away cannot be used; a click on what shows of it brings it forward.
    panels()[card].querySelector<HTMLElement>('.panel-body')!.inert = deck && folded[card];
  }
  $('view-quiz').classList.toggle('front-out', deck && active === order[0]);
  $('view-quiz').classList.toggle('preview-folded', folded.preview);
  $('previewNote').textContent = quiz ? `${n} question${n === 1 ? '' : 's'}` : 'Paste a quiz to see it';
  const move = deck && quiz ? '. Drag to reorder' : '';
  $('foldPreview').title = !quiz ? 'Paste a quiz in step 2 to see the preview' : folded.preview ? `Show the preview${move}` : `Fold the preview${move}`;
  $('foldBuild').title = !quiz ? '' : folded.build ? `Show the quiz settings${move}` : `Fold the quiz settings${move}`;
}

function toggleFold(which: Card) {
  if (!quiz) {
    return;
  }
  if (wide.matches) {
    // A click on a strip puts that card on top; on the open card's own strip, the other one.
    active = active === which ? (which === 'build' ? 'preview' : 'build') : which;
    renderFolds();
    return;
  }
  const buildFolded = $('panelBuild').classList.contains('folded');
  const previewFolded = $('panelPreview').classList.contains('folded');
  if (which === 'build') {
    buildFoldedByUser = !buildFolded;
    if (buildFoldedByUser) {
      previewFoldedByUser = false;
    }
  } else {
    previewFoldedByUser = !previewFolded;
    if (previewFoldedByUser) {
      buildFoldedByUser = false;
    }
  }
  renderFolds();
}

/** Drag a strip sideways to move its card in the deck; a click without a drag still folds. */
function setupDeckDrag() {
  for (const card of ['build', 'preview'] as const) {
    const strip = strips()[card];
    const panel = panels()[card];
    let start: { x: number; id: number } | null = null;
    let dragged = false;

    strip.addEventListener('pointerdown', event => {
      if (!wide.matches || !quiz || event.button !== 0) {
        return;
      }
      start = { x: event.clientX, id: event.pointerId };
      dragged = false;
      strip.setPointerCapture(event.pointerId);
    });
    strip.addEventListener('pointermove', event => {
      if (!start || event.pointerId !== start.id) {
        return;
      }
      const dx = event.clientX - start.x;
      if (!dragged && Math.abs(dx) < 6) {
        return;
      }
      dragged = true;
      panel.classList.add('dragging');
      panel.style.translate = `${dx}px 0`;
    });
    const end = (event: PointerEvent) => {
      if (!start) {
        return;
      }
      if (dragged) {
        panel.classList.remove('dragging');
        panel.style.translate = '';
        // Two cards: pulled far enough the other way, a card swaps places with the other one.
        const place = order.indexOf(card);
        const dx = event.clientX - start.x;
        const others = (place === 0 && dx > 120) || (place === 1 && dx < -120) ? [...order].reverse() : order;
        if (others.join() !== order.join()) {
          order = others;
          localStorage.setItem(DECK_KEY, order.join());
          renderFolds();
          toast(order[0] === 'preview' ? 'Preview is now first in the deck.' : 'Build is now first in the deck.');
        }
      }
      start = null;
    };
    strip.addEventListener('pointerup', end);
    strip.addEventListener('pointercancel', end);
    // A drag ends with a click on the strip: that click is not a fold.
    strip.addEventListener('click', event => {
      if (dragged) {
        dragged = false;
        event.stopImmediatePropagation();
      }
    }, { capture: true });
  }
  for (const card of ['build', 'preview'] as const) {
    panels()[card].addEventListener('click', event => {
      if (wide.matches && quiz && panels()[card].classList.contains('folded') && !strips()[card].contains(event.target as Node)) {
        toggleFold(card);
      }
    });
  }
  wide.addEventListener('change', renderFolds);
}

function renderPreview() {
  const list = $('questions');
  list.replaceChildren();
  $('previewEmpty').hidden = !!quiz;
  $('previewCount').textContent = quiz ? `${quiz.questions.length} question${quiz.questions.length === 1 ? '' : 's'}` : '';
  renderFolds();
  ($('download') as HTMLButtonElement).disabled = !quiz;

  const orphans = unattachedImages(quiz, images);
  const orphanBox = $('orphans');
  orphanBox.hidden = !quiz || orphans.length === 0;
  if (!orphanBox.hidden) {
    const clear = el('button', { type: 'button', className: 'small', textContent: 'Remove them' });
    clear.addEventListener('click', async () => {
      for (const image of orphans) {
        await removeImage(image.id);
        forgetImageUrl(image.id);
      }
      images = images.filter(i => !orphans.includes(i));
      renderPreview();
    });
    orphanBox.replaceChildren(
      el('span', {}, `${orphans.length} image${orphans.length === 1 ? ' belongs' : 's belong'} to a question that is no longer in this quiz, so ${orphans.length === 1 ? 'it' : 'they'} won't be exported.`),
      clear,
    );
  }

  renderQuizHead();
  renderRedo();
  if (!quiz) {
    return;
  }
  const render = renderer();
  const language = settings.defaultLanguage;
  quiz.questions.forEach((question, index) => {
    if (editing === index) {
      list.append(questionEditor(question, index));
      return;
    }
    const key = questionKey(question);
    const attached = images.filter(image => image.questionKey === key);

    const { item, head } = questionCard(question, index, render, language, attached.map(image => ({ src: imageUrl(image), alt: image.alt })));

    const edit = el('button', { type: 'button', className: 'small', textContent: 'Edit', disabled: editing !== null });
    edit.setAttribute('aria-label', `Edit question ${index + 1}`);
    edit.addEventListener('click', () => startEditing(index));

    // Adding an image redraws the preview, so it waits while a question is open.
    const add = el('button', { type: 'button', className: 'small', textContent: 'Add image', disabled: editing !== null });
    add.dataset.question = String(index + 1);
    add.addEventListener('click', () => {
      pendingImageKey = key;
      $<HTMLInputElement>('imageFile').click();
    });

    const redo = el('button', { type: 'button', className: 'small', textContent: 'Redo', disabled: editing !== null });
    redo.setAttribute('aria-label', `Redo question ${index + 1} with the AI`);
    redo.setAttribute('aria-pressed', String(redoPick.has(key)));
    redo.title = 'Pick it to have the AI rewrite it';
    redo.addEventListener('click', () => {
      if (redoPick.has(key)) {
        redoPick.delete(key);
      } else {
        redoPick.add(key);
      }
      renderPreview();
    });
    item.classList.toggle('picked', redoPick.has(key));
    item.classList.toggle('updated', recentlyUpdated.has(key));
    if (pendingRedo?.keys.includes(key)) {
      head.append(el('span', { className: 'awaiting' }, 'Waiting for the chat'));
    }
    head.append(el('span', { className: 'question-actions' }, edit, redo, add));
    if (attached.length) {
      head.after(el('div', { className: 'images' }, ...attached.map(imageCard)));
    }
    list.append(item);
  });
}

// ---- redo: the AI rewrites the questions picked, and only those change ----

/** Questions picked for a redo, by their text. */
const redoPick = new Set<string>();
/** The questions a redo request asked about, until the chat's answer comes back. */
let pendingRedo: PendingRedo | null = null;
/** Questions just swapped in, shown for a moment. */
const recentlyUpdated = new Set<string>();

function redoIndexes(): number[] {
  return quiz ? quiz.questions.map((q, i) => (redoPick.has(questionKey(q)) ? i : -1)).filter(i => i >= 0) : [];
}

function renderRedo() {
  const keys = new Set(quiz?.questions.map(questionKey) ?? []);
  for (const key of redoPick) {
    if (!keys.has(key)) {
      redoPick.delete(key);
    }
  }
  const bar = $('redoBar');
  bar.hidden = redoPick.size === 0;
  if (bar.hidden) {
    return;
  }
  const n = redoPick.size;
  const numbers = redoIndexes().map(i => i + 1).join(', ');
  $('redoCount').textContent = `Redo question${n === 1 ? '' : 's'} ${numbers}`;
  const send = $('redoSend');
  send.hidden = !chatTab;
  send.textContent = chatTab ? `Ask ${chatTab.site} to redo ${n === 1 ? 'it' : 'them'}` : '';
  $('redoCopy').classList.toggle('main', !chatTab);
  $('redoHint').textContent = chatTab
    ? `The request goes into the ${chatTab.site} message box; send it there. The answer comes back with an Update questions button, and only ${n === 1 ? 'this question changes' : 'these questions change'}.`
    : 'Open ChatGPT, Claude or Gemini in this window to send the request there, or copy it into a chat. Paste the answer in step 2: only these questions change.';
}

async function requestRedo(viaChat: boolean) {
  if (!quiz || !redoPick.size) {
    return;
  }
  const text = buildRedoPrompt(quiz, redoIndexes(), $<HTMLInputElement>('redoNote').value, draft.codeLanguage);
  const site = chatTab?.site;
  let inChat = false;
  if (viaChat) {
    inChat = await insertInChat(text);
  }
  const copied = inChat || (await copyText(text));
  pendingRedo = { keys: quiz.questions.filter(q => redoPick.has(questionKey(q))).map(questionKey), at: Date.now() };
  void chrome.storage.session.set({ [REDO_KEY]: pendingRedo });
  redoPick.clear();
  $<HTMLInputElement>('redoNote').value = '';
  renderPreview();
  if (inChat) {
    toast(`The request is in ${site}. Send it there; the new questions will come back here.`);
  } else if (viaChat) {
    toast(copied ? `Could not reach the ${site} message box. The request is copied: paste it there.` : `Could not reach the ${site} message box.`);
  } else {
    toast(copied ? 'Request copied. Paste it into the chat, then paste the answer in step 2.' : 'Could not copy the request.');
  }
}

/** Swaps rewritten questions into the quiz shown. */
async function applyRedo(json: string, site: string): Promise<boolean> {
  if (!quiz) {
    toast('Rewritten questions arrived, but there is no quiz here to put them in.');
    return false;
  }
  const merged = mergeRedo(quiz, json, pendingRedo?.keys ?? null);
  if ('error' in merged) {
    toast(`Could not use the rewritten questions: ${merged.error}`);
    return false;
  }
  const numbers = merged.replaced.map(i => i + 1);
  pendingRedo = null;
  void chrome.storage.session.remove(REDO_KEY);
  recentlyUpdated.clear();
  for (const question of merged.quiz.questions.filter((_, i) => merged.replaced.includes(i))) {
    recentlyUpdated.add(questionKey(question));
  }
  await commitQuiz(merged.quiz, `Updated question${numbers.length === 1 ? '' : 's'} ${numbers.join(', ')} from ${site}. Undo edit puts the old ${numbers.length === 1 ? 'one' : 'ones'} back.`, merged.renames);
  showView('quiz');
  active = 'preview';
  renderFolds();
  document.querySelector('#questions > li.updated')?.scrollIntoView({ block: 'center' });
  setTimeout(() => {
    recentlyUpdated.clear();
    for (const item of document.querySelectorAll('#questions > li.updated')) {
      item.classList.remove('updated');
    }
  }, 4000);
  return true;
}

/** A pasted answer to a redo request: rewritten questions, not a quiz of their own. */
function isRedoAnswer(json: string): boolean {
  if (!json.includes('"update"')) {
    return false;
  }
  try {
    return (parseQuizJSON(json) as { update?: unknown } | null)?.update === true;
  } catch {
    return false;
  }
}

/** Brings a card of the deck forward (wide windows), as the tour needs it. */
function bringForward(card: Card) {
  if (wide.matches && quiz && active !== card) {
    active = card;
    renderFolds();
  }
}

function tour() {
  const shown = (selector: string) => {
    const node = document.querySelector<HTMLElement>(selector);
    return node && node.getBoundingClientRect().width ? node : null;
  };
  startTour([
    {
      title: 'Welcome to QTIQuiz Creator',
      text: 'It turns quiz questions written by ChatGPT, Claude or Gemini into a Canvas quiz, with code that keeps its colors and indentation. Here is how it works, in six stops.',
    },
    {
      before: () => {
        showView('write');
        bringForward('build');
      },
      target: () => shown('.part-write'),
      title: '1. Describe the quiz',
      text: 'The title, what it is on, how many questions, how hard. Pick a ready-made setup from the Examples menu, or save your own for next time.',
    },
    {
      before: () => showView('write'),
      target: () => shown('#sendToChat') ?? shown('#openChats'),
      title: '2. Send it to the chat',
      text: 'Open ChatGPT, Claude or Gemini with this panel beside it (Alt+Shift+Q there opens it) and click Add to the chat. The prompt goes into the message box; nothing is sent until you send it, with your material attached.',
    },
    {
      before: () => {
        showView('quiz');
        bringForward('build');
      },
      target: () => shown('.part-paste'),
      title: '3. The quiz comes back',
      text: 'When the AI answers, the quiz opens here by itself. You can also paste an answer here yourself.',
    },
    {
      before: () => {
        showView('quiz');
        bringForward('preview');
      },
      target: () => shown('#panelPreview'),
      title: '4. Check, fix and try it',
      text: 'Every question as Canvas shows it, with the right answer marked. Edit fixes small things; Redo asks the AI to rewrite just the questions you pick; Try it lets you take the quiz as a student.',
    },
    {
      before: () => {
        showView('quiz');
        bringForward('build');
      },
      target: () => shown('.part-export'),
      title: '5. Export to Canvas',
      text: 'Download the zip, then in Canvas: Settings → Import Course Content → QTI .zip file. The answers are shuffled for you.',
    },
    {
      target: () => shown('.view-tab[data-view="help"]'),
      title: 'Help is always here',
      text: 'Help has the details and this tour again. Support says why this exists. Enjoy!',
    },
  ]);
}

function tryQuiz() {
  if (!quiz) {
    return;
  }
  openTry({
    quiz,
    codeStyle: { themeId: settings.codeTheme, lineNumbers: settings.lineNumbers, fontSize: settings.fontSize },
    language: settings.defaultLanguage,
    images: question => images.filter(image => image.questionKey === questionKey(question)).map(image => ({ src: imageUrl(image), alt: image.alt })),
  });
}

// ---- editing the quiz in the preview: small fixes without asking the AI again ----

/** What is open for editing: a question's index, the title and description, or nothing. */
let editing: number | 'details' | null = null;
/** Before each edit: the quiz JSON, and the images that moved to a question's new text. */
const undoStack: { json: string; moved: { image: QuizImage; from: string }[] }[] = [];

function startEditing(what: number | 'details') {
  editing = what;
  renderPreview();
  const field = what === 'details' ? $('quizHead').querySelector<HTMLElement>('input') : $('questions').querySelector<HTMLElement>('.question.editing textarea');
  field?.focus();
}

function stopEditing() {
  editing = null;
  renderPreview();
}

/** Saves an edited quiz as the quiz JSON, the same as if it had been pasted. */
async function commitQuiz(next: Quiz, message: string, renames: { from: string; to: string }[] = []) {
  const moved: { image: QuizImage; from: string }[] = [];
  // Images belong to a question by its text: they follow it to the new text.
  const targets = new Map(images.map(image => [image, renames.find(r => r.from === image.questionKey && r.from !== r.to)?.to]));
  for (const [image, to] of targets) {
    if (to) {
      moved.push({ image, from: image.questionKey });
      image.questionKey = to;
      await updateImage(image);
    }
  }
  undoStack.push({ json: draft.json, moved });
  if (undoStack.length > 50) {
    undoStack.shift();
  }
  setJson(quizToJson(next));
  toast(message);
}

function setJson(json: string) {
  draft.json = json;
  $<HTMLTextAreaElement>('json').value = json;
  persistDraft();
  revalidate();
}

async function undoEdit() {
  const last = undoStack.pop();
  if (!last) {
    return;
  }
  for (const { image, from } of last.moved) {
    image.questionKey = from;
    await updateImage(image);
  }
  setJson(last.json);
  toast('Undid the last edit.');
}

/** The quiz's title and description, shown above the questions, with Edit and Undo. */
function renderQuizHead() {
  const head = $('quizHead');
  head.hidden = !quiz;
  $('undoEdit').hidden = undoStack.length === 0;
  const button = $<HTMLButtonElement>('editDetails');
  button.disabled = editing !== null;
  if (!quiz) {
    return;
  }
  const text = $('quizHeadText');
  if (editing !== 'details') {
    text.replaceChildren(
      el('h3', { id: 'quizTitle', textContent: quiz.title }),
      el('p', { id: 'quizDescription', className: 'say', textContent: quiz.description, hidden: !quiz.description }),
    );
    button.hidden = false;
    return;
  }
  button.hidden = true;
  const title = el('input', { type: 'text', value: quiz.title });
  title.setAttribute('aria-label', 'Quiz title');
  const description = el('textarea', { className: 'grow', value: quiz.description, rows: 1, placeholder: 'Description for students' });
  description.setAttribute('aria-label', 'Quiz description');
  const error = el('p', { className: 'edit-error' });
  error.setAttribute('role', 'alert');
  const save = () => {
    const next: Quiz = { ...structuredClone(quiz!), title: title.value.trim(), description: description.value.trim() };
    const result = validateQuiz(next);
    if (result.problems.length) {
      error.textContent = result.problems.join(' ');
      return;
    }
    void commitQuiz(next, 'Saved the title and description.');
  };
  text.replaceChildren(el('div', { className: 'editor' }, title, description, error, editorButtons(save)));
  wireEditorKeys(text, save);
}

function editorButtons(save: () => void, extra?: HTMLElement): HTMLElement {
  const saveButton = el('button', { type: 'button', className: 'small main', textContent: 'Save' });
  saveButton.addEventListener('click', save);
  const cancel = el('button', { type: 'button', className: 'small', textContent: 'Cancel' });
  cancel.addEventListener('click', stopEditing);
  return el('div', { className: 'editor-buttons' }, saveButton, cancel, ...(extra ? [extra] : []));
}

/** Escape cancels; Ctrl or Cmd + Enter saves. */
function wireEditorKeys(root: HTMLElement, save: () => void) {
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      stopEditing();
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      save();
    }
  });
}

/** A question opened for editing: its text, its answers (the letter marks the correct one), and feedback. */
function questionEditor(question: QuizQuestion, index: number): HTMLLIElement {
  const options: OptionTuple[] = structuredClone(question.options);
  const text = el('textarea', { className: 'grow code-input', value: question.question, rows: 2 });
  text.setAttribute('aria-label', `Question ${index + 1} text`);
  const rows = el('div', { className: 'edit-options' });
  const error = el('p', { className: 'edit-error' });
  error.setAttribute('role', 'alert');

  const renderRows = () => {
    rows.replaceChildren(
      ...options.map((option, oi) => {
        const letter = String.fromCharCode(65 + oi);
        const correct = el('input', { type: 'radio', name: `correct-${index}`, checked: option[1] === '*' });
        correct.setAttribute('aria-label', `${letter} is the correct answer`);
        correct.addEventListener('change', () => options.forEach((o, i) => (o[1] = i === oi ? '*' : '')));
        const mark = el('label', { className: 'edit-letter', title: 'Mark as the correct answer' }, correct, el('span', {}, letter));
        const answer = el('textarea', { className: 'grow', value: option[0], rows: 1, placeholder: 'Answer' });
        answer.setAttribute('aria-label', `Answer ${letter}`);
        answer.addEventListener('input', () => (option[0] = answer.value));
        const feedback = el('textarea', { className: 'grow feedback-input', value: option[2], rows: 1, placeholder: 'Feedback (optional)' });
        feedback.setAttribute('aria-label', `Feedback for answer ${letter}`);
        feedback.addEventListener('input', () => (option[2] = feedback.value));
        const remove = el('button', { type: 'button', className: 'small quiet', textContent: 'Remove', disabled: options.length <= 2 });
        remove.setAttribute('aria-label', `Remove answer ${letter}`);
        remove.addEventListener('click', () => {
          options.splice(oi, 1);
          renderRows();
        });
        return el('div', { className: 'edit-option' }, mark, answer, remove, feedback);
      }),
    );
  };
  renderRows();

  const addAnswer = el('button', { type: 'button', className: 'small', textContent: 'Add an answer' });
  addAnswer.addEventListener('click', () => {
    options.push(['', '', '']);
    renderRows();
    rows.querySelector<HTMLTextAreaElement>('.edit-option:last-child textarea')?.focus();
  });

  const save = () => {
    const next = structuredClone(quiz!);
    next.questions[index] = { question: text.value, options: options.map(o => [o[0], o[1], o[2]]) };
    const result = validateQuiz(next);
    if (result.problems.length) {
      error.textContent = result.problems.map(p => p.replace(/^Question \d+(, option (\d+))?: /, (_, __, n) => (n ? `Answer ${String.fromCharCode(64 + Number(n))}: ` : ''))).join(' ');
      return;
    }
    const saved = result.quiz!.questions[index]!;
    void commitQuiz(result.quiz!, `Saved question ${index + 1}.`, [{ from: questionKey(question), to: questionKey(saved) }]);
  };

  const remove = el('button', { type: 'button', className: 'small quiet danger', textContent: 'Delete question', disabled: quiz!.questions.length <= 1 });
  remove.addEventListener('click', () => {
    const next = structuredClone(quiz!);
    next.questions.splice(index, 1);
    void commitQuiz(next, `Deleted question ${index + 1}. Undo edit brings it back.`);
  });

  const item = el(
    'li',
    { className: 'question editing' },
    el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`), el('span', { className: 'fine' }, 'Code goes in ```python fences; `backticks` for short code')),
    text,
    el('div', { className: 'label' }, 'Answers: click a letter to mark the correct one'),
    rows,
    addAnswer,
    error,
    editorButtons(save, remove),
  );
  wireEditorKeys(item, save);
  return item;
}

function revalidate() {
  editing = null;
  const result = validateQuiz(draft.json);
  quiz = result.quiz;
  problems = result.problems;
  renderStatus();
  renderPreview();
  updateExportNote();
}

// ---- code style ----

function renderThemeSample() {
  const sample = 'def area(radius: float) -> float:\n    # Area of a circle\n    return 3.14159 * radius ** 2';
  $('themeSample').innerHTML = renderCodeBlock(sample, 'python', {
    themeId: settings.codeTheme,
    lineNumbers: settings.lineNumbers,
    fontSize: settings.fontSize,
  }).html;
}

function codeStyleChanged() {
  persistSettings();
  renderThemeSample();
  renderPreview();
  renderSnippet();
}

// ---- step 3: export ----

function exportName(): string {
  return draft.quizName.trim() || quiz?.title || 'quiz';
}

function updateExportNote() {
  const note = $('exportNote');
  if (!quiz) {
    note.textContent = draft.json.trim() ? 'Fix the problems in step 2 to export.' : '';
    return;
  }
  const keys = new Set(quiz.questions.map(questionKey));
  const imageCount = images.filter(image => keys.has(image.questionKey)).length;
  note.textContent = exportSummary(quiz, exportName(), settings.pointsPerQuestion, imageCount);
}

async function download() {
  if (!quiz) {
    return;
  }
  const button = $<HTMLButtonElement>('download');
  button.disabled = true;
  try {
    await downloadQuizZip(quiz, exportName(), settings, renderer(), images);
    toast('Zip downloaded. Import it in Canvas.');
  } catch (error) {
    toast(`Could not make the zip: ${(error as Error).message}`);
  } finally {
    button.disabled = !quiz;
  }
}

// ---- code snippet ----

function renderSnippet() {
  if ($('view-snippet').hidden) {
    return;
  }
  const rendered = renderCodeBlock(draft.snippetCode.replace(/\n+$/, ''), draft.snippetLanguage, {
    themeId: settings.codeTheme,
    lineNumbers: settings.lineNumbers,
    fontSize: settings.fontSize,
  });
  $('snippetPreview').innerHTML = rendered.html;
  const label = LANGUAGES.find(l => l.id === rendered.language)?.label ?? rendered.language;
  $('snippetDetected').textContent = draft.snippetLanguage === 'auto' ? `Detected: ${label}` : '';
}

function snippetHtml(): string {
  return renderCodeBlock(draft.snippetCode.replace(/\n+$/, ''), draft.snippetLanguage, {
    themeId: settings.codeTheme,
    lineNumbers: settings.lineNumbers,
    fontSize: settings.fontSize,
  }).html;
}

async function copySnippet(asSource: boolean) {
  const html = snippetHtml();
  try {
    if (asSource) {
      await navigator.clipboard.writeText(html);
    } else {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([draft.snippetCode], { type: 'text/plain' }),
        }),
      ]);
    }
    toast(asSource ? 'HTML source copied.' : 'Copied. Paste it into the Canvas editor.');
  } catch {
    toast('Could not copy. Click the page and try again.');
  }
}

// ---- quizzes sent from a chat, and changes made in another window ----

let lastChatQuiz = 0;

/** "View questions" on a ChatGPT or Claude reply sends its quiz here. */
function takeChatQuiz(sent: PanelQuiz | undefined) {
  if (!sent || typeof sent.json !== 'string' || sent.at <= lastChatQuiz) {
    return;
  }
  lastChatQuiz = sent.at;
  void chrome.storage.session.remove(PANEL_KEY);
  if (sent.update) {
    void applyRedo(sent.json, sent.site || 'the chat');
    return;
  }
  undoStack.length = 0;
  draft.json = sent.json;
  draft.quizName = '';
  $<HTMLTextAreaElement>('json').value = draft.json;
  $<HTMLInputElement>('quizName').value = '';
  persistDraft();
  flushDraft();
  revalidate();
  showView('quiz');
  previewFoldedByUser = false;
  active = 'preview';
  renderFolds();
  (narrow.matches ? $('panelPreview') : $('h-paste')).scrollIntoView({ block: 'start' });
  const title = quiz?.title ? `“${quiz.title}”` : 'The quiz';
  toast(`${title} from ${sent.site || 'the chat'} is ready to check and export.`);
}

/** The app can be open in the side panel and in a tab at once; the one not in use follows the other. */
function followDraft(next: Draft) {
  if (document.hasFocus() || JSON.stringify(next) === JSON.stringify(draft)) {
    return;
  }
  draft = next;
  undoStack.length = 0;
  fillPromptForm();
  $<HTMLTextAreaElement>('json').value = draft.json;
  $<HTMLInputElement>('quizName').value = draft.quizName;
  $<HTMLTextAreaElement>('snippetCode').value = draft.snippetCode;
  $<HTMLSelectElement>('snippetLanguage').value = draft.snippetLanguage;
  renderPrompt();
  revalidate();
  if (currentView === 'snippet') {
    renderSnippet();
  }
}

function followSettings(next: Settings) {
  if (JSON.stringify(next) === JSON.stringify(settings)) {
    return;
  }
  settings = next;
  syncCodeControls();
  $<HTMLSelectElement>('fontSize').value = String(settings.fontSize);
  $<HTMLSelectElement>('defaultLanguage').value = settings.defaultLanguage;
  $<HTMLInputElement>('pointsPerQuestion').value = String(settings.pointsPerQuestion);
  $<HTMLSelectElement>('allowedAttempts').value = String(settings.allowedAttempts);
  $<HTMLInputElement>('shuffleAnswers').checked = settings.shuffleAnswers;
  renderThemeSample();
  renderPreview();
  renderSnippet();
  updateExportNote();
}

// ---- wiring ----

/** The Quiz and Code snippet tabs each have theme and line-number controls; keep them in step. */
function syncCodeControls() {
  for (const id of ['codeTheme', 'snippetTheme']) {
    $<HTMLSelectElement>(id).value = settings.codeTheme;
  }
  for (const id of ['lineNumbers', 'snippetLineNumbers']) {
    $<HTMLInputElement>(id).checked = settings.lineNumbers;
  }
}

async function init() {
  [settings, draft] = await Promise.all([loadSettings(), loadDraft()]);
  try {
    images = await listImages();
  } catch {
    images = [];
  }

  // view tabs and page theme
  for (const tab of document.querySelectorAll<HTMLButtonElement>('.view-tab')) {
    tab.addEventListener('click', () => showView(tab.dataset.view ?? 'quiz'));
  }
  renderThemeToggle();
  $('themeToggle').addEventListener('click', () => {
    localStorage.setItem(PAGE_THEME_KEY, pageTheme() === 'dark' ? 'light' : 'dark');
    applyPageTheme();
    renderThemeToggle();
  });
  // The side panel and a tab share localStorage; a theme picked in one applies to the other.
  window.addEventListener('storage', e => {
    if (e.key === PAGE_THEME_KEY) {
      applyPageTheme();
      renderThemeToggle();
    }
  });
  $('openTab').addEventListener('click', () => {
    flushDraft();
    void chrome.tabs.create({ url: chrome.runtime.getURL('options.html') });
  });
  $('goQuiz').addEventListener('click', () => {
    showView('quiz');
    window.scrollTo(0, 0);
  });
  narrow.addEventListener('change', () => showView(currentView));
  $('changeShortcut').addEventListener('click', () => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
  void chrome.commands?.getAll().then(commands => {
    const shortcut = commands.find(c => c.name === 'open-side-panel')?.shortcut;
    $('shortcut').textContent = shortcut || 'no shortcut set';
  });

  // step 1
  fillSelect($('codeLanguage') as HTMLSelectElement, LANGUAGES.filter(l => l.id !== 'auto').map(l => ({ value: l.id, label: l.label })), draft.codeLanguage);
  fillSelect($('quizLanguage') as HTMLSelectElement, QUIZ_LANGUAGES.map(l => ({ value: l, label: l })), draft.quizLanguage);
  configDoc = createConfigDoc($('docView'), () => draft, () => {
    fillForm();
    promptChanged();
  });
  setWriteMode(localStorage.getItem(WRITE_MODE_KEY) ?? 'doc');
  for (const button of document.querySelectorAll<HTMLButtonElement>('.write-mode button')) {
    button.addEventListener('click', () => setWriteMode(button.dataset.mode!));
  }
  const promptBox = $('promptText');
  promptBox.addEventListener('input', () => {
    const text = promptBox.textContent ?? '';
    // Typed back to what the settings make: not an edit any more.
    draft.promptEdit = text.trim() === buildPrompt(draft).trim() ? '' : text;
    persistDraft();
    $('promptEdited').hidden = !draft.promptEdit.trim();
  });
  promptBox.addEventListener('blur', renderPrompt);
  $('promptReset').addEventListener('click', () => {
    draft.promptEdit = '';
    persistDraft();
    renderPrompt();
    toast('The prompt follows the settings again.');
  });
  fillPromptForm();
  for (const field of TEXT_FIELDS) {
    const input = $<HTMLInputElement | HTMLTextAreaElement>(field);
    input.addEventListener('input', () => {
      draft[field] = input.value;
      promptChanged();
    });
  }
  for (const name of RADIO_FIELDS) {
    for (const radio of document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)) {
      radio.addEventListener('change', () => {
        (draft as unknown as Record<string, string>)[name] = radio.value;
        promptChanged();
      });
    }
  }
  for (const box of document.querySelectorAll<HTMLInputElement>('input[name="kind"]')) {
    box.addEventListener('change', () => {
      draft.kinds = [...document.querySelectorAll<HTMLInputElement>('input[name="kind"]:checked')].map(b => b.value as QuestionKind);
      promptChanged();
    });
  }
  for (const id of ['codeLanguage', 'quizLanguage'] as const) {
    $(id).addEventListener('change', e => {
      draft[id] = (e.target as HTMLSelectElement).value;
      promptChanged();
    });
  }

  presets = await loadPresets();
  renderPresets();
  $('preset').addEventListener('change', e => {
    const name = (e.target as HTMLSelectElement).value;
    if (name) {
      applyPreset(name);
    } else {
      $('deletePreset').hidden = true;
    }
  });
  const presetForm = $('presetForm');
  const presetName = $<HTMLInputElement>('presetName');
  $('savePreset').addEventListener('click', () => {
    presetForm.hidden = false;
    const chosen = $<HTMLSelectElement>('preset').value;
    const example = exampleFor(chosen);
    presetName.value = example ? `${example.department} quiz` : chosen;
    presetName.focus();
  });
  const confirmPreset = async () => {
    const name = presetName.value.trim();
    if (!name || name.startsWith('example:')) {
      presetName.focus();
      return;
    }
    await savePresetAs(name);
    presetForm.hidden = true;
  };
  $('presetSaveConfirm').addEventListener('click', () => void confirmPreset());
  presetName.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      void confirmPreset();
    } else if (e.key === 'Escape') {
      presetForm.hidden = true;
    }
  });
  $('presetCancel').addEventListener('click', () => (presetForm.hidden = true));
  $('deletePreset').addEventListener('click', async () => {
    const name = $<HTMLSelectElement>('preset').value;
    presets = presets.filter(p => p.name !== name);
    await savePresets(presets);
    renderPresets();
    toast(`Deleted “${name}”.`);
  });
  $('copyPrompt').addEventListener('click', async () => {
    toast((await copyText(currentPrompt())) ? 'Prompt copied.' : 'Could not copy. Select the prompt and copy it yourself.');
  });
  for (const id of ['openChatGPT', 'openClaude', 'openGemini']) {
    const button = $(id);
    button.addEventListener('click', () => void openChat(button.dataset.site as ChatSite));
  }
  $('sendToChat').addEventListener('click', () => void sendToChat());
  $('foldBuild').addEventListener('click', () => toggleFold('build'));
  $('editDetails').addEventListener('click', () => startEditing('details'));
  $('tryQuiz').addEventListener('click', tryQuiz);
  $('redoSend').addEventListener('click', () => void requestRedo(true));
  $('redoCopy').addEventListener('click', () => void requestRedo(false));
  $('redoClear').addEventListener('click', () => {
    redoPick.clear();
    renderPreview();
  });
  $('undoEdit').addEventListener('click', () => void undoEdit());
  $('foldPreview').addEventListener('click', () => toggleFold('preview'));
  setupDeckDrag();
  $('previewDownload').addEventListener('click', () => $('download').click());
  setupGlassLight();
  if (chrome.tabs) {
    // Follow the tab in front: the button is there only while it is a chat.
    void findChatTab();
    chrome.tabs.onActivated.addListener(() => void findChatTab());
    chrome.tabs.onUpdated.addListener((_id, change) => {
      if (change.status === 'complete') {
        void findChatTab();
      }
    });
    window.addEventListener('focus', () => void findChatTab());
  }

  // step 2
  const json = $<HTMLTextAreaElement>('json');
  json.value = draft.json;
  let validateTimer: number | undefined;
  json.addEventListener('input', () => {
    if (quiz && isRedoAnswer(json.value)) {
      // The answer to a redo request: swap those questions in, and keep the quiz in the box.
      const pasted = json.value;
      json.value = draft.json;
      void applyRedo(pasted, 'the chat');
      return;
    }
    undoStack.length = 0; // Typed over: undo would throw that typing away.
    draft.json = json.value;
    persistDraft();
    clearTimeout(validateTimer);
    validateTimer = window.setTimeout(revalidate, 200);
  });

  const fileInput = $<HTMLInputElement>('imageFile');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file || !pendingImageKey) {
      return;
    }
    try {
      images.push(await addImage(pendingImageKey, file));
      renderPreview();
      updateExportNote();
    } catch (error) {
      toast((error as Error).message);
    }
  });

  // code style
  setupCodeThemeSelect($('codeTheme'), settings.codeTheme);
  setupCodeThemeSelect($('snippetTheme'), settings.codeTheme);
  const languageOptions = LANGUAGES.filter(l => l.id !== 'auto').map(l => ({ value: l.id, label: l.label }));
  fillSelect($('defaultLanguage') as HTMLSelectElement, languageOptions, settings.defaultLanguage);
  fillSelect($('snippetLanguage') as HTMLSelectElement, LANGUAGES.map(l => ({ value: l.id, label: l.label })), draft.snippetLanguage);
  $<HTMLSelectElement>('fontSize').value = String(settings.fontSize);
  syncCodeControls();

  for (const id of ['codeTheme', 'snippetTheme']) {
    $(id).addEventListener('change', e => {
      settings.codeTheme = (e.target as HTMLSelectElement).value;
      syncCodeControls();
      codeStyleChanged();
    });
  }
  $('fontSize').addEventListener('change', e => {
    settings.fontSize = Number((e.target as HTMLSelectElement).value);
    codeStyleChanged();
  });
  $('defaultLanguage').addEventListener('change', e => {
    settings.defaultLanguage = (e.target as HTMLSelectElement).value;
    codeStyleChanged();
  });
  for (const id of ['lineNumbers', 'snippetLineNumbers']) {
    $(id).addEventListener('change', e => {
      settings.lineNumbers = (e.target as HTMLInputElement).checked;
      syncCodeControls();
      codeStyleChanged();
    });
  }

  // step 3
  const quizName = $<HTMLInputElement>('quizName');
  quizName.value = draft.quizName;
  quizName.addEventListener('input', () => {
    draft.quizName = quizName.value;
    persistDraft();
    updateExportNote();
  });
  const points = $<HTMLInputElement>('pointsPerQuestion');
  points.value = String(settings.pointsPerQuestion);
  points.addEventListener('change', () => {
    const value = Number.parseFloat(points.value);
    settings.pointsPerQuestion = Number.isFinite(value) && value > 0 ? value : 1;
    points.value = String(settings.pointsPerQuestion);
    persistSettings();
    updateExportNote();
  });
  const attempts = $<HTMLSelectElement>('allowedAttempts');
  attempts.value = String(settings.allowedAttempts);
  attempts.addEventListener('change', () => {
    settings.allowedAttempts = Number(attempts.value);
    persistSettings();
  });
  const shuffle = $<HTMLInputElement>('shuffleAnswers');
  shuffle.checked = settings.shuffleAnswers;
  shuffle.addEventListener('change', () => {
    settings.shuffleAnswers = shuffle.checked;
    persistSettings();
  });
  $('download').addEventListener('click', () => void download());

  // snippet
  const snippetCode = $<HTMLTextAreaElement>('snippetCode');
  snippetCode.value = draft.snippetCode;
  snippetCode.addEventListener('input', () => {
    draft.snippetCode = snippetCode.value;
    persistDraft();
    renderSnippet();
  });
  $('snippetLanguage').addEventListener('change', e => {
    draft.snippetLanguage = (e.target as HTMLSelectElement).value;
    persistDraft();
    renderSnippet();
  });
  $('copySnippet').addEventListener('click', () => void copySnippet(false));
  $('copySnippetSource').addEventListener('click', () => void copySnippet(true));

  renderPrompt();
  renderThemeSample();
  revalidate();
  // In the panel, start where the work is: writing the prompt, or checking a quiz already pasted.
  showView(narrow.matches && !draft.json.trim() ? 'write' : 'quiz');

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    // Listen first, then read: a quiz sent while this page loads is not missed.
    pendingRedo = ((await chrome.storage.session.get(REDO_KEY))[REDO_KEY] as PendingRedo | undefined) ?? null;
    chrome.storage.session.onChanged.addListener(changes => {
      if (REDO_KEY in changes) {
        pendingRedo = (changes[REDO_KEY]?.newValue as PendingRedo | undefined) ?? null;
      }
      takeChatQuiz(changes[PANEL_KEY]?.newValue as PanelQuiz | undefined);
    });
    takeChatQuiz((await chrome.storage.session.get(PANEL_KEY))[PANEL_KEY] as PanelQuiz | undefined);
    onSettingsChanged(followSettings);
    onDraftChanged(followDraft);
  }
  document.body.dataset.ready = 'true';
  $('startTour').addEventListener('click', tour);
  // First run: the install opens the app with ?tour.
  if (new URLSearchParams(location.search).has('tour') && !localStorage.getItem(TOURED_KEY)) {
    history.replaceState(null, '', location.pathname);
    tour();
  }
}

void init();
