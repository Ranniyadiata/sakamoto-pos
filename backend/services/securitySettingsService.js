const pool = require("../config/database");
const { ensureStoreConfigurationTable } = require("./databaseSchemaService");
const { httpError } = require("../utils/httpError");

const SECURITY_DEFAULTS = {
  requireManagerOverrideVoids: true,
  requireManagerOverrideRefunds: true,
  requireManagerOverrideDiscounts: true,
  sessionTimeout: "30"
};

const SECURITY_FIELDS = [
  "requireManagerOverrideVoids",
  "requireManagerOverrideRefunds",
  "requireManagerOverrideDiscounts",
  "sessionTimeout"
];

function isOwnerOrAdminUser(user) {
  return ["owner", "admin"].includes(String(user?.role || "").trim().toLowerCase());
}

function hasOwn(source, key) {
  return Object.prototype.hasOwnProperty.call(source, key);
}

function normalizeSecuritySettings(settings) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  const legacyOverride = hasOwn(source, "requireManagerOverride") ? Boolean(source.requireManagerOverride) : null;
  
  function actionFlag(key) {
    if (hasOwn(source, key)) return Boolean(source[key]);
    if (legacyOverride !== null) return legacyOverride;
    return Boolean(SECURITY_DEFAULTS[key]);
  }

  const next = {
    requireManagerOverrideVoids: true,
    requireManagerOverrideRefunds: actionFlag("requireManagerOverrideRefunds"),
    requireManagerOverrideDiscounts: actionFlag("requireManagerOverrideDiscounts"),
    sessionTimeout: String(source.sessionTimeout ?? SECURITY_DEFAULTS.sessionTimeout ?? "30")
  };
  return next;
}

async function getSecuritySettings(user) {
  if (!isOwnerOrAdminUser(user)) {
    throw httpError(403, "Security settings can only be accessed by the owner or admin.");
  }
  await ensureStoreConfigurationTable();
  const [rows] = await pool.execute(
    "SELECT settings_json FROM store_configuration WHERE section_key = 'security-settings' LIMIT 1"
  );
  if (!rows[0]) {
    return { section: "security-settings", settings: normalizeSecuritySettings({}), updatedBy: "", updatedAt: null };
  }
  const parsedSettings = typeof rows[0].settings_json === "string" ? JSON.parse(rows[0].settings_json || "{}") : rows[0].settings_json || {};
  return {
    section: "security-settings",
    settings: normalizeSecuritySettings(parsedSettings),
    updatedBy: rows[0].updated_by || "",
    updatedAt: rows[0].updated_at
  };
}

async function saveSecuritySettings(settings, user) {
  if (!isOwnerOrAdminUser(user)) {
    throw httpError(403, "Security settings can only be modified by the owner or admin.");
  }
  await ensureStoreConfigurationTable();
  const cleanSettings = normalizeSecuritySettings(settings);
  const updaterName = user?.fullName || user?.full_name || user?.name || user?.username || user?.email || "System";
  await pool.execute(
    `INSERT INTO store_configuration (section_key, settings_json, updated_by)
     VALUES ('security-settings', ?, ?)
     ON DUPLICATE KEY UPDATE
       settings_json = VALUES(settings_json),
       updated_by = VALUES(updated_by),
       updated_at = CURRENT_TIMESTAMP`,
    [JSON.stringify(cleanSettings), updaterName]
  );
  return getSecuritySettings(user);
}

async function loadSecuritySettingsForPOS() {
  await ensureStoreConfigurationTable();
  const [rows] = await pool.execute(
    "SELECT settings_json FROM store_configuration WHERE section_key = 'security-settings' LIMIT 1"
  );
  if (!rows[0]) {
    return normalizeSecuritySettings({});
  }
  const parsedSettings = typeof rows[0].settings_json === "string" ? JSON.parse(rows[0].settings_json || "{}") : rows[0].settings_json || {};
  return normalizeSecuritySettings(parsedSettings);
}

async function isSecurityActionRequired(action, storeId) {
  const settings = await loadSecuritySettingsForPOS();
  const field = SECURITY_FIELDS.find(function (f) {
    return f.toLowerCase().includes(String(action || "").trim().toLowerCase());
  });
  if (!field) return true;
  return settings[field] !== false;
}

module.exports = {
  getSecuritySettings,
  saveSecuritySettings,
  loadSecuritySettingsForPOS,
  isSecurityActionRequired,
  SECURITY_DEFAULTS,
  normalizeSecurityProfile: normalizeSecuritySettings,
  securityProfileForStore: function(settings, storeId) {
    return normalizeSecuritySettings(settings);
  }
};
