-- Idempotent changes for MySQL databases created from an older cpanel/database/schema.sql.
-- Applied by `npm run db:migrate:mysql --upgrade-schema`, or run in phpMyAdmin. MariaDB 10.0.2+.

-- 2026-12-21: conversational lesson sessions (learning_threads.lesson_session).
ALTER TABLE `learning_threads` ADD COLUMN IF NOT EXISTS `lesson_session` JSON NULL AFTER `revision`;
