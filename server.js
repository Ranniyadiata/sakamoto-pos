// Vercel's Express detector needs the framework import in this root entrypoint.
const express = require("express");
const app = require("./backend/app");

module.exports = app;

if (require.main === module) {
  const env = require("./backend/config/env");
  const pool = require("./backend/config/database");
  const { startWorkers, stopWorkers } = require("./backend/workers");
  const host = process.env.HOST || "0.0.0.0";
  const disableStagingBackgroundWorkers = process.env.NODE_ENV === "staging" &&
    process.env.PERF_STAGING_DISABLE_BACKGROUND_WORKERS === "1" &&
    env.database.database === "sakamoto_staging" && host === "127.0.0.1";
  const server = app.listen(env.port, host, function () {
    console.log(`Sakamoto POS server running on ${host}:${env.port}`);
    if (disableStagingBackgroundWorkers) console.log("[staging] Background workers are disabled.");
    else startWorkers();
  });
  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down.`);
    server.close(async function (error) {
      if (error) process.exitCode = 1;
      try {
        if (!disableStagingBackgroundWorkers) await stopWorkers();
        await pool.end();
      } catch (cleanupError) {
        console.error("[shutdown] Resource cleanup failed:", cleanupError);
        process.exitCode = 1;
      }
    });
  }
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}
