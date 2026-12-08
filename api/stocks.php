<?php
// GET ?symbols=AAPL,MSFT -> { ok:true, quotes:[{ symbol, ok, current, prevClose, change, changePct } | { symbol, ok:false, error }] }
// GET &refresh=1 -> skip the 60s server cache (manual refresh)
//                         | { ok:false, error:"missing_key" | "invalid_key" | "no_symbols" }
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/http.php';
require_once dirname(__DIR__) . '/server/stocks.php';

$key = dh_config()['finnhub_key'];
$symbols = stocks_parse_symbols(isset($_GET['symbols']) ? $_GET['symbols'] : '');
if ($key === '') {
    dh_json(array('ok' => false, 'error' => 'missing_key'));
}
if (!$symbols) {
    dh_json(array('ok' => false, 'error' => 'no_symbols'));
}
$bypass = isset($_GET['refresh']) && $_GET['refresh'] === '1';
dh_json(stocks_fetch($symbols, $key, $bypass));
