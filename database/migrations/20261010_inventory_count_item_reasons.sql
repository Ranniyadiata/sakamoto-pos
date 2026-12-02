ALTER TABLE inventory_count_items
  ADD COLUMN IF NOT EXISTS is_counted TINYINT(1) NOT NULL DEFAULT 0 AFTER counted_stock;

UPDATE inventory_count_items
JOIN inventory_counts ON inventory_counts.id = inventory_count_items.inventory_count_id
SET inventory_count_items.is_counted = 1
WHERE inventory_counts.status = 'Completed'
   OR inventory_count_items.counted_stock <> 0;

CREATE TABLE IF NOT EXISTS inventory_count_item_reasons (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventory_count_id INT UNSIGNED NOT NULL,
  inventory_count_item_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  reason VARCHAR(60) NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  remarks TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_inventory_count_item_reason (inventory_count_item_id, reason),
  INDEX idx_inventory_count_item_reasons_count_store (inventory_count_id, store_id),
  INDEX idx_inventory_count_item_reasons_product (product_id),
  CONSTRAINT fk_inventory_count_item_reasons_count FOREIGN KEY (inventory_count_id) REFERENCES inventory_counts(id) ON DELETE CASCADE,
  CONSTRAINT fk_inventory_count_item_reasons_item FOREIGN KEY (inventory_count_item_id) REFERENCES inventory_count_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_inventory_count_item_reasons_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_inventory_count_item_reasons_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);
