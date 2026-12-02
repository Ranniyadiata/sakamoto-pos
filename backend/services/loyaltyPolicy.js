const LOYALTY_DEFAULTS = Object.freeze({
  loyaltyEnabled: true,
  earningEnabled: true,
  redemptionEnabled: true,
  amountPerPoint: "50",
  pointsPerAmount: "1",
  minimumPurchase: "0",
  expirationMode: "none",
  customExpirationDays: ""
});

function normalizeLoyaltyConfiguration(settings) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  return {
    loyaltyEnabled: booleanSetting(source.loyaltyEnabled ?? source.loyalty_enabled, LOYALTY_DEFAULTS.loyaltyEnabled),
    earningEnabled: booleanSetting(source.earningEnabled ?? source.earning_enabled, LOYALTY_DEFAULTS.earningEnabled),
    redemptionEnabled: booleanSetting(source.redemptionEnabled ?? source.redemption_enabled, LOYALTY_DEFAULTS.redemptionEnabled),
    amountPerPoint: positiveDecimalString(source.amountPerPoint ?? source.amount_per_point, LOYALTY_DEFAULTS.amountPerPoint),
    pointsPerAmount: positiveIntegerString(source.pointsPerAmount ?? source.points_per_amount, LOYALTY_DEFAULTS.pointsPerAmount),
    minimumPurchase: nonNegativeDecimalString(source.minimumPurchase ?? source.minimum_purchase, LOYALTY_DEFAULTS.minimumPurchase),
    expirationMode: expirationMode(source.expirationMode ?? source.expiration_mode),
    customExpirationDays: nonNegativeIntegerString(source.customExpirationDays ?? source.custom_expiration_days)
  };
}

function calculateLoyaltyPointsFromConfiguration(totalAmount, settings) {
  const config = normalizeLoyaltyConfiguration(settings || {});
  const amount = Number(totalAmount || 0);
  const minimumPurchase = Number(config.minimumPurchase || 0);
  const amountPerPoint = Number(config.amountPerPoint || 0);
  const pointsPerAmount = Math.max(1, Math.floor(Number(config.pointsPerAmount || 1)));
  if (!config.loyaltyEnabled || !config.earningEnabled) return 0;
  if (!Number.isFinite(amount) || amount <= 0 || amount < minimumPurchase || amountPerPoint <= 0) return 0;
  return Math.max(0, Math.floor(amount / amountPerPoint) * pointsPerAmount);
}

function loyaltyExpirationDays(settings) {
  const config = normalizeLoyaltyConfiguration(settings || {});
  if (config.expirationMode === "none") return null;
  if (config.expirationMode === "custom") {
    const days = Number(config.customExpirationDays || 0);
    return Number.isInteger(days) && days > 0 ? days : null;
  }
  const days = Number(config.expirationMode || 0);
  return Number.isInteger(days) && days > 0 ? days : null;
}

function calculateExpiredLoyaltyPoints(rows, settings, now) {
  const expirationDays = loyaltyExpirationDays(settings);
  if (!expirationDays) return 0;
  const currentTime = now instanceof Date ? now.getTime() : new Date(now || Date.now()).getTime();
  if (!Number.isFinite(currentTime)) return 0;
  const cutoff = currentTime - expirationDays * 24 * 60 * 60 * 1000;
  const lots = [];

  (Array.isArray(rows) ? rows : []).forEach(function (row) {
    const points = Math.trunc(Number(row && (row.points_delta ?? row.pointsDelta) || 0));
    if (!points) return;
    if (points > 0) {
      const createdAt = new Date(row.created_at ?? row.createdAt).getTime();
      lots.push({
        remaining: points,
        createdAt: Number.isFinite(createdAt) ? createdAt : currentTime
      });
      return;
    }

    let debit = Math.abs(points);
    for (let index = 0; index < lots.length && debit > 0; index += 1) {
      const consumed = Math.min(lots[index].remaining, debit);
      lots[index].remaining -= consumed;
      debit -= consumed;
    }
  });

  return lots.reduce(function (sum, lot) {
    return lot.remaining > 0 && lot.createdAt <= cutoff ? sum + lot.remaining : sum;
  }, 0);
}

function hasValidCustomExpiration(settings) {
  const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  const mode = String(source.expirationMode ?? source.expiration_mode ?? "").trim().toLowerCase();
  if (mode !== "custom") return true;
  const days = Number(source.customExpirationDays ?? source.custom_expiration_days);
  return Number.isInteger(days) && days > 0;
}

function booleanSetting(value, fallback) {
  if (value === undefined || value === null || value === "") return Boolean(fallback);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = String(value).trim().toLowerCase();
  if (["false", "0", "off", "no"].includes(text)) return false;
  if (["true", "1", "on", "yes"].includes(text)) return true;
  return Boolean(fallback);
}

function positiveDecimalString(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return String(fallback || "1");
  return trimNumber(number);
}

function nonNegativeDecimalString(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return String(fallback || "0");
  return trimNumber(number);
}

function positiveIntegerString(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return String(fallback || "1");
  return String(Math.floor(number));
}

function nonNegativeIntegerString(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return "";
  return String(Math.floor(number));
}

function trimNumber(value) {
  return Number(value || 0).toFixed(2).replace(/\.?0+$/, "");
}

function expirationMode(value) {
  const mode = String(value || "").trim().toLowerCase();
  return ["none", "30", "90", "365", "custom"].includes(mode) ? mode : LOYALTY_DEFAULTS.expirationMode;
}

module.exports = {
  LOYALTY_DEFAULTS,
  calculateExpiredLoyaltyPoints,
  calculateLoyaltyPointsFromConfiguration,
  hasValidCustomExpiration,
  loyaltyExpirationDays,
  normalizeLoyaltyConfiguration
};
