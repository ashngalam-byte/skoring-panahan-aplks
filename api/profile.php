<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';

$method = requireMethod(['GET', 'POST', 'PUT']);
$pdo = Database::getConnection();
$user = getAuthenticatedUser($pdo);

if ($user === null) {
    jsonError('Sesi akun tidak ditemukan. Silakan masuk terlebih dahulu.', 401);
}

try {
    if ($method === 'GET') {
        jsonResponse(['ok' => true, 'user' => formatUserPublic($user)]);
    }

    $userId = (int) $user['id'];
    $contentType = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    $avatarDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'avatars';
    $newAvatarPath = (string) $user['avatar_path'];

    // Upload Foto Profil (multipart/form-data) atau hapus foto
    if (str_contains($contentType, 'multipart/form-data') || !empty($_FILES['avatar'])) {
        if (!is_dir($avatarDir)) {
            mkdir($avatarDir, 0755, true);
        }

        if (!empty($_POST['remove_avatar'])) {
            if ($newAvatarPath !== '' && is_file($avatarDir . DIRECTORY_SEPARATOR . basename($newAvatarPath))) {
                @unlink($avatarDir . DIRECTORY_SEPARATOR . basename($newAvatarPath));
            }
            $newAvatarPath = '';
        } elseif (!empty($_FILES['avatar']) && $_FILES['avatar']['error'] !== UPLOAD_ERR_NO_FILE) {
            $file = $_FILES['avatar'];
            if ($file['error'] !== UPLOAD_ERR_OK) {
                jsonError('Gagal mengunggah file foto profil.', 400);
            }
            if ((int) $file['size'] > 2 * 1024 * 1024) {
                jsonError('Ukuran foto profil maksimal 2 MB.', 422);
            }

            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mime = $finfo ? (string) finfo_file($finfo, $file['tmp_name']) : '';
            if ($finfo) {
                finfo_close($finfo);
            }

            $extMap = [
                'image/jpeg' => 'jpg',
                'image/png' => 'png',
                'image/webp' => 'webp',
            ];
            if (!isset($extMap[$mime]) || @getimagesize($file['tmp_name']) === false) {
                jsonError('Format foto harus JPG, PNG, atau WEBP yang valid.', 422);
            }

            $newFileName = sprintf('avatar_%d_%s.%s', $userId, bin2hex(random_bytes(8)), $extMap[$mime]);
            $destPath = $avatarDir . DIRECTORY_SEPARATOR . $newFileName;
            if (!move_uploaded_file($file['tmp_name'], $destPath)) {
                jsonError('Tidak dapat menyimpan foto profil ke server.', 500);
            }

            if ($newAvatarPath !== '' && is_file($avatarDir . DIRECTORY_SEPARATOR . basename($newAvatarPath))) {
                @unlink($avatarDir . DIRECTORY_SEPARATOR . basename($newAvatarPath));
            }
            $newAvatarPath = $newFileName;
        }

        $usernameRaw = (string) ($_POST['username'] ?? ($user['username'] ?? $user['name']));
        $name = trim((string) ($_POST['name'] ?? $user['name']));
        $role = trim((string) ($_POST['role'] ?? $user['role']));
        $club = trim((string) ($_POST['club'] ?? $user['club']));
        $bio = trim((string) ($_POST['bio'] ?? $user['bio']));
        $newPassword = (string) ($_POST['new_password'] ?? '');
    } else {
        $body = readJsonBody();

        if (!empty($body['remove_avatar'])) {
            if ($newAvatarPath !== '' && is_file($avatarDir . DIRECTORY_SEPARATOR . basename($newAvatarPath))) {
                @unlink($avatarDir . DIRECTORY_SEPARATOR . basename($newAvatarPath));
            }
            $newAvatarPath = '';
        }

        $usernameRaw = (string) ($body['username'] ?? ($user['username'] ?? $user['name']));
        $name = trim((string) ($body['name'] ?? $user['name']));
        $role = trim((string) ($body['role'] ?? $user['role']));
        $club = trim((string) ($body['club'] ?? $user['club']));
        $bio = trim((string) ($body['bio'] ?? $user['bio']));
        $newPassword = (string) ($body['new_password'] ?? '');
    }

    $username = normalizeUsername($usernameRaw);
    if ($username === null) {
        jsonError('Username wajib diisi 3–40 karakter (huruf, angka, titik, garis bawah, atau spasi).', 422);
    }

    $chkU = $pdo->prepare("SELECT id FROM users WHERE lower(trim(COALESCE(username, ''))) = lower(:u) AND id != :id LIMIT 1");
    $chkU->execute([':u' => $username, ':id' => $userId]);
    if ($chkU->fetch()) {
        jsonError('Username ini sudah digunakan akun lain.', 409);
    }

    if ($newPassword !== '' && strlen($newPassword) < 6) {
        jsonError('Password baru minimal harus 6 karakter.', 422);
    }

    if ($name === '') {
        $name = $username;
    }

    if (!in_array($role, ['Atlet', 'Pelatih'], true)) {
        $role = 'Atlet';
    }

    $passwordSql = '';
    $params = [
        ':username' => $username,
        ':name' => $name,
        ':avatar' => $newAvatarPath,
        ':role' => $role,
        ':club' => $club,
        ':bio' => $bio,
        ':id' => $userId,
    ];
    if ($newPassword !== '') {
        $passwordSql = ', password_hash = :phash';
        $params[':phash'] = password_hash($newPassword, PASSWORD_DEFAULT);
    }

    $upd = $pdo->prepare(
        "UPDATE users
         SET username = :username,
             name = :name,
             avatar_path = :avatar,
             role = :role,
             club = :club,
             bio = :bio{$passwordSql},
             updated_at = CURRENT_TIMESTAMP
         WHERE id = :id"
    );
    $upd->execute($params);

    $fresh = $pdo->prepare('SELECT * FROM users WHERE id = :id');
    $fresh->execute([':id' => $userId]);
    $updatedUser = $fresh->fetch();

    jsonResponse([
        'ok' => true,
        'message' => 'Profil akun berhasil diperbarui.',
        'user' => formatUserPublic($updatedUser ?: $user),
    ]);
} catch (Throwable $e) {
    jsonError('Gagal memperbarui profil: ' . $e->getMessage(), 500);
}
