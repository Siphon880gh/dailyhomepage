<?php
require_once dirname(__DIR__, 2) . '/server/http.php';
require_once dirname(__DIR__, 2) . '/server/weather.php';

test('weather code text', function () {
    eq(weather_code_text(0), 'Clear');
    eq(weather_code_text(63), 'Rain');
    eq(weather_code_text(1234), 'Unknown');
});

test('dh_cached caches, then serves stale on failure', function () {
    $key = 'test|' . uniqid();
    $calls = 0;
    $a = dh_cached($key, 3600, function () use (&$calls) { $calls++; return array('ok' => true, 'v' => 1); });
    $b = dh_cached($key, 3600, function () use (&$calls) { $calls++; return array('ok' => true, 'v' => 2); });
    eq($calls, 1);
    eq($b['v'], 1);
    ok(isset($a['fetchedAt']));
    $c = dh_cached($key, -1, function () { throw new Exception('down'); });
    eq($c['stale'], true);
    eq($c['v'], 1);
    $threw = false;
    try { dh_cached($key . 'x', 60, function () { throw new Exception('down'); }); } catch (Exception $e) { $threw = true; }
    ok($threw, 'expected rethrow without cache');
    @unlink(dh_cache_dir() . '/' . sha1($key) . '.json');
});

require_once dirname(__DIR__, 2) . '/server/stocks.php';

test('stocks symbols parse: uppercase, dedupe, reject junk', function () {
    eq(stocks_parse_symbols(' aapl, msft AAPL;drop  brk.b '), array('AAPL', 'MSFT', 'BRK.B'));
    eq(stocks_parse_symbols(''), array());
});

test('stocks quote row computes today vs yesterday', function () {
    $r = stocks_quote_row('AAPL', array('c' => 110.0, 'pc' => 100.0, 't' => 1700000000));
    eq($r['ok'], true);
    eq($r['current'], 110.0);
    eq($r['prevClose'], 100.0);
    eq($r['change'], 10.0);
    eq($r['changePct'], 10.0);
    eq($r['time'], 1700000000000);
    $bad = stocks_quote_row('ZZZZ', array('c' => 0, 'pc' => 0));
    eq($bad['ok'], false);
});
