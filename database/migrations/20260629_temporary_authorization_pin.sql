ALTER TABLE users
  ADD COLUMN temporary_authorization_pin_hash VARCHAR(255) DEFAULT NULL AFTER authorization_pin_hash,
  ADD COLUMN temporary_authorization_pin_expires_at DATETIME DEFAULT NULL AFTER temporary_authorization_pin_hash,
  ADD COLUMN authorization_pin_must_change TINYINT(1) NOT NULL DEFAULT 0 AFTER temporary_authorization_pin_expires_at;
