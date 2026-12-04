const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const pool = require("../config/database");
const { ensureRedeemItemsTable } = require("./databaseSchemaService");
const { intNumber, nullablePositiveInteger, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const objectStorage = require("./objectStorageService");

const MAX_REWARD_IMAGE_BYTES = 5 * 1024 * 1024;
const REWARD_IMAGE_TYPES = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};

function mapRedeemItemRow(row) {
  return {
    id: Number(row.id),
    name: row.item_name,
    itemName: row.item_name,
    productId: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
    product_id: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
    linkedProductId: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
    linked_product_id: row.product_id === null || row.product_id === undefined ? null : Number(row.product_id),
    linkedProductName: row.product_name || "",
    linked_product_name: row.product_name || "",
    productName: row.product_name || "",
    product_name: row.product_name || "",
    itemCode: row.item_code || "",
    barcode: row.barcode || "",
    imageUrl: row.image_url || "",
    image_url: row.image_url || "",
    requiredPoints: Number(row.required_points || 0),
    stockLimit: Number(row.stock_limit || 0),
    storeId: row.store_id === null ? null : Number(row.store_id),
    storeIds: row.store_id === null ? [] : [Number(row.store_id)],
    storeName: row.store_name || "All Branches",
    availableAllStores: row.store_id === null,
    isAvailable: Boolean(row.is_available),
    isActive: Boolean(row.is_active),
    status: Boolean(row.is_active) ? "Active" : "Inactive",
    availability: Boolean(row.is_available) ? "Available" : "Unavailable",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function normalizeRedeemItem(body, options) {
  const linkedProduct = await resolveRewardLinkedProduct(body, options);
  return {
    name: nullableText(body.name || body.itemName || body.item_name),
    productId: linkedProduct.id,
    itemCode: linkedProduct.itemCode,
    barcode: linkedProduct.barcode,
    imageUrl: nullableText(body.imageUrl || body.image_url || body.image),
    requiredPoints: intNumber(body.requiredPoints ?? body.required_points),
    stockLimit: 0,
    storeId: null,
    isAvailable: isFalsyToggle(body.isAvailable ?? body.is_available ?? body.available) ? 0 : 1
  };
}

async function resolveRewardLinkedProduct(body, options) {
  const settings = options || {};
  const productId = nullablePositiveInteger(body.productId || body.product_id || body.linkedProductId || body.linked_product_id);
  const barcode = nullableText(body.barcode || body.productBarcode || body.product_barcode);
  const itemCode = nullableText(body.itemCode || body.item_code || body.productCode || body.product_code);
  const criteria = { productId, barcode, itemCode };
  const existingProductId = nullablePositiveInteger(settings.existingItem && settings.existingItem.product_id);
  if (settings.validateInventory === false && settings.existingItem && (!productId || productId === existingProductId)) {
    return {
      id: existingProductId,
      itemCode: nullableText(settings.existingItem.item_code),
      barcode: nullableText(settings.existingItem.barcode)
    };
  }
  const product = settings.validateInventory === false
    ? await findRewardProduct(criteria)
    : await findEligibleRewardProduct(criteria);
  if (!product && settings.validateInventory !== false) {
    throw httpError(400, "Selected inventory product must be available and in stock in every active branch.");
  }

  if (!product && settings.existingItem) {
    return {
      id: existingProductId,
      itemCode: nullableText(settings.existingItem.item_code),
      barcode: nullableText(settings.existingItem.barcode)
    };
  }
  if (!product) throw httpError(400, "Selected inventory product was not found.");

  const productBarcode = nullableText(product.barcode);
  const productCode = nullableText(product.product_code);
  const linkValue = productBarcode || productCode;
  if (!linkValue) throw httpError(400, "Selected product must have a barcode or product code.");

  return {
    id: Number(product.id),
    itemCode: productCode || linkValue,
    barcode: productBarcode || linkValue
  };
}

async function findRewardProduct(criteria) {
  const filters = [];
  const params = [];
  const productId = nullablePositiveInteger(criteria && criteria.productId);
  const barcode = nullableText(criteria && criteria.barcode);
  const itemCode = nullableText(criteria && criteria.itemCode);
  if (productId) {
    filters.push("products.id = ?");
    params.push(productId);
  } else if (barcode || itemCode) {
    filters.push("(products.barcode = ? OR products.product_code = ? OR products.barcode = ? OR products.product_code = ?)");
    params.push(barcode, itemCode, itemCode, barcode);
  } else {
    return null;
  }
  const [rows] = await pool.execute(
    `SELECT products.id, products.name, products.barcode, products.product_code
     FROM products
     WHERE ${filters.join(" AND ")}
     LIMIT 1`,
    params
  );
  return rows[0] || null;
}

async function listEligibleRedeemProducts(query) {
  await ensureRedeemItemsTable();
  const pagination = normalizeProductPagination(query || {});
  const search = nullableText(query.search || query.q || query.query);
  const excludeRedeemItemId = nullablePositiveInteger(query.excludeRedeemItemId || query.exclude_redeem_item_id) || 0;
  const filters = [];
  const params = [];
  if (search) {
    const term = "%" + search + "%";
    filters.push("(products.name LIKE ? OR products.barcode LIKE ? OR products.product_code LIKE ?)");
    params.push(term, term, term);
  }
  const where = eligibleProductWhere(filters);
  const activeBranchCount = await activeStoreCount();
  if (!activeBranchCount) {
    return emptyEligibleProductResult(pagination);
  }

  const countParams = [excludeRedeemItemId].concat(params, [activeBranchCount]);
  const [[countRow]] = await pool.execute(
    `SELECT COUNT(*) AS total
     FROM (
       SELECT products.id
       FROM products
       LEFT JOIN redeem_items linked_reward
         ON linked_reward.product_id = products.id
        AND linked_reward.is_active = 1
        AND linked_reward.id <> ?
       JOIN product_store_inventory ON product_store_inventory.product_id = products.id
       JOIN stores ON stores.id = product_store_inventory.store_id AND stores.is_active = 1
       ${where}
       AND linked_reward.id IS NULL
       GROUP BY products.id
       HAVING COUNT(DISTINCT stores.id) = ? AND MIN(product_store_inventory.in_stock) > 0
     ) eligible_products`,
    countParams
  );

  const [rows] = await pool.execute(
    `SELECT products.id, products.name, products.barcode, products.product_code,
            SUM(product_store_inventory.in_stock) AS total_stock,
            MIN(product_store_inventory.in_stock) AS lowest_branch_stock,
            COUNT(DISTINCT stores.id) AS branch_count
     FROM products
     LEFT JOIN redeem_items linked_reward
       ON linked_reward.product_id = products.id
      AND linked_reward.is_active = 1
      AND linked_reward.id <> ?
     JOIN product_store_inventory ON product_store_inventory.product_id = products.id
     JOIN stores ON stores.id = product_store_inventory.store_id AND stores.is_active = 1
     ${where}
     AND linked_reward.id IS NULL
     GROUP BY products.id, products.name, products.barcode, products.product_code
     HAVING COUNT(DISTINCT stores.id) = ? AND MIN(product_store_inventory.in_stock) > 0
     ORDER BY products.name ASC, products.id ASC
     LIMIT ${pagination.pageSize} OFFSET ${pagination.offset}`,
    [excludeRedeemItemId].concat(params, [activeBranchCount])
  );

  const products = rows.map(mapEligibleProductRow);
  const total = Number(countRow && countRow.total || 0);
  return {
    products,
    eligibleProducts: products,
    eligible_products: products,
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize))
    }
  };
}

async function findEligibleRewardProduct(criteria) {
  const activeBranchCount = await activeStoreCount();
  if (!activeBranchCount) return null;
  const filters = [];
  const params = [];
  const productId = nullablePositiveInteger(criteria && criteria.productId);
  const barcode = nullableText(criteria && criteria.barcode);
  const itemCode = nullableText(criteria && criteria.itemCode);
  if (productId) {
    filters.push("products.id = ?");
    params.push(productId);
  } else if (barcode || itemCode) {
    filters.push("(products.barcode = ? OR products.product_code = ? OR products.barcode = ? OR products.product_code = ?)");
    params.push(barcode, itemCode, itemCode, barcode);
  } else {
    return null;
  }
  const [rows] = await pool.execute(
    `SELECT products.id, products.name, products.barcode, products.product_code,
            SUM(product_store_inventory.in_stock) AS total_stock,
            MIN(product_store_inventory.in_stock) AS lowest_branch_stock,
            COUNT(DISTINCT stores.id) AS branch_count
     FROM products
     JOIN product_store_inventory ON product_store_inventory.product_id = products.id
     JOIN stores ON stores.id = product_store_inventory.store_id AND stores.is_active = 1
     ${eligibleProductWhere(filters)}
     GROUP BY products.id, products.name, products.barcode, products.product_code
     HAVING COUNT(DISTINCT stores.id) = ? AND MIN(product_store_inventory.in_stock) > 0
     LIMIT 1`,
    params.concat([activeBranchCount])
  );
  return rows[0] || null;
}

function eligibleProductWhere(extraFilters) {
  const filters = [
    "products.is_available = 1",
    "(NULLIF(products.barcode, '') IS NOT NULL OR NULLIF(products.product_code, '') IS NOT NULL)"
  ].concat(extraFilters || []);
  return "WHERE " + filters.join(" AND ");
}

async function activeStoreCount() {
  const [[row]] = await pool.execute("SELECT COUNT(*) AS total FROM stores WHERE is_active = 1");
  return Number(row && row.total || 0);
}

function mapEligibleProductRow(row) {
  const stock = Number(row.total_stock || 0);
  return {
    id: Number(row.id),
    name: row.name || "",
    barcode: row.barcode || "",
    productCode: row.product_code || "",
    product_code: row.product_code || "",
    inStock: stock,
    in_stock: stock,
    allBranchStock: stock,
    all_branch_stock: stock,
    lowestBranchStock: Number(row.lowest_branch_stock || 0),
    lowest_branch_stock: Number(row.lowest_branch_stock || 0),
    branchCount: Number(row.branch_count || 0),
    branch_count: Number(row.branch_count || 0)
  };
}

function normalizeProductPagination(query) {
  const page = Math.max(1, intNumber(query.page) || 1);
  const pageSize = Math.min(50, Math.max(10, intNumber(query.pageSize || query.page_size || query.limit) || 20));
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize
  };
}

function emptyEligibleProductResult(pagination) {
  return {
    products: [],
    eligibleProducts: [],
    eligible_products: [],
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total: 0,
      totalPages: 1
    }
  };
}

function accessFilter(user) {
  return { sql: "WHERE redeem_items.is_active = 1", values: [] };
}

async function listRedeemItems(user) {
  await ensureRedeemItemsTable();
  const filter = accessFilter(user);
  const [rows] = await pool.query(
    `SELECT redeem_items.id, redeem_items.item_name, redeem_items.product_id, redeem_items.item_code,
            redeem_items.barcode, redeem_items.image_url, redeem_items.required_points, redeem_items.stock_limit,
            redeem_items.store_id, redeem_items.store_name, redeem_items.is_available, redeem_items.is_active,
            redeem_items.created_at, redeem_items.updated_at, products.name AS product_name
     FROM redeem_items
     LEFT JOIN products ON products.id = redeem_items.product_id
     ${filter.sql}
     ORDER BY redeem_items.updated_at DESC, redeem_items.id DESC`,
    filter.values
  );
  return rows.map(mapRedeemItemRow);
}

async function saveRedeemItem(body, user) {
  const item = await normalizeRedeemItem(body || {});
  if (!item.name) throw httpError(400, "Redeem item name is required.");
  if (item.requiredPoints <= 0) throw httpError(400, "Required points must be greater than zero.");
  if (!item.imageUrl) throw httpError(400, "Reward image is required.");

  const connection = await pool.getConnection();
  try {
    await ensureRedeemItemsTable();
    await connection.beginTransaction();
    await assertRewardProductNotLinked(connection, item.productId, 0);

    const [result] = await connection.execute(
      `INSERT INTO redeem_items
       (item_name, product_id, item_code, barcode, image_url, required_points, stock_limit, store_id, store_name, is_available, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [item.name, item.productId, item.itemCode, item.barcode, item.imageUrl, item.requiredPoints, item.stockLimit, null, null, item.isAvailable]
    );

    await connection.commit();
    return { message: "Redeem item saved.", redeemItem: await getRedeemItem(result.insertId, user) };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function updateRedeemItem(id, body, user) {
  await ensureRedeemItemsTable();
  const itemId = nullablePositiveInteger(id);
  if (!itemId) throw httpError(400, "Valid redeem item id is required.");
  const existingItem = await assertRedeemItemAccess(itemId, user);
  const requestBody = body || {};
  const willBeAvailable = !isFalsyToggle(requestBody.isAvailable ?? requestBody.is_available ?? requestBody.available);
  const item = await normalizeRedeemItem(requestBody, {
    existingItem,
    validateInventory: willBeAvailable
  });
  if (!item.name) throw httpError(400, "Redeem item name is required.");
  if (item.requiredPoints <= 0) throw httpError(400, "Required points must be greater than zero.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await assertRewardProductNotLinked(connection, item.productId, itemId);
    const [result] = await connection.execute(
      `UPDATE redeem_items
       SET item_name = ?, product_id = ?, item_code = ?, barcode = ?, image_url = ?, required_points = ?, stock_limit = ?,
           store_id = ?, store_name = ?, is_available = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND is_active = 1`,
      [item.name, item.productId, item.itemCode, item.barcode, item.imageUrl, item.requiredPoints, item.stockLimit, null, null, item.isAvailable, itemId]
    );
    if (!result.affectedRows) throw httpError(404, "Redeem item was not found.");
    await connection.commit();
    return { message: "Redeem item updated.", redeemItem: await getRedeemItem(itemId, user) };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function assertRewardProductNotLinked(connection, productId, excludeRedeemItemId) {
  // Serialize reward-link creation for this product so concurrent requests cannot
  // create duplicate active rewards for the same inventory item.
  const [productRows] = await connection.execute(
    "SELECT id FROM products WHERE id = ? FOR UPDATE",
    [productId]
  );
  if (!productRows.length) throw httpError(400, "Selected inventory product was not found.");

  const [linkedRows] = await connection.execute(
    `SELECT id FROM redeem_items
     WHERE product_id = ? AND is_active = 1 AND id <> ?
     LIMIT 1`,
    [productId, excludeRedeemItemId]
  );
  if (linkedRows.length) {
    throw httpError(409, "This inventory item is already linked to a loyalty reward.");
  }
}

async function updateRedeemItemStatus(id, isAvailable, user) {
  await ensureRedeemItemsTable();
  const itemId = nullablePositiveInteger(id);
  if (!itemId) throw httpError(400, "Valid redeem item id is required.");
  const existingItem = await assertRedeemItemAccess(itemId, user);
  const willBeAvailable = isAvailable === undefined ? false : !isFalsyToggle(isAvailable);
  if (willBeAvailable) {
    await resolveRewardLinkedProduct({
      productId: existingItem.product_id,
      barcode: existingItem.barcode,
      itemCode: existingItem.item_code
    });
  }
  const [result] = await pool.execute(
    "UPDATE redeem_items SET is_available = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND is_active = 1",
    [willBeAvailable ? 1 : 0, itemId]
  );
  if (!result.affectedRows) throw httpError(404, "Redeem item was not found.");
  return { message: willBeAvailable ? "Redeem item enabled." : "Redeem item disabled.", redeemItem: await getRedeemItem(itemId, user) };
}

async function getRedeemItem(id, user) {
  await ensureRedeemItemsTable();
  const itemId = nullablePositiveInteger(id);
  if (!itemId) throw httpError(400, "Valid redeem item id is required.");
  const items = await listRedeemItems(user);
  const item = items.find(function (entry) { return entry.id === itemId; });
  if (!item) throw httpError(404, "Redeem item was not found.");
  return item;
}

async function deleteRedeemItem(id, user) {
  await ensureRedeemItemsTable();
  const itemId = nullablePositiveInteger(id);
  if (!itemId) throw httpError(400, "Valid redeem item id is required.");
  await assertRedeemItemAccess(itemId, user);
  const [result] = await pool.execute(
    "UPDATE redeem_items SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [itemId]
  );
  if (!result.affectedRows) throw httpError(404, "Redeem item was not found.");
  return { message: "Redeem item deleted." };
}

async function assertRedeemItemAccess(id, user) {
  const itemId = nullablePositiveInteger(id);
  if (!itemId) throw httpError(400, "Valid redeem item id is required.");
  const [rows] = await pool.execute(
    "SELECT id, product_id, item_code, barcode, store_id, is_available, is_active FROM redeem_items WHERE id = ? AND is_active = 1 LIMIT 1",
    [itemId]
  );
  const item = rows[0];
  if (!item) throw httpError(404, "Redeem item was not found.");
  return item;
}

async function saveRedeemItemImage(body, user) {
  const suppliedBlobPath = String(body && body.blobPathname || "").trim();
  if (suppliedBlobPath) {
    const userId = nullablePositiveInteger(user && user.id);
    if (!objectStorage.isVercelBlobEnabled() || !userId ||
        !suppliedBlobPath.startsWith("reward-images/" + userId + "/")) {
      throw httpError(400, "Reward image upload is invalid.");
    }
    let verified;
    try {
      verified = await objectStorage.validatePrivateImage(suppliedBlobPath, "reward-images/" + userId + "/", MAX_REWARD_IMAGE_BYTES);
    } catch (_error) {
      throw httpError(400, "Reward image upload could not be verified.");
    }
    const imageUrl = "/api/shared/private-files/reward-image?pathname=" + encodeURIComponent(verified.pathname);
    return { message: "Reward image uploaded.", imageUrl, image_url: imageUrl, path: imageUrl };
  }
  if (objectStorage.isVercelBlobEnabled()) {
    throw httpError(400, "Upload the reward image directly to private storage and retry.");
  }
  const payload = normalizeImagePayload(body || {});
  const uploadsRoot = path.join(__dirname, "..", "..", "assets", "uploads", "rewards");
  await fs.mkdir(uploadsRoot, { recursive: true });
  const fileName = rewardImageFilename(payload.fileName, payload.extension);
  const absolutePath = path.join(uploadsRoot, fileName);
  await fs.writeFile(absolutePath, payload.buffer);
  const imageUrl = "/assets/uploads/rewards/" + fileName;
  return {
    message: "Reward image uploaded.",
    imageUrl,
    image_url: imageUrl,
    path: imageUrl
  };
}

async function getRedeemItemImageStorage(pathname) {
  await ensureRedeemItemsTable();
  if (!objectStorage.isVercelBlobEnabled()) throw httpError(404, "Reward image was not found.");
  const key = objectStorage.normalizeBlobPath(pathname);
  if (!key.startsWith("reward-images/")) throw httpError(404, "Reward image was not found.");
  const imageUrl = "/api/shared/private-files/reward-image?pathname=" + encodeURIComponent(key);
  const [rows] = await pool.execute(
    "SELECT id FROM redeem_items WHERE image_url = ? AND is_active = 1 LIMIT 1",
    [imageUrl]
  );
  if (!rows.length) throw httpError(404, "Reward image was not found.");
  return objectStorage.readPrivateImage(key);
}

function normalizeImagePayload(body) {
  const imageData = String(body.imageData || body.image_data || body.dataUrl || body.data_url || "").trim();
  const match = imageData.match(/^data:(image\/(?:jpe?g|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) throw httpError(400, "Upload a JPG, JPEG, PNG, or WEBP image.");

  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const extension = REWARD_IMAGE_TYPES[mimeType];
  if (!extension) throw httpError(400, "Upload a JPG, JPEG, PNG, or WEBP image.");

  let buffer;
  try {
    buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  } catch (error) {
    throw httpError(400, "Reward image could not be read.");
  }
  if (!buffer.length) throw httpError(400, "Reward image could not be read.");
  if (buffer.length > MAX_REWARD_IMAGE_BYTES) throw httpError(400, "Reward image must be 5 MB or smaller.");
  if (!matchesImageSignature(mimeType, buffer)) throw httpError(400, "Reward image format is invalid.");

  return {
    buffer,
    extension,
    fileName: nullableText(body.fileName || body.file_name) || "reward"
  };
}

function matchesImageSignature(mimeType, buffer) {
  if (mimeType === "image/jpeg") {
    return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.length > 8 &&
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  }
  if (mimeType === "image/webp") {
    return buffer.length > 12 &&
      buffer.slice(0, 4).toString("ascii") === "RIFF" &&
      buffer.slice(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}

function rewardImageFilename(originalName, extension) {
  const base = String(originalName || "reward")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "reward";
  return Date.now() + "-" + crypto.randomBytes(6).toString("hex") + "-" + base + extension;
}

function isFalsyToggle(value) {
  if (value === undefined || value === null || value === "") return false;
  if (typeof value === "boolean") return value === false;
  if (typeof value === "number") return value === 0;
  return ["false", "0", "off", "no", "disabled", "unavailable"].includes(String(value).trim().toLowerCase());
}

module.exports = {
  deleteRedeemItem,
  getRedeemItemImageStorage,
  listEligibleRedeemProducts,
  listRedeemItems,
  saveRedeemItemImage,
  saveRedeemItem,
  updateRedeemItem,
  updateRedeemItemStatus
};
