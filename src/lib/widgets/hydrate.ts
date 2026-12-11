// Finds the interactive parts written into question HTML (by widgetFallbackHtml) and draws them.
// The written fallback is only hidden, never removed: on Canvas's quiz edit page the shown HTML can
// be copied back into the question when it is edited, and the marker must survive that.

import { mountInteractive, type MountOptions, type WidgetHandle } from './mount';
import { decodeMarker, MARKER_PREFIX, type Interactive } from './spec';

export const HIDDEN_ATTR = 'data-qqc-hidden';
export const HOST_TAG = 'qqc-interactive';
const DONE = 'data-qqc-done';
const FALLBACK_WORDS = /This part of the question is interactive/;

export interface Hydrated {
  host: HTMLElement;
  spec: Interactive;
  handle: WidgetHandle;
  /** The question's own element that holds it, where the page has one. */
  anchor: Element;
}

/** A line of the fallback card: its title, its prompt or its note (the marker is the <pre>). */
const isOurLine = (el: Element, spec: Interactive) => {
  if (el.tagName === 'PRE') return el.textContent?.includes(MARKER_PREFIX) ?? false;
  if (el.tagName !== 'P') return false;
  const text = (el.textContent ?? '').trim();
  return FALLBACK_WORDS.test(text) || /^⚙/.test(text) || (!!spec.prompt && text === spec.prompt.trim());
};

/** The fallback card around a marker's <pre>: our wrapper if the page kept it, else the lines we can tell are ours. */
function fallbackParts(pre: HTMLElement, spec: Interactive): HTMLElement[] {
  const wrapper = pre.closest<HTMLElement>('.qqc-widget');
  if (wrapper) return [wrapper];
  const parent = pre.parentElement;
  // The wrapper's class was taken off but the box is still ours: every line in it is one of ours.
  if (parent && parent.tagName === 'DIV' && Array.from(parent.children).every(c => isOurLine(c, spec))) {
    return [parent];
  }
  // The box is gone: our lines sit among the question's. Hide the marker and the lines just above it that are ours.
  const parts = [pre];
  for (let prev = pre.previousElementSibling; prev && isOurLine(prev, spec); prev = prev.previousElementSibling) {
    parts.unshift(prev as HTMLElement);
  }
  return parts;
}

/** Draws every interactive part under `root` that is not drawn yet. */
export function hydrateWidgets(root: ParentNode, options: MountOptions & { onMount?: (h: Hydrated) => void } = {}): Hydrated[] {
  const found: Hydrated[] = [];
  root.querySelectorAll<HTMLElement>(`pre:not([${DONE}])`).forEach(pre => {
    if (!pre.textContent?.includes(MARKER_PREFIX)) return;
    pre.setAttribute(DONE, '');
    // Inside an editor (Canvas's own, or ours) the marker stays text to be edited.
    if (pre.closest('[contenteditable="true"], .mce-content-body, textarea')) return;
    const spec = decodeMarker(pre.textContent);
    if (!spec) return;
    const parts = fallbackParts(pre, spec);
    const host = document.createElement(HOST_TAG);
    host.style.display = 'block';
    parts[0]!.before(host);
    parts.forEach(p => p.setAttribute(HIDDEN_ATTR, ''));
    const handle = mountInteractive(host, spec, options);
    const h: Hydrated = { host, spec, handle, anchor: parts[0]!.parentElement ?? host };
    found.push(h);
    options.onMount?.(h);
  });
  return found;
}

/** The stylesheet that hides what hydrateWidgets hid; put once into each page or shadow root. */
export const HYDRATE_CSS = `[${HIDDEN_ATTR}]{display:none!important}`;

/** The extension's sandbox page, where this code runs as part of the extension; '' elsewhere (unit tests). */
export function sandboxUrl(): string {
  try {
    return (globalThis as { chrome?: { runtime?: { getURL?: (p: string) => string } } }).chrome?.runtime?.getURL?.('/sandbox.html') ?? '';
  } catch {
    return '';
  }
}
