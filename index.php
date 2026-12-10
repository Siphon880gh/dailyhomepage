<?php
require_once __DIR__ . '/server/bootstrap.php';
header('Content-Type: text/html; charset=UTF-8');
$cfg = dh_config();
$clientConfig = array(
    'user' => 'Weng',
    'hasFinnhubKey' => $cfg['finnhub_key'] !== '',
    'learningDashboardUrl' => $cfg['learning_dashboard_url'],
);
$v = max(@filemtime(__DIR__ . '/assets/js/app.js') ?: 1, @filemtime(__DIR__ . '/assets/css/app.css') ?: 1);
?><!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Daily Homepage</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🏠</text></svg>">
<script>
  // Apply the saved theme before first paint so there is no flash. No value = follow the system.
  (function () { try { var t = localStorage.getItem('dh.theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) {} })();
</script>
<link rel="preload" href="assets/fonts/bricolage-grotesque-latin-standard-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/figtree-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="assets/css/app.css?v=<?php echo $v; ?>">
</head>
<body>
<a class="skip-link" href="#grid">Skip to modules</a>
<header class="topbar">
  <div class="greeting">
    <span class="day-glyph" id="day-glyph" aria-hidden="true"></span>
    <div class="greeting-copy">
      <h1><span id="greeting-text">Hello</span>, <span id="user-name">Weng</span></h1>
      <p id="today-date" class="today"></p>
    </div>
  </div>
  <div class="topbar-actions">
    <div class="theme-switch" id="theme-switch" role="radiogroup" aria-label="Color theme"></div>
    <button type="button" id="customize-toggle" class="btn" aria-pressed="false">Customize</button>
  </div>
</header>
<section id="customize-bar" class="customize-bar" aria-label="Customize layout" hidden></section>
<main id="grid" class="grid is-entering" aria-live="polite"></main>
<script>window.DH_CONFIG = <?php echo json_encode($clientConfig); ?>;</script>
<script type="module" src="assets/js/app.js?v=<?php echo $v; ?>"></script>
</body>
</html>
