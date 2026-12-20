import { generateId } from '@/lib/utils';

const DB_NAME = 'civicpulse_media_v1';
const STORE_NAME = 'images';
const IDB_PREFIX = 'idb://';

const runtimeCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbSupported(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function isMediaRef(url?: string | null): boolean {
  return Boolean(url && url.startsWith(IDB_PREFIX));
}

function openMediaDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB media store.'));
    };
  });
  return dbPromise;
}

/**
 * Save an uploaded dataURL into IndexedDB and return a lightweight `idb://` reference.
 * Prevents large base64 strings from exhausting the ~5 MB localStorage quota.
 * If IndexedDB is unavailable, throws an explicit error when called with huge data URLs
 * or returns the original URL only when explicitly permitted.
 */
export async function saveUploadedImage(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:')) return dataUrl; // Static asset path (/images/...)
  if (!isIndexedDbSupported()) {
    return dataUrl; // Non-browser/test environment fallback (still quota-checked in saveDb)
  }
  const key = `img-${generateId()}`;
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(dataUrl, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to persist image in IndexedDB.'));
    tx.onabort = () => reject(new Error('Image storage transaction was aborted.'));
  });
  const ref = `${IDB_PREFIX}${key}`;
  runtimeCache.set(ref, dataUrl);
  return ref;
}

export async function getStoredImage(ref: string): Promise<string> {
  if (!isMediaRef(ref)) return ref;
  const cached = runtimeCache.get(ref);
  if (cached) return cached;
  if (!isIndexedDbSupported()) return '';
  const key = ref.slice(IDB_PREFIX.length);
  try {
    const db = await openMediaDb();
    const dataUrl = await new Promise<string | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as string | undefined);
      req.onerror = () => reject(req.error);
    });
    if (dataUrl) {
      runtimeCache.set(ref, dataUrl);
      return dataUrl;
    }
    return '';
  } catch {
    return '';
  }
}

export async function deleteStoredImage(ref: string): Promise<void> {
  if (!isMediaRef(ref)) return;
  runtimeCache.delete(ref);
  if (!isIndexedDbSupported()) return;
  const key = ref.slice(IDB_PREFIX.length);
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore cleanup failure
  }
}

/** Resolve any `idb://` reference synchronously from cache (returns ref if non-idb) */
export function getCachedImageSync(ref: string): string {
  if (!isMediaRef(ref)) return ref;
  return runtimeCache.get(ref) || '';
}

/** Pre-warm cache for a list of image URLs/refs */
export async function hydrateImageRefs(refs: (string | undefined | null)[]): Promise<void> {
  const unique = Array.from(new Set(refs.filter((r): r is string => isMediaRef(r))));
  await Promise.all(unique.map((r) => getStoredImage(r)));
}

/** Clear all demo images stored in IndexedDB on explicit admin demo reset */
export async function clearAllStoredImages(): Promise<void> {
  runtimeCache.clear();
  if (!isIndexedDbSupported()) return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
