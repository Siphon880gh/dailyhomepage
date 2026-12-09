// Multiple calendars stored in settings as calendar.calendars = [{ id, name, url, color, enabled }].
// Migrates the old single calendar.icsUrl into the first entry.

export const CALENDARS_KEY = 'calendar.calendars';
export const OLD_URL_KEY = 'calendar.icsUrl';
export const MAX_CALENDARS = 10;

export const PALETTE = [
  { id: 'pine', value: '#2f7d6d' },
  { id: 'blue', value: '#3b6fd8' },
  { id: 'purple', value: '#8a5cc7' },
  { id: 'red', value: '#c8503f' },
  { id: 'orange', value: '#d9822b' },
  { id: 'marigold', value: '#c9a227' },
  { id: 'teal', value: '#2a9db5' },
  { id: 'pink', value: '#c75b8f' },
];

export const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Next palette color not used yet (wraps around).
export function nextColor(calendars) {
  const used = new Set(calendars.map((c) => c.color));
  const free = PALETTE.find((p) => !used.has(p.value));
  return (free || PALETTE[calendars.length % PALETTE.length]).value;
}

export function normalizeCalendars(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c) => c && typeof c.url === 'string' && c.url)
    .slice(0, MAX_CALENDARS)
    .map((c, i) => ({
      id: typeof c.id === 'string' && c.id ? c.id : 'c' + i,
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Calendar ' + (i + 1),
      url: c.url,
      color: typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : PALETTE[i % PALETTE.length].value,
      enabled: c.enabled !== false,
    }));
}

// Load the list; if only the old single URL exists, migrate it and delete the old key.
export async function loadCalendars(db) {
  const list = await db.getSetting(CALENDARS_KEY, null);
  if (Array.isArray(list)) return normalizeCalendars(list);
  const old = (await db.getSetting(OLD_URL_KEY, '')) || '';
  if (typeof old === 'string' && old.trim()) {
    const migrated = [{ id: newId(), name: 'My calendar', url: old.trim(), color: PALETTE[0].value, enabled: true }];
    await db.setSetting(CALENDARS_KEY, migrated);
    await db.delete('settings', OLD_URL_KEY);
    return migrated;
  }
  return [];
}

export const saveCalendars = (db, list) => db.setSetting(CALENDARS_KEY, normalizeCalendars(list));

// Shortened form for display: host + masked secret, e.g. "calendar.google.com/…/a1b2…/basic.ics".
export function maskUrl(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';
    const secret = parts.find((p) => p.length > 20);
    const hint = secret ? secret.slice(0, 4) + '…' : '';
    return u.hostname + '/…' + (hint ? '/' + hint : '') + (last && last !== secret ? '/' + last : '');
  } catch (e) {
    return '…';
  }
}
