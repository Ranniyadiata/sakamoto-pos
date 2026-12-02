const pool = require("../config/database");
const { ensureProductVariantTables } = require("./databaseSchemaService");
const { fetchOpenFoodFactsProduct, firstText, normalizeCategory } = require("./openFoodFactsService");
const { httpError } = require("../utils/httpError");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");

const EXTERNAL_LOOKUP_TTL_MS = 10 * 60 * 1000;

function sanitizeBarcode(value) {
  const barcode = String(value ?? "").trim();
  return /^\d+$/.test(barcode) ? barcode : "";
}

function findKnownBarcodeProduct(barcode) {
  const knownProducts = {
    "4800194104128": {
      barcode: "4800194104128",
      name: "Oishi Cheez On Chips",
      category: "",
      description: "Oishi Cheez On Chips",
      brand: "Oishi",
      quantity: "22g",
      imageUrl: "",
      raw: { source: "local barcode fallback" }
    }
  };
  return knownProducts[barcode] || null;
}

function mapLocalBarcodeProduct(product, barcode) {
  if (!product) return null;
  return {
    id: product.id,
    barcode: product.barcode || product.product_code || barcode,
    name: product.name || "",
    isAvailable: Number(product.is_available) === 1,
    category: product.category || "",
    description: product.description || "",
    brand: product.off_brand || "",
    quantity: product.off_quantity || "",
    imageUrl: product.off_image_url || "",
    raw: product.off_raw || null
  };
}

function createBarcodeService(dependencies) {
  const options = dependencies || {};
  const database = options.pool || pool;
  const fetchProduct = options.fetchOpenFoodFactsProduct || fetchOpenFoodFactsProduct;
  const ensureVariants = options.ensureProductVariantTables || ensureProductVariantTables;
  const externalLookupCache = new Map();
  const externalLookupInflight = new Map();

  function requestExternalProduct(barcode, signal) {
    let entry = externalLookupInflight.get(barcode);
    if (!entry) {
      const controller = new AbortController();
      entry = { controller, waiters: 0, promise: null };
      entry.promise = Promise.resolve().then(() => fetchProduct(barcode, { signal: controller.signal }));
      externalLookupInflight.set(barcode, entry);
      entry.promise.finally(() => {
        if (externalLookupInflight.get(barcode) === entry) externalLookupInflight.delete(barcode);
      }).catch(() => {});
    }
    if (signal && signal.aborted) return Promise.reject(Object.assign(new Error("Request aborted."), { name: "AbortError" }));
    entry.waiters += 1;
    return new Promise((resolve, reject) => {
      let active = true;
      const detach = () => {
        if (!active) return false;
        active = false;
        entry.waiters = Math.max(0, entry.waiters - 1);
        if (signal) signal.removeEventListener("abort", abort);
        return true;
      };
      const abort = () => {
        if (!detach()) return;
        if (entry.waiters === 0) entry.controller.abort();
        reject(Object.assign(new Error("Request aborted."), { name: "AbortError" }));
      };
      if (signal) signal.addEventListener("abort", abort, { once: true });
      entry.promise.then((value) => {
        if (detach()) resolve(value);
      }, (error) => {
        if (detach()) reject(error);
      });
    });
  }

  async function findLocalBarcodeProduct(barcode, user) {
    await ensureVariants();
    const [rows] = await database.execute(
      `SELECT id, name, category, description, product_code, barcode, off_brand, off_quantity, off_image_url, off_raw,
              has_variants, is_available
       FROM products
       WHERE barcode = ? OR product_code = ? OR TRIM(barcode) = ? OR TRIM(product_code) = ?
       ORDER BY CASE
         WHEN barcode = ? THEN 0
         WHEN TRIM(barcode) = ? THEN 1
         WHEN product_code = ? THEN 2
         WHEN TRIM(product_code) = ? THEN 3
         ELSE 4
       END, id ASC
       LIMIT 1`,
      [barcode, barcode, barcode, barcode, barcode, barcode, barcode, barcode]
    );
    const product = rows[0];
    const mapped = mapLocalBarcodeProduct(product, barcode);
    if (!mapped || !Number(product.has_variants)) return mapped;

    const storeIds = accessibleStoreIds(user);
    const storeScope = hasAllBranchAccess(user)
      ? ""
      : storeIds.length
        ? "AND product_variant_store_inventory.store_id IN (?)"
        : "AND 1 = 0";
    const params = [];
    if (storeIds.length && !hasAllBranchAccess(user)) params.push(storeIds);
    params.push(product.id);
    const [variants] = await database.execute(
      `SELECT product_variants.id, product_variants.variant_name, product_variants.barcode,
              product_variants.selling_price, product_variant_store_inventory.store_id,
              product_variant_store_inventory.selling_price AS branch_selling_price,
              stores.name AS store_name
       FROM product_variants
       LEFT JOIN product_variant_store_inventory
         ON product_variant_store_inventory.variant_id = product_variants.id
         ${storeScope}
       LEFT JOIN stores
         ON stores.id = product_variant_store_inventory.store_id
       WHERE product_variants.product_id = ?
       ORDER BY product_variants.sort_order, product_variants.id, product_variant_store_inventory.store_id`,
      params
    );
    mapped.hasVariants = true;
    const variantsById = new Map();
    variants.forEach(function (row) {
      let variant = variantsById.get(Number(row.id));
      if (!variant) {
        variant = {
          id: Number(row.id),
          name: row.variant_name || "",
          barcode: row.barcode || "",
          price: Number(row.selling_price || 0),
          storeStocks: []
        };
        variantsById.set(variant.id, variant);
      }
      if (row.store_id !== null && row.store_id !== undefined) {
        const storeStock = {
          storeId: Number(row.store_id),
          isAvailable: mapped.isAvailable,
          storeName: row.store_name || ""
        };
        if (row.branch_selling_price !== null && row.branch_selling_price !== undefined) {
          storeStock.sellingPrice = Number(row.branch_selling_price);
        }
        variant.storeStocks.push(storeStock);
      }
    });
    mapped.variants = Array.from(variantsById.values());
    return mapped;
  }

  async function lookupBarcodeProduct(value, user, requestOptions) {
    const barcode = sanitizeBarcode(value);
    if (!barcode) throw httpError(400, "Enter a valid barcode.");

    const localProduct = await findLocalBarcodeProduct(barcode, user);
    if (localProduct) return localProduct;

    let data;
    const cached = externalLookupCache.get(barcode);
    if (cached && cached.expiresAt > Date.now()) return cached.product;
    try {
      data = await requestExternalProduct(barcode, requestOptions && requestOptions.signal);
    } catch (error) {
      if (requestOptions && requestOptions.signal && requestOptions.signal.aborted) throw error;
      const fallbackProduct = findKnownBarcodeProduct(barcode);
      if (fallbackProduct) return fallbackProduct;
      throw error;
    }

    if (data.status !== 1 || !data.product) {
      throw httpError(404, "No product found for this barcode.");
    }

    const product = data.product;
    const externalProduct = {
      id: null,
      barcode,
      name: firstText(product.product_name, product.generic_name),
      category: normalizeCategory(product.categories_tags, product.categories),
      description: firstText(product.generic_name, product.ingredients_text, product.product_name),
      brand: firstText(product.brands),
      quantity: firstText(product.quantity, product.serving_size),
      imageUrl: firstText(product.image_front_url, product.image_url),
      raw: product
    };
    if (externalLookupCache.size >= 1000) externalLookupCache.delete(externalLookupCache.keys().next().value);
    externalLookupCache.set(barcode, { product: externalProduct, expiresAt: Date.now() + EXTERNAL_LOOKUP_TTL_MS });
    return externalProduct;
  }

  return {
    findLocalBarcodeProduct,
    lookupBarcodeProduct
  };
}

const defaultService = createBarcodeService();

module.exports = {
  createBarcodeService,
  findKnownBarcodeProduct,
  findLocalBarcodeProduct: defaultService.findLocalBarcodeProduct,
  lookupBarcodeProduct: defaultService.lookupBarcodeProduct,
  sanitizeBarcode
};
