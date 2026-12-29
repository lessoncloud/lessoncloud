-- 12: Recordings of the AI voice, so the same words are spoken once and then replayed.
-- clip_key is a SHA-256 of the voice version, the voice and the text; the text itself is not stored.
-- Audio is WAV in base64, about 0.5 MB for ten seconds. Rows older than 120 days are removed by the
-- daily job. Rerunnable; changes no existing table.
USE lc_staging;
SET NAMES utf8mb4;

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

-- Read-only check: expect 1 row, voice_clips, and 0 clips before anyone listens.
SELECT TABLE_NAME, (SELECT COUNT(*) FROM voice_clips) AS clips
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'voice_clips';
