// Habit streaks. A habit's completions are a set of 'YYYY-MM-DD' keys.
import { addDays, parseDateKey } from './util.js';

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

export function weekStart(key) {
  return addDays(key, -((parseDateKey(key).getDay() + 6) % 7));
}

export function weekDays(key) {
  const start = weekStart(key);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function datesByHabit(logs) {
  const map = new Map();
  for (const l of logs) {
    if (!map.has(l.habitId)) map.set(l.habitId, new Set());
    map.get(l.habitId).add(l.date);
  }
  return map;
}

// ---- Interval habits: "every N days". Days are grouped into frames of N days counted from an anchor day;
// one check anywhere in a frame covers the whole frame.

export const INTERVAL_OPTIONS = [1, 2, 3, 4, 5, 6, 7];

export function habitInterval(habit) {
  const n = Number(habit && habit.intervalDays);
  return Number.isInteger(n) && n >= 1 && n <= 7 ? n : 1;
}

export function intervalLabel(n) {
  return n === 1 ? 'Every day' : n === 7 ? 'Every week' : `Every ${n} days`;
}

// Whole days between two 'YYYY-MM-DD' keys (b - a), DST-safe.
export function dayDiff(aKey, bKey) {
  const ms = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((ms(bKey) - ms(aKey)) / 86400000);
}

// Which frame a day falls in (can be negative before the anchor).
export function frameIndex(key, anchorKey, n) {
  return Math.floor(dayDiff(anchorKey, key) / n);
}

// Frames as runs over a list of consecutive days: [{ index, start, length }] where start indexes into `days`.
export function frameRuns(days, anchorKey, n) {
  const runs = [];
  days.forEach((k, i) => {
    const idx = frameIndex(k, anchorKey, n);
    const last = runs[runs.length - 1];
    if (last && last.index === idx) last.length += 1;
    else runs.push({ index: idx, start: i, length: 1 });
  });
  return runs;
}

// Done dates grouped by frame index.
export function doneFrames(doneDates, anchorKey, n) {
  const map = new Map();
  for (const k of doneDates) {
    const idx = frameIndex(k, anchorKey, n);
    if (!map.has(idx)) map.set(idx, []);
    map.get(idx).push(k);
  }
  return map;
}

// Keep interval boundaries anchored to the habit, including across week boundaries.
// A missed interval becomes overdue only after its last day has ended.
export function weekFrames(days, doneDates, anchorKey, n, todayKey) {
  const completed = doneFrames([...doneDates].filter((k) => k <= todayKey), anchorKey, n);
  return frameRuns(days, anchorKey, n).map((run) => {
    const firstDate = addDays(anchorKey, run.index * n);
    const lastDate = addDays(firstDate, n - 1);
    const status = run.index < 0 ? 'inactive'
      : firstDate > todayKey ? 'future'
        : completed.has(run.index) ? 'done'
          : lastDate < todayKey ? 'overdue' : 'due';
    return { ...run, firstDate, lastDate, status,
      openStart: firstDate < days[0], openEnd: lastDate > days[days.length - 1] };
  });
}

// Consecutive frames done, counting back from the current frame; like daily streaks,
// an unfinished current frame doesn't break the run until it ends.
export function frameStreak(doneDates, todayKey, anchorKey, n) {
  if (n === 1) return streak(doneDates, todayKey);
  const frames = doneFrames(doneDates instanceof Set ? doneDates : new Set(doneDates), anchorKey, n);
  let idx = frameIndex(todayKey, anchorKey, n);
  if (!frames.has(idx)) idx -= 1;
  let count = 0;
  while (frames.has(idx)) { count += 1; idx -= 1; }
  return count;
}
