// Daily Homepage bootstrap.
import { db, openDB } from './db.js';
import { greeting } from './lib/util.js';
import { normalizeLayout, defaultLayout, moveModule, toggleHidden, toggleWide, hiddenItems } from './lib/layout.js';
import { h, button } from './dom.js';
import { MODULES } from './modules/registry.js';
import { createShell } from './shell.js';
import { runSeeds } from './seed.js';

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

// Decision 4: last visit per tracked site from Chrome's local history (via PHP).
async function getChromeHistory(sites) {
  if (!sites.length) return { available: true, results: {} };
  try {
    const r = await api('api/history.php', { body: { targets: sites.map((s) => ({ id: s.id, url: s.url })) } });
    return { available: !!r.available, reason: r.reason || null, results: r.results || {} };
  } catch (e) {
    return { available: false, reason: 'history endpoint unreachable', results: {} };
  }
}

async function main() {
  renderHeader();
  await openDB();
  await runSeeds(db);
  const shell = createShell({
    grid: document.getElementById('grid'),
    modules: MODULES,
    makeCtx: (mod, extra) => ({ db, config, api, getChromeHistory, notify: (id) => shell.refresh(id), ...extra }),
  });
  let layout = normalizeLayout(await db.getSetting('layout', null), MODULES);
  let customizing = false;
  const bar = document.getElementById('customize-bar');
  const toggleBtn = document.getElementById('customize-toggle');
  const titleOf = (id) => (MODULES.find((m) => m.id === id) || {}).title || id;

  async function update(next) {
    layout = next;
    await db.setSetting('layout', layout);
    draw();
  }

  function controls(item) {
    return h('div', { class: 'customize-tools' },
      button('↑', () => update(moveModule(layout, item.id, -1)), 'btn small'),
      button('↓', () => update(moveModule(layout, item.id, 1)), 'btn small'),
      button(item.wide ? 'Normal' : 'Wide', () => update(toggleWide(layout, item.id)), 'btn small'),
      h('button', { type: 'button', class: 'btn small danger', 'data-action': 'hide', onclick: () => update(toggleHidden(layout, item.id)) }, 'Hide'));
  }

  function drawBar() {
    bar.hidden = !customizing;
    toggleBtn.textContent = customizing ? 'Done' : 'Customize';
    toggleBtn.classList.toggle('primary', customizing);
    if (!customizing) return;
    const hidden = hiddenItems(layout);
    bar.replaceChildren(...[
      h('span', { class: 'muted' }, 'Reorder, resize, or hide modules. '),
      hidden.length ? h('span', { class: 'row' }, 'Hidden:', hidden.map((x) =>
        h('button', { type: 'button', class: 'btn small', 'data-show': x.id, onclick: () => update(toggleHidden(layout, x.id)) }, '+ ' + titleOf(x.id)))) : null,
      h('button', { type: 'button', class: 'btn small', id: 'reset-layout', onclick: () => update(defaultLayout(MODULES)) }, 'Reset layout'),
    ].filter(Boolean));
  }

  function draw() {
    drawBar();
    shell.render(layout, { customizing, onCustomize: controls });
    if (!hiddenItems(layout).length || layout.some((x) => !x.hidden)) return;
    // Guardrail: everything hidden.
    document.getElementById('grid').append(h('div', { class: 'state-empty' }, 'All modules are hidden. ', button('Reset layout', () => update(defaultLayout(MODULES)))));
  }

  toggleBtn.addEventListener('click', () => { customizing = !customizing; draw(); });
  draw();
  window.dh.shell = shell;
  window.dh.getLayout = () => layout;
  window.dh.ready = true;
}

main().catch((err) => {
  document.getElementById('grid').innerHTML = '<p class="state-error">Could not open local storage: ' + String(err && err.message) + '</p>';
  window.dh.ready = true;
  throw err;
});
