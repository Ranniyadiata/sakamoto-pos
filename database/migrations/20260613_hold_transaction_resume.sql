ALTER TABLE cashier_transactions
  ADD COLUMN resumed_at TIMESTAMP NULL DEFAULT NULL AFTER hold_payload_json,
  ADD INDEX idx_cashier_transactions_active_hold (cashier_id, status, resumed_at);
