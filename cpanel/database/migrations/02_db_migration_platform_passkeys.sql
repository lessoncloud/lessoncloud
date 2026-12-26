-- 02_db_migration: passkeys for the admin portal (apps/admin-app, server/passkeys.ts).
-- Not yet applied to lc_staging (checked 2026-12-26: the table was missing).
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
-- Removing or resetting a platform_access row removes that administrator's passkeys.
USE lc_staging;

CREATE TABLE IF NOT EXISTS `platform_passkeys` (
    `id` CHAR(64) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `access_hash` CHAR(64) NOT NULL,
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

-- Verify (read-only): expect 12 columns and the foreign key.
-- SELECT COUNT(*) AS columns FROM information_schema.columns
--   WHERE table_schema = 'lc_staging' AND table_name = 'platform_passkeys';
-- SELECT constraint_name FROM information_schema.referential_constraints
--   WHERE constraint_schema = 'lc_staging' AND table_name = 'platform_passkeys';
