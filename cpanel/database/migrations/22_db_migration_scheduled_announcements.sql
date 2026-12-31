-- 22_db_migration: announcements that are sent later.
-- Adds one table. Changes no existing data. Until it is run, announcements can only be sent at once.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS scheduled_announcements (
  id CHAR(36) NOT NULL PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  audience ENUM('everyone','institutions','individuals') NOT NULL,
  send_at DATETIME(3) NOT NULL,
  status ENUM('scheduled','sent','cancelled') NOT NULL DEFAULT 'scheduled',
  created_by CHAR(36) NOT NULL,
  approved_by CHAR(36) NULL,
  event_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  closed_at DATETIME(3) NULL,
  INDEX ix_announcement_due (status, send_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 11.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name = 'scheduled_announcements';
