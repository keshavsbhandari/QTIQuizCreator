import { cleanSvg, IMAGE_DONE_KEY, IMAGE_WAIT_KEY, IMAGE_WAIT_MS, sniffImageType, svgTitle, type ChatImageAnswer, type ChatImageMessage, type ImageDone, type PendingImage } from '@/lib/chat-image';
import { CLOSE_PANEL, isChatUrl, PANEL_KEY, type PanelQuiz, type ViewQuizMessage } from '@/lib/chat-quiz';
import { addImage, IMAGE_TYPES, listImages, MAX_IMAGE_BYTES, removeImage } from '@/lib/images';
import { CANVAS_HOSTS_KEY, syncCanvasScripts } from '@/lib/canvas/hosts';

// The app opens in Chrome's side panel: from the toolbar icon, the keyboard shortcut, or
// "View questions" on a chat page. A fresh install also opens it once in a tab, as a welcome.
export const OPEN_COMMAND = 'open-side-panel';

/**
 * The panel belongs beside a chat (whose address the host permission lets us see). There, the icon
 * opens it (see openFrom). On any other tab the panel is off, so it closes when that tab is in front,
 * and the icon shows a popup that says where the app works. Set ahead for each tab so a click is quick;
 * where it was not set, openFrom decides on the click.
 */
function setPopup(tabId: number, url: string | undefined) {
  const chat = isChatUrl(url);
  // A panel still open on a tab that left its chat is closed; until it is gone, the icon closes it too.
  if (!chat && openPanels.has(tabId)) {
    closePanel(tabId, false);
  }
  chrome.action.setPopup({ tabId, popup: chat || openPanels.has(tabId) ? '' : 'popup.html' }).catch(() => undefined);
  // A tab's own panel needs its page named: without one, Chrome has nothing to open there.
  chrome.sidePanel.setOptions(chat ? { tabId, path: PANEL_PAGE, enabled: true } : { tabId, enabled: false }).catch(() => undefined);
}

const PANEL_PAGE = 'options.html';

/** Tabs whose panel is open: each open panel keeps a port to here, named for its tab (see options/main.ts). */
const openPanels = new Map<number, Set<chrome.runtime.Port>>();

function panelOpened(tabId: number, port: chrome.runtime.Port) {
  openPanels.set(tabId, (openPanels.get(tabId) ?? new Set()).add(port));
}

function panelClosed(tabId: number, port: chrome.runtime.Port) {
  const ports = openPanels.get(tabId);
  ports?.delete(port);
  if (ports?.size) {
    return;
  }
  openPanels.delete(tabId);
  // Gone: the icon on that tab is as its address says again.
  chrome.tabs.get(tabId).then(tab => setPopup(tabId, tab.url), () => undefined);
}

/** Opens the panel beside this chat tab. Called straight from a click or key press: Chrome requires it. */
function openPanel(tabId: number) {
  // Its page named first (the panel is off everywhere but chats), in the same moment as the click.
  chrome.sidePanel.setOptions({ tabId, path: PANEL_PAGE, enabled: true }).catch(() => undefined);
  chrome.sidePanel.open({ tabId }).catch(error => console.warn('[QTIQuiz] side panel did not open:', error));
}

/**
 * Closes the panel beside this tab: the panel closes itself when told over its port, which works in every
 * Chrome and whatever panel Chrome shows there. Beside a chat it can be opened again; elsewhere it stays off.
 */
function closePanel(tabId: number, reopenable = true) {
  for (const port of openPanels.get(tabId) ?? []) {
    try {
      port.postMessage({ type: CLOSE_PANEL });
    } catch {
      // That panel is already gone.
    }
  }
  if (typeof chrome.sidePanel.close === 'function') {
    chrome.sidePanel.close({ tabId }).catch(() => undefined);
  }
  const off = chrome.sidePanel.setOptions({ tabId, enabled: false });
  if (reopenable) {
    off.then(() => chrome.sidePanel.setOptions({ tabId, path: PANEL_PAGE, enabled: true })).catch(() => undefined);
  } else {
    off.catch(() => undefined);
  }
}

async function setPopups() {
  for (const tab of await chrome.tabs.query({})) {
    if (tab.id !== undefined) {
      setPopup(tab.id, tab.url);
    }
  }
}

/**
 * The shortcut does what the toolbar icon does: on a chat, open the side panel beside it (or close
 * it); anywhere else, show the popup that says where the app works (or, if Chrome will not show a
 * popup then, the same card as a page). The tab is looked at on each key press.
 */
function openFrom(tab: chrome.tabs.Tab | undefined) {
  if (tab?.windowId === undefined) {
    return;
  }
  const { id: tabId, windowId } = tab;
  // The panel open beside this tab: closed, on a chat or anywhere else.
  if (tabId !== undefined && openPanels.has(tabId)) {
    closePanel(tabId, isChatUrl(tab.url));
    return;
  }
  if (isChatUrl(tab.url) && tabId !== undefined) {
    openPanel(tabId);
    return;
  }
  const showPage = () => chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?page') });
  const popup = tabId === undefined ? Promise.resolve() : chrome.action.setPopup({ tabId, popup: 'popup.html' });
  popup.then(() => chrome.action.openPopup({ windowId })).catch(showPage);
}

export default defineBackground(() => {
  // The icon: on a chat (no popup set for its tab, see setPopup) the click comes here and opens or
  // closes the panel, as the shortcut does. Anywhere else the popup shows; it is also the default for a
  // tab not looked at yet, and if it ever opens on a chat it opens the panel instead (popup/main.ts).
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(error => console.warn('[QTIQuiz] panel behavior:', error));
  // The panel is off everywhere but beside a chat (setPopup turns it on there): with the manifest's panel on
  // for every tab, a tab that left its chat would keep showing it, with nothing to close it.
  chrome.sidePanel.setOptions({ enabled: false }).catch(() => undefined);
  chrome.action.onClicked.addListener(openFrom);

  chrome.runtime.onConnect.addListener(port => {
    const tabId = Number(port.name.match(/^qtiq-panel:(\d+)$/)?.[1]);
    if (!Number.isInteger(tabId)) {
      return;
    }
    panelOpened(tabId, port);
    // The icon on that tab now comes here, to close it, wherever the tab goes.
    chrome.action.setPopup({ tabId, popup: '' }).catch(() => undefined);
    port.onDisconnect.addListener(() => panelClosed(tabId, port));
  });

  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === OPEN_COMMAND) {
      openFrom(tab);
    }
  });

  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      // A welcome: the app in a tab, with its tour.
      void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?tour') });
    }
    void setPopups();
    void syncCanvasScripts().catch(error => console.warn('[QTIQuiz] Canvas scripts:', error));
  });
  chrome.runtime.onStartup.addListener(() => void setPopups());

  // A school's own Canvas address: its scripts follow the list in the app and what Chrome allows.
  const syncCanvas = () => void syncCanvasScripts().catch(error => console.warn('[QTIQuiz] Canvas scripts:', error));
  chrome.permissions.onAdded.addListener(syncCanvas);
  chrome.permissions.onRemoved.addListener(syncCanvas);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && CANVAS_HOSTS_KEY in changes) {
      syncCanvas();
    }
  });

  // The toolbar icon opens the side panel on a chat; anywhere else it shows a popup that says so.
  chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.url !== undefined || change.status === 'loading') {
      setPopup(tabId, tab.url);
    }
  });

  chrome.runtime.onMessage.addListener((message: ChatImageMessage | { type: 'qtiq:open-panel' }, sender, reply: (answer: ChatImageAnswer) => void) => {
    const tabId = sender.tab?.id;
    if (message?.type === 'qtiq:open-panel' && tabId !== undefined) {
      // Sent straight from a click on the chat page: Chrome opens the panel only then.
      openPanel(tabId);
    } else if (message?.type === 'qtiq:chat-image' && sender.tab) {
      void takeChatImage(message).then(reply);
      return true;
    }
    return undefined;
  });

  chrome.runtime.onMessage.addListener((message: ViewQuizMessage, sender) => {
    const windowId = sender.tab?.windowId;
    if (message?.type !== 'qtiq:view-quiz' || windowId === undefined || typeof message.json !== 'string') {
      return;
    }
    if (!message.auto && sender.tab?.id !== undefined) {
      openPanel(sender.tab.id);
    }
    const quiz: PanelQuiz = { json: message.json.slice(0, 2_000_000), site: String(message.site ?? ''), at: Date.now(), update: message.update === true };
    if (Array.isArray(message.diagrams)) {
      quiz.diagrams = message.diagrams
        .filter(d => Number.isInteger(d?.number) && typeof d?.svg === 'string' && d.svg.length < 1_000_000)
        .slice(0, 100);
    }
    void chrome.storage.session.set({ [PANEL_KEY]: quiz });
  });
});

// ---- a picture or diagram from the chat, for the question that asked for it ----

/** Pictures past the size limit become a JPEG of at most 2000 pixels a side. */
async function shrink(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
}

async function readPicture(message: ChatImageMessage): Promise<{ blob: Blob; type: string }> {
  let blob: Blob;
  if (message.data?.startsWith('data:image/')) {
    blob = await (await fetch(message.data)).blob();
  } else if (message.url && /^https:\/\//.test(message.url)) {
    // Another site's picture: the extension may fetch it once it is allowed to (see IMAGE_HOSTS).
    const response = await fetch(message.url, { credentials: 'include' }).catch(() => null);
    if (!response?.ok) {
      throw new Error('could not download the picture. Save it from the chat and use Upload a picture.');
    }
    blob = await response.blob();
  } else {
    throw new Error('the chat page did not send the picture.');
  }
  const type = sniffImageType(new Uint8Array(await blob.slice(0, 256).arrayBuffer()));
  if (!type || !IMAGE_TYPES.includes(type)) {
    throw new Error('that is not a picture this app can use.');
  }
  if (blob.size > MAX_IMAGE_BYTES && type !== 'image/svg+xml') {
    return { blob: await shrink(blob), type: 'image/jpeg' };
  }
  return { blob: new Blob([blob], { type }), type };
}

const EXTENSION: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

async function takeChatImage(message: ChatImageMessage): Promise<ChatImageAnswer> {
  const wait = (await chrome.storage.session.get(IMAGE_WAIT_KEY))[IMAGE_WAIT_KEY] as PendingImage | undefined;
  if (!wait || Date.now() - wait.at > IMAGE_WAIT_MS) {
    return { ok: false, message: 'No question is waiting for a picture. Use Add image in QTIQuiz Creator first.' };
  }
  const site = String(message.site ?? 'the chat');
  const done: ImageDone = { at: Date.now(), key: wait.key, kind: wait.kind, number: wait.number, site, auto: !!message.auto };
  try {
    let file: File;
    let alt = '';
    if (typeof message.svg === 'string') {
      const svg = cleanSvg(message.svg.slice(0, 2_000_000));
      alt = svgTitle(svg);
      file = new File([svg], 'diagram.svg', { type: 'image/svg+xml' });
    } else {
      const { blob, type } = await readPicture(message);
      file = new File([blob], `picture.${EXTENSION[type] ?? 'png'}`, { type });
    }
    // The newest one from the chat replaces the one before; pictures the teacher uploaded stay.
    for (const old of (await listImages()).filter(image => image.questionKey === wait.key && image.source === 'chat')) {
      await removeImage(old.id);
    }
    await addImage(wait.key, file, 'chat', alt);
    await chrome.storage.session.set({ [IMAGE_WAIT_KEY]: { ...wait, received: Date.now() }, [IMAGE_DONE_KEY]: done });
    return { ok: true, message: `Added to question ${wait.number}` };
  } catch (error) {
    const reason = (error as Error).message;
    await chrome.storage.session.set({ [IMAGE_DONE_KEY]: { ...done, error: reason } });
    return { ok: false, message: `Not added: ${reason}` };
  }
}
