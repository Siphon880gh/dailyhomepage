<?php
// Chrome history lookup (decision 4). PHP 7.4 compatible.
// Chrome stores times as microseconds since 1601-01-01 UTC.

define('DH_CHROME_EPOCH_OFFSET_MS', 11644473600000);

function chrome_time_to_ms($t)
{
    $t = (float) $t;
    if ($t <= 0) {
        return null;
    }
    return (int) (floor($t / 1000) - DH_CHROME_EPOCH_OFFSET_MS);
}

function history_host($url)
{
    $host = strtolower((string) parse_url($url, PHP_URL_HOST));
    return preg_replace('/^www\./', '', $host);
}

// A history URL matches a tracked URL when hosts match (ignoring www.) and the
// history path starts with the tracked path (tracked "/" matches the whole site).
function history_url_matches($target, $candidate)
{
    $th = history_host($target);
    if ($th === '' || $th !== history_host($candidate)) {
        return false;
    }
    $tp = rtrim((string) parse_url($target, PHP_URL_PATH), '/');
    if ($tp === '') {
        return true;
    }
    $cp = rtrim((string) parse_url($candidate, PHP_URL_PATH), '/');
    return strtolower($cp) === strtolower($tp) || stripos($cp . '/', $tp . '/') === 0;
}

function history_status($path)
{
    if (!class_exists('SQLite3')) {
        return array('available' => false, 'reason' => 'PHP sqlite3 extension missing');
    }
    if (!is_file($path)) {
        return array('available' => false, 'reason' => 'Chrome history file not found');
    }
    if (!is_readable($path)) {
        // Typically macOS privacy (TCC): the web server needs Full Disk Access.
        return array('available' => false, 'reason' => 'macOS blocked access; give MAMP Full Disk Access');
    }
    return array('available' => true);
}

// $targets: list of array('id' => ..., 'url' => ...). Returns status + results map id => ms|null.
function history_lookup($path, $targets)
{
    $status = history_status($path);
    if (!$status['available']) {
        return $status + array('results' => new stdClass());
    }
    $tmp = tempnam(sys_get_temp_dir(), 'dh-history-');
    $results = array();
    try {
        // Chrome keeps the file locked while running, so read a copy.
        if (!@copy($path, $tmp)) {
            return array('available' => false, 'reason' => 'could not copy Chrome history', 'results' => new stdClass());
        }
        $db = new SQLite3($tmp, SQLITE3_OPEN_READONLY);
        $db->enableExceptions(true);
        $stmt = $db->prepare('SELECT url, last_visit_time FROM urls WHERE url LIKE :a OR url LIKE :b');
        foreach ($targets as $t) {
            $id = isset($t['id']) ? (string) $t['id'] : '';
            $url = isset($t['url']) ? (string) $t['url'] : '';
            $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
            if ($scheme !== 'http' && $scheme !== 'https') {
                continue;
            }
            $host = history_host($url);
            if ($id === '' || $host === '') {
                continue;
            }
            $stmt->reset();
            $stmt->bindValue(':a', '%://' . $host . '%', SQLITE3_TEXT);
            $stmt->bindValue(':b', '%://www.' . $host . '%', SQLITE3_TEXT);
            $res = $stmt->execute();
            $best = null;
            while ($row = $res->fetchArray(SQLITE3_ASSOC)) {
                if (history_url_matches($url, $row['url'])) {
                    $ms = chrome_time_to_ms($row['last_visit_time']);
                    if ($ms !== null && ($best === null || $ms > $best)) {
                        $best = $ms;
                    }
                }
            }
            $results[$id] = $best;
        }
        $db->close();
    } catch (Exception $e) {
        return array('available' => false, 'reason' => 'could not read Chrome history: ' . $e->getMessage(), 'results' => new stdClass());
    } finally {
        @unlink($tmp);
    }
    return array('available' => true, 'results' => $results ? $results : new stdClass());
}
