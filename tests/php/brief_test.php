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

require_once dirname(__DIR__, 2) . '/server/news.php';

test('news RSS parse strips source suffix and limits items', function () {
    $xml = '<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>'
        . '<item><title>Big headline - Example Times</title><link>https://n.example/1</link><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate><source url="https://ex.com">Example Times</source></item>'
        . '<item><title><![CDATA[Second & more]]></title><link>https://n.example/2</link></item>'
        . '<item><title>Third</title><link>https://n.example/3</link></item>'
        . '</channel></rss>';
    $items = news_parse_rss($xml, 2);
    eq(count($items), 2);
    eq($items[0]['title'], 'Big headline');
    eq($items[0]['source'], 'Example Times');
    eq($items[0]['published'], strtotime('2026-12-07 10:00:00 UTC') * 1000);
    eq($items[1]['title'], 'Second & more');
    eq($items[1]['published'], null);
});

test('news parse rejects junk and builds feed urls', function () {
    $threw = false;
    try { news_parse_rss('<html>nope'); } catch (Exception $e) { $threw = true; }
    ok($threw);
    $cfg = dh_config_defaults();
    eq(news_feed_url('', $cfg), 'https://news.google.com/rss?hl=en-US&gl=US&ceid=US%3Aen');
    ok(strpos(news_feed_url('ai chips', $cfg), '/rss/search?q=ai%20chips&') !== false);
});

test('dh_cached bypass skips fresh cache but still falls back to it on failure', function () {
    $key = 'test-bypass|' . uniqid();
    dh_cached($key, 3600, function () { return array('ok' => true, 'v' => 1); });
    $b = dh_cached($key, 3600, function () { return array('ok' => true, 'v' => 2); }, true);
    eq($b['v'], 2);
    $c = dh_cached($key, 3600, function () { throw new Exception('down'); }, true);
    eq($c['v'], 2);
    eq($c['stale'], true);
    @unlink(dh_cache_dir() . '/' . sha1($key) . '.json');
});

test('weather upcoming hours start at the current local hour and cross midnight', function () {
    $times = array();
    $temps = array();
    for ($d = 8; $d <= 9; $d++) {
        for ($h = 0; $h < 24; $h++) {
            $times[] = sprintf('2026-12-%02dT%02d:00', $d, $h);
            $temps[] = $h;
        }
    }
    $f = array(
        'current' => array('time' => '2026-12-08T22:45'),
        'hourly' => array('time' => $times, 'temperature_2m' => $temps, 'weather_code' => array_fill(0, 48, 1), 'precipitation_probability' => array_fill(0, 48, 10), 'precipitation' => array_fill(0, 48, 0.04)),
    );
    $h = weather_upcoming_hours($f, 5);
    eq(count($h), 5);
    eq($h[0]['time'], '2026-12-08T22:00');
    eq($h[2]['time'], '2026-12-09T00:00');
    eq($h[2]['hour'], 0);
    eq($h[0]['precip'], 10);
    eq($h[0]['rain'], 0.04);
    eq($h[0]['text'], 'Mostly clear');
    eq(weather_upcoming_hours(array(), 5), array());
});
