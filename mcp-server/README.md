# QTIQuiz Creator MCP server

Lets Claude write a multiple-choice quiz from your course material, check it, and put it into Canvas, all in one conversation.
It uses the same quiz JSON format as the QTIQuiz Creator browser extension.

The server does not call any AI itself: Claude writes the questions. It only needs a Canvas token, and only for the Canvas tools.

## What it offers

| Name | What it does | Needs Canvas token |
| --- | --- | --- |
| `write_quiz` (prompt) | Starts a quiz-writing request with the guidelines and JSON format filled in | No |
| `validate_quiz` | Checks the quiz: exactly one correct option per question, no empty or duplicate options | No |
| `export_qti_zip` | Saves a QTI 1.2 `.zip` to import in Canvas (Settings → Import Course Content → QTI .zip file) | No |
| `list_courses` | Lists the courses you teach, with their ids | Yes |
| `list_course_pages` / `read_course_page` | Reads Canvas pages to write questions from | Yes |
| `list_quizzes` | Lists the quizzes already in a course | Yes |
| `create_canvas_quiz` | Creates the quiz in Canvas with all questions, answers and per-answer feedback | Yes |

Quizzes are created **unpublished** unless you ask to publish. Answer order is shuffled so the correct answer is not always first.
`create_canvas_quiz` makes Classic Quizzes; Canvas can migrate them to New Quizzes.

## Setup

1. Install (Node.js 18 or later):
   ```bash
   cd mcp-server && npm install
   ```
2. Get a Canvas access token: in Canvas, **Account → Settings → Approved Integrations → + New Access Token**.
   Some schools turn this off; if so, use `export_qti_zip`, which needs no token.
3. Add the server to Claude.

   **Claude Code:**
   ```bash
   claude mcp add qti-quiz-creator -e CANVAS_BASE_URL=https://canvas.yourschool.edu -e CANVAS_API_TOKEN=your-token -- node /absolute/path/to/mcp-server/src/index.js
   ```

   **Claude Desktop:** add this to `claude_desktop_config.json` (Settings → Developer → Edit Config), then restart:
   ```json
   {
     "mcpServers": {
       "qti-quiz-creator": {
         "command": "node",
         "args": ["/absolute/path/to/mcp-server/src/index.js"],
         "env": {
           "CANVAS_BASE_URL": "https://canvas.yourschool.edu",
           "CANVAS_API_TOKEN": "your-token"
         }
       }
     }
   }
   ```

Optional: `QTI_OUTPUT_DIR` sets where zips are saved (default `~/Downloads`).

The token acts as you in Canvas, so keep it out of git and revoke it in Canvas settings when you no longer need it.

## Using it

Ask Claude something like:

> Write a 10-question quiz on the attached Week 3 slides and create it in my Data Structures course.

or start from the `write_quiz` prompt. Claude will find the course, write the questions, run `validate_quiz`, show them to you, then create the quiz.

## Development

```bash
npm test
```

The tests run a real MCP client against the server and a mock Canvas API, so they need no Canvas account.
They check the Canvas requests the server makes; they have not been run against a live Canvas instance.
