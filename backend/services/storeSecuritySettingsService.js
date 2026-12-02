const { loadSecuritySettingsForPOS, normalizeSecurityProfile, securityProfileForStore } = require("./securitySettingsService");

const SECURITY_ACTION_FIELDS = {
  void: "requireManagerOverrideVoids",
  voids: "requireManagerOverrideVoids",
  refund: "requireManagerOverrideRefunds",
  refunds: "requireManagerOverrideRefunds",
  discount: "requireManagerOverrideDiscounts",
  discounts: "requireManagerOverrideDiscounts"
};

async function isSecurityActionRequired(action, storeId) {
  const field = SECURITY_ACTION_FIELDS[String(action || "").trim().toLowerCase()];
  if (!field) return true;
  const settings = await loadSecuritySettingsForPOS();
  return settings[field] !== false;
}

module.exports = {
  SECURITY_ACTION_FIELDS,
  isSecurityActionRequired,
  normalizeSecurityProfile,
  securityProfileForStore
};