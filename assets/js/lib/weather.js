// Weather helpers: saved locations and external hourly-forecast links.

export const DEFAULT_CITIES = ['San Francisco', 'Monterey Park, CA'];

// One city per line; trims, drops blanks and case-insensitive duplicates.
export function parseCities(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const c = raw.trim();
    if (!c || seen.has(c.toLowerCase())) continue;
    seen.add(c.toLowerCase());
    out.push(c);
  }
  return out;
}

// Saved list, or a first-run list built from the older single-city setting.
export function resolveCities(saved, legacyCity) {
  if (Array.isArray(saved) && saved.length) return saved;
  const first = String(legacyCity || '').trim() || DEFAULT_CITIES[0];
  return parseCities([first, ...DEFAULT_CITIES].join('\n'));
}

export function clampIndex(i, len) {
  const n = Number.isInteger(i) ? i : 0;
  return len ? Math.min(Math.max(n, 0), len - 1) : 0;
}

// Current hour (0-23) at the forecast location.
export function localHour(timeZone, now = Date.now()) {
  try {
    const s = new Intl.DateTimeFormat('en-US', { timeZone: timeZone || undefined, hour: 'numeric', hourCycle: 'h23' }).format(now);
    const n = parseInt(s, 10);
    return Number.isFinite(n) ? n : new Date(now).getHours();
  } catch (e) {
    return new Date(now).getHours();
  }
}

// Hours from now until that forecast day starts (today = 0).
export function aheadHours(dayIndex, hourNow) {
  return dayIndex <= 0 ? 0 : Math.max(0, dayIndex * 24 - hourNow);
}

// Hourly forecast page for that day: the NWS hourly graph (US, jumps to the day) or timeanddate's hourly page.
export function hourlyUrl(location, dayIndex, hourNow) {
  if (!location) return null;
  const { lat, lon, countryCode, id } = location;
  if (countryCode === 'US' && Number.isFinite(lat) && Number.isFinite(lon)) {
    const q = new URLSearchParams({
      lat: lat.toFixed(4), lon: lon.toFixed(4), unit: '0', lg: 'english', FcstType: 'graphical',
      AheadHour: String(aheadHours(dayIndex, hourNow)),
    });
    return 'https://forecast.weather.gov/MapClick.php?' + q.toString();
  }
  if (id) return `https://www.timeanddate.com/weather/@${encodeURIComponent(id)}/hourly`;
  return null;
}

// "0.12 in" / "3 mm"; null when there's no amount to show.
export function rainAmount(value, unit) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const v = unit === 'in' ? (value >= 1 ? value.toFixed(1) : value.toFixed(2)) : (value >= 10 ? Math.round(value) : value.toFixed(1));
  return v + ' ' + unit;
}

// Same label, but only when the amount is large enough to show (skips 0 and traces that round away).
export function rainShown(value, unit) {
  if (!(typeof value === 'number' && value > 0)) return null;
  const label = rainAmount(value, unit);
  return label && parseFloat(label) > 0 ? label : null;
}

// ---- Expanded view helpers (RDH-7) ----

// "YYYY-MM-DDTHH" for the current hour at the location (hourly times are local "YYYY-MM-DDTHH:MM").
export function localHourKey(timeZone, now = Date.now()) {
  const pad = (n) => String(n).padStart(2, '0');
  try {
    const p = {};
    for (const x of new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(now)) p[x.type] = x.value;
    return `${p.year}-${p.month}-${p.day}T${pad(Number(p.hour) % 24)}`;
  } catch (e) {
    const d = new Date(now);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}`;
  }
}

// The next `count` hourly entries starting with the current hour (drops hours that passed since caching).
export function upcomingHours(hourly, nowKey, count = 24) {
  const list = Array.isArray(hourly) ? hourly : [];
  const start = list.findIndex((x) => String(x.time).slice(0, 13) >= nowKey);
  return start < 0 ? [] : list.slice(start, start + count);
}

// Night when the middle of the hour falls before that day's sunrise or after its sunset.
export function isNightAt(time, days) {
  const t = String(time);
  const day = (days || []).find((d) => d.date === t.slice(0, 10));
  const hour = Number(t.slice(11, 13));
  if (!day || !day.sunrise || !day.sunset) return hour < 6 || hour >= 18;
  const mid = t.slice(11, 13) + ':30';
  return mid < day.sunrise || mid >= day.sunset;
}

// Vertical position (px) of a temperature on the hourly trend line: warmer is higher.
export function trendY(temp, min, max, top, bottom) {
  if (typeof temp !== 'number' || !(max > min)) return (top + bottom) / 2;
  return bottom - ((temp - min) / (max - min)) * (bottom - top);
}

// Left offset and width (percent of the week's min..max) of one day's low-high bar.
export function rangeBar(lo, hi, min, max) {
  if (!(max > min) || typeof lo !== 'number' || typeof hi !== 'number') return { left: 0, width: 100 };
  const pct = (v) => Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100));
  const left = pct(lo);
  return { left, width: Math.max(4, pct(hi) - left) };
}

// Color for a temperature on the range bar: cold blue through green and marigold to hot brick.
const TEMP_STOPS = [[20, 250], [40, 215], [55, 165], [68, 120], [80, 75], [95, 35]]; // [°F, oklch hue]
export function tempColor(temp, unit = 'f') {
  const f = unit === 'c' ? temp * 9 / 5 + 32 : temp;
  let hue = TEMP_STOPS[0][1];
  if (f >= TEMP_STOPS[TEMP_STOPS.length - 1][0]) hue = TEMP_STOPS[TEMP_STOPS.length - 1][1];
  else {
    for (let i = 1; i < TEMP_STOPS.length; i++) {
      const [f0, h0] = TEMP_STOPS[i - 1], [f1, h1] = TEMP_STOPS[i];
      if (f <= f1) { hue = f <= f0 ? h0 : h0 + ((f - f0) / (f1 - f0)) * (h1 - h0); break; }
    }
  }
  return `oklch(72% 0.13 ${Math.round(hue)})`;
}
