-- 18_db_migration: a protected copy of the admin audit log.
-- Adds a second database, lc_audit, that the apps can read but never change, and a trigger that copies
-- each new admin event into it. Copies the existing events once. Changes no existing data.
-- Names, emails and free text are left out of the copy; a hash of the full details is kept instead.
-- Run as root (the gateway user lc_stage_rw may not do this, which is the point). Safe to rerun.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lc_staging;

CREATE DATABASE IF NOT EXISTS lc_audit CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lc_audit.platform_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  actor_id CHAR(36) NOT NULL,
  action VARCHAR(100) NOT NULL,
  target_id CHAR(36) NULL,
  details JSON NOT NULL,
  details_hash CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  copied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX ix_audit_copy_created (created_at),
  INDEX ix_audit_copy_action (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TRIGGER IF EXISTS lc_staging.platform_events_copy;
CREATE TRIGGER lc_staging.platform_events_copy AFTER INSERT ON lc_staging.platform_events FOR EACH ROW
  INSERT INTO lc_audit.platform_events (id, actor_id, action, target_id, details, details_hash, created_at)
  SELECT NEW.id, NEW.actor_id, NEW.action, NEW.target_id,
         JSON_REMOVE(NEW.details, '$.reason', '$.note', '$.title', '$.body', '$.email', '$.name', '$.administrator', '$.ip', '$.agent', '$.session'),
         SHA2(CAST(NEW.details AS CHAR CHARACTER SET utf8mb4), 256), NEW.created_at
    FROM DUAL WHERE NEW.action NOT IN ('platform.signin.failed', 'platform.alert.sent');

-- Events from before today. An event already copied is never overwritten.
INSERT IGNORE INTO lc_audit.platform_events (id, actor_id, action, target_id, details, details_hash, created_at)
  SELECT e.id, e.actor_id, e.action, e.target_id,
         JSON_REMOVE(e.details, '$.reason', '$.note', '$.title', '$.body', '$.email', '$.name', '$.administrator', '$.ip', '$.agent', '$.session'),
         SHA2(CAST(e.details AS CHAR CHARACTER SET utf8mb4), 256), e.created_at
    FROM lc_staging.platform_events e WHERE e.action NOT IN ('platform.signin.failed', 'platform.alert.sent');

-- Read only: the gateway user gets no right to add, change or delete here.
GRANT SELECT ON lc_audit.platform_events TO 'lc_stage_rw'@'localhost';

-- Read-only check: expect not_copied = 0 and triggers = 1.
SELECT
  (SELECT COUNT(*) FROM lc_staging.platform_events e WHERE e.action NOT IN ('platform.signin.failed', 'platform.alert.sent')
     AND NOT EXISTS (SELECT 1 FROM lc_audit.platform_events c WHERE c.id = e.id)) AS not_copied,
  (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema = 'lc_staging' AND trigger_name = 'platform_events_copy') AS triggers;
