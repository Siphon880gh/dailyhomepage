<?php
// Google Calendar account: list every calendar on the account and add any of them.
// GET                         -> status (no secrets)
// GET  ?action=connect        -> redirect to Google
// GET  ?action=callback       -> finish sign-in and return to the homepage
// POST { clientId, clientSecret }
// POST { add: "<calendar id>" } | { remove: "<calendar id>" } | { disconnect: true }
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/auth.php';
require_once dirname(__DIR__) . '/server/google_calendar.php';

$cfg = dh_config();
$ns = isset($_GET['ns']) ? (string) $_GET['ns'] : '';
if ($ns !== '' && (!store_valid_ns($ns) || !dh_is_local_request($_SERVER))) {
    dh_json(array('ok' => false, 'error' => 'bad-namespace'));
}
$GLOBALS['DH_GOOGLE_NS'] = $ns;

$action = isset($_GET['action']) ? (string) $_GET['action'] : '';
if ($action === 'google-callback') {
    $action = 'callback';
} elseif ($action === 'google-connect') {
    $action = 'connect';
}
$home = dh_google_home();
$back = $home . ($ns !== '' ? '?ns=' . rawurlencode($ns) . '&' : '?');

if ($action === 'connect' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    try {
        header('Location: ' . dh_google_begin_connect($ns));
    } catch (Exception $e) {
        header('Location: ' . $back . 'gcal=' . rawurlencode('error'));
    }
    exit;
}

if ($action === 'callback' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $error = isset($_GET['error']) ? (string) $_GET['error'] : '';
    if ($error === 'access_denied') {
        header('Location: ' . $back . 'gcal=denied');
        exit;
    }
    try {
        $savedNs = dh_google_finish_connect(
            isset($_GET['state']) ? (string) $_GET['state'] : '',
            isset($_GET['code']) ? (string) $_GET['code'] : ''
        );
        $loc = $home . '?gcal=1';
        if ($savedNs !== '') {
            $loc .= '&ns=' . rawurlencode($savedNs);
        }
        header('Location: ' . $loc);
    } catch (Exception $e) {
        header('Location: ' . $back . 'gcal=error');
    }
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($body)) {
        dh_json(array('ok' => false, 'error' => 'bad-json'));
    }
    try {
        if (isset($body['clientId']) || isset($body['clientSecret'])) {
            dh_google_save_app_config(
                isset($body['clientId']) ? $body['clientId'] : '',
                isset($body['clientSecret']) ? $body['clientSecret'] : ''
            );
            dh_json(dh_google_status());
        }
        if (!empty($body['disconnect'])) {
            dh_google_disconnect();
            dh_json(dh_google_status());
        }
        if (isset($body['add'])) {
            dh_google_add($body['add']);
            dh_json(dh_google_status());
        }
        if (isset($body['remove'])) {
            dh_google_remove($body['remove']);
            dh_json(dh_google_status());
        }
        dh_json(array('ok' => false, 'error' => 'Nothing to do.'));
    } catch (Exception $e) {
        dh_json(array('ok' => false, 'error' => $e->getMessage()));
    }
}

try {
    dh_json(dh_google_status());
} catch (Exception $e) {
    dh_json(array('ok' => false, 'configured' => false, 'connected' => false, 'error' => $e->getMessage(), 'calendars' => array(), 'selected' => array()));
}
