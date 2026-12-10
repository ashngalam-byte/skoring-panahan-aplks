<?php
declare(strict_types=1);

/**
 * Migrate data from the local SQLite file to Neon (PostgreSQL).
 *
 * Usage:
 *   DATABASE_URL='postgresql://...' php database/migrate_sqlite_to_neon.php
 *
 * Optional flags:
 *   --truncate   Delete existing rows in Neon first (fresh start).
 *   --sqlite=/path/to/file.sqlite   Use another SQLite file.
 *
 * What it does:
 *   1. Connects to Neon and creates the tables (schema.pgsql.sql).
 *   2. Copies athletes, training_sessions, arrow_scores, rambahan_totals,
 *      app_settings, users, auth_pins and user_tokens with the same IDs.
 *   3. Resets the PostgreSQL sequences so new inserts continue correctly.
 *
 * Your SQLite file is never changed. Run this once, then set DATABASE_URL
 * in your server environment and your app will read/write Neon.
 */

$options = getopt('', ['sqlite:', 'truncate']);
$sqlitePath = (string) ($options['sqlite'] ?? '');
if ($sqlitePath === '') {
    $sqlitePath = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'archery_scoring.sqlite';
}
$truncate = isset($options['truncate']);

if (!is_file($sqlitePath)) {
    fwrite(STDERR, "SQLite file not found: {$sqlitePath}\n");
    exit(1);
}

require_once dirname(__DIR__) . '/config/database.php'; // loads .env first
require_once dirname(__DIR__) . '/config/database.pgsql.php';

$pg = PgDatabase::getConnection();
$lite = new PDO('sqlite:' . $sqlitePath, null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
]);

$tables = [
    'athletes' => ['id', 'user_id', 'name', 'club', 'bow_type', 'phone', 'notes', 'created_at', 'updated_at'],
    'training_sessions' => ['id', 'user_id', 'athlete_id', 'athlete_name', 'session_date', 'coach_name', 'distance', 'notes', 'total_score', 'filled_arrows', 'x_count', 'subtotals_2_json', 'subtotals_4_json', 'created_at', 'updated_at'],
    'arrow_scores' => ['id', 'session_id', 'rambahan_no', 'arrow_no', 'raw_value', 'numeric_value'],
    'rambahan_totals' => ['id', 'session_id', 'rambahan_no', 'total_score', 'filled_count', 'x_count'],
    'app_settings' => ['setting_key', 'setting_value', 'updated_at'],
    'user_settings' => ['user_id', 'setting_key', 'setting_value', 'updated_at'],
    'users' => ['id', 'username', 'name', 'email', 'phone_wa', 'password_hash', 'avatar_path', 'role', 'club', 'bio', 'wa_verified', 'onboarding_done', 'created_at', 'updated_at'],
    'auth_pins' => ['id', 'identifier', 'target_wa', 'pin_hash', 'purpose', 'meta_json', 'attempts', 'expires_at', 'used_at', 'created_at'],
    'user_tokens' => ['id', 'user_id', 'token_hash', 'expires_at', 'created_at'],
];

$counts = [];
$pg->beginTransaction();
try {
    if ($truncate) {
        foreach (array_reverse(array_keys($tables)) as $table) {
            $pg->exec("DELETE FROM {$table}");
        }
        echo "Truncated existing Neon rows.\n";
    }

    $skipOrphans = [
        'arrow_scores' => 'session_id IN (SELECT id FROM training_sessions)',
        'rambahan_totals' => 'session_id IN (SELECT id FROM training_sessions)',
        'user_tokens' => 'user_id IN (SELECT id FROM users)',
    ];
    foreach ($tables as $table => $columns) {
        // Older SQLite files may lack newer tables or columns.
        $existing = array_column($lite->query("PRAGMA table_info({$table})")->fetchAll(), 'name');
        $columns = array_values(array_intersect($columns, $existing));
        if ($columns === []) {
            $counts[$table] = 0;
            continue;
        }
        $where = isset($skipOrphans[$table]) ? " WHERE {$skipOrphans[$table]}" : '';
        $rows = $lite->query("SELECT " . implode(', ', $columns) . " FROM {$table}{$where} ORDER BY 1 ASC")->fetchAll();
        if ($rows === []) {
            $counts[$table] = 0;
            continue;
        }
        $placeholders = implode(', ', array_map(static fn (string $c): string => ':' . $c, $columns));
        $stmt = $pg->prepare("INSERT INTO {$table} (" . implode(', ', $columns) . ") VALUES ({$placeholders}) ON CONFLICT DO NOTHING");
        // app_settings conflicts on its primary key; other tables use id conflicts.
        foreach ($rows as $row) {
            $params = [];
            foreach ($columns as $c) {
                $params[':' . $c] = $row[$c] ?? null;
            }
            $stmt->execute($params);
        }
        $counts[$table] = count($rows);
    }

    foreach (array_keys($tables) as $table) {
        if ($table === 'app_settings' || $table === 'user_settings') {
            continue;
        }
        $pg->exec("SELECT setval(pg_get_serial_sequence('{$table}', 'id'), COALESCE((SELECT MAX(id) FROM {$table}), 0) + 1, false)");
    }

    $pg->commit();
} catch (Throwable $e) {
    if ($pg->inTransaction()) {
        $pg->rollBack();
    }
    fwrite(STDERR, 'Migration failed: ' . $e->getMessage() . "\n");
    exit(1);
}

echo "Migration done. Copied rows:\n";
foreach ($counts as $table => $count) {
    echo "  {$table}: {$count}\n";
}
echo "Your SQLite file was not changed.\n";
echo "Next: set DATABASE_URL on your server and restart the app.\n";
