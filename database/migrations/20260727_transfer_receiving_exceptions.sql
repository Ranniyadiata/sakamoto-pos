ALTER TABLE transfer_orders
  MODIFY COLUMN status ENUM(
    'draft',
    'created',
    'pending_approval',
    'approved',
    'partially_received',
    'completed',
    'completed_with_issues',
    'resolved',
    'rejected',
    'cancelled'
  ) NOT NULL DEFAULT 'pending_approval';

ALTER TABLE transfer_order_items
  ADD COLUMN IF NOT EXISTS damaged_quantity INT NOT NULL DEFAULT 0 AFTER received_quantity,
  ADD COLUMN IF NOT EXISTS missing_quantity INT NOT NULL DEFAULT 0 AFTER damaged_quantity;

CREATE TABLE IF NOT EXISTS transfer_receiving_inspections (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_order_id INT UNSIGNED NOT NULL,
  destination_store_id INT UNSIGNED NOT NULL,
  inspected_by_user_id INT UNSIGNED DEFAULT NULL,
  inspected_by VARCHAR(150) NOT NULL,
  inspection_notes TEXT DEFAULT NULL,
  total_good_quantity INT NOT NULL DEFAULT 0,
  total_damaged_quantity INT NOT NULL DEFAULT 0,
  total_missing_quantity INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_transfer_inspections_order (transfer_order_id),
  INDEX idx_transfer_inspections_store (destination_store_id),
  CONSTRAINT fk_transfer_inspections_order FOREIGN KEY (transfer_order_id) REFERENCES transfer_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspections_store FOREIGN KEY (destination_store_id) REFERENCES stores(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspections_user FOREIGN KEY (inspected_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS transfer_receiving_inspection_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inspection_id INT UNSIGNED NOT NULL,
  transfer_order_item_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(180) NOT NULL,
  good_quantity INT NOT NULL DEFAULT 0,
  damaged_quantity INT NOT NULL DEFAULT 0,
  missing_quantity INT NOT NULL DEFAULT 0,
  issue_reason TEXT DEFAULT NULL,
  evidence_path VARCHAR(500) DEFAULT NULL,
  resolution_status ENUM('not_required', 'pending', 'write_off', 'return_to_source', 'courier_claim', 'charge_responsible', 'reclassify_usable') NOT NULL DEFAULT 'not_required',
  resolution_notes TEXT DEFAULT NULL,
  resolved_by_user_id INT UNSIGNED DEFAULT NULL,
  resolved_by VARCHAR(150) DEFAULT NULL,
  resolved_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_transfer_inspection_items_inspection (inspection_id),
  INDEX idx_transfer_inspection_items_order_item (transfer_order_item_id),
  INDEX idx_transfer_inspection_items_resolution (resolution_status),
  CONSTRAINT fk_transfer_inspection_items_inspection FOREIGN KEY (inspection_id) REFERENCES transfer_receiving_inspections(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspection_items_order_item FOREIGN KEY (transfer_order_item_id) REFERENCES transfer_order_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspection_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_transfer_inspection_items_resolver FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);
