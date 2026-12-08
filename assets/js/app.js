// Daily Homepage bootstrap.
import { db, openDB } from './db.js';
import { greeting } from './lib/util.js';

const config = window.DH_CONFIG || {};
window.dh = { ready: false, db, config };

function renderHeader() {
  const now = new Date();
  document.getElementById('greeting-text').textContent = greeting(now.getHours());
  // Fixed single-user session: Weng is always logged in (no logout in MVP).
  document.getElementById('user-name').textContent = config.user || 'Weng';
  document.getElementById('today-date').textContent = now.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

async function main() {
  renderHeader();
  await openDB();
  window.dh.ready = true;
}

main().catch((err) => {
  document.getElementById('grid').innerHTML = '<p class="state-error">Could not open local storage: ' + String(err && err.message) + '</p>';
  window.dh.ready = true;
  throw err;
});
