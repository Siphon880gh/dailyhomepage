// Habit streaks. A habit's completions are a set of 'YYYY-MM-DD' keys.
import { addDays } from './util.js';

export const logId = (habitId, key) => habitId + '|' + key;

// Consecutive days done, counting back from today; if today isn't done yet,
// the streak still counts from yesterday (it isn't broken until the day ends).
export function streak(doneDates, todayKey) {
  const done = doneDates instanceof Set ? doneDates : new Set(doneDates);
  let day = done.has(todayKey) ? todayKey : addDays(todayKey, -1);
  let n = 0;
  while (done.has(day)) {
    n += 1;
    day = addDays(day, -1);
  }
  return n;
}

export function lastNDays(todayKey, n) {
  return Array.from({ length: n }, (_, i) => addDays(todayKey, i - n + 1));
}

export function datesByHabit(logs) {
  const map = new Map();
  for (const l of logs) {
    if (!map.has(l.habitId)) map.set(l.habitId, new Set());
    map.get(l.habitId).add(l.date);
  }
  return map;
}
