# Chrome Web Store listing: QTIQuiz Creator

Everything to paste into the Chrome Web Store developer dashboard, field by field.

## Files in this folder

| File | Dashboard field | Size |
| --- | --- | --- |
| `store-icon-128.png` | Store icon | 128×128, 96×96 artwork with transparent padding |
| `screenshots/1-preview.png` | Screenshot 1: a quiz from the chat in Preview, scored by difficulty, its launcher and code | 1280×800 |
| `screenshots/2-build.png` | Screenshot 2: step 1 as a document, the plan, and code style | 1280×800 |
| `screenshots/3-try-it.png` | Screenshot 3: Try it, the quiz taken as a student with the right answer picked | 1280×800 |
| `screenshots/4-canvas-quiz.png` | Screenshot 4: the quiz on Canvas, the "ready" line and the launcher a student moves | 1280×800 |
| `screenshots/5-canvas-answer-editor.png` | Screenshot 5: a written answer on Canvas, with a heading, equations, a list and code | 1280×800 |
| `screenshots/6-canvas-dark.png` | Spare: the Canvas quiz in the dark theme, from the dock, in place of any of the five | 1280×800 |
| `promo-small-440x280.png` | Small promo tile | 440×280 |
| `promo-marquee-1400x560.png` | Marquee promo tile | 1400×560 |
| `../video/qtiquiz-45s/renders/qtiquiz-45s.mp4` | Not uploaded here: put it on YouTube, then paste its link in "Promo video" | 1920×1080, 45 s |
| `../video/qtiquiz-45s-tall/renders/qtiquiz-45s-tall.mp4` | The same film for phones (YouTube Shorts, Reels, TikTok) | 1080×1920, 45 s |

The screenshots and tiles are made from the built extension by `store/shots/shots.spec.ts`
(`npm run build`, then `npx playwright test --config store/shots/playwright.config.ts`), from the quiz in
`store/showcase-quiz.json`. The films are made the same way: `video/capture/capture.spec.ts` takes the screens, and
`video/build/gen.py` writes the two HyperFrames projects (see `video/qtiquiz-45s/SPEC.md`).

Upload the package made by `npm run zip` (in `.output/`, `qti-quiz-creator-0.5.0-chrome.zip`). It runs the check
that the package loads no remote code.

## Store listing

**Name**

QTIQuiz Creator

The dashboard takes the name and the summary from the package's `manifest.json` (`name` and `description`, in
`wxt.config.ts`).

**Summary** (132 characters at most; the manifest's is 109)

Turn AI-written quiz questions into a Canvas quiz, with colored code and images. Exports a QTI zip to import.

A summary that also names what is new since it was written, if you want it (120 characters; change the manifest's
`description` to it):

Make Canvas quizzes with ChatGPT, Claude or Gemini: colored code, equations, interactive parts and essays, as a QTI zip.

**Category**

Education

**Language**

English

**Description**

```
QTIQuiz Creator turns a quiz written by ChatGPT, Claude or Gemini into a Canvas quiz, as it was written: code keeps its colors and indents, equations stay equations, pictures come along, and interactive parts students can move work inside the quiz. Describe the quiz, the AI writes it, you check it, and Canvas imports one zip.

HOW IT WORKS
1. Describe the quiz in a short document: the topic or your notes, how many questions, how hard, the language and course level. Plan it question by question if you like.
2. Open it in ChatGPT, Claude or Gemini. When the reply is done, press View questions on it: the quiz comes to QTIQuiz Creator by itself.
3. Check it in Preview. Edit any question, have the AI redo one, add a picture, set the points, and try the quiz as a student.
4. Download the QTI zip and import it in Canvas (Settings → Import Course Content). The quiz arrives unpublished, ready to check and publish.

WHAT A QUIZ CAN HOLD
• Multiple choice, with a reason for every answer
• Code: Python, Java, C, JavaScript, SQL and more, colored, in the theme you pick, with line numbers if you want
• Equations in LaTeX, drawn by Canvas or kept as images
• Pictures, made by the AI or added by you
• Tables and data to read, and charts
• Interactive parts students explore: a model with sliders and a live plot, a data explorer
• Written answers (essays) with a model answer for grading
• Difficulty per question: recall, conceptual, challenging, or your own levels

SCORING
• The same points for every question, a total split evenly, or weighted by difficulty
• Set any question's points by hand; the others share the rest

ON CANVAS
With the extension on, a Canvas quiz from QTIQuiz Creator shows its interactive parts working, its equations drawn and a real answer editor for written answers: headings, lists, tables, code and equations. Students and teachers can switch the quiz to dark or light from a small dock. Students without the extension see a notice asking them to turn it on.

WORKS BESIDE YOUR CHAT
QTIQuiz Creator opens in Chrome's side panel next to the chat (toolbar icon, or Alt+Shift+Q), or in a tab of its own. Your quizzes are saved in your browser to come back to.

PRIVATE BY DESIGN
No account, no server, no analytics. Your quizzes and settings stay in your browser. The extension reads only the chats it wrote a prompt into, and only to bring back the quiz you ask for.

Made by Decktly (decktly.app).
```

## Privacy practices tab

**Single purpose**

```
QTIQuiz Creator turns quiz questions written by an AI chat (ChatGPT, Claude or Gemini) into a Canvas quiz file (a QTI zip) the teacher imports into Canvas, and shows that quiz's code, equations, interactive parts and answer editor on Canvas.
```

**Permission justifications**

`storage`

```
Keeps the user's settings, the quiz being worked on, saved quizzes and a quiz sent from a chat reply, on the user's computer only (chrome.storage.local). Nothing is sent anywhere.
```

`sidePanel`

```
The app opens in Chrome's side panel beside the chat, from the toolbar icon, the keyboard shortcut, or the View questions button on a chat reply, so the teacher can see the chat and the quiz together.
```

`scripting`

```
A chat tab that was open before the extension was installed or updated has no content script yet; when the side panel opens beside it, the extension puts its content script into that tab (on chatgpt.com, claude.ai and gemini.google.com only). When a teacher turns the extension on for their school's own Canvas address, it registers its Canvas script for that address only.
```

Host permissions (`chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`, `*.instructure.com`)

```
On ChatGPT, Claude and Gemini, the extension puts the prompt the teacher wrote into the chat box, and adds a View questions button to the replies of that chat, which reads that reply's quiz and brings it to the app. It reads no other chat. On Canvas (instructure.com), it draws a quiz's interactive parts, equations and answer editor for the teacher and students taking a quiz made with QTIQuiz Creator.
```

Optional host permissions (`*.oaiusercontent.com`, `*.googleusercontent.com`, `https://*/*`)

```
Asked for only when needed, never at install. oaiusercontent.com and googleusercontent.com: where ChatGPT and Gemini keep the pictures they make; asked when the teacher brings an AI-made picture into a question, to download it. https://*/*: a school's own Canvas address (for example canvas.school.edu); asked when the teacher or student adds that address in the app, and used for that address only.
```

**Remote code**

No, I am not using remote code. (The package contains every script it runs; `npm run zip` checks this. A quiz's code
runner and custom pages run in a sandboxed extension page that can load nothing from the network.)

**Data usage**

Tick none of the data types: the extension collects and sends no user data. Then tick all three certifications:
no selling or transfer to third parties, no use unrelated to the single purpose, no use for creditworthiness or
lending.

**Privacy policy URL**

https://gist.github.com/keshavsbhandari/7997e06b4e05fd9da66d5dcf5a3b471e

(From `PRIVACY.md` in the repository; update the gist when it changes.)

## Distribution and support

**Homepage URL**

https://gist.github.com/keshavsbhandari/b8f956bc998643212f5fb36d28ec1e42 (the documentation, from `docs/`)

**Support URL**

The same documentation gist; questions go in its comments.

**Promo video**

Upload `video/qtiquiz-45s/renders/qtiquiz-45s.mp4` to YouTube (public or unlisted) and paste its link. The tall cut
is for YouTube Shorts and other phone feeds.

**Visibility**

Public. Regions: all.

## Test instructions (for the reviewer)

```
No account or sign-in is needed for the extension itself.
1. Click the toolbar icon (or press Alt+Shift+Q): QTIQuiz Creator opens in the side panel.
2. To see a finished quiz without a chat: copy the sample quiz at https://raw.githubusercontent.com/keshavsbhandari/QTIQuizCreator/main/store/showcase-quiz.json, then in the app press "Paste the AI's answer" (or click the box under "Bring the quiz in" and press Ctrl+V). Preview shows the six questions; Try it takes the quiz; Download QTI .zip makes the Canvas file.
3. With a chat: in step 1 press Open in ChatGPT, Claude or Gemini (a free account there is enough). The prompt is put into the chat box; send it. When the reply is done, press View questions under it.
4. Canvas: import the zip in any Canvas course (Settings → Import Course Content → QTI .zip file). Open the quiz as a student on *.instructure.com to see the interactive parts, equations and the answer editor.
The extension talks to no server of its own.
```

## Before submitting

- `privacy.html` at the repository root is an older draft (placeholders, no Gemini or Canvas). The policy to link is
  the gist above; update or remove `privacy.html` so the two cannot disagree.
- `DEFAULT_EXTENSION_LINK` (`src/lib/widgets/notice.ts`) is the store's search page for "QTIQuiz Creator". Once the
  listing is live, change it to the item's own URL so the notice students see links straight to it.
- The test instructions link `store/showcase-quiz.json` on `main`: merge this branch before submitting.
- The version is 0.5.0 (`package.json`). The store takes no new package while one is in review.
