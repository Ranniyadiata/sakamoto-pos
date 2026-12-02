const { startWorkers, stopWorkers } = require("../backend/workers");

startWorkers();
console.log("Sakamoto POS background workers started.");

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`Received ${signal}; stopping background workers.`);
  try {
    await stopWorkers();
    await require("../backend/config/database").end();
  } catch (error) {
    console.error("[worker-shutdown] Resource cleanup failed:", error);
    process.exitCode = 1;
  }
}
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
