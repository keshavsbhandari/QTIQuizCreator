// Settings and the draft quiz live in chrome.storage.local. Outside the extension
// (a plain page during development) they fall back to localStorage.
import { DEFAULT_PROMPT_FIELDS, type PresetValues, type PromptFields } from './prompt';
import { DEFAULT_THEME_ID } from './themes';

export interface Settings {
  codeTheme: string;
  lineNumbers: boolean;
  fontSize: number;
  defaultLanguage: string;
  pointsPerQuestion: number;
  allowedAttempts: number;
  shuffleAnswers: boolean;
}

export interface Draft extends PromptFields {
  json: string;
  quizName: string;
  snippetCode: string;
  snippetLanguage: string;
  /** The prompt as the teacher rewrote it by hand; empty means the one built from the settings. */
  promptEdit: string;
}

export const DEFAULT_SETTINGS: Settings = {
  codeTheme: DEFAULT_THEME_ID,
  lineNumbers: false,
  fontSize: 14,
  defaultLanguage: 'python',
  pointsPerQuestion: 1,
  allowedAttempts: 1,
  shuffleAnswers: false,
};

export const DEFAULT_DRAFT: Draft = {
  ...DEFAULT_PROMPT_FIELDS,
  json: '',
  quizName: '',
  snippetCode: 'def average(numbers):\n    """Return the mean of a list."""\n    if not numbers:\n        return 0\n    return sum(numbers) / len(numbers)\n\nprint(average([3, 4, 5]))  # 4.0',
  snippetLanguage: 'auto',
  promptEdit: '',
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
  difficulty: ['recall', 'balanced', 'challenging'],
  level: ['intro', 'intermediate', 'advanced'],
  kinds: ['concepts', 'scenario', 'definitions', 'code-output', 'find-bug', 'complete-code'],
} as const;

/** Keeps a draft saved by an older version, or edited by hand, from breaking step 1. */
export function cleanDraft(draft: Draft): Draft {
  const clean = { ...draft };
  for (const key of ['source', 'difficulty', 'level'] as const) {
    if (!(ALLOWED[key] as readonly string[]).includes(clean[key])) {
      (clean as Record<string, unknown>)[key] = DEFAULT_DRAFT[key];
    }
  }
  const kinds = Array.isArray(clean.kinds) ? clean.kinds.filter(k => (ALLOWED.kinds as readonly string[]).includes(k)) : [];
  clean.kinds = kinds.length ? kinds : [...DEFAULT_DRAFT.kinds];
  for (const key of ['title', 'description', 'topic', 'focus', 'numQuestions', 'numOptions', 'codeLanguage', 'quizLanguage', 'extra', 'promptEdit'] as const) {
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
