// A picture from the chat, as bytes this app can keep: read from a data: URL or fetched from the chat's
// image host, checked by its first bytes, and made smaller when it is too large. Used by the
// background (pictures the chat page sends) and the app (pictures dropped on a question).
import { sniffImageType } from './chat-image';
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from './images';

export const PICTURE_EXTENSION: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

/** Pictures past the size limit become a JPEG of at most 2000 pixels a side. */
export async function shrink(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
}

/** A picture this app can use, from its bytes; too large, it is shrunk. Throws with a reason otherwise. */
export async function checkPicture(blob: Blob): Promise<{ blob: Blob; type: string }> {
  const type = sniffImageType(new Uint8Array(await blob.slice(0, 256).arrayBuffer()));
  if (!type || !IMAGE_TYPES.includes(type)) {
    throw new Error('that is not a picture this app can use.');
  }
  if (blob.size > MAX_IMAGE_BYTES && type !== 'image/svg+xml') {
    return { blob: await shrink(blob), type: 'image/jpeg' };
  }
  return { blob: new Blob([blob], { type }), type };
}

/** The picture's bytes, from a data: URL or its address on the chat's image host. */
export async function readPicture(source: { data?: string; url?: string }): Promise<{ blob: Blob; type: string }> {
  let blob: Blob;
  if (source.data?.startsWith('data:image/')) {
    blob = await (await fetch(source.data)).blob();
  } else if (source.url && /^(https:\/\/|data:image\/)/.test(source.url)) {
    // Another site's picture: the extension may fetch it once it is allowed to (see IMAGE_HOSTS).
    const response = await fetch(source.url, { credentials: 'include' }).catch(() => null);
    if (!response?.ok) {
      throw new Error('could not download the picture. Save it from the chat and use Upload a picture.');
    }
    blob = await response.blob();
  } else {
    throw new Error('the chat page did not send the picture.');
  }
  return checkPicture(blob);
}
