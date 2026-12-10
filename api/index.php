<?php
declare(strict_types=1);

/**
 * Vercel single-function router for all PHP routes.
 *
 * Route map (keeps only one serverless function on the Hobby plan):
 *   /                       -> serves index.html (served by rewrite destination)
 *   /api/...                -> dispatched here by catch-all rewrite
 *
 * Non-API static assets (css, js, images, fonts) should be served directly
 * by Vercel. Make sure vercel.json has a catch-all rewrite only for /api/*.
 */

// A fatal error must never print an HTML page to the browser: the app reads
// JSON only. Log the details and send a short JSON error instead.
ini_set('display_errors', '0');
ini_set('html_errors', '0');

set_exception_handler(static function (Throwable $e): void {
    error_log('[archery] ' . $e->getMessage());
    if (!headers_sent()) {
        http_response_code(503);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode([
        'ok' => false,
        'error' => 'Server belum dapat memuat data. Coba lagi beberapa saat.',
        'detail' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
});

require_once dirname(__DIR__) . '/config/database.php';

// 1. Root path is served by index.php itself (readfile index.html).
//    This file is also the Vercel entry point destination for /.
if (($_SERVER['REQUEST_URI'] ?? '/') === '/' || ($_SERVER['REQUEST_URI'] ?? '') === '/index.php') {
    header('Content-Type: text/html; charset=utf-8');
    readfile(dirname(__DIR__) . '/index.html');
    return;
}

// 2. Anything under /api/ is handled by this router.
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/api/', PHP_URL_PATH);
if (str_starts_with($uri, '/api/')) {
    $path = ltrim(substr($uri, 5), '/'); // strip /api/ -> e.g. 'stats.php', 'sessions.php?id=...'

    // Ignore query string for dispatch.
    $barePath = strtok($path, '?');

    // Normalize extension-less routes.
    $target = $barePath;
    if (!str_ends_with($target, '.php')) {
        $target .= '.php';
    }

    $dispatched = false;

    // Only dispatch to known api files that exist locally. This prevents
    // falling back to disk autoloaded functions for every random path.
    $apiDir = __DIR__;
    if ($target !== 'index.php' && is_file($apiDir . '/' . $target)) {
        require_once $apiDir . '/' . $target;
        $dispatched = true;
    }

    if (!$dispatched) {
        http_response_code(404);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => false, 'error' => 'Api route tidak ditemukan.'], JSON_UNESCAPED_UNICODE);
        return;
    }

    return;
}

// 3. Anything else -> 404 (Vercel will serve static assets separately if configured).
http_response_code(404);
header('Content-Type: application/json; charset=utf-8');
echo json_encode(['ok' => false, 'error' => 'Halaman tidak ditemukan.'], JSON_UNESCAPED_UNICODE);
