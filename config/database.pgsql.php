<?php
declare(strict_types=1);

/**
 * PostgreSQL (Neon) connection for the archery scoring app.
 *
 * How to use:
 * 1. Create a project at https://console.neon.tech (see render_ui button).
 * 2. Copy the connection string from Neon (Dashboard -> Connect ->
 *    "Connection string" with pgbouncer / pooled host).
 * 3. Set the environment variable DATABASE_URL (or ARCHERY_DATABASE_URL)
 *    to that string. Never commit the real URL to source control.
 * 4. This class runs database/schema.pgsql.sql automatically on the
 *    first connection, so the tables are created for you.
 *
 * Local fallback: if no DATABASE_URL is set, the app keeps using the
 * SQLite file in storage/ (see config/database.php). Your tests and
 * offline development keep working unchanged.
 */
final class PgDatabase
{
    private static ?PDO $instance = null;

    public static function getConnection(): PDO
    {
        if (self::$instance !== null) {
            return self::$instance;
        }

        $url = getenv('DATABASE_URL') ?: getenv('ARCHERY_DATABASE_URL') ?: ($_ENV['DATABASE_URL'] ?? ($_SERVER['DATABASE_URL'] ?? '')) ?: ($_ENV['ARCHERY_DATABASE_URL'] ?? ($_SERVER['ARCHERY_DATABASE_URL'] ?? ''));
        // Some hosts paste the value with quotes or trailing whitespace.
        $url = trim((string) $url, " \t\n\r\0\x0B\"'");
        if ($url === '') {
            throw new RuntimeException(
                'DATABASE_URL is not set. Copy the connection string from Neon '
                . 'and set it as an environment variable, for example: '
                . 'DATABASE_URL=postgresql://user:pass@host/db?sslmode=require'
            );
        }

        $parts = parse_url($url);
        if ($parts === false || empty($parts['host'])) {
            throw new RuntimeException('DATABASE_URL is not a valid PostgreSQL connection URL.');
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? 'postgres'));
        if (!in_array($scheme, ['postgres', 'postgresql'], true)) {
            throw new RuntimeException('DATABASE_URL must start with postgres:// or postgresql://');
        }

        $host = (string) $parts['host'];
        $port = (string) ($parts['port'] ?? 5432);
        $dbname = ltrim((string) ($parts['path'] ?? '/postgres'), '/');
        $user = urldecode((string) ($parts['user'] ?? ''));
        $pass = isset($parts['pass']) ? urldecode((string) $parts['pass']) : '';
        $query = [];
        if (!empty($parts['query'])) {
            parse_str($parts['query'], $query);
        }

        // Neon requires SSL. libpq reads PGSSLMODE at connection time,
        // so set the environment BEFORE creating the PDO object.
        // Accept only values libpq knows. A pasted URL may carry extra text
        // (for example "require__"), and libpq refuses to connect then.
        $validSslModes = ['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'];
        $sslmode = strtolower(trim((string) (($query['sslmode'] ?? '') ?: (getenv('PGSSLMODE') ?: ($_ENV['PGSSLMODE'] ?? ($_SERVER['PGSSLMODE'] ?? 'require'))))));
        if (!in_array($sslmode, $validSslModes, true)) {
            $sslmode = 'require';
        }
        putenv('PGSSLMODE=' . $sslmode);

        // Channel binding is optional. Some serverless libpq builds cannot
        // negotiate it, and Neon's pooled host may not offer it. Turn it off
        // so the TLS connection (sslmode) still works everywhere.
        putenv('PGCHANNELBINDING=disable');

        // Older libpq builds (some serverless PHP images) cannot send SNI.
        // Neon then asks for the endpoint ID in the startup options.
        $endpointId = explode('.', $host)[0];
        if (preg_match('/^ep-[a-z0-9-]+$/i', $endpointId)) {
            putenv('PGOPTIONS=endpoint=' . $endpointId);
        }

        $dsn = sprintf('pgsql:host=%s;port=%s;dbname=%s;sslmode=%s;connect_timeout=10', $host, $port, $dbname, $sslmode);
        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            // Neon berjalan di belakang pgbouncer. Prepared statement sisi
            // server bisa bertabrakan setelah tabel berubah, dan menghasilkan
            // "cached plan must not change result type". Emulasi aman di sini.
            PDO::ATTR_EMULATE_PREPARES => true,
        ];

        $pdo = new PDO($dsn, $user, $pass, $options);

        self::initializeSchema($pdo);
        self::$instance = $pdo;
        return $pdo;
    }

    private static function initializeSchema(PDO $pdo): void
    {
        $stmt = $pdo->query("SELECT to_regclass('public.users')");
        $hasUsers = $stmt !== false && $stmt->fetchColumn() !== null;

        if ($hasUsers) {
            self::ensureColumns($pdo);
            return;
        }

        $schemaFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'database' . DIRECTORY_SEPARATOR . 'schema.pgsql.sql';
        if (!is_file($schemaFile)) {
            throw new RuntimeException('PostgreSQL schema file not found: ' . $schemaFile);
        }
        $sql = file_get_contents($schemaFile);
        if ($sql === false || trim($sql) === '') {
            throw new RuntimeException('PostgreSQL schema file is empty.');
        }
        $pdo->exec($sql);
        self::ensureColumns($pdo);
    }

    private static function ensureColumns(PDO $pdo): void
    {
        // Tiap ALTER/UPDATE di bawah adalah satu perjalanan ke Neon dan ALTER mengunci tabel,
        // jadi jalankan sekali saja. user_settings dibuat paling akhir sehingga menjadi
        // penanda selesai. Menambah migrasi baru berarti penanda ini harus ikut diganti.
        if ($pdo->query("SELECT to_regclass('public.user_settings')")->fetchColumn() !== null) {
            return;
        }
        $pdo->exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT ''");
        $pdo->exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT NULL");
        $pdo->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(lower(username))');
        $pdo->exec("UPDATE users SET username = trim(name) WHERE (username IS NULL OR trim(username) = '') AND trim(name) != ''");
        $pdo->exec("ALTER TABLE auth_pins ADD COLUMN IF NOT EXISTS meta_json TEXT NOT NULL DEFAULT ''");
        $pdo->exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_mime TEXT NOT NULL DEFAULT ''");
        $pdo->exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data TEXT NOT NULL DEFAULT ''");
        self::ensureOwnership($pdo);
    }

    private static function ensureOwnership(PDO $pdo): void
    {
        // Pemilik data: setiap akun hanya melihat atlet, sesi, dan pengaturannya sendiri.
        foreach (['athletes', 'training_sessions'] as $table) {
            $pdo->exec("ALTER TABLE {$table} ADD COLUMN IF NOT EXISTS user_id INTEGER NULL");
            $pdo->exec("CREATE INDEX IF NOT EXISTS idx_{$table}_user ON {$table}(user_id)");
        }
        $pdo->exec(
            'CREATE TABLE IF NOT EXISTS user_settings (
                user_id INTEGER NOT NULL,
                setting_key TEXT NOT NULL,
                setting_value TEXT NOT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, setting_key)
            )'
        );
    }
}
