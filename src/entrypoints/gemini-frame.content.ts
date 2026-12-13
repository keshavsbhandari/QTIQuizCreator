// Inside the frames Gemini draws an SVG reply in. Gemini shows an SVG code block not as code but as a
// drawing in a sealed frame of its own (<svg-code-block>), and keeps no SVG source on the page, so the
// chat script (chat.content.ts) cannot read the diagram there. This script runs in those frames only,
// reads the diagram once it is drawn, and hands it to the chat script on the page around it.
import { FRAME_DIAGRAM } from '@/lib/chat-image';

export default defineContentScript({
  matches: ['https://gemini.google.com/*'],
  allFrames: true,
  // The drawing frame has its own blank origin; it is matched by the page that made it.
  matchAboutBlank: true,
  matchOriginAsFallback: true,
  runAt: 'document_idle',
  main() {
    if (window === window.top || location.protocol !== 'about:') {
      return;
    }
    let last = '';
    let timer: number | undefined;
    const send = () => {
      // The diagram: the largest <svg> in the frame that is not inside another one.
      let best: SVGSVGElement | null = null;
      let bestArea = 0;
      for (const svg of document.querySelectorAll<SVGSVGElement>('svg')) {
        if (svg.parentElement?.closest('svg')) {
          continue;
        }
        const box = svg.getBoundingClientRect();
        const area = box.width * box.height;
        if (area > bestArea) {
          best = svg;
          bestArea = area;
        }
      }
      if (!best || bestArea < 100 * 60) {
        return;
      }
      // A diagram for a quiz is marked <!-- question N --> before its <svg>: Gemini draws the comment too.
      const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_COMMENT);
      let mark = '';
      for (let node = walker.nextNode(); node && !mark; node = walker.nextNode()) {
        if (/^\s*question\s+\d{1,3}\s*$/i.test(node.nodeValue ?? '')) {
          mark = `<!--${node.nodeValue}-->\n`;
        }
      }
      const markup = mark + best.outerHTML;
      if (markup !== last) {
        last = markup;
        window.parent.postMessage({ type: FRAME_DIAGRAM, svg: markup }, '*');
      }
    };
    // Drawn after the frame loads, and drawn again as a reply streams in: send once it settles.
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(send, 400);
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    send();
  },
});
