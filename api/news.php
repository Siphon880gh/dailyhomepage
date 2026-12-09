<?php
// GET ?topic=optional -> { ok, topic, items:[{ title, link, source, published, image, sourceIcon }], fetchedAt, stale? } | { ok:false, error }
// image is the article's og:image (null if none found); sourceIcon is the publisher favicon.
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/http.php';
require_once dirname(__DIR__) . '/server/news.php';
require_once dirname(__DIR__) . '/server/news_images.php';

$cfg = dh_config();
$topic = isset($_GET['topic']) ? substr(trim($_GET['topic']), 0, 100) : '';
try {
    $data = dh_cached('news3|' . strtolower($topic) . '|' . $cfg['news_ceid'], 900, function () use ($topic, $cfg) {
        return array('ok' => true, 'topic' => $topic, 'items' => news_parse_rss(dh_http_get(news_feed_url($topic, $cfg)), 30));
    });
    // Thumbnails: per-article cache (24h), looked up outside the feed cache so later requests fill in misses.
    if (isset($data['items']) && is_array($data['items'])) {
        news_add_images($data['items']);
    }
    dh_json($data);
} catch (Exception $e) {
    dh_json(array('ok' => false, 'error' => $e->getMessage()));
}
