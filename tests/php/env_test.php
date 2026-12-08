<?php
require_once dirname(__DIR__, 2) . '/server/env.php';

test('env parser: KEY=VALUE, comments, blanks, quotes', function () {
    $text = "# comment\n\nA=1\r\nexport B = hello world \nC=\"quoted # not comment\"\nD='single'\nE=value # trailing comment\nnot a pair\nF=\n=novalue\nG=https://x.test/?a=b\n";
    eq(dh_env_parse($text), array(
        'A' => '1', 'B' => 'hello world', 'C' => 'quoted # not comment', 'D' => 'single',
        'E' => 'value', 'F' => '', 'G' => 'https://x.test/?a=b',
    ));
});

test('env maps to config keys and empty values keep defaults', function () {
    $defaults = dh_config_defaults();
    $env = dh_env_parse("FINNHUB_KEY=abc\nCHROME_HISTORY_PATH=\nNEWS_GL=\"GB\"\n");
    $cfg = dh_merge_config($defaults, dh_env_to_config($env));
    eq($cfg['finnhub_key'], 'abc');
    eq($cfg['chrome_history_path'], $defaults['chrome_history_path']);
    eq($cfg['news_gl'], 'GB');
    eq($cfg['news_hl'], 'en-US');
});

test('missing .env file loads as empty', function () {
    eq(dh_env_load_file(dirname(__DIR__, 2) . '/does-not-exist.env'), array());
});

test('.example.env documents every config key', function () {
    $example = dh_env_load_file(dirname(__DIR__, 2) . '/.example.env');
    foreach (array('FINNHUB_KEY', 'CHROME_HISTORY_PATH', 'NEWS_HL', 'NEWS_GL', 'NEWS_CEID') as $k) {
        ok(array_key_exists($k, $example), 'missing ' . $k);
    }
    eq($example['FINNHUB_KEY'], '');
});
