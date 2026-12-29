-- 08: AI cover pictures for lessons and simulations.
-- One WebP per lesson (target_id = lesson_plans.id) or simulation (target_id = learning_sources.id),
-- stored as base64 (each picture is well under 1 MB; typically 20–60 KB). Rerunnable.
USE lc_staging;
SET NAMES utf8mb4;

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

-- Read-only check: expect 1 row, content_thumbnails, and 0 pictures before any are made.
SELECT TABLE_NAME, (SELECT COUNT(*) FROM content_thumbnails) AS pictures
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'content_thumbnails';
