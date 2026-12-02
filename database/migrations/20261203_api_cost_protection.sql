CREATE TABLE IF NOT EXISTS api_rate_limit_buckets (
  bucket_key CHAR(64) NOT NULL PRIMARY KEY,
  window_started_ms BIGINT UNSIGNED NOT NULL,
  request_count INT UNSIGNED NOT NULL,
  expires_at_ms BIGINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_api_rate_limit_expiry (expires_at_ms)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_usage_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  provider VARCHAR(32) NOT NULL,
  integration VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  user_role VARCHAR(32) NULL,
  status_code SMALLINT UNSIGNED NOT NULL,
  duration_ms INT UNSIGNED NOT NULL,
  provider_request_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  input_tokens INT UNSIGNED NULL,
  output_tokens INT UNSIGNED NULL,
  total_tokens INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_api_usage_created (created_at),
  KEY idx_api_usage_provider_created (provider, created_at),
  KEY idx_api_usage_user_created (user_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_concurrency_buckets (
  bucket_key CHAR(64) NOT NULL PRIMARY KEY,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_api_concurrency_bucket_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_concurrency_leases (
  lease_id CHAR(36) NOT NULL PRIMARY KEY,
  bucket_key CHAR(64) NOT NULL,
  expires_at_ms BIGINT UNSIGNED NOT NULL,
  KEY idx_api_concurrency_bucket (bucket_key),
  KEY idx_api_concurrency_expiry (expires_at_ms)
) ENGINE=InnoDB;
