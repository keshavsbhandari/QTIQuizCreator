import { PANEL_KEY, type PanelQuiz, type ViewQuizMessage } from '@/lib/chat-quiz';

// The toolbar button opens the full-tab page; so does a fresh install.
// "View questions" on a chat page opens the side panel with that quiz.
export default defineBackground(() => {
  chrome.action.onClicked.addListener(() => {
    void chrome.runtime.openOptionsPage();
  });
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void chrome.runtime.openOptionsPage();
    }
  });

  chrome.runtime.onMessage.addListener((message: ViewQuizMessage, sender) => {
    const tabId = sender.tab?.id;
    if (message?.type !== 'qtiq:view-quiz' || tabId === undefined || typeof message.json !== 'string') {
      return;
    }
    // Open first, in this same call: Chrome allows it only while the click that sent this still counts.
    chrome.sidePanel.open({ tabId }).catch(error => console.warn('[QTIQuiz] side panel did not open:', error));
    const quiz: PanelQuiz = { json: message.json.slice(0, 2_000_000), site: String(message.site ?? ''), at: Date.now() };
    void chrome.storage.session.set({ [PANEL_KEY]: quiz });
  });
});
