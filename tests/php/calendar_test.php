<?php
require_once dirname(__DIR__, 2) . '/server/calendar.php';

function cal_fixture()
{
    return file_get_contents(__DIR__ . '/fixtures/calendar.ics');
}

function cal_titles($day)
{
    return array_map(function ($e) { return $e['title']; }, $day['events']);
}

test('ics unfolding and line parsing', function () {
    $events = ics_events(cal_fixture());
    eq(count($events), 10);
    $standup = null;
    foreach ($events as $props) {
        $e = ics_normalize_event($props);
        if ($e && $e['uid'] === 'tzid@google') { $standup = $e; }
    }
    eq($standup['summary'], 'Standup with a very long title that is folded across two lines');
    eq($standup['location'], 'Zoom');
});

test('calendar 3-day window: all-day first, local times, TZID and UTC converted', function () {
    $days = calendar_days(cal_fixture(), '2026-12-08');
    eq(count($days), 3);
    eq(array_map(function ($d) { return $d['date'] . ' ' . $d['label']; }, $days),
        array('2026-12-08 Today', '2026-12-09 Tomorrow', '2026-12-10 Day after tomorrow'));

    // Today (Tue): all-day first, then 7:00 daily, then 9:00 standup. Weekly TU/TH gym is Tuesday 14:00.
    eq(cal_titles($days[0]), array('All-day today', 'Morning pages (3 days)', 'Standup with a very long title that is folded across two lines', 'Gym'));
    eq($days[0]['events'][0]['allDay'], true);
    eq($days[0]['events'][2]['start'], '2026-12-08T09:00:00-08:00');
    eq($days[0]['events'][2]['end'], '2026-12-08T10:00:00-08:00');
    eq($days[0]['events'][2]['location'], 'Zoom');

    // Tomorrow (Wed): multi-day all-day, last daily (COUNT=3 from Dec 7), UTC 18:00Z = 10:00 PST.
    eq(cal_titles($days[1]), array('Conference (2 days)', 'Morning pages (3 days)', 'UTC meeting'));
    eq($days[1]['events'][2]['start'], '2026-12-09T10:00:00-08:00');

    // Day after (Thu): multi-day continues, monthly review (Dec 10), New York 9:00 EST = 6:00 PST; weekly Thu excluded by EXDATE.
    eq(cal_titles($days[2]), array('Conference (2 days)', 'East coast call', 'Monthly review'));
    eq($days[2]['events'][1]['start'], '2026-12-10T06:00:00-08:00');
});

test('cancelled events are skipped', function () {
    $days = calendar_days(cal_fixture(), '2026-12-08');
    ok(!in_array('Cancelled thing', cal_titles($days[0]), true));
});

test('weekly BYDAY with EXDATE', function () {
    // Week of Dec 14: Tuesday 15 and Thursday 17 have Gym (EXDATE only removes Dec 10).
    $days = calendar_days(cal_fixture(), '2026-12-15');
    eq(cal_titles($days[0]), array('Gym'));
    eq(cal_titles($days[1]), array());
    eq(cal_titles($days[2]), array('Gym'));
});

test('UNTIL and INTERVAL', function () {
    $ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:u1\nDTSTART;TZID=America/Los_Angeles:20261201T080000\n"
        . "RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20261207T080000\nSUMMARY:Every other day\nEND:VEVENT\nEND:VCALENDAR\n";
    // Occurrences Dec 1, 3, 5, 7 -> window Dec 6-8 has Dec 7 only.
    $days = calendar_days($ics, '2026-12-06');
    eq(cal_titles($days[0]), array());
    eq(cal_titles($days[1]), array('Every other day'));
    eq(cal_titles($days[2]), array());
});

test('yearly recurrence and multi-day timed event', function () {
    $ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:b\nDTSTART;VALUE=DATE:19901209\nRRULE:FREQ=YEARLY\nSUMMARY:Birthday\nEND:VEVENT\n"
        . "BEGIN:VEVENT\nUID:o\nDTSTART;TZID=America/Los_Angeles:20261208T220000\nDTEND;TZID=America/Los_Angeles:20261209T010000\nSUMMARY:Overnight\nEND:VEVENT\nEND:VCALENDAR\n";
    $days = calendar_days($ics, '2026-12-08');
    eq(cal_titles($days[0]), array('Overnight'));
    eq(cal_titles($days[1]), array('Birthday', 'Overnight'));
});

test('override (RECURRENCE-ID) replaces one occurrence', function () {
    $ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:r\nDTSTART;TZID=America/Los_Angeles:20261207T100000\nDTEND;TZID=America/Los_Angeles:20261207T110000\nRRULE:FREQ=DAILY\nSUMMARY:Daily sync\nEND:VEVENT\n"
        . "BEGIN:VEVENT\nUID:r\nRECURRENCE-ID;TZID=America/Los_Angeles:20261209T100000\nDTSTART;TZID=America/Los_Angeles:20261209T150000\nDTEND;TZID=America/Los_Angeles:20261209T160000\nSUMMARY:Daily sync (moved)\nEND:VEVENT\nEND:VCALENDAR\n";
    $days = calendar_days($ics, '2026-12-08');
    eq(cal_titles($days[1]), array('Daily sync (moved)'));
    eq($days[1]['events'][0]['start'], '2026-12-09T15:00:00-08:00');
});

test('calendar range: explicit start/end returns each day in the range, capped at 365 days', function () {
    $days = calendar_days(cal_fixture(), null, '2026-11-29', '2027-01-09');
    eq(count($days), 42);
    eq($days[0]['date'], '2026-11-29');
    eq($days[41]['date'], '2027-01-09');
    $long = calendar_days(cal_fixture(), null, '2026-11-29', '2028-06-01');
    eq(count($long), 365);
    eq($long[0]['date'], '2026-11-29');
    eq($long[364]['date'], '2027-11-28');
    $short = calendar_days(cal_fixture(), null, '2026-12-20', '2026-12-20');
    eq(count($short), 1);
});

test('calendar load window: Sunday two weeks ago through 56, 180, or 365 days, last day included', function () {
    $w = calendar_load_window(56, '2026-12-17');
    eq($w['start'], '2026-11-29');
    eq($w['end'], '2027-01-23');
    eq($w['spanDays'], 56);
    eq((new DateTimeImmutable($w['start']))->format('w'), '0');
    eq(calendar_load_window(12, '2026-12-17')['spanDays'], 56);
    eq(calendar_load_window(180, '2026-12-17')['spanDays'], 180);
    eq(calendar_load_window(180, '2026-12-17')['end'], '2027-05-27');
    eq(calendar_load_window(365, '2026-12-17')['spanDays'], 365);
    eq(calendar_load_window(365, '2026-12-17')['end'], '2027-11-28');
    $days = calendar_days(cal_fixture(), '2026-12-17', $w['start'], $w['end']);
    eq(count($days), 56);
    eq($days[0]['date'], $w['start']);
    eq($days[55]['date'], $w['end']);
    eq($days[18]['date'], '2026-12-17');
});

test('calendar range: weekly recurring event is expanded across the whole month grid', function () {
    $days = calendar_days(cal_fixture(), null, '2026-11-29', '2027-01-09');
    $gym = array();
    foreach ($days as $d) {
        if (in_array('Gym', cal_titles($d), true)) {
            $gym[] = $d['date'];
        }
    }
    // Weekly TU,TH from 2026-12-01, with EXDATE on 2026-12-10.
    eq($gym, array('2026-12-01', '2026-12-03', '2026-12-08', '2026-12-15', '2026-12-17', '2026-12-22', '2026-12-24', '2026-12-29', '2026-12-31', '2027-01-05', '2027-01-07'));
});

test('calendar range: default 3-day window unchanged, date parsing', function () {
    $days = calendar_days(cal_fixture(), '2026-12-08');
    eq(count($days), 3);
    eq($days[0]['label'], 'Today');
    ok(cal_parse_date('2026-12-08') !== null);
    ok(cal_parse_date('2026-02-30') === null);
    ok(cal_parse_date('12/08/2026') === null);
    ok(cal_parse_date(null) === null);
});
