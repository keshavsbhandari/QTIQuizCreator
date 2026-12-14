import './style.css';
import { createCodeRenderer, renderCodeBlock } from '@/lib/code-html';
import { LANGUAGES } from '@/lib/highlight';
import { addImage, listImages, removeImage, updateImage } from '@/lib/images';
import { buildAddPrompt, buildImagePrompt, buildPromptParts, buildRedoPrompt, chatLink, CHAT_SITES, CODE_KINDS, NEWER_FIELDS, PRESET_FIELDS, QUESTION_KINDS, QUIZ_LANGUAGES, bandCounts, pickDifficulty, planShape, setBand, usesPlan, type ChatSite, type Difficulty, type PromptFields, type QuestionKind } from '@/lib/prompt';
import { openProjectZip, unattachedImages } from '@/lib/qti';
import { isAddAnswer, mergeAdd, mergeRedo } from '@/lib/redo';
import { $, applyPageTheme, downloadQuizZip, el, exportSummary, fillSelect, PAGE_THEME_KEY, pageTheme, questionCard, renderStatusBox, setupCodeThemeSelect, toast } from '@/lib/ui';
import { showShortcut } from '@/lib/shortcut';
import { EXAMPLES, exampleFor, exampleKey, exampleName } from '@/lib/examples';
import { cleanSvg, IMAGE_DONE_KEY, IMAGE_HOSTS, IMAGE_WAIT_KEY, IMAGE_WAIT_MS, mayBeImage, readDrop, svgTitle, type DraggedImage, type DropData, type ImageDone, type ImageKind, type PendingImage, type ReadPictureAnswer, type ReadPictureMessage } from '@/lib/chat-image';
import { checkPicture, PICTURE_EXTENSION, readPicture } from '@/lib/picture';
import { CLOSE_PANEL, isChatUrl, SITE_NAMES, PANEL_KEY, REDO_KEY, sourceTag, type ChatAnswer, type QuizSource, type InsertPromptMessage, type PanelQuiz, type PendingRedo, type PingMessage } from '@/lib/chat-quiz';
import { openTry } from './try';
import { renderCanvasView } from './canvas-view';
import { createConfigDoc, imagesForKind, type ConfigDoc } from './configdoc';
import { openPlanEditor, planSummary, startPlan } from './plan-editor';
import { startTour, TOURED_KEY } from './tour';
import { cleanSetup, DEFAULT_DRAFT, loadDraft, setupOf, loadLibrary, loadPresets, loadSettings, onDraftChanged, onLibraryChanged, onSettingsChanged, saveDraft, saveLibrary, savePresets, saveSettings, withSaved, type Draft, type Preset, type SavedQuiz, type SavedSetup, type Settings } from '@/lib/storage';
import { parseQuizJSON, questionKey, quizToJson, validateQuiz } from '@/lib/quiz';
import { EQUATION_TEMPLATES, hasMath, TABLE_TEMPLATE } from '@/lib/math';
import { typesetMath } from '@/lib/katex-math';
import { formatRichText } from '@/lib/richtext';
import type { OptionTuple, QuestionLevel, Quiz, QuizImage, QuizQuestion, RenderCode } from '@/lib/types';
import { INTERACTIVE_KINDS, INTERACTIVE_TEMPLATES, readInteractive, type Interactive, type InteractiveKind } from '@/lib/widgets/spec';
import { mountInteractive, type WidgetHandle } from '@/lib/widgets/mount';
import { sandboxUrl } from '@/lib/widgets/hydrate';
import { includeNotice } from '@/lib/widgets/notice';
import { mountPoweredBy } from '@/lib/decktly';
import { cleanPoints, formatPoints, pointsLabel, questionPoints, totalOf, type Scoring } from '@/lib/scoring';
import { closeMenu, menuOpenFor, openMenu, type Choice } from './slot-menu';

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

const TEXT_FIELDS = ['title', 'description', 'topic', 'focus', 'numQuestions', 'numOptions', 'numOpen', 'extra'] as const;
const RADIO_FIELDS = ['source', 'difficulty', 'level', 'images', 'openLength'] as const;
const MIX_INPUTS = ['mixRecall', 'mixConceptual', 'mixChallenging'] as const;
let presets: Preset[] = [];

function renderer(): RenderCode {
  return createCodeRenderer({ themeId: settings.codeTheme, lineNumbers: settings.lineNumbers, fontSize: settings.fontSize });
}

let draftTimer: number | undefined;
function persistDraft() {
  clearTimeout(draftTimer);
  draftTimer = window.setTimeout(flushDraft, 250);
  // The saved copy follows everything: step 1, the prompt, the quiz.
  keepQuiz();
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
  keepQuiz();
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
  if (view === 'canvas') {
    renderCanvasView();
  }
}

// ---- step 1: prompt ----

/** The prompt that goes to the chat: the teacher's own edit of it, or the one built from the settings. */
function currentPrompt(): string {
  const built = buildPromptParts(draft);
  const request = draft.promptEdit.trim() ? draft.promptEdit.trim() : built.request;
  const guides = draft.guidesEdit.trim() ? draft.guidesEdit.trim() : built.guides;
  return `${request}\n\n${guides}`;
}

const promptEdited = () => !!(draft.promptEdit.trim() || draft.guidesEdit.trim());

function renderPrompt() {
  const box = $('promptText');
  // Not while it is being typed in: that would move the caret.
  const built = buildPromptParts(draft);
  if (document.activeElement !== box) {
    box.textContent = draft.promptEdit.trim() ? draft.promptEdit : built.request;
  }
  const guides = $('guidesText');
  if (document.activeElement !== guides) {
    guides.textContent = draft.guidesEdit.trim() ? draft.guidesEdit : built.guides;
  }
  $('promptEdited').hidden = !promptEdited();
  $('topicField').hidden = draft.source !== 'topic';
  const counts = bandCounts(draft);
  const custom = draft.difficulty === 'custom';
  $('difficultySplit').textContent = `${counts[0]} recall · ${counts[1]} conceptual · ${counts[2]} challenging`;
  $('difficultySplit').hidden = custom;
  $('customMix').hidden = !custom;
  // The counts follow a new question count, except the one being typed in.
  MIX_INPUTS.forEach((id, band) => {
    const input = $<HTMLInputElement>(id);
    if (document.activeElement !== input) {
      input.value = String(counts[band]);
    }
  });
  // A plan of the teacher's own sets the count, difficulty, kinds and open-ended questions: those settings step aside.
  const planned = usesPlan(draft);
  const shape = planned ? planShape(draft.plan) : null;
  const open = draft.kinds.includes('open');
  $('numOpenField').hidden = !open || planned;
  $('openLengthField').hidden = !open || planned;
  $('numQuestionsField').hidden = planned;
  $('difficultyField').hidden = planned;
  $('kindChips').hidden = planned;
  $('kindsNote').hidden = planned;
  $('kindsFromPlan').hidden = !planned;
  $('planSummary').hidden = !planned;
  $('planSummary').firstElementChild!.textContent = planned ? planSummary(draft.plan) : '';
  $('codeLanguageField').hidden = !(shape ? shape.kinds : draft.kinds).some(kind => CODE_KINDS.includes(kind));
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

/** The form's kind checkboxes, grouped as the document's menu groups them. */
function renderKindChips() {
  const groups = new Map<string, HTMLElement>();
  for (const kind of QUESTION_KINDS) {
    let chips = groups.get(kind.group);
    if (!chips) {
      chips = el('div', { className: 'chips' });
      groups.set(kind.group, chips);
    }
    const label = el('label', {}, el('input', { type: 'checkbox', name: 'kind', value: kind.value }), el('span', { textContent: kind.label[0]!.toUpperCase() + kind.label.slice(1) }));
    label.title = kind.note;
    chips.append(label);
  }
  $('kindChips').replaceChildren(...[...groups].map(([name, chips]) => el('div', { className: 'kind-group' }, el('span', { className: 'kind-group-name' }, name), chips)));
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
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="planOn"]')) {
    radio.checked = (radio.value === 'mine') === usesPlan(draft);
  }
}

/** The plan in its dialog, from the form; the form and the document catch up when it closes. */
function editPlan() {
  openPlanEditor(draft, promptChanged, () => {
    fillPromptForm();
    promptChanged();
    $('editPlan').focus();
  });
}

function promptChanged() {
  persistDraft();
  renderPrompt();
}

// ---- presets: saved step 1 choices ----

function renderPresets(selected = '') {
  const select = $<HTMLSelectElement>('preset');
  const examples = el('optgroup');
  examples.label = 'Examples: a quiz on a topic';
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
    Object.assign(draft, NEWER_FIELDS(), structuredClone(example.values));
    draft.promptEdit = '';
    draft.guidesEdit = '';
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
  Object.assign(draft, NEWER_FIELDS(), structuredClone(preset.values));
  draft.promptEdit = '';
  draft.guidesEdit = '';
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

const ping = (tabId: number) =>
  chrome.tabs.sendMessage(tabId, { type: 'qtiq:ping' } satisfies PingMessage).then(answer => answer as ChatAnswer | undefined, () => undefined);

async function findChatTab() {
  let found: typeof chatTab = null;
  // The active tab of this window; its content script answers only on the chat sites.
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  if (tab?.id !== undefined) {
    let answer = await ping(tab.id);
    if (!answer?.site && isChatUrl(tab.url)) {
      // A chat opened before the extension was installed, reloaded or updated has no content script
      // (or an old one that can no longer answer): put one in, then ask again.
      await chrome.scripting?.executeScript({ target: { tabId: tab.id }, files: ['content-scripts/chat.js'] }).catch(() => undefined);
      answer = await ping(tab.id);
    }
    const site = answer?.site || (isChatUrl(tab.url) ? SITE_NAMES[new URL(tab.url!).hostname] : '');
    // Beside a chat there is one button, for that chat, even if its page could not be reached (then
    // the prompt is copied instead).
    found = site ? { id: tab.id, site } : null;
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
    : `${material || 'The AI starts on the quiz straight away. '}The prompt is also copied, in case the site opens with an empty message box. When the reply arrives, click View questions on its code block, or paste it into step 2.`;
}

/** Puts text in the message box of the chat in front; false if that did not work. */
async function insertInChat(text: string, expect?: InsertPromptMessage['expect']): Promise<boolean> {
  return !!(await putInChat(text, expect))?.ok;
}

/** Puts text in the chat's message box, and sends it if asked; the chat's answer, or null. */
async function putInChat(text: string, expect?: InsertPromptMessage['expect'], send = false): Promise<ChatAnswer | null> {
  if (!chatTab) {
    return null;
  }
  try {
    return (await chrome.tabs.sendMessage(chatTab.id, { type: 'qtiq:insert-prompt', text, expect, send } satisfies InsertPromptMessage)) as ChatAnswer;
  } catch {
    return null;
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
// Above the side panel's width, the cards are a deck: Preview lies over Build, and whichever is not
// open shows only its title strip. A quiz brings Preview on top; a click on a strip shows or hides its
// card. In the side panel, the cards stack one under the other and fold in place.

type Card = 'build' | 'preview';
const wide = window.matchMedia('(min-width: 701px)');
const panels = (): Record<Card, HTMLElement> => ({ build: $('panelBuild'), preview: $('panelPreview') });
const strips = (): Record<Card, HTMLElement> => ({ build: $('foldBuild'), preview: $('foldPreview') });

/** Build lies underneath; Preview lies over it, from the right. */
const order: Card[] = ['build', 'preview'];
/** The open card in the deck. */
let active: Card = 'build';
/** Stacked (narrow): folded by the person. With no quiz, Preview is always folded. */
let previewFoldedByUser = false;
let buildFoldedByUser = false;
let hadQuiz = false;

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
    // In the deck, Preview lies over Build, from the right. Open, it covers all of Build but its
    // title strip; shut, it slides away right to its own strip.
    const place = order.indexOf(card);
    panel.classList.toggle('deck-back', deck && place === 0);
    panel.classList.toggle('deck-front', deck && place === 1);
    // What is covered or slid away cannot be used; a click on what shows of it brings it forward.
    panels()[card].querySelector<HTMLElement>('.panel-body')!.inert = deck && folded[card];
  }
  $('view-quiz').classList.toggle('front-out', deck && active === order[0]);
  $('view-quiz').classList.toggle('preview-folded', folded.preview);
  $('previewNote').textContent = quiz ? `${n} question${n === 1 ? '' : 's'}` : 'Paste a quiz to see it';
  $('foldPreview').title = !quiz ? 'Paste a quiz in step 2 to see the preview' : folded.preview ? 'Show the preview' : 'Hide the preview';
  $('foldBuild').title = !quiz ? '' : folded.build ? 'Show the quiz settings' : 'Hide the quiz settings';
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

/** A click on what shows of a covered card brings it forward, as its strip does. */
function setupDeck() {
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
  // "10 questions · 100 points": what the quiz is worth in Canvas, as the scoring and any points set by hand make it.
  $('previewCount').textContent = quiz ? `${quiz.questions.length} question${quiz.questions.length === 1 ? '' : 's'} · ${pointsLabel(totalOf(questionPoints(quiz, settings)))}` : '';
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
  renderWantedImages();
  if (!quiz) {
    return;
  }
  const render = renderer();
  const language = settings.defaultLanguage;
  const points = questionPoints(quiz, settings);
  quiz.questions.forEach((question, index, questions) => {
    if (editing === index) {
      list.append(questionEditor(question, index));
      return;
    }
    const key = questionKey(question);
    const attached = images.filter(image => image.questionKey === key);

    const { item, head } = questionCard(question, index, render, language, attached.map(image => ({ src: imageUrl(image), alt: image.alt })));
    head.firstElementChild!.after(scoreTags(question, index, points[index]!));

    const edit = el('button', { type: 'button', className: 'small', textContent: 'Edit', disabled: editing !== null });
    edit.setAttribute('aria-label', `Edit question ${index + 1}`);
    edit.addEventListener('click', () => startEditing(index));

    // Adding an image redraws the preview, so it waits while a question is open.
    const add = el('button', { type: 'button', className: 'small', textContent: 'Add image', disabled: editing !== null });
    add.dataset.question = String(index + 1);
    add.setAttribute('aria-expanded', String(imageChooser === key));
    add.addEventListener('click', () => {
      imageChooser = imageChooser === key ? null : key;
      renderPreview();
      document.querySelector<HTMLButtonElement>('.image-choices button')?.focus();
    });

    const redo = el('button', { type: 'button', className: 'small redo-pick', textContent: redoPick.has(key) ? '✓ Redo' : 'Redo', disabled: editing !== null });
    redo.setAttribute('aria-label', `Redo question ${index + 1} with the AI`);
    redo.setAttribute('aria-pressed', String(redoPick.has(key)));
    redo.title = redoPick.has(key) ? 'Selected: the Redo button at the top sends it' : 'Select it for the AI to rewrite';
    redo.addEventListener('click', () => {
      if (redoPick.has(key)) {
        redoPick.delete(key);
      } else {
        redoPick.add(key);
      }
      renderPreview();
    });
    const remove = el('button', {
      type: 'button',
      className: 'small delete',
      textContent: 'Delete',
      disabled: editing !== null || questions.length === 1,
    });
    remove.setAttribute('aria-label', `Delete question ${index + 1}`);
    remove.title = questions.length === 1 ? 'A quiz needs at least one question' : 'Delete this question (Undo edit brings it back)';
    remove.addEventListener('click', () => void deleteQuestion(index));
    item.classList.toggle('picked', redoPick.has(key));
    item.classList.toggle('updated', recentlyUpdated.has(key));
    if (pendingRedo?.keys.includes(key)) {
      head.append(el('span', { className: 'awaiting' }, 'Waiting for the chat'));
    } else if (imageWait?.key === key && !imageWait.received && Date.now() - imageWait.at < IMAGE_WAIT_MS) {
      head.append(el('span', { className: 'awaiting' }, `Waiting for the ${imageWait.kind} · or drag it here`));
      item.classList.add('awaiting-image');
    }
    acceptDrops(item, key, index);
    const paste = el('button', { type: 'button', className: 'small paste-image', disabled: editing !== null });
    paste.innerHTML = `${PASTE_ICON}<span>Paste</span>`;
    paste.setAttribute('aria-label', `Paste a picture into question ${index + 1}`);
    paste.title = 'Paste a picture or SVG diagram you copied (in the chat: Copy image). Or point here and press Ctrl+V.';
    paste.addEventListener('click', () => void pasteImage(key, index));
    head.append(el('span', { className: 'question-actions' }, edit, redo, add, paste, remove));
    if (attached.length) {
      head.after(el('div', { className: 'images' }, ...attached.map(imageCard)));
    }
    if (imageChooser === key) {
      head.after(imageChoices(key, index));
    }
    // Between questions: a place to ask the chat for a new one. The last also gets one below it.
    item.prepend(addBetween(index, questions.length));
    if (index === questions.length - 1) {
      item.append(addBetween(index + 1, questions.length));
    }
    list.append(item);
  });
}

// ---- a question's difficulty and points, beside its number ----

const LEVEL_CHOICES: Choice<QuestionLevel>[] = [
  { value: 'recall', label: 'recall', note: 'Facts and terms straight from the material' },
  { value: 'conceptual', label: 'conceptual', note: 'Explain, compare, apply' },
  { value: 'challenging', label: 'challenging', note: 'Multi-step reasoning, edge cases, misconceptions' },
];

/** Changes one question and keeps it (with Undo), as the editor does; then focuses `focus` (a selector) in it. */
async function changeQuestion(index: number, change: (question: QuizQuestion) => void, message: string, focus: string) {
  if (!quiz) {
    return;
  }
  const next = structuredClone(quiz);
  change(next.questions[index]!);
  await commitQuiz(next, message);
  focusScoreTag(index, focus);
}

const focusScoreTag = (index: number, part: string) =>
  document.querySelector<HTMLElement>(`.score-tags[data-score-for="${index + 1}"] ${part}`)?.focus();

/**
 * "recall · 7 pts": the question's difficulty (from the chat; it weighs the points) and its points.
 * Both are clicked to change: the difficulty from a menu, the points typed in, which keeps them.
 */
function scoreTags(question: QuizQuestion, index: number, points: number): HTMLElement {
  const n = index + 1;
  const busy = editing !== null;
  const tags = el('span', { className: 'score-tags' });
  tags.dataset.scoreFor = String(n);
  if (question.level || settings.scoring === 'weighted') {
    const level = el('button', { type: 'button', className: `slot band level-tag ${question.level ?? 'unset'}`, textContent: question.level ?? 'difficulty?', disabled: busy });
    level.setAttribute('aria-haspopup', 'listbox');
    level.setAttribute('aria-expanded', 'false');
    level.setAttribute('aria-label', `Question ${n} difficulty: ${question.level ?? 'not set, counted as conceptual'}`);
    level.title = question.level ? 'How hard it is; with weighted scoring, harder questions are worth more' : 'Not labeled by the chat: counted as conceptual';
    level.addEventListener('click', () => {
      const key = `level-${n}`;
      if (menuOpenFor(key)) {
        closeMenu();
        return;
      }
      openMenu(level, LEVEL_CHOICES, question.level ?? null, value => {
        void changeQuestion(index, q => (q.level = value), `Question ${n} is now ${value}.`, '.level-tag');
      }, `Question ${n} difficulty`, key);
    });
    tags.append(level);
  }

  const pinned = cleanPoints(question.points) !== null;
  const label = `${formatPoints(points)} pt${points === 1 ? '' : 's'}`;
  const tag = el('button', { type: 'button', className: `points-tag${pinned ? ' pinned' : ''}`, textContent: label, disabled: busy });
  tag.setAttribute('aria-label', `Question ${n}: ${formatPoints(points)} point${points === 1 ? '' : 's'}${pinned ? ', set by hand' : ''}. Change`);
  tag.title = pinned ? 'Set by hand. Click to change; empty it to follow the scoring again.' : 'From the scoring. Click to set this question’s points yourself.';
  tag.addEventListener('click', () => {
    // What it would get from the scoring, shown when the box is empty.
    const auto = questionPoints({ questions: quiz!.questions.map((q, i) => (i === index ? { ...q, points: undefined } : q)) }, settings)[index]!;
    const box = el('input', { type: 'number', className: 'points-input', min: '0.5', step: '0.5', value: pinned ? formatPoints(points) : '', placeholder: formatPoints(auto) });
    box.setAttribute('aria-label', `Question ${n}: points (empty: from the scoring)`);
    const editor = el('span', { className: 'points-edit' }, box, el('span', {}, 'pts'));
    let done = false;
    const finish = (keep: boolean) => {
      if (done) return;
      done = true;
      const text = box.value.trim();
      const value = text ? cleanPoints(text) : null;
      if (!keep || (text && value === null) || value === cleanPoints(question.points)) {
        if (keep && text && value === null) toast('Points must be a number above 0.');
        renderPreview();
        focusScoreTag(index, '.points-tag');
        return;
      }
      const others = settings.scoring === 'each' ? '' : ' The others share the rest.';
      void changeQuestion(index, q => {
        if (value === null) delete q.points;
        else q.points = value;
      }, value === null ? `Question ${n} follows the scoring again.` : `Question ${n} is worth ${formatPoints(value)} point${value === 1 ? '' : 's'}.${others}`, '.points-tag');
    };
    box.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      }
    });
    box.addEventListener('blur', () => finish(true));
    tag.replaceWith(editor);
    box.focus();
    box.select();
  });
  tags.append(tag);
  return tags;
}

// ---- a picture for one question: uploaded, or made in the chat ----

/** The question whose Add image choices are open. */
let imageChooser: string | null = null;
/** The question waiting for a picture or diagram from the chat (kept in chrome.storage.session). */
let imageWait: PendingImage | null = null;

/** Upload, or have the chat make a picture or draw a diagram. Pictures come back to this question only. */
function imageChoices(key: string, index: number): HTMLElement {
  const site = chatTab?.site;
  const choose = (label: string, action: () => void, main = false) => {
    const button = el('button', { type: 'button', className: main ? 'small main' : 'small', textContent: label });
    button.addEventListener('click', action);
    return button;
  };
  const upload = choose('Upload a picture', () => {
    imageChooser = null;
    pendingImageKey = key;
    $<HTMLInputElement>('imageFile').click();
    renderPreview();
  }, !site);
  const close = choose('Cancel', () => {
    imageChooser = null;
    renderPreview();
  });
  close.classList.add('quiet');
  const buttons = el('div', { className: 'image-choice-buttons' }, upload);
  let note: string;
  if (!site) {
    note = 'To have the AI make one, open the app in the side panel beside ChatGPT, Gemini or Claude.';
  } else {
    if (site !== 'Claude') {
      buttons.append(choose(`Make a picture in ${site}`, () => void requestImage(key, index, 'picture'), true));
    }
    buttons.append(choose(`Draw a diagram in ${site}`, () => void requestImage(key, index, 'diagram'), site === 'Claude'));
    note = `${site} gets this question and its answers. You say what it should show, and send it; what it makes comes back to this question only.` +
      (site === 'Claude' ? ' Claude can’t make pictures, but it can draw a diagram.' : ' A diagram is drawn as SVG: sharp lines and labels, good for graphs and figures.');
  }
  buttons.append(close);
  const box = el('div', { className: 'image-choices' }, el('p', { className: 'fine' }, note), buttons);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', `Add an image to question ${index + 1}`);
  box.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      imageChooser = null;
      renderPreview();
    }
  });
  return box;
}

/** Puts a request for a picture or diagram in the chat; what it makes comes back to this question. */
async function requestImage(key: string, index: number, kind: ImageKind) {
  if (!quiz || !chatTab) {
    return;
  }
  if (kind === 'picture') {
    // Asked now, while the click counts: ChatGPT and Gemini may keep the picture on another site.
    chrome.permissions?.request({ origins: IMAGE_HOSTS }).catch(() => undefined);
  }
  const site = chatTab.site;
  const text = buildImagePrompt(quiz, index, kind);
  imageWait = { key, kind, number: index + 1, at: Date.now() };
  await chrome.storage.session.set({ [IMAGE_WAIT_KEY]: imageWait });
  const inChat = await insertInChat(text, { kind, label: `question ${index + 1}` });
  imageChooser = null;
  if (!inChat) {
    imageWait = null;
    void chrome.storage.session.remove(IMAGE_WAIT_KEY);
    const copied = await copyText(text);
    toast(copied
      ? `Could not reach the ${site} message box. The request is copied: paste it there, then save the ${kind} and use Upload a picture.`
      : `Could not reach the ${site} message box.`);
  } else {
    toast(`The request is in the ${site} message box. Say what the ${kind} should show, and send it; it will appear on question ${index + 1}.`);
  }
  renderPreview();
}

// ---- images that came with the quiz, and the ones still to make ----

/** The diagrams from the quiz reply, put on their questions. */
async function addDiagrams(diagrams: { number: number; svg: string }[], site: string) {
  let added = 0;
  for (const { number, svg } of diagrams) {
    const question = quiz?.questions[number - 1];
    if (!question) {
      continue;
    }
    const clean = cleanSvg(svg);
    if (!clean) {
      continue;
    }
    const key = questionKey(question);
    for (const old of images.filter(image => image.questionKey === key && image.source === 'chat')) {
      await removeImage(old.id);
      forgetImageUrl(old.id);
    }
    const file = new File([clean], `question-${number}.svg`, { type: 'image/svg+xml' });
    await addImage(key, file, 'chat', svgTitle(clean) || question.image?.shows || '');
    added++;
  }
  images = await listImages();
  renderPreview();
  updateExportNote();
  keepQuiz();
  if (added) {
    const left = wantedImages().length;
    toast(`The quiz from ${site} came with ${added} diagram${added === 1 ? '' : 's'}, now on ${added === 1 ? 'its question' : 'their questions'}.${left ? ` ${left} more image${left === 1 ? ' is' : 's are'} still to make: see above the questions.` : ''}`);
  }
}

interface QueuedImage {
  key: string;
  kind: ImageKind;
  shows: string;
}

/** Images being made one after another in the chat, first in line first; null when none. */
let imageQueue: QueuedImage[] | null = null;

/** Questions whose JSON asked for an image they do not have yet. */
function wantedImages(): { index: number; key: string; type: 'diagram' | 'picture'; shows: string }[] {
  if (!quiz) {
    return [];
  }
  return quiz.questions.flatMap((question, index) => {
    const key = questionKey(question);
    return question.image && !images.some(image => image.questionKey === key)
      ? [{ index, key, type: question.image.type, shows: question.image.shows }]
      : [];
  });
}

const numberList = (numbers: number[]) => numbers.length === 1 ? `${numbers[0]}` : `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;

function renderWantedImages() {
  const box = $('wantedImages');
  const wanted = wantedImages();
  box.hidden = !quiz || (!wanted.length && !imageQueue);
  if (box.hidden) {
    return;
  }
  if (imageQueue?.length) {
    const head = quiz!.questions.findIndex(q => questionKey(q) === imageQueue![0]!.key);
    const stop = el('button', { type: 'button', className: 'small', textContent: 'Stop' });
    stop.addEventListener('click', () => {
      stopImageQueue();
      toast('Stopped. The images already made stay on their questions.');
    });
    box.replaceChildren(el('span', {}, `Making the ${imageQueue[0]!.kind} for question ${head + 1} in ${chatTab?.site ?? 'the chat'}… ${imageQueue.length - 1 ? `${imageQueue.length - 1} more after it.` : 'The last one.'}`), stop);
    return;
  }
  const numbers = wanted.map(w => w.index + 1);
  const what = wanted.every(w => w.type === 'diagram') ? 'a diagram' : wanted.every(w => w.type === 'picture') ? 'a picture' : 'an image';
  const text = `${wanted.length === 1 ? 'Question' : 'Questions'} ${numberList(numbers)} ${wanted.length === 1 ? 'asks' : 'ask'} for ${what}.`;
  if (!chatTab) {
    box.replaceChildren(el('span', {}, `${text} Open the app in the side panel beside ChatGPT or Gemini (or Claude, for diagrams) to make ${wanted.length === 1 ? 'it' : 'them'} there.`));
    return;
  }
  const claude = chatTab.site === 'Claude';
  const pictures = wanted.some(w => w.type === 'picture');
  const make = el('button', { type: 'button', className: 'small', textContent: `Make ${wanted.length === 1 ? 'it' : 'them'} in ${chatTab.site}` });
  make.addEventListener('click', () => startImageQueue());
  box.replaceChildren(
    el('span', {}, `${text} ${claude && pictures ? 'Claude can’t make pictures, so it draws diagrams instead. ' : ''}One request goes to the chat at a time, and each image appears on its question.`),
    make,
  );
}

function startImageQueue() {
  const wanted = wantedImages();
  if (!chatTab || !wanted.length) {
    return;
  }
  const claude = chatTab.site === 'Claude';
  if (!claude && wanted.some(w => w.type === 'picture')) {
    // Asked now, while the click counts: ChatGPT and Gemini may keep a picture on another site.
    chrome.permissions?.request({ origins: IMAGE_HOSTS }).catch(() => undefined);
  }
  imageQueue = wanted.map(w => ({ key: w.key, kind: claude ? 'diagram' : w.type, shows: w.shows }));
  void nextQueuedImage();
}

function stopImageQueue() {
  imageQueue = null;
  renderWantedImages();
}

/** Asks the chat for the first image in line, and sends the request. */
async function nextQueuedImage(): Promise<void> {
  const next = imageQueue?.[0];
  const index = next && quiz ? quiz.questions.findIndex(q => questionKey(q) === next.key) : -1;
  if (!next || index < 0 || !quiz || !chatTab) {
    imageQueue?.shift();
    if (imageQueue?.length) {
      return nextQueuedImage();
    }
    stopImageQueue();
    return;
  }
  if (images.some(image => image.questionKey === next.key)) {
    // Given one meanwhile (dropped on it, say): on to the next.
    imageQueue!.shift();
    if (imageQueue!.length) {
      return nextQueuedImage();
    }
    stopImageQueue();
    return;
  }
  const site = chatTab.site;
  imageWait = { key: next.key, kind: next.kind, number: index + 1, at: Date.now() };
  await chrome.storage.session.set({ [IMAGE_WAIT_KEY]: imageWait });
  renderWantedImages();
  const answer = await putInChat(buildImagePrompt(quiz, index, next.kind, next.shows), { kind: next.kind, label: `question ${index + 1}` }, true);
  if (!answer?.ok) {
    imageWait = null;
    void chrome.storage.session.remove(IMAGE_WAIT_KEY);
    stopImageQueue();
    toast(`Could not reach the ${site} message box, so the images stopped. Click Make them to try again.`);
    return;
  }
  if (!answer.sent) {
    toast(`The request for question ${index + 1} is in the ${site} message box: press Send there.`);
  }
  renderPreview();
  scrollToQuestion(index);
}

/** Brings a question into view in Preview: the one the chat is making an image for, say. */
function scrollToQuestion(index: number) {
  showView('quiz');
  if (quiz) {
    active = 'preview';
    renderFolds();
  }
  $('questions').children[index]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ---- a picture or diagram dragged onto a question ----

/** A drag that started on this page (text being moved, say) is not a picture for a question. */
let draggingHere = false;

/** A question takes a picture or diagram dropped on it: from the chat beside it, another page or a file. */
function acceptDrops(item: HTMLElement, key: string, index: number) {
  let depth = 0;
  const takes = (event: DragEvent) => !draggingHere && editing === null && !!event.dataTransfer && mayBeImage(event.dataTransfer.types);
  item.dataset.dropLabel = `Drop to add it to question ${index + 1}`;
  // Ctrl+V with the pointer on a question pastes there (see setupDrops).
  item.addEventListener('pointerenter', () => {
    pointedQuestion = { key, index };
  });
  item.addEventListener('pointerleave', () => {
    if (pointedQuestion?.key === key) {
      pointedQuestion = null;
    }
  });
  item.addEventListener('dragenter', event => {
    if (takes(event)) {
      event.preventDefault();
      depth++;
      item.classList.add('drop-here');
    }
  });
  item.addEventListener('dragover', event => {
    if (takes(event)) {
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'copy';
    }
  });
  item.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) {
      item.classList.remove('drop-here');
    }
  });
  item.addEventListener('drop', event => {
    depth = 0;
    item.classList.remove('drop-here');
    if (takes(event)) {
      event.preventDefault();
      event.stopPropagation();
      void takeImage(event.dataTransfer!, key, index, 'drop');
    }
  });
}

/** The question under the pointer, for Ctrl+V. */
let pointedQuestion: { key: string; index: number } | null = null;

const PASTE_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="2.75" width="10" height="11.5" rx="2"/><path d="M6 2.75h4v1.5a.75.75 0 0 1-.75.75h-2.5A.75.75 0 0 1 6 4.25z"/><path d="M5.75 8.5h4.5M5.75 11h3"/></svg>';

/** Pastes what was copied (a picture, an SVG, a picture's address) onto a question. */
async function pasteImage(key: string, index: number) {
  let items: ClipboardItem[];
  try {
    items = await navigator.clipboard.read();
  } catch {
    toast('The clipboard could not be read here. Point at the question and press Ctrl+V instead.');
    return;
  }
  const texts: Record<string, string> = {};
  const files: File[] = [];
  for (const item of items) {
    for (const type of item.types) {
      const blob = await item.getType(type);
      if (type.startsWith('image/')) {
        files.push(new File([blob], `pasted.${PICTURE_EXTENSION[type] ?? 'png'}`, { type }));
      } else if (type === 'text/plain' || type === 'text/html') {
        texts[type] = await blob.text();
      }
    }
  }
  await takeImage({ types: [...Object.keys(texts), ...(files.length ? ['Files'] : [])], getData: type => texts[type] ?? '', files }, key, index, 'paste');
}

/** A picture's bytes from what a drop or paste carried; the chat beside the app reads what this page cannot. */
async function pictureFrom(image: DraggedImage): Promise<{ blob: Blob; type: string }> {
  if (image.data) {
    return readPicture({ data: image.data });
  }
  if (image.url && chatTab) {
    try {
      const answer = (await chrome.tabs.sendMessage(chatTab.id, { type: 'qtiq:read-picture', url: image.url } satisfies ReadPictureMessage)) as ReadPictureAnswer | undefined;
      if (answer?.data) {
        return readPicture({ data: answer.data });
      }
    } catch {
      // No chat beside the app, or an old copy of its script: fetch it from here.
    }
  }
  if (image.url?.startsWith('blob:')) {
    throw new Error('only the chat that made it can read it, and it is not beside the app. Copy the picture there and use Paste.');
  }
  return readPicture({ url: image.url });
}

/** Puts what was dropped or pasted on a question there: from a chat, it replaces the chat's last one. */
async function takeImage(transfer: DropData, key: string, index: number, how: 'drop' | 'paste') {
  const dropped = readDrop(transfer);
  if (!dropped) {
    toast(how === 'paste'
      ? 'Nothing to paste: copy a picture first (in the chat, Copy image), or the code of an SVG diagram.'
      : 'That is not a picture or an SVG diagram. Drag the picture itself, or its Add to question button.');
    return;
  }
  if (!quiz?.questions[index] || questionKey(quiz.questions[index]) !== key) {
    return;
  }
  let file: File;
  let alt = '';
  let kind: ImageKind = 'picture';
  const site = 'file' in dropped ? (how === 'paste' ? 'the clipboard' : 'your computer') : (dropped.site ?? chatTab?.site ?? 'the chat');
  try {
    if ('file' in dropped) {
      const { blob, type } = await checkPicture(dropped.file);
      const name = dropped.file.name.replace(/\.[^.]*$/, '') || 'picture';
      if (type === 'image/svg+xml') {
        const svg = cleanSvg(await blob.text());
        alt = svgTitle(svg);
        kind = 'diagram';
        file = new File([svg], `${name}.svg`, { type });
      } else {
        file = new File([blob], `${name}.${PICTURE_EXTENSION[type] ?? 'png'}`, { type });
      }
    } else if (dropped.svg) {
      const svg = cleanSvg(dropped.svg);
      alt = svgTitle(svg);
      kind = 'diagram';
      file = new File([svg], 'diagram.svg', { type: 'image/svg+xml' });
    } else {
      const { blob, type } = await pictureFrom(dropped);
      file = new File([blob], `picture.${PICTURE_EXTENSION[type] ?? 'png'}`, { type });
    }
    if (!('file' in dropped)) {
      for (const old of images.filter(image => image.questionKey === key && image.source === 'chat')) {
        await removeImage(old.id);
        forgetImageUrl(old.id);
      }
    }
    await addImage(key, file, 'file' in dropped ? undefined : 'chat', alt);
  } catch (error) {
    toast(`The ${kind} was not added: ${(error as Error).message}`);
    return;
  }
  const done: ImageDone = { at: Date.now(), key, kind, number: index + 1, site, auto: false };
  if (imageWait?.key === key && Date.now() - imageWait.at < IMAGE_WAIT_MS) {
    // The one this question was waiting for: what came by itself does, the queue moving on included.
    imageWait = { ...imageWait, received: Date.now() };
    await chrome.storage.session.set({ [IMAGE_WAIT_KEY]: imageWait });
    await takeChatImage(done);
    return;
  }
  images = await listImages();
  recentlyUpdated.clear();
  recentlyUpdated.add(key);
  renderPreview();
  updateExportNote();
  keepQuiz();
  toast(`Added the ${kind} to question ${index + 1}.${kind === 'picture' ? ' Describe it under the picture, for students who can’t see it.' : ''}`);
}

function setupDrops() {
  // Ctrl+V on a question (under the pointer, else the one waiting for an image) pastes a copied picture there.
  addEventListener('paste', event => {
    const target = event.target as HTMLElement | null;
    if (event.defaultPrevented || !event.clipboardData || target?.closest('input, textarea, [contenteditable="true"], #pasteZone') || editing !== null || !quiz) {
      return;
    }
    const waiting = imageWait && Date.now() - imageWait.at < IMAGE_WAIT_MS ? quiz.questions.findIndex(q => questionKey(q) === imageWait!.key) : -1;
    const at = pointedQuestion ?? (waiting >= 0 ? { key: imageWait!.key, index: waiting } : null);
    if (!at || !readDrop(event.clipboardData)) {
      return;
    }
    event.preventDefault();
    void takeImage(event.clipboardData, at.key, at.index, 'paste');
  });
  addEventListener('dragstart', () => {
    draggingHere = true;
  });
  addEventListener('dragend', () => {
    draggingHere = false;
  });
  // Dropped beside the questions, a picture would open in place of the app.
  addEventListener('dragover', event => {
    if (!draggingHere && event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    }
  });
  addEventListener('drop', event => {
    const target = event.target as HTMLElement | null;
    const editable = target?.closest('input, textarea, [contenteditable="true"]');
    if (!draggingHere && !editable && event.dataTransfer && (event.dataTransfer.types.includes('Files') || readDrop(event.dataTransfer))) {
      event.preventDefault();
      if (quiz) {
        toast('Drop it on a question to add it there.');
      }
    }
  });
}

/** The background put a picture from the chat on a question (or could not). */
async function takeChatImage(done: ImageDone | undefined) {
  if (!done || Date.now() - done.at > 60_000) {
    return;
  }
  if (done.error) {
    toast(`The ${done.kind} from ${done.site} was not added: ${done.error}`);
    stopImageQueue();
    return;
  }
  const before = new Set(images.map(image => image.id));
  images = await listImages();
  for (const id of before) {
    if (!images.some(image => image.id === id)) {
      forgetImageUrl(id);
    }
  }
  const index = quiz?.questions.findIndex(question => questionKey(question) === done.key) ?? -1;
  recentlyUpdated.clear();
  if (index >= 0) {
    recentlyUpdated.add(done.key);
  }
  renderPreview();
  updateExportNote();
  keepQuiz();
  if (index < 0) {
    toast(`A ${done.kind} came from ${done.site}, but its question is no longer in this quiz.`);
    return;
  }
  showView('quiz');
  active = 'preview';
  renderFolds();
  document.querySelector('#questions > li.updated')?.scrollIntoView({ block: 'center' });
  if (imageQueue?.[0]?.key === done.key) {
    imageQueue.shift();
    renderWantedImages();
    if (imageQueue.length) {
      toast(`Added the ${done.kind} to question ${index + 1}. Asking for the next one…`);
      setTimeout(() => void nextQueuedImage(), 1500);
      return;
    }
    imageQueue = null;
    renderWantedImages();
    toast('All the images are in. Describe each picture under it, for students who can’t see it.');
    return;
  }
  toast(`Added the ${done.kind} from ${done.site} to question ${index + 1}.${done.kind === 'picture' ? ' Describe it under the picture, for students who can’t see it.' : ''}`);
  setTimeout(() => {
    recentlyUpdated.clear();
    for (const item of document.querySelectorAll('#questions > li.updated')) {
      item.classList.remove('updated');
    }
  }, 4000);
}

// ---- redo: the AI rewrites the questions picked, and only those change ----

/** The thin place above question `before + 1` (or below the last one) that asks the chat for a new question there. */
function addBetween(before: number, count: number): HTMLElement {
  const afterKey = before === 0 ? '' : questionKey(quiz!.questions[before - 1]!);
  const waiting = pendingRedo?.add?.afterKey === afterKey;
  const label = before === 0 ? 'Add a question at the start' : before >= count ? 'Add a question at the end' : `Add a question after question ${before}`;
  const button = el('button', { type: 'button', className: 'add-between', disabled: editing !== null });
  button.classList.toggle('below', before >= count);
  button.classList.toggle('waiting', waiting);
  button.setAttribute('aria-label', label);
  button.title = chatTab ? `${label}: the request goes into the ${chatTab.site} message box` : `${label}: the request is copied, to paste into a chat`;
  button.append(el('span', {}, waiting ? 'New question coming from the chat' : '+ Add a question here'));
  button.addEventListener('click', () => void requestAdd(before));
  return button;
}

/** Asks the chat for a new question to go at this place; its answer comes back here and is put there. */
async function requestAdd(before: number) {
  if (!quiz) {
    return;
  }
  const text = buildAddPrompt(quiz, before, draft.codeLanguage);
  const site = chatTab?.site;
  const inChat = !!chatTab && (await insertInChat(text));
  const copied = inChat || (await copyText(text));
  const afterKey = before === 0 ? '' : questionKey(quiz.questions[before - 1]!);
  pendingRedo = { keys: pendingRedo?.keys ?? [], at: Date.now(), add: { afterKey } };
  void chrome.storage.session.set({ [REDO_KEY]: pendingRedo });
  renderPreview();
  if (inChat) {
    toast(`The request is in the ${site} message box. Say what the new question should be about, and send it; it will appear here.`);
  } else if (site) {
    toast(copied ? `Could not reach the ${site} message box. The request is copied: paste it there.` : `Could not reach the ${site} message box.`);
  } else {
    toast(copied ? 'The request is copied. Paste it into ChatGPT, Claude or Gemini, say what the question should be about, then paste the answer in step 2.' : 'Could not copy the request.');
  }
}

/** Puts a new question from the chat where it was asked for. */
async function applyAdd(json: string, site: string): Promise<boolean> {
  if (!quiz) {
    toast('A new question arrived, but there is no quiz here to put it in.');
    return false;
  }
  const merged = mergeAdd(quiz, json, pendingRedo?.add ? pendingRedo.add.afterKey : null);
  if ('error' in merged) {
    toast(`Could not add the new question: ${merged.error}`);
    return false;
  }
  if (pendingRedo) {
    pendingRedo = pendingRedo.keys.length ? { keys: pendingRedo.keys, at: pendingRedo.at } : null;
  }
  if (pendingRedo) {
    void chrome.storage.session.set({ [REDO_KEY]: pendingRedo });
  } else {
    void chrome.storage.session.remove(REDO_KEY);
  }
  recentlyUpdated.clear();
  for (const i of merged.added) {
    recentlyUpdated.add(questionKey(merged.quiz.questions[i]!));
  }
  const numbers = merged.added.map(i => i + 1);
  await commitQuiz(merged.quiz, `Added question ${numbers.join(', ')} from ${site}. Undo edit takes it out again.`);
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

/** Takes a question out of the quiz; Undo edit puts it back, with its images. */
async function deleteQuestion(index: number) {
  if (!quiz || quiz.questions.length < 2 || !quiz.questions[index]) {
    return;
  }
  redoPick.delete(questionKey(quiz.questions[index]!));
  const next: Quiz = { ...quiz, questions: quiz.questions.filter((_, i) => i !== index) };
  await commitQuiz(next, `Deleted question ${index + 1}. Undo edit puts it back.`);
}

/** Questions picked for a redo, by their text. */
const redoPick = new Set<string>();
/** The questions a redo request asked about, until the chat's answer comes back. */
let pendingRedo: PendingRedo | null = null;
/** Questions just swapped in, shown for a moment. */
const recentlyUpdated = new Set<string>();

function redoIndexes(): number[] {
  return quiz ? quiz.questions.map((q, i) => (redoPick.has(questionKey(q)) ? i : -1)).filter(i => i >= 0) : [];
}

/** The Redo button at the top right of the preview: there once questions are selected. */
function renderRedo() {
  const keys = new Set(quiz?.questions.map(questionKey) ?? []);
  for (const key of redoPick) {
    if (!keys.has(key)) {
      redoPick.delete(key);
    }
  }
  const n = redoPick.size;
  const send = $('redoSend');
  send.hidden = n === 0;
  $('redoClear').hidden = n === 0;
  if (!n) {
    return;
  }
  const numbers = redoIndexes().map(i => i + 1).join(', ');
  send.textContent = chatTab ? `Redo ${n} in ${chatTab.site}` : `Copy redo request (${n})`;
  send.title = chatTab
    ? `Put a request to rewrite question${n === 1 ? '' : 's'} ${numbers} in the ${chatTab.site} message box`
    : `Copy a request to rewrite question${n === 1 ? '' : 's'} ${numbers}, to paste into a chat`;
}

async function requestRedo() {
  if (!quiz || !redoPick.size) {
    return;
  }
  const n = redoPick.size;
  const text = buildRedoPrompt(quiz, redoIndexes(), '', draft.codeLanguage);
  const site = chatTab?.site;
  const viaChat = !!chatTab;
  const inChat = viaChat && (await insertInChat(text));
  const copied = inChat || (await copyText(text));
  pendingRedo = { keys: quiz.questions.filter(q => redoPick.has(questionKey(q))).map(questionKey), at: Date.now() };
  void chrome.storage.session.set({ [REDO_KEY]: pendingRedo });
  redoPick.clear();
  renderPreview();
  if (inChat) {
    toast(`The request for ${n === 1 ? 'that question' : `those ${n} questions`} is in the ${site} message box. Add what should change if you like, and send it; only ${n === 1 ? 'it' : 'they'} will be replaced.`);
  } else if (viaChat) {
    toast(copied ? `Could not reach the ${site} message box. The request is copied: paste it there.` : `Could not reach the ${site} message box.`);
  } else {
    toast(copied ? 'Request copied. Paste it into the chat, then paste the answer in step 2.' : 'Could not copy the request.');
  }
}

/** Swaps rewritten questions into the quiz shown. */
async function applyRedo(json: string, site: string): Promise<boolean> {
  if (isAddAnswer(json)) {
    return applyAdd(json, site);
  }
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
  // A new question asked for may still be on its way.
  pendingRedo = pendingRedo?.add ? { keys: [], at: pendingRedo.at, add: pendingRedo.add } : null;
  if (pendingRedo) {
    void chrome.storage.session.set({ [REDO_KEY]: pendingRedo });
  } else {
    void chrome.storage.session.remove(REDO_KEY);
  }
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
      text: 'AI helps you create your quiz: work with ChatGPT, Claude or Gemini, and it becomes a Canvas quiz, with code that keeps its colors and indentation. Here is how it works, in six stops.',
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
      text: 'Open ChatGPT, Claude or Gemini with this panel beside it (open it there with Alt+Shift+Q on Windows, or ⌥⇧Q, Option+Shift+Q, on a Mac) and click Add to the chat. The prompt goes into the message box; nothing is sent until you send it, with your material attached.',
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
    const tag = madeByTag(draft.madeBy);
    if (tag) {
      text.append(tag);
    }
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

/**
 * "Insert…": an equation (one line, or several lined up at =, on the left, centered or on the right,
 * a system, or cases with conditions) or a table, put where the cursor was in the question or answer
 * last typed in.
 */
function insertMenu(fallback: HTMLTextAreaElement): HTMLSelectElement {
  const menu = el('select', { className: 'insert-menu' });
  menu.setAttribute('aria-label', 'Insert an equation or a table');
  menu.append(
    el('option', { value: '' }, 'Insert…'),
    el('optgroup', { label: 'Equation' }, ...EQUATION_TEMPLATES.map((t, i) => el('option', { value: String(i) }, t.label))),
    el('option', { value: 'table' }, 'Table'),
  );
  let target = fallback;
  queueMicrotask(() => menu.closest('li')?.addEventListener('focusin', event => {
    if (event.target instanceof HTMLTextAreaElement) {
      target = event.target;
    }
  }));
  menu.addEventListener('change', () => {
    const choice = menu.value;
    menu.value = '';
    if (!choice) {
      return;
    }
    const snippet = choice === 'table' ? TABLE_TEMPLATE : EQUATION_TEMPLATES[Number(choice)]!.tex;
    const block = choice === 'table' || snippet.startsWith('$$');
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const before = target.value.slice(0, start);
    const after = target.value.slice(end);
    const text = block ? `${before && !before.endsWith('\n') ? '\n' : ''}${snippet}${after && !after.startsWith('\n') ? '\n' : ''}` : snippet;
    target.focus();
    target.setRangeText(text, start, end, 'end');
    target.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return menu;
}

/**
 * The interactive part of a question being edited: none, or one made from a starting point and written
 * as JSON, drawn live underneath as it is typed. `value()` is what to save: the part, none, or an error.
 */
function interactiveEditor(start: Interactive | undefined, index: number) {
  let current: Interactive | undefined = start;
  const box = el('div', { className: 'edit-interactive' });
  const json = el('textarea', { className: 'grow code-input interactive-json', rows: 10, spellcheck: false });
  json.setAttribute('aria-label', `Interactive part of question ${index + 1}, as JSON`);
  const problems = el('p', { className: 'interactive-error' });
  const live = el('div', { className: 'interactive-live' });
  let handle: WidgetHandle | null = null;
  const draw = (spec: Interactive | undefined) => {
    handle?.destroy();
    handle = null;
    live.hidden = !spec;
    if (spec) handle = mountInteractive(live, spec, { sandboxUrl: sandboxUrl(), theme: pageTheme() });
  };
  let timer: number | undefined;
  json.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      try {
        const read = readInteractive(parseQuizJSON(json.value), 'This part');
        problems.textContent = read.problems.join(' ');
        if (read.spec) draw(read.spec);
      } catch (error) {
        problems.textContent = (error as Error).message;
      }
    }, 300);
  });

  const pick = el('select', { className: 'interactive-pick' });
  pick.setAttribute('aria-label', 'Add an interactive part');
  const render = () => {
    pick.replaceChildren(
      el('option', { value: '', textContent: current ? 'Start over from…' : 'Add an interactive part…' }),
      ...INTERACTIVE_KINDS.map(k => el('option', { value: k.kind, textContent: `${k.label}: ${k.note}` })),
    );
    pick.value = '';
    remove.hidden = !current;
    json.hidden = !current;
    hint.hidden = !current;
    json.value = current ? JSON.stringify(current, null, 2) : '';
    problems.textContent = '';
    draw(current);
  };
  pick.addEventListener('change', () => {
    const kind = pick.value as InteractiveKind;
    if (!kind) return;
    current = structuredClone(INTERACTIVE_TEMPLATES[kind]);
    render();
    json.focus();
  });
  const remove = el('button', { type: 'button', className: 'small quiet', textContent: 'Remove the interactive part' });
  remove.addEventListener('click', () => {
    current = undefined;
    render();
  });
  const hint = el('p', { className: 'fine' }, 'Change the JSON and the part redraws below. Formulas use the slider names, + − × ÷ ^, and sin, sqrt, deg(…)…; code and pages run apart from Canvas, with no network.');
  box.append(el('div', { className: 'label interactive-label' }, el('span', {}, 'Interactive part'), pick, remove), hint, json, problems, live);
  render();
  return {
    box,
    /** The part to save, or the problem that stops saving it. */
    value(): { spec?: Interactive; problem?: string } {
      if (!current && !json.value.trim()) return {};
      try {
        const read = readInteractive(parseQuizJSON(json.value), 'The interactive part');
        return read.spec ? { spec: read.spec } : { problem: read.problems.join(' ') };
      } catch (error) {
        return { problem: `The interactive part: ${(error as Error).message}` };
      }
    },
  };
}

/** A question opened for editing: its text, its answers (the letter marks the correct one), and feedback. */
function questionEditor(question: QuizQuestion, index: number): HTMLLIElement {
  const options: OptionTuple[] = structuredClone(question.options);
  const open = options.length === 0;
  const model = el('textarea', { className: 'grow', value: question.answer ?? '', rows: 3, placeholder: 'The model answer, or the points a full answer makes' });
  model.setAttribute('aria-label', `Model answer for question ${index + 1}`);
  const text = el('textarea', { className: 'grow code-input', value: question.question, rows: 2 });
  text.setAttribute('aria-label', `Question ${index + 1} text`);
  // How the question will look, while it has equations or a table.
  const look = el('div', { className: 'canvas-html edit-look' });
  look.setAttribute('aria-label', 'How the question will look');
  const showLook = () => {
    const rich = hasMath(text.value) || /\|.*\n\s*\|?\s*:?-+/.test(text.value);
    look.hidden = !rich;
    if (rich) {
      look.innerHTML = formatRichText(text.value, renderer(), settings.defaultLanguage);
      typesetMath(look);
    }
  };
  let lookTimer: number | undefined;
  text.addEventListener('input', () => {
    clearTimeout(lookTimer);
    lookTimer = window.setTimeout(showLook, 250);
  });
  showLook();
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

  const interactive = interactiveEditor(question.interactive, index);

  const save = () => {
    const next = structuredClone(quiz!);
    const part = interactive.value();
    if (part.problem) {
      error.textContent = part.problem;
      return;
    }
    // Anything else the question carries (an image the chat was asked for) stays.
    const { interactive: _old, ...rest } = question;
    const kept = { ...rest, ...(part.spec ? { interactive: part.spec } : {}) };
    next.questions[index] = open
      ? { ...kept, question: text.value, options: [], answer: model.value }
      : { ...kept, question: text.value, options: options.map(o => [o[0], o[1], o[2]]) };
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
    el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`), insertMenu(text)),
    el('p', { className: 'fine edit-tip' }, 'Code goes in ```python fences, short code in `backticks`, and math between \\( \\) or $$ $$.'),
    text,
    look,
    ...(open
      ? [el('div', { className: 'label' }, 'Model answer: what a full answer says. Students see it after they submit; you grade by hand.'), model]
      : [el('div', { className: 'label' }, 'Answers: click a letter to mark the correct one'), rows, addAnswer]),
    interactive.box,
    error,
    editorButtons(save, remove),
  );
  wireEditorKeys(item, save);
  return item;
}

/**
 * In the side panel: keeps a line open to the background, named for the chat tab it is beside, so the
 * toolbar icon and the shortcut know to close it. If the background restarts, the line is opened again.
 */
async function tellPanelOpen() {
  // The tab in front when the panel opened is the one it belongs to; it stays that tab's panel.
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  if (tab?.id === undefined) {
    return;
  }
  const connect = () => {
    const port = chrome.runtime.connect({ name: `qtiq-panel:${tab.id}` });
    port.onDisconnect.addListener(() => setTimeout(connect, 300));
    // The icon or the shortcut pressed while open, or the tab gone from its chat.
    port.onMessage.addListener((message: { type?: string }) => {
      if (message?.type === CLOSE_PANEL) {
        window.close();
      }
    });
  };
  connect();
  // And by itself: the panel is for a chat, so it closes when its tab goes somewhere else.
  chrome.tabs.onUpdated.addListener((tabId, change, now) => {
    if (tabId === tab.id && (change.url !== undefined || change.status === 'loading') && !isChatUrl(now.url)) {
      window.close();
    }
  });
}

function revalidate() {
  editing = null;
  const result = validateQuiz(draft.json);
  quiz = result.quiz;
  problems = result.problems;
  renderStatus();
  renderPreview();
  updateExportNote();
  keepQuiz();
}

// ---- saved quizzes: each quiz is kept in the browser as it changes ----

let library: SavedQuiz[] = [];
/** Set in a tab's own sessionStorage once it has started: a reload is not a new tab. */
const TAB_STARTED_KEY = 'qtiq:tab-started';
/** Set in chrome.storage.session once the app has started in this browser session (cleared when Chrome or the extension restarts). */
const SESSION_STARTED_KEY = 'qtiq:session-started';
let keepTimer: number | undefined;

/** Saves the quiz shown (after a pause), as its own entry; a different quiz gets a new one. */
function keepQuiz() {
  renderSavedNote();
  renderSaved();
  clearTimeout(keepTimer);
  if (!quiz || !draft.keep) {
    return;
  }
  keepTimer = window.setTimeout(() => void keepNow(), 500);
}

async function keepNow() {
  clearTimeout(keepTimer);
  if (!quiz || !draft.keep) {
    return;
  }
  library = await loadLibrary();
  const entry = library.find(q => q.id === draft.savedId);
  // Pasted over with a quiz that shares nothing with the saved one: that is a new quiz, kept apart.
  const keys = new Set(quiz.questions.map(questionKey));
  const old = entry ? validateQuiz(entry.json).quiz : null;
  const unrelated = !!old && old.title !== quiz.title && !old.questions.some(q => keys.has(questionKey(q)));
  if (!entry || unrelated) {
    draft.savedId = entry || !draft.savedId ? crypto.randomUUID() : draft.savedId;
    persistDraft();
  }
  const json = draft.json;
  const setup = setupOf(draft, settings);
  if (entry && !unrelated && entry.json === json && entry.name === draft.quizName && JSON.stringify(entry.setup) === JSON.stringify(setup)
    && JSON.stringify(entry.madeBy) === JSON.stringify(draft.madeBy)) {
    return;
  }
  // Only a change to the quiz itself moves it up the list: opening it, or a change of code style, does not.
  const changed = !entry || unrelated || entry.json !== json || entry.name !== draft.quizName;
  library = withSaved(library, {
    id: draft.savedId, title: quiz.title, questions: quiz.questions.length, json, name: draft.quizName, savedAt: changed ? Date.now() : entry.savedAt, setup,
    ...(draft.madeBy ? { madeBy: draft.madeBy } : {}),
  });
  await saveLibrary(library);
  renderSaved();
  renderSavedNote();
}

/** A small tag naming the chat and model that wrote a quiz; null for one pasted by hand. */
function madeByTag(madeBy: QuizSource | undefined): HTMLElement | null {
  const text = sourceTag(madeBy);
  if (!text) {
    return null;
  }
  const tag = el('span', { className: 'made-by', textContent: text });
  tag.dataset.site = madeBy!.site.toLowerCase();
  tag.title = madeBy!.model ? `Written by ${madeBy!.site}, ${madeBy!.model}` : `Written by ${madeBy!.site} (the model was not shown on the page)`;
  return tag;
}

/** Under the quiz: where it is kept, and the way to start a new one. */
function renderSavedNote() {
  const note = $('savedNote');
  note.hidden = !quiz;
  if (!quiz) {
    return;
  }
  $('savedText').textContent = draft.keep ? 'Saved in this browser. See Saved for all your quizzes.' : 'Not kept in this browser.';
  $('savedKeep').textContent = draft.keep ? "Don't keep" : 'Keep it';
}

async function setKeep(keep: boolean) {
  draft.keep = keep;
  if (!keep && draft.savedId) {
    library = (await loadLibrary()).filter(q => q.id !== draft.savedId);
    await saveLibrary(library);
    draft.savedId = '';
    await dropUnusedImages();
  }
  persistDraft();
  renderSaved();
  if (keep) {
    await keepNow();
  }
  renderSavedNote();
  toast(keep ? 'Kept in this browser.' : 'Not kept: it is gone from Saved. Download a zip to keep a copy.');
}

/** Images that no quiz uses any more: not the one shown, not a saved one. */
async function dropUnusedImages() {
  const used = new Set<string>();
  for (const json of [draft.json, ...library.map(q => q.json)]) {
    for (const question of validateQuiz(json).quiz?.questions ?? []) {
      used.add(questionKey(question));
    }
  }
  for (const image of images.filter(i => !used.has(i.questionKey))) {
    await removeImage(image.id);
    forgetImageUrl(image.id);
  }
  images = images.filter(i => used.has(i.questionKey));
}

/** Starts afresh: an empty quiz and settings. The last quiz stays in Saved. */
async function startNew(message = 'A new quiz. Your last one is in Saved.') {
  clearTimeout(keepTimer);
  if (quiz && draft.keep) {
    await keepNow();
  }
  draft = { ...structuredClone(DEFAULT_DRAFT), snippetCode: draft.snippetCode, snippetLanguage: draft.snippetLanguage };
  undoStack.length = 0;
  redoPick.clear();
  pendingRedo = null;
  void chrome.storage.session.remove(REDO_KEY);
  fillPromptForm();
  $<HTMLTextAreaElement>('json').value = '';
  $<HTMLInputElement>('quizName').value = '';
  persistDraft();
  flushDraft();
  revalidate();
  showView(narrow.matches ? 'write' : 'quiz');
  active = 'build';
  renderFolds();
  window.scrollTo(0, 0);
  toast(message);
}

/** Puts a saved quiz (or one from a zip) in front, to go on working on it. */
async function openQuiz(entry: SavedQuiz) {
  clearTimeout(keepTimer);
  if (quiz && draft.keep && draft.savedId !== entry.id) {
    await keepNow();
  }
  draft.json = entry.json;
  draft.quizName = entry.name;
  draft.savedId = entry.id;
  draft.keep = true;
  draft.madeBy = entry.madeBy;
  // Everything around it comes back too: step 1, the prompt and the export settings.
  const setup = cleanSetup(entry.setup);
  if (setup) {
    Object.assign(draft, structuredClone(setup.fields));
    fillPromptForm();
    followSettings(setup.settings);
    persistSettings();
  }
  undoStack.length = 0;
  redoPick.clear();
  $<HTMLTextAreaElement>('json').value = draft.json;
  $<HTMLInputElement>('quizName').value = draft.quizName;
  persistDraft();
  flushDraft();
  revalidate();
  showView('quiz');
  previewFoldedByUser = false;
  active = 'preview';
  renderFolds();
  window.scrollTo(0, 0);
  toast(`“${entry.title}” is open.`);
}

async function openZip(file: File) {
  try {
    const project = await openProjectZip(file);
    for (const image of project.images) {
      if (!images.some(i => i.questionKey === image.questionKey && i.name === image.name)) {
        const added = await addImage(image.questionKey, new File([image.data], image.name, { type: image.type }));
        added.alt = image.alt;
        await updateImage(added);
        images.push(added);
      }
    }
    const entry: SavedQuiz = { id: crypto.randomUUID(), title: project.quiz.title, questions: project.quiz.questions.length, json: quizToJson(project.quiz), name: project.name === project.quiz.title ? '' : project.name, savedAt: Date.now(), setup: cleanSetup(project.setup) ?? undefined };
    library = withSaved(await loadLibrary(), entry);
    await saveLibrary(library);
    renderSaved();
    await openQuiz(entry);
  } catch (error) {
    toast((error as Error).message);
  }
}

function savedDate(at: number): string {
  const date = new Date(at);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? `today, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : date.toLocaleDateString([], { month: 'short', day: 'numeric', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

/** The Saved tab: each quiz, to open, download or delete. */
function renderSaved() {
  const list = $('savedList');
  $('savedEmpty').hidden = library.length > 0;
  list.replaceChildren(...library.map(entry => {
    const current = entry.id === draft.savedId && !!quiz;
    const open = el('button', { type: 'button', className: 'small', textContent: current ? 'Open now' : 'Open', disabled: current });
    open.setAttribute('aria-label', `Open ${entry.title}`);
    open.addEventListener('click', () => void openQuiz(entry));
    const download = el('button', { type: 'button', className: 'small', textContent: 'Download .zip' });
    download.setAttribute('aria-label', `Download ${entry.title}`);
    download.addEventListener('click', async () => {
      const saved = validateQuiz(entry.json).quiz;
      if (!saved) {
        toast('This saved quiz could not be read.');
        return;
      }
      try {
        const own = cleanSetup(entry.setup)?.settings ?? settings;
        const render = createCodeRenderer({ themeId: own.codeTheme, lineNumbers: own.lineNumbers, fontSize: own.fontSize });
        await downloadQuizZip(saved, entry.name || saved.title, own, render, images, entry.setup);
        toast('Zip downloaded. Import it in Canvas, or open it here again later.');
      } catch (error) {
        toast(`Could not make the zip: ${(error as Error).message}`);
      }
    });
    const remove = el('button', { type: 'button', className: 'small delete', textContent: 'Delete' });
    remove.setAttribute('aria-label', `Delete ${entry.title}`);
    let armed = 0;
    remove.addEventListener('click', async () => {
      // A second click within a few seconds deletes: there is no undo.
      if (Date.now() - armed > 4000) {
        armed = Date.now();
        remove.textContent = 'Delete for good?';
        remove.classList.add('armed');
        setTimeout(() => {
          remove.textContent = 'Delete';
          remove.classList.remove('armed');
        }, 4000);
        return;
      }
      library = (await loadLibrary()).filter(q => q.id !== entry.id);
      await saveLibrary(library);
      if (entry.id === draft.savedId) {
        draft.savedId = '';
        draft.keep = false;
        persistDraft();
      }
      await dropUnusedImages();
      renderSaved();
      renderSavedNote();
      toast(`Deleted “${entry.title}”.`);
    });
    return el('li', { className: current ? 'current' : '' },
      el('div', { className: 'saved-info' },
        el('span', { className: 'saved-title' }, el('strong', {}, entry.title), ...[madeByTag(entry.madeBy)].filter(t => !!t)),
        el('span', { className: 'fine' }, `${entry.questions} question${entry.questions === 1 ? '' : 's'} · ${savedDate(entry.savedAt)}${current ? ' · open now' : ''}`)),
      el('div', { className: 'saved-buttons' }, open, download, remove));
  }));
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

const SCORING_NOTES: Record<Scoring, string> = {
  each: 'Every question is worth the same. Click a question’s points in Preview to change just that one.',
  even: 'Whole points where they divide, adding up to the total. Points you set on a question in Preview stay; the rest share what is left.',
  weighted: 'Shares of the total: recall 1, conceptual 2, challenging 3, and a written answer counts twice. The chat labels each question’s difficulty; click it in Preview to change it.',
};

/** The Scoring field: the way points are given, and the points each or in all. */
function renderScoring() {
  $<HTMLSelectElement>('scoring').value = settings.scoring;
  $('eachAmount').hidden = settings.scoring !== 'each';
  $('totalAmount').hidden = settings.scoring === 'each';
  $<HTMLInputElement>('pointsPerQuestion').value = formatPoints(settings.pointsPerQuestion);
  $<HTMLInputElement>('totalPoints').value = formatPoints(settings.totalPoints);
  $('scoringNote').textContent = SCORING_NOTES[settings.scoring];
}

function scoringChanged() {
  renderScoring();
  persistSettings();
  updateExportNote();
  renderPreview();
}

function exportName(): string {
  return draft.quizName.trim() || quiz?.title || 'quiz';
}

function quizHasMath(q: Quiz): boolean {
  return q.questions.some(question => hasMath(question.question) || hasMath(question.answer ?? '') || question.options.some(o => hasMath(o[0]) || hasMath(o[2])));
}

function updateExportNote() {
  const note = $('exportNote');
  if (!quiz) {
    $('equationsField').hidden = true;
    note.textContent = draft.json.trim() ? 'Fix the problems in step 2 to export.' : '';
    return;
  }
  $('equationsField').hidden = !quizHasMath(quiz);
  const keys = new Set(quiz.questions.map(questionKey));
  const imageCount = images.filter(image => keys.has(image.questionKey)).length;
  const asks = includeNotice(quiz, settings.studentNotice);
  $('extensionLinkField').hidden = settings.studentNotice === 'never';
  // Points set by hand can add up past the total; then the quiz is worth more, and the note says so.
  const total = totalOf(questionPoints(quiz, settings));
  const over = settings.scoring !== 'each' && total > settings.totalPoints;
  note.textContent = exportSummary(quiz, exportName(), settings, imageCount) +
    (over ? ` (more than ${formatPoints(settings.totalPoints)}: the points set by hand add up past it)` : '') +
    (asks ? ' · asks students to turn on QTIQuiz Creator before they start' : '');
}

async function download() {
  if (!quiz) {
    return;
  }
  const button = $<HTMLButtonElement>('download');
  button.disabled = true;
  try {
    await downloadQuizZip(quiz, exportName(), settings, renderer(), images, setupOf(draft, settings));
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
  // A quiz from the chat is a quiz of its own: the one before stays in Saved.
  if (quiz && draft.keep) {
    void keepNow();
  }
  draft.savedId = '';
  draft.keep = true;
  draft.json = sent.json;
  draft.quizName = '';
  draft.madeBy = sent.site ? { site: sent.site, ...(sent.model ? { model: sent.model } : {}) } : undefined;
  $<HTMLTextAreaElement>('json').value = draft.json;
  $<HTMLInputElement>('quizName').value = '';
  persistDraft();
  flushDraft();
  revalidate();
  if (quiz && sent.diagrams?.length) {
    void addDiagrams(sent.diagrams, sent.site || 'the chat');
  }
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
  renderScoring();
  $<HTMLSelectElement>('allowedAttempts').value = String(settings.allowedAttempts);
  $<HTMLInputElement>('shuffleAnswers').checked = settings.shuffleAnswers;
  $<HTMLSelectElement>('equations').value = settings.equations;
  $<HTMLSelectElement>('studentNotice').value = settings.studentNotice;
  $<HTMLInputElement>('extensionLink').value = settings.extensionLink;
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
  for (const tab of document.querySelectorAll<HTMLButtonElement>('.view-tab[data-view]')) {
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
    // The same work, in a tab: not a new quiz.
    void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?continue') });
  });
  // Saved quizzes.
  library = await loadLibrary();
  onLibraryChanged(next => {
    library = next;
    renderSaved();
  });
  $('savedKeep').addEventListener('click', () => void setKeep(!draft.keep));
  $('newQuiz').addEventListener('click', () => void startNew());
  $('newQuiz2').addEventListener('click', () => void startNew());
  $('openZip').addEventListener('click', () => $<HTMLInputElement>('zipFile').click());
  $<HTMLInputElement>('zipFile').addEventListener('change', () => {
    const input = $<HTMLInputElement>('zipFile');
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      void openZip(file);
    }
  });
  $('goQuiz').addEventListener('click', () => {
    showView('quiz');
    window.scrollTo(0, 0);
  });
  narrow.addEventListener('change', () => showView(currentView));
  $('changeShortcut').addEventListener('click', () => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
  void chrome.commands?.getAll().then(commands => {
    const shortcut = commands.find(c => c.name === 'open-side-panel')?.shortcut;
    showShortcut($('shortcut'), shortcut);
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
    draft.promptEdit = text.trim() === buildPromptParts(draft).request.trim() ? '' : text;
    persistDraft();
    $('promptEdited').hidden = !promptEdited();
  });
  promptBox.addEventListener('blur', renderPrompt);
  const guidesBox = $('guidesText');
  guidesBox.addEventListener('input', () => {
    const text = guidesBox.textContent ?? '';
    draft.guidesEdit = text.trim() === buildPromptParts(draft).guides.trim() ? '' : text;
    persistDraft();
    $('promptEdited').hidden = !promptEdited();
  });
  guidesBox.addEventListener('blur', renderPrompt);
  $('promptReset').addEventListener('click', () => {
    draft.promptEdit = '';
    draft.guidesEdit = '';
    persistDraft();
    renderPrompt();
    toast('The prompt follows the settings again.');
  });
  renderKindChips();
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
        if (name === 'difficulty') {
          pickDifficulty(draft, radio.value as Difficulty);
        } else {
          (draft as unknown as Record<string, string>)[name] = radio.value;
        }
        promptChanged();
      });
    }
  }
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="planOn"]')) {
    radio.addEventListener('change', () => {
      if (radio.value === 'mine') {
        startPlan(draft);
        promptChanged();
        editPlan();
      } else {
        draft.planOn = false;
        promptChanged();
      }
    });
  }
  $('editPlan').addEventListener('click', editPlan);
  for (const id of MIX_INPUTS) {
    const input = $<HTMLInputElement>(id);
    input.addEventListener('input', () => {
      setBand(draft, Number(input.dataset.band), Number.parseInt(input.value, 10));
      $<HTMLInputElement>('numQuestions').value = draft.numQuestions;
      promptChanged();
    });
    input.addEventListener('blur', renderPrompt);
  }
  for (const box of document.querySelectorAll<HTMLInputElement>('input[name="kind"]')) {
    box.addEventListener('change', () => {
      draft.kinds = [...document.querySelectorAll<HTMLInputElement>('input[name="kind"]:checked')].map(b => b.value as QuestionKind);
      if (box.checked) {
        draft.images = imagesForKind(box.value as QuestionKind, draft.images);
        fillForm();
      }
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
  $('redoSend').addEventListener('click', () => void requestRedo());
  $('redoClear').addEventListener('click', () => {
    redoPick.clear();
    renderPreview();
  });
  $('undoEdit').addEventListener('click', () => void undoEdit());
  $('foldPreview').addEventListener('click', () => toggleFold('preview'));
  setupDeck();
  setupDrops();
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

  // step 2: the JSON stays out of sight; an answer is pasted onto the zone (or comes from the chat).
  const takePasted = (text: string) => {
    if (!text.trim()) {
      toast('The clipboard is empty. Copy the AI\'s answer first.');
      return;
    }
    const box = $<HTMLTextAreaElement>('json');
    // Pasted by hand: which chat or model wrote it is not known.
    draft.madeBy = undefined;
    box.value = text;
    box.dispatchEvent(new Event('input'));
  };
  if (/Mac|iPhone|iPad/.test(navigator.platform)) {
    $('pasteZone').querySelector('kbd')!.textContent = '⌘V';
  } else {
    $('pasteZone').querySelector('kbd')!.textContent = 'Ctrl+V';
  }
  $('pasteZone').addEventListener('paste', event => {
    event.preventDefault();
    takePasted(event.clipboardData?.getData('text/plain') ?? '');
  });
  $('pasteButton').addEventListener('click', async () => {
    try {
      takePasted(await navigator.clipboard.readText());
    } catch {
      $('pasteZone').focus();
      toast('Press ⌘V (Ctrl+V) to paste.');
    }
  });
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
  renderScoring();
  $<HTMLSelectElement>('scoring').addEventListener('change', event => {
    settings.scoring = (event.target as HTMLSelectElement).value as Scoring;
    scoringChanged();
  });
  const points = $<HTMLInputElement>('pointsPerQuestion');
  points.addEventListener('change', () => {
    settings.pointsPerQuestion = cleanPoints(points.value) ?? 1;
    scoringChanged();
  });
  const totalPoints = $<HTMLInputElement>('totalPoints');
  totalPoints.addEventListener('change', () => {
    settings.totalPoints = cleanPoints(totalPoints.value) ?? 100;
    scoringChanged();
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
  const equations = $<HTMLSelectElement>('equations');
  equations.value = settings.equations;
  equations.addEventListener('change', () => {
    settings.equations = equations.value === 'image' ? 'image' : 'latex';
    persistSettings();
  });
  const notice = $<HTMLSelectElement>('studentNotice');
  notice.value = settings.studentNotice;
  notice.addEventListener('change', () => {
    settings.studentNotice = notice.value === 'always' || notice.value === 'never' ? notice.value : 'auto';
    persistSettings();
    updateExportNote();
  });
  const link = $<HTMLInputElement>('extensionLink');
  link.value = settings.extensionLink;
  link.addEventListener('change', () => {
    const value = link.value.trim();
    if (value && !/^https:\/\/\S+$/.test(value)) {
      toast('The link to the extension needs to start with https://');
      link.value = settings.extensionLink;
      return;
    }
    settings.extensionLink = value;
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

  renderSaved();
  renderSavedNote();
  // A new tab starts a new quiz (the last one is in Saved). Not on a reload of the same tab, and not
  // when the side panel hands its work to a tab (?continue).
  const params = new URLSearchParams(location.search);
  const inTab = !!(await chrome.tabs?.getCurrent?.().catch(() => undefined));
  if (!inTab) {
    void tellPanelOpen();
  }
  // The panel's first opening in a browser session starts a new quiz too; reopened later, it goes on as it was.
  const firstInSession = typeof chrome !== 'undefined' && !!chrome.storage?.session
    && !(await chrome.storage.session.get(SESSION_STARTED_KEY))[SESSION_STARTED_KEY];
  if (firstInSession) {
    await chrome.storage.session.set({ [SESSION_STARTED_KEY]: Date.now() });
  }
  if (!inTab && firstInSession && (draft.json.trim() || draft.title.trim())) {
    await startNew(quiz && draft.keep ? 'A new session, a new quiz. Your last one is in Saved: Open goes on with it.' : 'A new quiz.');
  }
  if (inTab && !sessionStorage.getItem(TAB_STARTED_KEY)) {
    sessionStorage.setItem(TAB_STARTED_KEY, '1');
    if (!params.has('continue') && (draft.json.trim() || draft.title.trim())) {
      await startNew(quiz && draft.keep ? 'A new quiz. Your last one is in Saved.' : 'A new quiz.');
    }
  }
  if (params.has('continue')) {
    history.replaceState(null, '', location.pathname);
  }
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    // Listen first, then read: a quiz sent while this page loads is not missed.
    pendingRedo = ((await chrome.storage.session.get(REDO_KEY))[REDO_KEY] as PendingRedo | undefined) ?? null;
    imageWait = ((await chrome.storage.session.get(IMAGE_WAIT_KEY))[IMAGE_WAIT_KEY] as PendingImage | undefined) ?? null;
    chrome.storage.session.onChanged.addListener(changes => {
      if (REDO_KEY in changes) {
        pendingRedo = (changes[REDO_KEY]?.newValue as PendingRedo | undefined) ?? null;
      }
      if (IMAGE_WAIT_KEY in changes) {
        imageWait = (changes[IMAGE_WAIT_KEY]?.newValue as PendingImage | undefined) ?? null;
        renderPreview();
      }
      if (IMAGE_DONE_KEY in changes) {
        void takeChatImage(changes[IMAGE_DONE_KEY]?.newValue as ImageDone | undefined);
      }
      takeChatQuiz(changes[PANEL_KEY]?.newValue as PanelQuiz | undefined);
    });
    takeChatQuiz((await chrome.storage.session.get(PANEL_KEY))[PANEL_KEY] as PanelQuiz | undefined);
    onSettingsChanged(followSettings);
    onDraftChanged(followDraft);
  }
  document.body.dataset.ready = 'true';
  $('startTour').addEventListener('click', tour);
  $('tourTab').addEventListener('click', tour);
  // First run: the install opens the app with ?tour.
  if (new URLSearchParams(location.search).has('tour') && !localStorage.getItem(TOURED_KEY)) {
    history.replaceState(null, '', location.pathname);
    tour();
  }
}

mountPoweredBy();
void init();
