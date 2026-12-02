ALTER TABLE transfer_order_items
  ADD CONSTRAINT chk_transfer_item_quantities_nonnegative
    CHECK (quantity >= 0 AND received_quantity >= 0 AND damaged_quantity >= 0 AND missing_quantity >= 0),
  ADD CONSTRAINT chk_transfer_item_quantities_accounted
    CHECK (received_quantity + damaged_quantity + missing_quantity <= quantity);

ALTER TABLE transfer_receiving_inspections
  ADD CONSTRAINT chk_transfer_inspection_totals_nonnegative
    CHECK (total_good_quantity >= 0 AND total_damaged_quantity >= 0 AND total_missing_quantity >= 0);

ALTER TABLE transfer_receiving_inspection_items
  ADD CONSTRAINT chk_transfer_inspection_item_quantities_nonnegative
    CHECK (good_quantity >= 0 AND damaged_quantity >= 0 AND missing_quantity >= 0);

UPDATE transfer_orders
SET source_deducted = 0
WHERE status IN ('rejected', 'cancelled')
  AND source_deducted <> 0
  AND EXISTS (
    SELECT 1
    FROM inventory_history AS transfer_out_history
    WHERE transfer_out_history.reference = transfer_orders.order_number
      AND transfer_out_history.reason IN ('Transfer Out', 'Transfer Sent')
      AND transfer_out_history.adjustment < 0
  )
  AND (
    SELECT COALESCE(SUM(inventory_history.adjustment), 0)
    FROM inventory_history
    WHERE inventory_history.reference = transfer_orders.order_number
      AND inventory_history.reason IN (
        'Transfer Out',
        'Transfer Sent',
        'Transfer Rejected',
        'Transfer Cancelled'
      )
  ) = 0;
