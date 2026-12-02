ALTER TABLE purchase_orders
  ADD COLUMN created_by_user_id INT UNSIGNED DEFAULT NULL AFTER total_amount,
  ADD COLUMN created_by_name VARCHAR(150) DEFAULT NULL AFTER created_by_user_id,
  ADD COLUMN created_by_role VARCHAR(80) DEFAULT NULL AFTER created_by_name,
  ADD COLUMN created_by_email VARCHAR(190) DEFAULT NULL AFTER created_by_role,
  ADD COLUMN created_by_branch_id INT UNSIGNED DEFAULT NULL AFTER created_by_email,
  ADD COLUMN created_by_branch_name VARCHAR(180) DEFAULT NULL AFTER created_by_branch_id,
  ADD INDEX idx_purchase_orders_creator (created_by_user_id),
  ADD INDEX idx_purchase_orders_creator_branch (created_by_branch_id),
  ADD CONSTRAINT fk_purchase_orders_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_purchase_orders_creator_branch FOREIGN KEY (created_by_branch_id) REFERENCES stores(id) ON DELETE SET NULL;
