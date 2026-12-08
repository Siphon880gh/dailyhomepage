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

// Fetch up to $days recent daily closes for a symbol. Returns [] on any error.
function stocks_candle_history($symbol, $key, $days = 8)
{
    try {
        $to   = time();
        $from = $to - 20 * 86400; // 20 calendar days covers ~14 trading days
        $url  = 'https://finnhub.io/api/v1/stock/candle?symbol=' . rawurlencode($symbol)
              . '&resolution=D&from=' . $from . '&to=' . $to . '&token=' . rawurlencode($key);
        $data = dh_http_get_json($url);
        if (!is_array($data) || (isset($data['s']) && $data['s'] !== 'ok') || empty($data['t'])) {
            return array();
        }
        $count  = min(count($data['t']), count($data['c']));
        $result = array();
        for ($i = max(0, $count - $days); $i < $count; $i++) {
            $result[] = array('t' => (int) $data['t'][$i] * 1000, 'c' => round((float) $data['c'][$i], 2));
        }
        return $result;
    } catch (Exception $e) {
        return array();
    }
}

function stocks_fetch($symbols, $key, $bypass = false)
{
    $rows = array();
    foreach ($symbols as $s) {
        try {
            $quote = dh_cached('quote|' . $s, 60, function () use ($s, $key) {
                $q = dh_http_get_json('https://finnhub.io/api/v1/quote?symbol=' . rawurlencode($s) . '&token=' . rawurlencode($key));
                return stocks_quote_row($s, $q);
            }, $bypass);
            // Daily candles cached for 1 hour (daily resolution doesn't need frequent refresh).
            $history = dh_cached('candles|' . $s, 3600, function () use ($s, $key) {
                return stocks_candle_history($s, $key);
            }, $bypass);
            if ($quote['ok']) {
                $quote['closeHistory'] = $history;
            }
            $rows[] = $quote;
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
