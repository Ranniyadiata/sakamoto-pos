const { expireAllCustomerPoints, expirePendingRewardClaims } = require("./services/customerLoyaltyService");
const { startSessionCleanupWorker } = require("./middleware/authMiddleware");
const {
  startNotificationEmailDeliveryWorker,
  stopNotificationEmailDeliveryWorker
} = require("./services/notificationEmailDeliveryService");
const { startApiUsageCleanupWorker } = require("./services/apiUsageProtectionService");

let rewardTimer = null;
let rewardInterval = null;
let loyaltyExpirationTimer = null;
let loyaltyExpirationInterval = null;
let rewardSweep = Promise.resolve();
let loyaltyExpirationSweep = Promise.resolve();
let stopApiCleanup = async function () {};
let started = false;

function startWorkers() {
  if (started) return stopWorkers;
  started = true;
  let running = false;
  const sweep = function () {
    if (running) return rewardSweep;
    running = true;
    rewardSweep = Promise.resolve().then(expirePendingRewardClaims).catch(function (error) {
      console.error("[reward-qr-expiration-sweep]", error && error.message || error);
    }).finally(function () { running = false; });
    return rewardSweep;
  };
  rewardTimer = setTimeout(sweep, 5000);
  rewardInterval = setInterval(sweep, 30000);
  if (rewardInterval.unref) rewardInterval.unref();
  let expirationRunning = false;
  const expireLoyaltyPoints = function () {
    if (expirationRunning) return loyaltyExpirationSweep;
    expirationRunning = true;
    loyaltyExpirationSweep = Promise.resolve().then(expireAllCustomerPoints)
      .catch(function (error) {
        console.error("[loyalty-point-expiration-sweep]", error && error.message || error);
      }).finally(function () { expirationRunning = false; });
    return loyaltyExpirationSweep;
  };
  loyaltyExpirationTimer = setTimeout(expireLoyaltyPoints, 5000);
  loyaltyExpirationInterval = setInterval(expireLoyaltyPoints, 60 * 60 * 1000);
  if (loyaltyExpirationInterval.unref) loyaltyExpirationInterval.unref();
  startSessionCleanupWorker();
  startNotificationEmailDeliveryWorker();
  stopApiCleanup = startApiUsageCleanupWorker();
  return stopWorkers;
}

async function stopWorkers() {
  if (!started) return;
  started = false;
  if (rewardTimer) clearTimeout(rewardTimer);
  if (rewardInterval) clearInterval(rewardInterval);
  if (loyaltyExpirationTimer) clearTimeout(loyaltyExpirationTimer);
  if (loyaltyExpirationInterval) clearInterval(loyaltyExpirationInterval);
  rewardTimer = null;
  rewardInterval = null;
  loyaltyExpirationTimer = null;
  loyaltyExpirationInterval = null;
  require("./middleware/authMiddleware").stopSessionCleanupWorker();
  await Promise.all([rewardSweep, loyaltyExpirationSweep, stopApiCleanup(), stopNotificationEmailDeliveryWorker()]);
}

module.exports = { startWorkers, stopWorkers };
