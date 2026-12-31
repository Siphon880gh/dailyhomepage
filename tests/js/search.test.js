import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleUrl, normalizeSearchMode, readSearchMode, writeSearchMode,
  SEARCH_MODE_KEY, SEARCH_MODES, easeOutCubic, scrollDurationMs, queryNeedle, SEARCH_HIT_MS,
} from '../../assets/js/lib/search.js';

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

test('builds encoded Google URL', () => {
  assert.equal(buildGoogleUrl('  php sqlite & chrome  '), 'https://www.google.com/search?q=php%20sqlite%20%26%20chrome');
});
test('blank query returns null', () => {
  assert.equal(buildGoogleUrl('   '), null);
  assert.equal(buildGoogleUrl(undefined), null);
});
test('unknown search mode falls back to Google', () => {
  assert.equal(normalizeSearchMode('modules'), 'modules');
  assert.equal(normalizeSearchMode('google'), 'google');
  assert.equal(normalizeSearchMode('bing'), 'google');
  assert.equal(normalizeSearchMode(null), 'google');
});
test('search mode persists in storage', () => {
  const store = memoryStorage();
  assert.equal(readSearchMode(store), 'google');
  assert.equal(writeSearchMode('modules', store), 'modules');
  assert.equal(store.getItem(SEARCH_MODE_KEY), 'modules');
  assert.equal(readSearchMode(store), 'modules');
  writeSearchMode('google', store);
  assert.equal(readSearchMode(store), 'google');
});
test('placeholders switch with mode', () => {
  assert.equal(SEARCH_MODES.google.placeholder, 'Search Google');
  assert.equal(SEARCH_MODES.modules.placeholder, 'Find a module');
});
test('query needle trims and lowercases', () => {
  assert.equal(queryNeedle('  Weather '), 'weather');
});
test('ease-out starts at 0, ends at 1, and slows near the end', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);
  assert.ok(easeOutCubic(0.9) - easeOutCubic(0.8) < easeOutCubic(0.2) - easeOutCubic(0.1));
});
test('scroll duration grows with distance and stays bounded', () => {
  assert.equal(scrollDurationMs(0), 360);
  assert.ok(scrollDurationMs(800) > scrollDurationMs(100));
  assert.equal(scrollDurationMs(10000), 920);
});
test('search hit glow lasts the Doherty threshold', () => {
  assert.equal(SEARCH_HIT_MS, 400);
});
