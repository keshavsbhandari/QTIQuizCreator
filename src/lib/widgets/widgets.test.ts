import { describe, expect, it } from 'vitest';
import { compile, ExprError, formatNumber, parse, variablesOf } from './expr';
import { decodeMarker, encodeMarker, INTERACTIVE_TEMPLATES, readInteractive, widgetFallbackHtml } from './spec';

describe('expressions', () => {
  const ev = (src: string, vars = {}) => compile(src)(vars);

  it('follows the usual order of operations', () => {
    expect(ev('1 + 2 * 3')).toBe(7);
    expect(ev('(1 + 2) * 3')).toBe(9);
    expect(ev('2^3^2')).toBe(512);
    expect(ev('-2^2')).toBe(-4);
    expect(ev('2^-1')).toBe(0.5);
    expect(ev('10 % 4')).toBe(2);
  });

  it('reads implicit multiplication and functions', () => {
    expect(ev('2x', { x: 4 })).toBe(8);
    expect(ev('2(x+1)', { x: 1 })).toBe(4);
    expect(ev('3x^2', { x: 2 })).toBe(12);
    expect(ev('2 pi')).toBeCloseTo(Math.PI * 2);
    expect(ev('sin(deg(90))')).toBeCloseTo(1);
    expect(ev('max(1, 5, 3)')).toBe(5);
    expect(ev('log(100)')).toBeCloseTo(2);
    expect(ev('log(8, 2)')).toBeCloseTo(3);
    expect(ev('if(x > 0, 1, -1)', { x: -3 })).toBe(-1);
    expect(ev('choose(5, 2)')).toBeCloseTo(10);
  });

  it('accepts the symbols people paste', () => {
    expect(ev('3 × 4 ÷ 2 − 1')).toBe(5);
    expect(ev('2 ** 3')).toBe(8);
  });

  it('runs no code and refuses what it does not know', () => {
    expect(() => parse('alert(1)')).toThrow(ExprError);
    expect(() => parse('constructor.constructor("x")()')).toThrow(ExprError);
    expect(() => parse('x = 1')).toThrow(ExprError);
    expect(() => parse('constructor(1)')).toThrow(/not a function/);
    expect(() => parse('sin(1')).toThrow(/\)/);
    expect(ev('constructor')).toBeNaN();
    expect(ev('__proto__')).toBeNaN();
  });

  it('lists the variables a formula reads', () => {
    expect(variablesOf('v0^2 * sin(2*deg(theta)) / g + pi').sort()).toEqual(['g', 'theta', 'v0']);
  });

  it('formats readouts without float noise', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(40.77471967)).toBe('40.77');
    expect(formatNumber(-3.14159, 2)).toBe('−3.14');
    expect(formatNumber(NaN)).toBe('—');
    expect(formatNumber(1234567)).toBe('1.235e+6');
  });
});

describe('interactive specs', () => {
  it('accepts every template', () => {
    for (const t of Object.values(INTERACTIVE_TEMPLATES)) {
      expect(readInteractive(t).problems).toEqual([]);
    }
  });

  it('says what is wrong with an explorer', () => {
    const { problems } = readInteractive({ kind: 'explorer', params: [{ name: 'a', min: 0, max: 1 }], outputs: [{ label: 'y', expr: 'a + b' }] });
    expect(problems.join(' ')).toMatch(/“b”, which is not a slider/);
    expect(readInteractive({ kind: 'explorer', params: [{ name: 'a b', min: 0, max: 1 }] }).problems.join(' ')).toMatch(/letters, digits/);
    expect(readInteractive({ kind: 'explorer', params: [{ name: 'a', min: 2, max: 1 }] }).problems.join(' ')).toMatch(/min/);
    expect(readInteractive({ kind: 'nope' }).problems[0]).toMatch(/"kind" must be/);
  });

  it('lets a plot use its own x and clamps starting values', () => {
    const { spec } = readInteractive({ kind: 'explorer', params: [{ name: 'k', min: 0, max: 5, value: 99 }], plot: { y: 'k*x', x: { min: 0, max: 10 } } });
    expect(spec?.kind).toBe('explorer');
    if (spec?.kind === 'explorer') {
      expect(spec.params[0]!.value).toBe(5);
      expect(spec.plot?.curves[0]!.expr).toBe('k*x');
    }
  });

  it('checks data and its chart', () => {
    expect(readInteractive({ kind: 'data', columns: ['a', 'b'], rows: [[1, 2]], chart: { type: 'bar', x: 'a', y: 'c' } }).problems.join(' ')).toMatch(/"y"/);
    const { spec } = readInteractive({ kind: 'data', columns: ['a', 'b'], rows: [[1, 2], ['x']] });
    expect(spec?.kind === 'data' && spec.rows[1]).toEqual(['x', '']);
  });

  it('runs only JavaScript in the code runner', () => {
    expect(readInteractive({ kind: 'code', language: 'python', code: 'print(1)' }).problems[0]).toMatch(/JavaScript only/);
    expect(readInteractive({ kind: 'code', code: 'console.log(1)' }).spec).toMatchObject({ language: 'javascript' });
  });

  it('round-trips through the marker, unicode included', () => {
    const spec = { ...INTERACTIVE_TEMPLATES.explorer, title: 'Ángulo θ — “launch”' };
    const marker = encodeMarker(spec);
    expect(marker).toMatch(/^qqc-widget:v1:[A-Za-z0-9_-]+$/);
    expect(decodeMarker(`before ${marker} after`)).toEqual(readInteractive(spec).spec);
    // Canvas may wrap the long line: the marker is still read.
    expect(decodeMarker(marker.replace(/(.{60})/g, '$1\n'))).toEqual(readInteractive(spec).spec);
    expect(decodeMarker('qqc-widget:v1:@@@')).toBeNull();
  });

  it('writes a fallback anyone can read', () => {
    const html = widgetFallbackHtml(INTERACTIVE_TEMPLATES.data);
    expect(html).toContain('Plant growth by light level');
    expect(html).toContain('QTIQuiz Creator extension');
    expect(html).toContain('qqc-widget:v1:');
    expect(html).not.toMatch(/<script/i);
  });
});
