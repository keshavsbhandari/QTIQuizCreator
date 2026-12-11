import { shouldRunHere } from '@/lib/canvas/hosts';

// Runs in Canvas's own page (the "main world"), where Canvas's editor (TinyMCE) lives; the extension's
// content script cannot reach it from its own world. It does two things only, when the content script
// asks with window.postMessage: give the HTML in the editor for an answer box, and put HTML in it, the
// way typing would, so Canvas saves and submits the answer as usual. It reads and sends nothing else.
export default defineContentScript({
  matches: ['https://*.instructure.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  world: 'MAIN',
  main() {
    type Tiny = { getContent(): string; setContent(html: string): void; save(): void; fire?(name: string): void; dispatch?(name: string): void };
    const page = window as unknown as { tinymce?: { get(id: string): Tiny | null }; __qqcBridge?: boolean };
    if (page.__qqcBridge || !shouldRunHere(document)) {
      return;
    }
    page.__qqcBridge = true;
    window.addEventListener('message', event => {
      const data = event.data as { source?: string; type?: string; id?: unknown; html?: unknown; nonce?: unknown } | null;
      if (event.source !== window || data?.source !== 'qqc-bridge' || typeof data.id !== 'string') {
        return;
      }
      const editor = page.tinymce?.get(data.id) ?? null;
      if (data.type === 'get') {
        window.postMessage({ source: 'qqc-bridge', type: 'content', nonce: data.nonce, html: editor ? editor.getContent() : null }, location.origin);
      } else if (data.type === 'set' && typeof data.html === 'string' && editor) {
        editor.setContent(data.html);
        editor.save();
        // TinyMCE 5 fires, 6 and later dispatch: Canvas listens for "change" to save the answer.
        (editor.dispatch ?? editor.fire)?.call(editor, 'change');
      }
    });
  },
});
