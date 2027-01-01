-- 25_db_migration: why people stop the newsletter.
-- Adds one table. Changes no existing data. Until it is run, unsubscribing works but nobody is asked why.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS newsletter_reasons (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  reason ENUM('too_many','not_useful','not_expected','not_teaching','other') NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL,
  INDEX ix_newsletter_reason (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 4.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name = 'newsletter_reasons';
