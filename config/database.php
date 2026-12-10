<?php
declare(strict_types=1);

// Load .env (local / server) once. Real environment variables win.
(function (): void {
    $envFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
    if (!is_file($envFile)) { return; }
    foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) { continue; }
        [$k, $v] = explode('=', $line, 2);
        $k = trim($k); $v = trim($v);
        if ((strlen($v) >= 2) && (($v[0] === '"' && str_ends_with($v, '"')) || ($v[0] === "'" && str_ends_with($v, "'")))) {
            $v = substr($v, 1, -1);
        }
        if (getenv($k) === false && !isset($_ENV[$k])) { putenv($k . '=' . $v); $_ENV[$k] = $v; }
    }
})();

// On serverless/CGI hosts (e.g. Vercel PHP) variables may arrive in
// $_SERVER/$_ENV instead of the process environment (getenv()). Merge them
// so getenv() checks below work everywhere. Real values win.
(function (): void {
    foreach (['DATABASE_URL', 'ARCHERY_DATABASE_URL', 'ARCHERY_DB_DRIVER', 'PGSSLMODE', 'VERCEL'] as $k) {
        if (getenv($k) !== false && getenv($k) !== '') { continue; }
        $v = $_ENV[$k] ?? $_SERVER[$k] ?? null;
        if ($v !== null && $v !== '') { putenv($k . '=' . (string) $v); $_ENV[$k] = (string) $v; }
    }
})();

/**
 * Konfigurasi koneksi database PDO.
 * - Jika DATABASE_URL (Neon / PostgreSQL) diset -> pakai PostgreSQL (config/database.pgsql.php).
 * - Jika tidak, pakai SQLite lokal (default lama, tetap jalan untuk tes/lokal).
 * - ARCHERY_DB_DRIVER=mysql tetap didukung untuk MySQL/MariaDB.
 */
final class Database
{
    private static ?PDO $instance = null;

    public static function getConnection(): PDO
    {
        if (self::$instance !== null) {
            return self::$instance;
        }

        $driver = getenv('ARCHERY_DB_DRIVER') ?: (getenv('DATABASE_URL') || getenv('ARCHERY_DATABASE_URL') ? 'pgsql' : 'sqlite');

        if ($driver === 'pgsql' || $driver === 'postgres' || $driver === 'postgresql') {
            require_once __DIR__ . '/database.pgsql.php';
            return PgDatabase::getConnection();
        }

        if ($driver === 'mysql') {
            $host = getenv('ARCHERY_DB_HOST') ?: '127.0.0.1';
            $port = getenv('ARCHERY_DB_PORT') ?: '3306';
            $name = getenv('ARCHERY_DB_NAME') ?: 'archery_scoring';
            $user = getenv('ARCHERY_DB_USER') ?: 'root';
            $pass = getenv('ARCHERY_DB_PASS') ?: '';

            $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $name);
            $pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            self::$instance = $pdo;
            return $pdo;
        }

        $rootDir = dirname(__DIR__);
        $storageDir = $rootDir . DIRECTORY_SEPARATOR . 'storage';
        if (!is_dir($storageDir)) {
            @mkdir($storageDir, 0755, true);
        }
        // Serverless filesystems are often read-only (except /tmp).
        if (!is_dir($storageDir) || !is_writable($storageDir)) {
            $storageDir = sys_get_temp_dir();
        }

        $dbPath = getenv('ARCHERY_SQLITE_PATH') ?: ($storageDir . DIRECTORY_SEPARATOR . 'archery_scoring.sqlite');
        $pdo = new PDO('sqlite:' . $dbPath, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);

        $pdo->exec('PRAGMA foreign_keys = ON;');
        $pdo->exec('PRAGMA journal_mode = WAL;');
        $pdo->exec('PRAGMA busy_timeout = 5000;');

        self::initializeSqliteSchema($pdo, $rootDir . DIRECTORY_SEPARATOR . 'database' . DIRECTORY_SEPARATOR . 'schema.sql');

        self::$instance = $pdo;
        return $pdo;
    }

    private static function initializeSqliteSchema(PDO $pdo, string $schemaFile): void
    {
        $stmt = $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name='users'");
        $hasUsers = $stmt !== false && $stmt->fetchColumn() !== false;

        $stmt2 = $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name='training_sessions'");
        $hasSessions = $stmt2 !== false && $stmt2->fetchColumn() !== false;

        if ($hasUsers && $hasSessions) {
            self::ensureSqliteColumns($pdo);
            return;
        }

        if (!is_file($schemaFile)) {
            throw new RuntimeException('File skema database tidak ditemukan: ' . $schemaFile);
        }

        $sql = file_get_contents($schemaFile);
        if ($sql === false) {
            throw new RuntimeException('Gagal membaca file skema database.');
        }

        $pdo->exec($sql);
        self::ensureSqliteColumns($pdo);
    }

    private static function ensureSqliteColumns(PDO $pdo): void
    {
        $userCols = [];
        $uStmt = $pdo->query('PRAGMA table_info(users)');
        if ($uStmt !== false) {
            foreach ($uStmt->fetchAll() as $col) {
                $userCols[] = (string) $col['name'];
            }
        }
        if (!in_array('password_hash', $userCols, true)) {
            $pdo->exec("ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''");
        }
        if (!in_array('username', $userCols, true)) {
            $pdo->exec('ALTER TABLE users ADD COLUMN username TEXT NULL');
        }
        if (!in_array('avatar_mime', $userCols, true)) {
            $pdo->exec("ALTER TABLE users ADD COLUMN avatar_mime TEXT NOT NULL DEFAULT ''");
        }
        if (!in_array('avatar_data', $userCols, true)) {
            $pdo->exec("ALTER TABLE users ADD COLUMN avatar_data TEXT NOT NULL DEFAULT ''");
        }

        // Pemilik data: setiap akun hanya melihat atlet, sesi, dan pengaturannya sendiri.
        foreach (['athletes', 'training_sessions'] as $table) {
            $cols = array_column($pdo->query("PRAGMA table_info({$table})")->fetchAll(), 'name');
            if (!in_array('user_id', $cols, true)) {
                $pdo->exec("ALTER TABLE {$table} ADD COLUMN user_id INTEGER NULL");
            }
            $pdo->exec("CREATE INDEX IF NOT EXISTS idx_{$table}_user ON {$table}(user_id)");
        }
        $pdo->exec(
            'CREATE TABLE IF NOT EXISTS user_settings (
                user_id INTEGER NOT NULL,
                setting_key TEXT NOT NULL,
                setting_value TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, setting_key)
            )'
        );

        $pdo->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(lower(username))');
        $pdo->exec("UPDATE users SET username = trim(name) WHERE (username IS NULL OR trim(username) = '') AND trim(name) != ''");

        $pinCols = [];
        $pStmt = $pdo->query('PRAGMA table_info(auth_pins)');
        if ($pStmt !== false) {
            foreach ($pStmt->fetchAll() as $col) {
                $pinCols[] = (string) $col['name'];
            }
        }
        if (!in_array('meta_json', $pinCols, true)) {
            $pdo->exec("ALTER TABLE auth_pins ADD COLUMN meta_json TEXT NOT NULL DEFAULT ''");
        }
    }
}
