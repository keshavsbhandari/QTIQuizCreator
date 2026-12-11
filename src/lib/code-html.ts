// Code blocks as Canvas-safe HTML. Canvas strips <style> and class attributes from quiz
// content, so every color has to be written inline. Instead of a hand-made color table per
// theme, the code is highlighted, drawn once with the real theme stylesheet in a hidden
// shadow root, and the browser's computed colors are copied onto each piece. Any
// highlight.js theme works, including nested and multi-line tokens.

import { highlightCode } from './highlight';
import { escapeHtml } from './html';
import { findTheme, type CodeTheme } from './themes';
import type { RenderCode } from './types';

export interface CodeStyle {
  themeId: string;
  lineNumbers: boolean;
  fontSize: number;
}

const FONT = "Consolas,Menlo,Monaco,'Courier New',monospace";

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba | null {
  const match = value.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/);
  if (!match) {
    return null;
  }
  let alpha = 1;
  if (match[4] !== undefined) {
    alpha = match[4].endsWith('%') ? Number.parseFloat(match[4]) / 100 : Number.parseFloat(match[4]);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3]), alpha];
}

function toHex([r, g, b]: Rgba): string {
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/** `over` blended onto an opaque `under`. */
function mixRgba(over: Rgba, under: Rgba, amount = over[3]): Rgba {
  const mix = (i: 0 | 1 | 2) => over[i] * amount + under[i] * (1 - amount);
  return [mix(0), mix(1), mix(2), 1];
}

function blend(over: Rgba, under: Rgba, amount = over[3]): string {
  return toHex(mixRgba(over, under, amount));
}

const hosts = new Map<string, ShadowRoot>();

function shadowFor(theme: CodeTheme): ShadowRoot {
  let root = hosts.get(theme.id);
  if (!root) {
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.dataset.codeTheme = theme.id;
    host.style.cssText = 'position:absolute;left:-10000px;top:0;width:900px;visibility:hidden;pointer-events:none;';
    document.body.append(host);
    root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = theme.css;
    root.append(style);
    hosts.set(theme.id, root);
  }
  return root;
}

function isBold(weight: string): boolean {
  return weight === 'bold' || Number.parseInt(weight, 10) >= 600;
}

/** Copies computed styles that differ from the parent onto inline spans. */
function inlineStyles(parent: Element, parentStyle: CSSStyleDeclaration, background: Rgba): string {
  let out = '';
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += escapeHtml(node.textContent ?? '');
      continue;
    }
    if (!(node instanceof Element)) {
      continue;
    }
    const style = getComputedStyle(node);
    const rules: string[] = [];
    const color = parseColor(style.color);
    if (color && style.color !== parentStyle.color) {
      rules.push(`color:${color[3] < 1 ? blend(color, background) : toHex(color)}`);
    }
    if (isBold(style.fontWeight) !== isBold(parentStyle.fontWeight)) {
      rules.push(`font-weight:${isBold(style.fontWeight) ? 'bold' : 'normal'}`);
    }
    if (style.fontStyle !== parentStyle.fontStyle) {
      rules.push(`font-style:${style.fontStyle}`);
    }
    const decoration = style.textDecorationLine;
    if (decoration !== parentStyle.textDecorationLine && decoration !== 'none') {
      rules.push(`text-decoration:${decoration}`);
    }
    const fill = parseColor(style.backgroundColor);
    if (fill && fill[3] > 0 && style.backgroundColor !== parentStyle.backgroundColor) {
      rules.push(`background-color:${blend(fill, background)}`);
    }
    const inner = inlineStyles(node, style, background);
    out += rules.length ? `<span style="${rules.join(';')}">${inner}</span>` : inner;
  }
  return out;
}

export interface RenderedCode {
  html: string;
  language: string;
  background: string;
}

export function renderCodeBlock(code: string, language: string, codeStyle: CodeStyle): RenderedCode {
  const theme = findTheme(codeStyle.themeId);
  const root = shadowFor(theme);
  const highlighted = highlightCode(code, language);

  const pre = document.createElement('pre');
  const codeEl = document.createElement('code');
  codeEl.className = `hljs language-${highlighted.language}`;
  codeEl.innerHTML = highlighted.html;
  pre.append(codeEl);
  root.append(pre);

  const base = getComputedStyle(codeEl);
  const fallback: Rgba = theme.dark ? [30, 30, 30, 1] : [255, 255, 255, 1];
  const fill = parseColor(base.backgroundColor);
  let background = fallback;
  if (fill && fill[3] > 0) {
    background = fill[3] < 1 ? mixRgba(fill, fallback) : fill;
  }
  const foreground = parseColor(base.color) ?? (theme.dark ? [220, 220, 220, 1] : [30, 30, 30, 1]);
  const body = inlineStyles(codeEl, base, background);
  pre.remove();

  const bg = toHex(background);
  const fg = toHex(foreground);
  const size = `font-family:${FONT};font-size:${codeStyle.fontSize}px;line-height:1.5;`;
  const preBase = `margin:0;white-space:pre;tab-size:4;${size}`;

  if (!codeStyle.lineNumbers) {
    return {
      html: `<pre style="${preBase}padding:12px 14px;background:${bg};color:${fg};border-radius:8px;overflow-x:auto;">${body}</pre>`,
      language: highlighted.language,
      background: bg,
    };
  }

  const lineCount = code.split('\n').length;
  const numbers = Array.from({ length: lineCount }, (_, i) => i + 1).join('\n');
  const dim = blend(foreground, background, 0.45);
  const edge = blend(foreground, background, 0.18);
  const cell = 'vertical-align:top;padding:0;border:none;background:transparent;';
  return {
    html:
      `<div style="background:${bg};color:${fg};border-radius:8px;overflow-x:auto;margin:0;">` +
      `<table style="border-collapse:collapse;border:none;margin:0;width:100%;background:transparent;"><tbody><tr>` +
      `<td style="${cell}width:1%;"><pre style="${preBase}padding:12px 10px 12px 14px;background:transparent;color:${dim};text-align:right;border-right:1px solid ${edge};">${numbers}</pre></td>` +
      `<td style="${cell}"><pre style="${preBase}padding:12px 14px;background:transparent;color:${fg};">${body}</pre></td>` +
      `</tr></tbody></table></div>`,
    language: highlighted.language,
    background: bg,
  };
}

export function createCodeRenderer(codeStyle: CodeStyle): RenderCode {
  return (code, language) => renderCodeBlock(code, language, codeStyle).html;
}
