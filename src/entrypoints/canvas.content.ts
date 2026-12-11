import { enhanceCanvas } from '@/lib/canvas/enhance';
import { CANVAS_OFF_KEY } from '@/lib/canvas/hosts';

// On Canvas (and, once a teacher allows it in the app, their school's own Canvas address): draws the
// interactive parts of quiz questions, equations Canvas left as text, and the answer editor for
// open-ended questions. See src/lib/canvas/enhance.ts. All frames: New Quizzes runs in its own frame.
export default defineContentScript({
  matches: ['https://*.instructure.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main() {
    const page = globalThis as { __qqcCanvas?: boolean };
    if (page.__qqcCanvas) {
      return;
    }
    page.__qqcCanvas = true;
    void chrome.storage.local.get(CANVAS_OFF_KEY).then(stored => {
      if (stored[CANVAS_OFF_KEY] !== true) {
        enhanceCanvas({ sandboxUrl: chrome.runtime.getURL('/sandbox.html') });
      }
    });
  },
});
