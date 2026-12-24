<?php
// Google account calendars: list every calendar, add any of them, and place their events on the right day.
$GLOBALS['DH_GOOGLE_DIR'] = sys_get_temp_dir() . '/dh-gcal-' . bin2hex(random_bytes(4));
require_once dirname(__DIR__, 2) . '/server/google_calendar.php';

$id = '1234567890-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com';
$secret = 'GOCSPX-testsecretvalue';

test('google calendar: redirect URI matches the appointments app shape', function () {
    $uri = dh_google_redirect_uri();
    ok(substr($uri, -strlen('api.php?action=google-callback')) === 'api.php?action=google-callback', $uri);
});

test('google calendar: client id is checked and the secret is not returned', function () use ($id, $secret) {
    try {
        dh_google_validate_client_id('http://evil.example/x');
        ok(false, 'bad client id was accepted');
    } catch (InvalidArgumentException $e) {
        ok(true);
    }
    $pub = dh_google_save_app_config($id, $secret);
    ok($pub['configured'] && $pub['hasSecret'] && $pub['clientId'] === $id);
    ok(!isset($pub['clientSecret']));
    ok(strpos((string) file_get_contents(dh_google_dir() . '/google-oauth.json.php'), STORE_GUARD) === 0, 'oauth file is guarded');
    $again = dh_google_save_app_config($id, '');
    ok($again['hasSecret'] && dh_google_app_config()['clientSecret'] === $secret, 'blank secret keeps the saved one');
});

test('google calendar: every account calendar can be added, and events land on that day', function () use ($id) {
    $calls = array();
    $GLOBALS['DH_GOOGLE_HTTP'] = function ($method, $url, $headers, $body) use (&$calls) {
        $calls[] = $url;
        if (strpos($url, '/calendarList') !== false) {
            return array('status' => 200, 'json' => array('items' => array(
                array('id' => 'work', 'summary' => 'Work', 'backgroundColor' => '#039be5'),
                array('id' => 'home', 'summary' => 'Home', 'backgroundColor' => '#f6bf26', 'primary' => true),
                array('id' => 'family', 'summary' => 'Family', 'backgroundColor' => '#33b679'),
            )), 'raw' => '');
        }
        if (strpos($url, '/calendars/home/events') !== false) {
            return array('status' => 200, 'json' => array('items' => array(array(
                'id' => 'e1',
                'summary' => 'Dinner',
                'location' => 'Kitchen',
                'start' => array('dateTime' => '2026-12-18T18:00:00-08:00'),
                'end' => array('dateTime' => '2026-12-18T20:00:00-08:00'),
            ))), 'raw' => '');
        }
        if (strpos($url, '/userinfo') !== false) {
            return array('status' => 200, 'json' => array('email' => 'weng@example.com'), 'raw' => '');
        }
        return array('status' => 200, 'json' => array('access_token' => 'tok', 'expires_in' => 3600, 'refresh_token' => 'rt'), 'raw' => '');
    };
    dh_google_save_account(array('refreshToken' => 'rt', 'accessToken' => 'tok', 'expiresAt' => time() + 3600, 'email' => 'weng@example.com', 'selected' => array()));
    $listed = dh_google_list_calendars();
    eq(array_column($listed, 'name'), array('Work', 'Home', 'Family'));
    try {
        dh_google_add('missing');
        ok(false, 'unknown calendar was added');
    } catch (InvalidArgumentException $e) {
        ok(strpos($e->getMessage(), 'not on this Google account') !== false);
    }
    $added = dh_google_add('home');
    eq($added['name'], 'Home');
    eq(dh_google_selected_ids(dh_google_account()), array('home'));
    dh_google_add('home');
    eq(dh_google_selected_ids(dh_google_account()), array('home'), 'adding the same calendar twice does not duplicate it');
    $status = dh_google_status();
    eq(array_column($status['calendars'], 'id'), array('work', 'home', 'family'));
    eq(array_column($status['selected'], 'id'), array('home'));
    ok(!isset($status['clientSecret']) && !isset($status['secondaryCalendars']));
    $loaded = dh_google_load_days('2026-12-18', '2026-12-18');
    eq($loaded['days'][0]['date'], '2026-12-18');
    eq($loaded['days'][0]['events'][0]['title'], 'Dinner');
    eq($loaded['days'][0]['events'][0]['calendarId'], 'home');
    eq($loaded['days'][0]['events'][0]['location'], 'Kitchen');
    dh_google_remove('home');
    eq(dh_google_selected_ids(dh_google_account()), array());
    unset($GLOBALS['DH_GOOGLE_HTTP']);
});
