// Captures README screenshots of the running app into docs/screenshots/.
// Uses a fresh headless Chrome profile with demo data. Usage: node tests/smoke/screenshot.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { launch, BASE_URL } from './cdp.mjs';

const out = new URL('../../docs/screenshots/', import.meta.url);
mkdirSync(out, { recursive: true });
const p = await launch({ width: 1440, height: 900 });

const settled = `[...document.querySelectorAll('[data-module]')].every((c) => c.dataset.state !== 'loading')`;
async function shoot(name, fullPage = true) {
  await p.waitFor(settled, 20000);
  await new Promise((r) => setTimeout(r, 400));
  if (fullPage) {
    const height = await p.evaluate('Math.ceil(document.documentElement.scrollHeight)');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height, deviceScaleFactor: 1, mobile: false });
  }
  const png = await p.screenshot();
  await p.send('Emulation.clearDeviceMetricsOverride');
  writeFileSync(new URL(name, out), png);
  console.log('wrote docs/screenshots/' + name + ' (' + png.length + ' bytes)');
}

try {
  await p.goto(BASE_URL);
  // Let Status Checkers finish importing the (example) seed before editing its records.
  await p.waitFor(`document.querySelector('[data-module="sites"]')?.dataset.state === 'ready'`, 20000);
  await p.evaluate(`(async () => {
    const db = window.dh.db, D = 86400000, now = Date.now();
    const today = new Date(); const key = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const sites = await db.getAll('sites');
    const hn = sites.find((s) => s.title === 'Hacker News');
    if (hn) await db.put('sites', { ...hn, lastManualAt: now - 3 * D });
    const yt = sites.find((s) => s.title.startsWith('WengTeachesCode'));
    if (yt) await db.put('sites', { ...yt, lastClickAt: now - 2 * D });
    const li = sites.find((s) => s.title === 'LinkedIn');
    if (li) await db.put('sites', { ...li, lastManualAt: now - 40 * D });
    // Example Status Checkers (from private/status-checkers.example.json, never the real private file).
    const visit = async (title, ago) => { const x = sites.find((s) => s.title === title); if (x) await db.put('sites', { ...x, lastManualAt: now - ago }); };
    await visit('Insurance portal', 20 * D);
    await visit('Pharmacy refills', 5 * D);
    await visit('Package lockers', 2 * 86400000); // start-date item (Dec 23): visited before its start date
    // One clearly overdue item for the red row.
    await visit('Gym membership', 12 * D); // weekly: overdue
    await db.put('notes', { id: 'demo1', title: 'Daily Homepage ideas', body: 'Group links by project #ideas', tags: ['ideas'], folder: 'Projects', pinned: true, createdAt: now - D, updatedAt: now - D });
    await db.put('notes', { id: 'demo2', title: 'Read about SM-2 tuning', body: 'Compare ease factors #learning', tags: ['learning'], folder: 'Study', pinned: false, createdAt: now - 3600000, updatedAt: now - 3600000 });
    await db.put('learning', { id: 'demo-l1', topic: 'PHP 7.4', minutes: 45, date: key(today), note: 'SQLite3 + PDO', createdAt: now });
    await db.put('learning', { id: 'demo-l2', topic: 'Spanish', minutes: 20, date: key(today), note: '', createdAt: now - 1000 });
    const habits = await db.getAll('habits');
    for (const [i, hb] of habits.entries()) {
      for (let d = 0; d < 5 - i * 2; d++) { const k = key(new Date(now - d * D)); await db.put('habitLogs', { id: hb.id + '|' + k, habitId: hb.id, date: k }); }
    }
    return true;
  })()`);
  await p.reload();
  await shoot('dashboard.png');
  // Status Checkers card with example categories.
  const sclip = await p.evaluate(`(() => {
    const c = document.querySelector('[data-module="sites"]'); c.scrollIntoView({ block: 'start' });
    const b = c.getBoundingClientRect(); const pad = 12;
    return { x: b.left + scrollX - pad, y: b.top + scrollY - pad, width: b.width + pad * 2, height: b.height + pad * 2, scale: 1 };
  })()`);
  const spng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: sclip });
  writeFileSync(new URL('status-checkers.png', out), Buffer.from(spng.data, 'base64'));
  console.log('wrote docs/screenshots/status-checkers.png');
  await p.evaluate('window.scrollTo(0, 0), true');
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await shoot('customize.png', false);
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .start-review')`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"] .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .show-answer')`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"] .show-answer').click(), true`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"]').scrollIntoView({ block: 'center' }), true`);
  await shoot('flashcards-review.png', false);
  // Flashcards "Open all (N)" modal in the 3-tile layout.
  {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await p.evaluate(`document.querySelector('[data-module="flashcards"] .end-session')?.click(), true`);
    await p.evaluate(`(async () => { await window.dh.db.setSetting('flashcards.reviewDisplay', 'tiles'); await window.dh.shell.refresh('flashcards'); return true; })()`);
    await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .start-review')`);
    await sleep(300);
    await p.evaluate(`document.querySelector('[data-module="flashcards"] .start-review').click(), true`);
    await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .open-all-tiles')`);
    await p.evaluate(`document.querySelector('[data-module="flashcards"] .open-all-tiles').click(), true`);
    await p.waitFor(`!!document.querySelector('dialog.tiles-modal[open]')`);
    // Show the tile behavior: one tile on its back, one on its rate side.
    await p.evaluate(`document.querySelectorAll('.tiles-modal .review-tile')[1].querySelector('.tile-next').click(), true`);
    await sleep(300);
    for (let i = 0; i < 2; i++) {
      await p.evaluate(`document.querySelectorAll('.tiles-modal .review-tile')[2].querySelector('.tile-next').click(), true`);
      await sleep(300);
    }
    await p.evaluate(`document.querySelector('.tiles-modal-close').focus({ preventScroll: true }), true`);
    await sleep(400);
    writeFileSync(new URL('flashcards-all.png', out), await p.screenshot());
    console.log('wrote docs/screenshots/flashcards-all.png');
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await p.waitFor(`!document.querySelector('dialog.tiles-modal')`);
    await p.evaluate(`document.querySelector('[data-module="flashcards"] .end-session')?.click(), true`);
    await p.evaluate(`(async () => { await window.dh.db.setSetting('flashcards.reviewDisplay', 'single'); await window.dh.shell.refresh('flashcards'); return true; })()`);
  }
  // Expanded Weather and Calendar, cropped to the expanded cards.
  const days = [
    { date: '2026-12-08', label: 'Today', weekday: 'Tue', events: [{ title: 'Team offsite planning', location: '', allDay: true, start: null, end: null }, { title: 'Standup', location: 'Zoom', allDay: false, start: '2026-12-08T09:00:00-08:00', end: '2026-12-08T09:30:00-08:00' }, { title: 'Design review', location: 'Room B', allDay: false, start: '2026-12-08T14:00:00-08:00', end: '2026-12-08T15:00:00-08:00' }] },
    { date: '2026-12-09', label: 'Tomorrow', weekday: 'Wed', events: [{ title: 'Lunch with Sam', location: 'Cafe', allDay: false, start: '2026-12-09T12:00:00-08:00', end: '2026-12-09T13:00:00-08:00' }, { title: 'Gym', location: '', allDay: false, start: '2026-12-09T18:00:00-08:00', end: '2026-12-09T19:00:00-08:00' }] },
    { date: '2026-12-10', label: 'Day after tomorrow', weekday: 'Thu', events: [{ title: 'Dentist', location: '', allDay: true, start: null, end: null }, { title: 'Project sync', location: '', allDay: false, start: '2026-12-10T10:00:00-08:00', end: '2026-12-10T11:00:00-08:00' }] }];
  await p.evaluate(`(() => {
    const f = window.fetch;
    window.fetch = (u, o) => String(u).includes('api/calendar.php')
      ? Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'app', timezone: 'America/Los_Angeles', days: ${JSON.stringify(days)} }), { status: 200 }))
      : f(u, o);
    window.dh.shell.refresh('calendar');
    return true;
  })()`);
  for (const id of ['weather', 'calendar']) {
    await p.evaluate(`document.querySelector('[data-module="${id}"] .expand-toggle').click(), true`);
  }
  await p.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '#grid > .card:not([data-module="weather"]):not([data-module="calendar"]) { display: none !important; }'; document.head.append(s); return true; })()`);
  await p.waitFor(`!!document.querySelector('[data-module="weather"] .weather-expanded') && !!document.querySelector('[data-module="calendar"] .cal-grid')`, 20000);
  // Show the Morning part of the day (the default depends on the current time).
  if (await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part !== 'morning'`)) {
    await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-part-nav[data-part="morning"]').click(), true`);
    await p.waitFor(`document.querySelector('[data-module="calendar"] .cal-parts')?.dataset.part === 'morning'`);
  }
  await new Promise((r) => setTimeout(r, 800));
  const clip = await p.evaluate(`(() => {
    const a = document.querySelector('[data-module="weather"]').getBoundingClientRect();
    const b = document.querySelector('[data-module="calendar"]').getBoundingClientRect();
    const top = Math.min(a.top, b.top), left = Math.min(a.left, b.left), bottom = Math.max(a.bottom, b.bottom), right = Math.max(a.right, b.right);
    const pad = 12;
    return { x: left + scrollX - pad, y: top + scrollY - pad, width: right - left + pad * 2, height: bottom - top + pad * 2, scale: 1 };
  })()`);
  const png = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
  writeFileSync(new URL('expanded-weather-calendar.png', out), Buffer.from(png.data, 'base64'));
  console.log('wrote docs/screenshots/expanded-weather-calendar.png');
  // Expanded Weather alone: next-24-hours strip and 7-day forecast.
  const weatherClip = await p.evaluate(`(() => {
    const b = document.querySelector('[data-module="weather"]').getBoundingClientRect(); const pad = 12;
    return { x: b.left + scrollX - pad, y: b.top + scrollY - pad, width: b.width + pad * 2, height: b.height + pad * 2, scale: 1 };
  })()`);
  const weatherPng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: weatherClip });
  writeFileSync(new URL('expanded-weather.png', out), Buffer.from(weatherPng.data, 'base64'));
  console.log('wrote docs/screenshots/expanded-weather.png');

  // Calendar month view with the day panel open, cropped to the Calendar card.
  const monthEvents = [
    ...days,
    { date: '2026-12-03', label: '', weekday: 'Thu', events: [{ title: 'Sprint planning', location: '', allDay: false, start: '2026-12-03T11:00:00-08:00', end: '2026-12-03T12:00:00-08:00' }] },
    { date: '2026-12-14', label: '', weekday: 'Mon', events: [{ title: 'Conference', location: '', allDay: true, start: null, end: null }] },
    { date: '2026-12-15', label: '', weekday: 'Tue', events: [{ title: 'Conference', location: '', allDay: true, start: null, end: null }, { title: 'Team lunch', location: '', allDay: false, start: '2026-12-15T12:00:00-08:00', end: '2026-12-15T13:00:00-08:00' }] },
    { date: '2026-12-18', label: '', weekday: 'Fri', events: [{ title: 'Demo', location: '', allDay: false, start: '2026-12-18T15:00:00-08:00', end: '2026-12-18T16:00:00-08:00' }, { title: 'Retro', location: '', allDay: false, start: '2026-12-18T16:00:00-08:00', end: '2026-12-18T16:30:00-08:00' }] },
    { date: '2026-12-24', label: '', weekday: 'Thu', events: [{ title: 'Office closed', location: '', allDay: true, start: null, end: null }] }];
  await p.evaluate(`(() => {
    const f = window.fetch;
    window.fetch = (u, o) => {
      if (!String(u).includes('api/calendar.php')) return f(u, o);
      const body = o && o.body ? JSON.parse(o.body) : {};
      const known = ${JSON.stringify(monthEvents)};
      let out = known.slice(0, 3);
      if (body.start && body.end) {
        out = [];
        for (let d = new Date(body.start + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= body.end; d.setUTCDate(d.getUTCDate() + 1)) {
          const date = d.toISOString().slice(0, 10);
          out.push(known.find((x) => x.date === date) || { date, label: '', weekday: '', events: [] });
        }
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, source: 'app', timezone: 'America/Los_Angeles', days: out }), { status: 200 }));
    };
    return true;
  })()`);
  await p.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '#grid > .card:not([data-module="calendar"]) { display: none !important; }'; document.head.append(s); return true; })()`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .calendar-view-toggle .segmented-option[data-value="month"]').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'month'`, 20000);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-day[data-date="2026-12-08"]').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .cal-day-panel .cal-grid')`, 20000);
  await new Promise((r) => setTimeout(r, 800));
  const mclip = await p.evaluate(`(() => {
    const b = document.querySelector('[data-module="calendar"]').getBoundingClientRect();
    const pad = 12;
    return { x: b.left + scrollX - pad, y: b.top + scrollY - pad, width: b.width + pad * 2, height: b.height + pad * 2, scale: 1 };
  })()`);
  const mpng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: mclip });
  writeFileSync(new URL('calendar-month.png', out), Buffer.from(mpng.data, 'base64'));
  console.log('wrote docs/screenshots/calendar-month.png');

  // Calendar 2 weeks view with the day panel open.
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-day-close')?.click(), true`);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .calendar-view-toggle .segmented-option[data-value="weeks"]').click(), true`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.view === 'weeks'`, 20000);
  await p.evaluate(`document.querySelector('[data-module="calendar"] .cal-month-day[data-date="2026-12-08"]').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="calendar"] .cal-day-panel .cal-grid')`, 20000);
  await new Promise((r) => setTimeout(r, 800));
  const wclip = await p.evaluate(`(() => {
    const b = document.querySelector('[data-module="calendar"]').getBoundingClientRect();
    const pad = 12;
    return { x: b.left + scrollX - pad, y: b.top + scrollY - pad, width: b.width + pad * 2, height: b.height + pad * 2, scale: 1 };
  })()`);
  const wpng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: wclip });
  writeFileSync(new URL('calendar-2weeks.png', out), Buffer.from(wpng.data, 'base64'));
  console.log('wrote docs/screenshots/calendar-2weeks.png');

  // News card with live thumbnails (and the hover preview), cropped to the News card.
  await p.evaluate(`(() => {
    for (const s of document.querySelectorAll('style')) if (s.textContent.includes('#grid > .card:not(') || s.textContent.includes('#grid { display: block')) s.remove();
    const st = document.createElement('style');
    st.textContent = '#grid { display: block !important; } #grid > .card { display: none !important; } #grid > .card[data-module="news"] { display: block !important; max-width: 460px; }';
    document.head.append(st);
    localStorage.removeItem('dh.news.pins');
    window.scrollTo(0, 0);
    return true;
  })()`);
  await p.evaluate(`window.dh.shell.refresh('news'), true`);
  await p.waitFor(`!!document.querySelector('[data-module="news"] .headlines .news-thumb')`, 30000);
  await new Promise((r) => setTimeout(r, 2500));
  const cardClip = () => `(() => {
    const b = document.querySelector('[data-module="news"]').getBoundingClientRect();
    const pad = 12;
    return { x: b.left + scrollX - pad, y: b.top + scrollY - pad, width: b.width + pad * 2, height: b.height + pad * 2, scale: 1 };
  })()`;
  const npng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: await p.evaluate(cardClip()) });
  writeFileSync(new URL('news-thumbnails.png', out), Buffer.from(npng.data, 'base64'));
  console.log('wrote docs/screenshots/news-thumbnails.png');

  // Same card with the hover preview open on the first real image thumbnail.
  const pt = await p.evaluate(`(() => { const t = [...document.querySelectorAll('[data-module="news"] .news-thumb.has-image')][0]; if (!t) return null; const b = t.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  if (pt) {
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
    try { await p.waitFor(`!!document.querySelector('.news-preview')`, 5000); } catch (e) { console.log('preview did not appear', JSON.stringify(pt)); }
    await new Promise((r) => setTimeout(r, 800));
      const ppng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: await p.evaluate(cardClip()) });
    writeFileSync(new URL('news-hover-preview.png', out), Buffer.from(ppng.data, 'base64'));
    console.log('wrote docs/screenshots/news-hover-preview.png');
  } else {
    console.log('no real image thumbnail; skipped news-hover-preview.png');
  }
  // News pin popover in its confirm state, cropped to the News card plus the popover.
  await p.evaluate(`(() => {
    const pins = [{ title: 'Senate GOP debuts funding patch to scuttle House \u2018jam\u2019', link: 'https://news.google.com/rss/articles/pin-shot', source: 'Politico', published: Date.now() - 5 * 3600000, pinnedAt: Date.now() - 4 * 3600000, pinnedUntil: Date.now() + 20 * 3600000 }];
    localStorage.setItem('dh.news.pins', JSON.stringify(pins));
    window.dh.shell.refresh('news');
    return true;
  })()`);
  await p.waitFor(`!!document.querySelector('[data-module="news"] .is-pin-tile')`, 30000);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  await p.evaluate(`document.querySelectorAll('.news-preview').forEach((e) => e.remove()), true`);
  await p.evaluate(`document.querySelector('[data-module="news"] .is-pin-tile .pin-btn').click(), true`);
  await p.waitFor(`!!document.querySelector('.pin-type-popover .pin-pop-switch')`);
  await p.evaluate(`document.querySelector('.pin-pop-switch').click(), true`);
  await p.waitFor(`!!document.querySelector('.pin-pop-confirm')`);
  await new Promise((r) => setTimeout(r, 400));
  const pinclip = await p.evaluate(`(() => {
    const a = document.querySelector('[data-module="news"]').getBoundingClientRect();
    const b = document.querySelector('.pin-type-popover').getBoundingClientRect();
    const pad = 12;
    const left = Math.min(a.left, b.left), top = Math.min(a.top, b.top), right = Math.max(a.right, b.right), bottom = Math.max(a.bottom, b.bottom);
    return { x: left + scrollX - pad, y: top + scrollY - pad, width: right - left + pad * 2, height: bottom - top + pad * 2, scale: 1 };
  })()`);
  const pinpng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: pinclip });
  writeFileSync(new URL('news-pin-popover.png', out), Buffer.from(pinpng.data, 'base64'));
  console.log('wrote docs/screenshots/news-pin-popover.png');
  await p.evaluate(`localStorage.removeItem('dh.news.pins'), true`);
  // Calendar gear panel with 2 calendars.
  const shotCals = [
    { id: 'work', name: 'Work', url: 'https://calendar.google.com/calendar/ical/work/private-aaaaaaaaaaaaaaaaaaaa/basic.ics', color: '#3b6fd8', enabled: true },
    { id: 'home', name: 'Home', url: 'https://calendar.google.com/calendar/ical/home/private-bbbbbbbbbbbbbbbbbbbb/basic.ics', color: '#c8503f', enabled: true }];
  await p.evaluate(`(async () => {
    for (const s of document.querySelectorAll('style')) if (s.textContent.includes('#grid > .card')) s.remove();
    const st = document.createElement('style');
    st.textContent = '#grid { display: block !important; } #grid > .card { display: none !important; } #grid > .card[data-module="calendar"] { display: block !important; max-width: 520px; }';
    document.head.append(st);
    await window.dh.db.delete('settings', 'calendar.icsUrl');
    await window.dh.db.setSetting('calendar.calendars', ${JSON.stringify(shotCals)});
    window.dh.shell.refresh('calendar');
    window.scrollTo(0, 0);
    return true;
  })()`);
  await p.evaluate(`(() => { const c = document.querySelector('[data-module="calendar"]'); if (c.classList.contains('expanded')) c.querySelector('.expand-toggle')?.click(); return true; })()`);
  await p.waitFor(`document.querySelector('[data-module="calendar"] .card-inner')?.dataset.calendar === 'ready'`, 30000);
  await p.evaluate(`(() => { const g = document.querySelector('[data-module="calendar"] .calendar-gear'); if (g.getAttribute('aria-expanded') !== 'true') g.click(); return true; })()`);
  await p.waitFor(`document.querySelectorAll('[data-module="calendar"] .cal-manage-row').length === 2`);
  await new Promise((r) => setTimeout(r, 500));
  const cclip = await p.evaluate(`(() => {
    const b = document.querySelector('[data-module="calendar"]').getBoundingClientRect();
    const pad = 12;
    return { x: b.left + scrollX - pad, y: b.top + scrollY - pad, width: b.width + pad * 2, height: b.height + pad * 2, scale: 1 };
  })()`);
  const cpng = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: cclip });
  writeFileSync(new URL('calendar-manage.png', out), Buffer.from(cpng.data, 'base64'));
  console.log('wrote docs/screenshots/calendar-manage.png');
} finally {
  await p.close();
}
