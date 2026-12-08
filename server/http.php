<?php
// Outbound HTTP + small file cache for the brief APIs. PHP 7.4 compatible.

function dh_http_get($url, $timeout = 8)
{
    $ch = curl_init($url);
    curl_setopt_array($ch, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_USERAGENT => 'DailyHomepage/1.0 (+localhost)',
        CURLOPT_HTTPHEADER => array('Accept: application/json, application/rss+xml, application/xml, */*'),
    ));
    $body = curl_exec($ch);
    $err = curl_error($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false) {
        throw new Exception('network error: ' . $err);
    }
    if ($code < 200 || $code >= 300) {
        throw new Exception('upstream HTTP ' . $code);
    }
    return $body;
}

function dh_http_get_json($url, $timeout = 8)
{
    $data = json_decode(dh_http_get($url, $timeout), true);
    if (!is_array($data)) {
        throw new Exception('upstream returned invalid JSON');
    }
    return $data;
}

function dh_cache_dir()
{
    $dir = sys_get_temp_dir() . '/dailyhomepage-cache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir;
}

// Returns fresh cache, else calls $fn and caches it. If $fn fails and an old
// value exists, returns the old value with 'stale' => true. Rethrows otherwise.
function dh_cached($key, $ttl, $fn, $bypass = false)
{
    $file = dh_cache_dir() . '/' . sha1($key) . '.json';
    $cached = is_file($file) ? json_decode(@file_get_contents($file), true) : null;
    if (!$bypass && is_array($cached) && isset($cached['t']) && time() - $cached['t'] < $ttl) {
        return $cached['data'];
    }
    try {
        $data = call_user_func($fn);
        $data['fetchedAt'] = time() * 1000;
        @file_put_contents($file, json_encode(array('t' => time(), 'data' => $data)));
        return $data;
    } catch (Exception $e) {
        if (is_array($cached) && isset($cached['data'])) {
            $data = $cached['data'];
            $data['stale'] = true;
            $data['staleReason'] = $e->getMessage();
            return $data;
        }
        throw $e;
    }
}
