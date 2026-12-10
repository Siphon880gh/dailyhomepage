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

// Sessions grouped by day, newest day first: [{ date, total, entries }]. Only days with sessions.
export function dayGroups(entries) {
  const byDay = new Map();
  for (const e of sortEntries(entries)) {
    if (!byDay.has(e.date)) byDay.set(e.date, { date: e.date, total: 0, entries: [] });
    const g = byDay.get(e.date);
    g.total += Number(e.minutes) || 0;
    g.entries.push(e);
  }
  return [...byDay.values()];
}

// 'Today', 'Yesterday', or 'Mon, Dec 7' (with the year when it isn't this year).
export function dayLabel(key, todayKey) {
  if (key === todayKey) return 'Today';
  if (key === addDays(todayKey, -1)) return 'Yesterday';
  const d = parseDateKey(key);
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (key.slice(0, 4) !== todayKey.slice(0, 4)) opts.year = 'numeric';
  return d.toLocaleDateString('en-US', opts);
}

// ---- Learning apps (stats from the learning dashboard's api/stats.php) ----

export function statsUrl(dashboardUrl, tz) {
  const base = (dashboardUrl || '../learning-dashboard/').replace(/\/?$/, '/');
  return base + 'api/stats.php' + (tz ? '?tz=' + encodeURIComponent(tz) : '');
}

// Resolves to { ok: true, data } or { ok: false, reason: 'token-required' | 'token-rejected' | 'not-configured' | 'unreachable' }.
export async function fetchLearningStats(url, token, fetchFn = fetch) {
  let res, json = null;
  try {
    res = await fetchFn(url, { headers: token ? { 'X-Weng-Token': token } : {}, cache: 'no-store' });
    json = await res.json();
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
  if (res.ok && json && json.ok) return { ok: true, data: json };
  if (res.status === 401 || res.status === 403) return { ok: false, reason: (json && json.error) || 'token-required' };
  return { ok: false, reason: 'unreachable' };
}

// One line for the top of the apps list, e.g. '2 behind · 4 on pace · 3 done today'.
export function appsSummaryText(summary) {
  if (!summary || !summary.tracked) return '';
  const parts = [];
  if (summary.behind) parts.push(summary.behind + ' behind');
  if (summary.stalled) parts.push(summary.stalled + ' stalled');
  if (summary.onPace) parts.push(summary.onPace + ' on pace');
  if (summary.notStarted) parts.push(summary.notStarted + ' not started');
  parts.push(summary.goalMetToday + ' done today');
  return parts.join(' · ');
}

// Today's progress for one app: '1/2 today', 'Done today', or '' when it has no daily goal.
export function todayText(app) {
  const t = app && app.today;
  if (!t || !(t.goal > 0)) return '';
  if (t.met) return 'Done today';
  return `${t.done}/${t.goal} today`;
}
