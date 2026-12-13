// Settings and the draft quiz live in chrome.storage.local. Outside the extension
// (a plain page during development) they fall back to localStorage.
import { cleanPlan, DEFAULT_PROMPT_FIELDS, QUESTION_KINDS, type PresetValues, type PromptFields } from './prompt';
import { DEFAULT_THEME_ID } from './themes';
import type { QuizSource } from './chat-quiz';
import type { Scoring } from './scoring';

export interface Settings {
  codeTheme: string;
  lineNumbers: boolean;
  fontSize: number;
  defaultLanguage: string;
  /** How points are given: the same each, a total split evenly, or a total weighted by difficulty (see lib/scoring). */
  scoring: Scoring;
  pointsPerQuestion: number;
  totalPoints: number;
  allowedAttempts: number;
  shuffleAnswers: boolean;
  /** How equations go to Canvas: LaTeX for its MathJax, or its equation images. */
  equations: 'latex' | 'image';
  /** When the quiz asks students to turn on the extension before they start. */
  studentNotice: 'auto' | 'always' | 'never';
  /** Where students get the extension; the Chrome Web Store when empty. */
  extensionLink: string;
}

export interface Draft extends PromptFields {
  json: string;
  quizName: string;
  snippetCode: string;
  snippetLanguage: string;
  /** The prompt as the teacher rewrote it by hand; empty means the one built from the settings. */
  promptEdit: string;
  /** The guides as the teacher rewrote them; empty means the built-in ones. */
  guidesEdit: string;
  /** The saved quiz (see library) this draft's quiz is kept as; empty until it is first saved. */
  savedId: string;
  /** False once the teacher said not to keep this quiz in the browser. */
  keep: boolean;
  /** The chat and model that wrote the quiz, when it came from a chat beside the app. */
  madeBy?: QuizSource;
}

export const DEFAULT_SETTINGS: Settings = {
  codeTheme: DEFAULT_THEME_ID,
  lineNumbers: false,
  fontSize: 14,
  defaultLanguage: 'python',
  scoring: 'each',
  pointsPerQuestion: 1,
  totalPoints: 100,
  allowedAttempts: 1,
  shuffleAnswers: false,
  equations: 'latex',
  studentNotice: 'auto',
  extensionLink: '',
};

export const DEFAULT_DRAFT: Draft = {
  ...DEFAULT_PROMPT_FIELDS,
  json: '',
  quizName: '',
  snippetCode: 'def average(numbers):\n    """Return the mean of a list."""\n    if not numbers:\n        return 0\n    return sum(numbers) / len(numbers)\n\nprint(average([3, 4, 5]))  # 4.0',
  snippetLanguage: 'auto',
  promptEdit: '',
  guidesEdit: '',
  savedId: '',
  keep: true,
};

const KEYS = { settings: 'qtiq:settings', draft: 'qtiq:draft', presets: 'qtiq:presets' } as const;
const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local;

async function read<T extends object>(key: string, defaults: T): Promise<T> {
  let stored: unknown;
  if (hasChromeStorage()) {
    stored = (await chrome.storage.local.get(key))[key];
  } else {
    const raw = localStorage.getItem(key);
    stored = raw ? JSON.parse(raw) : undefined;
  }
  return { ...defaults, ...(stored && typeof stored === 'object' ? stored : {}) };
}

async function write(key: string, value: object): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [key]: value });
  } else {
    localStorage.setItem(key, JSON.stringify(value));
  }
}

export const loadSettings = () => read(KEYS.settings, DEFAULT_SETTINGS);
export const saveSettings = (settings: Settings) => write(KEYS.settings, settings);

/** Calls back when another page (the full page or the side panel) saves the settings. */
export function onSettingsChanged(callback: (settings: Settings) => void) {
  if (!hasChromeStorage()) {
    return;
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    const next = changes[KEYS.settings]?.newValue;
    if (area === 'local' && next && typeof next === 'object') {
      callback({ ...DEFAULT_SETTINGS, ...next });
    }
  });
}
const ALLOWED = {
  source: ['files', 'topic', 'text'],
  difficulty: ['recall', 'balanced', 'challenging', 'custom'],
  openLength: ['short', 'essay'],
  level: ['intro', 'intermediate', 'advanced'],
  images: ['none', 'diagrams', 'pictures'],
  kinds: QUESTION_KINDS.map(k => k.value),
} as const;

/** Keeps a draft saved by an older version, or edited by hand, from breaking step 1. */
export function cleanDraft(draft: Draft): Draft {
  const clean = { ...draft };
  for (const key of ['source', 'difficulty', 'level', 'images', 'openLength'] as const) {
    if (!(ALLOWED[key] as readonly string[]).includes(clean[key])) {
      (clean as Record<string, unknown>)[key] = DEFAULT_DRAFT[key];
    }
  }
  const kinds = Array.isArray(clean.kinds) ? clean.kinds.filter(k => (ALLOWED.kinds as readonly string[]).includes(k)) : [];
  clean.kinds = kinds.length ? kinds : [...DEFAULT_DRAFT.kinds];
  if (typeof clean.keep !== 'boolean') {
    clean.keep = true;
  }
  clean.plan = cleanPlan(clean.plan);
  clean.planOn = clean.planOn === true && clean.plan.length > 0;
  const mix = clean.customMix as unknown;
  if (!Array.isArray(mix) || mix.length !== 3 || !mix.every(n => Number.isInteger(n) && n >= 0 && n <= 100)) {
    clean.customMix = [...DEFAULT_DRAFT.customMix];
  }
  for (const key of ['title', 'description', 'topic', 'focus', 'numQuestions', 'numOptions', 'numOpen', 'codeLanguage', 'quizLanguage', 'extra', 'promptEdit', 'guidesEdit', 'savedId'] as const) {
    if (typeof clean[key] !== 'string') {
      clean[key] = DEFAULT_DRAFT[key];
    }
  }
  return clean;
}

export const loadDraft = async () => cleanDraft(await read(KEYS.draft, DEFAULT_DRAFT));
export const saveDraft = (draft: Draft) => write(KEYS.draft, draft);

/** Calls back when another page (a side panel or a tab) saves the draft. */
export function onDraftChanged(callback: (draft: Draft) => void) {
  if (!hasChromeStorage()) {
    return;
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    const next = changes[KEYS.draft]?.newValue;
    if (area === 'local' && next && typeof next === 'object') {
      callback(cleanDraft({ ...DEFAULT_DRAFT, ...next }));
    }
  });
}

export interface Preset {
  name: string;
  values: PresetValues;
}

export async function loadPresets(): Promise<Preset[]> {
  const { list } = await read<{ list: Preset[] }>(KEYS.presets, { list: [] });
  return Array.isArray(list) ? list : [];
}

export const savePresets = (list: Preset[]) => write(KEYS.presets, { list });

// ---- saved quizzes: every quiz made is kept in the browser until the teacher deletes it ----

/** Everything around a quiz: how it was described (step 1), the prompt, and how it exports. */
export interface SavedSetup {
  fields: PromptFields & { promptEdit: string; guidesEdit: string };
  settings: Settings;
}

export function setupOf(draft: Draft, settings: Settings): SavedSetup {
  const fields = Object.fromEntries(Object.keys(DEFAULT_PROMPT_FIELDS).map(key => [key, structuredClone(draft[key as keyof PromptFields])]));
  return { fields: { ...(fields as unknown as PromptFields), promptEdit: draft.promptEdit, guidesEdit: draft.guidesEdit }, settings: { ...settings } };
}

/** A setup read back (from storage or a zip), with anything missing or wrong put to the defaults. */
export function cleanSetup(raw: unknown): SavedSetup | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const { fields, settings } = raw as { fields?: unknown; settings?: unknown };
  const draft = cleanDraft({ ...DEFAULT_DRAFT, ...(fields && typeof fields === 'object' ? fields : {}) } as Draft);
  const clean: Settings = { ...DEFAULT_SETTINGS };
  if (settings && typeof settings === 'object') {
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      const value = (settings as Record<string, unknown>)[key];
      if (typeof value === typeof DEFAULT_SETTINGS[key]) {
        (clean as unknown as Record<string, unknown>)[key] = value;
      }
    }
  }
  return setupOf(draft, clean);
}

export interface SavedQuiz {
  id: string;
  title: string;
  questions: number;
  /** The quiz JSON, as in step 2. */
  json: string;
  /** The export name, if one was set. */
  name: string;
  savedAt: number;
  /** Step 1, the prompt and the export settings, as they were. */
  setup?: SavedSetup;
  /** The chat and model that wrote it (see Draft). */
  madeBy?: QuizSource;
}

const LIBRARY_KEY = 'qtiq:library';
/** Enough for a term or two; the oldest go first. */
export const MAX_SAVED = 200;

export async function loadLibrary(): Promise<SavedQuiz[]> {
  const { list } = await read<{ list: SavedQuiz[] }>(LIBRARY_KEY, { list: [] });
  return Array.isArray(list) ? list.filter(q => q && typeof q.id === 'string' && typeof q.json === 'string') : [];
}

export const saveLibrary = (list: SavedQuiz[]) => write(LIBRARY_KEY, { list });

/** The list with this quiz in it (replacing its older copy), newest first. */
export function withSaved(list: SavedQuiz[], entry: SavedQuiz): SavedQuiz[] {
  return [entry, ...list.filter(q => q.id !== entry.id)].sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_SAVED);
}

export function onLibraryChanged(callback: (list: SavedQuiz[]) => void) {
  if (!hasChromeStorage()) {
    return;
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && LIBRARY_KEY in changes) {
      const list = (changes[LIBRARY_KEY]?.newValue as { list?: SavedQuiz[] } | undefined)?.list;
      callback(Array.isArray(list) ? list : []);
    }
  });
}
