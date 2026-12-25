<?php
require_once dirname(__DIR__, 2) . '/server/prototype_sync.php';

function ps_test_dir()
{
    $dir = sys_get_temp_dir() . '/dh-ps-' . uniqid();
    mkdir($dir);
    return $dir;
}

function ps_rm_dir($dir)
{
    foreach (glob($dir . '/*') as $f) if (is_file($f)) unlink($f);
    if (is_file($dir . '/.lock')) unlink($dir . '/.lock');
    rmdir($dir);
}

function ps_payload()
{
    return array(
        'indexedDB' => array(
            'settings' => array(array('key' => 'layout.connections', 'value' => array(array('a' => 'news', 'b' => 'links')))),
            'notes' => array(),
        ),
        'localStorage' => array('dh.theme' => 'dark', 'dh.news.pins' => '["a"]'),
    );
}

test('prototype sync: missing file reports not synced', function () {
    $dir = ps_test_dir();
    $r = prototype_sync_read($dir);
    eq($r['exists'], false);
    eq($r['savedAt'], null);
    eq($r['payload'], null);
    ps_rm_dir($dir);
});

test('prototype sync: save then load round-trips the snapshot', function () {
    $dir = ps_test_dir();
    $savedAt = prototype_sync_write($dir, ps_payload());
    ok(is_string($savedAt) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/', $savedAt) === 1, 'savedAt iso');
    $r = prototype_sync_read($dir);
    eq($r['exists'], true);
    eq($r['savedAt'], $savedAt);
    eq($r['payload']['localStorage'], ps_payload()['localStorage']);
    eq($r['payload']['indexedDB']['settings'], ps_payload()['indexedDB']['settings']);
    eq($r['payload']['indexedDB']['notes'], array());
    $text = file_get_contents(prototype_sync_file($dir));
    ok(strpos($text, STORE_GUARD) === 0, 'guard line first');
    eq(glob($dir . '/*.tmp'), array(), 'no temp files left');
    ps_rm_dir($dir);
});

test('prototype sync: empty stores and storage save as objects', function () {
    $dir = ps_test_dir();
    prototype_sync_write($dir, array('indexedDB' => array(), 'localStorage' => array()));
    $text = file_get_contents(prototype_sync_file($dir));
    ok(strpos($text, '"indexedDB":{}') !== false && strpos($text, '"localStorage":{}') !== false, $text);
    eq(prototype_sync_read($dir)['exists'], true);
    ps_rm_dir($dir);
});

test('prototype sync: invalid payloads are rejected', function () {
    eq(prototype_sync_validate(ps_payload()), null);
    eq(prototype_sync_validate('nope'), 'bad-payload');
    eq(prototype_sync_validate(array('localStorage' => array())), 'bad-indexeddb');
    eq(prototype_sync_validate(array('indexedDB' => array('a'), 'localStorage' => array())), 'bad-indexeddb');
    eq(prototype_sync_validate(array('indexedDB' => array('notes' => array('a' => 1)), 'localStorage' => array())), 'bad-indexeddb');
    eq(prototype_sync_validate(array('indexedDB' => array())), 'bad-localstorage');
    eq(prototype_sync_validate(array('indexedDB' => array(), 'localStorage' => array('x'))), 'bad-localstorage');
    eq(prototype_sync_validate(array('indexedDB' => array(), 'localStorage' => array('x' => 3))), 'bad-localstorage');
    eq(prototype_sync_validate(array('indexedDB' => array(), 'localStorage' => array('x' => array('y')))), 'bad-localstorage');
});

test('prototype sync: a corrupt sync file reads as not synced', function () {
    $dir = ps_test_dir();
    file_put_contents(prototype_sync_file($dir), STORE_GUARD . '{broken');
    eq(prototype_sync_read($dir)['exists'], false);
    ps_rm_dir($dir);
});
