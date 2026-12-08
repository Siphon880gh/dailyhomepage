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

test('interval habits: frames, runs, coverage and streaks', async () => {
  const { habitInterval, intervalLabel, dayDiff, frameIndex, frameRuns, doneFrames, frameStreak } = await import('../../assets/js/lib/habits.js');
  assert.equal(habitInterval({}), 1);
  assert.equal(habitInterval({ intervalDays: 3 }), 3);
  assert.equal(habitInterval({ intervalDays: 0 }), 1);
  assert.equal(intervalLabel(2), 'Every 2 days');
  assert.equal(dayDiff('2026-03-07', '2026-03-09'), 2); // across US DST start
  assert.equal(frameIndex('2026-12-07', '2026-12-07', 2), 0);
  assert.equal(frameIndex('2026-12-08', '2026-12-07', 2), 0);
  assert.equal(frameIndex('2026-12-09', '2026-12-07', 2), 1);
  assert.equal(frameIndex('2026-12-06', '2026-12-07', 2), -1);
  assert.equal(frameIndex('2026-12-05', '2026-12-07', 2), -1);
  const days = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'];
  assert.deepEqual(frameRuns(days, '2026-12-01', 3).map((r) => [r.start, r.length]), [[0, 2], [2, 3], [5, 2]]);
  const done = new Set(['2026-12-03', '2026-12-06']);
  const frames = doneFrames(done, '2026-12-01', 3);
  assert.deepEqual(frames.get(0), ['2026-12-03']);
  assert.deepEqual(frames.get(1), ['2026-12-06']);
  assert.equal(frames.has(2), false);
  // Today 12-08 is in frame 2 (not done yet) -> still counts frames 1 and 0.
  assert.equal(frameStreak(done, '2026-12-08', '2026-12-01', 3), 2);
  assert.equal(frameStreak(new Set(['2026-12-03']), '2026-12-08', '2026-12-01', 3), 0);
  assert.equal(frameStreak(new Set(['2026-12-07', '2026-12-08']), '2026-12-08', '2026-12-01', 1), 2);
});
