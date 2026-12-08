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
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await shoot('customize.png', false);
  await p.evaluate(`document.getElementById('customize-toggle').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .start-review')`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"] .start-review').click(), true`);
  await p.waitFor(`!!document.querySelector('[data-module="flashcards"] .show-answer')`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"] .show-answer').click(), true`);
  await p.evaluate(`document.querySelector('[data-module="flashcards"]').scrollIntoView({ block: 'center' }), true`);
  await shoot('flashcards-review.png', false);
} finally {
  await p.close();
}
