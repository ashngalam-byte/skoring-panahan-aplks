<?php
declare(strict_types=1);

/**
 * Menyajikan foto profil.
 * Sumber pertama: file di storage/avatars (hosting lokal).
 * Sumber kedua: kolom avatar_data di tabel users (hosting tanpa tulis file,
 * misalnya Vercel).
 */

$file = basename((string) ($_GET['f'] ?? ''));
if (!preg_match('/^avatar_\d+_[a-f0-9]+\.(jpg|jpeg|png|webp)$/', $file)) {
    http_response_code(404);
    exit;
}

$ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
$mime = match ($ext) {
    'png' => 'image/png',
    'webp' => 'image/webp',
    default => 'image/jpeg',
};

function sendAvatar(string $bytes, string $mime): void
{
    header('Access-Control-Allow-Origin: *');
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . (string) strlen($bytes));
    header('Cache-Control: public, max-age=86400');
    echo $bytes;
    exit;
}

$path = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'avatars' . DIRECTORY_SEPARATOR . $file;
if (is_file($path)) {
    $bytes = @file_get_contents($path);
    if ($bytes !== false && $bytes !== '') {
        sendAvatar($bytes, $mime);
    }
}

// Cadangan: foto tersimpan di database.
try {
    require_once dirname(__DIR__) . '/config/database.php';
    $pdo = Database::getConnection();

    $userId = (int) explode('_', $file)[1];
    $stmt = $pdo->prepare('SELECT avatar_path, avatar_mime, avatar_data FROM users WHERE id = :id');
    $stmt->execute([':id' => $userId]);
    $row = $stmt->fetch();

    if ($row) {
        $storedName = basename((string) ($row['avatar_path'] ?? ''));
        $data = (string) ($row['avatar_data'] ?? '');
        if ($storedName === $file && $data !== '') {
            $bytes = base64_decode($data, true);
            if ($bytes !== false && $bytes !== '') {
                $storedMime = (string) ($row['avatar_mime'] ?? '');
                sendAvatar($bytes, $storedMime !== '' ? $storedMime : $mime);
            }
        }
    }
} catch (Throwable $e) {
    error_log('[archery] avatar: ' . $e->getMessage());
}

http_response_code(404);
exit;
