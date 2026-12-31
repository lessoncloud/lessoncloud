-- 15_db_migration: requests from people about their personal data (see it, correct it, close the
-- account), with the dates the privacy policy promises. The admin portal's Privacy requests page and
-- the web app's daily job use it; both leave it alone until it exists.
-- Adds one table. Changes no existing data.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS privacy_requests (
  id CHAR(36) NOT NULL PRIMARY KEY,
  kind ENUM('access','correction','erasure','consent','nomination','complaint') NOT NULL,
  status ENUM('open','scheduled','erasing','done','declined','cancelled') NOT NULL DEFAULT 'open',
  email VARCHAR(254) NULL,
  details TEXT NULL,
  account_ids JSON NULL,
  received_at DATETIME(3) NOT NULL,
  scheduled_for DATETIME(3) NULL,
  finished_at DATETIME(3) NULL,
  handled_by CHAR(36) NULL,
  outcome VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX ix_privacy_queue (status, received_at),
  INDEX ix_privacy_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 13.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name = 'privacy_requests';
