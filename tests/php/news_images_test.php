<?php
require_once dirname(__DIR__, 2) . '/server/http.php';
require_once dirname(__DIR__, 2) . '/server/news.php';
require_once dirname(__DIR__, 2) . '/server/news_images.php';

function news_fixture($name)
{
    return file_get_contents(__DIR__ . '/fixtures/news/' . $name);
}

test('news image: og:image preferred, entities decoded', function () {
    eq(news_extract_og_image(news_fixture('og.html'), 'https://example.com/a/b'), 'https://cdn.example.com/img/hero.jpg?w=1200&h=630');
});

test('news image: twitter:image fallback, root-relative made absolute', function () {
    eq(news_extract_og_image(news_fixture('twitter.html'), 'https://www.example.com/news/story'), 'https://www.example.com/images/tw.png');
});

test('news image: relative and protocol-relative URLs', function () {
    eq(news_extract_og_image(news_fixture('relative.html'), 'https://www.example.com/news/2026/story'), 'https://www.example.com/news/media/photo.jpg');
    eq(news_extract_og_image(news_fixture('protocol-relative.html'), 'https://www.example.com/x'), 'https://img.example.com/p.jpg');
});

test('news image: none found returns null', function () {
    eq(news_extract_og_image(news_fixture('none.html'), 'https://www.example.com/x'), null);
});

test('news url resolution: google article id, decode params, batchexecute response', function () {
    eq(news_google_article_id('https://news.google.com/rss/articles/CBMiW0FVX3lxTE5?oc=5'), 'CBMiW0FVX3lxTE5');
    eq(news_google_article_id('https://www.bbc.com/news/articles/abc'), null);
    eq(news_parse_decode_params(news_fixture('gnews-article.html')), array('sg' => 'AcrgZTBC3aaZA2e1_z8g8qLT8Vie', 'ts' => '1796804570'));
    eq(news_parse_decode_params('<html>consent</html>'), null);
    eq(news_parse_batchexecute(news_fixture('batchexecute.txt')), 'https://www.bbc.com/news/articles/abc123');
    eq(news_parse_batchexecute(news_fixture('batchexecute-error.txt')), null);
    $body = news_batchexecute_body('CBMiABC', '123', 'SG');
    ok(strpos(urldecode($body), 'CBMiABC') !== false, 'batchexecute body carries id, ts, sg');
});

test('news url resolution: old-style base64 ids contain the publisher URL', function () {
    $id = rtrim(strtr(base64_encode("\x08\x13\x22" . 'https://example.com/old-story'), '+/', '-_'), '=');
    eq(news_decode_article_id($id), 'https://example.com/old-story');
    eq(news_decode_article_id('CBMiW0FVX3lxTE5nVXltWXdnZFFPOUlWS2ZlcDVq'), null);
});

test('news: source favicon from <source url>', function () {
    eq(news_source_icon('https://www.bbc.com'), 'https://www.google.com/s2/favicons?domain=www.bbc.com&sz=64');
    eq(news_source_icon(''), null);
});
