// A short guided tour of the app: a spotlight on each part in turn, with a card that says what it does.
// It starts by itself after install, and from Help or the toolbar popup any time.

import { el } from '@/lib/ui';

export interface TourStep {
  /** What to light up; none, or not on screen, puts the card in the middle. */
  target?: () => HTMLElement | null;
  title: string;
  text: string;
  /** Gets the page ready: the right view, the right card on top. */
  before?: () => void;
}

export const TOURED_KEY = 'qtiq:toured';

let running: (() => void) | null = null;

const visible = (node: HTMLElement | null | undefined): node is HTMLElement => {
  if (!node) {
    return false;
  }
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

export function startTour(steps: TourStep[]) {
  running?.();
  const spot = el('div', { className: 'tour-spot' });
  const card = el('div', { className: 'tour-card' });
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'false');
  card.setAttribute('aria-labelledby', 'tourTitle');
  document.body.append(spot, card);
  let index = 0;
  let target: HTMLElement | null = null;
  let settle: number | undefined;

  function place() {
    const pad = 8;
    const vw = innerWidth;
    const vh = innerHeight;
    if (!visible(target)) {
      spot.style.cssText = `left:${vw / 2}px;top:${vh / 2}px;width:0;height:0;`;
      card.style.left = `${Math.max(12, (vw - card.offsetWidth) / 2)}px`;
      card.style.top = `${Math.max(12, (vh - card.offsetHeight) / 2)}px`;
      return;
    }
    const r = target.getBoundingClientRect();
    const top = Math.max(4, r.top - pad);
    const bottom = Math.min(vh - 4, r.bottom + pad);
    spot.style.cssText = `left:${r.left - pad}px;top:${top}px;width:${r.width + pad * 2}px;height:${Math.max(0, bottom - top)}px;`;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    let x: number;
    let y: number;
    if (vh - bottom >= h + 16) {
      x = r.left;
      y = bottom + 12;
    } else if (top >= h + 16) {
      x = r.left;
      y = top - h - 12;
    } else if (vw - r.right >= w + 24) {
      x = r.right + 16;
      y = r.top;
    } else if (r.left >= w + 24) {
      x = r.left - w - 16;
      y = r.top;
    } else {
      // Big target: the card sits inside it, at the bottom.
      x = r.left + (r.width - w) / 2;
      y = bottom - h - 16;
    }
    card.style.left = `${Math.min(Math.max(12, x), vw - w - 12)}px`;
    card.style.top = `${Math.min(Math.max(12, y), vh - h - 12)}px`;
  }

  function show(at: number) {
    index = at;
    const step = steps[index]!;
    step.before?.();
    const back = el('button', { type: 'button', className: 'small', textContent: 'Back', disabled: index === 0 });
    back.addEventListener('click', () => show(index - 1));
    const last = index === steps.length - 1;
    const next = el('button', { type: 'button', className: 'small main', textContent: last ? 'Done' : 'Next' });
    next.addEventListener('click', () => (last ? end() : show(index + 1)));
    const skip = el('button', { type: 'button', className: 'small quiet', textContent: last ? '' : 'Skip the tour' });
    skip.addEventListener('click', end);
    card.replaceChildren(
      el('span', { className: 'tag' }, `${index + 1} of ${steps.length}`),
      el('h3', { id: 'tourTitle' }, step.title),
      el('p', {}, step.text),
      el('div', { className: 'tour-buttons' }, skip, back, next),
    );
    // Wait for the view to change and the cards to slide, then light the part up.
    clearTimeout(settle);
    target = null;
    place();
    settle = window.setTimeout(() => {
      target = step.target?.() ?? null;
      if (visible(target)) {
        const r = target.getBoundingClientRect();
        if (r.top < 70 || r.bottom > innerHeight - 20) {
          target.scrollIntoView({ block: r.height > innerHeight * 0.6 ? 'start' : 'center' });
        }
      }
      place();
      next.focus();
    }, step.before ? 420 : 60);
  }

  function end() {
    clearTimeout(settle);
    spot.remove();
    card.remove();
    removeEventListener('resize', place);
    removeEventListener('scroll', place, true);
    removeEventListener('keydown', keys, true);
    localStorage.setItem(TOURED_KEY, '1');
    running = null;
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      end();
    } else if (event.key === 'ArrowRight' && index < steps.length - 1) {
      show(index + 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      show(index - 1);
    }
  }

  addEventListener('resize', place);
  addEventListener('scroll', place, true);
  addEventListener('keydown', keys, true);
  running = end;
  show(0);
}
