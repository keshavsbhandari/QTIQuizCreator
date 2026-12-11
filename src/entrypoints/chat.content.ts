import { quizInText, SITE_NAMES, USER_SELECTOR, type FoundQuiz, type ViewQuizMessage } from '@/lib/chat-quiz';

// On ChatGPT and Claude: a "View questions" button on each code block in a reply that holds a quiz.
// It opens the side panel with the questions, ready to export.
export default defineContentScript({
  matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*'],
  runAt: 'document_idle',
  main() {
    new QuizButtons(SITE_NAMES[location.hostname] ?? 'the chat').start();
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

interface Block {
  text: string;
  found: FoundQuiz | null;
  button: HTMLButtonElement | null;
}

class QuizButtons {
  private layer!: HTMLElement;
  private blocks = new Map<HTMLElement, Block>();
  private scanTimer: number | undefined;
  private lastScan = 0;
  private framePending = false;

  constructor(private site: string) {}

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
        block = { text: '', found: null, button: null };
        this.blocks.set(pre, block);
      }
      if (block.text === text) {
        continue;
      }
      block.text = text;
      block.found = quizInText(text);
      if (block.found && !block.button) {
        block.button = this.makeButton(block);
      } else if (!block.found && block.button) {
        block.button.remove();
        block.button = null;
      }
      if (block.button && block.found) {
        const n = block.found.questions;
        block.button.lastElementChild!.textContent = `View questions (${n})`;
        block.button.setAttribute('aria-label', `View the ${n} quiz question${n === 1 ? '' : 's'} in QTIQuiz Creator`);
      }
    }
    for (const [pre, block] of this.blocks) {
      if (!seen.has(pre)) {
        block.button?.remove();
        this.blocks.delete(pre);
      }
    }
    this.position();
  }

  private makeButton(block: Block): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.qtiq = 'view-questions';
    button.innerHTML = `${ICON}<span></span>`;
    button.addEventListener('click', () => {
      const message: ViewQuizMessage = { type: 'qtiq:view-quiz', json: block.text, site: this.site };
      try {
        // Sent straight from the click: Chrome opens a side panel only in response to one.
        chrome.runtime.sendMessage(message).catch(() => this.markStale(button));
      } catch {
        this.markStale(button);
      }
    });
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
