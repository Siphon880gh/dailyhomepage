<?php
// Google Calendar "Secret address in iCal format" parser. Plain PHP 7.4, no dependencies.
// Produces the events that fall on each day of a window, in the app's local timezone.

define('DH_APP_TIMEZONE', 'America/Los_Angeles');

function cal_app_tz()
{
    return new DateTimeZone(DH_APP_TIMEZONE);
}

// RFC 5545 line unfolding: a line starting with a space or tab continues the previous line.
function ics_unfold($text)
{
    $text = str_replace(array("\r\n", "\r"), "\n", (string) $text);
    return preg_replace("/\n[ \t]/", '', $text);
}

function ics_unescape($value)
{
    return str_replace(array('\\n', '\\N', '\\,', '\\;', '\\\\'), array("\n", "\n", ',', ';', '\\'), $value);
}

// "DTSTART;TZID=America/New_York:20261208T090000" -> array(name, params, value)
function ics_parse_line($line)
{
    $inQuote = false;
    $len = strlen($line);
    $colon = -1;
    for ($i = 0; $i < $len; $i++) {
        $c = $line[$i];
        if ($c === '"') {
            $inQuote = !$inQuote;
        } elseif ($c === ':' && !$inQuote) {
            $colon = $i;
            break;
        }
    }
    if ($colon < 0) {
        return null;
    }
    $head = substr($line, 0, $colon);
    $value = substr($line, $colon + 1);
    $parts = explode(';', $head);
    $name = strtoupper(array_shift($parts));
    $params = array();
    foreach ($parts as $p) {
        $eq = strpos($p, '=');
        if ($eq !== false) {
            $params[strtoupper(substr($p, 0, $eq))] = trim(substr($p, $eq + 1), '"');
        }
    }
    return array('name' => $name, 'params' => $params, 'value' => $value);
}

// All VEVENT blocks as lists of parsed properties (nested VALARM lines are skipped).
function ics_events($text)
{
    $events = array();
    $current = null;
    $depth = 0;
    foreach (explode("\n", ics_unfold($text)) as $line) {
        $line = rtrim($line);
        if ($line === '') {
            continue;
        }
        $prop = ics_parse_line($line);
        if ($prop === null) {
            continue;
        }
        if ($prop['name'] === 'BEGIN') {
            if ($current === null && strtoupper($prop['value']) === 'VEVENT') {
                $current = array();
                $depth = 0;
            } elseif ($current !== null) {
                $depth++;
            }
            continue;
        }
        if ($prop['name'] === 'END') {
            if ($current !== null && $depth > 0) {
                $depth--;
            } elseif ($current !== null && strtoupper($prop['value']) === 'VEVENT') {
                $events[] = $current;
                $current = null;
            }
            continue;
        }
        if ($current !== null && $depth === 0) {
            $current[] = $prop;
        }
    }
    return $events;
}

function ics_tz($tzid)
{
    try {
        return new DateTimeZone($tzid);
    } catch (Exception $e) {
        return null;
    }
}

// Parses a DATE or DATE-TIME value. Returns array(dt: DateTimeImmutable, allDay: bool).
// Date-only and floating times are interpreted in the app timezone.
function ics_datetime($value, $params)
{
    $value = trim($value);
    $allDay = (isset($params['VALUE']) && strtoupper($params['VALUE']) === 'DATE') || preg_match('/^\d{8}$/', $value);
    if ($allDay) {
        $dt = DateTimeImmutable::createFromFormat('!Ymd', substr($value, 0, 8), cal_app_tz());
        return $dt ? array('dt' => $dt, 'allDay' => true) : null;
    }
    if (substr($value, -1) === 'Z') {
        $dt = DateTimeImmutable::createFromFormat('!Ymd\THis\Z', $value, new DateTimeZone('UTC'));
    } else {
        $tz = isset($params['TZID']) ? ics_tz($params['TZID']) : null;
        $dt = DateTimeImmutable::createFromFormat('!Ymd\THis', $value, $tz ? $tz : cal_app_tz());
    }
    return $dt ? array('dt' => $dt, 'allDay' => false) : null;
}

function ics_duration_seconds($value)
{
    try {
        $d = new DateInterval(trim($value));
    } catch (Exception $e) {
        return 0;
    }
    return $d->d * 86400 + $d->h * 3600 + $d->i * 60 + $d->s + $d->m * 30 * 86400 + $d->y * 365 * 86400;
}

function ics_rrule($value)
{
    $rule = array();
    foreach (explode(';', $value) as $part) {
        $eq = strpos($part, '=');
        if ($eq !== false) {
            $rule[strtoupper(substr($part, 0, $eq))] = strtoupper(substr($part, $eq + 1));
        }
    }
    return $rule;
}

// Normalizes one VEVENT.
function ics_normalize_event($props)
{
    $e = array(
        'uid' => '', 'summary' => '(No title)', 'location' => '', 'status' => '',
        'start' => null, 'end' => null, 'allDay' => false, 'rrule' => null,
        'exdates' => array(), 'recurrenceId' => null,
    );
    $duration = null;
    foreach ($props as $p) {
        switch ($p['name']) {
            case 'UID': $e['uid'] = $p['value']; break;
            case 'SUMMARY': $e['summary'] = ics_unescape($p['value']); break;
            case 'LOCATION': $e['location'] = ics_unescape($p['value']); break;
            case 'STATUS': $e['status'] = strtoupper(trim($p['value'])); break;
            case 'DTSTART':
                $d = ics_datetime($p['value'], $p['params']);
                if ($d) { $e['start'] = $d['dt']; $e['allDay'] = $d['allDay']; }
                break;
            case 'DTEND':
                $d = ics_datetime($p['value'], $p['params']);
                if ($d) { $e['end'] = $d['dt']; }
                break;
            case 'DURATION': $duration = ics_duration_seconds($p['value']); break;
            case 'RRULE': $e['rrule'] = ics_rrule($p['value']); break;
            case 'EXDATE':
                foreach (explode(',', $p['value']) as $x) {
                    $d = ics_datetime($x, $p['params']);
                    if ($d) { $e['exdates'][] = $d['dt']; }
                }
                break;
            case 'RECURRENCE-ID':
                $d = ics_datetime($p['value'], $p['params']);
                if ($d) { $e['recurrenceId'] = $d['dt']; }
                break;
        }
    }
    if ($e['start'] === null) {
        return null;
    }
    if ($e['end'] === null) {
        if ($duration) {
            $e['end'] = $e['start']->modify('+' . $duration . ' seconds');
        } elseif ($e['allDay']) {
            $e['end'] = $e['start']->modify('+1 day');
        } else {
            $e['end'] = $e['start'];
        }
    }
    return $e;
}

// Key identifying one occurrence: the date for all-day events, else the UTC instant.
function cal_occurrence_key($dt, $allDay)
{
    return $allDay ? $dt->format('Ymd') : $dt->setTimezone(new DateTimeZone('UTC'))->format('Ymd\THis\Z');
}

function cal_weekday_num($code)
{
    $map = array('MO' => 1, 'TU' => 2, 'WE' => 3, 'TH' => 4, 'FR' => 5, 'SA' => 6, 'SU' => 7);
    $code = preg_replace('/^[-+]?\d+/', '', $code);
    return isset($map[$code]) ? $map[$code] : null;
}

// Adds N months/years keeping the day-of-month; null if that day doesn't exist (e.g. Feb 31).
function cal_add_months($dt, $months)
{
    $day = (int) $dt->format('j');
    $first = $dt->modify('first day of this month')->modify(($months >= 0 ? '+' : '') . $months . ' months');
    if ($day > (int) $first->format('t')) {
        return null;
    }
    return $first->setDate((int) $first->format('Y'), (int) $first->format('n'), $day);
}

// Occurrence start times for an event, in order, covering starts before $untilTs.
// Applies INTERVAL, COUNT, UNTIL, BYDAY (weekly). Stops at a safety limit.
function cal_occurrences($e, $untilTs)
{
    $start = $e['start'];
    $rule = $e['rrule'];
    if (!$rule || empty($rule['FREQ'])) {
        return array($start);
    }
    $freq = $rule['FREQ'];
    $interval = isset($rule['INTERVAL']) ? max(1, (int) $rule['INTERVAL']) : 1;
    $count = isset($rule['COUNT']) ? (int) $rule['COUNT'] : null;
    $until = null;
    if (isset($rule['UNTIL'])) {
        $u = ics_datetime($rule['UNTIL'], array());
        if ($u) {
            $until = $u['allDay'] ? $u['dt']->modify('+1 day')->getTimestamp() - 1 : $u['dt']->getTimestamp();
        }
    }
    $byday = array();
    if ($freq === 'WEEKLY' && !empty($rule['BYDAY'])) {
        foreach (explode(',', $rule['BYDAY']) as $d) {
            $n = cal_weekday_num($d);
            if ($n !== null && !in_array($n, $byday, true)) {
                $byday[] = $n;
            }
        }
        sort($byday);
    }
    $wkst = isset($rule['WKST']) && cal_weekday_num($rule['WKST']) ? cal_weekday_num($rule['WKST']) : 1;

    $out = array();
    $limit = 5000;
    $accept = function ($dt) use (&$out, $count, $until, $start) {
        if ($dt->getTimestamp() < $start->getTimestamp()) {
            return true; // before DTSTART: not an occurrence
        }
        if ($until !== null && $dt->getTimestamp() > $until) {
            return false;
        }
        if ($count !== null && count($out) >= $count) {
            return false;
        }
        $out[] = $dt;
        return true;
    };

    if ($freq === 'WEEKLY' && $byday) {
        $dow = (int) $start->format('N');
        $weekStart = $start->modify('-' . (($dow - $wkst + 7) % 7) . ' days');
        for ($w = 0; $w < $limit; $w++) {
            $base = $weekStart->modify('+' . ($w * $interval) . ' weeks');
            if ($base->modify('-7 days')->getTimestamp() > $untilTs) {
                break;
            }
            foreach ($byday as $n) {
                $occ = $base->modify('+' . (($n - $wkst + 7) % 7) . ' days');
                if (!$accept($occ)) {
                    return $out;
                }
            }
        }
        return $out;
    }

    for ($i = 0; $i < $limit; $i++) {
        if ($freq === 'DAILY') {
            $occ = $start->modify('+' . ($i * $interval) . ' days');
        } elseif ($freq === 'WEEKLY') {
            $occ = $start->modify('+' . ($i * $interval) . ' weeks');
        } elseif ($freq === 'MONTHLY') {
            $occ = cal_add_months($start, $i * $interval);
        } elseif ($freq === 'YEARLY') {
            $occ = cal_add_months($start, $i * $interval * 12);
        } else {
            return array($start); // unsupported FREQ: single occurrence
        }
        if ($occ === null) {
            continue; // e.g. monthly on the 31st skips short months
        }
        if ($occ->getTimestamp() > $untilTs) {
            break;
        }
        if (!$accept($occ)) {
            break;
        }
    }
    return $out;
}

// Local-midnight boundaries for the 3-day window starting on $today (Y-m-d in app tz).
function cal_window_days($today = null)
{
    return cal_range_days($today, null, 3, $today);
}

// Longest range a request may ask for (a year, the furthest Refresh can load).
define('CAL_MAX_RANGE_DAYS', 365);

// How far Refresh may look. 56 days is the default; 180 and 365 extend it.
function calendar_span_days($spanDays)
{
    $n = (int) $spanDays;
    return in_array($n, array(56, 180, 365), true) ? $n : 56;
}

// Inclusive dates Refresh loads: Sunday two weeks before the Sunday of $today, through $spanDays (the last day is included).
function calendar_load_window($spanDays = 56, $today = null)
{
    $spanDays = calendar_span_days($spanDays);
    $tz = cal_app_tz();
    $start = $today
        ? new DateTimeImmutable($today . ' 00:00:00', $tz)
        : new DateTimeImmutable('today', $tz);
    $start = $start->modify('-' . (int) $start->format('w') . ' days');
    $start = $start->modify('-14 days');
    $end = $start->modify('+' . ($spanDays - 1) . ' days');
    return array(
        'start' => $start->format('Y-m-d'),
        'end' => $end->format('Y-m-d'),
        'spanDays' => $spanDays,
    );
}

// Parse a Y-m-d date in the app timezone, or null if invalid.
function cal_parse_date($s)
{
    if (!is_string($s) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $s)) {
        return null;
    }
    $d = DateTimeImmutable::createFromFormat('!Y-m-d', $s, cal_app_tz());
    return ($d && $d->format('Y-m-d') === $s) ? $d : null;
}

// Local-midnight boundaries for each day from $start through $end (inclusive, Y-m-d).
// Null $start = today; null $end = $start + $defaultCount - 1 days. Capped at CAL_MAX_RANGE_DAYS.
// Labels "Today", "Tomorrow", "Day after tomorrow" are relative to today.
function cal_range_days($start = null, $end = null, $defaultCount = 3, $labelToday = null)
{
    $tz = cal_app_tz();
    $today = new DateTimeImmutable(($labelToday ? $labelToday : 'today') . ($labelToday ? ' 00:00:00' : ''), $tz);
    $s = $start ? new DateTimeImmutable($start . ' 00:00:00', $tz) : $today;
    $e = $end ? new DateTimeImmutable($end . ' 00:00:00', $tz) : $s->modify('+' . ($defaultCount - 1) . ' days');
    if ($e < $s) {
        $e = $s;
    }
    $maxEnd = $s->modify('+' . (CAL_MAX_RANGE_DAYS - 1) . ' days');
    if ($e > $maxEnd) {
        $e = $maxEnd;
    }
    $labels = array('Today', 'Tomorrow', 'Day after tomorrow');
    $days = array();
    $d = $s;
    $guard = 0;
    while ($d <= $e && $guard++ < CAL_MAX_RANGE_DAYS) {
        $rel = (int) $today->diff($d)->format('%r%a');
        $days[] = array('date' => $d->format('Y-m-d'), 'label' => isset($labels[$rel]) ? $labels[$rel] : '', 'start' => $d, 'end' => $d->modify('+1 day'));
        $d = $d->modify('+1 day');
    }
    return $days;
}

// Main: ICS text -> array of days, each with sorted events.
// Default window: 3 days starting on $today. With $start/$end (Y-m-d, inclusive): that range, capped at a year.
function calendar_days($icsText, $today = null, $start = null, $end = null)
{
    $tz = cal_app_tz();
    $days = ($start !== null || $end !== null) ? cal_range_days($start !== null ? $start : $today, $end) : cal_window_days($today);
    $winStart = $days[0]['start']->getTimestamp();
    $winEnd = $days[count($days) - 1]['end']->getTimestamp();
    $winEnd = $days[count($days) - 1]['end']->getTimestamp();

    $events = array();
    foreach (ics_events($icsText) as $props) {
        $e = ics_normalize_event($props);
        if ($e !== null) {
            $events[] = $e;
        }
    }

    // Overrides of single occurrences (RECURRENCE-ID), keyed uid|original occurrence.
    $overrides = array();
    foreach ($events as $e) {
        if ($e['recurrenceId'] !== null) {
            $overrides[$e['uid'] . '|' . cal_occurrence_key($e['recurrenceId'], $e['allDay'])] = true;
        }
    }

    $instances = array();
    foreach ($events as $e) {
        if ($e['status'] === 'CANCELLED') {
            continue;
        }
        $ex = array();
        foreach ($e['exdates'] as $x) {
            $ex[cal_occurrence_key($x, $e['allDay'])] = true;
        }
        foreach (cal_occurrences($e, $winEnd) as $occStart) {
            $key = cal_occurrence_key($occStart, $e['allDay']);
            if (isset($ex[$key])) {
                continue;
            }
            if ($e['recurrenceId'] === null && $e['rrule'] && isset($overrides[$e['uid'] . '|' . $key])) {
                continue; // replaced by its override
            }
            $inst = array('event' => $e, 'allDay' => $e['allDay']);
            if ($e['allDay']) {
                // Compare calendar dates; DTEND (exclusive) may be missing -> one day.
                $spanDays = (int) round(($e['end']->getTimestamp() - $e['start']->getTimestamp()) / 86400);
                $s = $occStart->format('Y-m-d');
                $inst['startDate'] = $s;
                $inst['endDate'] = (new DateTimeImmutable($s . ' 00:00:00', cal_app_tz()))->modify('+' . max(1, $spanDays) . ' days')->format('Y-m-d');
            } else {
                $duration = $e['end']->getTimestamp() - $e['start']->getTimestamp();
                $inst['startTs'] = $occStart->getTimestamp();
                $inst['endTs'] = $inst['startTs'] + max(0, $duration);
            }
            $instances[] = $inst;
        }
    }

    $result = array();
    foreach ($days as $day) {
        $ds = $day['start']->getTimestamp();
        $de = $day['end']->getTimestamp();
        $list = array();
        foreach ($instances as $in) {
            $e = $in['event'];
            if ($in['allDay']) {
                if (!($in['startDate'] <= $day['date'] && $day['date'] < $in['endDate'])) {
                    continue;
                }
                $sort = 0;
            } else {
                $sTs = $in['startTs'];
                $eTs = $in['endTs'];
                $inDay = $eTs > $sTs ? ($eTs > $ds && $sTs < $de) : ($sTs >= $ds && $sTs < $de);
                if (!$inDay) {
                    continue;
                }
                $sort = $sTs;
            }
            $item = array('title' => $e['summary'], 'location' => $e['location'], 'allDay' => $in['allDay'], 'start' => null, 'end' => null, '_sort' => $sort);
            if (!$in['allDay']) {
                $item['start'] = (new DateTimeImmutable('@' . $in['startTs']))->setTimezone($tz)->format('c');
                $item['end'] = (new DateTimeImmutable('@' . max($in['endTs'], $in['startTs'])))->setTimezone($tz)->format('c');
            }
            $list[] = $item;
        }
        usort($list, function ($a, $b) {
            if ($a['allDay'] !== $b['allDay']) {
                return $a['allDay'] ? -1 : 1;
            }
            if ($a['_sort'] !== $b['_sort']) {
                return $a['_sort'] < $b['_sort'] ? -1 : 1;
            }
            return strcasecmp($a['title'], $b['title']);
        });
        foreach ($list as &$it) {
            unset($it['_sort']);
        }
        unset($it);
        $result[] = array(
            'date' => $day['date'],
            'label' => $day['label'],
            'weekday' => $day['start']->format('D'),
            'events' => $list,
        );
    }
    return $result;
}

// Accepts https URLs on calendar.google.com, or any https URL whose path ends in .ics
// on a public host. Everything else is rejected so the endpoint can't be used as a proxy.
function calendar_url_allowed($url)
{
    $url = trim((string) $url);
    if ($url === '' || strlen($url) > 2048) {
        return false;
    }
    $p = parse_url($url);
    if (!is_array($p) || empty($p['scheme']) || empty($p['host'])) {
        return false;
    }
    if (strtolower($p['scheme']) !== 'https' || isset($p['user']) || isset($p['pass'])) {
        return false;
    }
    $host = strtolower(rtrim($p['host'], '.'));
    if ($host === 'calendar.google.com') {
        return true;
    }
    $path = isset($p['path']) ? strtolower($p['path']) : '';
    if (substr($path, -4) !== '.ics') {
        return false;
    }
    // Block local / private hosts for generic .ics URLs.
    if ($host === 'localhost' || substr($host, -6) === '.local' || substr($host, -10) === '.localhost') {
        return false;
    }
    $ip = filter_var(trim($host, '[]'), FILTER_VALIDATE_IP);
    if ($ip !== false && filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
        return false;
    }
    return true;
}

// Chooses the calendar URL: the one sent from the app (POST body) if present, else .env.
// Returns array(url, source: 'app'|'env'|'') or array(error) when the sent URL is invalid.
function calendar_pick_url($sent, $envUrl)
{
    $sent = is_string($sent) ? trim($sent) : '';
    if ($sent !== '') {
        if (!calendar_url_allowed($sent)) {
            return array('error' => 'invalid_url');
        }
        return array('url' => $sent, 'source' => 'app');
    }
    $envUrl = trim((string) $envUrl);
    if ($envUrl !== '') {
        return array('url' => $envUrl, 'source' => 'env');
    }
    return array('url' => '', 'source' => '');
}
