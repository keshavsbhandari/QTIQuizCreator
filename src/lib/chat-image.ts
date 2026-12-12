// Pictures and diagrams made in the chat for one question. The app asks the chat (see
// buildImagePrompt); the chat page sends what comes back (chat.content.ts); the background puts it
// on the question that asked (background.ts). Kept free of page code so it can be tested on its own.

export type ImageKind = 'picture' | 'diagram';

/** The question waiting for a picture or diagram from the chat, in chrome.storage.session. */
export interface PendingImage {
  /** The question, by its text (questionKey). */
  key: string;
  kind: ImageKind;
  /** Its number when asked, for messages. */
  number: number;
  at: number;
  /** When one came back; later ones still replace it until the wait ends. */
  received?: number;
}

export const IMAGE_WAIT_KEY = 'qtiq:image-wait';
export const IMAGE_DONE_KEY = 'qtiq:image-done';
/** How long a request waits for its picture. */
export const IMAGE_WAIT_MS = 30 * 60_000;

/** From a chat page: a picture (as data, or where to fetch it) or a diagram's SVG. */
export interface ChatImageMessage {
  type: 'qtiq:chat-image';
  site: string;
  auto?: boolean;
  data?: string;
  url?: string;
  svg?: string;
}

/** The background's answer to a ChatImageMessage, shown on the chat page's button. */
export interface ChatImageAnswer {
  ok: boolean;
  message: string;
}

/** Written by the background when a picture was put on a question (or could not be). */
export interface ImageDone {
  at: number;
  key: string;
  kind: ImageKind;
  number: number;
  site: string;
  auto: boolean;
  error?: string;
}

/** Chat image hosts the background may fetch from (optional permissions, asked when needed). */
export const IMAGE_HOSTS = ['https://*.oaiusercontent.com/*', 'https://*.googleusercontent.com/*'];

/** The SVG in a code block's text, if that is what it holds. */
export function svgIn(text: string): string | null {
  const match = text.match(/<svg[\s>][\s\S]*<\/svg>/i);
  if (!match) {
    return null;
  }
  const before = text.slice(0, match.index).replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi, '').trim();
  return before ? null : match[0];
}

/**
 * An SVG made safe to keep and to open from Canvas: no scripts, no event handlers, no outside
 * resources, with the namespace an <img> needs and a size taken from its viewBox when it has none.
 */
export function cleanSvg(svg: string): string {
  let out = svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script[^>]*\/>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*("|')\s*(?:javascript:|https?:|\/\/)[^"']*\1/gi, '');
  const open = out.match(/<svg\b[^>]*>/i)![0];
  let tag = open;
  if (!/\sxmlns\s*=/.test(tag)) {
    tag = tag.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  const viewBox = tag.match(/\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i);
  if (viewBox && !/\swidth\s*=/.test(tag) && !/\sheight\s*=/.test(tag)) {
    tag = tag.replace(/<svg\b/i, `<svg width="${viewBox[1]}" height="${viewBox[2]}"`);
  }
  out = out.replace(open, tag);
  return out;
}

/** A short text for the image's description: the SVG's <title>, if it has one. */
export function svgTitle(svg: string): string {
  const title = svg.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
  return title.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** The image type from the first bytes of the file, for downloads that do not say. */
export function sniffImageType(bytes: Uint8Array): string | null {
  const starts = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  const head = new TextDecoder().decode(bytes.slice(0, 256)).trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return 'image/svg+xml';
  return null;
}

// ---- dragging a picture or diagram from the chat onto a question ----

/** What a chat page puts in a drag of its picture or diagram, as JSON (see readDrop). */
export const DRAG_TYPE = 'application/x-qtiq-image';

/**
 * From a frame Gemini draws an SVG reply in, to the chat page around it: the diagram it drew, as
 * `{ type: FRAME_DIAGRAM, svg }` (see gemini-frame.content.ts). Gemini keeps no SVG code on the page.
 */
export const FRAME_DIAGRAM = 'qtiq:frame-diagram';

/** A dragged picture or diagram: its SVG, its bytes as a data: URL, or where to fetch it. */
export interface DraggedImage {
  svg?: string;
  data?: string;
  url?: string;
  /** The chat it came from, when a chat page says so. */
  site?: string;
}

/** The parts of a DataTransfer a drop is read from. */
export interface DropData {
  types: readonly string[];
  getData(type: string): string;
  files?: ArrayLike<File> | null;
}

/** The kinds of drag a question can take: decided while dragging, when only the types can be seen. */
export function mayBeImage(types: readonly string[]): boolean {
  return types.some(type => type === DRAG_TYPE || type === 'Files' || type === 'text/uri-list' || type === 'text/html' || type === 'text/plain');
}

/** A picture's address a drop may carry: on the web, as data, or a page's own blob (read by that page, see ReadPictureMessage). */
const pictureUrl = (url: string) => /^(https:\/\/|data:image\/|blob:https:\/\/)/i.test(url.trim()) ? url.trim() : null;

/**
 * The picture or diagram in a drop: from a chat page of this extension, a file, an image dragged
 * from any page (its address), or SVG code. A file comes back as is; null when there is none.
 */
export function readDrop(drop: DropData): DraggedImage | { file: File } | null {
  if (drop.types.includes(DRAG_TYPE)) {
    try {
      const sent = JSON.parse(drop.getData(DRAG_TYPE)) as DraggedImage;
      const svg = typeof sent.svg === 'string' ? svgIn(sent.svg) : null;
      const data = typeof sent.data === 'string' && sent.data.startsWith('data:image/') ? sent.data : undefined;
      const url = typeof sent.url === 'string' ? pictureUrl(sent.url) ?? undefined : undefined;
      const site = typeof sent.site === 'string' ? sent.site.slice(0, 40) : undefined;
      if (svg || data || url) {
        return { ...(svg ? { svg } : { ...(data ? { data } : {}), ...(url ? { url } : {}) }), ...(site ? { site } : {}) };
      }
    } catch {
      // Not ours after all: read it as any other drop.
    }
  }
  const file = Array.from(drop.files ?? []).find(f => f.type.startsWith('image/'));
  if (file) {
    return { file };
  }
  const text = drop.types.includes('text/plain') ? drop.getData('text/plain') : '';
  const svg = svgIn(text.trim());
  if (svg) {
    return { svg };
  }
  const html = drop.types.includes('text/html') ? drop.getData('text/html') : '';
  const inlineSvg = html.match(/<svg[\s>][\s\S]*?<\/svg>/i)?.[0];
  if (inlineSvg && !/<img\b/i.test(html)) {
    return { svg: inlineSvg };
  }
  const src = html.match(/<img\b[^>]*\ssrc\s*=\s*("([^"]*)"|'([^']*)')/i);
  const fromHtml = src ? pictureUrl((src[2] ?? src[3] ?? '').replace(/&amp;/g, '&')) : null;
  if (fromHtml) {
    return { url: fromHtml };
  }
  const uri = drop.types.includes('text/uri-list')
    ? drop.getData('text/uri-list').split(/\r?\n/).find(line => line && !line.startsWith('#')) ?? ''
    : '';
  const fromList = pictureUrl(uri);
  return fromList ? { url: fromList } : null;
}

/** From the app to a chat tab: the bytes of a picture on that page, by its address (a blob: one, say). */
export interface ReadPictureMessage {
  type: 'qtiq:read-picture';
  url: string;
}

/** The chat page's answer: the picture as a data: URL, or nothing when it is not there or cannot be read. */
export interface ReadPictureAnswer {
  data?: string;
}

/** From a chat page to the background: whether the app's panel is open beside this tab. */
export interface PanelOpenMessage {
  type: 'qtiq:panel-open';
}
