<?php
// Shared helpers for index.php and api/*.php. PHP 7.4 compatible.

function dh_config_defaults()
{
    $home = getenv('HOME');
    if (!$home && function_exists('posix_getpwuid') && function_exists('posix_geteuid')) {
        $pw = posix_getpwuid(posix_geteuid());
        $home = isset($pw['dir']) ? $pw['dir'] : '';
    }
    return array(
        'finnhub_key' => '',
        'chrome_history_path' => $home . '/Library/Application Support/Google/Chrome/Default/History',
        'news_hl' => 'en-US',
        'news_gl' => 'US',
        'news_ceid' => 'US:en',
    );
}

function dh_merge_config($defaults, $user)
{
    if (!is_array($user)) {
        return $defaults;
    }
    foreach ($user as $k => $v) {
        if ($v !== null && $v !== '') {
            $defaults[$k] = $v;
        }
    }
    return $defaults;
}

function dh_config()
{
    static $cfg = null;
    if ($cfg === null) {
        $file = dirname(__DIR__) . '/config.php';
        $user = is_file($file) ? include $file : array();
        $cfg = dh_merge_config(dh_config_defaults(), $user);
    }
    return $cfg;
}

function dh_json($data)
{
    header('Content-Type: application/json; charset=UTF-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}
