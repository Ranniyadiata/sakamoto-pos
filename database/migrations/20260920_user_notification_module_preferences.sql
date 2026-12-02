CREATE TABLE IF NOT EXISTS user_notification_module_preferences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  module_key VARCHAR(80) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_user_notification_module_pref_unique (user_id, module_key),
  INDEX idx_user_notification_module_pref_user (user_id),
  CONSTRAINT fk_user_notification_module_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
