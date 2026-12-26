-- 01_db_migration: one-time email codes (signup, password reset, password change).
-- Applied to lc_staging (Windows staging PC) on 2026-12-26 as root.
-- Run as root (the gateway user lc_stage_rw cannot CREATE). Safe to rerun.
USE lc_staging;

CREATE TABLE IF NOT EXISTS `email_codes` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `purpose` VARCHAR(32) NOT NULL,
    `code_hash` VARCHAR(64) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `expires_at` DATETIME(3) NOT NULL,
    `consumed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `email_codes_email_purpose_created_at_idx`(`email`, `purpose`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
