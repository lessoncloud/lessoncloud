-- 10: an optional video meeting link for online or mixed Academy workshops. Safe to run again.
USE lc_staging;
SET NAMES utf8mb4;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'academy_workshops' AND COLUMN_NAME = 'meeting_link');
SET @ddl := IF(@has_col = 0,
  'ALTER TABLE academy_workshops ADD COLUMN meeting_link VARCHAR(300) NULL AFTER expected_attendees',
  'SELECT ''meeting_link already present'' AS note');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Read-only check: expect one row, varchar(300).
SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'academy_workshops' AND COLUMN_NAME = 'meeting_link';
