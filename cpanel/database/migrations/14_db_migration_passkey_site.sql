-- 14_db_migration: adds `site` to platform_passkeys where the table came from the first version of
-- migration 02, which did not have it. The admin portal keeps passkeys off until the column exists.
-- `site` is the portal address a passkey was made on; it can't be used on any other.
-- lc_staging had the table without `site`, and no passkeys in it, on 2026-12-30.
-- Run as root (the gateway user lc_stage_rw cannot ALTER). Run migration 02 first. Safe to rerun.
USE lc_staging;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'lc_staging' AND table_name = 'platform_passkeys' AND column_name = 'site') = 0,
  'ALTER TABLE `platform_passkeys` ADD COLUMN `site` VARCHAR(253) NOT NULL DEFAULT ''admin.lessoncloud.app'' AFTER `access_hash`',
  'SELECT ''site already exists'' AS note'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Read-only check: expect column_count = 13 and has_site = 1.
SELECT COUNT(*) AS column_count, SUM(column_name = 'site') AS has_site
  FROM information_schema.columns
  WHERE table_schema = 'lc_staging' AND table_name = 'platform_passkeys';
