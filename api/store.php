<?php
// File storage API (the app's data lives in data/*.json; IndexedDB is only a browser cache).
// GET                         -> { ok, empty, stores: { store: [row, ...] } }
// POST { ops: [...] }         -> { ok, applied }   ops: { op: 'put', store, value } | { op: 'delete', store, id }
// POST { import: { store: [row, ...] } } -> { ok, imported }   (only when every store file is empty)
// ?ns=<name> (localhost only) uses a separate folder; the smoke test uses it.
// Off this Mac every request needs header X-Weng-Token = DATA_TOKEN from .env.
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/auth.php';
require_once dirname(__DIR__) . '/server/store.php';

function store_fail($code, $error)
{
    http_response_code($code);
    dh_json(array('ok' => false, 'error' => $error));
}

$cfg = dh_config();
$denied = dh_access_error($_SERVER, (string) $cfg['data_token']);
if ($denied) {
    store_fail($denied[0], $denied[1]);
}
$ns = isset($_GET['ns']) ? (string) $_GET['ns'] : '';
if ($ns !== '' && (!store_valid_ns($ns) || !dh_is_local_request($_SERVER))) {
    store_fail(400, 'bad-namespace');
}
$dir = store_dir($cfg, $ns);

try {
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $body = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($body)) {
            store_fail(400, 'bad-json');
        }
        if (isset($body['import'])) {
            dh_json(array('ok' => true, 'imported' => store_import($dir, $body['import'])));
        }
        dh_json(array('ok' => true, 'applied' => store_apply($dir, isset($body['ops']) ? $body['ops'] : null)));
    }
    dh_json(array('ok' => true, 'empty' => store_is_empty($dir), 'stores' => store_all($dir)));
} catch (InvalidArgumentException $e) {
    store_fail(400, $e->getMessage());
} catch (Exception $e) {
    store_fail(500, $e->getMessage());
}
