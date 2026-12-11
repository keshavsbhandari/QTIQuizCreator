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
