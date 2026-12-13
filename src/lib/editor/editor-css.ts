// The answer editor's look, inside its shadow root (Canvas's styles stay out). Modeled on Decktly's
// note editor: a glass strip of tools, a quiet page, a slash menu of blocks.

export const EDITOR_CSS = /* css */ `
:host { all: initial; display: block; contain: layout style; }
* { box-sizing: border-box; }
.ed {
  --ink: #1d1b2e; --muted: #6b6984; --line: #e3e1ee; --soft: #f6f5fb; --page: #ffffff; --tint: rgba(255,255,255,.78);
  --accent: #5b4bdb; --accent-soft: rgba(91, 75, 219, .12); --sel: rgba(91, 75, 219, .2); --bad: #c0392b;
  --code-bg: #f6f8fa; --code-ink: #24292f;
  --mono: ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;
  font: 15px/1.6 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: var(--ink);
  position: relative; border: 1px solid var(--line); border-radius: 16px; background: var(--page);
  box-shadow: 0 1px 2px rgba(30, 20, 90, .05), 0 10px 30px -18px rgba(30, 20, 90, .25);
  transition: box-shadow .2s, border-color .2s;
}
.ed:focus-within { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); box-shadow: 0 0 0 4px var(--accent-soft), 0 10px 30px -18px rgba(30, 20, 90, .25); }
:host([data-theme="dark"]) .ed {
  --ink: #ecebf5; --muted: #a3a1bb; --line: #34324a; --soft: #22212f; --page: #1a1926; --tint: rgba(26,25,38,.82);
  --accent: #9d92ff; --accent-soft: rgba(157, 146, 255, .16); --sel: rgba(157, 146, 255, .28);
  --code-bg: #22272e; --code-ink: #adbac7;
}
:host(.full) { position: fixed !important; inset: 0; z-index: 2147483000; background: rgba(20, 18, 35, .45); padding: 3vh 4vw; backdrop-filter: blur(4px); }
:host(.full) .ed { height: 100%; display: flex; flex-direction: column; max-width: 980px; margin: 0 auto; }
:host(.full) .scroll { flex: 1; overflow: auto; }

.bar { position: sticky; top: 0; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; gap: 1px; padding: 6px 8px;
  border-bottom: 1px solid var(--line); background: var(--tint); backdrop-filter: blur(10px) saturate(1.4); border-radius: 16px 16px 0 0; }
.tool { all: unset; box-sizing: border-box; display: inline-grid; place-items: center; min-width: 30px; height: 30px; padding: 0 6px; border-radius: 9px;
  color: var(--muted); cursor: pointer; font: 600 12px/1 system-ui, sans-serif; transition: background .12s, color .12s; }
.tool svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.tool:hover { background: var(--soft); color: var(--ink); }
.tool[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); }
.tool:disabled { opacity: .35; cursor: default; background: none; }
.tool:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.sep { width: 1px; height: 18px; margin: 0 5px; background: var(--line); }
.grow { flex: 1; }
.cells { display: inline-flex; gap: 2px; margin-left: 4px; padding-left: 6px; border-left: 1px solid var(--line); }
.cell { all: unset; cursor: pointer; font: 500 12px/1 system-ui, sans-serif; color: var(--muted); padding: 7px 8px; border-radius: 8px; }
.cell:hover { background: var(--soft); color: var(--ink); }

.scroll { position: relative; }
.ProseMirror { outline: none; padding: 18px 22px 22px; min-height: var(--min-h, 180px); white-space: pre-wrap; word-wrap: break-word; caret-color: var(--accent);
  -webkit-font-variant-ligatures: none; font-variant-ligatures: none; }
.ProseMirror ::selection { background: var(--sel); }
.ProseMirror > * + * { margin-top: .65em; }
.ProseMirror p { margin: 0; }
.ProseMirror h1, .ProseMirror h2, .ProseMirror h3 { line-height: 1.25; margin: 1em 0 .3em; letter-spacing: -.01em; }
.ProseMirror h1 { font-size: 1.6em; } .ProseMirror h2 { font-size: 1.3em; } .ProseMirror h3 { font-size: 1.1em; }
.ProseMirror > :first-child { margin-top: 0; }
.ProseMirror ul, .ProseMirror ol { padding-left: 1.5em; margin: .4em 0; }
.ProseMirror li > p { margin: 0; }
.ProseMirror li + li { margin-top: .2em; }
.ProseMirror blockquote { margin: .6em 0; padding: .2em 0 .2em 1em; border-left: 3px solid var(--accent); color: var(--muted); }
.ProseMirror code { font-family: var(--mono); font-size: .88em; background: var(--soft); border: 1px solid var(--line); border-radius: 5px; padding: 1px 5px; }
.ProseMirror pre { font-family: var(--mono); font-size: 13.5px; line-height: 1.55; background: var(--code-bg); color: var(--code-ink); border: 1px solid var(--line);
  border-radius: 12px; padding: 12px 14px; overflow-x: auto; white-space: pre; position: relative; }
.ProseMirror pre code { background: none; border: 0; padding: 0; font-size: inherit; color: inherit; }
.ProseMirror pre::after { content: attr(data-language); position: absolute; top: 6px; right: 10px; font: 600 10px/1 system-ui; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); opacity: .7; }
.ProseMirror hr { border: 0; border-top: 2px solid var(--line); margin: 1.2em 0; }
.ProseMirror hr.ProseMirror-selectednode { border-top-color: var(--accent); }
.ProseMirror a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
.ProseMirror table { border-collapse: collapse; margin: .8em 0; table-layout: fixed; width: 100%; overflow: hidden; border-radius: 8px; }
.ProseMirror td, .ProseMirror th { border: 1px solid var(--line); padding: 6px 10px; vertical-align: top; min-width: 60px; position: relative; }
.ProseMirror th { background: var(--soft); font-weight: 600; text-align: left; }
.ProseMirror .selectedCell::after { content: ''; position: absolute; inset: 0; background: var(--sel); pointer-events: none; }
.ProseMirror .column-resize-handle { position: absolute; right: -2px; top: 0; bottom: -2px; width: 4px; background: var(--accent); pointer-events: none; }
.ProseMirror.resize-cursor { cursor: col-resize; }
.ProseMirror ul[data-type="taskList"] { list-style: none; padding-left: .2em; }
.ProseMirror ul[data-type="taskList"] li { display: flex; gap: .55em; align-items: flex-start; }
.ProseMirror ul[data-type="taskList"] li > label { margin-top: .25em; user-select: none; }
.ProseMirror ul[data-type="taskList"] li > div { flex: 1; }
.ProseMirror ul[data-type="taskList"] input { accent-color: var(--accent); width: 15px; height: 15px; }
.ProseMirror ul[data-type="taskList"] li[data-checked="true"] > div { color: var(--muted); text-decoration: line-through; }
.ProseMirror p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: var(--muted); opacity: .75; float: left; height: 0; pointer-events: none; }
.ProseMirror .ProseMirror-gapcursor { display: none; pointer-events: none; position: absolute; }
.ProseMirror .ProseMirror-gapcursor::after { content: ''; display: block; position: absolute; top: -2px; width: 20px; border-top: 1px solid var(--ink); animation: blink 1.1s steps(2, start) infinite; }
.ProseMirror-focused .ProseMirror-gapcursor { display: block; }
@keyframes blink { to { visibility: hidden; } }
.ProseMirror-selectednode { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 6px; }

/* Parts kept as they came: shown as they are, not written in. */
.keep { position: relative; margin: .8em 0; padding: 22px 10px 10px; border: 1px dashed var(--line); border-radius: 12px; }
.keep.ProseMirror-selectednode, .keep-inline.ProseMirror-selectednode { outline: 2px solid var(--accent); outline-offset: 2px; }
.keep-tag { position: absolute; top: 4px; left: 10px; color: var(--muted); font: 600 10px/1.4 system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase; }
.keep-body { display: block; overflow-x: auto; }
/* Shown with only its own (inline) styles, as students see it: none of the editor's own for code and tables. */
.ProseMirror .keep-body :is(pre, code, table, tr, td, th, p) { all: revert; }
.ProseMirror .keep-body pre::after { content: none; }
.keep-inline .keep-body { display: inline; }
.keep-body img { max-width: 100%; height: auto; }
.math-inline { cursor: pointer; padding: 0 2px; border-radius: 5px; }
.math-inline:hover, .math-block:hover { background: var(--accent-soft); }
.math-block { cursor: pointer; display: block; text-align: center; padding: 8px; border-radius: 10px; margin: .6em 0; }
.math-inline.picked, .math-block.picked { background: var(--accent-soft); }
.empty { color: var(--muted); font-style: italic; font-size: .9em; }
.bad { color: var(--bad); font-family: var(--mono); font-size: .9em; }
/* A font with math tables, as the system has one (none is fetched): without, Chrome draws \bar and \overline with no bar. */
math { font-size: 1.08em; font-family: "STIX Two Math", "Cambria Math", "Latin Modern Math", math; }

.foot { display: flex; align-items: center; gap: 12px; padding: 7px 14px 9px; border-top: 1px solid var(--line); font-size: 12px; color: var(--muted); }
.foot .hint b { font-weight: 600; color: var(--ink); opacity: .8; }
.status { display: inline-flex; align-items: center; gap: 6px; }
.status::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--status, #22a06b); }
.status:empty { display: none; }

.menu, .pop { position: absolute; z-index: 10; background: var(--page); border: 1px solid var(--line); border-radius: 14px;
  box-shadow: 0 18px 40px -12px rgba(20, 10, 70, .35); animation: rise .12s ease-out; }
@keyframes rise { from { opacity: 0; transform: translateY(4px); } }
.menu { width: 270px; max-height: 320px; overflow-y: auto; padding: 6px; }
.menu .none { padding: 8px 10px; color: var(--muted); font-size: 12.5px; margin: 0; }
.row { all: unset; box-sizing: border-box; display: flex; width: 100%; align-items: center; gap: 10px; padding: 7px 9px; border-radius: 10px; cursor: pointer; }
.row .ic { flex-shrink: 0; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; border: 1px solid var(--line); color: var(--muted); font: 700 11px system-ui; }
.row .ic svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.row b { display: block; font-size: 13px; font-weight: 600; }
.row small { display: block; color: var(--muted); font-size: 11.5px; }
.row[aria-selected="true"], .row:hover { background: var(--accent-soft); }
.row[aria-selected="true"] .ic { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 40%, var(--line)); }
.pop { padding: 10px; width: min(420px, 92%); display: grid; gap: 8px; }
.pop label { font-size: 12px; font-weight: 600; color: var(--muted); }
.pop input, .pop textarea, .pop select { font: 14px/1.4 var(--mono); color: var(--ink); background: var(--soft); border: 1px solid var(--line); border-radius: 9px; padding: 7px 9px; width: 100%; resize: vertical; }
.pop input:focus, .pop textarea:focus { outline: 2px solid var(--accent); outline-offset: 0; }
.pop .preview { min-height: 34px; padding: 6px; border-radius: 9px; border: 1px dashed var(--line); text-align: center; overflow-x: auto; }
.pop .acts { display: flex; gap: 6px; justify-content: flex-end; align-items: center; }
.pop .acts span { flex: 1; font-size: 11.5px; color: var(--muted); }
.pop button { all: unset; cursor: pointer; font: 600 12.5px system-ui; padding: 6px 12px; border-radius: 9px; border: 1px solid var(--line); color: var(--ink); }
.pop button.go { background: var(--accent); border-color: var(--accent); color: #fff; }
.pop button.del { color: var(--bad); }
.pop .chips { display: flex; flex-wrap: wrap; gap: 4px; }
.pop .chips button { font: 500 12px var(--mono); padding: 3px 8px; }

/* code colors */
.hljs-keyword, .hljs-selector-tag, .hljs-built_in, .hljs-name, .hljs-tag { color: #cf222e; }
.hljs-string, .hljs-attr, .hljs-symbol, .hljs-bullet, .hljs-addition, .hljs-regexp { color: #0a3069; }
.hljs-title, .hljs-section, .hljs-title.function_ { color: #8250df; }
.hljs-number, .hljs-literal, .hljs-variable, .hljs-template-variable, .hljs-attribute, .hljs-type { color: #0550ae; }
.hljs-comment, .hljs-quote, .hljs-meta { color: #6e7781; font-style: italic; }
.hljs-deletion { color: #82071e; }
.hljs-params { color: inherit; }
:host([data-theme="dark"]) .hljs-keyword, :host([data-theme="dark"]) .hljs-selector-tag, :host([data-theme="dark"]) .hljs-built_in, :host([data-theme="dark"]) .hljs-name, :host([data-theme="dark"]) .hljs-tag { color: #f47067; }
:host([data-theme="dark"]) .hljs-string, :host([data-theme="dark"]) .hljs-attr, :host([data-theme="dark"]) .hljs-regexp { color: #96d0ff; }
:host([data-theme="dark"]) .hljs-title, :host([data-theme="dark"]) .hljs-section { color: #dcbdfb; }
:host([data-theme="dark"]) .hljs-number, :host([data-theme="dark"]) .hljs-literal, :host([data-theme="dark"]) .hljs-variable, :host([data-theme="dark"]) .hljs-type, :host([data-theme="dark"]) .hljs-attribute { color: #6cb6ff; }
:host([data-theme="dark"]) .hljs-comment, :host([data-theme="dark"]) .hljs-quote, :host([data-theme="dark"]) .hljs-meta { color: #768390; }
/* Code's own bright or dark, where the student chose one (the page's light or dark otherwise). */
:host([data-code="light"]) .ProseMirror pre { background: #f6f8fa; color: #24292f; }
:host([data-code="light"]) pre .hljs-keyword, :host([data-code="light"]) pre .hljs-selector-tag, :host([data-code="light"]) pre .hljs-built_in, :host([data-code="light"]) pre .hljs-name, :host([data-code="light"]) pre .hljs-tag { color: #cf222e; }
:host([data-code="light"]) pre .hljs-string, :host([data-code="light"]) pre .hljs-attr, :host([data-code="light"]) pre .hljs-symbol, :host([data-code="light"]) pre .hljs-bullet, :host([data-code="light"]) pre .hljs-addition, :host([data-code="light"]) pre .hljs-regexp { color: #0a3069; }
:host([data-code="light"]) pre .hljs-title, :host([data-code="light"]) pre .hljs-section { color: #8250df; }
:host([data-code="light"]) pre .hljs-number, :host([data-code="light"]) pre .hljs-literal, :host([data-code="light"]) pre .hljs-variable, :host([data-code="light"]) pre .hljs-template-variable, :host([data-code="light"]) pre .hljs-attribute, :host([data-code="light"]) pre .hljs-type { color: #0550ae; }
:host([data-code="light"]) pre .hljs-comment, :host([data-code="light"]) pre .hljs-quote, :host([data-code="light"]) pre .hljs-meta { color: #6e7781; }
:host([data-code="dark"]) .ProseMirror pre { background: #22272e; color: #adbac7; }
:host([data-code="dark"]) pre .hljs-keyword, :host([data-code="dark"]) pre .hljs-selector-tag, :host([data-code="dark"]) pre .hljs-built_in, :host([data-code="dark"]) pre .hljs-name, :host([data-code="dark"]) pre .hljs-tag { color: #f47067; }
:host([data-code="dark"]) pre .hljs-string, :host([data-code="dark"]) pre .hljs-attr, :host([data-code="dark"]) pre .hljs-symbol, :host([data-code="dark"]) pre .hljs-bullet, :host([data-code="dark"]) pre .hljs-addition, :host([data-code="dark"]) pre .hljs-regexp { color: #96d0ff; }
:host([data-code="dark"]) pre .hljs-title, :host([data-code="dark"]) pre .hljs-section { color: #dcbdfb; }
:host([data-code="dark"]) pre .hljs-number, :host([data-code="dark"]) pre .hljs-literal, :host([data-code="dark"]) pre .hljs-variable, :host([data-code="dark"]) pre .hljs-template-variable, :host([data-code="dark"]) pre .hljs-attribute, :host([data-code="dark"]) pre .hljs-type { color: #6cb6ff; }
:host([data-code="dark"]) pre .hljs-comment, :host([data-code="dark"]) pre .hljs-quote, :host([data-code="dark"]) pre .hljs-meta { color: #768390; }
`;
