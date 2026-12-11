import './style.css';

// The toolbar popup, shown on pages that are not a chat: the app belongs beside ChatGPT, Claude or Gemini.
const theme = localStorage.getItem('qtiq:page-theme');
if (theme === 'dark' || theme === 'light') {
  document.documentElement.dataset.theme = theme;
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-url]')) {
  button.addEventListener('click', () => {
    void chrome.tabs.create({ url: button.dataset.url! });
    window.close();
  });
}

document.getElementById('openHere')!.addEventListener('click', async () => {
  // Opened in the click itself: Chrome opens a side panel only in response to one.
  const window_ = await chrome.windows.getCurrent();
  await chrome.sidePanel.open({ windowId: window_.id! }).catch(() => chrome.tabs.create({ url: chrome.runtime.getURL('options.html') }));
  window.close();
});

document.getElementById('tour')!.addEventListener('click', () => {
  localStorage.removeItem('qtiq:toured');
  void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?tour') });
  window.close();
});

void chrome.commands.getAll().then(commands => {
  const shortcut = commands.find(c => c.name === 'open-side-panel')?.shortcut;
  if (shortcut) {
    document.getElementById('shortcut')!.textContent = shortcut;
  }
});
