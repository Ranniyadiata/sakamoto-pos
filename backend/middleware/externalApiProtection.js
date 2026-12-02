const { createRateLimitMiddleware, createConcurrencyLimitMiddleware, createUsageTrackingMiddleware } = require("../services/apiUsageProtectionService");

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function limits(name, entries) {
  return createRateLimitMiddleware(name, entries);
}
function concurrency(name, entries) {
  return createConcurrencyLimitMiddleware(name, entries);
}

module.exports = {
  ownerAiLimit: limits("owner-ai-chat", [
    { dimension: "user", max: 20, windowMs: MINUTE },
    { dimension: "user", max: 120, windowMs: DAY },
    { dimension: "ip", max: 50, windowMs: MINUTE },
    { dimension: "ip", max: 300, windowMs: DAY }
  ]),
  managerAiLimit: limits("manager-ai-chat", [
    { dimension: "user", max: 20, windowMs: MINUTE },
    { dimension: "user", max: 120, windowMs: DAY },
    { dimension: "ip", max: 50, windowMs: MINUTE },
    { dimension: "ip", max: 300, windowMs: DAY }
  ]),
  salesSummaryAiLimit: limits("sales-summary-ai-chat", [
    { dimension: "user", max: 20, windowMs: MINUTE },
    { dimension: "user", max: 120, windowMs: DAY },
    { dimension: "ip", max: 50, windowMs: MINUTE },
    { dimension: "ip", max: 300, windowMs: DAY }
  ]),
  barcodeLookupLimit: limits("open-food-facts-lookup", [
    { dimension: "user", max: 30, windowMs: MINUTE },
    { dimension: "ip", max: 60, windowMs: MINUTE }
  ]),
  barcodeLookupConcurrency: concurrency("open-food-facts-lookup", [
    { dimension: "user", max: 5, leaseMs: 30000 },
    { dimension: "ip", max: 20, leaseMs: 30000 }
  ]),
  transferUploadConcurrency: concurrency("transfer-receive-upload", [
    { dimension: "global", max: 2, leaseMs: 10 * MINUTE },
    { dimension: "user", max: 1, leaseMs: 10 * MINUTE },
    { dimension: "ip", max: 2, leaseMs: 10 * MINUTE }
  ]),
  ownerUsageLimit: limits("owner-ai-usage-summary", [
    { dimension: "user", max: 30, windowMs: MINUTE },
    { dimension: "ip", max: 60, windowMs: MINUTE }
  ]),
  ownerAiConcurrency: concurrency("owner-ai-chat", [
    { dimension: "user", max: 2, leaseMs: 90000 },
    { dimension: "ip", max: 10, leaseMs: 90000 }
  ]),
  managerAiConcurrency: concurrency("manager-ai-chat", [
    { dimension: "user", max: 2, leaseMs: 90000 },
    { dimension: "ip", max: 10, leaseMs: 90000 }
  ]),
  salesSummaryAiConcurrency: concurrency("sales-summary-ai-chat", [
    { dimension: "user", max: 2, leaseMs: 90000 },
    { dimension: "ip", max: 10, leaseMs: 90000 }
  ]),
  staffLoginLimit: limits("staff-login", [
    { dimension: "ip", max: 30, windowMs: 15 * MINUTE }
  ]),
  staffLoginAccountLimit: limits("staff-login", [
    { dimension: "accountIp", max: 10, windowMs: 15 * MINUTE }
  ]),
  customerLoginLimit: limits("customer-login", [
    { dimension: "ip", max: 30, windowMs: 15 * MINUTE }
  ]),
  customerLoginAccountLimit: limits("customer-login", [
    { dimension: "accountIp", max: 10, windowMs: 15 * MINUTE }
  ]),
  otpRequestLimit: limits("registration-otp", [
    { dimension: "ip", max: 10, windowMs: 15 * MINUTE },
    { dimension: "accountIp", max: 3, windowMs: 15 * MINUTE }
  ]),
  registrationLookupLimit: limits("customer-registration-lookup", [
    { dimension: "ip", max: 20, windowMs: 15 * MINUTE }
  ]),
  otpVerifyLimit: limits("otp-verification", [
    { dimension: "ip", max: 30, windowMs: 15 * MINUTE },
    { dimension: "accountIp", max: 5, windowMs: 15 * MINUTE }
  ]),
  passwordRecoveryLimit: limits("password-recovery", [
    { dimension: "ip", max: 10, windowMs: HOUR },
    { dimension: "accountIp", max: 3, windowMs: HOUR }
  ]),
  googleAuthLimit: limits("google-customer-auth", [
    { dimension: "ip", max: 20, windowMs: MINUTE }
  ]),
  employeeEmailLimit: limits("employee-email", [
    { dimension: "user", max: 10, windowMs: HOUR },
    { dimension: "ip", max: 30, windowMs: HOUR }
  ]),
  accountSecurityEmailLimit: limits("account-security-email", [
    { dimension: "user", max: 5, windowMs: HOUR },
    { dimension: "ip", max: 20, windowMs: HOUR }
  ]),
  reportEmailLimit: limits("business-report-email", [
    { dimension: "user", max: 10, windowMs: HOUR },
    { dimension: "ip", max: 30, windowMs: HOUR }
  ]),
  notificationEmailLimit: limits("notification-email", [
    { dimension: "user", max: 20, windowMs: HOUR },
    { dimension: "ip", max: 60, windowMs: HOUR }
  ]),
  purchaseOrderEmailLimit: limits("purchase-order-email", [
    { dimension: "user", max: 20, windowMs: HOUR },
    { dimension: "ip", max: 60, windowMs: HOUR }
  ]),
  usage: createUsageTrackingMiddleware
};
