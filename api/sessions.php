<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';
require_once dirname(__DIR__) . '/includes/session_repository.php';

$method = requireMethod(['GET', 'POST', 'PUT', 'DELETE']);
$pdo = Database::getConnection();
$userId = requireUserId($pdo);

try {
    if ($method === 'GET') {
        $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
        if ($id > 0) {
            $detail = fetchSessionDetail($pdo, $id, $userId);
            if ($detail === null) {
                jsonError('Sesi latihan tidak ditemukan.', 404);
            }
            jsonResponse(['ok' => true, 'session' => $detail]);
        }

        $where = ['ts.user_id = :uid'];
        $params = [':uid' => $userId];

        if (!empty($_GET['athlete_id'])) {
            $where[] = 'ts.athlete_id = :athlete_id';
            $params[':athlete_id'] = (int) $_GET['athlete_id'];
        }
        if (!empty($_GET['q'])) {
            $where[] = '(ts.athlete_name LIKE :q OR ts.coach_name LIKE :q OR ts.notes LIKE :q OR ts.distance LIKE :q)';
            $params[':q'] = '%' . trim((string) $_GET['q']) . '%';
        }
        if (!empty($_GET['date_from']) && isValidDateString((string) $_GET['date_from'])) {
            $where[] = 'ts.session_date >= :date_from';
            $params[':date_from'] = (string) $_GET['date_from'];
        }
        if (!empty($_GET['date_to']) && isValidDateString((string) $_GET['date_to'])) {
            $where[] = 'ts.session_date <= :date_to';
            $params[':date_to'] = (string) $_GET['date_to'];
        }

        $sql = 'SELECT ts.*, a.club AS athlete_club, a.bow_type AS athlete_bow_type
                FROM training_sessions ts
                LEFT JOIN athletes a ON a.id = ts.athlete_id';
        $sql .= ' WHERE ' . implode(' AND ', $where);
        $sql .= ' ORDER BY ts.session_date DESC, ts.id DESC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = [];
        foreach ($stmt->fetchAll() as $row) {
            $sub2 = json_decode((string) $row['subtotals_2_json'], true);
            $sub4 = json_decode((string) $row['subtotals_4_json'], true);
            $rows[] = [
                'id' => (int) $row['id'],
                'athlete_id' => $row['athlete_id'] !== null ? (int) $row['athlete_id'] : null,
                'athlete_name' => (string) $row['athlete_name'],
                'athlete_club' => (string) ($row['athlete_club'] ?? ''),
                'athlete_bow_type' => (string) ($row['athlete_bow_type'] ?? ''),
                'session_date' => (string) $row['session_date'],
                'coach_name' => (string) $row['coach_name'],
                'distance' => (string) $row['distance'],
                'notes' => (string) $row['notes'],
                'total_score' => (int) $row['total_score'],
                'filled_arrows' => (int) $row['filled_arrows'],
                'x_count' => (int) $row['x_count'],
                'subtotals_2' => is_array($sub2) ? $sub2 : [],
                'subtotals_4' => is_array($sub4) ? $sub4 : [],
                'created_at' => (string) $row['created_at'],
                'updated_at' => (string) $row['updated_at'],
            ];
        }

        jsonResponse(['ok' => true, 'sessions' => $rows]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = readJsonBody();
        $sessionId = $method === 'PUT'
            ? (int) ($body['id'] ?? $_GET['id'] ?? 0)
            : 0;

        if ($method === 'PUT' && $sessionId <= 0) {
            jsonError('ID sesi latihan wajib disertakan untuk pembaruan.', 400);
        }

        $athleteId = isset($body['athlete_id']) && $body['athlete_id'] !== '' && $body['athlete_id'] !== null
            ? (int) $body['athlete_id']
            : null;
        $athleteName = trim((string) ($body['athlete_name'] ?? ''));

        if ($athleteId !== null) {
            $athStmt = $pdo->prepare('SELECT id, name FROM athletes WHERE id = :id AND user_id = :uid');
            $athStmt->execute([':id' => $athleteId, ':uid' => $userId]);
            $athlete = $athStmt->fetch();
            if (!$athlete) {
                jsonError('Atlet yang dipilih tidak ditemukan.', 404);
            }
            if ($athleteName === '') {
                $athleteName = (string) $athlete['name'];
            }
        }

        if ($athleteName === '') {
            jsonError('Nama atlet wajib diisi sebelum menyimpan sesi.', 422);
        }

        $sessionDate = trim((string) ($body['session_date'] ?? date('Y-m-d')));
        if (!isValidDateString($sessionDate)) {
            jsonError('Format tanggal latihan harus YYYY-MM-DD.', 422);
        }

        $coachName = trim((string) ($body['coach_name'] ?? ''));
        $distance = trim((string) ($body['distance'] ?? '18m'));
        $notes = trim((string) ($body['notes'] ?? ''));
        $arrowsInput = isset($body['arrows']) && is_array($body['arrows']) ? $body['arrows'] : [];

        $rules = getAppSettings($pdo, $userId);
        $calc = calculateArcherySession($arrowsInput, $rules);
        if (!$calc['valid']) {
            jsonError('Terdapat input skor yang tidak sesuai aturan.', 422, $calc['errors']);
        }

        $pdo->beginTransaction();
        try {
            $sub2Json = json_encode($calc['subtotals_2']);
            $sub4Json = json_encode($calc['subtotals_4']);

            if ($method === 'POST') {
                $stmt = $pdo->prepare(
                    "INSERT INTO training_sessions
                     (user_id, athlete_id, athlete_name, session_date, coach_name, distance, notes, total_score, filled_arrows, x_count, subtotals_2_json, subtotals_4_json)
                     VALUES (:uid, :aid, :aname, :sdate, :coach, :dist, :notes, :total, :filled, :xc, :sub2, :sub4)"
                    . ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql' ? ' RETURNING id' : '')
                );
                $stmt->execute([
                    ':uid' => $userId,
                    ':aid' => $athleteId,
                    ':aname' => $athleteName,
                    ':sdate' => $sessionDate,
                    ':coach' => $coachName,
                    ':dist' => $distance,
                    ':notes' => $notes,
                    ':total' => $calc['total_score'],
                    ':filled' => $calc['filled_arrows'],
                    ':xc' => $calc['x_count'],
                    ':sub2' => $sub2Json,
                    ':sub4' => $sub4Json,
                ]);
                $sessionId = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql'
                    ? (int) $stmt->fetchColumn()
                    : (int) $pdo->lastInsertId();
            } else {
                $existsStmt = $pdo->prepare('SELECT id FROM training_sessions WHERE id = :id AND user_id = :uid');
                $existsStmt->execute([':id' => $sessionId, ':uid' => $userId]);
                if (!$existsStmt->fetch()) {
                    $pdo->rollBack();
                    jsonError('Sesi latihan yang akan diperbarui tidak ditemukan.', 404);
                }

                $stmt = $pdo->prepare(
                    "UPDATE training_sessions
                     SET athlete_id = :aid,
                         athlete_name = :aname,
                         session_date = :sdate,
                         coach_name = :coach,
                         distance = :dist,
                         notes = :notes,
                         total_score = :total,
                         filled_arrows = :filled,
                         x_count = :xc,
                         subtotals_2_json = :sub2,
                         subtotals_4_json = :sub4,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE id = :id"
                );
                $stmt->execute([
                    ':aid' => $athleteId,
                    ':aname' => $athleteName,
                    ':sdate' => $sessionDate,
                    ':coach' => $coachName,
                    ':dist' => $distance,
                    ':notes' => $notes,
                    ':total' => $calc['total_score'],
                    ':filled' => $calc['filled_arrows'],
                    ':xc' => $calc['x_count'],
                    ':sub2' => $sub2Json,
                    ':sub4' => $sub4Json,
                    ':id' => $sessionId,
                ]);
            }

            persistSessionScores($pdo, $sessionId, $calc);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $saved = fetchSessionDetail($pdo, $sessionId, $userId);
        jsonResponse([
            'ok' => true,
            'message' => $method === 'POST' ? 'Sesi latihan berhasil disimpan.' : 'Sesi latihan berhasil diperbarui.',
            'session' => $saved,
        ], $method === 'POST' ? 201 : 200);
    }

    if ($method === 'DELETE') {
        $id = (int) ($_GET['id'] ?? 0);
        if ($id <= 0) {
            $body = readJsonBody();
            $id = (int) ($body['id'] ?? 0);
        }
        if ($id <= 0) {
            jsonError('ID sesi latihan wajib disertakan.', 400);
        }

        $stmt = $pdo->prepare('DELETE FROM training_sessions WHERE id = :id AND user_id = :uid');
        $stmt->execute([':id' => $id, ':uid' => $userId]);
        if ($stmt->rowCount() === 0) {
            jsonError('Sesi latihan tidak ditemukan.', 404);
        }

        jsonResponse(['ok' => true, 'message' => 'Sesi latihan berhasil dihapus.']);
    }
} catch (Throwable $e) {
    jsonError('Terjadi kesalahan server: ' . $e->getMessage(), 500);
}
