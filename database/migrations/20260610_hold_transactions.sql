ALTER TABLE cashier_transactions
  MODIFY COLUMN status ENUM('On Hold', 'Completed', 'Paid', 'Voided', 'Partially Refunded', 'Refunded', 'Cancelled') NOT NULL DEFAULT 'Completed';

ALTER TABLE cashier_transactions
  ADD COLUMN hold_payload_json LONGTEXT DEFAULT NULL AFTER tax_profile_json;
