CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(80) NOT NULL,
  severity ENUM('info', 'success', 'warning', 'danger') NOT NULL DEFAULT 'info',
  module VARCHAR(80) DEFAULT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  source_type VARCHAR(80) DEFAULT NULL,
  source_id VARCHAR(120) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  metadata_json JSON DEFAULT NULL,
  dedupe_key VARCHAR(190) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_notifications_dedupe (dedupe_key),
  INDEX idx_notifications_type (type),
  INDEX idx_notifications_module (module),
  INDEX idx_notifications_store (store_id),
  INDEX idx_notifications_created (created_at),
  CONSTRAINT fk_notifications_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notification_recipients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  notification_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY idx_notification_recipient_unique (notification_id, user_id),
  INDEX idx_notification_recipients_user_read (user_id, read_at, created_at),
  CONSTRAINT fk_notification_recipients_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_recipients_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
