<?php
// Access check for the data endpoints. PHP 7.4 compatible.
// On this Mac (loopback address and a localhost host name) no token is needed.
// Anywhere else the request must send header X-Weng-Token equal to DATA_TOKEN in .env;
// with no DATA_TOKEN set, remote access is refused.

function dh_is_local_request($server)
{
    $addr = isset($server['REMOTE_ADDR']) ? $server['REMOTE_ADDR'] : '';
    $host = isset($server['HTTP_HOST']) ? strtolower(preg_replace('/:\d+$/', '', $server['HTTP_HOST'])) : '';
    $loopback = $addr === '127.0.0.1' || $addr === '::1' || strpos($addr, '127.') === 0;
    $localName = in_array($host, array('localhost', '127.0.0.1', '[::1]'), true) || substr($host, -10) === '.localhost';
    return $loopback && $localName;
}

// Returns null when allowed, or array(httpCode, reason).
function dh_access_error($server, $token)
{
    if (dh_is_local_request($server)) {
        return null;
    }
    if ($token === '') {
        return array(403, 'not-configured');
    }
    $sent = isset($server['HTTP_X_WENG_TOKEN']) ? (string) $server['HTTP_X_WENG_TOKEN'] : '';
    if ($sent === '' ) {
        return array(401, 'token-required');
    }
    if (!hash_equals($token, $sent)) {
        return array(401, 'token-rejected');
    }
    return null;
}
