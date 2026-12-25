// Prototype stage: a floating button at the bottom left that explains why data lives in the browser
// (IndexedDB + localStorage) and syncs all of it to a server file (api/prototype-sync.php ->
// data/prototype-sync.json.php) so one user can carry it to other browsers/devices for now.
import { DB_NAME, STORES, TOKEN_KEY, keyField, storage } from './db.js';
import { h, icon, openPopover } from './dom.js';

const PENDING_KEY = 'dailyhomepage-pending-v1';

const params = () => new URLSearchParams(location.search);
function syncUrl(extra = '') {
  const ns = params().get('ns');
  const q = [ns ? 'ns=' + encodeURIComponent(ns) : '', extra].filter(Boolean).join('&');
  return 'api/prototype-sync.php' + (q ? '?' + q : '');
}
function storeUrl() {
  const ns = params().get('ns');
  return 'api/store.php' + (ns ? '?ns=' + encodeURIComponent(ns) : '');
}
function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try { const t = localStorage.getItem(TOKEN_KEY); if (t) headers['X-Weng-Token'] = t; } catch { /* blocked */ }
  return headers;
}

// ---- Raw IndexedDB (every object store, not the file-storage cache) ----
function openRaw() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(idb, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = idb.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('transaction aborted'));
  });
}

export async function dumpBrowserData() {
  const idb = await openRaw();
  const indexedDBData = {};
  try {
    for (const name of [...idb.objectStoreNames]) indexedDBData[name] = await tx(idb, name, 'readonly', (s) => s.getAll());
  } finally {
    idb.close();
  }
  const localStorageData = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    localStorageData[k] = localStorage.getItem(k);
  }
  return { indexedDB: indexedDBData, localStorage: localStorageData };
}

// Replaces every object store present in both the snapshot and this browser, and clears stores the
// snapshot doesn't have. Then replaces all localStorage keys.
export async function restoreBrowserData(payload) {
  const stores = payload.indexedDB || {};
  const idb = await openRaw();
  try {
    for (const name of [...idb.objectStoreNames]) {
      const rows = Array.isArray(stores[name]) ? stores[name] : [];
      await tx(idb, name, 'readwrite', (s) => { s.clear(); for (const row of rows) s.put(row); return null; });
    }
  } finally {
    idb.close();
  }
  const ls = payload.localStorage || {};
  localStorage.clear();
  for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, String(v));
  // Changes queued while file storage was unreachable belong to the old state; don't replay them.
  localStorage.removeItem(PENDING_KEY);
}

// While file storage is reachable it is the source of truth and startup copies it over IndexedDB,
// so the loaded snapshot is also written to the files (rows missing from the snapshot are deleted).
async function pushToFileStorage(stores) {
  if (storage.mode !== 'file') return;
  const headers = authHeaders();
  const res = await fetch(storeUrl(), { headers, cache: 'no-store' });
  const j = await res.json();
  if (!res.ok || !j.ok) throw new Error((j && j.error) || 'HTTP ' + res.status);
  const ops = [];
  for (const s of STORES) {
    const field = keyField(s);
    const want = Array.isArray(stores[s]) ? stores[s].filter((r) => r && r[field] !== undefined) : [];
    const wantKeys = new Set(want.map((r) => String(r[field])));
    for (const row of (j.stores && j.stores[s]) || []) {
      if (!wantKeys.has(String(row[field]))) ops.push({ op: 'delete', store: s, id: row[field] });
    }
    for (const row of want) ops.push({ op: 'put', store: s, value: row });
  }
  if (!ops.length) return;
  const post = await fetch(storeUrl(), { method: 'POST', headers, cache: 'no-store', body: JSON.stringify({ ops }) });
  const pj = await post.json();
  if (!post.ok || !pj.ok) throw new Error((pj && pj.error) || 'HTTP ' + post.status);
}

function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function mountPrototypeSync() {
  const btn = h('button', {
    type: 'button', class: 'btn prototype-toggle', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
    'aria-label': 'Prototype: sync browser data to files', title: 'Prototype',
  }, icon('flask'));
  document.body.append(btn);

  const status = h('p', { class: 'prototype-status', role: 'status' }, 'Checking for a saved sync…');
  const message = h('p', { class: 'prototype-message', role: 'status', hidden: true });
  const saveBtn = h('button', { type: 'button', class: 'btn small primary' }, 'Save to files');
  const loadBtn = h('button', { type: 'button', class: 'btn small', disabled: true }, 'Load from files');
  const panel = h('div', { class: 'prototype-panel' },
    h('p', { class: 'prototype-heading' }, icon('flask'), 'Prototype stage'),
    h('p', { class: 'prototype-text' }, 'This app is still a prototype: there is no database or AI API yet. For now it saves your data in this browser (IndexedDB and localStorage).'),
    h('p', { class: 'prototype-text' }, 'Use the buttons below to sync all of that browser data to files on the server. Those files act as a temporary database you can reach from any device, for a single user.'),
    status,
    h('div', { class: 'prototype-actions' }, saveBtn, loadBtn),
    message);

  const say = (text, bad = false) => {
    message.hidden = !text;
    message.textContent = text || '';
    message.classList.toggle('is-error', bad);
  };
  const showSaved = (meta) => {
    status.textContent = meta && meta.exists ? 'Last synced: ' + when(meta.savedAt) : 'Not synced yet';
    loadBtn.disabled = !(meta && meta.exists);
  };

  async function refreshMeta() {
    try {
      const res = await fetch(syncUrl('meta=1'), { headers: authHeaders(), cache: 'no-store' });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error((j && j.error) || 'HTTP ' + res.status);
      showSaved(j);
    } catch {
      status.textContent = 'Could not check the sync files.';
      loadBtn.disabled = true;
    }
  }

  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    say('Saving…');
    try {
      const payload = await dumpBrowserData();
      const res = await fetch(syncUrl(), { method: 'POST', headers: authHeaders(), cache: 'no-store', body: JSON.stringify(payload) });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error((j && j.error) || 'HTTP ' + res.status);
      showSaved({ exists: true, savedAt: j.savedAt });
      const stores = Object.keys(payload.indexedDB).length;
      say('Saved IndexedDB (' + stores + ' stores) and localStorage (' + Object.keys(payload.localStorage).length + ' keys) to files.');
    } catch (e) {
      say('Could not save to files: ' + (e && e.message ? e.message : e), true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  loadBtn.addEventListener('click', async () => {
    if (!window.confirm('Replace this browser\'s data with the last saved files? The page will reload.')) return;
    loadBtn.disabled = true;
    say('Loading…');
    try {
      const res = await fetch(syncUrl(), { headers: authHeaders(), cache: 'no-store' });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error((j && j.error) || 'HTTP ' + res.status);
      if (!j.exists || !j.payload) { showSaved(j); say('Not synced yet.', true); return; }
      await restoreBrowserData(j.payload);
      await pushToFileStorage(j.payload.indexedDB || {});
      location.reload();
    } catch (e) {
      say('Could not load from files: ' + (e && e.message ? e.message : e), true);
      loadBtn.disabled = false;
    }
  });

  btn.addEventListener('click', () => {
    if (btn.getAttribute('aria-expanded') === 'true') return; // the open popover closes itself on this click
    say('');
    openPopover(btn, panel, { label: 'Prototype', className: 'prototype-popover' });
    refreshMeta();
  });
}
