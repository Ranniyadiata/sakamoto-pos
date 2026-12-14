const pool = require("../config/database");
const { ensureStoreConfigurationTable } = require("./databaseSchemaService");
const { nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, isRestrictedUser } = require("../utils/storeAccess");
const {
  hasValidCustomExpiration,
  normalizeLoyaltyConfiguration
} = require("./loyaltyPolicy");

const SECTIONS = new Set(["business-info", "tax-info", "settings", "loyalty-settings"]);
const DEFAULT_RECEIPT_RETENTION_MONTHS = 6;
const RECEIPT_RETENTION_MONTHS = ["3", "4", "5", "6"];
const BUSINESS_INFORMATION_FIELDS = [
  "logo",
  "businessName",
  "businessEmailAddress",
  "businessContactNumber",
  "mainOfficeAddress",
  "businessDescription",
  "businessRules"
];
const RECEIPT_TEXT_FIELDS = [
  "storeName",
  "businessName",
  "address",
  "contactNumber",
  "emailAddress",
  "qrCodeLabel",
  "headerText",
  "footerMessage",
  "thankYouMessage",
  "returnPolicyText"
];
const RECEIPT_BOOLEAN_FIELDS = [
  "showTinOnReceipt",
  "showVatBreakdown",
  "showCashierName",
  "showLoyaltyPoints"
];

function normalizeSection(section) {
  const value = String(section || "").trim().toLowerCase();
  if (value === "store-info") return "business-info";
  if (!SECTIONS.has(value)) throw httpError(400, "Valid branch configuration section is required.");
  return value;
}

function normalizeBusinessInformation(settings) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  const legacyValues = {
    businessEmailAddress: source.emailAddress,
    businessContactNumber: source.contactNumber,
    mainOfficeAddress: source.businessAddress
  };
  return BUSINESS_INFORMATION_FIELDS.reduce(function (result, field) {
    result[field] = String(source[field] ?? legacyValues[field] ?? "").trim();
    return result;
  }, {
    branchProfiles: normalizeBusinessProfiles(source.branchProfiles || source.storeProfiles)
  });
}

function normalizeBusinessProfile(profile) {
  const source = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
  return BUSINESS_INFORMATION_FIELDS.reduce(function (result, field) {
    result[field] = String(source[field] ?? "").trim();
    return result;
  }, {});
}

function normalizeBusinessProfiles(profiles) {
  if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) return {};
  return Object.keys(profiles).reduce(function (result, key) {
    const storeId = String(key || "").trim();
    if (!storeId) return result;
    result[storeId] = normalizeBusinessProfile(profiles[key]);
    return result;
  }, {});
}

function normalizeWebsiteUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : "https://" + raw;
  let url;
  try {
    url = new URL(candidate);
  } catch (error) {
    throw httpError(400, "Enter a valid website URL using http:// or https://.");
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname) {
    throw httpError(400, "Enter a valid website URL using http:// or https://.");
  }
  const host = url.hostname;
  const isLocalhost = host === "localhost";
  const isIpv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
  const isIpv6 = host.includes(":");
  if (!host.includes(".") && !isLocalhost && !isIpv4 && !isIpv6) {
    throw httpError(400, "Enter a valid website URL using http:// or https://.");
  }
  if (url.pathname === "/" && !url.search && !url.hash) return url.origin;
  return url.href;
}

function normalizeReceiptProfile(profile) {
  const source = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
  const next = RECEIPT_TEXT_FIELDS.reduce(function (result, field) {
    if (Object.prototype.hasOwnProperty.call(source, field)) result[field] = String(source[field] ?? "").trim();
    return result;
  }, Object.assign({}, source));
  RECEIPT_BOOLEAN_FIELDS.forEach(function (field) {
    if (Object.prototype.hasOwnProperty.call(source, field)) next[field] = Boolean(source[field]);
  });
  if (Object.prototype.hasOwnProperty.call(source, "websiteUrl") || Object.prototype.hasOwnProperty.call(source, "businessWebsite")) {
    next.websiteUrl = normalizeWebsiteUrl(Object.prototype.hasOwnProperty.call(source, "websiteUrl") ? source.websiteUrl : source.businessWebsite);
  }
  if (!Object.prototype.hasOwnProperty.call(source, "qrCodeLabel") && (
    Object.prototype.hasOwnProperty.call(source, "websiteQrLabel") ||
    Object.prototype.hasOwnProperty.call(source, "loyaltyQrLabel")
  )) {
    next.qrCodeLabel = String(source.websiteQrLabel ?? source.loyaltyQrLabel ?? "").trim();
  }
  return next;
}

function normalizeReceiptProfiles(profiles) {
  if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) return {};
  return Object.keys(profiles).reduce(function (result, key) {
    const storeId = String(key || "").trim();
    if (storeId) result[storeId] = normalizeReceiptProfile(profiles[key]);
    return result;
  }, {});
}

function normalizeTaxInformation(settings) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  const next = Object.assign({}, source);
  if (next.receiptProfile) next.receiptProfile = normalizeReceiptProfile(next.receiptProfile);
  if (next.receiptSettings) next.receiptSettings = normalizeReceiptProfile(next.receiptSettings);
  if (next.receiptProfiles) next.receiptProfiles = normalizeReceiptProfiles(next.receiptProfiles);
  if (next.branchReceiptProfiles) next.branchReceiptProfiles = normalizeReceiptProfiles(next.branchReceiptProfiles);
  return next;
}

function normalizeSettingsInformation(settings) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  const next = Object.assign({}, source);
  const receiptRetentionMonths = String(source.receiptRetentionMonths ?? DEFAULT_RECEIPT_RETENTION_MONTHS);
  next.receiptRetentionMonths = RECEIPT_RETENTION_MONTHS.includes(receiptRetentionMonths)
    ? receiptRetentionMonths
    : String(DEFAULT_RECEIPT_RETENTION_MONTHS);
  next.branchSettings = normalizeSettingsProfiles(source.branchSettings || source.storeSettings);
  return next;
}

function receiptRetentionMonths(settings) {
  const configured = String((settings && settings.receiptRetentionMonths) ?? DEFAULT_RECEIPT_RETENTION_MONTHS);
  return Number(RECEIPT_RETENTION_MONTHS.includes(configured) ? configured : DEFAULT_RECEIPT_RETENTION_MONTHS);
}

function normalizeLoyaltySettings(settings) {
  return normalizeLoyaltyConfiguration(settings);
}

function normalizeSettingsProfiles(profiles) {
  if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) return {};
  return Object.keys(profiles).reduce(function (result, key) {
    const storeId = String(key || "").trim();
    const profile = profiles[key];
    if (!storeId || !profile || typeof profile !== "object" || Array.isArray(profile)) return result;
    result[storeId] = Object.assign({}, profile);
    return result;
  }, {});
}

function normalizeForSection(sectionKey, settings) {
  if (sectionKey === "business-info") return normalizeBusinessInformation(settings);
  if (sectionKey === "tax-info") return normalizeTaxInformation(settings);
  if (sectionKey === "settings") return normalizeSettingsInformation(settings);
  if (sectionKey === "loyalty-settings") return normalizeLoyaltySettings(settings);
  return settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
}

function isManagerUser(user) {
  return String(user?.role || "").trim().toLowerCase() === "manager";
}

function allowedStoreKeySet(user) {
  if (!isRestrictedUser(user)) return null;
  return new Set(accessibleStoreIds(user).map(function (id) { return String(id); }));
}

function filterProfileMap(profiles, allowedKeys) {
  const source = profiles && typeof profiles === "object" && !Array.isArray(profiles) ? profiles : {};
  if (!allowedKeys) return Object.assign({}, source);
  return Object.keys(source).reduce(function (result, key) {
    if (allowedKeys.has(String(key))) result[key] = source[key];
    return result;
  }, {});
}

function filterStoreConfigurationForUser(sectionKey, settings, user) {
  if (!isRestrictedUser(user)) return settings;
  const allowedKeys = allowedStoreKeySet(user);
  const next = Object.assign({}, settings);
  if (sectionKey === "business-info") {
    next.branchProfiles = filterProfileMap(settings.branchProfiles, allowedKeys);
  }
  if (sectionKey === "tax-info") {
    next.storeProfiles = filterProfileMap(settings.storeProfiles || settings.branchProfiles, allowedKeys);
    next.receiptProfiles = filterProfileMap(settings.receiptProfiles || settings.branchReceiptProfiles, allowedKeys);
  }
  if (sectionKey === "settings") {
    next.branchSettings = filterProfileMap(settings.branchSettings || settings.storeSettings, allowedKeys);
  }
  return next;
}

function mergeAllowedProfiles(existing, submitted, allowedKeys) {
  const current = existing && typeof existing === "object" && !Array.isArray(existing) ? Object.assign({}, existing) : {};
  const incoming = submitted && typeof submitted === "object" && !Array.isArray(submitted) ? submitted : {};
  Object.keys(incoming).forEach(function (key) {
    const storeKey = String(key);
    if (allowedKeys && !allowedKeys.has(storeKey)) {
      throw httpError(403, "You do not have permission to manage this branch.");
    }
    current[storeKey] = incoming[key];
  });
  return current;
}

function mergeManagerStoreConfiguration(sectionKey, existingSettings, submittedSettings, user) {
  const allowedKeys = allowedStoreKeySet(user);
  if (isRestrictedUser(user) && allowedKeys && !allowedKeys.size) {
    throw httpError(403, "You do not have permission to manage branch settings.");
  }
  const existing = normalizeForSection(sectionKey, existingSettings);
  const submitted = normalizeForSection(sectionKey, submittedSettings);
  const next = Object.assign({}, existing);
  if (sectionKey === "business-info") {
    next.branchProfiles = mergeAllowedProfiles(existing.branchProfiles, submitted.branchProfiles, allowedKeys);
    return next;
  }
  if (sectionKey === "tax-info") {
    next.storeProfiles = mergeAllowedProfiles(existing.storeProfiles || existing.branchProfiles, submitted.storeProfiles || submitted.branchProfiles, allowedKeys);
    next.receiptProfiles = mergeAllowedProfiles(existing.receiptProfiles || existing.branchReceiptProfiles, submitted.receiptProfiles || submitted.branchReceiptProfiles, allowedKeys);
    return next;
  }
  if (sectionKey === "settings") {
    next.branchSettings = mergeAllowedProfiles(existing.branchSettings || existing.storeSettings, submitted.branchSettings || submitted.storeSettings, allowedKeys);
    return next;
  }
  return next;
}

function updaterName(user) {
  return nullableText(user?.fullName || user?.full_name || user?.name || user?.username || user?.email) || "System";
}

async function getStoreConfiguration(section, user) {
  await ensureStoreConfigurationTable();
  const sectionKey = normalizeSection(section);
  const [rows] = await pool.execute(
    "SELECT section_key, settings_json, updated_by, updated_at FROM store_configuration WHERE section_key = ? LIMIT 1",
    [sectionKey]
  );
  if (!rows[0] && sectionKey === "business-info") {
    const [legacyRows] = await pool.execute(
      "SELECT settings_json, updated_by FROM store_configuration WHERE section_key = 'store-info' LIMIT 1"
    );
    if (legacyRows[0]) {
      const legacySettings = typeof legacyRows[0].settings_json === "string"
        ? JSON.parse(legacyRows[0].settings_json || "{}")
        : legacyRows[0].settings_json || {};
      await pool.execute(
        `INSERT INTO store_configuration (section_key, settings_json, updated_by)
         VALUES ('business-info', ?, ?)
         ON DUPLICATE KEY UPDATE settings_json = VALUES(settings_json), updated_by = VALUES(updated_by)`,
        [JSON.stringify(normalizeBusinessInformation(legacySettings)), legacyRows[0].updated_by || "System"]
      );
      await pool.execute("DELETE FROM store_configuration WHERE section_key = 'store-info'");
      return getStoreConfiguration("business-info", user);
    }
  }
  if (!rows[0]) {
    return {
      section: sectionKey,
      settings: filterStoreConfigurationForUser(sectionKey, normalizeForSection(sectionKey, {}), user),
      updatedBy: "",
      updatedAt: null
    };
  }
  const parsedSettings = typeof rows[0].settings_json === "string" ? JSON.parse(rows[0].settings_json || "{}") : rows[0].settings_json || {};
  const settings = normalizeForSection(sectionKey, parsedSettings);
  return {
    section: sectionKey,
    settings: filterStoreConfigurationForUser(sectionKey, settings, user),
    updatedBy: rows[0].updated_by || "",
    updatedAt: rows[0].updated_at
  };
}

async function saveStoreConfiguration(section, settings, user) {
  await ensureStoreConfigurationTable();
  const sectionKey = normalizeSection(section);
  if (sectionKey === "settings" && settings && Object.prototype.hasOwnProperty.call(settings, "receiptRetentionMonths") &&
      !RECEIPT_RETENTION_MONTHS.includes(String(settings.receiptRetentionMonths))) {
    throw httpError(400, "Receipt retention must be 3, 4, 5, or 6 months.");
  }
  if (sectionKey === "loyalty-settings" && !hasValidCustomExpiration(settings)) {
    throw httpError(400, "Custom point expiration must be at least 1 day.");
  }
  let cleanSettings = normalizeForSection(sectionKey, settings);
  if (isManagerUser(user)) {
    const existing = await getStoreConfiguration(sectionKey, null);
    cleanSettings = mergeManagerStoreConfiguration(sectionKey, existing.settings || {}, settings, user);
  }
  await pool.execute(
    `INSERT INTO store_configuration (section_key, settings_json, updated_by)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       settings_json = VALUES(settings_json),
       updated_by = VALUES(updated_by),
       updated_at = CURRENT_TIMESTAMP`,
    [sectionKey, JSON.stringify(cleanSettings), updaterName(user)]
  );
  if (sectionKey === "loyalty-settings") {
    const { syncCustomerLoyaltyPointExpirationPolicy } = require("./customerLoyaltyService");
    await syncCustomerLoyaltyPointExpirationPolicy(cleanSettings);
  }
  if (sectionKey === "business-info") {
    await pool.execute("DELETE FROM store_configuration WHERE section_key = 'store-info'");
  }
  return getStoreConfiguration(sectionKey, user);
}

module.exports = {
  getStoreConfiguration,
  saveStoreConfiguration,
  receiptRetentionMonths,
  DEFAULT_RECEIPT_RETENTION_MONTHS
};
