<?php
// Tiny dependency-free .env loader. PHP 7.4 compatible.
// Supports KEY=VALUE lines, blank lines, full-line and trailing # comments,
// an optional leading "export ", and single- or double-quoted values.

function dh_env_parse($text)
{
    $out = array();
    foreach (preg_split('/\r\n|\r|\n/', (string) $text) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#') {
            continue;
        }
        if (strpos($line, 'export ') === 0) {
            $line = ltrim(substr($line, 7));
        }
        $pos = strpos($line, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($line, 0, $pos));
        $value = trim(substr($line, $pos + 1));
        if (!preg_match('/^[A-Za-z_][A-Za-z0-9_]*$/', $key)) {
            continue;
        }
        $quote = $value !== '' ? $value[0] : '';
        if ($quote === '"' || $quote === "'") {
            $end = strpos($value, $quote, 1);
            $value = $end === false ? substr($value, 1) : substr($value, 1, $end - 1);
        } else {
            // Unquoted: drop trailing inline comment.
            $value = preg_replace('/\s+#.*$/', '', $value);
        }
        $out[$key] = $value;
    }
    return $out;
}

function dh_env_load_file($file)
{
    if (!is_file($file) || !is_readable($file)) {
        return array();
    }
    return dh_env_parse(file_get_contents($file));
}
