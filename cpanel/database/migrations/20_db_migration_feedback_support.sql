-- 20_db_migration: owner, priority, replies and internal notes for feedback.
-- `feedback_id` is the id of the `audit_logs` row that holds the message (action `feedback.submitted`).
-- Adds two tables. Changes no existing data. Until it is run, feedback can be read and resolved as before.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS feedback_cases (
  feedback_id CHAR(36) NOT NULL PRIMARY KEY,
  owner_id CHAR(36) NULL,
  priority ENUM('high','normal','low') NOT NULL DEFAULT 'normal',
  updated_at DATETIME(3) NOT NULL,
  INDEX ix_feedback_case_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS feedback_messages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  feedback_id CHAR(36) NOT NULL,
  kind ENUM('reply','note') NOT NULL,
  author_id CHAR(36) NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL,
  INDEX ix_feedback_message (feedback_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 10.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name IN ('feedback_cases', 'feedback_messages');
