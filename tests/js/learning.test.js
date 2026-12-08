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
