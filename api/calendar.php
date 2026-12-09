<?php
// GET  ?refresh=1
// POST { "url": "<iCal address saved in the app>", "refresh": true, "start": "Y-m-d", "end": "Y-m-d" }   (URL in the body, not the query string)
// start/end are optional and inclusive; default is the 3-day window from today. The range is capped at 42 days.
// -> { ok, configured, source: "app"|"env", timezone, days:[...], fetchedAt, stale? }
//  | { ok:false, configured:false, error:"not_configured" }
//  | { ok:false, error:"invalid_url" | <fetch/parse error> }
// The app-supplied URL wins over GOOGLE_CALENDAR_ICS_URL in .env.
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/http.php';
require_once dirname(__DIR__) . '/server/calendar.php';

$sent = '';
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
    }
}
if (!isset($rangeStart)) {
    $rangeStart = null;
    $rangeEnd = null;
}
if ($rangeStart !== null || $rangeEnd !== null) {
    $rs = cal_parse_date($rangeStart);
    $re = cal_parse_date($rangeEnd);
    if (!$rs || !$re || $re < $rs) {
        dh_json(array('ok' => false, 'configured' => true, 'error' => 'invalid_range'));
    }
    $rangeStart = $rs->format('Y-m-d');
    $rangeEnd = $re->format('Y-m-d');
}

$pick = calendar_pick_url($sent, dh_config()['google_calendar_ics_url']);
if (isset($pick['error'])) {
    dh_json(array('ok' => false, 'configured' => true, 'error' => 'invalid_url'));
}
if ($pick['url'] === '') {
    dh_json(array('ok' => false, 'configured' => false, 'error' => 'not_configured'));
}
$url = $pick['url'];
$source = $pick['source'];
$today = (new DateTimeImmutable('now', cal_app_tz()))->format('Y-m-d');
try {
    // Key = hash of the URL + date, so a cached response never shows yesterday's window or another calendar.
    // Key = hash of the URL + today + requested range, so a cached response never shows another window.
    $rangeKey = $rangeStart !== null ? '|' . $rangeStart . '..' . $rangeEnd : '';
    dh_json(dh_cached('calendar|' . sha1($url) . '|' . $today . $rangeKey, 300, function () use ($url, $today, $source, $rangeStart, $rangeEnd) {
        $ics = dh_http_get($url, 10);
        if (stripos($ics, 'BEGIN:VCALENDAR') === false) {
            throw new Exception('the calendar address did not return an iCal file');
        }
        return array('ok' => true, 'configured' => true, 'source' => $source, 'timezone' => DH_APP_TIMEZONE, 'days' => calendar_days($ics, $today, $rangeStart, $rangeEnd));
    }, $bypass));
} catch (Exception $e) {
    dh_json(array('ok' => false, 'configured' => true, 'error' => $e->getMessage()));
}
