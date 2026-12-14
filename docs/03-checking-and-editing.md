# Checking and editing

## The quiz comes in

When the chat's reply with the quiz arrives, the app checks it and shows it in Preview. In a chat the app wrote into, each reply with a quiz also gets a **View questions** button. Or copy the reply and paste it on step 2: extra text and code fences are fine. Problems are listed by question. The JSON itself is under **Show the JSON**.

## Preview

Each question is shown as Canvas will show it, the right answer marked, with its difficulty and its points. The pill at the top gives the number of questions and the total points.

| On a question | What it does |
| --- | --- |
| **Edit** | Change the text, answers, which one is right, feedback, a model answer, or the interactive part |
| **Redo** | Select it to have the chat rewrite it (see below) |
| **Add image** | Upload a picture, or have the chat make one (**Make a picture**) or draw a diagram (**Draw a diagram**) |
| **Paste** | Paste a picture from the clipboard |
| **Delete** | Remove it; **Undo edit** brings it back |
| The difficulty tag | Change the difficulty: recall, conceptual or challenging |
| The points tag | Set the points by hand (see [Scoring and export](#file-04-scoring-and-export-md)) |

**Undo edit** takes back any change.

## Redo and add with the chat

Select questions with **Redo**, then click **Redo n in Claude** at the top right of Preview. The request goes into the chat's message box; add what should change and send it. The answer comes back by itself and replaces only those questions.

Point between two questions (or above the first, below the last) and click **+ Add a question here**. A request for one new question goes into the chat, ending with a line for what it should be about. The answer lands at that place.

## Images

With **Images** set in step 1, the chat adds them where they help: diagrams as SVG in the same reply, put on their questions when the quiz arrives; pictures (ChatGPT, Gemini) listed above Preview, where **Make them** asks for each in turn. Or use **Add image** on a question. A picture can also be dragged from the chat onto a question. Images are centered under the question, packed into the zip, and copied into the course's Files on import.

## Code, equations and tables

- **Code** in ```` ```python ```` fences is colored with one of 26 themes (**Code style**, in Build), with optional line numbers and a text size. Colors are written into the quiz, so Canvas keeps them.
- **Equations** in LaTeX, between `\( \)` in a sentence or `$$ $$` on their own line, are drawn in Preview and written for Canvas's MathJax, or, by a choice under Export, as Canvas equation images.
- **Tables** in Markdown (`| a | b |`, then `|---|---|`) become tables, each column aligned as written.

## Try it

**Try it** takes the quiz as a student would. It asks about time (a timer, a clock, or none), one question at a time or all at once, and what a wrong answer does (a hint, try again until right, or feedback). It remembers the choices. Code blocks get light or dark, line numbers and indent controls.

## Code snippet

The **Code snippet** tab turns any code into Canvas-ready HTML, colored the same way, for pages, assignments and announcements.
