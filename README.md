# QTIQuiz Creator

A Chrome extension for Canvas instructors. AI helps you create your quiz: work with ChatGPT, Claude or Gemini, preview it with colored code, equations and images, and download a QTI `.zip` that Canvas imports as a quiz. With the extension on, the quiz comes alive on Canvas too: questions can carry **interactive parts** students explore before they answer, and open-ended answers get a **real editor** with headings, lists, code and equations.

Everything runs in your browser. The extension talks to no server and loads no code from anywhere: everything it runs is in the package. It asks for `storage`, `sidePanel` and `scripting`. It runs on chatgpt.com, claude.ai and gemini.google.com only to put your prompt in the message box when you ask, and to find the quiz in the replies of chats it wrote into; and on Canvas (`*.instructure.com`; every school Canvas on `.edu` once you turn it on with one click, where it first checks that a page is Canvas and leaves any other site alone; and any other school address you add) to draw interactive parts, equations and the answer editor.

**Students need the extension too**, for the interactive parts and the answer editor. The exported quiz starts with a notice that asks them to install it and reload before they start; with the extension on, that notice turns into a green "ready" line. Without it, each interactive part shows as a short note and Canvas's own answer box is used, so every question can still be answered, but parts may not look right.

## How to use it

Open ChatGPT, Claude or Gemini and press **⌥⇧Q** (Option+Shift+Q; Alt+Shift+Q on Windows), or click the toolbar icon; press or click again to close it. QTIQuiz Creator opens in Chrome's side panel, beside the chat, and belongs to that chat's tab. The panel belongs to the chat: when the tab goes to another site the panel closes by itself, on any other site it stays closed, and the shortcut or the toolbar icon shows a small card instead, saying to use it on a tab with ChatGPT, Claude or Gemini, with a button for the tour. The first time that card is a welcome, with the tour as the main button; after that it is a short reminder, and the tour is still offered. A guided tour runs after install, and from Help any time.

1. **Write:** fill in the quiz details, then click **Add to Claude** (one button, named for the chat that is open). The prompt goes into the chat's message box; attach your material and send.
2. **Quiz:** when the reply with the quiz arrives, it opens in the panel by itself: checked, previewed and ready to download.

The shortcut can be changed at `chrome://extensions/shortcuts`. **Open in a tab** (the arrow at the top right of the panel) shows the same app in a full tab.

## What it does

- **Settings as a document:** step 1 reads as a short config, with a line-number gutter and each setting a slot colored by its kind: text (blue), numbers (orange), choices (purple), question kinds as tags (green), languages (teal). Type in a text slot; a choice opens a small menu; Enter moves on. Load an example or a saved config from the menu above it. The classic form is one click away (Document / Form), and the finished prompt can be edited by hand under **See and edit the prompt**.
- **Prompt:** builds a prompt from your quiz details that asks the AI for quiz JSON, and puts it in the chat beside the panel (or opens a new chat with it). It has two parts: the request for this quiz, and the guides for code, math (LaTeX, lines aligned at =, systems, conditions), tables and images, sent with every prompt whatever the subject. The editor shows the guides folded under the request; both can be rewritten. It is written for how today's chat models answer: one code block in the chat (not a canvas or artifact), JSON that parses, plain sentences without bold, lists or search citations, every question in full and none that refer to slides or figures students won't see.
- **Kinds of questions:** 26, in five groups (ideas and words, numbers and data, pictures, code, interactive), including **open-ended** questions: a written answer with a model answer, exported as a Canvas essay question graded by hand. The **All features** example uses every kind.
- **Interactive parts:** a question can carry one part students play with before answering, multiple choice or open-ended: an **explorer** (sliders that drive formulas, with live values and a graph), a **data** set (a table to sort, with a bar, line or scatter chart), a **code runner** (JavaScript to edit and run) or a **custom page** (HTML, CSS and JavaScript of your own). Choose the *Interactive* kinds and the AI writes them, or add and change one with **Edit** (a starting point, JSON, and a live preview). They are drawn in the preview, in **Try it**, and on Canvas with the extension on. In the zip each part is a short note for students plus the part's description, so Canvas keeps it.
- **Safe by design:** explorer formulas are read by the extension's own math reader (`+ − × ÷ ^`, `sin`, `sqrt`, …), which cannot run code. Code runners and custom pages run in the extension's sandbox page: a separate origin with a policy that allows no network at all, so they cannot reach Canvas, its cookies, the quiz or the web; a loop that never ends is stopped after a few seconds.
- **On Canvas** (with the extension on): interactive parts are drawn in place of their notes; essay questions in Classic Quizzes get the answer editor (headings, lists, checklists, quotes, code blocks with highlighting, tables, inline and block equations, `/` for blocks, Markdown shortcuts), which writes into Canvas's own box as students type, so Canvas saves and submits as usual, and an answer saved before is read back in; **＋ Values** puts what the student set in the interactive part into the answer; equations Canvas left as LaTeX are drawn; code blocks get **Copy**. Students can switch back to Canvas's editor at any time. Where the quiz is taken, the page gets a cleaner look: one column of question cards (the chosen answer marked, an "Answered" tag), a rail of ticks at the left, one per question, that lists them by name when pointed at and goes to one in a press, and a small dock at the bottom right to switch the page between light and dark, code between bright and dark (code blocks, the code runner and code in answers), or to show Canvas as it is. The quiz stands in the middle of the window, and a grip at its right edge sets its width (dragged, with the arrow keys, or double-clicked for the usual width). These choices are kept from quiz to quiz. Quizzes shown one question at a time get the same, with the rail taken from Canvas's list of questions (and going nowhere when answers lock). For students, a summary takes the place of Canvas's side card, which is hidden and the quiz centered: the time (hidden with one press), and how many questions and points are answered, flagged and not answered yet, with a bar; a teacher's preview keeps Canvas's card. Where a teacher edits a question, its text opens in the same editor, as students see it: equations drawn (written back as LaTeX, as the export writes them), tables and lists as they are, and the export's code and interactive parts kept exactly as they are; it writes into Canvas's editor as you type, so **Update Question** saves as usual, and **Edit the HTML in Canvas's editor instead** goes back to Canvas's. Pressing an equation opens it to change its LaTeX. An answer's comment, the question's three comments and an answer's text (its pencil) open in the same editor, with the same tools, in place of Canvas's, and **Done** keeps what was just typed. Each answer of a multiple choice or multiple answers question is written in the same editor, with all its tools (saved as plain text, or as HTML once it has an equation or formatting). The list of the quiz's questions shows every question in full, with its answers and comments, however many there are: past 25, where Canvas shows only each question's name and text, each is loaded from Canvas a few at a time, without moving the page; each question is a card, the right answer marked green. The rest of the question's form gets the same look as the quiz: its name, kind and points in a header, each answer a card with the right one in green, comment boxes that say what each is for, and Cancel and Update Question at the foot (off with the rest, when the look is turned off). The **Canvas** tab shows all of this, turns it off, turns it on for every school Canvas on `.edu` in one click (also offered in the toolbar popup, for students), and adds any other school address.
- **Notice for students:** under **Export**, **Ask students to turn on the extension** puts a notice at the top of the quiz (its description, which Canvas shows before **Take the Quiz** and above the questions): what the quiz has, how to install the extension, and to reload before starting. By default it is added when the quiz has interactive parts or written answers; it can be *Always* or *Never*, and point to a link of your own.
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
- **Export:** points per question, attempts, answer shuffling and the notice for students. Answer order is randomized so the correct answer is not always first.
- **Code snippet:** turn any code into Canvas-ready HTML for pages, assignments and announcements.
- **Support:** why the project exists, and tip codes for Venmo and PayPal.

## Develop

Needs Node.js 20 or later.

```bash
npm install
npm run dev        # Chrome with the extension loaded and live reload
npm run build      # production build in dist/, and the same in .output/chrome-mv3 for the tests
npm run zip        # store zip in .output/; refreshes dist/ too
```

To load a build by hand: open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and pick `dist` (or `.output/chrome-mv3`, the same build). After a new build, press the reload button on its card there.

## Test

```bash
npm run typecheck
npm test           # unit tests (vitest): validation, prompt, QTI export, language detection
npm run e2e        # builds, then drives the extension in Chromium (Playwright)
```

`npm run build` fails if the output mentions a CDN or other code host, or holds characters Chrome refuses in a content script; Chrome Web Store rejects Manifest V3 extensions that load remote code.

Where Playwright's own Chromium is not installed, point the e2e tests at another: `PW_CHROMIUM=/path/to/chromium npm run e2e`.

## Layout

```
src/entrypoints/background.ts   toolbar icon and shortcut open the side panel on a chat (and only there); passes quizzes from chats to it
src/entrypoints/options/        the app (HTML, CSS, main.ts), shown in the side panel or a full tab; try.ts, tour.ts
src/entrypoints/popup/          the toolbar popup on pages that are not a chat
src/entrypoints/chat.content.ts on ChatGPT, Claude and Gemini: puts the prompt in the message box, finds quizzes in replies
src/entrypoints/canvas.content.ts on Canvas: interactive parts, the answer editor, equations, Copy, the notice
src/lib/canvas/edit-look.ts     the look of a question being edited: header, answer cards, comments, buttons
src/lib/canvas/look.ts          the take page's look: question cards, the rail, the summary and time, light and dark, code bright or dark, the dock, the width grip
src/entrypoints/canvas-bridge.content.ts  on Canvas, in the page: reads and writes Canvas's own editor (TinyMCE)
src/entrypoints/options/canvas-view.ts    the Canvas tab
src/public/sandbox.html         the sandbox page that runs code runners and custom pages, with no network
src/lib/widgets/                interactive parts: spec.ts (checking, templates, the note in the zip), expr.ts (the math
                                reader), mount.ts (drawing them), hydrate.ts (finding notes on a page), notice.ts
src/lib/editor/                 the answer editor (TipTap): toolbar, slash menu, equations, code highlighting, Canvas HTML, parts kept as they are
src/lib/canvas/                 what the Canvas content script does; hosts.ts registers it on .edu and a school's own address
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

- Multiple-choice questions with one correct answer, and open-ended questions.
- Interactive parts and the answer editor need the extension in the student's browser (Chrome, Edge, Brave; on a computer). The answer editor is for Classic Quizzes; in New Quizzes, interactive parts and equations are drawn but answers use Canvas's own box. Canvas changes its pages from time to time: check one quiz as a student before using it in class.
- Code runners run JavaScript only.
- Equations rely on Canvas drawing LaTeX with MathJax; if a course shows the LaTeX itself, export with Canvas equation images instead. Check one imported quiz before using it with students.
- Getting a picture back from ChatGPT or Gemini depends on how those sites show pictures; if one does not come back, save it from the chat and upload it.
- The zip makes a Classic Quiz; Canvas can migrate it to New Quizzes.
