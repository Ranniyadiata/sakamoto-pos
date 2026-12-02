CREATE TABLE IF NOT EXISTS transfer_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_number VARCHAR(64) NULL,
  source_store_id INT UNSIGNED NOT NULL,
  source_store_name VARCHAR(160) NOT NULL,
  requesting_store_id INT UNSIGNED NOT NULL,
  requesting_store_name VARCHAR(160) NOT NULL,
  reason TEXT NULL,
  rejection_reason TEXT NULL,
  status_remarks TEXT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'pending',
  created_by_user_id INT UNSIGNED NULL,
  created_by VARCHAR(160) NOT NULL,
  approved_by_user_id INT UNSIGNED NULL,
  approved_by VARCHAR(160) NULL,
  approved_at TIMESTAMP NULL DEFAULT NULL,
  generated_transfer_order_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_transfer_requests_number (request_number),
  KEY idx_transfer_requests_source (source_store_id),
  KEY idx_transfer_requests_requesting (requesting_store_id),
  KEY idx_transfer_requests_status (status),
  KEY idx_transfer_requests_generated_order (generated_transfer_order_id),
  KEY idx_transfer_requests_created (created_at)
);

CREATE TABLE IF NOT EXISTS transfer_request_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  transfer_request_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  product_name VARCHAR(255) NOT NULL,
  requested_quantity DECIMAL(12,3) NOT NULL,
  source_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_transfer_request_items_request (transfer_request_id),
  KEY idx_transfer_request_items_product (product_id),
  CONSTRAINT fk_transfer_request_items_request FOREIGN KEY (transfer_request_id) REFERENCES transfer_requests(id) ON DELETE CASCADE
);

ALTER TABLE transfer_requests
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT NULL AFTER reason,
  ADD COLUMN IF NOT EXISTS status_remarks TEXT NULL AFTER rejection_reason,
  ADD COLUMN IF NOT EXISTS approved_by_user_id INT UNSIGNED NULL AFTER created_by,
  ADD COLUMN IF NOT EXISTS approved_by VARCHAR(160) NULL AFTER approved_by_user_id,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP NULL DEFAULT NULL AFTER approved_by;

ALTER TABLE transfer_requests
  ADD INDEX IF NOT EXISTS idx_transfer_requests_generated_order (generated_transfer_order_id);

ALTER TABLE transfer_orders
  ADD COLUMN IF NOT EXISTS transfer_request_id INT UNSIGNED DEFAULT NULL AFTER order_number,
  ADD COLUMN IF NOT EXISTS reference_request_number VARCHAR(64) DEFAULT NULL AFTER transfer_request_id;

ALTER TABLE transfer_orders
  ADD UNIQUE INDEX IF NOT EXISTS uk_transfer_orders_request (transfer_request_id),
  ADD INDEX IF NOT EXISTS idx_transfer_orders_request_number (reference_request_number);
