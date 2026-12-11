# QTIQuiz Creator

A Chrome extension for Canvas instructors. Write a multiple-choice quiz with ChatGPT, Claude or Gemini, preview it with colored code and images, and download a QTI `.zip` that Canvas imports as a quiz.

Everything runs in your browser. The extension talks to no server. It asks for `storage` and `sidePanel`, and runs on chatgpt.com, claude.ai and gemini.google.com only to put your prompt in the message box when you ask, and to find the quiz in the replies of chats it wrote into.

## How to use it

Open ChatGPT, Claude or Gemini and press **⌥⇧Q** (Option+Shift+Q; Alt+Shift+Q on Windows), or click the toolbar icon. QTIQuiz Creator opens in Chrome's side panel, beside the chat. Elsewhere the shortcut does nothing, and the toolbar icon shows a small popup that says where it works. A guided tour runs after install, and from Help any time.

1. **Write:** fill in the quiz details, then click **Add to Claude** (one button, named for the chat that is open). The prompt goes into the chat's message box; attach your material and send.
2. **Quiz:** when the reply with the quiz arrives, it opens in the panel by itself: checked, previewed and ready to download.

The shortcut can be changed at `chrome://extensions/shortcuts`. **Open in a tab** (the arrow at the top right of the panel) shows the same app in a full tab.

## What it does

- **Settings as a document:** step 1 reads as a short config, with a line-number gutter and each setting a slot colored by its kind: text (blue), numbers (orange), choices (purple), question kinds as tags (green), languages (teal). Type in a text slot; a choice opens a small menu; Enter moves on. Load an example or a saved config from the menu above it. The classic form is one click away (Document / Form), and the finished prompt can be edited by hand under **See and edit the prompt**.
- **Prompt:** builds a prompt from your quiz details that asks the AI for quiz JSON, and puts it in the chat beside the panel (or opens a new chat with it).
- **Examples:** ten ready-made settings, one per department (Computer Science, Mathematics, Physics, Chemistry, Biology, History, English & Literature, Economics, Psychology, Nursing & Health Sciences), each asking for 10 questions on a topic. Pick one from the settings menu, change what you like, and save it under your own name.
- **Quiz from the chat:** the quiz in the reply comes back to the panel by itself. In a chat the panel wrote into, each reply with quiz JSON in a code block also gets a **View questions** button; chats it never wrote into get none.
- **Paste and check:** or paste the AI's reply into step 2 (fences and extra text are fine). Problems are listed by question.
- **Look:** frosted glass, light by default; the moon button switches to dark. In a wide window, Build and Preview are a deck of two cards: a quiz slides Preview over Build from the right, leaving Build's strip and edge showing; a click on what shows brings Build forward, and a strip dragged sideways swaps the cards.
- **Preview and edit:** see each question as Canvas will show it, with the correct answer marked. Fix small mistakes in place (question text, answers, which one is correct, feedback, the title) instead of asking the AI again; **Undo edit** takes a change back.
- **Redo with the AI:** pick **Redo** on the questions to rewrite, say what should change, and send the request to the chat. Its answer has an **Update questions** button, and only those questions change.
- **Try it:** take the quiz as a student would. It asks, step by step, about time (timed, a running timer, or none), one question at a time or all at once, and what a wrong answer does (a hint then on, try until right, or on without the answer; or feedback right away, or check until all are right). It remembers the choices and can skip the questions next time. Code blocks get light/dark, line-number and indent controls, which apply to every block.
- **Code:** code in ```` ```python ```` fences is colored with one of 26 themes, with optional line numbers and a text size. Colors are written inline, so Canvas keeps them.
- **Images:** add images to any question; they are centered under it. They are packed into the zip, and Canvas copies them into the course's Files on import.
- **Export:** points per question, attempts and answer shuffling. Answer order is randomized so the correct answer is not always first.
- **Code snippet:** turn any code into Canvas-ready HTML for pages, assignments and announcements.
- **Support:** why the project exists, and tip codes for Venmo and PayPal.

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
src/entrypoints/background.ts   toolbar icon and shortcut open the side panel on a chat; passes quizzes from chats to it
src/entrypoints/options/        the app (HTML, CSS, main.ts), shown in the side panel or a full tab; try.ts, tour.ts
src/entrypoints/popup/          the toolbar popup on pages that are not a chat
src/entrypoints/chat.content.ts on ChatGPT, Claude and Gemini: puts the prompt in the message box, finds quizzes in replies
src/lib/practice.ts             Try it: choices, clock, re-indenting code
src/lib/redo.ts                 swapping rewritten questions into the quiz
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
