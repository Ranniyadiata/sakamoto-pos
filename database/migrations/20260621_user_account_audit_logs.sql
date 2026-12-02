CREATE TABLE IF NOT EXISTS user_account_audit_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  user_name VARCHAR(150) DEFAULT NULL,
  user_email VARCHAR(150) DEFAULT NULL,
  event_type ENUM('name_change', 'email_change', 'password_change', 'pin_change') NOT NULL,
  actor_user_id INT UNSIGNED DEFAULT NULL,
  actor_name VARCHAR(150) DEFAULT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  user_agent VARCHAR(255) DEFAULT NULL,
  detail_json JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_account_audit_user (user_id),
  INDEX idx_user_account_audit_actor (actor_user_id),
  INDEX idx_user_account_audit_event (event_type),
  INDEX idx_user_account_audit_created (created_at),
  CONSTRAINT fk_user_account_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_user_account_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

ALTER TABLE user_account_audit_logs
  MODIFY COLUMN event_type ENUM('name_change', 'email_change', 'password_change', 'pin_change') NOT NULL;
