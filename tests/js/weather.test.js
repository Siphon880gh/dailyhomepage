import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCities, resolveCities, clampIndex, aheadHours, hourlyUrl, rainAmount, localHour } from '../../assets/js/lib/weather.js';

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

test('localHour reads the hour in a time zone', () => {
  const t = Date.UTC(2026, 11, 8, 20, 30); // 20:30 UTC = 12:30 in Los Angeles (PST)
  assert.equal(localHour('America/Los_Angeles', t), 12);
  assert.equal(localHour('UTC', t), 20);
});
