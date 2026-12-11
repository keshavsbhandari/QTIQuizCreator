# QTIQuiz Creator

A Chrome extension for Canvas instructors. Write a multiple-choice quiz with ChatGPT or Claude, preview it with colored code and images, and download a QTI `.zip` that Canvas imports as a quiz.

Everything runs in your browser. The extension talks to no server. It asks for `storage` and `sidePanel`, and runs on chatgpt.com and claude.ai only to put your prompt in the message box when you ask, and to find the quiz in replies.

## How to use it

Open ChatGPT or Claude and press **⌥⇧Q** (Option+Shift+Q; Alt+Shift+Q on Windows), or click the toolbar icon. QTIQuiz Creator opens in Chrome's side panel, beside the chat.

1. **Write:** fill in the quiz details, then click **Put the prompt in this chat**. The prompt goes into the chat's message box; attach your material and send.
2. **Quiz:** when the reply with the quiz arrives, it opens in the panel by itself: checked, previewed and ready to download.

The shortcut can be changed at `chrome://extensions/shortcuts`. **Open in a tab** (the arrow at the top right of the panel) shows the same app in a full tab.

## What it does

- **Prompt:** builds a prompt from your quiz details that asks the AI for quiz JSON, and puts it in the chat beside the panel (or opens a new chat with it).
- **Examples:** ten ready-made settings, one per department (Computer Science, Mathematics, Physics, Chemistry, Biology, History, English & Literature, Economics, Psychology, Nursing & Health Sciences), each asking for 10 questions on a topic. Pick one from the settings menu, change what you like, and save it under your own name.
- **Quiz from the chat:** the quiz in the reply comes back to the panel by itself. Any other reply with quiz JSON in a code block gets a **View questions** button that sends it to the panel.
- **Paste and check:** or paste the AI's reply into step 2 (fences and extra text are fine). Problems are listed by question.
- **Look:** frosted glass, light by default; the moon button switches to dark. In a wide window, Build and Preview are a deck of cards, each lying over the edge of the one before: a quiz brings Preview on top, a click on a strip brings that card back, and strips can be dragged to reorder the deck.
- **Preview and edit:** see each question as Canvas will show it, with the correct answer marked. Fix small mistakes in place (question text, answers, which one is correct, feedback, the title) instead of asking the AI again; **Undo edit** takes a change back.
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
src/entrypoints/background.ts   toolbar icon and shortcut open the side panel; passes quizzes from chats to it
src/entrypoints/options/        the app (HTML, CSS, main.ts), shown in the side panel or a full tab
src/entrypoints/chat.content.ts on ChatGPT and Claude: puts the prompt in the message box, finds quizzes in replies
src/lib/chat-quiz.ts            finding quiz JSON in replies; messages between the pieces
src/lib/ui.ts                   page helpers: theme, toast, question cards, export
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
