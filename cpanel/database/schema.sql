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
CREATE TABLE `platform_passkeys` (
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
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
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

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invites` ADD CONSTRAINT `invites_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invites` ADD CONSTRAINT `invites_invited_by_id_fkey` FOREIGN KEY (`invited_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenant_settings` ADD CONSTRAINT `tenant_settings_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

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
ALTER TABLE `learning_sources` ADD CONSTRAINT `learning_sources_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_sources` ADD CONSTRAINT `learning_sources_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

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
ALTER TABLE `platform_passkeys` ADD CONSTRAINT `platform_passkeys_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `platform_access`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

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
CREATE TABLE IF NOT EXISTS teaching_teams (
  owner_id CHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  members JSON NOT NULL,
  drafts JSON NOT NULL,
  revision INT NOT NULL DEFAULT 1,
  invite_hash CHAR(64) UNIQUE,
  invite_until DATETIME(3),
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS academy_workshops (
  id CHAR(36) PRIMARY KEY,
  host_id CHAR(36) NOT NULL,
  title VARCHAR(100) NOT NULL,
  institution VARCHAR(160) NULL,
  venue VARCHAR(200) NULL,
  city VARCHAR(100) NULL,
  country VARCHAR(80) NULL,
  starts_on DATE NULL,
  ends_on DATE NULL,
  format ENUM('in_person','online','mixed') NULL,
  expected_attendees SMALLINT UNSIGNED NULL,
  meeting_link VARCHAR(300) NULL,
  pathway VARCHAR(48) NOT NULL,
  code CHAR(6) NOT NULL UNIQUE,
  day_no TINYINT NOT NULL DEFAULT 1,
  accepting BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (host_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS academy_progress (
  workshop_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  records JSON NOT NULL,
  joined_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  certificate_id CHAR(36) UNIQUE,
  recipient VARCHAR(120),
  completed_at DATETIME(3),
  PRIMARY KEY (workshop_id,user_id),
  INDEX (user_id),
  FOREIGN KEY (workshop_id) REFERENCES academy_workshops(id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS content_thumbnails (
  target_type ENUM('lesson','scene') NOT NULL,
  target_id CHAR(36) NOT NULL,
  tenant_id CHAR(36) NOT NULL,
  owner_id CHAR(36) NOT NULL,
  mime VARCHAR(40) NOT NULL DEFAULT 'image/webp',
  width SMALLINT UNSIGNED NOT NULL,
  height SMALLINT UNSIGNED NOT NULL,
  bytes INT UNSIGNED NOT NULL,
  image MEDIUMTEXT NOT NULL,
  provenance JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (target_type, target_id),
  INDEX content_thumbnails_owner (tenant_id, owner_id),
  CONSTRAINT content_thumbnails_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Recordings of the AI voice, shared by everyone who asks for the same words (migration 12).
CREATE TABLE IF NOT EXISTS voice_clips (
  clip_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  language VARCHAR(10) NOT NULL,
  voice VARCHAR(40) NOT NULL,
  mime VARCHAR(40) NOT NULL DEFAULT 'audio/wav',
  bytes INT UNSIGNED NOT NULL,
  audio MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (clip_key),
  INDEX voice_clips_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Admin edits to email templates (migration 11). A missing row means the default wording.
CREATE TABLE IF NOT EXISTS email_templates (
  template_key VARCHAR(60) NOT NULL,
  subject VARCHAR(200) NULL,
  heading VARCHAR(200) NULL,
  body TEXT NULL,
  button_label VARCHAR(80) NULL,
  note VARCHAR(400) NULL,
  enabled TINYINT(1) NULL,
  updated_by CHAR(36) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (template_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Versions of the AI's prompts (migration 13). No row in ai_prompt_active means the built-in text.
CREATE TABLE IF NOT EXISTS ai_prompt_versions (
  id CHAR(36) NOT NULL,
  prompt_key VARCHAR(60) NOT NULL,
  version VARCHAR(40) NOT NULL,
  text_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body MEDIUMTEXT NOT NULL,
  source VARCHAR(10) NOT NULL DEFAULT 'admin',
  based_on VARCHAR(40) NULL,
  note VARCHAR(400) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY ai_prompt_versions_text (prompt_key, text_hash),
  INDEX ai_prompt_versions_history (prompt_key, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_prompt_active (
  prompt_key VARCHAR(60) NOT NULL,
  version_id CHAR(36) NOT NULL,
  updated_by CHAR(36) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (prompt_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- People's requests about their personal data (migration 15).
CREATE TABLE IF NOT EXISTS privacy_requests (
  id CHAR(36) NOT NULL PRIMARY KEY,
  kind ENUM('access','correction','erasure','consent','nomination','complaint') NOT NULL,
  status ENUM('open','scheduled','erasing','done','declined','cancelled') NOT NULL DEFAULT 'open',
  email VARCHAR(254) NULL,
  details TEXT NULL,
  account_ids JSON NULL,
  received_at DATETIME(3) NOT NULL,
  scheduled_for DATETIME(3) NULL,
  finished_at DATETIME(3) NULL,
  handled_by CHAR(36) NULL,
  outcome VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX ix_privacy_queue (status, received_at),
  INDEX ix_privacy_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reports about public lessons and shared simulations (migration 16).
CREATE TABLE IF NOT EXISTS content_reports (
  id CHAR(36) NOT NULL PRIMARY KEY,
  target_type ENUM('lesson','simulation','model') NOT NULL,
  target_id CHAR(36) NOT NULL,
  owner_id CHAR(36) NULL,
  title VARCHAR(200) NULL,
  link VARCHAR(300) NULL,
  reason ENUM('unsafe','wrong','copyright','privacy','spam','other') NOT NULL,
  details TEXT NULL,
  reporter_id CHAR(36) NULL,
  reporter_email VARCHAR(254) NULL,
  reporter_key CHAR(64) NULL,
  status ENUM('open','removed','dismissed') NOT NULL DEFAULT 'open',
  handled_by CHAR(36) NULL,
  handled_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_report_once (target_id, reporter_key),
  INDEX ix_report_queue (status, created_at),
  INDEX ix_report_reporter (reporter_key, created_at),
  INDEX ix_report_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The protected copy of platform_events (database lc_audit, trigger and read-only grant) is made by
-- migrations/18_db_migration_audit_copy.sql; run it as root after this file.

-- Admin changes that wait for a second administrator (migration 17).
CREATE TABLE IF NOT EXISTS admin_approvals (
  id CHAR(36) NOT NULL PRIMARY KEY,
  action ENUM('credits','announcement','prompt') NOT NULL,
  subject VARCHAR(100) NOT NULL,
  payload JSON NOT NULL,
  reason VARCHAR(500) NULL,
  status ENUM('pending','approved','declined','cancelled') NOT NULL DEFAULT 'pending',
  requested_by CHAR(36) NOT NULL,
  requested_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  decided_by CHAR(36) NULL,
  decided_at DATETIME(3) NULL,
  decision_note VARCHAR(500) NULL,
  INDEX ix_approval_queue (status, requested_at),
  INDEX ix_approval_subject (action, subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Consent for students under 18 (migration 19).
CREATE TABLE IF NOT EXISTS guardian_consents (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  user_id CHAR(36) NULL,
  invite_id CHAR(36) NULL,
  route ENUM('guardian','school','team') NOT NULL,
  status ENUM('waiting','given','refused','withdrawn') NOT NULL DEFAULT 'waiting',
  guardian_email VARCHAR(254) NULL,
  guardian_name VARCHAR(120) NULL,
  relationship ENUM('mother','father','guardian') NULL,
  token_hash CHAR(64) NULL,
  token_expires_at DATETIME(3) NULL,
  emails_sent INT NOT NULL DEFAULT 0,
  last_email_at DATETIME(3) NULL,
  confirmed_by CHAR(36) NULL,
  note VARCHAR(500) NULL,
  terms_version VARCHAR(20) NULL,
  requested_at DATETIME(3) NOT NULL,
  decided_at DATETIME(3) NULL,
  UNIQUE KEY uq_consent_user (user_id),
  UNIQUE KEY uq_consent_invite (invite_id),
  UNIQUE KEY uq_consent_token (token_hash),
  INDEX ix_consent_list (status, requested_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Owner, priority, replies and internal notes for feedback (migration 20).
CREATE TABLE IF NOT EXISTS feedback_cases (
  feedback_id CHAR(36) NOT NULL PRIMARY KEY,
  owner_id CHAR(36) NULL,
  priority ENUM('high','normal','low') NOT NULL DEFAULT 'normal',
  updated_at DATETIME(3) NOT NULL,
  INDEX ix_feedback_case_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS feedback_messages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  feedback_id CHAR(36) NOT NULL,
  kind ENUM('reply','note') NOT NULL,
  author_id CHAR(36) NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL,
  INDEX ix_feedback_message (feedback_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Feature switches, maintenance mode and the record of backups (migration 21).
CREATE TABLE IF NOT EXISTS platform_switches (
  switch_key VARCHAR(40) NOT NULL PRIMARY KEY,
  is_active TINYINT(1) NOT NULL DEFAULT 0,
  message VARCHAR(300) NULL,
  expected_end DATETIME(3) NULL,
  changed_by CHAR(36) NOT NULL,
  changed_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS backup_runs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  status ENUM('running','done','failed') NOT NULL DEFAULT 'running',
  started_at DATETIME(3) NOT NULL,
  finished_at DATETIME(3) NULL,
  file_name VARCHAR(400) NULL,
  bytes BIGINT NULL,
  table_count INT NULL,
  second_copy TINYINT(1) NOT NULL DEFAULT 0,
  error VARCHAR(500) NULL,
  INDEX ix_backup_started (started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The weekly newsletter (migrations 24 and 25).
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  weekly BOOLEAN NOT NULL DEFAULT TRUE,
  token CHAR(43) NOT NULL,
  source ENUM('signup','settings','email','manual') NOT NULL,
  policy_version VARCHAR(20) NOT NULL,
  consented_at DATETIME(3) NULL,
  unsubscribed_at DATETIME(3) NULL,
  UNIQUE KEY uq_newsletter_token (token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS newsletter_issues (
  id CHAR(36) NOT NULL PRIMARY KEY,
  kind ENUM('weekly','monthly','daily') NOT NULL DEFAULT 'weekly',
  send_at DATETIME(3) NOT NULL,
  status ENUM('writing','draft','approved','sending','sent','failed','cancelled') NOT NULL DEFAULT 'writing',
  revision INT NOT NULL DEFAULT 1,
  tries INT NOT NULL DEFAULT 1,
  facts JSON NOT NULL,
  content JSON NULL,
  prompts VARCHAR(200) NULL,
  text_job_id CHAR(36) NULL,
  picture_job_id CHAR(36) NULL,
  banner MEDIUMTEXT NULL,
  clicks INT NOT NULL DEFAULT 0,
  error VARCHAR(300) NULL,
  approved_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  approved_at DATETIME(3) NULL,
  sent_at DATETIME(3) NULL,
  UNIQUE KEY uq_newsletter_date (kind, send_at),
  INDEX ix_newsletter_status (status, send_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS newsletter_sends (
  issue_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  claim CHAR(36) NOT NULL,
  status ENUM('sending','sent','failed') NOT NULL DEFAULT 'sending',
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (issue_id, user_id),
  INDEX ix_newsletter_claim (claim),
  INDEX ix_newsletter_person (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS newsletter_reasons (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  reason ENUM('too_many','not_useful','not_expected','not_teaching','other') NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL,
  INDEX ix_newsletter_reason (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Announcements that are sent later (migration 22).
CREATE TABLE IF NOT EXISTS scheduled_announcements (
  id CHAR(36) NOT NULL PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  audience ENUM('everyone','institutions','individuals') NOT NULL,
  send_at DATETIME(3) NOT NULL,
  status ENUM('scheduled','sent','cancelled') NOT NULL DEFAULT 'scheduled',
  created_by CHAR(36) NOT NULL,
  approved_by CHAR(36) NULL,
  event_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  closed_at DATETIME(3) NULL,
  INDEX ix_announcement_due (status, send_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Product activity (migration 23)
CREATE TABLE IF NOT EXISTS activity_sessions (
  user_id CHAR(36) NOT NULL,
  visit_id CHAR(36) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  last_seen DATETIME(3) NOT NULL,
  active_seconds INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, visit_id),
  INDEX ix_activity_seen (last_seen)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_events (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  event_name VARCHAR(40) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  INDEX ix_activity_user (user_id, created_at),
  INDEX ix_activity_date (created_at, event_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_daily_stats (
  day DATE NOT NULL,
  event_name VARCHAR(40) NOT NULL,
  total INT UNSIGNED NOT NULL,
  PRIMARY KEY (day, event_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
