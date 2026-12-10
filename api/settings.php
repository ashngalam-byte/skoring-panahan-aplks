<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';

$method = requireMethod(['GET', 'PUT', 'POST']);
$pdo = Database::getConnection();
$userId = requireUserId($pdo);

try {
    if ($method === 'GET') {
        jsonResponse(['ok' => true, 'settings' => getAppSettings($pdo, $userId)]);
    }

    $body = readJsonBody();

    $minScore = isset($body['min_score']) ? (int) $body['min_score'] : 0;
    $maxScore = isset($body['max_score']) ? (int) $body['max_score'] : 10;
    $xValue = isset($body['x_value']) ? (int) $body['x_value'] : 10;
    $allowX = !empty($body['allow_x']);
    $allowM = !empty($body['allow_m']);
    $clubName = trim((string) ($body['club_name'] ?? 'Archery Club Indonesia'));
    $defaultDistance = trim((string) ($body['default_distance'] ?? '18m'));
    $quickKeypad = (string) ($body['quick_keypad'] ?? 'auto');
    $confirmReset = !isset($body['confirm_reset']) || !empty($body['confirm_reset']);
    $autoSaveDraft = !isset($body['auto_save_draft']) || !empty($body['auto_save_draft']);

    if ($minScore < 0 || $maxScore > 100 || $minScore > $maxScore) {
        jsonError('Rentang skor tidak valid: nilai minimum harus <= nilai maksimum (0–100).', 422);
    }
    if ($xValue < $minScore || $xValue > 100) {
        jsonError('Nilai skor X tidak valid.', 422);
    }
    if (!in_array($quickKeypad, ['auto', 'always', 'off'], true)) {
        $quickKeypad = 'auto';
    }

    $pairs = [
        'club_name' => $clubName !== '' ? $clubName : 'Archery Club Indonesia',
        'default_distance' => $defaultDistance !== '' ? $defaultDistance : '18m',
        'min_score' => (string) $minScore,
        'max_score' => (string) $maxScore,
        'allow_x' => $allowX ? '1' : '0',
        'x_value' => (string) $xValue,
        'allow_m' => $allowM ? '1' : '0',
        'quick_keypad' => $quickKeypad,
        'confirm_reset' => $confirmReset ? '1' : '0',
        'auto_save_draft' => $autoSaveDraft ? '1' : '0',
    ];

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            "INSERT INTO user_settings (user_id, setting_key, setting_value, updated_at)
             VALUES (:uid, :k, :v, CURRENT_TIMESTAMP)
             ON CONFLICT(user_id, setting_key) DO UPDATE SET
               setting_value = excluded.setting_value,
               updated_at = CURRENT_TIMESTAMP"
        );
        foreach ($pairs as $k => $v) {
            $stmt->execute([':uid' => $userId, ':k' => $k, ':v' => $v]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    jsonResponse([
        'ok' => true,
        'message' => 'Pengaturan aplikasi berhasil disimpan.',
        'settings' => getAppSettings($pdo, $userId),
    ]);
} catch (Throwable $e) {
    jsonError('Terjadi kesalahan server: ' . $e->getMessage(), 500);
}
