const pool = require("../config/database");
const { expireAllCustomerPoints, expirePendingRewardClaims } = require("./customerLoyaltyService");
const { processDueNotificationEmailDeliveries } = require("./notificationEmailDeliveryService");
const { cleanupExpiredRecords } = require("./apiUsageProtectionService");
const persistentSessionStore = require("./persistentSessionStore");

const TASKS = {
  rewardExpiration: () => expirePendingRewardClaims(),
  loyaltyPointExpiration: () => expireAllCustomerPoints(),
  emailDelivery: () => processDueNotificationEmailDeliveries(),
  sessionCleanup: () => persistentSessionStore.deleteExpiredSessions(),
  apiUsageCleanup: () => cleanupExpiredRecords()
};
const inProcessRuns = new Map();

function runScheduledTask(name, database, taskOverrides) {
  const taskName = String(name || "");
  if (!Object.prototype.hasOwnProperty.call(TASKS, taskName)) throw new Error("Unknown scheduled task.");
  if (inProcessRuns.has(taskName)) return inProcessRuns.get(taskName);
  const promise = executeScheduledTask(taskName, database || pool, taskOverrides || {}).finally(function () {
    inProcessRuns.delete(taskName);
  });
  inProcessRuns.set(taskName, promise);
  return promise;
}

async function executeScheduledTask(taskName, database, taskOverrides) {
  const connection = await database.getConnection();
  let lockAcquired = false;
  const lockName = "sakamoto-pos:" + taskName + ":v1";
  try {
    const [lockRows] = await connection.query("SELECT GET_LOCK(?, 0) AS lock_acquired", [lockName]);
    if (Number(lockRows && lockRows[0] && lockRows[0].lock_acquired) !== 1) {
      return { skipped: true, task: taskName, reason: "another instance is processing this task" };
    }
    lockAcquired = true;
    const run = taskOverrides[taskName] || TASKS[taskName];
    try {
      return { skipped: false, task: taskName, result: await run() };
    } catch (error) {
      console.error("[scheduled-task] task_failed", { task: taskName, message: error && error.message || "unknown" });
      throw error;
    }
  } finally {
    if (lockAcquired) {
      await connection.query("SELECT RELEASE_LOCK(?)", [lockName]).catch(function (error) {
        console.error("[scheduled-task] lock_release_failed", { task: taskName, message: error && error.message || "unknown" });
      });
    }
    connection.release();
  }
}

module.exports = { runScheduledTask };
