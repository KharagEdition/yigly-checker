// A tiny key-value store in the extension origin's IndexedDB, for the service worker only.
// Why not storage.local: content scripts can read storage.local, and they run in every web page's
// renderer. IndexedDB of the extension origin is reachable only from extension pages and the
// worker (security review M1). The access token stays in storage.session (trusted contexts only).

const DB = "yigly";
const STORE = "vault";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const vault = {
  get: (key: string): Promise<unknown> => run("readonly", (s) => s.get(key)),
  async set(entries: Record<string, unknown>): Promise<void> {
    await run("readwrite", (s) => {
      for (const [k, v] of Object.entries(entries)) s.put(v, k);
    });
  },
  async remove(keys: string[]): Promise<void> {
    await run("readwrite", (s) => {
      for (const k of keys) s.delete(k);
    });
  },
};
