<?php
// GET ?city=San%20Francisco&unit=f|c -> { ok, location, units, current, days[], fetchedAt, stale? } | { ok:false, error }
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/http.php';
require_once dirname(__DIR__) . '/server/weather.php';

$city = isset($_GET['city']) && trim($_GET['city']) !== '' ? trim($_GET['city']) : 'San Francisco';
$unit = isset($_GET['unit']) && $_GET['unit'] === 'c' ? 'c' : 'f';
try {
    dh_json(dh_cached('weather4|' . strtolower($city) . '|' . $unit, 600, function () use ($city, $unit) {
        return weather_fetch($city, $unit);
    }));
} catch (Exception $e) {
    dh_json(array('ok' => false, 'error' => $e->getMessage()));
}
