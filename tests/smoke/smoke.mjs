// Headless smoke test: loads the app in a fresh Chrome profile, asserts no console
// errors, and runs DOM checks for each milestone. Usage: node tests/smoke/smoke.mjs
import { launch, BASE_URL } from './cdp.mjs';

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
  if (r.ids.length !== 11) throw new Error('expected 11 modules, got ' + r.ids.length);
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

// E3.M2: links
check('seeded internal and external links render', async (p) => {
  await p.waitFor(`document.querySelector('[data-module="links"]').dataset.state === 'ready'`);
  return p.evaluate(`!!document.querySelector('[data-module="links"] li[data-kind="internal"] a:not([target])') && !!document.querySelector('[data-module="links"] li[data-kind="external"] a[target="_blank"]')`);
});

// E4.M2: Status Checkers
check('Status Checkers table, kinds, notes, deeplinks', async (p) => {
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
  await p.waitFor(`document.querySelector('[data-module="sites"] h2')?.textContent === 'Status Checkers'`);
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
check('calendar: not-configured input, invalid URL rejected, save stores URL and requests calendar', async (p) => {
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
      if (body && body.url) return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'app', timezone: 'America/Los_Angeles', days: ${JSON.stringify(days)} }), { status: 200 }));
      return f(u, o);
    };
    return true;
  })()`);
  await p.evaluate(`(async () => { await window.dh.db.setSetting('calendar.icsUrl', ''); await window.dh.shell.refresh('calendar'); return true; })()`);
  await p.waitFor(`${inner} && ${inner}.dataset.calendar`);
  const envConfigured = (await p.evaluate(`fetch('api/calendar.php').then((r) => r.json())`)).error !== 'not_configured';
  if (!envConfigured) {
    const setup = await p.evaluate(`({ cal: ${inner}.dataset.calendar, input: !!document.querySelector('[data-module="calendar"] .cal-setup-form input[name="calendar-url"]'), save: !!document.querySelector('[data-module="calendar"] .cal-setup-form .calendar-save'), steps: document.querySelector('[data-module="calendar"]').innerText.includes('Secret address in iCal format') })`);
    if (setup.cal !== 'not-configured' || !setup.input || !setup.save || !setup.steps) throw new Error('setup form missing: ' + JSON.stringify(setup));
    // Invalid URL is rejected client-side and not stored.
    await p.evaluate(`(() => { const f = document.querySelector('[data-module="calendar"] .cal-setup-form'); f.querySelector('input').value = 'https://evil.example.com/x'; f.requestSubmit(); return true; })()`);
    await p.waitFor(`!document.querySelector('[data-module="calendar"] .cal-form-msg').hidden`);
    if (await p.evaluate(`window.dh.db.getSetting('calendar.icsUrl', '')`)) throw new Error('invalid URL was stored');
    // Valid URL: stored and sent in POST body.
    await p.evaluate(`(() => { const f = document.querySelector('[data-module="calendar"] .cal-setup-form'); f.querySelector('input').value = 'https://calendar.google.com/calendar/ical/smoke/private-x/basic.ics'; f.requestSubmit(); return true; })()`);
  } else {
    await p.evaluate(`(async () => { await window.dh.db.setSetting('calendar.icsUrl', 'https://calendar.google.com/calendar/ical/smoke/private-x/basic.ics'); await window.dh.shell.refresh('calendar'); return true; })()`);
  }
  await p.waitFor(`${inner} && ${inner}.dataset.calendar === 'ready' && document.querySelectorAll('[data-module="calendar"] .cal-day').length === 3`);
  const stored = await p.evaluate(`window.dh.db.getSetting('calendar.icsUrl', '')`);
  if (stored !== 'https://calendar.google.com/calendar/ical/smoke/private-x/basic.ics') throw new Error('URL not stored: ' + stored);
  const reqs = await p.evaluate(`window.__calReqs.filter((r) => r.body && r.body.url)`);
  if (!reqs.length || reqs.some((r) => r.method !== 'POST' || r.url.includes('calendar.google.com'))) throw new Error('URL not sent via POST body: ' + JSON.stringify(reqs));
  // Gear panel can clear the saved URL.
  const cleared = await p.evaluate(`!!document.querySelector('[data-module="calendar"] .calendar-clear')`);
  if (!cleared) throw new Error('no Clear button in settings panel');
  await p.evaluate(`(async () => { await window.dh.db.setSetting('calendar.icsUrl', ''); await window.dh.shell.refresh('calendar'); return true; })()`);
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

check('expanded Weather shows hourly strip and multi-day forecast', async (p) => {
  await p.waitFor(`['ready','error'].includes(document.querySelector('[data-module="weather"]').dataset.state)`, 20000);
  await p.evaluate(`document.querySelector('[data-module="weather"] .expand-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="weather"] .weather-expanded')`, 20000);
  const r = await p.evaluate(`({ hours: document.querySelectorAll('[data-module="weather"] .weather-hour').length, days: document.querySelectorAll('[data-module="weather"] .weather-days-expanded .weather-day').length, collapsedListHidden: getComputedStyle(document.querySelector('[data-module="weather"] .card-inner > .weather-days:not(.weather-days-expanded)') || document.body).display === 'none' })`);
  await p.evaluate(`document.querySelector('[data-module="weather"] .expand-toggle').click(), true`);
  await p.waitFor(`!document.querySelector('[data-module="weather"] .weather-expanded')`, 20000);
  if (r.hours < 12 || r.days < 1 || !r.collapsedListHidden) throw new Error(JSON.stringify(r));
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
  const r = await p.evaluate(`({ cols: document.querySelectorAll('[data-module="calendar"] .cal-grid-main > .cal-grid-body').length, allday: document.querySelectorAll('[data-module="calendar"] .cal-allday-chip').length, blocks: document.querySelectorAll('[data-module="calendar"] .cal-block').length, hours: document.querySelectorAll('[data-module="calendar"] .cal-grid-hour').length })`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .expand-toggle').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'list'`);
  if (before !== 'list') throw new Error('collapsed view is ' + before);
  if (r.cols !== 3 || r.allday !== 1 || r.blocks !== 2 || r.hours < 8) throw new Error(JSON.stringify(r));
  return true;
});

// @checks-end

const p = await launch();
let fail = 0;
try {
  await p.goto(BASE_URL);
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
