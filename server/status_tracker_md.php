<?php
// Private Markdown sources for Status Trackers. Files live in private/ (gitignored, blocked from
// the web by .htaccess); api/status-tracker-md.php serves them after strict name checks.
// Only a plain file name directly inside private/ is accepted: an optional "private/" prefix,
// letters, digits, dot, dash, underscore, the right extension, no "..", no subfolders.
// realpath() then confirms the resolved file is still inside private/ (blocks symlink escapes).

function stm_safe_name($requested, $extensions)
{
    if (!is_string($requested)) {
        return null;
    }
    $name = trim($requested);
    if (stripos($name, 'private/') === 0) {
        $name = substr($name, 8);
    }
    if ($name === '' || strpos($name, '..') !== false || strpos($name, '/') !== false
        || strpos($name, '\\') !== false || strpos($name, "\0") !== false) {
        return null;
    }
    if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]*\.(' . $extensions . ')$/i', $name)) {
        return null;
    }
    return $name;
}

// -> absolute path of an existing readable file inside $dir, or null.
function stm_resolve($dir, $requested, $extensions)
{
    $name = stm_safe_name($requested, $extensions);
    if ($name === null) {
        return null;
    }
    $base = realpath($dir);
    $path = realpath($dir . '/' . $name);
    if ($base === false || $path === false || !is_file($path) || !is_readable($path)) {
        return null;
    }
    if (strpos($path, $base . DIRECTORY_SEPARATOR) !== 0) {
        return null;
    }
    return $path;
}

// GET ?file=name.md -> { ok, file, markdown } (always HTTP 200; ok=false with an error otherwise).
function stm_read_markdown($dir, $requested)
{
    if ($requested === null || $requested === '') {
        return array('ok' => false, 'error' => 'Missing file parameter', 'file' => null, 'markdown' => null);
    }
    if (stm_safe_name($requested, 'md') === null) {
        return array('ok' => false, 'error' => 'Only a .md file directly inside private/ can be opened', 'file' => null, 'markdown' => null);
    }
    $path = stm_resolve($dir, $requested, 'md');
    if ($path === null) {
        return array('ok' => false, 'error' => 'Markdown file not found in private/', 'file' => stm_safe_name($requested, 'md'), 'markdown' => null);
    }
    $raw = file_get_contents($path);
    if ($raw === false) {
        return array('ok' => false, 'error' => 'Could not read the Markdown file', 'file' => null, 'markdown' => null);
    }
    return array('ok' => true, 'file' => basename($path), 'markdown' => $raw);
}

function stm_image_type($path)
{
    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    $types = array('png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif', 'webp' => 'image/webp');
    return isset($types[$ext]) ? $types[$ext] : null;
}
