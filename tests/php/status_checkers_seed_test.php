<?php
require_once dirname(__DIR__, 2) . '/server/status_checkers_seed.php';

test('status checkers seed: missing file returns no seed', function () {
    $r = scs_seed_read(sys_get_temp_dir() . '/dh-no-such-seed.json');
    eq($r['ok'], true);
    eq($r['hash'], null);
    eq($r['seed'], null);
});

test('status checkers seed: example file parses with a content hash', function () {
    $path = dirname(__DIR__, 2) . '/private/status-checkers.example.json';
    $r = scs_seed_read($path);
    eq($r['ok'], true);
    eq($r['hash'], sha1(file_get_contents($path)));
    eq($r['seed']['categories'], array('Family', 'Errands'));
    eq(count($r['seed']['items']), 7);
});

test('status checkers seed: invalid JSON is an error, not a crash', function () {
    $tmp = tempnam(sys_get_temp_dir(), 'dhseed');
    file_put_contents($tmp, '{"nope": 1}');
    $r = scs_seed_read($tmp);
    unlink($tmp);
    eq($r['ok'], false);
    eq($r['seed'], null);
});
