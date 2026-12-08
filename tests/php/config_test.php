<?php
test('config merge keeps defaults for empty values', function () {
    $d = array('a' => 'x', 'b' => 'y');
    $m = dh_merge_config($d, array('a' => '', 'b' => 'z', 'c' => 1));
    eq($m, array('a' => 'x', 'b' => 'z', 'c' => 1));
});
test('config merge tolerates non-array user config', function () {
    eq(dh_merge_config(array('a' => 1), 1), array('a' => 1));
});
test('config defaults include chrome history path', function () {
    $d = dh_config_defaults();
    ok(substr($d['chrome_history_path'], -strlen('/Google/Chrome/Default/History')) === '/Google/Chrome/Default/History');
});
