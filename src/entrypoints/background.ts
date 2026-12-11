// The toolbar button opens the full-tab page; so does a fresh install.
export default defineBackground(() => {
  chrome.action.onClicked.addListener(() => {
    void chrome.runtime.openOptionsPage();
  });
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void chrome.runtime.openOptionsPage();
    }
  });
});
