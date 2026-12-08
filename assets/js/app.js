// Daily Homepage bootstrap.
import { db, openDB } from './db.js';
import { greeting } from './lib/util.js';
import { normalizeLayout } from './lib/layout.js';
import { MODULES } from './modules/registry.js';
import { createShell } from './shell.js';

const config = window.DH_CONFIG || {};
window.dh = { ready: false, db, config, modules: MODULES };

function renderHeader() {
  const now = new Date();
  document.getElementById('greeting-text').textContent = greeting(now.getHours());
  // Fixed single-user session: Weng is always logged in (no logout in MVP).
  document.getElementById('user-name').textContent = config.user || 'Weng';
  document.getElementById('today-date').textContent = now.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.body ? 'POST' : 'GET',
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) throw new Error(`${path} returned HTTP ${res.status}`);
  return res.json();
}

async function main() {
  renderHeader();
  await openDB();
  const shell = createShell({
    grid: document.getElementById('grid'),
    modules: MODULES,
    makeCtx: (mod, extra) => ({ db, config, api, notify: (id) => shell.refresh(id), ...extra }),
  });
  let layout = normalizeLayout(await db.getSetting('layout', null), MODULES);
  shell.render(layout);
  window.dh.shell = shell;
  window.dh.ready = true;
}

main().catch((err) => {
  document.getElementById('grid').innerHTML = '<p class="state-error">Could not open local storage: ' + String(err && err.message) + '</p>';
  window.dh.ready = true;
  throw err;
});
