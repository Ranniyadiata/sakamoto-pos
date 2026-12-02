SET @mpvi_ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'manual_purchase_items'
     AND column_name = 'variant_id') = 0,
  'ALTER TABLE manual_purchase_items ADD COLUMN variant_id BIGINT UNSIGNED DEFAULT NULL AFTER product_id',
  'SELECT 1'
);
PREPARE mpvi_stmt FROM @mpvi_ddl;
EXECUTE mpvi_stmt;
DEALLOCATE PREPARE mpvi_stmt;

SET @mpvi_ddl = IF(
  (SELECT COUNT(*) FROM information_schema.statistics
   WHERE table_schema = DATABASE() AND table_name = 'manual_purchase_items'
     AND index_name = 'idx_manual_purchase_items_variant') = 0,
  'CREATE INDEX idx_manual_purchase_items_variant ON manual_purchase_items (variant_id)',
  'SELECT 1'
);
PREPARE mpvi_stmt FROM @mpvi_ddl;
EXECUTE mpvi_stmt;
DEALLOCATE PREPARE mpvi_stmt;

SET @mpvi_ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'manual_purchase_receipt_drafts'
     AND column_name = 'variant_id') = 0,
  'ALTER TABLE manual_purchase_receipt_drafts ADD COLUMN variant_id BIGINT UNSIGNED DEFAULT NULL AFTER product_id',
  'SELECT 1'
);
PREPARE mpvi_stmt FROM @mpvi_ddl;
EXECUTE mpvi_stmt;
DEALLOCATE PREPARE mpvi_stmt;

SET @mpvi_ddl = IF(
  (SELECT COUNT(*) FROM information_schema.statistics
   WHERE table_schema = DATABASE() AND table_name = 'manual_purchase_receipt_drafts'
     AND index_name = 'uq_manual_purchase_receipt_draft_batch') > 0,
  'ALTER TABLE manual_purchase_receipt_drafts DROP INDEX uq_manual_purchase_receipt_draft_batch',
  'SELECT 1'
);
PREPARE mpvi_stmt FROM @mpvi_ddl;
EXECUTE mpvi_stmt;
DEALLOCATE PREPARE mpvi_stmt;

ALTER TABLE manual_purchase_receipt_drafts
  ADD UNIQUE KEY uq_manual_purchase_receipt_draft_batch
    (purchase_list_id, product_id, variant_id, batch_index);

SET @mpvi_ddl = IF(
  (SELECT COUNT(*) FROM information_schema.statistics
   WHERE table_schema = DATABASE() AND table_name = 'manual_purchase_receipt_drafts'
     AND index_name = 'idx_manual_purchase_receipt_drafts_variant') = 0,
  'CREATE INDEX idx_manual_purchase_receipt_drafts_variant ON manual_purchase_receipt_drafts (variant_id)',
  'SELECT 1'
);
PREPARE mpvi_stmt FROM @mpvi_ddl;
EXECUTE mpvi_stmt;
DEALLOCATE PREPARE mpvi_stmt;
