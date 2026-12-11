import './style.css';
import { createCodeRenderer, renderCodeBlock } from '@/lib/code-html';
import { LANGUAGES } from '@/lib/highlight';
import { addImage, listImages, removeImage, updateImage } from '@/lib/images';
import { buildPrompt, chatLink, CHAT_SITES, CODE_KINDS, PRESET_FIELDS, QUIZ_LANGUAGES, splitDifficulty, type ChatSite, type PromptFields, type QuestionKind } from '@/lib/prompt';
import { unattachedImages } from '@/lib/qti';
import { $, applyPageTheme, downloadQuizZip, el, exportSummary, fillSelect, PAGE_THEME_KEY, pageTheme, questionCard, renderStatusBox, setupCodeThemeSelect, toast } from '@/lib/ui';
import { EXAMPLES, exampleFor, exampleKey, exampleName } from '@/lib/examples';
import { PANEL_KEY, type ChatAnswer, type InsertPromptMessage, type PanelQuiz, type PingMessage } from '@/lib/chat-quiz';
import { loadDraft, loadPresets, loadSettings, onDraftChanged, onSettingsChanged, saveDraft, savePresets, saveSettings, type Draft, type Preset, type Settings } from '@/lib/storage';
import { questionKey, validateQuiz } from '@/lib/quiz';
import type { Quiz, QuizImage, RenderCode } from '@/lib/types';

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

function renderPrompt() {
  $('promptText').textContent = buildPrompt(draft);
  $('topicField').hidden = draft.source !== 'topic';
  $('codeLanguageField').hidden = !draft.kinds.some(kind => CODE_KINDS.includes(kind));
  const n = Math.min(100, Math.max(1, Number.parseInt(draft.numQuestions, 10) || 10));
  const [recall, conceptual, challenging] = splitDifficulty(n, draft.difficulty);
  $('difficultySplit').textContent = `${recall} recall · ${conceptual} conceptual · ${challenging} challenging`;
  renderChatHint();
}

/** Puts the draft's step 1 values into the form. */
function fillPromptForm() {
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
  const prompt = buildPrompt(draft);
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

/** The ChatGPT or Claude tab in front, next to the side panel, if there is one. */
let chatTab: { id: number; site: string } | null = null;

async function findChatTab() {
  let found: typeof chatTab = null;
  try {
    // The active tab of this window; its content script answers only on ChatGPT and Claude.
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id !== undefined) {
      const answer = (await chrome.tabs.sendMessage(tab.id, { type: 'qtiq:ping' } satisfies PingMessage)) as ChatAnswer | undefined;
      found = answer?.site ? { id: tab.id, site: answer.site } : null;
    }
  } catch {
    // Not a chat, or a chat page opened before the extension was last loaded.
  }
  chatTab = found;
  const button = $('sendToChat');
  button.hidden = !chatTab;
  button.textContent = chatTab ? `Put the prompt in this ${chatTab.site} chat` : '';
  for (const id of ['openChatGPT', 'openClaude']) {
    $(id).classList.toggle('main', !chatTab);
  }
  renderChatHint();
}

function renderChatHint() {
  const material = draft.source === 'topic' ? '' : `Attach${draft.source === 'text' ? ' or paste' : ''} your material, then send. `;
  $('chatHint').textContent = chatTab
    ? `The prompt goes into the message box of the ${chatTab.site} tab; nothing is sent until you send it. ${material}When the quiz arrives, it opens here.`
    : `${material || 'The AI writes the quiz straight away. '}The prompt is also copied, in case the site opens with an empty message box. When the reply arrives, click View questions on its code block, or paste it into step 2.`;
}

async function sendToChat() {
  const target = chatTab;
  if (!target) {
    return;
  }
  const text = buildPrompt(draft);
  let answer: ChatAnswer | undefined;
  try {
    answer = (await chrome.tabs.sendMessage(target.id, { type: 'qtiq:insert-prompt', text } satisfies InsertPromptMessage)) as ChatAnswer;
  } catch {
    answer = undefined;
  }
  if (answer?.ok) {
    toast(`The prompt is in ${target.site}. ${draft.source === 'topic' ? 'Send it' : 'Attach your material and send'}; the quiz will open here.`);
    showView('quiz');
    window.scrollTo(0, 0);
  } else {
    const copied = await copyText(text);
    toast(copied ? `Could not reach the ${target.site} message box. The prompt is copied: paste it there.` : `Could not reach the ${target.site} message box. Copy the prompt from “See the prompt”.`);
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

// ---- fold cards: Build and Preview ----

/** Folded by the person while a quiz is shown. With no quiz, Preview is always folded. */
let previewFoldedByUser = false;
let buildFoldedByUser = false;
let hadQuiz = false;

function renderFolds() {
  if (quiz && !hadQuiz) {
    previewFoldedByUser = false; // A new quiz opens the preview.
  }
  hadQuiz = !!quiz;
  const previewFolded = !quiz || previewFoldedByUser;
  const buildFolded = buildFoldedByUser && !previewFolded; // Never both.
  const n = quiz?.questions.length ?? 0;
  for (const [panel, strip, folded] of [
    [$('panelBuild'), $<HTMLButtonElement>('foldBuild'), buildFolded],
    [$('panelPreview'), $<HTMLButtonElement>('foldPreview'), previewFolded],
  ] as const) {
    panel.classList.toggle('folded', folded);
    strip.setAttribute('aria-expanded', String(!folded));
    // Without a quiz there is nothing to show, and Build has to stay open.
    strip.setAttribute('aria-disabled', String(!quiz));
  }
  $('view-quiz').classList.toggle('preview-folded', previewFolded);
  $('previewNote').textContent = quiz ? `${n} question${n === 1 ? '' : 's'}` : 'Paste a quiz to see it';
  $('foldPreview').title = !quiz ? 'Paste a quiz in step 2 to see the preview' : previewFolded ? 'Show the preview' : 'Fold the preview';
  $('foldBuild').title = !quiz ? '' : buildFolded ? 'Show the quiz settings' : 'Fold the quiz settings to widen the preview';
}

function toggleFold(which: 'build' | 'preview') {
  if (!quiz) {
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

function renderPreview() {
  const list = $('questions');
  list.replaceChildren();
  $('previewEmpty').hidden = !!quiz;
  $('previewCount').textContent = quiz ? `${quiz.questions.length} questions` : '';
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

  if (!quiz) {
    return;
  }
  const render = renderer();
  const language = settings.defaultLanguage;
  quiz.questions.forEach((question, index) => {
    const key = questionKey(question);
    const attached = images.filter(image => image.questionKey === key);

    const { item, head } = questionCard(question, index, render, language, attached.map(image => ({ src: imageUrl(image), alt: image.alt })));

    const add = el('button', { type: 'button', className: 'small', textContent: 'Add image' });
    add.dataset.question = String(index + 1);
    add.addEventListener('click', () => {
      pendingImageKey = key;
      $<HTMLInputElement>('imageFile').click();
    });

    head.append(add);
    if (attached.length) {
      head.after(el('div', { className: 'images' }, ...attached.map(imageCard)));
    }
    list.append(item);
  });
}

function revalidate() {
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
  draft.json = sent.json;
  draft.quizName = '';
  $<HTMLTextAreaElement>('json').value = draft.json;
  $<HTMLInputElement>('quizName').value = '';
  persistDraft();
  flushDraft();
  revalidate();
  showView('quiz');
  previewFoldedByUser = false;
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
    toast((await copyText(buildPrompt(draft))) ? 'Prompt copied.' : 'Could not copy. Select the prompt and copy it yourself.');
  });
  for (const id of ['openChatGPT', 'openClaude']) {
    const button = $(id);
    button.addEventListener('click', () => void openChat(button.dataset.site as ChatSite));
  }
  $('sendToChat').addEventListener('click', () => void sendToChat());
  $('foldBuild').addEventListener('click', () => toggleFold('build'));
  $('foldPreview').addEventListener('click', () => toggleFold('preview'));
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
    chrome.storage.session.onChanged.addListener(changes => takeChatQuiz(changes[PANEL_KEY]?.newValue as PanelQuiz | undefined));
    takeChatQuiz((await chrome.storage.session.get(PANEL_KEY))[PANEL_KEY] as PanelQuiz | undefined);
    onSettingsChanged(followSettings);
    onDraftChanged(followDraft);
  }
  document.body.dataset.ready = 'true';
}

void init();
