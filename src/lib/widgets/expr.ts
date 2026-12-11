// A small, safe math language for the interactive explorer: what a teacher (or the AI) writes as
// "v0^2 * sin(2*deg(theta)) / g". It is parsed into a tree and evaluated by this file alone; nothing
// is handed to eval or Function, so a quiz can never run code through a formula.

export type Vars = Record<string, number>;
export type Compiled = (vars: Vars) => number;

type Node =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'neg'; a: Node }
  | { t: 'not'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'call'; name: string; args: Node[] };

export class ExprError extends Error {}

const FUNCS: Record<string, { n: [number, number]; f: (...x: number[]) => number }> = {
  sin: { n: [1, 1], f: Math.sin },
  cos: { n: [1, 1], f: Math.cos },
  tan: { n: [1, 1], f: Math.tan },
  asin: { n: [1, 1], f: Math.asin },
  acos: { n: [1, 1], f: Math.acos },
  atan: { n: [1, 1], f: Math.atan },
  atan2: { n: [2, 2], f: Math.atan2 },
  sinh: { n: [1, 1], f: Math.sinh },
  cosh: { n: [1, 1], f: Math.cosh },
  tanh: { n: [1, 1], f: Math.tanh },
  sqrt: { n: [1, 1], f: Math.sqrt },
  cbrt: { n: [1, 1], f: Math.cbrt },
  abs: { n: [1, 1], f: Math.abs },
  exp: { n: [1, 1], f: Math.exp },
  ln: { n: [1, 1], f: Math.log },
  log: { n: [1, 2], f: (x, b) => (b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b)) },
  log2: { n: [1, 1], f: Math.log2 },
  log10: { n: [1, 1], f: Math.log10 },
  floor: { n: [1, 1], f: Math.floor },
  ceil: { n: [1, 1], f: Math.ceil },
  round: { n: [1, 2], f: (x, d) => (d === undefined ? Math.round(x) : Math.round(x * 10 ** d) / 10 ** d) },
  sign: { n: [1, 1], f: Math.sign },
  min: { n: [1, 32], f: Math.min },
  max: { n: [1, 32], f: Math.max },
  pow: { n: [2, 2], f: Math.pow },
  hypot: { n: [1, 32], f: Math.hypot },
  mod: { n: [2, 2], f: (a, b) => ((a % b) + b) % b },
  deg: { n: [1, 1], f: x => (x * Math.PI) / 180 },
  rad: { n: [1, 1], f: x => (x * 180) / Math.PI },
  clamp: { n: [3, 3], f: (x, lo, hi) => Math.min(hi, Math.max(lo, x)) },
  if: { n: [3, 3], f: (c, a, b) => (c ? a : b) },
  fact: { n: [1, 1], f: x => (x < 0 || x > 170 ? NaN : Array.from({ length: Math.floor(x) }, (_, i) => i + 1).reduce((p, k) => p * k, 1)) },
  choose: { n: [2, 2], f: (n, k) => (k < 0 || k > n ? 0 : Array.from({ length: Math.floor(k) }, (_, i) => (n - i) / (i + 1)).reduce((p, x) => p * x, 1)) },
};

const CONSTANTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E, tau: Math.PI * 2, inf: Infinity };

export const FUNCTION_NAMES = Object.keys(FUNCS);

// Own keys only: a name such as "constructor" must never reach Object.prototype.
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      out.push({ k: 'num', v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_π][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      out.push({ k: 'id', v: id[0] });
      i += id[0].length;
      continue;
    }
    const op = /^(?:\*\*|<=|>=|==|!=|&&|\|\||[-+*/^%(),<>!×÷·−])/.exec(src.slice(i));
    if (op) {
      const v = { '**': '^', '×': '*', '·': '*', '÷': '/', '−': '-' }[op[0]] ?? op[0];
      out.push({ k: 'op', v });
      i += op[0].length;
      continue;
    }
    throw new ExprError(`Unexpected “${c}” in “${src}”.`);
  }
  return out;
}

const BINARY: Record<string, [number, 'l' | 'r']> = {
  '||': [1, 'l'], '&&': [2, 'l'],
  '==': [3, 'l'], '!=': [3, 'l'], '<': [4, 'l'], '>': [4, 'l'], '<=': [4, 'l'], '>=': [4, 'l'],
  '+': [5, 'l'], '-': [5, 'l'],
  '*': [6, 'l'], '/': [6, 'l'], '%': [6, 'l'],
  '^': [8, 'r'],
};
const UNARY_PREC = 7;

/** Parses an expression into a tree; throws ExprError with a readable message. */
export function parse(src: string): Node {
  if (src.length > 500) {
    throw new ExprError('A formula can be at most 500 characters.');
  }
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.k === 'op' && peek()!.v === v;

  // Something that can start a value right after another value: "2x", "2(x+1)", "(a)(b)", "2 pi".
  const startsValue = () => {
    const t = peek();
    return !!t && (t.k === 'num' || t.k === 'id' || (t.k === 'op' && t.v === '('));
  };

  function primary(): Node {
    const t = toks[p++];
    if (!t) throw new ExprError(`“${src}” ends too soon.`);
    if (t.k === 'num') return { t: 'num', v: t.v };
    if (t.k === 'id') {
      if (isOp('(')) {
        const fn = own(FUNCS, t.v) ? FUNCS[t.v] : undefined;
        if (!fn) throw new ExprError(`“${t.v}” is not a function I know.`);
        p++;
        const args: Node[] = [];
        if (!isOp(')')) {
          do {
            args.push(expr(0));
          } while (isOp(',') && ++p);
        }
        if (!isOp(')')) throw new ExprError(`A “)” is missing in “${src}”.`);
        p++;
        if (args.length < fn.n[0] || args.length > fn.n[1]) {
          throw new ExprError(`${t.v}() takes ${fn.n[0] === fn.n[1] ? fn.n[0] : `${fn.n[0]} to ${fn.n[1]}`} value${fn.n[1] === 1 ? '' : 's'}.`);
        }
        return { t: 'call', name: t.v, args };
      }
      return { t: 'var', name: t.v };
    }
    if (t.v === '(') {
      const inner = expr(0);
      if (!isOp(')')) throw new ExprError(`A “)” is missing in “${src}”.`);
      p++;
      return inner;
    }
    if (t.v === '-' || t.v === '+') {
      const a = expr(UNARY_PREC);
      return t.v === '-' ? { t: 'neg', a } : a;
    }
    if (t.v === '!') return { t: 'not', a: expr(UNARY_PREC) };
    throw new ExprError(`Unexpected “${t.v}” in “${src}”.`);
  }

  function expr(min: number): Node {
    let left = primary();
    for (;;) {
      const t = peek();
      if (t?.k === 'op' && BINARY[t.v]) {
        const [prec, assoc] = BINARY[t.v]!;
        if (prec < min) break;
        p++;
        // -x^2 is -(x^2); 2^-1 is fine: the right side of ^ may start with a sign.
        const right = expr(assoc === 'l' ? prec + 1 : prec);
        left = { t: 'bin', op: t.v, a: left, b: right };
        continue;
      }
      if (startsValue() && 6 >= min) {
        // Implicit multiplication binds like *.
        const right = expr(7);
        left = { t: 'bin', op: '*', a: left, b: right };
        continue;
      }
      break;
    }
    return left;
  }

  if (!toks.length) throw new ExprError('The formula is empty.');
  const tree = expr(0);
  if (p < toks.length) throw new ExprError(`Unexpected “${toks[p]!.v}” in “${src}”.`);
  return tree;
}

/** Names a formula reads that are neither functions nor constants. */
export function variablesOf(src: string): string[] {
  const names = new Set<string>();
  const walk = (n: Node) => {
    if (n.t === 'var') {
      if (!own(CONSTANTS, n.name)) names.add(n.name);
    } else if (n.t === 'neg' || n.t === 'not') walk(n.a);
    else if (n.t === 'bin') (walk(n.a), walk(n.b));
    else if (n.t === 'call') n.args.forEach(walk);
  };
  walk(parse(src));
  return [...names];
}

function evaluate(n: Node, vars: Vars): number {
  switch (n.t) {
    case 'num':
      return n.v;
    case 'var': {
      if (own(vars, n.name)) return vars[n.name]!;
      if (own(CONSTANTS, n.name)) return CONSTANTS[n.name]!;
      return NaN;
    }
    case 'neg':
      return -evaluate(n.a, vars);
    case 'not':
      return evaluate(n.a, vars) ? 0 : 1;
    case 'call':
      return FUNCS[n.name]!.f(...n.args.map(a => evaluate(a, vars)));
    case 'bin': {
      const a = evaluate(n.a, vars);
      const b = evaluate(n.b, vars);
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '%': return a % b;
        case '^': return a ** b;
        case '<': return +(a < b);
        case '>': return +(a > b);
        case '<=': return +(a <= b);
        case '>=': return +(a >= b);
        case '==': return +(Math.abs(a - b) < 1e-12);
        case '!=': return +(Math.abs(a - b) >= 1e-12);
        case '&&': return +(!!a && !!b);
        case '||': return +(!!a || !!b);
      }
    }
  }
  return NaN;
}

/** Compiles a formula once, to evaluate many times (a plot samples it hundreds of times). */
export function compile(src: string): Compiled {
  const tree = parse(src);
  return vars => evaluate(tree, vars);
}

/** A number as a readout shows it: a few significant digits, no float noise. */
export function formatNumber(x: number, digits?: number): string {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? '—' : x > 0 ? '∞' : '−∞';
  if (digits !== undefined) {
    return x.toFixed(Math.max(0, Math.min(10, digits))).replace('-', '−');
  }
  if (x === 0) return '0';
  const abs = Math.abs(x);
  if (abs >= 1e6 || abs < 1e-4) {
    return x.toExponential(3).replace(/\.?0+e/, 'e').replace('-', '−');
  }
  return String(Number(x.toPrecision(4))).replace('-', '−');
}
