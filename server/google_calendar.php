<?php
// Google account connection for the Calendar card. PHP 7.4.
// The account's calendars are listed from Google and any of them can be added.
// Added calendars are equal: this app only reads them.
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/calendar.php';

define('DH_GOOGLE_AUTH', 'https://accounts.google.com/o/oauth2/v2/auth');
define('DH_GOOGLE_TOKEN', 'https://oauth2.googleapis.com/token');
define('DH_GOOGLE_API', 'https://www.googleapis.com/calendar/v3');
define('DH_GOOGLE_USERINFO', 'https://www.googleapis.com/oauth2/v2/userinfo');
define('DH_GOOGLE_SCOPES', 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.email');

function dh_google_dir()
{
    if (!empty($GLOBALS['DH_GOOGLE_DIR'])) {
        return $GLOBALS['DH_GOOGLE_DIR'];
    }
    $ns = isset($GLOBALS['DH_GOOGLE_NS']) ? $GLOBALS['DH_GOOGLE_NS'] : '';
    return store_dir(dh_config(), $ns);
}

function dh_google_read($name)
{
    $file = dh_google_dir() . '/google-' . $name . '.json.php';
    if (!is_file($file)) {
        return array();
    }
    $text = (string) file_get_contents($file);
    if (strpos($text, STORE_GUARD) === 0) {
        $text = substr($text, strlen(STORE_GUARD));
    }
    $data = json_decode($text, true);
    return is_array($data) ? $data : array();
}

function dh_google_write($name, $data)
{
    $dir = dh_google_dir();
    store_ensure_dir($dir);
    $file = $dir . '/google-' . $name . '.json.php';
    $tmp = $file . '.' . getmypid() . '.tmp';
    $json = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false || file_put_contents($tmp, STORE_GUARD . $json) === false) {
        @unlink($tmp);
        throw new RuntimeException('Cannot write Google Calendar settings');
    }
    @chmod($tmp, 0660);
    if (!rename($tmp, $file)) {
        @unlink($tmp);
        throw new RuntimeException('Cannot save Google Calendar settings');
    }
}

function dh_google_home()
{
    $cfg = dh_config();
    $base = isset($cfg['app_base_url']) ? trim((string) $cfg['app_base_url']) : '';
    if ($base !== '' && preg_match('#^https?://[A-Za-z0-9.-]+(?::\d+)?(?:/.*)?$#', $base)) {
        return rtrim($base, '/') . '/';
    }
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
    $host = isset($_SERVER['HTTP_HOST']) && $_SERVER['HTTP_HOST'] !== '' ? $_SERVER['HTTP_HOST'] : 'localhost';
    $dir = isset($_SERVER['SCRIPT_NAME']) ? str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])) : '';
    $dir = preg_replace('#/api$#', '', $dir);
    if ($dir === '/' || $dir === '.' || $dir === '\\') {
        $dir = '';
    }
    return ($https ? 'https' : 'http') . '://' . $host . rtrim($dir, '/') . '/';
}

// Same shape as the appointments app: {APP_BASE_URL}api.php?action=google-callback
function dh_google_redirect_uri()
{
    return dh_google_home() . 'api.php?action=google-callback';
}

function dh_google_validate_client_id($id)
{
    $id = trim((string) $id);
    if ($id === '' || strlen($id) > 200 || !preg_match('/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/', $id)) {
        throw new InvalidArgumentException('Client ID should look like ….apps.googleusercontent.com');
    }
    return $id;
}

function dh_google_validate_secret($secret)
{
    $secret = trim((string) $secret);
    if (strlen($secret) < 8 || strlen($secret) > 200 || !preg_match('/^[A-Za-z0-9._~-]+$/', $secret)) {
        throw new InvalidArgumentException('That Client secret does not look like a Google Cloud secret.');
    }
    return $secret;
}

function dh_google_app_config()
{
    $file = dh_google_read('oauth');
    $cfg = dh_config();
    $id = isset($file['clientId']) && is_string($file['clientId']) && $file['clientId'] !== ''
        ? $file['clientId']
        : (isset($cfg['google_client_id']) ? (string) $cfg['google_client_id'] : '');
    $secret = isset($file['clientSecret']) && is_string($file['clientSecret']) && $file['clientSecret'] !== ''
        ? $file['clientSecret']
        : (isset($cfg['google_client_secret']) ? (string) $cfg['google_client_secret'] : '');
    return array('clientId' => $id, 'clientSecret' => $secret);
}

function dh_google_save_app_config($clientId, $clientSecret)
{
    $id = dh_google_validate_client_id($clientId);
    $prev = dh_google_app_config();
    $secret = trim((string) $clientSecret);
    if ($secret === '' && $prev['clientSecret'] !== '' && $id === $prev['clientId']) {
        $secret = $prev['clientSecret'];
    } else {
        $secret = dh_google_validate_secret($secret);
    }
    store_locked(dh_google_dir(), function () use ($id, $secret) {
        dh_google_write('oauth', array('clientId' => $id, 'clientSecret' => $secret));
    });
    if ($prev['clientId'] !== '' && $prev['clientId'] !== $id) {
        $acct = dh_google_dir() . '/google-account.json.php';
        if (is_file($acct)) {
            @unlink($acct);
        }
    }
    return dh_google_public_config();
}

function dh_google_public_config()
{
    $cfg = dh_google_app_config();
    return array(
        'configured' => $cfg['clientId'] !== '' && $cfg['clientSecret'] !== '',
        'clientId' => $cfg['clientId'],
        'hasSecret' => $cfg['clientSecret'] !== '',
        'redirectUri' => dh_google_redirect_uri(),
    );
}

function dh_google_account()
{
    $data = dh_google_read('account');
    return is_array($data) ? $data : array();
}

function dh_google_save_account($data)
{
    store_locked(dh_google_dir(), function () use ($data) {
        dh_google_write('account', $data);
    });
}

function dh_google_connected($state)
{
    return isset($state['refreshToken']) && is_string($state['refreshToken']) && $state['refreshToken'] !== '';
}

function dh_google_selected_ids($state)
{
    $raw = isset($state['selected']) && is_array($state['selected']) ? $state['selected'] : array();
    $out = array();
    foreach ($raw as $id) {
        if (!is_string($id)) {
            continue;
        }
        $id = trim($id);
        if ($id === '' || strlen($id) > 256 || isset($out[$id])) {
            continue;
        }
        $out[$id] = $id;
    }
    return array_values($out);
}

function dh_google_http($method, $url, $headers = array(), $body = null)
{
    if (isset($GLOBALS['DH_GOOGLE_HTTP']) && is_callable($GLOBALS['DH_GOOGLE_HTTP'])) {
        return call_user_func($GLOBALS['DH_GOOGLE_HTTP'], $method, $url, $headers, $body);
    }
    $payload = null;
    if (is_array($body)) {
        $payload = json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    } elseif (is_string($body)) {
        $payload = $body;
    }
    $ch = curl_init($url);
    $opts = array(
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HEADER => true,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => $headers,
    );
    if ($payload !== null) {
        $opts[CURLOPT_POSTFIELDS] = $payload;
    }
    curl_setopt_array($ch, $opts);
    $raw = curl_exec($ch);
    $err = curl_error($ch);
    curl_close($ch);
    if ($raw === false) {
        throw new RuntimeException($err !== '' ? $err : 'Could not reach Google Calendar.');
    }
    $split = preg_split("/\r\n\r\n/", (string) $raw, 2);
    $head = $split[0];
    $resp = isset($split[1]) ? $split[1] : '';
    $status = 0;
    if (preg_match('/HTTP\/\S+\s+(\d+)/', $head, $m)) {
        $status = (int) $m[1];
    }
    $json = json_decode($resp, true);
    return array('status' => $status, 'json' => is_array($json) ? $json : null, 'raw' => $resp);
}

function dh_google_error($res, $fallback)
{
    $j = isset($res['json']) ? $res['json'] : null;
    if (is_array($j)) {
        if (isset($j['error_description']) && is_string($j['error_description'])) {
            return $j['error_description'];
        }
        if (isset($j['error']['message']) && is_string($j['error']['message'])) {
            return $j['error']['message'];
        }
        if (isset($j['error']) && is_string($j['error'])) {
            return $j['error'];
        }
    }
    return $fallback;
}

function dh_google_access_token()
{
    $cfg = dh_google_app_config();
    if ($cfg['clientId'] === '' || $cfg['clientSecret'] === '') {
        throw new InvalidArgumentException('Add the Google Cloud Client ID and Client secret first.');
    }
    $state = dh_google_account();
    if (!dh_google_connected($state)) {
        throw new InvalidArgumentException('Connect Google Calendar first.');
    }
    $now = time();
    $token = isset($state['accessToken']) && is_string($state['accessToken']) ? $state['accessToken'] : '';
    $expires = isset($state['expiresAt']) ? (int) $state['expiresAt'] : 0;
    if ($token !== '' && $expires > $now + 60) {
        return $token;
    }
    $res = dh_google_http('POST', DH_GOOGLE_TOKEN, array('Content-Type: application/x-www-form-urlencoded'), http_build_query(array(
        'client_id' => $cfg['clientId'],
        'client_secret' => $cfg['clientSecret'],
        'refresh_token' => $state['refreshToken'],
        'grant_type' => 'refresh_token',
    )));
    if ((isset($res['status']) ? $res['status'] : 0) >= 400 || empty($res['json']['access_token'])) {
        throw new InvalidArgumentException('Google Calendar sign-in expired. Connect again.');
    }
    $state['accessToken'] = (string) $res['json']['access_token'];
    $state['expiresAt'] = $now + (int) (isset($res['json']['expires_in']) ? $res['json']['expires_in'] : 3600);
    dh_google_save_account($state);
    return $state['accessToken'];
}

function dh_google_api($method, $url, $body = null)
{
    $token = dh_google_access_token();
    $headers = array('Authorization: Bearer ' . $token, 'Accept: application/json');
    if ($body !== null) {
        $headers[] = 'Content-Type: application/json';
    }
    $res = dh_google_http($method, $url, $headers, $body);
    if ((isset($res['status']) ? $res['status'] : 0) === 401) {
        $state = dh_google_account();
        $state['accessToken'] = '';
        $state['expiresAt'] = 0;
        dh_google_save_account($state);
        $headers[0] = 'Authorization: Bearer ' . dh_google_access_token();
        $res = dh_google_http($method, $url, $headers, $body);
    }
    return $res;
}

function dh_google_hex($value)
{
    $s = is_string($value) ? strtolower(trim($value)) : '';
    return preg_match('/^#[0-9a-f]{6}$/', $s) ? $s : '#039be5';
}

function dh_google_list_calendars()
{
    $res = dh_google_api('GET', DH_GOOGLE_API . '/users/me/calendarList?minAccessRole=reader&maxResults=250');
    if ((isset($res['status']) ? $res['status'] : 0) >= 400) {
        throw new InvalidArgumentException(dh_google_error($res, 'Could not list calendars.'));
    }
    $out = array();
    $items = isset($res['json']['items']) && is_array($res['json']['items']) ? $res['json']['items'] : array();
    foreach ($items as $cal) {
        if (!is_array($cal) || empty($cal['id'])) {
            continue;
        }
        $out[] = array(
            'id' => (string) $cal['id'],
            'name' => (string) (isset($cal['summary']) ? $cal['summary'] : $cal['id']),
            'color' => dh_google_hex(isset($cal['backgroundColor']) ? $cal['backgroundColor'] : ''),
            'primary' => !empty($cal['primary']),
        );
    }
    return $out;
}

function dh_google_auth_url($state)
{
    $cfg = dh_google_app_config();
    return DH_GOOGLE_AUTH . '?' . http_build_query(array(
        'client_id' => $cfg['clientId'],
        'redirect_uri' => dh_google_redirect_uri(),
        'response_type' => 'code',
        'scope' => DH_GOOGLE_SCOPES,
        'access_type' => 'offline',
        'prompt' => 'consent',
        'include_granted_scopes' => 'true',
        'state' => $state,
    ));
}

function dh_google_begin_connect($ns)
{
    $cfg = dh_google_app_config();
    if ($cfg['clientId'] === '' || $cfg['clientSecret'] === '') {
        throw new InvalidArgumentException('Add the Google Cloud Client ID and Client secret first.');
    }
    $token = bin2hex(random_bytes(16));
    dh_google_write('state', array('token' => $token, 'ns' => (string) $ns, 'exp' => time() + 600));
    return dh_google_auth_url($token);
}

function dh_google_finish_connect($got, $code)
{
    $saved = dh_google_read('state');
    $file = dh_google_dir() . '/google-state.json.php';
    if (is_file($file)) {
        @unlink($file);
    }
    $expected = isset($saved['token']) ? (string) $saved['token'] : '';
    $exp = isset($saved['exp']) ? (int) $saved['exp'] : 0;
    if ($expected === '' || $exp < time() || !hash_equals($expected, (string) $got)) {
        throw new InvalidArgumentException('Google Calendar sign-in could not be confirmed. Try Connect again.');
    }
    if ($code === '') {
        throw new InvalidArgumentException('Google Calendar did not return a sign-in code.');
    }
    $cfg = dh_google_app_config();
    $res = dh_google_http('POST', DH_GOOGLE_TOKEN, array('Content-Type: application/x-www-form-urlencoded'), http_build_query(array(
        'code' => $code,
        'client_id' => $cfg['clientId'],
        'client_secret' => $cfg['clientSecret'],
        'redirect_uri' => dh_google_redirect_uri(),
        'grant_type' => 'authorization_code',
    )));
    if ((isset($res['status']) ? $res['status'] : 0) >= 400 || empty($res['json']['access_token'])) {
        throw new InvalidArgumentException(dh_google_error($res, 'Could not connect Google Calendar.'));
    }
    $json = $res['json'];
    $prev = dh_google_account();
    $refresh = (string) (isset($json['refresh_token']) ? $json['refresh_token'] : (isset($prev['refreshToken']) ? $prev['refreshToken'] : ''));
    if ($refresh === '') {
        throw new InvalidArgumentException('Google did not return a refresh token. Try Connect again.');
    }
    $email = '';
    $info = dh_google_http('GET', DH_GOOGLE_USERINFO, array('Authorization: Bearer ' . $json['access_token'], 'Accept: application/json'));
    if (!empty($info['json']['email']) && is_string($info['json']['email'])) {
        $email = $info['json']['email'];
    }
    dh_google_save_account(array(
        'refreshToken' => $refresh,
        'accessToken' => (string) $json['access_token'],
        'expiresAt' => time() + (int) (isset($json['expires_in']) ? $json['expires_in'] : 3600),
        'email' => $email,
        'selected' => dh_google_selected_ids($prev),
    ));
    return isset($saved['ns']) ? (string) $saved['ns'] : '';
}

function dh_google_add($calendarId)
{
    $calendarId = trim((string) $calendarId);
    if ($calendarId === '' || strlen($calendarId) > 256) {
        throw new InvalidArgumentException('Choose a calendar.');
    }
    $known = dh_google_list_calendars();
    $found = null;
    foreach ($known as $cal) {
        if ($cal['id'] === $calendarId) {
            $found = $cal;
            break;
        }
    }
    if (!$found) {
        throw new InvalidArgumentException('That calendar is not on this Google account.');
    }
    $state = dh_google_account();
    if (!dh_google_connected($state)) {
        throw new InvalidArgumentException('Connect Google Calendar first.');
    }
    $ids = dh_google_selected_ids($state);
    if (!in_array($calendarId, $ids, true)) {
        $ids[] = $calendarId;
        $state['selected'] = $ids;
        dh_google_save_account($state);
    }
    return $found;
}

function dh_google_remove($calendarId)
{
    $calendarId = trim((string) $calendarId);
    $state = dh_google_account();
    $state['selected'] = array_values(array_filter(dh_google_selected_ids($state), function ($id) use ($calendarId) {
        return $id !== $calendarId;
    }));
    dh_google_save_account($state);
}

function dh_google_disconnect()
{
    $state = dh_google_account();
    $state['refreshToken'] = '';
    $state['accessToken'] = '';
    $state['expiresAt'] = 0;
    $state['email'] = '';
    dh_google_save_account($state);
}

function dh_google_status()
{
    $pub = dh_google_public_config();
    $state = dh_google_account();
    $out = $pub + array(
        'ok' => true,
        'connected' => dh_google_connected($state),
        'email' => isset($state['email']) ? (string) $state['email'] : '',
        'calendars' => array(),
        'selected' => array(),
        'error' => '',
    );
    if (!$out['connected'] || !$out['configured']) {
        return $out;
    }
    try {
        $out['calendars'] = dh_google_list_calendars();
    } catch (Exception $e) {
        $out['error'] = $e->getMessage();
        if (strpos($e->getMessage(), 'Connect again') !== false) {
            $out['connected'] = false;
        }
        return $out;
    }
    $known = array();
    foreach ($out['calendars'] as $cal) {
        $known[$cal['id']] = $cal;
    }
    $kept = array();
    foreach (dh_google_selected_ids($state) as $id) {
        if (!isset($known[$id])) {
            continue;
        }
        $kept[] = $id;
        $out['selected'][] = array(
            'id' => $known[$id]['id'],
            'name' => $known[$id]['name'],
            'color' => $known[$id]['color'],
        );
    }
    if ($kept !== dh_google_selected_ids($state)) {
        $state['selected'] = $kept;
        dh_google_save_account($state);
    }
    return $out;
}

function dh_google_fetch_events($calendarId, $timeMin, $timeMax)
{
    $out = array();
    $page = '';
    for ($n = 0; $n < 10; $n++) {
        $query = array(
            'singleEvents' => 'true',
            'orderBy' => 'startTime',
            'timeMin' => $timeMin,
            'timeMax' => $timeMax,
            'maxResults' => 250,
        );
        if ($page !== '') {
            $query['pageToken'] = $page;
        }
        $url = DH_GOOGLE_API . '/calendars/' . rawurlencode($calendarId) . '/events?' . http_build_query($query);
        $res = dh_google_api('GET', $url);
        if ((isset($res['status']) ? $res['status'] : 0) >= 400) {
            throw new InvalidArgumentException(dh_google_error($res, 'Could not load calendar events.'));
        }
        $items = isset($res['json']['items']) && is_array($res['json']['items']) ? $res['json']['items'] : array();
        foreach ($items as $ev) {
            if (!is_array($ev) || (isset($ev['status']) && $ev['status'] === 'cancelled')) {
                continue;
            }
            $allDay = isset($ev['start']['date']);
            $norm = array(
                'title' => (string) (isset($ev['summary']) && $ev['summary'] !== '' ? $ev['summary'] : '(No title)'),
                'location' => (string) (isset($ev['location']) ? $ev['location'] : ''),
                'allDay' => $allDay,
                'calendarId' => $calendarId,
            );
            if ($allDay) {
                $norm['startDate'] = (string) $ev['start']['date'];
                $norm['endDate'] = (string) (isset($ev['end']['date']) ? $ev['end']['date'] : $norm['startDate']);
                if ($norm['endDate'] <= $norm['startDate']) {
                    $norm['endDate'] = (new DateTimeImmutable($norm['startDate']))->modify('+1 day')->format('Y-m-d');
                }
            } else {
                $start = isset($ev['start']['dateTime']) ? (string) $ev['start']['dateTime'] : '';
                $end = isset($ev['end']['dateTime']) ? (string) $ev['end']['dateTime'] : $start;
                if ($start === '') {
                    continue;
                }
                $norm['startIso'] = $start;
                $norm['endIso'] = $end;
                $norm['startTs'] = strtotime($start);
                $norm['endTs'] = strtotime($end);
            }
            $out[] = $norm;
        }
        $page = isset($res['json']['nextPageToken']) ? (string) $res['json']['nextPageToken'] : '';
        if ($page === '') {
            break;
        }
    }
    return $out;
}

// Events for every added calendar, grouped into the same day list the iCal path returns.
function dh_google_load_days($start, $end)
{
    $status = dh_google_status();
    if (!$status['configured'] || !$status['connected']) {
        throw new InvalidArgumentException('Connect Google Calendar first.');
    }
    if ($status['error'] !== '') {
        throw new InvalidArgumentException($status['error']);
    }
    $tz = cal_app_tz();
    $timeMin = (new DateTimeImmutable($start . ' 00:00:00', $tz))->format(DateTime::ATOM);
    $timeMax = (new DateTimeImmutable($end . ' 00:00:00', $tz))->modify('+1 day')->format(DateTime::ATOM);
    $events = array();
    $reports = array();
    foreach ($status['selected'] as $cal) {
        try {
            foreach (dh_google_fetch_events($cal['id'], $timeMin, $timeMax) as $ev) {
                $events[] = $ev;
            }
            $reports[] = array('id' => $cal['id'], 'ok' => true);
        } catch (Exception $e) {
            $reports[] = array('id' => $cal['id'], 'ok' => false, 'error' => $e->getMessage());
        }
    }
    $shells = cal_range_days($start, $end);
    $days = array();
    foreach ($shells as $day) {
        $ds = $day['start']->getTimestamp();
        $de = $day['end']->getTimestamp();
        $list = array();
        foreach ($events as $ev) {
            if (!empty($ev['allDay'])) {
                if (!($ev['startDate'] <= $day['date'] && $day['date'] < $ev['endDate'])) {
                    continue;
                }
                $list[] = array(
                    'title' => $ev['title'], 'location' => $ev['location'], 'allDay' => true,
                    'start' => null, 'end' => null, 'calendarId' => $ev['calendarId'], '_sort' => 0,
                );
            } else {
                $sTs = $ev['startTs'];
                $eTs = $ev['endTs'];
                $in = $eTs > $sTs ? ($eTs > $ds && $sTs < $de) : ($sTs >= $ds && $sTs < $de);
                if (!$in) {
                    continue;
                }
                $list[] = array(
                    'title' => $ev['title'], 'location' => $ev['location'], 'allDay' => false,
                    'start' => $ev['startIso'], 'end' => $ev['endIso'], 'calendarId' => $ev['calendarId'], '_sort' => $sTs,
                );
            }
        }
        usort($list, function ($a, $b) {
            if ($a['allDay'] !== $b['allDay']) {
                return $a['allDay'] ? -1 : 1;
            }
            if ($a['_sort'] !== $b['_sort']) {
                return $a['_sort'] < $b['_sort'] ? -1 : 1;
            }
            return strcasecmp($a['title'], $b['title']);
        });
        foreach ($list as &$it) {
            unset($it['_sort']);
        }
        unset($it);
        $days[] = array(
            'date' => $day['date'],
            'label' => $day['label'],
            'weekday' => $day['start']->format('D'),
            'events' => $list,
        );
    }
    return array('days' => $days, 'calendars' => $reports, 'selected' => $status['selected']);
}
