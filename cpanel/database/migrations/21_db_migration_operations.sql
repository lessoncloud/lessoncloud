-- 21_db_migration: switches for turning features off, maintenance mode, and the record of backups.
-- Adds two tables. Changes no existing data. Until it is run, every feature stays on, maintenance mode
-- can't be turned on, and the portal says that no backup is on record.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS platform_switches (
  switch_key VARCHAR(40) NOT NULL PRIMARY KEY,
  is_active TINYINT(1) NOT NULL DEFAULT 0,
  message VARCHAR(300) NULL,
  expected_end DATETIME(3) NULL,
  changed_by CHAR(36) NOT NULL,
  changed_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS backup_runs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  status ENUM('running','done','failed') NOT NULL DEFAULT 'running',
  started_at DATETIME(3) NOT NULL,
  finished_at DATETIME(3) NULL,
  file_name VARCHAR(400) NULL,
  bytes BIGINT NULL,
  table_count INT NULL,
  second_copy TINYINT(1) NOT NULL DEFAULT 0,
  error VARCHAR(500) NULL,
  INDEX ix_backup_started (started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 15.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name IN ('platform_switches', 'backup_runs');
