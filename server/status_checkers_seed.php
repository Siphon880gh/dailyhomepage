<?php
// Private Status Checkers seed (RDH-6). private/status-checkers.json is gitignored and never
// served directly; api/status-checkers-seed.php returns its parsed contents plus a content hash
// so the browser re-imports only when the file changes.

function scs_seed_read($path)
{
    if (!is_file($path) || !is_readable($path)) {
        return array('ok' => true, 'hash' => null, 'seed' => null);
    }
    $raw = file_get_contents($path);
    $data = json_decode($raw, true);
    if (!is_array($data) || !isset($data['items']) || !is_array($data['items'])) {
        return array('ok' => false, 'error' => 'private/status-checkers.json is not valid (needs an "items" list)', 'hash' => null, 'seed' => null);
    }
    return array(
        'ok' => true,
        'hash' => sha1($raw),
        'seed' => array(
            'categories' => isset($data['categories']) && is_array($data['categories']) ? array_values($data['categories']) : array(),
            'items' => array_values($data['items']),
        ),
    );
}
