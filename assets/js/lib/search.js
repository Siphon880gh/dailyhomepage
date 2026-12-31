// Decision 2: the search box opens Google results (no embed).
// Search mode (Google vs this page) is a UI preference, saved like the theme.

export const SEARCH_MODE_KEY = 'dh.searchMode';

export const SEARCH_MODES = {
  google: {
    id: 'google',
    placeholder: 'Search Google',
    ariaLabel: 'Search Google',
    submitLabel: 'Google',
    enterkeyhint: 'search',
  },
  modules: {
    id: 'modules',
    placeholder: 'Find a module',
    ariaLabel: 'Find a module on this page',
    submitLabel: 'Find',
    enterkeyhint: 'go',
  },
};

export function buildGoogleUrl(query) {
  const q = String(query ?? '').trim();
  if (!q) return null;
  return 'https://www.google.com/search?q=' + encodeURIComponent(q);
}

export function normalizeSearchMode(value) {
  return value === 'modules' ? 'modules' : 'google';
}

function storageOf(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage; } catch { return null; }
}

export function readSearchMode(storage) {
  try {
    const s = storageOf(storage);
    return normalizeSearchMode(s && s.getItem(SEARCH_MODE_KEY));
  } catch {
    return 'google';
  }
}

export function writeSearchMode(mode, storage) {
  const next = normalizeSearchMode(mode);
  try {
    const s = storageOf(storage);
    if (s) s.setItem(SEARCH_MODE_KEY, next);
  } catch { /* storage blocked: applies for this visit only */ }
  return next;
}

export function queryNeedle(query) {
  return String(query ?? '').trim().toLowerCase();
}

// Quint-style ease-out: fast start, slow arrival.
export function easeOutCubic(t) {
  const x = Math.min(1, Math.max(0, Number(t) || 0));
  return 1 - (1 - x) ** 3;
}

export function scrollDurationMs(distancePx) {
  const d = Math.abs(Number(distancePx) || 0);
  return Math.round(Math.min(920, Math.max(360, 300 + d * 0.38)));
}

// Doherty threshold: the landing glow stays only long enough to register.
export const SEARCH_HIT_MS = 400;
