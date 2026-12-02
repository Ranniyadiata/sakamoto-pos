CREATE DATABASE IF NOT EXISTS sakamoto CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sakamoto;

CREATE TABLE IF NOT EXISTS roles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_id INT UNSIGNED NOT NULL,
  username VARCHAR(80) NOT NULL UNIQUE,
  email VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) DEFAULT NULL,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(60) DEFAULT NULL,
  profile_image_url TEXT DEFAULT NULL,
  pin_code VARCHAR(12) DEFAULT NULL,
  authorization_pin_hash VARCHAR(255) DEFAULT NULL,
  temporary_authorization_pin_hash VARCHAR(255) DEFAULT NULL,
  temporary_authorization_pin_expires_at DATETIME DEFAULT NULL,
  authorization_pin_must_change TINYINT(1) NOT NULL DEFAULT 0,
  manager_can_change_pin TINYINT(1) NOT NULL DEFAULT 0,
  available_all_stores TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_activated TINYINT(1) NOT NULL DEFAULT 1,
  activation_token VARCHAR(128) DEFAULT NULL,
  activation_expires_at DATETIME DEFAULT NULL,
  password_reset_token VARCHAR(128) DEFAULT NULL,
  password_reset_expires_at DATETIME DEFAULT NULL,
  created_by VARCHAR(150) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_users_email_unique (email),
  UNIQUE KEY idx_users_activation_token (activation_token),
  UNIQUE KEY idx_users_password_reset_token (password_reset_token),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
);

CREATE TABLE IF NOT EXISTS employee_audit_trail (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  user_name VARCHAR(150) DEFAULT NULL,
  action VARCHAR(120) NOT NULL,
  created_by VARCHAR(150) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_employee_audit_user (user_id),
  INDEX idx_employee_audit_action (action),
  INDEX idx_employee_audit_created (created_at),
  CONSTRAINT fk_employee_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS user_account_audit_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  user_name VARCHAR(150) DEFAULT NULL,
  user_email VARCHAR(150) DEFAULT NULL,
  event_type ENUM('name_change', 'email_change', 'password_change', 'pin_change') NOT NULL,
  actor_user_id INT UNSIGNED DEFAULT NULL,
  actor_name VARCHAR(150) DEFAULT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  user_agent VARCHAR(255) DEFAULT NULL,
  detail_json JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_account_audit_user (user_id),
  INDEX idx_user_account_audit_actor (actor_user_id),
  INDEX idx_user_account_audit_event (event_type),
  INDEX idx_user_account_audit_created (created_at),
  CONSTRAINT fk_user_account_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_user_account_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS customer_registration_otps (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(150) NOT NULL UNIQUE,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  mobile_number VARCHAR(60) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  otp_hash VARCHAR(255) NOT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_customer_registration_otps_expires (expires_at)
);

CREATE TABLE IF NOT EXISTS customer_google_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL UNIQUE,
  google_subject VARCHAR(191) DEFAULT NULL,
  google_email VARCHAR(150) NOT NULL,
  google_first_name VARCHAR(100) DEFAULT NULL,
  google_last_name VARCHAR(100) DEFAULT NULL,
  google_picture_url TEXT DEFAULT NULL,
  email_verified TINYINT(1) NOT NULL DEFAULT 1,
  linked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_customer_google_subject_unique (google_subject),
  INDEX idx_customer_google_email (google_email),
  CONSTRAINT fk_customer_google_accounts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customer_loyalty_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL UNIQUE,
  customer_code VARCHAR(64) NOT NULL UNIQUE,
  qr_payload VARCHAR(255) NOT NULL UNIQUE,
  qr_svg LONGTEXT NOT NULL,
  points_balance INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_customer_loyalty_code (customer_code),
  CONSTRAINT fk_customer_loyalty_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customer_loyalty_ledger (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_account_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  action ENUM('earned', 'redeemed', 'expired', 'bonus', 'adjusted') NOT NULL,
  points_delta INT NOT NULL,
  balance_after INT UNSIGNED NOT NULL,
  reference_type VARCHAR(60) DEFAULT NULL,
  reference_id VARCHAR(120) DEFAULT NULL,
  idempotency_key VARCHAR(190) DEFAULT NULL,
  note VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_customer_loyalty_ledger_user (user_id),
  INDEX idx_customer_loyalty_ledger_store (store_id),
  INDEX idx_customer_loyalty_ledger_account (customer_account_id),
  INDEX idx_customer_loyalty_ledger_created (created_at),
  UNIQUE KEY idx_customer_loyalty_idempotency (idempotency_key),
  CONSTRAINT fk_customer_loyalty_ledger_account FOREIGN KEY (customer_account_id) REFERENCES customer_loyalty_accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_customer_loyalty_ledger_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customer_loyalty_adjustment_audit (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_account_id INT UNSIGNED NOT NULL,
  customer_user_id INT UNSIGNED NOT NULL,
  customer_name VARCHAR(150) DEFAULT NULL,
  customer_code VARCHAR(64) DEFAULT NULL,
  previous_points INT UNSIGNED NOT NULL DEFAULT 0,
  new_points INT UNSIGNED NOT NULL DEFAULT 0,
  adjustment_amount INT UNSIGNED NOT NULL DEFAULT 0,
  adjustment_delta INT NOT NULL DEFAULT 0,
  adjustment_type ENUM('add', 'deduct') NOT NULL,
  reason VARCHAR(180) NOT NULL,
  notes TEXT DEFAULT NULL,
  performed_by_user_id INT UNSIGNED DEFAULT NULL,
  performed_by_name VARCHAR(150) DEFAULT NULL,
  performed_by_role VARCHAR(50) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_loyalty_adjustment_customer (customer_account_id),
  INDEX idx_loyalty_adjustment_store (store_id),
  INDEX idx_loyalty_adjustment_user (performed_by_user_id),
  INDEX idx_loyalty_adjustment_created (created_at),
  CONSTRAINT fk_loyalty_adjustment_account FOREIGN KEY (customer_account_id) REFERENCES customer_loyalty_accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_loyalty_adjustment_customer_user FOREIGN KEY (customer_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_loyalty_adjustment_performed_by FOREIGN KEY (performed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_loyalty_adjustment_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS pos_authorization_audit_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  action_type VARCHAR(80) NOT NULL,
  approved_by INT UNSIGNED DEFAULT NULL,
  approved_by_name VARCHAR(150) DEFAULT NULL,
  approved_role VARCHAR(50) DEFAULT NULL,
  requested_by INT UNSIGNED DEFAULT NULL,
  requested_by_name VARCHAR(150) DEFAULT NULL,
  requested_by_role VARCHAR(50) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  reason TEXT DEFAULT NULL,
  detail_json JSON DEFAULT NULL,
  transaction_reference VARCHAR(120) DEFAULT NULL,
  authorization_status ENUM('approved', 'denied') NOT NULL DEFAULT 'approved',
  failure_reason VARCHAR(255) DEFAULT NULL,
  consumed_at TIMESTAMP NULL DEFAULT NULL,
  consumed_by_reference VARCHAR(120) DEFAULT NULL,
  offline_approval_id CHAR(36) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pos_auth_offline_approval_id (offline_approval_id),
  INDEX idx_pos_auth_action (action_type),
  INDEX idx_pos_auth_approved_by (approved_by),
  INDEX idx_pos_auth_requested_by (requested_by),
  INDEX idx_pos_auth_store (store_id),
  INDEX idx_pos_auth_status (authorization_status),
  INDEX idx_pos_auth_reference (transaction_reference),
  INDEX idx_pos_auth_created (created_at),
  CONSTRAINT fk_pos_auth_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_pos_auth_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_pos_auth_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS pos_void_sequences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  void_type ENUM('item', 'sale') NOT NULL,
  source_table VARCHAR(64) DEFAULT NULL,
  source_id INT UNSIGNED DEFAULT NULL,
  authorization_log_id INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY idx_pos_void_sequence_source (source_table, source_id),
  INDEX idx_pos_void_sequence_authorization (authorization_log_id),
  CONSTRAINT fk_pos_void_sequence_authorization FOREIGN KEY (authorization_log_id) REFERENCES pos_authorization_audit_logs(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS pos_void_item_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  void_number INT UNSIGNED DEFAULT NULL,
  authorization_log_id INT UNSIGNED NOT NULL,
  transaction_reference VARCHAR(120) DEFAULT NULL,
  receipt_number VARCHAR(120) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  product_sku VARCHAR(120) DEFAULT NULL,
  product_name VARCHAR(180) NOT NULL,
  category VARCHAR(100) DEFAULT NULL,
  quantity_voided DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  total_amount_voided DECIMAL(12,2) NOT NULL DEFAULT 0,
  cashier_id INT UNSIGNED DEFAULT NULL,
  cashier_name VARCHAR(150) DEFAULT NULL,
  authorized_by INT UNSIGNED DEFAULT NULL,
  authorized_by_name VARCHAR(150) DEFAULT NULL,
  authorized_role VARCHAR(50) DEFAULT NULL,
  void_reason TEXT DEFAULT NULL,
  inventory_restored TINYINT(1) NOT NULL DEFAULT 0,
  detail_json JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY idx_pos_void_item_number (void_number),
  UNIQUE KEY idx_pos_void_item_authorization (authorization_log_id),
  INDEX idx_pos_void_item_created (created_at),
  INDEX idx_pos_void_item_transaction (transaction_reference),
  INDEX idx_pos_void_item_receipt (receipt_number),
  INDEX idx_pos_void_item_store (store_id),
  INDEX idx_pos_void_item_product (product_id),
  INDEX idx_pos_void_item_cashier (cashier_id),
  INDEX idx_pos_void_item_authorized_by (authorized_by),
  CONSTRAINT fk_pos_void_item_authorization FOREIGN KEY (authorization_log_id) REFERENCES pos_authorization_audit_logs(id) ON DELETE CASCADE,
  CONSTRAINT fk_pos_void_item_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_pos_void_item_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_pos_void_item_cashier FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_pos_void_item_authorized_by FOREIGN KEY (authorized_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS pos_void_sale_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  void_number INT UNSIGNED DEFAULT NULL,
  authorization_log_id INT UNSIGNED NOT NULL,
  transaction_id INT UNSIGNED DEFAULT NULL,
  transaction_reference VARCHAR(120) DEFAULT NULL,
  receipt_number VARCHAR(120) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  original_total DECIMAL(12,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  tax_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  final_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  cashier_id INT UNSIGNED DEFAULT NULL,
  cashier_name VARCHAR(150) DEFAULT NULL,
  authorized_by INT UNSIGNED DEFAULT NULL,
  authorized_by_name VARCHAR(150) DEFAULT NULL,
  authorized_role VARCHAR(50) DEFAULT NULL,
  void_reason TEXT DEFAULT NULL,
  detail_json JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY idx_pos_void_sale_number (void_number),
  UNIQUE KEY idx_pos_void_sale_authorization (authorization_log_id),
  INDEX idx_pos_void_sale_created (created_at),
  INDEX idx_pos_void_sale_transaction_id (transaction_id),
  INDEX idx_pos_void_sale_transaction (transaction_reference),
  INDEX idx_pos_void_sale_receipt (receipt_number),
  INDEX idx_pos_void_sale_store (store_id),
  INDEX idx_pos_void_sale_cashier (cashier_id),
  INDEX idx_pos_void_sale_authorized_by (authorized_by),
  CONSTRAINT fk_pos_void_sale_authorization FOREIGN KEY (authorization_log_id) REFERENCES pos_authorization_audit_logs(id) ON DELETE CASCADE,
  CONSTRAINT fk_pos_void_sale_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_pos_void_sale_cashier FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_pos_void_sale_authorized_by FOREIGN KEY (authorized_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS discounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  discount_type ENUM('percentage', 'amount') NOT NULL DEFAULT 'percentage',
  value DECIMAL(10,2) NOT NULL DEFAULT 0,
  restricted_access TINYINT(1) NOT NULL DEFAULT 0,
  available_all_stores TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL UNIQUE,
  contact_person VARCHAR(150) DEFAULT NULL,
  email VARCHAR(150) DEFAULT NULL,
  phone_number VARCHAR(50) DEFAULT NULL,
  website VARCHAR(200) DEFAULT NULL,
  address_line1 VARCHAR(255) DEFAULT NULL,
  address_line2 VARCHAR(180) DEFAULT NULL,
  city VARCHAR(120) DEFAULT NULL,
  province VARCHAR(120) DEFAULT NULL,
  zip_code VARCHAR(30) DEFAULT NULL,
  country VARCHAR(100) DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_suppliers_name (name),
  INDEX idx_suppliers_active (is_active)
);

CREATE TABLE IF NOT EXISTS stores (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL UNIQUE,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(120) NOT NULL,
  province VARCHAR(120) NOT NULL,
  postal_code VARCHAR(30) NOT NULL,
  country VARCHAR(100) NOT NULL DEFAULT 'Philippines',
  description TEXT DEFAULT NULL,
  manager_id INT UNSIGNED DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_stores_name (name),
  INDEX idx_stores_manager (manager_id),
  INDEX idx_stores_active (is_active)
);

CREATE TABLE IF NOT EXISTS user_stores (
  user_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, store_id),
  CONSTRAINT fk_user_stores_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_stores_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS manager_rag_page_permissions (
  manager_user_id INT UNSIGNED NOT NULL,
  permission_key VARCHAR(32) NOT NULL,
  is_allowed TINYINT(1) NOT NULL DEFAULT 1,
  updated_by_user_id INT UNSIGNED DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (manager_user_id, permission_key),
  CONSTRAINT fk_manager_rag_permission_user FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_manager_rag_permission_actor FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS branch_assignment_mismatch_cases (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id INT UNSIGNED NOT NULL,
  manager_user_id INT UNSIGNED NOT NULL,
  status ENUM('open', 'reviewed', 'resolved') NOT NULL DEFAULT 'open',
  active_dedupe_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  first_has_user_store_assignment TINYINT(1) NOT NULL,
  last_has_user_store_assignment TINYINT(1) NOT NULL,
  first_store_manager_id INT UNSIGNED DEFAULT NULL,
  last_store_manager_id INT UNSIGNED DEFAULT NULL,
  first_observed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_observed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  occurrence_count INT UNSIGNED NOT NULL DEFAULT 1,
  last_reviewed_by_user_id INT UNSIGNED DEFAULT NULL,
  last_reviewed_at TIMESTAMP NULL DEFAULT NULL,
  resolution_action ENUM('assignment_corrected', 'false_positive') DEFAULT NULL,
  resolved_by_user_id INT UNSIGNED DEFAULT NULL,
  resolved_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_branch_assignment_mismatch_active (active_dedupe_key),
  INDEX idx_branch_assignment_mismatch_store_status (store_id, status, last_observed_at),
  INDEX idx_branch_assignment_mismatch_manager_status (manager_user_id, status),
  CONSTRAINT fk_branch_assignment_mismatch_store
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  CONSTRAINT fk_branch_assignment_mismatch_manager
    FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_branch_assignment_mismatch_reviewer
    FOREIGN KEY (last_reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_branch_assignment_mismatch_resolver
    FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS branch_assignment_mismatch_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  case_id BIGINT UNSIGNED NOT NULL,
  actor_user_id INT UNSIGNED DEFAULT NULL,
  actor_name VARCHAR(150) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action ENUM('reviewed', 'resolved') NOT NULL,
  resolution_action ENUM('assignment_corrected', 'false_positive') DEFAULT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_branch_assignment_mismatch_events_case (case_id, created_at, id),
  INDEX idx_branch_assignment_mismatch_events_actor (actor_user_id, created_at),
  CONSTRAINT fk_branch_assignment_mismatch_event_case
    FOREIGN KEY (case_id) REFERENCES branch_assignment_mismatch_cases(id) ON DELETE RESTRICT,
  CONSTRAINT fk_branch_assignment_mismatch_event_actor
    FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(80) NOT NULL,
  severity ENUM('info', 'success', 'warning', 'danger') NOT NULL DEFAULT 'info',
  module VARCHAR(80) DEFAULT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  source_type VARCHAR(80) DEFAULT NULL,
  source_id VARCHAR(120) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  metadata_json JSON DEFAULT NULL,
  dedupe_key VARCHAR(190) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_notifications_dedupe (dedupe_key),
  INDEX idx_notifications_type (type),
  INDEX idx_notifications_module (module),
  INDEX idx_notifications_store (store_id),
  INDEX idx_notifications_created (created_at),
  CONSTRAINT fk_notifications_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notification_recipients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  notification_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY idx_notification_recipient_unique (notification_id, user_id),
  INDEX idx_notification_recipients_user_read (user_id, read_at, created_at),
  CONSTRAINT fk_notification_recipients_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_recipients_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_notification_email_preferences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  notification_key VARCHAR(80) NOT NULL,
  frequency ENUM('instant', 'daily', 'weekly', 'disabled') NOT NULL DEFAULT 'disabled',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_user_notification_email_pref_unique (user_id, notification_key),
  INDEX idx_user_notification_email_pref_user (user_id),
  CONSTRAINT fk_user_notification_email_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_notification_module_preferences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  module_key VARCHAR(80) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_user_notification_module_pref_unique (user_id, module_key),
  INDEX idx_user_notification_module_pref_user (user_id),
  CONSTRAINT fk_user_notification_module_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_business_report_email_preferences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  report_key VARCHAR(80) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_user_business_report_email_pref_unique (user_id, report_key),
  INDEX idx_user_business_report_email_pref_user (user_id),
  CONSTRAINT fk_user_business_report_email_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cashier_session_lock_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  user_name VARCHAR(150) DEFAULT NULL,
  user_role VARCHAR(50) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  lock_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  unlock_time TIMESTAMP NULL DEFAULT NULL,
  outcome ENUM('locked', 'unlocked', 'switched') NOT NULL DEFAULT 'locked',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_cashier_lock_user (user_id),
  INDEX idx_cashier_lock_store (store_id),
  INDEX idx_cashier_lock_time (lock_time),
  INDEX idx_cashier_lock_outcome (outcome),
  CONSTRAINT fk_cashier_lock_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_cashier_lock_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS cashier_account_switch_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  previous_user_id INT UNSIGNED DEFAULT NULL,
  previous_user_name VARCHAR(150) DEFAULT NULL,
  new_user_id INT UNSIGNED DEFAULT NULL,
  new_user_name VARCHAR(150) DEFAULT NULL,
  attempted_identifier VARCHAR(190) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  switch_event VARCHAR(80) NOT NULL DEFAULT 'account_switch',
  transaction_action ENUM('none', 'held', 'discarded') NOT NULL DEFAULT 'none',
  hold_transaction_id INT UNSIGNED DEFAULT NULL,
  hold_reference VARCHAR(80) DEFAULT NULL,
  outcome ENUM('success', 'failed') NOT NULL,
  failure_reason VARCHAR(255) DEFAULT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  user_agent VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cashier_switch_previous_user (previous_user_id),
  INDEX idx_cashier_switch_new_user (new_user_id),
  INDEX idx_cashier_switch_store (store_id),
  INDEX idx_cashier_switch_outcome (outcome),
  INDEX idx_cashier_switch_created (created_at),
  CONSTRAINT fk_cashier_switch_previous_user FOREIGN KEY (previous_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_cashier_switch_new_user FOREIGN KEY (new_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_cashier_switch_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_number VARCHAR(40) NOT NULL UNIQUE,
  supplier_name VARCHAR(180) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  order_date DATE DEFAULT NULL,
  expected_delivery_date DATE DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  status ENUM('draft', 'created', 'partially_received', 'received') NOT NULL DEFAULT 'draft',
  supplier_sent_at DATETIME DEFAULT NULL,
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_by_user_id INT UNSIGNED DEFAULT NULL,
  created_by_name VARCHAR(150) DEFAULT NULL,
  created_by_role VARCHAR(80) DEFAULT NULL,
  created_by_email VARCHAR(190) DEFAULT NULL,
  created_by_branch_id INT UNSIGNED DEFAULT NULL,
  created_by_branch_name VARCHAR(180) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_purchase_orders_status (status),
  INDEX idx_purchase_orders_supplier (supplier_name),
  INDEX idx_purchase_orders_store (store_id),
  INDEX idx_purchase_orders_creator (created_by_user_id),
  INDEX idx_purchase_orders_creator_branch (created_by_branch_id),
  CONSTRAINT fk_purchase_orders_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_purchase_orders_creator_branch FOREIGN KEY (created_by_branch_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notification_email_deliveries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  notification_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  notification_key VARCHAR(80) NOT NULL,
  recipient_email VARCHAR(320) NOT NULL,
  recipient_name VARCHAR(180) DEFAULT NULL,
  recipient_role VARCHAR(80) DEFAULT NULL,
  email_profile_json JSON NOT NULL,
  actor_json JSON DEFAULT NULL,
  message_id VARCHAR(255) NOT NULL,
  status ENUM('pending', 'processing', 'retry_scheduled', 'sent', 'failed') NOT NULL DEFAULT 'pending',
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  max_attempts INT UNSIGNED NOT NULL DEFAULT 8,
  next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_attempt_at DATETIME DEFAULT NULL,
  sent_at DATETIME DEFAULT NULL,
  provider_message_id VARCHAR(255) DEFAULT NULL,
  last_error_code VARCHAR(100) DEFAULT NULL,
  last_error_message TEXT DEFAULT NULL,
  locked_at DATETIME DEFAULT NULL,
  locked_by VARCHAR(120) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY idx_notification_email_delivery_unique (notification_id, user_id, notification_key),
  INDEX idx_notification_email_delivery_due (status, next_attempt_at),
  INDEX idx_notification_email_delivery_lock (status, locked_at),
  INDEX idx_notification_email_delivery_notification (notification_id, user_id),
  CONSTRAINT fk_notification_email_delivery_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_email_delivery_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  purchase_order_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  variant_id BIGINT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(180) NOT NULL,
  in_stock INT NOT NULL DEFAULT 0,
  incoming INT NOT NULL DEFAULT 0,
  quantity INT NOT NULL DEFAULT 0,
  received_quantity INT NOT NULL DEFAULT 0,
  purchase_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_purchase_order_items_variant (variant_id),
  CONSTRAINT fk_purchase_order_items_order FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS purchase_order_costs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  purchase_order_id INT UNSIGNED NOT NULL,
  label VARCHAR(120) NOT NULL,
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_purchase_order_costs_order FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(100) DEFAULT NULL,
  expiration_date DATE DEFAULT NULL,
  description TEXT DEFAULT NULL,
  price DECIMAL(10,2) DEFAULT NULL,
  cost DECIMAL(10,2) DEFAULT NULL,
  product_code VARCHAR(80) DEFAULT NULL,
  barcode VARCHAR(80) DEFAULT NULL UNIQUE,
  barcode_source ENUM('manufacturer', 'system_generated') DEFAULT NULL,
  barcode_generated_at DATETIME DEFAULT NULL,
  sold_by ENUM('each', 'weight_volume') NOT NULL DEFAULT 'each',
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  available_all_stores TINYINT(1) NOT NULL DEFAULT 1,
  has_variants TINYINT(1) NOT NULL DEFAULT 0,
  variant_sales_blocked TINYINT(1) NOT NULL DEFAULT 0,
  is_composite TINYINT(1) NOT NULL DEFAULT 0,
  track_stock TINYINT(1) NOT NULL DEFAULT 0,
  in_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  low_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  optimal_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  stock_unit VARCHAR(8) NOT NULL DEFAULT 'pcs',
  primary_supplier VARCHAR(120) DEFAULT NULL,
  default_purchase_cost DECIMAL(10,2) DEFAULT NULL,
  off_brand VARCHAR(150) DEFAULT NULL,
  off_quantity VARCHAR(80) DEFAULT NULL,
  off_image_url TEXT DEFAULT NULL,
  off_raw JSON DEFAULT NULL,
  created_by INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_products_name (name),
  CONSTRAINT fk_products_created_by FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS product_barcode_reservations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  barcode VARCHAR(100) NOT NULL UNIQUE,
  reserved_by INT UNSIGNED DEFAULT NULL,
  used_product_id INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  used_at TIMESTAMP NULL DEFAULT NULL,
  INDEX idx_barcode_reservations_used (used_at),
  CONSTRAINT fk_barcode_reservations_user FOREIGN KEY (reserved_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_barcode_reservations_product FOREIGN KEY (used_product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS product_stores (
  product_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id, store_id),
  CONSTRAINT fk_product_stores_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_stores_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_store_inventory (
  product_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED NOT NULL,
  in_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  low_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  optimal_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  price DECIMAL(10,2) DEFAULT NULL,
  supplier_cost DECIMAL(10,2) DEFAULT NULL,
  default_purchase_cost DECIMAL(10,2) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id, store_id),
  INDEX idx_product_store_inventory_store (store_id),
  CONSTRAINT fk_product_store_inventory_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_store_inventory_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_variants (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  variant_name VARCHAR(180) NOT NULL,
  barcode VARCHAR(80) DEFAULT NULL,
  selling_price DECIMAL(10,2) NOT NULL,
  sort_order INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_product_variants_name (product_id, variant_name),
  INDEX idx_product_variants_product_sort (product_id, sort_order, id),
  INDEX idx_product_variants_barcode (barcode),
  CONSTRAINT fk_product_variants_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_variant_store_inventory (
  variant_id BIGINT UNSIGNED NOT NULL,
  store_id INT UNSIGNED NOT NULL,
  in_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  selling_price DECIMAL(10,2) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (variant_id, store_id),
  INDEX idx_product_variant_store_inventory_store (store_id),
  CONSTRAINT fk_product_variant_store_inventory_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_variant_store_inventory_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS discount_stores (
  discount_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (discount_id, store_id),
  CONSTRAINT fk_discount_stores_discount FOREIGN KEY (discount_id) REFERENCES discounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_discount_stores_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS redeem_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_name VARCHAR(180) NOT NULL,
  item_code VARCHAR(100) DEFAULT NULL,
  barcode VARCHAR(100) DEFAULT NULL,
  image_url TEXT DEFAULT NULL,
  required_points INT UNSIGNED NOT NULL DEFAULT 0,
  stock_limit INT UNSIGNED NOT NULL DEFAULT 0,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_redeem_items_name (item_name),
  INDEX idx_redeem_items_store (store_id),
  INDEX idx_redeem_items_active (is_active)
);

CREATE TABLE IF NOT EXISTS product_aliases (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  alias VARCHAR(180) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_product_alias (product_id, alias),
  INDEX idx_product_alias_text (alias),
  CONSTRAINT fk_product_alias_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customer_reward_claims (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_account_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  redeem_item_id INT UNSIGNED DEFAULT NULL,
  reward_product_id INT UNSIGNED DEFAULT NULL,
  reward_barcode VARCHAR(100) DEFAULT NULL,
  reward_item_code VARCHAR(100) DEFAULT NULL,
  reward_store_id INT UNSIGNED DEFAULT NULL,
  reward_name VARCHAR(180) NOT NULL,
  reward_image_url TEXT DEFAULT NULL,
  points_used INT UNSIGNED NOT NULL DEFAULT 0,
  balance_after INT UNSIGNED NOT NULL DEFAULT 0,
  redemption_code VARCHAR(80) NOT NULL UNIQUE,
  qr_token VARCHAR(128) DEFAULT NULL UNIQUE,
  qr_payload VARCHAR(255) NOT NULL UNIQUE,
  qr_svg LONGTEXT NOT NULL,
  status ENUM('pending_claim', 'claimed', 'cancelled', 'expired') NOT NULL DEFAULT 'pending_claim',
  ledger_id INT UNSIGNED DEFAULT NULL,
  claimed_at TIMESTAMP NULL DEFAULT NULL,
  cancelled_at TIMESTAMP NULL DEFAULT NULL,
  expires_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_reward_claims_account (customer_account_id),
  INDEX idx_reward_claims_user (user_id),
  INDEX idx_reward_claims_redeem_item (redeem_item_id),
  INDEX idx_reward_claims_status (status),
  INDEX idx_reward_claims_created (created_at),
  INDEX idx_reward_claims_expires (expires_at),
  CONSTRAINT fk_reward_claims_account FOREIGN KEY (customer_account_id) REFERENCES customer_loyalty_accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_reward_claims_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reward_claims_item FOREIGN KEY (redeem_item_id) REFERENCES redeem_items(id) ON DELETE SET NULL,
  CONSTRAINT fk_reward_claims_ledger FOREIGN KEY (ledger_id) REFERENCES customer_loyalty_ledger(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS inventory_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED DEFAULT NULL,
  variant_id BIGINT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(180) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  employee_id INT UNSIGNED DEFAULT NULL,
  employee_name VARCHAR(150) DEFAULT NULL,
  created_by VARCHAR(150) DEFAULT NULL,
  reason VARCHAR(60) NOT NULL,
  notes TEXT DEFAULT NULL,
  stock_before DECIMAL(12,3) NOT NULL DEFAULT 0,
  adjustment DECIMAL(12,3) NOT NULL DEFAULT 0,
  stock_after DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(12,2) DEFAULT NULL,
  reference VARCHAR(120) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inventory_history_product_store_created_id (product_id, store_id, created_at, id),
  INDEX idx_inventory_history_variant (variant_id),
  INDEX idx_inventory_history_created (created_at),
  INDEX idx_inventory_history_reason (reason),
  INDEX idx_inventory_history_store (store_id),
  INDEX idx_inventory_history_employee (employee_id),
  CONSTRAINT fk_inventory_history_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_inventory_history_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_inventory_history_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS cashier_transactions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_number VARCHAR(120) NOT NULL UNIQUE,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  cashier_id INT UNSIGNED DEFAULT NULL,
  cashier_name VARCHAR(150) DEFAULT NULL,
  customer_user_id INT UNSIGNED DEFAULT NULL,
  customer_account_id INT UNSIGNED DEFAULT NULL,
  customer_code VARCHAR(64) DEFAULT NULL,
  loyalty_points_earned INT UNSIGNED NOT NULL DEFAULT 0,
  transaction_type ENUM('sale', 'redemption', 'mixed') NOT NULL DEFAULT 'sale',
  status ENUM('On Hold', 'Completed', 'Paid', 'Voided', 'Partially Refunded', 'Refunded', 'Cancelled') NOT NULL DEFAULT 'Completed',
  payment_method VARCHAR(40) DEFAULT NULL,
  payment_status VARCHAR(24) DEFAULT NULL,
  client_transaction_id VARCHAR(64) DEFAULT NULL,
  temporary_offline_reference VARCHAR(120) DEFAULT NULL,
  payment_provider VARCHAR(40) DEFAULT NULL,
  payment_reference VARCHAR(120) DEFAULT NULL,
  wallet_provider VARCHAR(40) DEFAULT NULL,
  wallet_reference_number VARCHAR(120) DEFAULT NULL,
  gcash_reference_number VARCHAR(120) DEFAULT NULL,
  gcash_sender_name VARCHAR(150) DEFAULT NULL,
  payment_notes TEXT DEFAULT NULL,
  amount_received DECIMAL(12,2) NOT NULL DEFAULT 0,
  amount_paid DECIMAL(12,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  discount_id INT UNSIGNED DEFAULT NULL,
  discount_name VARCHAR(120) DEFAULT NULL,
  discount_type VARCHAR(30) DEFAULT NULL,
  discount_value DECIMAL(10,2) DEFAULT NULL,
  receipt_profile_json LONGTEXT DEFAULT NULL,
  tax_profile_json LONGTEXT DEFAULT NULL,
  hold_payload_json LONGTEXT DEFAULT NULL,
  resumed_at TIMESTAMP NULL DEFAULT NULL,
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  refund_type VARCHAR(20) DEFAULT NULL,
  refund_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  refund_reason TEXT DEFAULT NULL,
  refunded_at TIMESTAMP NULL DEFAULT NULL,
  refunded_by INT UNSIGNED DEFAULT NULL,
  refunded_by_name VARCHAR(150) DEFAULT NULL,
  refund_authorized_by INT UNSIGNED DEFAULT NULL,
  refund_authorized_by_name VARCHAR(150) DEFAULT NULL,
  refund_authorized_role VARCHAR(50) DEFAULT NULL,
  voided_at TIMESTAMP NULL DEFAULT NULL,
  voided_by INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_cashier_transactions_store (store_id),
  INDEX idx_cashier_transactions_cashier (cashier_id),
  INDEX idx_cashier_transactions_customer (customer_user_id),
  INDEX idx_cashier_transactions_customer_account (customer_account_id),
  INDEX idx_cashier_transactions_status (status),
  INDEX idx_cashier_transactions_active_hold (cashier_id, status, resumed_at),
  UNIQUE KEY uq_cashier_transactions_client_transaction_id (client_transaction_id),
  CONSTRAINT fk_cashier_transactions_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_cashier_transactions_cashier FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_cashier_transactions_customer FOREIGN KEY (customer_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_cashier_transactions_voided_by FOREIGN KEY (voided_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS pos_transaction_number_sequences (
  sequence_date DATE NOT NULL,
  number_prefix VARCHAR(10) NOT NULL,
  last_sequence INT UNSIGNED NOT NULL,
  PRIMARY KEY (sequence_date, number_prefix)
);

CREATE TABLE IF NOT EXISTS cashier_transaction_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  variant_id BIGINT UNSIGNED DEFAULT NULL,
  variant_name VARCHAR(180) DEFAULT NULL,
  item_name VARCHAR(180) NOT NULL,
  category VARCHAR(100) DEFAULT NULL,
  line_type ENUM('sale', 'redemption') NOT NULL DEFAULT 'sale',
  reward_claim_id INT UNSIGNED DEFAULT NULL,
  redemption_code VARCHAR(80) DEFAULT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  returned_quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  stock_before DECIMAL(12,3) NOT NULL DEFAULT 0,
  stock_after DECIMAL(12,3) NOT NULL DEFAULT 0,
  stock_restored TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cashier_transaction_items_transaction (transaction_id),
  INDEX idx_cashier_transaction_items_product (product_id),
  INDEX idx_cashier_transaction_items_variant (variant_id),
  INDEX idx_cashier_transaction_items_line_type (line_type),
  INDEX idx_cashier_transaction_items_redemption_code (redemption_code),
  CONSTRAINT fk_cashier_transaction_items_transaction FOREIGN KEY (transaction_id) REFERENCES cashier_transactions(id) ON DELETE CASCADE,
  CONSTRAINT fk_cashier_transaction_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS cashier_receipt_reprint_audit_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  receipt_id INT UNSIGNED DEFAULT NULL,
  receipt_number VARCHAR(120) DEFAULT NULL,
  transaction_id INT UNSIGNED DEFAULT NULL,
  user_id INT UNSIGNED DEFAULT NULL,
  user_name VARCHAR(150) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_receipt_reprint_receipt (receipt_id),
  INDEX idx_receipt_reprint_user (user_id),
  INDEX idx_receipt_reprint_store (store_id),
  INDEX idx_receipt_reprint_created (created_at)
);

CREATE TABLE IF NOT EXISTS cashier_refund_audit_entries (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  refund_reference VARCHAR(120) NOT NULL UNIQUE,
  original_receipt_id INT UNSIGNED DEFAULT NULL,
  receipt_number VARCHAR(120) DEFAULT NULL,
  transaction_id INT UNSIGNED DEFAULT NULL,
  refund_type VARCHAR(20) NOT NULL,
  refunded_items_json LONGTEXT DEFAULT NULL,
  refund_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  cashier_id INT UNSIGNED DEFAULT NULL,
  cashier_name VARCHAR(150) DEFAULT NULL,
  requested_by INT UNSIGNED DEFAULT NULL,
  requested_by_name VARCHAR(150) DEFAULT NULL,
  authorized_by INT UNSIGNED DEFAULT NULL,
  authorized_by_name VARCHAR(150) DEFAULT NULL,
  authorized_role VARCHAR(50) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  refund_reason TEXT NOT NULL,
  inventory_adjustments_json LONGTEXT DEFAULT NULL,
  loyalty_adjustments_json LONGTEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_refund_audit_receipt (original_receipt_id),
  INDEX idx_refund_audit_transaction (transaction_id),
  INDEX idx_refund_audit_store (store_id),
  INDEX idx_refund_audit_created (created_at)
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(120) DEFAULT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  variant_id BIGINT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(180) DEFAULT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  employee_id INT UNSIGNED DEFAULT NULL,
  employee_name VARCHAR(150) DEFAULT NULL,
  created_by VARCHAR(150) DEFAULT NULL,
  reason VARCHAR(60) NOT NULL,
  quantity_adjustment DECIMAL(12,3) NOT NULL DEFAULT 0,
  stock_before DECIMAL(12,3) NOT NULL DEFAULT 0,
  stock_after DECIMAL(12,3) NOT NULL DEFAULT 0,
  cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_stock_adjustments_created (created_at),
  INDEX idx_stock_adjustments_reason (reason),
  INDEX idx_stock_adjustments_store (store_id),
  INDEX idx_stock_adjustments_reference (reference),
  INDEX idx_stock_adjustments_variant (variant_id),
  CONSTRAINT fk_stock_adjustments_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_stock_adjustments_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_stock_adjustments_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS inventory_counts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  count_number VARCHAR(40) NOT NULL UNIQUE,
  store_id INT UNSIGNED DEFAULT NULL,
  store_name VARCHAR(180) DEFAULT NULL,
  store_address VARCHAR(255) DEFAULT NULL,
  count_type ENUM('Partial', 'Full') NOT NULL DEFAULT 'Partial',
  status ENUM('In Progress', 'Completed') NOT NULL DEFAULT 'In Progress',
  notes TEXT DEFAULT NULL,
  created_by VARCHAR(150) DEFAULT NULL,
  completed_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_inventory_counts_status (status),
  INDEX idx_inventory_counts_store (store_id),
  INDEX idx_inventory_counts_created (created_at),
  CONSTRAINT fk_inventory_counts_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS inventory_count_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventory_count_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  variant_id BIGINT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(180) NOT NULL,
  sku VARCHAR(100) DEFAULT NULL,
  category VARCHAR(120) DEFAULT NULL,
  expected_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  validated_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  counted_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  is_counted TINYINT(1) NOT NULL DEFAULT 0,
  expiration_date DATE DEFAULT NULL,
  no_expiry TINYINT(1) NOT NULL DEFAULT 0,
  reason VARCHAR(60) DEFAULT NULL,
  unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  discrepancy_quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  cost_difference DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_inventory_count_items_product (product_id),
  INDEX idx_inventory_count_items_variant (variant_id),
  CONSTRAINT fk_inventory_count_items_count FOREIGN KEY (inventory_count_id) REFERENCES inventory_counts(id) ON DELETE CASCADE,
  CONSTRAINT fk_inventory_count_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS inventory_count_item_reasons (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventory_count_id INT UNSIGNED NOT NULL,
  inventory_count_item_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED DEFAULT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  reason VARCHAR(60) NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  adjustment_direction VARCHAR(10) NOT NULL DEFAULT 'decrease',
  remarks TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_inventory_count_item_reasons_item (inventory_count_item_id),
  INDEX idx_inventory_count_item_reasons_count_store (inventory_count_id, store_id),
  INDEX idx_inventory_count_item_reasons_product (product_id),
  CONSTRAINT fk_inventory_count_item_reasons_count FOREIGN KEY (inventory_count_id) REFERENCES inventory_counts(id) ON DELETE CASCADE,
  CONSTRAINT fk_inventory_count_item_reasons_item FOREIGN KEY (inventory_count_item_id) REFERENCES inventory_count_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_inventory_count_item_reasons_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_inventory_count_item_reasons_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS inventory_count_item_reason_batches (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventory_count_item_reason_id INT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  expiration_date DATE DEFAULT NULL,
  no_expiry TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inventory_count_reason_batches_reason (inventory_count_item_reason_id),
  CONSTRAINT fk_inventory_count_reason_batches_reason
    FOREIGN KEY (inventory_count_item_reason_id) REFERENCES inventory_count_item_reasons(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transfer_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_number VARCHAR(64) NULL,
  source_store_id INT UNSIGNED NOT NULL,
  source_store_name VARCHAR(160) NOT NULL,
  requesting_store_id INT UNSIGNED NOT NULL,
  requesting_store_name VARCHAR(160) NOT NULL,
  reason TEXT NULL,
  rejection_reason TEXT NULL,
  status_remarks TEXT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'pending',
  created_by_user_id INT UNSIGNED NULL,
  created_by VARCHAR(160) NOT NULL,
  approved_by_user_id INT UNSIGNED NULL,
  approved_by VARCHAR(160) NULL,
  approved_at TIMESTAMP NULL DEFAULT NULL,
  generated_transfer_order_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_transfer_requests_number (request_number),
  KEY idx_transfer_requests_source (source_store_id),
  KEY idx_transfer_requests_requesting (requesting_store_id),
  KEY idx_transfer_requests_status (status),
  KEY idx_transfer_requests_generated_order (generated_transfer_order_id),
  KEY idx_transfer_requests_created (created_at)
);

CREATE TABLE IF NOT EXISTS transfer_request_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  transfer_request_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED DEFAULT NULL,
  product_name VARCHAR(255) NOT NULL,
  variant_name VARCHAR(180) DEFAULT NULL,
  requested_quantity DECIMAL(12,3) NOT NULL,
  source_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_transfer_request_items_request (transfer_request_id),
  KEY idx_transfer_request_items_product (product_id),
  CONSTRAINT fk_transfer_request_items_request FOREIGN KEY (transfer_request_id) REFERENCES transfer_requests(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transfer_orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_number VARCHAR(40) NOT NULL UNIQUE,
  transfer_request_id INT UNSIGNED DEFAULT NULL,
  reference_request_number VARCHAR(64) DEFAULT NULL,
  source_store_id INT UNSIGNED DEFAULT NULL,
  source_store_name VARCHAR(180) DEFAULT NULL,
  destination_store_id INT UNSIGNED DEFAULT NULL,
  destination_store_name VARCHAR(180) DEFAULT NULL,
  transfer_date DATE DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  status ENUM('draft', 'created', 'pending_approval', 'approved', 'partially_received', 'completed', 'completed_with_issues', 'resolved', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending_approval',
  source_deducted TINYINT(1) NOT NULL DEFAULT 0,
  created_by VARCHAR(150) DEFAULT NULL,
  received_by VARCHAR(150) DEFAULT NULL,
  received_date TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_transfer_orders_created (created_at),
  UNIQUE INDEX uk_transfer_orders_request (transfer_request_id),
  INDEX idx_transfer_orders_request_number (reference_request_number),
  INDEX idx_transfer_orders_source (source_store_id),
  INDEX idx_transfer_orders_destination (destination_store_id),
  CONSTRAINT fk_transfer_orders_request FOREIGN KEY (transfer_request_id) REFERENCES transfer_requests(id),
  CONSTRAINT fk_transfer_orders_source_store FOREIGN KEY (source_store_id) REFERENCES stores(id) ON DELETE SET NULL,
  CONSTRAINT fk_transfer_orders_destination_store FOREIGN KEY (destination_store_id) REFERENCES stores(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS transfer_order_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_order_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  variant_id BIGINT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(180) NOT NULL,
  source_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  destination_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  quantity INT NOT NULL DEFAULT 0,
  received_quantity INT NOT NULL DEFAULT 0,
  damaged_quantity INT NOT NULL DEFAULT 0,
  missing_quantity INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_transfer_item_quantities_nonnegative
    CHECK (quantity >= 0 AND received_quantity >= 0 AND damaged_quantity >= 0 AND missing_quantity >= 0),
  CONSTRAINT chk_transfer_item_quantities_accounted
    CHECK (received_quantity + damaged_quantity + missing_quantity <= quantity),
  INDEX idx_transfer_order_items_product (product_id),
  INDEX idx_transfer_order_items_variant (variant_id),
  CONSTRAINT fk_transfer_order_items_order FOREIGN KEY (transfer_order_id) REFERENCES transfer_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS transfer_receiving_inspections (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_order_id INT UNSIGNED NOT NULL,
  destination_store_id INT UNSIGNED NOT NULL,
  inspected_by_user_id INT UNSIGNED DEFAULT NULL,
  inspected_by VARCHAR(150) NOT NULL,
  inspection_notes TEXT DEFAULT NULL,
  total_good_quantity INT NOT NULL DEFAULT 0,
  total_damaged_quantity INT NOT NULL DEFAULT 0,
  total_missing_quantity INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_transfer_inspection_totals_nonnegative
    CHECK (total_good_quantity >= 0 AND total_damaged_quantity >= 0 AND total_missing_quantity >= 0),
  INDEX idx_transfer_inspections_order (transfer_order_id),
  INDEX idx_transfer_inspections_store (destination_store_id),
  CONSTRAINT fk_transfer_inspections_order FOREIGN KEY (transfer_order_id) REFERENCES transfer_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspections_store FOREIGN KEY (destination_store_id) REFERENCES stores(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspections_user FOREIGN KEY (inspected_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS transfer_receiving_inspection_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inspection_id INT UNSIGNED NOT NULL,
  transfer_order_item_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  item_name VARCHAR(180) NOT NULL,
  good_quantity INT NOT NULL DEFAULT 0,
  damaged_quantity INT NOT NULL DEFAULT 0,
  missing_quantity INT NOT NULL DEFAULT 0,
  issue_reason TEXT DEFAULT NULL,
  evidence_path VARCHAR(500) DEFAULT NULL,
  resolution_status ENUM('not_required', 'pending', 'write_off', 'return_to_source', 'courier_claim', 'charge_responsible', 'reclassify_usable') NOT NULL DEFAULT 'not_required',
  resolution_notes TEXT DEFAULT NULL,
  resolved_by_user_id INT UNSIGNED DEFAULT NULL,
  resolved_by VARCHAR(150) DEFAULT NULL,
  resolved_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_transfer_inspection_item_quantities_nonnegative
    CHECK (good_quantity >= 0 AND damaged_quantity >= 0 AND missing_quantity >= 0),
  INDEX idx_transfer_inspection_items_inspection (inspection_id),
  INDEX idx_transfer_inspection_items_order_item (transfer_order_item_id),
  INDEX idx_transfer_inspection_items_resolution (resolution_status),
  CONSTRAINT fk_transfer_inspection_items_inspection FOREIGN KEY (inspection_id) REFERENCES transfer_receiving_inspections(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspection_items_order_item FOREIGN KEY (transfer_order_item_id) REFERENCES transfer_order_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_transfer_inspection_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_transfer_inspection_items_resolver FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS transfer_receiving_inspection_evidence (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inspection_item_id INT UNSIGNED NOT NULL,
  evidence_path VARCHAR(500) NOT NULL,
  original_file_name VARCHAR(255) DEFAULT NULL,
  mime_type VARCHAR(50) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_transfer_inspection_evidence_item (inspection_item_id),
  CONSTRAINT fk_transfer_inspection_evidence_item FOREIGN KEY (inspection_item_id) REFERENCES transfer_receiving_inspection_items(id) ON DELETE CASCADE
);

INSERT INTO roles (name) VALUES ('owner'), ('manager'), ('cashier'), ('customer')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO users (role_id, username, email, password_hash, full_name)
SELECT roles.id, 'sakamotoowner', 'sakamotoowner@gmail.com',
  '$2a$10$CbrZGtGsLdhY2wOGAcnO9OcgXX9DNc/E11fEkozd1nEeZUCetcroi',
  'Sakamoto Owner'
FROM roles
WHERE roles.name = 'owner'
ON DUPLICATE KEY UPDATE
  role_id = VALUES(role_id),
  username = VALUES(username),
  password_hash = VALUES(password_hash),
  full_name = VALUES(full_name),
  is_active = 1;
