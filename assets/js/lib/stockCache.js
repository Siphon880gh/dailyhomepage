// Stocks session cache + staleness rule.
// US market hours: Mon–Fri 9:30–16:00 America/New_York (holidays ignored for MVP).
//  - Market open:   cached quotes are stale after 5 minutes.
//  - Market closed: quotes fetched at/after the last close stay fresh until the
//                   next open; quotes fetched before the last close are stale.
export const MARKET_TZ = 'America/New_York';
export const OPEN_MIN = 9 * 60 + 30;
export const CLOSE_MIN = 16 * 60;
export const MARKET_TTL_MS = 5 * 60 * 1000;

const nyFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: MARKET_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

// Wall-clock parts of a timestamp in New York time.
export function nyParts(ms) {
  const p = {};
  for (const { type, value } of nyFormat.formatToParts(new Date(ms))) p[type] = value;
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, ss: +p.second };
}

function tzOffsetMs(ms) {
  const p = nyParts(ms);
  return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - Math.floor(ms / 1000) * 1000;
}

// Timestamp for a New York wall-clock date + minutes-of-day.
export function nyTime(y, m, d, minutes) {
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let ts = guess - tzOffsetMs(guess);
  const off = tzOffsetMs(ts);
  if (off !== guess - ts) ts = guess - off; // DST transition
  return ts;
}

function addDaysUtc(y, m, d, n) {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), dow: t.getUTCDay() };
}

const isWeekday = (dow) => dow >= 1 && dow <= 5;

export function isMarketOpen(now) {
  const p = nyParts(now);
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  const mins = p.hh * 60 + p.mm + p.ss / 60;
  return isWeekday(dow) && mins >= OPEN_MIN && mins < CLOSE_MIN;
}

// Most recent close (16:00 ET on a weekday) at or before now.
export function lastClose(now) {
  const p = nyParts(now);
  for (let i = 0; i < 8; i++) {
    const day = addDaysUtc(p.y, p.m, p.d, -i);
    if (!isWeekday(day.dow)) continue;
    const close = nyTime(day.y, day.m, day.d, CLOSE_MIN);
    if (close <= now) return close;
  }
  return null;
}

export function isStocksCacheStale(fetchedAt, now = Date.now()) {
  if (!Number.isFinite(fetchedAt)) return true;
  if (isMarketOpen(now)) return now - fetchedAt > MARKET_TTL_MS;
  return fetchedAt < lastClose(now);
}

export const cacheKey = (symbols) => 'dh.stocks.' + symbols.map((s) => s.toUpperCase()).join(',');

export function readStocksCache(storage, symbols) {
  try {
    const raw = storage.getItem(cacheKey(symbols));
    const v = raw ? JSON.parse(raw) : null;
    return v && v.payload && Number.isFinite(v.fetchedAt) ? v : null;
  } catch (e) {
    return null;
  }
}

export function writeStocksCache(storage, symbols, payload, fetchedAt) {
  try {
    storage.setItem(cacheKey(symbols), JSON.stringify({ fetchedAt, payload }));
  } catch (e) { /* storage full/unavailable: skip cache */ }
}
