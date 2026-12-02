SET @pvsps_ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'product_variant_store_inventory'
     AND column_name = 'selling_price') = 0,
  'ALTER TABLE product_variant_store_inventory ADD COLUMN selling_price DECIMAL(10,2) DEFAULT NULL AFTER is_available',
  'SELECT 1'
);
PREPARE pvsps_stmt FROM @pvsps_ddl;
EXECUTE pvsps_stmt;
DEALLOCATE PREPARE pvsps_stmt;
