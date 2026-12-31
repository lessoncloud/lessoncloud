-- 19_db_migration: records of consent for students under 18, one per student.
-- `route` says who gave it: a parent or guardian through the emailed link, a school when it invited the
-- student, or a parent in writing, recorded by the LessonCloud team. Only a hash of the link is stored.
-- Adds one table. Changes no existing data, and no existing account is affected.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS guardian_consents (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  user_id CHAR(36) NULL,
  invite_id CHAR(36) NULL,
  route ENUM('guardian','school','team') NOT NULL,
  status ENUM('waiting','given','refused','withdrawn') NOT NULL DEFAULT 'waiting',
  guardian_email VARCHAR(254) NULL,
  guardian_name VARCHAR(120) NULL,
  relationship ENUM('mother','father','guardian') NULL,
  token_hash CHAR(64) NULL,
  token_expires_at DATETIME(3) NULL,
  emails_sent INT NOT NULL DEFAULT 0,
  last_email_at DATETIME(3) NULL,
  confirmed_by CHAR(36) NULL,
  note VARCHAR(500) NULL,
  terms_version VARCHAR(20) NULL,
  requested_at DATETIME(3) NOT NULL,
  decided_at DATETIME(3) NULL,
  UNIQUE KEY uq_consent_user (user_id),
  UNIQUE KEY uq_consent_invite (invite_id),
  UNIQUE KEY uq_consent_token (token_hash),
  INDEX ix_consent_list (status, requested_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 18.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name = 'guardian_consents';
