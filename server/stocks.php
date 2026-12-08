<?php
// Finnhub free-tier quotes: current price (today) vs previous close (yesterday).

function stocks_parse_symbols($raw)
{
    $out = array();
    foreach (preg_split('/[\s,]+/', strtoupper((string) $raw)) as $s) {
        if ($s !== '' && preg_match('/^[A-Z0-9.\-^=:]{1,15}$/', $s) && !in_array($s, $out, true)) {
            $out[] = $s;
        }
    }
    return array_slice($out, 0, 15);
}

function stocks_quote_row($symbol, $q)
{
    if (!is_array($q) || empty($q['c']) || empty($q['pc'])) {
        return array('symbol' => $symbol, 'ok' => false, 'error' => 'unknown symbol or no data');
    }
    $change = $q['c'] - $q['pc'];
    return array(
        'symbol' => $symbol,
        'ok' => true,
        'current' => round($q['c'], 2),
        'prevClose' => round($q['pc'], 2),
        'change' => round($change, 2),
        'changePct' => round($change / $q['pc'] * 100, 2),
        'time' => isset($q['t']) ? (int) $q['t'] * 1000 : null,
    );
}

function stocks_fetch($symbols, $key, $bypass = false)
{
    $rows = array();
    foreach ($symbols as $s) {
        try {
            $rows[] = dh_cached('quote|' . $s, 60, function () use ($s, $key) {
                $q = dh_http_get_json('https://finnhub.io/api/v1/quote?symbol=' . rawurlencode($s) . '&token=' . rawurlencode($key));
                return stocks_quote_row($s, $q);
            }, $bypass);
        } catch (Exception $e) {
            $msg = $e->getMessage();
            if (strpos($msg, 'HTTP 401') !== false || strpos($msg, 'HTTP 403') !== false) {
                return array('ok' => false, 'error' => 'invalid_key');
            }
            $rows[] = array('symbol' => $s, 'ok' => false, 'error' => $msg);
        }
    }
    return array('ok' => true, 'quotes' => $rows, 'fetchedAt' => time() * 1000);
}
