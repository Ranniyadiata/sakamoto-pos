CREATE TABLE IF NOT EXISTS inventory_notification_states (
  category VARCHAR(40) NOT NULL,
  reference_id VARCHAR(120) NOT NULL,
  phase_key VARCHAR(80) NOT NULL,
  generation INT UNSIGNED NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  notification_id INT UNSIGNED DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (category, reference_id),
  INDEX idx_inventory_notification_states_active (category, is_active)
);
