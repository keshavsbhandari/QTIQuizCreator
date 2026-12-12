// Finding quiz JSON in ChatGPT, Claude and Gemini replies. Used by the content script; kept free of
// page code so it can be tested on its own.

import { parseQuizJSON } from './quiz';

/** Sent from a chat page to the background when "View questions" is clicked. */
export interface ViewQuizMessage {
  type: 'qtiq:view-quiz';
  json: string;
  /** Where the quiz came from, shown in the side panel ("ChatGPT", "Claude"). */
  site: string;
  /** Sent by itself, not from a click: the panel is already open and Chrome would not open it anyway. */
  auto?: boolean;
  /** Rewritten questions to swap into the quiz shown, not a whole new quiz. */
  update?: boolean;
  /** The diagrams that came after the quiz in the same reply, by question number. */
  diagrams?: QuizDiagram[];
  /** The model that wrote it, as the chat page names it (see modelLabel). */
  model?: string;
}

/** A diagram from a quiz reply: one code block of SVG (asked for as ```xml) whose first line is <!-- question N -->. */
export interface QuizDiagram {
  number: number;
  svg: string;
}

/** The question number an SVG block is marked for, or 0. */
export function diagramNumber(text: string): number {
  const n = Number(text.match(/<!--\s*question\s+(\d{1,3})\s*-->/i)?.[1] ?? 0);
  return Number.isInteger(n) ? n : 0;
}

/** From the app to a chat tab: which chat is this? The tab answers with its ChatAnswer. */
export interface PingMessage {
  type: 'qtiq:ping';
}

/** From the app to a chat tab: put this prompt in the message box (the person sends it). */
export interface InsertPromptMessage {
  type: 'qtiq:insert-prompt';
  text: string;
  /** Send it too, not only put it in the box: for pictures asked for one after another. */
  send?: boolean;
  /** A picture or diagram is coming for this question, not a quiz: images in the reply get a button. */
  expect?: { kind: 'picture' | 'diagram'; label: string };
}

/** Which questions a redo request asked the chat to rewrite, by their text, until the answer comes back. */
export interface PendingRedo {
  /** The questions asked to be rewritten. */
  keys: string[];
  at: number;
  /** A new question asked for, to go after this one ('' for the start of the quiz). */
  add?: { afterKey: string };
}

export const REDO_KEY = 'qtiq:redo';

export interface ChatAnswer {
  site: string;
  ok?: boolean;
  /** Whether it was sent, when asked to send it. */
  sent?: boolean;
}

/** A quiz sent from a chat reply, kept in chrome.storage.session under PANEL_KEY until the app takes it. */
export interface PanelQuiz {
  json: string;
  site: string;
  /** When it was sent, so the app takes each quiz once. */
  at: number;
  /** Rewritten questions for the quiz shown (see ViewQuizMessage). */
  update?: boolean;
  diagrams?: QuizDiagram[];
  model?: string;
}

/** Sent by the background to an open side panel, over its port: close yourself. */
export const CLOSE_PANEL = 'qtiq:close-panel';

export const PANEL_KEY = 'qtiq:panel';

/**
 * The user's own messages, on each site (checked live, see VeilPrompt's adapters): they hold the
 * prompt, whose example JSON is not a quiz. Code blocks anywhere else count, so a change to how a
 * site marks its replies does not hide the button.
 */
export const USER_SELECTOR =
  '[data-user-message-bubble], [data-message-author-role="user"], article[data-turn="user"], [data-testid="user-message"], user-query';

export const SITE_NAMES: Record<string, string> = {
  'chatgpt.com': 'ChatGPT',
  'chat.openai.com': 'ChatGPT',
  'claude.ai': 'Claude',
  'gemini.google.com': 'Gemini',
};

/** Whether a tab's address is one of the chat sites. */
export function isChatUrl(url: string | undefined): boolean {
  try {
    return !!url && new URL(url).protocol === 'https:' && new URL(url).hostname in SITE_NAMES;
  } catch {
    return false;
  }
}

export interface FoundQuiz {
  title: string;
  questions: number;
  /** Rewritten questions for a quiz (see buildRedoPrompt), not a quiz of its own. */
  update: boolean;
  /** How many questions say a diagram comes with them: the reply goes on after the JSON until they have. */
  diagrams: number;
}

/**
 * The quiz in a code block's text, or null when it is not one: not JSON yet (still streaming),
 * not shaped like a quiz, or the example from the prompt itself.
 */
export function quizInText(text: string): FoundQuiz | null {
  if (!text.includes('"questions"') || !(text.includes('"options"') || text.includes('"answer"'))) {
    return null;
  }
  let data: unknown;
  try {
    data = parseQuizJSON(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }
  const { title, questions, update } = data as { title?: unknown; questions?: unknown; update?: unknown };
  if (!Array.isArray(questions) || questions.length === 0) {
    return null;
  }
  const isExample = questions.some(q => {
    const question = (q as { question?: unknown } | null)?.question;
    return question === 'Question text';
  });
  if (isExample) {
    return null;
  }
  const diagrams = questions.filter(q => (q as { image?: { type?: unknown } } | null)?.image?.type === 'diagram').length;
  return { title: typeof title === 'string' ? title : '', questions: questions.length, update: update === true, diagrams };
}

// ---- which chat and model wrote a quiz ----

/** Where a quiz came from, shown as a tag on it: "ChatGPT · GPT-5 Thinking". */
export interface QuizSource {
  site: string;
  model?: string;
}

/**
 * Where each chat page names the model it is using: ChatGPT puts it on each reply (a slug such as
 * "gpt-5-thinking"), and all three show it on their model picker. The first that has a name wins.
 */
export const MODEL_SELECTORS: Record<string, { reply?: string; attribute?: string; picker: string[]; modes?: string[] }> = {
  ChatGPT: {
    reply: '[data-message-model-slug]',
    attribute: 'data-message-model-slug',
    picker: ['[data-testid="model-switcher-dropdown-button"]', 'button[aria-label^="Model selector"]'],
    // The composer's Think switch (a free account shows no model at all, only this).
    modes: ['form button[aria-pressed="true"]'],
  },
  Gemini: {
    picker: ['button[aria-label^="Open mode picker"]', '[data-test-id="bard-mode-menu-button"]', 'button.gds-mode-switch-button', '.input-area-switch-label', '[data-test-id="logo-pill-label-container"]'],
  },
  Claude: {
    // Its picker shows the model and its effort on two lines: "Opus 5.5" / "Medium".
    picker: ['[data-testid="model-selector-dropdown"]', 'button[aria-label^="Model:"]'],
  },
};

const capital = (word: string) => word ? word[0]!.toUpperCase() + word.slice(1) : word;

/**
 * The model a chat named, made short and readable for a tag: "gpt-5-thinking" becomes "GPT-5 Thinking",
 * "o3-pro" "o3 Pro", a picker's "ChatGPT 5 Thinking" "GPT-5 Thinking". Undefined when there is none.
 */
export function modelLabel(raw: string | null | undefined, site: string): string | undefined {
  // A picker's lines are the model and its mode ("Opus 5.5" / "Medium"): one tag, "Opus 5.5 · Medium".
  const text = (raw ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 2).join(' · ');
  if (!text) {
    return undefined;
  }
  let label: string;
  if (/^[a-z0-9][a-z0-9.]*(-[a-z0-9.]+)*$/.test(text) && /[-\d]/.test(text)) {
    // A slug, as ChatGPT puts on its replies.
    const [first = '', ...rest] = text.split('-');
    const head = first === 'gpt' && rest.length ? `GPT-${rest.shift()}` : first === 'gpt' ? 'GPT' : first;
    label = [head, ...rest.map(capital)].join(' ');
  } else {
    label = text.replace(/\s+/g, ' ');
    // The picker repeats the chat's own name: "ChatGPT 5 Thinking", "Gemini 2.5 Pro".
    const name = new RegExp(`^${site}\\s+`, 'i');
    if (name.test(label)) {
      label = label.replace(name, '');
      if (site === 'ChatGPT' && /^\d/.test(label)) {
        label = `GPT-${label}`;
      }
    }
  }
  label = label.replace(/[<>]/g, '').trim().slice(0, 40).trim();
  return label && label.toLowerCase() !== site.toLowerCase() ? label : undefined;
}

/** The tag's text: the chat, and the model when it is known. */
export function sourceTag(source: QuizSource | null | undefined): string {
  if (!source?.site) {
    return '';
  }
  return source.model ? `${source.site} · ${source.model}` : source.site;
}
