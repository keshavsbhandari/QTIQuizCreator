import { quizInText, SITE_NAMES, USER_SELECTOR, type ChatAnswer, type FoundQuiz, type InsertPromptMessage, type PingMessage, type ViewQuizMessage } from '@/lib/chat-quiz';

// On ChatGPT, Claude and Gemini: the side panel puts its prompt in this page's message box, and the
// quiz in the reply that follows goes to the panel by itself. From then on, in that conversation, each
// code block holding a quiz gets a "View questions" button ("Update questions" for rewritten ones).
// Chats the app never wrote into get no buttons.
export default defineContentScript({
  matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*'],
  runAt: 'document_idle',
  main() {
    const site = SITE_NAMES[location.hostname] ?? 'the chat';
    const buttons = new QuizButtons(site);
    buttons.start();
    chrome.runtime.onMessage.addListener((message: PingMessage | InsertPromptMessage, _sender, reply: (answer: ChatAnswer) => void) => {
      if (message?.type === 'qtiq:ping') {
        reply({ site });
      } else if (message?.type === 'qtiq:insert-prompt' && typeof message.text === 'string') {
        void insertPrompt(message.text).then(ok => {
          if (ok) {
            buttons.awaitReply();
          }
          reply({ site, ok });
        });
        return true;
      }
      return undefined;
    });
  },
});

const STYLE = `
  :host { all: initial; }
  .layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
  button {
    position: absolute; top: 0; left: 0; pointer-events: auto;
    display: inline-flex; align-items: center; gap: 7px;
    height: 32px; padding: 0 13px 0 10px; border: none; border-radius: 16px;
    background: #534ab7; color: #fff; cursor: pointer;
    font: 600 13px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.25), 0 0 0 1px rgb(255 255 255 / 0.12);
    white-space: nowrap;
  }
  button:hover { background: #4239a3; }
  button:focus-visible { outline: 2px solid #a8a0f5; outline-offset: 2px; }
  button[hidden] { display: none; }
  button.stale { background: #8a3b3b; }
  svg { width: 16px; height: 16px; flex: none; }
`;

const ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5l1.5 1.5 2.5-3M2.5 11l1.5 1.5 2.5-3M9 4.5h4.5M9 11h4.5"/></svg>';

// ---- the message box ----

const COMPOSERS = [
  '#prompt-textarea', 'form div.ProseMirror[contenteditable="true"]', 'div.ProseMirror[contenteditable="true"]',
  'rich-textarea .ql-editor[contenteditable="true"]', '[contenteditable="true"][role="textbox"]', 'form textarea',
];

/** The conversations of this tab the app wrote into (their paths), kept while the tab is open. */
const OURS_KEY = 'qtiq:conversations';

function ourConversations(): string[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(OURS_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

function setOurConversations(paths: string[]) {
  try {
    sessionStorage.setItem(OURS_KEY, JSON.stringify([...new Set(paths)].slice(-50)));
  } catch {
    // Storage may be off; the buttons then last only until the page reloads.
  }
}

function findComposer(): HTMLElement | null {
  for (const selector of COMPOSERS) {
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      if (element.offsetParent !== null && !element.closest(USER_SELECTOR)) {
        return element;
      }
    }
  }
  return null;
}

const tick = () => new Promise(resolve => setTimeout(resolve, 30));
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Adds the prompt at the end of the message box, through the editor's own input handling so the page
 * sends what it shows. It never sends: the person attaches their material and sends it.
 */
async function insertPrompt(text: string): Promise<boolean> {
  const composer = findComposer();
  if (!composer) {
    return false;
  }
  if (composer instanceof HTMLTextAreaElement) {
    const value = composer.value.trim() ? `${composer.value.trimEnd()}\n\n${text}` : text;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(composer, value);
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    composer.focus();
    return true;
  }
  const before = composer.innerText;
  const lead = squash(text).slice(0, 60);
  const took = () => squash(composer.innerText).includes(lead);
  const toEnd = () => {
    composer.focus();
    const range = document.createRange();
    range.selectNodeContents(composer);
    range.collapse(false);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
  const addition = before.trim() ? `\n\n${text}` : text;

  // 1. Typed in: the editor sees ordinary input. Long text pasted into Claude becomes an attachment, so typing comes first.
  toEnd();
  await tick();
  document.execCommand('insertText', false, addition);
  await tick();
  if (took()) {
    return true;
  }
  // 2. Pasted, only if typing changed nothing (so the prompt is never added twice).
  if (composer.innerText !== before) {
    return false;
  }
  toEnd();
  await tick();
  const data = new DataTransfer();
  data.setData('text/plain', addition);
  composer.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  await tick();
  return took() || composer.innerText !== before;
}

// ---- quiz buttons ----

interface Block {
  text: string;
  found: FoundQuiz | null;
  button: HTMLButtonElement | null;
  /** When the code last changed: a reply still streaming in keeps changing. */
  changed: number;
}

class QuizButtons {
  private layer!: HTMLElement;
  private blocks = new Map<HTMLElement, Block>();
  private scanTimer: number | undefined;
  private lastScan = 0;
  private framePending = false;
  /** After the panel put a prompt here: the code blocks already on the page, and when to give up waiting. */
  private waiting: { before: Set<HTMLElement>; until: number } | null = null;
  private waitTimer: number | undefined;
  /** The code blocks on the page when the app last wrote here: older quizzes get no button. */
  private before: Set<HTMLElement> | null = null;
  private path = location.pathname;

  constructor(private site: string) {}

  /** The next quiz to show up in a reply goes to the side panel without a click. */
  awaitReply() {
    this.before = new Set(this.blocks.keys());
    this.waiting = { before: this.before, until: Date.now() + 30 * 60_000 };
    this.path = location.pathname;
    setOurConversations([...ourConversations(), this.path]);
    this.rescan();
  }

  /** Whether this block is in a conversation the app wrote into, and not from before it did. */
  private ours(pre: HTMLElement): boolean {
    return ourConversations().includes(location.pathname) && !this.before?.has(pre);
  }

  /** A new chat gets its own address once it starts: it is still the conversation the app wrote into. */
  private followPath() {
    if (location.pathname === this.path) {
      return;
    }
    const list = ourConversations();
    if (this.waiting && list.includes(this.path)) {
      setOurConversations([...list.filter(p => p !== this.path), location.pathname]);
    }
    this.path = location.pathname;
  }

  /** Looks at every block again, as after a change of what counts as ours. */
  private rescan() {
    for (const block of this.blocks.values()) {
      block.text = '\u0000';
    }
    this.scan();
  }

  /** Sends the new quiz once its code has stopped changing for a second. */
  private checkReply() {
    clearTimeout(this.waitTimer);
    const waiting = this.waiting;
    if (!waiting) {
      return;
    }
    if (Date.now() > waiting.until) {
      this.waiting = null;
      return;
    }
    for (const [pre, block] of this.blocks) {
      if (waiting.before.has(pre) || !block.found) {
        continue;
      }
      const quiet = Date.now() - block.changed;
      if (quiet < 1000) {
        this.waitTimer = window.setTimeout(() => this.checkReply(), 1000 - quiet + 50);
        return;
      }
      this.waiting = null;
      this.send(block, true);
      return;
    }
  }

  private send(block: Block, auto = false, button?: HTMLButtonElement) {
    const message: ViewQuizMessage = { type: 'qtiq:view-quiz', json: block.text, site: this.site, auto, update: !!block.found?.update };
    try {
      chrome.runtime.sendMessage(message).catch(() => button && this.markStale(button));
    } catch {
      if (button) {
        this.markStale(button);
      }
    }
  }

  start() {
    const host = document.createElement('qtiq-quiz-buttons');
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    this.layer = document.createElement('div');
    this.layer.className = 'layer';
    root.append(style, this.layer);
    document.documentElement.append(host);

    new MutationObserver(() => this.scheduleScan()).observe(document.body, { childList: true, subtree: true, characterData: true });
    // The chat scrolls inside its own element, so listen in the capture phase.
    addEventListener('scroll', () => this.schedulePosition(), { capture: true, passive: true });
    addEventListener('resize', () => this.schedulePosition(), { passive: true });
    this.scan();
  }

  /** At most one scan every 500 ms while the page changes (a reply streaming in), and one after it settles. */
  private scheduleScan() {
    clearTimeout(this.scanTimer);
    const wait = Math.max(0, 500 - (Date.now() - this.lastScan));
    this.scanTimer = window.setTimeout(() => this.scan(), wait);
  }

  private scan() {
    this.lastScan = Date.now();
    this.followPath();
    const seen = new Set<HTMLElement>();
    for (const pre of document.querySelectorAll<HTMLElement>('pre')) {
      if (pre.closest(USER_SELECTOR) || pre.closest('[contenteditable="true"], form')) {
        continue;
      }
      seen.add(pre);
      // The code element holds the code alone; the <pre> may also hold the block's header.
      const text = (pre.querySelector('code') ?? pre).textContent ?? '';
      let block = this.blocks.get(pre);
      if (!block) {
        block = { text: '', found: null, button: null, changed: 0 };
        this.blocks.set(pre, block);
      }
      if (block.text === text) {
        continue;
      }
      block.text = text;
      block.changed = Date.now();
      block.found = this.ours(pre) ? quizInText(text) : null;
      if (block.found && !block.button) {
        block.button = this.makeButton(block);
      } else if (!block.found && block.button) {
        block.button.remove();
        block.button = null;
      }
      if (block.button && block.found) {
        const n = block.found.questions;
        const update = block.found.update;
        block.button.lastElementChild!.textContent = `${update ? 'Update' : 'View'} questions (${n})`;
        block.button.setAttribute('aria-label', update
          ? `Put the ${n} rewritten question${n === 1 ? '' : 's'} into the quiz in QTIQuiz Creator`
          : `View the ${n} quiz question${n === 1 ? '' : 's'} in QTIQuiz Creator`);
      }
    }
    for (const [pre, block] of this.blocks) {
      if (!seen.has(pre)) {
        block.button?.remove();
        this.blocks.delete(pre);
      }
    }
    this.position();
    this.checkReply();
  }

  private makeButton(block: Block): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.qtiq = 'view-questions';
    button.innerHTML = `${ICON}<span></span>`;
    // Sent straight from the click: Chrome opens a side panel only in response to one.
    button.addEventListener('click', () => this.send(block, false, button));
    this.layer.append(button);
    return button;
  }

  /** After the extension is updated or reloaded, this page's copy of it can no longer reach it. */
  private markStale(button: HTMLButtonElement) {
    button.classList.add('stale');
    button.lastElementChild!.textContent = 'Reload this page to use QTIQuiz Creator';
  }

  private schedulePosition() {
    if (this.framePending) {
      return;
    }
    this.framePending = true;
    requestAnimationFrame(() => {
      this.framePending = false;
      this.position();
    });
  }

  /**
   * Puts each button at the top right of its code block, below the block's own header and its Copy
   * button. In a long block it stays in view while the block is on screen.
   */
  private position() {
    for (const [pre, block] of this.blocks) {
      const button = block.button;
      if (!button) {
        continue;
      }
      const rect = pre.getBoundingClientRect();
      const height = 32;
      const visible = rect.height > 0 && rect.bottom > 70 && rect.top < innerHeight - 40;
      button.hidden = !visible;
      if (!visible) {
        continue;
      }
      const top = Math.max(rect.top + 8, Math.min(Math.max(rect.top + 48, 64), rect.bottom - height - 8));
      const left = Math.max(8, rect.right - button.offsetWidth - 12);
      button.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    }
  }
}
