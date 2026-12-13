// A school's own Canvas address (canvas.example.edu): the extension runs on instructure.com by
// itself, and on another address once it is added in the app and Chrome is allowed to reach it. Every
// .edu address can be allowed in one click instead: Chrome cannot match canvas.*.edu, only *.edu, so
// there the extension first checks that the page is Canvas and leaves any other site alone.

export const CANVAS_HOSTS_KEY = 'canvasHosts';
/** Turned off in the app: the extension leaves Canvas pages as they are. */
export const CANVAS_OFF_KEY = 'canvasOff';
export const CANVAS_SCRIPT_IDS = ['qqc-canvas-bridge-custom', 'qqc-canvas-custom'];

/** "https://canvas.example.edu/courses/1" or "canvas.example.edu" → "canvas.example.edu"; null if not an address. */
export function canvasHost(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  let host: string;
  try {
    host = new URL(/^[a-z]+:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /(^|\.)instructure\.com$/.test(host)) return null;
  return host;
}

export const originOf = (host: string) => `https://${host}/*`;

/** Every school Canvas on a .edu address, allowed in one click. */
export const EDU_ORIGIN = 'https://*.edu/*';

/** The addresses the Canvas scripts run on: each one added, and every .edu, where Chrome allows them. */
export async function canvasOrigins(hosts: string[], allowed: (origin: string) => Promise<boolean>): Promise<string[]> {
  const origins: string[] = [];
  for (const origin of [...hosts.map(originOf), EDU_ORIGIN]) {
    if (await allowed(origin)) origins.push(origin);
  }
  return origins;
}

/**
 * Whether the page is Canvas itself, for addresses that hold other sites too (every .edu). Canvas
 * writes its settings into the page (ENV, with the school's account) and lays out #application.
 */
export function isCanvasPage(doc: Document): boolean {
  if (doc.querySelector('#application') && doc.querySelector('.ic-app-header, .ic-Layout-contentMain, .ic-Layout-wrapper')) {
    return true;
  }
  return Array.from(doc.scripts).some(s => !s.src && /\bENV\s*=\s*\{/.test(s.textContent ?? '') && (s.textContent ?? '').includes('DOMAIN_ROOT_ACCOUNT_ID'));
}

/** instructure.com is Canvas's own (and New Quizzes' frames); anywhere else, only Canvas pages. */
export const shouldRunHere = (doc: Document) => /(^|\.)instructure\.com$/.test(doc.location?.hostname ?? '') || isCanvasPage(doc);

/** Registers the Canvas scripts on the added addresses that Chrome lets the extension reach. */
export async function syncCanvasScripts(): Promise<string[]> {
  const stored = (await chrome.storage.local.get(CANVAS_HOSTS_KEY))[CANVAS_HOSTS_KEY];
  const hosts = Array.isArray(stored) ? stored.filter((h): h is string => typeof h === 'string') : [];
  const granted = await canvasOrigins(hosts, origin => chrome.permissions.contains({ origins: [origin] }).catch(() => false));
  await chrome.scripting.unregisterContentScripts({ ids: CANVAS_SCRIPT_IDS }).catch(() => undefined);
  if (granted.length) {
    await chrome.scripting.registerContentScripts([
      { id: CANVAS_SCRIPT_IDS[0]!, matches: granted, js: ['content-scripts/canvas-bridge.js'], allFrames: true, runAt: 'document_idle', world: 'MAIN', persistAcrossSessions: true },
      { id: CANVAS_SCRIPT_IDS[1]!, matches: granted, js: ['content-scripts/canvas.js'], allFrames: true, runAt: 'document_idle', persistAcrossSessions: true },
    ]);
  }
  return granted;
}

/**
 * Starts the Canvas scripts in tabs already open on these addresses: registered scripts reach only
 * pages loaded after, and a student who turns it on mid-quiz should not have to reload. Each script
 * runs once per page (it marks the page), so a tab that has them already is left as it is.
 */
export async function startInOpenTabs(origins: string[]): Promise<number> {
  if (!origins.length) return 0;
  const tabs = await chrome.tabs.query({ url: origins }).catch(() => [] as chrome.tabs.Tab[]);
  let started = 0;
  for (const tab of tabs) {
    if (tab.id === undefined || tab.discarded) continue;
    const target = { tabId: tab.id, allFrames: true };
    try {
      await chrome.scripting.executeScript({ target, files: ['content-scripts/canvas-bridge.js'], world: 'MAIN' });
      await chrome.scripting.executeScript({ target, files: ['content-scripts/canvas.js'] });
      started++;
    } catch {
      // A tab still loading, or showing an error page: its registered scripts will run when it loads.
    }
  }
  return started;
}
