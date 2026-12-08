import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMarketOpen, lastClose, isStocksCacheStale, nyTime, cacheKey, readStocksCache, writeStocksCache } from '../../assets/js/lib/stockCache.js';

const MIN = 60000;
// Dec 2026 is EST (UTC-5): 9:30 ET = 14:30Z, 16:00 ET = 21:00Z.
const et = (y, m, d, hh, mm = 0) => nyTime(y, m, d, hh * 60 + mm);
const MON = [2026, 12, 7], FRI = [2026, 12, 4], SAT = [2026, 12, 5], SUN = [2026, 12, 6];

test('nyTime handles EST and EDT', () => {
  assert.equal(et(2026, 12, 7, 9, 30), Date.UTC(2026, 11, 7, 14, 30));
  assert.equal(et(2026, 7, 6, 9, 30), Date.UTC(2026, 6, 6, 13, 30));
});

test('market open boundaries (Mon)', () => {
  assert.equal(isMarketOpen(et(...MON, 9, 29)), false);
  assert.equal(isMarketOpen(et(...MON, 9, 30)), true);
  assert.equal(isMarketOpen(et(...MON, 15, 59)), true);
  assert.equal(isMarketOpen(et(...MON, 16, 0)), false);
  assert.equal(isMarketOpen(et(...SAT, 12)), false);
  assert.equal(isMarketOpen(et(...SUN, 12)), false);
});

test('lastClose across weekends and before open', () => {
  assert.equal(lastClose(et(...MON, 8)), et(...FRI, 16));        // Monday pre-market -> Friday close
  assert.equal(lastClose(et(...SUN, 12)), et(...FRI, 16));
  assert.equal(lastClose(et(...MON, 16)), et(...MON, 16));       // exactly at close
  assert.equal(lastClose(et(...MON, 20)), et(...MON, 16));
});

test('during market hours: stale after 5 minutes (boundary = fresh)', () => {
  const now = et(...MON, 11);
  assert.equal(isStocksCacheStale(now - 4 * MIN, now), false);
  assert.equal(isStocksCacheStale(now - 5 * MIN, now), false);
  assert.equal(isStocksCacheStale(now - 5 * MIN - 1, now), true);
});

test('after close: fetched after close is fresh, before close is stale', () => {
  const now = et(...MON, 20);
  assert.equal(isStocksCacheStale(et(...MON, 16, 1), now), false);
  assert.equal(isStocksCacheStale(et(...MON, 16), now), false);
  assert.equal(isStocksCacheStale(et(...MON, 15, 59), now), true);
  assert.equal(isStocksCacheStale(et(...MON, 10), now), true);
});

test('weekend / Monday pre-market: Friday after-close fetch stays fresh', () => {
  assert.equal(isStocksCacheStale(et(...FRI, 17), et(...SAT, 12)), false);
  assert.equal(isStocksCacheStale(et(...FRI, 17), et(...MON, 9, 29)), false);
  assert.equal(isStocksCacheStale(et(...FRI, 15), et(...SUN, 12)), true);
  // At Monday open, market-hours TTL applies -> Friday data stale.
  assert.equal(isStocksCacheStale(et(...FRI, 17), et(...MON, 9, 30)), true);
});

test('session cache read/write keyed by symbol list', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(cacheKey(['aapl', 'MSFT']), 'dh.stocks.AAPL,MSFT');
  assert.equal(readStocksCache(storage, ['AAPL']), null);
  writeStocksCache(storage, ['aapl'], { ok: true, quotes: [] }, 123);
  assert.deepEqual(readStocksCache(storage, ['AAPL']), { fetchedAt: 123, payload: { ok: true, quotes: [] } });
  assert.equal(readStocksCache(storage, ['MSFT']), null);
  store.set('dh.stocks.BAD', '{nope');
  assert.equal(readStocksCache(storage, ['BAD']), null);
});
