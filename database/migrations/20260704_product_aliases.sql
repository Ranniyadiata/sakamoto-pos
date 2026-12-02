CREATE TABLE IF NOT EXISTS product_aliases (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  alias VARCHAR(180) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_product_alias (product_id, alias),
  INDEX idx_product_alias_text (alias),
  CONSTRAINT fk_product_alias_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);
