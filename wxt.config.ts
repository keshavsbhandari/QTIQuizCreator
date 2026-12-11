import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  publicDir: 'src/public',
  manifest: {
    name: 'QTIQuiz Creator',
    description: 'Turn AI-written quiz questions into a Canvas quiz, with colored code and images. Exports a QTI zip to import.',
    // storage: settings, the draft quiz and the quiz shown in the side panel. sidePanel: "View
    // questions" on a ChatGPT or Claude reply opens it. No host permissions: the extension talks to
    // no server. The chat content script declares its own sites.
    permissions: ['storage', 'sidePanel'],
    action: { default_title: 'Open QTIQuiz Creator' },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
  },
});
