// The small menu a colored slot opens, in the config.md document and in the question plan: a list of
// choices, each with an optional note, under group headings in a long list. One is open at a time.
// Inside a modal dialog it is put in the dialog, since anything outside a modal sits behind it.

import { el } from '@/lib/ui';

export interface Choice<T extends string> {
  value: T;
  label: string;
  note?: string;
  /** A heading above the first choice of each group, in a long menu. */
  group?: string;
}

let menu: HTMLElement | null = null;
let anchor: HTMLElement | null = null;
let anchorKey = '';
/** Where the slot was when its menu opened: a scroll that moves it closes the menu, which would be left behind. */
let anchorAt = { top: 0, left: 0 };

/** Whether the open menu belongs to the slot with this key (a second click on a slot closes its menu). */
export function menuOpenFor(key: string): boolean {
  return menu !== null && anchorKey === key;
}

export function closeMenu(focusBack = false) {
  if (!menu) {
    return;
  }
  menu.remove();
  menu = null;
  anchor?.setAttribute('aria-expanded', 'false');
  if (focusBack && anchor?.isConnected) {
    anchor.focus();
  }
  anchor = null;
  anchorKey = '';
}

/** Opens a menu under (or above, without room) `from`. `key` names the slot, as menuOpenFor asks. */
export function openMenu<T extends string>(from: HTMLElement, choices: Choice<T>[], current: T | null, pick: (value: T) => void, label: string, key = from.dataset.slot ?? '') {
  closeMenu();
  const list = el('div', { className: 'slot-menu' });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', label);
  let group = '';
  for (const choice of choices) {
    if (choice.group && choice.group !== group) {
      group = choice.group;
      const heading = el('div', { className: 'slot-group', textContent: group });
      heading.setAttribute('role', 'presentation');
      list.append(heading);
    }
    const option = el('button', { type: 'button', className: 'slot-option' }, el('span', {}, choice.label));
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(choice.value === current));
    option.dataset.value = choice.value;
    if (choice.note) {
      option.append(el('small', {}, choice.note));
    }
    option.addEventListener('click', () => {
      closeMenu();
      pick(choice.value);
    });
    list.append(option);
  }
  list.addEventListener('keydown', event => {
    const options = [...list.querySelectorAll<HTMLButtonElement>('.slot-option')];
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      options[(at + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
    } else if (event.key === 'Escape') {
      // In a dialog, Escape closes the menu, not the dialog.
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'Tab') {
      closeMenu();
    }
  });

  // A dialog with a backdrop filter is where a fixed menu inside it is measured from.
  const host = from.closest('dialog') ?? document.body;
  const frame = host === document.body ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : host.getBoundingClientRect();
  host.append(list);
  menu = list;
  anchor = from;
  anchorKey = key;
  from.setAttribute('aria-expanded', 'true');
  const rect = from.getBoundingClientRect();
  anchorAt = { top: rect.top, left: rect.left };
  const left = rect.left - frame.left;
  const top = rect.top - frame.top;
  const bottom = rect.bottom - frame.top;
  const width = Math.min(300, frame.width - 16);
  list.style.width = `${width}px`;
  list.style.left = `${Math.max(8, Math.min(left, frame.width - width - 8))}px`;
  const below = frame.height - bottom;
  if (below < 220 && top > below) {
    list.style.bottom = `${frame.height - top + 6}px`;
    list.style.maxHeight = `${Math.max(140, top - 16)}px`;
  } else {
    list.style.top = `${bottom + 6}px`;
    list.style.maxHeight = `${Math.max(140, below - 16)}px`;
  }
  // Without scrolling: a scroll closes the menu (below), and the menu is already in view.
  (list.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.querySelector<HTMLElement>('.slot-option'))?.focus({ preventScroll: true });
}

document.addEventListener('pointerdown', event => {
  if (menu && !menu.contains(event.target as Node) && !(event.target as HTMLElement).closest?.('[aria-haspopup]')) {
    closeMenu();
  }
});
addEventListener('resize', () => closeMenu());
addEventListener('scroll', event => {
  if (!menu || menu.contains(event.target as Node)) {
    return;
  }
  // A scroll that ended before the menu opened (its event comes a frame late) leaves the slot where it was.
  const now = anchor?.getBoundingClientRect();
  if (!now || Math.abs(now.top - anchorAt.top) > 1 || Math.abs(now.left - anchorAt.left) > 1) {
    closeMenu();
  }
}, true);
