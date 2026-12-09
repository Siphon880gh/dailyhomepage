<?php
require_once dirname(__DIR__, 2) . '/server/calendar.php';

test('calendar URL validation', function () {
    ok(calendar_url_allowed('https://calendar.google.com/calendar/ical/me%40example.com/private-abc/basic.ics'));
    ok(calendar_url_allowed('https://example.com/feeds/team.ics'));
    ok(calendar_url_allowed('https://example.com/feeds/team.ICS?x=1'));
    ok(!calendar_url_allowed('http://calendar.google.com/calendar/ical/x/basic.ics'), 'http rejected');
    ok(!calendar_url_allowed('https://evil.example.com/secret'), 'non-ics other host rejected');
    ok(!calendar_url_allowed('https://localhost/a.ics'), 'localhost rejected');
    ok(!calendar_url_allowed('https://127.0.0.1/a.ics'), 'loopback rejected');
    ok(!calendar_url_allowed('https://192.168.1.5/a.ics'), 'private ip rejected');
    ok(!calendar_url_allowed('file:///etc/passwd'), 'file rejected');
    ok(!calendar_url_allowed('https://user:pw@example.com/a.ics'), 'credentials rejected');
    ok(!calendar_url_allowed(''), 'empty rejected');
});

test('calendar URL choice: app URL, then .env, else none', function () {
    eq(calendar_pick_url('https://calendar.google.com/a/basic.ics', 'https://calendar.google.com/b/basic.ics'),
        array('url' => 'https://calendar.google.com/a/basic.ics', 'source' => 'app'));
    eq(calendar_pick_url('', 'https://calendar.google.com/b/basic.ics'),
        array('url' => 'https://calendar.google.com/b/basic.ics', 'source' => 'env'));
    eq(calendar_pick_url('', ''), array('url' => '', 'source' => ''));
    eq(calendar_pick_url('https://evil.example.com/', ''), array('error' => 'invalid_url'));
});
