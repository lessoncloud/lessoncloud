-- 02_db_migration: passkeys for the admin portal (apps/admin-app, server/passkeys.ts).
-- A table made by the first version of this file has no `site`, and rerunning this won't add it:
-- run migration 14 as well.
-- `site` is the portal address a passkey was made on; it can't be used on any other.
-- Its default lets the portal version from before this column keep adding passkeys on the live address.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
-- Removing or resetting a platform_access row removes that administrator's passkeys.
USE lc_staging;

CREATE TABLE IF NOT EXISTS `platform_passkeys` (
    `id` CHAR(64) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `access_hash` CHAR(64) NOT NULL,
    `site` VARCHAR(253) NOT NULL DEFAULT 'admin.lessoncloud.app',
    `credential_id` TEXT NOT NULL,
    `public_key` TEXT NOT NULL,
    `counter` BIGINT NOT NULL DEFAULT 0,
    `transports` JSON NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `backed_up` BOOLEAN NOT NULL DEFAULT false,
    `last_challenge_ms` BIGINT NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_used_at` DATETIME(3) NULL,
    INDEX `platform_passkeys_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`),
    CONSTRAINT `platform_passkeys_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `platform_access`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Read-only check: expect 1 row, with column_count = 13 and foreign_keys = 1.
SELECT
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'lc_staging' AND table_name = 'platform_passkeys') AS column_count,
  (SELECT COUNT(*) FROM information_schema.referential_constraints
    WHERE constraint_schema = 'lc_staging' AND table_name = 'platform_passkeys') AS foreign_keys;
