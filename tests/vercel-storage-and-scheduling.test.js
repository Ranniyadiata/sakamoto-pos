const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const storage = require("../backend/services/objectStorageService");
const { runScheduledTask } = require("../backend/services/scheduledTaskService");
const { __test: uploadMigration } = require("../scripts/migrate-local-uploads-to-blob");

const root = path.join(__dirname, "..");

test("private Blob references accept safe scoped pathnames and reject traversal", function () {
  const reference = storage.blobReference("transfer-evidence/12/8/a1b2.jpg");
  assert.equal(reference, "vercel-blob:transfer-evidence/12/8/a1b2.jpg");
  assert.equal(storage.pathnameFromReference(reference), "transfer-evidence/12/8/a1b2.jpg");
  assert.equal(storage.pathnameFromReference("vercel-blob:../secrets.txt"), "");
  assert.throws(() => storage.normalizeBlobPath("transfer-evidence/../private/file.png"));
});

test("Vercel Blob auth supports OIDC without sending an empty static token", function () {
  const env = fs.readFileSync(path.join(root, "backend", "config", "env.js"), "utf8");
  const service = fs.readFileSync(path.join(root, "backend", "services", "objectStorageService.js"), "utf8");
  assert.match(env, /!blobReadWriteToken && !vercelOidcToken && process\.env\.VERCEL !== "1"/);
  assert.match(service, /function blobAuthOptions\(\)[\s\S]*?return token \? \{ token \} : \{\}/);
  assert.match(service, /\.\.\.blobAuthOptions\(\)/);
  assert.doesNotMatch(service, /token: env\.objectStorage\.readWriteToken/);
});

test("Vercel runtime permits private Blob OIDC without a static token", function () {
  const result = spawnSync(process.execPath, ["-e", "require('./backend/config/env')"], {
    cwd: root,
    encoding: "utf8",
    env: {
      NODE_ENV: "production",
      VERCEL: "1",
      OBJECT_STORAGE_PROVIDER: "vercel-blob",
      CRON_SECRET: "c".repeat(32),
      OFFLINE_APPROVAL_SIGNING_SECRET: "s".repeat(32),
      DB_HOST: "database.example.test",
      DB_USER: "app-user",
      DB_PASSWORD: "test-only-password",
      DB_NAME: "sakamoto",
      DB_SSL: "1"
    }
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test("Vercel uploads bypass base64 request bodies and private reads keep authorization checks", function () {
  const api = fs.readFileSync(path.join(root, "assets", "js", "api.js"), "utf8");
  const blobClient = fs.readFileSync(path.join(root, "assets", "js", "vercel-blob-client-entry.js"), "utf8");
  const transfer = fs.readFileSync(path.join(root, "assets", "js", "transfer-receiving-page.js"), "utf8");
  const uploadRoute = fs.readFileSync(path.join(root, "backend", "api", "shared", "blobUploadApi.js"), "utf8");
  const blobClientEntry = fs.readFileSync(path.join(root, "assets", "js", "vercel-blob-client-entry.js"), "utf8");
  const evidence = fs.readFileSync(path.join(root, "backend", "services", "transferOrderService.js"), "utf8");
  const reward = fs.readFileSync(path.join(root, "backend", "services", "redeemItemService.js"), "utf8");
  assert.match(api, /SakamotoPrivateBlobUpload\([\s\S]*?"\/api\/shared\/uploads\/client"/);
  assert.match(api, /clientPayload,\s*authHeaders\(\)\s*\)/);
  assert.match(api, /vercel-blob-client\.js\?v=oidc-presigned-20261205-1/);
  assert.match(blobClient, /clientPayload,\s*headers\)[\s\S]*?headers:\s*headers\s*\|\|\s*\{\}/);
  assert.match(api, /directUploads !== true[\s\S]*?return ""/);
  assert.doesNotMatch(transfer, /function fileToDataUrl/);
  assert.match(uploadRoute, /requireAuth/);
  assert.match(uploadRoute, /handleUploadPresigned/);
  assert.match(uploadRoute, /issueSignedToken\([\s\S]*?operations:\s*\["put"\]/);
  assert.match(uploadRoute, /webhookPublicKey:\s*env\.objectStorage\.webhookPublicKey/);
  assert.match(uploadRoute, /\[blob-upload\] request failed/);
  assert.match(uploadRoute, /maximumSizeInBytes: MAX_IMAGE_BYTES/);
  assert.match(uploadRoute, /getTransferOrder\(transferId, user\)/);
  assert.match(evidence, /!canAccessTransfer\(rows\[0\], user\)/);
  assert.match(evidence, /validatePrivateImage\(context\.blobPathname, prefix/);
  assert.match(reward, /getRedeemItemImageStorage/);
  assert.match(reward, /image_url = \?/);
  assert.match(blobClientEntry, /uploadPresigned\(/);
});

test("legacy upload checks are read-only and require Blob credentials only when applying", function () {
  const migration = fs.readFileSync(path.join(root, "scripts", "migrate-local-uploads-to-blob.js"), "utf8");
  assert.match(migration, /if \(applyChanges && !storage\.isVercelBlobEnabled\(\)\)/);
  assert.match(migration, /Read-only check; no Blob access or database writes performed/);
  assert.match(migration, /if \(!applyChanges\) return/);
  assert.match(migration, /await connection\.beginTransaction\(\)/);
  assert.match(migration, /await connection\.rollback\(\)/);
  assert.doesNotMatch(migration, /unlink\(|rm\(|deletePrivateObject\(/);
});

test("legacy media migration uploads missing Blobs but skips only verified existing objects", async function () {
  const entry = { pathname: "transfer-evidence/legacy/a1b2.jpg", buffer: Buffer.from("image"), contentType: "image/jpeg" };
  let uploads = 0;
  await uploadMigration.ensureBlobExists(entry, {
    get: async function () { return null; },
    putPrivateBuffer: async function () { uploads += 1; }
  });
  assert.equal(uploads, 1);

  let cancelled = 0;
  await uploadMigration.ensureBlobExists(entry, {
    get: async function () { return { statusCode: 200, stream: { cancel: async function () { cancelled += 1; } } }; },
    putPrivateBuffer: async function () { uploads += 1; }
  });
  assert.equal(cancelled, 1);
  assert.equal(uploads, 1);

  await assert.rejects(uploadMigration.ensureBlobExists(entry, {
    get: async function () { throw new Error("Blob API unavailable"); },
    putPrivateBuffer: async function () { uploads += 1; }
  }), /Blob API unavailable/);
  assert.equal(uploads, 1);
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

test("Vercel leaves recurring jobs to the external scheduler and local startup remains guarded", function () {
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
  const app = fs.readFileSync(path.join(root, "backend", "app.js"), "utf8");
  const includeFiles = config.functions["server.js"].includeFiles;
  assert.equal(config.builds, undefined);
  assert.equal(config.crons, undefined);
  assert.match(includeFiles, /@sparticuz\/chromium\/bin/);
  assert.match(includeFiles, /views/);
  assert.doesNotMatch(includeFiles, /assets\/uploads/);
  assert.match(server, /if \(require\.main === module\)/);
  assert.doesNotMatch(app, /app\.listen\(/);
  assert.doesNotMatch(app, /startNotificationEmailDeliveryWorker\(\)/);
});
