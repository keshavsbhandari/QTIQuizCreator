// The Canvas tab: what the extension does on Canvas, where it works, and a live look at the
// interactive parts and the answer editor.

import { canvasHost, CANVAS_HOSTS_KEY, CANVAS_OFF_KEY, EDU_ORIGIN, originOf } from '@/lib/canvas/hosts';
import { createAnswerEditor, type AnswerEditor } from '@/lib/editor/answer-editor';
import { $, el, pageTheme, toast } from '@/lib/ui';
import { sandboxUrl } from '@/lib/widgets/hydrate';
import { mountInteractive, type WidgetHandle } from '@/lib/widgets/mount';
import { INTERACTIVE_KINDS, INTERACTIVE_TEMPLATES, type InteractiveKind } from '@/lib/widgets/spec';

let ready = false;
let demo: WidgetHandle | null = null;
let editor: AnswerEditor | null = null;
let shown: InteractiveKind = 'explorer';

async function hosts(): Promise<string[]> {
  const stored = (await chrome.storage.local.get(CANVAS_HOSTS_KEY))[CANVAS_HOSTS_KEY];
  return Array.isArray(stored) ? stored : [];
}

async function renderHosts() {
  const list = $('canvasHosts');
  const all = await hosts();
  list.replaceChildren(...await Promise.all(all.map(async host => {
    const allowed = await chrome.permissions.contains({ origins: [originOf(host)] }).catch(() => false);
    const remove = el('button', { type: 'button', className: 'small quiet', textContent: 'Remove' });
    remove.setAttribute('aria-label', `Remove ${host}`);
    remove.addEventListener('click', async () => {
      await chrome.storage.local.set({ [CANVAS_HOSTS_KEY]: (await hosts()).filter(h => h !== host) });
      await chrome.permissions.remove({ origins: [originOf(host)] }).catch(() => false);
      void renderHosts();
    });
    const allow = el('button', { type: 'button', className: 'small', textContent: 'Allow' });
    allow.addEventListener('click', async () => {
      await chrome.permissions.request({ origins: [originOf(host)] }).catch(() => false);
      void renderHosts();
    });
    return el('li', {},
      el('span', { className: `dot${allowed ? ' on' : ''}` }),
      el('code', {}, host),
      el('span', { className: 'fine' }, allowed ? 'On · reload open Canvas tabs' : 'Chrome has not allowed it yet'),
      el('span', { className: 'grow' }),
      ...(allowed ? [] : [allow]),
      remove);
  })));
}

/** Whether every .edu Canvas is on: kept so a click can ask Chrome straight away. */
let eduOn = false;

async function renderEdu() {
  eduOn = await chrome.permissions.contains({ origins: [EDU_ORIGIN] }).catch(() => false);
  const button = $<HTMLButtonElement>('canvasEdu');
  button.textContent = eduOn ? 'Turn off for .edu' : 'Turn on for every school Canvas on .edu';
  button.classList.toggle('main', !eduOn);
  button.classList.toggle('quiet', eduOn);
  $('canvasEduState').textContent = eduOn ? 'On for every school Canvas on .edu · reload open Canvas tabs' : '';
}

function drawDemo() {
  demo?.destroy();
  const holder = $('canvasDemo');
  demo = mountInteractive(holder, INTERACTIVE_TEMPLATES[shown], { sandboxUrl: sandboxUrl(), theme: pageTheme() });
  for (const b of $('canvasDemoPick').querySelectorAll<HTMLButtonElement>('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.kind === shown));
  }
}

/** Draws the tab the first time it is shown; later, only follows the page's light or dark. */
export function renderCanvasView() {
  if (ready) {
    demo?.setTheme(pageTheme());
    editor?.setTheme(pageTheme());
    return;
  }
  ready = true;
  const pick = $('canvasDemoPick');
  for (const k of INTERACTIVE_KINDS) {
    const b = el('button', { type: 'button', textContent: k.label, title: k.note });
    b.dataset.kind = k.kind;
    b.addEventListener('click', () => {
      shown = k.kind;
      drawDemo();
    });
    pick.append(b);
  }
  drawDemo();
  editor = createAnswerEditor($('canvasEditorDemo'), {
    theme: pageTheme(),
    content: '<h2>Why 45° goes farthest</h2><p>The range is $R = \\frac{v_0^2 \\sin 2\\theta}{g}$, and <strong>sin 2θ</strong> is largest when 2θ = 90°.</p>'.replace(/\$([^$]+)\$/g, (_, tex: string) => `<span data-type="math-inline" data-latex="${tex.replace(/"/g, '&quot;')}"></span>`),
    minHeight: 160,
  });

  const on = $<HTMLInputElement>('canvasOn');
  void chrome.storage.local.get(CANVAS_OFF_KEY).then(stored => (on.checked = stored[CANVAS_OFF_KEY] !== true));
  on.addEventListener('change', () => {
    void chrome.storage.local.set({ [CANVAS_OFF_KEY]: !on.checked });
    toast(on.checked ? 'On: Canvas pages get interactive parts and the editor. Reload open Canvas tabs.' : 'Off: Canvas pages are left as they are. Reload open Canvas tabs.');
  });

  $('canvasEdu').addEventListener('click', async () => {
    // Asked straight from the click: Chrome shows its question only then.
    if (eduOn) {
      await chrome.permissions.remove({ origins: [EDU_ORIGIN] }).catch(() => false);
      toast('Off for .edu. Addresses added below still work.');
    } else {
      const allowed = await chrome.permissions.request({ origins: [EDU_ORIGIN] }).catch(() => false);
      toast(allowed ? 'On for every school Canvas on .edu. Reload open Canvas tabs.' : 'Chrome has not allowed it: nothing changed.');
    }
    void renderEdu();
  });

  $('canvasHostForm').addEventListener('submit', async event => {
    event.preventDefault();
    const input = $<HTMLInputElement>('canvasHostInput');
    const host = canvasHost(input.value);
    if (!host) {
      toast(/instructure\.com/i.test(input.value) ? 'instructure.com addresses work already: nothing to add.' : 'That is not a web address. Try something like canvas.yourschool.edu.');
      return;
    }
    // Asked straight from the click: Chrome shows its question only then.
    const allowed = await chrome.permissions.request({ origins: [originOf(host)] }).catch(() => false);
    const all = await hosts();
    if (!all.includes(host)) await chrome.storage.local.set({ [CANVAS_HOSTS_KEY]: [...all, host] });
    input.value = '';
    toast(allowed ? `Added ${host}. Reload its open tabs.` : `Added ${host}, but Chrome has not allowed it yet: press Allow beside it.`);
    void renderHosts();
  });
  void renderHosts();
  void renderEdu();
}
