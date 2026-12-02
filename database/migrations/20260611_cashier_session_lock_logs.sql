CREATE TABLE IF NOT EXISTS cashier_session_lock_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  user_name VARCHAR(150) DEFAULT NULL,
  user_role VARCHAR(50) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  lock_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  unlock_time TIMESTAMP NULL DEFAULT NULL,
  outcome ENUM('locked', 'unlocked', 'switched') NOT NULL DEFAULT 'locked',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_cashier_lock_user (user_id),
  INDEX idx_cashier_lock_store (store_id),
  INDEX idx_cashier_lock_time (lock_time),
  INDEX idx_cashier_lock_outcome (outcome),
  CONSTRAINT fk_cashier_lock_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_cashier_lock_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);
