<?php
require_once __DIR__ . '/server/bootstrap.php';
header('Content-Type: text/html; charset=UTF-8');
$cfg = dh_config();
$clientConfig = array(
    'user' => 'Weng',
    'hasFinnhubKey' => $cfg['finnhub_key'] !== '',
);
$v = @filemtime(__DIR__ . '/assets/js/app.js') ?: 1;
?><!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Daily Homepage</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🏠</text></svg>">
<link rel="stylesheet" href="assets/css/app.css?v=<?php echo $v; ?>">
</head>
<body>
<header class="topbar">
  <div class="greeting">
    <h1><span id="greeting-text">Hello</span>, <span id="user-name">Weng</span></h1>
    <p id="today-date" class="muted"></p>
  </div>
  <div class="topbar-actions">
    <button type="button" id="customize-toggle" class="btn">Customize</button>
  </div>
</header>
<section id="customize-bar" class="customize-bar" hidden></section>
<main id="grid" class="grid" aria-live="polite"></main>
<script>window.DH_CONFIG = <?php echo json_encode($clientConfig); ?>;</script>
<script type="module" src="assets/js/app.js?v=<?php echo $v; ?>"></script>
</body>
</html>
