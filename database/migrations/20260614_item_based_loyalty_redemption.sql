ALTER TABLE redeem_items
  ADD COLUMN image_url TEXT DEFAULT NULL AFTER barcode;
