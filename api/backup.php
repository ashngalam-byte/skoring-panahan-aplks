<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';
require_once dirname(__DIR__) . '/includes/session_repository.php';

$method = requireMethod(['GET', 'POST']);
$pdo = Database::getConnection();
$userId = requireUserId($pdo);

try {
    if ($method === 'GET') {
        $format = strtolower((string) ($_GET['format'] ?? 'json'));

        $athStmt = $pdo->prepare(
            'SELECT id, name, club, bow_type, phone, notes, created_at, updated_at FROM athletes WHERE user_id = :uid ORDER BY id ASC'
        );
        $athStmt->execute([':uid' => $userId]);
        $athletes = $athStmt->fetchAll();
        $idStmt = $pdo->prepare('SELECT id FROM training_sessions WHERE user_id = :uid ORDER BY id ASC');
        $idStmt->execute([':uid' => $userId]);
        $sessionIds = $idStmt->fetchAll(PDO::FETCH_COLUMN);
        $sessions = [];
        foreach ($sessionIds as $sid) {
            $detail = fetchSessionDetail($pdo, (int) $sid, $userId);
            if ($detail !== null) {
                $sessions[] = $detail;
            }
        }
        $setStmt = $pdo->prepare('SELECT setting_key, setting_value, updated_at FROM user_settings WHERE user_id = :uid ORDER BY setting_key ASC');
        $setStmt->execute([':uid' => $userId]);
        $settings = $setStmt->fetchAll();

        if ($format === 'sql') {
            $filename = 'archery_scoring_backup_' . date('Ymd_His') . '.sql';
            header('Content-Type: application/sql; charset=utf-8');
            header('Content-Disposition: attachment; filename="' . $filename . '"');
            header('Cache-Control: no-store');

            $sqlEsc = static function ($val) use ($pdo): string {
                if ($val === null) {
                    return 'NULL';
                }
                return $pdo->quote((string) $val);
            };

            echo "-- Backup SQL ARCHERY SCORING\n";
            echo "-- Dibuat pada: " . date('Y-m-d H:i:s') . "\n\n";
            $isPgsql = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql';
            echo ($isPgsql ? "-- PostgreSQL (Neon)\nSET session_replication_role = replica;\n" : "PRAGMA foreign_keys = OFF;\n") . "BEGIN TRANSACTION;\n";
            $ownSessions = "SELECT id FROM training_sessions WHERE user_id = {$userId}";
            echo "DELETE FROM arrow_scores WHERE session_id IN ({$ownSessions});\n";
            echo "DELETE FROM rambahan_totals WHERE session_id IN ({$ownSessions});\n";
            echo "DELETE FROM training_sessions WHERE user_id = {$userId};\n";
            echo "DELETE FROM athletes WHERE user_id = {$userId};\n\n";

            foreach ($athletes as $a) {
                echo sprintf(
                    "INSERT INTO athletes (id, user_id, name, club, bow_type, phone, notes, created_at, updated_at) VALUES (%d, %d, %s, %s, %s, %s, %s, %s, %s);\n",
                    (int) $a['id'],
                    $userId,
                    $sqlEsc($a['name']),
                    $sqlEsc($a['club']),
                    $sqlEsc($a['bow_type']),
                    $sqlEsc($a['phone']),
                    $sqlEsc($a['notes']),
                    $sqlEsc($a['created_at']),
                    $sqlEsc($a['updated_at'])
                );
            }

            echo "\n";
            foreach ($sessions as $s) {
                echo sprintf(
                    "INSERT INTO training_sessions (id, user_id, athlete_id, athlete_name, session_date, coach_name, distance, notes, total_score, filled_arrows, x_count, subtotals_2_json, subtotals_4_json, created_at, updated_at) VALUES (%d, %d, %s, %s, %s, %s, %s, %s, %d, %d, %d, %s, %s, %s, %s);\n",
                    (int) $s['id'],
                    $userId,
                    $s['athlete_id'] !== null ? (string) ((int) $s['athlete_id']) : 'NULL',
                    $sqlEsc($s['athlete_name']),
                    $sqlEsc($s['session_date']),
                    $sqlEsc($s['coach_name']),
                    $sqlEsc($s['distance']),
                    $sqlEsc($s['notes']),
                    (int) $s['total_score'],
                    (int) $s['filled_arrows'],
                    (int) $s['x_count'],
                    $sqlEsc(json_encode($s['subtotals_2'])),
                    $sqlEsc(json_encode($s['subtotals_4'])),
                    $sqlEsc($s['created_at']),
                    $sqlEsc($s['updated_at'])
                );

                foreach ($s['rambahan_totals'] as $rt) {
                    echo sprintf(
                        "INSERT INTO rambahan_totals (session_id, rambahan_no, total_score, filled_count, x_count) VALUES (%d, %d, %s, %d, %d);\n",
                        (int) $s['id'],
                        (int) $rt['rambahan_no'],
                        $rt['total'] !== null ? (string) ((int) $rt['total']) : 'NULL',
                        (int) $rt['filled_count'],
                        (int) $rt['x_count']
                    );
                }

                for ($r = 0; $r < 12; $r++) {
                    for ($a = 0; $a < 6; $a++) {
                        $raw = $s['arrows'][$r][$a] ?? '';
                        $rawVal = $raw !== '' ? $raw : null;
                        $numVal = null;
                        if ($rawVal !== null) {
                            $numVal = strtoupper($rawVal) === 'X' ? 10 : (strtoupper($rawVal) === 'M' ? 0 : (int) $rawVal);
                        }
                        echo sprintf(
                            "INSERT INTO arrow_scores (session_id, rambahan_no, arrow_no, raw_value, numeric_value) VALUES (%d, %d, %d, %s, %s);\n",
                            (int) $s['id'],
                            $r + 1,
                            $a + 1,
                            $sqlEsc($rawVal),
                            $numVal !== null ? (string) $numVal : 'NULL'
                        );
                    }
                }
            }

            echo "\nCOMMIT;\n" . ($isPgsql ? "SET session_replication_role = origin;\n" : "PRAGMA foreign_keys = ON;\n");
            exit;
        }

        $backup = [
            'app' => 'ARCHERY SCORING',
            'schema_version' => 1,
            'exported_at' => date('c'),
            'data' => [
                'athletes' => $athletes,
                'training_sessions' => $sessions,
                'app_settings' => $settings,
            ],
        ];

        if (!empty($_GET['download'])) {
            $filename = 'archery_scoring_backup_' . date('Ymd_His') . '.json';
            header('Content-Type: application/json; charset=utf-8');
            header('Content-Disposition: attachment; filename="' . $filename . '"');
            header('Cache-Control: no-store');
            echo json_encode($backup, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }

        jsonResponse(['ok' => true, 'backup' => $backup]);
    }

    // POST: Restore backup JSON
    $body = readJsonBody();
    $mode = (string) ($body['mode'] ?? 'merge');
    if (!in_array($mode, ['merge', 'replace'], true)) {
        jsonError('Mode pemulihan harus merge atau replace.', 400);
    }

    $backup = isset($body['backup']) && is_array($body['backup']) ? $body['backup'] : $body;
    $data = isset($backup['data']) && is_array($backup['data']) ? $backup['data'] : null;
    if ($data === null || !isset($data['athletes']) || !isset($data['training_sessions'])) {
        jsonError('File backup tidak valid: struktur data tidak dikenali.', 422);
    }

    if (!is_array($data['athletes']) || !is_array($data['training_sessions'])) {
        jsonError('Format daftar atlet atau sesi latihan dalam backup tidak valid.', 422);
    }

    $rules = getAppSettings($pdo, $userId);
    if (!empty($data['app_settings']) && is_array($data['app_settings']) && $mode === 'replace') {
        $tempRules = $rules;
        foreach ($data['app_settings'] as $item) {
            if (is_array($item) && isset($item['setting_key'], $item['setting_value'])) {
                $k = (string) $item['setting_key'];
                $v = (string) $item['setting_value'];
                if (in_array($k, ['min_score', 'max_score', 'x_value'], true)) {
                    $tempRules[$k] = (int) $v;
                } elseif (in_array($k, ['allow_x', 'allow_m'], true)) {
                    $tempRules[$k] = ($v === '1' || strtolower($v) === 'true');
                }
            }
        }
        $rules = $tempRules;
    }

    $pdo->beginTransaction();
    try {
        if ($mode === 'replace') {
            $ownSessions = 'SELECT id FROM training_sessions WHERE user_id = :uid';
            foreach ([
                "DELETE FROM arrow_scores WHERE session_id IN ({$ownSessions})",
                "DELETE FROM rambahan_totals WHERE session_id IN ({$ownSessions})",
                'DELETE FROM training_sessions WHERE user_id = :uid',
                'DELETE FROM athletes WHERE user_id = :uid',
            ] as $deleteSql) {
                $pdo->prepare($deleteSql)->execute([':uid' => $userId]);
            }
        }

        $athleteIdMap = [];
        $insAthlete = $pdo->prepare(
            'INSERT INTO athletes (user_id, name, club, bow_type, phone, notes) VALUES (:uid, :name, :club, :bow, :phone, :notes)'
            . ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql' ? ' RETURNING id' : '')
        );
        $findAthlete = $pdo->prepare('SELECT id FROM athletes WHERE lower(name) = lower(:name) AND user_id = :uid LIMIT 1');

        $importedAthletes = 0;
        foreach ($data['athletes'] as $ath) {
            if (!is_array($ath)) {
                continue;
            }
            $name = trim((string) ($ath['name'] ?? ''));
            if ($name === '') {
                continue;
            }
            $oldId = isset($ath['id']) ? (int) $ath['id'] : null;

            if ($mode === 'merge') {
                $findAthlete->execute([':name' => $name, ':uid' => $userId]);
                $existing = $findAthlete->fetchColumn();
                if ($existing !== false) {
                    if ($oldId !== null) {
                        $athleteIdMap[$oldId] = (int) $existing;
                    }
                    continue;
                }
            }

            $insAthlete->execute([
                ':uid' => $userId,
                ':name' => $name,
                ':club' => trim((string) ($ath['club'] ?? '')),
                ':bow' => trim((string) ($ath['bow_type'] ?? 'Recurve')) ?: 'Recurve',
                ':phone' => trim((string) ($ath['phone'] ?? '')),
                ':notes' => trim((string) ($ath['notes'] ?? '')),
            ]);
            $newId = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql'
                ? (int) $insAthlete->fetchColumn()
                : (int) $pdo->lastInsertId();
            if ($oldId !== null) {
                $athleteIdMap[$oldId] = $newId;
            }
            $importedAthletes++;
        }

        $insSession = $pdo->prepare(
            'INSERT INTO training_sessions
             (user_id, athlete_id, athlete_name, session_date, coach_name, distance, notes, total_score, filled_arrows, x_count, subtotals_2_json, subtotals_4_json)
             VALUES (:uid, :aid, :aname, :sdate, :coach, :dist, :notes, :total, :filled, :xc, :sub2, :sub4)'
            . ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql' ? ' RETURNING id' : '')
        );

        $importedSessions = 0;
        foreach ($data['training_sessions'] as $sess) {
            if (!is_array($sess)) {
                continue;
            }
            $athleteName = trim((string) ($sess['athlete_name'] ?? ''));
            $sessionDate = trim((string) ($sess['session_date'] ?? date('Y-m-d')));
            if ($athleteName === '' || !isValidDateString($sessionDate)) {
                continue;
            }

            $oldAid = isset($sess['athlete_id']) && $sess['athlete_id'] !== null ? (int) $sess['athlete_id'] : null;
            $newAid = ($oldAid !== null && isset($athleteIdMap[$oldAid])) ? $athleteIdMap[$oldAid] : null;

            $arrows = isset($sess['arrows']) && is_array($sess['arrows']) ? $sess['arrows'] : [];
            // Saat pemulihan data, gunakan rentang skor yang cukup aman atau aturan aktif
            $calc = calculateArcherySession($arrows, $rules);
            if (!$calc['valid']) {
                // Fallback jika aturan saat ini lebih ketat daripada data backup historis
                $permissiveRules = array_merge($rules, [
                    'min_score' => 0,
                    'max_score' => max(10, (int) ($rules['max_score'] ?? 10)),
                    'allow_x' => true,
                    'allow_m' => true,
                ]);
                $calc = calculateArcherySession($arrows, $permissiveRules);
                if (!$calc['valid']) {
                    throw new RuntimeException('Data skor dalam backup tidak valid: ' . implode('; ', $calc['errors']));
                }
            }

            $insSession->execute([
                ':uid' => $userId,
                ':aid' => $newAid,
                ':aname' => $athleteName,
                ':sdate' => $sessionDate,
                ':coach' => trim((string) ($sess['coach_name'] ?? '')),
                ':dist' => trim((string) ($sess['distance'] ?? '18m')),
                ':notes' => trim((string) ($sess['notes'] ?? '')),
                ':total' => $calc['total_score'],
                ':filled' => $calc['filled_arrows'],
                ':xc' => $calc['x_count'],
                ':sub2' => json_encode($calc['subtotals_2']),
                ':sub4' => json_encode($calc['subtotals_4']),
            ]);
            $newSid = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql'
                ? (int) $insSession->fetchColumn()
                : (int) $pdo->lastInsertId();
            persistSessionScores($pdo, $newSid, $calc);
            $importedSessions++;
        }

        if ($mode === 'replace' && !empty($data['app_settings']) && is_array($data['app_settings'])) {
            $upSet = $pdo->prepare(
                "INSERT INTO user_settings (user_id, setting_key, setting_value, updated_at)
                 VALUES (:uid, :k, :v, CURRENT_TIMESTAMP)
                 ON CONFLICT(user_id, setting_key) DO UPDATE SET
                   setting_value = excluded.setting_value,
                   updated_at = CURRENT_TIMESTAMP"
            );
            foreach ($data['app_settings'] as $item) {
                if (is_array($item) && isset($item['setting_key'], $item['setting_value'])) {
                    $upSet->execute([
                        ':uid' => $userId,
                        ':k' => (string) $item['setting_key'],
                        ':v' => (string) $item['setting_value'],
                    ]);
                }
            }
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
        'message' => sprintf(
            'Pemulihan selesai (%s): %d atlet dan %d sesi latihan dipulihkan.',
            $mode === 'replace' ? 'ganti semua' : 'gabungkan',
            $importedAthletes,
            $importedSessions
        ),
        'imported_athletes' => $importedAthletes,
        'imported_sessions' => $importedSessions,
    ]);
} catch (Throwable $e) {
    jsonError('Gagal memproses backup: ' . $e->getMessage(), 500);
}
