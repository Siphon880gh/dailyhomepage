// Website visit rhythm (decision 6): a site turns red only when it has an interval
// and its last visit (or, if never visited, the time it was added) is older than that interval.
import { DAY_MS, uid } from './util.js';
import { normalizeLink } from './links.js';

const UNSAFE_SCHEME = /^(javascript|data|vbscript|file):/i;
const BARE_DOMAIN = /^[a-z0-9]([a-z0-9-]*\.)+[a-z]{2,}(\/.*)?$/i;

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

export function intervalShort(site) {
  const d = Number(site?.intervalDays);
  if (!Number.isFinite(d) || d <= 0) return '—';
  if (d < 1) return Math.round(d * 24) + 'h';
  if (d === 1) return '1d';
  return d + 'd';
}

export function checkerKind(site) {
  if (site?.kind === 'text' || site?.kind === 'deeplink' || site?.kind === 'url') return site.kind;
  if (site?.text && !site?.url) return 'text';
  return 'url';
}

export function checkerTarget(site) {
  const kind = checkerKind(site);
  if (kind === 'text') return site.text || site.url || '';
  return site.url || '';
}

export function checkerDisplayName(site) {
  const target = checkerTarget(site);
  return (site.title && site.title.trim()) || target || 'Checker';
}

/** Classify user input: url, deeplink, text, or invalid/unsafe. */
export function classifyTarget(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: false, error: 'empty' };
  if (UNSAFE_SCHEME.test(s)) return { ok: false, error: 'unsafe' };
  if (/^https?:\/\//i.test(s)) {
    return { ok: true, kind: 'url', href: normalizeLink({ href: s }).href };
  }
  if (BARE_DOMAIN.test(s)) {
    return { ok: true, kind: 'url', href: normalizeLink({ href: s }).href };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    return { ok: true, kind: 'deeplink', href: s };
  }
  return { ok: true, kind: 'text', text: s };
}

export function logsOf(site) {
  if (Array.isArray(site.logs)) return [...site.logs].sort((a, b) => a.at - b.at);
  const logs = [];
  if (typeof site.lastClickAt === 'number') logs.push({ id: 'legacy-click', at: site.lastClickAt, source: 'click' });
  if (typeof site.lastManualAt === 'number') logs.push({ id: 'legacy-manual', at: site.lastManualAt, source: 'manual' });
  return logs.sort((a, b) => a.at - b.at);
}

export function appendLog(site, source, now = Date.now()) {
  const logs = logsOf(site).filter((e) => e.id && !String(e.id).startsWith('legacy-'));
  const latest = logs[logs.length - 1];
  if (latest && latest.source === source && now - latest.at < 5000) {
    latest.at = now;
    return { ...site, logs };
  }
  logs.push({ id: uid(), at: now, source });
  while (logs.length > 50) logs.shift();
  const next = { ...site, logs };
  delete next.lastClickAt;
  delete next.lastManualAt;
  return next;
}

export function removeLog(site, logId) {
  const logs = logsOf(site).filter((e) => e.id !== logId);
  const next = { ...site, logs };
  delete next.lastClickAt;
  delete next.lastManualAt;
  return next;
}

// Latest of any visit sources (click, manual, Chrome history). null if none.
export function mergeLastVisit(...sources) {
  const vals = sources.filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
  return vals.length ? Math.max(...vals) : null;
}

export function lastVisitOf(site, chromeMs = null) {
  const logs = logsOf(site);
  const fromLogs = logs.length ? Math.max(...logs.map((e) => e.at)) : null;
  return mergeLastVisit(fromLogs, chromeMs);
}

export function logSourceLabel(source) {
  if (source === 'manual') return 'Marked visited';
  return 'Clicked';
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
