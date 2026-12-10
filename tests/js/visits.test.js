import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  timeSince, isOverdue, mergeLastVisit, lastVisitOf, dueIn, intervalLabel, intervalShort, sortSites,
  classifyTarget, logsOf, appendLog, removeLog, dueAt, addCalendarMonths, migrateInterval, normalizeInterval, normalizeStartDate, startDateMs,
  rollbackDoneTime, clearDoneRollback,
} from '../../assets/js/lib/visits.js';

const H = 3600000, D = 24 * H;
const now = Date.UTC(2026, 11, 7, 12);

test('rollback restores due time for every tracker kind without losing history or settings', () => {
  for (const kind of ['url', 'deeplink', 'text']) {
    const site = { id: 'a', kind, categoryId: 'family', note: 'Keep me', intervalDays: 1, createdAt: now - 10 * D,
      logs: [{ id: 'old', source: 'manual', at: now - 3 * D }, { id: 'new', source: 'click', at: now - H }] };
    const rolled = rollbackDoneTime(site, now - 3 * D, now - 1000, now);
    assert.equal(lastVisitOf(rolled, now - 1000), now - 3 * D);
    assert.equal(dueAt(rolled, lastVisitOf(rolled)), now - 2 * D);
    assert.equal(isOverdue(rolled, lastVisitOf(rolled), now), true);
    assert.deepEqual(rolled.logs, site.logs);
    assert.equal(rolled.note, site.note);
    assert.equal(rolled.categoryId, site.categoryId);
    assert.deepEqual(clearDoneRollback(rolled), site);
    assert.equal(lastVisitOf(JSON.parse(JSON.stringify(rolled)), now - 1000), now - 3 * D);
  }
});

test('new activity counts after rollback; undoing it returns to the restored time', () => {
  const site = { logs: [{ id: 'latest', source: 'click', at: now - 1000 }] };
  const rolled = rollbackDoneTime(site, now - D, now - 500, now);
  const clicked = appendLog(rolled, 'click', now + 1000);
  assert.equal(clicked.logs.length, 2, 'a rapid click after rollback creates a new entry');
  assert.equal(lastVisitOf(clicked, now - 500), now + 1000);
  assert.equal(lastVisitOf(removeLog(clicked, clicked.logs[1].id), now - 500), now - D);
  assert.equal(lastVisitOf(rolled, now + 2000), now + 2000, 'new Chrome history still counts');
  assert.equal(site.logs[0].at, now - 1000, 'append does not mutate previous history');
});

test('custom times, legacy trackers, Never done, and repeated rollback', () => {
  const site = { lastClickAt: now - H, lastManualAt: now - D, intervalDays: 2, createdAt: now - 10 * D };
  const rolled = rollbackDoneTime(site, now - 2 * D, now - 500, now);
  assert.equal(lastVisitOf(rolled, now - 500), now - 2 * D);
  const never = rollbackDoneTime(rolled, null, now - 500, now + 1000);
  assert.equal(lastVisitOf(never, now - 500), null);
  assert.equal(dueAt(never, lastVisitOf(never)), site.createdAt + 2 * D);
  assert.equal(lastVisitOf(clearDoneRollback(never), now - 500), now - 500);
  const newDone = appendLog(never, 'manual', now + 2000);
  assert.equal(logsOf(newDone).length, 3, 'legacy history is kept for later rollbacks');
  assert.equal(lastVisitOf(newDone), now + 2000);
  assert.equal(lastVisitOf(rollbackDoneTime(newDone, now - D, null, now + 3000)), now - D);
});

test('rollback rejects invalid, future, and non-earlier times', () => {
  const site = { lastManualAt: now - H };
  for (const at of [NaN, Infinity, -1, 0, 'yesterday', now + 1, now - H, now]) {
    assert.throws(() => rollbackDoneTime(site, at, null, now));
  }
  assert.equal(lastVisitOf(rollbackDoneTime({}, now - D, null, now)), now - D);
});

test('timeSince formats', () => {
  assert.equal(timeSince(null, now), 'Never');
  assert.equal(timeSince(now - 10000, now), 'just now');
  assert.equal(timeSince(now - 5 * 60000, now), '5m ago');
  assert.equal(timeSince(now - 3 * H, now), '3h ago');
  assert.equal(timeSince(now - 2 * D, now), '2d ago');
  assert.equal(timeSince(now - 90 * D, now), '3mo ago');
  assert.equal(timeSince(now - 800 * D, now), '2y ago');
});

test('no interval never turns red, even after 10 years', () => {
  const site = { id: 'a', createdAt: now - 4000 * D, intervalDays: null };
  assert.equal(isOverdue(site, now - 3650 * D, now), false);
  assert.equal(isOverdue({ ...site, intervalDays: 0 }, null, now), false);
  assert.equal(dueIn(site, null, now), null);
});

test('overdue when last visit older than interval; boundary is not overdue', () => {
  const site = { id: 'a', createdAt: now - 30 * D, intervalDays: 1 };
  assert.equal(isOverdue(site, now - 2 * D, now), true);
  assert.equal(isOverdue(site, now - D, now), false);
  assert.equal(isOverdue(site, now - D + 1, now), false);
  assert.equal(isOverdue(site, now - D - 1, now), true);
});

test('never visited is measured from createdAt', () => {
  assert.equal(isOverdue({ createdAt: now - H, intervalDays: 1 }, null, now), false);
  assert.equal(isOverdue({ createdAt: now - 3 * D, intervalDays: 1 }, null, now), true);
});

test('mergeLastVisit picks the latest valid source', () => {
  assert.equal(mergeLastVisit(null, undefined, 0, NaN), null);
  assert.equal(mergeLastVisit(5, null, 9, 7), 9);
  assert.equal(lastVisitOf({ lastClickAt: 100, lastManualAt: 300 }, 200), 300);
  assert.equal(lastVisitOf({ lastClickAt: 100 }, 400), 400);
});

test('intervalLabel', () => {
  assert.equal(intervalLabel({ intervalDays: 1 }), 'every day');
  assert.equal(intervalLabel({ intervalDays: 7 }), 'every week');
  assert.equal(intervalLabel({ intervalDays: 3 }), 'every 3 days');
  assert.equal(intervalLabel({ intervalDays: null }), 'no interval');
});

test('sortSites: overdue first, then soonest due, then no-interval', () => {
  const sites = [
    { id: 'free', title: 'Free', createdAt: now - 10 * D },
    { id: 'ok', title: 'Ok', createdAt: now - 10 * D, intervalDays: 7 },
    { id: 'late', title: 'Late', createdAt: now - 10 * D, intervalDays: 1 },
  ];
  const last = { free: now - D, ok: now - D, late: now - 3 * D };
  assert.deepEqual(sortSites(sites, last, now).map((s) => s.id), ['late', 'ok', 'free']);
});

test('classifyTarget', () => {
  assert.equal(classifyTarget('https://x.com').kind, 'url');
  assert.equal(classifyTarget('news.ycombinator.com').kind, 'url');
  assert.equal(classifyTarget('obsidian://open?vault=x').kind, 'deeplink');
  assert.equal(classifyTarget('mailto:a@b.com').kind, 'deeplink');
  assert.equal(classifyTarget('things:///show?id=today').kind, 'deeplink');
  assert.equal(classifyTarget('Check mailbox').kind, 'text');
  assert.equal(classifyTarget('javascript:alert(1)').ok, false);
  assert.equal(classifyTarget('data:text/html,x').ok, false);
  assert.equal(classifyTarget('').ok, false);
});

test('logsOf lazy migration and appendLog', () => {
  const site = { id: 'a', lastClickAt: 100, lastManualAt: 200 };
  assert.equal(logsOf(site).length, 2);
  const next = appendLog(site, 'click', 1000);
  assert.ok(next.logs.length >= 1);
  assert.equal(next.lastClickAt, undefined);
  const again = appendLog(next, 'click', 1500);
  assert.equal(again.logs[again.logs.length - 1].at, 1500);
  const bust = appendLog(again, 'manual', 5000);
  assert.equal(bust.logs.length, again.logs.length + 1);
});

test('removeLog and lastVisitOf after undo', () => {
  const site = appendLog({ id: 'a' }, 'manual', 500);
  const undone = removeLog(site, site.logs[0].id);
  assert.equal(lastVisitOf(undone), null);
  assert.equal(isOverdue({ ...undone, intervalDays: 1, createdAt: now - 5 * D }, lastVisitOf(undone), now), true);
});

test('intervalShort', () => {
  assert.equal(intervalShort({ intervalDays: null }), '—');
  assert.equal(intervalShort({ intervalDays: 1 }), '1d');
  assert.equal(intervalShort({ intervalDays: 0.5 }), '12h');
});

test('interval units: hours, days, weeks, months drive due/overdue', () => {
  const base = now - 100 * D;
  assert.equal(dueAt({ createdAt: base, interval: { n: 6, unit: 'hours' } }, now), now + 6 * H);
  assert.equal(dueAt({ createdAt: base, interval: { n: 2, unit: 'days' } }, now), now + 2 * D);
  assert.equal(dueAt({ createdAt: base, interval: { n: 1, unit: 'weeks' } }, now), now + 7 * D);
  assert.equal(isOverdue({ createdAt: base, interval: { n: 12, unit: 'hours' } }, now - 13 * H, now), true);
  assert.equal(isOverdue({ createdAt: base, interval: { n: 12, unit: 'hours' } }, now - 11 * H, now), false);
  assert.equal(isOverdue({ createdAt: base, interval: { n: 2, unit: 'weeks' } }, now - 13 * D, now), false);
  assert.equal(isOverdue({ createdAt: base, interval: { n: 2, unit: 'weeks' } }, now - 15 * D, now), true);
});

test('months are calendar months, clamped to month end', () => {
  const jan31 = new Date(2026, 0, 31, 9, 0).getTime();
  assert.equal(new Date(addCalendarMonths(jan31, 1)).getDate(), 28);
  assert.equal(new Date(addCalendarMonths(jan31, 1)).getMonth(), 1);
  const mar15 = new Date(2026, 2, 15, 9, 0).getTime();
  assert.equal(dueAt({ interval: { n: 1, unit: 'months' } }, mar15), new Date(2026, 3, 15, 9, 0).getTime());
});

test('migrateInterval folds intervalDays into { n, unit: days }', () => {
  assert.deepEqual(migrateInterval({ id: 'a', intervalDays: 3 }), { id: 'a', interval: { n: 3, unit: 'days' } });
  assert.deepEqual(migrateInterval({ id: 'a', intervalDays: null }), { id: 'a', interval: null });
  const already = { id: 'b', interval: { n: 2, unit: 'weeks' } };
  assert.equal(migrateInterval(already), already);
  assert.deepEqual(normalizeInterval({ interval: { n: 2, unit: 'bogus' } }), { n: 2, unit: 'days' });
  assert.equal(normalizeInterval({ interval: { n: 0, unit: 'days' } }), null);
});

test('interval labels for each unit', () => {
  assert.equal(intervalShort({ interval: { n: 6, unit: 'hours' } }), '6h');
  assert.equal(intervalShort({ interval: { n: 2, unit: 'weeks' } }), '2w');
  assert.equal(intervalShort({ interval: { n: 1, unit: 'months' } }), '1mo');
  assert.equal(intervalLabel({ interval: { n: 1, unit: 'months' } }), 'every 1 month');
  assert.equal(intervalLabel({ interval: { n: 1, unit: 'weeks' } }), 'every week');
});

const local = (y, m, d, hh = 0, mm = 0) => new Date(y, m - 1, d, hh, mm).getTime();
const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('normalizeStartDate accepts real YYYY-MM-DD dates only', () => {
  assert.equal(normalizeStartDate('2026-12-23'), '2026-12-23');
  assert.equal(normalizeStartDate('2026-02-30'), null);
  assert.equal(normalizeStartDate('Dec 23'), null);
  assert.equal(normalizeStartDate(null), null);
  assert.equal(ymd(startDateMs({ startDate: '2026-12-23' })), '2026-12-23');
  assert.equal(new Date(startDateMs({ startDate: '2026-12-23' })).getHours(), 0);
});

test('anchored: not due before the start date, due on it when never visited', () => {
  const flex = { startDate: '2026-12-23', interval: { n: 3, unit: 'months' }, createdAt: local(2026, 12, 1) };
  assert.equal(ymd(dueAt(flex, null)), '2026-12-23');
  assert.equal(isOverdue(flex, null, local(2026, 12, 20)), false);
  assert.equal(isOverdue(flex, null, local(2026, 12, 23)), false, 'due at the start of the day is not late');
  assert.equal(isOverdue(flex, null, local(2026, 12, 24)), true);
});

test('anchored: next due is the first occurrence after the last visit', () => {
  const flex = { startDate: '2026-12-23', interval: { n: 3, unit: 'months' } };
  assert.equal(ymd(dueAt(flex, local(2026, 12, 10))), '2026-12-23', 'visit before the start date: due at the start date');
  assert.equal(ymd(dueAt(flex, local(2026, 12, 23, 9))), '2027-03-23', 'visited on the due date');
  assert.equal(ymd(dueAt(flex, local(2027, 1, 5))), '2027-03-23');
  assert.equal(ymd(dueAt(flex, local(2027, 3, 23, 12))), '2027-06-23');
  assert.equal(ymd(dueAt(flex, local(2028, 1, 1))), '2028-03-23', 'skipped several occurrences');
});

test('anchored weeks and days follow the anchor grid', () => {
  const w = { startDate: '2026-12-01', interval: { n: 3, unit: 'weeks' } };
  assert.equal(ymd(dueAt(w, null)), '2026-12-01');
  assert.equal(ymd(dueAt(w, local(2026, 12, 5))), '2026-12-22');
  assert.equal(ymd(dueAt(w, local(2026, 12, 22, 8))), '2027-01-12');
  const d = { startDate: '2026-12-01', interval: { n: 1, unit: 'days' } };
  assert.equal(ymd(dueAt(d, local(2026, 12, 3, 15))), '2026-12-04');
});

test('anchored months: month-end safety, occurrences counted from the anchor', () => {
  const eom = { startDate: '2026-01-31', interval: { n: 1, unit: 'months' } };
  assert.equal(ymd(dueAt(eom, null)), '2026-01-31');
  assert.equal(ymd(dueAt(eom, local(2026, 1, 31, 10))), '2026-02-28');
  assert.equal(ymd(dueAt(eom, local(2026, 2, 28, 10))), '2026-03-31', 'March returns to the 31st');
  assert.equal(ymd(dueAt(eom, local(2026, 3, 31, 10))), '2026-04-30');
  const leap = { startDate: '2027-11-30', interval: { n: 3, unit: 'months' } };
  assert.equal(ymd(dueAt(leap, local(2027, 11, 30, 1))), '2028-02-29');
});
