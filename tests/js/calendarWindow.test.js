import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWindow, ymdAdd, normalizeSpan, resolvedWindow, dateOutside, prevPageBlocked, nextPageBlocked, todayInTz } from '../../assets/js/lib/calendarWindow.js';

test('load window starts Sunday two weeks ago and includes the last day', () => {
  const w = loadWindow('2026-12-17', 56);
  assert.equal(w.start, '2026-11-29');
  assert.equal(w.end, '2027-01-23');
  assert.equal(w.end, ymdAdd(w.start, 55));
  assert.equal(w.spanDays, 56);
  assert.equal(new Date(w.start + 'T12:00:00Z').getUTCDay(), 0);
  assert.equal(normalizeSpan(12), 56);
  assert.equal(loadWindow('2026-12-17', 180).end, '2027-05-27');
  assert.equal(loadWindow('2026-12-17', 365).end, '2027-11-28');
  assert.equal(loadWindow('2026-12-17', 365).spanDays, 365);
});

test('pages lock at the loaded window and outside days are unloaded', () => {
  const w = loadWindow('2026-12-17', 56);
  assert.equal(prevPageBlocked('2026-11-29', w), true);
  assert.equal(prevPageBlocked('2026-12-13', w), false);
  assert.equal(nextPageBlocked('2027-01-24', w), true);
  assert.equal(nextPageBlocked('2027-01-10', w), false);
  assert.equal(dateOutside('2027-01-24', w), true);
  assert.equal(dateOutside('2026-11-28', w), true);
  assert.equal(dateOutside('2027-01-23', w), false);
  assert.equal(dateOutside('2026-11-29', w), false);
});

test('server window wins, and today follows the app timezone', () => {
  const server = resolvedWindow({ windowStart: '2026-11-01', windowEnd: '2026-12-01', spanDays: 180, timezone: 'America/Los_Angeles' }, 56);
  assert.deepEqual(server, { start: '2026-11-01', end: '2026-12-01', spanDays: 180 });
  const fallback = resolvedWindow({ timezone: 'America/Los_Angeles' }, 56, new Date('2026-12-18T07:30:00Z'));
  assert.equal(fallback.start, '2026-11-29');
  assert.equal(todayInTz('America/Los_Angeles', new Date('2026-12-18T07:30:00Z')), '2026-12-17');
});
