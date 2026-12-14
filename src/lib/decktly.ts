// "Powered by Decktly.app": the badge BetterColab carries, drawn the same way here. Decktly's mark on
// its violet, the words on a quiet end, as one small SVG (nothing is fetched to show it).

export const DECKTLY_URL = 'https://decktly.app';
export const POWERED_TEXT = 'Powered by Decktly.app';

/** Decktly's mark, as decktly.app draws it. */
const MARK = '<rect x="20.5" y="5" width="4.5" height="22" rx="2.25"/><path fill-rule="evenodd" d="M12 11.2H21.2V26.8H13.2L9.8 29.4L10.2 26.5A4.2 4.2 0 0 1 6.2 22.4V15.4A4.2 4.2 0 0 1 10.4 11.2ZM12 14.8H15.2A2.2 2.2 0 0 1 17.4 17V21A2.2 2.2 0 0 1 15.2 23.2H12A2.2 2.2 0 0 1 9.8 21V17A2.2 2.2 0 0 1 12 14.8ZM11.9 19A1.7 1.7 0 1 0 15.3 19A1.7 1.7 0 1 0 11.9 19Z"/>';

const W = 196;
const H = 28;

/** The badge itself, as SVG. */
export const POWERED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${POWERED_TEXT}"><defs><clipPath id="qqc-dkr"><rect width="${W}" height="${H}" rx="7"/></clipPath></defs><g clip-path="url(#qqc-dkr)"><rect width="${W}" height="${H}" fill="#efeef6"/><rect width="34" height="${H}" fill="#534ab7"/></g><svg x="7.5" y="4.5" width="19" height="19" viewBox="3.1 4.7 25 25" fill="#fff">${MARK}</svg><text x="43" y="18.4" fill="#2a2933" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif" font-size="12.5" font-weight="600" textLength="142" lengthAdjust="spacingAndGlyphs">${POWERED_TEXT}</text></svg>`;

/** Puts the badge, as a link to Decktly, in each element marked data-powered-by. */
export function mountPoweredBy(root: ParentNode = document) {
  for (const holder of root.querySelectorAll<HTMLElement>('[data-powered-by]')) {
    if (holder.querySelector('a.powered-by')) continue;
    const link = document.createElement('a');
    link.className = 'powered-by';
    link.href = DECKTLY_URL;
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = 'decktly.app';
    link.innerHTML = POWERED_SVG;
    holder.append(link);
  }
}
