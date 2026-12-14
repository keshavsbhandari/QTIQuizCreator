import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  vite: () => ({
    plugins: [
      {
        // Chrome will not load a content script holding a Unicode noncharacter (U+FFFF, U+FDD0…), and
        // KaTeX's regular expressions hold one, which the bundler writes out as is. Written as an escape
        // it means the same and loads.
        name: 'escape-noncharacters',
        enforce: 'post' as const,
        generateBundle(_: unknown, bundle: Record<string, { type: string; code?: string }>) {
          for (const file of Object.values(bundle)) {
            if (file.type === 'chunk' && file.code) {
              file.code = file.code.replace(/[\uFDD0-\uFDEF\uFFFE\uFFFF]/g, c => `\\u${c.charCodeAt(0).toString(16)}`);
            }
          }
        },
      },
    ],
  }),
  publicDir: 'src/public',
  manifest: {
    name: 'QTIQuiz Creator',
    description: 'AI helps you create your Canvas quiz with ChatGPT, Claude or Gemini: colored code, equations and images, exported as a QTI zip.',
    // storage: settings, the draft quiz and a quiz sent from a chat. sidePanel: the app opens there,
    // from the toolbar icon, the shortcut, or "View questions" on a chat reply. The chat sites are the
    // ones the content script already runs on; the host permission lets the shortcut see that the tab
    // in front is one of them. The extension talks to no server.
    // scripting: a chat tab opened before the extension was installed or updated gets the content
    // script put in when the panel opens beside it (on the chat sites only; no new warning).
    permissions: ['storage', 'sidePanel', 'scripting'],
    // instructure.com: Canvas, where the extension draws interactive parts, equations and the answer editor.
    host_permissions: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*', 'https://*.instructure.com/*'],
    // Asked for only when needed: where ChatGPT and Gemini keep the pictures they make, and a school's own
    // Canvas address (canvas.example.edu), which the teacher or student adds in the app.
    optional_host_permissions: ['https://*.oaiusercontent.com/*', 'https://*.googleusercontent.com/*', 'https://*/*'],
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
      // sandbox.html runs a quiz's code runner and custom pages: inline scripts may run there, and nothing
      // can be loaded or sent (no network, no outside scripts), apart from the extension and the page.
      sandbox:
        "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'",
    },
    sandbox: { pages: ['sandbox.html'] },
    // Canvas pages (any address: schools have their own) put the sandbox in a frame.
    web_accessible_resources: [{ resources: ['sandbox.html'], matches: ['https://*/*'] }],
  },
});
