-- 17_db_migration: changes in the admin portal that wait for a second administrator (large credit
-- grants, announcements to everyone, AI prompt changes), and who decided them.
-- Adds one table. Changes no existing data. Until it is run, those changes work without a second approval.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS admin_approvals (
  id CHAR(36) NOT NULL PRIMARY KEY,
  action ENUM('credits','announcement','prompt') NOT NULL,
  subject VARCHAR(100) NOT NULL,
  payload JSON NOT NULL,
  reason VARCHAR(500) NULL,
  status ENUM('pending','approved','declined','cancelled') NOT NULL DEFAULT 'pending',
  requested_by CHAR(36) NOT NULL,
  requested_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  decided_by CHAR(36) NULL,
  decided_at DATETIME(3) NULL,
  decision_note VARCHAR(500) NULL,
  INDEX ix_approval_queue (status, requested_at),
  INDEX ix_approval_subject (action, subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 12.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name = 'admin_approvals';
