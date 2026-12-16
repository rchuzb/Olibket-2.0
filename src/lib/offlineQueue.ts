/**
 * Durable IndexedDB queue for Offline Driver Mode.
 * Stores unsynchronized stop actions locally with idempotency keys until server confirms persistence.
 * Never claims an unsynchronized action is stored on the server.
 */

export interface OfflineDriverAction {
  idempotencyKey: string;
  action: 'collect' | 'no-waste' | 'qr-scan';
  routeId: string;
  routeCode: string;
  stopId: string;
  stopLabel: string;
  createdAt: string;
  payload: Record<string, unknown>;
}

const DB_NAME = 'olibket-driver-offline-v1';
const STORE_NAME = 'pendingActions';

let memoryFallback: OfflineDriverAction[] = [];

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'idempotencyKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function createIdempotencyKey(action: string, stopId: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `ok-${action}-${stopId.slice(-8)}-${Date.now()}-${rand}`;
}

export async function listOfflineActions(): Promise<OfflineDriverAction[]> {
  const db = await openDb();
  if (!db) return [...memoryFallback];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as OfflineDriverAction[]) : [];
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(list);
      };
      req.onerror = () => resolve([...memoryFallback]);
    } catch {
      resolve([...memoryFallback]);
    }
  });
}

export async function enqueueOfflineAction(item: OfflineDriverAction): Promise<OfflineDriverAction[]> {
  const db = await openDb();
  if (!db) {
    memoryFallback = [...memoryFallback.filter((x) => x.idempotencyKey !== item.idempotencyKey), item];
    return [...memoryFallback];
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  return listOfflineActions();
}

export async function removeOfflineActions(keys: string[]): Promise<OfflineDriverAction[]> {
  const keySet = new Set(keys);
  const db = await openDb();
  if (!db) {
    memoryFallback = memoryFallback.filter((x) => !keySet.has(x.idempotencyKey));
    return [...memoryFallback];
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const k of keys) {
        store.delete(k);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  return listOfflineActions();
}

export async function clearOfflineQueue(): Promise<void> {
  memoryFallback = [];
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
