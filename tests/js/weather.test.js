import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCities, resolveCities, clampIndex, aheadHours, hourlyUrl, rainAmount, rainShown, localHour,
  localHourKey, upcomingHours, isNightAt, trendY, rangeBar, tempColor,
} from '../../assets/js/lib/weather.js';

test('parseCities trims, drops blanks and duplicates', () => {
  assert.deepEqual(parseCities(' San Francisco \n\nmonterey park, ca\nSan francisco\nMonterey Park, CA'), ['San Francisco', 'monterey park, ca']);
});

test('resolveCities keeps saved list, else seeds from legacy city plus defaults', () => {
  assert.deepEqual(resolveCities(['Oakland'], 'X'), ['Oakland']);
  assert.deepEqual(resolveCities(null, 'Pasadena'), ['Pasadena', 'San Francisco', 'Monterey Park, CA']);
  assert.deepEqual(resolveCities([], 'San Francisco'), ['San Francisco', 'Monterey Park, CA']);
  assert.deepEqual(resolveCities(undefined, ''), ['San Francisco', 'Monterey Park, CA']);
});

test('clampIndex', () => {
  assert.equal(clampIndex(5, 2), 1);
  assert.equal(clampIndex(-1, 2), 0);
  assert.equal(clampIndex('x', 2), 0);
});

test('aheadHours: today starts now, later days at local midnight', () => {
  assert.equal(aheadHours(0, 15), 0);
  assert.equal(aheadHours(1, 15), 9);
  assert.equal(aheadHours(2, 0), 48);
});

test('hourlyUrl: NWS for US with AheadHour, timeanddate elsewhere', () => {
  const us = hourlyUrl({ lat: 34.06251, lon: -118.12285, countryCode: 'US', id: 5374406 }, 1, 20);
  assert.match(us, /^https:\/\/forecast\.weather\.gov\/MapClick\.php\?/);
  assert.match(us, /lat=34\.0625&lon=-118\.122\d/);
  assert.match(us, /AheadHour=4/);
  assert.equal(hourlyUrl({ lat: 51.5, lon: -0.1, countryCode: 'GB', id: 2643743 }, 0, 9), 'https://www.timeanddate.com/weather/@2643743/hourly');
  assert.equal(hourlyUrl({ countryCode: 'GB' }, 0, 9), null);
});

test('rainAmount formats per unit', () => {
  assert.equal(rainAmount(0.123, 'in'), '0.12 in');
  assert.equal(rainAmount(1.26, 'in'), '1.3 in');
  assert.equal(rainAmount(3.44, 'mm'), '3.4 mm');
  assert.equal(rainAmount(12.6, 'mm'), '13 mm');
  assert.equal(rainAmount(null, 'mm'), null);
});

test('rainShown hides zero and traces that round away', () => {
  assert.equal(rainShown(0.04, 'in'), '0.04 in');
  assert.equal(rainShown(0.854, 'in'), '0.85 in');
  assert.equal(rainShown(0, 'in'), null);
  assert.equal(rainShown(0.001, 'in'), null);
  assert.equal(rainShown(0.4, 'mm'), '0.4 mm');
  assert.equal(rainShown(0.04, 'mm'), null);
  assert.equal(rainShown(null, 'mm'), null);
});

test('localHour reads the hour in a time zone', () => {
  const t = Date.UTC(2026, 11, 8, 20, 30); // 20:30 UTC = 12:30 in Los Angeles (PST)
  assert.equal(localHour('America/Los_Angeles', t), 12);
  assert.equal(localHour('UTC', t), 20);
});

test('localHourKey: current hour at the location', () => {
  const t = Date.UTC(2026, 11, 9, 7, 30); // 7:30 UTC = Dec 8, 11:30 PM in Los Angeles
  assert.equal(localHourKey('America/Los_Angeles', t), '2026-12-08T23');
  assert.equal(localHourKey('UTC', t), '2026-12-09T07');
});

test('upcomingHours starts at the current hour, crosses midnight, caps the count', () => {
  const hourly = ['2026-12-08T21:00', '2026-12-08T22:00', '2026-12-08T23:00', '2026-12-09T00:00', '2026-12-09T01:00'].map((time, i) => ({ time, temp: i }));
  assert.deepEqual(upcomingHours(hourly, '2026-12-08T22', 3).map((x) => x.time), ['2026-12-08T22:00', '2026-12-08T23:00', '2026-12-09T00:00']);
  assert.deepEqual(upcomingHours(hourly, '2026-12-10T00'), []);
  assert.deepEqual(upcomingHours(null, '2026-12-08T22'), []);
});

test('isNightAt uses that day\'s sunrise and sunset', () => {
  const days = [{ date: '2026-12-08', sunrise: '07:13', sunset: '16:50' }];
  assert.equal(isNightAt('2026-12-08T06:00', days), true);
  assert.equal(isNightAt('2026-12-08T07:00', days), false);
  assert.equal(isNightAt('2026-12-08T16:00', days), false);
  assert.equal(isNightAt('2026-12-08T17:00', days), true);
  assert.equal(isNightAt('2026-12-09T20:00', days), true, 'falls back to 6 AM-6 PM');
});

test('trendY maps warmer temperatures higher', () => {
  assert.equal(trendY(50, 40, 60, 10, 30), 20);
  assert.equal(trendY(60, 40, 60, 10, 30), 10);
  assert.equal(trendY(40, 40, 60, 10, 30), 30);
  assert.equal(trendY(50, 50, 50, 10, 30), 20);
});

test('rangeBar places a day within the week range', () => {
  assert.deepEqual(rangeBar(40, 60, 40, 80), { left: 0, width: 50 });
  assert.deepEqual(rangeBar(70, 80, 40, 80), { left: 75, width: 25 });
  assert.deepEqual(rangeBar(50, 50, 40, 80), { left: 25, width: 4 });
  assert.deepEqual(rangeBar(50, 60, 50, 50), { left: 0, width: 100 });
});

test('tempColor runs cold blue to hot red, in either unit', () => {
  assert.equal(tempColor(10), 'oklch(72% 0.13 250)');
  assert.equal(tempColor(100), 'oklch(72% 0.13 35)');
  assert.equal(tempColor(68), 'oklch(72% 0.13 120)');
  assert.equal(tempColor(20, 'c'), tempColor(68));
});
