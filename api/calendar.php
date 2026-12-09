<?php
// GET -> { ok, configured, timezone, days:[{ date, label, weekday, events:[{ title, location, allDay, start, end }] }], fetchedAt, stale? }
//        | { ok:false, error:"not_configured" } | { ok:false, error }
// GET &refresh=1 -> skip the 5-minute server cache (manual refresh).
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/http.php';
require_once dirname(__DIR__) . '/server/calendar.php';

$url = dh_config()['google_calendar_ics_url'];
if ($url === '') {
    dh_json(array('ok' => false, 'configured' => false, 'error' => 'not_configured'));
}
$bypass = isset($_GET['refresh']) && $_GET['refresh'] === '1';
$today = (new DateTimeImmutable('now', cal_app_tz()))->format('Y-m-d');
try {
    // Key includes the date so a cached response never shows yesterday's window.
    dh_json(dh_cached('calendar|' . sha1($url) . '|' . $today, 300, function () use ($url, $today) {
        $ics = dh_http_get($url, 10);
        if (stripos($ics, 'BEGIN:VCALENDAR') === false) {
            throw new Exception('the calendar address did not return an iCal file');
        }
        return array('ok' => true, 'configured' => true, 'timezone' => DH_APP_TIMEZONE, 'days' => calendar_days($ics, $today));
    }, $bypass));
} catch (Exception $e) {
    dh_json(array('ok' => false, 'configured' => true, 'error' => $e->getMessage()));
}
