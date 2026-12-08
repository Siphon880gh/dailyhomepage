import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGoogleUrl } from '../../assets/js/lib/search.js';

test('builds encoded Google URL', () => {
  assert.equal(buildGoogleUrl('  php sqlite & chrome  '), 'https://www.google.com/search?q=php%20sqlite%20%26%20chrome');
});
test('blank query returns null', () => {
  assert.equal(buildGoogleUrl('   '), null);
  assert.equal(buildGoogleUrl(undefined), null);
});
