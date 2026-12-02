CREATE TABLE IF NOT EXISTS transfer_receiving_inspection_evidence (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inspection_item_id INT UNSIGNED NOT NULL,
  evidence_path VARCHAR(500) NOT NULL,
  original_file_name VARCHAR(255) DEFAULT NULL,
  mime_type VARCHAR(50) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_transfer_inspection_evidence_item (inspection_item_id),
  CONSTRAINT fk_transfer_inspection_evidence_item
    FOREIGN KEY (inspection_item_id)
    REFERENCES transfer_receiving_inspection_items(id)
    ON DELETE CASCADE
);
