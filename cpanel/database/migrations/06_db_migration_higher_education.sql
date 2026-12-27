-- College and university educators in the teaching profile (Pioneer Passport).
-- Adds where someone teaches (school, college, university…), the lecturer role and lecture-hall
-- class sizes. Additive only; rerunnable. Run as a user who may alter tables (not lc_stage_rw).
USE lc_staging;
SET NAMES utf8mb4;

-- 1. Where they teach. MySQL has no ADD COLUMN IF NOT EXISTS, so it is added only when missing.
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'teacher_profiles' AND COLUMN_NAME = 'institution');
SET @ddl := IF(@has_col = 0,
  'ALTER TABLE teacher_profiles ADD COLUMN institution ENUM(''school'',''college'',''university'',''coaching'',''other'') NULL AFTER role',
  'SELECT ''institution already present'' AS note');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Lecturers and professors. Existing values keep their meaning; MODIFY is safe to run again.
ALTER TABLE teacher_profiles
  MODIFY COLUMN role ENUM('teacher','lecturer','head_of_department','principal','tutor','student','other') NULL;

-- 3. Lecture halls. "over_60" now reads 60–100 in the app; "over_100" is new.
ALTER TABLE teacher_profiles
  MODIFY COLUMN class_size ENUM('under_20','20_40','40_60','over_60','over_100') NULL;

-- Read-only check: expect institution = 1, and 'lecturer' and 'over_100' in the two column types.
SELECT
  (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'teacher_profiles' AND COLUMN_NAME = 'institution') AS institution,
  (SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'teacher_profiles' AND COLUMN_NAME = 'role') AS role_type,
  (SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'teacher_profiles' AND COLUMN_NAME = 'class_size') AS class_size_type;
