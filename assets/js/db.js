// Data layer. The source of truth is PHP file storage (api/store.php -> data/<store>.json.php), so the
// homepage's data is the same in every browser and other apps can read it. IndexedDB keeps a copy in this
// browser: it is used when file storage can't be reached (offline, no token yet), and changes made then are
// queued and sent the next time file storage answers.
export const DB_NAME = 'dailyhomepage';
export const DB_VERSION = 1;
export const STORES = ['settings', 'links', 'sites', 'notes', 'decks', 'cards', 'learning', 'habits', 'habitLogs'];
export const TOKEN_KEY = 'weng-data-token-v1'; // shared with the learning dashboard (same origin)
const PENDING_KEY = 'dailyhomepage-pending-v1';
const SEEN_KEY = 'dailyhomepage-file-storage-v1';
const PENDING_CAP = 5000;

export const keyField = (store) => (store === 'settings' ? 'key' : 'id');
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const byKey = (store) => (a, b) => {
  const x = a[keyField(store)], y = b[keyField(store)];
  return x < y ? -1 : x > y ? 1 : 0;
};

// ---- IndexedDB (browser copy) ----
let idbPromise = null;
function openIDB() {
  if (!idbPromise) {
    idbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const idb = req.result;
        for (const name of STORES) {
          if (!idb.objectStoreNames.contains(name)) idb.createObjectStore(name, { keyPath: keyField(name) });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return idbPromise;
}

async function run(store, mode, fn) {
  const idb = await openIDB();
  return new Promise((resolve, reject) => {
    const t = idb.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('transaction aborted'));
  });
}

const local = {
  getAll: (store) => run(store, 'readonly', (s) => s.getAll()),
  get: (store, id) => run(store, 'readonly', (s) => s.get(id)),
  put: (store, value) => run(store, 'readwrite', (s) => s.put(value)),
  delete: (store, id) => run(store, 'readwrite', (s) => s.delete(id)),
  async dump() {
    const out = {};
    for (const s of STORES) out[s] = await local.getAll(s);
    return out;
  },
  async replace(stores) {
    for (const s of STORES) {
      await run(s, 'readwrite', (os) => { os.clear(); for (const row of stores[s] || []) os.put(row); return null; });
    }
  },
};

// ---- File storage (api/store.php) ----
export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage blocked */ }
}
function lsGet(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
}
function lsSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked */ }
}
const params = () => new URLSearchParams(typeof location === 'undefined' ? '' : location.search);

function apiUrl() {
  const ns = params().get('ns');
  return 'api/store.php' + (ns ? '?ns=' + encodeURIComponent(ns) : '');
}

async function request(method, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['X-Weng-Token'] = token;
  let res, json = null;
  try {
    res = await fetch(apiUrl(), { method, headers, cache: 'no-store', body: body ? JSON.stringify(body) : undefined });
    json = await res.json();
  } catch (e) {
    const err = new Error('File storage is unreachable');
    err.reason = 'offline';
    throw err;
  }
  if (!res.ok || !json || !json.ok) {
    const err = new Error((json && json.error) || 'HTTP ' + res.status);
    err.reason = res.status === 401 || res.status === 403 ? (json && json.error) || 'token-required' : 'offline';
    throw err;
  }
  return json;
}

// mode: 'file' (reads and writes go to the files) or 'local' (IndexedDB only).
// reason: 'ok' | 'offline' | 'token-required' | 'token-rejected' | 'not-configured' | 'forced'
export const storage = { mode: 'local', reason: 'starting', pending: 0, listeners: new Set() };
function setState(mode, reason) {
  storage.mode = mode;
  storage.reason = reason;
  storage.pending = lsGet(PENDING_KEY, []).length;
  for (const fn of storage.listeners) { try { fn(storage); } catch { /* listener error */ } }
}
export function onStorageChange(fn) { storage.listeners.add(fn); return () => storage.listeners.delete(fn); }

let cache = null; // Map store -> Map key -> row, while in file mode
function toCache(stores) {
  const c = new Map();
  for (const s of STORES) c.set(s, new Map((stores[s] || []).map((row) => [String(row[keyField(s)]), row])));
  return c;
}
const hasRows = (stores) => STORES.some((s) => (stores[s] || []).length);

function queue(op) {
  if (!lsGet(SEEN_KEY, false)) return; // never used file storage in this browser: nothing to catch up later
  const list = lsGet(PENDING_KEY, []);
  list.push(op);
  lsSet(PENDING_KEY, list.slice(-PENDING_CAP));
}

async function connect() {
  cache = null;
  if (params().get('storage') === 'local') { setState('local', 'forced'); return; }
  try {
    let j = await request('GET');
    const mine = await local.dump();
    if (j.empty) {
      // First connection anywhere: this browser's data becomes the files' starting data.
      if (hasRows(mine)) await request('POST', { import: mine });
      lsSet(PENDING_KEY, []);
    } else if (!lsGet(SEEN_KEY, false) && hasRows(mine)) {
      // First connection from this browser: add what the files don't have yet; the files win on conflicts.
      const have = toCache(j.stores), ops = [];
      for (const s of STORES) for (const row of mine[s]) if (!have.get(s).has(String(row[keyField(s)]))) ops.push({ op: 'put', store: s, value: row });
      if (ops.length) await request('POST', { ops });
    } else {
      const pending = lsGet(PENDING_KEY, []);
      if (pending.length) await request('POST', { ops: pending });
      lsSet(PENDING_KEY, []);
    }
    j = await request('GET');
    cache = toCache(j.stores);
    lsSet(SEEN_KEY, true);
    setState('file', 'ok');
    local.replace(j.stores).catch(() => {});
  } catch (e) {
    setState('local', e.reason || 'offline');
  }
}

let ready = null;
export function openDB() {
  if (!ready) ready = openIDB().then(connect);
  return ready;
}
/** Try file storage again (after a token is saved, or when it was unreachable). */
export function reconnect() {
  ready = openIDB().then(connect);
  return ready;
}

async function write(op) {
  await openDB();
  if (storage.mode === 'file') {
    const rows = cache.get(op.store);
    if (op.op === 'put') rows.set(String(op.value[keyField(op.store)]), clone(op.value));
    else rows.delete(String(op.id));
    try {
      await request('POST', { ops: [op] });
    } catch (e) {
      cache = null;
      queue(op);
      setState('local', e.reason || 'offline');
    }
  } else {
    queue(op);
    setState(storage.mode, storage.reason);
  }
  try {
    if (op.op === 'put') await local.put(op.store, op.value); else await local.delete(op.store, op.id);
  } catch { /* the browser copy is best effort once the files hold the data */ }
}

export const db = {
  async getAll(store) {
    await openDB();
    if (storage.mode === 'file') return clone([...cache.get(store).values()].sort(byKey(store)));
    return local.getAll(store);
  },
  async get(store, id) {
    await openDB();
    if (storage.mode === 'file') return clone(cache.get(store).get(String(id)));
    return local.get(store, id);
  },
  put: async (store, value) => { await write({ op: 'put', store, value: clone(value) }); return value; },
  delete: (store, id) => write({ op: 'delete', store, id }),
  async getSetting(key, fallback) {
    const row = await db.get('settings', key);
    return row === undefined ? fallback : row.value;
  },
  setSetting: (key, value) => db.put('settings', { key, value }),
};
