-- LessonCloud app tables for MySQL/MariaDB, generated from packages/db/prisma/schema.prisma
-- (prisma migrate diff --from-empty --to-schema-datamodel packages/db/prisma/schema.prisma --script).
-- Run in phpMyAdmin on an EMPTY database, then cpanel/gateway/private/schema.sql.

-- CreateTable
CREATE TABLE `tenants` (
    `kind` VARCHAR(20) NOT NULL DEFAULT 'organization',
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `slug` VARCHAR(60) NOT NULL,
    `status` ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
    `suspended_at` DATETIME(3) NULL,
    `suspended_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `tenants_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `roles` (
    `id` CHAR(36) NOT NULL,
    `name` ENUM('Learner', 'SuperAdmin', 'TenantAdmin', 'Creator', 'Assessor', 'Developer', 'Viewer') NOT NULL,
    `description` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `roles_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `learning_profile` JSON NULL,
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `full_name` VARCHAR(120) NOT NULL,
    `supabase_id` CHAR(36) NULL,
    `password_hash` VARCHAR(191) NULL,
    `google_id` VARCHAR(120) NULL,
    `wallet_address` VARCHAR(42) NULL,
    `status` ENUM('invited', 'active', 'suspended') NOT NULL DEFAULT 'active',
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `users_supabase_id_idx`(`supabase_id`),
    INDEX `users_email_idx`(`email`),
    INDEX `users_google_id_idx`(`google_id`),
    UNIQUE INDEX `users_tenant_id_email_key`(`tenant_id`, `email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_roles` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `role_id` CHAR(36) NOT NULL,
    `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `assigned_by_id` CHAR(36) NULL,

    INDEX `user_roles_tenant_id_role_id_idx`(`tenant_id`, `role_id`),
    UNIQUE INDEX `user_roles_user_id_tenant_id_key`(`user_id`, `tenant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wallets` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NULL,
    `address` VARCHAR(42) NOT NULL,
    `type` ENUM('managed', 'linked') NOT NULL,
    `derivation_index` INTEGER NULL,
    `label` VARCHAR(120) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `wallets_user_id_idx`(`user_id`),
    UNIQUE INDEX `wallets_tenant_id_address_key`(`tenant_id`, `address`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invites` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `role` ENUM('Learner', 'SuperAdmin', 'TenantAdmin', 'Creator', 'Assessor', 'Developer', 'Viewer') NOT NULL,
    `token_hash` VARCHAR(255) NOT NULL,
    `invited_by_id` CHAR(36) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `accepted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `invites_token_hash_key`(`token_hash`),
    INDEX `invites_tenant_id_email_idx`(`tenant_id`, `email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tenant_settings` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `default_polycount_budget` INTEGER NULL,
    `required_metadata_fields` JSON NOT NULL,
    `allowed_categories` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `tenant_settings_tenant_id_key`(`tenant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `webhooks` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `url` VARCHAR(500) NOT NULL,
    `secret` VARCHAR(255) NOT NULL,
    `events` JSON NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `webhooks_tenant_id_is_active_idx`(`tenant_id`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assets` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `creator_id` CHAR(36) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `description` VARCHAR(4000) NULL,
    `category` VARCHAR(60) NOT NULL,
    `tags` JSON NOT NULL,
    `metadata` JSON NULL,
    `status` ENUM('draft', 'pending', 'needs_manual_review', 'approved', 'rejected', 'revision', 'published') NOT NULL DEFAULT 'draft',
    `current_version_id` CHAR(36) NULL,
    `manifest_url` VARCHAR(1000) NULL,
    `xr_manifest_ref` VARCHAR(255) NULL,
    `published_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `assets_tenant_id_status_created_at_idx`(`tenant_id`, `status`, `created_at`),
    INDEX `assets_tenant_id_creator_id_idx`(`tenant_id`, `creator_id`),
    INDEX `assets_tenant_id_name_idx`(`tenant_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lessons` (
    `blocks` JSON NULL,
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NULL,
    `asset_version_id` CHAR(36) NULL,
    `title` VARCHAR(200) NOT NULL,
    `summary` VARCHAR(2000) NOT NULL,
    `narration` VARCHAR(8000) NOT NULL,
    `outline` JSON NOT NULL,
    `questions` JSON NOT NULL,
    `passing_score` INTEGER NOT NULL DEFAULT 80,
    `is_published` BOOLEAN NOT NULL DEFAULT false,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `lessons_tenant_id_asset_id_created_at_idx`(`tenant_id`, `asset_id`, `created_at`),
    INDEX `lessons_tenant_id_is_published_idx`(`tenant_id`, `is_published`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `courses` (
    `learning_meta` JSON NULL,
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `slug` VARCHAR(120) NOT NULL,
    `description` VARCHAR(4000) NOT NULL,
    `is_published` BOOLEAN NOT NULL DEFAULT false,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `courses_tenant_id_is_published_updated_at_idx`(`tenant_id`, `is_published`, `updated_at`),
    UNIQUE INDEX `courses_tenant_id_slug_key`(`tenant_id`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `course_lessons` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `course_id` CHAR(36) NOT NULL,
    `lesson_id` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL,

    INDEX `course_lessons_tenant_id_lesson_id_idx`(`tenant_id`, `lesson_id`),
    UNIQUE INDEX `course_lessons_course_id_lesson_id_key`(`course_id`, `lesson_id`),
    UNIQUE INDEX `course_lessons_course_id_position_key`(`course_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `course_enrollments` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `course_id` CHAR(36) NOT NULL,
    `learner_id` CHAR(36) NOT NULL,
    `status` ENUM('active', 'completed') NOT NULL DEFAULT 'active',
    `enrolled_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,

    INDEX `course_enrollments_tenant_id_learner_id_status_idx`(`tenant_id`, `learner_id`, `status`),
    UNIQUE INDEX `course_enrollments_course_id_learner_id_key`(`course_id`, `learner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `spatial_rooms` (
    `learning_state` JSON NULL,
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `status` ENUM('draft', 'live', 'archived') NOT NULL DEFAULT 'draft',
    `lesson_id` CHAR(36) NULL,
    `asset_id` CHAR(36) NULL,
    `world_state` JSON NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `spatial_rooms_tenant_id_status_updated_at_idx`(`tenant_id`, `status`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `spatial_participants` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `room_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `pose` JSON NULL,
    `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `spatial_participants_tenant_id_room_id_last_seen_at_idx`(`tenant_id`, `room_id`, `last_seen_at`),
    UNIQUE INDEX `spatial_participants_room_id_user_id_key`(`room_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `iot_devices` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `label` VARCHAR(160) NOT NULL,
    `secret_hash` VARCHAR(64) NOT NULL,
    `status` ENUM('active', 'disabled') NOT NULL DEFAULT 'active',
    `metadata` JSON NULL,
    `last_seen_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `iot_devices_tenant_id_status_updated_at_idx`(`tenant_id`, `status`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `device_telemetry` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `device_id` CHAR(36) NOT NULL,
    `payload` JSON NOT NULL,
    `event_at` DATETIME(3) NULL,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `device_telemetry_tenant_id_device_id_received_at_idx`(`tenant_id`, `device_id`, `received_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `digital_twins` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `device_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NULL,
    `label` VARCHAR(160) NOT NULL,
    `state` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `digital_twins_tenant_id_updated_at_idx`(`tenant_id`, `updated_at`),
    UNIQUE INDEX `digital_twins_tenant_id_device_id_label_key`(`tenant_id`, `device_id`, `label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `simulation_scenarios` (
    `learning_scope` VARCHAR(20) NOT NULL DEFAULT 'workspace',
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` VARCHAR(4000) NOT NULL,
    `status` ENUM('draft', 'published') NOT NULL DEFAULT 'draft',
    `lesson_id` CHAR(36) NULL,
    `twin_id` CHAR(36) NULL,
    `rubric` JSON NOT NULL,
    `experience` JSON NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `simulation_scenarios_tenant_id_status_updated_at_idx`(`tenant_id`, `status`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scenario_attempts` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `scenario_id` CHAR(36) NOT NULL,
    `learner_id` CHAR(36) NOT NULL,
    `evidence` JSON NOT NULL,
    `score` INTEGER NOT NULL,
    `passed` BOOLEAN NOT NULL,
    `completed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `scenario_attempts_tenant_id_learner_id_completed_at_idx`(`tenant_id`, `learner_id`, `completed_at`),
    INDEX `scenario_attempts_tenant_id_scenario_id_idx`(`tenant_id`, `scenario_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `experience_runs` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `scenario_id` CHAR(36) NOT NULL,
    `learner_id` CHAR(36) NOT NULL,
    `mode` VARCHAR(20) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'active',
    `revision` INTEGER NOT NULL DEFAULT 0,
    `definition` JSON NOT NULL,
    `state` JSON NOT NULL,
    `attempt_id` CHAR(36) NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `completed_at` DATETIME(3) NULL,

    UNIQUE INDEX `experience_runs_attempt_id_key`(`attempt_id`),
    INDEX `experience_runs_tenant_id_learner_id_scenario_id_status_idx`(`tenant_id`, `learner_id`, `scenario_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `experience_events` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `event_key` CHAR(36) NOT NULL,
    `sequence` INTEGER NOT NULL,
    `step_id` VARCHAR(80) NOT NULL,
    `action` JSON NOT NULL,
    `outcome` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `experience_events_tenant_id_run_id_sequence_idx`(`tenant_id`, `run_id`, `sequence`),
    UNIQUE INDEX `experience_events_run_id_event_key_key`(`run_id`, `event_key`),
    UNIQUE INDEX `experience_events_run_id_sequence_key`(`run_id`, `sequence`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `field_guides` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` VARCHAR(4000) NOT NULL,
    `status` ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
    `lesson_id` CHAR(36) NULL,
    `asset_id` CHAR(36) NULL,
    `steps` JSON NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `field_guides_tenant_id_status_updated_at_idx`(`tenant_id`, `status`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `field_guide_runs` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `guide_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `completed_steps` JSON NOT NULL,
    `device` VARCHAR(40) NULL,
    `completed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `field_guide_runs_tenant_id_user_id_completed_at_idx`(`tenant_id`, `user_id`, `completed_at`),
    INDEX `field_guide_runs_tenant_id_guide_id_idx`(`tenant_id`, `guide_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `venture_plans` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `problem` VARCHAR(4000) NOT NULL,
    `customer` VARCHAR(2000) NOT NULL,
    `solution` VARCHAR(4000) NOT NULL,
    `next_milestone` VARCHAR(1000) NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `venture_plans_tenant_id_updated_at_idx`(`tenant_id`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_attempts` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `lesson_id` CHAR(36) NOT NULL,
    `learner_id` CHAR(36) NOT NULL,
    `answers` JSON NOT NULL,
    `score` INTEGER NOT NULL,
    `passed` BOOLEAN NOT NULL,
    `stage` VARCHAR(20) NOT NULL,
    `completed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lesson_attempts_tenant_id_learner_id_completed_at_idx`(`tenant_id`, `learner_id`, `completed_at`),
    INDEX `lesson_attempts_tenant_id_lesson_id_idx`(`tenant_id`, `lesson_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `skill_credentials` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `attempt_id` CHAR(36) NOT NULL,
    `learner_id` CHAR(36) NOT NULL,
    `verification_hash` VARCHAR(64) NOT NULL,
    `issued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `mint_status` ENUM('pending', 'minted', 'failed', 'skipped') NOT NULL DEFAULT 'pending',
    `token_id` BIGINT NULL,
    `contract_address` VARCHAR(42) NULL,
    `tx_hash` VARCHAR(66) NULL,
    `mint_error` VARCHAR(500) NULL,
    `minted_at` DATETIME(3) NULL,

    UNIQUE INDEX `skill_credentials_attempt_id_key`(`attempt_id`),
    UNIQUE INDEX `skill_credentials_verification_hash_key`(`verification_hash`),
    INDEX `skill_credentials_tenant_id_learner_id_issued_at_idx`(`tenant_id`, `learner_id`, `issued_at`),
    INDEX `skill_credentials_tenant_id_mint_status_idx`(`tenant_id`, `mint_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_versions` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `version_number` INTEGER NOT NULL,
    `format` VARCHAR(10) NOT NULL,
    `size_bytes` BIGINT NOT NULL,
    `polycount` INTEGER NULL,
    `vertices` INTEGER NULL,
    `materials` INTEGER NULL,
    `animations` INTEGER NULL,
    `textures` INTEGER NULL,
    `ipfs_cid` VARCHAR(120) NULL,
    `pin_status` ENUM('pending', 'pinning', 'pinned', 'failed') NOT NULL DEFAULT 'pending',
    `source_tool` VARCHAR(60) NULL,
    `source_license` VARCHAR(120) NULL,
    `source_attribution` VARCHAR(500) NULL,
    `source_url` VARCHAR(1000) NULL,
    `mesh_metadata` JSON NULL,
    `is_derivative` BOOLEAN NOT NULL DEFAULT false,
    `derivative_of_version_id` CHAR(36) NULL,
    `staging_path` VARCHAR(500) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `asset_versions_tenant_id_pin_status_idx`(`tenant_id`, `pin_status`),
    UNIQUE INDEX `asset_versions_asset_id_version_number_key`(`asset_id`, `version_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_suggestions` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `asset_version_id` CHAR(36) NOT NULL,
    `suggested_tags` JSON NOT NULL,
    `suggested_description` VARCHAR(191) NOT NULL,
    `quality_flags` JSON NOT NULL,
    `confidence` DOUBLE NOT NULL DEFAULT 0,
    `model_version` VARCHAR(80) NOT NULL,
    `prompt_version` VARCHAR(40) NOT NULL,
    `latency_ms` INTEGER NULL,
    `needs_manual_review` BOOLEAN NOT NULL DEFAULT false,
    `raw_response` JSON NULL,
    `accepted_tags` JSON NOT NULL,
    `accepted_description` VARCHAR(191) NULL,
    `accepted_at` DATETIME(3) NULL,
    `accepted_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ai_suggestions_asset_version_id_key`(`asset_version_id`),
    INDEX `ai_suggestions_tenant_id_needs_manual_review_idx`(`tenant_id`, `needs_manual_review`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `review_decisions` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `asset_version_id` CHAR(36) NOT NULL,
    `assessor_id` CHAR(36) NOT NULL,
    `decision` ENUM('approved', 'rejected', 'revision') NOT NULL,
    `comment` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `review_decisions_tenant_id_asset_id_created_at_idx`(`tenant_id`, `asset_id`, `created_at`),
    INDEX `review_decisions_tenant_id_created_at_idx`(`tenant_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `review_comments` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `author_id` CHAR(36) NULL,
    `parent_id` CHAR(36) NULL,
    `body` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `review_comments_tenant_id_asset_id_created_at_idx`(`tenant_id`, `asset_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `licenses` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `asset_version_id` CHAR(36) NOT NULL,
    `approver_id` CHAR(36) NULL,
    `token_id` BIGINT NOT NULL,
    `contract_address` VARCHAR(42) NOT NULL,
    `tx_hash` VARCHAR(66) NULL,
    `block_number` BIGINT NULL,
    `gas_used` BIGINT NULL,
    `ipfs_metadata_cid` VARCHAR(120) NULL,
    `license_terms_hash` VARCHAR(66) NOT NULL,
    `license_type` VARCHAR(40) NOT NULL,
    `license_terms` VARCHAR(191) NULL,
    `recipient_address` VARCHAR(42) NULL,
    `status` ENUM('active', 'revoked') NOT NULL DEFAULT 'active',
    `revoked_reason` VARCHAR(500) NULL,
    `revoked_at` DATETIME(3) NULL,
    `revoked_tx_hash` VARCHAR(66) NULL,
    `minted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `licenses_tenant_id_status_idx`(`tenant_id`, `status`),
    INDEX `licenses_tenant_id_asset_id_idx`(`tenant_id`, `asset_id`),
    UNIQUE INDEX `licenses_tenant_id_token_id_key`(`tenant_id`, `token_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `token_hash` VARCHAR(255) NOT NULL,
    `user_agent` VARCHAR(300) NULL,
    `ip_address` VARCHAR(64) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `revoked_reason` VARCHAR(120) NULL,
    `replaced_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_used_at` DATETIME(3) NULL,

    UNIQUE INDEX `sessions_token_hash_key`(`token_hash`),
    INDEX `sessions_tenant_id_user_id_revoked_at_idx`(`tenant_id`, `user_id`, `revoked_at`),
    INDEX `sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `public_catalog_entries` (
    `id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `tenant_name` VARCHAR(120) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `description` VARCHAR(4000) NULL,
    `category` VARCHAR(60) NOT NULL,
    `tags` JSON NOT NULL,
    `format` VARCHAR(10) NOT NULL,
    `size_bytes` BIGINT NOT NULL,
    `polycount` INTEGER NULL,
    `vertices` INTEGER NULL,
    `materials` INTEGER NULL,
    `textures` INTEGER NULL,
    `animations` INTEGER NULL,
    `ipfs_cid` VARCHAR(120) NOT NULL,
    `license_type` VARCHAR(40) NOT NULL,
    `license_terms` VARCHAR(191) NULL,
    `token_id` BIGINT NULL,
    `contract_address` VARCHAR(42) NULL,
    `tx_hash` VARCHAR(66) NULL,
    `license_metadata_cid` VARCHAR(120) NULL,
    `xr_manifest_ref` VARCHAR(255) NULL,
    `source_license` VARCHAR(120) NULL,
    `source_attribution` VARCHAR(500) NULL,
    `source_url` VARCHAR(1000) NULL,
    `published_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `price_cents` INTEGER NOT NULL DEFAULT 0,
    `currency` VARCHAR(3) NOT NULL DEFAULT 'USD',

    UNIQUE INDEX `public_catalog_entries_asset_id_key`(`asset_id`),
    INDEX `public_catalog_entries_published_at_idx`(`published_at`),
    INDEX `public_catalog_entries_category_published_at_idx`(`category`, `published_at`),
    INDEX `public_catalog_entries_tenant_id_idx`(`tenant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_likes` (
    `id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `liker_tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `asset_likes_asset_id_idx`(`asset_id`),
    INDEX `asset_likes_user_id_created_at_idx`(`user_id`, `created_at`),
    UNIQUE INDEX `asset_likes_asset_id_user_id_key`(`asset_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_comments` (
    `id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `author_tenant_id` CHAR(36) NOT NULL,
    `author_id` CHAR(36) NOT NULL,
    `author_name` VARCHAR(120) NOT NULL,
    `author_tenant_name` VARCHAR(120) NOT NULL,
    `body` VARCHAR(2000) NOT NULL,
    `hidden_at` DATETIME(6) NULL,
    `hidden_by_id` CHAR(36) NULL,
    `hidden_reason` VARCHAR(200) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `asset_comments_asset_id_created_at_idx`(`asset_id`, `created_at`),
    INDEX `asset_comments_author_id_created_at_idx`(`author_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `api_keys` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `label` VARCHAR(80) NOT NULL,
    `prefix` VARCHAR(64) NOT NULL,
    `hashed_key` VARCHAR(255) NOT NULL,
    `last_used_at` DATETIME(3) NULL,
    `expires_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `api_keys_hashed_key_key`(`hashed_key`),
    INDEX `api_keys_prefix_idx`(`prefix`),
    INDEX `api_keys_tenant_id_revoked_at_idx`(`tenant_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `type` VARCHAR(60) NOT NULL,
    `payload` JSON NOT NULL,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_tenant_id_user_id_read_at_idx`(`tenant_id`, `user_id`, `read_at`),
    INDEX `notifications_tenant_id_created_at_idx`(`tenant_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NULL,
    `actor_id` CHAR(36) NULL,
    `actor_label` VARCHAR(200) NULL,
    `action` VARCHAR(60) NOT NULL,
    `entity_type` VARCHAR(60) NOT NULL,
    `entity_id` VARCHAR(60) NULL,
    `before_state` JSON NULL,
    `after_state` JSON NULL,
    `tx_hash` VARCHAR(66) NULL,
    `block_number` BIGINT NULL,
    `gas_used` BIGINT NULL,
    `ipfs_cid` VARCHAR(120) NULL,
    `request_id` VARCHAR(64) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_tenant_id_created_at_idx`(`tenant_id`, `created_at`),
    INDEX `audit_logs_tenant_id_action_created_at_idx`(`tenant_id`, `action`, `created_at`),
    INDEX `audit_logs_tenant_id_entity_type_entity_id_idx`(`tenant_id`, `entity_type`, `entity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `jobs` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `queue` ENUM('learning', 'ai_enrichment', 'ipfs_pin', 'blender_optimize', 'chain_license', 'xr_publish', 'notify', 'skill_credential') NOT NULL,
    `status` ENUM('queued', 'active', 'completed', 'failed', 'delayed') NOT NULL DEFAULT 'queued',
    `entity_type` VARCHAR(60) NULL,
    `entity_id` VARCHAR(60) NULL,
    `payload` JSON NOT NULL,
    `result` JSON NULL,
    `error` VARCHAR(191) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `max_attempts` INTEGER NOT NULL DEFAULT 1,
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `jobs_tenant_id_created_at_idx`(`tenant_id`, `created_at`),
    INDEX `jobs_tenant_id_entity_type_entity_id_idx`(`tenant_id`, `entity_type`, `entity_id`),
    INDEX `jobs_tenant_id_status_idx`(`tenant_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_progress` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `lesson_id` CHAR(36) NOT NULL,
    `learner_id` CHAR(36) NOT NULL,
    `asset_version_id` CHAR(36) NULL,
    `step` INTEGER NOT NULL DEFAULT 0,
    `assessment` BOOLEAN NOT NULL DEFAULT false,
    `answers` JSON NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `lesson_progress_tenant_id_learner_id_idx`(`tenant_id`, `learner_id`),
    UNIQUE INDEX `lesson_progress_tenant_id_lesson_id_learner_id_key`(`tenant_id`, `lesson_id`, `learner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `orders` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `buyer_user_id` CHAR(36) NOT NULL,
    `seller_tenant_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `amount_cents` INTEGER NOT NULL,
    `currency` VARCHAR(3) NOT NULL,
    `status` ENUM('pending', 'paid', 'failed', 'refunded', 'cancelled') NOT NULL DEFAULT 'pending',
    `provider` ENUM('dev', 'stripe') NOT NULL DEFAULT 'dev',
    `provider_ref` VARCHAR(200) NULL,
    `checkout_url` VARCHAR(1000) NULL,
    `paid_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `orders_tenant_id_created_at_idx`(`tenant_id`, `created_at`),
    INDEX `orders_tenant_id_buyer_user_id_idx`(`tenant_id`, `buyer_user_id`),
    INDEX `orders_asset_id_idx`(`asset_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `entitlements` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `order_id` CHAR(36) NULL,
    `seller_tenant_id` CHAR(36) NOT NULL,
    `granted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `revoked_at` DATETIME(3) NULL,

    UNIQUE INDEX `entitlements_order_id_key`(`order_id`),
    INDEX `entitlements_tenant_id_asset_id_idx`(`tenant_id`, `asset_id`),
    UNIQUE INDEX `entitlements_tenant_id_user_id_asset_id_key`(`tenant_id`, `user_id`, `asset_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `royalty_ledgers` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `order_id` CHAR(36) NOT NULL,
    `asset_id` CHAR(36) NOT NULL,
    `amount_cents` INTEGER NOT NULL,
    `currency` VARCHAR(3) NOT NULL,
    `platform_bps` INTEGER NOT NULL DEFAULT 1000,
    `seller_cents` INTEGER NOT NULL,
    `platform_cents` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `royalty_ledgers_tenant_id_created_at_idx`(`tenant_id`, `created_at`),
    INDEX `royalty_ledgers_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_sources` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `mime` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ready',
    `metadata` JSON NULL,
    `storage_path` VARCHAR(191) NULL,
    `passages` JSON NOT NULL,
    `error` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_sources_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_classes` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `token_hash` VARCHAR(64) NULL,
    `token_expires_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `learning_classes_token_hash_key`(`token_hash`),
    INDEX `learning_classes_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_class_members` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `class_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_class_members_tenant_id_user_id_idx`(`tenant_id`, `user_id`),
    UNIQUE INDEX `learning_class_members_class_id_user_id_key`(`class_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_assignments` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `class_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `release_id` CHAR(36) NOT NULL,
    `due_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_assignments_tenant_id_class_id_idx`(`tenant_id`, `class_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_program_units` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `course_id` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `requirement` VARCHAR(30) NOT NULL DEFAULT 'pass_assessment',
    `lesson_id` CHAR(36) NULL,
    `scenario_id` CHAR(36) NULL,

    INDEX `learning_program_units_tenant_id_course_id_idx`(`tenant_id`, `course_id`),
    UNIQUE INDEX `learning_program_units_course_id_position_key`(`course_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_tasks` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'queued',
    `input` JSON NOT NULL,
    `progress` JSON NOT NULL,
    `result` JSON NULL,
    `error` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `learning_tasks_tenant_id_owner_id_created_at_idx`(`tenant_id`, `owner_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_plans` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `definition` JSON NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `review` JSON NULL,
    `updated_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lesson_plans_tenant_id_owner_id_updated_at_idx`(`tenant_id`, `owner_id`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_plan_releases` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `plan_id` CHAR(36) NOT NULL,
    `revision` INTEGER NOT NULL,
    `definition` JSON NOT NULL,
    `source_excerpts` JSON NOT NULL,
    `reviewed` BOOLEAN NOT NULL DEFAULT false,
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'private',
    `licensing` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lesson_plan_releases_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    UNIQUE INDEX `lesson_plan_releases_plan_id_revision_key`(`plan_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_shares` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `release_id` CHAR(36) NOT NULL,
    `token_hash` VARCHAR(64) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lesson_shares_tenant_id_release_id_idx`(`tenant_id`, `release_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_grants` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `release_tenant_id` CHAR(36) NOT NULL,
    `release_id` CHAR(36) NOT NULL,
    `share_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lesson_grants_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    UNIQUE INDEX `lesson_grants_owner_id_share_id_key`(`owner_id`, `share_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_studies` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `release_id` CHAR(36) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `state` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `lesson_studies_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    UNIQUE INDEX `lesson_studies_release_id_owner_id_key`(`release_id`, `owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_folders` (
    `scope` VARCHAR(10) NOT NULL DEFAULT 'all',
    `parent_id` CHAR(36) NULL,
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_folders_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    INDEX `learning_folders_parent_id_idx`(`parent_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_folder_items` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `folder_id` CHAR(36) NOT NULL,
    `plan_id` CHAR(36) NULL,
    `source_id` CHAR(36) NULL,

    INDEX `learning_folder_items_tenant_folder_idx`(`tenant_id`, `folder_id`),
    UNIQUE INDEX `learning_folder_items_folder_id_plan_id_key`(`folder_id`, `plan_id`),
    UNIQUE INDEX `learning_folder_items_folder_id_source_id_key`(`folder_id`, `source_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_threads` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `folder_id` CHAR(36) NULL,
    `title` VARCHAR(200) NOT NULL,
    `messages` JSON NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `lesson_session` JSON NULL,
    `updated_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_threads_tenant_id_owner_id_updated_at_idx`(`tenant_id`, `owner_id`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `public_lesson_entries` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `summary` VARCHAR(2000) NOT NULL,
    `audience` VARCHAR(200) NOT NULL,
    `duration_minutes` INTEGER NOT NULL,
    `author_label` VARCHAR(120) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `public_lesson_entries_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_agent_runs` (
    `workflow_version` INTEGER NOT NULL DEFAULT 1,
    `plan_version` INTEGER NOT NULL DEFAULT 0,
    `state` JSON NOT NULL,
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `engine` VARCHAR(20) NOT NULL,
    `dispatched_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_agent_runs_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    UNIQUE INDEX `learning_agent_runs_owner_key`(`id`, `tenant_id`, `owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_agent_events` (
    `sequence` INTEGER NOT NULL AUTO_INCREMENT,
    `tenant_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `payload` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_agent_events_tenant_id_run_id_sequence_idx`(`tenant_id`, `run_id`, `sequence`),
    PRIMARY KEY (`sequence`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_source_collections` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `source_ids` JSON NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `learning_source_collections_tenant_id_owner_id_idx`(`tenant_id`, `owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_annotation_revisions` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `model_id` CHAR(36) NOT NULL,
    `revision` INTEGER NOT NULL,
    `labels` JSON NOT NULL,
    `reviewed` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_annotation_revisions_tenant_id_owner_id_model_id_idx`(`tenant_id`, `owner_id`, `model_id`),
    UNIQUE INDEX `learning_annotation_revisions_model_id_revision_key`(`model_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_access` (
    `user_id` CHAR(36) NOT NULL,
    `role` VARCHAR(30) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `secret_cipher` VARCHAR(191) NULL,
    `pending_cipher` VARCHAR(191) NULL,
    `recovery_hashes` JSON NOT NULL,
    `last_totp_step` BIGINT NOT NULL DEFAULT -1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_console_sessions` (
    `token_hash` VARCHAR(64) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `credential_hash` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `platform_console_sessions_user_id_idx`(`user_id`),
    PRIMARY KEY (`token_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_events` (
    `id` CHAR(36) NOT NULL,
    `actor_id` CHAR(36) NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `target_id` CHAR(36) NULL,
    `details` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `platform_events_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `harness_steps` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `key` VARCHAR(120) NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(30) NOT NULL DEFAULT 'awaiting_approval',
    `intent` JSON NOT NULL,
    `manifest` JSON NOT NULL,
    `manifest_hash` VARCHAR(64) NOT NULL,
    `depends_on` JSON NOT NULL,
    `result` JSON NULL,
    `error` VARCHAR(191) NULL,
    `approved_at` DATETIME(3) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `lease_until` DATETIME(3) NULL,
    `lease_token` CHAR(36) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `harness_steps_tenant_id_owner_id_status_idx`(`tenant_id`, `owner_id`, `status`),
    UNIQUE INDEX `harness_steps_owner_key`(`id`, `run_id`, `tenant_id`, `owner_id`),
    UNIQUE INDEX `harness_steps_run_id_key_key`(`run_id`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `harness_approvals` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `step_id` CHAR(36) NOT NULL,
    `revision` INTEGER NOT NULL,
    `manifest_hash` VARCHAR(64) NOT NULL,
    `decision` VARCHAR(20) NOT NULL,
    `request_key` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `harness_approvals_step_id_revision_key`(`step_id`, `revision`),
    UNIQUE INDEX `harness_approvals_owner_id_request_key_key`(`owner_id`, `request_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `harness_outbox` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `operation_key` VARCHAR(160) NOT NULL,
    `queue` VARCHAR(40) NOT NULL DEFAULT 'learning',
    `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `available_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lease_until` DATETIME(3) NULL,
    `dispatched_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `harness_outbox_operation_key_key`(`operation_key`),
    INDEX `harness_outbox_status_available_at_idx`(`status`, `available_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `harness_artifacts` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `step_id` CHAR(36) NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `reference_id` CHAR(36) NULL,
    `result` JSON NOT NULL,
    `fingerprint` VARCHAR(64) NOT NULL,
    `review_status` VARCHAR(20) NOT NULL DEFAULT 'unreviewed',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `harness_artifacts_step_id_key`(`step_id`),
    INDEX `harness_artifacts_tenant_id_owner_id_run_id_idx`(`tenant_id`, `owner_id`, `run_id`),
    UNIQUE INDEX `harness_artifacts_owner_key`(`id`, `tenant_id`, `owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `harness_usage` (
    `expires_at` DATETIME(3) NOT NULL,
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `step_id` CHAR(36) NULL,
    `provider` VARCHAR(40) NOT NULL,
    `model` VARCHAR(160) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'reserved',
    `input_tokens` INTEGER NOT NULL DEFAULT 0,
    `output_tokens` INTEGER NOT NULL DEFAULT 0,
    `reserved_tokens` INTEGER NOT NULL DEFAULT 0,
    `elapsed_ms` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `harness_usage_tenant_id_run_id_idx`(`tenant_id`, `run_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `harness_feedback` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `artifact_id` CHAR(36) NOT NULL,
    `rating` INTEGER NOT NULL,
    `reason` VARCHAR(2000) NOT NULL DEFAULT '',
    `correction` VARCHAR(8000) NOT NULL DEFAULT '',
    `consent` BOOLEAN NOT NULL DEFAULT false,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `harness_feedback_tenant_id_owner_id_artifact_id_idx`(`tenant_id`, `owner_id`, `artifact_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `harness_governance` (
    `id` CHAR(36) NOT NULL,
    `kind` VARCHAR(30) NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'draft',
    `version` INTEGER NOT NULL DEFAULT 1,
    `parent_id` CHAR(36) NULL,
    `actor_id` CHAR(36) NOT NULL,
    `payload` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `harness_governance_kind_status_created_at_idx`(`kind`, `status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wallets` ADD CONSTRAINT `wallets_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wallets` ADD CONSTRAINT `wallets_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invites` ADD CONSTRAINT `invites_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invites` ADD CONSTRAINT `invites_invited_by_id_fkey` FOREIGN KEY (`invited_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenant_settings` ADD CONSTRAINT `tenant_settings_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `webhooks` ADD CONSTRAINT `webhooks_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assets` ADD CONSTRAINT `assets_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assets` ADD CONSTRAINT `assets_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assets` ADD CONSTRAINT `assets_current_version_id_fkey` FOREIGN KEY (`current_version_id`) REFERENCES `asset_versions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lessons` ADD CONSTRAINT `lessons_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lessons` ADD CONSTRAINT `lessons_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lessons` ADD CONSTRAINT `lessons_asset_version_id_fkey` FOREIGN KEY (`asset_version_id`) REFERENCES `asset_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lessons` ADD CONSTRAINT `lessons_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `courses` ADD CONSTRAINT `courses_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `courses` ADD CONSTRAINT `courses_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_lessons` ADD CONSTRAINT `course_lessons_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_lessons` ADD CONSTRAINT `course_lessons_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_lessons` ADD CONSTRAINT `course_lessons_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_enrollments` ADD CONSTRAINT `course_enrollments_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_enrollments` ADD CONSTRAINT `course_enrollments_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_enrollments` ADD CONSTRAINT `course_enrollments_learner_id_fkey` FOREIGN KEY (`learner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spatial_rooms` ADD CONSTRAINT `spatial_rooms_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spatial_rooms` ADD CONSTRAINT `spatial_rooms_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spatial_rooms` ADD CONSTRAINT `spatial_rooms_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spatial_rooms` ADD CONSTRAINT `spatial_rooms_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spatial_participants` ADD CONSTRAINT `spatial_participants_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spatial_participants` ADD CONSTRAINT `spatial_participants_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `spatial_rooms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spatial_participants` ADD CONSTRAINT `spatial_participants_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `iot_devices` ADD CONSTRAINT `iot_devices_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `iot_devices` ADD CONSTRAINT `iot_devices_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_telemetry` ADD CONSTRAINT `device_telemetry_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_telemetry` ADD CONSTRAINT `device_telemetry_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `iot_devices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `digital_twins` ADD CONSTRAINT `digital_twins_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `digital_twins` ADD CONSTRAINT `digital_twins_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `iot_devices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `digital_twins` ADD CONSTRAINT `digital_twins_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `simulation_scenarios` ADD CONSTRAINT `simulation_scenarios_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `simulation_scenarios` ADD CONSTRAINT `simulation_scenarios_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `simulation_scenarios` ADD CONSTRAINT `simulation_scenarios_twin_id_fkey` FOREIGN KEY (`twin_id`) REFERENCES `digital_twins`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `simulation_scenarios` ADD CONSTRAINT `simulation_scenarios_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scenario_attempts` ADD CONSTRAINT `scenario_attempts_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scenario_attempts` ADD CONSTRAINT `scenario_attempts_scenario_id_fkey` FOREIGN KEY (`scenario_id`) REFERENCES `simulation_scenarios`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scenario_attempts` ADD CONSTRAINT `scenario_attempts_learner_id_fkey` FOREIGN KEY (`learner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `experience_runs` ADD CONSTRAINT `experience_runs_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `experience_runs` ADD CONSTRAINT `experience_runs_scenario_id_fkey` FOREIGN KEY (`scenario_id`) REFERENCES `simulation_scenarios`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `experience_runs` ADD CONSTRAINT `experience_runs_learner_id_fkey` FOREIGN KEY (`learner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `experience_runs` ADD CONSTRAINT `experience_runs_attempt_id_fkey` FOREIGN KEY (`attempt_id`) REFERENCES `scenario_attempts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `experience_events` ADD CONSTRAINT `experience_events_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `experience_events` ADD CONSTRAINT `experience_events_run_id_fkey` FOREIGN KEY (`run_id`) REFERENCES `experience_runs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `field_guides` ADD CONSTRAINT `field_guides_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `field_guides` ADD CONSTRAINT `field_guides_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `field_guides` ADD CONSTRAINT `field_guides_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `field_guides` ADD CONSTRAINT `field_guides_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `field_guide_runs` ADD CONSTRAINT `field_guide_runs_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `field_guide_runs` ADD CONSTRAINT `field_guide_runs_guide_id_fkey` FOREIGN KEY (`guide_id`) REFERENCES `field_guides`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `field_guide_runs` ADD CONSTRAINT `field_guide_runs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `venture_plans` ADD CONSTRAINT `venture_plans_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `venture_plans` ADD CONSTRAINT `venture_plans_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_attempts` ADD CONSTRAINT `lesson_attempts_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_attempts` ADD CONSTRAINT `lesson_attempts_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_attempts` ADD CONSTRAINT `lesson_attempts_learner_id_fkey` FOREIGN KEY (`learner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `skill_credentials` ADD CONSTRAINT `skill_credentials_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `skill_credentials` ADD CONSTRAINT `skill_credentials_attempt_id_fkey` FOREIGN KEY (`attempt_id`) REFERENCES `lesson_attempts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `skill_credentials` ADD CONSTRAINT `skill_credentials_learner_id_fkey` FOREIGN KEY (`learner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_versions` ADD CONSTRAINT `asset_versions_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_versions` ADD CONSTRAINT `asset_versions_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_versions` ADD CONSTRAINT `asset_versions_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_versions` ADD CONSTRAINT `asset_versions_derivative_of_version_id_fkey` FOREIGN KEY (`derivative_of_version_id`) REFERENCES `asset_versions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_suggestions` ADD CONSTRAINT `ai_suggestions_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_suggestions` ADD CONSTRAINT `ai_suggestions_asset_version_id_fkey` FOREIGN KEY (`asset_version_id`) REFERENCES `asset_versions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_decisions` ADD CONSTRAINT `review_decisions_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_decisions` ADD CONSTRAINT `review_decisions_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_decisions` ADD CONSTRAINT `review_decisions_asset_version_id_fkey` FOREIGN KEY (`asset_version_id`) REFERENCES `asset_versions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_decisions` ADD CONSTRAINT `review_decisions_assessor_id_fkey` FOREIGN KEY (`assessor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_comments` ADD CONSTRAINT `review_comments_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_comments` ADD CONSTRAINT `review_comments_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_comments` ADD CONSTRAINT `review_comments_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `review_comments` ADD CONSTRAINT `review_comments_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `review_comments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `licenses` ADD CONSTRAINT `licenses_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `licenses` ADD CONSTRAINT `licenses_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `licenses` ADD CONSTRAINT `licenses_asset_version_id_fkey` FOREIGN KEY (`asset_version_id`) REFERENCES `asset_versions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `licenses` ADD CONSTRAINT `licenses_approver_id_fkey` FOREIGN KEY (`approver_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_likes` ADD CONSTRAINT `asset_likes_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `public_catalog_entries`(`asset_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_comments` ADD CONSTRAINT `asset_comments_asset_id_fkey` FOREIGN KEY (`asset_id`) REFERENCES `public_catalog_entries`(`asset_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `api_keys` ADD CONSTRAINT `api_keys_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `api_keys` ADD CONSTRAINT `api_keys_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_progress` ADD CONSTRAINT `lesson_progress_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_progress` ADD CONSTRAINT `lesson_progress_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_progress` ADD CONSTRAINT `lesson_progress_learner_id_fkey` FOREIGN KEY (`learner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_buyer_user_id_fkey` FOREIGN KEY (`buyer_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `entitlements` ADD CONSTRAINT `entitlements_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `entitlements` ADD CONSTRAINT `entitlements_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `entitlements` ADD CONSTRAINT `entitlements_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `royalty_ledgers` ADD CONSTRAINT `royalty_ledgers_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `royalty_ledgers` ADD CONSTRAINT `royalty_ledgers_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_sources` ADD CONSTRAINT `learning_sources_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_sources` ADD CONSTRAINT `learning_sources_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_classes` ADD CONSTRAINT `learning_classes_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_classes` ADD CONSTRAINT `learning_classes_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_class_members` ADD CONSTRAINT `learning_class_members_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_class_members` ADD CONSTRAINT `learning_class_members_class_id_fkey` FOREIGN KEY (`class_id`) REFERENCES `learning_classes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_class_members` ADD CONSTRAINT `learning_class_members_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_assignments` ADD CONSTRAINT `learning_assignments_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_assignments` ADD CONSTRAINT `learning_assignments_class_id_fkey` FOREIGN KEY (`class_id`) REFERENCES `learning_classes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_program_units` ADD CONSTRAINT `learning_program_units_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_program_units` ADD CONSTRAINT `learning_program_units_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_program_units` ADD CONSTRAINT `learning_program_units_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_program_units` ADD CONSTRAINT `learning_program_units_scenario_id_fkey` FOREIGN KEY (`scenario_id`) REFERENCES `simulation_scenarios`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_tasks` ADD CONSTRAINT `learning_tasks_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_tasks` ADD CONSTRAINT `learning_tasks_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_plans` ADD CONSTRAINT `lesson_plans_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_plans` ADD CONSTRAINT `lesson_plans_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_plan_releases` ADD CONSTRAINT `lesson_plan_releases_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_plan_releases` ADD CONSTRAINT `lesson_plan_releases_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_plan_releases` ADD CONSTRAINT `lesson_plan_releases_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `lesson_plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_shares` ADD CONSTRAINT `lesson_shares_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_shares` ADD CONSTRAINT `lesson_shares_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_shares` ADD CONSTRAINT `lesson_shares_release_id_fkey` FOREIGN KEY (`release_id`) REFERENCES `lesson_plan_releases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_grants` ADD CONSTRAINT `lesson_grants_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_grants` ADD CONSTRAINT `lesson_grants_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_studies` ADD CONSTRAINT `lesson_studies_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_studies` ADD CONSTRAINT `lesson_studies_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_studies` ADD CONSTRAINT `lesson_studies_release_id_fkey` FOREIGN KEY (`release_id`) REFERENCES `lesson_plan_releases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_folders` ADD CONSTRAINT `learning_folders_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `learning_folders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_folders` ADD CONSTRAINT `learning_folders_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_folders` ADD CONSTRAINT `learning_folders_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_folder_items` ADD CONSTRAINT `learning_folder_items_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_folder_items` ADD CONSTRAINT `learning_folder_items_folder_id_fkey` FOREIGN KEY (`folder_id`) REFERENCES `learning_folders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_folder_items` ADD CONSTRAINT `learning_folder_items_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `lesson_plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_folder_items` ADD CONSTRAINT `learning_folder_items_source_id_fkey` FOREIGN KEY (`source_id`) REFERENCES `learning_sources`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_threads` ADD CONSTRAINT `learning_threads_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_threads` ADD CONSTRAINT `learning_threads_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_threads` ADD CONSTRAINT `learning_threads_folder_id_fkey` FOREIGN KEY (`folder_id`) REFERENCES `learning_folders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_access` ADD CONSTRAINT `platform_access_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_console_sessions` ADD CONSTRAINT `platform_console_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `platform_access`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `harness_steps` ADD CONSTRAINT `harness_steps_run_id_tenant_id_owner_id_fkey` FOREIGN KEY (`run_id`, `tenant_id`, `owner_id`) REFERENCES `learning_agent_runs`(`id`, `tenant_id`, `owner_id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `harness_approvals` ADD CONSTRAINT `harness_approvals_step_id_run_id_tenant_id_owner_id_fkey` FOREIGN KEY (`step_id`, `run_id`, `tenant_id`, `owner_id`) REFERENCES `harness_steps`(`id`, `run_id`, `tenant_id`, `owner_id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `harness_outbox` ADD CONSTRAINT `harness_outbox_run_id_tenant_id_owner_id_fkey` FOREIGN KEY (`run_id`, `tenant_id`, `owner_id`) REFERENCES `learning_agent_runs`(`id`, `tenant_id`, `owner_id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `harness_artifacts` ADD CONSTRAINT `harness_artifacts_step_id_run_id_tenant_id_owner_id_fkey` FOREIGN KEY (`step_id`, `run_id`, `tenant_id`, `owner_id`) REFERENCES `harness_steps`(`id`, `run_id`, `tenant_id`, `owner_id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `harness_usage` ADD CONSTRAINT `harness_usage_run_id_tenant_id_owner_id_fkey` FOREIGN KEY (`run_id`, `tenant_id`, `owner_id`) REFERENCES `learning_agent_runs`(`id`, `tenant_id`, `owner_id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `harness_feedback` ADD CONSTRAINT `harness_feedback_artifact_id_tenant_id_owner_id_fkey` FOREIGN KEY (`artifact_id`, `tenant_id`, `owner_id`) REFERENCES `harness_artifacts`(`id`, `tenant_id`, `owner_id`) ON DELETE CASCADE ON UPDATE NO ACTION;

