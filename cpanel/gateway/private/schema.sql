-- LessonCloud database gateway: replay-protection table.
-- Run once in phpMyAdmin on lc_staging and on lc_app,
-- after the app tables (cpanel/database/schema.sql).

CREATE TABLE IF NOT EXISTS `_gateway_nonces` (
  `nonce`      VARCHAR(64) NOT NULL,
  `expires_at` DATETIME    NOT NULL,
  PRIMARY KEY (`nonce`),
  KEY `idx_gateway_nonces_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
