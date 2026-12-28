-- 09: where and when an Academy workshop runs, as its host enters it.
-- Adds institution, venue, city, country, dates, format and expected attendees to academy_workshops.
-- Existing workshops keep NULLs and show without these details. Safe to run again.
USE lc_staging;
SET NAMES utf8mb4;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'academy_workshops' AND COLUMN_NAME = 'starts_on');
SET @ddl := IF(@has_col = 0,
  'ALTER TABLE academy_workshops
     ADD COLUMN institution VARCHAR(160) NULL AFTER title,
     ADD COLUMN venue VARCHAR(200) NULL AFTER institution,
     ADD COLUMN city VARCHAR(100) NULL AFTER venue,
     ADD COLUMN country VARCHAR(80) NULL AFTER city,
     ADD COLUMN starts_on DATE NULL AFTER country,
     ADD COLUMN ends_on DATE NULL AFTER starts_on,
     ADD COLUMN format ENUM(''in_person'',''online'',''mixed'') NULL AFTER ends_on,
     ADD COLUMN expected_attendees SMALLINT UNSIGNED NULL AFTER format',
  'SELECT ''workshop details already present'' AS note');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Read-only check: expect 8 rows.
SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'academy_workshops'
  AND COLUMN_NAME IN ('institution','venue','city','country','starts_on','ends_on','format','expected_attendees')
ORDER BY ORDINAL_POSITION;
