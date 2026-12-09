<?php
require_once dirname(__DIR__, 2) . '/server/http.php';
require_once dirname(__DIR__, 2) . '/server/calendar.php';
require_once dirname(__DIR__, 2) . '/server/calendar_multi.php';

test('calendar list: request normalization, old single url ignored, cap at 10', function () {
    eq(calendar_request_list(null), null);
    eq(calendar_request_list(array('url' => 'https://calendar.google.com/x')), null);
    $list = calendar_request_list(array('calendars' => array(
        array('id' => 'a', 'url' => ' https://calendar.google.com/calendar/ical/a/basic.ics '),
        'https://example.com/b.ics',
    )));
    eq($list, array(
        array('id' => 'a', 'url' => 'https://calendar.google.com/calendar/ical/a/basic.ics'),
        array('id' => '1', 'url' => 'https://example.com/b.ics'),
    ));
    eq(calendar_request_list(array('calendars' => array())), array());
    $many = array_fill(0, 11, array('id' => 'x', 'url' => 'https://example.com/x.ics'));
    eq(calendar_request_list(array('calendars' => $many)), array('error' => 'too_many'));
    eq(count(calendar_request_list(array('calendars' => array_slice($many, 0, 10)))), 10);
});

test('calendar list: merges days from several calendars and tags events with calendarId', function () {
    $ics = file_get_contents(__DIR__ . '/fixtures/calendar.ics');
    $days = calendar_days($ics, '2026-12-08');
    $merged = calendar_merge_days(array(
        array('id' => 'work', 'ok' => true, 'days' => $days),
        array('id' => 'home', 'ok' => true, 'days' => $days),
        array('id' => 'broken', 'ok' => false, 'error' => 'network error'),
    ));
    eq(count($merged), 3);
    $ids = array();
    foreach ($merged[0]['events'] as $ev) {
        $ids[$ev['calendarId']] = true;
    }
    eq(array_keys($ids), array('work', 'home'));
    eq(count($merged[0]['events']), 2 * count($days[0]['events']));
    // all-day events still come first
    $seenTimed = false;
    foreach ($merged[0]['events'] as $ev) {
        if (!$ev['allDay']) {
            $seenTimed = true;
        } elseif ($seenTimed) {
            ok(false, 'all-day event after a timed event');
        }
    }
});

test('calendar list: invalid URLs are isolated per calendar', function () {
    $res = calendar_load_many(array(
        array('id' => 'bad', 'url' => 'http://localhost/private.ics'),
        array('id' => 'bad2', 'url' => 'not a url'),
    ), '2026-12-08', null, null);
    eq(count($res), 2);
    eq($res[0]['ok'], false);
    eq($res[0]['error'], 'invalid_url');
    eq($res[1]['id'], 'bad2');
    eq(calendar_status_list($res), array(
        array('id' => 'bad', 'ok' => false, 'error' => 'invalid_url'),
        array('id' => 'bad2', 'ok' => false, 'error' => 'invalid_url'),
    ));
});
