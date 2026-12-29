-- Idempotent changes for MySQL databases created from an older cpanel/database/schema.sql.
-- Applied by `npm run db:migrate:mysql --upgrade-schema`, or run in phpMyAdmin. MariaDB 10.0.2+.

-- 2026-12-21: conversational lesson sessions (learning_threads.lesson_session).
ALTER TABLE `learning_threads` ADD COLUMN IF NOT EXISTS `lesson_session` JSON NULL AFTER `revision`;

-- 2026-12-26: passkeys for the admin portal (apps/admin-app).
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

-- 2026-12-26: one-time email codes (signup, password reset, password change).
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

-- MSS links are stored atomically with each private learning_sources row.
-- Retain storage_path for old files. Project each active kind without copying signed URLs.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW lesson_model_storage AS
SELECT tenant_id, owner_id, id AS scene_id, created_at,
       IF(storage_path = 'mss:glb', 'mss', 'legacy') AS storage_backend,
       'glb' AS kind,
       JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.mss.modelId')) AS mss_model_id,
       JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.mss.attachmentId')) AS mss_attachment_id
FROM learning_sources WHERE mime = 'model/gltf-binary' AND status = 'ready'
UNION ALL
SELECT tenant_id, owner_id, id, created_at, 'mss', 'thumbnail',
       JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.thumbnailLink.modelId')),
       JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.thumbnailLink.attachmentId'))
FROM learning_sources WHERE storage_path = 'mss:glb' AND status = 'ready'
AND JSON_EXTRACT(metadata, '$.thumbnailLink.modelId') IS NOT NULL
UNION ALL
SELECT tenant_id, owner_id, id, created_at, 'mss', 'usdz',
       JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.usdzLink.modelId')),
       JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.usdzLink.attachmentId'))
FROM learning_sources WHERE storage_path = 'mss:glb' AND status = 'ready'
AND JSON_EXTRACT(metadata, '$.usdzLink.modelId') IS NOT NULL;
