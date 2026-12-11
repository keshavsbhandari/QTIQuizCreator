import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  publicDir: 'src/public',
  manifest: {
    name: 'QTIQuiz Creator',
    description: 'Turn AI-written quiz questions into a Canvas quiz, with colored code and images. Exports a QTI zip to import.',
    // storage: settings, the draft quiz and a quiz sent from a chat. sidePanel: the app opens there,
    // from the toolbar icon, the shortcut, or "View questions" on a chat reply. The chat sites are the
    // ones the content script already runs on; the host permission lets the shortcut see that the tab
    // in front is one of them. The extension talks to no server.
    permissions: ['storage', 'sidePanel'],
    host_permissions: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*'],
    action: { default_title: 'Open QTIQuiz Creator' },
    // The whole app lives in the side panel; the toolbar icon and this shortcut open it.
    side_panel: { default_path: 'options.html' },
    commands: {
      'open-side-panel': {
        // Alt+Shift+Q, which is Option+Shift+Q on a Mac. People can change it at chrome://extensions/shortcuts.
        suggested_key: { default: 'Alt+Shift+Q', mac: 'Alt+Shift+Q' },
        description: 'Open QTIQuiz Creator beside ChatGPT, Claude or Gemini',
      },
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
  },
});
