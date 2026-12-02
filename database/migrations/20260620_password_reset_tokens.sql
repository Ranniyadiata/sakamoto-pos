ALTER TABLE users
  ADD COLUMN password_reset_token VARCHAR(128) DEFAULT NULL AFTER activation_expires_at,
  ADD COLUMN password_reset_expires_at DATETIME DEFAULT NULL AFTER password_reset_token;

ALTER TABLE users
  ADD UNIQUE INDEX idx_users_password_reset_token (password_reset_token);
