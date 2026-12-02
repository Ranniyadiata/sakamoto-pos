ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS supplier_sent_at DATETIME DEFAULT NULL AFTER status;
