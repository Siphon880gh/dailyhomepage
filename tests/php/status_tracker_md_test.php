<?php
require_once dirname(__DIR__, 2) . '/server/status_tracker_md.php';

function stm_test_dir()
{
    $dir = sys_get_temp_dir() . '/dh-stm-' . uniqid();
    mkdir($dir);
    file_put_contents($dir . '/checklist.example.md', "# Example\n\n- [ ] One\n");
    file_put_contents($dir . '/notes.txt', 'not markdown');
    file_put_contents($dir . '/pic.png', 'png');
    mkdir($dir . '/sub');
    file_put_contents($dir . '/sub/inner.md', 'inner');
    return $dir;
}

function stm_rm_dir($dir)
{
    foreach (glob($dir . '/sub/*') as $f) unlink($f);
    if (is_dir($dir . '/sub')) rmdir($dir . '/sub');
    foreach (glob($dir . '/*') as $f) if (is_file($f) || is_link($f)) unlink($f);
    rmdir($dir);
}

test('status tracker md: reads a .md file from private/', function () {
    $dir = stm_test_dir();
    $r = stm_read_markdown($dir, 'checklist.example.md');
    eq($r['ok'], true);
    eq($r['file'], 'checklist.example.md');
    eq($r['markdown'], "# Example\n\n- [ ] One\n");
    $r2 = stm_read_markdown($dir, 'private/checklist.example.md');
    eq($r2['ok'], true);
    stm_rm_dir($dir);
});

test('status tracker md: blocks path traversal and subfolders', function () {
    $dir = stm_test_dir();
    foreach (array('../checklist.example.md', 'sub/inner.md', 'private/../checklist.example.md', '/etc/passwd.md', '..\\checklist.example.md', 'private/sub/inner.md') as $bad) {
        $r = stm_read_markdown($dir, $bad);
        eq($r['ok'], false, $bad);
        eq($r['markdown'], null, $bad);
    }
    stm_rm_dir($dir);
});

test('status tracker md: blocks non-.md files and missing files', function () {
    $dir = stm_test_dir();
    foreach (array('notes.txt', 'pic.png', 'status-checkers.json', '.md', 'checklist.example.md.php') as $bad) {
        eq(stm_read_markdown($dir, $bad)['ok'], false, $bad);
    }
    eq(stm_read_markdown($dir, 'missing.md')['ok'], false);
    eq(stm_read_markdown($dir, '')['ok'], false);
    eq(stm_read_markdown($dir, null)['ok'], false);
    stm_rm_dir($dir);
});

test('status tracker md: symlink pointing outside private/ is refused', function () {
    $dir = stm_test_dir();
    $outside = tempnam(sys_get_temp_dir(), 'dhout') . '.md';
    file_put_contents($outside, 'outside');
    symlink($outside, $dir . '/link.md');
    eq(stm_read_markdown($dir, 'link.md')['ok'], false);
    unlink($outside);
    stm_rm_dir($dir);
});

test('status tracker md: images resolve only for allowed image types inside private/', function () {
    $dir = stm_test_dir();
    ok(stm_resolve($dir, 'pic.png', 'png|jpe?g|gif|webp') !== null);
    eq(stm_resolve($dir, 'checklist.example.md', 'png|jpe?g|gif|webp'), null);
    eq(stm_resolve($dir, '../pic.png', 'png|jpe?g|gif|webp'), null);
    eq(stm_resolve($dir, 'pic.svg', 'png|jpe?g|gif|webp'), null);
    eq(stm_image_type('a.PNG'), 'image/png');
    stm_rm_dir($dir);
});
