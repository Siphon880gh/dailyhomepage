<?php
// Prototype file sync: one snapshot of this browser's IndexedDB + localStorage, saved to a server file
// so a single user can carry the prototype's browser-local data to other browsers/devices.
// The snapshot lives at <data dir>/prototype-sync.json.php (data/ is gitignored and blocked from the web),
// after the same guard line the other data/*.json.php files use. PHP 7.4 compatible.

require_once __DIR__ . '/store.php';

define('PROTOTYPE_SYNC_MAX_BYTES', 8 * 1024 * 1024);

function prototype_sync_file($dir)
{
    return $dir . '/prototype-sync.json.php';
}

// A JSON object decoded with assoc=true: an array whose keys are not 0..n-1 (an empty array counts).
function prototype_sync_is_object($v)
{
    if (!is_array($v)) {
        return false;
    }
    if ($v === array()) {
        return true;
    }
    return array_keys($v) !== range(0, count($v) - 1);
}

// Checks { indexedDB: { store: [row, ...] }, localStorage: { key: string } }.
// Returns null when valid, or an error code.
function prototype_sync_validate($payload)
{
    if (!prototype_sync_is_object($payload)) {
        return 'bad-payload';
    }
    if (!isset($payload['indexedDB']) || !prototype_sync_is_object($payload['indexedDB'])) {
        return 'bad-indexeddb';
    }
    foreach ($payload['indexedDB'] as $store => $rows) {
        if (!is_string($store) || !is_array($rows) || ($rows !== array() && array_keys($rows) !== range(0, count($rows) - 1))) {
            return 'bad-indexeddb';
        }
    }
    if (!isset($payload['localStorage']) || !prototype_sync_is_object($payload['localStorage'])) {
        return 'bad-localstorage';
    }
    foreach ($payload['localStorage'] as $k => $v) {
        if (!is_string($k) || !is_string($v)) {
            return 'bad-localstorage';
        }
    }
    return null;
}

// -> { exists, savedAt, payload } (payload null when missing or unreadable).
function prototype_sync_read($dir)
{
    $file = prototype_sync_file($dir);
    $none = array('exists' => false, 'savedAt' => null, 'payload' => null);
    if (!is_file($file)) {
        return $none;
    }
    $text = (string) file_get_contents($file);
    if (strpos($text, STORE_GUARD) === 0) {
        $text = substr($text, strlen(STORE_GUARD));
    }
    $data = json_decode($text, true);
    if (!is_array($data) || !isset($data['payload']) || prototype_sync_validate($data['payload']) !== null) {
        return $none;
    }
    return array(
        'exists' => true,
        'savedAt' => isset($data['savedAt']) && is_string($data['savedAt']) ? $data['savedAt'] : null,
        'payload' => $data['payload'],
    );
}

// Writes the snapshot atomically (temp file + rename) under the data folder lock. Returns savedAt.
function prototype_sync_write($dir, $payload)
{
    $savedAt = gmdate('Y-m-d\TH:i:s\Z');
    $doc = array(
        'savedAt' => $savedAt,
        'payload' => array(
            'indexedDB' => (object) $payload['indexedDB'],
            'localStorage' => (object) $payload['localStorage'],
        ),
    );
    $json = json_encode($doc, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        throw new InvalidArgumentException('bad-payload');
    }
    store_locked($dir, function () use ($dir, $json) {
        $file = prototype_sync_file($dir);
        $tmp = $file . '.' . getmypid() . '.tmp';
        if (file_put_contents($tmp, STORE_GUARD . $json) === false) {
            @unlink($tmp);
            throw new RuntimeException('Cannot write the sync file');
        }
        @chmod($tmp, 0660);
        if (!rename($tmp, $file)) {
            @unlink($tmp);
            throw new RuntimeException('Cannot save the sync file');
        }
        return true;
    });
    return $savedAt;
}
