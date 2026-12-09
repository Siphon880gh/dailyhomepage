<?php
// GET  ?refresh=1
// POST { "url": "<iCal address saved in the app>", "refresh": true }   (URL in the body, not the query string)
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
    }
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
    dh_json(dh_cached('calendar|' . sha1($url) . '|' . $today, 300, function () use ($url, $today, $source) {
        $ics = dh_http_get($url, 10);
        if (stripos($ics, 'BEGIN:VCALENDAR') === false) {
            throw new Exception('the calendar address did not return an iCal file');
        }
        return array('ok' => true, 'configured' => true, 'source' => $source, 'timezone' => DH_APP_TIMEZONE, 'days' => calendar_days($ics, $today));
    }, $bypass));
} catch (Exception $e) {
    dh_json(array('ok' => false, 'configured' => true, 'error' => $e->getMessage()));
}
