<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';

$method = requireMethod(['GET', 'POST']);
$pdo = Database::getConnection();

function findUsersByUsername(PDO $pdo, string $usernameRaw): array
{
    $trimmed = preg_replace('/\s+/', ' ', trim($usernameRaw));
    if ($trimmed === null || $trimmed === '') {
        return [];
    }

    $stmt = $pdo->prepare(
        'SELECT * FROM users
         WHERE lower(trim(COALESCE(username, \'\'))) = lower(:u)
            OR lower(trim(name)) = lower(:u)
         ORDER BY CASE WHEN lower(trim(COALESCE(username, \'\'))) = lower(:u) THEN 0 ELSE 1 END, id ASC'
    );
    $stmt->execute([':u' => $trimmed]);
    return $stmt->fetchAll() ?: [];
}

try {
    if ($method === 'GET') {
        $user = getAuthenticatedUser($pdo);
        $ownerId = $user !== null ? (int) $user['id'] : 0;
        $statsStmt = $pdo->prepare(
            'SELECT COUNT(*) AS total_sessions, COALESCE(MAX(total_score), 0) AS best_score, COALESCE(ROUND(AVG(total_score), 1), 0) AS avg_score
             FROM training_sessions WHERE user_id = :uid'
        );
        $statsStmt->execute([':uid' => $ownerId]);
        $statsRow = $statsStmt->fetch() ?: [];

        $latestStmt = $pdo->prepare(
            'SELECT id, athlete_name, session_date, total_score, distance
             FROM training_sessions
             WHERE user_id = :uid
             ORDER BY session_date DESC, id DESC
             LIMIT 1'
        );
        $latestStmt->execute([':uid' => $ownerId]);
        $latestSession = $latestStmt->fetch() ?: null;

        jsonResponse([
            'ok' => true,
            'authenticated' => $user !== null,
            'user' => $user !== null ? formatUserPublic($user) : null,
            'overview' => [
                'total_sessions' => (int) ($statsRow['total_sessions'] ?? 0),
                'best_score' => (int) ($statsRow['best_score'] ?? 0),
                'avg_score' => (float) ($statsRow['avg_score'] ?? 0),
                'latest_session' => $latestSession,
            ],
        ]);
    }

    $body = readJsonBody();
    $action = (string) ($body['action'] ?? $_GET['action'] ?? '');

    if ($action === 'logout') {
        revokeAuthCookie($pdo);
        jsonResponse(['ok' => true, 'message' => 'Anda telah keluar dari akun.']);
    }

    if ($action === 'complete_onboarding') {
        $user = getAuthenticatedUser($pdo);
        if ($user === null) {
            jsonError('Silakan masuk terlebih dahulu.', 401);
        }
        $stmt = $pdo->prepare("UPDATE users SET onboarding_done = 1, updated_at = CURRENT_TIMESTAMP WHERE id = :id");
        $stmt->execute([':id' => (int) $user['id']]);
        $fresh = $pdo->prepare('SELECT * FROM users WHERE id = :id');
        $fresh->execute([':id' => (int) $user['id']]);
        $updated = $fresh->fetch();
        jsonResponse([
            'ok' => true,
            'user' => formatUserPublic($updated ?: $user),
        ]);
    }

    // Daftar akun baru langsung menggunakan Username & Password (tanpa email maupun PIN WhatsApp)
    if ($action === 'register') {
        $usernameRaw = (string) ($body['username'] ?? '');
        $nameInput = trim((string) ($body['name'] ?? ''));
        $roleInput = trim((string) ($body['role'] ?? 'Atlet'));
        $passwordInput = (string) ($body['password'] ?? '');
        $passwordConfirm = (string) ($body['password_confirm'] ?? '');

        $username = normalizeUsername($usernameRaw);
        if ($username === null) {
            jsonError('Username wajib diisi 3–40 karakter (huruf, angka, titik, garis bawah, atau spasi).', 422);
        }

        if (strlen($passwordInput) < 6) {
            jsonError('Password minimal harus 6 karakter.', 422);
        }
        if ($passwordInput !== $passwordConfirm) {
            jsonError('Konfirmasi password tidak cocok.', 422);
        }

        $chk = $pdo->prepare("SELECT id FROM users WHERE lower(trim(COALESCE(username, ''))) = lower(:u) LIMIT 1");
        $chk->execute([':u' => $username]);
        if ($chk->fetch()) {
            jsonError('Username ini sudah terdaftar. Pilih username lain atau silakan masuk.', 409);
        }

        $displayName = $nameInput !== '' ? $nameInput : $username;
        $role = in_array($roleInput, ['Atlet', 'Pelatih'], true) ? $roleInput : 'Atlet';
        $passHash = password_hash($passwordInput, PASSWORD_DEFAULT);

        $ins = $pdo->prepare(
            'INSERT INTO users (username, name, password_hash, role, onboarding_done)
             VALUES (:username, :name, :phash, :role, 0)'
            . ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql' ? ' RETURNING id' : '')
        );
        $ins->execute([
            ':username' => $username,
            ':name' => $displayName,
            ':phash' => $passHash,
            ':role' => $role,
        ]);

        $newUid = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql'
            ? (int) $ins->fetchColumn()
            : (int) $pdo->lastInsertId();
        $getNew = $pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
        $getNew->execute([':id' => $newUid]);
        $newUser = $getNew->fetch();

        $rawToken = issueAuthCookie($pdo, $newUid);
        jsonResponse([
            'ok' => true,
            'token' => $rawToken,
            'is_new_user' => true,
            'message' => 'Akun berhasil dibuat! Selamat datang, ' . $displayName . '.',
            'user' => formatUserPublic($newUser ?: ['id' => $newUid, 'username' => $username, 'name' => $displayName, 'role' => $role]),
        ]);
    }

    // Masuk menggunakan Username + Password
    if ($action === 'login' || $action === 'login_password') {
        $usernameInput = trim((string) ($body['username'] ?? $body['identifier'] ?? ''));
        $password = (string) ($body['password'] ?? '');

        if ($usernameInput === '' || $password === '') {
            jsonError('Masukkan username dan password Anda.', 422);
        }

        $candidates = findUsersByUsername($pdo, $usernameInput);
        if ($candidates === []) {
            jsonError('Username belum terdaftar. Periksa kembali atau daftar akun baru.', 401);
        }

        $matchedUser = null;
        foreach ($candidates as $cand) {
            $hash = (string) ($cand['password_hash'] ?? '');
            if ($hash !== '' && password_verify($password, $hash)) {
                $matchedUser = $cand;
                break;
            }
        }

        if ($matchedUser === null) {
            jsonError('Username atau password yang Anda masukkan salah.', 401);
        }

        $rawToken = issueAuthCookie($pdo, (int) $matchedUser['id']);
        $displayName = trim((string) ($matchedUser['name'] ?? '')) ?: (string) ($matchedUser['username'] ?? 'Pengguna');
        jsonResponse([
            'ok' => true,
            'token' => $rawToken,
            'message' => 'Berhasil masuk! Selamat datang, ' . $displayName . '.',
            'user' => formatUserPublic($matchedUser),
        ]);
    }

    jsonError('Aksi autentikasi tidak dikenal.', 400);
} catch (Throwable $e) {
    jsonError('Terjadi kesalahan server: ' . $e->getMessage(), 500);
}
