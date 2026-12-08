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
