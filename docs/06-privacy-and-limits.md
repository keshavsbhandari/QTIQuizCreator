# Privacy and limits

## Privacy

QTIQuiz Creator has no server, no account, no analytics and no advertising. Everything it keeps stays in your browser: your settings, your work, your saved quizzes and their images. It loads no code from anywhere. It sends nothing about you, your quizzes or your students to the developer or anyone else.

On the chat sites it puts prompts in the message box (you send them) and reads the replies of chats it wrote into, to find the quiz. It downloads a picture from the chat only after you ask for it. On Canvas it draws the quiz's parts and writes typed answers into Canvas's own answer box.

Code runners and custom pages run in a sandboxed page with no network access: they cannot reach Canvas, its cookies, the quiz or the web.

The full privacy policy: https://gist.github.com/keshavsbhandari/7997e06b4e05fd9da66d5dcf5a3b471e

## Permissions

| Permission | Why |
| --- | --- |
| storage | Settings, your work and saved quizzes |
| sidePanel | The app opens beside the chat |
| scripting | To start in chat tabs opened before install, and on a school's Canvas address once turned on |
| chatgpt.com, claude.ai, gemini.google.com | To put the prompt in the message box and find the quiz in the replies |
| *.instructure.com | To draw interactive parts, equations and the answer editor on Canvas |
| A school's Canvas address, where chats keep pictures | Asked for only when you use them; Chrome asks first |

## Limits

- Questions are multiple choice with one correct answer, or open-ended (essay questions, graded by hand).
- The zip makes a Classic Quiz; Canvas can migrate it to New Quizzes.
- Interactive parts and the answer editor need the extension in the student's browser (Chrome, Edge or Brave, on a computer). The answer editor is for Classic Quizzes; in New Quizzes, interactive parts and equations are drawn but answers use Canvas's own box.
- Code runners run JavaScript only.
- Equations rely on Canvas drawing LaTeX with MathJax. If a course shows the LaTeX itself, export with Canvas equation images instead.
- Getting a picture back from ChatGPT or Gemini depends on how those sites show pictures. If one does not come back, save it from the chat and upload it.
- Canvas changes its pages from time to time. Check one quiz as a student before using it in class.
