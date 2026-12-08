<?php
// Tiny PHP CLI test runner (no dependencies). Usage: php tests/php/run.php
$GLOBALS['dh_tests'] = array();
function test($name, $fn) { $GLOBALS['dh_tests'][] = array($name, $fn); }
function eq($actual, $expected, $msg = '')
{
    if ($actual !== $expected) {
        throw new Exception(($msg ? $msg . ': ' : '') . 'expected ' . var_export($expected, true) . ', got ' . var_export($actual, true));
    }
}
function ok($cond, $msg = 'assertion failed') { if (!$cond) { throw new Exception($msg); } }

require_once dirname(__DIR__, 2) . '/server/bootstrap.php';
foreach (glob(__DIR__ . '/*_test.php') as $file) {
    require $file;
}
$fail = 0;
foreach ($GLOBALS['dh_tests'] as $t) {
    try {
        call_user_func($t[1]);
        echo "  ok   {$t[0]}\n";
    } catch (Throwable $e) {
        $fail++;
        echo "  FAIL {$t[0]}: " . $e->getMessage() . "\n";
    }
}
echo count($GLOBALS['dh_tests']) . " php tests, $fail failed\n";
exit($fail ? 1 : 0);
