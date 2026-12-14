const { getStoreConfiguration } = require("./storeConfigurationService");
const {
  LOYALTY_DEFAULTS,
  calculateExpiredLoyaltyPointAllocations,
  calculateExpiredLoyaltyPoints,
  calculateLoyaltyPointsFromConfiguration,
  loyaltyExpirationDays,
  loyaltyExpirationSql,
  normalizeLoyaltyConfiguration
} = require("./loyaltyPolicy");

async function getLoyaltyConfiguration() {
  const result = await getStoreConfiguration("loyalty-settings", null);
  return normalizeLoyaltyConfiguration(result && result.settings || {});
}

async function calculateLoyaltyPointsForPurchase(totalAmount, settings) {
  const config = settings ? normalizeLoyaltyConfiguration(settings) : await getLoyaltyConfiguration();
  return calculateLoyaltyPointsFromConfiguration(totalAmount, config);
}

module.exports = {
  LOYALTY_DEFAULTS,
  calculateExpiredLoyaltyPointAllocations,
  calculateExpiredLoyaltyPoints,
  calculateLoyaltyPointsForPurchase,
  calculateLoyaltyPointsFromConfiguration,
  getLoyaltyConfiguration,
  loyaltyExpirationDays,
  loyaltyExpirationSql,
  normalizeLoyaltyConfiguration
};
