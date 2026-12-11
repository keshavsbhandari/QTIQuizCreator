import './style.css';
import { createCodeRenderer, renderCodeBlock } from '@/lib/code-html';
import { LANGUAGES } from '@/lib/highlight';
import { addImage, listImages, removeImage, updateImage } from '@/lib/images';
import { buildPrompt, chatLink, CHAT_SITES, CODE_KINDS, PRESET_FIELDS, QUIZ_LANGUAGES, splitDifficulty, type ChatSite, type PromptFields, type QuestionKind } from '@/lib/prompt';
import { buildQtiZip, renderQuestionHtml, toFileName, unattachedImages } from '@/lib/qti';
import { formatRichText } from '@/lib/richtext';
import { loadDraft, loadPresets, loadSettings, saveDraft, savePresets, saveSettings, type Draft, type Preset, type Settings } from '@/lib/storage';
import { CODE_THEMES } from '@/lib/themes';
import { questionKey, validateQuiz } from '@/lib/quiz';
import type { Quiz, QuizImage, RenderCode } from '@/lib/types';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---- page appearance (Auto / Light / Dark), kept in localStorage like BetterColab ----

const PAGE_THEME_KEY = 'qtiq:page-theme';
function applyPageTheme(value: string) {
  if (value === 'light' || value === 'dark') {
    document.documentElement.dataset.theme = value;
  } else {
    delete document.documentElement.dataset.theme;
  }
}
const pageTheme = localStorage.getItem(PAGE_THEME_KEY) ?? 'auto';
applyPageTheme(pageTheme);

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

let toastTimer: number | undefined;
function toast(message: string) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 2200);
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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props) as HTMLElementTagNameMap[K];
  node.append(...children);
  return node;
}

// ---- views ----

function showView(view: string) {
  for (const tab of document.querySelectorAll<HTMLButtonElement>('.view-tab')) {
    if (tab.dataset.view === view) {
      tab.setAttribute('aria-current', 'page');
    } else {
      tab.removeAttribute('aria-current');
    }
  }
  for (const section of document.querySelectorAll<HTMLElement>('main > .view')) {
    section.hidden = section.id !== `view-${view}`;
  }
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
  $('chatHint').textContent = draft.source === 'topic'
    ? 'The AI writes the quiz straight away. The prompt is also copied, in case the site opens with an empty message box. Copy the reply with the Copy button on its code block and paste it into step 2.'
    : `Attach${draft.source === 'text' ? ' or paste' : ''} your material in the chat. The prompt is also copied, in case the site opens with an empty message box. Copy the reply with the Copy button on its code block and paste it into step 2.`;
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
  select.replaceChildren(
    el('option', { value: '', textContent: presets.length ? 'Saved settings…' : 'No saved settings yet' }),
    ...presets.map(p => el('option', { value: p.name, textContent: p.name })),
  );
  select.value = selected;
  $('deletePreset').hidden = !selected;
}

function applyPreset(name: string) {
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

// ---- step 2: validation and preview ----

function renderStatus() {
  const status = $('status');
  status.className = 'status';
  status.replaceChildren();
  if (!draft.json.trim()) {
    return;
  }
  if (quiz) {
    status.classList.add('ok');
    const n = quiz.questions.length;
    status.textContent = `Ready: “${quiz.title}”, ${n} question${n === 1 ? '' : 's'}.`;
    return;
  }
  status.classList.add('bad');
  const shown = problems.slice(0, 8);
  status.append(
    el('strong', {}, problems.length === 1 ? 'Fix this before exporting:' : `Fix these ${problems.length} problems before exporting:`),
    el('ul', {}, ...shown.map(p => el('li', {}, p))),
  );
  if (problems.length > shown.length) {
    status.append(el('div', {}, `…and ${problems.length - shown.length} more.`));
  }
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

function renderPreview() {
  const list = $('questions');
  list.replaceChildren();
  $('previewEmpty').hidden = !!quiz;
  $('previewCount').textContent = quiz ? `${quiz.questions.length} questions` : '';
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

    const body = el('div', { className: 'canvas-html' });
    // The same HTML the export writes, except images point at local copies.
    body.innerHTML = renderQuestionHtml(question, render, language, attached.map(image => ({ src: imageUrl(image), alt: image.alt })));

    const answers = el('ul', { className: 'answers' });
    for (const [text, marker, feedback] of question.options) {
      const item = el('li', { className: marker === '*' ? 'answer correct' : 'answer' });
      const content = el('div', { className: 'canvas-html' });
      content.innerHTML = formatRichText(text, render, language);
      item.append(content);
      if (feedback.trim()) {
        const fb = el('div', { className: 'feedback canvas-html' });
        fb.innerHTML = formatRichText(feedback, render, language);
        item.append(fb);
      }
      if (marker === '*') {
        item.setAttribute('aria-label', 'Correct answer');
      }
      answers.append(item);
    }

    const add = el('button', { type: 'button', className: 'small', textContent: 'Add image' });
    add.dataset.question = String(index + 1);
    add.addEventListener('click', () => {
      pendingImageKey = key;
      $<HTMLInputElement>('imageFile').click();
    });

    list.append(el('li', { className: 'question' },
      el('div', { className: 'question-head' }, el('span', {}, `Question ${index + 1}`), add),
      body,
      ...(attached.length ? [el('div', { className: 'images' }, ...attached.map(imageCard))] : []),
      answers,
    ));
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
  const total = quiz.questions.length * settings.pointsPerQuestion;
  const keys = new Set(quiz.questions.map(questionKey));
  const imageCount = images.filter(image => keys.has(image.questionKey)).length;
  note.textContent = `${toFileName(exportName())}.zip · ${quiz.questions.length} questions · ${total} points` +
    (imageCount ? ` · ${imageCount} image${imageCount === 1 ? '' : 's'}` : '');
}

async function download() {
  if (!quiz) {
    return;
  }
  const button = $<HTMLButtonElement>('download');
  button.disabled = true;
  try {
    const bytes = await buildQtiZip(quiz, exportName(), {
      renderCode: renderer(),
      defaultLanguage: settings.defaultLanguage,
      pointsPerQuestion: settings.pointsPerQuestion,
      allowedAttempts: settings.allowedAttempts,
      shuffleAnswers: settings.shuffleAnswers,
      images,
    });
    const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
    const link = el('a', { href: url, download: `${toFileName(exportName())}.zip` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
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

// ---- wiring ----

function fillSelect(select: HTMLSelectElement, options: { value: string; label: string }[], value: string) {
  select.replaceChildren(...options.map(o => el('option', { value: o.value, textContent: o.label })));
  select.value = value;
}

function setupCodeThemeSelect(select: HTMLSelectElement) {
  const group = (label: string, dark: boolean) =>
    el('optgroup', { label }, ...CODE_THEMES.filter(t => t.dark === dark).map(t => el('option', { value: t.id, textContent: t.label })));
  select.replaceChildren(group('Light', false), group('Dark', true));
  select.value = settings.codeTheme;
}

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
  const pageThemeSelect = $<HTMLSelectElement>('pageTheme');
  pageThemeSelect.value = pageTheme;
  pageThemeSelect.addEventListener('change', () => {
    localStorage.setItem(PAGE_THEME_KEY, pageThemeSelect.value);
    applyPageTheme(pageThemeSelect.value);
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
    presetName.value = $<HTMLSelectElement>('preset').value;
    presetName.focus();
  });
  const confirmPreset = async () => {
    const name = presetName.value.trim();
    if (!name) {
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
  setupCodeThemeSelect($('codeTheme'));
  setupCodeThemeSelect($('snippetTheme'));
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
  document.body.dataset.ready = 'true';
}

void init();
