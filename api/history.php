<?php
// GET  -> { available, reason? }               (status only)
// POST -> { available, reason?, results: { id: lastVisitMs|null } }  body: { targets: [{ id, url }] }
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/history.php';

$cfg = dh_config();
$path = $cfg['chrome_history_path'];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true);
    $targets = (is_array($body) && isset($body['targets']) && is_array($body['targets'])) ? array_slice($body['targets'], 0, 200) : array();
    dh_json(history_lookup($path, $targets));
}
dh_json(history_status($path));
