import { isChatUrl, PANEL_KEY, type PanelQuiz, type ViewQuizMessage } from '@/lib/chat-quiz';

// The app opens in Chrome's side panel: from the toolbar icon, the keyboard shortcut, or
// "View questions" on a chat page. A fresh install also opens it once in a tab, as a welcome.
export const OPEN_COMMAND = 'open-side-panel';

/** On a chat (whose address the host permission lets us see) no popup, so the icon opens the panel. */
function setPopup(tabId: number, url: string | undefined) {
  chrome.action.setPopup({ tabId, popup: isChatUrl(url) ? '' : 'popup.html' }).catch(() => undefined);
}

async function setPopups() {
  for (const tab of await chrome.tabs.query({})) {
    if (tab.id !== undefined) {
      setPopup(tab.id, tab.url);
    }
  }
}

export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(error => console.warn('[QTIQuiz] panel behavior:', error));

  chrome.commands.onCommand.addListener((command, tab) => {
    // The shortcut is for the chat beside the panel: on any other page it does nothing.
    if (command === OPEN_COMMAND && tab?.windowId !== undefined && isChatUrl(tab.url)) {
      // Open in this same call: Chrome allows it only while the key press still counts.
      chrome.sidePanel.open({ windowId: tab.windowId }).catch(error => console.warn('[QTIQuiz] side panel did not open:', error));
    }
  });

  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      // A welcome: the app in a tab, with its tour.
      void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?tour') });
    }
    void setPopups();
  });
  chrome.runtime.onStartup.addListener(() => void setPopups());

  // The toolbar icon opens the side panel on a chat; anywhere else it shows a popup that says so.
  chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.url !== undefined || change.status === 'loading') {
      setPopup(tabId, tab.url);
    }
  });

  chrome.runtime.onMessage.addListener((message: ViewQuizMessage, sender) => {
    const windowId = sender.tab?.windowId;
    if (message?.type !== 'qtiq:view-quiz' || windowId === undefined || typeof message.json !== 'string') {
      return;
    }
    if (!message.auto) chrome.sidePanel.open({ windowId }).catch(error => console.warn('[QTIQuiz] side panel did not open:', error));
    const quiz: PanelQuiz = { json: message.json.slice(0, 2_000_000), site: String(message.site ?? ''), at: Date.now(), update: message.update === true };
    void chrome.storage.session.set({ [PANEL_KEY]: quiz });
  });
});
