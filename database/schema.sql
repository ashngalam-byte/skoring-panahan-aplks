-- Skema Database SQLite - Aplikasi ARCHERY SCORING
-- Mendukung 12 Rambahan x 6 Anak Panah (72 panah), atlet, pelatih, riwayat, statistik, & pengaturan.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS athletes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    club TEXT NOT NULL DEFAULT '',
    bow_type TEXT NOT NULL DEFAULT 'Recurve',
    phone TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS training_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NULL,
    athlete_name TEXT NOT NULL,
    session_date TEXT NOT NULL,
    coach_name TEXT NOT NULL DEFAULT '',
    distance TEXT NOT NULL DEFAULT '18m',
    notes TEXT NOT NULL DEFAULT '',
    total_score INTEGER NOT NULL DEFAULT 0,
    filled_arrows INTEGER NOT NULL DEFAULT 0,
    x_count INTEGER NOT NULL DEFAULT 0,
    subtotals_2_json TEXT NOT NULL DEFAULT '[null,null,null,null,null,null]',
    subtotals_4_json TEXT NOT NULL DEFAULT '[null,null,null]',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS arrow_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    rambahan_no INTEGER NOT NULL CHECK (rambahan_no BETWEEN 1 AND 12),
    arrow_no INTEGER NOT NULL CHECK (arrow_no BETWEEN 1 AND 6),
    raw_value TEXT NULL,
    numeric_value INTEGER NULL,
    UNIQUE (session_id, rambahan_no, arrow_no),
    FOREIGN KEY (session_id) REFERENCES training_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rambahan_totals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    rambahan_no INTEGER NOT NULL CHECK (rambahan_no BETWEEN 1 AND 12),
    total_score INTEGER NULL,
    filled_count INTEGER NOT NULL DEFAULT 0,
    x_count INTEGER NOT NULL DEFAULT 0,
    UNIQUE (session_id, rambahan_no),
    FOREIGN KEY (session_id) REFERENCES training_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT NULL UNIQUE,
    phone_wa TEXT NULL UNIQUE,
    password_hash TEXT NOT NULL DEFAULT '',
    avatar_path TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'Atlet',
    club TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    wa_verified INTEGER NOT NULL DEFAULT 0,
    onboarding_done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS auth_pins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identifier TEXT NOT NULL,
    target_wa TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'login',
    meta_json TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    used_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS user_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_date ON training_sessions(session_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_athlete ON training_sessions(athlete_id);
CREATE INDEX IF NOT EXISTS idx_arrow_session ON arrow_scores(session_id, rambahan_no, arrow_no);
CREATE INDEX IF NOT EXISTS idx_rambahan_session ON rambahan_totals(session_id, rambahan_no);
CREATE INDEX IF NOT EXISTS idx_auth_pins_identifier ON auth_pins(identifier, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_tokens_hash ON user_tokens(token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(lower(username));

INSERT OR IGNORE INTO app_settings (setting_key, setting_value) VALUES
    ('club_name', 'Archery Club Indonesia'),
    ('default_distance', '18m'),
    ('min_score', '0'),
    ('max_score', '10'),
    ('allow_x', '1'),
    ('x_value', '10'),
    ('allow_m', '1'),
    ('quick_keypad', 'auto'),
    ('confirm_reset', '1'),
    ('auto_save_draft', '1'),
    ('wa_gateway_url', ''),
    ('wa_gateway_token', '');
