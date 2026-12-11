// "Try it": the teacher takes their own quiz, as a student would, before exporting it. The choices
// asked before it starts, and the small pure helpers the player uses.

export type TimeMode = 'timed' | 'stopwatch' | 'none';
export type Layout = 'one' | 'all';
/** One question at a time, after a wrong answer: a hint then on, again until right, or on without the answer. */
export type OneWrong = 'hint' | 'retry' | 'move-on';
/** All at once: feedback as each is answered, or check them all until every one is right. */
export type AllWrong = 'feedback' | 'until-right';

export interface TryChoices {
  time: TimeMode;
  /** For a timed try. */
  minutes: number;
  layout: Layout;
  oneWrong: OneWrong;
  allWrong: AllWrong;
}

export interface TryMemory {
  choices: TryChoices;
  /** Start with these choices next time, without asking. */
  skipAsk: boolean;
}

export const TRY_KEY = 'qtiq:try';
export const CODE_VIEW_KEY = 'qtiq:try-code';

export const DEFAULT_CHOICES: TryChoices = { time: 'none', minutes: 10, layout: 'one', oneWrong: 'hint', allWrong: 'feedback' };

export const TIME_LABELS: Record<TimeMode, string> = { timed: 'Timed', stopwatch: 'Just run a timer', none: 'No time' };
export const LAYOUT_LABELS: Record<Layout, string> = { one: 'One question at a time', all: 'All questions at once' };
export const ONE_WRONG_LABELS: Record<OneWrong, string> = {
  hint: 'Show a hint, then go on',
  retry: 'Keep trying until it is right',
  'move-on': 'Go on without showing the answer',
};
export const ALL_WRONG_LABELS: Record<AllWrong, string> = {
  feedback: 'Show feedback right away',
  'until-right': 'Keep trying until all are right',
};

/** About a minute a question, at least one. */
export function suggestedMinutes(questions: number): number {
  return Math.max(1, Math.min(180, questions));
}

export function cleanChoices(value: unknown): TryChoices {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<TryChoices>;
  const pick = <T extends string>(x: unknown, allowed: Record<T, string>, fallback: T): T => (typeof x === 'string' && x in allowed ? (x as T) : fallback);
  const minutes = Number(v.minutes);
  return {
    time: pick(v.time, TIME_LABELS, DEFAULT_CHOICES.time),
    minutes: Number.isFinite(minutes) ? Math.max(1, Math.min(180, Math.round(minutes))) : DEFAULT_CHOICES.minutes,
    layout: pick(v.layout, LAYOUT_LABELS, DEFAULT_CHOICES.layout),
    oneWrong: pick(v.oneWrong, ONE_WRONG_LABELS, DEFAULT_CHOICES.oneWrong),
    allWrong: pick(v.allWrong, ALL_WRONG_LABELS, DEFAULT_CHOICES.allWrong),
  };
}

/** The choices in words, one line each, as the "use them again?" screen lists them. */
export function describeChoices(c: TryChoices): string[] {
  return [
    c.time === 'timed' ? `Timed: ${c.minutes} minute${c.minutes === 1 ? '' : 's'}` : TIME_LABELS[c.time],
    LAYOUT_LABELS[c.layout],
    c.layout === 'one' ? ONE_WRONG_LABELS[c.oneWrong] : ALL_WRONG_LABELS[c.allWrong],
  ];
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** 75 → "1:15"; an hour or more → "1:02:03". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// ---- how code looks to the person trying the quiz ----

/** How the person trying the quiz wants code shown; null keeps what the teacher chose. */
export interface CodeView {
  dark: boolean | null;
  lineNumbers: boolean | null;
  /** Spaces per indent level. */
  indent: number | null;
}

export const DEFAULT_CODE_VIEW: CodeView = { dark: null, lineNumbers: null, indent: null };

/** The indent step a block uses: the smallest indent of an indented line (tabs count as 4). */
export function indentUnit(code: string): number {
  let unit = 0;
  for (const line of code.split('\n')) {
    if (!line.trim()) {
      continue;
    }
    const lead = (line.match(/^[ \t]*/)?.[0] ?? '').replace(/\t/g, '    ').length;
    if (lead > 0 && (unit === 0 || lead < unit)) {
      unit = lead;
    }
  }
  return unit;
}

/** Re-indents code to `size` spaces per level, keeping its structure. Code with no indent is unchanged. */
export function reindent(code: string, size: number): string {
  const unit = indentUnit(code);
  if (!unit || unit === size) {
    return code;
  }
  return code
    .split('\n')
    .map(line => {
      const lead = line.match(/^[ \t]*/)?.[0] ?? '';
      const width = lead.replace(/\t/g, '    ').length;
      if (!width || !line.trim()) {
        return line;
      }
      const levels = Math.floor(width / unit);
      const rest = width % unit;
      return ' '.repeat(levels * size + rest) + line.slice(lead.length);
    })
    .join('\n');
}
