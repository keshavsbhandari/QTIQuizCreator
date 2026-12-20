import { enhanceCanvas } from '@/lib/canvas/enhance';
import { CANVAS_OFF_KEY, shouldRunHere } from '@/lib/canvas/hosts';
import { columnWidth, LOOK_CODE_KEY, LOOK_OFF_KEY, LOOK_THEME_KEY, LOOK_TIME_KEY, LOOK_WIDTH_KEY, type LookStore } from '@/lib/canvas/look';

// On Canvas (and, once a teacher allows it in the app, their school's own Canvas address): draws the
// interactive parts of quiz questions, equations Canvas left as text, and the answer editor for
// open-ended questions. See src/lib/canvas/enhance.ts. All frames: New Quizzes runs in its own frame.
// The student's choice of look on the take page, kept by the extension so it follows them from quiz to quiz.
const lookStore: LookStore = {
  load: async () => {
    const stored = await chrome.storage.local.get([LOOK_OFF_KEY, LOOK_THEME_KEY, LOOK_CODE_KEY, LOOK_TIME_KEY, LOOK_WIDTH_KEY]).catch(() => ({} as Record<string, unknown>));
    return {
      off: stored[LOOK_OFF_KEY] === true,
      theme: stored[LOOK_THEME_KEY] === 'dark' ? 'dark' : 'light',
      code: stored[LOOK_CODE_KEY] === 'light' ? 'light' : 'dark',
      timeHidden: stored[LOOK_TIME_KEY] === true,
      width: columnWidth(stored[LOOK_WIDTH_KEY]),
    };
  },
  save: change => {
    void chrome.storage.local.set({
      ...(change.off !== undefined ? { [LOOK_OFF_KEY]: change.off } : {}),
      ...(change.theme ? { [LOOK_THEME_KEY]: change.theme } : {}),
      ...(change.code ? { [LOOK_CODE_KEY]: change.code } : {}),
      ...(change.timeHidden !== undefined ? { [LOOK_TIME_KEY]: change.timeHidden } : {}),
    });
    if (change.width !== undefined) {
      if (change.width === null) void chrome.storage.local.remove(LOOK_WIDTH_KEY);
      else void chrome.storage.local.set({ [LOOK_WIDTH_KEY]: change.width });
    }
  },
};

export default defineContentScript({
  matches: ['https://*.instructure.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main() {
    const page = globalThis as { __qqcCanvas?: boolean };
    // Allowed on every .edu, it is on other schools' sites too: there, only Canvas pages are touched.
    if (page.__qqcCanvas || !shouldRunHere(document)) {
      return;
    }
    page.__qqcCanvas = true;
    void chrome.storage.local.get(CANVAS_OFF_KEY).then(stored => {
      if (stored[CANVAS_OFF_KEY] !== true) {
        enhanceCanvas({ sandboxUrl: chrome.runtime.getURL('/sandbox.html'), lookStore });
      }
    });
  },
});
