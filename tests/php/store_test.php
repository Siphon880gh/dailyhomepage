<?php
require_once dirname(__DIR__, 2) . '/server/store.php';
require_once dirname(__DIR__, 2) . '/server/auth.php';

function store_tmp_dir()
{
    $d = sys_get_temp_dir() . '/dh-store-' . getmypid() . '-' . mt_rand();
    return $d;
}

test('store: empty folder reads as empty stores', function () {
    $d = store_tmp_dir();
    ok(store_is_empty($d));
    $all = store_all($d);
    eq(array_keys($all), store_names());
    eq($all['notes'], array());
});

test('store: put, replace and delete rows; files start with the exit guard', function () {
    $d = store_tmp_dir();
    store_apply($d, array(
        array('op' => 'put', 'store' => 'notes', 'value' => array('id' => 'a', 'text' => 'one')),
        array('op' => 'put', 'store' => 'notes', 'value' => array('id' => 'b', 'text' => 'two')),
        array('op' => 'put', 'store' => 'settings', 'value' => array('key' => 'layout', 'value' => array(1, 2))),
    ));
    store_apply($d, array(
        array('op' => 'put', 'store' => 'notes', 'value' => array('id' => 'a', 'text' => 'uno')),
        array('op' => 'delete', 'store' => 'notes', 'id' => 'b'),
    ));
    $all = store_all($d);
    eq($all['notes'], array(array('id' => 'a', 'text' => 'uno')));
    eq($all['settings'][0]['value'], array(1, 2));
    ok(strpos(file_get_contents($d . '/notes.json.php'), STORE_GUARD) === 0, 'guard line');
    ok(!store_is_empty($d));
});

test('store: bad ops are refused before anything is written', function () {
    $d = store_tmp_dir();
    $bad = array(
        array(array('op' => 'put', 'store' => 'nope', 'value' => array('id' => 'x'))),
        array(array('op' => 'put', 'store' => 'notes', 'value' => array('text' => 'no id'))),
        array(array('op' => 'put', 'store' => 'settings', 'value' => array('id' => 'wrong key field'))),
        array(array('op' => 'drop', 'store' => 'notes')),
        array(array('op' => 'put', 'store' => 'notes', 'value' => array('id' => 'ok')), array('op' => 'delete', 'store' => 'notes')),
    );
    foreach ($bad as $ops) {
        $threw = false;
        try { store_apply($d, $ops); } catch (InvalidArgumentException $e) { $threw = true; }
        ok($threw, 'expected refusal for ' . json_encode($ops));
    }
    ok(store_is_empty($d), 'nothing written');
});

test('store: import only into empty files', function () {
    $d = store_tmp_dir();
    eq(store_import($d, array('links' => array(array('id' => 'l1', 'url' => 'https://a')), 'bogus' => array(array('id' => 'z')))), true);
    eq(store_all($d)['links'], array(array('id' => 'l1', 'url' => 'https://a')));
    eq(store_import($d, array('links' => array(array('id' => 'l2')))), false);
    eq(count(store_all($d)['links']), 1);
});

test('store: namespace names and folders', function () {
    ok(store_valid_ns('smoke'));
    ok(!store_valid_ns('../x'));
    ok(!store_valid_ns('A'));
    eq(store_dir(array('data_dir' => '/tmp/x/'), 'smoke'), '/tmp/x/ns-smoke');
    ok(substr(store_dir(array('data_dir' => ''), ''), -5) === '/data');
});

test('auth: localhost needs no token; elsewhere the token must match', function () {
    $local = array('REMOTE_ADDR' => '127.0.0.1', 'HTTP_HOST' => 'localhost:8888');
    eq(dh_access_error($local, ''), null);
    $remote = array('REMOTE_ADDR' => '203.0.113.9', 'HTTP_HOST' => 'wengindustries.com');
    eq(dh_access_error($remote, ''), array(403, 'not-configured'));
    eq(dh_access_error($remote, 'secret'), array(401, 'token-required'));
    eq(dh_access_error($remote + array('HTTP_X_WENG_TOKEN' => 'nope'), 'secret'), array(401, 'token-rejected'));
    eq(dh_access_error($remote + array('HTTP_X_WENG_TOKEN' => 'secret'), 'secret'), null);
    // A proxied request from loopback still needs a local host name.
    eq(dh_access_error(array('REMOTE_ADDR' => '127.0.0.1', 'HTTP_HOST' => 'wengindustries.com'), 'secret'), array(401, 'token-required'));
});
