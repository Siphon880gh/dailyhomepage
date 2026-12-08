import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, addDays, parseDateKey, greeting, uid, escapeHtml } from '../../assets/js/lib/util.js';

test('dateKey formats local date', () => {
  assert.equal(dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
test('addDays crosses month and year', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});
test('parseDateKey round-trips', () => {
  assert.equal(dateKey(parseDateKey('2026-07-04')), '2026-07-04');
});
test('greeting by hour', () => {
  assert.equal(greeting(8), 'Good morning');
  assert.equal(greeting(13), 'Good afternoon');
  assert.equal(greeting(20), 'Good evening');
  assert.equal(greeting(2), 'Good night');
});
test('uid is unique-ish', () => {
  const s = new Set(Array.from({ length: 200 }, uid));
  assert.equal(s.size, 200);
});
test('escapeHtml', () => {
  assert.equal(escapeHtml('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
});
