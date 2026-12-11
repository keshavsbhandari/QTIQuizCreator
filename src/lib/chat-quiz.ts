// Finding quiz JSON in ChatGPT and Claude replies. Used by the content script; kept free of
// page code so it can be tested on its own.

import { parseQuizJSON } from './quiz';

/** Sent from a chat page to the background when "View questions" is clicked. */
export interface ViewQuizMessage {
  type: 'qtiq:view-quiz';
  json: string;
  /** Where the quiz came from, shown in the side panel ("ChatGPT", "Claude"). */
  site: string;
}

/** What the side panel shows, kept in chrome.storage.session under PANEL_KEY. */
export interface PanelQuiz {
  json: string;
  site: string;
  /** When it was sent, so the panel can tell a new quiz from the one it shows. */
  at: number;
}

export const PANEL_KEY = 'qtiq:panel';
/** A quiz the side panel hands to the full page ("Open in editor"), in chrome.storage.local. */
export const INCOMING_KEY = 'qtiq:incoming';

export interface IncomingQuiz {
  json: string;
  at: number;
}

/**
 * The user's own messages, on each site (checked live, see VeilPrompt's adapters): they hold the
 * prompt, whose example JSON is not a quiz. Code blocks anywhere else count, so a change to how a
 * site marks its replies does not hide the button.
 */
export const USER_SELECTOR =
  '[data-user-message-bubble], [data-message-author-role="user"], article[data-turn="user"], [data-testid="user-message"]';

export const SITE_NAMES: Record<string, string> = {
  'chatgpt.com': 'ChatGPT',
  'chat.openai.com': 'ChatGPT',
  'claude.ai': 'Claude',
};

export interface FoundQuiz {
  title: string;
  questions: number;
}

/**
 * The quiz in a code block's text, or null when it is not one: not JSON yet (still streaming),
 * not shaped like a quiz, or the example from the prompt itself.
 */
export function quizInText(text: string): FoundQuiz | null {
  if (!text.includes('"questions"') || !text.includes('"options"')) {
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
  const { title, questions } = data as { title?: unknown; questions?: unknown };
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
  return { title: typeof title === 'string' ? title : '', questions: questions.length };
}
