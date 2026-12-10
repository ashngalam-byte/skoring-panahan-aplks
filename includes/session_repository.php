<?php
declare(strict_types=1);

require_once __DIR__ . '/scoring_calc.php';

/**
 * Mengambil detail lengkap satu sesi latihan termasuk matriks 12x6 dan ringkasan rambahan.
 */
function fetchSessionDetail(PDO $pdo, int $sessionId, int $userId): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM training_sessions WHERE id = :id AND user_id = :uid');
    $stmt->execute([':id' => $sessionId, ':uid' => $userId]);
    $session = $stmt->fetch();
    if (!$session) {
        return null;
    }

    $arrows = array_fill(0, ARCHERY_RAMBAHAN_COUNT, array_fill(0, ARCHERY_ARROWS_PER_RAMBAHAN, ''));
    $arrowStmt = $pdo->prepare(
        'SELECT rambahan_no, arrow_no, raw_value, numeric_value
         FROM arrow_scores
         WHERE session_id = :sid
         ORDER BY rambahan_no ASC, arrow_no ASC'
    );
    $arrowStmt->execute([':sid' => $sessionId]);
    foreach ($arrowStmt->fetchAll() as $row) {
        $r = (int) $row['rambahan_no'] - 1;
        $a = (int) $row['arrow_no'] - 1;
        if ($r >= 0 && $r < ARCHERY_RAMBAHAN_COUNT && $a >= 0 && $a < ARCHERY_ARROWS_PER_RAMBAHAN) {
            $arrows[$r][$a] = $row['raw_value'] !== null ? (string) $row['raw_value'] : '';
        }
    }

    $rambahanTotals = [];
    $rtStmt = $pdo->prepare(
        'SELECT rambahan_no, total_score, filled_count, x_count
         FROM rambahan_totals
         WHERE session_id = :sid
         ORDER BY rambahan_no ASC'
    );
    $rtStmt->execute([':sid' => $sessionId]);
    $byRambahan = [];
    foreach ($rtStmt->fetchAll() as $row) {
        $byRambahan[(int) $row['rambahan_no']] = [
            'rambahan_no' => (int) $row['rambahan_no'],
            'total' => $row['total_score'] !== null ? (int) $row['total_score'] : null,
            'filled_count' => (int) $row['filled_count'],
            'x_count' => (int) $row['x_count'],
        ];
    }
    for ($r = 1; $r <= ARCHERY_RAMBAHAN_COUNT; $r++) {
        $rambahanTotals[] = $byRambahan[$r] ?? [
            'rambahan_no' => $r,
            'total' => null,
            'filled_count' => 0,
            'x_count' => 0,
        ];
    }

    $sub2 = json_decode((string) $session['subtotals_2_json'], true);
    $sub4 = json_decode((string) $session['subtotals_4_json'], true);

    return [
        'id' => (int) $session['id'],
        'athlete_id' => $session['athlete_id'] !== null ? (int) $session['athlete_id'] : null,
        'athlete_name' => (string) $session['athlete_name'],
        'session_date' => (string) $session['session_date'],
        'coach_name' => (string) $session['coach_name'],
        'distance' => (string) $session['distance'],
        'notes' => (string) $session['notes'],
        'total_score' => (int) $session['total_score'],
        'filled_arrows' => (int) $session['filled_arrows'],
        'x_count' => (int) $session['x_count'],
        'arrows' => $arrows,
        'rambahan_totals' => $rambahanTotals,
        'subtotals_2' => is_array($sub2) ? $sub2 : array_fill(0, 6, null),
        'subtotals_4' => is_array($sub4) ? $sub4 : array_fill(0, 3, null),
        'created_at' => (string) $session['created_at'],
        'updated_at' => (string) $session['updated_at'],
    ];
}

/**
 * Menyimpan 72 sel skor dan 12 total rambahan untuk sesi tertentu.
 */
function persistSessionScores(PDO $pdo, int $sessionId, array $calc): void
{
    $delArrows = $pdo->prepare('DELETE FROM arrow_scores WHERE session_id = :sid');
    $delArrows->execute([':sid' => $sessionId]);

    $delTotals = $pdo->prepare('DELETE FROM rambahan_totals WHERE session_id = :sid');
    $delTotals->execute([':sid' => $sessionId]);

    $insertArrow = $pdo->prepare(
        'INSERT INTO arrow_scores (session_id, rambahan_no, arrow_no, raw_value, numeric_value)
         VALUES (:sid, :r, :a, :raw, :num)'
    );
    for ($r = 0; $r < ARCHERY_RAMBAHAN_COUNT; $r++) {
        for ($a = 0; $a < ARCHERY_ARROWS_PER_RAMBAHAN; $a++) {
            $cell = $calc['arrows'][$r][$a];
            $insertArrow->execute([
                ':sid' => $sessionId,
                ':r' => $r + 1,
                ':a' => $a + 1,
                ':raw' => $cell['raw'],
                ':num' => $cell['numeric'],
            ]);
        }
    }

    $insertTotal = $pdo->prepare(
        'INSERT INTO rambahan_totals (session_id, rambahan_no, total_score, filled_count, x_count)
         VALUES (:sid, :r, :total, :filled, :xc)'
    );
    foreach ($calc['rambahan_totals'] as $rt) {
        $insertTotal->execute([
            ':sid' => $sessionId,
            ':r' => $rt['rambahan_no'],
            ':total' => $rt['total'],
            ':filled' => $rt['filled_count'],
            ':xc' => $rt['x_count'],
        ]);
    }
}
