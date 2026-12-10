<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';

$method = requireMethod(['GET', 'POST', 'PUT', 'DELETE']);
$pdo = Database::getConnection();
$userId = requireUserId($pdo);

try {
    if ($method === 'GET') {
        $sql = "SELECT
                    a.*,
                    COUNT(ts.id) AS session_count,
                    COALESCE(MAX(ts.total_score), 0) AS best_score,
                    COALESCE(ROUND(AVG(ts.total_score), 1), 0) AS avg_score,
                    MAX(ts.session_date) AS last_session_date
                FROM athletes a
                LEFT JOIN training_sessions ts ON ts.athlete_id = a.id
                WHERE a.user_id = :uid
                GROUP BY a.id
                ORDER BY LOWER(a.name) ASC";
        $stmt = $pdo->prepare($sql);
        $stmt->execute([':uid' => $userId]);
        $athletes = [];
        foreach ($stmt->fetchAll() as $row) {
            $athletes[] = [
                'id' => (int) $row['id'],
                'name' => (string) $row['name'],
                'club' => (string) $row['club'],
                'bow_type' => (string) $row['bow_type'],
                'phone' => (string) $row['phone'],
                'notes' => (string) $row['notes'],
                'session_count' => (int) $row['session_count'],
                'best_score' => (int) $row['best_score'],
                'avg_score' => (float) $row['avg_score'],
                'last_session_date' => $row['last_session_date'] ? (string) $row['last_session_date'] : null,
                'created_at' => (string) $row['created_at'],
                'updated_at' => (string) $row['updated_at'],
            ];
        }
        jsonResponse(['ok' => true, 'athletes' => $athletes]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = readJsonBody();
        $id = $method === 'PUT' ? (int) ($body['id'] ?? $_GET['id'] ?? 0) : 0;
        if ($method === 'PUT' && $id <= 0) {
            jsonError('ID atlet wajib disertakan.', 400);
        }

        $name = trim((string) ($body['name'] ?? ''));
        if ($name === '') {
            jsonError('Nama atlet wajib diisi.', 422);
        }

        $club = trim((string) ($body['club'] ?? ''));
        $bowType = trim((string) ($body['bow_type'] ?? 'Recurve'));
        $phone = trim((string) ($body['phone'] ?? ''));
        $notes = trim((string) ($body['notes'] ?? ''));

        if ($method === 'POST') {
            $returning = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql' ? ' RETURNING id' : '';
            $stmt = $pdo->prepare(
                'INSERT INTO athletes (user_id, name, club, bow_type, phone, notes) VALUES (:uid, :name, :club, :bow, :phone, :notes)' . $returning
            );
            $stmt->execute([
                ':uid' => $userId,
                ':name' => $name,
                ':club' => $club,
                ':bow' => $bowType !== '' ? $bowType : 'Recurve',
                ':phone' => $phone,
                ':notes' => $notes,
            ]);
            if ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql') {
                $id = $stmt->fetchColumn();
            } else {
                $id = $pdo->lastInsertId();
            }
            $id = (int) $id;
        } else {
            $stmt = $pdo->prepare(
                "UPDATE athletes
                 SET name = :name,
                     club = :club,
                     bow_type = :bow,
                     phone = :phone,
                     notes = :notes,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = :id AND user_id = :uid"
            );
            $stmt->execute([
                ':name' => $name,
                ':club' => $club,
                ':bow' => $bowType !== '' ? $bowType : 'Recurve',
                ':phone' => $phone,
                ':notes' => $notes,
                ':id' => $id,
                ':uid' => $userId,
            ]);
            if ($stmt->rowCount() === 0) {
                $chk = $pdo->prepare('SELECT id FROM athletes WHERE id = :id AND user_id = :uid');
                $chk->execute([':id' => $id, ':uid' => $userId]);
                if (!$chk->fetch()) {
                    jsonError('Data atlet tidak ditemukan.', 404);
                }
            }

            // Sinkronkan nama atlet pada riwayat yang terhubung
            $sync = $pdo->prepare('UPDATE training_sessions SET athlete_name = :name WHERE athlete_id = :id AND user_id = :uid');
            $sync->execute([':name' => $name, ':id' => $id, ':uid' => $userId]);
        }

        $fetch = $pdo->prepare('SELECT * FROM athletes WHERE id = :id');
        $fetch->execute([':id' => $id]);
        $row = $fetch->fetch();

        jsonResponse([
            'ok' => true,
            'message' => $method === 'POST' ? 'Atlet berhasil ditambahkan.' : 'Data atlet berhasil diperbarui.',
            'athlete' => $row,
        ], $method === 'POST' ? 201 : 200);
    }

    if ($method === 'DELETE') {
        $id = (int) ($_GET['id'] ?? 0);
        if ($id <= 0) {
            $body = readJsonBody();
            $id = (int) ($body['id'] ?? 0);
        }
        if ($id <= 0) {
            jsonError('ID atlet wajib disertakan.', 400);
        }

        $stmt = $pdo->prepare('DELETE FROM athletes WHERE id = :id AND user_id = :uid');
        $stmt->execute([':id' => $id, ':uid' => $userId]);
        if ($stmt->rowCount() === 0) {
            jsonError('Atlet tidak ditemukan.', 404);
        }

        jsonResponse(['ok' => true, 'message' => 'Data atlet berhasil dihapus. Riwayat sesi tetap tersimpan.']);
    }
} catch (Throwable $e) {
    jsonError('Terjadi kesalahan server: ' . $e->getMessage(), 500);
}
