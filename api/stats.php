<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';

requireMethod(['GET']);
$pdo = Database::getConnection();
$userId = requireUserId($pdo);

try {
    $where = ['ts.user_id = :uid'];
    $params = [':uid' => $userId];

    if (!empty($_GET['athlete_id'])) {
        $where[] = 'ts.athlete_id = :athlete_id';
        $params[':athlete_id'] = (int) $_GET['athlete_id'];
    }
    if (!empty($_GET['date_from']) && isValidDateString((string) $_GET['date_from'])) {
        $where[] = 'ts.session_date >= :date_from';
        $params[':date_from'] = (string) $_GET['date_from'];
    }
    if (!empty($_GET['date_to']) && isValidDateString((string) $_GET['date_to'])) {
        $where[] = 'ts.session_date <= :date_to';
        $params[':date_to'] = (string) $_GET['date_to'];
    }

    $whereSql = ' WHERE ' . implode(' AND ', $where);

    // 1. Ringkasan KPI
    $summarySql = "SELECT
                        COUNT(*) AS total_sessions,
                        COALESCE(MAX(ts.total_score), 0) AS best_score,
                        COALESCE(MIN(ts.total_score), 0) AS lowest_score,
                        COALESCE(ROUND(AVG(ts.total_score), 1), 0) AS avg_session_score,
                        COALESCE(SUM(ts.total_score), 0) AS sum_score,
                        COALESCE(SUM(ts.filled_arrows), 0) AS sum_arrows,
                        COALESCE(SUM(ts.x_count), 0) AS sum_x
                   FROM training_sessions ts" . $whereSql;
    $sumStmt = $pdo->prepare($summarySql);
    $sumStmt->execute($params);
    $sumRow = $sumStmt->fetch() ?: [];

    $sumArrows = (int) ($sumRow['sum_arrows'] ?? 0);
    $sumScore = (int) ($sumRow['sum_score'] ?? 0);
    $avgPerArrow = $sumArrows > 0 ? round($sumScore / $sumArrows, 2) : 0.0;

    // 2. Tren kronologis sesi latihan
    $trendSql = "SELECT
                    ts.id,
                    ts.athlete_id,
                    ts.athlete_name,
                    ts.session_date,
                    ts.coach_name,
                    ts.distance,
                    ts.total_score,
                    ts.filled_arrows,
                    ts.x_count,
                    ts.subtotals_2_json,
                    ts.subtotals_4_json
                 FROM training_sessions ts"
                . $whereSql .
                " ORDER BY ts.session_date ASC, ts.id ASC";
    $trendStmt = $pdo->prepare($trendSql);
    $trendStmt->execute($params);
    $sessions = [];
    $sessionIds = [];
    foreach ($trendStmt->fetchAll() as $row) {
        $sid = (int) $row['id'];
        $sessionIds[] = $sid;
        $filled = (int) $row['filled_arrows'];
        $score = (int) $row['total_score'];
        $sub2 = json_decode((string) $row['subtotals_2_json'], true);
        $sub4 = json_decode((string) $row['subtotals_4_json'], true);
        $sessions[] = [
            'id' => $sid,
            'athlete_id' => $row['athlete_id'] !== null ? (int) $row['athlete_id'] : null,
            'athlete_name' => (string) $row['athlete_name'],
            'session_date' => (string) $row['session_date'],
            'coach_name' => (string) $row['coach_name'],
            'distance' => (string) $row['distance'],
            'total_score' => $score,
            'filled_arrows' => $filled,
            'x_count' => (int) $row['x_count'],
            'avg_per_arrow' => $filled > 0 ? round($score / $filled, 2) : 0.0,
            'subtotals_2' => is_array($sub2) ? $sub2 : [],
            'subtotals_4' => is_array($sub4) ? $sub4 : [],
        ];
    }

    // 3. Rata-rata skor tiap rambahan 1..12 (dengan per-sesi detail untuk komparasi)
    $rambahanAverages = [];
    for ($r = 1; $r <= 12; $r++) {
        $rambahanAverages[$r] = [
            'rambahan_no' => $r,
            'avg_score' => 0.0,
            'max_score' => 0,
            'min_score' => 0,
            'count' => 0,
        ];
    }

    $rambahanBySession = [];
    if ($sessionIds !== []) {
        $placeholders = implode(',', array_fill(0, count($sessionIds), '?'));
        $rtStmt = $pdo->prepare(
            "SELECT session_id, rambahan_no, total_score
             FROM rambahan_totals
             WHERE session_id IN ($placeholders) AND total_score IS NOT NULL
             ORDER BY session_id ASC, rambahan_no ASC"
        );
        $rtStmt->execute($sessionIds);
        $buckets = [];
        foreach ($rtStmt->fetchAll() as $rtRow) {
            $sid = (int) $rtRow['session_id'];
            $rno = (int) $rtRow['rambahan_no'];
            $val = (int) $rtRow['total_score'];
            $buckets[$rno][] = $val;
            $rambahanBySession[$sid][$rno - 1] = $val;
        }
        foreach ($buckets as $rno => $vals) {
            $rambahanAverages[$rno] = [
                'rambahan_no' => $rno,
                'avg_score' => round(array_sum($vals) / count($vals), 1),
                'max_score' => max($vals),
                'min_score' => min($vals),
                'count' => count($vals),
            ];
        }
    }

    foreach ($sessions as &$sess) {
        $arr = array_fill(0, 12, null);
        if (isset($rambahanBySession[$sess['id']])) {
            foreach ($rambahanBySession[$sess['id']] as $idx => $val) {
                $arr[$idx] = $val;
            }
        }
        $sess['rambahan_totals'] = $arr;
    }
    unset($sess);

    jsonResponse([
        'ok' => true,
        'summary' => [
            'total_sessions' => (int) ($sumRow['total_sessions'] ?? 0),
            'best_score' => (int) ($sumRow['best_score'] ?? 0),
            'lowest_score' => (int) ($sumRow['lowest_score'] ?? 0),
            'avg_session_score' => (float) ($sumRow['avg_session_score'] ?? 0),
            'avg_per_arrow' => $avgPerArrow,
            'total_arrows' => $sumArrows,
            'total_x' => (int) ($sumRow['sum_x'] ?? 0),
        ],
        'sessions' => $sessions,
        'rambahan_averages' => array_values($rambahanAverages),
    ]);
} catch (Throwable $e) {
    jsonError('Terjadi kesalahan server: ' . $e->getMessage(), 500);
}
