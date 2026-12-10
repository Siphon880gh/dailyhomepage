<?php
// File storage for the app's data (replaces IndexedDB as the source of truth). PHP 7.4 compatible.
// Layout: <data dir>/<store>.json.php holds { "<id>": row, ... } for one store, after a first line that
// exits, so a web request for the file itself shows nothing even where .htaccess is ignored (nginx).
// Writes take an exclusive lock on <data dir>/.lock and replace files atomically (temp file + rename).

function store_names()
{
    return array('settings', 'links', 'sites', 'notes', 'decks', 'cards', 'learning', 'habits', 'habitLogs');
}

function store_key_field($store)
{
    return $store === 'settings' ? 'key' : 'id';
}

function store_valid_name($store)
{
    return is_string($store) && in_array($store, store_names(), true);
}

// The data folder. DATA_DIR in .env overrides the default <app>/data. A namespace (letters, digits, dash)
// selects a subfolder; the smoke test uses one so it never touches real data.
function store_dir($cfg, $ns = '')
{
    $dir = isset($cfg['data_dir']) && $cfg['data_dir'] !== '' ? $cfg['data_dir'] : dirname(__DIR__) . '/data';
    $dir = rtrim($dir, '/');
    if ($ns !== '') {
        $dir .= '/ns-' . $ns;
    }
    return $dir;
}

function store_valid_ns($ns)
{
    return is_string($ns) && preg_match('/^[a-z0-9-]{1,32}$/', $ns) === 1;
}

function store_ensure_dir($dir)
{
    if (!is_dir($dir) && !@mkdir($dir, 0770, true) && !is_dir($dir)) {
        throw new RuntimeException('Cannot create the data folder');
    }
    if (!is_writable($dir)) {
        throw new RuntimeException('The data folder is not writable');
    }
}

define('STORE_GUARD', "<?php http_response_code(404); exit; ?>\n");

function store_file($dir, $store)
{
    return $dir . '/' . $store . '.json.php';
}

function store_read($dir, $store)
{
    $file = store_file($dir, $store);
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

function store_write($dir, $store, $rows)
{
    $file = store_file($dir, $store);
    $tmp = $file . '.' . getmypid() . '.tmp';
    $json = json_encode((object) $rows, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false || file_put_contents($tmp, STORE_GUARD . $json) === false) {
        @unlink($tmp);
        throw new RuntimeException('Cannot write ' . $store);
    }
    @chmod($tmp, 0660);
    if (!rename($tmp, $file)) {
        @unlink($tmp);
        throw new RuntimeException('Cannot save ' . $store);
    }
}

// Runs $fn while holding the folder's write lock.
function store_locked($dir, $fn)
{
    store_ensure_dir($dir);
    $lock = fopen($dir . '/.lock', 'c');
    if (!$lock) {
        throw new RuntimeException('Cannot lock the data folder');
    }
    flock($lock, LOCK_EX);
    try {
        return call_user_func($fn);
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

// Every store as a list of rows: { store: [row, ...] }.
function store_all($dir)
{
    $out = array();
    foreach (store_names() as $s) {
        $out[$s] = array_values(store_read($dir, $s));
    }
    return $out;
}

function store_is_empty($dir)
{
    foreach (store_names() as $s) {
        if (count(store_read($dir, $s))) {
            return false;
        }
    }
    return true;
}

// Applies [{ op: 'put', store, value } | { op: 'delete', store, id }] in order. Returns the count applied.
function store_apply($dir, $ops)
{
    if (!is_array($ops)) {
        throw new InvalidArgumentException('ops must be a list');
    }
    $byStore = array();
    foreach ($ops as $op) {
        if (!is_array($op) || !isset($op['op']) || !isset($op['store']) || !store_valid_name($op['store'])) {
            throw new InvalidArgumentException('bad op');
        }
        $s = $op['store'];
        $field = store_key_field($s);
        if ($op['op'] === 'put') {
            if (!isset($op['value']) || !is_array($op['value']) || !isset($op['value'][$field]) || !is_scalar($op['value'][$field])) {
                throw new InvalidArgumentException('put needs a value with ' . $field);
            }
        } elseif ($op['op'] === 'delete') {
            if (!isset($op['id']) || !is_scalar($op['id'])) {
                throw new InvalidArgumentException('delete needs an id');
            }
        } else {
            throw new InvalidArgumentException('unknown op');
        }
        $byStore[$s] = true;
    }
    return store_locked($dir, function () use ($dir, $ops, $byStore) {
        $rows = array();
        foreach (array_keys($byStore) as $s) {
            $rows[$s] = store_read($dir, $s);
        }
        foreach ($ops as $op) {
            $s = $op['store'];
            if ($op['op'] === 'put') {
                $rows[$s][(string) $op['value'][store_key_field($s)]] = $op['value'];
            } else {
                unset($rows[$s][(string) $op['id']]);
            }
        }
        foreach ($rows as $s => $r) {
            store_write($dir, $s, $r);
        }
        return count($ops);
    });
}

// One-time import of a browser's IndexedDB data: { store: [row, ...] }. Refused unless the files are empty.
function store_import($dir, $stores)
{
    if (!is_array($stores)) {
        throw new InvalidArgumentException('stores must be an object');
    }
    return store_locked($dir, function () use ($dir, $stores) {
        if (!store_is_empty($dir)) {
            return false;
        }
        foreach ($stores as $s => $list) {
            if (!store_valid_name($s) || !is_array($list)) {
                continue;
            }
            $field = store_key_field($s);
            $rows = array();
            foreach ($list as $row) {
                if (is_array($row) && isset($row[$field]) && is_scalar($row[$field])) {
                    $rows[(string) $row[$field]] = $row;
                }
            }
            store_write($dir, $s, $rows);
        }
        return true;
    });
}
