// IndexedDB data layer (decision 1: local-first in the browser).
export const DB_NAME = 'dailyhomepage';
export const DB_VERSION = 1;
export const STORES = ['settings', 'links', 'sites', 'notes', 'decks', 'cards', 'learning', 'habits', 'habitLogs'];

let dbPromise = null;

export function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const idb = req.result;
        for (const name of STORES) {
          if (!idb.objectStoreNames.contains(name)) {
            idb.createObjectStore(name, { keyPath: name === 'settings' ? 'key' : 'id' });
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(store, mode, fn) {
  const idb = await openDB();
  return new Promise((resolve, reject) => {
    const t = idb.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('transaction aborted'));
  });
}

export const db = {
  getAll: (store) => run(store, 'readonly', (s) => s.getAll()),
  get: (store, id) => run(store, 'readonly', (s) => s.get(id)),
  put: async (store, value) => { await run(store, 'readwrite', (s) => s.put(value)); return value; },
  delete: (store, id) => run(store, 'readwrite', (s) => s.delete(id)),
  async getSetting(key, fallback) {
    const row = await db.get('settings', key);
    return row === undefined ? fallback : row.value;
  },
  setSetting: (key, value) => db.put('settings', { key, value }),
};
