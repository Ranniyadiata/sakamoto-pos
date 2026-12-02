const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const storage = require("../backend/services/objectStorageService");
const { runScheduledTask } = require("../backend/services/scheduledTaskService");

const root = path.join(__dirname, "..");

test("private Blob references accept safe scoped pathnames and reject traversal", function () {
  const reference = storage.blobReference("transfer-evidence/12/8/a1b2.jpg");
  assert.equal(reference, "vercel-blob:transfer-evidence/12/8/a1b2.jpg");
  assert.equal(storage.pathnameFromReference(reference), "transfer-evidence/12/8/a1b2.jpg");
  assert.equal(storage.pathnameFromReference("vercel-blob:../secrets.txt"), "");
  assert.throws(() => storage.normalizeBlobPath("transfer-evidence/../private/file.png"));
});

test("Vercel uploads bypass base64 request bodies and private reads keep authorization checks", function () {
  const api = fs.readFileSync(path.join(root, "assets", "js", "api.js"), "utf8");
  const transfer = fs.readFileSync(path.join(root, "assets", "js", "transfer-receiving-page.js"), "utf8");
  const uploadRoute = fs.readFileSync(path.join(root, "backend", "api", "shared", "blobUploadApi.js"), "utf8");
  const evidence = fs.readFileSync(path.join(root, "backend", "services", "transferOrderService.js"), "utf8");
  const reward = fs.readFileSync(path.join(root, "backend", "services", "redeemItemService.js"), "utf8");
  assert.match(api, /SakamotoPrivateBlobUpload\([\s\S]*?"\/api\/shared\/uploads\/client"/);
  assert.match(api, /directUploads !== true[\s\S]*?return ""/);
  assert.doesNotMatch(transfer, /function fileToDataUrl/);
  assert.match(uploadRoute, /requireAuth/);
  assert.match(uploadRoute, /onBeforeGenerateToken/);
  assert.match(uploadRoute, /maximumSizeInBytes: MAX_IMAGE_BYTES/);
  assert.match(uploadRoute, /getTransferOrder\(transferId, user\)/);
  assert.match(evidence, /!canAccessTransfer\(rows\[0\], user\)/);
  assert.match(evidence, /validatePrivateImage\(context\.blobPathname, prefix/);
  assert.match(reward, /getRedeemItemImageStorage/);
  assert.match(reward, /image_url = \?/);
});

test("scheduled invocations share a database advisory lock and deduplicate per warm instance", async function () {
  const calls = { task: 0, lock: 0, release: 0, connectionRelease: 0 };
  const connection = {
    async query(sql) {
      if (sql.includes("GET_LOCK")) { calls.lock += 1; return [[{ lock_acquired: 1 }]]; }
      calls.release += 1;
      return [[{ released: 1 }]];
    },
    release() { calls.connectionRelease += 1; }
  };
  const database = { async getConnection() { return connection; } };
  const run = async function () {
    calls.task += 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    return { completed: true };
  };
  const first = runScheduledTask("emailDelivery", database, { emailDelivery: run });
  const duplicate = runScheduledTask("emailDelivery", database, { emailDelivery: run });
  assert.equal(first, duplicate);
  const result = await first;
  assert.equal(result.skipped, false);
  assert.equal(calls.task, 1);
  assert.equal(calls.lock, 1);
  assert.equal(calls.release, 1);
  assert.equal(calls.connectionRelease, 1);
});

test("Vercel configuration schedules worker jobs and local startup remains guarded", function () {
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
  const app = fs.readFileSync(path.join(root, "backend", "app.js"), "utf8");
  assert.equal(config.crons.length, 4);
  assert.match(config.crons.find((entry) => entry.path.endsWith("sessionCleanup")).schedule, /\*\/5/);
  assert.match(server, /if \(require\.main === module\)/);
  assert.doesNotMatch(app, /app\.listen\(/);
  assert.doesNotMatch(app, /startNotificationEmailDeliveryWorker\(\)/);
});
