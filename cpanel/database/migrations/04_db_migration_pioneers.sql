-- LessonCloud Pioneers: Publish & Refill, teacher profiles (Pioneer Passport), Pioneer status
-- and structured feedback (Pioneer Voice). Additive only; rerunnable. Run as a user who may
-- create and alter tables (the gateway user lc_stage_rw may not).
USE lc_staging;
SET NAMES utf8mb4;

-- 1. Which lesson an AI charge was for, so publishing can refill exactly what a lesson used.
--    MySQL has no ADD COLUMN IF NOT EXISTS, so the column and index are added only when missing.
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_transactions' AND COLUMN_NAME = 'lesson_plan_id');
SET @ddl := IF(@has_col = 0,
  'ALTER TABLE credit_transactions ADD COLUMN lesson_plan_id CHAR(36) NULL AFTER event_type',
  'SELECT ''lesson_plan_id already present'' AS note');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ix := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_transactions' AND INDEX_NAME = 'ix_credit_lesson');
SET @ddl := IF(@has_ix = 0,
  'ALTER TABLE credit_transactions ADD INDEX ix_credit_lesson (user_id, lesson_plan_id)',
  'SELECT ''ix_credit_lesson already present'' AS note');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. One row per refill. Publishing to Discover creates a pending refill that is released after
--    the holding period; leaving Discover cancels a pending one or takes a released one back.
CREATE TABLE IF NOT EXISTS credit_refills (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  plan_id CHAR(36) NOT NULL,
  amount BIGINT UNSIGNED NOT NULL,
  status ENUM('pending','released','cancelled','taken_back') NOT NULL DEFAULT 'pending',
  release_at DATETIME(3) NOT NULL,
  released_at DATETIME(3) NULL,
  closed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX ix_refill_lesson (plan_id, status),
  INDEX ix_refill_due (status, release_at),
  INDEX ix_refill_user (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (plan_id) REFERENCES lesson_plans(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Credits still owed after a take-back that the balance could not cover. Collected from the
--    next refills and monthly top-ups.
CREATE TABLE IF NOT EXISTS credit_debts (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  owed BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Pioneer Passport: where and what a teacher teaches. Lists are JSON arrays of fixed codes.
CREATE TABLE IF NOT EXISTS teacher_profiles (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  role ENUM('teacher','head_of_department','principal','tutor','student','other') NULL,
  country CHAR(2) NULL,
  region VARCHAR(120) NULL,
  city VARCHAR(120) NULL,
  school VARCHAR(200) NULL,
  board VARCHAR(40) NULL,
  board_other VARCHAR(120) NULL,
  grades JSON NULL,
  subjects JSON NULL,
  class_size ENUM('under_20','20_40','40_60','over_60') NULL,
  sections SMALLINT UNSIGNED NULL,
  languages JSON NULL,
  years_teaching ENUM('under_2','2_5','5_10','10_20','over_20') NULL,
  devices JSON NULL,
  internet ENUM('none','unreliable','good') NULL,
  heard_from VARCHAR(60) NULL,
  research_opt_in TINYINT(1) NOT NULL DEFAULT 0,
  basics_done_at DATETIME(3) NULL,
  passport_done_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX ix_profile_place (country, region, city),
  INDEX ix_profile_board (board),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Pioneer status, approved by an admin. `number` is given in order of approval.
CREATE TABLE IF NOT EXISTS pioneers (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  status ENUM('applied','approved','declined','removed') NOT NULL DEFAULT 'applied',
  number INT UNSIGNED NULL,
  motivation VARCHAR(1000) NOT NULL,
  agreed_feedback TINYINT(1) NOT NULL DEFAULT 0,
  applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  decided_at DATETIME(3) NULL,
  decided_by CHAR(36) NULL,
  decision_note VARCHAR(500) NULL,
  plus_until DATETIME(3) NULL,
  last_active_at DATETIME(3) NULL,
  flagged_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_pioneer_number (number),
  INDEX ix_pioneer_status (status, applied_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Pioneer Voice: every kind of feedback in one table, with the team's handling of it.
CREATE TABLE IF NOT EXISTS feedback (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NULL,
  tenant_id CHAR(36) NULL,
  kind ENUM('problem','idea','love','question','rating','checkin') NOT NULL,
  rating TINYINT NULL,
  message TEXT NULL,
  answers JSON NULL,
  page VARCHAR(300) NULL,
  feature VARCHAR(60) NULL,
  screenshot MEDIUMTEXT NULL,
  status ENUM('new','seen','planned','shipped','wont_do') NOT NULL DEFAULT 'new',
  reply TEXT NULL,
  replied_by CHAR(36) NULL,
  replied_at DATETIME(3) NULL,
  helpful TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX ix_feedback_queue (status, created_at),
  INDEX ix_feedback_kind (kind, created_at),
  INDEX ix_feedback_user (user_id, created_at),
  INDEX ix_feedback_feature (user_id, feature),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Read-only check: every object above should be listed (expect 6 rows).
SELECT 'credit_transactions.lesson_plan_id' AS object, COUNT(*) AS present FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_transactions' AND COLUMN_NAME = 'lesson_plan_id'
UNION ALL SELECT TABLE_NAME, 1 FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('credit_refills','credit_debts','teacher_profiles','pioneers','feedback');
