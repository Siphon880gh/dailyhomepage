// Website visit rhythm (decision 6): a site turns red only when it has an interval
// and its last visit (or, if never visited, the time it was added) is older than that interval.
import { DAY_MS } from './util.js';

export function duration(ms) {
  const m = Math.floor(Math.abs(ms) / 60000);
  if (m < 1) return '<1m';
  if (m < 60) return m + 'm';
  const hrs = Math.floor(m / 60);
  if (hrs < 24) return hrs + 'h';
  const d = Math.floor(hrs / 24);
  if (d < 60) return d + 'd';
  if (d < 365) return Math.floor(d / 30) + 'mo';
  return Math.floor(d / 365) + 'y';
}

export function timeSince(ms, now = Date.now()) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'Never';
  const diff = now - ms;
  if (diff < 60000) return 'just now';
  return duration(diff) + ' ago';
}

export function intervalMs(site) {
  const d = Number(site && site.intervalDays);
  return Number.isFinite(d) && d > 0 ? d * DAY_MS : null;
}

export function intervalLabel(site) {
  const d = Number(site && site.intervalDays);
  if (!Number.isFinite(d) || d <= 0) return 'no interval';
  if (d === 1) return 'every day';
  if (d === 7) return 'every week';
  if (d < 1) return 'every ' + Math.round(d * 24) + 'h';
  return 'every ' + d + ' days';
}

// Latest of any visit sources (click, manual, Chrome history). null if none.
export function mergeLastVisit(...sources) {
  const vals = sources.filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
  return vals.length ? Math.max(...vals) : null;
}

export function lastVisitOf(site, chromeMs = null) {
  return mergeLastVisit(site.lastClickAt, site.lastManualAt, chromeMs);
}

// ms until due (negative = overdue), or null when the site has no interval.
export function dueIn(site, lastVisit, now = Date.now()) {
  const iv = intervalMs(site);
  if (iv === null) return null;
  const base = lastVisit ?? site.createdAt;
  if (!Number.isFinite(base)) return null;
  return base + iv - now;
}

export function isOverdue(site, lastVisit, now = Date.now()) {
  const left = dueIn(site, lastVisit, now);
  return left !== null && left < 0;
}

// Overdue first (most overdue first), then soonest due, then sites without interval by staleness.
export function sortSites(sites, lastVisitById, now = Date.now()) {
  const key = (s) => {
    const last = lastVisitById[s.id] ?? null;
    const left = dueIn(s, last, now);
    if (left === null) return [2, last === null ? -Infinity : last];
    return [left < 0 ? 0 : 1, left];
  };
  return [...sites].sort((a, b) => {
    const ka = key(a), kb = key(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || String(a.title).localeCompare(String(b.title));
  });
}
