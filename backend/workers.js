const { expirePendingRewardClaims } = require("./services/customerLoyaltyService");
const { startSessionCleanupWorker } = require("./middleware/authMiddleware");
const {
  startNotificationEmailDeliveryWorker,
  stopNotificationEmailDeliveryWorker
} = require("./services/notificationEmailDeliveryService");
const { startApiUsageCleanupWorker } = require("./services/apiUsageProtectionService");

let rewardTimer = null;
let rewardInterval = null;
let rewardSweep = Promise.resolve();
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
  rewardTimer = null;
  rewardInterval = null;
  require("./middleware/authMiddleware").stopSessionCleanupWorker();
  await Promise.all([rewardSweep, stopApiCleanup(), stopNotificationEmailDeliveryWorker()]);
}

module.exports = { startWorkers, stopWorkers };
