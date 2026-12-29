USE lc_staging;
CREATE TABLE IF NOT EXISTS academy_workshops (
  id CHAR(36) PRIMARY KEY,
  host_id CHAR(36) NOT NULL,
  title VARCHAR(100) NOT NULL,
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
