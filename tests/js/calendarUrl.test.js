import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedCalendarUrl } from '../../assets/js/lib/calendarUrl.js';

test('allowed calendar URLs', () => {
  assert.equal(isAllowedCalendarUrl('https://calendar.google.com/calendar/ical/me%40example.com/private-abc/basic.ics'), true);
  assert.equal(isAllowedCalendarUrl('  https://example.com/feeds/team.ics '), true);
});
test('rejected calendar URLs', () => {
  for (const u of ['', 'nope', 'http://calendar.google.com/a.ics', 'https://evil.example.com/x', 'https://localhost/a.ics',
    'https://127.0.0.1/a.ics', 'https://192.168.1.5/a.ics', 'https://172.16.0.1/a.ics', 'file:///etc/passwd', 'https://user:pw@example.com/a.ics']) {
    assert.equal(isAllowedCalendarUrl(u), false, u);
  }
});
