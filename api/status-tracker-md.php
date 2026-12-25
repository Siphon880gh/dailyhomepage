<?php
// Status Trackers Markdown sources (private/).
//   GET ?file=name.md    -> JSON { ok, file, markdown }
//   GET ?image=name.png  -> the image bytes (png, jpg, gif, webp) referenced by a Markdown file
//   GET (no params)      -> JSON { ok: true, file: null, markdown: null }
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/status_tracker_md.php';

$dir = dirname(__DIR__) . '/private';

if (isset($_GET['image'])) {
    $path = stm_resolve($dir, $_GET['image'], 'png|jpe?g|gif|webp');
    $type = $path === null ? null : stm_image_type($path);
    if ($path === null || $type === null) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'Not found';
        exit;
    }
    header('Content-Type: ' . $type);
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    header('Content-Length: ' . filesize($path));
    readfile($path);
    exit;
}

if (!isset($_GET['file'])) {
    dh_json(array('ok' => true, 'file' => null, 'markdown' => null));
}
dh_json(stm_read_markdown($dir, is_string($_GET['file']) ? $_GET['file'] : null));
