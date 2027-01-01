-- 24_db_migration: the weekly newsletter.
-- Adds three tables. Changes no existing data and subscribes nobody. Until it is run, newsletters are off.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  weekly BOOLEAN NOT NULL DEFAULT TRUE,
  token CHAR(43) NOT NULL,
  source ENUM('signup','settings','email') NOT NULL,
  policy_version VARCHAR(20) NOT NULL,
  consented_at DATETIME(3) NOT NULL,
  unsubscribed_at DATETIME(3) NULL,
  UNIQUE KEY uq_newsletter_token (token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS newsletter_issues (
  id CHAR(36) NOT NULL PRIMARY KEY,
  kind ENUM('weekly','monthly','daily') NOT NULL DEFAULT 'weekly',
  send_at DATETIME(3) NOT NULL,
  status ENUM('writing','draft','approved','sending','sent','failed','cancelled') NOT NULL DEFAULT 'writing',
  revision INT NOT NULL DEFAULT 1,
  tries INT NOT NULL DEFAULT 1,
  facts JSON NOT NULL,
  content JSON NULL,
  prompts VARCHAR(200) NULL,
  text_job_id CHAR(36) NULL,
  picture_job_id CHAR(36) NULL,
  banner MEDIUMTEXT NULL,
  clicks INT NOT NULL DEFAULT 0,
  error VARCHAR(300) NULL,
  approved_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  approved_at DATETIME(3) NULL,
  sent_at DATETIME(3) NULL,
  UNIQUE KEY uq_newsletter_date (kind, send_at),
  INDEX ix_newsletter_status (status, send_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS newsletter_sends (
  issue_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  claim CHAR(36) NOT NULL,
  status ENUM('sending','sent','failed') NOT NULL DEFAULT 'sending',
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (issue_id, user_id),
  INDEX ix_newsletter_claim (claim),
  INDEX ix_newsletter_person (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: expect column_count = 30.
SELECT COUNT(*) AS column_count FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name IN ('newsletter_subscribers', 'newsletter_issues', 'newsletter_sends');
