<?php
// News thumbnails: find each story's og:image (resolving Google News redirect links
// through batchexecute), cached per article for 24h, misses included. PHP 7.4, curl only.

define('NEWS_UA', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
define('NEWS_IMAGE_TTL', 86400);
define('NEWS_IMAGE_LOOKUP_LIMIT', 10);
define('NEWS_IMAGE_BUDGET', 6.0); // seconds for all lookups in one request

// Google News article id from a news.google.com/rss/articles/<id> or /articles/<id> link, or null.
function news_google_article_id($link)
{
    if (preg_match('#^https?://news\.google\.com/(?:rss/)?articles/([A-Za-z0-9_\-]+)#', (string) $link, $m)) {
        return $m[1];
    }
    return null;
}

// Old-style Google News ids are base64 protobuf containing the publisher URL in plain text.
// Returns that URL, or null for the newer encoded ids (which need batchexecute).
function news_decode_article_id($id)
{
    $b = base64_decode(strtr((string) $id, '-_', '+/'), false);
    if ($b === false) {
        return null;
    }
    if (preg_match('#https?://[^\x00-\x20"<>]+#', $b, $m)) {
        $url = $m[0];
        // Trailing protobuf bytes can follow the URL; cut at the first non-URL char.
        if (preg_match('#^https?://[A-Za-z0-9\-._~:/?\#\[\]@!$&\'()*+,;=%]+#', $url, $mm)) {
            return $mm[0];
        }
    }
    return null;
}

// Signature + timestamp embedded in the Google News article page, needed by batchexecute.
function news_parse_decode_params($html)
{
    if (preg_match('/data-n-a-sg="([^"]+)"/', $html, $sg) && preg_match('/data-n-a-ts="(\d+)"/', $html, $ts)) {
        return array('sg' => $sg[1], 'ts' => $ts[1]);
    }
    return null;
}

function news_batchexecute_body($id, $ts, $sg)
{
    $inner = '["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"'
        . $id . '",' . (int) $ts . ',"' . $sg . '"]';
    $freq = json_encode(array(array(array('Fbv4je', $inner, null, 'generic'))));
    return 'f.req=' . urlencode($freq);
}

// Publisher URL from a batchexecute response, or null.
function news_parse_batchexecute($body)
{
    foreach (explode("\n", (string) $body) as $line) {
        if (strpos($line, 'garturlres') === false) {
            continue;
        }
        $outer = json_decode($line, true);
        if (!is_array($outer)) {
            continue;
        }
        foreach ($outer as $row) {
            if (is_array($row) && isset($row[2]) && is_string($row[2])) {
                $inner = json_decode($row[2], true);
                if (is_array($inner) && isset($inner[1]) && is_string($inner[1]) && preg_match('#^https?://#', $inner[1])) {
                    return $inner[1];
                }
            }
        }
    }
    return null;
}

// og:image / twitter:image from article HTML, made absolute against $baseUrl. Null if none.
function news_extract_og_image($html, $baseUrl)
{
    $html = substr((string) $html, 0, 400000);
    $patterns = array(
        '/<meta[^>]+(?:property|name)\s*=\s*["\']og:image(?::url|:secure_url)?["\'][^>]*>/i',
        '/<meta[^>]+(?:property|name)\s*=\s*["\']twitter:image(?::src)?["\'][^>]*>/i',
    );
    foreach ($patterns as $p) {
        if (preg_match_all($p, $html, $tags)) {
            foreach ($tags[0] as $tag) {
                if (preg_match('/\bcontent\s*=\s*["\']([^"\']+)["\']/i', $tag, $m)) {
                    $url = news_absolute_url(html_entity_decode(trim($m[1]), ENT_QUOTES, 'UTF-8'), $baseUrl);
                    if ($url !== null) {
                        return $url;
                    }
                }
            }
        }
    }
    // content attribute before property attribute
    if (preg_match_all('/<meta[^>]+content\s*=\s*["\']([^"\']+)["\'][^>]*(?:property|name)\s*=\s*["\'](?:og:image|twitter:image)["\'][^>]*>/i', $html, $m)) {
        $url = news_absolute_url(html_entity_decode(trim($m[1][0]), ENT_QUOTES, 'UTF-8'), $baseUrl);
        if ($url !== null) {
            return $url;
        }
    }
    return null;
}

function news_absolute_url($url, $baseUrl)
{
    if ($url === '') {
        return null;
    }
    if (preg_match('#^https?://#i', $url)) {
        return $url;
    }
    $b = parse_url((string) $baseUrl);
    if (!$b || empty($b['host'])) {
        return null;
    }
    $scheme = isset($b['scheme']) ? $b['scheme'] : 'https';
    if (strpos($url, '//') === 0) {
        return $scheme . ':' . $url;
    }
    $origin = $scheme . '://' . $b['host'] . (isset($b['port']) ? ':' . $b['port'] : '');
    if ($url[0] === '/') {
        return $origin . $url;
    }
    $path = isset($b['path']) ? $b['path'] : '/';
    $dir = substr($path, 0, strrpos($path, '/') + 1);
    $segments = array();
    foreach (explode('/', $dir . $url) as $seg) {
        if ($seg === '..') {
            array_pop($segments);
        } elseif ($seg !== '.') {
            $segments[] = $seg;
        }
    }
    return $origin . implode('/', $segments);
}

// Image already present in the RSS item (media:content, media:thumbnail, enclosure, <img> in description).
function news_rss_item_image($item)
{
    $media = $item->children('http://search.yahoo.com/mrss/');
    foreach (array('content', 'thumbnail') as $tag) {
        if (isset($media->$tag)) {
            foreach ($media->$tag as $m) {
                $u = (string) $m['url'];
                if ($u !== '') {
                    return $u;
                }
            }
        }
    }
    if (isset($item->enclosure) && stripos((string) $item->enclosure['type'], 'image') === 0) {
        return (string) $item->enclosure['url'];
    }
    $desc = (string) $item->description;
    if (preg_match('/<img[^>]+src=["\']([^"\']+)["\']/i', $desc, $m)) {
        return html_entity_decode($m[1], ENT_QUOTES, 'UTF-8');
    }
    return null;
}

function news_source_icon($sourceUrl)
{
    $host = parse_url((string) $sourceUrl, PHP_URL_HOST);
    if (!$host) {
        return null;
    }
    return 'https://www.google.com/s2/favicons?domain=' . rawurlencode($host) . '&sz=64';
}

function news_image_cache_file($link)
{
    return dh_cache_dir() . '/newsimg-' . sha1($link) . '.json';
}

// Cached lookup: array('image' => url|null) or null if not cached / expired.
function news_image_cache_get($link)
{
    $f = news_image_cache_file($link);
    if (!is_file($f)) {
        return null;
    }
    $c = json_decode(@file_get_contents($f), true);
    if (!is_array($c) || !isset($c['t']) || time() - $c['t'] > NEWS_IMAGE_TTL) {
        return null;
    }
    return array('image' => isset($c['image']) ? $c['image'] : null);
}

function news_image_cache_set($link, $image)
{
    @file_put_contents(news_image_cache_file($link), json_encode(array('t' => time(), 'image' => $image)));
}

function news_curl_handle($url, $deadline, $post = null, $maxBytes = 0)
{
    $ch = curl_init($url);
    $opts = array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 5,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT_MS => max(500, min(3000, (int) (($deadline - microtime(true)) * 1000))),
        CURLOPT_USERAGENT => NEWS_UA,
        CURLOPT_ENCODING => '',
        CURLOPT_HTTPHEADER => array('Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language: en-US,en;q=0.9'),
    );
    if ($post !== null) {
        $opts[CURLOPT_POST] = true;
        $opts[CURLOPT_POSTFIELDS] = $post;
        $opts[CURLOPT_HTTPHEADER][] = 'Content-Type: application/x-www-form-urlencoded;charset=UTF-8';
    }
    if ($maxBytes > 0) {
        $opts[CURLOPT_RANGE] = '0-' . ($maxBytes - 1); // og/twitter tags live in <head>
    }
    curl_setopt_array($ch, $opts);
    return $ch;
}

// Run handles in parallel until done or $deadline. Returns array of bodies (false on failure), keyed like $handles.
function news_curl_multi_run($handles, $deadline)
{
    $out = array();
    if (!$handles) {
        return $out;
    }
    if (!function_exists('curl_multi_init')) {
        foreach ($handles as $k => $ch) {
            $out[$k] = microtime(true) < $deadline ? curl_exec($ch) : false;
            curl_close($ch);
        }
        return $out;
    }
    $mh = curl_multi_init();
    foreach ($handles as $ch) {
        curl_multi_add_handle($mh, $ch);
    }
    do {
        $status = curl_multi_exec($mh, $running);
        if ($running) {
            curl_multi_select($mh, 0.2);
        }
    } while ($running && $status === CURLM_OK && microtime(true) < $deadline);
    foreach ($handles as $k => $ch) {
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $body = curl_multi_getcontent($ch);
        $out[$k] = ($code >= 200 && $code < 300 && is_string($body)) ? $body : false;
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
    curl_multi_close($mh);
    return $out;
}

// Fill in $items[i]['image'] for the first NEWS_IMAGE_LOOKUP_LIMIT items, using the cache and
// parallel network lookups within a time budget. Items left unresolved are not cached as misses
// when the budget ran out, so later requests can retry them.
function news_add_images(&$items)
{
    $deadline = microtime(true) + NEWS_IMAGE_BUDGET;
    $todo = array();
    foreach ($items as $i => $it) {
        if ($i >= NEWS_IMAGE_LOOKUP_LIMIT) {
            break;
        }
        if (!empty($it['image'])) {
            continue; // from the RSS item itself
        }
        $c = news_image_cache_get($it['link']);
        if ($c !== null) {
            $items[$i]['image'] = $c['image'];
            continue;
        }
        $todo[$i] = $it['link'];
    }
    if (!$todo) {
        return;
    }

    // Step 1: resolve publisher URLs. Direct-decode old ids; fetch Google article pages for the rest.
    $resolved = array();
    $needPage = array();
    foreach ($todo as $i => $link) {
        $id = news_google_article_id($link);
        if ($id === null) {
            $resolved[$i] = $link; // already a publisher link
            continue;
        }
        $direct = news_decode_article_id($id);
        if ($direct !== null) {
            $resolved[$i] = $direct;
            continue;
        }
        $needPage[$i] = $id;
    }
    $handles = array();
    foreach ($needPage as $i => $id) {
        $handles[$i] = news_curl_handle('https://news.google.com/rss/articles/' . $id, $deadline);
    }
    $pages = news_curl_multi_run($handles, $deadline);

    $needBatch = array();
    foreach ($needPage as $i => $id) {
        $params = isset($pages[$i]) && $pages[$i] !== false ? news_parse_decode_params($pages[$i]) : null;
        if ($params) {
            $needBatch[$i] = news_batchexecute_body($id, $params['ts'], $params['sg']);
        }
    }
    $handles = array();
    foreach ($needBatch as $i => $body) {
        $handles[$i] = news_curl_handle('https://news.google.com/_/DotsSplashUi/data/batchexecute', $deadline, $body);
    }
    foreach (news_curl_multi_run($handles, $deadline) as $i => $body) {
        $url = $body !== false ? news_parse_batchexecute($body) : null;
        if ($url !== null) {
            $resolved[$i] = $url;
        }
    }

    // Step 2: fetch publisher pages and extract og:image.
    $handles = array();
    foreach ($resolved as $i => $url) {
        $handles[$i] = news_curl_handle($url, $deadline, null, 200000);
    }
    $articles = news_curl_multi_run($handles, $deadline);
    $timedOut = microtime(true) >= $deadline;
    foreach ($todo as $i => $link) {
        $image = null;
        $fetched = isset($articles[$i]) && $articles[$i] !== false;
        if ($fetched) {
            $image = news_extract_og_image($articles[$i], $resolved[$i]);
        }
        $items[$i]['image'] = $image;
        // Cache hits and definite misses; skip items we never got to because time ran out.
        if ($image !== null || $fetched || (!$timedOut && isset($resolved[$i]))) {
            news_image_cache_set($link, $image);
        }
    }
}
