ALTER TABLE products
  ADD COLUMN barcode_source ENUM('manufacturer', 'system_generated') DEFAULT NULL AFTER barcode;

UPDATE products
SET barcode_source = CASE
  WHEN barcode IS NULL OR barcode = '' THEN NULL
  WHEN EXISTS (
    SELECT 1
    FROM inventory_history
    WHERE inventory_history.product_id = products.id
      AND inventory_history.reason = 'Barcode Generated'
  ) THEN 'system_generated'
  WHEN product_code IS NULL OR product_code = '' THEN 'system_generated'
  WHEN barcode_generated_at IS NOT NULL THEN 'system_generated'
  ELSE 'manufacturer'
END
WHERE barcode_source IS NULL;

UPDATE products
SET barcode_generated_at = COALESCE(barcode_generated_at, created_at, updated_at)
WHERE barcode_source = 'system_generated'
  AND barcode_generated_at IS NULL;
