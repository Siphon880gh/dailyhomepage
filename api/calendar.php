<?php
// GET  ?refresh=1
// POST { "calendars": [{ "id": "...", "url": "<iCal address>" }, ...], "refresh": true, "span": 56|180|365, "start": "Y-m-d", "end": "Y-m-d" }
//   or the older single form { "url": "<iCal address saved in the app>", ... }   (URLs in the body, not the query string)
// span loads the refresh window (Sunday two weeks ago, through that many days). start/end are optional and inclusive.
// With neither, the range is the 3-day window from today. An explicit range is capped at 365 days.
// At most 10 calendars per request.
// -> { ok, configured, source: "app"|"env", timezone, days:[...events with calendarId], calendars:[{id, ok, error?, stale?}], windowStart?, windowEnd?, spanDays?, fetchedAt, stale? }
//  | { ok:false, configured:false, error:"not_configured" }
//  | { ok:false, error:"invalid_url" | "too_many" | "invalid_range" }
// The app-supplied calendars win over GOOGLE_CALENDAR_ICS_URL in .env (used only when no calendars are sent).
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/http.php';
require_once dirname(__DIR__) . '/server/calendar.php';
require_once dirname(__DIR__) . '/server/calendar_multi.php';

$sent = '';
$body = null;
$bypass = isset($_GET['refresh']) && $_GET['refresh'] === '1';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true);
    if (is_array($body)) {
        $sent = isset($body['url']) && is_string($body['url']) ? $body['url'] : '';
        if (!empty($body['refresh'])) {
            $bypass = true;
        }
        $rangeStart = isset($body['start']) ? $body['start'] : null;
        $rangeEnd = isset($body['end']) ? $body['end'] : null;
        if (isset($body['span'])) {
            $span = $body['span'];
        }
    }
}
if (!isset($rangeStart)) {
    $rangeStart = null;
    $rangeEnd = null;
}
if (!isset($span)) {
    $span = null;
}
if ($span !== null) {
    $window = calendar_load_window($span);
    $rangeStart = $window['start'];
    $rangeEnd = $window['end'];
} elseif ($rangeStart !== null || $rangeEnd !== null) {
    $rs = cal_parse_date($rangeStart);
    $re = cal_parse_date($rangeEnd);
    if (!$rs || !$re || $re < $rs) {
        dh_json(array('ok' => false, 'configured' => true, 'error' => 'invalid_range'));
    }
    $rangeStart = $rs->format('Y-m-d');
    $rangeEnd = $re->format('Y-m-d');
}

$today = (new DateTimeImmutable('now', cal_app_tz()))->format('Y-m-d');
$list = calendar_request_list($body);
if (is_array($list) && isset($list['error'])) {
    dh_json(array('ok' => false, 'configured' => true, 'error' => 'too_many'));
}

if ($list === null) {
    // Single-calendar path (old clients) or .env fallback.
    $pick = calendar_pick_url($sent, dh_config()['google_calendar_ics_url']);
    if (isset($pick['error'])) {
        dh_json(array('ok' => false, 'configured' => true, 'error' => 'invalid_url'));
    }
    if ($pick['url'] === '') {
        dh_json(array('ok' => false, 'configured' => false, 'error' => 'not_configured'));
    }
    $list = array(array('id' => $pick['source'] === 'env' ? 'env' : 'default', 'url' => $pick['url']));
    $source = $pick['source'];
} else {
    $source = 'app';
    if (count($list) === 0) {
        // The app has calendars saved but none enabled: nothing to show, still configured.
        dh_json(array('ok' => true, 'configured' => true, 'source' => 'app', 'timezone' => DH_APP_TIMEZONE, 'days' => array(), 'calendars' => array(), 'noneEnabled' => true));
    }
}

$results = calendar_load_many($list, $today, $rangeStart, $rangeEnd, $bypass);
$anyOk = false;
foreach ($results as $r) {
    if (!empty($r['ok'])) {
        $anyOk = true;
    }
}
if (!$anyOk) {
    $first = isset($results[0]['error']) ? $results[0]['error'] : 'calendar unavailable';
    dh_json(array('ok' => false, 'configured' => true, 'error' => $first, 'calendars' => calendar_status_list($results)));
}
$payload = array(
    'ok' => true,
    'configured' => true,
    'source' => $source,
    'timezone' => DH_APP_TIMEZONE,
    'days' => calendar_merge_days($results),
    'calendars' => calendar_status_list($results),
);
if ($span !== null) {
    $payload['windowStart'] = $rangeStart;
    $payload['windowEnd'] = $rangeEnd;
    $payload['spanDays'] = calendar_span_days($span);
}
dh_json($payload);
