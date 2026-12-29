-- 11: admin edits to the platform's email templates. A missing row means the default wording in
-- packages/db/src/email-templates.ts. Safe to run again.
USE lc_staging;
SET NAMES utf8mb4;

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

-- Read-only check: expect one row, email_templates, with 0 edits.
SELECT TABLE_NAME, (SELECT COUNT(*) FROM email_templates) AS edits
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'email_templates';
