const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const pool = require("../backend/config/database");
const env = require("../backend/config/env");
const storage = require("../backend/services/objectStorageService");
const { get } = require("@vercel/blob");

const applyChanges = process.argv.includes("--apply");
const rewardRoot = path.resolve(__dirname, "..", "assets", "uploads", "rewards");
const evidenceRoot = path.resolve(__dirname, "..", "assets", "uploads", "transfer-evidence");

async function main() {
  if (applyChanges && !storage.isVercelBlobEnabled()) {
    throw new Error("Set OBJECT_STORAGE_PROVIDER=vercel-blob and connect Blob credentials before applying the migration.");
  }
  const records = await collectReferences();
  const prepared = new Map();
  let missing = 0;
  let invalid = 0;
  for (const record of records) {
    try {
      const filePath = legacyFilePath(record.oldPath);
      const buffer = await fs.readFile(filePath);
      if (!buffer.length || buffer.length > 5 * 1024 * 1024) throw new Error("Legacy upload exceeds the 5 MB limit.");
      const contentType = imageContentType(filePath, buffer);
      const hash = crypto.createHash("sha256").update(buffer).digest("hex");
      const extension = path.extname(filePath).toLowerCase();
      const group = record.kind === "reward" ? "reward-images/legacy/" : "transfer-evidence/legacy/";
      prepared.set(record.oldPath, {
        kind: record.kind,
        oldPath: record.oldPath,
        pathname: group + hash + extension,
        contentType,
        buffer
      });
    } catch (error) {
      if (error && error.code === "ENOENT") missing += 1;
      else invalid += 1;
    }
  }
  console.log(JSON.stringify({
    mode: applyChanges ? "apply" : "dry-run",
    referencedFiles: records.length,
    validFiles: prepared.size,
    missingFiles: missing,
    invalidFiles: invalid,
    databaseRowsWillBeUpdated: applyChanges ? "only after all referenced files validate and upload" : false,
    note: applyChanges ? undefined : "Read-only check; no Blob access or database writes performed."
  }));
  if (!applyChanges) return;
  if (missing || invalid || prepared.size !== records.length) {
    throw new Error("Migration stopped without changing database rows because a referenced upload is missing or invalid.");
  }

  for (const entry of prepared.values()) await ensureBlobExists(entry);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const entry of prepared.values()) {
      if (entry.kind === "reward") {
        const imageUrl = "/api/shared/private-files/reward-image?pathname=" + encodeURIComponent(entry.pathname);
        await connection.execute("UPDATE redeem_items SET image_url = ? WHERE image_url = ?", [imageUrl, entry.oldPath]);
      } else {
        const reference = storage.blobReference(entry.pathname);
        await connection.execute("UPDATE transfer_receiving_inspection_items SET evidence_path = ? WHERE evidence_path = ?", [reference, entry.oldPath]);
        await connection.execute("UPDATE transfer_receiving_inspection_evidence SET evidence_path = ? WHERE evidence_path = ?", [reference, entry.oldPath]);
      }
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  console.log("Migration complete. Existing database rows were updated in place; no rows or local files were deleted.");
}

async function collectReferences() {
  const [rewards] = await pool.execute("SELECT DISTINCT image_url AS old_path FROM redeem_items WHERE image_url LIKE '/assets/uploads/rewards/%'");
  const [items] = await pool.execute("SELECT DISTINCT evidence_path AS old_path FROM transfer_receiving_inspection_items WHERE evidence_path LIKE '/assets/uploads/transfer-evidence/%'");
  const [evidence] = await pool.execute("SELECT DISTINCT evidence_path AS old_path FROM transfer_receiving_inspection_evidence WHERE evidence_path LIKE '/assets/uploads/transfer-evidence/%'");
  const map = new Map();
  rewards.forEach((row) => map.set(String(row.old_path), { kind: "reward", oldPath: String(row.old_path) }));
  items.concat(evidence).forEach((row) => map.set(String(row.old_path), { kind: "evidence", oldPath: String(row.old_path) }));
  return Array.from(map.values());
}

function legacyFilePath(value) {
  const match = String(value || "").match(/^\/assets\/uploads\/(rewards|transfer-evidence)\/([a-z0-9][a-z0-9._-]{0,254}\.(?:jpg|jpeg|png|webp))$/i);
  if (!match) throw new Error("Unsupported legacy upload path.");
  const root = match[1] === "rewards" ? rewardRoot : evidenceRoot;
  const resolved = path.resolve(root, match[2]);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Legacy upload path is outside its storage directory.");
  return resolved;
}

function imageContentType(filePath, buffer) {
  const ext = path.extname(filePath).toLowerCase();
  const type = ({ ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" })[ext];
  const valid = type === "image/jpeg"
    ? buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    : type === "image/png"
      ? buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : type === "image/webp" && buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  if (!valid) throw new Error("Unsupported or invalid image file.");
  return type;
}

async function ensureBlobExists(entry, dependencies = {}) {
  const getBlob = dependencies.get || get;
  const putBuffer = dependencies.putPrivateBuffer || storage.putPrivateBuffer;
  try {
    const existing = await getBlob(entry.pathname, {
      access: "private",
      ...(env.objectStorage.readWriteToken ? { token: env.objectStorage.readWriteToken } : {})
    });
    if (existing) {
      if (existing.statusCode !== 200 || !existing.stream) {
        throw new Error("Existing Blob could not be verified.");
      }
      await existing.stream.cancel().catch(() => {});
      return;
    }
  } catch (error) {
    if (!/not found|404/i.test(String(error && (error.code || error.message) || ""))) throw error;
  }
  await putBuffer(entry.pathname, entry.buffer, entry.contentType);
}

if (require.main === module) {
  main().catch(function (error) {
    console.error("Upload migration failed:", error && error.message || "unknown error");
    process.exitCode = 1;
  }).finally(async function () { await pool.end(); });
}

module.exports.__test = { ensureBlobExists };
