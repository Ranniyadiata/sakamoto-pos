ALTER TABLE customer_loyalty_ledger
  ADD COLUMN store_id INT UNSIGNED DEFAULT NULL AFTER user_id,
  ADD COLUMN store_name VARCHAR(180) DEFAULT NULL AFTER store_id;

ALTER TABLE customer_loyalty_ledger
  ADD INDEX idx_customer_loyalty_ledger_store (store_id);

ALTER TABLE customer_loyalty_ledger
  ADD CONSTRAINT fk_customer_loyalty_ledger_store
  FOREIGN KEY (store_id) REFERENCES stores(id)
  ON DELETE SET NULL;
