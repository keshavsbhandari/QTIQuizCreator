// Draws an interactive part into a page: the app's preview and Try it, and Canvas (through the
// content script). Each widget lives in its own shadow root. Formulas go through expr.ts; code and
// custom pages go only to the extension's sandboxed page.

import { formatNumber } from './expr';
import { safeCompile, type CodeSpec, type DataSpec, type ExplorerSpec, type HtmlSpec, type Interactive } from './spec';
import { WIDGET_CSS } from './styles';

export interface MountOptions {
  /** The extension's sandbox.html; without it, code and custom pages say they cannot run here. */
  sandboxUrl?: string;
  theme?: 'light' | 'dark';
  /** Told whenever what the student sees changes (to offer "put these values in my answer"). */
  onChange?: () => void;
}

export interface WidgetHandle {
  /** What the student has set, as a sentence for an answer: "Angle = 30° → Range = 35.3 m". */
  describe(): string;
  setTheme(theme: 'light' | 'dark'): void;
  destroy(): void;
}

const NS = 'http://www.w3.org/2000/svg';
const KIND_LABEL = { explorer: 'Explorer', data: 'Data', code: 'Code runner', html: 'Interactive' } as const;
const ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 4h7M13 4h1M2 12h1M7 12h7"/><circle cx="11" cy="4" r="2"/><circle cx="5" cy="12" r="2"/></svg>';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

let uid = 0;

/** Draws `spec` into `host`, replacing what is in it. */
export function mountInteractive(host: HTMLElement, spec: Interactive, options: MountOptions = {}): WidgetHandle {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  root.replaceChildren();
  host.dataset.theme = options.theme ?? 'light';
  const style = h('style', { textContent: WIDGET_CSS });
  const card = h('div', { className: 'w' });
  const head = h('div', { className: 'head' });
  const badge = h('span', { className: 'badge' });
  badge.innerHTML = ICON;
  badge.append(KIND_LABEL[spec.kind]);
  head.append(badge, h('span', { className: 'title', textContent: spec.title || '' }));
  card.append(head);
  if (spec.prompt) card.append(h('div', { className: 'prompt', textContent: spec.prompt }));
  const body = h('div', { className: 'body' });
  card.append(body);
  root.append(style, card);
  const changed = () => options.onChange?.();

  let inner: { describe(): string; destroy?(): void };
  switch (spec.kind) {
    case 'explorer':
      inner = explorer(body, spec, changed);
      break;
    case 'data':
      inner = data(body, spec, changed);
      break;
    case 'code':
      inner = code(body, head, spec, options.sandboxUrl, changed);
      break;
    case 'html':
      inner = page(body, spec, options.sandboxUrl);
      break;
  }
  return {
    describe: () => inner.describe(),
    setTheme: theme => (host.dataset.theme = theme),
    destroy: () => {
      inner.destroy?.();
      root.replaceChildren();
    },
  };
}

// ---- explorer: sliders, readouts, a plot ----

function niceStep(span: number, target: number): number {
  const raw = span / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

function ticks(min: number, max: number, target: number): number[] {
  const step = niceStep(max - min, target);
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

const decimalsOf = (step: number) => Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));

function explorer(body: HTMLElement, spec: ExplorerSpec, changed: () => void) {
  const vars: Record<string, number> = {};
  const sliders = h('div', { className: 'sliders' });
  const valueText = (p: ExplorerSpec['params'][number], v: number) => {
    const step = p.step ?? niceStep(p.max - p.min, 100);
    return v.toFixed(decimalsOf(step));
  };
  const redrawers: (() => void)[] = [];
  const redraw = () => {
    redrawers.forEach(f => f());
    changed();
  };

  for (const p of spec.params) {
    vars[p.name] = p.value ?? p.min;
    const step = p.step ?? niceStep(p.max - p.min, 100);
    const range = h('input', { type: 'range', min: String(p.min), max: String(p.max), step: String(step), value: String(vars[p.name]) });
    range.setAttribute('aria-label', p.label || p.name);
    const box = h('input', { type: 'text', inputMode: 'decimal', value: valueText(p, vars[p.name]!) });
    box.setAttribute('aria-label', `${p.label || p.name} value`);
    const fill = () => range.style.setProperty('--fill', `${((vars[p.name]! - p.min) / (p.max - p.min)) * 100}%`);
    fill();
    range.addEventListener('input', () => {
      vars[p.name] = Number(range.value);
      box.value = valueText(p, vars[p.name]!);
      fill();
      redraw();
    });
    const commit = () => {
      const v = Number(box.value.replace('−', '-'));
      if (Number.isFinite(v)) {
        vars[p.name] = Math.min(p.max, Math.max(p.min, v));
        range.value = String(vars[p.name]);
        fill();
        redraw();
      }
      box.value = valueText(p, vars[p.name]!);
    };
    box.addEventListener('change', commit);
    box.addEventListener('keydown', e => e.key === 'Enter' && commit());
    sliders.append(
      h('label', { className: 'slider' },
        h('span', { className: 'slider-top' },
          h('span', { className: 'slider-name', textContent: p.label || p.name }),
          h('span', { className: 'slider-val' }, box, p.unit ? h('span', { textContent: p.unit }) : '')),
        range),
    );
  }
  body.append(sliders);

  const outputs = (spec.outputs ?? []).map(o => ({ ...o, f: safeCompile(o.expr) }));
  if (outputs.length) {
    const box = h('div', { className: 'readouts' });
    for (const o of outputs) {
      const val = h('div', { className: 'readout-val' });
      box.append(h('div', { className: 'readout' }, h('div', { className: 'readout-label', textContent: o.label }), val));
      redrawers.push(() => {
        val.replaceChildren(formatNumber(o.f(vars), o.digits), ...(o.unit ? [h('small', { textContent: o.unit })] : []));
      });
    }
    body.append(box);
  }

  if (spec.plot) body.append(plot(spec, vars, redrawers));

  redrawers.forEach(f => f());
  return {
    describe() {
      const set = spec.params.map(p => `${p.label || p.name} = ${valueText(p, vars[p.name]!)}${p.unit ? ` ${p.unit}` : ''}`).join(', ');
      const got = outputs.map(o => `${o.label} = ${formatNumber(o.f(vars), o.digits)}${o.unit ? ` ${o.unit}` : ''}`).join(', ');
      return `${spec.title ? `${spec.title}: ` : ''}${set}${got ? ` → ${got}` : ''}`;
    },
  };
}

/** The size a graph is drawn at, in pixels of the box it is in, so its text stays the same size on any screen. */
function graphSize(width: number, tall: number) {
  const W = Math.round(Math.min(1100, Math.max(280, width)));
  return { W, H: Math.round(Math.min(tall, Math.max(220, W * 0.52))) };
}

/** Calls back with the box's width whenever it changes by more than a few pixels. */
function onWidth(box: HTMLElement, callback: (width: number) => void) {
  let last = 0;
  new ResizeObserver(entries => {
    const width = entries[0]?.contentRect.width ?? 0;
    if (width > 0 && Math.abs(width - last) > 6) {
      last = width;
      callback(width);
    }
  }).observe(box);
}

function plot(spec: ExplorerSpec, vars: Record<string, number>, redrawers: (() => void)[]): HTMLElement {
  const pl = spec.plot!;
  let W = 640, H = 330;
  const L = 54, R = 18, T = 14, B = 44;
  const xName = pl.x.name ?? 'x';
  const curves = pl.curves.map((c, i) => ({ ...c, f: safeCompile(c.expr), color: `var(--c${(i % 5) + 1})` }));
  const sample = (f: (v: Record<string, number>) => number, x: number) => f({ ...vars, [xName]: x });

  // The y range: as given, or fitted to the curves at the starting values and then kept, so moving a
  // slider moves the curve instead of the axes.
  const fit = () => {
    let lo = Infinity, hi = -Infinity;
    for (const c of curves) {
      for (let i = 0; i <= 120; i++) {
        const y = sample(c.f, pl.x.min + ((pl.x.max - pl.x.min) * i) / 120);
        if (Number.isFinite(y) && Math.abs(y) < 1e9) (lo = Math.min(lo, y)), (hi = Math.max(hi, y));
      }
    }
    if (!Number.isFinite(lo)) return [-1, 1] as const;
    if (hi - lo < 1e-9) (lo -= 1), (hi += 1);
    const pad = (hi - lo) * 0.08;
    return [pl.y?.min ?? lo - pad, pl.y?.max ?? hi + pad] as const;
  };
  let [ymin, ymax] = fit();

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
  svg.setAttribute('aria-label', `Graph of ${curves.map(c => c.label || c.expr).join(', ')}`);
  const clipId = `qqc-clip-${++uid}`;
  const defs = s('defs');
  const clip = s('clipPath', { id: clipId });
  const clipRect = s('rect', { x: L, y: T, width: W - L - R, height: H - T - B });
  clip.append(clipRect);
  defs.append(clip);
  const grid = s('g', { class: 'grid' });
  const axes = s('g');
  const paths = s('g', { 'clip-path': `url(#${clipId})` });
  const marks = s('g');
  const hover = s('line', { class: 'hover-line', y1: T, y2: H - B, visibility: 'hidden' });
  svg.append(defs, grid, axes, paths, marks, hover);

  const X = (x: number) => L + ((x - pl.x.min) / (pl.x.max - pl.x.min)) * (W - L - R);
  const Y = (y: number) => T + (1 - (y - ymin) / (ymax - ymin)) * (H - T - B);

  const drawAxes = () => {
    grid.replaceChildren();
    axes.replaceChildren();
    for (const x of ticks(pl.x.min, pl.x.max, 8)) {
      grid.append(s('line', { x1: X(x), x2: X(x), y1: T, y2: H - B }));
      const t = s('text', { x: X(x), y: H - B + 16, 'text-anchor': 'middle', class: 'tick' });
      t.textContent = formatNumber(x);
      axes.append(t);
    }
    for (const y of ticks(ymin, ymax, 6)) {
      grid.append(s('line', { x1: L, x2: W - R, y1: Y(y), y2: Y(y) }));
      const t = s('text', { x: L - 8, y: Y(y) + 4, 'text-anchor': 'end', class: 'tick' });
      t.textContent = formatNumber(y);
      axes.append(t);
    }
    const y0 = ymin <= 0 && ymax >= 0 ? Y(0) : H - B;
    const x0 = pl.x.min <= 0 && pl.x.max >= 0 ? X(0) : L;
    axes.append(s('line', { class: 'axis', x1: L, x2: W - R, y1: y0, y2: y0 }), s('line', { class: 'axis', x1: x0, x2: x0, y1: T, y2: H - B }));
    if (pl.x.label) {
      const t = s('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle', class: 'alabel' });
      t.textContent = pl.x.label;
      axes.append(t);
    }
    if (pl.y?.label) {
      const t = s('text', { x: 14, y: (T + H - B) / 2, 'text-anchor': 'middle', class: 'alabel', transform: `rotate(-90 14 ${(T + H - B) / 2})` });
      t.textContent = pl.y.label;
      axes.append(t);
    }
  };

  const drawCurves = () => {
    paths.replaceChildren();
    marks.replaceChildren();
    const n = 360;
    for (const c of curves) {
      let d = '';
      let pen = false;
      for (let i = 0; i <= n; i++) {
        const x = pl.x.min + ((pl.x.max - pl.x.min) * i) / n;
        const y = sample(c.f, x);
        const span = ymax - ymin;
        if (!Number.isFinite(y) || y < ymin - span * 4 || y > ymax + span * 4) {
          pen = false;
          continue;
        }
        d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)},${Y(y).toFixed(1)}`;
        pen = true;
      }
      paths.append(s('path', { class: 'curve', d, stroke: c.color }));
    }
    for (const p of pl.points ?? []) {
      const x = safeCompile(p.x)(vars);
      const y = safeCompile(p.y)(vars);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < pl.x.min || x > pl.x.max || y < ymin || y > ymax) continue;
      marks.append(s('circle', { cx: X(x), cy: Y(y), r: 5, fill: 'var(--card)', stroke: 'var(--c2)', 'stroke-width': 2.5 }));
      if (p.label) {
        const t = s('text', { x: X(x) + 8, y: Y(y) - 8, class: 'pt-label' });
        t.textContent = p.label;
        marks.append(t);
      }
    }
  };

  drawAxes();
  redrawers.push(drawCurves);

  const box = h('div', { className: 'plot' });
  onWidth(box, width => {
    ({ W, H } = graphSize(width - 12, 360));
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    clipRect.setAttribute('width', String(W - L - R));
    clipRect.setAttribute('height', String(H - T - B));
    hover.setAttribute('y2', String(H - B));
    drawAxes();
    drawCurves();
  });
  const tip = h('div', { className: 'tip', hidden: true });
  svg.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    if (px < L || px > W - R) {
      hover.setAttribute('visibility', 'hidden');
      tip.hidden = true;
      return;
    }
    const x = pl.x.min + ((px - L) / (W - L - R)) * (pl.x.max - pl.x.min);
    hover.setAttribute('x1', String(px));
    hover.setAttribute('x2', String(px));
    hover.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.textContent = `${xName} = ${formatNumber(x)}  ` + curves.map(c => `${c.label ? `${c.label}: ` : ''}${formatNumber(sample(c.f, x))}`).join('  ');
    tip.style.left = `${((px / W) * r.width).toFixed(0)}px`;
    tip.style.top = `${(((e.clientY - r.top) / r.height) * r.height).toFixed(0)}px`;
  });
  svg.addEventListener('pointerleave', () => {
    hover.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });

  const legend = curves.length > 1 || curves[0]?.label
    ? h('div', { className: 'legend' }, ...curves.map(c => {
      const span = h('span', { textContent: c.label || c.expr });
      span.style.setProperty('--c', c.color);
      return span;
    }))
    : '';
  const refit = h('button', { type: 'button', className: 'ghost', textContent: 'Fit to curve' });
  refit.title = 'Rescale the vertical axis to the curve as it is now';
  refit.addEventListener('click', () => {
    [ymin, ymax] = fit();
    drawAxes();
    drawCurves();
  });
  box.append(h('div', { className: 'row' }, legend, h('span', { className: 'grow' }), pl.y?.min === undefined && pl.y?.max === undefined ? refit : ''), svg, tip);
  return box;
}

// ---- data: a table to sort, and a chart ----

function data(body: HTMLElement, spec: DataSpec, changed: () => void) {
  const numeric = spec.columns.map((_, i) => spec.rows.every(r => typeof r[i] === 'number' || (r[i] !== '' && Number.isFinite(Number(r[i])))));
  const value = (row: (string | number)[], i: number) => (numeric[i] ? Number(row[i]) : String(row[i] ?? ''));
  let sortBy = -1;
  let dir = 1;
  const rows = () => {
    const list = spec.rows.slice();
    if (sortBy >= 0) {
      list.sort((a, b) => {
        const x = value(a, sortBy), y = value(b, sortBy);
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
      });
    }
    return list;
  };

  const thead = h('thead');
  const tbody = h('tbody');
  const drawTable = () => {
    const tr = h('tr');
    spec.columns.forEach((c, i) => {
      const th = h('th', { className: numeric[i] ? 'n' : '' }, c, h('span', { className: 'arrow', textContent: sortBy === i ? (dir > 0 ? '▲' : '▼') : '↕' }));
      th.tabIndex = 0;
      th.setAttribute('aria-sort', sortBy === i ? (dir > 0 ? 'ascending' : 'descending') : 'none');
      const act = () => {
        dir = sortBy === i ? -dir : 1;
        sortBy = i;
        drawTable();
        changed();
      };
      th.addEventListener('click', act);
      th.addEventListener('keydown', e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), act()));
      tr.append(th);
    });
    thead.replaceChildren(tr);
    tbody.replaceChildren(...rows().map(r => h('tr', {}, ...spec.columns.map((_, i) => h('td', { className: numeric[i] ? 'n' : '', textContent: numeric[i] ? formatNumber(Number(r[i])) : String(r[i] ?? '') })))));
  };
  drawTable();
  body.append(h('div', { className: 'table-wrap' }, h('table', {}, thead, tbody)));

  const numericCols = spec.columns.filter((_, i) => numeric[i]);
  if (spec.chart || numericCols.length) {
    let type = spec.chart?.type ?? 'bar';
    const xCol = spec.chart?.x ?? spec.columns.find((_, i) => !numeric[i]) ?? spec.columns[0]!;
    let yCols = spec.chart?.y ?? numericCols.filter(c => c !== xCol).slice(0, 1);
    const chartBox = h('div', { className: 'plot' });
    const seg = h('div', { className: 'seg', role: 'group' });
    const typeButtons = (['bar', 'line', 'scatter'] as const).map(t => {
      const b = h('button', { type: 'button', textContent: t[0]!.toUpperCase() + t.slice(1) });
      b.addEventListener('click', () => {
        type = t;
        draw();
      });
      seg.append(b);
      return [t, b] as const;
    });
    const pick = h('select');
    pick.setAttribute('aria-label', 'Column to chart');
    for (const c of numericCols.filter(c => c !== xCol)) pick.append(h('option', { value: c, textContent: c }));
    pick.value = yCols[0] ?? '';
    pick.addEventListener('change', () => {
      yCols = [pick.value];
      draw();
    });
    const svgHolder = h('div');
    let width = 640;
    const draw = (quiet = false) => {
      typeButtons.forEach(([t, b]) => b.setAttribute('aria-pressed', String(t === type)));
      svgHolder.replaceChildren(chart(spec, xCol, yCols, type, numeric, width));
      if (!quiet) changed();
    };
    onWidth(chartBox, w => {
      width = w - 12;
      draw(true);
    });
    chartBox.append(h('div', { className: 'row' }, seg, h('span', { className: 'grow' }), pick.options.length > 1 ? h('label', { className: 'note' }, 'Show ', pick) : ''), svgHolder);
    body.append(chartBox);
    draw();
  }
  return {
    describe: () => (sortBy >= 0 ? `${spec.title ? `${spec.title}: ` : ''}sorted by ${spec.columns[sortBy]} (${dir > 0 ? 'low to high' : 'high to low'})` : ''),
  };
}

function chart(spec: DataSpec, xCol: string, yCols: string[], type: 'bar' | 'line' | 'scatter', numeric: boolean[], width: number): SVGSVGElement {
  const { W, H } = graphSize(width, 320);
  const L = 54, R = 18, T = 14, B = 52;
  const xi = spec.columns.indexOf(xCol);
  const yis = yCols.map(c => spec.columns.indexOf(c)).filter(i => i >= 0);
  const xNumeric = numeric[xi] && type !== 'bar';
  const rows = spec.rows.slice();
  if (xNumeric) rows.sort((a, b) => Number(a[xi]) - Number(b[xi]));
  const ys = rows.flatMap(r => yis.map(i => Number(r[i]))).filter(Number.isFinite);
  let ymin = Math.min(0, ...ys), ymax = Math.max(0, ...ys);
  if (ymax - ymin < 1e-9) ymax = ymin + 1;
  ymax += (ymax - ymin) * 0.06;
  const xs = rows.map(r => Number(r[xi]));
  const xmin = xNumeric ? Math.min(...xs) : 0;
  const xmax = xNumeric ? Math.max(...xs) : rows.length;
  const X = (v: number) => L + ((v - xmin) / (xmax - xmin || 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - ymin) / (ymax - ymin)) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
  svg.setAttribute('aria-label', `${type} chart of ${yCols.join(', ')} by ${xCol}`);
  const grid = s('g', { class: 'grid' });
  const axes = s('g');
  svg.append(grid, axes);
  for (const y of ticks(ymin, ymax, 5)) {
    grid.append(s('line', { x1: L, x2: W - R, y1: Y(y), y2: Y(y) }));
    const t = s('text', { x: L - 8, y: Y(y) + 4, 'text-anchor': 'end', class: 'tick' });
    t.textContent = formatNumber(y);
    axes.append(t);
  }
  axes.append(s('line', { class: 'axis', x1: L, x2: W - R, y1: Y(Math.max(ymin, 0)), y2: Y(Math.max(ymin, 0)) }));
  const label = (text: string, x: number) => {
    const t = s('text', { x, y: H - B + 16, 'text-anchor': 'middle', class: 'tick' });
    t.textContent = text.length > 12 ? `${text.slice(0, 11)}…` : text;
    axes.append(t);
  };
  if (xNumeric) ticks(xmin, xmax, 8).forEach(x => label(formatNumber(x), X(x)));
  const xl = s('text', { x: (L + W - R) / 2, y: H - 8, 'text-anchor': 'middle', class: 'alabel' });
  xl.textContent = xCol;
  axes.append(xl);
  const band = (W - L - R) / Math.max(1, rows.length);
  yis.forEach((yi, k) => {
    const color = `var(--c${(k % 5) + 1})`;
    if (type === 'bar') {
      const bw = (band * 0.7) / yis.length;
      rows.forEach((r, j) => {
        const v = Number(r[yi]);
        if (!Number.isFinite(v)) return;
        const x = L + band * j + band * 0.15 + bw * k;
        const top = Y(Math.max(v, 0)), bottom = Y(Math.min(v, 0));
        const rect = s('rect', { x, y: top, width: Math.max(1, bw - 2), height: Math.max(1, bottom - top), rx: 4, fill: color });
        const title = s('title');
        title.textContent = `${r[xi]}: ${formatNumber(v)}`;
        rect.append(title);
        svg.append(rect);
      });
    } else {
      const pos = (r: (string | number)[], j: number) => [xNumeric ? X(Number(r[xi])) : L + band * (j + 0.5), Y(Number(r[yi]))] as const;
      if (type === 'line') {
        const d = rows.map((r, j) => pos(r, j)).filter(([, y]) => Number.isFinite(y)).map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
        svg.append(s('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }));
      }
      rows.forEach((r, j) => {
        const [x, y] = pos(r, j);
        if (!Number.isFinite(y)) return;
        const dot = s('circle', { cx: x, cy: y, r: type === 'scatter' ? 5 : 3.5, fill: type === 'scatter' ? color : 'var(--card)', stroke: color, 'stroke-width': 2 });
        const title = s('title');
        title.textContent = `${r[xi]}: ${formatNumber(Number(r[yi]))}`;
        dot.append(title);
        svg.append(dot);
      });
    }
  });
  if (!xNumeric) rows.forEach((r, j) => label(String(r[xi] ?? ''), L + band * (j + 0.5)));
  return svg;
}

// ---- code: JavaScript students edit and run, in the sandbox ----

/** A hidden sandbox frame that runs code; one per code widget. Listens from the start: the frame says it is ready once, on load. */
function runner(sandboxUrl: string) {
  const frame = h('iframe', { src: sandboxUrl, title: 'Code runner', hidden: true });
  frame.setAttribute('sandbox', 'allow-scripts');
  const ready = new Promise<void>(resolve => {
    const on = (e: MessageEvent) => {
      if (e.source === frame.contentWindow && e.data?.qqc === 'ready') {
        removeEventListener('message', on);
        resolve();
      }
    };
    addEventListener('message', on);
  });
  return { frame, waitReady: () => ready };
}

function code(body: HTMLElement, head: HTMLElement, spec: CodeSpec, sandboxUrl: string | undefined, changed: () => void) {
  const gutter = h('div', { className: 'gutter' });
  const area = h('textarea', { value: spec.code, spellcheck: false });
  area.setAttribute('aria-label', 'Code');
  area.setAttribute('autocapitalize', 'off');
  const lines = () => {
    gutter.textContent = Array.from({ length: area.value.split('\n').length }, (_, i) => i + 1).join('\n');
    area.rows = Math.min(22, Math.max(6, area.value.split('\n').length + 1));
  };
  lines();
  area.addEventListener('input', () => (lines(), changed()));
  area.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
      lines();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void run();
    }
    // Keys typed here are the student's, not shortcuts of the page around it.
    e.stopPropagation();
  });
  const out = h('div', { className: 'console', role: 'log' });
  out.setAttribute('aria-live', 'polite');
  out.append(h('span', { className: 'info', textContent: 'Press Run to see what the code prints.' }));
  const runBtn = h('button', { type: 'button', className: 'primary', textContent: '▶ Run' });
  const reset = h('button', { type: 'button', className: 'ghost', textContent: 'Reset' });
  head.append(reset, runBtn);
  body.append(h('div', { className: 'code' }, gutter, area), out, h('div', { className: 'kbd', textContent: 'Ctrl + Enter runs · JavaScript, run apart from the page, with no network' }));

  const box = sandboxUrl ? runner(sandboxUrl) : null;
  if (box) body.append(box.frame);
  let current = '';
  let lastOutput = '';
  async function run() {
    if (!box) {
      out.replaceChildren(h('span', { className: 'err', textContent: 'Code runs only where the QTIQuiz Creator extension is on.' }));
      return;
    }
    out.replaceChildren(h('span', { className: 'info', textContent: 'Running…' }));
    runBtn.disabled = true;
    await box.waitReady();
    const id = `run-${++uid}`;
    current = id;
    const printed: string[] = [];
    let first = true;
    const on = (e: MessageEvent) => {
      if (e.source !== box.frame.contentWindow || e.data?.id !== id || id !== current) return;
      if (first) (out.replaceChildren(), (first = false));
      if (e.data.qqc === 'log') {
        const level = String(e.data.level);
        out.append(h('div', { className: level === 'err' ? 'err' : level === 'info' ? 'info' : '', textContent: String(e.data.text) }));
        printed.push(String(e.data.text));
        out.scrollTop = out.scrollHeight;
      } else if (e.data.qqc === 'done') {
        removeEventListener('message', on);
        runBtn.disabled = false;
        if (!printed.length) out.append(h('div', { className: 'info', textContent: e.data.failed ? '' : 'Done, nothing printed.' }));
        lastOutput = printed.join('\n');
        changed();
      }
    };
    addEventListener('message', on);
    box.frame.contentWindow?.postMessage({ qqc: 'run', id, code: area.value, limit: 4000 }, '*');
  }
  runBtn.addEventListener('click', () => void run());
  reset.addEventListener('click', () => {
    area.value = spec.code;
    lines();
    changed();
  });
  return {
    describe: () => `My code:\n${area.value}${lastOutput ? `\nIt printed:\n${lastOutput}` : ''}`,
  };
}

// ---- html: a teacher's own page, in the sandbox ----

function page(body: HTMLElement, spec: HtmlSpec, sandboxUrl: string | undefined) {
  if (!sandboxUrl) {
    body.append(h('div', { className: 'error', textContent: 'This page runs only where the QTIQuiz Creator extension is on.' }));
    return { describe: () => '' };
  }
  const id = `page-${++uid}`;
  const frame = h('iframe', { className: 'page', src: sandboxUrl, title: spec.title || 'Interactive page' });
  frame.setAttribute('sandbox', 'allow-scripts');
  if (spec.height) frame.style.height = `${spec.height}px`;
  const on = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || !e.data) return;
    if (e.data.qqc === 'ready') {
      frame.contentWindow?.postMessage({ qqc: 'html', id, html: spec.html }, '*');
    } else if (e.data.qqc === 'size' && e.data.id === id && !spec.height) {
      frame.style.height = `${Math.min(1400, Math.max(120, Number(e.data.h) + 4))}px`;
    }
  };
  addEventListener('message', on);
  body.append(frame, h('div', { className: 'note', textContent: 'Runs apart from the page, with no network.' }));
  return { describe: () => '', destroy: () => removeEventListener('message', on) };
}
