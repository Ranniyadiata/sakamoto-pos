ALTER TABLE cashier_transactions
  ADD COLUMN transaction_type ENUM('sale', 'redemption', 'mixed') NOT NULL DEFAULT 'sale' AFTER loyalty_points_earned;

ALTER TABLE cashier_transaction_items
  ADD COLUMN line_type ENUM('sale', 'redemption') NOT NULL DEFAULT 'sale' AFTER category,
  ADD COLUMN reward_claim_id INT UNSIGNED DEFAULT NULL AFTER line_type,
  ADD COLUMN redemption_code VARCHAR(80) DEFAULT NULL AFTER reward_claim_id,
  ADD INDEX idx_cashier_transaction_items_line_type (line_type),
  ADD INDEX idx_cashier_transaction_items_redemption_code (redemption_code);

UPDATE cashier_transaction_items
SET line_type = 'redemption'
WHERE unit_price = 0
  AND LOWER(COALESCE(category, '')) = 'reward';

UPDATE cashier_transactions
JOIN (
  SELECT transaction_id,
         SUM(CASE WHEN line_type = 'sale' THEN 1 ELSE 0 END) AS sale_lines,
         SUM(CASE WHEN line_type = 'redemption' THEN 1 ELSE 0 END) AS redemption_lines
  FROM cashier_transaction_items
  GROUP BY transaction_id
) typed_items ON typed_items.transaction_id = cashier_transactions.id
SET cashier_transactions.transaction_type = CASE
  WHEN typed_items.redemption_lines > 0 AND typed_items.sale_lines > 0 THEN 'mixed'
  WHEN typed_items.redemption_lines > 0 THEN 'redemption'
  ELSE 'sale'
END;
