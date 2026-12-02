ALTER TABLE customer_reward_claims_live
  ADD COLUMN reward_product_id INT UNSIGNED DEFAULT NULL AFTER redeem_item_id,
  ADD COLUMN reward_barcode VARCHAR(100) DEFAULT NULL AFTER reward_product_id,
  ADD COLUMN reward_item_code VARCHAR(100) DEFAULT NULL AFTER reward_barcode,
  ADD COLUMN reward_store_id INT UNSIGNED DEFAULT NULL AFTER reward_item_code;
