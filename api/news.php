<?php
// GET ?topic=optional -> { ok, topic, items:[{ title, link, source, published }], fetchedAt, stale? } | { ok:false, error }
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/http.php';
require_once dirname(__DIR__) . '/server/news.php';

$cfg = dh_config();
$topic = isset($_GET['topic']) ? substr(trim($_GET['topic']), 0, 100) : '';
try {
    dh_json(dh_cached('news2|' . strtolower($topic) . '|' . $cfg['news_ceid'], 900, function () use ($topic, $cfg) {
        return array('ok' => true, 'topic' => $topic, 'items' => news_parse_rss(dh_http_get(news_feed_url($topic, $cfg)), 30));
    }));
} catch (Exception $e) {
    dh_json(array('ok' => false, 'error' => $e->getMessage()));
}
