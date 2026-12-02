CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  request_id CHAR(36) NOT NULL,
  actor_user_id INT UNSIGNED DEFAULT NULL,
  actor_name VARCHAR(150) DEFAULT NULL,
  actor_role VARCHAR(50) DEFAULT NULL,
  module VARCHAR(100) NOT NULL,
  action VARCHAR(160) NOT NULL,
  record_type VARCHAR(100) DEFAULT NULL,
  record_id VARCHAR(120) DEFAULT NULL,
  branch_scope ENUM('global', 'branch', 'multi_branch', 'unknown') NOT NULL DEFAULT 'unknown',
  status ENUM('pending', 'success', 'failed') NOT NULL DEFAULT 'pending',
  request_method VARCHAR(10) NOT NULL,
  request_path VARCHAR(255) NOT NULL,
  summary VARCHAR(1000) DEFAULT NULL,
  before_json JSON DEFAULT NULL,
  after_json JSON DEFAULT NULL,
  detail_json JSON DEFAULT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  user_agent VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_activity_logs_request_id (request_id),
  INDEX idx_activity_logs_created (created_at, id),
  INDEX idx_activity_logs_actor_created (actor_user_id, created_at),
  INDEX idx_activity_logs_module_created (module, created_at),
  INDEX idx_activity_logs_record (record_type, record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS activity_log_branches (
  activity_log_id BIGINT UNSIGNED NOT NULL,
  branch_id INT UNSIGNED NOT NULL,
  branch_name VARCHAR(150) DEFAULT NULL,
  PRIMARY KEY (activity_log_id, branch_id),
  INDEX idx_activity_log_branches_branch (branch_id, activity_log_id),
  CONSTRAINT fk_activity_log_branches_log
    FOREIGN KEY (activity_log_id) REFERENCES activity_logs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;