# QTIQuiz Creator

A Chrome extension for Canvas instructors. Write a multiple-choice quiz with ChatGPT or Claude, preview it with colored code and images, and download a QTI `.zip` that Canvas imports as a quiz.

Everything runs in your browser. The extension talks to no server. It asks for `storage` and `sidePanel`, and runs on chatgpt.com and claude.ai only to put a **View questions** button on replies that hold a quiz.

## What it does

- **Prompt:** builds a prompt from your quiz details that asks the AI for quiz JSON.
- **View questions:** on ChatGPT and Claude, a reply with quiz JSON in a code block gets a **View questions** button. It opens Chrome's side panel with the questions rendered, ready to download as a zip, or to open in the editor to add images.
- **Paste and check:** or paste the AI's reply in the full page (fences and extra text are fine). Problems are listed by question.
- **Preview:** see each question as Canvas will show it, with the correct answer marked.
- **Code:** code in ```` ```python ```` fences is colored with one of 26 themes, with optional line numbers and a text size. Colors are written inline, so Canvas keeps them.
- **Images:** add images to any question. They are packed into the zip, and Canvas copies them into the course's Files on import.
- **Export:** points per question, attempts and answer shuffling. Answer order is randomized so the correct answer is not always first.
- **Code snippet:** turn any code into Canvas-ready HTML for pages, assignments and announcements.

## Develop

Needs Node.js 20 or later.

```bash
npm install
npm run dev        # Chrome with the extension loaded and live reload
npm run build      # production build in .output/chrome-mv3
npm run zip        # store zip in .output/
```

To load a build by hand: open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and pick `.output/chrome-mv3`.

## Test

```bash
npm run typecheck
npm test           # unit tests (vitest): validation, prompt, QTI export, language detection
npm run e2e        # builds, then drives the extension in Chromium (Playwright)
```

`npm run build` fails if the output mentions a CDN or other code host; Chrome Web Store rejects Manifest V3 extensions that do.

## Layout

```
src/entrypoints/background.ts   toolbar button opens the page; View questions opens the side panel
src/entrypoints/options/        the full-tab page (HTML, CSS, main.ts)
src/entrypoints/sidepanel/      the side panel: a quiz from a chat reply, ready to export
src/entrypoints/chat.content.ts the View questions button on ChatGPT and Claude
src/lib/chat-quiz.ts            finding quiz JSON in replies; messages between the pieces
src/lib/ui.ts                   page helpers shared by the full page and the side panel
src/lib/quiz.ts                 parse and check the quiz JSON
src/lib/prompt.ts               the prompt for the AI
src/lib/richtext.ts             question text to Canvas-safe HTML
src/lib/code-html.ts            colored code with inline styles
src/lib/highlight.ts            highlight.js setup and language detection
src/lib/themes.ts               the code color themes
src/lib/qti.ts                  the QTI zip, including images
src/lib/images.ts               attached images (IndexedDB)
src/lib/storage.ts              settings and draft (chrome.storage.local)
```

## Limits

- Multiple-choice questions with one correct answer only. Math shows as plain text.
- The zip makes a Classic Quiz; Canvas can migrate it to New Quizzes.
