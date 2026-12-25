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

// Reminder interval: { n, unit } with unit hours | days | weeks | months.
// Older records stored a day count in intervalDays; it reads as { n: intervalDays, unit: 'days' }.
export const INTERVAL_UNITS = ['hours', 'days', 'weeks', 'months'];

export function normalizeInterval(site) {
  const iv = site && site.interval;
  if (iv && typeof iv === 'object') {
    const n = Number(iv.n);
    if (!Number.isFinite(n) || n <= 0) return null;
    return { n, unit: INTERVAL_UNITS.includes(iv.unit) ? iv.unit : 'days' };
  }
  const d = Number(site && site.intervalDays);
  return Number.isFinite(d) && d > 0 ? { n: d, unit: 'days' } : null;
}

// Returns the record with intervalDays folded into interval (and intervalDays removed).
export function migrateInterval(site) {
  if (!site || !('intervalDays' in site)) return site;
  const next = { ...site };
  if (!next.interval) next.interval = normalizeInterval(site);
  delete next.intervalDays;
  return next;
}

// Add N calendar months, keeping the time of day; clamp to the last day of the target month
// (Jan 31 + 1 month = Feb 28/29).
export function addCalendarMonths(ms, n) {
  const d = new Date(ms);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return target.getTime();
}

const UNIT_MS = { hours: 3600000, days: DAY_MS, weeks: 7 * DAY_MS };

// Optional start date (anchor): "YYYY-MM-DD", local midnight. With an interval, the schedule is
// the start date plus 0, 1, 2... intervals (calendar months for months).
export function normalizeStartDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function startDateMs(site) {
  const s = normalizeStartDate(site && site.startDate);
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

// The k-th scheduled occurrence counted from the anchor (k = 0 is the anchor itself).
function occurrence(anchor, iv, k) {
  if (iv.unit === 'months') return addCalendarMonths(anchor, k * iv.n);
  return anchor + k * iv.n * UNIT_MS[iv.unit];
}

// Timestamp when the checker becomes due, or null when it has no interval.
// Without a start date: last visit (or createdAt) + interval.
// With a start date: the first scheduled occurrence that is at or after the anchor and strictly after
// the last visit; never before the start date.
export function dueAt(site, lastVisit) {
  const iv = normalizeInterval(site);
  if (!iv) return null;
  const anchor = startDateMs(site);
  if (anchor !== null) {
    if (!Number.isFinite(lastVisit) || lastVisit < anchor) return anchor;
    if (iv.unit === 'months') {
      let k = Math.max(1, Math.floor(monthsBetween(anchor, lastVisit) / iv.n));
      while (occurrence(anchor, iv, k) <= lastVisit) k++;
      while (k > 1 && occurrence(anchor, iv, k - 1) > lastVisit) k--;
      return occurrence(anchor, iv, k);
    }
    const period = iv.n * UNIT_MS[iv.unit];
    return occurrence(anchor, iv, Math.floor((lastVisit - anchor) / period) + 1);
  }
  const base = lastVisit ?? site.createdAt;
  if (!Number.isFinite(base)) return null;
  return occurrence(base, iv, 1);
}

function monthsBetween(a, b) {
  const x = new Date(a), y = new Date(b);
  return (y.getFullYear() - x.getFullYear()) * 12 + (y.getMonth() - x.getMonth());
}

// Approximate length in ms (months = 30 days), for labels only.
export function intervalMs(site) {
  const iv = normalizeInterval(site);
  if (!iv) return null;
  if (iv.unit === 'months') return iv.n * 30 * DAY_MS;
  return iv.n * UNIT_MS[iv.unit];
}

const UNIT_SHORT = { hours: 'h', days: 'd', weeks: 'w', months: 'mo' };
const trimNum = (n) => String(Math.round(n * 100) / 100);

export function intervalLabel(site) {
  const iv = normalizeInterval(site);
  if (!iv) return 'no interval';
  if (iv.unit === 'days' && iv.n === 1) return 'every day';
  if (iv.unit === 'days' && iv.n === 7) return 'every week';
  if (iv.unit === 'weeks' && iv.n === 1) return 'every week';
  const unit = iv.n === 1 ? iv.unit.replace(/s$/, '') : iv.unit;
  return 'every ' + trimNum(iv.n) + ' ' + unit;
}

export function intervalShort(site) {
  const iv = normalizeInterval(site);
  if (!iv) return '\u2014';
  if (iv.unit === 'days' && iv.n < 1) return trimNum(iv.n * 24) + 'h';
  return trimNum(iv.n) + UNIT_SHORT[iv.unit];
}

export function checkerKind(site) {
  if (site?.kind === 'text' || site?.kind === 'deeplink' || site?.kind === 'url' || site?.kind === 'md') return site.kind;
  if (site?.text && !site?.url) return 'text';
  return 'url';
}

export function checkerTarget(site) {
  const kind = checkerKind(site);
  if (kind === 'text') return site.text || site.url || '';
  if (kind === 'md') return site.md || '';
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
  const logs = logsOf(site).filter((e) => e.id).map((e) => ({ ...e }));
  const latest = logs[logs.length - 1];
  if (latest && !site.doneRollback?.ignoredLogIds?.includes(latest.id) && latest.source === source && now - latest.at < 5000) {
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
  const rollback = site.doneRollback;
  const ignored = new Set(rollback?.ignoredLogIds || []);
  const logs = logsOf(site).filter((e) => !ignored.has(e.id));
  const fromLogs = logs.length ? Math.max(...logs.map((e) => e.at)) : null;
  const fromChrome = rollback && chromeMs <= rollback.chromeThrough ? null : chromeMs;
  return mergeLastVisit(rollback?.at, fromLogs, fromChrome);
}

// Override the effective completion without deleting history. Only future activity counts
// above this baseline; old Chrome visits must not undo the user's correction on refresh.
export function rollbackDoneTime(site, at, chromeMs = null, now = Date.now()) {
  const current = lastVisitOf(site, chromeMs);
  if (at !== null && (!Number.isFinite(at) || at <= 0 || at > now || (current !== null && at >= current))) {
    throw new Error('Choose a time before the current completion and not in the future.');
  }
  return { ...site, doneRollback: {
    at,
    ignoredLogIds: logsOf(site).map((e) => e.id),
    chromeThrough: Math.max(now, Number.isFinite(chromeMs) ? chromeMs : 0, site.doneRollback?.chromeThrough || 0),
  } };
}

export function clearDoneRollback(site) {
  const next = { ...site };
  delete next.doneRollback;
  return next;
}

export function logSourceLabel(source) {
  if (source === 'manual') return 'Marked visited';
  return 'Clicked';
}

// ms until due (negative = overdue), or null when the site has no interval.
export function dueIn(site, lastVisit, now = Date.now()) {
  const at = dueAt(site, lastVisit);
  return at === null ? null : at - now;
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
