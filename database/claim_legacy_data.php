<?php
declare(strict_types=1);

/**
 * Memberikan data lama (tanpa pemilik) ke satu akun.
 *
 * Pemakaian:
 *   php database/claim_legacy_data.php <username>
 *
 * Pakai DATABASE_URL yang sama dengan aplikasi (dari .env atau environment).
 * Hanya baris dengan user_id kosong yang diubah.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once dirname(__DIR__) . '/config/database.php';

$username = trim((string) ($argv[1] ?? ''));
if ($username === '') {
    fwrite(STDERR, "Pemakaian: php database/claim_legacy_data.php <username>\n");
    exit(1);
}

$pdo = Database::getConnection();

$stmt = $pdo->prepare('SELECT id FROM users WHERE lower(username) = lower(:u)');
$stmt->execute([':u' => $username]);
$userId = $stmt->fetchColumn();
if ($userId === false) {
    fwrite(STDERR, "Akun tidak ditemukan: {$username}\n");
    exit(1);
}

$pdo->beginTransaction();
foreach (['athletes', 'training_sessions'] as $table) {
    $upd = $pdo->prepare("UPDATE {$table} SET user_id = :uid WHERE user_id IS NULL");
    $upd->execute([':uid' => (int) $userId]);
    echo "{$table}: {$upd->rowCount()} baris\n";
}
$pdo->commit();
