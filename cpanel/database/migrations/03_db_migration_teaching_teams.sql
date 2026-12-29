USE lc_staging;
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
