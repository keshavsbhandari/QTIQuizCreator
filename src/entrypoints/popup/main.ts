import './style.css';
import { isChatUrl, SITE_NAMES } from '@/lib/chat-quiz';
import { EDU_ORIGIN } from '@/lib/canvas/hosts';
import { showShortcut } from '@/lib/shortcut';
import { mountPoweredBy } from '@/lib/decktly';

mountPoweredBy();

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

// The first time: a welcome, with the tour as the thing to do. After that: a reminder, the tour still offered.
const SEEN_KEY = 'qtiq:popup-seen';
if (localStorage.getItem(SEEN_KEY)) {
  document.body.classList.add('again');
  document.getElementById('greeting')!.textContent = 'Just a reminder';
  document.getElementById('tour')!.innerHTML = 'Take the tour again <span aria-hidden="true">→</span>';
} else {
  localStorage.setItem(SEEN_KEY, String(Date.now()));
}

// Opened as a page (when the shortcut could not show the popup), it sits in the middle of the tab.
if (new URLSearchParams(location.search).has('page')) {
  document.body.classList.add('page');
}

// On a chat this card should not have opened (the icon opens the panel there); if it did, open the
// panel instead, as the shortcut would, and from now on the icon does it directly.
if (!document.body.classList.contains('page')) {
  void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    if (tab?.id === undefined || !isChatUrl(tab.url)) {
      return;
    }
    const tabId = tab.id;
    void chrome.action.setPopup({ tabId, popup: '' });
    void chrome.sidePanel.setOptions({ tabId, path: 'options.html', enabled: true });
    const open = () => chrome.sidePanel.open({ tabId }).then(() => window.close());
    open().catch(() => {
      // Chrome opens the panel only from a click: one more, here.
      const button = document.getElementById('openHere')!;
      const site = SITE_NAMES[new URL(tab.url!).hostname] ?? 'this chat';
      button.innerHTML = `Open the panel beside ${site} <span aria-hidden="true">→</span>`;
      button.hidden = false;
      button.addEventListener('click', () => void open());
      button.focus();
    });
  });
}

document.getElementById('tour')!.addEventListener('click', () => {
  localStorage.removeItem('qtiq:toured');
  void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?tour') });
  window.close();
});

void chrome.commands.getAll().then(commands => {
  const shortcut = commands.find(c => c.name === 'open-side-panel')?.shortcut;
  showShortcut(document.getElementById('shortcut')!, shortcut);
});

// Students on a school's own Canvas: every .edu address in one click (the app's Canvas tab has the rest).
const eduBox = document.getElementById('canvasEduBox')!;
void chrome.permissions.contains({ origins: [EDU_ORIGIN] }).then(on => (eduBox.hidden = on), () => undefined);
document.getElementById('canvasEdu')!.addEventListener('click', async () => {
  const allowed = await chrome.permissions.request({ origins: [EDU_ORIGIN] }).catch(() => false);
  document.getElementById('canvasEduNote')!.textContent = allowed
    ? 'On. Your open Canvas tabs have it now.'
    : 'Chrome has not allowed it. Try again, or add your Canvas address in the app, under Canvas.';
});
