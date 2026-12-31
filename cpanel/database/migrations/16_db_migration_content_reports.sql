-- 16_db_migration: reports people send about public lessons and shared simulations or 3D models, for
-- the admin portal's Reports page. `title` and `link` are kept as they were when reported.
-- `reporter_key` is a keyed hash of the reporter's account or network address, so one person counts
-- once; it is cleared when the reports are handled.
-- Adds one table. Changes no existing data.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS content_reports (
  id CHAR(36) NOT NULL PRIMARY KEY,
  target_type ENUM('lesson','simulation','model') NOT NULL,
  target_id CHAR(36) NOT NULL,
  owner_id CHAR(36) NULL,
  title VARCHAR(200) NULL,
  link VARCHAR(300) NULL,
  reason ENUM('unsafe','wrong','copyright','privacy','spam','other') NOT NULL,
  details TEXT NULL,
  reporter_id CHAR(36) NULL,
  reporter_email VARCHAR(254) NULL,
  reporter_key CHAR(64) NULL,
  status ENUM('open','removed','dismissed') NOT NULL DEFAULT 'open',
  handled_by CHAR(36) NULL,
  handled_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_report_once (target_id, reporter_key),
  INDEX ix_report_queue (status, created_at),
  INDEX ix_report_reporter (reporter_key, created_at),
  INDEX ix_report_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 15.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name = 'content_reports';
