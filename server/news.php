<?php
// Google News RSS (free, no key).

function news_feed_url($topic, $cfg)
{
    $q = 'hl=' . rawurlencode($cfg['news_hl']) . '&gl=' . rawurlencode($cfg['news_gl']) . '&ceid=' . rawurlencode($cfg['news_ceid']);
    $topic = trim((string) $topic);
    if ($topic === '') {
        return 'https://news.google.com/rss?' . $q;
    }
    return 'https://news.google.com/rss/search?q=' . rawurlencode($topic) . '&' . $q;
}

function news_parse_rss($xml, $limit = 10)
{
    $prev = libxml_use_internal_errors(true);
    $doc = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NOCDATA);
    libxml_use_internal_errors($prev);
    if ($doc === false || !isset($doc->channel)) {
        throw new Exception('could not parse news feed');
    }
    $items = array();
    foreach ($doc->channel->item as $item) {
        $title = trim((string) $item->title);
        $source = isset($item->source) ? trim((string) $item->source) : '';
        // Google News titles end with " - Source"; drop the duplicate suffix.
        if ($source !== '' && substr($title, -strlen(' - ' . $source)) === ' - ' . $source) {
            $title = substr($title, 0, -strlen(' - ' . $source));
        }
        $ts = strtotime((string) $item->pubDate);
        $sourceUrl = isset($item->source['url']) ? (string) $item->source['url'] : '';
        $items[] = array(
            'title' => $title,
            'link' => (string) $item->link,
            'source' => $source,
            'published' => $ts ? $ts * 1000 : null,
            'image' => news_rss_item_image($item),
            'sourceIcon' => news_source_icon($sourceUrl),
        );
        if (count($items) >= $limit) {
            break;
        }
    }
    return $items;
}
