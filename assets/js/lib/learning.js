// Learning log summaries. Entries: { topic, minutes, date: 'YYYY-MM-DD' }.
import { parseDateKey, addDays } from './util.js';

// Monday of the week containing dateKey (local time).
export function weekStart(key) {
  const dow = parseDateKey(key).getDay(); // 0 = Sunday
  return addDays(key, dow === 0 ? -6 : 1 - dow);
}

export function weekTotals(entries, todayKey) {
  const start = weekStart(todayKey);
  const end = addDays(start, 6);
  const byTopic = new Map();
  let total = 0;
  for (const e of entries) {
    if (e.date < start || e.date > end) continue;
    const m = Number(e.minutes) || 0;
    total += m;
    const t = (e.topic || 'General').trim();
    byTopic.set(t, (byTopic.get(t) || 0) + m);
  }
  return { start, end, total, byTopic: [...byTopic.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
}

export function formatMinutes(min) {
  const m = Math.round(Number(min) || 0);
  if (m < 60) return m + 'm';
  return Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
}

export function sortEntries(entries) {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}
