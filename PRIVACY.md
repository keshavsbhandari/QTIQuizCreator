# QTIQuiz Creator Privacy Policy

Last updated: 2026-12-29

QTIQuiz Creator is a Chrome extension for teachers who use Canvas. It writes a prompt for ChatGPT, Claude or Gemini, takes the quiz the chat writes back, lets the teacher check and edit it, and downloads it as a QTI zip that Canvas imports. With the extension on, Canvas quiz pages also get interactive parts, an answer editor and a cleaner look, for teachers and students.

It runs in your browser. It has no server of its own, no account, no analytics and no advertising. It does not collect, sell or share your personal data.

## Where it runs, and what it reads there

**chatgpt.com, chat.openai.com, claude.ai and gemini.google.com.** When you press **Add to** (or **Redo**, **+ Add a question here**, **Make a picture**, **Draw a diagram**), the extension puts the prompt into the chat's message box. You send it yourself. The one exception is a picture request you start with **Make them**: there the extension presses the chat's send button for each picture in turn, as you asked. In a chat it wrote into, it reads the code blocks in the chat's replies to find the quiz, and, after you ask for a picture or diagram, the pictures in the reply. It reads nothing else on these sites. To know which chats it wrote into, it keeps a list of those chats' addresses in the page's session storage, which the browser clears when the tab closes. It also notes the chat's name and, where the page shows it, the model's name, so a quiz can say which chat wrote it.

**Canvas** (`*.instructure.com`; a school's own Canvas on a `.edu` address once you turn that on; any other address you add in the app). On a Canvas page, the extension draws the quiz's interactive parts, equations and code, the answer editor for written answers, and the page's look. It reads the page to do so: the quiz's questions, Canvas's list of questions and clock, and what is typed in an answer box. It writes what you type in its answer editor into Canvas's own answer box, so Canvas saves and submits the answer as usual. On a `.edu` site, it first checks that the page is Canvas and leaves any other page alone. None of this is sent to the developer or to anyone else.

## What it stores, and where

Everything the extension keeps stays in your browser, on your device:

- **The extension's storage** (`chrome.storage.local`): your settings (code style, scoring, export options), the quiz you are working on and its step 1 settings, your saved settings, the quizzes kept under **Saved**, the Canvas addresses you added, and your choices for the Canvas page's look (light or dark, code bright or dark, the time shown or hidden, the quiz's width, the look on or off).
- **The extension's database** (IndexedDB): pictures you upload or that the chat made for a question.
- **Session storage**: a quiz on its way from a chat to the app, and a picture request waiting for its picture. The browser clears these when it closes.
- **Local storage** on the extension's own pages: small display choices, such as the theme, whether you took the tour, and your **Try it** choices. On Canvas's site: whether you prefer Canvas's own editor to the extension's.

A quiz you download is a zip file you save where you like. It carries the quiz and the settings it was made with, so you can open it again in the app.

Removing the extension removes its storage and database. Saved quizzes can also be deleted one by one under **Saved**.

## Network access

The extension sends nothing about you, your quizzes or your students to the developer or to anyone else. It loads no code from anywhere: everything it runs is in the package.

It makes network requests in one case, which you start: **a picture from the chat**. When ChatGPT or Gemini makes a picture you asked for, the extension downloads that picture from where the chat keeps it (`*.oaiusercontent.com`, `*.googleusercontent.com`, or the chat's own site), with your browser's own sign-in for that site, so it can be added to your question. Chrome asks you to allow this the first time.

Other things that reach the network do so as your browser normally would:

- **Canvas** loads the quizzes you import, and, if you export equations as Canvas equation images, draws those images from your school's Canvas.
- **Links** you click open in your browser like any other link: the Chrome Web Store link in the notice for students, the "Powered by Decktly.app" link (decktly.app), and the Venmo and PayPal links on the Support page.

## Code in a quiz

A quiz can carry a code runner or a custom page that students try. These run in a sandboxed page of the extension that has no network access at all: they cannot reach Canvas, its cookies, the quiz, your storage or the web. Formulas in an explorer are read by the extension's own math reader, which cannot run code.

## Permissions

- **storage**: to keep your settings, your work and your saved quizzes, as described above.
- **sidePanel**: the app opens in Chrome's side panel, beside the chat.
- **scripting**: to put the extension's script into a chat tab that was open before the extension was installed or updated, and to run it on a school's Canvas address once you turn that on (also in Canvas tabs already open there).
- **Sites**: the chat sites and `*.instructure.com`, as described above. A school's own Canvas address, and the sites where chats keep their pictures, are asked for only when you choose to use them, and Chrome asks you first. You can take any of them back at `chrome://extensions` (QTIQuiz Creator, Details, Site access).

It does not read your browsing history, other tabs, or sites it is not on.

## Students

Students who take a quiz on Canvas with the extension on get the same: interactive parts, the answer editor and the page's look. Their answers go to Canvas, as with Canvas's own editor. The extension sends nothing about them anywhere, and keeps only the display choices listed above in their own browser.

## Children

QTIQuiz Creator is a general-purpose tool and does not knowingly collect personal data from anyone, including children.

## Changes

If this policy changes, the updated version will be posted at this address with a new date.

## Contact

Leave a comment on this page.
