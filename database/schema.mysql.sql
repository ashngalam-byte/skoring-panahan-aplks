-- Skema Database MySQL / MariaDB (Referensi Portabilitas) - Aplikasi ARCHERY SCORING

CREATE DATABASE IF NOT EXISTS archery_scoring
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE archery_scoring;

CREATE TABLE IF NOT EXISTS athletes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    club VARCHAR(150) NOT NULL DEFAULT '',
    bow_type VARCHAR(80) NOT NULL DEFAULT 'Recurve',
    phone VARCHAR(50) NOT NULL DEFAULT '',
    notes TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS training_sessions (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    athlete_id INT UNSIGNED NULL,
    athlete_name VARCHAR(150) NOT NULL,
    session_date DATE NOT NULL,
    coach_name VARCHAR(150) NOT NULL DEFAULT '',
    distance VARCHAR(50) NOT NULL DEFAULT '18m',
    notes TEXT NOT NULL,
    total_score INT NOT NULL DEFAULT 0,
    filled_arrows TINYINT UNSIGNED NOT NULL DEFAULT 0,
    x_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
    subtotals_2_json JSON NOT NULL,
    subtotals_4_json JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sessions_date (session_date DESC, id DESC),
    INDEX idx_sessions_athlete (athlete_id),
    CONSTRAINT fk_session_athlete
        FOREIGN KEY (athlete_id) REFERENCES athletes(id)
        ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS arrow_scores (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    session_id INT UNSIGNED NOT NULL,
    rambahan_no TINYINT UNSIGNED NOT NULL,
    arrow_no TINYINT UNSIGNED NOT NULL,
    raw_value VARCHAR(8) NULL,
    numeric_value INT NULL,
    UNIQUE KEY uq_session_rambahan_arrow (session_id, rambahan_no, arrow_no),
    CONSTRAINT chk_rambahan_no CHECK (rambahan_no BETWEEN 1 AND 12),
    CONSTRAINT chk_arrow_no CHECK (arrow_no BETWEEN 1 AND 6),
    CONSTRAINT fk_arrow_session
        FOREIGN KEY (session_id) REFERENCES training_sessions(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rambahan_totals (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    session_id INT UNSIGNED NOT NULL,
    rambahan_no TINYINT UNSIGNED NOT NULL,
    total_score INT NULL,
    filled_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
    x_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY uq_session_rambahan_total (session_id, rambahan_no),
    CONSTRAINT chk_rambahan_total_no CHECK (rambahan_no BETWEEN 1 AND 12),
    CONSTRAINT fk_rambahan_session
        FOREIGN KEY (session_id) REFERENCES training_sessions(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS app_settings (
    setting_key VARCHAR(80) PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(80) NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(180) NULL UNIQUE,
    phone_wa VARCHAR(40) NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL DEFAULT '',
    avatar_path VARCHAR(255) NOT NULL DEFAULT '',
    role VARCHAR(60) NOT NULL DEFAULT 'Atlet',
    club VARCHAR(150) NOT NULL DEFAULT '',
    bio TEXT NOT NULL,
    wa_verified TINYINT(1) NOT NULL DEFAULT 0,
    onboarding_done TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_pins (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    identifier VARCHAR(180) NOT NULL,
    target_wa VARCHAR(40) NOT NULL,
    pin_hash VARCHAR(255) NOT NULL,
    purpose VARCHAR(30) NOT NULL DEFAULT 'login',
    meta_json TEXT NOT NULL,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_auth_pins_identifier (identifier, created_at DESC)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_tokens (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_token_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES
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

-- Pemilik data per akun. Jalankan sekali.
ALTER TABLE athletes ADD COLUMN user_id INT NULL;
ALTER TABLE training_sessions ADD COLUMN user_id INT NULL;
CREATE TABLE IF NOT EXISTS user_settings (
    user_id INT NOT NULL,
    setting_key VARCHAR(64) NOT NULL,
    setting_value TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, setting_key)
);
