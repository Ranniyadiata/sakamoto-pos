CREATE TABLE IF NOT EXISTS user_notification_email_preferences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  notification_key VARCHAR(80) NOT NULL,
  frequency ENUM('instant', 'daily', 'weekly', 'disabled') NOT NULL DEFAULT 'disabled',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_user_notification_email_pref_unique (user_id, notification_key),
  INDEX idx_user_notification_email_pref_user (user_id),
  CONSTRAINT fk_user_notification_email_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
