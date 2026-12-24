<?php
// Google OAuth redirect, same shape as the appointments app.
// Authorized redirect URI:
//   http://localhost:8888/weng/app/dailyhomepage/api.php?action=google-callback
$action = isset($_GET['action']) ? (string) $_GET['action'] : '';
if ($action === 'google-callback') {
    $_GET['action'] = 'callback';
} elseif ($action === 'google-connect') {
    $_GET['action'] = 'connect';
} else {
    http_response_code(404);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode(array('ok' => false, 'error' => 'Unknown action'));
    exit;
}
require __DIR__ . '/api/google-calendar.php';
