-- 13: Versions of the AI's prompts, and which one is in use. A prompt without a row in
-- ai_prompt_active uses the built-in text in packages/db/src/ai-prompts.ts, so nothing changes until
-- an administrator chooses another version. Safe to run again; changes no existing table.
USE lc_staging;
SET NAMES utf8mb4;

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

-- Read-only check: expect 2 rows, ai_prompt_active and ai_prompt_versions, with 0 versions in use.
SELECT TABLE_NAME, (SELECT COUNT(*) FROM ai_prompt_active) AS in_use
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('ai_prompt_versions', 'ai_prompt_active')
ORDER BY TABLE_NAME;
