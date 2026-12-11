// A school's own Canvas address (canvas.example.edu): the extension runs on instructure.com by
// itself, and on another address once it is added in the app and Chrome is allowed to reach it.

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

/** Registers the Canvas scripts on the added addresses that Chrome lets the extension reach. */
export async function syncCanvasScripts(): Promise<string[]> {
  const stored = (await chrome.storage.local.get(CANVAS_HOSTS_KEY))[CANVAS_HOSTS_KEY];
  const hosts = Array.isArray(stored) ? stored.filter((h): h is string => typeof h === 'string') : [];
  const granted: string[] = [];
  for (const host of hosts) {
    if (await chrome.permissions.contains({ origins: [originOf(host)] }).catch(() => false)) granted.push(originOf(host));
  }
  await chrome.scripting.unregisterContentScripts({ ids: CANVAS_SCRIPT_IDS }).catch(() => undefined);
  if (granted.length) {
    await chrome.scripting.registerContentScripts([
      { id: CANVAS_SCRIPT_IDS[0]!, matches: granted, js: ['content-scripts/canvas-bridge.js'], allFrames: true, runAt: 'document_idle', world: 'MAIN', persistAcrossSessions: true },
      { id: CANVAS_SCRIPT_IDS[1]!, matches: granted, js: ['content-scripts/canvas.js'], allFrames: true, runAt: 'document_idle', persistAcrossSessions: true },
    ]);
  }
  return granted;
}
