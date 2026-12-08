import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streak, lastNDays, datesByHabit, logId } from '../../assets/js/lib/habits.js';

const today = '2026-12-07';
test('streak: empty = 0', () => assert.equal(streak([], today), 0));
test('streak: today only = 1', () => assert.equal(streak(['2026-12-07'], today), 1));
test('streak: continues from yesterday when today not done yet', () => {
  assert.equal(streak(['2026-12-06', '2026-12-05'], today), 2);
});
test('streak: counts through month boundary, stops at gap', () => {
  assert.equal(streak(['2026-12-07', '2026-12-06', '2026-12-04'], today), 2);
  assert.equal(streak(['2026-12-01', '2026-11-30', '2026-11-29'], '2026-12-01'), 3);
});
test('streak: broken when neither today nor yesterday done', () => {
  assert.equal(streak(['2026-12-05', '2026-12-04'], today), 0);
});
test('lastNDays oldest to newest', () => {
  assert.deepEqual(lastNDays(today, 3), ['2026-12-05', '2026-12-06', '2026-12-07']);
});
test('datesByHabit groups logs', () => {
  const m = datesByHabit([{ habitId: 'a', date: '2026-12-07' }, { habitId: 'a', date: '2026-12-06' }, { habitId: 'b', date: '2026-12-07' }]);
  assert.equal(m.get('a').size, 2);
  assert.equal(logId('a', today), 'a|2026-12-07');
});
