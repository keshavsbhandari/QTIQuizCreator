// What an interactive part of a question is: a small JSON description, never code of its own (except
// the "code" and "html" kinds, which only ever run in the extension's sandboxed page). The quiz JSON
// carries it as "interactive"; the export writes it into the question as a marker that the extension
// finds on Canvas and draws, with a readable note for anyone without the extension.

import { escapeHtml } from '../html';
import { compile, ExprError, parse, variablesOf } from './expr';

export interface Param {
  name: string;
  label?: string;
  min: number;
  max: number;
  step?: number;
  value?: number;
  unit?: string;
}

export interface Output {
  label: string;
  expr: string;
  unit?: string;
  digits?: number;
}

export interface Curve {
  expr: string;
  label?: string;
}

export interface Plot {
  curves: Curve[];
  x: { name?: string; min: number; max: number; label?: string };
  y?: { min?: number; max?: number; label?: string };
  /** Points drawn on the plot (the top of a curve, a root…), each an x and y formula. */
  points?: { x: string; y: string; label?: string }[];
}

interface Base {
  title?: string;
  /** One line under the title: what to do with it. */
  prompt?: string;
}

export interface ExplorerSpec extends Base {
  kind: 'explorer';
  params: Param[];
  outputs?: Output[];
  plot?: Plot;
}

export interface DataSpec extends Base {
  kind: 'data';
  columns: string[];
  rows: (string | number)[][];
  chart?: { type: 'bar' | 'line' | 'scatter'; x: string; y: string[] };
}

export interface CodeSpec extends Base {
  kind: 'code';
  language: 'javascript';
  code: string;
}

export interface HtmlSpec extends Base {
  kind: 'html';
  html: string;
  height?: number;
}

export type Interactive = ExplorerSpec | DataSpec | CodeSpec | HtmlSpec;
export type InteractiveKind = Interactive['kind'];

export const INTERACTIVE_KINDS: { kind: InteractiveKind; label: string; note: string }[] = [
  { kind: 'explorer', label: 'Explorer', note: 'Sliders that change a model, with live values and a graph' },
  { kind: 'data', label: 'Data', note: 'A table students sort, with a chart' },
  { kind: 'code', label: 'Code runner', note: 'JavaScript students edit and run' },
  { kind: 'html', label: 'Custom page', note: 'Your own HTML, CSS and JavaScript, run apart from Canvas' },
];

const MAX_HTML = 60_000;
const MAX_CODE = 20_000;
const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Checks "interactive" from the quiz JSON: a clean copy, or what is wrong with it. */
export function readInteractive(raw: unknown, label = 'Interactive'): { spec?: Interactive; problems: string[] } {
  const problems: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { problems: [`${label}: must be an object with a "kind".`] };
  }
  const r = raw as Record<string, unknown>;
  const base: Base = {};
  const title = str(r.title, 120);
  const prompt = str(r.prompt, 400);
  if (title) base.title = title;
  if (prompt) base.prompt = prompt;

  const checkExpr = (src: unknown, where: string, known: Set<string>): string | undefined => {
    if (typeof src !== 'string' || !src.trim()) {
      problems.push(`${label}: ${where} needs a formula.`);
      return undefined;
    }
    try {
      parse(src);
      const unknown = variablesOf(src).filter(v => !known.has(v));
      if (unknown.length) {
        problems.push(`${label}: ${where} uses ${unknown.map(v => `“${v}”`).join(', ')}, which ${unknown.length === 1 ? 'is not a slider' : 'are not sliders'}.`);
      }
    } catch (error) {
      problems.push(`${label}: ${where}: ${(error as ExprError).message}`);
    }
    return src.trim();
  };

  switch (r.kind) {
    case 'explorer': {
      const params: Param[] = [];
      const rawParams = Array.isArray(r.params) ? r.params : [];
      if (!rawParams.length || rawParams.length > 8) {
        problems.push(`${label}: an explorer needs 1 to 8 sliders in "params".`);
      }
      rawParams.slice(0, 8).forEach((p: unknown, i: number) => {
        const q = (p ?? {}) as Record<string, unknown>;
        const name = str(q.name, 30) ?? '';
        const min = num(q.min);
        const max = num(q.max);
        if (!NAME.test(name)) {
          problems.push(`${label}: slider ${i + 1} needs a "name" made of letters, digits and _.`);
          return;
        }
        if (min === undefined || max === undefined || !(max > min)) {
          problems.push(`${label}: slider “${name}” needs numbers "min" < "max".`);
          return;
        }
        const step = num(q.step);
        const value = num(q.value);
        params.push({
          name,
          ...(str(q.label, 80) ? { label: str(q.label, 80) } : {}),
          min,
          max,
          ...(step && step > 0 ? { step } : {}),
          value: value === undefined ? min : Math.min(max, Math.max(min, value)),
          ...(str(q.unit, 20) ? { unit: str(q.unit, 20) } : {}),
        });
      });
      const names = new Set(params.map(p => p.name));
      const outputs: Output[] = [];
      (Array.isArray(r.outputs) ? r.outputs : []).slice(0, 8).forEach((o: unknown, i: number) => {
        const q = (o ?? {}) as Record<string, unknown>;
        const expr = checkExpr(q.expr, `readout ${i + 1}`, names);
        if (!expr) return;
        const digits = num(q.digits);
        outputs.push({
          label: str(q.label, 80) || `Value ${i + 1}`,
          expr,
          ...(str(q.unit, 20) ? { unit: str(q.unit, 20) } : {}),
          ...(digits !== undefined ? { digits: Math.max(0, Math.min(8, Math.round(digits))) } : {}),
        });
      });
      let plot: Plot | undefined;
      if (r.plot && typeof r.plot === 'object') {
        const pl = r.plot as Record<string, unknown>;
        const xr = (pl.x ?? {}) as Record<string, unknown>;
        const xName = str(xr.name, 30) || 'x';
        const xmin = num(xr.min);
        const xmax = num(xr.max);
        if (xmin === undefined || xmax === undefined || !(xmax > xmin)) {
          problems.push(`${label}: the plot needs "x": {"min", "max"} with min < max.`);
        }
        const withX = new Set([...names, xName]);
        const rawCurves = Array.isArray(pl.curves) ? pl.curves : typeof pl.expr === 'string' || typeof pl.y === 'string' ? [{ expr: pl.expr ?? pl.y }] : [];
        const curves: Curve[] = [];
        rawCurves.slice(0, 5).forEach((c: unknown, i: number) => {
          const q = (typeof c === 'string' ? { expr: c } : c ?? {}) as Record<string, unknown>;
          const expr = checkExpr(q.expr, `curve ${i + 1}`, withX);
          if (expr) curves.push({ expr, ...(str(q.label, 60) ? { label: str(q.label, 60) } : {}) });
        });
        if (!curves.length) problems.push(`${label}: the plot needs at least one curve in "curves".`);
        const yr = (pl.y && typeof pl.y === 'object' ? pl.y : {}) as Record<string, unknown>;
        const points: NonNullable<Plot['points']> = [];
        (Array.isArray(pl.points) ? pl.points : []).slice(0, 6).forEach((pt: unknown, i: number) => {
          const q = (pt ?? {}) as Record<string, unknown>;
          const x = checkExpr(q.x, `point ${i + 1}'s x`, names);
          const y = checkExpr(q.y, `point ${i + 1}'s y`, names);
          if (x && y) points.push({ x, y, ...(str(q.label, 40) ? { label: str(q.label, 40) } : {}) });
        });
        const ymin = num(yr.min);
        const ymax = num(yr.max);
        plot = {
          curves,
          x: { name: xName, min: xmin ?? 0, max: xmax ?? 1, ...(str(xr.label, 60) ? { label: str(xr.label, 60) } : {}) },
          ...(ymin !== undefined || ymax !== undefined || str(yr.label, 60)
            ? { y: { ...(ymin !== undefined ? { min: ymin } : {}), ...(ymax !== undefined ? { max: ymax } : {}), ...(str(yr.label, 60) ? { label: str(yr.label, 60) } : {}) } }
            : {}),
          ...(points.length ? { points } : {}),
        };
      }
      if (!outputs.length && !plot) {
        problems.push(`${label}: an explorer needs "outputs" (readouts), a "plot", or both.`);
      }
      return problems.length ? { problems } : { spec: { kind: 'explorer', ...base, params, ...(outputs.length ? { outputs } : {}), ...(plot ? { plot } : {}) }, problems };
    }
    case 'data': {
      const columns = (Array.isArray(r.columns) ? r.columns : []).map(c => String(c ?? '').trim().slice(0, 60));
      if (columns.length < 1 || columns.length > 12 || columns.some(c => !c)) {
        problems.push(`${label}: "columns" needs 1 to 12 names.`);
      }
      const rawRows = Array.isArray(r.rows) ? r.rows : [];
      if (!rawRows.length || rawRows.length > 300) {
        problems.push(`${label}: "rows" needs 1 to 300 rows.`);
      }
      const rows = rawRows.slice(0, 300).map(row =>
        columns.map((_, i) => {
          const cell = Array.isArray(row) ? row[i] : undefined;
          return typeof cell === 'number' && Number.isFinite(cell) ? cell : String(cell ?? '').slice(0, 200);
        }),
      );
      let chart: DataSpec['chart'];
      if (r.chart && typeof r.chart === 'object') {
        const c = r.chart as Record<string, unknown>;
        const type = c.type === 'line' || c.type === 'scatter' ? c.type : 'bar';
        const x = str(c.x, 60) ?? columns[0] ?? '';
        const y = (Array.isArray(c.y) ? c.y : typeof c.y === 'string' ? [c.y] : []).map(v => String(v).trim()).filter(v => columns.includes(v));
        if (!columns.includes(x)) problems.push(`${label}: the chart's "x" must be one of the columns.`);
        if (!y.length) problems.push(`${label}: the chart's "y" must name one or more columns.`);
        chart = { type, x, y: y.slice(0, 4) };
      }
      return problems.length ? { problems } : { spec: { kind: 'data', ...base, columns, rows, ...(chart ? { chart } : {}) }, problems };
    }
    case 'code': {
      const code = typeof r.code === 'string' ? r.code : '';
      if (code.length > MAX_CODE) problems.push(`${label}: the code can be at most ${MAX_CODE} characters.`);
      if (r.language !== undefined && r.language !== 'javascript' && r.language !== 'js') {
        problems.push(`${label}: the code runner runs JavaScript only ("language": "javascript").`);
      }
      return problems.length ? { problems } : { spec: { kind: 'code', ...base, language: 'javascript', code }, problems };
    }
    case 'html': {
      const html = typeof r.html === 'string' ? r.html : '';
      if (!html.trim()) problems.push(`${label}: "html" is empty.`);
      if (html.length > MAX_HTML) problems.push(`${label}: the page can be at most ${MAX_HTML} characters.`);
      const height = num(r.height);
      return problems.length
        ? { problems }
        : { spec: { kind: 'html', ...base, html, ...(height ? { height: Math.min(1400, Math.max(120, Math.round(height))) } : {}) }, problems };
    }
    default:
      return { problems: [`${label}: "kind" must be one of ${INTERACTIVE_KINDS.map(k => `"${k.kind}"`).join(', ')}.`] };
  }
}

/** Starting points for the editor's "Add interactive" menu. */
export const INTERACTIVE_TEMPLATES: Record<InteractiveKind, Interactive> = {
  explorer: {
    kind: 'explorer',
    title: 'Projectile launcher',
    prompt: 'Move the sliders and watch the path change.',
    params: [
      { name: 'v0', label: 'Launch speed', min: 5, max: 40, step: 1, value: 20, unit: 'm/s' },
      { name: 'theta', label: 'Angle', min: 5, max: 85, step: 1, value: 45, unit: '°' },
    ],
    outputs: [
      { label: 'Range', expr: 'v0^2 * sin(2*deg(theta)) / 9.81', unit: 'm', digits: 1 },
      { label: 'Peak height', expr: '(v0*sin(deg(theta)))^2 / (2*9.81)', unit: 'm', digits: 1 },
    ],
    plot: {
      curves: [{ expr: 'x*tan(deg(theta)) - 9.81*x^2/(2*(v0*cos(deg(theta)))^2)', label: 'Path' }],
      x: { name: 'x', min: 0, max: 170, label: 'Distance (m)' },
      y: { min: 0, max: 85, label: 'Height (m)' },
    },
  },
  data: {
    kind: 'data',
    title: 'Plant growth by light level',
    prompt: 'Sort the table and compare the groups.',
    columns: ['Hours of light', 'Height (cm)', 'Leaves'],
    rows: [[4, 6.1, 5], [8, 10.4, 8], [12, 14.9, 11], [16, 15.6, 12], [20, 13.2, 10]],
    chart: { type: 'line', x: 'Hours of light', y: ['Height (cm)'] },
  },
  code: {
    kind: 'code',
    title: 'Try the function',
    prompt: 'Change the input and run it again.',
    language: 'javascript',
    code: 'function collatz(n) {\n  let steps = 0;\n  while (n !== 1) {\n    n = n % 2 === 0 ? n / 2 : 3 * n + 1;\n    steps++;\n  }\n  return steps;\n}\n\nconsole.log(collatz(27));',
  },
  html: {
    kind: 'html',
    title: 'Color mixer',
    html: '<!doctype html>\n<style>body{font:15px system-ui;margin:16px}label{display:block;margin:6px 0}#swatch{height:80px;border-radius:12px;margin-top:10px}</style>\n<label>Red <input id="r" type="range" max="255" value="200"></label>\n<label>Green <input id="g" type="range" max="255" value="80"></label>\n<label>Blue <input id="b" type="range" max="255" value="160"></label>\n<div id="swatch"></div><p id="out"></p>\n<script>\nconst f = () => { const [r,g,b] = ["r","g","b"].map(id => +document.getElementById(id).value);\n  document.getElementById("swatch").style.background = `rgb(${r},${g},${b})`;\n  document.getElementById("out").textContent = `rgb(${r}, ${g}, ${b})`; };\ndocument.querySelectorAll("input").forEach(i => i.oninput = f); f();\n</script>',
    height: 260,
  },
};

// ---- the marker in the exported question ----

export const MARKER_PREFIX = 'qqc-widget:v1:';
// A long line may come back wrapped, so line breaks inside it are allowed; a space ends it.
const MARKER_RE = /qqc-widget:v1:((?:[A-Za-z0-9_-]|\r?\n)+)/;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach(b => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

/** The spec as one line of letters and digits, which nothing on the way to Canvas changes. */
export function encodeMarker(spec: Interactive): string {
  return MARKER_PREFIX + toBase64Url(JSON.stringify(spec));
}

/** The spec in text that holds a marker, checked again (a page is never trusted to be well formed). */
export function decodeMarker(text: string): Interactive | null {
  const m = MARKER_RE.exec(text);
  if (!m) return null;
  try {
    return readInteractive(JSON.parse(fromBase64Url(m[1]!.replace(/\s+/g, '')))).spec ?? null;
  } catch {
    return null;
  }
}

export const hasMarker = (text: string) => text.includes(MARKER_PREFIX);

const KIND_WORD: Record<InteractiveKind, string> = { explorer: 'Explorer', data: 'Data explorer', code: 'Code runner', html: 'Interactive page' };

/**
 * What the question carries in Canvas: a card that says what the interactive part is, readable by
 * anyone, and the marker the extension draws it from. Inline styles only, which Canvas keeps.
 */
export function widgetFallbackHtml(spec: Interactive): string {
  const title = spec.title || KIND_WORD[spec.kind];
  return (
    `<div class="qqc-widget" style="border:1px solid #c9c4f5;border-radius:12px;padding:12px 16px;margin:12px 0;background:#f7f6ff;">` +
    `<p style="margin:0 0 4px;font-weight:600;color:#3b2fa8;">&#9881; ${escapeHtml(KIND_WORD[spec.kind])}: ${escapeHtml(title)}</p>` +
    (spec.prompt ? `<p style="margin:0 0 6px;">${escapeHtml(spec.prompt)}</p>` : '') +
    `<p style="margin:0;font-size:0.88em;color:#555;">This part of the question is interactive. You need the QTIQuiz Creator extension in Chrome (or Edge or Brave) to use it: install it, reload this page, and answer once the part appears here.</p>` +
    `<pre style="margin:8px 0 0;font-size:9px;line-height:1.2;color:#9a98b5;white-space:pre-wrap;word-break:break-all;background:transparent;border:0;padding:0;">${encodeMarker(spec)}</pre>` +
    `</div>`
  );
}

/** Formulas compiled for drawing; a broken one becomes NaN everywhere instead of an error. */
export function safeCompile(src: string) {
  try {
    return compile(src);
  } catch {
    return () => NaN;
  }
}
