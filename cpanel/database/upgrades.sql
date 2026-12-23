-- Idempotent changes for MySQL databases created from an older cpanel/database/schema.sql.
-- Applied by `npm run db:migrate:mysql --upgrade-schema`, or run in phpMyAdmin. MariaDB 10.0.2+.

-- 2026-12-21: conversational lesson sessions (learning_threads.lesson_session).
ALTER TABLE `learning_threads` ADD COLUMN IF NOT EXISTS `lesson_session` JSON NULL AFTER `revision`;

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
