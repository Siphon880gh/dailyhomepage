// Headless smoke test: loads the app in a fresh Chrome profile, asserts no console
// errors, and runs DOM checks for each milestone. Usage: node tests/smoke/smoke.mjs
import { launch, BASE_URL, testUrl } from './cdp.mjs';

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('page loads and dh is ready', async (p) => p.evaluate('window.dh.ready === true'));

// E2.M2: always-Weng session + persistence
check('header greets Weng, no logout', async (p) =>
  p.evaluate(`document.getElementById('user-name').textContent === 'Weng' && !/log ?out/i.test(document.body.innerText)`));
check('setting persists across reload', async (p) => {
  await p.evaluate(`window.dh.db.setSetting('smoke', 42)`);
  await p.reload();
  return p.evaluate(`window.dh.db.getSetting('smoke').then((v) => v === 42)`);
});

// E1.M1: module registry + states
check('every registered module renders a card', async (p) => {
  await p.waitFor(`[...document.querySelectorAll('[data-module]')].every((c) => c.dataset.state !== 'loading')`);
  const r = await p.evaluate(`({ ids: window.dh.modules.map((m) => m.id), cards: [...document.querySelectorAll('[data-module]')].map((c) => c.dataset.module) })`);
  if (r.ids.length !== 13) throw new Error('expected 13 modules, got ' + r.ids.length);
  const missing = r.ids.filter((id) => !r.cards.includes(id));
  if (missing.length) throw new Error('missing cards: ' + missing.join(','));
  return true;
});
check('local modules are not in error state', async (p) => {
  const bad = await p.evaluate(`[...document.querySelectorAll('[data-module]')].filter((c) => c.dataset.state === 'error' && !['weather','stocks','news'].includes(c.dataset.module)).map((c) => c.dataset.module + ': ' + c.innerText.slice(0, 120))`);
  if (bad.length) throw new Error(bad.join(' | '));
  return true;
});

// E1.M2: customizable layout persisted
check('hide a module via Customize, persists across reload, reset restores', async (p) => {
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.evaluate(`document.querySelector('[data-module="news"] [data-action="hide"]').click(), true`);
  await p.waitFor(`!document.querySelector('[data-module="news"]')`);
  await p.reload();
  if (await p.evaluate(`!!document.querySelector('[data-module="news"]')`)) throw new Error('news visible after reload');
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.evaluate(`document.getElementById('reset-layout').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="news"]')`);
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  return true;
});

// E3.M1: Google search
check('search form present', async (p) => p.evaluate(`!!document.querySelector('[data-module="search"] form#search-form input[name="q"]')`));
check('Google search is branded and module mode persists', async (p) => {
  await p.evaluate(`localStorage.removeItem('dh.searchMode')`);
  await p.reload();
  await p.waitFor(`!!document.querySelector('#search-form .search-combo')`);
  const google = await p.evaluate(`(() => {
    const form = document.querySelector('#search-form');
    const input = form.querySelector('input[name="q"]');
    return {
      mode: form.dataset.mode,
      placeholder: input.placeholder,
      googleMark: !!form.querySelector('.search-google-g'),
      sep: !!form.querySelector('.search-combo-sep'),
      submit: form.querySelector('.search-submit')?.getAttribute('aria-label'),
    };
  })()`);
  if (google.mode !== 'google' || google.placeholder !== 'Search Google' || !google.googleMark || !google.sep || google.submit !== 'Search Google') {
    throw new Error('google mode: ' + JSON.stringify(google));
  }
  await p.evaluate(`document.querySelector('#search-form .search-mode').click(), true`);
  await p.waitFor(`!!document.querySelector('.popover-menu')`);
  await p.evaluate(`[...document.querySelectorAll('.popover-menu-item')].find((b) => b.textContent.includes('Modules')).click(), true`);
  await p.waitFor(`document.querySelector('#search-form')?.dataset.mode === 'modules'`);
  const modules = await p.evaluate(`(() => {
    const form = document.querySelector('#search-form');
    return { mode: form.dataset.mode, placeholder: form.querySelector('input[name="q"]').placeholder, stored: localStorage.getItem('dh.searchMode') };
  })()`);
  if (modules.mode !== 'modules' || modules.placeholder !== 'Find a module' || modules.stored !== 'modules') {
    throw new Error('modules mode: ' + JSON.stringify(modules));
  }
  await p.reload();
  await p.waitFor(`document.querySelector('#search-form')?.dataset.mode === 'modules'`);
  const restored = await p.evaluate(`document.querySelector('#search-form input[name="q"]').placeholder`);
  if (restored !== 'Find a module') throw new Error('mode did not persist: ' + restored);
  await p.evaluate(`(() => {
    const input = document.querySelector('#search-form input[name="q"]');
    input.value = 'weather';
    document.querySelector('#search-form').requestSubmit();
    return true;
  })()`);
  await p.waitFor(`document.querySelector('[data-module="weather"]')?.classList.contains('is-search-hit')`);
  const hit = await p.evaluate(`(() => {
    const card = document.querySelector('[data-module="weather"]');
    const r = card.getBoundingClientRect();
    return { hit: card.classList.contains('is-search-hit'), top: r.top, bottom: r.bottom, vh: window.innerHeight };
  })()`);
  if (!hit.hit || hit.bottom < 0 || hit.top > hit.vh) throw new Error('module search did not land on Weather: ' + JSON.stringify(hit));
  await p.evaluate(`localStorage.setItem('dh.searchMode', 'google')`);
  await p.reload();
  return true;
});

// E3.M2: links
check('seeded internal and external links render', async (p) => {
  await p.waitFor(`document.querySelector('[data-module="links"]').dataset.state === 'ready'`);
  const rows = await p.evaluate(`[...document.querySelectorAll('[data-module="links"] li[data-kind] a')].map((a) => ({ kind: a.closest('li').dataset.kind, target: a.getAttribute('target'), rel: a.getAttribute('rel') }))`);
  if (!rows.some((r) => r.kind === 'internal') || !rows.some((r) => r.kind === 'external')) throw new Error('missing kinds: ' + JSON.stringify(rows));
  if (rows.some((r) => r.target !== '_blank' || !/\bnoopener\b/.test(r.rel || ''))) throw new Error('quick links should all open in a new tab: ' + JSON.stringify(rows));
  return true;
});

check('Quick Links: card view and collapsed groups persist', async (p) => {
  const sel = '[data-module="links"]';
  await p.evaluate(`(async () => {
    await window.dh.db.delete('settings', 'links.view');
    await window.dh.db.delete('settings', 'links.collapsed');
    await window.dh.shell.refresh('links');
    return true;
  })()`);
  await p.waitFor(`!!document.querySelector('${sel} .link-group[data-group="Web"] .link-group-btn')`);
  const web = `${sel} .link-group[data-group="Web"]`;
  const groupState = `(() => { const g = document.querySelector('${web}'); const b = g.querySelector('.link-group-btn'); const body = g.querySelector('.list, .link-cards'); return { expanded: b.getAttribute('aria-expanded'), hidden: body.hidden || getComputedStyle(body).display === 'none', cards: !!g.querySelector('.link-card'), list: !!g.querySelector('.link-row') }; })()`;
  let st = await p.evaluate(groupState);
  if (st.expanded !== 'true' || st.hidden || !st.list || st.cards) throw new Error('default list: ' + JSON.stringify(st));
  await p.evaluate(`document.querySelector('${sel} [aria-label="Quick Links options"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .links-options:not([hidden]) .segmented-option[data-value="cards"]')`);
  await p.evaluate(`document.querySelector('${sel} .segmented-option[data-value="cards"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .link-card')`);
  st = await p.evaluate(groupState);
  if (!st.cards || st.list) throw new Error('card view: ' + JSON.stringify(st));
  const hrefs = await p.evaluate(`[...document.querySelectorAll('${sel} li[data-kind] a')].map((a) => ({ kind: a.closest('li').dataset.kind, target: a.getAttribute('target') }))`);
  if (!hrefs.length || hrefs.some((r) => r.target !== '_blank')) throw new Error('card links: ' + JSON.stringify(hrefs));
  await p.evaluate(`document.querySelector('${web} .link-group-btn').click(), true`);
  await p.waitFor(`document.querySelector('${web}')?.classList.contains('is-collapsed')`);
  st = await p.evaluate(groupState);
  if (st.expanded !== 'false' || !st.hidden) throw new Error('not collapsed: ' + JSON.stringify(st));
  await p.reload();
  await p.waitFor(`!!document.querySelector('${web} .link-group-btn')`);
  st = await p.evaluate(groupState);
  if (!st.cards || st.expanded !== 'false' || !st.hidden) throw new Error('not remembered: ' + JSON.stringify(st));
  const saved = await p.evaluate(`Promise.all([window.dh.db.getSetting('links.view', null), window.dh.db.getSetting('links.collapsed', null)])`);
  if (saved[0] !== 'cards' || JSON.stringify(saved[1]) !== '["Web"]') throw new Error('saved: ' + JSON.stringify(saved));
  await p.evaluate(`document.querySelector('${web} .link-group-btn').click(), true`);
  await p.waitFor(`!document.querySelector('${web}').classList.contains('is-collapsed')`);
  await p.evaluate(`document.querySelector('${sel} [aria-label="Quick Links options"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .links-options:not([hidden]) .segmented-option[data-value="list"]')`);
  await p.evaluate(`document.querySelector('${sel} .segmented-option[data-value="list"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .link-row')`);
  await p.evaluate(`(async () => {
    await window.dh.db.delete('settings', 'links.view');
    await window.dh.db.delete('settings', 'links.collapsed');
    await window.dh.shell.refresh('links');
    return true;
  })()`);
  return true;
});

check('Quick Links: rearrange links and sections, persist order', async (p) => {
  const sel = '[data-module="links"]';
  await p.evaluate(`(async () => {
    await window.dh.db.delete('settings', 'links.groupOrder');
    await window.dh.shell.refresh('links');
    return true;
  })()`);
  await p.waitFor(`!!document.querySelector('${sel} [aria-label="Rearrange links and sections"]')`);
  const names = `(() => ({
    groups: [...document.querySelectorAll('${sel} .link-group')].map((g) => g.dataset.group),
    web: [...document.querySelectorAll('${sel} .link-group[data-group="Web"] li[data-kind] .link-label span, ${sel} .link-group[data-group="Web"] .link-card-label > span')].map((n) => n.textContent),
  }))()`;
  let st = await p.evaluate(names);
  if (st.groups[0] !== 'Internal apps' || st.web.join() !== 'GitHub,Gmail') throw new Error('default order: ' + JSON.stringify(st));
  await p.evaluate(`document.querySelector('${sel} [aria-label="Rearrange links and sections"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .card-inner.is-rearranging [aria-label="Move Gmail up"]')`);
  await p.evaluate(`document.querySelector('${sel} [aria-label="Move Gmail up"]').click(), true`);
  await p.waitFor(`(() => { const labels = [...document.querySelectorAll('${sel} .link-group[data-group="Web"] li[data-kind] .link-label span')].map((n) => n.textContent); return labels.join() === 'Gmail,GitHub'; })()`);
  st = await p.evaluate(names);
  if (st.groups.join() !== 'Internal apps,Web' || st.web.join() !== 'Gmail,GitHub') throw new Error('link move changed sections: ' + JSON.stringify(st));
  await p.evaluate(`document.querySelector('${sel} [aria-label="Move Web section up"]').click(), true`);
  await p.waitFor(`document.querySelector('${sel} .link-group')?.dataset.group === 'Web'`);
  await p.reload();
  await p.waitFor(`!!document.querySelector('${sel} .link-group')`);
  st = await p.evaluate(names);
  if (st.groups.join() !== 'Web,Internal apps' || st.web.join() !== 'Gmail,GitHub') throw new Error('not remembered: ' + JSON.stringify(st));
  const saved = await p.evaluate(`window.dh.db.getSetting('links.groupOrder', null)`);
  if (JSON.stringify(saved) !== '["Web","Internal apps"]') throw new Error('saved groups: ' + JSON.stringify(saved));
  await p.evaluate(`(async () => {
    const links = await window.dh.db.getAll('links');
    const seed = [
      { label: 'Weng apps (localhost)', order: 0 },
      { label: 'GitHub', order: 1 },
      { label: 'Gmail', order: 2 },
    ];
    for (const s of seed) {
      const row = links.find((l) => l.label === s.label);
      if (row) await window.dh.db.put('links', { ...row, order: s.order });
    }
    await window.dh.db.delete('settings', 'links.groupOrder');
    await window.dh.shell.refresh('links');
    return true;
  })()`);
  return true;
});

// E4.M2: Status Trackers
check('Status Trackers table, kinds, notes, deeplinks', async (p) => {
  await p.evaluate(`(async () => {
    const D = 86400000, now = Date.now();
    await window.dh.db.put('sites', { id: 'smoke-late', title: 'Smoke late', url: 'https://example.com/late', intervalDays: 1, createdAt: now - 10 * D, logs: [{ id: 'm1', at: now - 3 * D, source: 'manual' }] });
    await window.dh.db.put('sites', { id: 'smoke-free', title: 'Smoke free', url: 'https://example.com/free', intervalDays: null, createdAt: now - 900 * D });
    await window.dh.db.put('sites', { id: 'smoke-text', title: '', kind: 'text', text: 'Smoke text reminder', createdAt: now });
    await window.dh.db.put('sites', { id: 'smoke-note', title: 'Smoke note', url: 'https://example.com/note', note: 'Has a note', createdAt: now });
    await window.dh.db.put('sites', { id: 'smoke-deep', title: 'Smoke deep', kind: 'deeplink', url: 'obsidian://open?vault=smoke', createdAt: now });
    await window.dh.shell.refresh('sites');
    return true;
  })()`);
  await p.waitFor(`document.querySelector('[data-module="sites"] h2')?.textContent === 'Status Trackers'`);
  await p.waitFor(`!!document.querySelector('[data-module="sites"] tr[data-id="smoke-late"]')`);
  const r = await p.evaluate(`({
    late: document.querySelector('tr[data-id="smoke-late"]').classList.contains('overdue'),
    free: document.querySelector('tr[data-id="smoke-free"]').classList.contains('overdue'),
    note: !!document.querySelector('tr[data-id="smoke-note"] .checker-note-btn'),
    deepTarget: document.querySelector('tr[data-id="smoke-deep"] a.checker-link')?.hasAttribute('target'),
  })`);
  if (!r.late) throw new Error('late checker not red');
  if (r.free) throw new Error('no-interval checker is red');
  if (!r.note) throw new Error('note indicator missing');
  if (r.deepTarget) throw new Error('deeplink should not have target=_blank');
  await p.evaluate(`document.querySelector('tr[data-id="smoke-late"] .visited-btn').click(), true`);
  await p.waitFor(`!document.querySelector('tr[data-id="smoke-late"]').classList.contains('overdue')`);
  await p.evaluate(`document.querySelector('tr[data-id="smoke-text"] .checker-text').click(), true`);
  await p.waitFor(`(() => {
    const rows = [...document.querySelectorAll('tr[data-id="smoke-text"]')];
    return rows.some((r) => r.querySelector('.checker-more'));
  })()`);
  await p.evaluate(`(async () => {
    for (const id of ['smoke-late','smoke-free','smoke-text','smoke-note','smoke-deep']) await window.dh.db.delete('sites', id);
    await window.dh.shell.refresh('sites');
    return true;
  })()`);
  return true;
});

// RDH-6: Status Trackers categories, interval units, private seed (served from the example in tests)
check('Status Trackers: seed imports into category groups; legacy intervalDays migrates', async (p) => {
  await p.waitFor(`document.querySelector('[data-module="sites"]').dataset.state === 'ready'`);
  const r = await p.evaluate(`(async () => ({
    groups: [...document.querySelectorAll('[data-module="sites"] .checkers-group')].map((g) => g.querySelector('.checkers-heading-name').textContent + ':' + g.querySelectorAll('tbody tr[data-id]').length),
    hash: await window.dh.db.getSetting('sites.seedHash', null),
  }))()`);
  if (r.groups.join('|') !== 'Default:3|Family:2|Errands:2') throw new Error('groups: ' + r.groups.join('|'));
  if (!String(r.hash).startsWith('example-')) throw new Error('seed hash not from the example: ' + r.hash);
  await p.evaluate(`(async () => { await window.dh.db.put('sites', { id: 'smoke-legacy', title: 'Smoke legacy', url: 'https://example.com/legacy', intervalDays: 2, createdAt: Date.now() }); await window.dh.shell.refresh('sites'); return true; })()`);
  await p.waitFor(`!!document.querySelector('tr[data-id="smoke-legacy"]')`);
  const rec = await p.evaluate(`window.dh.db.get('sites', 'smoke-legacy')`);
  if ('intervalDays' in rec || JSON.stringify(rec.interval) !== '{"n":2,"unit":"days"}') throw new Error('not migrated: ' + JSON.stringify(rec));
  const every = await p.evaluate(`document.querySelector('tr[data-id="smoke-legacy"] .checker-col-every').textContent`);
  if (every !== '2d') throw new Error('every: ' + every);
  await p.evaluate(`(async () => { await window.dh.db.delete('sites', 'smoke-legacy'); await window.dh.shell.refresh('sites'); return true; })()`);
  return true;
});

check('Status Trackers: add with hours + new category, rename it, delete it (inline confirm moves items to Default)', async (p) => {
  const sel = '[data-module="sites"]';
  await p.waitFor(`document.querySelector('${sel}').dataset.state === 'ready'`);
  await p.evaluate(`document.querySelector('${sel} .card-tools button[aria-label="Add checker"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} form select[name="intervalUnit"]')`);
  await p.evaluate(`(() => {
    const f = document.querySelector('${sel} form');
    f.querySelector('[name=title]').value = 'Smoke hourly';
    f.querySelector('[name=target]').value = 'https://example.com/hourly';
    f.querySelector('[name=intervalN]').value = '6';
    f.querySelector('[name=intervalUnit]').value = 'hours';
    const c = f.querySelector('[name=category]'); c.value = '__new__'; c.dispatchEvent(new Event('change'));
    f.querySelector('[name=newCategory]').value = 'Smoke cat';
    f.requestSubmit();
    return true;
  })()`);
  await p.waitFor(`[...document.querySelectorAll('${sel} .checkers-heading-name')].some((h) => h.textContent === 'Smoke cat')`);
  const row = await p.evaluate(`(() => { const g = [...document.querySelectorAll('${sel} .checkers-group')].find((x) => x.querySelector('.checkers-heading-name').textContent === 'Smoke cat'); const tr = g.querySelector('tbody tr[data-id]'); return { name: tr.querySelector('.checker-link').textContent, every: tr.querySelector('.checker-col-every').textContent, next: tr.querySelector('.checker-col-next').textContent }; })()`);
  if (row.name !== 'Smoke hourly' || row.every !== '6h' || !/^in [56]h$/.test(row.next)) throw new Error('row: ' + JSON.stringify(row));
  const catId = await p.evaluate(`window.dh.db.getSetting('sites.categories', []).then((c) => c.find((x) => x.name === 'Smoke cat').id)`);
  // Manage: Default has no rename/delete; rename the new one.
  await p.evaluate(`document.querySelector('${sel} .checkers-categories-btn').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .cat-manage .cat-row[data-id="${catId}"]')`);
  if (await p.evaluate(`!!document.querySelector('${sel} .cat-row[data-id="default"] .cat-delete-btn')`)) throw new Error('Default is deletable');
  await p.evaluate(`document.querySelector('${sel} .cat-row[data-id="${catId}"] .cat-rename-btn').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .cat-rename-input')`);
  await p.evaluate(`(() => { const i = document.querySelector('${sel} .cat-rename-input'); i.value = 'Smoke renamed'; i.form.requestSubmit(); return true; })()`);
  await p.waitFor(`[...document.querySelectorAll('${sel} .checkers-heading-name')].some((h) => h.textContent === 'Smoke renamed')`);
  // Delete: Cancel keeps it, confirm moves the checker to Default.
  await p.evaluate(`document.querySelector('${sel} .checkers-categories-btn').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .cat-row[data-id="${catId}"] .cat-delete-btn')`);
  await p.evaluate(`document.querySelector('${sel} .cat-row[data-id="${catId}"] .cat-delete-btn').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .cat-confirm[data-id="${catId}"]')`);
  await p.evaluate(`document.querySelector('${sel} .cat-delete-cancel').click(), true`);
  await p.waitFor(`!document.querySelector('${sel} .cat-confirm')`);
  await p.evaluate(`document.querySelector('${sel} .cat-row[data-id="${catId}"] .cat-delete-btn').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} .cat-delete-confirm')`);
  await p.evaluate(`document.querySelector('${sel} .cat-delete-confirm').click(), true`);
  await p.waitFor(`![...document.querySelectorAll('${sel} .checkers-heading-name')].some((h) => h.textContent === 'Smoke renamed')`);
  const moved = await p.evaluate(`(async () => { const all = await window.dh.db.getAll('sites'); const s = all.find((x) => x.title === 'Smoke hourly'); const inDefault = !!document.querySelector('${sel} .checkers-group[data-category="default"] .checker-link[href="https://example.com/hourly"]'); await window.dh.db.delete('sites', s.id); return { cat: s.categoryId, inDefault }; })()`);
  if (moved.cat !== 'default' || !moved.inDefault) throw new Error('not moved to Default: ' + JSON.stringify(moved));
  await p.evaluate(`(async () => { if (document.querySelector('${sel} .cat-manage')) document.querySelector('${sel} .checkers-categories-btn').click(); await window.dh.shell.refresh('sites'); return true; })()`);
  return true;
});

// Status Trackers follow-up: collapsible categories, start-date marker, solid red overdue row
check('Status Trackers: category headings collapse/expand, start expanded, remembered across reload', async (p) => {
  const sel = '[data-module="sites"]';
  await p.evaluate(`(async () => { await window.dh.db.delete('settings', 'sites.collapsed'); await window.dh.shell.refresh('sites'); return true; })()`);
  await p.waitFor(`!!document.querySelector('${sel} .checkers-group[data-category="cat-family"] .checkers-heading-btn')`);
  const fam = `${sel} .checkers-group[data-category="cat-family"]`;
  const state = `(() => { const g = document.querySelector('${fam}'); const b = g.querySelector('.checkers-heading-btn'); const t = g.querySelector('.checkers-wrap'); return { expanded: b.getAttribute('aria-expanded'), hidden: t.hidden || getComputedStyle(t).display === 'none', count: b.querySelector('.checkers-count')?.textContent, chevron: !!b.querySelector('.checkers-chevron') }; })()`;
  let st = await p.evaluate(state);
  if (st.expanded !== 'true' || st.hidden || !st.chevron) throw new Error('default not expanded: ' + JSON.stringify(st));
  await p.evaluate(`document.querySelector('${fam} .checkers-heading-btn').click(), true`);
  await p.waitFor(`document.querySelector('${fam}')?.classList.contains('is-collapsed')`);
  st = await p.evaluate(state);
  if (st.expanded !== 'false' || !st.hidden || st.count !== '2') throw new Error('not collapsed: ' + JSON.stringify(st));
  await p.reload();
  await p.waitFor(`!!document.querySelector('${fam} .checkers-heading-btn')`);
  st = await p.evaluate(state);
  if (st.expanded !== 'false' || !st.hidden) throw new Error('collapse not remembered: ' + JSON.stringify(st));
  const saved = await p.evaluate(`window.dh.db.getSetting('sites.collapsed', null)`);
  if (JSON.stringify(saved) !== '["cat-family"]') throw new Error('saved: ' + JSON.stringify(saved));
  await p.evaluate(`document.querySelector('${fam} .checkers-heading-btn').click(), true`);
  await p.waitFor(`!document.querySelector('${fam}').classList.contains('is-collapsed')`);
  return true;
});

check('Status Trackers: start date sets the schedule, row shows a marker without the date', async (p) => {
  const r = await p.evaluate(`(async () => {
    const s = (await window.dh.db.getAll('sites')).find((x) => x.title === 'Package lockers');
    const tr = document.querySelector('[data-module="sites"] tr[data-id="' + s.id + '"]');
    const marker = tr.querySelector('.checker-anchor');
    return { startDate: s.startDate, marker: !!marker, tip: marker?.getAttribute('title'), rowText: tr.innerText };
  })()`);
  if (r.startDate !== '2026-12-23') throw new Error('startDate: ' + r.startDate);
  if (!r.marker || r.tip !== 'Scheduled from a start date') throw new Error('marker: ' + JSON.stringify({ m: r.marker, t: r.tip }));
  if (/12\/23|Dec 23|2026/.test(r.rowText)) throw new Error('start date shown on the row');
  // Form: set a start date through the add form and save it.
  const sel = '[data-module="sites"]';
  await p.evaluate(`document.querySelector('${sel} .card-tools button[aria-label="Add checker"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} form input[name="startDate"]')`);
  await p.evaluate(`(() => { const f = document.querySelector('${sel} form'); f.querySelector('[name=title]').value = 'Smoke anchored'; f.querySelector('[name=target]').value = 'https://example.com/anchored'; f.querySelector('[name=intervalN]').value = '2'; f.querySelector('[name=intervalUnit]').value = 'weeks'; f.querySelector('[name=startDate]').value = '2027-01-15'; f.requestSubmit(); return true; })()`);
  await p.waitFor(`[...document.querySelectorAll('${sel} tr[data-id] .checker-link')].some((a) => a.textContent === 'Smoke anchored')`);
  const added = await p.evaluate(`(async () => { const s = (await window.dh.db.getAll('sites')).find((x) => x.title === 'Smoke anchored'); const marker = !!document.querySelector('tr[data-id="' + s.id + '"] .checker-anchor'); await window.dh.db.delete('sites', s.id); await window.dh.shell.refresh('sites'); return { startDate: s.startDate, marker }; })()`);
  if (added.startDate !== '2027-01-15' || !added.marker) throw new Error('form start date: ' + JSON.stringify(added));
  return true;
});

check('Status Trackers: overdue rows are solid red across the whole line', async (p) => {
  await p.evaluate(`(async () => { const D = 86400000, now = Date.now(); await window.dh.db.put('sites', { id: 'smoke-red', title: 'Smoke red', url: 'https://example.com/red', interval: { n: 1, unit: 'days' }, createdAt: now - 10 * D, logs: [{ id: 'r1', at: now - 3 * D, source: 'manual' }] }); await window.dh.shell.refresh('sites'); return true; })()`);
  await p.waitFor(`!!document.querySelector('tr[data-id="smoke-red"]')`);
  const c = await p.evaluate(`(() => {
    const rgba = (css) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 1;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); g.fillStyle = css; g.fillRect(0, 0, 1, 1);
      return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const tr = document.querySelector('tr[data-id="smoke-red"]');
    const probe = document.createElement('span'); document.body.append(probe);
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--overdue-bg');
    const token = rgba(getComputedStyle(probe).color); probe.remove();
    const bg = rgba(getComputedStyle(tr).backgroundColor);
    const name = rgba(getComputedStyle(tr.querySelector('.checker-link')).color);
    const last = rgba(getComputedStyle(tr.querySelector('.checker-col-last')).color);
    return { overdue: tr.classList.contains('overdue'), bg, token, name, last };
  })()`);
  await p.evaluate(`(async () => { await window.dh.db.delete('sites', 'smoke-red'); await window.dh.shell.refresh('sites'); return true; })()`);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (!c.overdue) throw new Error('row not overdue');
  if (dist(c.bg, c.token) > 6) throw new Error('row background is not the solid overdue color: ' + JSON.stringify(c));
  if (dist(c.name, c.bg) < 120 || dist(c.last, c.bg) < 120) throw new Error('text does not contrast with red row: ' + JSON.stringify(c));
  return true;
});

// E4.M3: Chrome history
check('history endpoint answers and sites module reflects availability', async (p) => {
  const r = await p.evaluate(`fetch('api/history.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targets: [{ id: 'x', url: 'https://github.com/' }] }) }).then((r) => r.json())`);
  if (typeof r.available !== 'boolean' || !('results' in r || !r.available)) throw new Error('bad payload ' + JSON.stringify(r));
  await p.waitFor(`document.querySelector('[data-module="sites"]').dataset.state === 'ready'`);
  const notice = await p.evaluate(`!!document.querySelector('[data-module="sites"] .history-notice')`);
  if (r.available === notice) throw new Error('notice shown=' + notice + ' but available=' + r.available);
  return true;
});

// E5.M1: quick notes
check('quick note via UI persists across reload', async (p) => {
  await p.evaluate(`(() => { const t = document.querySelector('[data-module="notes"] textarea[name="quick-note"]'); t.value = 'Smoke note title\\nbody #smoke'; document.querySelector('[data-module="notes"] .quick-add-btn').click(); return true; })()`);
  await p.waitFor(`[...document.querySelectorAll('[data-module="notes"] li.note strong')].some((s) => s.textContent === 'Smoke note title')`);
  await p.reload();
  await p.waitFor(`[...document.querySelectorAll('[data-module="notes"] li.note strong')].some((s) => s.textContent === 'Smoke note title')`);
  return true;
});

// E5.M2: organizing tools
check('quick-add #tag creates a tag chip that filters notes', async (p) => {
  await p.waitFor(`!!document.querySelector('[data-module="notes"] .chip[data-tag="smoke"]')`);
  await p.evaluate(`document.querySelector('[data-module="notes"] .chip[data-tag="smoke"]').click(), true`);
  await p.waitFor(`document.querySelectorAll('[data-module="notes"] li.note').length >= 1 && [...document.querySelectorAll('[data-module="notes"] li.note strong')].every((s) => s.textContent === 'Smoke note title')`);
  await p.evaluate(`document.querySelector('[data-module="notes"] .chip[data-tag="smoke"]').click(), true`);
  return true;
});

// E6.M2: flashcards review
check('seeded deck has due cards and grading reduces due count', async (p) => {
  await p.waitFor(`document.querySelector('[data-module="flashcards"]').dataset.state === 'ready'`);
  const before = await p.evaluate(`Number(document.getElementById('due-count').dataset.count)`);
  if (!(before > 0)) throw new Error('no due cards seeded');
  await p.evaluate(`document.querySelector('[data-module="flashcards"] .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .show-answer')`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"] .show-answer').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .grade-good')`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"] .grade-good').click(), true`);
  await p.waitFor(`Number(document.getElementById('due-count').dataset.count) === ${before - 1}`);
  return true;
});

// E7.M1: weather
check('weather module settles to ready (data) or a handled error with retry', async (p) => {
  await p.waitFor(`['ready','error'].includes(document.querySelector('[data-module="weather"]').dataset.state)`, 20000);
  return p.evaluate(`!!document.querySelector('[data-module="weather"] .weather-temp') || !!document.querySelector('[data-module="weather"] .state-error button')`);
});

// E7.M2: stocks
check('stocks shows quotes or the add-key empty state', async (p) => {
  await p.waitFor(`['ready','error'].includes(document.querySelector('[data-module="stocks"]').dataset.state)`, 20000);
  const hasKey = await p.evaluate(`window.dh.config.hasFinnhubKey`);
  return p.evaluate(hasKey ? `!!document.querySelector('[data-module="stocks"] table.quotes')` : `!!document.querySelector('[data-module="stocks"] .add-key')`);
});

// E7.M3: news
check('news shows headlines or a handled error', async (p) => {
  await p.waitFor(`['ready','error'].includes(document.querySelector('[data-module="news"]').dataset.state)`, 20000);
  return p.evaluate(`document.querySelectorAll('[data-module="news"] .headlines li').length > 0 || !!document.querySelector('[data-module="news"] .state-error button')`);
});

// E8.M1: learning
check('logging a learning session updates this-week total', async (p) => {
  await p.evaluate(`(() => { const f = document.querySelector('[data-module="learning"] .learning-form'); f.querySelector('[name=topic]').value = 'Smoke topic'; f.querySelector('[name=minutes]').value = '25'; f.requestSubmit(); return true; })()`);
  await p.waitFor(`(document.getElementById('learning-week-total') || {}).textContent === 'This week: 25m'`);
  return true;
});
check('learning sessions show day by day, older days on request', async (p) => {
  await p.evaluate(`(async () => {
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    for (let n = 1; n <= 9; n++) await window.dh.db.put('learning', { id: 'smoke-day-' + n, topic: 'Day ' + n, minutes: 10, date: day(n), note: '', createdAt: Date.now() - n });
    await window.dh.shell.refresh('learning');
    return true;
  })()`);
  const r = await p.evaluate(`(() => { const c = document.querySelector('[data-module="learning"]'); return { days: c.querySelectorAll('.learning-day').length, first: c.querySelector('.learning-day-label').textContent, second: c.querySelectorAll('.learning-day-label')[1].textContent, more: [...c.querySelectorAll('.learning-more button')].map((b) => b.textContent.trim()) }; })()`);
  if (r.days !== 7 || r.first !== 'Today' || r.second !== 'Yesterday' || !r.more.includes('Show older days')) throw new Error(JSON.stringify(r));
  await p.evaluate(`[...document.querySelectorAll('[data-module="learning"] .learning-more button')].find((b) => /older/.test(b.textContent)).click(), true`);
  await p.waitFor(`document.querySelectorAll('[data-module="learning"] .learning-day').length === 10`);
  return true;
});
check('learning apps section shows dashboard stats or a clear state', async (p) => {
  await p.waitFor(`!!document.querySelector('[data-module="learning"] .learn-apps')`);
  const s = await p.evaluate(`document.querySelector('[data-module="learning"] .learn-apps').dataset.state`);
  if (!['ready', 'empty'].includes(s)) throw new Error('state ' + s);
  return true;
});

// E9.M1: habits
check('checking a habit marks today done and starts a streak', async (p) => {
  await p.waitFor(`!!document.querySelector('[data-module="habits"] li.habit .habit-check')`);
  const id = await p.evaluate(`document.querySelector('[data-module="habits"] li.habit').dataset.id`);
  await p.evaluate(`document.querySelector('[data-module="habits"] li.habit[data-id="${id}"] .habit-check').click(), true`);
  await p.waitFor(`(() => { const li = document.querySelector('[data-module="habits"] li.habit[data-id="${id}"]'); return li && li.classList.contains('done') && li.querySelector('.streak').textContent.includes('1'); })()`);
  return true;
});

// Rendering hygiene: no stray "null"/"undefined" text nodes anywhere.
check('no literal null/undefined text rendered', async (p) => {
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  const bad = await p.evaluate(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const out = []; while (w.nextNode()) { if (/^(null|undefined|NaN)$/.test(w.currentNode.nodeValue.trim())) out.push(w.currentNode.parentElement.className || w.currentNode.parentElement.tagName); } return out; })()`);
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  if (bad.length) throw new Error('found in: ' + bad.join(', '));
  return true;
});

// E1.M1: shell error state + Retry when a module's API fails
check('failed API shows module error with Retry, Retry recovers', async (p) => {
  await p.evaluate(`(async () => { window.__fetch = window.fetch; window.fetch = () => Promise.reject(new Error('simulated offline')); await window.dh.shell.refresh('news'); return true; })()`);
  const r = await p.evaluate(`({ state: document.querySelector('[data-module="news"]').dataset.state, retry: !!document.querySelector('[data-module="news"] .state-error button') })`);
  await p.evaluate(`(() => { window.fetch = window.__fetch; document.querySelector('[data-module="news"] .state-error button').click(); return true; })()`);
  if (r.state !== 'error' || !r.retry) throw new Error('no error state: ' + JSON.stringify(r));
  await p.waitFor(`document.querySelector('[data-module="news"]').dataset.state !== 'loading' && document.querySelector('[data-module="news"]').dataset.state !== 'error'`, 20000);
  return true;
});

// Stocks session cache: second load uses sessionStorage and makes no stocks request
check('stocks session cache: reload makes no stocks request; manual refresh does', async (p) => {
  const count = `(() => {
    if (!window.__stocksReqs) {
      window.__stocksReqs = [];
      const of = window.fetch;
      window.fetch = (u, o) => { if (String(u).includes('api/stocks.php')) window.__stocksReqs.push(String(u)); return of(u, o); };
    }
    return window.__stocksReqs;
  })()`;
  const src = `(document.querySelector('[data-module="stocks"] .card-inner') || {}).dataset?.source`;
  await p.evaluate(count);
  await p.evaluate(`sessionStorage.clear(), true`);
  await p.evaluate(`window.dh.shell.refresh('stocks'), true`);
  await p.waitFor(`${src} === 'network'`);
  const first = await p.evaluate(`${count}.length`);
  await p.reload();
  await p.waitFor(`!!document.querySelector('[data-module="stocks"] .card-inner') && ['ready','error'].includes(document.querySelector('[data-module="stocks"]').dataset.state)`, 20000);
  const cachedCount = await p.evaluate(`${count}.length`);
  const cachedSrc = await p.evaluate(src);
  if (cachedSrc !== 'cache' || cachedCount !== 0) throw new Error(`after reload source=${cachedSrc} requests=${cachedCount} (first load ${first})`);
  const asOf = await p.evaluate(`document.querySelector('[data-module="stocks"] .updated').textContent`);
  if (!asOf.includes('as of')) throw new Error('missing as-of time: ' + asOf);
  await p.evaluate(`document.querySelector('[data-module="stocks"] .stocks-refresh').click(), true`);
  await p.waitFor(`${count}.length === 1 && ${src} === 'network'`);
  const refreshedUrl = await p.evaluate(`${count}[0]`);
  if (!refreshedUrl.includes('refresh=1')) throw new Error('manual refresh did not bypass server cache');
  return true;
});

// Stocks: failed refresh keeps showing cached quotes with a notice
check('stocks: failed manual refresh keeps cached quotes + stale notice', async (p) => {
  const inner = `document.querySelector('[data-module="stocks"] .card-inner')`;
  await p.evaluate(`(() => { window.__f2 = window.fetch; window.fetch = (u, o) => String(u).includes('api/stocks.php') ? Promise.reject(new Error('simulated offline')) : window.__f2(u, o); document.querySelector('[data-module="stocks"] .stocks-refresh').click(); return true; })()`);
  await p.waitFor(`${inner} && ${inner}.dataset.source === 'stale-cache'`);
  const r = await p.evaluate(`({ rows: document.querySelectorAll('[data-module="stocks"] table.quotes tbody tr').length, notice: !!document.querySelector('[data-module="stocks"] .stocks-stale button'), state: document.querySelector('[data-module="stocks"]').dataset.state })`);
  await p.evaluate(`(() => { window.fetch = window.__f2; document.querySelector('[data-module="stocks"] .stocks-stale button').click(); return true; })()`);
  await p.waitFor(`${inner} && ${inner}.dataset.source === 'network'`);
  if (!r.rows || !r.notice || r.state !== 'ready') throw new Error(JSON.stringify(r));
  return true;
});

// Calendar: setup input when not configured; save stores the URL in IndexedDB and POSTs it
check('calendar: not-configured setup form, invalid URL rejected, adding a calendar stores it and requests it', async (p) => {
  const inner = `document.querySelector('[data-module="calendar"] .card-inner')`;
  const days = [{ date: '2026-12-08', label: 'Today', weekday: 'Tue', events: [{ title: 'Mock event', location: 'Zoom', allDay: false, start: '2026-12-08T09:00:00-08:00', end: '2026-12-08T10:00:00-08:00' }] },
    { date: '2026-12-09', label: 'Tomorrow', weekday: 'Wed', events: [] }, { date: '2026-12-10', label: 'Day after tomorrow', weekday: 'Thu', events: [] }];
  // Record calendar requests; answer requests that carry a URL with mock days (no real Google call).
  await p.evaluate(`(() => {
    window.__calReqs = [];
    const f = window.fetch;
    window.fetch = (u, o) => {
      if (!String(u).includes('api/calendar.php')) return f(u, o);
      const body = o && o.body ? JSON.parse(o.body) : null;
      window.__calReqs.push({ method: (o && o.method) || 'GET', url: String(u), body });
      if (body && body.calendars && body.calendars.length) return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'app', timezone: 'America/Los_Angeles', days: ${JSON.stringify(days)}, calendars: body.calendars.map((c) => ({ id: c.id, ok: true })) }), { status: 200 }));
      return Promise.resolve(new Response(JSON.stringify({ ok: false, configured: false, error: 'not_configured' }), { status: 200 }));
    };
    return true;
  })()`);
  await p.evaluate(`(async () => { await window.dh.db.setSetting('calendar.icsUrl', ''); await window.dh.shell.refresh('calendar'); return true; })()`);
  await p.waitFor(`${inner} && ${inner}.dataset.calendar`);
  // Start clean: no calendars saved (old or new key).
  await p.evaluate(`(async () => { await window.dh.db.delete('settings', 'calendar.icsUrl'); await window.dh.db.delete('settings', 'calendar.calendars'); await window.dh.shell.refresh('calendar'); return true; })()`);
  await p.waitFor(`${inner} && ${inner}.dataset.calendar === 'not-configured'`);
  const methods = await p.evaluate(`[...document.querySelectorAll('[data-module="calendar"] .cal-method')].map((d) => ({ id: d.dataset.method, open: d.open, title: d.querySelector('.cal-method-title').textContent, desc: d.querySelector('.cal-method-desc').textContent }))`);
  if (methods.length !== 2 || methods.some((m) => m.open)) throw new Error('methods should start collapsed: ' + JSON.stringify(methods));
  if (methods[0].title !== 'Connect Google Calendar' || !methods[0].desc.includes('choose calendars')) throw new Error('google card ' + JSON.stringify(methods[0]));
  if (methods[1].title !== 'Add a calendar by ICS link' || !methods[1].desc.includes('secret iCal address')) throw new Error('ics card ' + JSON.stringify(methods[1]));
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-method[data-method="ics"] summary').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-method[data-method="ics"]').open`);
  const setup = await p.evaluate(`({ input: !!document.querySelector('[data-module="calendar"] .cal-setup-form input[name="calendar-url"]'), name: !!document.querySelector('[data-module="calendar"] .cal-setup-form input[name="calendar-name"]'), save: !!document.querySelector('[data-module="calendar"] .cal-setup-form .calendar-save'), steps: document.querySelector('[data-module="calendar"]').innerText.includes('Secret address in iCal format') })`);
  if (!setup.input || !setup.name || !setup.save || !setup.steps) throw new Error('setup form missing: ' + JSON.stringify(setup));
  // Invalid URL is rejected client-side and not stored.
  await p.evaluate(`(() => { const f = document.querySelector('[data-module="calendar"] .cal-add-form'); f.querySelector('input[name="calendar-url"]').value = 'https://evil.example.com/x'; f.requestSubmit(); return true; })()`);
  await p.waitFor(`!document.querySelector('[data-module="calendar"] .cal-form-msg').hidden`);
  if ((await p.evaluate(`window.dh.db.getSetting('calendar.calendars', [])`)).length) throw new Error('invalid URL was stored');
  // Valid URL: stored in the calendar list and sent in the POST body.
  await p.evaluate(`(() => { const f = document.querySelector('[data-module="calendar"] .cal-add-form'); f.querySelector('input[name="calendar-name"]').value = 'Work'; f.querySelector('input[name="calendar-url"]').value = 'https://calendar.google.com/calendar/ical/smoke/private-x/basic.ics'; f.requestSubmit(); return true; })()`);
  await p.waitFor(`${inner} && ${inner}.dataset.calendar === 'ready' && document.querySelectorAll('[data-module="calendar"] .cal-day').length === 3`);
  const stored = await p.evaluate(`window.dh.db.getSetting('calendar.calendars', [])`);
  if (stored.length !== 1 || stored[0].name !== 'Work' || stored[0].url !== 'https://calendar.google.com/calendar/ical/smoke/private-x/basic.ics' || stored[0].enabled !== true) throw new Error('calendar not stored: ' + JSON.stringify(stored));
  const reqs = await p.evaluate(`window.__calReqs.filter((r) => r.body && r.body.calendars && r.body.calendars.length)`);
  if (!reqs.length || reqs.some((r) => r.method !== 'POST' || r.url.includes('calendar.google.com'))) throw new Error('calendars not sent via POST body: ' + JSON.stringify(reqs));
  await p.evaluate(`(async () => { await window.dh.db.delete('settings', 'calendar.calendars'); return true; })()`);
  return true;
});

// Expand to full row: toggle visibility depends on Customize mode; expanded state persisted in the layout
const fullRow = (id) => `(() => { const g = document.getElementById('grid'); const c = document.querySelector('[data-module="${id}"]'); const gs = getComputedStyle(g); const inner = g.clientWidth - parseFloat(gs.paddingLeft) - parseFloat(gs.paddingRight); return { expanded: c.classList.contains('expanded'), ratio: c.getBoundingClientRect().width / inner }; })()`;
const toggles = `[...document.querySelectorAll('#grid > .card')].filter((c) => c.querySelector('.expand-toggle')).map((c) => c.dataset.module).sort()`;
const setCustomize = async (p, on) => {
  await p.evaluate(`document.body.classList.contains('is-customizing') !== ${on} && document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`document.body.classList.contains('is-customizing') === ${on} && !!document.querySelector('[data-module="notes"]')`);
};

check('expand toggle: outside Customize only Weather and Calendar show it; in Customize all non-search cards do', async (p) => {
  await setCustomize(p, false);
  const outside = await p.evaluate(toggles);
  if (JSON.stringify(outside) !== JSON.stringify(['calendar', 'weather'])) throw new Error('outside Customize toggles: ' + JSON.stringify(outside));
  await setCustomize(p, true);
  const inside = await p.evaluate(toggles);
  const expected = await p.evaluate(`[...document.querySelectorAll('#grid > .card')].map((c) => c.dataset.module).filter((id) => id !== 'search').sort()`);
  if (JSON.stringify(inside) !== JSON.stringify(expected)) throw new Error('in Customize toggles: ' + JSON.stringify(inside));
  await setCustomize(p, false);
  const after = await p.evaluate(toggles);
  if (JSON.stringify(after) !== JSON.stringify(['calendar', 'weather'])) throw new Error('after leaving Customize toggles: ' + JSON.stringify(after));
  return true;
});

check('expand toggle: card expanded in Customize stays full row outside it and across reload, without a toggle', async (p) => {
  await setCustomize(p, true);
  await p.evaluate(`document.querySelector('[data-module="notes"] .expand-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="notes"]').classList.contains('expanded')`);
  await setCustomize(p, false);
  await new Promise((r) => setTimeout(r, 600));
  let m = await p.evaluate(fullRow('notes'));
  if (!m.expanded || m.ratio < 0.98) throw new Error('not full width outside Customize: ' + JSON.stringify(m));
  await p.reload();
  await p.waitFor(`!!document.querySelector('[data-module="notes"]')`);
  await new Promise((r) => setTimeout(r, 600));
  m = await p.evaluate(fullRow('notes'));
  if (!m.expanded || m.ratio < 0.98) throw new Error('expanded state not restored: ' + JSON.stringify(m));
  if (await p.evaluate(`!!document.querySelector('[data-module="notes"] .expand-toggle')`)) throw new Error('Notes shows expand toggle outside Customize');
  await setCustomize(p, true);
  const pressed = await p.evaluate(`document.querySelector('[data-module="notes"] .expand-toggle').getAttribute('aria-pressed')`);
  if (pressed !== 'true') throw new Error('toggle aria-pressed ' + pressed);
  await p.evaluate(`document.querySelector('[data-module="notes"] .expand-toggle').click(), true`);
  await p.waitFor(`!document.querySelector('[data-module="notes"]').classList.contains('expanded')`);
  await setCustomize(p, false);
  await new Promise((r) => setTimeout(r, 600));
  m = await p.evaluate(fullRow('notes'));
  if (m.ratio > 0.9) throw new Error('still full width after collapse: ' + JSON.stringify(m));
  return true;
});

check('Esc restores: expanding a module shows a brief Esc flag below the collapse icon; Escape collapses the most recently expanded module, unless a popover is open', async (p) => {
  const pressEsc = async () => {
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  };
  const expanded = (id) => 'document.querySelector(\'[data-module="' + id + '"]\').classList.contains(\'expanded\')';
  const clickToggle = (id) => p.evaluate('document.querySelector(\'[data-module="' + id + '"] .expand-toggle\').click(), true');
  await setCustomize(p, false);
  try {
    await clickToggle('weather');
    await p.waitFor(expanded('weather'));
    await p.waitFor('!!document.querySelector(\'[data-module="weather"] > .esc-restore-flag\')');
    await new Promise((r) => setTimeout(r, 450));
    const f = await p.evaluate(`(() => {
      const card = document.querySelector('[data-module="weather"]');
      const flag = card.querySelector(':scope > .esc-restore-flag');
      const btn = card.querySelector(':scope > .card-head > .expand-toggle').getBoundingClientRect();
      const fr = flag.getBoundingClientRect();
      const cs = getComputedStyle(flag);
      return { text: flag.textContent.trim(), position: cs.position, pointerEvents: cs.pointerEvents, opacity: +cs.opacity,
        // Tucked just under the icon, and ending above the card body so it never covers content.
        below: fr.top < btn.bottom && fr.top > btn.top + btn.height / 2,
        aboveBody: fr.bottom <= card.querySelector('.card-body').getBoundingClientRect().top + 1,
        centered: Math.abs((fr.left + fr.right) / 2 - (btn.left + btn.right) / 2) < 3 || Math.abs(fr.right - card.getBoundingClientRect().right) < 12 };
    })()`);
    if (f.text !== 'Esc' || f.position !== 'absolute' || f.pointerEvents !== 'none' || !f.below || !f.aboveBody || !f.centered || f.opacity < 0.9) throw new Error('flag: ' + JSON.stringify(f));
    await p.waitFor('!document.querySelector(\'.esc-restore-flag\')', 5000);

    // A second expansion: Escape restores only the most recent one first.
    await clickToggle('calendar');
    await p.waitFor(expanded('calendar'));
    await p.evaluate('document.activeElement?.blur(), true');

    // An open popover takes Escape first; the expanded module stays expanded.
    await p.evaluate('document.querySelector(\'.theme-trigger\').click(), true');
    await p.waitFor('!!document.querySelector(\'.theme-popover\')');
    await pressEsc();
    await p.waitFor('!document.querySelector(\'.theme-popover\')');
    if (!(await p.evaluate(expanded('calendar'))) || !(await p.evaluate(expanded('weather')))) throw new Error('Escape closed the popover but also collapsed a module');

    await pressEsc();
    await p.waitFor('!(' + expanded('calendar') + ')');
    if (!(await p.evaluate(expanded('weather')))) throw new Error('Escape collapsed the earlier module before the most recent one');
    await pressEsc();
    await p.waitFor('!(' + expanded('weather') + ')');

    // Typing in a field keeps Escape for the field.
    await clickToggle('weather');
    await p.waitFor(expanded('weather'));
    const typed = await p.evaluate(`(() => { const i = document.querySelector('input[type="search"], input[type="text"]'); if (!i) return false; i.focus(); return document.activeElement === i; })()`);
    if (typed) {
      await pressEsc();
      await new Promise((r) => setTimeout(r, 300));
      if (!(await p.evaluate(expanded('weather')))) throw new Error('Escape collapsed the module while typing in a field');
      await p.evaluate('document.activeElement?.blur(), true');
    }
    await pressEsc();
    await p.waitFor('!(' + expanded('weather') + ')');

    // A module expanded before a reload is not "recently expanded": Escape leaves it alone.
    await clickToggle('weather');
    await p.waitFor(expanded('weather'));
    await new Promise((r) => setTimeout(r, 400));
    await p.reload();
    await p.waitFor('!!document.querySelector(\'[data-module="weather"]\') && ' + expanded('weather'));
    await pressEsc();
    await new Promise((r) => setTimeout(r, 300));
    if (!(await p.evaluate(expanded('weather')))) throw new Error('Escape collapsed a module that was expanded before the reload');
  } finally {
    for (const id of ['weather', 'calendar']) {
      if (await p.evaluate(expanded(id))) { await clickToggle(id); await p.waitFor('!(' + expanded(id) + ')'); }
    }
    await p.evaluate('document.activeElement?.blur(), true');
  }
  return true;
});

check('expanded Weather: next-24-hours strip (Now first, equal columns, trend line) and 7-day rows with range bars; compact card keeps 3 days', async (p) => {
  await p.waitFor(`['ready','error'].includes(document.querySelector('[data-module="weather"]').dataset.state)`, 20000);
  await p.evaluate(`document.querySelector('[data-module="weather"] .expand-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="weather"] .weather-expanded')`, 20000);
  const r = await p.evaluate(`(() => {
    const w = document.querySelector('[data-module="weather"]');
    const hours = [...w.querySelectorAll('.weather-hourly-track .weather-hour')];
    const widths = new Set(hours.map((x) => Math.round(x.getBoundingClientRect().width)));
    const scroller = w.querySelector('.weather-hourly-scroll');
    return {
      hours: hours.length, first: hours[0]?.querySelector('.weather-hour-label').textContent, nowCount: w.querySelectorAll('.weather-hour.is-now').length,
      trend: w.querySelectorAll('.weather-trend circle').length, equalWidths: widths.size === 1,
      scrolls: getComputedStyle(scroller).overflowX === 'auto',
      days: w.querySelectorAll('.weather-week .weather-week-day').length, bars: w.querySelectorAll('.weather-week .weather-bar-fill').length,
      todayNow: !!w.querySelector('.weather-week-day.is-today .weather-bar-now'),
      collapsedListHidden: getComputedStyle(w.querySelector('.card-inner > .weather-days') || document.body).display === 'none',
      weekRain: w.querySelectorAll('.weather-week .weather-week-rain').length,
      hourRain: w.querySelectorAll('.weather-hour-rain').length,
      hourRainFilled: [...w.querySelectorAll('.weather-hour-rain')].filter((n) => n.textContent.trim()).length,
      weekAmounts: w.querySelectorAll('.weather-week-amount').length,
    };
  })()`);
  await p.evaluate(`document.querySelector('[data-module="weather"] .expand-toggle').click(), true`);
  await p.waitFor(`!document.querySelector('[data-module="weather"] .weather-expanded')`, 20000);
  const compactDays = await p.evaluate(`document.querySelectorAll('[data-module="weather"] .card-inner > .weather-days .weather-day').length`);
  if (r.hours < 20 || r.first !== 'Now' || r.nowCount !== 1 || r.trend !== r.hours || !r.equalWidths || !r.scrolls) throw new Error('hourly: ' + JSON.stringify(r));
  if (r.days !== 7 || r.bars !== 7 || !r.todayNow || !r.collapsedListHidden) throw new Error('7-day: ' + JSON.stringify(r));
  if (r.weekRain !== 7) throw new Error('7-day rain slots: ' + JSON.stringify(r));
  if (r.hourRain && r.hourRain !== r.hours) throw new Error('hourly rain slots: ' + JSON.stringify(r));
  if (compactDays !== 3) throw new Error('compact card should keep 3 days, got ' + compactDays);
  return true;
});

check('expanded Calendar shows a 3-column grid with all-day band and hour rows', async (p) => {
  const days = [
    { date: '2026-12-08', label: 'Today', weekday: 'Tue', events: [{ title: 'All-day thing', location: '', allDay: true, start: null, end: null }, { title: 'Standup', location: 'Zoom', allDay: false, start: '2026-12-08T09:00:00-08:00', end: '2026-12-08T09:30:00-08:00' }] },
    { date: '2026-12-09', label: 'Tomorrow', weekday: 'Wed', events: [{ title: 'Lunch', location: '', allDay: false, start: '2026-12-09T12:00:00-08:00', end: '2026-12-09T13:00:00-08:00' }] },
    { date: '2026-12-10', label: 'Day after tomorrow', weekday: 'Thu', events: [] }];
  await p.evaluate(`(() => {
    if (window.__calMock) return true;
    window.__calMock = true;
    const f = window.fetch;
    window.fetch = (u, o) => String(u).includes('api/calendar.php')
      ? Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'app', timezone: 'America/Los_Angeles', days: ${JSON.stringify(days)} }), { status: 200 }))
      : f(u, o);
    return true;
  })()`);
  await p.evaluate(`window.dh.shell.refresh('calendar'), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.calendar === 'ready'`);
  const before = await p.evaluate(`document.querySelector('[data-module="calendar"] .card-inner').dataset.view`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .expand-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'grid'`);
  // The 3-day grid shows one part of the day; use Show all for the full-day check.
  const usedShowAll = await p.evaluate(`!!document.querySelector('[data-module="calendar"] .cal-parts-toggle') && document.querySelector('[data-module="calendar"] .cal-parts').dataset.part !== 'all'`);
  if (usedShowAll) {
    await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-parts-toggle').click(), true`);
    await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'all'`);
  }
  const r = await p.evaluate(`({ cols: document.querySelectorAll('[data-module="calendar"] .cal-grid-main > .cal-grid-body').length, allday: document.querySelectorAll('[data-module="calendar"] .cal-allday-chip').length, blocks: document.querySelectorAll('[data-module="calendar"] .cal-block').length, hours: document.querySelectorAll('[data-module="calendar"] .cal-grid-hour').length })`);
  if (usedShowAll) {
    await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-parts-toggle').click(), true`);
    await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part !== 'all'`);
  }
  await p.evaluate(`document.querySelector('[data-module="calendar"] .expand-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'list'`);
  if (before !== 'list') throw new Error('collapsed view is ' + before);
  if (r.cols !== 3 || r.allday !== 1 || r.blocks !== 2 || r.hours < 8) throw new Error(JSON.stringify(r));
  return true;
});

// Expanded Calendar: "3 days | Month" toggle, month grid, day panel
const calMock = (days) => `(() => {
    if (window.__calMonthMock) return true;
    window.__calMonthMock = true;
    window.__calRangeReqs = [];
    const f = window.fetch;
    window.fetch = (u, o) => {
      if (!String(u).includes('api/calendar.php')) return f(u, o);
      const body = o && o.body ? JSON.parse(o.body) : {};
      window.__calRangeReqs.push({ start: body.start || null, end: body.end || null, span: body.span == null ? null : Number(body.span) });
      let out = ${JSON.stringify(days)};
      if (body.start && body.end) {
        out = [];
        for (let d = new Date(body.start + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= body.end; d.setUTCDate(d.getUTCDate() + 1)) {
          const date = d.toISOString().slice(0, 10);
          const known = ${JSON.stringify(days)}.find((x) => x.date === date);
          out.push(known || { date, label: '', weekday: '', events: [] });
        }
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'app', timezone: 'America/Los_Angeles', days: out }), { status: 200 }));
    };
    return true;
  })()`;
const monthDays = [
  { date: '2026-12-08', label: 'Today', weekday: 'Tue', events: [{ title: 'Holiday', location: '', allDay: true, start: null, end: null }, { title: 'Standup', location: '', allDay: false, start: '2026-12-08T09:00:00-08:00', end: '2026-12-08T09:30:00-08:00' }, { title: 'Review', location: '', allDay: false, start: '2026-12-08T14:00:00-08:00', end: '2026-12-08T15:00:00-08:00' }, { title: 'Gym', location: '', allDay: false, start: '2026-12-08T18:00:00-08:00', end: '2026-12-08T19:00:00-08:00' }] },
  { date: '2026-12-15', label: '', weekday: 'Tue', events: [{ title: 'Dentist', location: '', allDay: false, start: '2026-12-15T10:00:00-08:00', end: '2026-12-15T11:00:00-08:00' }] }];
const expandCalendar = async (p, on) => {
  await p.evaluate(`document.querySelector('[data-module="calendar"]').classList.contains('expanded') !== ${on} && document.querySelector('[data-module="calendar"] .expand-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"]').classList.contains('expanded') === ${on}`);
};
const clickView = (v) => `document.querySelector('[data-module="calendar"] .calendar-view-toggle .segmented-option[data-value="${v}"]').click(), true`;

check('calendar month: view toggle only when expanded; Month renders a 42-day grid for the 6-week range', async (p) => {
  await p.evaluate(calMock(monthDays));
  await expandCalendar(p, false);
  // Bypass the span cache filled by the earlier 3-day mock.
  await p.evaluate(`document.querySelector('[data-module="calendar"] .calendar-refresh').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-day[data-date="2026-12-08"] .cal-title')?.textContent?.includes('Holiday')`);
  if (await p.evaluate(`!!document.querySelector('[data-module="calendar"] .calendar-view-toggle')`)) throw new Error('view toggle shown on collapsed calendar');
  await expandCalendar(p, true);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .calendar-view-toggle')`);
  const opts = await p.evaluate(`[...document.querySelectorAll('[data-module="calendar"] .calendar-view-toggle .segmented-option')].map((b) => b.textContent)`);
  if (JSON.stringify(opts) !== JSON.stringify(['3 days', '2 weeks', 'Month'])) throw new Error('toggle options ' + JSON.stringify(opts));
  await p.evaluate(clickView('month'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'month'`);
  const r = await p.evaluate(`({ cells: document.querySelectorAll('[data-module="calendar"] .cal-month-day').length, first: document.querySelector('[data-module="calendar"] .cal-month-day')?.dataset.date, today: document.querySelectorAll('[data-module="calendar"] .cal-month-day.is-today').length, outside: document.querySelectorAll('[data-module="calendar"] .cal-month-day.is-outside').length, more: document.querySelector('[data-module="calendar"] .cal-month-day[data-date="2026-12-08"] .cal-month-more')?.textContent, evs: [...document.querySelectorAll('[data-module="calendar"] .cal-month-day[data-date="2026-12-08"] .cal-month-event')].map((e) => e.textContent.trim()) })`);
  const req = await p.evaluate(`window.__calRangeReqs.filter((x) => x.span)`);
  if (r.cells !== 42 || r.today !== 1 || r.outside < 1) throw new Error(JSON.stringify(r));
  if (new Date(r.first + 'T12:00:00Z').getUTCDay() !== 0) throw new Error('grid does not start on Sunday: ' + r.first);
  if (r.more !== '+1 more' || r.evs.length !== 3 || r.evs[0] !== 'Holiday') throw new Error('day cell events ' + JSON.stringify(r));
  if (!req.length) throw new Error('month view did not request a load span');
  if (![56, 180, 365].includes(req[0].span)) throw new Error('range span ' + JSON.stringify(req[0]));
  return true;
});

check('calendar month: prev/next stay inside the loaded window; clicking a day opens the hour-grid panel; × and Esc close it', async (p) => {
  const title = () => `document.querySelector('[data-module="calendar"] .cal-month-title').textContent`;
  const before = await p.evaluate(title());
  const nextBtn = `document.querySelector('[data-module="calendar"] .cal-month-next')`;
  const prevBtn = `document.querySelector('[data-module="calendar"] .cal-month-prev')`;
  if (await p.evaluate(`!${nextBtn}.disabled`)) {
    await p.evaluate(`${nextBtn}.click(), true`);
    await p.waitFor(`${title()} !== ${JSON.stringify(before)}`);
    const next = await p.evaluate(title());
    if (next === before) throw new Error('next did not change month');
    await p.evaluate(`${prevBtn}.click(), true`);
    await p.waitFor(`${title()} === ${JSON.stringify(before)}`);
  } else if (await p.evaluate(`!${prevBtn}.disabled`)) {
    await p.evaluate(`${prevBtn}.click(), true`);
    await p.waitFor(`${title()} !== ${JSON.stringify(before)}`);
    await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-today').click(), true`);
    await p.waitFor(`${title()} === ${JSON.stringify(before)}`);
  } else throw new Error('both month arrows locked on the current page');
  for (let i = 0; i < 8 && !(await p.evaluate(`${prevBtn}.disabled`)); i++) {
    const t = await p.evaluate(title());
    await p.evaluate(`${prevBtn}.click(), true`);
    await p.waitFor(`${title()} !== ${JSON.stringify(t)}`);
  }
  if (!(await p.evaluate(`${prevBtn}.disabled`))) throw new Error('previous month never locked');
  const stuck = await p.evaluate(title());
  await p.evaluate(`${prevBtn}.click(), true`);
  await new Promise((r) => setTimeout(r, 250));
  if ((await p.evaluate(title())) !== stuck) throw new Error('previous month moved past the loaded window');
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-today').click(), true`);
  await p.waitFor(`${title()} === ${JSON.stringify(before)}`);

  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-day[data-date="2026-12-08"]').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .cal-day-panel')`);
  const panel = await p.evaluate(`({ date: document.querySelector('[data-module="calendar"] .cal-day-panel').dataset.date, cols: document.querySelectorAll('[data-module="calendar"] .cal-day-panel .cal-grid-body').length, hours: document.querySelectorAll('[data-module="calendar"] .cal-day-panel .cal-grid-hour').length, blocks: document.querySelectorAll('[data-module="calendar"] .cal-day-panel .cal-block').length, allday: document.querySelectorAll('[data-module="calendar"] .cal-day-panel .cal-allday-chip').length, selected: document.querySelector('[data-module="calendar"] .cal-month-day.is-selected')?.dataset.date })`);
  if (panel.date !== '2026-12-08' || panel.cols !== 1 || panel.hours < 8 || panel.blocks !== 3 || panel.allday !== 1 || panel.selected !== '2026-12-08') throw new Error(JSON.stringify(panel));
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-day-next').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-day-panel')?.dataset.date === '2026-12-09'`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-day-close').click(), true`);
  await p.waitFor(`!document.querySelector('[data-module="calendar"] .cal-day-panel')`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-day[data-date="2026-12-15"]').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-day-panel')?.dataset.date === '2026-12-15'`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.waitFor(`!document.querySelector('[data-module="calendar"] .cal-day-panel')`);
  return true;
});

check('calendar load horizon: chevron extends the range, unloaded days are gray, and the next page stays locked', async (p) => {
  await p.evaluate(clickView('month'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'month'`);
  const inner = `document.querySelector('[data-module="calendar"] .card-inner')`;
  if (!(await p.evaluate(`!!document.querySelector('[data-module="calendar"] .cal-window-toggle')`))) throw new Error('missing load chevron');
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-window-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('#cal-window')`);
  const opts = await p.evaluate(`[...document.querySelectorAll('#cal-span option')].map((o) => o.value)`);
  if (JSON.stringify(opts) !== JSON.stringify(['56', '180', '365'])) throw new Error('span options ' + JSON.stringify(opts));
  const nextBtn = `document.querySelector('[data-module="calendar"] .cal-month-next')`;
  const title = () => `document.querySelector('[data-module="calendar"] .cal-month-title').textContent`;
  for (let i = 0; i < 14 && !(await p.evaluate(`${nextBtn}.disabled`)); i++) {
    const t = await p.evaluate(title());
    await p.evaluate(`${nextBtn}.click(), true`);
    await p.waitFor(`${title()} !== ${JSON.stringify(t)}`);
  }
  if (!(await p.evaluate(`${nextBtn}.disabled`))) throw new Error('next month never locked');
  const edge = await p.evaluate(`(() => {
    const root = ${inner};
    const through = root.dataset.loadedThrough;
    const from = root.dataset.loadedFrom;
    const cells = [...root.querySelectorAll('.cal-month-day')];
    const bad = cells.filter((c) => {
      const unloaded = c.dataset.date < from || c.dataset.date > through;
      const marked = c.classList.contains('is-unloaded');
      const events = c.querySelectorAll('.cal-month-event, .cal-month-more').length;
      return unloaded !== marked || (unloaded && (events > 0 || !c.disabled));
    }).map((c) => c.dataset.date);
    const last = cells[cells.length - 1]?.dataset.date || '';
    return { through, from, unloaded: cells.filter((c) => c.classList.contains('is-unloaded')).length, bad, last };
  })()`);
  if (!edge.through || !edge.from) throw new Error('missing loaded window ' + JSON.stringify(edge));
  if (edge.bad.length) throw new Error('unloaded cells ' + JSON.stringify(edge));
  if (edge.unloaded < 1 && edge.last !== edge.through) throw new Error('expected gray days at the edge ' + JSON.stringify(edge));
  const stuck = await p.evaluate(title());
  await p.evaluate(`${nextBtn}.click(), true`);
  await new Promise((r) => setTimeout(r, 250));
  if ((await p.evaluate(title())) !== stuck) throw new Error('next month moved past the loaded window');
  const before = edge.through;
  await p.evaluate(`(() => { const s = document.querySelector('#cal-span'); s.value = '365'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await p.waitFor(`${inner}.dataset.loadedThrough > ${JSON.stringify(before)}`);
  const after = await p.evaluate(`({ next: !${nextBtn}.disabled, unloaded: document.querySelectorAll('[data-module="calendar"] .cal-month-day.is-unloaded').length })`);
  if (!after.next && after.unloaded >= edge.unloaded) throw new Error('longer span did not unlock days ' + JSON.stringify(after));
  await p.evaluate(`(() => { const s = document.querySelector('#cal-span'); s.value = '56'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await p.waitFor(`${inner}.dataset.span === '56' && ${inner}.dataset.loadedThrough === ${JSON.stringify(before)}`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-window-toggle').click(), true`);
  await p.waitFor(`!document.querySelector('#cal-window')`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-today').click(), true`);
  return true;
});

check('calendar 2 weeks: renders 14 cells from Sunday, prev/next move 14 days, clicking a day opens the panel', async (p) => {
  await p.evaluate(clickView('weeks'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'weeks'`);
  const cells = `[...document.querySelectorAll('[data-module="calendar"] .cal-month-day')].map((c) => c.dataset.date)`;
  const first = await p.evaluate(cells);
  if (first.length !== 14) throw new Error('cells: ' + first.length);
  if (new Date(first[0] + 'T12:00:00Z').getUTCDay() !== 0) throw new Error('does not start on Sunday: ' + first[0]);
  const span = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
  if (span(first[0], first[13]) !== 13) throw new Error('not 14 consecutive days');
  const title = await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-title').textContent`);
  if (!/\d+\s+\u2013\s+/.test(title)) throw new Error('title: ' + title);
  const req = await p.evaluate(`window.__calRangeReqs`);
  if (!req.some((x) => x.span === 56 || x.span === 180 || x.span === 365)) throw new Error('no load span request: ' + JSON.stringify(req));
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-next').click(), true`);
  await p.waitFor(`${cells}[0] !== ${JSON.stringify(first[0])}`);
  let now = await p.evaluate(cells);
  if (span(first[0], now[0]) !== 14) throw new Error('next moved ' + span(first[0], now[0]));
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-prev').click(), true`);
  await p.waitFor(`${cells}[0] === ${JSON.stringify(first[0])}`);
  const target = first.includes('2026-12-08') ? '2026-12-08' : first[2];
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-day[data-date="${target}"]').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-day-panel')?.dataset.date === '${target}'`);
  const panel = await p.evaluate(`({ cols: document.querySelectorAll('[data-module="calendar"] .cal-day-panel .cal-grid-body').length, hours: document.querySelectorAll('[data-module="calendar"] .cal-day-panel .cal-grid-hour').length, selected: document.querySelector('[data-module="calendar"] .cal-month-day.is-selected')?.dataset.date })`);
  if (panel.cols !== 1 || panel.hours < 8 || panel.selected !== target) throw new Error(JSON.stringify(panel));
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-day-close').click(), true`);
  await p.waitFor(`!document.querySelector('[data-module="calendar"] .cal-day-panel')`);
  return true;
});

check('calendar 2 weeks: compact day cells match the Month cell height and 3-event cap', async (p) => {
  const measure = `(() => {
    const cell = document.querySelector('[data-module="calendar"] .cal-month-day[data-date="2026-12-08"]');
    return { h: Math.round(cell.getBoundingClientRect().height), minH: getComputedStyle(cell).minHeight,
      evs: cell.querySelectorAll('.cal-month-event').length, more: cell.querySelector('.cal-month-more')?.textContent || null };
  })()`;
  await p.evaluate(clickView('weeks'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'weeks'`);
  // The busy day (Dec 8) may be before the current 2-week window; step back until it shows.
  const hasBusy = `!!document.querySelector('[data-module="calendar"] .cal-month-day[data-date="2026-12-08"]')`;
  for (let i = 0; i < 4 && !(await p.evaluate(hasBusy)); i++) {
    await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-prev').click(), true`);
    await new Promise((r) => setTimeout(r, 400));
  }
  const weeks = await p.evaluate(measure);
  await p.evaluate(clickView('month'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'month'`);
  const month = await p.evaluate(measure);
  if (weeks.h !== month.h || weeks.minH !== month.minH) throw new Error('cell height differs ' + JSON.stringify({ weeks, month }));
  if (weeks.evs !== 3 || weeks.more !== '+1 more') throw new Error('2-week cell events ' + JSON.stringify(weeks));
  if (month.evs !== weeks.evs || month.more !== weeks.more) throw new Error('event cap differs ' + JSON.stringify({ weeks, month }));
  await p.evaluate(clickView('weeks'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'weeks'`);
  return true;
});

check('calendar 2 weeks: view choice persists across reload', async (p) => {
  const src = '(() => {' + calMock(monthDays) + '})();';
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: src });
  await p.reload();
  await p.waitFor(`document.querySelector('[data-module="calendar"]').classList.contains('expanded') && document.querySelector('[data-module="calendar"] .card-inner')?.dataset.calendar === 'ready'`, 20000);
  const view = await p.evaluate(`document.querySelector('[data-module="calendar"] .card-inner').dataset.view`);
  if (view !== 'weeks') throw new Error('view after reload: ' + view);
  const n = await p.evaluate(`document.querySelectorAll('[data-module="calendar"] .cal-month-day').length`);
  if (n !== 14) throw new Error('cells after reload: ' + n);
  await p.evaluate(clickView('days'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'grid'`);
  return true;
});

check('calendar month: view choice persists across reload', async (p) => {
  await expandCalendar(p, true);
  await p.evaluate(clickView('month'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'month'`);
  // Re-install the mocked calendar before the page scripts run (the mock is lost on reload).
  const src = '(() => {' + calMock(monthDays) + '})();';
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: src });
  await p.reload();
  await p.waitFor(`document.querySelector('[data-module="calendar"]').classList.contains('expanded') && document.querySelector('[data-module="calendar"] .card-inner')?.dataset.calendar === 'ready'`, 20000);
  const view = await p.evaluate(`document.querySelector('[data-module="calendar"] .card-inner').dataset.view`);
  if (view !== 'month') throw new Error('view after reload: ' + view);
  await p.evaluate(clickView('days'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'grid'`);
  await expandCalendar(p, false);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'list'`);
  return true;
});

// News thumbnails: hero for the top story with an image, square thumbnails / favicon tiles for the rest
// Expanded 3-day grid split into parts of the day
const partDays = [
  { date: '2026-12-08', label: 'Today', weekday: 'Tue', events: [
    { title: 'All-day thing', location: '', allDay: true, start: null, end: null },
    { title: 'Early call', location: '', allDay: false, start: '2026-12-08T06:00:00-08:00', end: '2026-12-08T06:30:00-08:00' },
    { title: 'Standup', location: '', allDay: false, start: '2026-12-08T09:00:00-08:00', end: '2026-12-08T09:30:00-08:00' },
    { title: 'Late lunch', location: '', allDay: false, start: '2026-12-08T11:30:00-08:00', end: '2026-12-08T12:30:00-08:00' },
    { title: 'Review', location: '', allDay: false, start: '2026-12-08T14:00:00-08:00', end: '2026-12-08T15:00:00-08:00' },
    { title: 'Wrap-up', location: '', allDay: false, start: '2026-12-08T17:00:00-08:00', end: '2026-12-08T17:30:00-08:00' }] },
  { date: '2026-12-09', label: 'Tomorrow', weekday: 'Wed', events: [
    { title: 'Gym', location: '', allDay: false, start: '2026-12-09T18:00:00-08:00', end: '2026-12-09T19:00:00-08:00' },
    { title: 'Movie', location: '', allDay: false, start: '2026-12-09T20:00:00-08:00', end: '2026-12-09T22:00:00-08:00' }] },
  { date: '2026-12-10', label: 'Day after tomorrow', weekday: 'Thu', events: [
    { title: 'Dinner', location: '', allDay: false, start: '2026-12-10T19:00:00-08:00', end: '2026-12-10T20:00:00-08:00' },
    { title: 'Brunch', location: '', allDay: false, start: '2026-12-10T10:00:00-08:00', end: '2026-12-10T11:00:00-08:00' }] }];
// Expected timed counts across the 3 days: Overnight 1 (Early call 6 AM), Morning 3 (Standup, Late lunch spans noon, Brunch),
// Afternoon 3 (Late lunch, Review, Wrap-up at 5 PM), Evening 3 (Gym 6 PM, Movie, Dinner).
const partState = `(() => {
  const root = document.querySelector('[data-module="calendar"] .cal-parts');
  const txt = (sel) => document.querySelector('[data-module="calendar"] ' + sel)?.textContent.trim() || null;
  const jumps = (sel) => [...document.querySelectorAll('[data-module="calendar"] ' + sel + ' .cal-part-nav')].map((b) => ({ text: b.textContent.trim(), part: b.dataset.part, far: b.classList.contains('is-far'), font: parseFloat(getComputedStyle(b).fontSize), h: Math.round(b.getBoundingClientRect().height) }));
  return { part: root?.dataset.part, above: jumps('.cal-parts-bar-top'), below: jumps('.cal-parts-bar-bottom'), toggle: txt('.cal-parts-toggle'),
    hours: [...document.querySelectorAll('[data-module="calendar"] .cal-grid-hour')].map((e) => e.textContent),
    blocks: [...document.querySelectorAll('[data-module="calendar"] .cal-block .cal-block-title')].map((e) => e.textContent),
    allday: document.querySelectorAll('[data-module="calendar"] .cal-allday-chip').length,
    bodyH: Math.round(document.querySelector('[data-module="calendar"] .cal-grid-body')?.getBoundingClientRect().height || 0) };
})()`;
const partInstall = '(() => {' + calMock(partDays).replace('window.__calMonthMock', 'window.__calPartMock')
  .replace("if (!String(u).includes('api/calendar.php')) return f(u, o);", "if (!String(u).includes('api/calendar.php') || localStorage.getItem('dh.test.partMock') !== '1') return f(u, o);") + '})();';

check('calendar parts of day: all 4 parts listed as jump targets with counts; far parts smaller; jump to a far part; nothing above Overnight or below Evening', async (p) => {
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: partInstall });
  await p.evaluate(partInstall);
  await p.evaluate(`(async () => { localStorage.setItem('dh.test.partMock', '1'); await window.dh.db.delete('settings', 'calendar.dayPart'); return true; })()`);
  await expandCalendar(p, true);
  await p.reload(); // reset in-memory part state and apply the mock
  await p.waitFor(`document.querySelector('[data-module="calendar"]').classList.contains('expanded') && !!document.querySelector('[data-module="calendar"] .calendar-view-toggle')`, 20000);
  await p.evaluate(clickView('days'));
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .cal-parts')`, 20000);
  // Default: the part containing the current time.
  const hr = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Los_Angeles' }).format(new Date())) % 24;
  const expected = hr < 7 ? 'overnight' : hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening';
  let st = await p.evaluate(partState);
  if (st.part !== expected) throw new Error(`default part ${st.part}, expected ${expected} (hour ${hr})`);
  const jump = (part) => `document.querySelector('[data-module="calendar"] .cal-part-nav[data-part="${part}"]').click(), true`;
  const texts = (list) => list.map((j) => j.text).join(' | ');
  // Jump straight to Overnight (may be a far part).
  if (st.part !== 'overnight') {
    await p.evaluate(jump('overnight'));
    await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'overnight'`);
    st = await p.evaluate(partState);
  }
  // Overnight: nothing above; below Morning (adjacent, normal), Afternoon and Evening (far, smaller).
  if (st.part !== 'overnight' || st.above.length !== 0) throw new Error('overnight: ' + JSON.stringify(st));
  if (texts(st.below) !== 'Morning (3) | Afternoon (3) | Evening (3)') throw new Error('overnight below: ' + texts(st.below));
  if (st.below.map((b) => b.far).join(',') !== 'false,true,true') throw new Error('overnight far flags: ' + JSON.stringify(st.below));
  if (!(st.below[1].font < st.below[0].font && st.below[1].h < st.below[0].h)) throw new Error('far parts not smaller: ' + JSON.stringify(st.below));
  if (st.hours.join(',') !== '12 AM,1 AM,2 AM,3 AM,4 AM,5 AM,6 AM') throw new Error('overnight hours ' + JSON.stringify(st.hours));
  if (st.allday !== 1) throw new Error('all-day band missing');
  if (st.blocks.join(',') !== 'Early call') throw new Error('overnight blocks ' + st.blocks.join(','));
  // Jump to the far Evening part directly.
  await p.evaluate(jump('evening'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'evening'`);
  st = await p.evaluate(partState);
  if (texts(st.above) !== 'Overnight (1) | Morning (3) | Afternoon (3)' || st.below.length !== 0) throw new Error('evening jumps: ' + JSON.stringify({ a: st.above, b: st.below }));
  if (st.above.map((b) => b.far).join(',') !== 'true,true,false') throw new Error('evening far flags: ' + JSON.stringify(st.above));
  if (!(st.above[0].font < st.above[2].font && st.above[0].h < st.above[2].h)) throw new Error('far parts not smaller: ' + JSON.stringify(st.above));
  if (st.hours.join(',') !== '6 PM,7 PM,8 PM,9 PM,10 PM,11 PM') throw new Error('evening hours ' + JSON.stringify(st.hours));
  // Adjacent jump to Morning.
  await p.evaluate(jump('morning'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'morning'`);
  st = await p.evaluate(partState);
  if (texts(st.above) !== 'Overnight (1)' || texts(st.below) !== 'Afternoon (3) | Evening (3)') throw new Error('morning jumps: ' + JSON.stringify({ a: st.above, b: st.below }));
  if (st.above[0].far || st.below[0].far || !st.below[1].far) throw new Error('morning far flags: ' + JSON.stringify({ a: st.above, b: st.below }));
  if (st.hours.join(',') !== '7 AM,8 AM,9 AM,10 AM,11 AM') throw new Error('morning hours ' + JSON.stringify(st.hours));
  const morningBlocks = st.blocks.slice().sort().join(',');
  if (morningBlocks !== 'Brunch,Late lunch,Standup') throw new Error('morning blocks ' + morningBlocks);
  await p.evaluate(jump('afternoon'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'afternoon'`);
  st = await p.evaluate(partState);
  if (texts(st.above) !== 'Overnight (1) | Morning (3)' || texts(st.below) !== 'Evening (3)') throw new Error('afternoon jumps: ' + JSON.stringify({ a: st.above, b: st.below }));
  if (!st.above[0].far || st.above[1].far || st.below[0].far) throw new Error('afternoon far flags: ' + JSON.stringify({ a: st.above, b: st.below }));
  if (st.hours.join(',') !== '12 PM,1 PM,2 PM,3 PM,4 PM,5 PM') throw new Error('afternoon hours ' + JSON.stringify(st.hours));
  await p.evaluate(jump('evening'));
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'evening'`);
  return true;
});

check('calendar parts of day: Show all expands to the full 24-hour day; Show less returns; part choice persists', async (p) => {
  let st = await p.evaluate(partState);
  if (st.part !== 'evening' || st.toggle !== 'Show all') throw new Error('start: ' + JSON.stringify(st));
  const partH = st.bodyH;
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-parts-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'all'`);
  st = await p.evaluate(partState);
  if (st.toggle !== 'Show less' || st.above.length !== 0 || st.below.length !== 0) throw new Error('show all controls: ' + JSON.stringify(st));
  if (st.hours.length !== 24 || st.hours[0] !== '12 AM' || st.hours[23] !== '11 PM') throw new Error('show all hours ' + st.hours.length);
  if (st.bodyH <= partH) throw new Error(`show all not taller: ${st.bodyH} vs ${partH}`);
  if (st.blocks.length !== 9) throw new Error('show all blocks ' + st.blocks.length);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-parts-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'evening'`);
  // Pick Morning and reload: the saved part is restored (same day).
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-part-nav[data-part="afternoon"]').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'afternoon'`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-part-nav[data-part="morning"]').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'morning'`);
  const saved = await p.evaluate(`window.dh.db.getSetting('calendar.dayPart', null)`);
  if (!saved || saved.part !== 'morning') throw new Error('saved: ' + JSON.stringify(saved));
  await p.reload();
  await p.waitFor(`document.querySelector('[data-module="calendar"]').classList.contains('expanded') && !!document.querySelector('[data-module="calendar"] .cal-parts')`, 20000);
  st = await p.evaluate(partState);
  if (st.part !== 'morning') throw new Error('part after reload: ' + st.part);
  // Show all is saved too.
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-parts-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'all'`);
  await p.reload();
  await p.waitFor(`document.querySelector('[data-module="calendar"]').classList.contains('expanded') && !!document.querySelector('[data-module="calendar"] .cal-parts')`, 20000);
  st = await p.evaluate(partState);
  if (st.part !== 'all') throw new Error('show all after reload: ' + st.part);
  await p.evaluate(`(async () => { localStorage.removeItem('dh.test.partMock'); await window.dh.db.delete('settings', 'calendar.dayPart'); return true; })()`);
  await expandCalendar(p, false);
  // Let the page-load entrance animation finish so later size checks aren't measured mid-scale.
  await p.waitFor(`!document.getElementById('grid').classList.contains('is-entering')`, 5000);
  return true;
});

check('news thumbnails: uniform square thumbnails, broken image falls back to the favicon tile, hover shows a preview', async (p) => {
  const px = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  const icon = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  const now = Date.now();
  const items = [
    { title: 'No image first', link: 'https://news.google.com/rss/articles/a', source: 'Alpha', published: now, image: null, sourceIcon: icon },
    { title: 'Image story', link: 'https://news.google.com/rss/articles/b', source: 'Bravo', published: now, image: px, sourceIcon: icon },
    { title: 'Broken image story', link: 'https://news.google.com/rss/articles/c', source: 'Charlie', published: now, image: 'data:image/png;base64,bm90LWFuLWltYWdl', sourceIcon: icon },
    { title: 'Good thumb story', link: 'https://news.google.com/rss/articles/d', source: 'Delta', published: now, image: px, sourceIcon: icon }];
  await p.evaluate(`(() => {
    const f = window.fetch;
    window.fetch = (u, o) => String(u).includes('api/news.php')
      ? Promise.resolve(new Response(JSON.stringify({ ok: true, topic: '', items: ${JSON.stringify(items)} }), { status: 200 }))
      : f(u, o);
    localStorage.removeItem('dh.news.pins');
    window.dh.shell.refresh('news');
    return true;
  })()`);
  await p.waitFor(`document.querySelectorAll('[data-module="news"] .headlines .news-thumb-square').length === 4`);
  await p.waitFor(`document.querySelectorAll('[data-module="news"] .headlines .news-thumb.is-icon').length >= 2`, 10000);
  const r = await p.evaluate(`(() => {
    const n = document.querySelector('[data-module="news"]');
    const rows = [...n.querySelectorAll('.headlines > li')];
    const sizes = [...n.querySelectorAll('.news-thumb')].map((t) => { const b = t.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height); });
    return {
      hero: !!n.querySelector('.news-hero'),
      rows: rows.map((li) => li.querySelector('.headline-title').textContent),
      thumbs: rows.map((li) => { const t = li.querySelector('.news-thumb-square'); return t ? (t.classList.contains('is-icon') ? 'icon' : 'image') : 'none'; }),
      sizes: [...new Set(sizes)],
      lazy: [...n.querySelectorAll('.news-thumb img')].every((i) => i.getAttribute('loading') === 'lazy' && i.getAttribute('referrerpolicy') === 'no-referrer'),
    };
  })()`);
  if (r.hero) throw new Error('hero still rendered');
  if (JSON.stringify(r.rows) !== JSON.stringify(['No image first', 'Image story', 'Broken image story', 'Good thumb story'])) throw new Error('rows: ' + JSON.stringify(r.rows));
  if (JSON.stringify(r.thumbs) !== JSON.stringify(['icon', 'image', 'icon', 'image'])) throw new Error('thumbs: ' + JSON.stringify(r.thumbs));
  if (JSON.stringify(r.sizes) !== JSON.stringify(['64x64'])) throw new Error('thumbnail sizes: ' + JSON.stringify(r.sizes));
  if (!r.lazy) throw new Error('thumbnails not lazy/no-referrer');

  const center = (sel) => `(() => { const t = document.querySelector('${sel}'); t.scrollIntoView({ block: 'center' }); const b = t.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`;
  const move = (pt) => p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
  // Hover a real image thumbnail: preview appears after the delay.
  await move(await p.evaluate(center('[data-module="news"] .headlines > li:nth-child(2) .news-thumb')));
  await p.waitFor(`!!document.querySelector('.news-preview')`, 3000);
  const pv = await p.evaluate(`(() => { const b = document.querySelector('.news-preview').getBoundingClientRect(); return { w: Math.round(b.width), inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight }; })()`);
  if (pv.w !== 320 || !pv.inside) throw new Error('preview: ' + JSON.stringify(pv));
  await move({ x: 5, y: 5 });
  await p.waitFor(`!document.querySelector('.news-preview')`, 3000);
  // Hover a favicon tile: no preview.
  await move(await p.evaluate(center('[data-module="news"] .headlines > li:nth-child(1) .news-thumb')));
  await new Promise((res) => setTimeout(res, 500));
  if (await p.evaluate(`!!document.querySelector('.news-preview')`)) throw new Error('preview shown for favicon tile');
  await move({ x: 5, y: 5 });
  return true;
});

// News pins: pin popover shows the type, switching asks for confirmation, Cancel/Confirm, persistence
check('news pins: popover shows type; switch asks to confirm; Cancel keeps type; Confirm changes it and persists', async (p) => {
  const pins = [{ title: 'Pinned smoke story', link: 'https://news.google.com/rss/articles/pin-smoke', source: 'Smoke', published: Date.now(), pinnedAt: Date.now(), pinnedUntil: Date.now() + 20 * 3600000 }];
  await p.evaluate(`localStorage.setItem('dh.news.pins', ${JSON.stringify(JSON.stringify(pins))}); window.dh.shell.refresh('news'); true`);
  await p.waitFor(`!!document.querySelector('[data-module="news"] .is-pin-tile')`, 20000);
  const stored = () => `JSON.parse(localStorage.getItem('dh.news.pins') || '[]')[0]`;
  const popText = () => `(document.querySelector('.pin-type-popover')?.innerText || '')`;
  const openTile = async () => {
    await p.evaluate(`(() => { const t = document.querySelector('[data-module="news"] .is-pin-tile'); const b = t.getBoundingClientRect(); t.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: b.left + b.width - 60, clientY: b.top + b.height / 2 })); return true; })()`);
    await p.waitFor(`!!document.querySelector('.pin-type-popover .pin-pop')`);
  };
  const tileBadge = () => `document.querySelector('[data-module="news"] .is-pin-tile .pin-kind')?.textContent`;

  if ((await p.evaluate(tileBadge())) !== '24h') throw new Error('initial badge: ' + await p.evaluate(tileBadge()));
  await openTile();
  let txt = await p.evaluate(popText());
  if (!/Pinned for 24h · expires in \d+h/.test(txt) || !txt.includes('Switch to permanent') || !txt.includes('Unpin')) throw new Error('popover: ' + txt);

  // Switch -> confirm step; Cancel keeps 24h.
  await p.evaluate(`document.querySelector('.pin-pop-switch').click(), true`);
  await p.waitFor(`!!document.querySelector('.pin-pop-confirm')`);
  txt = await p.evaluate(popText());
  if (!txt.includes('Switch this pin to permanent?')) throw new Error('confirm text: ' + txt);
  await p.evaluate(`document.querySelector('.pin-pop-cancel').click(), true`);
  await p.waitFor(`!!document.querySelector('.pin-pop-switch')`);
  let st = await p.evaluate(stored());
  if (!st.pinnedUntil) throw new Error('Cancel changed the pin');

  // Confirm -> permanent.
  await p.evaluate(`document.querySelector('.pin-pop-switch').click(), true`);
  await p.waitFor(`!!document.querySelector('.pin-pop-confirm')`);
  await p.evaluate(`document.querySelector('.pin-pop-confirm').click(), true`);
  await p.waitFor(`!document.querySelector('.pin-type-popover')`);
  await p.waitFor(`${tileBadge()} === 'Permanent'`);
  st = await p.evaluate(stored());
  if (st.pinnedUntil) throw new Error('Confirm did not make it permanent');

  // Reload: still permanent; switch back to 24h starts a fresh ~24h timer.
  await p.reload();
  await p.waitFor(`!!document.querySelector('[data-module="news"] .is-pin-tile')`, 20000);
  if ((await p.evaluate(tileBadge())) !== 'Permanent') throw new Error('type not persisted: ' + await p.evaluate(tileBadge()));
  await openTile();
  txt = await p.evaluate(popText());
  if (!txt.includes('Pinned permanently') || !txt.includes('Switch to 24h')) throw new Error('permanent popover: ' + txt);
  await p.evaluate(`document.querySelector('.pin-pop-switch').click(), true`);
  await p.waitFor(`!!document.querySelector('.pin-pop-confirm')`);
  await p.evaluate(`document.querySelector('.pin-pop-confirm').click(), true`);
  await p.waitFor(`${tileBadge()} === '24h'`);
  st = await p.evaluate(stored());
  const left = (st.pinnedUntil - Date.now()) / 3600000;
  if (!(left > 23.9 && left <= 24.01)) throw new Error('24h timer not fresh: ' + left);

  // Esc closes the popover.
  await openTile();
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.waitFor(`!document.querySelector('.pin-type-popover')`);
  await p.evaluate(`localStorage.removeItem('dh.news.pins'), true`);
  return true;
});

// Multiple calendars: colors, enable toggle, delete confirmation, migration from the old single URL
const multiMock = `(() => {
    if (window.__multiMock) return true;
    window.__multiMock = true;
    const f = window.fetch;
    window.fetch = (u, o) => {
      if (!String(u).includes('api/calendar.php')) return f(u, o);
      const body = o && o.body ? JSON.parse(o.body) : {};
      const cals = body.calendars || [];
      const mk = (date, label, weekday, events) => ({ date, label, weekday, events });
      const evs = {
        work: { title: 'Work standup', location: '', allDay: false, start: '2026-12-08T09:00:00-08:00', end: '2026-12-08T09:30:00-08:00', calendarId: 'work' },
        home: { title: 'Home dinner', location: '', allDay: false, start: '2026-12-08T18:00:00-08:00', end: '2026-12-08T19:00:00-08:00', calendarId: 'home' },
      };
      const events = cals.map((c) => evs[c.id]).filter(Boolean);
      const days = [mk('2026-12-08', 'Today', 'Tue', events), mk('2026-12-09', 'Tomorrow', 'Wed', []), mk('2026-12-10', 'Day after tomorrow', 'Thu', [])];
      return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'app', timezone: 'America/Los_Angeles', days, calendars: cals.map((c) => ({ id: c.id, ok: true })) }), { status: 200 }));
    };
    return true;
  })()`;
const twoCals = [
  { id: 'work', name: 'Work', url: 'https://calendar.google.com/calendar/ical/work/private-aaaaaaaaaaaaaaaaaaaa/basic.ics', color: '#3b6fd8', enabled: true },
  { id: 'home', name: 'Home', url: 'https://calendar.google.com/calendar/ical/home/private-bbbbbbbbbbbbbbbbbbbb/basic.ics', color: '#c8503f', enabled: true }];
const seedCals = (list) => `(async () => { await window.dh.db.delete('settings', 'calendar.icsUrl'); await window.dh.db.setSetting('calendar.calendars', ${JSON.stringify(list)}); await window.dh.shell.refresh('calendar'); return true; })()`;
const eventColors = `(() => { const out = {}; for (const li of document.querySelectorAll('[data-module="calendar"] .cal-event')) out[li.dataset.calendar] = getComputedStyle(li).borderLeftColor; return out; })()`;
const openGear = async (p) => {
  await p.evaluate(`(() => { const g = document.querySelector('[data-module="calendar"] .calendar-gear'); if (g.getAttribute('aria-expanded') !== 'true') g.click(); return true; })()`);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .calendar-manage') && !document.querySelector('[data-module="calendar"] .calendar-manage').hidden`);
};

check('multiple calendars: events from both calendars render in distinct colors; disabling one hides its events and survives reload', async (p) => {
  await p.evaluate(multiMock);
  await p.evaluate(seedCals(twoCals));
  await p.waitFor(`document.querySelectorAll('[data-module="calendar"] .cal-event').length === 2`);
  const colors = await p.evaluate(eventColors);
  if (!colors.work || !colors.home || colors.work === colors.home) throw new Error('colors: ' + JSON.stringify(colors));
  await openGear(p);
  const rows = await p.evaluate(`[...document.querySelectorAll('[data-module="calendar"] .cal-manage-row')].map((r) => ({ id: r.dataset.id, name: r.querySelector('.cal-manage-name').value, url: r.querySelector('.cal-manage-url').textContent, on: r.querySelector('.cal-switch').getAttribute('aria-checked') }))`);
  if (rows.length !== 2 || rows.some((r) => r.url.includes('private-'))) throw new Error('manage rows: ' + JSON.stringify(rows));
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-manage-row[data-id="home"] .cal-switch').click(), true`);
  await p.waitFor(`document.querySelectorAll('[data-module="calendar"] .cal-event').length === 1`);
  const after = await p.evaluate(`[...document.querySelectorAll('[data-module="calendar"] .cal-event')].map((li) => li.dataset.calendar)`);
  if (JSON.stringify(after) !== JSON.stringify(['work'])) throw new Error('after disable: ' + JSON.stringify(after));
  const src = '(() => {' + multiMock + '})();';
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: src });
  await p.reload();
  await p.waitFor(`document.querySelectorAll('[data-module="calendar"] .cal-event').length >= 1`, 20000);
  const reloaded = await p.evaluate(`[...document.querySelectorAll('[data-module="calendar"] .cal-event')].map((li) => li.dataset.calendar)`);
  if (JSON.stringify(reloaded) !== JSON.stringify(['work'])) throw new Error('after reload: ' + JSON.stringify(reloaded));
  const saved = await p.evaluate(`window.dh.db.getSetting('calendar.calendars', [])`);
  if (saved.find((c) => c.id === 'home').enabled !== false) throw new Error('disabled state not saved');
  return true;
});

check('multiple calendars: delete asks for confirmation; Cancel keeps it; Confirm removes it', async (p) => {
  await openGear(p);
  const count = () => `document.querySelectorAll('[data-module="calendar"] .cal-manage-row').length`;
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-manage-row[data-id="home"] .cal-manage-delete').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .cal-manage-confirm[data-id="home"]')`);
  const q = await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-manage-confirm').innerText`);
  if (!q.includes('Delete “Home”?')) throw new Error('confirm text: ' + q);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-delete-cancel').click(), true`);
  await p.waitFor(`!document.querySelector('[data-module="calendar"] .cal-manage-confirm')`);
  if ((await p.evaluate(count())) !== 2) throw new Error('Cancel deleted a calendar');
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-manage-row[data-id="home"] .cal-manage-delete').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .cal-manage-confirm[data-id="home"]')`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-delete-confirm').click(), true`);
  await p.waitFor(`${count()} === 1`);
  const saved = await p.evaluate(`window.dh.db.getSetting('calendar.calendars', [])`);
  if (saved.length !== 1 || saved[0].id !== 'work') throw new Error('saved after delete: ' + JSON.stringify(saved));
  return true;
});

check('multiple calendars: old single icsUrl migrates into the first calendar and the old key is removed', async (p) => {
  await p.evaluate(`(async () => { await window.dh.db.delete('settings', 'calendar.calendars'); await window.dh.db.setSetting('calendar.icsUrl', 'https://calendar.google.com/calendar/ical/legacy/private-cccccccccccccccccccc/basic.ics'); await window.dh.shell.refresh('calendar'); return true; })()`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.calendar === 'ready'`);
  const list = await p.evaluate(`window.dh.db.getSetting('calendar.calendars', null)`);
  const old = await p.evaluate(`window.dh.db.getSetting('calendar.icsUrl', null)`);
  if (!Array.isArray(list) || list.length !== 1 || list[0].name !== 'My calendar' || list[0].enabled !== true || !list[0].url.includes('/legacy/')) throw new Error('migrated list: ' + JSON.stringify(list));
  if (old !== null) throw new Error('old key still present');
  await p.evaluate(`(async () => { await window.dh.db.delete('settings', 'calendar.calendars'); return true; })()`);
  return true;
});

// Flashcards: "Open all (N)" modal in the 3-tile review layout
check('flashcards tiles: "Open all (N)" opens a scrollable modal with every tile; same tile behavior; Esc closes it and returns focus', async (p) => {
  const key = async (k, code, vk) => {
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fc = '[data-module="flashcards"]';
  const pref = await p.evaluate(`window.dh.db.getSetting('flashcards.reviewDisplay', 'single')`);
  // An earlier check may have left a review running; end it to get back to the deck list.
  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  await p.evaluate(`(async () => { await window.dh.db.setSetting('flashcards.reviewDisplay', 'tiles'); await window.dh.shell.refresh('flashcards'); return true; })()`);
  await p.waitFor(`!!document.querySelector('${fc} .start-review')`);
  await sleep(300);
  await p.evaluate(`document.querySelector('${fc} .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .review-tiles')`);
  const btn = await p.evaluate(`({ label: document.querySelector('${fc} .open-all-tiles')?.textContent.trim(), cardTiles: document.querySelectorAll('${fc} .review-tiles .review-tile').length })`);
  const n = Number((btn.label || '').match(/\((\d+)\)/)?.[1]);
  if (btn.cardTiles !== 3 || !(n > 3) || btn.label !== `Open all (${n})`) throw new Error('open all button: ' + JSON.stringify(btn));
  await p.evaluate(`document.querySelector('${fc} .open-all-tiles').click(), true`);
  await p.waitFor(`!!document.querySelector('dialog.tiles-modal[open]')`);
  const m = await p.evaluate(`({
    title: document.querySelector('.tiles-modal-title').textContent, tiles: document.querySelectorAll('.tiles-modal .review-tile').length,
    focusClose: document.activeElement.classList.contains('tiles-modal-close'), lock: document.body.classList.contains('has-modal'),
    scrollable: ['auto', 'scroll'].includes(getComputedStyle(document.querySelector('.tiles-modal-body')).overflowY),
  })`);
  if (m.title !== `All tiles (${n})` || m.tiles !== n || !m.focusClose || !m.lock || !m.scrollable) throw new Error('modal: ' + JSON.stringify(m));
  // Same tile behavior: step a modal tile to the back.
  await p.evaluate(`document.querySelectorAll('.tiles-modal .review-tile')[0].querySelector('.tile-next').click(), true`);
  await p.waitFor(`document.querySelectorAll('.tiles-modal .review-tile')[0].classList.contains('is-face-back')`);
  await key('Escape', 'Escape', 27);
  await p.waitFor(`!document.querySelector('dialog.tiles-modal')`);
  await sleep(300);
  const after = await p.evaluate(`({ lock: document.body.classList.contains('has-modal'), focusOpenAll: document.activeElement.classList.contains('open-all-tiles'), stillReview: !!document.querySelector('${fc} .review-tiles') })`);
  if (after.lock || !after.focusOpenAll || !after.stillReview) throw new Error('after Esc: ' + JSON.stringify(after));
  // Backdrop click closes it too.
  await p.evaluate(`document.querySelector('${fc} .open-all-tiles').click(), true`);
  await p.waitFor(`!!document.querySelector('dialog.tiles-modal[open]')`);
  await p.evaluate(`(() => { const d = document.querySelector('dialog.tiles-modal'); const r = d.getBoundingClientRect(); d.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + 4, clientY: r.top + 4 })); return true; })()`);
  await p.waitFor(`!document.querySelector('dialog.tiles-modal')`);
  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  await p.evaluate(`(async () => { await window.dh.db.setSetting('flashcards.reviewDisplay', ${JSON.stringify(pref)}); return true; })()`);
  return true;
});

check('Archived groups and moving cards/checkers preserve data across reload', async (p) => {
  await p.reload();
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .deck-list')`);
  const ids = await p.evaluate(`(async () => {
    const db = window.dh.db;
    const decks = await db.getAll('decks');
    const archive = decks.find(d => d.name === 'Archived');
    await db.put('decks', { id: 'smoke-move-deck', name: 'Move test' });
    await db.put('cards', { id: 'smoke-move-card', deckId: 'smoke-move-deck', front: 'Move me', back: 'Preserve me', reps: 4, due: 123, interval: 6, ease: 2.7 });
    await db.put('sites', { id: 'smoke-move-site', title: 'Move checker', kind: 'text', text: 'Move checker', categoryId: 'default', interval: { n: 1, unit: 'days' }, createdAt: 1, logs: [{ id: 'kept', at: 2, source: 'manual' }] });
    await window.dh.shell.refresh('flashcards');
    await window.dh.shell.refresh('sites');
    return { archive: archive.id };
  })()`);
  await p.waitFor(`!!document.querySelector('.deck-row[data-deck-id="smoke-move-deck"]')`);
  await p.evaluate(`document.querySelector('.deck-row[data-deck-id="smoke-move-deck"] button').click(), true`);
  await p.evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent === 'Manage cards').click(), true`);
  await p.waitFor(`!!document.querySelector('.move-card')`);
  await p.evaluate(`document.querySelector('.move-card').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .move-form')`);
  await p.evaluate(`(() => { const f = document.querySelector('[data-module="flashcards"] .move-form'); f.elements.destination.value = ${JSON.stringify(ids.archive)}; f.requestSubmit(); return true; })()`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .manage-empty')`);
  await p.evaluate(`document.querySelector('tr[data-id="smoke-move-site"] .checker-more').click(), true`);
  await p.evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent === 'Move to category…').click(), true`);
  await p.waitFor(`!!document.querySelector('.checker-move .move-form')`);
  await p.evaluate(`(() => { const f = document.querySelector('.checker-move .move-form'); f.elements.destination.value = 'archived'; f.requestSubmit(); return true; })()`);
  await p.waitFor(`!!document.querySelector('.checkers-group.is-archived tr[data-id="smoke-move-site"]')`);
  await p.reload();
  await p.waitFor(`!!document.querySelector('.checkers-group.is-archived') && !!document.querySelector('.deck-row.is-archived')`);
  const result = await p.evaluate(`(async () => ({
    card: await window.dh.db.get('cards', 'smoke-move-card'),
    site: await window.dh.db.get('sites', 'smoke-move-site'),
    firstDeck: document.querySelector('.deck-row').classList.contains('is-archived'),
    groups: [...document.querySelectorAll('.checkers-group')].map(g => g.dataset.category),
    late: document.querySelector('.checkers-summary').textContent.includes('Move checker'),
    cardWeight: (await window.dh.db.getSetting('flashcards.weights', {}))[${JSON.stringify(ids.archive)}],
  }))()`);
  if (result.card.deckId !== ids.archive || result.card.reps !== 4 || result.card.due !== 123 || result.card.ease !== 2.7) throw new Error('card progress lost');
  if (result.site.categoryId !== 'archived' || result.site.logs[0].id !== 'kept' || result.site.interval.n !== 1) throw new Error('checker history lost');
  if (!result.firstDeck || result.groups[0] !== 'archived' || result.groups[1] !== 'default' || result.late || result.cardWeight) throw new Error('archive display/review: ' + JSON.stringify(result));
  // Restore through the same controls, proving moves also work out of Archived.
  await p.evaluate(`document.querySelector('.deck-row.is-archived button').click(), true`);
  await p.evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent === 'Manage cards').click(), true`);
  await p.waitFor(`!!document.querySelector('.move-card')`);
  await p.evaluate(`[...document.querySelectorAll('.manage-card')].find(r => r.textContent.includes('Move me')).querySelector('.move-card').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .move-form')`);
  await p.evaluate(`(() => { const f = document.querySelector('[data-module="flashcards"] .move-form'); f.elements.destination.value = 'smoke-move-deck'; f.requestSubmit(); return true; })()`);
  await p.waitFor(`![...document.querySelectorAll('.manage-card')].some(r => r.textContent.includes('Move me'))`);
  await p.evaluate(`(async () => {
    await window.dh.db.delete('cards', 'smoke-move-card');
    await window.dh.db.delete('decks', 'smoke-move-deck');
    await window.dh.db.delete('sites', 'smoke-move-site');
    return true;
  })()`);
  return true;
});

check('rollback done time persists, keeps history, and resumes on new completions', async (p) => {
  await p.reload();
  await p.evaluate(`(async () => {
    const now = Date.now(), day = 86400000;
    await window.dh.db.put('sites', { id: 'smoke-rollback', kind: 'text', text: 'Rollback tracker', title: 'Rollback tracker', interval: { n: 1, unit: 'days' }, createdAt: now - 10 * day,
      logs: [{ id: 'old', at: now - 3 * day, source: 'manual' }, { id: 'new', at: now - 1000, source: 'click' }] });
    await window.dh.shell.refresh('sites');
    return true;
  })()`);
  await p.waitFor(`!!document.querySelector('tr[data-id="smoke-rollback"] .checker-more')`);
  await p.evaluate(`document.querySelector('tr[data-id="smoke-rollback"] .checker-more').click(), true`);
  await p.evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent === 'Roll back done time…').click(), true`);
  await p.waitFor(`!!document.querySelector('.rollback-form')`);
  await p.evaluate(`document.querySelector('.rollback-form').requestSubmit(), true`);
  await p.waitFor(`document.querySelector('tr[data-id="smoke-rollback"]').classList.contains('overdue')`);
  await p.reload();
  await p.waitFor(`!!document.querySelector('tr[data-id="smoke-rollback"].overdue')`);
  const rolled = await p.evaluate(`window.dh.db.get('sites', 'smoke-rollback')`);
  if (rolled.logs.length !== 2 || rolled.doneRollback.at !== rolled.logs[0].at) throw new Error('rollback history or time lost');
  await p.evaluate(`document.querySelector('tr[data-id="smoke-rollback"] .visited-btn').click(), true`);
  await p.waitFor(`!document.querySelector('tr[data-id="smoke-rollback"]').classList.contains('overdue')`);
  const completed = await p.evaluate(`window.dh.db.get('sites', 'smoke-rollback')`);
  if (completed.logs.length !== 3) throw new Error('new completion did not record');
  await p.evaluate(`window.dh.db.delete('sites', 'smoke-rollback')`);
  return true;
});

check('Notes app shortcuts display icons and preserve quick capture', async (p) => {
  const result = await p.evaluate(`(() => {
    const root = document.querySelector('[data-module="notes"]');
    const apps = [...root.querySelectorAll('.note-app-shortcut')];
    return { apps: apps.map(a => ({ name: a.textContent, href: a.getAttribute('href'), target: a.getAttribute('target'), image: a.querySelector('img')?.naturalWidth })), quick: !!root.querySelector('[name="quick-note"]') };
  })()`);
  if (!result.quick || result.apps.length < 2) throw new Error('shortcuts or quick capture missing');
  for (const [name, scheme] of [['Evernote', 'evernote:'], ['UpNote', 'upnote:']]) {
    const app = result.apps.find(a => a.name === name);
    if (!app || !app.href.startsWith(scheme) || app.target || !app.image) throw new Error('invalid app shortcut: ' + name);
  }
  return true;
});

check('Notes organizers have separate links and inline information popovers', async (p) => {
  for (const [name, href, phrase] of [
    ['Scatter Notes', 'http://localhost:8888/weng/app/adhd/scattered-notes/', 'AI organizes'],
    ['Mosaic Notes', 'http://localhost:8888/weng/app/mosaic-notes/', 'sticky notes'],
  ]) {
    const selector = '.note-app-group[aria-label="' + name + '"]';
    const before = await p.evaluate('location.href');
    const info = await p.evaluate(`(() => {
      const group = document.querySelector(${JSON.stringify(selector)});
      const link = group.querySelector('a');
      const button = group.querySelector('button');
      return { href: link.href, separate: !link.contains(button), divider: getComputedStyle(button).borderLeftWidth, icon: !!link.querySelector('svg') };
    })()`);
    if (info.href !== href || !info.separate || info.divider !== '1px' || !info.icon) throw new Error('invalid split shortcut: ' + name);
    await p.evaluate(`document.querySelector(${JSON.stringify(selector + ' button')}).click(), true`);
    await p.waitFor(`!!document.querySelector('.note-app-popover')`);
    if (!await p.evaluate(`document.querySelector('.note-app-popover').textContent.includes(${JSON.stringify(phrase)})`)) throw new Error('description missing');
    if (await p.evaluate('location.href') !== before) throw new Error('info button navigated');
    await p.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
    await p.waitFor(`!document.querySelector('.note-app-popover')`);
  }
  return true;
});

check('Calendar auto-refresh updates cached month data after five minutes and protects settings edits', async (p) => {
  await p.reload();
  await p.evaluate(`(async () => {
    window.__autoCalFetch = window.fetch;
    window.__autoCalNow = Date.now;
    window.__autoCalOffset = 0;
    window.__autoCalCount = 0;
    Date.now = () => window.__autoCalNow() + window.__autoCalOffset;
    window.fetch = (u, o) => {
      if (!String(u).includes('api/calendar.php')) return window.__autoCalFetch(u, o);
      const body = JSON.parse(o?.body || '{}');
      const count = ++window.__autoCalCount;
      const date = body.start || new Date().toISOString().slice(0, 10);
      return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, days: [{ date, label: 'Today', weekday: 'Thu', events: [{ title: 'Auto sync ' + count, allDay: true, start: null, end: null }] }] }), { status: 200 }));
    };
    await window.dh.db.setSetting('calendar.expandedView', 'month');
    await window.dh.db.setSetting('calendar.calendars', [{ id: 'auto', name: 'Auto test', url: 'https://example.com/auto.ics', enabled: true, color: '#00aa88' }]);
    window.dh.shell.setExpanded('calendar', true);
    return true;
  })()`);
  try {
    await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'month' && !window.dh.shell.cards.get('calendar')._rendering`);
    const initial = await p.evaluate('window.__autoCalCount');
    await p.evaluate(`window.dh.shell.refresh('calendar')`);
    if (await p.evaluate('window.__autoCalCount') !== initial) throw new Error('month cache not used before interval');
    await p.evaluate(`window.__autoCalOffset = 300001; document.dispatchEvent(new Event('visibilitychange')); true`);
    await p.waitFor(`window.__autoCalCount === ${initial + 1} && !window.dh.shell.cards.get('calendar')._rendering`);
    if (!await p.evaluate(`document.querySelector('.cal-month').textContent.includes('Auto sync ${initial + 1}')`)) throw new Error('cached month data did not update');
    await p.evaluate(`document.querySelector('.calendar-gear').click(); document.querySelector('[name="calendar-name"]').value = 'Unsaved draft'; window.__autoCalOffset += 300001; document.dispatchEvent(new Event('visibilitychange')); true`);
    if (await p.evaluate('window.__autoCalCount') !== initial + 1) throw new Error('refreshed while editing settings');
    if (await p.evaluate(`document.querySelector('[name="calendar-name"]').value`) !== 'Unsaved draft') throw new Error('draft lost');
    await p.evaluate(`document.querySelector('.calendar-gear').click(); document.dispatchEvent(new Event('visibilitychange')); true`);
    await p.waitFor(`window.__autoCalCount === ${initial + 2}`);
    return true;
  } finally {
    await p.evaluate(`window.fetch = window.__autoCalFetch; Date.now = window.__autoCalNow; true`);
  }
});

check('Habits show dated weeks, missed intervals, and backfilled history', async (p) => {
  await p.reload();
  const expected = await p.evaluate(`(async () => {
    const { dateKey, addDays } = await import('./assets/js/lib/util.js');
    const { weekDays } = await import('./assets/js/lib/habits.js');
    const today = dateKey(), week = weekDays(today);
    await window.dh.db.put('habits', { id: 'smoke-habit-two', name: 'Review flashcards test', intervalDays: 2, anchorDate: addDays(week[0], -14), order: 99, createdAt: Date.now() });
    await window.dh.shell.refresh('habits');
    return { today, week, previous: weekDays(addDays(week[0], -7)) };
  })()`);
  const row = '[data-module="habits"] li[data-id="smoke-habit-two"]';
  const dates = () => p.evaluate(`[...document.querySelectorAll('${row} .dot')].map(b => b.dataset.date)`);
  if (JSON.stringify(await dates()) !== JSON.stringify(expected.week)) throw new Error('not the current Monday–Sunday week');
  if (!await p.evaluate(`document.querySelector('.habit-week-next').disabled`)) throw new Error('can browse beyond current week');
  const futureEnabled = await p.evaluate(`[...document.querySelectorAll('${row} .dot')].some(b => b.dataset.date > '${expected.today}' && !b.disabled)`);
  if (futureEnabled) throw new Error('future check-in enabled');
  await p.evaluate(`document.querySelector('.habit-week-prev').click(), true`);
  if (JSON.stringify(await dates()) !== JSON.stringify(expected.previous)) throw new Error('previous week mismatch');
  if (await p.evaluate(`document.querySelector('.habit-week-next').disabled`)) throw new Error('cannot return to current week');
  const before = await p.evaluate(`document.querySelectorAll('${row} .dot-frame.is-overdue').length`);
  if (before < 3) throw new Error('missed intervals not highlighted');
  await p.evaluate(`document.querySelectorAll('${row} .dot')[1].click(), true`);
  await p.waitFor(`document.querySelectorAll('${row} .dot')[1]?.classList.contains('on')`);
  if (JSON.stringify(await dates()) !== JSON.stringify(expected.previous)) throw new Error('check-in lost browsed week');
  const after = await p.evaluate(`({ missed: document.querySelectorAll('${row} .dot-frame.is-overdue').length, covered: document.querySelectorAll('${row} .dot')[2].classList.contains('is-covered'), label: document.querySelectorAll('${row} .dot')[1].getAttribute('aria-label'), date: document.querySelectorAll('${row} .dot-bubble')[1].textContent })`);
  if (after.missed !== before - 1 || !after.covered || !after.label.includes('Completed') || after.date !== String(Number(expected.previous[1].slice(-2)))) throw new Error('interval not updated: ' + JSON.stringify(after));
  await p.evaluate(`document.querySelector('.habit-week-next').click(), true`);
  if (JSON.stringify(await dates()) !== JSON.stringify(expected.week)) throw new Error('next week mismatch');
  await p.evaluate(`document.querySelector('.habit-week-prev').click(), true`);
  await p.reload();
  if (JSON.stringify(await dates()) !== JSON.stringify(expected.week)) throw new Error('reload did not return to this week');
  const stored = await p.evaluate(`window.dh.db.get('habitLogs', 'smoke-habit-two|${expected.previous[1]}')`);
  if (!stored) throw new Error('check-in did not persist');
  await p.evaluate(`(async () => { await window.dh.db.delete('habitLogs', 'smoke-habit-two|${expected.previous[1]}'); await window.dh.db.delete('habits', 'smoke-habit-two'); await window.dh.shell.refresh('habits'); })()`);
  return true;
});

check('ADHD Focus Techniques: card right after Notes, header (i) and 5 links with (i) buttons', async (p) => {
  await p.waitFor(`document.querySelector('[data-module="adhd"]')?.dataset.state === 'ready'`);
  const r = await p.evaluate(`(() => {
    const cards = [...document.querySelectorAll('#grid > [data-module]')].map((c) => c.dataset.module);
    const card = document.querySelector('[data-module="adhd"]');
    const head = card.querySelector('.card-head');
    const info = head.querySelector('.card-info');
    return {
      title: head.querySelector('h2').textContent,
      afterNotes: cards[cards.indexOf('notes') + 1],
      headInfo: info ? { label: info.getAttribute('aria-label'), expanded: info.getAttribute('aria-expanded'), afterTitle: info.previousElementSibling === head.querySelector('h2') } : null,
      rows: [...card.querySelectorAll('.adhd-row')].map((li) => {
        const a = li.querySelector('a'); const b = li.querySelector('button.adhd-info');
        return { name: a.textContent.trim(), href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), info: b ? [b.getAttribute('aria-label'), b.getAttribute('aria-expanded')] : null };
      }),
    };
  })()`);
  if (r.title !== 'ADHD Focus Techniques' || r.afterNotes !== 'adhd') throw new Error('placement/title: ' + JSON.stringify(r));
  if (!r.headInfo || r.headInfo.expanded !== 'false' || !r.headInfo.afterTitle || !r.headInfo.label) throw new Error('header info: ' + JSON.stringify(r.headInfo));
  const want = [
    ['Interval hacking', 'https://docs.google.com/spreadsheets/d/12kDsyiiyeEgl7t87sRy1TkOd4XH4cRa-/edit?gid=409693151#gid=409693151', true],
    ['Hand technique', 'https://docs.google.com/spreadsheets/d/12kDsyiiyeEgl7t87sRy1TkOd4XH4cRa-/edit?gid=323761575#gid=323761575', true],
    ['Mosaic Notes', 'http://localhost:8888/weng/app/mosaic-notes/', true],
    ['Music to help the brain tone in', 'http://localhost:8888/weng/app/yt/?filter=ADHD-', true],
    ['Stickies', 'shortcuts://run-shortcut?name=Open%20Stickies', false],
  ];
  if (r.rows.length !== 5) throw new Error('rows: ' + r.rows.length);
  r.rows.forEach((row, i) => {
    if (row.name !== want[i][0] || row.href !== want[i][1]) throw new Error('link ' + i + ': ' + JSON.stringify(row));
    if (want[i][2]) {
      if (row.target !== '_blank' || !/\bnoopener\b/.test(row.rel || '')) throw new Error('link ' + i + ': ' + JSON.stringify(row));
    } else if (row.target) throw new Error('app link should not open a new tab: ' + JSON.stringify(row));
    if (!row.info || row.info[0] !== 'About ' + want[i][0] || row.info[1] !== 'false') throw new Error('info ' + i + ': ' + JSON.stringify(row));
  });
  // Each (i) is a separate button right after its link text, on the same line (not at the row end).
  const inline = await p.evaluate(`[...document.querySelectorAll('[data-module="adhd"] .adhd-row')].map((li) => {
    const a = li.querySelector('a'); const b = li.querySelector('button.adhd-info');
    const text = a.querySelector('span').getBoundingClientRect(); const br = b.getBoundingClientRect(); const lr = li.getBoundingClientRect();
    return { separate: !a.contains(b), next: a.nextElementSibling === b, gap: Math.round(br.left - a.getBoundingClientRect().right), sameLine: br.top < text.bottom && br.bottom > text.top, fromRowEnd: Math.round(lr.right - br.right), textW: Math.round(text.width) };
  })`);
  for (const x of inline) {
    if (!x.separate || !x.next || x.gap < 0 || x.gap > 12 || !x.sameLine) throw new Error('info button not inline: ' + JSON.stringify(inline));
    // Short names leave a wide gap before the row edge. A long name can sit closer and still be inline.
    if (x.textW < 160 && x.fromRowEnd < 40) throw new Error('info button not inline: ' + JSON.stringify(inline));
  }
  return true;
});

check('ADHD Focus Techniques: popovers open with their text, one at a time, close on Esc and outside click', async (p) => {
  const esc = async () => {
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  };
  const pops = `document.querySelectorAll('.adhd-popover').length`;
  const before = await p.evaluate('location.href');
  const steps = [
    ['[data-module="adhd"] .card-head .card-info', 'won\'t work consistently'],
    ['[data-module="adhd"] .adhd-row[data-technique="Interval hacking"] .adhd-info', 'Document yourself failing until the brain kicks in.'],
    ['[data-module="adhd"] .adhd-row[data-technique="Hand technique"] .adhd-info', 'Maintains awareness of the tasks you can juggle.'],
    ['[data-module="adhd"] .adhd-row[data-technique="Mosaic Notes"] .adhd-info', 'categorized into columns and colors'],
    ['[data-module="adhd"] .adhd-row[data-technique="Music to help the brain tone in"] .adhd-info', 'Focus music tagged ADHD-'],
    ['[data-module="adhd"] .adhd-row[data-technique="Stickies"] .adhd-info', 'Name sections of the monitors with stickies to keep you focused'],
  ];
  for (const [sel, text] of steps) {
    await p.evaluate(`document.querySelector(${JSON.stringify(sel)}).click(), true`);
    await p.waitFor(`${pops} === 1`);
    const got = await p.evaluate(`({ text: document.querySelector('.adhd-popover').textContent, expanded: document.querySelector(${JSON.stringify(sel)}).getAttribute('aria-expanded') })`);
    if (!got.text.includes(text) || got.expanded !== 'true') throw new Error(sel + ': ' + JSON.stringify(got));
    await esc();
    await new Promise((r) => setTimeout(r, 50));
    await p.waitFor(`${pops} === 0`);
    if (await p.evaluate(`document.querySelector(${JSON.stringify(sel)}).getAttribute('aria-expanded')`) !== 'false') throw new Error('aria-expanded not reset: ' + sel);
  }
  await new Promise((r) => setTimeout(r, 50));
  // One at a time: opening a second popover closes the first.
  await p.evaluate(`document.querySelector(${JSON.stringify(steps[1][0])}).click(), true`);
  await p.waitFor(`${pops} === 1`);
  await p.evaluate(`document.querySelector(${JSON.stringify(steps[2][0])}).click(), true`);
  await p.waitFor(`document.querySelector('.adhd-popover')?.textContent.includes('juggle')`);
  if (await p.evaluate(pops) !== 1) throw new Error('more than one popover open');
  if (await p.evaluate(`document.querySelector(${JSON.stringify(steps[1][0])}).getAttribute('aria-expanded')`) !== 'false') throw new Error('first button still expanded');
  // Outside click closes.
  await new Promise((r) => setTimeout(r, 50));
  await p.evaluate(`document.querySelector('.topbar h1').click(), true`);
  await p.waitFor(`${pops} === 0`);
  // Second click on the same (i) closes it.
  await new Promise((r) => setTimeout(r, 50));
  await p.evaluate(`document.querySelector(${JSON.stringify(steps[0][0])}).click(), true`);
  await p.waitFor(`${pops} === 1`);
  await p.evaluate(`document.querySelector(${JSON.stringify(steps[0][0])}).click(), true`);
  await p.waitFor(`${pops} === 0`);
  if (await p.evaluate('location.href') !== before) throw new Error('info button navigated');
  return true;
});

check('ADHD Focus Techniques: saved layout without it gets the card right after Notes', async (p) => {
  await p.evaluate(`(async () => { const l = window.dh.getLayout().filter((x) => x.id !== 'adhd'); const i = l.findIndex((x) => x.id === 'notes'); const [notes] = l.splice(i, 1); l.push(notes); await window.dh.db.setSetting('layout', l); return true; })()`);
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('[data-module="adhd"]')`);
  const order = await p.evaluate(`window.dh.getLayout().map((x) => x.id)`);
  if (order[order.indexOf('notes') + 1] !== 'adhd') throw new Error('order: ' + order.join(','));
  // Moving it elsewhere and saving keeps that position on reload.
  await p.evaluate(`(async () => { const cur = window.dh.getLayout(); const l = cur.filter((x) => x.id !== 'adhd'); l.unshift(cur.find((x) => x.id === 'adhd')); await window.dh.db.setSetting('layout', l); return true; })()`);
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('[data-module="adhd"]')`);
  const moved = await p.evaluate(`window.dh.getLayout().map((x) => x.id)`);
  if (moved[0] !== 'adhd') throw new Error('moved order: ' + moved.join(','));
  await p.evaluate(`(async () => { await window.dh.db.setSetting('layout', null); return true; })()`);
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('[data-module="adhd"]')`);
  return true;
});

check('Connections: drag from a connector dot onto another card in Customize creates a line; saved', async (p) => {
  await p.evaluate(`(async () => { await window.dh.db.setSetting('layout.connections', []); await window.dh.db.setSetting('layout', null); return true; })()`);
  await p.reload();
  await p.waitFor(`[...document.querySelectorAll('[data-module]')].every((c) => c.dataset.state !== 'loading')`);
  if (await p.evaluate(`document.querySelectorAll('.conn-dot').length`)) throw new Error('dots visible outside Customize');
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`document.body.classList.contains('is-customizing') && document.querySelectorAll('.conn-dot').length > 0`);
  // Cards can still grow as their content loads; wait until their boxes stop changing.
  let lastSig = ''; let stable = 0;
  for (let k = 0; k < 60 && stable < 4; k++) {
    const sig = await p.evaluate(`[...document.querySelectorAll('.grid > .card')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height), Math.round(r.left)].join(','); }).join(' ')`);
    stable = sig === lastSig ? stable + 1 : 0; lastSig = sig;
    await new Promise((r) => setTimeout(r, 150));
  }
  const pts = await p.evaluate(`(() => {
    const d = document.querySelector('[data-module="sites"] .conn-dot-right'); d.scrollIntoView({ block: 'center' });
    const a = d.getBoundingClientRect();
    const t = document.querySelector('[data-module="links"]').getBoundingClientRect();
    const e0 = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2);
    return { x1: a.left + a.width / 2, y1: a.top + a.height / 2, x2: t.left + t.width / 2, y2: t.top + t.height / 2 };
  })()`);
  const mouse = (type, x, y, extra = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
  await mouse('mouseMoved', pts.x1, pts.y1);
  await mouse('mousePressed', pts.x1, pts.y1, { clickCount: 1 });
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', pts.x1 + (pts.x2 - pts.x1) * i / 6, pts.y1 + (pts.y2 - pts.y1) * i / 6, { button: 'left', buttons: 1 });
  await new Promise((r) => setTimeout(r, 150));
  const mid = await p.evaluate(`({ preview: !!document.querySelector('.conn-preview'), target: document.querySelector('.card.conn-target')?.dataset.module || null, dragging: document.body.classList.contains('is-dragging') })`);
  if (!mid.preview || mid.target !== 'links' || mid.dragging) throw new Error('drag preview: ' + JSON.stringify(mid));
  await mouse('mouseReleased', pts.x2, pts.y2, { clickCount: 1 });
  await p.waitFor(`document.querySelectorAll('.conn-layer-back .conn').length === 1`);
  const line = await p.evaluate(`(() => { const g = document.querySelector('.conn'); return { a: g.dataset.a, b: g.dataset.b, kind: g.dataset.kind }; })()`);
  if (line.a !== 'links' || line.b !== 'sites') throw new Error('line: ' + JSON.stringify(line));
  const saved = await p.evaluate(`window.dh.db.getSetting('layout.connections', null)`);
  if (JSON.stringify(saved) !== JSON.stringify([{ a: 'links', b: 'sites' }])) throw new Error('saved: ' + JSON.stringify(saved));
  const dot = await p.evaluate(`(() => { const d = document.querySelector('[data-module="notes"] .conn-dot-top'); const a = d.getBoundingClientRect(); return { x: a.left + a.width / 2, y: a.top + a.height / 2 }; })()`);
  await mouse('mousePressed', dot.x, dot.y, { clickCount: 1 });
  await mouse('mouseMoved', 3, dot.y, { button: 'left', buttons: 1 });
  await mouse('mouseReleased', 3, dot.y, { clickCount: 1 });
  await new Promise((r) => setTimeout(r, 200));
  if (await p.evaluate(`document.querySelectorAll('.conn-layer-back .conn').length`) !== 1 || await p.evaluate(`!!document.querySelector('.conn-preview')`)) throw new Error('drop on empty space created a line');
  return line.kind;
});

check('Connections: keyboard Connect picker adds a connection; lines not clickable and no controls outside Customize', async (p) => {
  await p.evaluate(`document.querySelector('[data-module="weather"] .conn-connect').click(), true`);
  await p.waitFor(`!!document.querySelector('.popover-menu')`);
  const picked = await p.evaluate(`(() => { const b = [...document.querySelectorAll('.popover-menu-item')].find((x) => x.textContent === 'Connect to Calendar'); if (!b) return false; b.click(); return true; })()`);
  if (!picked) throw new Error('Connect to Calendar item missing');
  await p.waitFor(`document.querySelectorAll('.conn-layer-back .conn').length === 2`);
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`!document.body.classList.contains('is-customizing')`);
  const out = await p.evaluate(`({ lines: document.querySelectorAll('.conn-layer-back .conn').length, dots: document.querySelectorAll('.conn-dot').length, connect: document.querySelectorAll('.conn-connect').length, hits: document.querySelectorAll('.conn-hit').length, del: document.querySelectorAll('.conn-delete').length })`);
  if (out.lines !== 2 || out.dots || out.connect || out.hits || out.del) throw new Error('outside customize: ' + JSON.stringify(out));
  return true;
});

check('Connections: resizing wide to narrow re-routes the line from horizontal to vertical or elbow', async (p) => {
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.waitFor(`document.querySelector('.conn[data-a="links"]')?.dataset.kind === 'horizontal'`);
  await p.send('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.waitFor(`['vertical', 'elbow'].includes(document.querySelector('.conn[data-a="links"]')?.dataset.kind)`);
  const narrow = await p.evaluate(`document.querySelector('.conn[data-a="links"]')?.dataset.kind`);
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.waitFor(`document.querySelector('.conn[data-a="links"]')?.dataset.kind === 'horizontal'`);
  await p.send('Emulation.clearDeviceMetricsOverride');
  return narrow;
});

check('Connections: persists after reload; in Customize clicking a line selects it and x deletes it', async (p) => {
  await p.reload();
  await p.waitFor(`document.querySelectorAll('.conn-layer-back .conn').length === 2`);
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`document.querySelectorAll('.conn-hit').length === 2`);
  await p.evaluate(`(() => { const hit = document.querySelector('.conn[data-a="links"] .conn-hit'); hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
  await p.waitFor(`!!document.querySelector('.conn-delete') && !!document.querySelector('.conn.is-selected')`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.waitFor(`!document.querySelector('.conn-delete')`);
  if (await p.evaluate(`document.querySelectorAll('.conn-layer-back .conn').length`) !== 2) throw new Error('Esc deleted a line');
  await p.evaluate(`document.querySelector('.conn[data-a="links"] .conn-hit').dispatchEvent(new MouseEvent('click', { bubbles: true })), true`);
  await p.waitFor(`!!document.querySelector('.conn-delete')`);
  await p.evaluate(`document.querySelector('.conn-delete').click(), true`);
  await p.waitFor(`document.querySelectorAll('.conn-layer-back .conn').length === 1 && !document.querySelector('.conn-delete')`);
  await p.reload();
  await p.waitFor(`document.querySelectorAll('.conn-layer-back .conn').length === 1`);
  const left = await p.evaluate(`(() => { const g = document.querySelector('.conn'); return g.dataset.a + '|' + g.dataset.b; })()`);
  if (left !== 'calendar|weather') throw new Error('after delete + reload: ' + left);
  const saved = await p.evaluate(`window.dh.db.getSetting('layout.connections', null)`);
  if (JSON.stringify(saved) !== JSON.stringify([{ a: 'calendar', b: 'weather' }])) throw new Error('saved: ' + JSON.stringify(saved));
  await p.evaluate(`(async () => { await window.dh.db.setSetting('layout.connections', []); return true; })()`);
  await p.reload();
  return true;
});

check('Connections: lines route through the gutters and never cross another card (Stocks-News in a 4-column Mosaic layout)', async (p) => {
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  const ids = ['weather', 'news', 'stocks', 'sites', 'learning', 'flashcards'];
  const all = ['search', 'sites', 'links', 'notes', 'adhd', 'flashcards', 'weather', 'stocks', 'news', 'calendar', 'learning', 'habits'];
  const layout = ids.map((id) => ({ id, hidden: false, wide: id === 'weather' || id === 'news', expanded: false }))
    .concat(all.filter((id) => !ids.includes(id)).map((id) => ({ id, hidden: true, wide: false, expanded: false })));
  const conns = [{ a: 'stocks', b: 'news' }, { a: 'weather', b: 'news' }, { a: 'stocks', b: 'flashcards' }, { a: 'sites', b: 'news' }, { a: 'learning', b: 'weather' }, { a: 'stocks', b: 'learning' }];
  await p.evaluate(`(async () => { await window.dh.db.setSetting('layout', LAYOUT); await window.dh.db.setSetting('layout.mode', 'mosaic'); await window.dh.db.setSetting('layout.connections', CONNS); return true; })()`
    .replace('LAYOUT', JSON.stringify(layout)).replace('CONNS', JSON.stringify(conns)));
  await p.reload();
  await p.waitFor(`[...document.querySelectorAll('.grid > [data-module]')].every((c) => c.dataset.state !== 'loading')`);
  // News taller than Weather, so in Mosaic the lower row sits beside the bottom of News (Stocks and News overlap vertically).
  await p.evaluate(`(() => { const n = document.querySelector('[data-module="news"]'); n.style.minHeight = Math.max(760, document.querySelector('[data-module="weather"]').getBoundingClientRect().height + 250) + 'px'; return true; })()`);
  let lastSig = ''; let stable = 0;
  for (let k = 0; k < 60 && stable < 4; k++) {
    const sig = await p.evaluate(`[...document.querySelectorAll('.grid > .card')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height), Math.round(r.left)].join(','); }).join(' ') + '|' + [...document.querySelectorAll('.conn-layer-back .conn')].map((g) => g.dataset.points).join('')`);
    stable = sig === lastSig ? stable + 1 : 0; lastSig = sig;
    await new Promise((r) => setTimeout(r, 150));
  }
  const res = await p.evaluate(`(() => {
    const rects = [...document.querySelectorAll('.grid > .card[data-module]')].map((c) => { const r = c.getBoundingClientRect(); return { id: c.dataset.module, left: r.left + scrollX, top: r.top + scrollY, right: r.right + scrollX, bottom: r.bottom + scrollY }; });
    const lr = document.querySelector('.conn-layer-back').getBoundingClientRect();
    const ox = lr.left + scrollX; const oy = lr.top + scrollY;
    const inside = (pt, q, r) => {
      const e = 0.5;
      if (Math.abs(pt.y - q.y) < e) return pt.y > r.top + e && pt.y < r.bottom - e && Math.max(pt.x, q.x) > r.left + e && Math.min(pt.x, q.x) < r.right - e;
      if (Math.abs(pt.x - q.x) < e) return pt.x > r.left + e && pt.x < r.right - e && Math.max(pt.y, q.y) > r.top + e && Math.min(pt.y, q.y) < r.bottom - e;
      return true;
    };
    const onBorder = (pt, r) => pt.x >= r.left - 1 && pt.x <= r.right + 1 && pt.y >= r.top - 1 && pt.y <= r.bottom + 1
      && (Math.abs(pt.x - r.left) < 1 || Math.abs(pt.x - r.right) < 1 || Math.abs(pt.y - r.top) < 1 || Math.abs(pt.y - r.bottom) < 1);
    const cols = getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length;
    const by = (id) => rects.find((r) => r.id === id);
    const overlap = Math.min(by('stocks').bottom, by('news').bottom) - Math.max(by('stocks').top, by('news').top);
    const routes = [...document.querySelectorAll('.conn-layer-back .conn')].map((g) => {
      const pts = JSON.parse(g.dataset.points).map((q) => ({ x: q.x + ox, y: q.y + oy }));
      const A = by(g.dataset.a); const Bc = by(g.dataset.b);
      const crossed = [];
      for (const r of rects) if (r !== A && r !== Bc) for (let i = 1; i < pts.length; i++) if (inside(pts[i - 1], pts[i], r)) crossed.push(r.id);
      const ortho = pts.every((q, i) => !i || Math.abs(q.x - pts[i - 1].x) < 0.5 || Math.abs(q.y - pts[i - 1].y) < 0.5);
      return { pair: g.dataset.a + '-' + g.dataset.b, kind: g.dataset.kind, crossed, ortho, ends: (onBorder(pts[0], A) && onBorder(pts[pts.length - 1], Bc)) || (onBorder(pts[0], Bc) && onBorder(pts[pts.length - 1], A)) };
    });
    const z = (sel) => Number(getComputedStyle(document.querySelector(sel)).zIndex) || 0;
    return { cols, overlap, routes, zBack: z('.conn-layer-back'), zCard: z('.grid > .card'), zFront: z('.conn-layer-front') };
  })()`);
  await p.send('Emulation.clearDeviceMetricsOverride');
  if (res.cols !== 4) throw new Error('expected 4 columns: ' + res.cols);
  if (!(res.overlap > 0)) throw new Error('Stocks and News do not overlap vertically: ' + res.overlap);
  if (res.routes.length !== conns.length) throw new Error('routes: ' + res.routes.length);
  for (const r of res.routes) {
    if (r.crossed.length) throw new Error(r.pair + ' crosses ' + r.crossed.join(','));
    if (!r.ortho) throw new Error(r.pair + ' not orthogonal');
    if (!r.ends) throw new Error(r.pair + ' endpoints not on card borders');
  }
  const sn = res.routes.find((r) => r.pair === 'news-stocks');
  if (!sn || sn.kind === 'horizontal') throw new Error('Stocks-News still a straight horizontal line: ' + JSON.stringify(sn));
  if (!(res.zBack < res.zCard && res.zCard < res.zFront)) throw new Error('layering: ' + JSON.stringify(res));
  await p.evaluate(`(async () => { await window.dh.db.setSetting('layout.connections', []); await window.dh.db.setSetting('layout', null); await window.dh.db.setSetting('layout.mode', 'mosaic'); return true; })()`);
  await p.reload();
  return res.routes.map((r) => r.pair + ':' + r.kind).join(' ');
});

check('Line colors and legend: change a line color and rename its legend in Customize; legend shows outside Customize, is read-only there, persists, and Reset layout clears it', async (p) => {
  const set = (k, v) => p.evaluate(`(async () => { await window.dh.db.setSetting(KEY, VAL); return true; })()`.replace('KEY', JSON.stringify(k)).replace('VAL', JSON.stringify(v)));
  await set('layout.connections', [{ a: 'links', b: 'sites' }, { a: 'stocks', b: 'weather' }]);
  await set('layout.lineLegend', {});
  await set('layout', null);
  await p.reload();
  await p.waitFor(`[...document.querySelectorAll('[data-module]')].every((c) => c.dataset.state !== 'loading') && document.querySelectorAll('.conn-layer-back .conn').length === 2`);
  // The legend lives in a popover opened from its trigger in the top bar; open it to read the chips, then close it.
  const legendState = async () => {
    const triggerHidden = await p.evaluate(`(() => { const b = document.querySelector('.line-legend-toggle'); return !b || b.hidden; })()`);
    if (triggerHidden) return { hidden: true, chips: [], inputs: 0, ownRow: false };
    const wasOpen = await p.evaluate(`!!document.querySelector('.line-legend-popover')`);
    if (!wasOpen) { await p.evaluate(`document.querySelector('.line-legend-toggle').click(), true`); await p.waitFor(`!!document.querySelector('.line-legend-popover')`); }
    const st = await p.evaluate(`(() => { const l = document.querySelector('.line-legend-popover .line-legend'); return { chips: [...l.querySelectorAll('.line-legend-chip')].map((c) => c.dataset.color + ':' + c.querySelector('.line-legend-name').textContent + (c.classList.contains('is-unnamed') ? ':muted' : '')), inputs: document.querySelector('.line-legend-popover').querySelectorAll('input, button, [contenteditable]').length, ownRow: !document.querySelector('.topbar').contains(document.querySelector('.line-legend-toggle')) || document.querySelector('.line-legend-toggle').getBoundingClientRect().bottom > document.querySelector('.topbar').getBoundingClientRect().bottom, inTopbar: !!document.querySelector('.topbar-actions > .line-legend-toggle') }; })()`);
    if (!wasOpen) { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await p.waitFor(`!document.querySelector('.line-legend-popover')`); }
    return { hidden: false, ...st };
  };
  const strokeOf = (a) => p.evaluate(`(() => { const l = document.querySelector('.conn-layer-back .conn[data-a="A"] .conn-line'); return l ? getComputedStyle(l).stroke : null; })()`.replace('A', a));
  // Legend outside Customize lists colors in use; unnamed default color is muted.
  let lg = await legendState();
  if (lg.hidden || JSON.stringify(lg.chips) !== JSON.stringify(['pine:Line legend:muted'])) throw new Error('initial legend: ' + JSON.stringify(lg));
  if (await p.evaluate(`!!document.querySelector('.lines-toggle')`)) throw new Error('Lines button outside Customize');
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('.lines-toggle')`);
  const btnText = await p.evaluate(`document.querySelector('.lines-toggle').textContent`);
  if (btnText !== 'Lines (2)') throw new Error('button: ' + btnText);
  await p.evaluate(`document.querySelector('.lines-toggle').click(), true`);
  await p.waitFor(`!document.querySelector('.lines-panel').hidden && document.querySelectorAll('.lines-row').length === 2`);
  const pine = await strokeOf('links');
  // Change Quick Links - Status Trackers to blue.
  await p.evaluate(`(() => { const row = [...document.querySelectorAll('.lines-row')].find((r) => r.dataset.key === 'links|sites'); row.querySelector('.line-swatch[data-color="blue"]').click(); return true; })()`);
  await p.waitFor(`document.querySelector('.conn-layer-back .conn[data-a="links"]')?.dataset.color === 'blue'`);
  const blue = await strokeOf('links');
  if (!blue || blue === pine) throw new Error('stroke did not change: ' + pine + ' -> ' + blue);
  const endFill = await p.evaluate(`(() => { const e = [...document.querySelectorAll('.conn-ends[data-color="blue"] .conn-end')]; return e.length === 2 && e.every((c) => getComputedStyle(c).fill === getComputedStyle(document.querySelector('.conn-layer-back .conn[data-a="links"] .conn-line')).stroke); })()`);
  if (!endFill) throw new Error('end dots did not take the line color');
  // Rename blue in the Legend section.
  await p.waitFor(`!!document.querySelector('.lines-legend-input[data-color="blue"]')`);
  await p.evaluate(`(() => { const i = document.querySelector('.lines-legend-input[data-color="blue"]'); i.focus(); return true; })()`);
  await p.send('Input.insertText', { text: 'Markets' });
  await p.waitFor(`window.dh.db.getSetting('layout.lineLegend', {}).then((g) => g && g.blue === 'Markets')`);
  const focusKept = await p.evaluate(`(() => { const a = document.activeElement; return a.classList.contains('lines-legend-input') && a.dataset.color === 'blue' && a.value === 'Markets'; })()`);
  if (!focusKept) throw new Error('legend input lost focus while typing');
  // Hovering a row highlights that line.
  await p.evaluate(`(() => { const row = [...document.querySelectorAll('.lines-row')].find((r) => r.dataset.key === 'links|sites'); row.dispatchEvent(new PointerEvent('pointerenter')); return true; })()`);
  await p.waitFor(`document.querySelector('.conn-layer-back .conn[data-a="links"]')?.classList.contains('is-highlight')`);
  await p.evaluate(`(() => { const row = [...document.querySelectorAll('.lines-row')].find((r) => r.dataset.key === 'links|sites'); row.dispatchEvent(new PointerEvent('pointerleave')); return true; })()`);
  // Selected line: compact swatch picker next to x changes its color in place.
  await p.evaluate(`(() => { document.querySelector('.conn-layer-front .conn[data-a="stocks"] .conn-hit').dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
  await p.waitFor(`!!document.querySelector('.conn-colorpick') && !!document.querySelector('.conn-delete')`);
  await p.evaluate(`(() => { const b = document.querySelector('.conn-colorpick .line-swatch[data-color="rose"]'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); return true; })()`);
  await p.waitFor(`document.querySelector('.conn-layer-back .conn[data-a="stocks"]')?.dataset.color === 'rose'`);
  if (!(await p.evaluate(`!!document.querySelector('.conn-colorpick .line-swatch[data-color="rose"].is-active')`))) throw new Error('picker closed or not updated after choosing a color');
  // Leave Customize: legend shows names and colors, not editable.
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`!document.body.classList.contains('is-customizing')`);
  lg = await legendState();
  if (lg.hidden || lg.inputs || JSON.stringify(lg.chips) !== JSON.stringify(['blue:Markets', 'rose:Line legend:muted'])) throw new Error('legend outside customize: ' + JSON.stringify(lg));
  if (!(await p.evaluate(`document.querySelector('.lines-panel').hidden`))) throw new Error('Lines panel visible outside Customize');
  if (lg.ownRow || !lg.inTopbar) throw new Error('legend trigger is not in the top bar: ' + JSON.stringify(lg));
  await p.evaluate(`document.querySelector('.line-legend-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('.line-legend-popover')`);
  const chipBlue = await p.evaluate(`(() => { const d = document.querySelector('.line-legend-chip[data-color="blue"] .line-swatch-dot'); return getComputedStyle(d).backgroundColor; })()`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.waitFor(`!document.querySelector('.line-legend-popover')`);
  if (chipBlue !== blue) throw new Error('legend swatch color ' + chipBlue + ' != line ' + blue);
  // Persists after reload.
  await p.reload();
  await p.waitFor(`window.dh.ready && document.querySelectorAll('.conn-layer-back .conn').length === 2`);
  lg = await legendState();
  if (JSON.stringify(lg.chips) !== JSON.stringify(['blue:Markets', 'rose:Line legend:muted'])) throw new Error('legend after reload: ' + JSON.stringify(lg));
  if ((await strokeOf('links')) !== blue) throw new Error('color after reload');
  const saved = await p.evaluate(`Promise.all([window.dh.db.getSetting('layout.connections', null), window.dh.db.getSetting('layout.lineLegend', null)]).then((r) => JSON.stringify(r))`);
  if (saved !== JSON.stringify([[{ a: 'links', b: 'sites', color: 'blue' }, { a: 'stocks', b: 'weather', color: 'rose' }], { blue: 'Markets' }])) throw new Error('saved: ' + saved);
  // Reset layout clears connections, colors and legend names.
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('#reset-layout')`);
  await p.evaluate(`document.querySelector('#reset-layout').click(), true`);
  await p.waitFor(`document.querySelectorAll('.conn-layer-back .conn').length === 0`);
  const after = await p.evaluate(`Promise.all([window.dh.db.getSetting('layout.connections', null), window.dh.db.getSetting('layout.lineLegend', null)]).then((r) => JSON.stringify(r))`);
  if (after !== JSON.stringify([[], {}])) throw new Error('after reset: ' + after);
  // Reset saves the layout before it redraws, so wait for the legend itself to disappear.
  for (let k = 0; k < 40 && !(await legendState()).hidden; k++) await new Promise((r) => setTimeout(r, 100));
  if (!(await legendState()).hidden) throw new Error('legend still shown after reset');
  await p.evaluate(`(async () => { await window.dh.db.setSetting('layout.connections', []); await window.dh.db.setSetting('layout.lineLegend', {}); await window.dh.db.setSetting('layout', null); return true; })()`);
  await p.reload();
  return true;
});

check('customize: Layout and Feature labels have an info popover', async (p) => {
  const on = await p.evaluate(`document.body.classList.contains('is-customizing')`);
  if (!on) {
    await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
    await p.waitFor(`document.body.classList.contains('is-customizing')`);
  }
  const found = await p.evaluate(`(() => {
    const fields = [...document.querySelectorAll('.customize-options .segmented-field')];
    return fields.map((f) => ({ label: f.querySelector('.customize-label')?.textContent || '', info: f.querySelector('.segmented-info')?.getAttribute('aria-label') || '' }));
  })()`);
  const layout = found.find((f) => f.label === 'Layout');
  const feature = found.find((f) => f.label === 'Feature');
  if (!layout || layout.info !== 'About Layout') throw new Error('Layout info ' + JSON.stringify(found));
  if (!feature || feature.info !== 'About Feature') throw new Error('Feature info ' + JSON.stringify(found));
  await p.evaluate(`document.querySelector('.customize-options .segmented-field .segmented-info[aria-label="About Feature"]').click(), true`);
  await p.waitFor(`!!document.querySelector('.note-popover') && document.querySelector('.note-popover').textContent.includes('double width')`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.waitFor(`!document.querySelector('.note-popover')`);
  await p.evaluate(`document.querySelector('.customize-options .segmented-field .segmented-info[aria-label="About Layout"]').click(), true`);
  await p.waitFor(`!!document.querySelector('.note-popover') && document.querySelector('.note-popover').textContent.includes('own height') && !document.querySelector('.note-popover').textContent.includes('double width')`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.waitFor(`!document.querySelector('.note-popover')`);
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`!document.body.classList.contains('is-customizing')`);
  return true;
});

check('calendar: a connected Google account lists every calendar that can be added', async (p) => {
  await p.evaluate(`(() => {
    const f = window.fetch;
    let selected = ['work'];
    const account = [
      { id: 'work', name: 'Work', color: '#039be5', primary: false },
      { id: 'home', name: 'Home', color: '#f6bf26', primary: true },
      { id: 'family', name: 'Family', color: '#33b679', primary: false },
    ];
    const status = () => ({ ok: true, configured: true, connected: true, email: 'weng@example.com', hasSecret: true, clientId: 'test.apps.googleusercontent.com', redirectUri: 'http://localhost/cb', calendars: account, selected: account.filter((c) => selected.includes(c.id)), error: '' });
    window.fetch = (u, o) => {
      const url = String(u);
      if (url.includes('api/google-calendar.php')) {
        if (o && o.body) {
          const body = JSON.parse(o.body);
          if (body.add && !selected.includes(body.add)) selected.push(body.add);
          if (body.remove) selected = selected.filter((id) => id !== body.remove);
        }
        return Promise.resolve(new Response(JSON.stringify(status()), { status: 200 }));
      }
      if (url.includes('api/calendar.php')) {
        const body = o && o.body ? JSON.parse(o.body) : {};
        if (body.source === 'google') {
          return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'google', timezone: 'America/Los_Angeles', days: [{ date: '2026-12-18', label: 'Today', weekday: 'Fri', events: [{ title: 'Dinner', location: '', allDay: false, start: '2026-12-18T18:00:00-08:00', end: '2026-12-18T19:00:00-08:00', calendarId: 'home' }] }], calendars: [{ id: 'home', ok: true }], windowStart: '2026-11-29', windowEnd: '2027-01-23', spanDays: 56 }), { status: 200 }));
        }
      }
      return f(u, o);
    };
    return true;
  })()`);
  await p.evaluate(`window.dh.shell.refresh('calendar'), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] select.cal-google-pick')`);
  const before = await p.evaluate(`({ label: document.querySelector('[data-module="calendar"] .cal-google-pick-form .field-label')?.textContent, options: [...document.querySelector('[data-module="calendar"] select.cal-google-pick').options].map((o) => o.textContent), shown: [...document.querySelectorAll('[data-module="calendar"] .cal-google-row .cal-google-name')].map((n) => n.textContent.trim()) })`);
  if (before.label !== 'Add a calendar from this account') throw new Error('label ' + before.label);
  if (JSON.stringify(before.options) !== JSON.stringify(['Home (primary)', 'Family'])) throw new Error('options ' + JSON.stringify(before.options));
  if (!before.shown.some((n) => n.startsWith('Work'))) throw new Error('shown ' + JSON.stringify(before.shown));
  await p.evaluate(`(() => { const f = document.querySelector('[data-module="calendar"] .cal-google-pick-form'); f.querySelector('select').value = 'home'; f.requestSubmit(); return true; })()`);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .cal-google-row[data-id="home"] .cal-google-remove')`);
  const left = await p.evaluate(`[...document.querySelector('[data-module="calendar"] select.cal-google-pick').options].map((o) => o.value)`);
  if (JSON.stringify(left) !== JSON.stringify(['family'])) throw new Error('still addable ' + JSON.stringify(left));
  return true;
});

check('flashcards nudge: while cards are due, shows days since none were due and the last review time; hidden once nothing is due', async (p) => {
  const fc = '[data-module="flashcards"]';
  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  const saved = await p.evaluate(`(async () => (await window.dh.db.getAll('cards')).map((c) => ({ id: c.id, due: c.due ?? null, lastReviewedAt: c.lastReviewedAt ?? null })))()`);
  const setCards = async (mode) => p.evaluate(`(async () => {
    const db = window.dh.db, D = 86400000, now = Date.now();
    const saved = ${JSON.stringify(saved)};
    const decks = await db.getAll('decks');
    const archived = decks.find((d) => d.name === 'Archived')?.id;
    const cards = await db.getAll('cards');
    let i = 0;
    for (const c of cards) {
      const orig = saved.find((s) => s.id === c.id);
      if (orig) { c.due = orig.due; c.lastReviewedAt = orig.lastReviewedAt; }
      if (${JSON.stringify(mode)} !== 'restore' && c.deckId !== archived) {
        if (${JSON.stringify(mode)} === 'due') {
          // Oldest due card became due 3 days ago; last review was 5 days ago.
          c.due = i === 0 ? now - 3 * D - 3600000 : i === 1 ? now - D : now + 10 * D;
          c.lastReviewedAt = i === 2 ? now - 5 * D : null;
        } else {
          c.due = now + 10 * D;
        }
        i++;
      }
      await db.put('cards', c);
    }
    await window.dh.shell.refresh('flashcards');
    return i;
  })()`);
  try {
    await setCards('due');
    await p.waitFor(`document.getElementById('due-count').dataset.count === '2' && !!document.querySelector('${fc} .due-nudge')`);
    const dueText = await p.evaluate(`document.querySelector('${fc} .due-nudge').textContent.trim()`);
    if (!/^3 days since none were due\s*Last done: /.test(dueText) || dueText.endsWith('Never') || dueText.includes('null')) throw new Error('nudge text: ' + dueText);
    await setCards('none');
    await p.waitFor(`document.getElementById('due-count').dataset.count === '0' && !!document.querySelector('${fc} .caught-up')`);
    if (await p.evaluate(`!!document.querySelector('${fc} .due-nudge')`)) throw new Error('nudge still shown with nothing due');
  } finally {
    await setCards('restore');
    await p.waitFor(`!!document.querySelector('${fc} .deck-list')`);
  }
  return true;
});

// News: "Show all" opens a large modal with the pinned stories and every headline; pinning stays in sync with the card
check('news show all: "Show all" opens a large modal with pinned stories and all news; pin/unpin syncs with the card; Esc and the close button close it', async (p) => {
  const now = Date.now();
  const items = Array.from({ length: 24 }, (_, i) => ({ title: 'Example headline ' + (i + 1), link: 'https://news.google.com/rss/articles/showall-' + i, source: 'Example', published: now - i * 3600000, image: null, sourceIcon: null }));
  const pins = [
    { title: 'Pinned example story', link: 'https://news.google.com/rss/articles/showall-pin', source: 'Example', published: now, pinnedAt: now, pinnedUntil: null },
    { title: 'Example headline 3', link: items[2].link, source: 'Example', published: now, pinnedAt: now, pinnedUntil: now + 20 * 3600000 },
  ];
  const esc = async () => {
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  };
  const N = '[data-module="news"]';
  const D = 'dialog.news-modal';
  const storedPins = async () => p.evaluate(`JSON.parse(localStorage.getItem('dh.news.pins') || '[]').length`);
  try {
    await p.evaluate(`(() => {
      const f = window.__newsFetch || window.fetch;
      window.__newsFetch = f;
      window.fetch = (u, o) => String(u).includes('api/news.php')
        ? Promise.resolve(new Response(JSON.stringify({ ok: true, topic: '', items: ${JSON.stringify(items)} }), { status: 200 }))
        : f(u, o);
      localStorage.setItem('dh.news.pins', ${JSON.stringify(JSON.stringify(pins))});
      window.dh.shell.refresh('news');
      return true;
    })()`);
    await p.waitFor(`!!document.querySelector('${N} .news-show-all')`, 20000);
    const btn = await p.evaluate(`document.querySelector('${N} .news-show-all').textContent.trim()`);
    if (btn !== 'Show all (24)') throw new Error('button label: ' + btn);

    await p.evaluate(`document.querySelector('${N} .news-show-all').click(), true`);
    await p.waitFor(`!!document.querySelector('${D}[open]')`);
    const m = await p.evaluate(`(() => {
      const d = document.querySelector('${D}'); const b = d.getBoundingClientRect();
      return {
        wRatio: b.width / innerWidth, hRatio: b.height / innerHeight,
        headings: [...d.querySelectorAll('.news-modal-heading')].map((x) => x.textContent.trim()),
        pinned: [...d.querySelectorAll('.news-modal-section:first-child .is-pin-tile .headline-title')].map((x) => x.textContent),
        all: d.querySelectorAll('.has-thumbs > li').length,
        highlighted: [...d.querySelectorAll('.has-thumbs > li.is-pinned .headline-title')].map((x) => x.textContent),
        focusClose: document.activeElement.classList.contains('news-modal-close'),
        lock: document.body.classList.contains('has-modal'),
        scrollable: ['auto', 'scroll'].includes(getComputedStyle(d.querySelector('.news-modal-body')).overflowY),
      };
    })()`);
    if (!(m.wRatio > 0.85 && m.hRatio > 0.85)) throw new Error('modal not large: ' + JSON.stringify(m));
    if (JSON.stringify(m.headings) !== JSON.stringify(['Pinned 2', 'All news 24'])) throw new Error('sections: ' + JSON.stringify(m.headings));
    if (JSON.stringify(m.pinned) !== JSON.stringify(['Pinned example story', 'Example headline 3'])) throw new Error('pinned: ' + JSON.stringify(m.pinned));
    if (m.all !== 24) throw new Error('all news count: ' + m.all);
    if (JSON.stringify(m.highlighted) !== JSON.stringify(['Example headline 3'])) throw new Error('pinned highlight in all news: ' + JSON.stringify(m.highlighted));
    if (!m.focusClose || !m.lock || !m.scrollable) throw new Error('modal state: ' + JSON.stringify(m));

    // Pin a story from inside the modal: the modal's Pinned section and the card both update.
    await p.evaluate(`[...document.querySelectorAll('${D} .has-thumbs > li')].find((li) => li.querySelector('.headline-title').textContent === 'Example headline 5').querySelector('.pin-btn').click(), true`);
    await p.waitFor(`!!document.querySelector('${D} .popover-menu')`);
    await p.evaluate(`[...document.querySelectorAll('${D} .popover-menu [role="menuitem"]')].find((b) => b.textContent === 'Pin permanently').click(), true`);
    await p.waitFor(`document.querySelectorAll('${D} .is-pin-tile').length === 3`);
    if ((await storedPins()) !== 3) throw new Error('pin not stored');
    if (!(await p.evaluate(`[...document.querySelectorAll('${N} .is-pin-tile .headline-title')].some((x) => x.textContent === 'Example headline 5') || [...document.querySelectorAll('${N} .news-page-btn')].some((b) => b.textContent === 'Pins 3')`))) throw new Error('card did not pick up the pin');

    // Unpin it again from the modal's pinned tile.
    await p.evaluate(`[...document.querySelectorAll('${D} .is-pin-tile')].find((li) => li.querySelector('.headline-title').textContent === 'Example headline 5').querySelector('.pin-btn').click(), true`);
    await p.waitFor(`!!document.querySelector('${D} .pin-type-popover .pin-pop-unpin')`);
    await p.evaluate(`document.querySelector('${D} .pin-type-popover .pin-pop-unpin').click(), true`);
    await p.waitFor(`document.querySelectorAll('${D} .is-pin-tile').length === 2`);
    if ((await storedPins()) !== 2) throw new Error('unpin not stored');

    // Escape closes the modal and returns focus to "Show all".
    await esc();
    await p.waitFor(`!document.querySelector('${D}')`);
    const after = await p.evaluate(`({ lock: document.body.classList.contains('has-modal'), focus: document.activeElement.classList.contains('news-show-all') })`);
    if (after.lock || !after.focus) throw new Error('after Esc: ' + JSON.stringify(after));

    // The close button closes it too.
    await p.evaluate(`document.querySelector('${N} .news-show-all').click(), true`);
    await p.waitFor(`!!document.querySelector('${D}[open]')`);
    await p.evaluate(`document.querySelector('${D} .news-modal-close').click(), true`);
    await p.waitFor(`!document.querySelector('${D}')`);
    if (await p.evaluate(`document.body.classList.contains('has-modal')`)) throw new Error('scroll lock left after close button');
  } finally {
    await p.evaluate(`(() => { if (window.__newsFetch) { window.fetch = window.__newsFetch; delete window.__newsFetch; } localStorage.removeItem('dh.news.pins'); document.querySelector('${D} .news-modal-close')?.click(); window.dh.shell.refresh('news'); return true; })()`);
  }
  return true;
});

check('Line chains: Left/Right show one chain alone, stepping through the same chains in the same order as the bottom-right legend popover; Esc shows all', async (p) => {
  const set = (k, v) => p.evaluate(`(async () => { await window.dh.db.setSetting(KEY, VAL); return true; })()`.replace('KEY', JSON.stringify(k)).replace('VAL', JSON.stringify(v)));
  await set('layout', null);
  // Three chains: links-sites, stocks-weather, news-calendar.
  await set('layout.connections', [{ a: 'links', b: 'sites' }, { a: 'stocks', b: 'weather' }, { a: 'news', b: 'calendar' }]);
  await p.reload();
  await p.waitFor(`window.dh.ready && document.querySelectorAll('.conn-layer-back .conn').length === 3 && !document.querySelector('.line-legend-toggle').hidden`);
  const press = async (key) => {
    // The search box has focus on load, and arrows typed in a field are left alone.
    await p.evaluate(`document.activeElement && document.activeElement.blur(), true`);
    const code = key === 'Escape' ? 27 : key === 'ArrowLeft' ? 37 : 39;
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
    await new Promise((r) => setTimeout(r, 250));
  };
  if (!(await p.evaluate(`!!document.querySelector('.line-legend-popover')`))) {
    await p.evaluate(`document.querySelector('.line-legend-toggle').click(), true`);
    await p.waitFor(`!!document.querySelector('.line-legend-popover')`);
  }
  const state = async () => {
    if (!(await p.evaluate(`!!document.querySelector('.line-legend-popover')`))) {
      await p.evaluate(`document.querySelector('.line-legend-toggle').click(), true`);
      await p.waitFor(`!!document.querySelector('.line-legend-popover')`);
    }
    return p.evaluate(`(() => ({
    chains: [...document.querySelectorAll('.line-legend-popover .line-legend-chain')].map((r) => r.dataset.chain),
    solo: [...document.querySelectorAll('.line-legend-popover .line-legend-chain.is-solo')].map((r) => r.dataset.chain),
    drawn: [...document.querySelectorAll('.conn-layer-back .conn')].map((g) => [g.dataset.a, g.dataset.b].sort().join('|')).sort(),
    live: document.getElementById('line-solo-status')?.textContent || '',
    btn: document.querySelector('.line-legend-toggle').getAttribute('aria-label'),
  }))()`);
  };
  const expectChain = async (label, s, want) => {
    if (s.solo.length !== 1 || s.solo[0] !== want) throw new Error(label + ': solo ' + JSON.stringify(s.solo) + ', want ' + want);
    const ids = want.split('|');
    const inChain = (pair) => pair.split('|').every((id) => ids.includes(id));
    if (!s.drawn.length || !s.drawn.every(inChain)) throw new Error(label + ': drawn ' + JSON.stringify(s.drawn) + ' not only in ' + want);
    if (!/^Showing only /.test(s.live)) throw new Error(label + ': announcement ' + JSON.stringify(s.live));
  };
  let s = await state();
  if (s.chains.length !== 3 || s.solo.length) throw new Error('initial: ' + JSON.stringify(s));
  const [c0, c1, c2] = s.chains;
  const steps = [];
  await press('ArrowRight'); s = await state(); await expectChain('Right from all', s, c0); steps.push(s.solo[0]);
  await press('ArrowRight'); s = await state(); await expectChain('Right to second', s, c1); steps.push(s.solo[0]);
  await press('ArrowRight'); s = await state(); await expectChain('Right to third', s, c2); steps.push(s.solo[0]);
  await press('ArrowRight'); s = await state(); await expectChain('Right wraps to first', s, c0);
  await press('ArrowLeft'); s = await state(); await expectChain('Left wraps to last', s, c2);
  await press('Escape'); // while the legend popover is open, Esc first closes the popover
  if (await p.evaluate(`!!document.querySelector('.line-legend-popover')`)) throw new Error('Esc did not close the legend popover');
  await press('Escape'); s = await state();
  if (s.solo.length || s.drawn.length !== 3) throw new Error('Esc did not show all: ' + JSON.stringify(s));
  await press('ArrowLeft'); s = await state(); await expectChain('Left from all', s, c2);
  // Clicking the active chain's Only button in the popover shows all again.
  await p.evaluate(`[...document.querySelectorAll('.line-legend-popover .line-legend-chain.is-solo .line-legend-only')][0].click(), true`);
  await new Promise((r) => setTimeout(r, 250));
  s = await state();
  if (s.solo.length || s.drawn.length !== 3) throw new Error('clicking the active chain did not show all: ' + JSON.stringify(s));
  // Clicking a chain's Only button, then Right, continues from that chain.
  await p.evaluate(`document.querySelectorAll('.line-legend-popover .line-legend-chain .line-legend-only')[0].click(), true`);
  await new Promise((r) => setTimeout(r, 250));
  await press('ArrowRight'); s = await state(); await expectChain('Right after picking the first chain', s, c1);
  await press('Escape');
  await p.evaluate(`document.querySelector('.line-legend-popover') ? document.querySelector('.line-legend-toggle').click() : null, true`);
  await set('layout.connections', []);
  await p.reload();
  return 'order ' + s.chains.join(', ') + '; Right ' + steps.join(' -> ');
});

// Calendar: header link next to the "Calendar" title opens Google Calendar in a new tab
check('calendar: Open Google Calendar link sits next to the Calendar title and opens calendar.google.com in a new tab', async (p) => {
  const sel = '[data-module="calendar"] > .card-head > a.card-title-link';
  const present = '!!document.querySelector(' + JSON.stringify(sel) + ')';
  await p.waitFor(present);
  const read = () => p.evaluate('(() => { const a = document.querySelector(' + JSON.stringify(sel) + '); if (!a) return null; const head = a.parentElement; const h2 = head.querySelector("h2"); const t = h2.getBoundingClientRect(); const l = a.getBoundingClientRect(); const tools = head.querySelector(".card-tools").getBoundingClientRect(); return { href: a.getAttribute("href"), target: a.getAttribute("target"), rel: a.getAttribute("rel") || "", label: a.getAttribute("aria-label") || "", title: a.getAttribute("title") || "", icon: !!a.querySelector("svg"), visible: a.getClientRects().length > 0, afterTitle: h2.nextElementSibling === a, inTools: !!a.closest(".card-tools"), gapToTitle: Math.round(l.left - t.right), gapToTools: Math.round(tools.left - l.right), sameRow: Math.abs((l.top + l.bottom) / 2 - (t.top + t.bottom) / 2) < 12 }; })()');
  const ok = (a, where) => {
    if (!a) throw new Error('link missing ' + where);
    if (a.href !== 'https://calendar.google.com/') throw new Error('href ' + a.href);
    if (a.target !== '_blank') throw new Error('target ' + a.target);
    if (!a.rel.split(/\s+/).includes('noopener')) throw new Error('rel ' + a.rel);
    if (!a.label || !a.title || !a.icon || !a.visible) throw new Error('link not accessible/visible ' + where + ': ' + JSON.stringify(a));
    if (!a.afterTitle || a.inTools) throw new Error('link not right after the title ' + where + ': ' + JSON.stringify(a));
    if (!a.sameRow || a.gapToTitle < 0 || a.gapToTitle > 16) throw new Error('link not next to the title ' + where + ': ' + JSON.stringify(a));
  };
  const a = await read();
  ok(a, 'in normal view');
  // On the narrow compact card the header is full, so only check the link is not inside the tools group.
  if (a.gapToTools < 0) throw new Error('link overlaps the header tools: ' + JSON.stringify(a));
  const toggle = () => p.evaluate('document.querySelector(\'[data-module="calendar"] .expand-toggle\').click(), true');
  await toggle();
  await p.waitFor('document.querySelector(\'[data-module="calendar"]\').classList.contains("expanded")');
  await p.waitFor(present);
  ok(await read(), 'when expanded');
  await toggle();
  await p.waitFor('!document.querySelector(\'[data-module="calendar"]\').classList.contains("expanded")');
  const customize = () => p.evaluate('document.getElementById("customize-toggle").click(), true');
  await customize();
  await p.waitFor('document.body.classList.contains("is-customizing")');
  await p.waitFor(present);
  ok(await read(), 'in Customize');
  await customize();
  await p.waitFor('!document.body.classList.contains("is-customizing")');
  return 'href ' + a.href + ', target ' + a.target + ', rel ' + a.rel + '; ' + a.gapToTitle + 'px from the title, ' + a.gapToTools + 'px from the tools; also next to the title when expanded and in Customize';
});

check('Self-Care Trackers: card right after ADHD Focus Techniques, with both tracker links opening in a new tab', async (p) => {
  await p.waitFor(`document.querySelector('[data-module="selfcare"]')?.dataset.state === 'ready'`);
  const r = await p.evaluate(`(() => {
    const cards = [...document.querySelectorAll('#grid > [data-module]')].map((c) => c.dataset.module);
    const card = document.querySelector('[data-module="selfcare"]');
    return {
      title: card.querySelector('.card-head h2').textContent,
      afterAdhd: cards[cards.indexOf('adhd') + 1],
      rows: [...card.querySelectorAll('.selfcare-row')].map((li) => {
        const a = li.querySelector('a');
        return { name: a.querySelector('.link-label span').textContent.trim(), desc: a.querySelector('.selfcare-desc')?.textContent.trim() || '', href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') || '' };
      }),
    };
  })()`);
  if (r.title !== 'Self-Care Trackers' || r.afterAdhd !== 'selfcare') throw new Error('placement/title: ' + JSON.stringify(r));
  const want = [
    ['Work/Life/Burnout Balance', 'https://wengindustries.com/app/persist-tally/?open=balance'],
    ['Nutrients', 'http://localhost:8888/weng/app/nutrients/'],
  ];
  if (r.rows.length !== 2) throw new Error('rows: ' + r.rows.length);
  r.rows.forEach((row, i) => {
    if (row.name !== want[i][0] || row.href !== want[i][1] || row.target !== '_blank' || !/\bnoopener\b/.test(row.rel)) throw new Error('link ' + i + ': ' + JSON.stringify(row));
    if (!row.desc) throw new Error('missing description ' + i);
  });
  return r.rows.map((x) => x.name + ' -> ' + x.href).join('; ');
});

check('Self-Care Trackers: saved layout without it gets the card right after ADHD Focus Techniques', async (p) => {
  await p.evaluate(`(async () => { const l = window.dh.getLayout().filter((x) => x.id !== 'selfcare'); await window.dh.db.setSetting('layout', l); return true; })()`);
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('[data-module="selfcare"]')`);
  const order = await p.evaluate(`window.dh.getLayout().map((x) => x.id)`);
  await p.evaluate(`(async () => { await window.dh.db.setSetting('layout', null); return true; })()`);
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('[data-module="selfcare"]')`);
  if (order[order.indexOf('adhd') + 1] !== 'selfcare') throw new Error('order: ' + order.join(','));
  return true;
});


check('Solo groups: clicking a standalone card\'s connector dot offers Cancel / Make its own group; the card gets a colored border, joins Left/Right cycling and the legend, persists, and can be removed or merged by connecting', async (p) => {
  const set = (k, v) => p.evaluate('(async () => { await window.dh.db.setSetting(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + '); return true; })()');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await set('layout', null);
  await set('layout.connections', [{ a: 'links', b: 'sites' }]);
  await set('layout.soloGroups', []);
  await p.reload();
  await p.waitFor('window.dh.ready && document.querySelectorAll(".conn-layer-back .conn").length === 1');
  const press = async (key) => {
    await p.evaluate('document.activeElement && document.activeElement.blur(), true');
    const code = key === 'Escape' ? 27 : key === 'ArrowLeft' ? 37 : 39;
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
    await sleep(250);
  };
  const mouse = (type, x, y, extra = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
  const clickDot = async (id, side = 'top') => {
    const pt = await p.evaluate('(() => { const d = document.querySelector(' + JSON.stringify('[data-module="' + id + '"] .conn-dot-' + side) + '); d.scrollIntoView({ block: "center" }); const r = d.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()');
    await mouse('mouseMoved', pt.x, pt.y);
    await mouse('mousePressed', pt.x, pt.y, { clickCount: 1 });
    await mouse('mouseReleased', pt.x, pt.y, { clickCount: 1 });
    await sleep(250);
  };
  const menuItems = () => p.evaluate('[...document.querySelectorAll(".popover-menu [role=menuitem]")].map((b) => b.textContent)');
  const pick = async (label) => {
    const ok = await p.evaluate('(() => { const b = [...document.querySelectorAll(".popover-menu [role=menuitem]")].find((x) => x.textContent === ' + JSON.stringify(label) + '); if (!b) return false; b.click(); return true; })()');
    if (!ok) throw new Error('menu item missing: ' + label);
    await sleep(250);
  };
  const soloCards = () => p.evaluate('[...document.querySelectorAll(".grid > .card.is-solo-group")].map((c) => c.dataset.module)');
  const savedSolo = () => p.evaluate('window.dh.db.getSetting("layout.soloGroups", null)');
  const customizing = () => p.evaluate('document.body.classList.contains("is-customizing")');
  const setCustomize = async (on) => {
    if ((await customizing()) !== on) await p.evaluate('document.getElementById("customize-toggle").click(), true');
    await p.waitFor('document.body.classList.contains("is-customizing") === ' + on);
    await sleep(300);
  };

  await setCustomize(true);
  // Clicking a connected card's dot does nothing.
  await clickDot('links');
  if ((await menuItems()).length) throw new Error('menu opened on a connected card: ' + JSON.stringify(await menuItems()));
  // Standalone card: Cancel + Make its own group.
  await clickDot('notes');
  let items = await menuItems();
  if (JSON.stringify(items) !== JSON.stringify(['Cancel', 'Make its own group'])) throw new Error('standalone menu: ' + JSON.stringify(items));
  // Escape closes the menu without changing anything.
  await press('Escape');
  if ((await menuItems()).length) throw new Error('Esc did not close the menu');
  if ((await soloCards()).length) throw new Error('Esc made a solo group');
  await clickDot('notes');
  await pick('Cancel');
  if ((await menuItems()).length || (await soloCards()).length) throw new Error('Cancel did not just close the menu');
  await clickDot('notes');
  await pick('Make its own group');
  let solos = await soloCards();
  if (JSON.stringify(solos) !== JSON.stringify(['notes'])) throw new Error('solo border missing: ' + JSON.stringify(solos));
  const border = await p.evaluate('(() => { const c = document.querySelector("[data-module=notes]"); const s = getComputedStyle(c); const probe = document.createElement("span"); probe.style.color = "var(--line-pine)"; document.body.append(probe); const pine = getComputedStyle(probe).color; probe.remove(); return { color: s.borderTopColor, width: s.borderTopWidth, style: s.borderTopStyle, pine }; })()');
  if (border.color !== border.pine || border.style !== 'solid' || parseFloat(border.width) < 2) throw new Error('solo border style: ' + JSON.stringify(border));
  if (JSON.stringify(await savedSolo()) !== JSON.stringify([{ id: 'notes' }])) throw new Error('saved solo: ' + JSON.stringify(await savedSolo()));
  // Lines panel lists the solo group.
  await p.evaluate('document.querySelector(".lines-toggle") && document.querySelector(".lines-toggle").getAttribute("aria-expanded") !== "true" ? document.querySelector(".lines-toggle").click() : null, true');
  await sleep(200);
  const panelSolo = await p.evaluate('[...document.querySelectorAll(".lines-panel .lines-row-solo")].map((r) => r.dataset.solo)');
  if (JSON.stringify(panelSolo) !== JSON.stringify(['notes'])) throw new Error('Lines panel solo rows: ' + JSON.stringify(panelSolo));

  // Persists across reload.
  await p.reload();
  await p.waitFor('window.dh.ready && document.querySelectorAll(".grid > .card.is-solo-group").length === 1');

  // Outside Customize: legend lists the solo group, Left/Right cycles into it.
  await setCustomize(false);
  const legendChains = async () => {
    if (!(await p.evaluate('!!document.querySelector(".line-legend-popover")'))) {
      await p.evaluate('document.querySelector(".line-legend-toggle").click(), true');
      await p.waitFor('!!document.querySelector(".line-legend-popover")');
    }
    return p.evaluate('({ chains: [...document.querySelectorAll(".line-legend-popover .line-legend-chain")].map((r) => r.dataset.chain), solo: [...document.querySelectorAll(".line-legend-popover .line-legend-chain.is-solo")].map((r) => r.dataset.chain), faded: [...document.querySelectorAll(".grid > .card.is-chain-faded")].map((c) => c.dataset.module), notesFaded: document.querySelector("[data-module=notes]").classList.contains("is-chain-faded") })');
  };
  if (await p.evaluate('document.querySelector(".line-legend-toggle").hidden')) throw new Error('legend button hidden');
  let lg = await legendChains();
  if (lg.chains.length !== 2 || !lg.chains.includes('notes')) throw new Error('legend chains: ' + JSON.stringify(lg));
  const steps = [];
  for (let i = 0; i < 2; i++) {
    await press('ArrowRight');
    lg = await legendChains();
    if (lg.solo.length !== 1) throw new Error('Right step ' + i + ': ' + JSON.stringify(lg));
    steps.push(lg.solo[0]);
  }
  if (!steps.includes('notes')) throw new Error('cycling never focused the solo group: ' + steps.join(', '));
  if (lg.solo[0] === 'notes' && (lg.notesFaded || !lg.faded.length)) throw new Error('solo group focus: ' + JSON.stringify(lg));
  if (lg.solo[0] !== 'notes' && !lg.notesFaded) throw new Error('solo card not faded while another chain is shown: ' + JSON.stringify(lg));
  await press('Escape');
  await press('Escape');

  // Click again: Cancel + Remove own group.
  await setCustomize(true);
  await clickDot('notes');
  items = await menuItems();
  if (JSON.stringify(items) !== JSON.stringify(['Cancel', 'Remove own group'])) throw new Error('own-group menu: ' + JSON.stringify(items));
  // Outside click closes.
  await mouse('mousePressed', 5, 400, { clickCount: 1 });
  await mouse('mouseReleased', 5, 400, { clickCount: 1 });
  await sleep(200);
  if ((await menuItems()).length) throw new Error('outside click did not close the menu');
  await clickDot('notes');
  await pick('Remove own group');
  if ((await soloCards()).length || (await savedSolo()).length) throw new Error('Remove own group left it: ' + JSON.stringify(await savedSolo()));

  // Dragging from a standalone dot onto another card still connects, and no menu opens.
  const pts = await p.evaluate('(() => { const d = document.querySelector("[data-module=notes] .conn-dot-left"); d.scrollIntoView({ block: "center" }); const a = d.getBoundingClientRect(); const t = document.querySelector("[data-module=links]").getBoundingClientRect(); return { x1: a.left + a.width / 2, y1: a.top + a.height / 2, x2: t.left + t.width / 2, y2: t.top + t.height / 2 }; })()');
  await mouse('mouseMoved', pts.x1, pts.y1);
  await mouse('mousePressed', pts.x1, pts.y1, { clickCount: 1 });
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', pts.x1 + (pts.x2 - pts.x1) * i / 6, pts.y1 + (pts.y2 - pts.y1) * i / 6, { button: 'left', buttons: 1 });
  await mouse('mouseReleased', pts.x2, pts.y2, { clickCount: 1 });
  await sleep(300);
  if ((await menuItems()).length) throw new Error('menu opened after a drag');
  const nLines = await p.evaluate('document.querySelectorAll(".conn-layer-back .conn").length');
  if (nLines !== 2) throw new Error('drag from standalone dot did not connect: ' + nLines + ' lines');

  // A solo group that gets connected merges into that chain.
  await p.evaluate('[...document.querySelectorAll(".conn-layer-front .conn-hit")][0].dispatchEvent(new MouseEvent("click", { bubbles: true })), true');
  await set('layout.connections', [{ a: 'links', b: 'sites' }]);
  await set('layout.soloGroups', [{ id: 'notes', color: 'blue' }]);
  await p.reload();
  await p.waitFor('window.dh.ready && document.querySelectorAll(".grid > .card.is-solo-group").length === 1');
  await setCustomize(true);
  const pts2 = await p.evaluate('(() => { const d = document.querySelector("[data-module=notes] .conn-dot-left"); d.scrollIntoView({ block: "center" }); const a = d.getBoundingClientRect(); const t = document.querySelector("[data-module=links]").getBoundingClientRect(); return { x1: a.left + a.width / 2, y1: a.top + a.height / 2, x2: t.left + t.width / 2, y2: t.top + t.height / 2 }; })()');
  await mouse('mouseMoved', pts2.x1, pts2.y1);
  await mouse('mousePressed', pts2.x1, pts2.y1, { clickCount: 1 });
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', pts2.x1 + (pts2.x2 - pts2.x1) * i / 6, pts2.y1 + (pts2.y2 - pts2.y1) * i / 6, { button: 'left', buttons: 1 });
  await mouse('mouseReleased', pts2.x2, pts2.y2, { clickCount: 1 });
  await sleep(300);
  solos = await soloCards();
  const saved2 = await savedSolo();
  const lines2 = await p.evaluate('document.querySelectorAll(".conn-layer-back .conn").length');
  if (lines2 !== 2 || solos.length || (saved2 && saved2.length)) throw new Error('connected solo group did not merge: ' + JSON.stringify({ lines2, solos, saved2 }));

  await setCustomize(false);
  await set('layout.connections', []);
  await set('layout.soloGroups', []);
  await p.reload();
  return 'cycled ' + steps.join(' -> ');
});


check('Chain order: dragging a grip (or Up/Down on it) in the bottom-right legend rearranges groups, Left/Right cycling follows the new order, the focused group stays focused, the order persists across reload, and Reset layout clears it', async (p) => {
  const set = (k, v) => p.evaluate('(async () => { await window.dh.db.setSetting(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + '); return true; })()');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  await setCustomize(p, false);
  await set('layout', null);
  await set('layout.connections', [{ a: 'links', b: 'sites' }, { a: 'news', b: 'calendar' }, { a: 'weather', b: 'stocks' }]);
  await set('layout.soloGroups', [{ id: 'notes' }]);
  await set('layout.chainOrder', []);
  await p.reload();
  await p.waitFor('window.dh.ready && document.querySelectorAll(".conn-layer-back .conn").length === 3');
  const press = async (key, target = null) => {
    if (target) await p.evaluate('document.querySelector(' + JSON.stringify(target) + ').focus(), true');
    else await p.evaluate('document.activeElement && document.activeElement.blur(), true');
    const codes = { Escape: 27, ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40 };
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: codes[key] });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: codes[key] });
    await sleep(250);
  };
  const mouse = (type, x, y, extra = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
  const openLegend = async () => {
    if (!(await p.evaluate('!!document.querySelector(".line-legend-popover")'))) {
      await p.evaluate('document.querySelector(".line-legend-toggle").click(), true');
      await p.waitFor('!!document.querySelector(".line-legend-popover")');
    }
    await sleep(150);
  };
  const rows = () => p.evaluate('[...document.querySelectorAll(".line-legend-popover .line-legend-chain")].map((r) => r.dataset.key)');
  const focused = () => p.evaluate('[...document.querySelectorAll(".line-legend-popover .line-legend-chain.is-solo")].map((r) => r.dataset.key)');
  const savedOrder = () => p.evaluate('window.dh.db.getSetting("layout.chainOrder", null)');
  const keyOf = (ids) => ids.slice().sort().join('|');
  await openLegend();
  const initial = await rows();
  if (initial.length !== 4) throw new Error('expected 4 groups: ' + JSON.stringify(initial));
  const grips = await p.evaluate('document.querySelectorAll(".line-legend-popover .line-legend-grip").length');
  if (grips !== 4) throw new Error('expected a grip per row, got ' + grips);

  // Drag the last row's grip above the first row.
  const pts = await p.evaluate('(() => { const rs = [...document.querySelectorAll(".line-legend-popover .line-legend-chain")]; const g = rs[rs.length - 1].querySelector(".line-legend-grip").getBoundingClientRect(); const f = rs[0].getBoundingClientRect(); return { x0: g.left + g.width / 2, y0: g.top + g.height / 2, x1: f.left + f.width / 2, y1: f.top + 2 }; })()');
  await mouse('mouseMoved', pts.x0, pts.y0);
  await mouse('mousePressed', pts.x0, pts.y0, { clickCount: 1 });
  for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', pts.x0 + (pts.x1 - pts.x0) * i / 6, pts.y0 + (pts.y1 - pts.y0) * i / 6, { button: 'left', buttons: 1 }); await sleep(30); }
  const marked = await p.evaluate('document.querySelectorAll(".line-legend-popover .line-legend-chain.drop-before").length');
  await mouse('mouseReleased', pts.x1, pts.y1, { clickCount: 1 });
  await sleep(250);
  const dragged = [initial[3], initial[0], initial[1], initial[2]];
  let now = await rows();
  if (!eq(now, dragged)) throw new Error('after drag: ' + JSON.stringify(now) + ' expected ' + JSON.stringify(dragged) + ' (drop marker ' + marked + ')');
  if (!eq(await savedOrder(), dragged)) throw new Error('saved order after drag: ' + JSON.stringify(await savedOrder()));
  if (!marked) throw new Error('no drop indicator while dragging');
  // Dragging must not have focused/soloed a group.
  if ((await focused()).length) throw new Error('drag changed the focused group');

  // Keyboard: focus the grip of the second row and move it down.
  const gripSel = '.line-legend-popover .line-legend-chain[data-key="' + dragged[1] + '"] .line-legend-grip';
  await press('ArrowDown', gripSel);
  const keyed = [dragged[0], dragged[2], dragged[1], dragged[3]];
  now = await rows();
  if (!eq(now, keyed)) throw new Error('after ArrowDown on grip: ' + JSON.stringify(now) + ' expected ' + JSON.stringify(keyed));
  const gripFocused = await p.evaluate('document.activeElement && document.activeElement.classList.contains("line-legend-grip") ? document.activeElement.closest(".line-legend-chain").dataset.key : null');
  if (gripFocused !== dragged[1]) throw new Error('focus not kept on moved grip: ' + gripFocused);

  // Focus the second group with Only, then move it to the top; it stays focused.
  await p.evaluate('document.querySelectorAll(".line-legend-popover .line-legend-chain .line-legend-only")[1].click(), true');
  await sleep(250);
  let f = await focused();
  if (!eq(f, [keyed[1]])) throw new Error('Only did not focus second group: ' + JSON.stringify(f));
  await press('ArrowUp', '.line-legend-popover .line-legend-chain[data-key="' + keyed[1] + '"] .line-legend-grip');
  const reordered = [keyed[1], keyed[0], keyed[2], keyed[3]];
  now = await rows();
  if (!eq(now, reordered)) throw new Error('after ArrowUp on grip: ' + JSON.stringify(now) + ' expected ' + JSON.stringify(reordered));
  f = await focused();
  if (!eq(f, [keyed[1]])) throw new Error('focused group lost after reorder: ' + JSON.stringify(f));

  // Left/Right cycles in the legend's order, starting from the focused group's new position.
  const cycle = [];
  for (let i = 0; i < 4; i++) { await press('ArrowRight'); cycle.push((await focused())[0]); }
  if (!eq(cycle, [reordered[1], reordered[2], reordered[3], reordered[0]])) throw new Error('cycling order: ' + JSON.stringify(cycle) + ' expected from ' + JSON.stringify(reordered));
  await press('Escape');

  // Persists across reload.
  await p.reload();
  await p.waitFor('window.dh.ready && document.querySelectorAll(".conn-layer-back .conn").length === 3');
  await openLegend();
  now = await rows();
  if (!eq(now, reordered)) throw new Error('order after reload: ' + JSON.stringify(now));
  const cyc2 = [];
  for (let i = 0; i < 4; i++) { await press('ArrowRight'); cyc2.push((await focused())[0]); }
  if (!eq(cyc2, reordered)) throw new Error('cycling after reload: ' + JSON.stringify(cyc2));
  await press('Escape');

  // A new group is appended after the ordered ones.
  await set('layout.soloGroups', [{ id: 'notes' }, { id: 'habits' }]);
  await p.reload();
  await p.waitFor('window.dh.ready && document.querySelectorAll(".conn-layer-back .conn").length === 3');
  await openLegend();
  now = await rows();
  if (!eq(now, [...reordered, 'habits'])) throw new Error('new group not appended: ' + JSON.stringify(now));

  // Reset layout clears the custom order.
  await setCustomize(p, true);
  await p.evaluate('document.getElementById("reset-layout").click(), true');
  await sleep(500);
  const afterReset = await savedOrder();
  if (afterReset && afterReset.length) throw new Error('Reset layout kept chain order: ' + JSON.stringify(afterReset));
  await setCustomize(p, false);

  await set('layout.connections', []);
  await set('layout.soloGroups', []);
  await set('layout.chainOrder', []);
  await p.reload();
  return 'drag ' + initial.join(',') + ' -> ' + dragged.join(',') + '; cycled ' + cycle.join(' -> ');
});

check('Shortcuts: the modifier shortcut sheet lists Left/Right for card-group cycling, and the bottom-right chains popover shows the Left/Right/Esc hint', async (p) => {
  const set = (k, v) => p.evaluate('(async () => { await window.dh.db.setSetting(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + '); return true; })()');
  await setCustomize(p, false);
  await set('layout.connections', [{ a: 'links', b: 'sites' }, { a: 'news', b: 'calendar' }]);
  await set('layout.soloGroups', []);
  await set('layout.chainOrder', []);
  await p.reload();
  await p.waitFor('window.dh.ready && document.querySelectorAll(".conn-layer-back .conn").length === 2');
  await p.evaluate('document.activeElement && document.activeElement.blur(), true');
  await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: 1 });
  await p.waitFor(`document.querySelector('.shortcuts-lower-third').classList.contains('is-visible')`);
  const rows = await p.evaluate(`[...document.querySelectorAll('.shortcuts-list li')].map((li) => ({ keys: [...li.querySelectorAll('kbd')].map((k) => k.textContent), lines: li.querySelector('.shortcuts-label-multi') ? [...li.querySelectorAll('.shortcuts-label-multi > span')].map((s) => s.textContent) : [li.querySelector('.shortcuts-label').textContent] }))`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 });
  // Left/Right for card groups is one entry; the flashcard-side use now lives in the Flashcards section.
  const arrows = rows.filter((r) => r.keys.join('') === '\u2190\u2192');
  if (arrows.length !== 2) throw new Error('expected Left/Right for groups and for flashcard sides, got ' + JSON.stringify(arrows));
  if (JSON.stringify(arrows[0].lines) !== JSON.stringify(['Cycle card groups into focus'])) throw new Error('Left/Right labels: ' + JSON.stringify(arrows[0].lines));
  if (JSON.stringify(arrows[1].lines) !== JSON.stringify(['Previous or next flashcard side, while reviewing a tile'])) throw new Error('flashcard Left/Right label: ' + JSON.stringify(arrows[1].lines));
  if (rows.some((r) => r.lines.includes('Show only the previous or next line'))) throw new Error('old Left/Right wording still shown');

  if (!(await p.evaluate('!!document.querySelector(".line-legend-popover")'))) {
    await p.evaluate(`document.querySelector('.line-legend-toggle').click(), true`);
    await p.waitFor('!!document.querySelector(".line-legend-popover")');
  }
  const hint = await p.evaluate(`(() => { const h = document.querySelector('.line-legend-popover .line-legend-keys'); return h ? { keys: [...h.querySelectorAll('kbd')].map((k) => k.textContent), text: h.textContent.replace(/\\s+/g, ' ').trim(), visible: h.getBoundingClientRect().height > 0 } : null; })()`);
  if (!hint || !hint.visible) throw new Error('legend shortcut hint missing: ' + JSON.stringify(hint));
  if (hint.keys.join('|') !== '\u2190|\u2192|Esc') throw new Error('legend hint keys: ' + JSON.stringify(hint));
  if (!/cycle groups/.test(hint.text) || !/show all/.test(hint.text)) throw new Error('legend hint text: ' + JSON.stringify(hint));
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await set('layout.connections', []);
  await p.reload();
  return 'sheet ' + arrows[0].keys.join('') + ' ' + arrows[0].lines.join(' / ') + '; legend ' + hint.text;
});

check('flashcards tiles: on the Rate page Shift+Left/Right move the rating highlight without cycling groups, and Enter submits it', async (p) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fc = '[data-module="flashcards"]';
  const set = (k, v) => p.evaluate('(async () => { await window.dh.db.setSetting(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + '); return true; })()');
  const key = async (k, { shift = false } = {}) => {
    await p.evaluate('document.activeElement && document.activeElement.blur(), true');
    const code = k === 'Enter' ? 13 : k === 'ArrowLeft' ? 37 : 39;
    const mods = shift ? 8 : 0;
    if (shift) await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: 8 });
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, modifiers: mods });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code, modifiers: mods });
    if (shift) await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
    await sleep(250);
  };
  const pref = await p.evaluate(`window.dh.db.getSetting('flashcards.reviewDisplay', 'single')`);
  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  await sleep(300);
  await set('flashcards.reviewDisplay', 'tiles');
  await set('layout.connections', [{ a: 'links', b: 'sites' }, { a: 'news', b: 'calendar' }]);
  await set('layout.soloGroups', []);
  await set('layout.chainOrder', []);
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('${fc} .start-review') && document.querySelectorAll('.conn-layer-back .conn').length === 2`);
  await p.evaluate(`document.querySelector('${fc} .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .review-tiles .review-tile')`);
  await sleep(300);

  const tileState = () => p.evaluate(`(() => {
    const tiles = [...document.querySelectorAll('${fc} .review-tiles .review-tile')];
    const t = tiles.find((x) => x.classList.contains('is-active')) || tiles[0];
    const grades = [...(t?.querySelectorAll('.tile-rate .grade') || [])];
    const sel = t?.querySelector('.tile-rate .grade.is-rate-selected');
    return {
      id: t?.dataset.cardId,
      face: [...(t?.classList || [])].find((c) => c.startsWith('is-face-')),
      grades: grades.map((b) => b.querySelector('.btn-label')?.textContent.trim()),
      selected: grades.findIndex((b) => b.classList.contains('is-rate-selected')),
      outline: sel ? getComputedStyle(sel).outlineStyle + ' ' + getComputedStyle(sel).outlineWidth : null,
      reviewed: tiles.filter((x) => x.classList.contains('is-reviewed')).length,
      faded: document.querySelectorAll('.card.is-chain-faded').length,
    };
  })()`);

  await p.evaluate(`(() => { const t = document.querySelector('${fc} .review-tiles .review-tile'); t.click(); return true; })()`);
  for (let i = 0; i < 2; i++) {
    const s0 = await tileState();
    if (s0.face === 'is-face-rate') break;
    await key('ArrowRight');
  }
  let st = await tileState();
  if (st.face !== 'is-face-rate' || st.grades.length !== 4) throw new Error('not on Rate page: ' + JSON.stringify(st));
  if (st.selected !== 2 || st.grades[st.selected] !== 'Good') throw new Error('Rate page did not preselect the default rating (Good): ' + JSON.stringify(st));
  if (!/^solid/.test(st.outline || '')) throw new Error('preselected default not visibly outlined: ' + JSON.stringify(st));
  const rateId = st.id;

  const seen = [];
  const expectSel = async (label, want) => {
    st = await tileState();
    seen.push(st.selected);
    if (st.selected !== want) throw new Error(label + ': ' + JSON.stringify(st));
    if (st.faded !== 0) throw new Error(label + ': card groups were cycled: ' + JSON.stringify(st));
    if (st.face !== 'is-face-rate' || st.id !== rateId) throw new Error(label + ': tile changed: ' + JSON.stringify(st));
  };
  await key('ArrowRight', { shift: true });
  await expectSel('Shift+Right from the preselected Good moves to Easy', 3);
  if (!/^solid/.test(st.outline || '')) throw new Error('highlight not visibly outlined: ' + JSON.stringify(st));
  await key('ArrowRight', { shift: true });
  await expectSel('Shift+Right wraps to first', 0);
  await key('ArrowLeft', { shift: true });
  await expectSel('Shift+Left wraps to last', 3);
  await key('ArrowLeft', { shift: true });
  await expectSel('Shift+Left to third', 2);
  await key('ArrowLeft', { shift: true });
  await expectSel('Shift+Left to second', 1);
  await key('ArrowLeft', { shift: true });
  await expectSel('Shift+Left to first', 0);
  await key('ArrowLeft', { shift: true });
  await expectSel('Shift+Left wraps to last', 3);
  await key('ArrowRight', { shift: true });
  await expectSel('Shift+Right wraps to first', 0);

  // Highlight outline in both themes.
  const outlineOf = (theme) => p.evaluate(`(() => { document.documentElement.setAttribute('data-theme', '${theme}'); const b = document.querySelector('${fc} .tile-rate .grade.is-rate-selected'); if (!b) return null; const cs = getComputedStyle(b); return cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor; })()`);
  const themeBefore = await p.evaluate(`document.documentElement.getAttribute('data-theme')`);
  const darkOutline = await outlineOf('dark');
  const lightOutline = await outlineOf('light');
  await p.evaluate(themeBefore ? `document.documentElement.setAttribute('data-theme', ${JSON.stringify(themeBefore)}), true` : `document.documentElement.removeAttribute('data-theme'), true`);
  if (!darkOutline || !/^solid/.test(darkOutline) || !lightOutline || !/^solid/.test(lightOutline)) throw new Error('outline missing: ' + darkOutline + ' / ' + lightOutline);

  // Move to the last rating (Easy) and confirm with Enter.
  for (let i = 0; i < 3; i++) await key('ArrowRight', { shift: true });
  await expectSel('back to last rating', 3);
  const chosen = st.grades[st.selected];
  await key('Enter');
  await sleep(500);
  const after = await p.evaluate(`(() => { const t = [...document.querySelectorAll('${fc} .review-tiles .review-tile')].find((x) => x.dataset.cardId === ${JSON.stringify(rateId)}); return { present: !!t, reviewed: !!t?.classList.contains('is-reviewed'), face: t ? [...t.classList].find((c) => c.startsWith('is-face-')) : null, reviewedCount: document.querySelectorAll('${fc} .review-tile.is-reviewed').length, faded: document.querySelectorAll('.card.is-chain-faded').length }; })()`);
  if (!(after.reviewed || (!after.present && after.reviewedCount >= 0 && after.reviewedCount !== 0)) && after.reviewedCount === 0) throw new Error('Enter did not submit the highlighted rating: ' + JSON.stringify(after));
  if (after.present && !after.reviewed) throw new Error('Enter did not submit the highlighted rating: ' + JSON.stringify(after));
  if (after.faded !== 0) throw new Error('groups were cycled during the Rate page test');

  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  await set('flashcards.reviewDisplay', pref);
  await set('layout.connections', []);
  await p.reload();
  return 'preselected Good; highlight steps ' + seen.join(',') + '; Enter submitted ' + chosen + '; outline light ' + lightOutline + ', dark ' + darkOutline;
});

check('flashcards tiles: landing on a tile Rate page preselects the default rating (Good; Got it in a quiz), and Enter right away submits it, in the card, in Open all, and after Undo', async (p) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fc = '[data-module="flashcards"]';
  const set = (k, v) => p.evaluate('(async () => { await window.dh.db.setSetting(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + '); return true; })()');
  const key = async (k, { shift = false } = {}) => {
    await p.evaluate('document.activeElement && document.activeElement.blur(), true');
    const code = k === 'Enter' ? 13 : k === 'ArrowLeft' ? 37 : 39;
    const mods = shift ? 8 : 0;
    if (shift) await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: 8 });
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, modifiers: mods });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code, modifiers: mods });
    if (shift) await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
    await sleep(300);
  };
  const notes = [];
  const pref = await p.evaluate("window.dh.db.getSetting('flashcards.reviewDisplay', 'single')");
  await p.evaluate("document.querySelector('" + fc + " .end-session')?.click(), true");
  await sleep(300);
  await set('flashcards.reviewDisplay', 'tiles');
  await p.reload();
  await p.waitFor("window.dh.ready && !!document.querySelector('" + fc + " .start-review')");

  const tsel = (scope, id) => scope + ' .review-tile[data-card-id="' + id + '"]';
  const state = (scope, id) => p.evaluate("(() => { const t = document.querySelector(" + JSON.stringify(tsel(scope, id)) + "); if (!t) return { present: false }; const grades = [...t.querySelectorAll('.tile-rate .grade')]; return { present: true, reviewed: t.classList.contains('is-reviewed'), face: [...t.classList].find((c) => c.startsWith('is-face-')), grades: grades.map((b) => b.querySelector('.btn-label')?.textContent.trim()), selected: grades.findIndex((b) => b.classList.contains('is-rate-selected')), selectedCount: grades.filter((b) => b.classList.contains('is-rate-selected')).length }; })()");
  const ids = (scope) => p.evaluate("[...document.querySelectorAll('" + scope + " .review-tile')].map((t) => t.dataset.cardId)");
  const clickIn = (scope, id, sel) => p.evaluate("document.querySelector(" + JSON.stringify(tsel(scope, id) + ' ' + sel) + ").click(), true");
  const activate = async (scope, id) => { await p.evaluate("document.querySelector(" + JSON.stringify(tsel(scope, id)) + ").click(), true"); await sleep(150); };
  const toRate = async (scope, id) => {
    for (let i = 0; i < 3; i++) {
      if ((await state(scope, id)).face === 'is-face-rate') return;
      await clickIn(scope, id, '.tile-next');
      await sleep(300);
    }
    throw new Error('could not reach Rate page for ' + id);
  };
  const expectDefault = async (scope, id, label, want) => {
    await sleep(200);
    const st = await state(scope, id);
    if (st.face !== 'is-face-rate' || st.selectedCount !== 1 || st.grades[st.selected] !== want) throw new Error(label + ': expected ' + want + ' preselected: ' + JSON.stringify(st));
    return st;
  };
  const reviewedIn = (id) => p.evaluate("[...document.querySelectorAll('.review-tile[data-card-id=\"" + id + "\"]')].some((x) => x.classList.contains('is-reviewed'))");
  const dbCard = (id) => p.evaluate("window.dh.db.getAll('cards').then((cs) => { const c = cs.find((c) => c.id === " + JSON.stringify(id) + "); return c ? { reps: c.reps ?? 0, interval: c.interval ?? 0 } : null; })");

  // --- Card view: chevron click to the Rate page ---
  await p.evaluate("document.querySelector('" + fc + " .start-review').click(), true");
  await p.waitFor("!!document.querySelector('" + fc + " .review-tiles .review-tile')");
  await sleep(300);
  const cardIds = await ids(fc + ' .review-tiles');
  const a = cardIds[0];
  await activate(fc, a);
  await toRate(fc, a);
  await expectDefault(fc, a, 'card view Rate page', 'Good');
  await activate(fc, a);
  await key('ArrowLeft', { shift: true });
  let st = await state(fc, a);
  if (st.grades[st.selected] !== 'Hard') throw new Error('Shift+Left from preselected Good did not move to Hard: ' + JSON.stringify(st));
  await key('ArrowRight', { shift: true });
  st = await state(fc, a);
  if (st.grades[st.selected] !== 'Good') throw new Error('Shift+Right back to Good: ' + JSON.stringify(st));
  notes.push('card view preselects Good; Shift+Left/Right move from it');

  const before = await dbCard(a);
  await key('Enter');
  await sleep(400);
  if (!(await reviewedIn(a))) throw new Error('Enter on the preselected Good did not submit: ' + JSON.stringify(await state(fc, a)));
  const afterGood = await dbCard(a);
  if (!afterGood || afterGood.reps !== before.reps + 1) throw new Error('Enter did not save a Good review: ' + JSON.stringify({ before, afterGood }));
  notes.push('Enter submitted Good right away');

  // Undo returns to the Rate page with the default preselected again.
  await clickIn(fc, a, '.tile-undo');
  await sleep(500);
  await expectDefault(fc, a, 'after Undo', 'Good');
  notes.push('after Undo preselects Good');

  // --- Open all modal ---
  if (await p.evaluate("!!document.querySelector('" + fc + " .open-all-tiles')")) {
    await p.evaluate("document.querySelector('" + fc + " .open-all-tiles').click(), true");
    await p.waitFor("!!document.querySelector('dialog.tiles-modal[open]')");
    const scope = 'dialog.tiles-modal';
    const mids = await ids(scope);
    const m = mids.find((x) => x !== a) || mids[0];
    await activate(scope, m);
    await toRate(scope, m);
    await expectDefault(scope, m, 'Open all Rate page', 'Good');
    await activate(scope, m);
    await key('ArrowRight', { shift: true });
    st = await state(scope, m);
    if (st.grades[st.selected] !== 'Easy') throw new Error('modal Shift+Right from preselected Good did not move to Easy: ' + JSON.stringify(st));
    await key('ArrowLeft', { shift: true });
    await key('Enter');
    await sleep(400);
    if (!(await reviewedIn(m))) throw new Error('modal Enter on the preselected Good did not submit: ' + JSON.stringify(await state(scope, m)));
    await p.evaluate("document.querySelector('.tiles-modal-close')?.click(), true");
    await sleep(300);
    notes.push('Open all preselects Good; Enter submitted it');
  } else notes.push('no Open all button (3 or fewer tiles)');

  // --- Quiz tiles: Got it is the default ---
  await p.evaluate("document.querySelector('" + fc + " .end-session')?.click(), true");
  await sleep(400);
  await p.evaluate("document.querySelector('" + fc + "').closest('.card').querySelector('.card-title-btn')?.click(), true");
  await sleep(400);
  const opened = await p.evaluate("(() => { const b = [...document.querySelectorAll('" + fc + " .deck-row:not(.is-archived) .deck-row-btn')]; if (!b.length) return 'no deck rows: ' + [...document.querySelectorAll('" + fc + " button')].map((x) => x.className).join('|'); b[0].click(); return 'menu'; })()");
  await sleep(300);
  const quiz = await p.evaluate("(() => { const t = [...document.querySelectorAll('[role=menu] button, .popover-menu button, button')].find((x) => /^Quiz me/.test(x.textContent.trim()) && !x.disabled); if (t) { t.click(); return t.textContent.trim(); } return null; })()");
  await sleep(600);
  if (!quiz) throw new Error('could not start a quiz (' + opened + ')');
  if (!(await p.evaluate("!!document.querySelector('" + fc + " .review-tiles .review-tile')"))) throw new Error('quiz did not open in tiles');
  const qids = await ids(fc + ' .review-tiles');
  await activate(fc, qids[0]);
  await toRate(fc, qids[0]);
  const q = await expectDefault(fc, qids[0], 'quiz Rate page', 'Got it');
  if (q.grades.join('|') !== 'Missed|Got it') throw new Error('quiz Rate page buttons: ' + JSON.stringify(q));
  await activate(fc, qids[0]);
  await key('ArrowLeft', { shift: true });
  st = await state(fc, qids[0]);
  if (st.grades[st.selected] !== 'Missed') throw new Error('quiz Shift+Left from preselected Got it did not move to Missed: ' + JSON.stringify(st));
  await key('ArrowRight', { shift: true });
  await key('Enter');
  await sleep(400);
  const qDone = await p.evaluate("(() => { const t = document.querySelector('" + fc + " .review-tile[data-card-id=\"" + qids[0] + "\"]'); return t ? t.querySelector('.review-tile-done')?.textContent.trim() : null; })()");
  if (!(await reviewedIn(qids[0]))) throw new Error('quiz Enter on preselected Got it did not submit: ' + qDone);
  notes.push('quiz preselects Got it; Enter submitted it (' + qDone + ')');

  await p.evaluate("document.querySelector('" + fc + " .end-session')?.click(), true");
  await set('flashcards.reviewDisplay', pref);
  await p.reload();
  return notes.join('; ');
});

check('Shortcuts: the modifier shortcut sheet has a Flashcards section with Shift+Left/Right and Enter for the Rate page', async (p) => {
  await p.evaluate('document.activeElement && document.activeElement.blur(), true');
  await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: 1 });
  await p.waitFor(`document.querySelector('.shortcuts-lower-third').classList.contains('is-visible')`);
  const sheet = await p.evaluate(`[...document.querySelectorAll('.shortcuts-panel .shortcuts-section')].map((sec) => ({ title: sec.querySelector('.shortcuts-section-title')?.textContent || null, rows: [...sec.querySelectorAll('li')].map((li) => [...li.querySelectorAll('kbd')].map((k) => k.textContent).join(' ') + ' = ' + li.querySelector('.shortcuts-label').textContent) }))`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 });
  const flash = sheet.find((s) => s.title === 'Flashcards');
  if (!flash) throw new Error('no Flashcards section: ' + JSON.stringify(sheet));
  const text = flash.rows.join(' | ');
  if (!flash.rows.some((r) => /^Shift \u2190 Shift \u2192 = /.test(r) && /Rate page/.test(r))) throw new Error('Shift+Left/Right row missing: ' + text);
  if (!flash.rows.some((r) => /^Enter = /.test(r) && /rating/.test(r))) throw new Error('Enter row missing: ' + text);
  for (const k of ['R', 'Space', '1 2 3 4', 'Esc']) if (!flash.rows.some((r) => r.startsWith(k + ' = '))) throw new Error('Flashcards section missing ' + k + ': ' + text);
  const general = sheet.find((s) => !s.title);
  if (!general || general.rows.some((r) => /flashcard/i.test(r))) throw new Error('flashcard shortcuts left outside the Flashcards section: ' + JSON.stringify(general));
  return sheet.map((s) => (s.title || 'General') + ': ' + s.rows.length + ' rows').join('; ') + '; ' + text;
});

check('flashcards tiles: a Reviewed tile keeps an Undo button next to "Reviewed"; Undo restores the card and due count so another rating can be chosen, in the card and in Open all', async (p) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fc = '[data-module="flashcards"]';
  const set = (k, v) => p.evaluate('(async () => { await window.dh.db.setSetting(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + '); return true; })()');
  const pref = await p.evaluate(`window.dh.db.getSetting('flashcards.reviewDisplay', 'single')`);
  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  await sleep(300);
  await set('flashcards.reviewDisplay', 'tiles');
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('${fc} .start-review')`);
  const dueBefore = await p.evaluate(`Number(document.querySelector('${fc} #due-count').dataset.count)`);
  await p.evaluate(`document.querySelector('${fc} .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .review-tiles .review-tile')`);
  await sleep(300);

  const FIELDS = ['reps', 'interval', 'ease', 'due', 'lapses', 'lastReviewedAt'];
  const dbCard = async (id) => {
    const c = await p.evaluate(`window.dh.db.getAll('cards').then((cs) => cs.find((c) => c.id === ${JSON.stringify(id)}) || null)`);
    return c && Object.fromEntries(FIELDS.map((f) => [f, c[f] ?? null]));
  };
  const dueNow = () => p.evaluate(`Number(document.querySelector('${fc} #due-count').dataset.count)`);
  const tile = (scope, id) => p.evaluate(`(() => {
    const t = document.querySelector('${scope} .review-tile[data-card-id="' + ${JSON.stringify(id)} + '"]');
    if (!t) return { present: false };
    const done = t.querySelector('.review-tile-done');
    const undo = done?.querySelector('.tile-undo');
    const label = done ? [...done.children].filter((c) => c !== undo && c.tagName === 'SPAN').map((c) => c.textContent.trim()).join(' ') : null;
    let nextTo = false;
    if (undo) { const spans = [...done.children].filter((c) => c !== undo); const last = spans[spans.length - 1]; nextTo = !!last && undo.getBoundingClientRect().left >= last.getBoundingClientRect().right - 1; }
    return {
      present: true, reviewed: t.classList.contains('is-reviewed'), opacity: Number(getComputedStyle(t).opacity),
      face: [...t.classList].find((c) => c.startsWith('is-face-')), label,
      undo: undo ? { text: undo.textContent.trim(), nextTo, visible: undo.getBoundingClientRect().width > 0 } : null,
      rateButtons: t.querySelectorAll('.tile-rate .grade').length,
    };
  })()`);
  const toRate = async (scope, id) => {
    for (let i = 0; i < 3; i++) {
      const st = await tile(scope, id);
      if (st.face === 'is-face-rate') return;
      await p.evaluate(`document.querySelector('${scope} .review-tile[data-card-id="' + ${JSON.stringify(id)} + '"] .tile-next').click(), true`);
      await sleep(250);
    }
    throw new Error('could not reach Rate page for ' + id);
  };
  const clickIn = (scope, id, sel) => p.evaluate(`document.querySelector('${scope} .review-tile[data-card-id="' + ${JSON.stringify(id)} + '"] ${sel}').click(), true`);
  const grade = async (scope, id, cls) => { await clickIn(scope, id, '.tile-rate .' + cls); await sleep(500); };
  const undo = async (scope, id) => { await clickIn(scope, id, '.tile-undo'); await sleep(500); };
  const ids = await p.evaluate(`[...document.querySelectorAll('${fc} .review-tiles .review-tile')].map((t) => t.dataset.cardId)`);
  if (ids.length !== 3) throw new Error('expected 3 tiles, got ' + ids.length);
  const notes = [];

  // --- 3-tile view ---
  const id = ids[0];
  const orig = await dbCard(id);
  await toRate(fc, id);
  await grade(fc, id, 'grade-good');
  let st = await tile(fc, id);
  if (!st.present || !st.reviewed || st.label !== 'Reviewed') throw new Error('tile not Reviewed after Good: ' + JSON.stringify(st));
  if (!(st.opacity < 1)) throw new Error('reviewed tile not faded: ' + JSON.stringify(st));
  if (!st.undo || st.undo.text !== 'Undo' || !st.undo.nextTo || !st.undo.visible) throw new Error('Undo button missing next to Reviewed: ' + JSON.stringify(st));
  const afterGood = await dbCard(id);
  const dueAfterGood = await dueNow();
  if (JSON.stringify(afterGood) === JSON.stringify(orig)) throw new Error('Good did not change the card: ' + JSON.stringify(afterGood));
  if (dueAfterGood !== dueBefore - 1) throw new Error('due count after Good: ' + dueAfterGood + ' (before ' + dueBefore + ')');
  notes.push('reviewed faded ' + st.opacity + ', due ' + dueBefore + '->' + dueAfterGood);

  await undo(fc, id);
  st = await tile(fc, id);
  if (!st.present || st.reviewed || st.face !== 'is-face-rate' || st.rateButtons !== 4) throw new Error('Undo did not return the tile to its Rate page: ' + JSON.stringify(st));
  const restored = await dbCard(id);
  if (JSON.stringify(restored) !== JSON.stringify(orig)) throw new Error('Undo did not restore the card: ' + JSON.stringify({ orig, restored }));
  const dueAfterUndo = await dueNow();
  if (dueAfterUndo !== dueBefore) throw new Error('due count after Undo: ' + dueAfterUndo + ' (expected ' + dueBefore + ')');
  notes.push('undo restored card, due ' + dueAfterUndo + ', Rate page');

  await grade(fc, id, 'grade-again');
  st = await tile(fc, id);
  if (!st.reviewed || !st.undo) throw new Error('re-rating after Undo did not mark Reviewed with Undo: ' + JSON.stringify(st));
  const afterAgain = await dbCard(id);
  if (JSON.stringify(afterAgain) === JSON.stringify(orig) || JSON.stringify(afterAgain) === JSON.stringify(afterGood)) throw new Error('Again after Undo not saved as a different rating: ' + JSON.stringify({ orig, afterGood, afterAgain }));
  await p.reload();
  await p.waitFor(`window.dh.ready && !!document.querySelector('${fc} .start-review')`);
  const reloaded = await dbCard(id);
  if (JSON.stringify(reloaded) !== JSON.stringify(afterAgain)) throw new Error('new rating not persisted: ' + JSON.stringify({ afterAgain, reloaded }));
  if ((await dueNow()) !== dueBefore - 1) throw new Error('due count after re-rating reload: ' + (await dueNow()));
  notes.push('re-rated Again, persisted');

  // --- Open all modal ---
  await p.evaluate(`document.querySelector('${fc} .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .review-tiles .review-tile')`);
  await sleep(300);
  const hasOpenAll = await p.evaluate(`!!document.querySelector('${fc} .open-all-tiles')`);
  if (hasOpenAll) {
    await p.evaluate(`document.querySelector('${fc} .open-all-tiles').click(), true`);
    await p.waitFor(`!!document.querySelector('dialog.tiles-modal[open]')`);
    const mids = await p.evaluate(`[...document.querySelectorAll('.tiles-modal .review-tile')].map((t) => t.dataset.cardId)`);
    const mid = mids.find((x) => !ids.includes(x)) || mids[mids.length - 1];
    const mOrig = await dbCard(mid);
    const mDue = await dueNow();
    const scope = 'dialog.tiles-modal';
    await toRate(scope, mid);
    await grade(scope, mid, 'grade-easy');
    st = await tile(scope, mid);
    if (!st.present || !st.reviewed || st.label !== 'Reviewed' || !st.undo || !st.undo.nextTo) throw new Error('modal tile not Reviewed with Undo: ' + JSON.stringify(st));
    const modalCount = await p.evaluate(`document.querySelectorAll('.tiles-modal .review-tile').length`);
    if (modalCount !== mids.length) throw new Error('modal tile count changed after grading: ' + modalCount + ' vs ' + mids.length);
    await undo(scope, mid);
    st = await tile(scope, mid);
    if (!st.present || st.reviewed || st.face !== 'is-face-rate') throw new Error('modal Undo did not return to Rate page: ' + JSON.stringify(st));
    const mRestored = await dbCard(mid);
    if (JSON.stringify(mRestored) !== JSON.stringify(mOrig)) throw new Error('modal Undo did not restore the card: ' + JSON.stringify({ mOrig, mRestored }));
    if ((await dueNow()) !== mDue) throw new Error('modal Undo due count: ' + (await dueNow()) + ' expected ' + mDue);
    await grade(scope, mid, 'grade-hard');
    st = await tile(scope, mid);
    if (!st.reviewed || !st.undo) throw new Error('modal re-rating failed: ' + JSON.stringify(st));
    const cardTile = await tile(fc, mid);
    if (cardTile.present && (!cardTile.reviewed || !cardTile.undo)) throw new Error('card view out of sync with modal: ' + JSON.stringify(cardTile));
    await p.evaluate(`document.querySelector('.tiles-modal-close').click(), true`);
    await p.waitFor(`!document.querySelector('dialog.tiles-modal')`);
    notes.push('modal undo ok (' + mids.length + ' tiles)');
  } else notes.push('no Open all button (3 or fewer tiles)');

  // --- Finishing a batch of 3 keeps the faded tiles with Undo, and Next tiles moves on ---
  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  await sleep(300);
  await p.evaluate(`document.querySelector('${fc} .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .review-tiles .review-tile')`);
  await sleep(300);
  const bids = await p.evaluate(`[...document.querySelectorAll('${fc} .review-tiles .review-tile')].map((t) => t.dataset.cardId)`);
  for (const b of bids) { await toRate(fc, b); await grade(fc, b, 'grade-good'); }
  const held = await p.evaluate(`({ ids: [...document.querySelectorAll('${fc} .review-tiles .review-tile')].map((t) => t.dataset.cardId), reviewed: document.querySelectorAll('${fc} .review-tiles .review-tile.is-reviewed').length, undos: document.querySelectorAll('${fc} .review-tiles .tile-undo').length, next: !!document.querySelector('${fc} .next-tiles'), done: document.querySelector('${fc} .tiles-session-done')?.textContent || null })`);
  if (JSON.stringify(held.ids) !== JSON.stringify(bids) || held.reviewed !== bids.length || held.undos !== bids.length) throw new Error('finished batch not kept with Undo: ' + JSON.stringify(held));
  if (held.next) {
    await p.evaluate(`document.querySelector('${fc} .next-tiles').click(), true`);
    await sleep(400);
    const nx = await p.evaluate(`[...document.querySelectorAll('${fc} .review-tiles .review-tile')].map((t) => t.dataset.cardId)`);
    if (!nx.length || nx.some((x) => bids.includes(x))) throw new Error('Next tiles did not advance: ' + JSON.stringify(nx));
    notes.push('finished batch held with Undo; Next tiles advanced');
  } else notes.push('finished batch held with Undo; session done: ' + held.done);

  await p.evaluate(`document.querySelector('${fc} .end-session')?.click(), true`);
  await set('flashcards.reviewDisplay', pref);
  await p.reload();
  return notes.join('; ');
});

// Status Trackers: Markdown file source opens a modal; task checkboxes toggle on the page only
check('Status Trackers: Markdown file source opens a modal with checkboxes that do not change the file', async (p) => {
  const { readFileSync, statSync } = await import('node:fs');
  const mdPath = new URL('../../private/checklist.example.md', import.meta.url);
  const before = readFileSync(mdPath, 'utf8');
  const beforeMtime = statSync(mdPath).mtimeMs;
  const sel = '[data-module="sites"]';
  await p.waitFor(`document.querySelector('${sel}').dataset.state === 'ready'`);
  await p.evaluate(`document.querySelector('${sel} .card-tools button[aria-label="Add checker"]').click(), true`);
  await p.waitFor(`!!document.querySelector('${sel} form [name=target]')`);
  const hint = await p.evaluate(`(() => { const f = document.querySelector('${sel} form'); f.querySelector('[name=title]').value = 'Smoke checklist'; const t = f.querySelector('[name=target]'); t.value = 'private/checklist.example.md'; t.dispatchEvent(new Event('input')); const hint = f.querySelector('.kind-hint').textContent; f.requestSubmit(); return hint; })()`);
  if (!/Markdown file/.test(hint)) throw new Error('hint: ' + hint);
  await p.waitFor(`[...document.querySelectorAll('${sel} .checker-md')].some((b) => b.textContent === 'Smoke checklist')`);
  const rec = await p.evaluate(`window.dh.db.getAll('sites').then((all) => all.find((s) => s.title === 'Smoke checklist'))`);
  if (rec.kind !== 'md' || rec.md !== 'checklist.example.md' || rec.url) throw new Error('record: ' + JSON.stringify(rec));
  await p.reload();
  await p.waitFor(`[...document.querySelectorAll('${sel} .checker-md')].some((b) => b.textContent === 'Smoke checklist')`);
  await p.evaluate(`[...document.querySelectorAll('${sel} .checker-md')].find((b) => b.textContent === 'Smoke checklist').click(), true`);
  await p.waitFor(`document.querySelectorAll('dialog.md-modal .md-task-check').length === 2`);
  const opened = await p.evaluate(`({ open: document.querySelector('dialog.md-modal').open, title: document.querySelector('.md-modal-title').textContent, h1: document.querySelector('dialog.md-modal h1')?.textContent, checked: [...document.querySelectorAll('dialog.md-modal .md-task-check')].map((c) => c.checked), link: document.querySelector('dialog.md-modal .md-content a')?.target })`);
  if (!opened.open || opened.title !== 'Smoke checklist' || opened.h1 !== 'Example checklist') throw new Error('modal: ' + JSON.stringify(opened));
  if (JSON.stringify(opened.checked) !== '[false,true]' || opened.link !== '_blank') throw new Error('rendered: ' + JSON.stringify(opened));
  await p.evaluate(`document.querySelectorAll('dialog.md-modal .md-task-check')[0].click(), true`);
  const toggled = await p.evaluate(`(() => { const c = document.querySelectorAll('dialog.md-modal .md-task-check')[0]; return { checked: c.checked, struck: c.closest('.md-task').classList.contains('is-checked') }; })()`);
  if (!toggled.checked || !toggled.struck) throw new Error('toggle: ' + JSON.stringify(toggled));
  // Escape closes.
  for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.waitFor(`!document.querySelector('dialog.md-modal')`);
  // Reopening resets checkboxes to the file; Close button closes.
  await p.evaluate(`[...document.querySelectorAll('${sel} .checker-md')].find((b) => b.textContent === 'Smoke checklist').click(), true`);
  await p.waitFor(`document.querySelectorAll('dialog.md-modal .md-task-check').length === 2`);
  if (await p.evaluate(`document.querySelectorAll('dialog.md-modal .md-task-check')[0].checked`)) throw new Error('checkbox state persisted');
  await p.evaluate(`document.querySelector('.md-modal-close').click(), true`);
  await p.waitFor(`!document.querySelector('dialog.md-modal')`);
  // Backdrop click closes.
  await p.evaluate(`[...document.querySelectorAll('${sel} .checker-md')].find((b) => b.textContent === 'Smoke checklist').click(), true`);
  await p.waitFor(`!!document.querySelector('dialog.md-modal[open]')`);
  await p.evaluate(`document.querySelector('dialog.md-modal').click(), true`);
  await p.waitFor(`!document.querySelector('dialog.md-modal')`);
  const after = readFileSync(mdPath, 'utf8');
  if (after !== before || statSync(mdPath).mtimeMs !== beforeMtime) throw new Error('Markdown file changed on disk');
  await p.evaluate(`(async () => { const all = await window.dh.db.getAll('sites'); for (const s of all) if (s.title === 'Smoke checklist') await window.dh.db.delete('sites', s.id); await window.dh.shell.refresh('sites'); return true; })()`);
  return true;
});

// Status Trackers: a link inside a Markdown task item opens in a new tab without ticking the checkbox
check('Status Trackers: clicking a link inside a Markdown checkbox item does not check or strike it out', async (p) => {
  const sel = '[data-module="sites"]';
  await p.evaluate(`(async () => { await window.dh.db.put('sites', { id: 'smoke-md-link', title: 'Smoke md link', kind: 'md', md: 'checklist.example.md', createdAt: Date.now() }); await window.dh.shell.refresh('sites'); return true; })()`);
  await p.waitFor(`!!document.querySelector('tr[data-id="smoke-md-link"] .checker-md')`);
  await p.evaluate(`document.querySelector('tr[data-id="smoke-md-link"] .checker-md').click(), true`);
  await p.waitFor(`!!document.querySelector('dialog.md-modal .md-task a')`);
  const link = await p.evaluate(`(() => { const a = document.querySelector('dialog.md-modal .md-task a'); const r = a.getBoundingClientRect(); return { target: a.target, rel: a.rel, href: a.getAttribute('href'), x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (link.target !== '_blank' || link.rel !== 'noopener noreferrer') throw new Error('link attrs: ' + JSON.stringify(link));
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: link.x, y: link.y, button: 'left', clickCount: 1 });
  await new Promise((r) => setTimeout(r, 400));
  const state = await p.evaluate(`(() => { const li = document.querySelector('dialog.md-modal .md-task a').closest('.md-task'); return { checked: li.querySelector('input').checked, struck: li.classList.contains('is-checked') }; })()`);
  if (state.checked || state.struck) throw new Error('link click toggled the checkbox: ' + JSON.stringify(state));
  // Clicking the item's non-link text still toggles it.
  const t = await p.evaluate(`(() => { const s = document.querySelector('dialog.md-modal .md-task .md-task-text'); const r = s.getBoundingClientRect(); return { x: r.left + 4, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: t.x, y: t.y, button: 'left', clickCount: 1 });
  await new Promise((r) => setTimeout(r, 300));
  const text = await p.evaluate(`(() => { const li = document.querySelector('dialog.md-modal .md-task'); return { checked: li.querySelector('input').checked, struck: li.classList.contains('is-checked') }; })()`);
  if (!text.checked || !text.struck) throw new Error('text click did not toggle: ' + JSON.stringify(text));
  await p.evaluate(`document.querySelector('.md-modal-close').click(), true`);
  await p.waitFor(`!document.querySelector('dialog.md-modal')`);
  await p.evaluate(`(async () => { await window.dh.db.delete('sites', 'smoke-md-link'); await window.dh.shell.refresh('sites'); return true; })()`);
  return true;
});

// Prototype: bottom-left button explains the prototype stage and syncs IndexedDB + localStorage to files
check('Prototype: bottom-left button saves browser data to files and loads it back after clearing', async (p) => {
  const { existsSync, readFileSync, rmSync } = await import('node:fs');
  const syncFile = new URL('../../data/ns-smoke/prototype-sync.json.php', import.meta.url);
  rmSync(syncFile, { force: true });
  const notes = [];
  const key = (type) => p.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  const pos = await p.evaluate(`(() => { const b = document.querySelector('.prototype-toggle'); if (!b) return null; const r = b.getBoundingClientRect(); return { left: r.left, bottom: innerHeight - r.bottom, w: r.width, h: r.height }; })()`);
  if (!pos) throw new Error('prototype button missing');
  if (pos.left > 40 || pos.bottom > 40 || pos.w !== 46 || pos.h !== 46) throw new Error('button position/size: ' + JSON.stringify(pos));
  await p.evaluate(`document.querySelector('.prototype-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('.prototype-popover') && !/Checking/.test(document.querySelector('.prototype-status').textContent)`);
  const opened = await p.evaluate(`(() => { const pop = document.querySelector('.prototype-popover'); return { text: pop.innerText, status: pop.querySelector('.prototype-status').textContent, loadDisabled: [...pop.querySelectorAll('button')].find((b) => b.textContent === 'Load from files').disabled, expanded: document.querySelector('.prototype-toggle').getAttribute('aria-expanded') }; })()`);
  for (const phrase of ['prototype', 'no database or AI API', 'IndexedDB', 'localStorage', 'single user']) {
    if (!opened.text.includes(phrase)) throw new Error('explanation missing "' + phrase + '": ' + opened.text);
  }
  if (opened.status !== 'Not synced yet' || !opened.loadDisabled || opened.expanded !== 'true') throw new Error('initial state: ' + JSON.stringify(opened));
  await key('keyDown'); await key('keyUp');
  await p.waitFor(`!document.querySelector('.prototype-popover')`);
  await p.evaluate(`document.querySelector('.prototype-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('.prototype-popover')`);
  // The outside-click listener is attached on the next timer tick; this reopen returns within a few ms.
  await new Promise((r) => setTimeout(r, 100));
  await p.evaluate(`document.querySelector('h1').click(), true`);
  await p.waitFor(`!document.querySelector('.prototype-popover')`);
  notes.push('opens explanation, closes on Escape and outside click');

  await p.evaluate(`(async () => { await window.dh.db.setSetting('smoke.prototype', 'saved-value'); localStorage.setItem('smoke.prototype.ls', 'saved-ls'); return true; })()`);
  await p.evaluate(`document.querySelector('.prototype-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('.prototype-popover')`);
  await p.evaluate(`[...document.querySelectorAll('.prototype-popover button')].find((b) => b.textContent === 'Save to files').click(), true`);
  await p.waitFor(`/^Saved IndexedDB/.test(document.querySelector('.prototype-message')?.textContent || '')`);
  const saved = await p.evaluate(`document.querySelector('.prototype-status').textContent`);
  if (!/^Last synced: /.test(saved)) throw new Error('status after save: ' + saved);
  if (!existsSync(syncFile)) throw new Error('sync file not written');
  const raw = readFileSync(syncFile, 'utf8');
  if (!raw.startsWith('<?php http_response_code(404); exit; ?>')) throw new Error('sync file missing guard');
  const snap = JSON.parse(raw.slice(raw.indexOf('\n') + 1));
  const savedSetting = (snap.payload.indexedDB.settings || []).find((r) => r.key === 'smoke.prototype');
  if (!savedSetting || savedSetting.value !== 'saved-value') throw new Error('snapshot missing IndexedDB setting');
  if (snap.payload.localStorage['smoke.prototype.ls'] !== 'saved-ls') throw new Error('snapshot missing localStorage key');
  notes.push('saved ' + Object.keys(snap.payload.indexedDB).length + ' stores');

  await p.evaluate(`(async () => { await window.dh.db.setSetting('smoke.prototype', 'changed'); localStorage.setItem('smoke.prototype.ls', 'changed-ls'); localStorage.setItem('smoke.prototype.extra', 'x'); return true; })()`);
  await p.reload();
  await p.evaluate(`document.querySelector('.prototype-toggle').click(), true`);
  await p.waitFor(`/^Last synced: /.test(document.querySelector('.prototype-status')?.textContent || '')`);
  await p.evaluate(`window.confirm = () => true, true`);
  await p.evaluate(`[...document.querySelectorAll('.prototype-popover button')].find((b) => b.textContent === 'Load from files').click(), true`);
  await p.waitFor(`window.dh && window.dh.ready && !document.querySelector('.prototype-popover')`);
  await p.reload();
  const after = await p.evaluate(`(async () => ({ setting: await window.dh.db.getSetting('smoke.prototype'), ls: localStorage.getItem('smoke.prototype.ls'), extra: localStorage.getItem('smoke.prototype.extra') }))()`);
  if (after.setting !== 'saved-value' || after.ls !== 'saved-ls' || after.extra !== null) throw new Error('load did not restore: ' + JSON.stringify(after));
  notes.push('load restored IndexedDB and localStorage across reloads');

  await p.evaluate(`(async () => { await window.dh.db.delete('settings', 'smoke.prototype'); localStorage.removeItem('smoke.prototype.ls'); return true; })()`);
  rmSync(syncFile, { force: true });
  return notes.join('; ');
});

// Context menu icons: Status Trackers row menu has icons + Archive (opens Move with Archived preselected); Flashcards deck menu has icons
check('Context menus: Status Trackers items show icons and Archive opens Move to category preselected to Archived; Flashcards deck menu items show icons', async (p) => {
  const notes = [];
  const key = (type) => p.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  const menuItems = () => p.evaluate(`[...document.querySelectorAll('.popover-menu [role="menuitem"]')].map((b) => ({ label: b.textContent.trim(), icon: b.querySelector('svg.icon')?.getAttribute('class') || null, danger: b.classList.contains('danger') }))`);
  await p.evaluate(`(async () => { await window.dh.db.put('sites', { id: 'smoke-menu-icons', title: 'Smoke menu icons', url: 'https://example.com/menu', intervalDays: 30, createdAt: Date.now() - 86400000, logs: [{ id: 'v1', at: Date.now(), source: 'manual' }] }); await window.dh.shell.refresh('sites'); return true; })()`);
  await p.waitFor(`!!document.querySelector('tr[data-id="smoke-menu-icons"] .checker-more')`);
  await p.evaluate(`document.querySelector('tr[data-id="smoke-menu-icons"] .checker-more').click(), true`);
  await p.waitFor(`!!document.querySelector('.popover-menu')`);
  await new Promise((r) => setTimeout(r, 50));
  const items = await menuItems();
  const labels = items.map((i) => i.label);
  const moveIdx = labels.indexOf('Move to category…');
  if (moveIdx < 0 || labels[moveIdx + 1] !== 'Archive') throw new Error('Archive not right under Move to category: ' + JSON.stringify(labels));
  const noIcon = items.filter((i) => !i.icon);
  if (noIcon.length) throw new Error('Status Trackers menu items without icons: ' + JSON.stringify(noIcon));
  if (!items.find((i) => i.label === 'Delete')?.danger) throw new Error('Delete lost danger style');
  notes.push('Status Trackers menu: ' + items.map((i) => i.label + ' [' + i.icon.replace('icon ', '') + ']').join(', '));
  await p.evaluate(`[...document.querySelectorAll('.popover-menu [role="menuitem"]')].find((b) => b.textContent.trim() === 'Archive').click(), true`);
  await p.waitFor(`!!document.querySelector('tr.checker-move .move-form select')`);
  const sel = await p.evaluate(`(() => { const s = document.querySelector('tr.checker-move .move-form select'); return { value: s.value, text: s.selectedOptions[0]?.textContent }; })()`);
  if (sel.value !== 'archived' || sel.text !== 'Archived') throw new Error('Archive did not preselect Archived: ' + JSON.stringify(sel));
  await p.evaluate(`document.querySelector('tr.checker-move .move-form').requestSubmit(), true`);
  await p.waitFor(`!!document.querySelector('.checkers-group.is-archived tr[data-id="smoke-menu-icons"]')`);
  const moved = await p.evaluate(`window.dh.db.get('sites', 'smoke-menu-icons').then((s) => s.categoryId)`);
  if (moved !== 'archived') throw new Error('Move after Archive did not archive: ' + moved);
  // Already archived: Archive is hidden.
  await p.evaluate(`document.querySelector('tr[data-id="smoke-menu-icons"] .checker-more').click(), true`);
  await p.waitFor(`!!document.querySelector('.popover-menu')`);
  const archivedLabels = (await menuItems()).map((i) => i.label);
  if (archivedLabels.includes('Archive')) throw new Error('Archive shown for an archived checker: ' + JSON.stringify(archivedLabels));
  await key('keyDown'); await key('keyUp');
  await p.waitFor(`!document.querySelector('.popover-menu')`);
  notes.push('Archive preselected Archived and Move archived it; hidden once archived');
  await p.evaluate(`(async () => { await window.dh.db.delete('sites', 'smoke-menu-icons'); await window.dh.shell.refresh('sites'); return true; })()`);

  await p.evaluate(`document.querySelector('[data-module="flashcards"] .deck-row:not(.is-archived) .deck-row-btn').click(), true`);
  await p.waitFor(`!!document.querySelector('.popover-menu')`);
  const deck = await menuItems();
  if (!deck.length || deck.some((i) => !i.icon)) throw new Error('Flashcards deck menu items without icons: ' + JSON.stringify(deck));
  notes.push('Flashcards deck menu: ' + deck.map((i) => i.label + ' [' + i.icon.replace('icon ', '') + ']').join(', '));
  await key('keyDown'); await key('keyUp');
  await p.waitFor(`!document.querySelector('.popover-menu')`);
  return notes.join('; ');
});

// Flashcards: search icon opens a field; front/back matches can be quizzed or reviewed
check('flashcards search: icon opens a field; matches on front or back can be quizzed or reviewed', async (p) => {
  const fc = '[data-module="flashcards"]';
  await p.waitFor(`document.querySelector('${fc}').dataset.state === 'ready'`);
  await p.evaluate(`(async () => {
    const decks = await window.dh.db.getAll('decks');
    const deck = decks.find((d) => d.name !== 'Archived') || decks[0];
    const now = Date.now();
    const card = (id, front, back) => ({ id, deckId: deck.id, front, back, reps: 0, interval: 0, ease: 2.5, due: now, lapses: 0, lastReviewedAt: null, createdAt: now });
    await window.dh.db.put('cards', card('smoke-search-front', 'SmokeSearchFrontToken', 'front-hit-answer'));
    await window.dh.db.put('cards', card('smoke-search-back', 'back-hit-question', 'SmokeSearchBackToken'));
    await window.dh.shell.refresh('flashcards');
    return true;
  })()`);
  await p.waitFor(`!!document.querySelector('${fc} .flash-search-toggle')`);
  if (await p.evaluate(`document.querySelector('${fc} .flash-search')?.hidden !== true`)) throw new Error('search panel should start closed');
  await p.evaluate(`document.querySelector('${fc} .flash-search-toggle').click(), true`);
  await p.waitFor(`document.querySelector('${fc} .flash-search') && !document.querySelector('${fc} .flash-search').hidden`);
  await p.evaluate(`(() => { const i = document.querySelector('${fc} input[name="flash-search"]'); i.value = 'SmokeSearchFrontToken'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await p.waitFor(`document.querySelectorAll('${fc} .flash-search-hit').length === 1`);
  const frontHit = await p.evaluate(`document.querySelector('${fc} .flash-search-hit .card-q')?.textContent`);
  if (frontHit !== 'SmokeSearchFrontToken') throw new Error('front search missed: ' + frontHit);
  await p.evaluate(`(() => { const i = document.querySelector('${fc} input[name="flash-search"]'); i.value = 'SmokeSearchBackToken'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await p.waitFor(`document.querySelector('${fc} .flash-search-hit .card-a')?.textContent === 'SmokeSearchBackToken'`);
  await p.evaluate(`document.querySelector('${fc} .flash-search-quiz').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .show-answer, ${fc} .review-tile')`);
  const quizTitle = await p.evaluate(`document.querySelector('${fc} .session-disclosure summary')?.textContent || ''`);
  if (!/Quiz/.test(quizTitle)) throw new Error('quiz session title: ' + quizTitle);
  await p.evaluate(`document.querySelector('${fc} .end-session').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .flash-search-review')`);
  await p.evaluate(`document.querySelector('${fc} .flash-search-review').click(), true`);
  await p.waitFor(`!!document.querySelector('${fc} .show-answer, ${fc} .review-tile')`);
  const reviewTitle = await p.evaluate(`document.querySelector('${fc} .session-disclosure summary')?.textContent || ''`);
  if (!/Review/.test(reviewTitle)) throw new Error('review session title: ' + reviewTitle);
  await p.evaluate(`document.querySelector('${fc} .end-session').click(), true`);
  await p.evaluate(`(async () => { await window.dh.db.delete('cards', 'smoke-search-front'); await window.dh.db.delete('cards', 'smoke-search-back'); await window.dh.shell.refresh('flashcards'); return true; })()`);
  return true;
});

// @checks-end

const p = await launch();
let fail = 0;
try {
  await p.goto(testUrl('smoke'));
  for (const [name, fn] of checks) {
    try {
      const r = await fn(p);
      if (r === false) throw new Error('returned false');
      console.log('  ok   ' + name);
    } catch (e) {
      fail++;
      console.log('  FAIL ' + name + ': ' + e.message);
    }
  }
  if (p.errors.length) {
    fail++;
    console.log('  FAIL console errors:\n    ' + p.errors.join('\n    '));
  } else {
    console.log('  ok   no console errors');
  }
} catch (e) {
  fail++;
  console.log('  FAIL smoke setup: ' + e.message);
} finally {
  await p.close();
}
console.log(`${checks.length + 1} smoke checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
