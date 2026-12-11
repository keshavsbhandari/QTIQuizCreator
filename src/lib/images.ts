// Attached images are kept in IndexedDB so they survive closing the tab.
import type { QuizImage } from './types';

const DB_NAME = 'qti-quiz-creator';
const STORE = 'images';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'];

export async function listImages(): Promise<QuizImage[]> {
  const all = await run<QuizImage[]>('readonly', store => store.getAll() as IDBRequest<QuizImage[]>);
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

export async function addImage(questionKey: string, file: File, source?: 'chat', alt = ''): Promise<QuizImage> {
  if (!IMAGE_TYPES.includes(file.type)) {
    throw new Error(`${file.name} is not a PNG, JPEG, GIF, WebP or SVG image.`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`${file.name} is larger than 5 MB.`);
  }
  const image: QuizImage = {
    id: crypto.randomUUID(),
    questionKey,
    name: file.name,
    type: file.type,
    alt,
    data: file,
    addedAt: Date.now(),
    ...(source ? { source } : {}),
  };
  await run('readwrite', store => store.put(image));
  return image;
}

export async function updateImage(image: QuizImage): Promise<void> {
  await run('readwrite', store => store.put(image));
}

export async function removeImage(id: string): Promise<void> {
  await run('readwrite', store => store.delete(id));
}
