ALTER TABLE products
  ADD UNIQUE INDEX idx_products_barcode_unique (barcode);
