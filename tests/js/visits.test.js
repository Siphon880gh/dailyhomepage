import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  timeSince, isOverdue, mergeLastVisit, lastVisitOf, dueIn, intervalLabel, intervalShort, sortSites,
  classifyTarget, logsOf, appendLog, removeLog,
} from '../../assets/js/lib/visits.js';

const H = 3600000, D = 24 * H;
const now = Date.UTC(2026, 11, 7, 12);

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
