const fs = require("fs/promises");
const path = require("path");
const { Readable } = require("stream");
const { del, get, put } = require("@vercel/blob");
const env = require("../config/env");

const BLOB_REFERENCE_PREFIX = "vercel-blob:";
const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function blobAuthOptions() {
  const token = env.objectStorage.readWriteToken;
  return token ? { token } : {};
}

function isVercelBlobEnabled() {
  return env.objectStorage.provider === "vercel-blob";
}

function blobReference(pathname) {
  return BLOB_REFERENCE_PREFIX + normalizeBlobPath(pathname);
}

function pathnameFromReference(reference) {
  const value = String(reference || "");
  if (!value.startsWith(BLOB_REFERENCE_PREFIX)) return "";
  try { return normalizeBlobPath(value.slice(BLOB_REFERENCE_PREFIX.length)); }
  catch (_error) { return ""; }
}

function normalizeBlobPath(value) {
  const pathname = String(value || "").trim().replace(/^\/+/, "");
  if (!pathname || pathname.length > 450 || pathname.includes("\\") ||
      pathname.split("/").some((part) => !part || part === "." || part === "..") ||
      !/^[a-z0-9][a-z0-9._/-]*$/i.test(pathname)) {
    throw new Error("Invalid private storage object path.");
  }
  return pathname;
}

async function putPrivateBuffer(pathname, buffer, contentType) {
  const key = normalizeBlobPath(pathname);
  if (!isVercelBlobEnabled()) {
    const root = path.resolve(__dirname, "..", "..", "assets", "uploads");
    const filePath = path.resolve(root, key);
    if (!filePath.startsWith(root + path.sep)) throw new Error("Invalid local upload path.");
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, buffer, { flag: "wx" });
    return { pathname: key, contentType, size: buffer.length };
  }
  const result = await put(key, buffer, {
    access: "private",
    addRandomSuffix: false,
    contentType,
    ...blobAuthOptions()
  });
  return { pathname: result.pathname, contentType, size: buffer.length };
}

async function getPrivateObject(pathname) {
  const key = normalizeBlobPath(pathname);
  if (!isVercelBlobEnabled()) {
    const root = path.resolve(__dirname, "..", "..", "assets", "uploads");
    const filePath = path.resolve(root, key);
    if (!filePath.startsWith(root + path.sep)) throw new Error("Invalid local upload path.");
    return { localPath: filePath };
  }
  return get(key, { access: "private", ...blobAuthOptions() });
}

async function deletePrivateObject(pathname) {
  const key = normalizeBlobPath(pathname);
  if (!isVercelBlobEnabled()) {
    const root = path.resolve(__dirname, "..", "..", "assets", "uploads");
    const filePath = path.resolve(root, key);
    if (!filePath.startsWith(root + path.sep)) return;
    await fs.unlink(filePath).catch(() => {});
    return;
  }
  await del(key, blobAuthOptions());
}

async function validatePrivateImage(pathname, expectedPrefix, maximumBytes) {
  const key = normalizeBlobPath(pathname);
  if (!key.startsWith(expectedPrefix)) throw new Error("Upload path is outside its authorized storage scope.");
  const response = await getPrivateObject(key);
  if (!response || response.statusCode !== 200 || !response.stream) throw new Error("Uploaded image was not found.");
  const contentType = String(response.blob && response.blob.contentType || response.headers.get("content-type") || "")
    .split(";")[0].trim().toLowerCase();
  const size = Number(response.blob && response.blob.size || response.headers.get("content-length") || 0);
  if (!IMAGE_MIME_TYPES.has(contentType) || !Number.isFinite(size) || size < 1 || size > maximumBytes) {
    await cancelStream(response.stream);
    throw new Error("Uploaded image type or size is invalid.");
  }
  const buffer = await readWebStream(response.stream, maximumBytes);
  if (!matchesImageSignature(contentType, buffer)) throw new Error("Uploaded image content is invalid.");
  return { pathname: key, contentType, size: buffer.length };
}

async function readPrivateImage(pathname) {
  const response = await getPrivateObject(pathname);
  if (!response || response.statusCode !== 200 || !response.stream) return null;
  const contentType = String(response.blob && response.blob.contentType || response.headers.get("content-type") || "application/octet-stream");
  const size = Number(response.blob && response.blob.size || response.headers.get("content-length") || 0);
  return { stream: response.stream, contentType, size };
}

async function readWebStream(webStream, maximumBytes) {
  const chunks = [];
  let size = 0;
  const reader = webStream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBytes) {
        await reader.cancel();
        throw new Error("Uploaded image exceeds the configured maximum size.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

async function cancelStream(stream) {
  try { await stream.cancel(); } catch (_error) {}
}

function matchesImageSignature(mimeType, buffer) {
  if (mimeType === "image/jpeg") return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === "image/png") return buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/webp") return buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  return false;
}

function toNodeReadable(stream) {
  return Readable.fromWeb(stream);
}

module.exports = {
  BLOB_REFERENCE_PREFIX,
  blobReference,
  deletePrivateObject,
  getPrivateObject,
  isVercelBlobEnabled,
  normalizeBlobPath,
  pathnameFromReference,
  putPrivateBuffer,
  readPrivateImage,
  toNodeReadable,
  validatePrivateImage
};
