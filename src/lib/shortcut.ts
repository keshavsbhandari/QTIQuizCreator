// The keyboard shortcut that opens the panel, as the Help page and the popup show it.
/**
 * Shows the shortcut that opens the panel. Left as written (Alt+Shift+Q on Windows, ⌥⇧Q on a Mac)
 * while it is the one the extension comes with; a shortcut the person chose replaces it.
 */
export function showShortcut(box: HTMLElement, shortcut: string | undefined) {
  if (!shortcut) {
    box.textContent = 'no shortcut set';
    return;
  }
  const keys = shortcut.replace(/\s/g, '').replace(/⌥/g, 'Alt+').replace(/⇧/g, 'Shift+').replace(/\++/g, '+').toLowerCase();
  if (keys !== 'alt+shift+q' && keys !== 'shift+alt+q') {
    const kbd = document.createElement('kbd');
    kbd.textContent = shortcut;
    box.replaceChildren(kbd);
  }
}
