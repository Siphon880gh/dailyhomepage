// How far Refresh loads. 56 days is the default; 180 and 365 extend it.
// The window starts on the Sunday two weeks before the Sunday of `today`,
// and the last day is included. Dates outside it are shown gray and cannot be opened.

export const SPAN_DAYS = [56, 180, 365];
export const CAL_TZ = 'America/Los_Angeles';

export function normalizeSpan(n) {
  const v = Number(n);
  return SPAN_DAYS.includes(v) ? v : 56;
}

export function ymdAdd(date, days) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function sundayOf(date) {
  return ymdAdd(date, -new Date(date + 'T12:00:00Z').getUTCDay());
}

export function todayInTz(timeZone, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const o = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${o.year}-${o.month}-${o.day}`;
}

export function loadWindow(today, span) {
  const spanDays = normalizeSpan(span);
  const start = ymdAdd(sundayOf(today), -14);
  return { start, end: ymdAdd(start, spanDays - 1), spanDays };
}

// Prefer the window the server actually loaded. Otherwise compute it in the app timezone.
export function resolvedWindow(response, span, now = new Date()) {
  if (response && response.windowStart && response.windowEnd) {
    return {
      start: response.windowStart,
      end: response.windowEnd,
      spanDays: normalizeSpan(response.spanDays != null ? response.spanDays : span),
    };
  }
  const tz = response && response.timezone ? response.timezone : CAL_TZ;
  return loadWindow(todayInTz(tz, now), span);
}

export function dateOutside(date, win) {
  return !!(win && win.start && win.end && (date < win.start || date > win.end));
}

// The previous page is locked once this page already touches the first loaded day.
export function prevPageBlocked(pageStart, win) {
  return !!(win && win.start && ymdAdd(pageStart, -1) < win.start);
}

// The next page is locked when its first day is past the last loaded day.
export function nextPageBlocked(nextPageStart, win) {
  return !!(win && win.end && nextPageStart > win.end);
}
