<?php
declare(strict_types=1);

/**
 * Helper Autentikasi Akun, Validasi Username, dan Token Sesi.
 */

const ARCHERY_AUTH_COOKIE = 'archery_auth_token';

function normalizeUsername(string $raw): ?string
{
    $clean = preg_replace('/\s+/', ' ', trim($raw));
    if ($clean === null || $clean === '') {
        return null;
    }
    $len = function_exists('mb_strlen') ? mb_strlen($clean, 'UTF-8') : strlen($clean);
    if ($len < 3 || $len > 40) {
        return null;
    }
    if (!preg_match('/^[A-Za-z0-9._\- ]+$/', $clean)) {
        return null;
    }
    return $clean;
}

function formatUserPublic(array $row): array
{
    $avatarPath = (string) ($row['avatar_path'] ?? '');
    $avatarUrl = $avatarPath !== '' ? ('api/avatar.php?f=' . rawurlencode(basename($avatarPath))) : '';

    $username = trim((string) ($row['username'] ?? ''));
    if ($username === '') {
        $username = trim((string) ($row['name'] ?? ''));
    }
    $name = trim((string) ($row['name'] ?? ''));
    if ($name === '') {
        $name = $username;
    }

    return [
        'id' => (int) $row['id'],
        'username' => $username,
        'name' => $name,
        'avatar_url' => $avatarUrl,
        'role' => (string) ($row['role'] ?? 'Atlet'),
        'club' => (string) ($row['club'] ?? ''),
        'bio' => (string) ($row['bio'] ?? ''),
        'onboarding_done' => !empty($row['onboarding_done']),
        'created_at' => (string) ($row['created_at'] ?? ''),
    ];
}

function extractRequestToken(): string
{
    if (!empty($_COOKIE[ARCHERY_AUTH_COOKIE])) {
        return trim((string) $_COOKIE[ARCHERY_AUTH_COOKIE]);
    }
    if (!empty($_SERVER['HTTP_AUTHORIZATION']) && preg_match('/^Bearer\s+(\S+)$/i', (string) $_SERVER['HTTP_AUTHORIZATION'], $m)) {
        return trim($m[1]);
    }
    return '';
}

function getAuthenticatedUser(PDO $pdo): ?array
{
    $rawToken = extractRequestToken();
    if ($rawToken === '' || !preg_match('/^[a-f0-9]{64}$/', $rawToken)) {
        return null;
    }

    $tokenHash = hash('sha256', $rawToken);
    $stmt = $pdo->prepare(
        "SELECT u.*
         FROM user_tokens ut
         INNER JOIN users u ON u.id = ut.user_id
         WHERE ut.token_hash = :th
           AND ut.expires_at > CURRENT_TIMESTAMP
         LIMIT 1"
    );
    $stmt->execute([':th' => $tokenHash]);
    $user = $stmt->fetch();

    return $user ?: null;
}

/**
 * Menghentikan request dengan 401 bila belum login. Mengembalikan ID akun.
 */
function requireUserId(PDO $pdo): int
{
    $user = getAuthenticatedUser($pdo);
    if ($user === null) {
        jsonError('Silakan masuk terlebih dahulu.', 401);
    }
    return (int) $user['id'];
}

function issueAuthCookie(PDO $pdo, int $userId): string
{
    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $expiresAt = date('Y-m-d H:i:s', time() + (30 * 86400));

    $cleanup = $pdo->prepare("DELETE FROM user_tokens WHERE user_id = :uid AND expires_at <= CURRENT_TIMESTAMP");
    $cleanup->execute([':uid' => $userId]);

    $stmt = $pdo->prepare(
        'INSERT INTO user_tokens (user_id, token_hash, expires_at) VALUES (:uid, :th, :exp)'
    );
    $stmt->execute([
        ':uid' => $userId,
        ':th' => $tokenHash,
        ':exp' => $expiresAt,
    ]);

    setcookie(ARCHERY_AUTH_COOKIE, $rawToken, [
        'expires' => time() + (30 * 86400),
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);

    return $rawToken;
}

function revokeAuthCookie(PDO $pdo): void
{
    $tokens = [];
    if (!empty($_COOKIE[ARCHERY_AUTH_COOKIE])) {
        $tokens[] = trim((string) $_COOKIE[ARCHERY_AUTH_COOKIE]);
    }
    if (!empty($_SERVER['HTTP_AUTHORIZATION']) && preg_match('/^Bearer\s+(\S+)$/i', (string) $_SERVER['HTTP_AUTHORIZATION'], $m)) {
        $tokens[] = trim($m[1]);
    }

    $del = $pdo->prepare('DELETE FROM user_tokens WHERE token_hash = :th');
    foreach (array_unique(array_filter($tokens)) as $rawToken) {
        $del->execute([':th' => hash('sha256', $rawToken)]);
    }

    setcookie(ARCHERY_AUTH_COOKIE, '', [
        'expires' => time() - 3600,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}
