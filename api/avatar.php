<?php
declare(strict_types=1);

$file = basename((string) ($_GET['f'] ?? ''));
if (!preg_match('/^avatar_\d+_[a-f0-9]+\.(jpg|jpeg|png|webp)$/', $file)) {
    http_response_code(404);
    exit;
}

$path = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'avatars' . DIRECTORY_SEPARATOR . $file;
if (!is_file($path)) {
    http_response_code(404);
    exit;
}

$ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
$mime = match ($ext) {
    'png' => 'image/png',
    'webp' => 'image/webp',
    default => 'image/jpeg',
};

header('Access-Control-Allow-Origin: *');
header('Content-Type: ' . $mime);
header('Content-Length: ' . (string) filesize($path));
header('Cache-Control: public, max-age=86400');
readfile($path);
