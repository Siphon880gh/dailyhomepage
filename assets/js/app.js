// Daily Homepage bootstrap.
import { db, openDB } from './db.js';
import { mountStorageStatus } from './storageStatus.js';
import { mountPrototypeSync } from './prototype.js';
import { greeting } from './lib/util.js';
import { normalizeLayout, defaultLayout, reorderVisible, toggleHidden, toggleWide, toggleExpanded, hiddenItems } from './lib/layout.js';
import { enableDragSort, flipCards } from './dragsort.js';
import { h, button, iconButton, icon, segmented, openPopover } from './dom.js';
import { MODULES } from './modules/registry.js';
import { createShell, applyFeatured } from './shell.js';
import { enableMasonry } from './masonry.js';
import { runSeeds } from './seed.js';
import { startAutoRefresh } from './lib/autoRefresh.js';
import { createConnections } from './connections.js';
import { normalizeConnections, normalizeLegend, normalizeSoloGroups, normalizeChainOrder } from './lib/connections.js';

const config = window.DH_CONFIG || {};
window.dh = { ready: false, db, config, modules: MODULES };

function renderHeader() {
  const now = new Date();
  const hour = now.getHours();
  document.getElementById('greeting-text').textContent = greeting(hour);
  // Fixed single-user session: Weng is always logged in (no logout in MVP).
  document.getElementById('user-name').textContent = config.user || 'Weng';
  document.getElementById('today-date').textContent = now.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  });
  const daytime = hour >= 6 && hour < 18;
  const glyph = document.getElementById('day-glyph');
  glyph.dataset.time = daytime ? 'day' : 'night';
  glyph.replaceChildren(icon(daytime ? 'sun' : 'moon'));
}

// Theme switcher: System / Light / Dark. Saved in localStorage (applied before paint in index.php).
const THEMES = [
  { id: 'system', label: 'Match system', icon: 'monitor' },
  { id: 'light', label: 'Light', icon: 'sun' },
  { id: 'dark', label: 'Dark', icon: 'moon' },
];
function readTheme() {
  try { const t = localStorage.getItem('dh.theme'); return t === 'light' || t === 'dark' ? t : 'system'; } catch (e) { return 'system'; }
}
function applyTheme(t) {
  const root = document.documentElement;
  if (t === 'system') delete root.dataset.theme; else root.dataset.theme = t;
  try { if (t === 'system') localStorage.removeItem('dh.theme'); else localStorage.setItem('dh.theme', t); } catch (e) { /* storage blocked: applies for this visit only */ }
}
function renderThemeSwitch() {
  // Progressive disclosure: one button showing the current theme; the three choices open in a popover.
  const wrap = document.getElementById('theme-switch');
  wrap.removeAttribute('role');
  wrap.removeAttribute('aria-label');
  let current = readTheme();
  const trigger = h('button', {
    type: 'button', class: 'theme-trigger', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
  });
  function sync() {
    const t = THEMES.find((x) => x.id === current);
    trigger.replaceChildren(icon(t.icon));
    trigger.setAttribute('aria-label', 'Color theme: ' + t.label);
    trigger.title = 'Color theme: ' + t.label;
    wrap.dataset.value = current;
  }
  trigger.addEventListener('click', () => {
    if (trigger.getAttribute('aria-expanded') === 'true') return; // the open popover closes itself on this click
    const group = h('div', { class: 'theme-choices', role: 'radiogroup', 'aria-label': 'Color theme' },
      THEMES.map((t) => h('button', {
        type: 'button', role: 'radio', class: 'theme-choice', dataset: { theme: t.id },
        'aria-checked': String(t.id === current), tabindex: t.id === current ? '0' : '-1',
      }, icon(t.icon), h('span', {}, t.label))));
    const choices = [...group.querySelectorAll('.theme-choice')];
    const close = openPopover(trigger, group, { label: 'Color theme', className: 'theme-popover' });
    const pick = (id, refocus) => {
      current = id;
      applyTheme(id);
      sync();
      choices.forEach((b) => { const on = b.dataset.theme === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
      close(refocus);
    };
    choices.forEach((b, i) => {
      b.addEventListener('click', () => pick(b.dataset.theme, true));
      b.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = choices[(i + step + choices.length) % choices.length];
        choices.forEach((c) => { c.tabIndex = c === next ? 0 : -1; });
        next.focus();
      });
    });
    (choices.find((b) => b.dataset.theme === current) || choices[0]).focus();
  });
  wrap.replaceChildren(trigger);
  applyTheme(current);
  sync();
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
  const targets = sites.filter((s) => s.url && /^https?:\/\//i.test(s.url));
  if (!targets.length) return { available: true, results: {} };
  try {
    const r = await api('api/history.php', { body: { targets: targets.map((s) => ({ id: s.id, url: s.url })) } });
    return { available: !!r.available, reason: r.reason || null, results: r.results || {} };
  } catch (e) {
    return { available: false, reason: 'history endpoint unreachable', results: {} };
  }
}

// Bottom shortcut sheet, same idea as the sp apps: hold Ctrl, Alt, or ⌘ to show it.
// Shift alone waits a moment so a capital letter doesn't flash the sheet.
function mountShortcutSheet() {
  const command = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';
  const sections = [
    { title: null, rows: [
      { keys: ['←', '→'], label: 'Cycle card groups into focus' },
      { keys: ['Esc'], label: 'Show all lines' },
      { keys: ['/'], label: 'Focus the search box' },
      { keys: [command, 'Enter'], join: '+', label: 'Add the note in the note box' },
    ] },
    { title: 'Flashcards', rows: [
      { keys: ['R'], label: 'Start a flashcard review' },
      { keys: ['Space'], label: 'Show the flashcard answer' },
      { keys: ['←', '→'], label: 'Previous or next flashcard side, while reviewing a tile' },
      { keys: ['Shift', '←', 'Shift', '→'], joins: ['+', '', '+'], label: 'Move the rating highlight on a tile’s Rate page' },
      { keys: ['Enter'], label: 'Confirm the highlighted rating' },
      { keys: ['1', '2', '3', '4'], label: 'Grade Again, Hard, Good, Easy' },
      { keys: ['Esc'], label: 'End the flashcard review' },
    ] },
  ];
  const renderRow = (row) => h('li', {},
    h('span', { class: 'shortcuts-keys' }, row.keys.flatMap((k, i) => {
      const bits = [];
      const sep = row.joins ? row.joins[i - 1] : (i && row.join);
      if (sep) bits.push(h('span', { class: 'shortcuts-or' }, sep === true ? row.join : sep));
      bits.push(h('kbd', {}, k));
      return bits;
    })),
    row.labels
      ? h('span', { class: 'shortcuts-label shortcuts-label-multi' }, row.labels.map((t) => h('span', {}, t)))
      : h('span', { class: 'shortcuts-label' }, row.label));
  const sheet = h('div', { class: 'shortcuts-lower-third', hidden: true, 'aria-hidden': 'true' },
    h('div', { class: 'shortcuts-panel', role: 'region', 'aria-label': 'Keyboard shortcuts' },
      ...sections.map((sec) => h('div', { class: 'shortcuts-section' + (sec.title ? ' shortcuts-section-module' : '') },
        sec.title ? h('h2', { class: 'shortcuts-section-title' }, sec.title) : null,
        h('ul', { class: 'shortcuts-list' }, sec.rows.map(renderRow))))));
  document.body.append(sheet);

  const HOLD_MS = 400;
  let holdTimer = 0;
  let shiftLatched = false;
  const typingTarget = (el) => !!(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
  const setVisible = (on) => {
    sheet.hidden = !on;
    sheet.classList.toggle('is-visible', on);
    sheet.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (on) {
      const room = Math.max(0, window.innerHeight - 78);
      document.documentElement.style.setProperty('--shortcut-sheet-space', Math.min(sheet.offsetHeight, room) + 'px');
    }
  };
  const clearHold = () => { if (!holdTimer) return; clearTimeout(holdTimer); holdTimer = 0; };
  const hide = () => { clearHold(); shiftLatched = false; setVisible(false); };
  const sync = (e) => {
    if (typingTarget(e.target) || typingTarget(document.activeElement)) { hide(); return; }
    if (e.ctrlKey || e.altKey || e.metaKey) { clearHold(); setVisible(true); return; }
    if (e.shiftKey) {
      if (shiftLatched) { setVisible(true); return; }
      if (!holdTimer) {
        holdTimer = window.setTimeout(() => {
          holdTimer = 0;
          shiftLatched = true;
          if (!typingTarget(document.activeElement)) setVisible(true);
        }, HOLD_MS);
      }
      return;
    }
    hide();
  };
  window.addEventListener('keydown', sync);
  window.addEventListener('keyup', sync);
  window.addEventListener('blur', hide);
  document.addEventListener('focusin', () => { if (typingTarget(document.activeElement)) hide(); });
}

async function main() {
  renderHeader();
  renderThemeSwitch();
  mountShortcutSheet();
  mountStorageStatus(document.querySelector('.topbar-actions'));
  mountPrototypeSync();
  await openDB();
  await runSeeds(db);

  // Decks live inside the Flashcards card (deck menu: Review / Quiz me / Manage cards), not as grid cards.
  const allModules = [...MODULES];
  window.dh.modules = allModules;

  const grid = document.getElementById('grid');
  const shell = createShell({
    grid,
    modules: allModules,
    makeCtx: (mod, extra) => ({ db, config, api, getChromeHistory, notify: (id) => shell.refresh(id), ...extra }),
  });
  const calendar = allModules.find((mod) => mod.id === 'calendar');
  if (calendar) startAutoRefresh({
    intervalMs: calendar.autoRefreshMs,
    canRefresh: () => {
      const card = shell.cards.get('calendar');
      if (!card?.isConnected || card._rendering) return false;
      if (card.querySelector('[data-calendar="not-configured"], .cal-none-enabled, .calendar-manage:not([hidden])')) return false;
      return !card.querySelector('input:focus, textarea:focus, select:focus, [contenteditable="true"]:focus');
    },
    refresh: () => {
      calendar.beforeAutoRefresh();
      return shell.refresh('calendar');
    },
  });
  let layout = normalizeLayout(await db.getSetting('layout', null), allModules);
  let customizing = false;
  let mode = (await db.getSetting('layout.mode', 'mosaic')) === 'even' ? 'even' : 'mosaic';
  let featured = Math.max(0, Math.min(3, Number(await db.getSetting('layout.featured', 0)) || 0));
  // Connection lines between cards: unordered pairs of module ids, saved as settings key layout.connections.
  // Legend names for line colors: { colorId: name }, settings key layout.lineLegend.
  let lineLegend = normalizeLegend(await db.getSetting('layout.lineLegend', {}));
  let connections = normalizeConnections(await db.getSetting('layout.connections', []), allModules.map((m) => m.id));
  // Solo groups: standalone cards made their own group, [{ id, color? }], settings key layout.soloGroups.
  const moduleIds = allModules.map((m) => m.id);
  let soloGroups = normalizeSoloGroups(await db.getSetting('layout.soloGroups', []), moduleIds, connections);
  // Custom cycling order for the legend's chains: chain keys, settings key layout.chainOrder.
  let chainOrder = normalizeChainOrder(await db.getSetting('layout.chainOrder', []));
  const conn = createConnections({
    grid,
    getConnections: () => connections,
    setConnections: (next) => {
      connections = normalizeConnections(next);
      db.setSetting('layout.connections', connections);
      // A solo-group card that gets connected joins that chain, so drop its solo entry.
      const kept = normalizeSoloGroups(soloGroups, moduleIds, connections);
      if (kept.length !== soloGroups.length) { soloGroups = kept; db.setSetting('layout.soloGroups', soloGroups); }
      conn.update();
    },
    getSoloGroups: () => soloGroups,
    setSoloGroups: (next) => { soloGroups = normalizeSoloGroups(next, moduleIds, connections); db.setSetting('layout.soloGroups', soloGroups); conn.update(); },
    isCustomizing: () => customizing,
    titleOf: (id) => (allModules.find((m) => m.id === id) || {}).title || id,
    getChainOrder: () => chainOrder,
    setChainOrder: (next) => { chainOrder = normalizeChainOrder(next); db.setSetting('layout.chainOrder', chainOrder); },
    getLegend: () => lineLegend,
    setLegend: (next) => { lineLegend = normalizeLegend(next); db.setSetting('layout.lineLegend', lineLegend); },
  });
  const bar = document.getElementById('customize-bar');
  const toggleBtn = document.getElementById('customize-toggle');
  const titleOf = (id) => (allModules.find((m) => m.id === id) || {}).title || id;

  async function update(next, focusSel) {
    layout = next;
    await db.setSetting('layout', layout);
    draw();
    // Keep keyboard focus on the control that was used, now in its re-rendered card.
    if (focusSel) { const el = document.querySelector(focusSel); if (el && !el.disabled) el.focus(); }
  }

  // Customize controls: a drag handle (also arrow-key reorder) plus resize and hide.
  function controls(item) {
    const sel = (a) => `[data-module="${item.id}"] [data-action="${a}"]`;
    const name = titleOf(item.id);
    return [
      h('button', { type: 'button', class: 'btn icon-btn small drag-handle', 'data-action': 'drag', 'aria-label': `Reorder ${name}: drag, or use the arrow keys`, title: 'Drag to reorder' }, icon('grip')),
      h('div', { class: 'customize-tools' },
        iconButton(item.wide ? 'narrow' : 'widen', item.wide ? `Make ${name} normal width` : `Make ${name} wide`, () => update(toggleWide(layout, item.id), sel('wide')), 'small', { 'data-action': 'wide' }),
        iconButton('eyeOff', `Hide ${name}`, () => update(toggleHidden(layout, item.id)), 'small danger', { 'data-action': 'hide' })),
    ];
  }

  // Mosaic (cards keep their own height) or even rows; and how many leading cards are featured.
  const mason = enableMasonry(grid);
  const settle = () => { applyFeatured(grid, featured); mason.relayout(); };
  grid.classList.toggle('is-mosaic', mode === 'mosaic');
  function setLayoutMode(next) {
    mode = next;
    db.setSetting('layout.mode', mode);
    flipCards(grid, () => { grid.classList.toggle('is-mosaic', mode === 'mosaic'); settle(); });
  }
  function setFeatured(n) {
    featured = n;
    db.setSetting('layout.featured', featured);
    flipCards(grid, settle);
  }

  // Drag and drop: the DOM is already in its new order on drop, so save without re-rendering.
  enableDragSort(grid, {
    isActive: () => customizing,
    labelOf: titleOf,
    onReorder: settle,
    onCommit: (ids) => { layout = reorderVisible(layout, ids); db.setSetting('layout', layout); },
  });

  async function resetLayout() {
    recentlyExpanded.length = 0;
    connections = [];
    db.setSetting('layout.connections', connections);
    lineLegend = {};
    db.setSetting('layout.lineLegend', lineLegend);
    soloGroups = [];
    db.setSetting('layout.soloGroups', soloGroups);
    chainOrder = [];
    db.setSetting('layout.chainOrder', chainOrder);
    featured = 0;
    db.setSetting('layout.featured', 0);
    if (mode !== 'mosaic') setLayoutMode('mosaic');
    await update(defaultLayout(allModules));
  }

  function drawBar() {
    bar.hidden = !customizing;
    toggleBtn.replaceChildren(icon(customizing ? 'check' : 'layout'), h('span', {}, customizing ? 'Done' : 'Customize'));
    // Customize is occasional: a quiet ghost button until the mode is on.
    toggleBtn.classList.toggle('primary', customizing);
    toggleBtn.classList.toggle('link', !customizing);
    toggleBtn.setAttribute('aria-pressed', String(customizing));
    document.body.classList.toggle('is-customizing', customizing);
    if (!customizing) return;
    const hidden = hiddenItems(layout);
    bar.replaceChildren(...[
      h('p', { class: 'customize-hint' }, 'Drag cards by their header to reorder. Changes save as you go.'),
      h('div', { class: 'customize-options' },
        segmented('Layout', [{ value: 'mosaic', label: 'Mosaic', title: 'Cards keep their own height' }, { value: 'even', label: 'Even rows', title: 'Cards in a row share one height' }], mode, setLayoutMode,
          'Mosaic keeps each card at its own height. Even rows makes the cards in a row share one height.'),
        segmented('Feature', [{ value: 0, label: 'None' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3' }].map((o) => ({ ...o, title: o.value ? `Make the first ${o.value === 1 ? 'card' : o.value + ' cards'} larger` : 'No featured cards' })),
          featured, (v) => setFeatured(Number(v)),
          'Makes the first cards after Search larger: double width and a bigger title. Choose 1, 2, or 3, or None. Drag a card into those front slots to feature it.')),
      hidden.length ? h('div', { class: 'customize-hidden' }, h('span', { class: 'customize-label' }, 'Hidden:'), hidden.map((x) =>
        h('button', { type: 'button', class: 'chip chip-add', 'data-show': x.id, onclick: () => update(toggleHidden(layout, x.id)) }, icon('eye'), h('span', {}, 'Show ' + titleOf(x.id))))) : null,
      h('button', { type: 'button', class: 'btn small link', id: 'reset-layout', onclick: resetLayout }, icon('reset'), h('span', {}, 'Reset layout')),
    ].filter(Boolean));
  }

  let firstDraw = true;
  function draw() {
    // Only the first render plays the entrance; later redraws (customize, reorder) appear at once.
    if (!firstDraw) grid.classList.remove('is-entering');
    firstDraw = false;
    drawBar();
    shell.render(layout, { customizing, onCustomize: controls, featured, onToggleExpand: toggleCardExpand });
    conn.update();
    if (!hiddenItems(layout).length || layout.some((x) => !x.hidden)) return;
    // Guardrail: everything hidden.
    grid.append(h('div', { class: 'state-empty all-hidden' },
      h('div', { class: 'state-empty-body' }, h('p', {}, 'Every module is hidden.'),
        h('div', { class: 'row' }, button('Reset layout', () => update(defaultLayout(allModules)), 'btn primary', 'reset')))));
  }

  // Modules the user expanded this visit, most recent last. Escape collapses the most recent one.
  // Only user expansions count: modules that were already expanded on load stay as they are.
  const recentlyExpanded = [];
  const forgetExpanded = (id) => { const i = recentlyExpanded.lastIndexOf(id); if (i >= 0) recentlyExpanded.splice(i, 1); };

  async function toggleCardExpand(id, { byEscape = false } = {}) {
    const wasExpanded = !!layout.find((x) => x.id === id)?.expanded;
    layout = toggleExpanded(layout, id);
    await db.setSetting('layout', layout);
    const item = layout.find((x) => x.id === id);
    const expanded = !!(item && item.expanded);
    flipCards(grid, () => { shell.setExpanded(id, expanded); settle(); });
    forgetExpanded(id);
    if (expanded && !wasExpanded) {
      recentlyExpanded.push(id);
      showEscFlag(id);
    } else {
      removeEscFlag(id);
      // After Escape restores a module, keep keyboard focus on its expand button.
      if (byEscape) shell.cards.get(id)?.querySelector(':scope > .card-head > .expand-toggle')?.focus({ preventScroll: true });
    }
  }

  // Brief "Esc" keycap below the collapse icon, hinting that Escape restores the module.
  const ESC_FLAG_MS = 2200;
  function removeEscFlag(id) {
    shell.cards.get(id)?.querySelector(':scope > .esc-restore-flag')?.remove();
  }
  function showEscFlag(id) {
    const card = shell.cards.get(id);
    const btn = card?.querySelector(':scope > .card-head > .expand-toggle');
    removeEscFlag(id);
    if (!btn) return;
    const flag = h('span', { class: 'esc-restore-flag', 'aria-hidden': 'true' }, h('kbd', {}, 'Esc'));
    card.append(flag);
    const place = () => {
      if (!flag.isConnected || !btn.isConnected) return;
      const cr = card.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      // Centered under the collapse icon, kept inside the card's right edge.
      const half = flag.offsetWidth / 2;
      const center = br.left - cr.left + br.width / 2;
      flag.style.left = Math.min(Math.max(center, half + 6), cr.width - half - 6) + 'px';
      // Tuck it up against the icon: start inside the button's bottom padding so the flag stays in the
      // header's gap and doesn't drop onto the card's content.
      flag.style.top = (br.bottom - cr.top - 12) + 'px';
    };
    place();
    // The card may still be resizing to the full row; follow the icon while the flag is shown.
    const ro = new ResizeObserver(place);
    ro.observe(card);
    ro.observe(btn);
    const done = () => { ro.disconnect(); flag.remove(); };
    flag.addEventListener('animationend', done);
    setTimeout(done, ESC_FLAG_MS + 800);
  }

  // Escape belongs to whatever is open or focused first: popovers, menus, dialogs, text fields,
  // a flashcard review, an open calendar day, a selected or soloed connection line, a drag.
  const escapeTakenElsewhere = (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return true;
    const t = e.target instanceof Element ? e.target : document.activeElement;
    const typing = (el) => !!(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
    if (typing(t) || typing(document.activeElement)) return true;
    return !!document.querySelector([
      'dialog[open]', '.popover', '.popover-menu', '.review-display-menu:not([hidden])',
      '.card.is-flash-review', '.end-session', '.cal-day-panel',
      '.conn.is-selected', '.conn-delete', '.card.is-chain-faded', '.is-dragging', '.is-connecting',
    ].join(', '));
  };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !recentlyExpanded.length || escapeTakenElsewhere(e)) return;
    // Drop entries that were collapsed, hidden or removed since.
    let id = null;
    while (recentlyExpanded.length) {
      const cand = recentlyExpanded[recentlyExpanded.length - 1];
      const item = layout.find((x) => x.id === cand);
      if (item && item.expanded && !item.hidden && shell.cards.get(cand)) { id = cand; break; }
      recentlyExpanded.pop();
    }
    if (!id) return;
    e.preventDefault();
    toggleCardExpand(id, { byEscape: true });
  });

  toggleBtn.addEventListener('click', () => { customizing = !customizing; draw(); });
  draw();
  // The staggered entrance plays once, on first load only.
  setTimeout(() => grid.classList.remove('is-entering'), 1600);
  window.dh.shell = shell;
  window.dh.getLayout = () => layout;
  window.dh.ready = true;
}

main().catch((err) => {
  const grid = document.getElementById('grid');
  grid.classList.remove('is-entering');
  grid.innerHTML = '<p class="state-error">Couldn\'t open storage: ' + String(err && err.message) + '. Check that this browser allows IndexedDB for this site, then reload.</p>';
  window.dh.ready = true;
  throw err;
});
