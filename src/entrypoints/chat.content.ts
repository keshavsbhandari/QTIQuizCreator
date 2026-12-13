import { DRAG_TYPE, FRAME_DIAGRAM, svgIn, type ChatImageAnswer, type ChatImageMessage, type DraggedImage, type ImageKind, type PanelOpenMessage, type ReadPictureAnswer, type ReadPictureMessage } from '@/lib/chat-image';
import { diagramNumber, MODEL_SELECTORS, modelLabel, quizInText, SITE_NAMES, USER_SELECTOR, type ChatAnswer, type FoundQuiz, type InsertPromptMessage, type PingMessage, type ViewQuizMessage } from '@/lib/chat-quiz';

// On ChatGPT, Claude and Gemini: the side panel puts its prompt in this page's message box, and the
// quiz in the reply that follows goes to the panel by itself. From then on, in that conversation, each
// code block holding a quiz gets a "View questions" button ("Update questions" for rewritten ones).
// Chats the app never wrote into get no buttons.
export default defineContentScript({
  matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*'],
  runAt: 'document_idle',
  main() {
    // The app may put this script in again (a chat opened before an update): one working copy per page.
    const page = globalThis as { __qtiqAlive?: () => boolean };
    if (page.__qtiqAlive?.()) {
      return;
    }
    page.__qtiqAlive = () => {
      try {
        return !!chrome.runtime?.id;
      } catch {
        return false;
      }
    };
    // Buttons of an older copy, cut off from the extension when it was updated.
    for (const old of document.querySelectorAll('qtiq-quiz-buttons')) {
      old.remove();
    }
    const site = SITE_NAMES[location.hostname] ?? 'the chat';
    const buttons = new QuizButtons(site);
    buttons.start();
    chrome.runtime.onMessage.addListener((message: PingMessage | InsertPromptMessage | ReadPictureMessage, _sender, reply: (answer: ChatAnswer | ReadPictureAnswer) => void) => {
      if (message?.type === 'qtiq:read-picture' && typeof message.url === 'string') {
        // A picture dropped on the app that it cannot read itself (this page's blob, or a host it may not fetch).
        void readPictureAt(message.url).then(data => reply(data ? { data } : {}));
        return true;
      }
      if (message?.type === 'qtiq:ping') {
        reply({ site });
      } else if (message?.type === 'qtiq:insert-prompt' && typeof message.text === 'string') {
        void insertPrompt(message.text).then(async ok => {
          if (ok && message.expect) {
            buttons.awaitImage(message.expect.kind, message.expect.label);
          } else if (ok) {
            buttons.awaitReply();
          }
          const sent = ok && message.send ? await sendComposer() : undefined;
          reply({ site, ok, sent });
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
  button[draggable="true"] { cursor: grab; }
  button.grip { height: 28px; padding: 0 11px 0 8px; border-radius: 14px; font-size: 12px; background: rgb(83 74 183 / 0.92); }
  button[draggable="true"]:active { cursor: grabbing; }
  button:focus-visible { outline: 2px solid #a8a0f5; outline-offset: 2px; }
  button[hidden] { display: none; }
  button.stale { background: #8a3b3b; }
  button.done { background: #18794e; }
  button.working { opacity: 0.8; cursor: progress; }
  svg { width: 16px; height: 16px; flex: none; }
`;

const PICTURE_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2"/><circle cx="6" cy="6.5" r="1.2"/><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/></svg>';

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

const SEND_BUTTONS = [
  'button[data-testid="send-button"]', '#composer-submit-button', 'button[aria-label="Send message" i]',
  'button[aria-label="Send prompt" i]', 'button[aria-label="Send" i]', 'button.send-button',
];

/**
 * Sends what is in the message box, as its send button would: only for the pictures the teacher asked
 * for one after another (see the panel's picture queue). The button turns on once the page has seen
 * the text, so it is waited for.
 */
async function sendComposer(): Promise<boolean> {
  for (let i = 0; i < 40; i++) {
    for (const selector of SEND_BUTTONS) {
      for (const button of document.querySelectorAll<HTMLButtonElement>(selector)) {
        if (button.offsetParent !== null && !button.disabled && button.getAttribute('aria-disabled') !== 'true') {
          button.click();
          return true;
        }
      }
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
}

// ---- quiz buttons ----

interface Target {
  element: HTMLElement;
  button: HTMLButtonElement;
  /** The picture's address, or the diagram's SVG. */
  src: string;
  svg?: string;
  changed: number;
  /** The picture's bytes, read ahead so a drag can carry them (a drag cannot wait for them). */
  data?: string | null;
}

/** The picture as a data: URL drawn now, for a drag; null when the page may not read it (another site's). */
function drawPicture(img: HTMLImageElement): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

const GRIP_ICON = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></svg>';

/** A picture in a reply that can go onto a question: large enough, and not in the person's own message or the message box. */
function isReplyPicture(img: HTMLImageElement): boolean {
  if (img.naturalWidth < 128 || img.naturalHeight < 128 || img.closest(USER_SELECTOR) || img.closest('[contenteditable="true"], form, qtiq-quiz-buttons')) {
    return false;
  }
  const box = img.getBoundingClientRect();
  return box.width >= 100 && box.height >= 80;
}

/** The reply picture at this point of the page, under whatever the chat lays over it (buttons, a shade). */
function pictureAt(x: number, y: number): HTMLImageElement | null {
  for (const element of document.elementsFromPoint(x, y)) {
    if (element instanceof HTMLImageElement && isReplyPicture(element)) {
      return element;
    }
  }
  return null;
}

/** The bytes of a picture on this page, by its address (the app asks when a drop brought only that). */
async function readPictureAt(url: string): Promise<string | null> {
  const img = [...document.querySelectorAll('img')].find(i => i.currentSrc === url || i.src === url);
  if (img) {
    return readPicture(img);
  }
  try {
    const response = await fetch(url, { credentials: 'include' });
    const blob = response.ok ? await response.blob() : null;
    if (!blob?.size) {
      return null;
    }
    return await new Promise<string | null>(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' && reader.result.startsWith('data:image/') ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Puts a picture or diagram in a drag, for QTIQuiz Creator to take onto the question it is dropped on. */
function carry(transfer: DataTransfer, image: DraggedImage, site: string) {
  transfer.setData(DRAG_TYPE, JSON.stringify({ ...image, site }));
  if (image.svg) {
    // Read as SVG code where the custom type does not arrive.
    transfer.setData('text/plain', image.svg);
  } else if (image.url && !transfer.types.includes('text/uri-list')) {
    // A blob: address too: the app asks this page for its bytes (see readPictureAt).
    transfer.setData('text/uri-list', image.url);
  }
  transfer.effectAllowed = 'copy';
}

/** The picture's bytes as a data: URL, read here where the page's own access applies; null if it cannot be. */
async function readPicture(img: HTMLImageElement): Promise<string | null> {
  const src = img.currentSrc || img.src;
  const asData = (blob: Blob) => new Promise<string | null>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
  try {
    const response = await fetch(src, { credentials: 'include' });
    if (response.ok) {
      const blob = await response.blob();
      if (blob.size && (!blob.type || blob.type.startsWith('image/'))) {
        const data = await asData(blob.type ? blob : new Blob([blob], { type: 'image/png' }));
        if (data?.startsWith('data:image/')) {
          return data;
        }
      }
    }
  } catch {
    // Another site's picture: try drawing it, then let the extension fetch it.
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * The model that wrote the reply holding this code block, as the page names it: on the reply itself
 * where the chat says (ChatGPT), else on its model picker, with a mode that is switched on.
 */
function readModel(site: string, pre: HTMLElement | undefined): string | undefined {
  const where = MODEL_SELECTORS[site];
  if (!where) {
    return undefined;
  }
  const onReply = where.reply && where.attribute ? pre?.closest(where.reply)?.getAttribute(where.attribute) : null;
  let model = modelLabel(onReply, site);
  for (const selector of where.picker) {
    if (model) {
      break;
    }
    const picker = document.querySelector<HTMLElement>(selector);
    // What it shows ("Hydrogen"; "Opus 5.5" over "Medium"), else its label ("…, currently Auto", "Model: Opus 5.5").
    const named = picker?.getAttribute('aria-label')?.match(/(?:currently[:,]?|^Model:)\s+(.+?)\.?$/i)?.[1];
    model = modelLabel(picker?.innerText?.trim() || named || picker?.textContent, site);
  }
  const mode = (where.modes ?? []).map(selector => document.querySelector<HTMLElement>(selector)).find(Boolean);
  const pressed = mode ? (mode.innerText.trim() || mode.getAttribute('aria-label') || '') : '';
  // ChatGPT's switch says "Think": the mode is thinking.
  const modeName = modelLabel(/^think$/i.test(pressed) ? 'Thinking' : pressed, site);
  return model && modeName && !model.includes(modeName) ? `${model} · ${modeName}` : (model ?? modeName);
}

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
  /** After the panel asked for a picture or diagram: what was on the page then, and the last one sent. */
  private imageWait: { kind: ImageKind; label: string; before: Set<Element>; until: number; lastSent: string } | null = null;
  private targets = new Map<HTMLElement, Target>();
  /** While the app is beside this chat: a handle on the picture under the pointer, to drag it onto a question. */
  private grip: HTMLButtonElement | null = null;
  private gripImage: HTMLImageElement | null = null;
  private gripHide: number | undefined;
  /** Pictures read ahead (when the pointer comes onto them), so a drag can carry their bytes. */
  private readAhead = new WeakMap<HTMLImageElement, { src: string; data: string | null }>();
  private panelOpen = { open: false, checked: 0 };
  private imageTimer: number | undefined;
  /** Gemini draws an SVG block in a frame and keeps no code on the page: what each frame says it drew. */
  private frameDiagrams = new Map<HTMLElement, string>();

  constructor(private site: string) {}

  /** A picture (or, as SVG code, a diagram) for one question is coming: each one in the reply gets a button. */
  awaitImage(kind: ImageKind, label: string) {
    // Quizzes already on the page stay without buttons, as after a quiz request.
    this.before ??= new Set(this.blocks.keys());
    this.markOurs();
    const before = new Set<Element>([...document.querySelectorAll('img, svg-code-block'), ...this.blocks.keys()]);
    this.imageWait = { kind, label, before, until: Date.now() + 30 * 60_000, lastSent: '' };
    for (const target of this.targets.values()) {
      target.button.remove();
    }
    this.targets.clear();
    // A picture that finishes loading changes nothing the observer sees, so look again now and then.
    clearInterval(this.imageTimer);
    this.imageTimer = window.setInterval(() => this.scan(), 1500);
    this.rescan();
  }

  private markOurs() {
    this.path = location.pathname;
    setOurConversations([...ourConversations(), this.path]);
  }

  /** Pictures (or SVG code blocks) that came after the request, each with an "Add to question N" button. */
  private scanImages() {
    const wait = this.imageWait;
    if (wait && Date.now() > wait.until) {
      this.imageWait = null;
      clearInterval(this.imageTimer);
    }
    const seen = new Set<HTMLElement>();
    if (this.imageWait) {
      const { kind, before } = this.imageWait;
      if (kind === 'diagram') {
        for (const [pre, block] of this.blocks) {
          const svg = before.has(pre) ? null : svgIn(block.text);
          if (svg && ourConversations().includes(location.pathname)) {
            seen.add(pre);
            this.target(pre, svg, svg);
          }
        }
      } else {
        for (const img of document.querySelectorAll<HTMLImageElement>('img')) {
          if (before.has(img) || img.closest(USER_SELECTOR) || img.closest('[contenteditable="true"], form')) {
            continue;
          }
          const box = img.getBoundingClientRect();
          if (!img.complete || img.naturalWidth < 256 || img.naturalHeight < 256 || box.width < 120) {
            continue;
          }
          seen.add(img);
          this.target(img, img.currentSrc || img.src);
        }
      }
    }
    for (const [element, target] of this.targets) {
      if (!seen.has(element)) {
        target.button.remove();
        this.targets.delete(element);
      }
    }
    this.autoSendImage();
  }

  private target(element: HTMLElement, src: string, svg?: string) {
    let target = this.targets.get(element);
    if (!target) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.qtiq = 'add-image';
      button.innerHTML = `${PICTURE_ICON}<span></span>`;
      target = { element, button, src: '', changed: 0 };
      const made = target;
      // The button is also a handle: dragged onto any question in the app, the picture goes there.
      button.draggable = true;
      button.addEventListener('dragstart', event => {
        if (!event.dataTransfer) {
          return;
        }
        const picture = made.svg ? null : (made.data ?? drawPicture(made.element as HTMLImageElement));
        carry(event.dataTransfer, made.svg ? { svg: made.svg } : { ...(picture ? { data: picture } : {}), url: made.src }, this.site);
        const element = made.svg ? null : made.element as HTMLImageElement;
        if (element) {
          event.dataTransfer.setDragImage(element, 24, 24);
        }
      });
      button.addEventListener('click', () => {
        // Straight from the click, so Chrome lets the panel open.
        try {
          void chrome.runtime.sendMessage({ type: 'qtiq:open-panel' }).catch(() => undefined);
        } catch {
          this.markStale(button);
          return;
        }
        void this.sendImage(made, false);
      });
      this.layer.append(button);
      this.targets.set(element, target);
    }
    if (target.src !== src) {
      target.src = src;
      target.svg = svg;
      target.changed = Date.now();
      target.data = undefined;
      if (!svg) {
        const reading = target;
        void readPicture(element as HTMLImageElement).then(data => {
          if (reading.src === src) {
            reading.data = data;
          }
        });
      }
      if (!target.button.classList.contains('working')) {
        this.labelTarget(target);
      }
    }
  }

  private labelTarget(target: Target, text?: string) {
    const what = target.svg ? 'diagram' : 'picture';
    const label = this.imageWait?.label ?? 'the question';
    target.button.lastElementChild!.textContent = text ?? `Add to ${label}`;
    target.button.setAttribute('aria-label', text ?? `Add this ${what} to ${label} in QTIQuiz Creator`);
    target.button.title = `Click to add it to ${label}, or drag it onto any question in QTIQuiz Creator.`;
  }

  /** The newest one, once it has stopped changing, goes to the question by itself (a newer one replaces it). */
  private autoSendImage() {
    const wait = this.imageWait;
    if (!wait) {
      return;
    }
    const newest = [...this.targets.values()].at(-1);
    if (!newest || newest.src === wait.lastSent) {
      return;
    }
    const settle = newest.svg ? 1200 : 3000;
    if (Date.now() - newest.changed >= settle) {
      wait.lastSent = newest.src;
      void this.sendImage(newest, true);
    }
  }

  private async sendImage(target: Target, auto: boolean) {
    const { button } = target;
    button.classList.remove('done', 'stale');
    button.classList.add('working');
    this.labelTarget(target, 'Adding…');
    const message: ChatImageMessage = { type: 'qtiq:chat-image', site: this.site, auto };
    if (target.svg) {
      message.svg = target.svg;
    } else {
      const data = await readPicture(target.element as HTMLImageElement);
      if (data) {
        message.data = data;
      } else {
        message.url = target.src;
      }
    }
    if (this.imageWait) {
      this.imageWait.lastSent = target.src;
    }
    let answer: ChatImageAnswer | undefined;
    try {
      answer = (await chrome.runtime.sendMessage(message)) as ChatImageAnswer | undefined;
    } catch {
      button.classList.remove('working');
      this.markStale(button);
      return;
    }
    button.classList.remove('working');
    button.classList.toggle('done', !!answer?.ok);
    button.classList.toggle('stale', !answer?.ok);
    this.labelTarget(target, answer?.ok ? `✓ ${answer.message}` : (answer?.message ?? 'Not added'));
    this.schedulePosition();
  }

  /** The bytes a drag of this picture carries: read ahead, drawn now, or else its address for the app to ask for. */
  private carryPicture(transfer: DataTransfer, img: HTMLImageElement) {
    const url = img.currentSrc || img.src;
    const ahead = this.readAhead.get(img);
    const data = (ahead?.src === url ? ahead.data : null)
      ?? [...this.targets.values()].find(t => t.element === img)?.data
      ?? drawPicture(img);
    carry(transfer, { ...(data ? { data } : {}), ...(/^(https|blob):/.test(url) ? { url } : {}) }, this.site);
  }

  private async isPanelOpen(): Promise<boolean> {
    if (Date.now() - this.panelOpen.checked > 3000) {
      this.panelOpen.checked = Date.now();
      try {
        this.panelOpen.open = (await chrome.runtime.sendMessage({ type: 'qtiq:panel-open' } satisfies PanelOpenMessage)) === true;
      } catch {
        this.panelOpen.open = false;
      }
    }
    return this.panelOpen.open;
  }

  /** The pointer is here: over a reply picture, with the app beside this chat, it gets the drag handle. */
  private async hover(x: number, y: number) {
    const img = pictureAt(x, y);
    const overGrip = !!this.grip && !this.grip.hidden && (() => {
      const box = this.grip!.getBoundingClientRect();
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    })();
    if (overGrip) {
      clearTimeout(this.gripHide);
      return;
    }
    // A picture that already has its own button (one being waited for) needs no second handle.
    if (!img || [...this.targets.values()].some(t => t.element === img) || !(await this.isPanelOpen())) {
      if (this.grip && !this.grip.hidden) {
        clearTimeout(this.gripHide);
        this.gripHide = window.setTimeout(() => this.hideGrip(), 400);
      }
      return;
    }
    clearTimeout(this.gripHide);
    this.showGrip(img);
  }

  private showGrip(img: HTMLImageElement) {
    if (!this.grip) {
      const grip = document.createElement('button');
      grip.type = 'button';
      grip.className = 'grip';
      grip.dataset.qtiq = 'drag-picture';
      grip.draggable = true;
      grip.innerHTML = `${GRIP_ICON}<span>Drag to a question</span>`;
      grip.title = 'Drag this picture onto a question in QTIQuiz Creator';
      grip.setAttribute('aria-label', 'Drag this picture onto a question in QTIQuiz Creator');
      grip.addEventListener('dragstart', event => {
        const picture = this.gripImage;
        if (!event.dataTransfer || !picture) {
          return;
        }
        this.carryPicture(event.dataTransfer, picture);
        event.dataTransfer.setDragImage(picture, 24, 24);
      });
      grip.addEventListener('dragend', () => this.hideGrip());
      this.layer.append(grip);
      this.grip = grip;
    }
    this.gripImage = img;
    const src = img.currentSrc || img.src;
    if (this.readAhead.get(img)?.src !== src) {
      const entry = { src, data: null as string | null };
      this.readAhead.set(img, entry);
      void readPicture(img).then(data => {
        entry.data = data;
      });
    }
    this.grip.hidden = false;
    this.placeGrip();
  }

  private hideGrip() {
    if (this.grip) {
      this.grip.hidden = true;
    }
    this.gripImage = null;
  }

  private placeGrip() {
    if (!this.grip || this.grip.hidden || !this.gripImage) {
      return;
    }
    const box = this.gripImage.getBoundingClientRect();
    if (!box.height || box.bottom < 0 || box.top > innerHeight) {
      this.hideGrip();
      return;
    }
    this.grip.style.transform = `translate(${Math.round(Math.max(8, box.left + 10))}px, ${Math.round(Math.max(8, box.top + 10))}px)`;
  }

  /** The next quiz to show up in a reply goes to the side panel without a click. */
  awaitReply() {
    this.before = new Set(this.blocks.keys());
    this.waiting = { before: this.before, until: Date.now() + 30 * 60_000 };
    this.markOurs();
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
      // Diagrams come after the JSON in the same reply: wait for all of them to settle, or at most two
      // minutes after the JSON did, then send what there is.
      if (block.found.diagrams && !block.found.update) {
        const diagrams = this.diagramBlocks(pre);
        const lastChange = Math.max(block.changed, ...diagrams.map(d => d.block.changed));
        const settled = Date.now() - lastChange >= 1500;
        const all = new Set(diagrams.map(d => d.number)).size >= block.found.diagrams;
        if (!(all && settled) && quiet < 120_000) {
          this.waitTimer = window.setTimeout(() => this.checkReply(), 1000);
          return;
        }
      }
      this.waiting = null;
      this.send(block, true, undefined, pre);
      return;
    }
  }

  /** The ```svg blocks after this quiz's block, up to the next quiz, each marked for a question. */
  private diagramBlocks(quizPre: HTMLElement): { number: number; svg: string; block: Block }[] {
    const found: { number: number; svg: string; block: Block }[] = [];
    let after = false;
    // In page order: a Gemini frame may say what it drew after later blocks were seen.
    const ordered = [...this.blocks].sort(([a], [b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    for (const [pre, block] of ordered) {
      if (pre === quizPre) {
        after = true;
        continue;
      }
      if (!after || !(quizPre.compareDocumentPosition(pre) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        continue;
      }
      if (block.found) {
        break;
      }
      const number = diagramNumber(block.text);
      const svg = number ? svgIn(block.text) : null;
      if (svg) {
        found.push({ number, svg, block });
      }
    }
    return found;
  }

  private send(block: Block, auto = false, button?: HTMLButtonElement, pre?: HTMLElement) {
    const message: ViewQuizMessage = { type: 'qtiq:view-quiz', json: block.text, site: this.site, auto, update: !!block.found?.update };
    const quizPre = pre ?? [...this.blocks].find(([, b]) => b === block)?.[0];
    const model = readModel(this.site, quizPre);
    if (model) {
      message.model = model;
    }
    if (quizPre && block.found?.diagrams && !block.found.update) {
      message.diagrams = this.diagramBlocks(quizPre).map(({ number, svg }) => ({ number, svg }));
    }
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
    // Gemini's drawing frames say what they drew (gemini-frame.content.ts): each counts as an SVG code block.
    addEventListener('message', event => {
      const data = event.data as { type?: unknown; svg?: unknown } | null;
      if (data?.type !== FRAME_DIAGRAM || typeof data.svg !== 'string' || data.svg.length > 2_000_000 || !svgIn(data.svg)) {
        return;
      }
      const frame = [...document.querySelectorAll('iframe')].find(f => f.contentWindow === event.source);
      const host = frame?.closest<HTMLElement>('svg-code-block') ?? frame;
      if (!host || host.closest(USER_SELECTOR) || host.closest('[contenteditable="true"], form')) {
        return;
      }
      this.frameDiagrams.set(host, data.svg);
      this.scheduleScan();
    });
    // The chat scrolls inside its own element, so listen in the capture phase.
    addEventListener('scroll', () => this.schedulePosition(), { capture: true, passive: true });
    addEventListener('resize', () => this.schedulePosition(), { passive: true });
    // Any large picture in a reply can be dragged onto a question in the app: the drag carries its
    // bytes where the page can read them (the app may not be allowed to fetch them itself).
    addEventListener('dragstart', event => {
      const img = event.target instanceof HTMLImageElement ? event.target : null;
      if (!img || !event.dataTransfer || img.closest(USER_SELECTOR) || img.naturalWidth < 64 || img.naturalHeight < 64) {
        return;
      }
      this.carryPicture(event.dataTransfer, img);
    }, { capture: true });
    // The drag handle follows the pointer onto pictures; the chat's own layers over them do not get in the way.
    let pending = false;
    addEventListener('pointermove', event => {
      if (pending || event.pointerType === 'touch') {
        return;
      }
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        void this.hover(event.clientX, event.clientY);
      });
    }, { passive: true });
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
    const code: [HTMLElement, string][] = [];
    for (const pre of document.querySelectorAll<HTMLElement>('pre')) {
      if (pre.closest(USER_SELECTOR) || pre.closest('[contenteditable="true"], form')) {
        continue;
      }
      // The code element holds the code alone; the <pre> may also hold the block's header.
      code.push([pre, (pre.querySelector('code') ?? pre).textContent ?? '']);
    }
    for (const [host, svg] of this.frameDiagrams) {
      if (host.isConnected) {
        code.push([host, svg]);
      } else {
        this.frameDiagrams.delete(host);
      }
    }
    // In page order, as the quiz's diagrams are looked for after its block.
    code.sort(([a], [b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    for (const [pre, text] of code) {
      seen.add(pre);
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
    this.scanImages();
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
    this.placeGrip();
    const placed: [HTMLElement, HTMLButtonElement | null][] = [
      ...[...this.blocks].map(([pre, block]) => [pre, block.button] as [HTMLElement, HTMLButtonElement | null]),
      ...[...this.targets].map(([element, target]) => [element, target.button] as [HTMLElement, HTMLButtonElement]),
    ];
    for (const [pre, button] of placed) {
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
