import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekStart, weekTotals, formatMinutes, sortEntries } from '../../assets/js/lib/learning.js';

test('weekStart is Monday', () => {
  assert.equal(weekStart('2026-12-07'), '2026-12-07'); // Monday
  assert.equal(weekStart('2026-12-13'), '2026-12-07'); // Sunday
  assert.equal(weekStart('2026-12-09'), '2026-12-07');
  assert.equal(weekStart('2027-01-01'), '2026-12-28');
});
test('weekTotals counts only this week, grouped by topic', () => {
  const entries = [
    { topic: 'PHP', minutes: 30, date: '2026-12-07' },
    { topic: 'PHP', minutes: 15, date: '2026-12-13' },
    { topic: 'Spanish', minutes: 60, date: '2026-12-08' },
    { topic: 'PHP', minutes: 99, date: '2026-12-06' }, // last week
    { topic: 'PHP', minutes: 99, date: '2026-12-14' }, // next week
  ];
  const r = weekTotals(entries, '2026-12-09');
  assert.equal(r.total, 105);
  assert.deepEqual(r.byTopic, [['Spanish', 60], ['PHP', 45]]);
  assert.equal(r.start, '2026-12-07');
  assert.equal(r.end, '2026-12-13');
});
test('formatMinutes', () => {
  assert.equal(formatMinutes(45), '45m');
  assert.equal(formatMinutes(60), '1h');
  assert.equal(formatMinutes(135), '2h 15m');
});
test('sortEntries newest date first', () => {
  assert.deepEqual(sortEntries([{ date: '2026-12-01', createdAt: 1 }, { date: '2026-12-05', createdAt: 0 }]).map((e) => e.date), ['2026-12-05', '2026-12-01']);
});

import { dayGroups, dayLabel, statsUrl, fetchLearningStats, appsSummaryText, todayText } from '../../assets/js/lib/learning.js';

test('dayGroups groups by day, newest first, with totals', () => {
  const g = dayGroups([
    { topic: 'PHP', minutes: 30, date: '2026-12-07', createdAt: 1 },
    { topic: 'Spanish', minutes: 20, date: '2026-12-09', createdAt: 2 },
    { topic: 'PHP', minutes: 15, date: '2026-12-09', createdAt: 3 },
  ]);
  assert.deepEqual(g.map((d) => [d.date, d.total, d.entries.length]), [['2026-12-09', 35, 2], ['2026-12-07', 30, 1]]);
  assert.equal(g[0].entries[0].topic, 'PHP'); // newest session first within a day
});
test('dayLabel', () => {
  assert.equal(dayLabel('2026-12-09', '2026-12-09'), 'Today');
  assert.equal(dayLabel('2026-12-08', '2026-12-09'), 'Yesterday');
  assert.equal(dayLabel('2026-12-07', '2026-12-09'), 'Mon, Dec 7');
  assert.equal(dayLabel('2025-12-30', '2026-01-02'), 'Tue, Dec 30, 2025');
});
test('statsUrl', () => {
  assert.equal(statsUrl('../learning-dashboard/', 'America/Los_Angeles'), '../learning-dashboard/api/stats.php?tz=America%2FLos_Angeles');
  assert.equal(statsUrl('/app/learning-dashboard', ''), '/app/learning-dashboard/api/stats.php');
});
test('fetchLearningStats maps responses', async () => {
  const fake = (status, body) => async (url, opts) => ({ ok: status === 200, status, json: async () => body, opts });
  assert.deepEqual(await fetchLearningStats('u', '', fake(200, { ok: true, apps: [] })), { ok: true, data: { ok: true, apps: [] } });
  assert.deepEqual(await fetchLearningStats('u', '', fake(401, { ok: false, error: 'token-required' })), { ok: false, reason: 'token-required' });
  assert.deepEqual(await fetchLearningStats('u', 'x', fake(403, { ok: false, error: 'not-configured' })), { ok: false, reason: 'not-configured' });
  assert.deepEqual(await fetchLearningStats('u', '', fake(500, null)), { ok: false, reason: 'unreachable' });
  assert.deepEqual(await fetchLearningStats('u', '', async () => { throw new Error('down'); }), { ok: false, reason: 'unreachable' });
  let sent;
  await fetchLearningStats('u', 'secret', async (url, opts) => { sent = opts.headers; return { ok: true, status: 200, json: async () => ({ ok: true }) }; });
  assert.deepEqual(sent, { 'X-Weng-Token': 'secret' });
});
test('appsSummaryText and todayText', () => {
  assert.equal(appsSummaryText({ tracked: 0 }), '');
  assert.equal(appsSummaryText({ tracked: 6, behind: 2, stalled: 0, onPace: 4, notStarted: 0, goalMetToday: 3 }), '2 behind · 4 on pace · 3 done today');
  assert.equal(todayText({ today: { done: 0.5, goal: 2, met: false } }), '0.5/2 today');
  assert.equal(todayText({ today: { done: 1, goal: 1, met: true } }), 'Done today');
  assert.equal(todayText({ today: { done: 0, goal: 0, met: false } }), '');
});
