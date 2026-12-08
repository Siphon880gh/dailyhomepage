import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeSince, isOverdue, mergeLastVisit, lastVisitOf, dueIn, intervalLabel, sortSites } from '../../assets/js/lib/visits.js';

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
