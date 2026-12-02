CREATE TABLE IF NOT EXISTS user_business_report_email_preferences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  report_key VARCHAR(80) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_user_business_report_email_pref_unique (user_id, report_key),
  INDEX idx_user_business_report_email_pref_user (user_id),
  CONSTRAINT fk_user_business_report_email_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
