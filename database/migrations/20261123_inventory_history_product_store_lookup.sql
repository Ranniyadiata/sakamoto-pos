ALTER TABLE inventory_history
  ADD INDEX idx_inventory_history_product_store_created_id (product_id, store_id, created_at, id);
