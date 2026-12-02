SET @pvba_ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'product_variant_store_inventory'
     AND column_name = 'is_available') = 0,
  'ALTER TABLE product_variant_store_inventory ADD COLUMN is_available TINYINT(1) NOT NULL DEFAULT 1 AFTER in_stock',
  'SELECT 1'
);
PREPARE pvba_stmt FROM @pvba_ddl;
EXECUTE pvba_stmt;
DEALLOCATE PREPARE pvba_stmt;
