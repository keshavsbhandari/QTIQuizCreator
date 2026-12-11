// The widgets' look, inside each widget's shadow root: nothing of Canvas's styles reaches in, and
// nothing here reaches out. Light and dark follow the host's data-theme.

export const WIDGET_CSS = /* css */ `
:host { all: initial; display: block; margin: 14px 0; contain: layout style; }
* { box-sizing: border-box; }
.w {
  --ink: #1d1b2e; --muted: #64627a; --line: #e4e2f0; --soft: #f6f5fc; --card: #ffffff;
  --accent: #5b4bdb; --accent-soft: #ecebff; --accent-ink: #ffffff; --good: #138a52; --bad: #c0392b;
  --c1: #5b4bdb; --c2: #e0662f; --c3: #13896f; --c4: #c2368a; --c5: #2b7bd6;
  --mono: ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;
  font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: var(--ink); background: var(--card); border: 1px solid var(--line); border-radius: 16px;
  box-shadow: 0 1px 2px rgba(30, 20, 90, .05), 0 8px 24px -12px rgba(30, 20, 90, .18);
  overflow: hidden;
}
:host([data-theme="dark"]) .w {
  --ink: #ecebf5; --muted: #a3a1bb; --line: #34324a; --soft: #22212f; --card: #1a1926;
  --accent: #8f83ff; --accent-soft: #2c2850; --accent-ink: #14121f;
  --c1: #9d92ff; --c2: #ff9a62; --c3: #4fd1ae; --c4: #f37cc0; --c5: #6fb3ff;
  box-shadow: 0 8px 24px -12px rgba(0, 0, 0, .6);
}
.head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--line);
  background: linear-gradient(180deg, var(--soft), transparent); }
.badge { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 650; letter-spacing: .04em;
  text-transform: uppercase; color: var(--accent); background: var(--accent-soft); padding: 3px 9px; border-radius: 99px; white-space: nowrap; }
.badge svg { width: 12px; height: 12px; }
.title { font-weight: 650; font-size: 15px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prompt { padding: 10px 16px 0; color: var(--muted); }
.body { padding: 14px 16px 16px; display: grid; gap: 14px; }
button { font: inherit; cursor: pointer; border-radius: 9px; border: 1px solid var(--line); background: var(--card); color: var(--ink);
  padding: 5px 12px; transition: background .15s, border-color .15s, transform .05s; }
button:hover { border-color: var(--accent); }
button:active { transform: translateY(1px); }
button.primary { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); font-weight: 600; }
button.ghost { border-color: transparent; background: transparent; color: var(--muted); }
button.ghost:hover { color: var(--accent); background: var(--accent-soft); }
button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

/* explorer */
.sliders { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px 18px; }
.slider { display: grid; gap: 4px; padding: 10px 12px; border-radius: 12px; background: var(--soft); }
.slider-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.slider-name { font-weight: 600; font-size: 13px; }
.slider-val { display: inline-flex; align-items: baseline; gap: 4px; font-family: var(--mono); font-size: 13px; color: var(--accent); }
.slider-val input { width: 74px; font: inherit; color: inherit; text-align: right; border: 1px solid transparent; background: transparent; border-radius: 6px; padding: 1px 4px; }
.slider-val input:hover, .slider-val input:focus { border-color: var(--line); background: var(--card); }
input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 22px; background: transparent; margin: 0; }
input[type=range]::-webkit-slider-runnable-track { height: 6px; border-radius: 99px;
  background: linear-gradient(90deg, var(--accent) var(--fill, 50%), var(--line) var(--fill, 50%)); }
input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; margin-top: -6px; border-radius: 50%;
  background: var(--card); border: 2px solid var(--accent); box-shadow: 0 2px 6px rgba(40, 30, 120, .25); }
.readouts { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.readout { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; }
.readout-label { font-size: 12px; color: var(--muted); }
.readout-val { font-family: var(--mono); font-size: 20px; font-weight: 600; letter-spacing: -.01em; }
.readout-val small { font-size: 12px; color: var(--muted); font-weight: 500; margin-left: 4px; }
.plot { position: relative; border: 1px solid var(--line); border-radius: 12px; padding: 6px; }
.plot svg { display: block; width: 100%; height: auto; overflow: visible; font-family: system-ui, sans-serif; }
.plot .grid line { stroke: var(--line); }
.plot .axis { stroke: var(--muted); stroke-width: 1.2; }
.plot .tick { fill: var(--muted); font-size: 11px; }
.plot .alabel { fill: var(--muted); font-size: 12px; font-weight: 600; }
.plot .curve { fill: none; stroke-width: 2.6; stroke-linejoin: round; stroke-linecap: round; }
.plot .hover-line { stroke: var(--muted); stroke-dasharray: 3 3; }
.plot .pt-label { font-size: 11.5px; font-weight: 600; fill: var(--ink); paint-order: stroke; stroke: var(--card); stroke-width: 4px; }
.tip { position: absolute; pointer-events: none; background: var(--ink); color: var(--card); font: 12px/1.35 var(--mono);
  padding: 5px 8px; border-radius: 8px; white-space: nowrap; transform: translate(-50%, -110%); opacity: .94; }
.legend { display: flex; gap: 14px; flex-wrap: wrap; padding: 2px 6px 4px; font-size: 12.5px; color: var(--muted); }
.legend span::before { content: ''; display: inline-block; width: 14px; height: 3px; border-radius: 2px; background: var(--c, var(--c1)); margin-right: 6px; vertical-align: middle; }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.grow { flex: 1; }

/* data */
.table-wrap { max-height: 320px; overflow: auto; border: 1px solid var(--line); border-radius: 12px; }
table { border-collapse: collapse; width: 100%; font-size: 13.5px; }
th, td { padding: 7px 12px; text-align: left; border-bottom: 1px solid var(--line); }
td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
th { position: sticky; top: 0; background: var(--soft); font-weight: 600; cursor: pointer; user-select: none; white-space: nowrap; }
th:hover { color: var(--accent); }
th .arrow { opacity: .5; margin-left: 4px; font-size: 10px; }
tr:last-child td { border-bottom: 0; }
tbody tr:hover td { background: var(--soft); }
.seg { display: inline-flex; border: 1px solid var(--line); border-radius: 10px; padding: 2px; gap: 2px; }
.seg button { border: 0; padding: 4px 10px; border-radius: 8px; }
.seg button[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
select { font: inherit; color: var(--ink); background: var(--card); border: 1px solid var(--line); border-radius: 9px; padding: 4px 8px; }

/* code */
.code { display: grid; grid-template-columns: auto 1fr; border: 1px solid var(--line); border-radius: 12px; overflow: hidden;
  background: #16151f; color: #e8e6f5; font: 13px/1.55 var(--mono); }
.gutter { padding: 10px 8px 10px 12px; text-align: right; color: #6c6a85; user-select: none; white-space: pre; }
.code textarea { all: unset; display: block; white-space: pre; overflow: auto; padding: 10px 12px; min-height: 140px; max-height: 420px; tab-size: 2; caret-color: #a99dff; }
:host([data-code="light"]) .code { background: #f6f8fa; color: #24292f; }
:host([data-code="light"]) .gutter { color: #8c959f; }
:host([data-code="light"]) .code textarea { caret-color: #534ab7; }
.console { border-radius: 12px; background: var(--soft); border: 1px solid var(--line); font: 12.5px/1.5 var(--mono); padding: 10px 12px; min-height: 44px; max-height: 240px; overflow: auto; white-space: pre-wrap; }
.console .err { color: var(--bad); }
.console .info { color: var(--muted); }
.kbd { font: 11px var(--mono); color: var(--muted); }

/* html */
iframe.page { display: block; width: 100%; border: 1px solid var(--line); border-radius: 12px; background: #fff; min-height: 120px; }
.note { font-size: 12px; color: var(--muted); }
.error { color: var(--bad); font-size: 13px; }
`;
