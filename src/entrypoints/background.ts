import { PANEL_KEY, type PanelQuiz, type ViewQuizMessage } from '@/lib/chat-quiz';

// The app opens in Chrome's side panel: from the toolbar icon, the keyboard shortcut, or
// "View questions" on a chat page. A fresh install also opens it once in a tab, as a welcome.
export const OPEN_COMMAND = 'open-side-panel';

export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(error => console.warn('[QTIQuiz] panel behavior:', error));

  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === OPEN_COMMAND && tab?.windowId !== undefined) {
      // Open in this same call: Chrome allows it only while the key press still counts.
      chrome.sidePanel.open({ windowId: tab.windowId }).catch(error => console.warn('[QTIQuiz] side panel did not open:', error));
    }
  });

  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void chrome.runtime.openOptionsPage();
    }
  });

  chrome.runtime.onMessage.addListener((message: ViewQuizMessage, sender) => {
    const windowId = sender.tab?.windowId;
    if (message?.type !== 'qtiq:view-quiz' || windowId === undefined || typeof message.json !== 'string') {
      return;
    }
    if (!message.auto) chrome.sidePanel.open({ windowId }).catch(error => console.warn('[QTIQuiz] side panel did not open:', error));
    const quiz: PanelQuiz = { json: message.json.slice(0, 2_000_000), site: String(message.site ?? ''), at: Date.now() };
    void chrome.storage.session.set({ [PANEL_KEY]: quiz });
  });
});
