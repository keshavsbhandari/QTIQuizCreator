# QTIQuiz Creator

A Chrome extension for Canvas instructors. Write a multiple-choice quiz with ChatGPT, Claude or Gemini, preview it with colored code and images, and download a QTI `.zip` that Canvas imports as a quiz.

Everything runs in your browser. The extension talks to no server. It asks for `storage` and `sidePanel`, and runs on chatgpt.com, claude.ai and gemini.google.com only to put your prompt in the message box when you ask, and to find the quiz in the replies of chats it wrote into.

## How to use it

Open ChatGPT, Claude or Gemini and press **⌥⇧Q** (Option+Shift+Q; Alt+Shift+Q on Windows), or click the toolbar icon; press or click again to close it. QTIQuiz Creator opens in Chrome's side panel, beside the chat, and belongs to that chat's tab. The panel belongs to the chat: on any other site it stays closed, and the shortcut or the toolbar icon shows a small card instead, saying to use it on a tab with ChatGPT, Claude or Gemini, with a button for the tour. The first time that card is a welcome, with the tour as the main button; after that it is a short reminder, and the tour is still offered. A guided tour runs after install, and from Help any time.

1. **Write:** fill in the quiz details, then click **Add to Claude** (one button, named for the chat that is open). The prompt goes into the chat's message box; attach your material and send.
2. **Quiz:** when the reply with the quiz arrives, it opens in the panel by itself: checked, previewed and ready to download.

The shortcut can be changed at `chrome://extensions/shortcuts`. **Open in a tab** (the arrow at the top right of the panel) shows the same app in a full tab.

## What it does

- **Settings as a document:** step 1 reads as a short config, with a line-number gutter and each setting a slot colored by its kind: text (blue), numbers (orange), choices (purple), question kinds as tags (green), languages (teal). Type in a text slot; a choice opens a small menu; Enter moves on. Load an example or a saved config from the menu above it. The classic form is one click away (Document / Form), and the finished prompt can be edited by hand under **See and edit the prompt**.
- **Prompt:** builds a prompt from your quiz details that asks the AI for quiz JSON, and puts it in the chat beside the panel (or opens a new chat with it). It has two parts: the request for this quiz, and the guides for code, math (LaTeX, lines aligned at =, systems, conditions), tables and images, sent with every prompt whatever the subject. The editor shows the guides folded under the request; both can be rewritten. It is written for how today's chat models answer: one code block in the chat (not a canvas or artifact), JSON that parses, plain sentences without bold, lists or search citations, every question in full and none that refer to slides or figures students won't see.
- **Kinds of questions:** 22, in four groups (ideas and words, numbers and data, pictures, code), including **open-ended** questions: a written answer with a model answer, exported as a Canvas essay question graded by hand. The **All features** example uses every kind.
- **Examples:** ten ready-made settings, one per department (Computer Science, Mathematics, Physics, Chemistry, Biology, History, English & Literature, Economics, Psychology, Nursing & Health Sciences), each asking for 10 questions on a topic. Pick one from the settings menu, change what you like, and save it under your own name.
- **Quiz from the chat:** the quiz in the reply comes back to the panel by itself. In a chat the panel wrote into, each reply with quiz JSON in a code block also gets a **View questions** button; chats it never wrote into get none.
- **Paste and check:** or copy the AI's reply and paste it onto step 2 (fences and extra text are fine). Problems are listed by question. The JSON itself stays out of the way, under **Show the JSON**.
- **Look:** frosted glass, light by default; the moon button switches to dark. In a wide window, Build and Preview are a deck of two cards: a quiz slides Preview over Build from the right, leaving only Build's title strip showing; a click on a strip shows or hides its card.
- **Preview and edit:** see each question as Canvas will show it, with the correct answer marked. Fix small mistakes in place (question text, answers, which one is correct, feedback, the title) instead of asking the AI again; **Undo edit** takes a change back.
- **Redo with the AI:** select questions with **Redo**, then click **Redo n in Claude** (or the chat you have open) at the top right of the preview. The request goes into the chat's message box; add what should change and send it. The answer has an **Update questions** button, comes back by itself, and replaces only those questions, matched by their numbers, so none is ever doubled.
- **Add a question:** point between two questions (or above the first, below the last) and click **+ Add a question here**. A request for one new question goes into the chat, ending with a line for what it should be about. The answer lands at that very place.
- **Delete a question:** **Delete** on a question; **Undo edit** brings it back.
- **Saved:** every quiz is kept in the browser with everything around it (step 1's settings, the prompt, the export settings and the questions) until you delete it. The **Saved** tab lists them to open, download or delete; **Don't keep** under a quiz takes it out. A downloaded zip carries the same, so **Open a zip…** picks the work up again (zips made before this version cannot be opened). **New quiz** starts afresh, and so does a new tab; a reload, or the side panel's **Open in a tab**, keeps the work.
- **Try it:** take the quiz as a student would. It asks, step by step, about time (timed, a running timer, or none), one question at a time or all at once, and what a wrong answer does (a hint then on, try until right, or on without the answer; or feedback right away, or check until all are right). It remembers the choices and can skip the questions next time. Code blocks get light/dark, line-number and indent controls, which apply to every block.
- **Code:** code in ```` ```python ```` fences is colored with one of 26 themes, with optional line numbers and a text size. Colors are written inline, so Canvas keeps them.
- **Images:** set **Images** in step 1 and the AI adds them where they help: diagrams as SVG in the same reply, put on their questions when the quiz arrives; pictures (ChatGPT, Gemini) listed above the preview, where **Make them** asks for each in turn and sends the request. Or **Add image** on a question: upload a picture, or, beside a chat, have it made there: **Make a picture** (ChatGPT, Gemini) or **Draw a diagram** as SVG (any chat; Claude makes no pictures). The request carries that question and its answers and ends with a line for what to show; what the chat makes comes back to that question by itself (a newer one replaces it), and each picture in the reply gets an **Add to question N** button. Images are centered under the question, packed into the zip, and copied into the course's Files on import.
- **Equations:** LaTeX between `\( \)` (inline) or `$$ $$` (own line), drawn in the preview with KaTeX (bundled, no code from the web) and written for Canvas's MathJax, or, by a choice in step 3, as Canvas equation images. The prompt tells the AI how to write lines aligned at `=`, on the left, centered or on the right, systems of equations and functions with conditions; LaTeX the AI forgot to escape in its JSON (`\frac` read as a form feed) is put back. **Insert…** in the question editor adds any of these, and shows how the question will look.
- **Tables:** Markdown tables (`| a | b |`, then `|---|---|`) become tables with inline styles, with each column aligned as its `:---:` says.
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
src/entrypoints/background.ts   toolbar icon and shortcut open the side panel on a chat (and only there); passes quizzes from chats to it
src/entrypoints/options/        the app (HTML, CSS, main.ts), shown in the side panel or a full tab; try.ts, tour.ts
src/entrypoints/popup/          the toolbar popup on pages that are not a chat
src/entrypoints/chat.content.ts on ChatGPT, Claude and Gemini: puts the prompt in the message box, finds quizzes in replies
src/lib/practice.ts             Try it: choices, clock, re-indenting code
src/lib/redo.ts                 swapping rewritten questions into the quiz
src/lib/chat-quiz.ts            finding quiz JSON in replies; messages between the pieces
src/lib/ui.ts                   page helpers: theme, toast, question cards, export
src/lib/quiz.ts                 parse and check the quiz JSON
src/lib/prompt.ts               the prompt for the AI
src/lib/richtext.ts             question text to Canvas-safe HTML: paragraphs, code, tables, equations
src/lib/math.ts                 finding equations, writing them for Canvas, repairing unescaped LaTeX
src/lib/katex-math.ts           drawing equations in the preview (KaTeX)
src/lib/chat-image.ts           pictures and diagrams from the chat: messages, SVG cleanup
src/lib/code-html.ts            colored code with inline styles
src/lib/highlight.ts            highlight.js setup and language detection
src/lib/themes.ts               the code color themes
src/lib/qti.ts                  the QTI zip, including images
src/lib/images.ts               attached images (IndexedDB)
src/lib/storage.ts              settings and draft (chrome.storage.local)
```

## Limits

- Multiple-choice questions with one correct answer only.
- Equations rely on Canvas drawing LaTeX with MathJax; if a course shows the LaTeX itself, export with Canvas equation images instead. Check one imported quiz before using it with students.
- Getting a picture back from ChatGPT or Gemini depends on how those sites show pictures; if one does not come back, save it from the chat and upload it.
- The zip makes a Classic Quiz; Canvas can migrate it to New Quizzes.
