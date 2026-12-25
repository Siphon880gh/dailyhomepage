<?php
// Prototype file sync API.
// GET            -> { ok, exists, savedAt, payload: { indexedDB, localStorage } | null }
// GET ?meta=1    -> { ok, exists, savedAt }
// POST { indexedDB, localStorage } -> { ok, savedAt }   (saved to data/prototype-sync.json.php)
// ?ns=<name> (localhost only) uses a separate folder; the smoke test uses it.
// Off this Mac every request needs header X-Weng-Token = DATA_TOKEN from .env.
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/auth.php';
require_once dirname(__DIR__) . '/server/prototype_sync.php';

function prototype_sync_fail($code, $error)
{
    http_response_code($code);
    dh_json(array('ok' => false, 'error' => $error));
}

$cfg = dh_config();
$denied = dh_access_error($_SERVER, (string) $cfg['data_token']);
if ($denied) {
    prototype_sync_fail($denied[0], $denied[1]);
}
$ns = isset($_GET['ns']) ? (string) $_GET['ns'] : '';
if ($ns !== '' && (!store_valid_ns($ns) || !dh_is_local_request($_SERVER))) {
    prototype_sync_fail(400, 'bad-namespace');
}
$dir = store_dir($cfg, $ns);
$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'POST') {
        $raw = (string) file_get_contents('php://input');
        if (strlen($raw) > PROTOTYPE_SYNC_MAX_BYTES) {
            prototype_sync_fail(413, 'too-large');
        }
        $body = json_decode($raw, true);
        if (!is_array($body)) {
            prototype_sync_fail(400, 'bad-json');
        }
        $bad = prototype_sync_validate($body);
        if ($bad !== null) {
            prototype_sync_fail(400, $bad);
        }
        dh_json(array('ok' => true, 'savedAt' => prototype_sync_write($dir, $body)));
    }
    if ($method !== 'GET') {
        prototype_sync_fail(405, 'method-not-allowed');
    }
    $snap = prototype_sync_read($dir);
    if (isset($_GET['meta'])) {
        dh_json(array('ok' => true, 'exists' => $snap['exists'], 'savedAt' => $snap['savedAt']));
    }
    dh_json(array('ok' => true, 'exists' => $snap['exists'], 'savedAt' => $snap['savedAt'], 'payload' => $snap['payload']));
} catch (InvalidArgumentException $e) {
    prototype_sync_fail(400, $e->getMessage());
} catch (Exception $e) {
    prototype_sync_fail(500, $e->getMessage());
}
