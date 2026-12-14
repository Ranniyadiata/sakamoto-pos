const pool = require("../config/database");
const { receiptNumberWithoutNbspSql, legacyRefundSequenceRows } = require("./transactionNumberService");

let cashierTransactionTablesPromise = null;
let storeConfigurationTablePromise = null;
let notificationTablesPromise = null;

function oncePerProcess(initializer) {
  let promise = null;
  return function () {
    if (!promise) {
      promise = Promise.resolve().then(initializer).catch(function (error) {
        promise = null;
        throw error;
      });
    }
    return promise;
  };
}

function oncePerPersistentSchema(schemaKey, lockName, initializer) {
  return oncePerProcess(function () {
    return ensurePersistentSchemaInitializationWithRetry(schemaKey, lockName, initializer);
  });
}

async function ensurePersistentSchemaInitializationWithRetry(schemaKey, lockName, initializer) {
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await ensurePersistentSchemaInitialization(schemaKey, lockName, initializer);
    } catch (error) {
      if (!isTransientSchemaLockError(error) || attempt === maxAttempts) throw error;
      await new Promise(function (resolve) {
        setTimeout(resolve, Math.min(250 * (2 ** (attempt - 1)), 1500));
      });
    }
  }
}

function isDuplicateConstraintError(error) {
  if (!error) return false;
  if (error.code === "ER_DUP_KEYNAME" || error.code === "ER_FK_DUP_NAME") return true;
  const message = String(error.sqlMessage || error.message || "");
  return error.code === "ER_CANT_CREATE_TABLE" && /duplicate key|errno:\s*121|already exists/i.test(message);
}

async function executeSchemaStatement(sql, params) {
  try {
    return await pool.execute(sql, params);
  } catch (error) {
    if (!error || error.code !== "ER_NEED_REPREPARE") throw error;
    return pool.query(sql, params);
  }
}

async function ensureCategoriesTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS categories (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_categories_active (is_active),
      INDEX idx_categories_name (name)
    )`
  );
}

async function ensureProductAliasesTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS product_aliases (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      product_id INT UNSIGNED NOT NULL,
      alias VARCHAR(180) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_product_alias (product_id, alias),
      INDEX idx_product_alias_text (alias),
      CONSTRAINT fk_product_alias_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    )`
  );
}

const ensureDiscountsTable = oncePerPersistentSchema(
  "discounts-schema-2026-12-04",
  "sakamoto:discounts-schema",
  initializeDiscountsTable
);

async function initializeDiscountsTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS discounts (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL UNIQUE,
      discount_type ENUM('percentage', 'amount') NOT NULL DEFAULT 'percentage',
      value DECIMAL(10,2) NOT NULL DEFAULT 0,
      restricted_access TINYINT(1) NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`
  );

  try {
    await pool.execute("ALTER TABLE discounts ADD COLUMN available_all_stores TINYINT(1) NOT NULL DEFAULT 1 AFTER restricted_access");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await ensureStoresTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS discount_stores (
      discount_id INT UNSIGNED NOT NULL,
      store_id INT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (discount_id, store_id),
      CONSTRAINT fk_discount_stores_discount FOREIGN KEY (discount_id) REFERENCES discounts(id) ON DELETE CASCADE,
      CONSTRAINT fk_discount_stores_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
    )`
  );
}

async function ensureRedeemItemsTable() {
  await ensureStoresTable();
  await recreateTableMetadataIfMissingInEngine("redeem_items");
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS redeem_items (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      item_name VARCHAR(180) NOT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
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
      INDEX idx_redeem_items_product (product_id),
      INDEX idx_redeem_items_store (store_id),
      INDEX idx_redeem_items_active (is_active)
    )`
  );
  await addColumnIfMissing("redeem_items", "product_id", "INT UNSIGNED DEFAULT NULL AFTER item_name");
  await addIndexIfMissing("redeem_items", "idx_redeem_items_product", "product_id");
  await addForeignKeyIfMissing("redeem_items", "fk_redeem_items_store", "FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL", {
    columnName: "store_id",
    referencedTableName: "stores",
    referencedColumnName: "id"
  });
  await addForeignKeyIfMissing("redeem_items", "fk_redeem_items_product", "FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL", {
    columnName: "product_id",
    referencedTableName: "products",
    referencedColumnName: "id"
  });
  await backfillRedeemItemProductIds();
  try {
    await pool.execute("ALTER TABLE redeem_items ADD COLUMN image_url TEXT DEFAULT NULL AFTER barcode");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
}

const ensureStoresTable = oncePerPersistentSchema(
  "stores-schema-2026-12-04",
  "sakamoto:stores-schema",
  initializeStoresTable
);

async function initializeStoresTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS stores (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(180) NOT NULL UNIQUE,
      address VARCHAR(255) NOT NULL,
      city VARCHAR(120) NOT NULL,
      province VARCHAR(120) NOT NULL,
      postal_code VARCHAR(30) NOT NULL,
      contact_number VARCHAR(60) DEFAULT NULL,
      country VARCHAR(100) NOT NULL DEFAULT 'Philippines',
      description TEXT DEFAULT NULL,
      manager_id INT UNSIGNED DEFAULT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_stores_name (name),
      INDEX idx_stores_manager (manager_id),
      INDEX idx_stores_active (is_active)
    )`
  );

  try {
    await pool.execute("ALTER TABLE stores ADD COLUMN manager_id INT UNSIGNED DEFAULT NULL AFTER description");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await addColumnIfMissing("stores", "contact_number", "VARCHAR(60) DEFAULT NULL AFTER postal_code");

  try {
    await pool.execute("ALTER TABLE stores ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER manager_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE stores ADD INDEX idx_stores_manager (manager_id)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }

  try {
    await pool.execute("ALTER TABLE stores ADD INDEX idx_stores_active (is_active)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }
}

function ensureStoreConfigurationTable() {
  if (!storeConfigurationTablePromise) {
    storeConfigurationTablePromise = initializeStoreConfigurationTable().catch(function (error) {
      storeConfigurationTablePromise = null;
      throw error;
    });
  }
  return storeConfigurationTablePromise;
}

async function initializeStoreConfigurationTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS store_configuration (
      section_key VARCHAR(60) PRIMARY KEY,
      settings_json JSON NOT NULL,
      updated_by VARCHAR(150) DEFAULT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`
  );
}

function ensureNotificationTables() {
  if (!notificationTablesPromise) {
    notificationTablesPromise = initializeNotificationTables().catch(function (error) {
      notificationTablesPromise = null;
      throw error;
    });
  }
  return notificationTablesPromise;
}

async function initializeNotificationTables() {
  await ensureStoresTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS notifications (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS notification_recipients (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      notification_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      read_at TIMESTAMP NULL DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY idx_notification_recipient_unique (notification_id, user_id),
      INDEX idx_notification_recipients_user_read (user_id, read_at, created_at),
      CONSTRAINT fk_notification_recipients_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
      CONSTRAINT fk_notification_recipients_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS user_notification_email_preferences (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      notification_key VARCHAR(80) NOT NULL,
      frequency ENUM('instant', 'daily', 'weekly', 'disabled') NOT NULL DEFAULT 'disabled',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY idx_user_notification_email_pref_unique (user_id, notification_key),
      INDEX idx_user_notification_email_pref_user (user_id),
      CONSTRAINT fk_user_notification_email_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`
  );
  await addCompositeUniqueIndexIfMissing("user_notification_email_preferences", "idx_user_notification_email_pref_unique", ["user_id", "notification_key"]);

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS user_notification_module_preferences (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      module_key VARCHAR(80) NOT NULL,
      enabled TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY idx_user_notification_module_pref_unique (user_id, module_key),
      INDEX idx_user_notification_module_pref_user (user_id),
      CONSTRAINT fk_user_notification_module_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`
  );
  await addCompositeUniqueIndexIfMissing("user_notification_module_preferences", "idx_user_notification_module_pref_unique", ["user_id", "module_key"]);

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS notification_email_deliveries (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS user_business_report_email_preferences (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      report_key VARCHAR(80) NOT NULL,
      enabled TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY idx_user_business_report_email_pref_unique (user_id, report_key),
      INDEX idx_user_business_report_email_pref_user (user_id),
      CONSTRAINT fk_user_business_report_email_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`
  );
  await addCompositeUniqueIndexIfMissing("user_business_report_email_preferences", "idx_user_business_report_email_pref_unique", ["user_id", "report_key"]);
}

async function ensureSuppliersTable() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS suppliers (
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
    )`
  );

  try {
    await pool.execute("ALTER TABLE suppliers ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER notes");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
}

const ensureEmployeeTables = oncePerPersistentSchema(
  "employee-schema-2026-12-04",
  "sakamoto:employee-schema",
  initializeEmployeeTables
);

async function initializeEmployeeTables() {
  await ensureStoresTable();

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS employee_audit_trail (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS user_account_audit_logs (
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
    )`
  );

  try {
    await pool.execute("ALTER TABLE user_account_audit_logs MODIFY COLUMN event_type ENUM('name_change', 'email_change', 'password_change', 'pin_change') NOT NULL");
  } catch (error) {
    if (!error) throw error;
  }

  try {
    await pool.execute("ALTER TABLE users MODIFY COLUMN password_hash VARCHAR(255) DEFAULT NULL");
  } catch (error) {
    if (!error) throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN phone VARCHAR(60) DEFAULT NULL AFTER full_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN profile_image_url TEXT DEFAULT NULL AFTER phone");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN pin_code VARCHAR(12) DEFAULT NULL AFTER profile_image_url");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN authorization_pin_hash VARCHAR(255) DEFAULT NULL AFTER pin_code");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN temporary_authorization_pin_hash VARCHAR(255) DEFAULT NULL AFTER authorization_pin_hash");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN temporary_authorization_pin_expires_at DATETIME DEFAULT NULL AFTER temporary_authorization_pin_hash");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN authorization_pin_must_change TINYINT(1) NOT NULL DEFAULT 0 AFTER temporary_authorization_pin_expires_at");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN manager_can_change_pin TINYINT(1) NOT NULL DEFAULT 0 AFTER pin_code");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN available_all_stores TINYINT(1) NOT NULL DEFAULT 1 AFTER manager_can_change_pin");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN is_activated TINYINT(1) NOT NULL DEFAULT 1 AFTER is_active");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN activation_token VARCHAR(128) DEFAULT NULL AFTER is_activated");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN activation_expires_at DATETIME DEFAULT NULL AFTER activation_token");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN password_reset_token VARCHAR(128) DEFAULT NULL AFTER activation_expires_at");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN password_reset_expires_at DATETIME DEFAULT NULL AFTER password_reset_token");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD COLUMN created_by VARCHAR(150) DEFAULT NULL AFTER activation_expires_at");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD UNIQUE INDEX idx_users_activation_token (activation_token)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_ENTRY")) throw error;
  }

  try {
    await pool.execute("ALTER TABLE users ADD UNIQUE INDEX idx_users_password_reset_token (password_reset_token)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_ENTRY")) throw error;
  }

  await pool.execute("UPDATE users SET is_activated = 1 WHERE is_activated IS NULL");

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS user_stores (
      user_id INT UNSIGNED NOT NULL,
      store_id INT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, store_id),
      CONSTRAINT fk_user_stores_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_user_stores_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
    )`
  );

  await recreateTableMetadataIfMissingInEngine("pos_authorization_audit_logs");
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS pos_authorization_audit_logs (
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
      CONSTRAINT fk_pos_auth_audit_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_pos_auth_audit_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_pos_auth_audit_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
    )`
  );

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD COLUMN detail_json JSON DEFAULT NULL AFTER reason");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD COLUMN authorization_status ENUM('approved', 'denied') NOT NULL DEFAULT 'approved' AFTER transaction_reference");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD COLUMN failure_reason VARCHAR(255) DEFAULT NULL AFTER authorization_status");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD COLUMN consumed_at TIMESTAMP NULL DEFAULT NULL AFTER failure_reason");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD COLUMN consumed_by_reference VARCHAR(120) DEFAULT NULL AFTER consumed_at");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD COLUMN offline_approval_id CHAR(36) DEFAULT NULL AFTER consumed_by_reference");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD UNIQUE KEY uq_pos_auth_offline_approval_id (offline_approval_id)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }

  try {
    await pool.execute("ALTER TABLE pos_authorization_audit_logs ADD INDEX idx_pos_auth_status (authorization_status)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS pos_void_audit_sequences (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      void_type ENUM('item', 'sale') NOT NULL,
      source_table VARCHAR(64) DEFAULT NULL,
      source_id INT UNSIGNED DEFAULT NULL,
      authorization_log_id INT UNSIGNED DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY idx_pos_void_sequence_source (source_table, source_id),
      INDEX idx_pos_void_sequence_authorization (authorization_log_id),
      CONSTRAINT fk_pos_void_audit_sequence_authorization FOREIGN KEY (authorization_log_id) REFERENCES pos_authorization_audit_logs(id) ON DELETE SET NULL
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS pos_void_item_audit_logs (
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
      CONSTRAINT fk_pos_void_item_audit_authorization FOREIGN KEY (authorization_log_id) REFERENCES pos_authorization_audit_logs(id) ON DELETE CASCADE,
      CONSTRAINT fk_pos_void_item_audit_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
      CONSTRAINT fk_pos_void_item_audit_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
      CONSTRAINT fk_pos_void_item_audit_cashier FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_pos_void_item_audit_authorized_by FOREIGN KEY (authorized_by) REFERENCES users(id) ON DELETE SET NULL
    )`
  );

  await addColumnIfMissing("pos_void_item_audit_logs", "void_number", "INT UNSIGNED DEFAULT NULL AFTER id");
  await addColumnIfMissing("pos_void_item_audit_logs", "product_sku", "VARCHAR(120) DEFAULT NULL AFTER product_id");
  await addUniqueIndexIfMissing("pos_void_item_audit_logs", "idx_pos_void_item_number", "void_number");

  await pool.execute(
    `INSERT IGNORE INTO pos_void_item_audit_logs
     (authorization_log_id, transaction_reference, receipt_number, store_id, store_name, product_id,
      product_sku, product_name, category, quantity_voided, unit_price, total_amount_voided, cashier_id,
      cashier_name, authorized_by, authorized_by_name, authorized_role, void_reason,
      inventory_restored, detail_json, created_at)
     SELECT id,
            transaction_reference,
            NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.receiptNumber')), ''),
            store_id,
            store_name,
            CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.productId')), '') AS UNSIGNED),
            COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.productSku')), ''), NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.sku')), '')),
            NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.itemName')), ''),
            NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.category')), ''),
            CAST(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.quantityVoided')), ''), '0') AS DECIMAL(12,3)),
            CAST(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.unitPrice')), ''), '0') AS DECIMAL(12,2)),
            CAST(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.totalAmountVoided')), ''), '0') AS DECIMAL(12,2)),
            requested_by,
            requested_by_name,
            approved_by,
            approved_by_name,
            approved_role,
            reason,
            IF(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.inventoryRestored')), 'false') IN ('true', '1'), 1, 0),
            detail_json,
            created_at
     FROM pos_authorization_audit_logs
     WHERE action_type = 'Void Item'
       AND authorization_status = 'approved'
       AND transaction_reference IS NOT NULL
       AND transaction_reference <> ''
       AND transaction_reference NOT LIKE 'sakamotoCashierDraft:%'
       AND store_id IS NOT NULL
       AND store_name IS NOT NULL
       AND store_name <> ''
       AND CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.productId')), '') AS UNSIGNED) > 0
       AND NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.itemName')), '') IS NOT NULL
       AND LOWER(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.itemName'))) NOT IN ('n/a', 'na', 'unnamed item')
       AND NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.category')), '') IS NOT NULL
       AND LOWER(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.category'))) NOT IN ('n/a', 'na', 'uncategorized')
       AND CAST(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.quantityVoided')), ''), '0') AS DECIMAL(12,3)) > 0
       AND CAST(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.unitPrice')), ''), '0') AS DECIMAL(12,2)) > 0
       AND CAST(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.totalAmountVoided')), ''), '0') AS DECIMAL(12,2)) > 0
       AND requested_by IS NOT NULL
       AND requested_by_name IS NOT NULL
       AND requested_by_name <> ''
       AND approved_by IS NOT NULL
       AND approved_by_name IS NOT NULL
       AND approved_by_name <> ''
       AND reason IS NOT NULL
       AND reason <> ''
       AND LOWER(reason) NOT IN ('n/a', 'na')`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS pos_void_sale_audit_logs (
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
      CONSTRAINT fk_pos_void_sale_audit_authorization FOREIGN KEY (authorization_log_id) REFERENCES pos_authorization_audit_logs(id) ON DELETE CASCADE,
      CONSTRAINT fk_pos_void_sale_audit_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
      CONSTRAINT fk_pos_void_sale_audit_cashier FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_pos_void_sale_audit_authorized_by FOREIGN KEY (authorized_by) REFERENCES users(id) ON DELETE SET NULL
    )`
  );

  await addColumnIfMissing("pos_void_sale_audit_logs", "void_number", "INT UNSIGNED DEFAULT NULL AFTER id");
  await addColumnIfMissing("pos_void_sale_audit_logs", "discount_amount", "DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER original_total");
  await addColumnIfMissing("pos_void_sale_audit_logs", "tax_amount", "DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER discount_amount");
  await addColumnIfMissing("pos_void_sale_audit_logs", "final_amount", "DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER tax_amount");
  await addUniqueIndexIfMissing("pos_void_sale_audit_logs", "idx_pos_void_sale_number", "void_number");

  await pool.execute(
    `INSERT IGNORE INTO pos_void_sale_audit_logs
     (authorization_log_id, transaction_id, transaction_reference, receipt_number, store_id, store_name,
      original_total, discount_amount, tax_amount, final_amount,
      cashier_id, cashier_name, authorized_by, authorized_by_name, authorized_role,
      void_reason, detail_json, created_at)
     SELECT id,
            CASE
              WHEN JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.transactionDatabaseId')) REGEXP '^[0-9]+$'
                THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.transactionDatabaseId')) AS UNSIGNED)
              WHEN JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.transaction_id')) REGEXP '^[0-9]+$'
                THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.transaction_id')) AS UNSIGNED)
              ELSE NULL
            END,
            transaction_reference,
            NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.receiptNumber')), ''),
            store_id,
            store_name,
            CAST(COALESCE(
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.originalTotal')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.subtotal')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.totalSaleAmount')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.total')), ''),
              '0'
            ) AS DECIMAL(12,2)),
            CAST(COALESCE(
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.discount')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.discountAmount')), ''),
              '0'
            ) AS DECIMAL(12,2)),
            CAST(COALESCE(
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.tax')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.taxAmount')), ''),
              '0'
            ) AS DECIMAL(12,2)),
            CAST(COALESCE(
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.finalAmount')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.totalSaleAmount')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.total')), ''),
              '0'
            ) AS DECIMAL(12,2)),
            requested_by,
            requested_by_name,
            approved_by,
            approved_by_name,
            approved_role,
            reason,
            detail_json,
            created_at
     FROM pos_authorization_audit_logs
     WHERE action_type = 'Void Sale'
       AND authorization_status = 'approved'
       AND transaction_reference IS NOT NULL
       AND transaction_reference <> ''
       AND transaction_reference NOT LIKE 'sakamotoCashierDraft:%'
       AND store_id IS NOT NULL
       AND store_name IS NOT NULL
       AND store_name <> ''
       AND CAST(COALESCE(
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.originalTotal')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.subtotal')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.totalSaleAmount')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.total')), ''),
              '0'
            ) AS DECIMAL(12,2)) > 0
       AND CAST(COALESCE(
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.finalAmount')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.totalSaleAmount')), ''),
              NULLIF(JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.total')), ''),
              '0'
            ) AS DECIMAL(12,2)) > 0
       AND requested_by IS NOT NULL
       AND requested_by_name IS NOT NULL
       AND requested_by_name <> ''
       AND approved_by IS NOT NULL
       AND approved_by_name IS NOT NULL
       AND approved_by_name <> ''
       AND reason IS NOT NULL
       AND reason <> ''
       AND LOWER(reason) NOT IN ('n/a', 'na')`
  );

  await backfillVoidSequenceNumbers();

  await ensureCashierSessionLockLogsTable();
  await ensureCashierAccountSwitchLogsTable();
}

async function addColumnIfMissing(tableName, columnName, definition) {
  try {
    await pool.execute("ALTER TABLE " + tableName + " ADD COLUMN " + columnName + " " + definition);
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
}

async function addIndexIfMissing(tableName, indexName, columnName) {
  try {
    await pool.execute("ALTER TABLE " + tableName + " ADD INDEX " + indexName + " (" + columnName + ")");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
}

async function addForeignKeyIfMissing(tableName, constraintName, definition, lookup) {
  if (lookup && await foreignKeyExists(tableName, lookup)) return;
  try {
    await pool.execute("ALTER TABLE " + tableName + " ADD CONSTRAINT " + constraintName + " " + definition);
  } catch (error) {
    if (error && isDuplicateConstraintError(error) && lookup) {
      const availableName = await getAvailableForeignKeyName(constraintName);
      await pool.execute("ALTER TABLE " + tableName + " ADD CONSTRAINT " + availableName + " " + definition);
      return;
    }
    if (!error || !["ER_DUP_KEYNAME", "ER_FK_DUP_NAME", "ER_NO_REFERENCED_TABLE", "ER_FK_CANNOT_OPEN_PARENT"].includes(error.code)) throw error;
  }
}

async function foreignKeyExists(tableName, lookup) {
  const [rows] = await pool.execute(
    `SELECT 1
     FROM information_schema.KEY_COLUMN_USAGE
     WHERE CONSTRAINT_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?
       AND REFERENCED_TABLE_NAME = ?
       AND REFERENCED_COLUMN_NAME = ?
     LIMIT 1`,
    [tableName, lookup.columnName, lookup.referencedTableName, lookup.referencedColumnName || "id"]
  );
  return rows.length > 0;
}

async function getAvailableForeignKeyName(baseName) {
  const maxBaseLength = 60;
  const normalizedBase = String(baseName || "fk_constraint").slice(0, maxBaseLength);
  for (let suffix = 1; suffix <= 99; suffix += 1) {
    const candidate = normalizedBase + "_" + suffix;
    const [rows] = await pool.execute(
      `SELECT 1
       FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE()
         AND CONSTRAINT_NAME = ?
       LIMIT 1`,
      [candidate]
    );
    if (rows.length === 0) return candidate;
  }
  throw new Error("Unable to find available foreign key name for " + baseName);
}

async function backfillRedeemItemProductIds() {
  try {
    const [redeemItems] = await pool.execute(
      "SELECT id, barcode, item_code FROM redeem_items WHERE product_id IS NULL ORDER BY id ASC"
    );
    if (!redeemItems.length) return;

    const lookupValues = Array.from(new Set(redeemItems.reduce(function (values, item) {
      [item.barcode, item.item_code].forEach(function (value) {
        const normalized = normalizeProductLookupValue(value);
        if (normalized) values.push(normalized);
      });
      return values;
    }, [])));
    if (!lookupValues.length) return;

    const productByCode = new Map();
    for (let offset = 0; offset < lookupValues.length; offset += 300) {
      const batch = lookupValues.slice(offset, offset + 300);
      const placeholders = batch.map(function () { return "?"; }).join(", ");
      const [products] = await pool.execute(
        `SELECT id, barcode, product_code, updated_at
         FROM products
         WHERE barcode IN (${placeholders}) OR product_code IN (${placeholders})`,
        batch.concat(batch)
      );
      products.forEach(function (product) {
        [product.barcode, product.product_code].forEach(function (value) {
          const normalized = normalizeProductLookupValue(value);
          if (!normalized) return;
          const current = productByCode.get(normalized);
          if (!current || isNewerProductMatch(product, current)) productByCode.set(normalized, product);
        });
      });
    }

    const matches = redeemItemProductMatches(redeemItems, productByCode);
    for (let offset = 0; offset < matches.length; offset += 100) {
      const batch = matches.slice(offset, offset + 100);
      const cases = batch.map(function () { return "WHEN ? THEN ?"; }).join(" ");
      const ids = batch.map(function () { return "?"; }).join(", ");
      const params = [];
      batch.forEach(function (match) { params.push(match.redeemItemId, match.productId); });
      batch.forEach(function (match) { params.push(match.redeemItemId); });
      await pool.execute(
        `UPDATE redeem_items
         SET product_id = CASE id ${cases} ELSE product_id END
         WHERE product_id IS NULL AND id IN (${ids})`,
        params
      );
    }
  } catch (error) {
    if (!error || !["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(error.code)) throw error;
  }
}

function normalizeProductLookupValue(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function isNewerProductMatch(candidate, current) {
  const candidateTime = new Date(candidate.updated_at || 0).getTime() || 0;
  const currentTime = new Date(current.updated_at || 0).getTime() || 0;
  return candidateTime > currentTime ||
    (candidateTime === currentTime && Number(candidate.id) > Number(current.id));
}

function redeemItemProductMatches(redeemItems, productByCode) {
  return (redeemItems || []).reduce(function (matches, item) {
    const product = [item.barcode, item.item_code]
      .map(normalizeProductLookupValue)
      .filter(Boolean)
      .map(function (value) { return productByCode.get(value); })
      .filter(Boolean)
      .reduce(function (latest, candidate) {
        return !latest || isNewerProductMatch(candidate, latest) ? candidate : latest;
      }, null);
    if (product) matches.push({ redeemItemId: Number(item.id), productId: Number(product.id) });
    return matches;
  }, []);
}

async function addUniqueIndexIfMissing(tableName, indexName, columnName) {
  try {
    await pool.execute("ALTER TABLE " + tableName + " ADD UNIQUE KEY " + indexName + " (" + columnName + ")");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_ENTRY")) throw error;
  }
}

async function addCompositeUniqueIndexIfMissing(tableName, indexName, columnNames) {
  const columns = Array.isArray(columnNames) ? columnNames.join(", ") : columnNames;
  try {
    await pool.execute("ALTER TABLE " + tableName + " ADD UNIQUE KEY " + indexName + " (" + columns + ")");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_ENTRY")) throw error;
  }
}

async function recreateTableMetadataIfMissingInEngine(tableName) {
  const identifier = quoteIdentifier(tableName);
  try {
    await pool.execute("SELECT 1 FROM " + identifier + " LIMIT 1");
  } catch (error) {
    if (isNoSuchTableError(error)) return;
    if (!isMissingInEngineError(error)) throw error;
    console.warn("[schema] repairing missing InnoDB table metadata", { table: tableName });
    await pool.execute("SET FOREIGN_KEY_CHECKS = 0");
    try {
      await pool.execute("DROP TABLE IF EXISTS " + identifier);
    } finally {
      await pool.execute("SET FOREIGN_KEY_CHECKS = 1");
    }
  }
}

function quoteIdentifier(value) {
  const name = String(value || "");
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error("Unsafe SQL identifier: " + name);
  return "`" + name + "`";
}

function isNoSuchTableError(error) {
  return Boolean(error && (error.code === "ER_NO_SUCH_TABLE" || Number(error.errno) === 1146));
}

function isMissingInEngineError(error) {
  const message = String(error && (error.sqlMessage || error.message) || "");
  return Boolean(error && (Number(error.errno) === 1932 || /doesn't exist in engine/i.test(message)));
}

async function backfillVoidSequenceNumbers() {
  await pool.execute(
    `INSERT IGNORE INTO pos_void_audit_sequences (void_type, source_table, source_id, authorization_log_id, created_at)
     SELECT source.void_type, source.source_table, source.source_id, source.authorization_log_id, source.created_at
     FROM (
       SELECT 'item' AS void_type, 'pos_void_item_audit_logs' AS source_table, id AS source_id, authorization_log_id, created_at
       FROM pos_void_item_audit_logs
       WHERE void_number IS NULL
       UNION ALL
       SELECT 'sale' AS void_type, 'pos_void_sale_audit_logs' AS source_table, id AS source_id, authorization_log_id, created_at
       FROM pos_void_sale_audit_logs
       WHERE void_number IS NULL
     ) source
     ORDER BY source.created_at, source.source_table, source.source_id`
  );
  await pool.execute(
    `UPDATE pos_void_item_audit_logs
     JOIN pos_void_audit_sequences
       ON pos_void_audit_sequences.source_table = 'pos_void_item_audit_logs'
      AND pos_void_audit_sequences.source_id = pos_void_item_audit_logs.id
     SET pos_void_item_audit_logs.void_number = pos_void_audit_sequences.id
     WHERE pos_void_item_audit_logs.void_number IS NULL`
  );
  await pool.execute(
    `UPDATE pos_void_sale_audit_logs
     JOIN pos_void_audit_sequences
       ON pos_void_audit_sequences.source_table = 'pos_void_sale_audit_logs'
      AND pos_void_audit_sequences.source_id = pos_void_sale_audit_logs.id
     SET pos_void_sale_audit_logs.void_number = pos_void_audit_sequences.id
     WHERE pos_void_sale_audit_logs.void_number IS NULL`
  );
}

async function ensureCashierSessionLockLogsTable() {
  await ensureStoresTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS cashier_session_lock_audit_logs (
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
      CONSTRAINT fk_cashier_lock_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_cashier_lock_audit_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
    )`
  );
  try {
    await pool.execute("ALTER TABLE cashier_refund_audit_entries ADD COLUMN requested_by_role VARCHAR(50) DEFAULT NULL AFTER requested_by_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
}

async function ensureCashierAccountSwitchLogsTable() {
  await ensureStoresTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS cashier_account_switch_audit_logs (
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
      CONSTRAINT fk_cashier_switch_audit_previous_user FOREIGN KEY (previous_user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_cashier_switch_audit_new_user FOREIGN KEY (new_user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_cashier_switch_audit_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
    )`
  );
}

const ensureProductStoreAvailability = oncePerProcess(function () {
  return ensurePersistentSchemaInitialization(
    "product-store-availability-schema-2026-12-04",
    "sakamoto:product-store-schema",
    initializeProductStoreAvailability
  );
});
const ensureProductVariantTables = oncePerPersistentSchema(
  "product-variant-schema-2026-12-04",
  "sakamoto:product-variant-schema",
  initializeProductVariantTables
);

async function initializeProductVariantTables() {
  await ensureProductStoreAvailability();
  try {
    await pool.execute("ALTER TABLE products ADD COLUMN has_variants TINYINT(1) NOT NULL DEFAULT 0 AFTER available_all_stores");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  await addColumnIfMissing("products", "variant_sales_blocked", "TINYINT(1) NOT NULL DEFAULT 0 AFTER has_variants");

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS product_variants (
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
    )`
  );
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS product_variant_store_inventory (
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
    )`
  );
  await addColumnIfMissing("product_variant_store_inventory", "selling_price", "DECIMAL(10,2) DEFAULT NULL AFTER is_available");
  await addColumnIfMissing(
    "product_variant_store_inventory",
    "is_available",
    "TINYINT(1) NOT NULL DEFAULT 1 AFTER in_stock"
  );
  await addColumnIfMissing(
    "product_variant_store_inventory",
    "selling_price",
    "DECIMAL(10,2) DEFAULT NULL AFTER is_available"
  );
}

async function initializeProductStoreAvailability() {
  await ensureStoresTable();
  await repairProductSetNullForeignKeys();
  try {
    await pool.execute("ALTER TABLE products ADD COLUMN available_all_stores TINYINT(1) NOT NULL DEFAULT 1 AFTER is_available");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE products ADD COLUMN stock_unit VARCHAR(8) NOT NULL DEFAULT 'pcs' AFTER optimal_stock");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE products ADD COLUMN expiration_date DATE DEFAULT NULL AFTER category");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE products ADD COLUMN barcode_generated_at DATETIME DEFAULT NULL AFTER barcode");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE products ADD COLUMN barcode_source ENUM('manufacturer', 'system_generated') DEFAULT NULL AFTER barcode");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await executeSchemaStatement(
      `UPDATE products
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
       WHERE barcode_source IS NULL`
    );
  } catch (error) {
    if (!error || error.code !== "ER_NO_SUCH_TABLE") throw error;
    await executeSchemaStatement(
      `UPDATE products
       SET barcode_source = CASE
         WHEN barcode IS NULL OR barcode = '' THEN NULL
         WHEN product_code IS NULL OR product_code = '' THEN 'system_generated'
         WHEN barcode_generated_at IS NOT NULL THEN 'system_generated'
         ELSE 'manufacturer'
       END
       WHERE barcode_source IS NULL`
    );
  }

  await executeSchemaStatement(
    `UPDATE products
     SET barcode_generated_at = COALESCE(barcode_generated_at, created_at, updated_at)
     WHERE barcode_source = 'system_generated'
       AND barcode_generated_at IS NULL`
  );

  await ensureProductBarcodeUniqueIndex();

  try {
    await pool.execute("ALTER TABLE products MODIFY COLUMN in_stock DECIMAL(12,3) NOT NULL DEFAULT 0");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE products MODIFY COLUMN low_stock DECIMAL(12,3) NOT NULL DEFAULT 0");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE products MODIFY COLUMN optimal_stock DECIMAL(12,3) NOT NULL DEFAULT 0");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS product_stores (
      product_id INT UNSIGNED NOT NULL,
      store_id INT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (product_id, store_id),
      CONSTRAINT fk_product_stores_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      CONSTRAINT fk_product_stores_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
    )`
  );

  await ensureProductStoreInventoryTable();
  await pool.query(
    `UPDATE products
     JOIN (
       SELECT product_id, ROUND(SUM(in_stock), 3) AS current_stock
       FROM product_store_inventory
       GROUP BY product_id
     ) AS branch_inventory ON branch_inventory.product_id = products.id
     SET products.in_stock = branch_inventory.current_stock,
         products.updated_at = CURRENT_TIMESTAMP
     WHERE products.in_stock <> branch_inventory.current_stock`
  );
}

async function ensureProductBarcodeUniqueIndex() {
  const [indexes] = await pool.execute("SHOW INDEX FROM products");
  const indexesByName = new Map();
  indexes.forEach(function (index) {
    const keyName = String(index.Key_name || "");
    if (!indexesByName.has(keyName)) indexesByName.set(keyName, []);
    indexesByName.get(keyName).push(index);
  });
  const hasUniqueBarcodeIndex = Array.from(indexesByName.values()).some(function (indexRows) {
    return indexRows.length === 1 &&
      Number(indexRows[0].Non_unique) === 0 &&
      indexRows[0].Column_name === "barcode";
  });
  if (hasUniqueBarcodeIndex) return;
  const [duplicateRows] = await pool.execute(
    `SELECT barcode, COUNT(*) AS duplicate_count
     FROM products
     WHERE barcode IS NOT NULL
     GROUP BY barcode
     HAVING COUNT(*) > 1
     LIMIT 10`
  );
  if (duplicateRows.length) {
    const duplicateBarcodes = duplicateRows.map(function (row) {
      return String(row.barcode) + " (" + Number(row.duplicate_count) + " records)";
    }).join(", ");
    throw new Error("Cannot add the unique product barcode index while duplicate barcodes exist: " + duplicateBarcodes);
  }
  await pool.execute("ALTER TABLE products ADD UNIQUE INDEX idx_products_barcode_unique (barcode)");
}

async function repairProductSetNullForeignKeys() {
  const [rows] = await pool.execute(
    `SELECT key_usage.TABLE_NAME AS table_name,
            key_usage.COLUMN_NAME AS column_name,
            key_usage.CONSTRAINT_NAME AS constraint_name
     FROM information_schema.KEY_COLUMN_USAGE key_usage
     JOIN information_schema.REFERENTIAL_CONSTRAINTS ref_constraints
       ON ref_constraints.CONSTRAINT_SCHEMA = key_usage.CONSTRAINT_SCHEMA
      AND ref_constraints.CONSTRAINT_NAME = key_usage.CONSTRAINT_NAME
      AND ref_constraints.TABLE_NAME = key_usage.TABLE_NAME
     JOIN information_schema.COLUMNS columns
       ON columns.TABLE_SCHEMA = key_usage.TABLE_SCHEMA
      AND columns.TABLE_NAME = key_usage.TABLE_NAME
      AND columns.COLUMN_NAME = key_usage.COLUMN_NAME
     WHERE key_usage.CONSTRAINT_SCHEMA = DATABASE()
       AND key_usage.REFERENCED_TABLE_NAME = 'products'
       AND key_usage.REFERENCED_COLUMN_NAME = 'id'
       AND ref_constraints.DELETE_RULE = 'SET NULL'
       AND columns.IS_NULLABLE = 'NO'`
  );

  for (const row of rows) {
    const tableName = quoteIdentifier(row.table_name);
    const columnName = quoteIdentifier(row.column_name);
    const constraintName = quoteIdentifier(row.constraint_name);
    await pool.execute("ALTER TABLE " + tableName + " DROP FOREIGN KEY " + constraintName);
    await pool.execute("ALTER TABLE " + tableName + " MODIFY COLUMN " + columnName + " INT UNSIGNED DEFAULT NULL");
    await pool.execute(
      "ALTER TABLE " + tableName + " ADD CONSTRAINT " + constraintName +
      " FOREIGN KEY (" + columnName + ") REFERENCES products(id) ON DELETE SET NULL"
    );
  }
}

async function ensureProductBarcodeReservationsTable() {
  await ensureProductBarcodeUniqueIndex();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS product_barcode_reservations (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      barcode VARCHAR(100) NOT NULL UNIQUE,
      reserved_by INT UNSIGNED DEFAULT NULL,
      used_product_id INT UNSIGNED DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      used_at TIMESTAMP NULL DEFAULT NULL,
      INDEX idx_barcode_reservations_used (used_at),
      CONSTRAINT fk_barcode_reservations_user FOREIGN KEY (reserved_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_barcode_reservations_product FOREIGN KEY (used_product_id) REFERENCES products(id) ON DELETE SET NULL
    )`
  );
}

async function ensureProductStoreInventoryTable() {
  await ensureStoresTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS product_store_inventory (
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
    )`
  );

  try {
    await pool.execute("ALTER TABLE product_store_inventory ADD COLUMN low_stock DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER in_stock");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE product_store_inventory ADD COLUMN optimal_stock DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER low_stock");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE product_store_inventory ADD COLUMN default_purchase_cost DECIMAL(10,2) DEFAULT NULL AFTER optimal_stock");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE product_store_inventory ADD COLUMN price DECIMAL(10,2) DEFAULT NULL AFTER optimal_stock");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE product_store_inventory ADD COLUMN supplier_cost DECIMAL(10,2) DEFAULT NULL AFTER price");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await pool.execute("ALTER TABLE product_store_inventory MODIFY COLUMN in_stock DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute("ALTER TABLE product_store_inventory MODIFY COLUMN low_stock DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute("ALTER TABLE product_store_inventory MODIFY COLUMN optimal_stock DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute(
    `UPDATE product_store_inventory
     JOIN products ON products.id = product_store_inventory.product_id
     SET product_store_inventory.price = products.price
     WHERE product_store_inventory.price IS NULL
       AND products.price IS NOT NULL`
  );
  await pool.execute(
    `UPDATE product_store_inventory
     JOIN products ON products.id = product_store_inventory.product_id
     SET product_store_inventory.supplier_cost = products.cost
     WHERE product_store_inventory.supplier_cost IS NULL
       AND products.cost IS NOT NULL`
  );
}

const ensureInventoryBatchTables = oncePerProcess(function () {
  return ensurePersistentSchemaInitialization(
    "inventory-batch-schema-2026-12-04",
    "sakamoto:inventory-batch-schema",
    initializeInventoryBatchTables
  );
});

async function initializeInventoryBatchTables() {
  await ensureSuppliersTable();
  await ensureProductStoreAvailability();
  await ensureProductVariantTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_batches (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      product_id INT UNSIGNED NOT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      store_id INT UNSIGNED NOT NULL,
      source_type VARCHAR(40) NOT NULL DEFAULT 'legacy',
      source_reference VARCHAR(80) DEFAULT NULL,
      supplier_id INT UNSIGNED DEFAULT NULL,
      quantity_received DECIMAL(12,3) NOT NULL DEFAULT 0,
      quantity_remaining DECIMAL(12,3) NOT NULL DEFAULT 0,
      unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      expiration_date DATE DEFAULT NULL,
      stock_condition VARCHAR(20) NOT NULL DEFAULT 'sellable',
      received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_inventory_batches_product_store_expiry (product_id, store_id, expiration_date),
      INDEX idx_inventory_batches_source (source_type, source_reference),
      INDEX idx_inventory_batches_supplier (supplier_id),
      CONSTRAINT fk_inventory_batches_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      CONSTRAINT fk_inventory_batches_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_inventory_batches_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    )`
  );
  await addColumnIfMissing("inventory_batches", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  await addIndexIfMissing("inventory_batches", "idx_inventory_batches_variant_store_expiry", "variant_id, store_id, expiration_date");
  await addColumnIfMissing("inventory_batches", "supplier_id", "INT UNSIGNED DEFAULT NULL AFTER source_reference");
  await addIndexIfMissing("inventory_batches", "idx_inventory_batches_supplier", "supplier_id");
  await addForeignKeyIfMissing(
    "inventory_batches",
    "fk_inventory_batches_supplier",
    "FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL",
    {
      columnName: "supplier_id",
      referencedTableName: "suppliers",
      referencedColumnName: "id"
    }
  );
  try {
    await pool.execute("ALTER TABLE inventory_batches ADD COLUMN stock_condition VARCHAR(20) NOT NULL DEFAULT 'sellable' AFTER expiration_date");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_batch_movements (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      movement_type VARCHAR(24) NOT NULL,
      reference_type VARCHAR(40) NOT NULL,
      reference_id BIGINT UNSIGNED NOT NULL,
      batch_id BIGINT UNSIGNED NOT NULL,
      quantity DECIMAL(12,3) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_inventory_batch_movement_reference (reference_type, reference_id),
      CONSTRAINT fk_inventory_batch_movements_batch FOREIGN KEY (batch_id) REFERENCES inventory_batches(id) ON DELETE CASCADE
    )`
  );
}

const ensureManualPurchaseTables = oncePerPersistentSchema(
  "manual-purchase-schema-2026-12-06",
  "sakamoto:manual-purchase-schema",
  initializeManualPurchaseTables
);

const ensureManualPurchaseListTables = oncePerPersistentSchema(
  "manual-purchase-list-schema-2026-12-06",
  "sakamoto:manual-purchase-list-schema",
  initializeManualPurchaseListColumns
);

async function initializeManualPurchaseListColumns() {
  await ensureManualPurchaseTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS manual_purchase_list_groups (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      group_number VARCHAR(50) NOT NULL UNIQUE,
      notes TEXT DEFAULT NULL,
      created_by_user_id INT UNSIGNED DEFAULT NULL,
      created_by_name VARCHAR(150) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_manual_purchase_list_groups_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    )`
  );
  try {
    await pool.execute(
      "ALTER TABLE manual_purchases ADD COLUMN status ENUM('planned', 'partially_purchased', 'purchased', 'cancelled', 'completed') NOT NULL DEFAULT 'completed' AFTER subtotal"
    );
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  await pool.execute(
    "ALTER TABLE manual_purchases MODIFY COLUMN status ENUM('planned', 'partially_purchased', 'purchased', 'cancelled', 'completed') NOT NULL DEFAULT 'completed'"
  );
  try {
    await pool.execute(
      "ALTER TABLE manual_purchases ADD COLUMN actual_purchase_id INT UNSIGNED DEFAULT NULL AFTER status"
    );
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute(
      "ALTER TABLE manual_purchases ADD COLUMN group_id INT UNSIGNED DEFAULT NULL AFTER actual_purchase_id"
    );
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute(
      "ALTER TABLE manual_purchases ADD COLUMN purchase_list_id INT UNSIGNED DEFAULT NULL AFTER group_id"
    );
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute(
      "ALTER TABLE manual_purchases ADD INDEX idx_manual_purchases_purchase_list (purchase_list_id)"
    );
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute(
      "ALTER TABLE manual_purchases ADD INDEX idx_manual_purchases_group (group_id)"
    );
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  for (const column of [
    ["variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id"],
    ["current_stock", "DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER inventory_batch_id"],
    ["reorder_point", "DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER current_stock"],
    ["optimal_stock", "DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER reorder_point"],
    ["suggested_quantity", "DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER optimal_stock"]
  ]) {
    try {
      await pool.execute("ALTER TABLE manual_purchase_items ADD COLUMN " + column[0] + " " + column[1]);
    } catch (error) {
      if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
    }
  }
}

async function initializeManualPurchaseTables() {
  await ensureInventoryBatchTables();
  await ensureEmployeeTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS manual_purchases (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      purchase_number VARCHAR(50) NOT NULL UNIQUE,
      store_id INT UNSIGNED NOT NULL,
      store_name VARCHAR(180) NOT NULL,
      purchase_date DATE NOT NULL,
      merchant_name VARCHAR(180) NOT NULL,
      receipt_reference VARCHAR(120) DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
      created_by_user_id INT UNSIGNED DEFAULT NULL,
      created_by_name VARCHAR(150) DEFAULT NULL,
      status ENUM('planned', 'partially_purchased', 'purchased', 'cancelled', 'completed') NOT NULL DEFAULT 'completed',
      actual_purchase_id INT UNSIGNED DEFAULT NULL,
      group_id INT UNSIGNED DEFAULT NULL,
      purchase_list_id INT UNSIGNED DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_manual_purchases_store_date (store_id, purchase_date),
      INDEX idx_manual_purchases_group (group_id),
      INDEX idx_manual_purchases_purchase_list (purchase_list_id),
      INDEX idx_manual_purchases_merchant (merchant_name),
      CONSTRAINT fk_manual_purchases_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_manual_purchases_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    )`
  );
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS manual_purchase_items (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      manual_purchase_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
      item_name VARCHAR(180) NOT NULL,
      quantity DECIMAL(12,3) NOT NULL,
      unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      selling_price DECIMAL(10,2) DEFAULT NULL,
      line_total DECIMAL(12,2) NOT NULL DEFAULT 0,
      expiration_date DATE DEFAULT NULL,
      inventory_batch_id BIGINT UNSIGNED DEFAULT NULL,
      current_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
      reorder_point DECIMAL(12,3) NOT NULL DEFAULT 0,
      optimal_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
      suggested_quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_manual_purchase_items_purchase (manual_purchase_id),
      INDEX idx_manual_purchase_items_product (product_id),
      INDEX idx_manual_purchase_items_variant (variant_id),
      CONSTRAINT fk_manual_purchase_items_purchase FOREIGN KEY (manual_purchase_id) REFERENCES manual_purchases(id) ON DELETE CASCADE,
      CONSTRAINT fk_manual_purchase_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
      CONSTRAINT fk_manual_purchase_items_batch FOREIGN KEY (inventory_batch_id) REFERENCES inventory_batches(id) ON DELETE SET NULL
    )`
  );
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS manual_purchase_receipt_drafts (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      purchase_list_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED NOT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      batch_index INT UNSIGNED NOT NULL,
      quantity DECIMAL(12,3) NOT NULL,
      expiration_date DATE DEFAULT NULL,
      unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      selling_price DECIMAL(10,2) NOT NULL,
      stock_condition VARCHAR(20) NOT NULL DEFAULT 'sellable',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_manual_purchase_receipt_draft_batch (purchase_list_id, product_id, variant_id, batch_index),
      INDEX idx_manual_purchase_receipt_drafts_list (purchase_list_id),
      INDEX idx_manual_purchase_receipt_drafts_variant (variant_id),
      CONSTRAINT fk_manual_purchase_receipt_drafts_list FOREIGN KEY (purchase_list_id) REFERENCES manual_purchases(id) ON DELETE CASCADE,
      CONSTRAINT fk_manual_purchase_receipt_drafts_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    )`
  );
  try {
    await pool.execute("ALTER TABLE manual_purchase_items ADD COLUMN selling_price DECIMAL(10,2) DEFAULT NULL AFTER unit_cost");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE manual_purchase_items ADD COLUMN variant_id BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE manual_purchase_receipt_drafts ADD COLUMN variant_id BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE manual_purchase_items ADD INDEX idx_manual_purchase_items_variant (variant_id)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE manual_purchase_receipt_drafts DROP INDEX uq_manual_purchase_receipt_draft_batch");
  } catch (error) {
    if (!error || error.code !== "ER_CANT_DROP_FIELD_OR_KEY") throw error;
  }
  try {
    await pool.execute(
      "ALTER TABLE manual_purchase_receipt_drafts ADD UNIQUE KEY uq_manual_purchase_receipt_draft_batch (purchase_list_id, product_id, variant_id, batch_index)"
    );
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE manual_purchase_receipt_drafts ADD INDEX idx_manual_purchase_receipt_drafts_variant (variant_id)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
}

const ensureInventoryHistoryTable = oncePerPersistentSchema(
  "inventory-history-schema-2026-12-06",
  "sakamoto:inventory-history-schema",
  initializeInventoryHistoryTable
);

async function initializeInventoryHistoryTable() {
  await ensureProductVariantTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_history (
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
      INDEX idx_inventory_history_created (created_at),
      INDEX idx_inventory_history_reason (reason),
      INDEX idx_inventory_history_store (store_id),
      INDEX idx_inventory_history_employee (employee_id),
      CONSTRAINT fk_inventory_history_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
      CONSTRAINT fk_inventory_history_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
      CONSTRAINT fk_inventory_history_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE SET NULL
    )`
  );

  await addColumnIfMissing("inventory_history", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");

  try {
    await pool.execute("ALTER TABLE inventory_history ADD COLUMN notes TEXT DEFAULT NULL AFTER reason");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE inventory_history ADD COLUMN stock_before DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER notes");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE inventory_history ADD COLUMN created_by VARCHAR(150) DEFAULT NULL AFTER employee_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE inventory_history ADD COLUMN unit_cost DECIMAL(12,2) DEFAULT NULL AFTER stock_after");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await pool.execute("ALTER TABLE inventory_history MODIFY COLUMN adjustment DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute("ALTER TABLE inventory_history MODIFY COLUMN stock_before DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute("ALTER TABLE inventory_history MODIFY COLUMN stock_after DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute(
    `UPDATE inventory_history
     SET stock_before = stock_after - adjustment
     WHERE stock_before = 0
       AND adjustment <> 0`
  );
  await pool.execute(
    `UPDATE inventory_history
     SET created_by = employee_name
     WHERE (created_by IS NULL OR created_by = '')
       AND employee_name IS NOT NULL
       AND employee_name <> ''`
  );

  await normalizeTransferInventoryHistoryReasons();
}

function ensureCashierTransactionTables() {
  if (!cashierTransactionTablesPromise) {
    cashierTransactionTablesPromise = ensureCashierTransactionTablesWithRetry().catch(function (error) {
      cashierTransactionTablesPromise = null;
      throw error;
    });
  }
  return cashierTransactionTablesPromise;
}

async function ensureCashierTransactionTablesWithRetry() {
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await ensureCashierTransactionTablesWithPersistentGuard();
      return;
    } catch (error) {
      if (!isTransientSchemaLockError(error) || attempt === maxAttempts) throw error;
      await new Promise(function (resolve) {
        setTimeout(resolve, Math.min(250 * (2 ** (attempt - 1)), 1500));
      });
    }
  }
}

// Keep this key in sync with changes to ensureCashierTransactionTablesInternal.
// The persistent marker prevents all Vercel cold starts from replaying dozens
// of DDL statements and data backfills on every request.
const CASHIER_TRANSACTION_SCHEMA_KEY = "cashier-transaction-schema-2026-12-14";
const CASHIER_TRANSACTION_SCHEMA_LOCK = "sakamoto:cashier-schema-init";

async function ensureCashierTransactionTablesWithPersistentGuard() {
  const connection = await pool.getConnection();
  let lockAcquired = false;
  try {
    const [lockRows] = await connection.execute("SELECT GET_LOCK(?, 1) AS acquired", [CASHIER_TRANSACTION_SCHEMA_LOCK]);
    lockAcquired = Number(lockRows[0] && lockRows[0].acquired) === 1;
    if (!lockAcquired) {
      const error = new Error("Cashier database schema initialization is already running.");
      error.code = "ER_LOCK_WAIT_TIMEOUT";
      throw error;
    }

    await connection.execute(
      `CREATE TABLE IF NOT EXISTS sakamoto_app_initialization_state (
        schema_key VARCHAR(64) NOT NULL PRIMARY KEY,
        completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`
    );
    const [markerRows] = await connection.execute(
      "SELECT schema_key FROM sakamoto_app_initialization_state WHERE schema_key = ? LIMIT 1",
      [CASHIER_TRANSACTION_SCHEMA_KEY]
    );
    if (markerRows.length) return;

    await ensureCashierTransactionTablesInternal();
    await connection.execute(
      "INSERT INTO sakamoto_app_initialization_state (schema_key) VALUES (?) ON DUPLICATE KEY UPDATE completed_at = CURRENT_TIMESTAMP",
      [CASHIER_TRANSACTION_SCHEMA_KEY]
    );
  } finally {
    if (lockAcquired) {
      try {
        await connection.execute("SELECT RELEASE_LOCK(?)", [CASHIER_TRANSACTION_SCHEMA_LOCK]);
      } catch (_error) {
        // Closing the connection also releases the advisory lock.
      }
    }
    connection.release();
  }
}

async function ensurePersistentSchemaInitialization(schemaKey, lockName, initializer) {
  const usesDedicatedConnection = typeof pool.createDedicatedConnection === "function";
  const connection = usesDedicatedConnection
    ? await pool.createDedicatedConnection()
    : await pool.getConnection();
  let lockAcquired = false;
  try {
    const [lockRows] = await connection.execute("SELECT GET_LOCK(?, 10) AS acquired", [lockName]);
    lockAcquired = Number(lockRows[0] && lockRows[0].acquired) === 1;
    if (!lockAcquired) {
      const error = new Error("Database schema initialization is already running.");
      error.code = "ER_LOCK_WAIT_TIMEOUT";
      throw error;
    }
    await connection.execute(
      `CREATE TABLE IF NOT EXISTS sakamoto_app_initialization_state (
        schema_key VARCHAR(64) NOT NULL PRIMARY KEY,
        completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`
    );
    const [markerRows] = await connection.execute(
      "SELECT schema_key FROM sakamoto_app_initialization_state WHERE schema_key = ? LIMIT 1",
      [schemaKey]
    );
    if (markerRows.length) return;
    await initializer();
    await connection.execute(
      "INSERT INTO sakamoto_app_initialization_state (schema_key) VALUES (?) ON DUPLICATE KEY UPDATE completed_at = CURRENT_TIMESTAMP",
      [schemaKey]
    );
  } finally {
    if (lockAcquired) {
      try {
        await connection.execute("SELECT RELEASE_LOCK(?)", [lockName]);
      } catch (_error) {
        // Closing the connection also releases the advisory lock.
      }
    }
    if (usesDedicatedConnection && typeof connection.end === "function") {
      await connection.end().catch(function () {});
    } else {
      connection.release();
    }
  }
}

function isTransientSchemaLockError(error) {
  if (!error) return false;
  return error.code === "ER_LOCK_DEADLOCK" ||
    error.code === "ER_LOCK_WAIT_TIMEOUT" ||
    Number(error.errno || 0) === 8028 ||
    Number(error.errno || 0) === 1213 ||
    Number(error.errno || 0) === 1205;
}

async function ensureCashierTransactionTablesInternal() {
  await ensureInventoryHistoryTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS pos_transaction_number_sequences (
      sequence_date DATE NOT NULL,
      number_prefix VARCHAR(10) NOT NULL,
      last_sequence INT UNSIGNED NOT NULL,
      PRIMARY KEY (sequence_date, number_prefix)
    )`
  );
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS cashier_transactions (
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
    )`
  );
  await pool.execute(
    `INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
     SELECT STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d'),
            'INV',
            MAX(CAST(SUBSTRING_INDEX(reference_number, '-', -1) AS UNSIGNED))
     FROM cashier_transactions
     WHERE reference_number REGEXP '^INV-[0-9]{6}-[0-9]{3,}$'
       AND STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d') IS NOT NULL
     GROUP BY STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d')
     ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence))`
  );
  await pool.execute(
    `INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
     SELECT STR_TO_DATE(SUBSTRING(reference_number, 6, 6), '%y%m%d'),
            'HOLD',
            MAX(CAST(SUBSTRING_INDEX(reference_number, '-', -1) AS UNSIGNED))
     FROM cashier_transactions
     WHERE reference_number REGEXP '^HOLD-[0-9]{6}-[0-9]{3,}$'
       AND STR_TO_DATE(SUBSTRING(reference_number, 6, 6), '%y%m%d') IS NOT NULL
     GROUP BY STR_TO_DATE(SUBSTRING(reference_number, 6, 6), '%y%m%d')
     ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence))`
  );
  await pool.execute(
    `INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
     SELECT STR_TO_DATE(CONCAT(SUBSTRING(normalized_reference, 5, 2),
                               SUBSTRING(normalized_reference, 3, 2),
                               SUBSTRING(normalized_reference, 1, 2)), '%y%m%d'),
            'RECEIPT',
            MAX(CAST(SUBSTRING_INDEX(normalized_reference, '-', -1) AS UNSIGNED))
     FROM (
       SELECT ${receiptNumberWithoutNbspSql("reference_number")} AS normalized_reference
       FROM cashier_transactions
     ) receipt_references
     WHERE normalized_reference REGEXP '^[0-9]{6}-[0-9]{2,}$'
       AND STR_TO_DATE(CONCAT(SUBSTRING(normalized_reference, 5, 2),
                              SUBSTRING(normalized_reference, 3, 2),
                              SUBSTRING(normalized_reference, 1, 2)), '%y%m%d') IS NOT NULL
     GROUP BY STR_TO_DATE(CONCAT(SUBSTRING(normalized_reference, 5, 2),
                                 SUBSTRING(normalized_reference, 3, 2),
                                 SUBSTRING(normalized_reference, 1, 2)), '%y%m%d')
     ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence))`
  );
  await pool.execute(
    `INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
     SELECT STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d'),
            'POS',
            MAX(CAST(SUBSTRING_INDEX(reference_number, '-', -1) AS UNSIGNED))
     FROM cashier_transactions
     WHERE reference_number REGEXP '^POS-[0-9]{6}-[0-9]{6,}$'
       AND STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d') IS NOT NULL
     GROUP BY STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d')
     ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence))`
  );
  await pool.execute("ALTER TABLE cashier_transactions MODIFY COLUMN status ENUM('On Hold', 'Completed', 'Paid', 'Voided', 'Partially Refunded', 'Refunded', 'Cancelled') NOT NULL DEFAULT 'Completed'");
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN customer_user_id INT UNSIGNED DEFAULT NULL AFTER cashier_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN customer_account_id INT UNSIGNED DEFAULT NULL AFTER customer_user_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN customer_code VARCHAR(64) DEFAULT NULL AFTER customer_account_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN loyalty_points_earned INT UNSIGNED NOT NULL DEFAULT 0 AFTER customer_code");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN transaction_type ENUM('sale', 'redemption', 'mixed') NOT NULL DEFAULT 'sale' AFTER loyalty_points_earned");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD INDEX idx_cashier_transactions_customer (customer_user_id)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD INDEX idx_cashier_transactions_customer_account (customer_account_id)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD CONSTRAINT fk_cashier_transactions_customer FOREIGN KEY (customer_user_id) REFERENCES users(id) ON DELETE SET NULL");
  } catch (error) {
    if (!isDuplicateConstraintError(error)) throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN payment_provider VARCHAR(40) DEFAULT NULL AFTER payment_method");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN payment_status VARCHAR(24) DEFAULT NULL AFTER payment_method");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN client_transaction_id VARCHAR(64) DEFAULT NULL AFTER payment_status");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD UNIQUE KEY uq_cashier_transactions_client_transaction_id (client_transaction_id)");
  } catch (error) {
    if (!error || (error.code !== "ER_DUP_KEYNAME" && error.code !== "ER_DUP_FIELDNAME")) throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN temporary_offline_reference VARCHAR(120) DEFAULT NULL AFTER client_transaction_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN wallet_provider VARCHAR(40) DEFAULT NULL AFTER payment_reference");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN wallet_reference_number VARCHAR(120) DEFAULT NULL AFTER wallet_provider");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN gcash_reference_number VARCHAR(120) DEFAULT NULL AFTER payment_reference");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN gcash_sender_name VARCHAR(150) DEFAULT NULL AFTER gcash_reference_number");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN payment_notes TEXT DEFAULT NULL AFTER gcash_sender_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN amount_paid DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER amount_received");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER amount_paid");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN discount_id INT UNSIGNED DEFAULT NULL AFTER discount_amount");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN discount_name VARCHAR(120) DEFAULT NULL AFTER discount_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN discount_type VARCHAR(30) DEFAULT NULL AFTER discount_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN discount_value DECIMAL(10,2) DEFAULT NULL AFTER discount_type");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN receipt_profile_json LONGTEXT DEFAULT NULL AFTER discount_value");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN tax_profile_json LONGTEXT DEFAULT NULL AFTER receipt_profile_json");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN hold_payload_json LONGTEXT DEFAULT NULL AFTER tax_profile_json");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN resumed_at TIMESTAMP NULL DEFAULT NULL AFTER hold_payload_json");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD INDEX idx_cashier_transactions_active_hold (cashier_id, status, resumed_at)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refund_type VARCHAR(20) DEFAULT NULL AFTER total_amount");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refund_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER refund_type");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refund_reason TEXT DEFAULT NULL AFTER refund_amount");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refunded_at TIMESTAMP NULL DEFAULT NULL AFTER refund_reason");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refunded_by INT UNSIGNED DEFAULT NULL AFTER refunded_at");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refunded_by_name VARCHAR(150) DEFAULT NULL AFTER refunded_by");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refund_authorized_by INT UNSIGNED DEFAULT NULL AFTER refunded_by_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refund_authorized_by_name VARCHAR(150) DEFAULT NULL AFTER refund_authorized_by");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transactions ADD COLUMN refund_authorized_role VARCHAR(50) DEFAULT NULL AFTER refund_authorized_by_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS cashier_transaction_items (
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
    )`
  );
  await addColumnIfMissing("cashier_transaction_items", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  await addColumnIfMissing("cashier_transaction_items", "variant_name", "VARCHAR(180) DEFAULT NULL AFTER variant_id");
  await addIndexIfMissing("cashier_transaction_items", "idx_cashier_transaction_items_variant", "variant_id");
  try {
    await pool.execute("ALTER TABLE cashier_transaction_items ADD COLUMN category VARCHAR(100) DEFAULT NULL AFTER item_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transaction_items ADD COLUMN line_type ENUM('sale', 'redemption') NOT NULL DEFAULT 'sale' AFTER category");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transaction_items ADD COLUMN reward_claim_id INT UNSIGNED DEFAULT NULL AFTER line_type");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transaction_items ADD COLUMN redemption_code VARCHAR(80) DEFAULT NULL AFTER reward_claim_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transaction_items ADD INDEX idx_cashier_transaction_items_line_type (line_type)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transaction_items ADD INDEX idx_cashier_transaction_items_redemption_code (redemption_code)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  try {
    await pool.execute("ALTER TABLE cashier_transaction_items ADD COLUMN unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER unit_price");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  await pool.execute(
    `UPDATE cashier_transaction_items
     SET line_type = 'redemption'
     WHERE line_type = 'sale'
       AND unit_price = 0
       AND LOWER(COALESCE(category, '')) = 'reward'`
  );
  await pool.execute(
    `UPDATE cashier_transactions
     JOIN (
       SELECT transaction_id,
              SUM(CASE WHEN line_type = 'sale' THEN 1 ELSE 0 END) AS sale_lines,
              SUM(CASE WHEN line_type = 'redemption' THEN 1 ELSE 0 END) AS redemption_lines
       FROM cashier_transaction_items
       GROUP BY transaction_id
     ) typed_items ON typed_items.transaction_id = cashier_transactions.id
     SET cashier_transactions.transaction_type = CASE
       WHEN typed_items.redemption_lines > 0 AND typed_items.sale_lines > 0 THEN 'mixed'
       WHEN typed_items.redemption_lines > 0 THEN 'redemption'
       ELSE 'sale'
     END`
  );
  await pool.execute(
    `UPDATE cashier_transaction_items
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     SET cashier_transaction_items.category = products.category
     WHERE (cashier_transaction_items.category IS NULL OR cashier_transaction_items.category = '')
       AND products.category IS NOT NULL`
  );
  await pool.execute(
    `UPDATE cashier_transaction_items
     JOIN cashier_transactions ON cashier_transactions.id = cashier_transaction_items.transaction_id
     LEFT JOIN product_store_inventory
       ON product_store_inventory.product_id = cashier_transaction_items.product_id
      AND product_store_inventory.store_id = cashier_transactions.store_id
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     SET cashier_transaction_items.unit_cost = COALESCE(
       product_store_inventory.default_purchase_cost,
       product_store_inventory.supplier_cost,
       products.default_purchase_cost,
       products.cost,
       0
     )
     WHERE cashier_transaction_items.unit_cost = 0`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS cashier_receipt_reprint_audit_logs (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS cashier_refund_audit_entries (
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
    )`
  );
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS cashier_refund_return_items (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      refund_reference VARCHAR(120) NOT NULL,
      transaction_id INT UNSIGNED NOT NULL,
      transaction_item_id INT UNSIGNED NOT NULL,
      receipt_number VARCHAR(120) DEFAULT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      item_name VARCHAR(180) NOT NULL,
      variant_name VARCHAR(180) DEFAULT NULL,
      quantity_refunded DECIMAL(12,3) NOT NULL DEFAULT 0,
      quantity_pending DECIMAL(12,3) NOT NULL DEFAULT 0,
      stock_unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
      store_id INT UNSIGNED DEFAULT NULL,
      store_name VARCHAR(180) DEFAULT NULL,
      refund_reason TEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_cashier_refund_return_item (refund_reference, transaction_item_id),
      INDEX idx_cashier_refund_return_pending (store_id, quantity_pending, created_at),
      INDEX idx_cashier_refund_return_transaction_item (transaction_item_id)
    )`
  );
  const [refundReferenceRows] = await pool.execute(
    "SELECT refund_reference FROM cashier_refund_audit_entries WHERE refund_reference LIKE 'RF-%'"
  );
  const refundSequenceRows = legacyRefundSequenceRows(refundReferenceRows.map(function (row) {
    return row.refund_reference;
  }));
  if (refundSequenceRows.length) {
    const values = refundSequenceRows.map(function () { return "(?, 'RF', ?)"; }).join(", ");
    const params = [];
    refundSequenceRows.forEach(function (row) {
      params.push(row.sequenceDate, row.lastSequence);
    });
    await pool.execute(
      `INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
       VALUES ${values}
       ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence))`,
      params
    );
  }
}

async function normalizeTransferInventoryHistoryReasons() {
  await pool.execute(
    `UPDATE inventory_history
     SET reason = 'Transfer Out'
     WHERE reason = 'Transfer Sent'
       AND adjustment < 0`
  );

  await pool.execute(
    `UPDATE inventory_history
     SET reason = 'Transfer In'
     WHERE reason = 'Transfer Received'
       AND adjustment > 0`
  );

  await pool.execute(
    `UPDATE transfer_orders
     SET source_deducted = 0
     WHERE status IN ('rejected', 'cancelled')
       AND source_deducted <> 0
       AND EXISTS (
         SELECT 1
         FROM inventory_history AS transfer_out_history
         WHERE transfer_out_history.reference = transfer_orders.order_number
           AND transfer_out_history.reason = 'Transfer Out'
           AND transfer_out_history.adjustment < 0
       )
       AND (
         SELECT COALESCE(SUM(inventory_history.adjustment), 0)
         FROM inventory_history
         WHERE inventory_history.reference = transfer_orders.order_number
           AND inventory_history.reason IN ('Transfer Out', 'Transfer Rejected', 'Transfer Cancelled')
       ) = 0`
  );
}

const ensureStockAdjustmentsTable = oncePerPersistentSchema(
  "stock-adjustments-schema-2026-12-06",
  "sakamoto:stock-adjustments-schema",
  initializeStockAdjustmentsTable
);

async function initializeStockAdjustmentsTable() {
  await ensureProductVariantTables();
  await ensureInventoryHistoryTable();
  await ensureStoresTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS stock_adjustments (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      reference VARCHAR(120) DEFAULT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      item_name VARCHAR(180) DEFAULT NULL,
      store_id INT UNSIGNED DEFAULT NULL,
      store_name VARCHAR(180) DEFAULT NULL,
      employee_id INT UNSIGNED DEFAULT NULL,
      employee_name VARCHAR(150) DEFAULT NULL,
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
      CONSTRAINT fk_stock_adjustments_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
      CONSTRAINT fk_stock_adjustments_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL,
      CONSTRAINT fk_stock_adjustments_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE SET NULL
    )`
  );

  await addColumnIfMissing("stock_adjustments", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");

  try {
    await pool.execute("ALTER TABLE stock_adjustments ADD COLUMN created_by VARCHAR(150) DEFAULT NULL AFTER employee_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await pool.execute("ALTER TABLE stock_adjustments MODIFY COLUMN quantity_adjustment DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute("ALTER TABLE stock_adjustments MODIFY COLUMN stock_before DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute("ALTER TABLE stock_adjustments MODIFY COLUMN stock_after DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute(
    `UPDATE stock_adjustments
     SET created_by = employee_name
     WHERE (created_by IS NULL OR created_by = '')
       AND employee_name IS NOT NULL
       AND employee_name <> ''`
  );
}

async function ensureInventoryCountTables() {
  await ensureStoresTable();
  await ensureProductStoreAvailability();
  await ensureProductVariantTables();
  await ensureStockAdjustmentsTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_counts (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_count_items (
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
      CONSTRAINT fk_inventory_count_items_count FOREIGN KEY (inventory_count_id) REFERENCES inventory_counts(id) ON DELETE CASCADE,
      CONSTRAINT fk_inventory_count_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    )`
  );

  await addColumnIfMissing("inventory_count_items", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  await addColumnIfMissing("inventory_count_items", "expiration_date", "DATE DEFAULT NULL AFTER counted_stock");
  let addedCountNoExpiry = false;
  try {
    await pool.execute(
      "ALTER TABLE inventory_count_items ADD COLUMN no_expiry TINYINT(1) NOT NULL DEFAULT 0 AFTER expiration_date"
    );
    addedCountNoExpiry = true;
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  let addedValidatedStock = false;
  try {
    await pool.execute("ALTER TABLE inventory_count_items ADD COLUMN validated_stock DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER expected_stock");
    addedValidatedStock = true;
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  if (addedValidatedStock) {
    await pool.execute(
      "UPDATE inventory_count_items SET validated_stock = expected_stock"
    );
  }

  await pool.execute(
    `UPDATE inventory_count_items
     JOIN inventory_counts ON inventory_counts.id = inventory_count_items.inventory_count_id
     JOIN stock_adjustments
       ON stock_adjustments.reference = inventory_counts.count_number
      AND stock_adjustments.product_id = inventory_count_items.product_id
      AND stock_adjustments.variant_id <=> inventory_count_items.variant_id
      AND stock_adjustments.reason = 'Inventory Count'
     SET inventory_count_items.validated_stock = stock_adjustments.stock_before
     WHERE inventory_counts.status = 'Completed'`
  );

  let addedCountedFlag = false;
  try {
    await pool.execute("ALTER TABLE inventory_count_items ADD COLUMN is_counted TINYINT(1) NOT NULL DEFAULT 0 AFTER counted_stock");
    addedCountedFlag = true;
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  if (addedCountedFlag) {
    await pool.execute(
      `UPDATE inventory_count_items
       JOIN inventory_counts ON inventory_counts.id = inventory_count_items.inventory_count_id
       SET inventory_count_items.is_counted = 1
       WHERE inventory_counts.status = 'Completed'
          OR inventory_count_items.counted_stock <> 0`
    );
  }

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_count_item_reasons (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_count_item_reason_batches (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      inventory_count_item_reason_id INT UNSIGNED NOT NULL,
      quantity DECIMAL(12,3) NOT NULL,
      expiration_date DATE DEFAULT NULL,
      no_expiry TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_inventory_count_reason_batches_reason (inventory_count_item_reason_id),
      CONSTRAINT fk_inventory_count_reason_batches_reason
        FOREIGN KEY (inventory_count_item_reason_id) REFERENCES inventory_count_item_reasons(id) ON DELETE CASCADE
    )`
  );

  const [itemReferenceIndexes] = await pool.execute(
    "SHOW INDEX FROM inventory_count_item_reasons WHERE Column_name = 'inventory_count_item_id'"
  );
  const hasStandaloneItemReferenceIndex = itemReferenceIndexes.some(function (index) {
    return index.Key_name !== "uq_inventory_count_item_reason" && Number(index.Seq_in_index) === 1;
  });
  if (!hasStandaloneItemReferenceIndex) {
    try {
      await pool.execute("ALTER TABLE inventory_count_item_reasons ADD INDEX idx_inventory_count_item_reasons_item (inventory_count_item_id)");
    } catch (error) {
      if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
    }
  }

  const [reasonIndexes] = await pool.execute(
    "SHOW INDEX FROM inventory_count_item_reasons WHERE Key_name = 'uq_inventory_count_item_reason'"
  );
  if (reasonIndexes.length) {
    try {
      await pool.execute("ALTER TABLE inventory_count_item_reasons DROP INDEX uq_inventory_count_item_reason");
    } catch (error) {
      if (!error || error.code !== "ER_CANT_DROP_FIELD_OR_KEY") throw error;
    }
  }

  try {
    await pool.execute("ALTER TABLE inventory_count_item_reasons ADD COLUMN adjustment_direction VARCHAR(10) NOT NULL DEFAULT 'decrease' AFTER quantity");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE inventory_count_items ADD COLUMN reason VARCHAR(60) DEFAULT NULL AFTER counted_stock");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE inventory_count_items ADD COLUMN discrepancy_quantity DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER unit_cost");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE inventory_count_items ADD COLUMN cost_difference DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER discrepancy_quantity");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  if (addedCountNoExpiry) {
    await pool.execute(
      `UPDATE inventory_count_items AS count_items
       JOIN inventory_count_item_reasons AS count_reasons
         ON count_reasons.inventory_count_item_id = count_items.id
       SET count_items.no_expiry = 1
       WHERE count_items.expiration_date IS NULL
         AND (
           count_reasons.reason = 'Found Stock'
           OR (count_reasons.reason IN ('Counting Error', 'Manual Correction')
               AND count_reasons.adjustment_direction = 'increase')
         )`
    );
    await pool.execute(
      `UPDATE inventory_count_items
       SET no_expiry = 1
       WHERE expiration_date IS NULL
         AND discrepancy_quantity > 0
         AND reason IS NOT NULL
         AND reason <> ''`
    );
  }

  await pool.execute(
    `UPDATE inventory_count_items
     JOIN inventory_counts ON inventory_counts.id = inventory_count_items.inventory_count_id
     SET inventory_count_items.reason = COALESCE(NULLIF(inventory_count_items.reason, ''), 'Manual Correction'),
         inventory_count_items.discrepancy_quantity =
           inventory_count_items.counted_stock - inventory_count_items.validated_stock,
         inventory_count_items.cost_difference = ROUND(
           (inventory_count_items.counted_stock - inventory_count_items.validated_stock) * inventory_count_items.unit_cost,
           2
         )
     WHERE inventory_counts.status = 'Completed'
       AND inventory_count_items.counted_stock <> inventory_count_items.validated_stock
       AND (
         inventory_count_items.discrepancy_quantity <> inventory_count_items.counted_stock - inventory_count_items.validated_stock
         OR inventory_count_items.cost_difference <> ROUND(
           (inventory_count_items.counted_stock - inventory_count_items.validated_stock) * inventory_count_items.unit_cost,
           2
         )
         OR inventory_count_items.reason IS NULL
         OR inventory_count_items.reason = ''
       )`
  );

  await pool.execute(
    `UPDATE stock_adjustments
     JOIN inventory_counts ON inventory_counts.count_number = stock_adjustments.reference
     JOIN inventory_count_items
       ON inventory_count_items.inventory_count_id = inventory_counts.id
      AND inventory_count_items.product_id = stock_adjustments.product_id
     SET stock_adjustments.notes = CONCAT(
       COALESCE(NULLIF(inventory_count_items.reason, ''), 'Manual Correction'),
       '. Count discrepancy: ',
       CAST(inventory_count_items.discrepancy_quantity AS CHAR),
       '. Cost difference: ',
       CAST(inventory_count_items.cost_difference AS CHAR)
     )
     WHERE inventory_counts.status = 'Completed'
       AND stock_adjustments.reason = 'Inventory Count'
       AND stock_adjustments.notes <> CONCAT(
         COALESCE(NULLIF(inventory_count_items.reason, ''), 'Manual Correction'),
         '. Count discrepancy: ',
         CAST(inventory_count_items.discrepancy_quantity AS CHAR),
         '. Cost difference: ',
         CAST(inventory_count_items.cost_difference AS CHAR)
       )`
  );
}

async function ensureInventoryAlertDispositionTables() {
  await ensureStoresTable();
  await ensureProductStoreAvailability();
  await ensureProductVariantTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_alert_damage_stock (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      source_type VARCHAR(40) NOT NULL,
      source_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      product_name VARCHAR(180) NOT NULL,
      store_id INT UNSIGNED DEFAULT NULL,
      store_name VARCHAR(180) DEFAULT NULL,
      stock_unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
      expiration_date DATE DEFAULT NULL,
      quantity_initial DECIMAL(12,3) NOT NULL DEFAULT 0,
      quantity_remaining DECIMAL(12,3) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_inventory_alert_damage_source (source_type, source_id),
      INDEX idx_inventory_alert_damage_store (store_id),
      INDEX idx_inventory_alert_damage_product (product_id)
    )`
  );
  await addColumnIfMissing("inventory_alert_damage_stock", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  try {
    await pool.execute("ALTER TABLE inventory_alert_damage_stock ADD COLUMN expiration_date DATE DEFAULT NULL AFTER stock_unit");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS inventory_alert_dispositions (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      request_id VARCHAR(64) NOT NULL,
      alert_type VARCHAR(20) NOT NULL,
      source_type VARCHAR(40) DEFAULT NULL,
      source_id INT UNSIGNED DEFAULT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      product_name VARCHAR(180) NOT NULL,
      store_id INT UNSIGNED DEFAULT NULL,
      store_name VARCHAR(180) DEFAULT NULL,
      action_type VARCHAR(30) NOT NULL,
      quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
      stock_unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
      reason TEXT DEFAULT NULL,
      safety_confirmed TINYINT(1) NOT NULL DEFAULT 0,
      created_by VARCHAR(150) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_inventory_alert_disposition_request (request_id),
      INDEX idx_inventory_alert_disposition_source (alert_type, source_type, source_id),
      INDEX idx_inventory_alert_disposition_store (store_id),
      INDEX idx_inventory_alert_disposition_created (created_at)
    )`
  );
  await addColumnIfMissing("inventory_alert_dispositions", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
}

const ensurePurchaseOrderTables = oncePerPersistentSchema(
  "purchase-orders-schema-2026-12-06",
  "sakamoto:purchase-orders-schema",
  initializePurchaseOrderTables
);

async function initializePurchaseOrderTables() {
  await ensureEmployeeTables();
  await ensureStoresTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS purchase_orders (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      order_number VARCHAR(40) NOT NULL UNIQUE,
      supplier_name VARCHAR(180) DEFAULT NULL,
      store_id INT UNSIGNED DEFAULT NULL,
      store_name VARCHAR(180) DEFAULT NULL,
      order_date DATE DEFAULT NULL,
      expected_delivery_date DATE DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      status ENUM('draft', 'created', 'partially_received', 'received', 'cancelled') NOT NULL DEFAULT 'draft',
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS purchase_order_items (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      purchase_order_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      item_name VARCHAR(180) NOT NULL,
      in_stock INT NOT NULL DEFAULT 0,
      incoming INT NOT NULL DEFAULT 0,
      quantity INT NOT NULL DEFAULT 0,
      received_quantity INT NOT NULL DEFAULT 0,
      missing_quantity INT NOT NULL DEFAULT 0,
      missing_actual_cost DECIMAL(12,2) DEFAULT NULL,
      purchase_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_purchase_order_items_order FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
    )`
  );
  await addColumnIfMissing("purchase_order_items", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  await addColumnIfMissing(
    "purchase_order_items",
    "missing_quantity",
    "INT NOT NULL DEFAULT 0 AFTER received_quantity"
  );
  await addColumnIfMissing(
    "purchase_order_items",
    "missing_actual_cost",
    "DECIMAL(12,2) DEFAULT NULL AFTER missing_quantity"
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS purchase_order_costs (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      purchase_order_id INT UNSIGNED NOT NULL,
      label VARCHAR(120) NOT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_purchase_order_costs_order FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS purchase_order_receipt_drafts (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      purchase_order_id INT UNSIGNED NOT NULL,
      purchase_order_item_id INT UNSIGNED NOT NULL,
      batch_index INT UNSIGNED NOT NULL,
      quantity INT NOT NULL,
      expiration_date DATE DEFAULT NULL,
      unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      selling_price DECIMAL(10,2) DEFAULT NULL,
      stock_condition VARCHAR(20) NOT NULL DEFAULT 'sellable',
      resolves_missing TINYINT(1) NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_purchase_order_receipt_draft_batch (purchase_order_item_id, batch_index),
      INDEX idx_purchase_order_receipt_drafts_order (purchase_order_id),
      CONSTRAINT fk_purchase_order_receipt_drafts_order FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
      CONSTRAINT fk_purchase_order_receipt_drafts_item FOREIGN KEY (purchase_order_item_id) REFERENCES purchase_order_items(id) ON DELETE CASCADE
    )`
  );
  try {
    await pool.execute("ALTER TABLE purchase_order_receipt_drafts ADD COLUMN stock_condition VARCHAR(20) NOT NULL DEFAULT 'sellable' AFTER unit_cost");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
  await addColumnIfMissing("purchase_order_receipt_drafts", "resolves_missing", "TINYINT(1) NOT NULL DEFAULT 0 AFTER stock_condition");
  await addColumnIfMissing("purchase_order_receipt_drafts", "selling_price", "DECIMAL(10,2) DEFAULT NULL AFTER unit_cost");

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS purchase_order_missing_reports (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      purchase_order_id INT UNSIGNED NOT NULL,
      purchase_order_item_id INT UNSIGNED NOT NULL,
      quantity INT UNSIGNED NOT NULL,
      resolved_quantity INT UNSIGNED NOT NULL DEFAULT 0,
      unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      reported_by_user_id INT UNSIGNED DEFAULT NULL,
      reported_by_name VARCHAR(120) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_purchase_order_missing_reports_order (purchase_order_id, purchase_order_item_id),
      CONSTRAINT fk_purchase_order_missing_reports_order FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
      CONSTRAINT fk_purchase_order_missing_reports_item FOREIGN KEY (purchase_order_item_id) REFERENCES purchase_order_items(id) ON DELETE CASCADE
    )`
  );
  await addColumnIfMissing("purchase_order_missing_reports", "resolved_quantity", "INT UNSIGNED NOT NULL DEFAULT 0 AFTER quantity");

  try {
    await pool.execute("ALTER TABLE purchase_orders MODIFY COLUMN status ENUM('draft', 'created', 'partially_received', 'received', 'cancelled') NOT NULL DEFAULT 'draft'");
  } catch (error) {
    if (!error) throw error;
  }

  try {
    await pool.execute("ALTER TABLE purchase_orders ADD COLUMN store_id INT UNSIGNED DEFAULT NULL AFTER supplier_name");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE purchase_orders ADD COLUMN store_name VARCHAR(180) DEFAULT NULL AFTER store_id");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await addColumnIfMissing("purchase_orders", "created_by_user_id", "INT UNSIGNED DEFAULT NULL AFTER total_amount");
  await addColumnIfMissing("purchase_orders", "supplier_sent_at", "DATETIME DEFAULT NULL AFTER status");
  await addColumnIfMissing("purchase_orders", "created_by_name", "VARCHAR(150) DEFAULT NULL AFTER created_by_user_id");
  await addColumnIfMissing("purchase_orders", "created_by_role", "VARCHAR(80) DEFAULT NULL AFTER created_by_name");
  await addColumnIfMissing("purchase_orders", "created_by_email", "VARCHAR(190) DEFAULT NULL AFTER created_by_role");
  await addColumnIfMissing("purchase_orders", "created_by_branch_id", "INT UNSIGNED DEFAULT NULL AFTER created_by_email");
  await addColumnIfMissing("purchase_orders", "created_by_branch_name", "VARCHAR(180) DEFAULT NULL AFTER created_by_branch_id");
  await addIndexIfMissing("purchase_orders", "idx_purchase_orders_creator", "created_by_user_id");
  await addIndexIfMissing("purchase_orders", "idx_purchase_orders_creator_branch", "created_by_branch_id");
  await addForeignKeyIfMissing("purchase_orders", "fk_purchase_orders_creator", "FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL", {
    columnName: "created_by_user_id",
    referencedTableName: "users",
    referencedColumnName: "id"
  });
  await addForeignKeyIfMissing("purchase_orders", "fk_purchase_orders_creator_branch", "FOREIGN KEY (created_by_branch_id) REFERENCES stores(id) ON DELETE SET NULL", {
    columnName: "created_by_branch_id",
    referencedTableName: "stores",
    referencedColumnName: "id"
  });

  try {
    await pool.execute("ALTER TABLE purchase_order_items ADD COLUMN received_quantity INT NOT NULL DEFAULT 0 AFTER quantity");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }
}

const ensureSupplierReturnClaimTables = oncePerPersistentSchema(
  "supplier-return-claims-schema-2026-12-06",
  "sakamoto:supplier-return-claims-schema",
  initializeSupplierReturnClaimTables
);

async function initializeSupplierReturnClaimTables() {
  await ensurePurchaseOrderTables();
  await ensureManualPurchaseTables();
  await ensureStoresTable();
  await ensureEmployeeTables();
  await ensureInventoryBatchTables();
  await ensureInventoryHistoryTable();
  await ensureStockAdjustmentsTable();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS supplier_return_claims (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      claim_number VARCHAR(40) NOT NULL UNIQUE,
      source_type ENUM('purchase_order_batch', 'manual_purchase_batch', 'purchase_order_missing') NOT NULL,
      source_id VARCHAR(80) NOT NULL,
      purchase_reference VARCHAR(80) NOT NULL,
      supplier_name VARCHAR(180) NOT NULL,
      store_id INT UNSIGNED NOT NULL,
      store_name VARCHAR(180) NOT NULL,
      product_id INT UNSIGNED DEFAULT NULL,
      variant_id BIGINT UNSIGNED DEFAULT NULL,
      batch_id BIGINT UNSIGNED DEFAULT NULL,
      item_name VARCHAR(180) NOT NULL,
      stock_unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
      issue_type ENUM('damaged', 'expired', 'missing') NOT NULL,
      quantity DECIMAL(12,3) NOT NULL,
      unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      status ENUM('pending', 'returned', 'refunded', 'replaced', 'rejected') NOT NULL DEFAULT 'pending',
      refund_amount DECIMAL(12,2) DEFAULT NULL,
      refund_date DATE DEFAULT NULL,
      supplier_reference VARCHAR(120) DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      created_by_user_id INT UNSIGNED DEFAULT NULL,
      created_by_name VARCHAR(150) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_supplier_return_claims_store (store_id),
      INDEX idx_supplier_return_claims_source (source_type, source_id),
      INDEX idx_supplier_return_claims_status (status),
      CONSTRAINT fk_supplier_return_claims_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_supplier_return_claims_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
      CONSTRAINT fk_supplier_return_claims_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    )`
  );
  await addColumnIfMissing("supplier_return_claims", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");
  await addColumnIfMissing("supplier_return_claims", "return_group_id", "VARCHAR(40) DEFAULT NULL AFTER claim_number");
  await addColumnIfMissing("supplier_return_claims", "replacement_quantity", "DECIMAL(12,3) DEFAULT NULL AFTER refund_date");
  await addColumnIfMissing("supplier_return_claims", "replacement_applied_quantity", "DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER replacement_quantity");
  await addColumnIfMissing("supplier_return_claims", "replacement_unit_cost", "DECIMAL(10,2) DEFAULT NULL AFTER replacement_quantity");
  await addColumnIfMissing("supplier_return_claims", "replacement_batch_id", "BIGINT UNSIGNED DEFAULT NULL AFTER replacement_unit_cost");
  await addColumnIfMissing("supplier_return_claims", "replacement_received_date", "DATE DEFAULT NULL AFTER replacement_batch_id");
  await addColumnIfMissing("supplier_return_claims", "replacement_expiry_date", "DATE DEFAULT NULL AFTER replacement_received_date");
  await addColumnIfMissing("supplier_return_claims", "response_completed_at", "TIMESTAMP NULL DEFAULT NULL AFTER replacement_expiry_date");
  await pool.execute(
    `UPDATE supplier_return_claims
     SET replacement_applied_quantity = replacement_quantity
     WHERE replacement_batch_id IS NOT NULL
       AND replacement_applied_quantity = 0
       AND replacement_quantity IS NOT NULL`
  );
  await backfillCompletedSupplierReturnClaims();
  await backfillSupplierReturnVariantInventory();
  await addIndexIfMissing("supplier_return_claims", "idx_supplier_return_claims_group", "return_group_id");
  await pool.execute(
    "ALTER TABLE supplier_return_claims MODIFY COLUMN issue_type ENUM('damaged', 'expired', 'near_expired', 'missing') NOT NULL"
  );
}

async function backfillSupplierReturnVariantInventory() {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [migrationResult] = await connection.execute(
      "INSERT IGNORE INTO supplier_return_claim_migrations (migration_key) VALUES (?)",
      ["backfill-supplier-return-variants-v1"]
    );
    if (Number(migrationResult.affectedRows || 0) === 0) {
      await connection.commit();
      return;
    }
    await connection.execute(
      `UPDATE supplier_return_claims AS claims
       LEFT JOIN inventory_batches AS source_batch
         ON source_batch.id = claims.batch_id
       LEFT JOIN purchase_order_missing_reports AS missing_report
         ON claims.source_type = 'purchase_order_missing'
        AND claims.source_id = CONCAT('report:', missing_report.id)
       LEFT JOIN purchase_order_items AS missing_item
         ON missing_item.id = CASE
           WHEN claims.source_type = 'purchase_order_missing' AND claims.source_id LIKE 'item:%'
             THEN CAST(SUBSTRING_INDEX(claims.source_id, ':', -1) AS UNSIGNED)
           ELSE missing_report.purchase_order_item_id
         END
       SET claims.variant_id = COALESCE(source_batch.variant_id, missing_item.variant_id)
       WHERE claims.variant_id IS NULL
         AND COALESCE(source_batch.variant_id, missing_item.variant_id) IS NOT NULL`
    );
    await connection.execute(
      `UPDATE inventory_batches AS replacement_batch
       JOIN supplier_return_claims AS claims
         ON replacement_batch.product_id = claims.product_id
        AND replacement_batch.store_id = claims.store_id
        AND replacement_batch.source_type = 'supplier_replacement'
        AND replacement_batch.source_reference LIKE CONCAT(claims.claim_number, '-REPLACEMENT-%')
       SET replacement_batch.variant_id = claims.variant_id
       WHERE replacement_batch.variant_id IS NULL
         AND claims.variant_id IS NOT NULL`
    );
    await connection.execute(
      `UPDATE inventory_history AS history
       JOIN inventory_batches AS replacement_batch
         ON replacement_batch.product_id = history.product_id
        AND replacement_batch.store_id = history.store_id
        AND replacement_batch.source_reference = history.reference
        AND replacement_batch.source_type = 'supplier_replacement'
       SET history.variant_id = replacement_batch.variant_id
       WHERE history.variant_id IS NULL
         AND replacement_batch.variant_id IS NOT NULL`
    );
    await connection.execute(
      `UPDATE inventory_history AS history
       JOIN supplier_return_claims AS claims
         ON history.product_id = claims.product_id
        AND history.store_id = claims.store_id
        AND history.reference = CONCAT(claims.claim_number, '-RETURN')
       SET history.variant_id = claims.variant_id
       WHERE history.variant_id IS NULL
         AND claims.variant_id IS NOT NULL`
    );
    await connection.execute(
      `UPDATE stock_adjustments AS adjustments
       JOIN supplier_return_claims AS claims
         ON adjustments.product_id = claims.product_id
        AND adjustments.store_id = claims.store_id
        AND adjustments.reference = CONCAT(claims.claim_number, '-RETURN')
       SET adjustments.variant_id = claims.variant_id
       WHERE adjustments.variant_id IS NULL
         AND claims.variant_id IS NOT NULL`
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function backfillCompletedSupplierReturnClaims() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS supplier_return_claim_migrations (
      migration_key VARCHAR(100) NOT NULL PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`
  );
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [migrationResult] = await connection.execute(
      "INSERT IGNORE INTO supplier_return_claim_migrations (migration_key) VALUES (?)",
      ["backfill-completed-legacy-responses-v1"]
    );
    if (migrationResult.affectedRows > 0) {
      await connection.execute(
        `UPDATE supplier_return_claims
         SET response_completed_at = CURRENT_TIMESTAMP
         WHERE response_completed_at IS NULL
           AND (
             (status = 'refunded' AND refund_amount IS NOT NULL
               AND refund_amount + 0.005 >= ROUND(quantity * unit_cost, 2))
             OR (status = 'replaced' AND replacement_batch_id IS NOT NULL
               AND replacement_quantity IS NOT NULL
               AND replacement_quantity + 0.0001 >= quantity)
           )`
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

const ensureTransferOrderTables = oncePerPersistentSchema(
  "transfer-order-schema-2026-12-07",
  "sakamoto:transfer-order-schema",
  initializeTransferOrderTables
);

async function initializeTransferOrderTables() {
  await ensureInventoryHistoryTable();
  await ensureProductStoreAvailability();
  await ensureInventoryBatchTables();
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS transfer_orders (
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
      CONSTRAINT fk_transfer_orders_source_store FOREIGN KEY (source_store_id) REFERENCES stores(id) ON DELETE SET NULL,
      CONSTRAINT fk_transfer_orders_destination_store FOREIGN KEY (destination_store_id) REFERENCES stores(id) ON DELETE SET NULL
    )`
  );

  await addColumnIfMissing("transfer_orders", "transfer_request_id", "INT UNSIGNED DEFAULT NULL AFTER order_number");
  await addColumnIfMissing("transfer_orders", "reference_request_number", "VARCHAR(64) DEFAULT NULL AFTER transfer_request_id");
  try {
    await pool.execute("ALTER TABLE transfer_orders ADD UNIQUE INDEX uk_transfer_orders_request (transfer_request_id)");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_KEYNAME") throw error;
  }
  await addIndexIfMissing("transfer_orders", "idx_transfer_orders_request_number", "reference_request_number");

  try {
    await pool.execute("ALTER TABLE transfer_orders MODIFY COLUMN status ENUM('draft', 'created', 'pending_approval', 'approved', 'partially_received', 'completed', 'completed_with_issues', 'resolved', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending_approval'");
  } catch (error) {
    if (!error) throw error;
  }

  try {
    await pool.execute("ALTER TABLE transfer_orders ADD COLUMN received_by VARCHAR(150) DEFAULT NULL AFTER created_by");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  try {
    await pool.execute("ALTER TABLE transfer_orders ADD COLUMN source_deducted TINYINT(1) NOT NULL DEFAULT 0 AFTER status");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await pool.execute(
    `UPDATE transfer_orders
     SET source_deducted = 1
     WHERE source_deducted = 0
       AND EXISTS (
         SELECT 1
         FROM inventory_history
         WHERE inventory_history.reference = transfer_orders.order_number
           AND inventory_history.reason IN ('Transfer Sent', 'Transfer Out')
           AND inventory_history.adjustment < 0
       )`
  );

  await pool.execute(
    `UPDATE inventory_history
     SET reason = 'Transfer Out'
     WHERE reason = 'Transfer Sent'
       AND adjustment < 0`
  );

  await pool.execute(
    `UPDATE inventory_history
     SET reason = 'Transfer In'
     WHERE reason = 'Transfer Received'
       AND adjustment > 0`
  );

  try {
    await pool.execute("ALTER TABLE transfer_orders ADD COLUMN received_date TIMESTAMP NULL DEFAULT NULL AFTER received_by");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS transfer_order_items (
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
      CONSTRAINT fk_transfer_order_items_order FOREIGN KEY (transfer_order_id) REFERENCES transfer_orders(id) ON DELETE CASCADE,
      CONSTRAINT fk_transfer_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    )`
  );
  await addColumnIfMissing("transfer_order_items", "variant_id", "BIGINT UNSIGNED DEFAULT NULL AFTER product_id");

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS transfer_order_batch_allocations (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      transfer_order_item_id INT UNSIGNED NOT NULL,
      source_batch_id BIGINT UNSIGNED DEFAULT NULL,
      expiration_date DATE DEFAULT NULL,
      unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
      stock_condition VARCHAR(20) NOT NULL DEFAULT 'sellable',
      quantity DECIMAL(12,3) NOT NULL,
      quantity_received DECIMAL(12,3) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_transfer_batch_allocations_item (transfer_order_item_id),
      CONSTRAINT fk_transfer_batch_allocations_item FOREIGN KEY (transfer_order_item_id) REFERENCES transfer_order_items(id) ON DELETE CASCADE,
      CONSTRAINT fk_transfer_batch_allocations_batch FOREIGN KEY (source_batch_id) REFERENCES inventory_batches(id) ON DELETE SET NULL
    )`
  );
  await addColumnIfMissing(
    "transfer_order_batch_allocations",
    "stock_condition",
    "VARCHAR(20) NOT NULL DEFAULT 'sellable' AFTER unit_cost"
  );

  try {
    await pool.execute("ALTER TABLE transfer_order_items ADD COLUMN received_quantity INT NOT NULL DEFAULT 0 AFTER quantity");
  } catch (error) {
    if (!error || error.code !== "ER_DUP_FIELDNAME") throw error;
  }

  await addColumnIfMissing("transfer_order_items", "damaged_quantity", "INT NOT NULL DEFAULT 0 AFTER received_quantity");
  await addColumnIfMissing("transfer_order_items", "missing_quantity", "INT NOT NULL DEFAULT 0 AFTER damaged_quantity");

  await pool.execute("ALTER TABLE transfer_order_items MODIFY COLUMN source_stock DECIMAL(12,3) NOT NULL DEFAULT 0");
  await pool.execute("ALTER TABLE transfer_order_items MODIFY COLUMN destination_stock DECIMAL(12,3) NOT NULL DEFAULT 0");

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS transfer_receiving_inspections (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS transfer_receiving_inspection_items (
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
    )`
  );

  await pool.execute(
    `CREATE TABLE IF NOT EXISTS transfer_receiving_inspection_evidence (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      inspection_item_id INT UNSIGNED NOT NULL,
      evidence_path VARCHAR(500) NOT NULL,
      original_file_name VARCHAR(255) DEFAULT NULL,
      mime_type VARCHAR(50) NOT NULL,
      file_size INT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_transfer_inspection_evidence_item (inspection_item_id),
      CONSTRAINT fk_transfer_inspection_evidence_item FOREIGN KEY (inspection_item_id) REFERENCES transfer_receiving_inspection_items(id) ON DELETE CASCADE
    )`
  );
}

module.exports = {
  ensureCategoriesTable,
  ensureDiscountsTable,
  ensureEmployeeTables,
  ensureInventoryCountTables,
  ensureInventoryAlertDispositionTables,
  ensureInventoryBatchTables,
  ensureInventoryHistoryTable,
  ensureManualPurchaseTables,
  ensureManualPurchaseListTables,
  ensureCashierTransactionTables,
  ensurePersistentSchemaInitialization,
  ensureCashierSessionLockLogsTable,
  ensureCashierAccountSwitchLogsTable,
  ensureNotificationTables,
  ensureProductStoreInventoryTable,
  ensureProductStoreAvailability,
  ensureProductVariantTables,
  ensureProductBarcodeReservationsTable,
  ensureProductAliasesTable,
  ensurePurchaseOrderTables,
  ensureSupplierReturnClaimTables,
  ensureRedeemItemsTable,
  redeemItemProductMatches,
  ensureStockAdjustmentsTable,
  ensureStoresTable,
  ensureStoreConfigurationTable,
  ensureSuppliersTable,
  ensureTransferOrderTables
};
