USE lc_staging;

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

-- Expect activity_daily_stats 3, activity_events 4, activity_sessions 5.
SELECT table_name, COUNT(*) AS column_count
FROM information_schema.columns
WHERE table_schema = 'lc_staging'
  AND table_name IN ('activity_sessions','activity_events','activity_daily_stats')
GROUP BY table_name ORDER BY table_name;
