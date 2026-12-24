<?php
// Shared helpers for index.php and api/*.php. PHP 7.4 compatible.
// Configuration comes from .env (gitignored); .example.env documents the keys.

require_once __DIR__ . '/env.php';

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
        'google_calendar_ics_url' => '',
        'google_client_id' => '',
        'google_client_secret' => '',
        'app_base_url' => '',
        'data_token' => '',
        'data_dir' => '',
        'learning_dashboard_url' => '../learning-dashboard/',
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

// Maps .env names to config keys.
function dh_env_to_config($env)
{
    $map = array(
        'FINNHUB_KEY' => 'finnhub_key',
        'CHROME_HISTORY_PATH' => 'chrome_history_path',
        'NEWS_HL' => 'news_hl',
        'NEWS_GL' => 'news_gl',
        'NEWS_CEID' => 'news_ceid',
        'GOOGLE_CALENDAR_ICS_URL' => 'google_calendar_ics_url',
        'GOOGLE_CALENDAR_CLIENT_ID' => 'google_client_id',
        'GOOGLE_CALENDAR_CLIENT_SECRET' => 'google_client_secret',
        'APP_BASE_URL' => 'app_base_url',
        'DATA_TOKEN' => 'data_token',
        'DATA_DIR' => 'data_dir',
        'LEARNING_DASHBOARD_URL' => 'learning_dashboard_url',
    );
    $out = array();
    foreach ($map as $envKey => $cfgKey) {
        if (isset($env[$envKey])) {
            $out[$cfgKey] = $env[$envKey];
        }
    }
    return $out;
}

function dh_config()
{
    static $cfg = null;
    if ($cfg === null) {
        $env = dh_env_load_file(dirname(__DIR__) . '/.env');
        $cfg = dh_merge_config(dh_config_defaults(), dh_env_to_config($env));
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
