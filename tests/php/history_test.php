<?php
require_once dirname(__DIR__, 2) . '/server/history.php';

test('chrome time converts to unix ms', function () {
    // 2026-12-07T00:00:00Z = 1796601600000 ms; Chrome = (unix_s + 11644473600) * 1e6
    $chrome = (1796601600 + 11644473600) * 1000000;
    eq(chrome_time_to_ms($chrome), 1796601600000);
    eq(chrome_time_to_ms(0), null);
    eq(chrome_time_to_ms(13253932800000000), 1609459200000); // 2021-01-01
});

test('history url matching by host and path prefix', function () {
    ok(history_url_matches('https://news.ycombinator.com/', 'https://news.ycombinator.com/item?id=1'));
    ok(history_url_matches('https://github.com', 'https://www.github.com/x'));
    ok(history_url_matches('https://www.youtube.com/@WengTeachesCode/', 'https://www.youtube.com/@WengTeachesCode/videos'));
    ok(!history_url_matches('https://www.youtube.com/@WengTeachesCode/', 'https://www.youtube.com/watch?v=1'));
    ok(!history_url_matches('https://www.youtube.com/@Weng', 'https://www.youtube.com/@WengTeachesCode'));
    ok(!history_url_matches('https://github.com/', 'https://gist.github.com/'));
    ok(!history_url_matches('not a url', 'https://x.com'));
});

test('history lookup reads a copy of a Chrome-style sqlite file', function () {
    $file = tempnam(sys_get_temp_dir(), 'dh-fixture-');
    $db = new SQLite3($file);
    $db->exec('CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, last_visit_time INTEGER)');
    $t1 = (1796601600 + 11644473600) * 1000000;
    $t2 = $t1 + 3600 * 1000000;
    $db->exec("INSERT INTO urls (url, last_visit_time) VALUES ('https://news.ycombinator.com/', $t1), ('https://news.ycombinator.com/item?id=2', $t2), ('https://example.org/', $t1)");
    $db->close();
    $r = history_lookup($file, array(
        array('id' => 'hn', 'url' => 'https://news.ycombinator.com/'),
        array('id' => 'none', 'url' => 'https://never-visited.test/'),
    ));
    @unlink($file);
    eq($r['available'], true);
    eq($r['results']['hn'], 1796601600000 + 3600000);
    eq($r['results']['none'], null);
});

test('history lookup ignores non-http(s) targets', function () {
    $file = tempnam(sys_get_temp_dir(), 'dh-fixture-');
    $db = new SQLite3($file);
    $db->exec('CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, last_visit_time INTEGER)');
    $t1 = (1796601600 + 11644473600) * 1000000;
    $db->exec("INSERT INTO urls (url, last_visit_time) VALUES ('http://open/', $t1)");
    $db->close();
    $r = history_lookup($file, array(
        array('id' => 'obs', 'url' => 'obsidian://open?vault=x'),
        array('id' => 'web', 'url' => 'http://open/'),
    ));
    @unlink($file);
    eq($r['available'], true);
    ok(!isset($r['results']['obs']));
    eq($r['results']['web'], 1796601600000);
});

test('history lookup degrades when file missing', function () {
    $r = history_lookup('/nonexistent/History', array(array('id' => 'a', 'url' => 'https://a.com')));
    eq($r['available'], false);
    ok(strpos($r['reason'], 'not found') !== false);
});
