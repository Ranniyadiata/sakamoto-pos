CREATE TABLE IF NOT EXISTS app_sessions (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  session_data JSON NOT NULL,
  created_at_ms BIGINT UNSIGNED NOT NULL,
  last_seen_at_ms BIGINT UNSIGNED NOT NULL,
  KEY idx_app_sessions_last_seen (last_seen_at_ms)
) ENGINE=InnoDB;
