const pool = require("../config/database");
const { ensureCategoriesTable, ensureDiscountsTable, ensureEmployeeTables, ensureInventoryHistoryTable, ensureCashierTransactionTables, ensureProductBarcodeReservationsTable, ensureProductStoreAvailability, ensureProductVariantTables, ensureInventoryBatchTables, ensureStockAdjustmentsTable } = require("./databaseSchemaService");
const { lockStoreStock, lockVariantStock, setStoreStock, setVariantStoreStock, syncProductStockTotal } = require("./productStockService");
const { consumeInventoryBatches, ensureInventoryBatches, recordInventoryBatch, restoreInventoryBatchAllocations } = require("./inventoryBatchService");
const { decimalNumber, intNumber, nullableNumber, nullableText } = require("../utils/dataHelpers");
const { httpError } = require("../utils/httpError");
const { needsGeneratedBarcode, reserveUniqueBarcode } = require("./productBarcodeGenerator");
const { accessibleStoreIds, isRestrictedUser, noStoreAccess } = require("../utils/storeAccess");
const { cashierBranchScopedUser, resolveCashierBranchId } = require("../utils/cashierBranchAccess");
const { assertActiveBranch } = require("../utils/branchStatus");
const { createAsyncValueCache } = require("../utils/asyncValueCache");
const env = require("../config/env");
const { getStoreConfiguration } = require("./storeConfigurationService");
const { getLoyaltyConfiguration, loyaltyExpirationSql } = require("./loyaltyConfigurationService");
const {
  addCustomerPointsInTransaction,
  calculateLoyaltyPointsForPurchase,
  ensureCustomerLoyaltyTables,
  expireCustomerPointsInTransaction,
  expirePendingRewardClaimsInTransaction,
  lookupCustomerByQr
} = require("./customerLoyaltyService");
const { deleteHeldTransactionForCompletedSale, setCompletedHoldReceiptReference } = require("./holdTransactionService");
const { logVoidedSaleAction } = require("./authorizationService");
const { notifySaleCompleted, notifySaleReturned, notifySaleVoided, queueNotification, syncLowStockNotifications } = require("./notificationService");
const { isSecurityActionRequired } = require("./storeSecuritySettingsService");
const productMatchingService = require("./productMatchingService");
const {
  nextReceiptNumber,
  normalizeReceiptNumber,
  receiptNumberWithoutNbspSql
} = require("./transactionNumberService");

const MAX_BARCODE_INSERT_RETRIES = 25;
const MAX_STOCK_QUANTITY = 999999999.999;

function mapProductRow(row) {
  const storeIds = row.store_ids ? String(row.store_ids).split(",").map(Number).filter(Boolean) : [];
  const storeNames = row.store_names ? String(row.store_names).split("||") : [];
  const storeNameById = new Map(storeIds.map(function (storeId, index) {
    return [Number(storeId), storeNames[index] || ""];
  }));
  const storeStocks = parseStoreStocks(row.store_stocks).map(function (stock) {
    const storeName = storeNameById.get(Number(stock.storeId)) || "";
    return Object.assign({}, stock, { storeName, store_name: storeName });
  });
  const stockAttention = summarizeStoreStockAttention(storeStocks, Boolean(row.track_stock));
  const supplierCost = row.cost === null ? commonStoreStockNumber(storeStocks, "supplierCost") : Number(row.cost);
  const manualCost = row.default_purchase_cost === null ? commonStoreStockNumber(storeStocks, "defaultPurchaseCost") : Number(row.default_purchase_cost);
  const effectiveCost = effectiveCostValue(supplierCost, manualCost, row.primary_supplier);
  const price = row.price === null ? commonStoreStockNumber(storeStocks, "price") : Number(row.price);
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    expirationDate: formatDateOnly(row.expiration_date),
    description: row.description,
    price,
    productPrice: row.price === null ? null : Number(row.price),
    product_price: row.price === null ? null : Number(row.price),
    cost: supplierCost,
    supplierCost,
    supplier_cost: supplierCost,
    effectiveCost,
    effective_cost: effectiveCost,
    productCode: row.product_code,
    barcode: row.barcode,
    barcodeSource: row.barcode_source,
    barcode_source: row.barcode_source,
    barcodeGeneratedAt: row.barcode_generated_at || (row.barcode ? row.updated_at || row.created_at : null),
    barcode_generated_at: row.barcode_generated_at || (row.barcode ? row.updated_at || row.created_at : null),
    soldBy: row.sold_by,
    isAvailable: Boolean(row.is_available),
    availableAllStores: Boolean(row.available_all_stores),
    hasVariants: Boolean(row.has_variants),
    variants: [],
    storeIds,
    storeNames,
    storeStocks,
    sellableInStock: storeStocks.reduce(function (total, stock) {
      return total + Number(stock.sellableStock ?? stock.inStock ?? 0);
    }, 0),
    expiredInStock: storeStocks.reduce(function (total, stock) {
      return total + Number(stock.expiredStock || 0);
    }, 0),
    damagedInStock: storeStocks.reduce(function (total, stock) {
      return total + Number(stock.damagedStock || 0);
    }, 0),
    storeName: storeNames.length ? storeNames.join(", ") : (row.available_all_stores ? "All Branches" : ""),
    store: storeNames.length ? storeNames.join(", ") : (row.available_all_stores ? "All Branches" : ""),
    isComposite: Boolean(row.is_composite),
    trackStock: Boolean(row.track_stock),
    inStock: sumStoreStocks(storeStocks),
    lowStock: Number(row.low_stock || 0),
    optimalStock: Number(row.optimal_stock || 0),
    hasLowStockBranch: stockAttention.hasLowStockBranch,
    has_low_stock_branch: stockAttention.hasLowStockBranch,
    lowStockBranchCount: stockAttention.lowStockBranchCount,
    low_stock_branch_count: stockAttention.lowStockBranchCount,
    hasOutOfStockBranch: stockAttention.hasOutOfStockBranch,
    has_out_of_stock_branch: stockAttention.hasOutOfStockBranch,
    outOfStockBranchCount: stockAttention.outOfStockBranchCount,
    out_of_stock_branch_count: stockAttention.outOfStockBranchCount,
    outOfStockBranches: stockAttention.outOfStockBranches,
    out_of_stock_branches: stockAttention.outOfStockBranches,
    stockUnit: row.stock_unit || (row.sold_by === "weight_volume" ? "kg" : "pcs"),
    primarySupplier: row.primary_supplier,
    primary_supplier: row.primary_supplier,
    defaultPurchaseCost: manualCost,
    default_purchase_cost: manualCost,
    offBrand: row.off_brand,
    offQuantity: row.off_quantity,
    offImageUrl: row.off_image_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function saleReceiptSnapshot(body, configuration) {
  const source = body && typeof body === "object" ? body : {};
  const fallback = configuration && typeof configuration === "object" ? configuration : {};
  const requestedReceiptProfile = source.receiptProfile;
  const requestedTaxProfile = source.taxProfile;
  return {
    receiptProfile: requestedReceiptProfile && typeof requestedReceiptProfile === "object" && !Array.isArray(requestedReceiptProfile) &&
      Object.keys(requestedReceiptProfile).length
      ? requestedReceiptProfile
      : fallback.receiptProfile || {},
    taxProfile: requestedTaxProfile && typeof requestedTaxProfile === "object" && !Array.isArray(requestedTaxProfile) &&
      Object.keys(requestedTaxProfile).length
      ? requestedTaxProfile
      : fallback.taxProfile || {}
  };
}

async function cashierReceiptConfiguration(storeId) {
  const result = await getStoreConfiguration("tax-info");
  const businessResult = await getStoreConfiguration("business-info");
  const settings = result.settings && typeof result.settings === "object" && !Array.isArray(result.settings) ? result.settings : {};
  const businessInfo = businessResult.settings && typeof businessResult.settings === "object" && !Array.isArray(businessResult.settings) ? businessResult.settings : {};
  const key = String(storeId || "").trim();
  const stores = await receiptConfigurationStores();
  const store = stores.find(function (item) { return String(item.id) === key; }) || null;
  const legacyReceiptTarget = settings.receiptProfile
    ? legacyConfigurationTargetStore(stores, settings.receiptProfile)
    : null;
  const legacyTaxTarget = hasLegacyTaxProfile(settings)
    ? legacyConfigurationTargetStore(stores, settings.receiptProfile)
    : null;
  const savedReceiptProfile = key && settings.receiptProfiles && settings.receiptProfiles[key]
    ? settings.receiptProfiles[key]
    : store && legacyReceiptTarget && Number(store.id) === Number(legacyReceiptTarget.id)
      ? legacyReceiptProfileForStore(settings.receiptProfile, store)
      : {};
  const savedTaxProfile = key && settings.storeProfiles && settings.storeProfiles[key]
    ? settings.storeProfiles[key]
    : key && settings.branchProfiles && settings.branchProfiles[key]
      ? settings.branchProfiles[key]
      : store && legacyTaxTarget && Number(store.id) === Number(legacyTaxTarget.id)
        ? taxProfileFromSettings(settings)
        : {};
  return {
    storeId: key ? Number(key) : null,
    branchId: key ? Number(key) : null,
    branch_id: key ? Number(key) : null,
    receiptProfile: Object.assign(defaultReceiptProfileForStore(store, businessInfo), savedReceiptProfile),
    taxProfile: Object.assign(defaultTaxProfile(), savedTaxProfile)
  };
}

function legacyConfigurationTargetStore(stores, receiptProfile) {
  if (!Array.isArray(stores) || !stores.length) return null;
  const profile = receiptProfile && typeof receiptProfile === "object" && !Array.isArray(receiptProfile)
    ? receiptProfile
    : {};
  const profileName = receiptConfigurationNameKey(profile.storeName);
  if (profileName) {
    const matched = stores.find(function (store) {
      return receiptConfigurationNameKey(store.name) === profileName;
    });
    if (matched) return matched;
  }
  return stores[0];
}

function legacyReceiptProfileForStore(profile, store) {
  const savedProfile = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
  const profileName = receiptConfigurationNameKey(savedProfile.storeName);
  const storeName = String(store && store.name || "");
  return Object.assign({}, savedProfile, {
    storeName: profileName && profileName === receiptConfigurationNameKey(storeName)
      ? savedProfile.storeName
      : storeName
  });
}

function hasLegacyTaxProfile(settings) {
  return Boolean(settings && (
    Object.prototype.hasOwnProperty.call(settings, "taxType") ||
    Object.prototype.hasOwnProperty.call(settings, "taxRate") ||
    Object.prototype.hasOwnProperty.call(settings, "taxStatus")
  ));
}

function taxProfileFromSettings(settings) {
  const fallback = defaultTaxProfile();
  return {
    taxType: String(settings.taxType || fallback.taxType),
    taxRate: String(settings.taxRate ?? fallback.taxRate),
    tinNumber: String(settings.tinNumber || ""),
    vatRegistrationNumber: String(settings.vatRegistrationNumber || ""),
    taxStatus: String(settings.taxStatus || fallback.taxStatus)
  };
}

function receiptConfigurationNameKey(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

async function receiptConfigurationStores() {
  const [rows] = await pool.execute(
    "SELECT id, name, address, city, province, postal_code, country FROM stores ORDER BY id"
  );
  return rows.map(function (row) {
    return {
      id: Number(row.id),
      name: row.name || "",
      address: row.address || "",
      city: row.city || "",
      province: row.province || "",
      postalCode: row.postal_code || "",
      country: row.country || ""
    };
  });
}

function defaultTaxProfile() {
  return {
    taxType: "Non-VAT",
    taxRate: "0",
    tinNumber: "",
    vatRegistrationNumber: "",
    taxStatus: "Registered"
  };
}

function defaultReceiptProfileForStore(store, businessInfo) {
  return {
    storeName: store && store.name ? String(store.name) : "Main Branch",
    businessName: String(businessInfo.businessName || "Sakamoto Convenience Store"),
    address: storeAddressText(store) || String(businessInfo.mainOfficeAddress || ""),
    contactNumber: String(businessInfo.businessContactNumber || ""),
    emailAddress: String(businessInfo.businessEmailAddress || ""),
    websiteUrl: "",
    qrCodeLabel: "Scan Here",
    headerText: "",
    footerMessage: "",
    thankYouMessage: "",
    returnPolicyText: "",
    showTinOnReceipt: true,
    showVatBreakdown: true,
    showCashierName: true,
    showLoyaltyPoints: false
  };
}

function storeAddressText(store) {
  if (!store) return "";
  return [store.address, store.city, store.province, store.postalCode, store.country]
    .map(function (value) { return String(value || "").trim(); })
    .filter(Boolean)
    .join(", ");
}

function positiveCost(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function effectiveCostValue(supplierCost, manualCost, primarySupplier) {
  const supplier = positiveCost(supplierCost);
  const manual = positiveCost(manualCost);
  if (nullableText(primarySupplier) && supplier !== null) return supplier;
  if (manual !== null) return manual;
  if (supplier !== null) return supplier;
  return null;
}

function sumStoreStocks(storeStocks) {
  return (storeStocks || []).reduce(function (total, stock) {
    return total + Number(stock.inStock || 0);
  }, 0);
}

function summarizeStoreStockAttention(storeStocks, trackStock) {
  if (!trackStock) {
    return {
      hasLowStockBranch: false,
      lowStockBranchCount: 0,
      hasOutOfStockBranch: false,
      outOfStockBranchCount: 0,
      outOfStockBranches: []
    };
  }
  const rows = Array.isArray(storeStocks) ? storeStocks : [];
  const lowStockBranchCount = rows.filter(function (stock) {
    const threshold = Number(stock && (stock.lowStock ?? stock.low_stock) || 0);
    const inStock = Number(stock && (stock.inStock ?? stock.in_stock) || 0);
    return threshold > 0 && inStock <= threshold;
  }).length;
  const outOfStockBranches = rows.filter(function (stock) {
    return Number(stock && (stock.inStock ?? stock.in_stock) || 0) <= 0;
  }).map(function (stock) {
    return {
      storeId: Number(stock.storeId ?? stock.store_id ?? 0) || null,
      storeName: String(stock.storeName ?? stock.store_name ?? "").trim()
    };
  });
  const outOfStockBranchCount = outOfStockBranches.length;
  return {
    hasLowStockBranch: lowStockBranchCount > 0,
    lowStockBranchCount,
    hasOutOfStockBranch: outOfStockBranchCount > 0,
    outOfStockBranchCount,
    outOfStockBranches
  };
}

function parseStoreStocks(value) {
  if (!value) return [];
  return String(value).split("||").map(function (entry) {
    const parts = entry.split(":");
    const storeId = Number(parts[0]);
    if (!Number.isInteger(storeId) || storeId <= 0) return null;
    return {
      storeId,
      inStock: Number(parts[1] || 0),
      lowStock: Number(parts[2] || 0),
      optimalStock: Number(parts[3] || 0),
      price: parts[4] === "" || parts[4] === undefined ? null : Number(parts[4]),
      supplierCost: parts[5] === "" || parts[5] === undefined ? null : Number(parts[5]),
      supplier_cost: parts[5] === "" || parts[5] === undefined ? null : Number(parts[5]),
      defaultPurchaseCost: parts[6] === "" || parts[6] === undefined ? null : Number(parts[6]),
      default_purchase_cost: parts[6] === "" || parts[6] === undefined ? null : Number(parts[6]),
      latestInventoryCost: parts[7] === "" || parts[7] === undefined ? null : Number(parts[7]),
      latest_inventory_cost: parts[7] === "" || parts[7] === undefined ? null : Number(parts[7]),
      sellableStock: parts[8] === "" || parts[8] === undefined ? null : Number(parts[8]),
      expiredStock: parts[9] === "" || parts[9] === undefined ? null : Number(parts[9]),
      damagedStock: parts[10] === "" || parts[10] === undefined ? null : Number(parts[10]),
      sellableExpirationDate: parts[11] === "" || parts[11] === undefined ? null : String(parts[11]).slice(0, 10),
      latestPurchaseCost: parts[12] === "" || parts[12] === undefined ? null : Number(parts[12]),
      latest_purchase_cost: parts[12] === "" || parts[12] === undefined ? null : Number(parts[12]),
      effectiveCost: effectiveCostValue(parts[5], parts[6], null) ?? effectiveCostValue(parts[7], null, null),
      effective_cost: effectiveCostValue(parts[5], parts[6], null) ?? effectiveCostValue(parts[7], null, null)
    };
  }).filter(Boolean);
}

function commonStoreStockNumber(storeStocks, property) {
  const values = (storeStocks || []).map(function (stock) {
    return stock && stock[property];
  }).filter(function (value) {
    return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  }).map(Number);
  if (!values.length) return null;
  const first = values[0];
  return values.every(function (value) {
    return Math.abs(value - first) < 0.000001;
  }) ? first : null;
}

function formatDateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

async function listProducts(user, options) {
  await ensureProductStoreAvailability();
  await ensureProductVariantTables();
  await ensureInventoryBatches();
  if (noStoreAccess(user)) return [];
  const queryOptions = options && typeof options === "object" && !Array.isArray(options) ? options : {};
  const storeIds = accessibleStoreIds(user);
  const conditions = [];
  if (storeIds.length) {
    conditions.push("(products.available_all_stores = 1 OR EXISTS (SELECT 1 FROM product_store_inventory psi_filter JOIN stores psi_filter_store ON psi_filter_store.id = psi_filter.store_id AND psi_filter_store.is_active = 1 WHERE psi_filter.product_id = products.id AND psi_filter.store_id IN (?)))");
  }
  if (queryOptions.requireRegisteredStore) {
    if (storeIds.length) {
      conditions.push("(products.available_all_stores = 1 OR EXISTS (SELECT 1 FROM product_stores ps_filter WHERE ps_filter.product_id = products.id AND ps_filter.store_id IN (?)))");
    } else {
      conditions.push("1 = 0");
    }
  }
  if (queryOptions.availableOnly) {
    const availableVariantStoreFilter = storeIds.length ? "AND available_variant_inventory.store_id IN (?)" : "";
    const availableStoreFilter = storeIds.length ? "AND available_batch.store_id IN (?)" : "";
    conditions.push(
      "((products.has_variants = 0 AND products.is_available = 1 AND " +
      "(products.track_stock = 0 OR EXISTS (SELECT 1 FROM inventory_batches available_batch " +
      "JOIN stores available_store ON available_store.id = available_batch.store_id AND available_store.is_active = 1 " +
      "WHERE available_batch.product_id = products.id AND available_batch.variant_id IS NULL " +
      "AND available_batch.quantity_remaining > 0 AND available_batch.stock_condition = 'sellable' " +
      "AND (available_batch.expiration_date IS NULL OR available_batch.expiration_date >= CURRENT_DATE) " + availableStoreFilter + "))) " +
      "OR (products.has_variants = 1 AND products.is_available = 1 AND EXISTS (SELECT 1 FROM product_variants available_variant " +
      "JOIN product_variant_store_inventory available_variant_inventory ON available_variant_inventory.variant_id = available_variant.id " +
      "JOIN stores available_variant_store ON available_variant_store.id = available_variant_inventory.store_id AND available_variant_store.is_active = 1 " +
      "WHERE available_variant.product_id = products.id " + availableVariantStoreFilter +
      "AND EXISTS (SELECT 1 FROM inventory_batches available_variant_batch " +
      "WHERE available_variant_batch.product_id = products.id AND available_variant_batch.variant_id = available_variant.id " +
      "AND available_variant_batch.store_id = available_variant_inventory.store_id AND available_variant_batch.quantity_remaining > 0 " +
      "AND available_variant_batch.stock_condition = 'sellable' " +
      "AND (available_variant_batch.expiration_date IS NULL OR available_variant_batch.expiration_date >= CURRENT_DATE)))))"
    );
  }
  const categoryName = queryOptions.categoryName === undefined || queryOptions.categoryName === null
    ? ""
    : String(queryOptions.categoryName).trim();
  if (categoryName) {
    conditions.push(categoryName === "No category"
      ? "(products.category IS NULL OR products.category = '' OR products.category = ?)"
      : "products.category = ?");
  }
  const searchTerms = normalizeProductSearchTerms(queryOptions.searchTerms || queryOptions.search);
  const matchedProductIds = Array.from(new Set((queryOptions.matchedProductIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (matchedProductIds.length) conditions.push("products.id IN (?)");
  searchTerms.forEach(function () {
    conditions.push("(products.name LIKE ? OR products.category LIKE ? OR products.product_code LIKE ? OR products.barcode LIKE ?)");
  });
  const filter = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const storeScope = storeIds.length ? "AND product_store_inventory.store_id IN (?)" : "";
  const stockScope = storeIds.length ? "AND product_store_inventory.store_id IN (?)" : "";
  const limit = normalizeProductQueryLimit(queryOptions.limit);
  const limitClause = limit ? " LIMIT ?" : "";
  const params = storeIds.length ? [storeIds, storeIds, storeIds, storeIds] : [];
  if (queryOptions.requireRegisteredStore && storeIds.length) params.push(storeIds);
  if (queryOptions.availableOnly && storeIds.length) params.push(storeIds, storeIds);
  if (categoryName) params.push(categoryName);
  if (matchedProductIds.length) params.push(matchedProductIds);
  searchTerms.forEach(function (term) {
    const pattern = "%" + term + "%";
    params.push(pattern, pattern, pattern, pattern);
  });
  if (limit) params.push(limit);
  const [rows] = await pool.query(
    `SELECT id, name, category, expiration_date, description, price, cost, product_code, barcode, barcode_source, barcode_generated_at,
            sold_by, is_available, available_all_stores, has_variants, is_composite, track_stock, in_stock,
            low_stock, optimal_stock, stock_unit, primary_supplier, default_purchase_cost,
            off_brand, off_quantity, off_image_url, created_at, updated_at,
            (SELECT GROUP_CONCAT(DISTINCT stores.id ORDER BY stores.id SEPARATOR ',')
             FROM product_store_inventory
             JOIN stores ON stores.id = product_store_inventory.store_id
             WHERE product_store_inventory.product_id = products.id AND stores.is_active = 1 ${storeScope}) AS store_ids,
            (SELECT GROUP_CONCAT(DISTINCT stores.name ORDER BY stores.id SEPARATOR '||')
             FROM product_store_inventory
             JOIN stores ON stores.id = product_store_inventory.store_id
             WHERE product_store_inventory.product_id = products.id AND stores.is_active = 1 ${storeScope}) AS store_names,
            (SELECT GROUP_CONCAT(CONCAT(product_store_inventory.store_id, ':', product_store_inventory.in_stock, ':',
                                        product_store_inventory.low_stock, ':', product_store_inventory.optimal_stock, ':',
                                        COALESCE(product_store_inventory.price, ''), ':',
                                        COALESCE(product_store_inventory.supplier_cost, ''), ':',
                                        COALESCE(product_store_inventory.default_purchase_cost, ''), ':',
                                        COALESCE((
                                          SELECT inventory_history.unit_cost
                                          FROM inventory_history
                                          WHERE inventory_history.product_id = products.id
                                            AND inventory_history.store_id = product_store_inventory.store_id
                                            AND inventory_history.unit_cost IS NOT NULL
                                            AND inventory_history.unit_cost > 0
                                          ORDER BY inventory_history.created_at DESC, inventory_history.id DESC
                                          LIMIT 1
                                        ), ''), ':',
                                        COALESCE((
                                          SELECT SUM(batch.quantity_remaining)
                                          FROM inventory_batches AS batch
                                          WHERE batch.product_id = products.id
                                            AND batch.store_id = product_store_inventory.store_id
                                            AND batch.stock_condition = 'sellable'
                                            AND (batch.expiration_date IS NULL OR batch.expiration_date >= CURRENT_DATE)
                                        ), 0), ':',
                                        COALESCE((
                                          SELECT SUM(batch.quantity_remaining)
                                          FROM inventory_batches AS batch
                                          WHERE batch.product_id = products.id
                                            AND batch.store_id = product_store_inventory.store_id
                                            AND (
                                              batch.stock_condition = 'expired'
                                              OR (batch.stock_condition = 'sellable' AND batch.expiration_date < CURRENT_DATE)
                                            )
                                        ), 0), ':',
                                        COALESCE((
                                          SELECT SUM(batch.quantity_remaining)
                                          FROM inventory_batches AS batch
                                          WHERE batch.product_id = products.id
                                            AND batch.store_id = product_store_inventory.store_id
                                            AND batch.stock_condition = 'damaged'
                                        ), 0), ':',
                                        COALESCE((
                                          SELECT MAX(COALESCE(batch.expiration_date, '9999-12-31'))
                                          FROM inventory_batches AS batch
                                          WHERE batch.product_id = products.id
                                            AND batch.store_id = product_store_inventory.store_id
                                            AND batch.quantity_remaining > 0
                                            AND batch.stock_condition = 'sellable'
                                            AND (batch.expiration_date IS NULL OR batch.expiration_date >= CURRENT_DATE)
                                        ), ''), ':',
                                        COALESCE((
                                          SELECT latest_batch.unit_cost
                                          FROM inventory_batches AS latest_batch
                                          WHERE latest_batch.product_id = products.id
                                            AND latest_batch.store_id = product_store_inventory.store_id
                                            AND latest_batch.source_type IN ('supplier_purchase_order', 'manual_purchase')
                                          ORDER BY COALESCE(latest_batch.received_at, latest_batch.created_at) DESC,
                                                   latest_batch.id DESC
                                          LIMIT 1
                                        ), ''))
              ORDER BY product_store_inventory.store_id SEPARATOR '||')
              FROM product_store_inventory
              JOIN stores stock_stores ON stock_stores.id = product_store_inventory.store_id AND stock_stores.is_active = 1
              WHERE product_store_inventory.product_id = products.id ${stockScope}) AS store_stocks
     FROM products
     ${filter}
     ORDER BY updated_at DESC, id DESC${limitClause}`
    ,
    params
  );
  const products = rows.map(mapProductRow).map(function (product) {
    return applyStoreStockView(product, storeIds);
  });
  await loadProductVariants(products, storeIds);
  aggregateVariantStoreStocks(products);
  return products;
}

async function loadProductVariants(products, storeIds) {
  const productIds = (products || []).map(function (product) {
    return Number(product.id);
  }).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  });
  if (!productIds.length) return;
  const variantStockScope = storeIds && storeIds.length ? "AND product_variant_store_inventory.store_id IN (?)" : "";
  const variantBatchAllocation = `(variant_batches.variant_id = product_variants.id
                OR (variant_batches.variant_id IS NULL AND (
                  SELECT COUNT(*)
                  FROM product_variant_store_inventory AS registered_variant_inventory
                  JOIN product_variants AS registered_variants
                    ON registered_variants.id = registered_variant_inventory.variant_id
                  WHERE registered_variants.product_id = product_variants.product_id
                    AND registered_variant_inventory.store_id = product_variant_store_inventory.store_id
                ) = 1))`;
  const params = storeIds && storeIds.length ? [storeIds, productIds] : [productIds];
  const [rows] = await pool.query(
    `SELECT product_variants.id, product_variants.product_id, product_variants.variant_name,
            product_variants.barcode, product_variants.selling_price,
            product_variant_store_inventory.store_id, product_variant_store_inventory.in_stock,
            product_variant_store_inventory.selling_price AS store_selling_price,
            COALESCE((
              SELECT SUM(variant_batches.quantity_remaining)
              FROM inventory_batches AS variant_batches
              WHERE variant_batches.product_id = product_variants.product_id
                AND ${variantBatchAllocation}
                AND variant_batches.store_id = product_variant_store_inventory.store_id
                AND variant_batches.quantity_remaining > 0
                AND variant_batches.stock_condition = 'sellable'
                AND (variant_batches.expiration_date IS NULL OR variant_batches.expiration_date >= CURRENT_DATE)
            ), 0) AS sellable_stock,
            COALESCE((
              SELECT SUM(variant_batches.quantity_remaining)
              FROM inventory_batches AS variant_batches
              WHERE variant_batches.product_id = product_variants.product_id
                AND ${variantBatchAllocation}
                AND variant_batches.store_id = product_variant_store_inventory.store_id
                AND variant_batches.quantity_remaining > 0
                AND (
                  variant_batches.stock_condition = 'expired'
                  OR (variant_batches.stock_condition = 'sellable' AND variant_batches.expiration_date < CURRENT_DATE)
                )
            ), 0) AS expired_stock,
            COALESCE((
              SELECT SUM(variant_batches.quantity_remaining)
              FROM inventory_batches AS variant_batches
              WHERE variant_batches.product_id = product_variants.product_id
                AND ${variantBatchAllocation}
                AND variant_batches.store_id = product_variant_store_inventory.store_id
                AND variant_batches.quantity_remaining > 0
                AND variant_batches.stock_condition = 'damaged'
            ), 0) AS damaged_stock,
            COALESCE((
              SELECT SUM(variant_batches.quantity_remaining)
              FROM inventory_batches AS variant_batches
              WHERE variant_batches.product_id = product_variants.product_id
                AND ${variantBatchAllocation}
                AND variant_batches.store_id = product_variant_store_inventory.store_id
                AND variant_batches.quantity_remaining > 0
            ), 0) AS batch_stock,
            (
              SELECT latest_variant_batch.unit_cost
              FROM inventory_batches AS latest_variant_batch
              WHERE latest_variant_batch.product_id = product_variants.product_id
                AND latest_variant_batch.variant_id = product_variants.id
                AND latest_variant_batch.store_id = product_variant_store_inventory.store_id
                AND latest_variant_batch.source_type IN ('supplier_purchase_order', 'manual_purchase')
              ORDER BY COALESCE(latest_variant_batch.received_at, latest_variant_batch.created_at) DESC,
                       latest_variant_batch.id DESC
              LIMIT 1
            ) AS latest_purchase_cost,
            variant_stores.name AS store_name
     FROM product_variants
     LEFT JOIN product_variant_store_inventory
       ON product_variant_store_inventory.variant_id = product_variants.id ${variantStockScope}
     LEFT JOIN stores AS variant_stores
       ON variant_stores.id = product_variant_store_inventory.store_id
      AND variant_stores.is_active = 1
     WHERE product_variants.product_id IN (?)
     ORDER BY product_variants.product_id, product_variants.sort_order, product_variants.id,
              product_variant_store_inventory.store_id`
    ,
    params
  );
  const productsById = new Map((products || []).map(function (product) {
    return [Number(product.id), product];
  }));
  const variantsById = new Map();
  rows.forEach(function (row) {
    const product = productsById.get(Number(row.product_id));
    if (!product) return;
    let variant = variantsById.get(Number(row.id));
    if (!variant) {
      variant = {
        id: Number(row.id),
        name: row.variant_name,
        barcode: row.barcode || "",
        price: Number(row.selling_price),
        stocks: {},
        storeStocks: []
      };
      variantsById.set(Number(row.id), variant);
      product.variants.push(variant);
    }
    if (row.store_id !== null && row.store_id !== undefined && row.store_name) {
      variant.stocks[String(row.store_id)] = Number(row.in_stock || 0);
      const storeStock = {
        storeId: Number(row.store_id),
        inStock: Number(row.in_stock || 0),
        sellableStock: Number(row.batch_stock || 0) > 0
          ? Number(row.sellable_stock || 0)
          : Number(row.in_stock || 0),
        expiredStock: Number(row.expired_stock || 0),
        damagedStock: Number(row.damaged_stock || 0),
        isAvailable: Boolean(product.isAvailable)
      };
      if (row.store_selling_price !== null && row.store_selling_price !== undefined) {
        storeStock.sellingPrice = Number(row.store_selling_price);
      }
      storeStock.latestPurchaseCost = row.latest_purchase_cost === null || row.latest_purchase_cost === undefined
        ? null
        : Number(row.latest_purchase_cost);
      storeStock.latest_purchase_cost = storeStock.latestPurchaseCost;
      variant.storeStocks.push(storeStock);
    }
  });
}

function aggregateVariantStoreStocks(products) {
  (products || []).forEach(function (product) {
    if (!product || !product.hasVariants || !Array.isArray(product.variants)) return;
    const totalsByStore = new Map();
    product.variants.forEach(function (variant) {
      (Array.isArray(variant.storeStocks) ? variant.storeStocks : []).forEach(function (stock) {
        const storeId = Number(stock.storeId ?? stock.store_id);
        if (!Number.isInteger(storeId) || storeId <= 0) return;
        const totals = totalsByStore.get(storeId) || {
          inStock: 0,
          sellableStock: 0,
          expiredStock: 0,
          damagedStock: 0
        };
        totals.inStock += Number(stock.inStock ?? stock.in_stock ?? 0);
        totals.sellableStock += Number(stock.sellableStock ?? stock.sellable_stock ?? stock.inStock ?? stock.in_stock ?? 0);
        totals.expiredStock += Number(stock.expiredStock ?? stock.expired_stock ?? 0);
        totals.damagedStock += Number(stock.damagedStock ?? stock.damaged_stock ?? 0);
        totalsByStore.set(storeId, totals);
      });
    });
    product.storeStocks = (Array.isArray(product.storeStocks) ? product.storeStocks : []).map(function (stock) {
      const storeId = Number(stock.storeId ?? stock.store_id);
      const totals = totalsByStore.get(storeId) || {
        inStock: 0,
        sellableStock: 0,
        expiredStock: 0,
        damagedStock: 0
      };
      return Object.assign({}, stock, totals);
    });
    product.inStock = sumStoreStocks(product.storeStocks);
    product.sellableInStock = product.storeStocks.reduce(function (total, stock) {
      return total + Number(stock.sellableStock || 0);
    }, 0);
    product.expiredInStock = product.storeStocks.reduce(function (total, stock) {
      return total + Number(stock.expiredStock || 0);
    }, 0);
    product.damagedInStock = product.storeStocks.reduce(function (total, stock) {
      return total + Number(stock.damagedStock || 0);
    }, 0);
  });
  return products;
}

async function queryProductInventoryAttributes(user, options) {
  await ensureProductStoreAvailability();
  const queryOptions = options && typeof options === "object" && !Array.isArray(options) ? options : {};
  const productName = String(queryOptions.productName || queryOptions.search || "").trim().replace(/[?!.]+$/, "").trim();
  const requestedStoreId = Number(queryOptions.storeId || 0);
  const allowedStoreIds = accessibleStoreIds(user);
  const conditions = [];
  const params = [];
  let productMatch = null;

  if (noStoreAccess(user)) {
    return productInventoryQueryResult([], "", [], productName, "The current user has no authorized branch inventory scope.");
  }
  if (Number.isInteger(requestedStoreId) && requestedStoreId > 0) {
    if (allowedStoreIds.length && !allowedStoreIds.includes(requestedStoreId)) {
      return productInventoryQueryResult([], "", [], productName, "The requested branch is outside the current user's authorized scope.");
    }
    conditions.push("product_store_inventory.store_id = ?");
    params.push(requestedStoreId);
  } else if (allowedStoreIds.length) {
    conditions.push("product_store_inventory.store_id IN (?)");
    params.push(allowedStoreIds);
  }
  if (productName) {
    productMatch = await productMatchingService.matchProduct(user, { query: productName, storeId: requestedStoreId });
    if (productMatch.status === "access_denied") {
      return productInventoryQueryResult([], "", [], productName, productMatch.reason, productMatch);
    }
    if (productMatch.status === "none") {
      return productInventoryQueryResult([], "", [], productName, productMatch.reason, productMatch);
    }
    if (productMatch.status === "ambiguous") {
      return productInventoryQueryResult([], "", [], productName, "", productMatch);
    }
    conditions.push("products.id = ?");
    params.push(productMatch.product.id);
  }
  if (queryOptions.lowStockOnly) {
    conditions.push("products.track_stock = 1");
    conditions.push("product_store_inventory.low_stock > 0");
    conditions.push("product_store_inventory.in_stock <= product_store_inventory.low_stock");
  }
  if (queryOptions.outOfStockOnly) {
    conditions.push("products.track_stock = 1");
    conditions.push("product_store_inventory.in_stock <= 0");
  }
  if (queryOptions.atOrAboveOptimalOnly) {
    conditions.push("products.track_stock = 1");
    conditions.push("product_store_inventory.optimal_stock > 0");
    conditions.push("product_store_inventory.in_stock >= product_store_inventory.optimal_stock");
  }

  const sellingPriceSql = "COALESCE(product_store_inventory.price, products.price)";
  const supplierCostSql = "COALESCE(product_store_inventory.supplier_cost, products.cost)";
  const effectiveCostSql = "CASE WHEN products.primary_supplier IS NOT NULL AND TRIM(products.primary_supplier) <> '' THEN COALESCE(product_store_inventory.supplier_cost, products.cost, product_store_inventory.default_purchase_cost, products.default_purchase_cost) ELSE COALESCE(product_store_inventory.default_purchase_cost, products.default_purchase_cost, product_store_inventory.supplier_cost, products.cost) END";

  const sql = [
    "SELECT products.id AS product_id, products.name AS product_name, products.barcode, products.product_code,",
    "products.category, products.expiration_date, products.primary_supplier, products.stock_unit, products.track_stock, products.is_available,",
    "product_store_inventory.store_id, stores.name AS branch_name,",
    "product_store_inventory.in_stock AS current_stock, product_store_inventory.low_stock AS low_stock_threshold,",
    "product_store_inventory.optimal_stock, CASE WHEN product_store_inventory.optimal_stock > 0 THEN GREATEST(product_store_inventory.optimal_stock - product_store_inventory.in_stock, 0) ELSE NULL END AS suggested_reorder_quantity, " + sellingPriceSql + " AS selling_price,",
    supplierCostSql + " AS supplier_cost,",
    "COALESCE(product_store_inventory.default_purchase_cost, products.default_purchase_cost) AS default_purchase_cost,",
    effectiveCostSql + " AS effective_cost,",
    "CASE WHEN " + sellingPriceSql + " IS NULL OR " + effectiveCostSql + " IS NULL THEN NULL ELSE " + sellingPriceSql + " - " + effectiveCostSql + " END AS margin_amount,",
    "CASE WHEN " + sellingPriceSql + " IS NULL OR " + sellingPriceSql + " = 0 OR " + effectiveCostSql + " IS NULL THEN NULL ELSE ((" + sellingPriceSql + " - " + effectiveCostSql + ") / " + sellingPriceSql + ") * 100 END AS margin_percent,",
    "CASE WHEN products.track_stock = 0 THEN 'Not Tracked' WHEN product_store_inventory.in_stock <= 0 THEN 'Out of Stock' WHEN product_store_inventory.low_stock > 0 AND product_store_inventory.in_stock <= product_store_inventory.low_stock THEN 'Low Stock' WHEN product_store_inventory.optimal_stock > 0 AND product_store_inventory.in_stock >= product_store_inventory.optimal_stock THEN 'At or Above Optimal' ELSE 'In Stock' END AS stock_status",
    "FROM products",
    "JOIN product_store_inventory ON product_store_inventory.product_id = products.id",
    "JOIN stores ON stores.id = product_store_inventory.store_id",
    conditions.length ? "WHERE " + conditions.join(" AND ") : "",
    "ORDER BY products.name, stores.name",
    "LIMIT ?"
  ].filter(Boolean).join(" ");
  const sqlParams = params.concat([productName ? 20 : 200]);
  const [rows] = await pool.query(sql, sqlParams);
  const mappedRows = rows.map(mapProductInventoryAttributeRow);
  const noRowsReason = mappedRows.length
    ? ""
    : productName
      ? "No product matching \"" + productName + "\" has an inventory row in the user's authorized branch scope."
      : "No product inventory rows matched the requested filters in the user's authorized branch scope.";
  return productInventoryQueryResult(mappedRows, sql, sqlParams, productName, noRowsReason, productMatch);
}

function mapProductInventoryAttributeRow(row) {
  return {
    id: Number(row.product_id),
    productId: Number(row.product_id),
    name: row.product_name,
    barcode: row.barcode || "",
    productCode: row.product_code || "",
    category: row.category || "",
    expirationDate: formatDateOnly(row.expiration_date),
    primarySupplier: row.primary_supplier || null,
    stockUnit: row.stock_unit || "pcs",
    trackStock: Boolean(row.track_stock),
    isAvailable: Boolean(row.is_available),
    storeId: Number(row.store_id),
    branch: row.branch_name || "",
    storeName: row.branch_name || "",
    inStock: Number(row.current_stock || 0),
    currentStock: Number(row.current_stock || 0),
    lowStock: Number(row.low_stock_threshold || 0),
    lowStockThreshold: Number(row.low_stock_threshold || 0),
    optimalStock: Number(row.optimal_stock || 0),
    suggestedReorderQuantity: row.suggested_reorder_quantity === null ? null : Number(row.suggested_reorder_quantity),
    price: row.selling_price === null ? null : Number(row.selling_price),
    sellingPrice: row.selling_price === null ? null : Number(row.selling_price),
    supplierCost: row.supplier_cost === null ? null : Number(row.supplier_cost),
    defaultPurchaseCost: row.default_purchase_cost === null ? null : Number(row.default_purchase_cost),
    effectiveCost: row.effective_cost === null ? null : Number(row.effective_cost),
    margin: row.margin_amount === null ? null : Number(row.margin_amount),
    marginAmount: row.margin_amount === null ? null : Number(row.margin_amount),
    marginPercent: row.margin_percent === null ? null : Number(row.margin_percent),
    stockStatus: row.stock_status || ""
  };
}

function productInventoryQueryResult(rows, sql, params, productName, noRowsReason, productMatch) {
  return {
    rows,
    query: { sql, params, productName },
    mappingResult: rows,
    noRowsReason: noRowsReason || "",
    productMatch: productMatch || null
  };
}

function normalizeProductSearchTerms(value) {
  const values = Array.isArray(value) ? value : String(value || "").split(/\s+/);
  return Array.from(new Set(values.map(function (term) {
    return String(term || "").trim().slice(0, 80);
  }).filter(function (term) {
    return term.length >= 2;
  }))).slice(0, 5);
}

function normalizeProductQueryLimit(value) {
  const limit = Number(value || 0);
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 0;
}

const inventorySyncStateCache = createAsyncValueCache(loadInventorySyncState, env.performance.inventorySyncStateCacheTtlMs, 100);

function getInventorySyncState(user) {
  const isCashier = String(user && user.role || "").toLowerCase() === "cashier";
  const scopedUser = isCashier ? cashierBranchScopedUser(user) : user;
  const storeIds = accessibleStoreIds(scopedUser).map(Number).filter(Number.isInteger).sort(function (a, b) { return a - b; });
  const noAccess = noStoreAccess(scopedUser);
  const cacheKey = JSON.stringify({
    role: String(user && user.role || "").toLowerCase(),
    storeIds,
    noAccess
  });
  return inventorySyncStateCache(cacheKey);
}

async function loadInventorySyncState(cacheKey) {
  const scope = JSON.parse(cacheKey);
  await ensureProductStoreAvailability();
  const isCashier = scope.role === "cashier";
  if (scope.noAccess) return { version: "0" };
  const storeIds = scope.storeIds;
  const stockFilter = storeIds.length
    ? `WHERE product_store_inventory.store_id IN (${storeIds.map(() => "?").join(",")})`
    : "";
  const [stockRows] = await pool.query(
    `SELECT COALESCE(SUM(CRC32(CONCAT(
              product_store_inventory.product_id, ':', product_store_inventory.store_id, ':',
              product_store_inventory.in_stock, ':', COALESCE(product_store_inventory.price, ''), ':',
              COALESCE(product_store_inventory.supplier_cost, ''), ':', COALESCE(product_store_inventory.default_purchase_cost, '')
            ))), 0) AS stock_version
     FROM product_store_inventory
     ${stockFilter}`,
    storeIds.length ? storeIds : []
  );
  const [productRows] = isCashier
    ? await pool.query(
      `SELECT COALESCE(SUM(CRC32(CONCAT(products.id, ':', products.is_available, ':', products.updated_at))), 0) AS product_version
       FROM products
       WHERE EXISTS (
         SELECT 1 FROM product_stores
         WHERE product_stores.product_id = products.id AND product_stores.store_id IN (?)
       )`,
      [storeIds]
    )
    : await pool.query(
      `SELECT COALESCE(SUM(CRC32(CONCAT(id, ':', in_stock, ':', COALESCE(default_purchase_cost, ''), ':', updated_at))), 0) AS product_version
       FROM products`
    );
  return {
    version: (isCashier ? "branch:" + storeIds[0] + ":" : "") +
      String(stockRows[0]?.stock_version || "0") + ":" +
      String(productRows[0]?.product_version || "0")
  };
}

function applyStoreStockView(product, storeIds) {
  if (!storeIds.length) return product;

  const selectedStocks = product.storeStocks.filter(function (stock) {
    return storeIds.includes(Number(stock.storeId));
  });
  const inStock = selectedStocks.reduce(function (total, stock) {
    return total + Number(stock.inStock || 0);
  }, 0);
  const sellableInStock = selectedStocks.reduce(function (total, stock) {
    return total + Number(stock.sellableStock ?? stock.inStock ?? 0);
  }, 0);
  const expiredInStock = selectedStocks.reduce(function (total, stock) {
    return total + Number(stock.expiredStock || 0);
  }, 0);
  const damagedInStock = selectedStocks.reduce(function (total, stock) {
    return total + Number(stock.damagedStock || 0);
  }, 0);
  const lowStock = selectedStocks.reduce(function (total, stock) {
    return total + Number(stock.lowStock || 0);
  }, 0);
  const optimalStock = selectedStocks.reduce(function (total, stock) {
    return total + Number(stock.optimalStock || 0);
  }, 0);
  const branchCost = selectedStocks.find(function (stock) {
    return stock.defaultPurchaseCost !== null && stock.defaultPurchaseCost !== undefined;
  });
  const branchSupplierCost = selectedStocks.find(function (stock) {
    return stock.supplierCost !== null && stock.supplierCost !== undefined;
  });
  const branchEffectiveCost = selectedStocks.find(function (stock) {
    return stock.effectiveCost !== null && stock.effectiveCost !== undefined;
  });
  const branchPrice = selectedStocks.find(function (stock) {
    return stock.price !== null && stock.price !== undefined;
  });
  const selectedStoreIds = selectedStocks.map(function (stock) {
    return Number(stock.storeId);
  });
  const selectedStoreNames = product.storeIds.map(function (storeId, index) {
    return selectedStoreIds.includes(Number(storeId)) ? product.storeNames[index] : null;
  }).filter(Boolean);
  return Object.assign({}, product, {
    storeIds: selectedStoreIds,
    store_ids: selectedStoreIds,
    storeNames: selectedStoreNames,
    store_names: selectedStoreNames,
    storeName: selectedStoreNames.join(", "),
    store: selectedStoreNames.join(", "),
    price: branchPrice ? branchPrice.price : null,
    productPrice: branchPrice ? branchPrice.price : null,
    product_price: branchPrice ? branchPrice.price : null,
    cost: branchSupplierCost ? branchSupplierCost.supplierCost : null,
    supplierCost: branchSupplierCost ? branchSupplierCost.supplierCost : null,
    supplier_cost: branchSupplierCost ? branchSupplierCost.supplierCost : null,
    effectiveCost: branchEffectiveCost ? branchEffectiveCost.effectiveCost : null,
    effective_cost: branchEffectiveCost ? branchEffectiveCost.effectiveCost : null,
    inStock,
    sellableInStock,
    expiredInStock,
    damagedInStock,
    lowStock,
    optimalStock,
    defaultPurchaseCost: branchCost ? branchCost.defaultPurchaseCost : product.defaultPurchaseCost,
    default_purchase_cost: branchCost ? branchCost.defaultPurchaseCost : product.default_purchase_cost
  });
}

function mapCategoryRow(row) {
  return {
    id: row.id,
    name: row.name,
    isActive: Boolean(row.is_active),
    itemCount: Number(row.item_count || 0),
    activeItemCount: Number(row.active_item_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function listCategories(user) {
  await ensureCategoriesTable();
  const storeIds = accessibleStoreIds(user);
  const productJoinConditions = ["products.category = categories.name"];
  const params = [];
  let inventoryJoin = "";
  let itemCountExpression = "COUNT(DISTINCT products.id)";
  let activeItemCountExpression = "COUNT(DISTINCT CASE WHEN products.is_available = 1 THEN products.id END)";
  if (noStoreAccess(user)) {
    productJoinConditions.push("1 = 0");
  } else if (storeIds.length) {
    inventoryJoin =
      " LEFT JOIN product_store_inventory category_inventory " +
      "ON category_inventory.product_id = products.id " +
      "AND category_inventory.store_id IN (" + storeIds.map(() => "?").join(", ") + ") " +
      "LEFT JOIN stores category_store ON category_store.id = category_inventory.store_id AND category_store.is_active = 1";
    itemCountExpression = "COUNT(DISTINCT CASE WHEN category_store.id IS NOT NULL THEN products.id END)";
    activeItemCountExpression = "COUNT(DISTINCT CASE WHEN category_store.id IS NOT NULL AND products.is_available = 1 THEN products.id END)";
    params.push(...storeIds);
  }
  const [rows] = await pool.execute(
    `SELECT categories.id, categories.name, categories.is_active, categories.created_at, categories.updated_at,
            ${itemCountExpression} AS item_count,
            ${activeItemCountExpression} AS active_item_count
     FROM categories
     LEFT JOIN products ON ${productJoinConditions.join(" AND ")}
     ${inventoryJoin}
     WHERE categories.is_active = 1
     GROUP BY categories.id, categories.name, categories.is_active, categories.created_at, categories.updated_at
     ORDER BY categories.name ASC`,
    params
  );

  return rows.map(mapCategoryRow);
}

async function saveCategory(body) {
  await ensureCategoriesTable();
  const name = nullableText(body.name);
  if (!name) throw httpError(400, "Category name is required.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existingRows] = await connection.execute(
      `SELECT id, name, is_active
       FROM categories
       WHERE LOWER(TRIM(name)) = LOWER(?)
       ORDER BY is_active DESC, id ASC
       FOR UPDATE`,
      [name]
    );
    const activeCategory = existingRows.find(function (category) {
      return Number(category.is_active) === 1;
    });
    if (activeCategory) throw httpError(409, "A category with that name already exists.");

    const inactiveCategories = existingRows.filter(function (category) {
      return Number(category.is_active) === 0;
    });
    const inactiveCategory = inactiveCategories.find(function (category) {
      return category.name === name;
    }) || inactiveCategories[0];
    let categoryId;
    let restored = false;
    if (inactiveCategory) {
      categoryId = inactiveCategory.id;
      restored = true;
      await connection.execute(
        "UPDATE categories SET name = ?, is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [name, categoryId]
      );
    } else {
      const [result] = await connection.execute(
        `INSERT INTO categories (name)
         VALUES (?)`,
        [name]
      );
      categoryId = result.insertId;
    }

    const [rows] = await connection.execute(
      `SELECT id, name, is_active, created_at, updated_at
       FROM categories
       WHERE id = ?
       LIMIT 1`,
      [categoryId]
    );
    await connection.commit();
    const category = rows[0] || null;
    return {
      id: categoryId || null,
      category: category ? mapCategoryRow(category) : null,
      restored,
      message: restored ? "Category restored." : "Category saved."
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "A category with that name already exists.");
    throw error;
  } finally {
    connection.release();
  }
}

async function updateCategory(id, body) {
  await ensureCategoriesTable();
  const categoryId = Number(id);
  const name = nullableText(body.name);
  if (!Number.isInteger(categoryId) || categoryId <= 0) throw httpError(400, "Valid category id is required.");
  if (!name) throw httpError(400, "Category name is required.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute("SELECT name FROM categories WHERE id = ? LIMIT 1", [categoryId]);
    const category = rows[0];
    if (!category) {
      await connection.rollback();
      throw httpError(404, "Category not found.");
    }
    await connection.execute("UPDATE categories SET name = ?, is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [name, categoryId]);
    if (category.name !== name) {
      await connection.execute("UPDATE products SET category = ?, updated_at = CURRENT_TIMESTAMP WHERE category = ?", [name, category.name]);
    }
    await connection.commit();
    return { id: categoryId, message: "Category updated." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "A category with that name already exists.");
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteCategory(id) {
  await ensureCategoriesTable();
  const categoryId = Number(id);
  if (!Number.isInteger(categoryId) || categoryId <= 0) throw httpError(400, "Valid category id is required.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute("SELECT name FROM categories WHERE id = ? AND is_active = 1 LIMIT 1", [categoryId]);
    const category = rows[0];
    if (!category) {
      await connection.rollback();
      throw httpError(404, "Category not found.");
    }
    await connection.execute("UPDATE products SET category = NULL, updated_at = CURRENT_TIMESTAMP WHERE category = ?", [category.name]);
    await connection.execute("UPDATE categories SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [categoryId]);
    await connection.commit();
    return { message: "Category deleted." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

function normalizeDiscount(body) {
  const discountType = body.discountType === "amount" || body.discount_type === "amount" ? "amount" : "percentage";
  const value = nullableNumber(body.value);
  const rawStoreIds = body.storeIds === undefined ? body.store_ids : body.storeIds;
  const availableAllStores = body.availableAllStores === undefined ? body.available_all_stores : body.availableAllStores;
  return {
    name: nullableText(body.name || body.discountName),
    discountType,
    value: Math.max(0, value === null ? 0 : value),
    restrictedAccess: body.restrictedAccess || body.restricted_access ? 1 : 0,
    availableAllStores: isFalseValue(availableAllStores) ? 0 : 1,
    storeIds: normalizeStoreIds(rawStoreIds)
  };
}

function isFalseValue(value) {
  return value === false || value === 0 || value === "0" || String(value).toLowerCase() === "false";
}

function normalizeStoreIds(value) {
  const items = Array.isArray(value) ? value : String(value || "").split(",");
  return Array.from(new Set(items.map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
}

function normalizeProductName(value) {
  return String(value || "").toLowerCase().trim().replace(/\s+/g, " ");
}

function productNameTokens(value) {
  const normalized = normalizeProductName(value)
    .replace(/\bone[-\s]?fourth\b/g, "1/4")
    .replace(/\bquarter\b/g, "1/4")
    .replace(/\bkilo(?:gram)?s?\b/g, "kg")
    .replace(/\bgrams?\b/g, "g")
    .replace(/(\d+)\s*\/\s*(\d+)/g, "$1/$2")
    .replace(/250\s*g\b/g, "1/4 kg")
    .replace(/0\.25\s*kg\b/g, "1/4 kg")
    .replace(/[^\w/]+/g, " ");
  return Array.from(new Set(normalized.split(/\s+/).filter(Boolean).map(function (token) {
    if (token === "1/4") return "quarter";
    if (token === "kg" || token === "g") return token;
    return token;
  })));
}

function productNameSimilarity(a, b) {
  const aTokens = productNameTokens(a);
  const bTokens = productNameTokens(b);
  if (!aTokens.length || !bTokens.length) return 0;
  const bSet = new Set(bTokens);
  const matches = aTokens.filter(function (token) { return bSet.has(token); }).length;
  const exact = normalizeProductName(a) === normalizeProductName(b) ? 0.35 : 0;
  return Math.min(1, exact + (matches * 2 / (aTokens.length + bTokens.length)));
}

function mapDiscountRow(row) {
  const storeIds = row.store_ids ? String(row.store_ids).split(",").map(Number).filter(Boolean) : [];
  const rawStoreNames = row.store_names ? String(row.store_names).split("||") : [];
  const seenStoreIds = new Set();
  const storeNames = [];
  storeIds.forEach(function (storeId, index) {
    if (!Number.isInteger(storeId) || storeId <= 0 || seenStoreIds.has(storeId)) return;
    seenStoreIds.add(storeId);
    const storeName = String(rawStoreNames[index] || "").trim();
    if (storeName) storeNames.push(storeName);
  });

  if (!storeNames.length && rawStoreNames.length) {
    rawStoreNames.forEach(function (storeName) {
      const name = String(storeName || "").trim();
      if (name && !storeNames.includes(name)) storeNames.push(name);
    });
  }

  return {
    id: row.id,
    name: row.name,
    discountType: row.discount_type,
    discount_type: row.discount_type,
    value: row.value === null ? 0 : Number(row.value),
    restrictedAccess: Boolean(row.restricted_access),
    restricted_access: Boolean(row.restricted_access),
    availableAllStores: Boolean(row.available_all_stores),
    available_all_stores: Boolean(row.available_all_stores),
    appliesToAllStores: Boolean(row.available_all_stores),
    applies_to_all_stores: Boolean(row.available_all_stores),
    storeIds: Array.from(seenStoreIds),
    store_ids: Array.from(seenStoreIds),
    storeNames,
    store_names: storeNames,
    branches: Array.from(seenStoreIds).map(function (storeId, index) {
      return { id: storeId, name: storeNames[index] || "" };
    }).filter(function (branch) {
      return branch.name;
    }),
    storeName: row.available_all_stores ? "All Branches" : storeNames.join(", "),
    isActive: Boolean(row.is_active),
    is_active: Boolean(row.is_active),
    createdAt: row.created_at,
    created_at: row.created_at,
    updatedAt: row.updated_at,
    updated_at: row.updated_at
  };
}

async function listDiscounts(filters, user) {
  await ensureDiscountsTable();
  const storeId = Number(filters?.storeId || 0);
  const accessIds = accessibleStoreIds(user);
  if (noStoreAccess(user)) return [];
  if (Number.isInteger(storeId) && storeId > 0 && accessIds.length && !accessIds.includes(storeId)) return [];
  const values = [];
  let where = "discounts.is_active = 1";
  if (Number.isInteger(storeId) && storeId > 0) {
    where += ` AND (discounts.available_all_stores = 1 OR EXISTS (
      SELECT 1 FROM discount_stores ds_filter
      WHERE ds_filter.discount_id = discounts.id AND ds_filter.store_id = ?
    ))`;
    values.push(storeId);
  } else if (accessIds.length) {
    where += ` AND (discounts.available_all_stores = 1 OR EXISTS (
      SELECT 1 FROM discount_stores ds_filter
      WHERE ds_filter.discount_id = discounts.id AND ds_filter.store_id IN (${accessIds.map(() => "?").join(",")})
    ))`;
    values.push(...accessIds);
  }
  const [rows] = await pool.execute(
    `SELECT discounts.id, discounts.name, discounts.discount_type, discounts.value,
            discounts.restricted_access, discounts.available_all_stores, discounts.is_active,
            discounts.created_at, discounts.updated_at,
            (SELECT GROUP_CONCAT(stores.id ORDER BY stores.id SEPARATOR ',')
             FROM discount_stores
             JOIN stores ON stores.id = discount_stores.store_id
             WHERE discount_stores.discount_id = discounts.id) AS store_ids,
            (SELECT GROUP_CONCAT(stores.name ORDER BY stores.id SEPARATOR '||')
             FROM discount_stores
             JOIN stores ON stores.id = discount_stores.store_id
             WHERE discount_stores.discount_id = discounts.id) AS store_names
     FROM discounts
     WHERE ${where}
     ORDER BY discounts.updated_at DESC, discounts.id DESC`,
    values
  );
  return rows.map(mapDiscountRow);
}

async function syncDiscountStores(connection, discountId, discount) {
  if (!discountId) return;
  await connection.execute("DELETE FROM discount_stores WHERE discount_id = ?", [discountId]);
  if (discount.availableAllStores) return;
  const storeIds = Array.from(new Set((discount.storeIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  for (const storeId of storeIds) {
    await connection.execute("INSERT IGNORE INTO discount_stores (discount_id, store_id) VALUES (?, ?)", [discountId, storeId]);
  }
}

async function saveDiscount(body) {
  const discount = normalizeDiscount(body || {});
  if (!discount.name) throw httpError(400, "Discount name is required.");
  const connection = await pool.getConnection();
  try {
    await ensureDiscountsTable();
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `INSERT INTO discounts (name, discount_type, value, restricted_access, available_all_stores, is_active)
       VALUES (?, ?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE
        discount_type = VALUES(discount_type),
        value = VALUES(value),
        restricted_access = VALUES(restricted_access),
        available_all_stores = VALUES(available_all_stores),
        is_active = 1,
        updated_at = CURRENT_TIMESTAMP`,
      [discount.name, discount.discountType, discount.value, discount.restrictedAccess, discount.availableAllStores]
    );
    const [rows] = await connection.execute("SELECT id FROM discounts WHERE name = ? LIMIT 1", [discount.name]);
    const discountId = rows[0]?.id || result.insertId || null;
    await syncDiscountStores(connection, discountId, discount);
    await connection.commit();
    return { id: discountId, message: "Discount saved." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function updateDiscount(id, body) {
  await ensureDiscountsTable();
  const discountId = Number(id);
  const discount = normalizeDiscount(body || {});
  if (!Number.isInteger(discountId) || discountId <= 0) throw httpError(400, "Valid discount id is required.");
  if (!discount.name) throw httpError(400, "Discount name is required.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `UPDATE discounts
       SET name = ?, discount_type = ?, value = ?, restricted_access = ?, available_all_stores = ?, is_active = 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [discount.name, discount.discountType, discount.value, discount.restrictedAccess, discount.availableAllStores, discountId]
    );
    if (!result.affectedRows) throw httpError(404, "Discount not found.");
    await syncDiscountStores(connection, discountId, discount);
    await connection.commit();
    return { id: discountId, message: "Discount updated." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "A discount with that name already exists.");
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteDiscount(id) {
  await ensureDiscountsTable();
  const discountId = Number(id);
  if (!Number.isInteger(discountId) || discountId <= 0) throw httpError(400, "Valid discount id is required.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute("DELETE FROM discount_stores WHERE discount_id = ?", [discountId]);
    const [result] = await connection.execute("UPDATE discounts SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [discountId]);
    if (!result.affectedRows) {
      await connection.rollback();
      throw httpError(404, "Discount not found.");
    }
    await connection.commit();
    return { message: "Discount deleted." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

function normalizeProduct(body) {
  const soldBy = body.soldBy === "weight_volume" ? "weight_volume" : "each";
  const stockUnit = normalizeStockUnit(body.stockUnit, soldBy);
  const rawStoreIds = body.storeIds === undefined ? body.store_ids : body.storeIds;
  const rawAvailableAllStores = body.availableAllStores === undefined ? body.available_all_stores : body.availableAllStores;
  const rawHasVariants = body.hasVariants === undefined ? body.has_variants : body.hasVariants;
  const rawPerStoreSellingPrice = body.perStoreSellingPrice ?? body.per_store_selling_price ??
    body.perBranchSellingPrice ?? body.per_branch_selling_price;
  const variantsProvided = body.hasVariants !== undefined || body.has_variants !== undefined || Array.isArray(body.variants);
  const variants = normalizeProductVariants(body.variants);
  const autoGenerateBarcode = isTrueValue(body.autoGenerateBarcode || body.auto_generate_barcode);
  const barcode = nullableText(body.barcode);
  const barcodeSource = normalizeBarcodeSource(body.barcodeSource || body.barcode_source, barcode, autoGenerateBarcode);
  const hasVariants = isTrueValue(rawHasVariants) || variants.length > 0;
  return {
    name: nullableText(body.name),
    category: nullableText(body.category === "No category" ? "" : body.category),
    expirationDate: nullableText(body.expirationDate),
    description: nullableText(body.description),
    price: hasVariants && variants.length ? variants[0].price : nullableNumber(body.price),
    cost: nullableNumber(body.cost),
    productCode: nullableText(body.productCode),
    barcode,
    barcodeSource,
    barcodeGeneratedAt: normalizeBarcodeGeneratedAt(body.barcodeGeneratedAt || body.barcode_generated_at, barcodeSource, autoGenerateBarcode),
    autoGenerateBarcode,
    soldBy,
    isAvailable: body.isAvailable === false ? 0 : 1,
    availableAllStores: isTrueValue(rawAvailableAllStores) ? 1 : 0,
    variantConversionConfirmed: isTrueValue(body.variantConversionConfirmed || body.variant_conversion_confirmed),
    variantConversionSummary: normalizeVariantConversionSummary(body.variantConversionSummary || body.variant_conversion_summary),
    existingBatchSnapshots: normalizeExistingBatchSnapshots(body.existingBatchSnapshots || body.existing_batch_snapshots),
    perStoreSellingPrice: isTrueValue(rawPerStoreSellingPrice),
    hasVariants,
    variantsProvided,
    variants,
    storeIds: normalizeStoreIds(rawStoreIds),
    storeStocks: normalizeStoreStocks(body.storeStocks || body.store_stocks),
    initialBatches: normalizeInitialBatches(body.initialBatches || body.initial_batches),
    isComposite: body.isComposite ? 1 : 0,
    trackStock: body.trackStock ? 1 : 0,
    inStock: soldBy === "weight_volume" ? decimalNumber(body.inStock) : intNumber(body.inStock),
    lowStock: soldBy === "weight_volume" ? decimalNumber(body.lowStock) : intNumber(body.lowStock),
    optimalStock: soldBy === "weight_volume" ? decimalNumber(body.optimalStock) : intNumber(body.optimalStock),
    stockUnit,
    primarySupplier: nullableText(body.primarySupplier === "No supplier" ? "" : body.primarySupplier),
    defaultPurchaseCost: nullableNumber(body.defaultPurchaseCost),
    offBrand: nullableText(body.offBrand),
    offQuantity: nullableText(body.offQuantity),
    offImageUrl: nullableText(body.offImageUrl),
    offRaw: body.offRaw || null
  };
}

function normalizeProductVariants(value) {
  if (!Array.isArray(value)) return [];
  return value.map(function (entry) {
    const rawId = entry && entry.id;
    const id = rawId === undefined || rawId === null || String(rawId).trim() === ""
      ? null
      : Number(rawId);
    return {
      id,
      name: nullableText(entry && (entry.name ?? entry.variantName ?? entry.variant_name)),
      barcode: nullableText(entry && entry.barcode),
      price: nullableNumber(entry && (entry.price ?? entry.sellingPrice ?? entry.selling_price)),
      storeStocks: normalizeVariantStoreStocks(entry && (
        entry.storeStocks ?? entry.store_stocks ?? entry.stocks
      ))
    };
  });
}

function normalizeVariantStoreStocks(value) {
  const entries = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? Object.keys(value).map(function (storeId) {
        return { storeId: storeId, inStock: value[storeId] };
      })
      : [];
  const stocks = new Map();
  entries.forEach(function (entry) {
    const storeId = Number(entry && (entry.storeId ?? entry.store_id));
    if (!Number.isInteger(storeId) || storeId <= 0) return;
    const rawStock = entry.inStock ?? entry.in_stock ?? entry.quantity ?? 0;
    const stockText = String(rawStock).trim();
    const inStock = stockText ? Number(stockText) : 0;
    const rawAvailability = entry.isAvailable ?? entry.is_available;
    const stock = { storeId, inStock };
    if (rawAvailability !== undefined && rawAvailability !== null) {
      stock.isAvailable = isTrueValue(rawAvailability);
    }
    const rawSellingPrice = entry.sellingPrice ?? entry.selling_price;
    if (rawSellingPrice !== undefined && rawSellingPrice !== null && String(rawSellingPrice).trim() !== "") {
      stock.sellingPrice = Number(rawSellingPrice);
    }
    stocks.set(storeId, stock);
  });
  return Array.from(stocks.values());
}

function validateProductVariants(product, storeIds) {
  if (!product.hasVariants) return;
  if (!product.variants.length) throw httpError(400, "Add at least one product variant.");
  const selectedStoreIds = new Set((storeIds || []).map(Number));
  const names = new Set();
  product.variants.forEach(function (variant) {
    if (variant.id !== null && (!Number.isInteger(variant.id) || variant.id <= 0)) {
      throw httpError(400, "Invalid product variant id.");
    }
    if (!variant.name || variant.name.length > 180) {
      throw httpError(400, "Each product variant needs a name up to 180 characters.");
    }
    const normalizedName = variant.name.toLowerCase();
    if (names.has(normalizedName)) throw httpError(400, "Product variant names must be unique.");
    names.add(normalizedName);
    if (variant.barcode && variant.barcode.length > 80) {
      throw httpError(400, "Variant barcode cannot exceed 80 characters.");
    }
    if (variant.price === null || variant.price < 0) {
      throw httpError(400, "Each product variant needs a valid selling price.");
    }
    variant.storeStocks.forEach(function (stock) {
      if (!selectedStoreIds.has(Number(stock.storeId))) {
        throw httpError(400, "Variant stock can only be assigned to branches selected for this item.");
      }
      if (!Number.isFinite(stock.inStock) || stock.inStock < 0) {
        throw httpError(400, "Variant stock quantities must be zero or greater.");
      }
      if (stock.sellingPrice !== undefined && stock.sellingPrice !== null &&
          (!Number.isFinite(stock.sellingPrice) || stock.sellingPrice < 0)) {
        throw httpError(400, "Variant branch selling prices must be zero or greater.");
      }
    });
  });
}

function validateVariantConversionReadiness(existingProduct, product) {
  const alreadyHasVariants = Boolean(Number(existingProduct && existingProduct.has_variants));
  if (!alreadyHasVariants && product && product.hasVariants) {
    if (!product.variantConversionConfirmed) {
      throw httpError(409, "Confirm the stock reconciliation preview before converting this item.");
    }
  }
  if (alreadyHasVariants && product && !product.hasVariants) {
    throw httpError(
      409,
      "This item cannot be converted back to a regular product until variant stock, batch history, and sales records are safely reconciled. No inventory or batch records were changed."
    );
  }
}

function applyVariantStockTotals(product, storeIds) {
  if (!product.hasVariants) return;
  const existingStocks = new Map(product.storeStocks.map(function (stock) {
    return [Number(stock.storeId), stock];
  }));
  product.storeStocks = (storeIds || []).map(function (storeId) {
    const stock = existingStocks.get(Number(storeId)) || {
      storeId: Number(storeId),
      inStock: 0,
      lowStock: product.lowStock,
      optimalStock: product.optimalStock,
      price: product.price,
      supplierCost: product.cost,
      defaultPurchaseCost: product.defaultPurchaseCost
    };
    stock.inStock = product.variants.reduce(function (total, variant) {
      const variantStock = variant.storeStocks.find(function (item) {
        return Number(item.storeId) === Number(storeId);
      });
      return total + (variantStock ? Number(variantStock.inStock || 0) : 0);
    }, 0);
    return stock;
  });
  product.inStock = product.storeStocks.reduce(function (total, stock) {
    return total + Number(stock.inStock || 0);
  }, 0);
}

function normalizeBarcodeSource(value, barcode, autoGenerateBarcode) {
  if (autoGenerateBarcode) return "system_generated";
  const source = nullableText(value);
  if (source === "system_generated" || source === "manufacturer") return source;
  return barcode ? "manufacturer" : null;
}

function normalizeBarcodeGeneratedAt(value, barcodeSource, autoGenerateBarcode) {
  const existing = nullableText(value);
  if (existing) return existing;
  return barcodeSource === "system_generated" || autoGenerateBarcode ? new Date() : null;
}

function isTrueValue(value) {
  return value === true || value === 1 || value === "1" || String(value).toLowerCase() === "true";
}

function productAvailabilityValue(product) {
  if (!product || product.isAvailable === undefined || product.isAvailable === null) return 1;
  return isTrueValue(product.isAvailable) ? 1 : 0;
}

function normalizeStoreStocks(value) {
  if (!Array.isArray(value)) return [];
  const stocks = new Map();
  value.forEach(function (entry) {
    const storeId = Number(entry && (entry.storeId || entry.store_id));
    if (!Number.isInteger(storeId) || storeId <= 0) return;
    stocks.set(storeId, {
      storeId,
      inStock: decimalNumber(entry.inStock ?? entry.in_stock ?? 0),
      lowStock: decimalNumber(entry.lowStock ?? entry.low_stock ?? 0),
      optimalStock: decimalNumber(entry.optimalStock ?? entry.optimal_stock ?? 0),
      price: nullableNumber(entry.price),
      supplierCost: nullableNumber(entry.supplierCost ?? entry.supplier_cost ?? entry.cost),
      defaultPurchaseCost: nullableNumber(entry.defaultPurchaseCost ?? entry.default_purchase_cost)
    });
  });
  return Array.from(stocks.values());
}

function normalizeInitialBatches(value) {
  if (!Array.isArray(value)) return [];
  return value.map(function (entry) {
    const rawQuantity = entry && (entry.quantity ?? entry.quantityReceived ?? entry.quantity_received);
    const rawUnitCost = entry && (entry.unitCost ?? entry.unit_cost);
    const rawSupplierId = entry && (entry.supplierId ?? entry.supplier_id);
    return {
      storeId: Number(entry && (entry.storeId ?? entry.store_id)),
      quantity: rawQuantity === null || rawQuantity === undefined || String(rawQuantity).trim() === ""
        ? null
        : Number(rawQuantity),
      unitCost: rawUnitCost === null || rawUnitCost === undefined || String(rawUnitCost).trim() === ""
        ? null
        : Number(rawUnitCost),
      expirationDate: nullableText(entry && (entry.expirationDate ?? entry.expiration_date)),
      sourceType: nullableText(entry && (entry.sourceType ?? entry.source_type)),
      sourceReference: nullableText(entry && (entry.sourceReference ?? entry.source_reference)),
      variantName: nullableText(entry && (entry.variantName ?? entry.variant_name)),
      supplierId: rawSupplierId === null || rawSupplierId === undefined || String(rawSupplierId).trim() === ""
        ? null
        : Number(rawSupplierId)
    };
  });
}

function normalizeVariantConversionSummary(value) {
  if (!Array.isArray(value)) return [];
  return value.map(function (entry) {
    return {
      storeId: Number(entry && (entry.storeId ?? entry.store_id)),
      existingStock: Number(entry && (entry.existingStock ?? entry.existing_stock)),
      actualStock: Number(entry && (entry.actualStock ?? entry.actual_stock)),
      adjustment: Number(entry && (entry.adjustment ?? entry.difference))
    };
  });
}

function normalizeExistingBatchSnapshots(value) {
  if (!Array.isArray(value)) return [];
  return value.map(function (entry) {
    return {
      batchId: Number(entry && (entry.batchId ?? entry.batch_id)),
      storeId: Number(entry && (entry.storeId ?? entry.store_id)),
      recordedQuantity: Number(entry && (entry.recordedQuantity ?? entry.recorded_quantity))
    };
  });
}

function validateProductInitialBatches(product, targetStoreIds) {
  const allowedStoreIds = new Set((targetStoreIds || []).map(Number));
  const variantNames = new Set((product.variants || []).map(function (variant) {
    return String(variant.name || "").trim().toLowerCase();
  }));
  const stockByStoreId = new Map(product.storeStocks.map(function (stock) {
    return [Number(stock.storeId), stock];
  }));
  product.storeStocks.forEach(function (stock) {
    if (!Number.isFinite(Number(stock.inStock)) || Number(stock.inStock) > MAX_STOCK_QUANTITY) {
      throw httpError(400, "Branch stock quantity cannot exceed 999,999,999.999.");
    }
  });
  if (!product.initialBatches.length) {
    const totalStock = product.storeStocks.length
      ? product.storeStocks.reduce(function (total, stock) {
        return total + Number(stock.inStock || 0);
      }, 0)
      : Number(product.inStock || 0);
    if (totalStock > MAX_STOCK_QUANTITY) {
      throw httpError(400, "Combined stock across branches cannot exceed 999,999,999.999.");
    }
    if (product.storeStocks.length) product.inStock = totalStock;
    return;
  }
  const totalsByStoreId = new Map();
  product.initialBatches.forEach(function (batch) {
    if (!Number.isInteger(batch.storeId) || batch.storeId <= 0 || !allowedStoreIds.has(batch.storeId)) {
      throw httpError(400, "Each opening stock batch must belong to a selected branch.");
    }
    if (!stockByStoreId.has(batch.storeId)) {
      throw httpError(400, "Add a branch stock row before entering its opening batches.");
    }
    if (product.hasVariants) {
      if (!batch.variantName || !variantNames.has(batch.variantName.trim().toLowerCase())) {
        throw httpError(400, "Each opening stock batch must belong to a valid product variant.");
      }
      const variant = product.variants.find(function (entry) {
        return String(entry.name || "").trim().toLowerCase() === batch.variantName.trim().toLowerCase();
      });
      const variantStock = variant && variant.storeStocks.find(function (stock) {
        return Number(stock.storeId) === Number(batch.storeId);
      });
      if (!variantStock) {
        throw httpError(400, "Opening stock batches can only be added for variants registered in the selected branch.");
      }
    } else if (batch.variantName) {
      throw httpError(400, "Variant opening batches require variants to be enabled.");
    }
    if (!Number.isFinite(batch.quantity) || batch.quantity <= 0 || batch.quantity > MAX_STOCK_QUANTITY ||
        (product.soldBy !== "weight_volume" && !Number.isInteger(batch.quantity))) {
      throw httpError(400, "Batch quantity must be positive, valid, and no greater than 999,999,999.999.");
    }
    if (!Number.isFinite(batch.unitCost) || batch.unitCost < 0) {
      throw httpError(400, "Batch cost must be a valid amount.");
    }
    if (batch.expirationDate) {
      const date = new Date(batch.expirationDate + "T00:00:00.000Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(batch.expirationDate) ||
          Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== batch.expirationDate) {
        throw httpError(400, "Enter a valid batch expiration date.");
      }
    }
    if (!["supplier", "local_grocery"].includes(batch.sourceType)) {
      throw httpError(400, "Choose a purchase source for each opening batch.");
    }
    if (batch.sourceType === "supplier" &&
        (!Number.isInteger(batch.supplierId) || batch.supplierId <= 0)) {
      throw httpError(400, "Select a registered supplier for each supplier batch.");
    }
    if (batch.sourceType === "local_grocery" &&
        (!batch.sourceReference || batch.sourceReference.length > 80)) {
      throw httpError(400, "Enter a purchase location of no more than 80 characters for each local batch.");
    }
    const storeTotal = (totalsByStoreId.get(batch.storeId) || 0) + batch.quantity;
    if (storeTotal > MAX_STOCK_QUANTITY) {
      throw httpError(400, "Combined opening batches for a branch cannot exceed 999,999,999.999.");
    }
    totalsByStoreId.set(batch.storeId, storeTotal);
  });
  totalsByStoreId.forEach(function (total, storeId) {
    stockByStoreId.get(storeId).inStock = Math.round(total * 1000) / 1000;
  });
  product.inStock = product.storeStocks.reduce(function (total, stock) {
    return total + Number(stock.inStock || 0);
  }, 0);
  if (product.inStock > MAX_STOCK_QUANTITY) {
    throw httpError(400, "Combined stock across branches cannot exceed 999,999,999.999.");
  }
}

function applyVariantBatchTotals(product, storeIds) {
  if (!product.hasVariants) return;
  const totals = new Map();
  (product.initialBatches || []).forEach(function (batch) {
    const key = String(batch.variantName || "").trim().toLowerCase() + ":" + Number(batch.storeId);
    totals.set(key, (totals.get(key) || 0) + Number(batch.quantity || 0));
  });
  product.variants.forEach(function (variant) {
    const existingStocks = new Map((variant.storeStocks || []).map(function (stock) {
      return [Number(stock.storeId), stock];
    }));
    variant.storeStocks = (storeIds || []).map(function (storeId) {
      const branchId = Number(storeId);
      const stock = existingStocks.get(branchId) || { storeId: branchId };
      stock.inStock = Math.round((totals.get(String(variant.name || "").trim().toLowerCase() + ":" + branchId) || 0) * 1000) / 1000;
      return stock;
    });
  });
}

async function validateInitialBatchSuppliers(connection, batches) {
  const supplierIds = Array.from(new Set((batches || []).filter(function (batch) {
    return batch.sourceType === "supplier";
  }).map(function (batch) {
    return batch.supplierId;
  })));
  if (!supplierIds.length) return;

  const placeholders = supplierIds.map(function () { return "?"; }).join(", ");
  const [rows] = await connection.execute(
    "SELECT id, name FROM suppliers WHERE is_active = 1 AND id IN (" + placeholders + ") FOR UPDATE",
    supplierIds
  );
  const suppliersById = new Map(rows.map(function (row) {
    return [Number(row.id), row];
  }));
  for (const batch of batches || []) {
    if (batch.sourceType !== "supplier") continue;
    const supplier = suppliersById.get(batch.supplierId);
    if (!supplier) {
      throw httpError(400, "Select an active registered supplier for each supplier batch.");
    }
    batch.sourceReference = String(supplier.name).slice(0, 80);
  }
}

function applyNewVariantBatchTotals(product) {
  const totals = new Map();
  (product.initialBatches || []).forEach(function (batch) {
    const key = String(batch.variantName || "").trim().toLowerCase() + ":" + Number(batch.storeId);
    totals.set(key, (totals.get(key) || 0) + Number(batch.quantity || 0));
  });
  product.variants.forEach(function (variant) {
    const stocksByStore = new Map((variant.storeStocks || []).map(function (stock) {
      return [Number(stock.storeId), stock];
    }));
    totals.forEach(function (quantity, key) {
      const separatorIndex = key.lastIndexOf(":");
      if (key.slice(0, separatorIndex) !== String(variant.name || "").trim().toLowerCase()) return;
      const storeId = Number(key.slice(separatorIndex + 1));
      const stock = stocksByStore.get(storeId) || { storeId: storeId };
      stock.inStock = roundStock(quantity);
      stocksByStore.set(storeId, stock);
    });
    variant.storeStocks = Array.from(stocksByStore.values());
  });
}

async function validateNewVariantBatchInventory(connection, productId, product) {
  const [variantRows] = await connection.execute(
    "SELECT id FROM product_variants WHERE product_id = ? FOR UPDATE",
    [productId]
  );
  const existingVariantIds = new Set(variantRows.map(function (row) {
    return Number(row.id);
  }));
  for (const batch of product.initialBatches || []) {
    const variant = product.variants.find(function (entry) {
      return String(entry.name || "").trim().toLowerCase() === String(batch.variantName || "").trim().toLowerCase();
    });
    if (!variant) throw httpError(400, "Each opening stock batch must belong to a valid product variant.");
    if (variant.id !== null && !existingVariantIds.has(Number(variant.id))) {
      throw httpError(400, "A product variant does not belong to this item.");
    }
    const stock = variant.storeStocks.find(function (entry) {
      return Number(entry.storeId) === Number(batch.storeId);
    });
    if (!stock) {
      throw httpError(400, "Opening stock batches can only be added for variants registered in the selected branch.");
    }
    if (variant.id === null) continue;

    const [stockRows] = await connection.execute(
      `SELECT in_stock
       FROM product_variant_store_inventory
       WHERE variant_id = ? AND store_id = ?
       FOR UPDATE`,
      [variant.id, batch.storeId]
    );
    const [batchRows] = await connection.execute(
      `SELECT id
       FROM inventory_batches
       WHERE product_id = ? AND variant_id = ? AND store_id = ?
       LIMIT 1
       FOR UPDATE`,
      [productId, variant.id, batch.storeId]
    );
    if (Number(stockRows[0] && stockRows[0].in_stock || 0) > 0 || batchRows.length) {
      throw httpError(409, "This variant already has stock or batch history in the selected branch. Use Inventory Management for existing inventory.");
    }
  }
}

async function persistNewVariantBatchStocks(connection, product) {
  const totals = new Map();
  (product.initialBatches || []).forEach(function (batch) {
    const variant = product.variants.find(function (entry) {
      return String(entry.name || "").trim().toLowerCase() === String(batch.variantName || "").trim().toLowerCase();
    });
    if (!variant || !variant.id) throw httpError(409, "An opening stock batch refers to a product variant that could not be saved.");
    const key = Number(variant.id) + ":" + Number(batch.storeId);
    totals.set(key, (totals.get(key) || 0) + Number(batch.quantity || 0));
  });
  for (const [key, quantity] of totals.entries()) {
    const parts = key.split(":");
    const variantId = Number(parts[0]);
    const storeId = Number(parts[1]);
    const total = roundStock(quantity);
    const [result] = await connection.execute(
      `UPDATE product_variant_store_inventory
       SET in_stock = ?, updated_at = CURRENT_TIMESTAMP
       WHERE variant_id = ? AND store_id = ? AND in_stock = 0`,
      [total, variantId, storeId]
    );
    if (Number(result.affectedRows || 0) > 0) continue;
    const [rows] = await connection.execute(
      `SELECT in_stock
       FROM product_variant_store_inventory
       WHERE variant_id = ? AND store_id = ?
       FOR UPDATE`,
      [variantId, storeId]
    );
    if (!rows.length || roundStock(rows[0].in_stock) !== total) {
      throw httpError(409, "Variant stock changed while opening batches were being saved. Reload the item and try again.");
    }
  }
}

function applyInitialBatchCostDefaults(product) {
  if (!product.initialBatches.length) return;
  const costByStoreId = new Map();
  let totalQuantity = 0;
  let totalCost = 0;
  product.initialBatches.forEach(function (batch) {
    const quantity = Number(batch.quantity || 0);
    const cost = Number(batch.unitCost || 0);
    const storeId = Number(batch.storeId);
    const current = costByStoreId.get(storeId) || { quantity: 0, cost: 0 };
    current.quantity += quantity;
    current.cost += quantity * cost;
    costByStoreId.set(storeId, current);
    totalQuantity += quantity;
    totalCost += quantity * cost;
  });
  product.storeStocks.forEach(function (stock) {
    const batchCost = costByStoreId.get(Number(stock.storeId));
    if (stock.defaultPurchaseCost === null && batchCost && batchCost.quantity > 0) {
      stock.defaultPurchaseCost = Math.round(batchCost.cost / batchCost.quantity * 100) / 100;
    }
  });
  if (product.defaultPurchaseCost === null && totalQuantity > 0) {
    product.defaultPurchaseCost = Math.round(totalCost / totalQuantity * 100) / 100;
  }
}

function validateProductPricing(product, hasExistingBatchCosts) {
  if (product.price === null || product.price === undefined) {
    throw httpError(400, "Selling Price is required.");
  }
  if (product.perStoreSellingPrice) return;
  const initialBatches = Array.isArray(product.initialBatches) ? product.initialBatches : [];
  const hasOpeningBatchCosts = Boolean(hasExistingBatchCosts) || (initialBatches.length > 0 && initialBatches.every(function (batch) {
    const unitCost = batch && batch.unitCost;
    return unitCost !== null && unitCost !== undefined && String(unitCost).trim() !== "" &&
      Number.isFinite(Number(unitCost)) && Number(unitCost) >= 0;
  }));
  if (product.primarySupplier) {
    if ((product.cost === null || product.cost === undefined) && !hasOpeningBatchCosts) {
      throw httpError(400, "Supplier Cost is required when a primary supplier is selected.");
    }
    return;
  }
  const hasManualPurchaseCost = product.defaultPurchaseCost !== null && product.defaultPurchaseCost !== undefined;
  const hasBranchManualPurchaseCost = product.storeStocks.some(function (stock) {
    return stock.defaultPurchaseCost !== null && stock.defaultPurchaseCost !== undefined;
  });
  if (!hasManualPurchaseCost && !hasBranchManualPurchaseCost && !hasOpeningBatchCosts) {
    throw httpError(400, "Manual Purchase Cost is required when no primary supplier is selected.");
  }
}

function normalizeStockUnit(value, soldBy) {
  if (soldBy !== "weight_volume") return "pcs";
  const unit = String(value || "kg").trim();
  return ["g", "kg", "mL", "L"].includes(unit) ? unit : "kg";
}

function requiresBranchInitialStock(product) {
  if (product.storeStocks.length) return false;
  return Number(product.inStock || 0) > 0 &&
    (product.availableAllStores || !Array.isArray(product.storeIds) || product.storeIds.length !== 1);
}

function applyUserStoreAccess(product, user) {
  if (!isRestrictedUser(user)) return product;
  const allowedIds = accessibleStoreIds(user);
  if (!allowedIds.length) throw httpError(403, "No branch access is assigned to this account.");

  if (allowedIds.length === 1) {
    product.availableAllStores = 0;
    product.storeIds = allowedIds.slice();
    return product;
  }

  if (product.availableAllStores) {
    throw httpError(403, "Select only branches assigned to your manager account.");
  }

  const requestedIds = Array.from(new Set((product.storeIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  if (!requestedIds.length) throw httpError(400, "Select at least one branch.");

  const forbiddenIds = requestedIds.filter(function (id) {
    return !allowedIds.includes(id);
  });
  if (forbiddenIds.length) throw httpError(403, "You cannot assign items to branches outside your access.");

  product.storeIds = requestedIds;
  return product;
}

async function assertProductStoreAccess(connection, productId, user) {
  if (!isRestrictedUser(user)) return;
  const allowedIds = accessibleStoreIds(user);
  if (!allowedIds.length) throw httpError(403, "No branch access is assigned to this account.");

  const [rows] = await connection.query(
    `SELECT products.id
     FROM products
     WHERE products.id = ?
       AND EXISTS (
         SELECT 1
         FROM product_store_inventory
         WHERE product_store_inventory.product_id = products.id
           AND product_store_inventory.store_id IN (?)
       )
     LIMIT 1`,
    [productId, allowedIds]
  );
  if (!rows.length) throw httpError(403, "You cannot access products outside your assigned branches.");
}

async function listProductConversionBatches(id, user, options) {
  const productId = Number(id);
  if (!Number.isInteger(productId) || productId <= 0) throw httpError(400, "Valid item id is required.");
  if (noStoreAccess(user)) throw httpError(403, "No branch access is assigned to this account.");
  await ensureProductStoreAvailability();
  await ensureProductVariantTables();
  await ensureInventoryBatchTables();
  const connection = await pool.getConnection();
  try {
    await assertProductStoreAccess(connection, productId, user);
    const [rows] = await connection.execute(
      `SELECT batches.id, batches.store_id, stores.name AS store_name,
              variants.variant_name,
              batches.variant_id, batches.quantity_remaining, batches.unit_cost,
              batches.expiration_date, batches.stock_condition, batches.source_type,
              batches.source_reference, batches.supplier_id, suppliers.name AS supplier_name,
              COALESCE(batches.received_at, batches.created_at) AS received_at
       FROM inventory_batches AS batches
       LEFT JOIN stores ON stores.id = batches.store_id
       LEFT JOIN product_variants AS variants ON variants.id = batches.variant_id
       LEFT JOIN suppliers ON suppliers.id = batches.supplier_id
       WHERE batches.product_id = ?
         AND (batches.quantity_remaining > 0 OR (batches.variant_id IS NOT NULL AND ? = 1))
       ORDER BY batches.store_id ASC, batches.expiration_date ASC, batches.id ASC`,
      [productId, options && options.displayOnly ? 1 : 0]
    );
    const allowedStoreIds = accessibleStoreIds(user);
    const inaccessibleRows = allowedStoreIds.length && rows.some(function (row) {
      return !allowedStoreIds.includes(Number(row.store_id));
    });
    if (inaccessibleRows && !(options && options.displayOnly)) {
      throw httpError(403, "Every branch with remaining batches must be accessible to complete this conversion.");
    }
    const visibleRows = inaccessibleRows
      ? rows.filter(function (row) { return allowedStoreIds.includes(Number(row.store_id)); })
      : rows;
    return {
      batches: visibleRows.map(function (row) {
        return {
          batchId: Number(row.id),
          storeId: Number(row.store_id),
          storeName: row.store_name || "",
          variantId: row.variant_id === null ? null : Number(row.variant_id),
          variantName: row.variant_name || "",
          quantityRemaining: Number(row.quantity_remaining),
          unitCost: Number(row.unit_cost || 0),
          expirationDate: formatDateOnly(row.expiration_date),
          stockCondition: row.stock_condition || "sellable",
          sourceType: row.source_type || "",
          sourceReference: row.source_reference || "",
          supplierId: row.supplier_id === null ? null : Number(row.supplier_id),
          supplierName: row.supplier_name || "",
          receivedAt: row.received_at
        };
      })
    };
  } finally {
    connection.release();
  }
}

async function resolveProductId(connection, insertId, product) {
  if (insertId) return insertId;
  if (product.barcode) {
    const [rows] = await connection.execute("SELECT id FROM products WHERE barcode = ? LIMIT 1", [product.barcode]);
    if (rows[0]) return rows[0].id;
  }
  const [rows] = await connection.execute(
    "SELECT id FROM products WHERE name = ? ORDER BY updated_at DESC, id DESC LIMIT 1",
    [product.name]
  );
  return rows[0]?.id || null;
}

function productTargetStoreIds(product, user) {
  const ids = [];
  if (Array.isArray(product.storeStocks)) {
    product.storeStocks.forEach(function (stock) {
      const storeId = Number(stock && stock.storeId);
      if (Number.isInteger(storeId) && storeId > 0) ids.push(storeId);
    });
  }
  if (!product.availableAllStores && Array.isArray(product.storeIds)) {
    product.storeIds.forEach(function (id) {
      const storeId = Number(id);
      if (Number.isInteger(storeId) && storeId > 0) ids.push(storeId);
    });
  }
  return Array.from(new Set(ids));
}

async function resolveProductTargetStoreIds(connection, product, user) {
  const explicitIds = productTargetStoreIds(product, user);
  if (explicitIds.length) {
    for (const storeId of explicitIds) {
      await assertActiveBranch(storeId, { connection });
    }
    return explicitIds;
  }
  if (!product.availableAllStores) return explicitIds;
  const [rows] = await connection.execute("SELECT id FROM stores WHERE is_active = 1 ORDER BY id ASC");
  return rows.map(function (row) {
    return Number(row.id);
  }).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  });
}

async function findExistingProductForRegistration(connection, product) {
  if (product.autoGenerateBarcode) return null;
  const clauses = [];
  const params = [];
  if (product.barcode) {
    clauses.push("barcode = ?");
    params.push(product.barcode);
  }
  if (product.productCode) {
    clauses.push("product_code = ?");
    params.push(product.productCode);
  }
  if (product.name && !product.autoGenerateBarcode) {
    clauses.push("LOWER(name) = LOWER(?)");
    params.push(product.name);
  }
  if (!clauses.length) return null;
  const [rows] = await connection.execute(
    `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost, has_variants
     FROM products
     WHERE ${clauses.join(" OR ")}
     ORDER BY
       CASE
         WHEN barcode IS NOT NULL AND barcode = ? THEN 0
         WHEN product_code IS NOT NULL AND product_code = ? THEN 1
         ELSE 2
       END,
       updated_at DESC,
       id DESC
     LIMIT 1`,
    params.concat([product.barcode || "", product.productCode || ""])
  );
  return rows[0] || null;
}

async function findProductRegisteredInTargetBranches(connection, product, targetStoreIds) {
  const normalizedName = String(product && product.name || "").trim();
  const normalizedBarcode = nullableText(product && product.barcode);
  const normalizedProductCode = nullableText(product && product.productCode);
  const storeIds = Array.from(new Set((targetStoreIds || []).map(Number).filter(function (storeId) {
    return Number.isInteger(storeId) && storeId > 0;
  })));
  if ((!normalizedName && !normalizedBarcode && !normalizedProductCode) || !storeIds.length) return null;

  const clauses = [];
  const params = [];
  if (normalizedName) {
    clauses.push("LOWER(products.name) = LOWER(?)");
    params.push(normalizedName);
  }
  if (normalizedBarcode) {
    clauses.push("(products.barcode = ? OR products.product_code = ?)");
    params.push(normalizedBarcode, normalizedBarcode);
  }
  if (normalizedProductCode) {
    clauses.push("(products.product_code = ? OR products.barcode = ?)");
    params.push(normalizedProductCode, normalizedProductCode);
  }

  const [rows] = await connection.query(
    `SELECT products.id, products.name
     FROM products
     JOIN product_store_inventory ON product_store_inventory.product_id = products.id
     WHERE (${clauses.join(" OR ")})
       AND product_store_inventory.store_id IN (?)
     ORDER BY products.updated_at DESC, products.id DESC
     LIMIT 1
     FOR UPDATE`,
    params.concat([storeIds])
  );
  return rows[0] || null;
}

async function findSimilarProducts(body, user) {
  await ensureProductStoreAvailability();
  const product = applyUserStoreAccess(normalizeProduct(body || {}), user);
  if (!product.name) throw httpError(400, "Item name is required.");
  const [rows] = await pool.query(
    `SELECT id, name, category, price, product_code, barcode, barcode_source, barcode_generated_at,
            created_at, updated_at,
            (SELECT GROUP_CONCAT(DISTINCT stores.id ORDER BY stores.id SEPARATOR ',')
             FROM product_store_inventory
             JOIN stores ON stores.id = product_store_inventory.store_id
             WHERE product_store_inventory.product_id = products.id) AS store_ids,
            (SELECT GROUP_CONCAT(DISTINCT stores.name ORDER BY stores.id SEPARATOR '||')
             FROM product_store_inventory
             JOIN stores ON stores.id = product_store_inventory.store_id
             WHERE product_store_inventory.product_id = products.id) AS store_names
     FROM products
     WHERE barcode IS NOT NULL AND barcode <> ''
     ORDER BY updated_at DESC, id DESC
     LIMIT 250`
  );
  const targetStoreIds = await resolveProductTargetStoreIds(pool, product, user);
  const candidates = rows.map(function (row) {
    const score = productNameSimilarity(product.name, row.name);
    return {
      id: row.id,
      name: row.name,
      productName: row.name,
      category: row.category,
      price: row.price === null ? null : Number(row.price),
      barcode: row.barcode,
      barcodeSource: row.barcode_source,
      barcode_source: row.barcode_source,
      score,
      storeIds: row.store_ids ? String(row.store_ids).split(",").map(Number).filter(Boolean) : [],
      storeNames: row.store_names ? String(row.store_names).split("||") : []
    };
  }).filter(function (candidate) {
    if (targetStoreIds.length && targetStoreIds.every(function (storeId) {
      return candidate.storeIds.includes(Number(storeId));
    })) return false;
    return candidate.score >= 0.58;
  }).sort(function (a, b) {
    return b.score - a.score;
  }).slice(0, 5);
  return { products: candidates, candidates };
}

function branchStockForProduct(product, storeId) {
  const explicit = (product.storeStocks || []).find(function (stock) {
    return Number(stock.storeId) === Number(storeId);
  });
  if (explicit) return explicit;
  const singleStore = productTargetStoreIds(product, null).length === 1;
  return {
    storeId,
    price: product.price,
    supplierCost: product.cost,
    inStock: singleStore ? product.inStock : 0,
    lowStock: product.lowStock,
    optimalStock: product.optimalStock,
    defaultPurchaseCost: product.defaultPurchaseCost
  };
}

async function registerExistingProductToBranches(connection, existingProduct, product, targetStoreIds, user) {
  if (!targetStoreIds.length) {
    throw httpError(400, "Select the branch where this item should be registered.");
  }
  const [registeredRows] = await connection.query(
    "SELECT store_id FROM product_store_inventory WHERE product_id = ? AND store_id IN (?) FOR UPDATE",
    [existingProduct.id, targetStoreIds]
  );
  const registeredIds = new Set(registeredRows.map(function (row) { return Number(row.store_id); }));
  const missingIds = targetStoreIds.filter(function (storeId) {
    return !registeredIds.has(Number(storeId));
  });
  if (registeredRows.length) {
    throw httpError(409, "Item already registered in this branch. Use Stock Adjustment to update inventory.");
  }

  const branchStocks = missingIds.map(function (storeId) {
    return branchStockForProduct(product, storeId);
  });
  for (const stock of branchStocks) {
    await connection.execute(
      `INSERT INTO product_store_inventory
       (product_id, store_id, in_stock, low_stock, optimal_stock, price, supplier_cost, default_purchase_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [existingProduct.id, stock.storeId, stock.inStock, stock.lowStock, stock.optimalStock, stock.price, stock.supplierCost, stock.defaultPurchaseCost]
    );
  }
  for (const storeId of missingIds) {
    await connection.execute("INSERT IGNORE INTO product_stores (product_id, store_id) VALUES (?, ?)", [existingProduct.id, storeId]);
  }
  await syncProductStockTotal(connection, existingProduct.id);
  for (const stock of branchStocks) {
    if (Number(stock.inStock || 0) <= 0) continue;
    await writeOpeningStockHistory(connection, existingProduct.id, Object.assign({}, existingProduct, product), stock.storeId, stock.inStock, stock.defaultPurchaseCost, user);
  }
  return {
    id: existingProduct.id,
    registeredToBranches: missingIds,
    message: "Item registered to this branch."
  };
}

async function ensureProductBranchAssociations(connection, productId, product, targetStoreIds) {
  const storeIds = Array.from(new Set((targetStoreIds || []).map(Number).filter(function (storeId) {
    return Number.isInteger(storeId) && storeId > 0;
  })));
  if (!storeIds.length) return [];

  const [registeredRows] = await connection.query(
    "SELECT store_id FROM product_store_inventory WHERE product_id = ? AND store_id IN (?) FOR UPDATE",
    [productId, storeIds]
  );
  const registeredIds = new Set(registeredRows.map(function (row) {
    return Number(row.store_id);
  }));
  const stockByStore = new Map((product.storeStocks || []).map(function (stock) {
    return [Number(stock.storeId), stock];
  }));
  const newlyRegisteredStoreIds = [];

  for (const storeId of storeIds) {
    if (registeredIds.has(storeId)) continue;
    const stock = stockByStore.get(storeId);
    const price = stock && stock.price !== null && stock.price !== undefined
      ? stock.price
      : product.price;
    const optimalStock = stock ? stock.optimalStock : product.optimalStock || 0;
    const [result] = await connection.execute(
      `INSERT IGNORE INTO product_store_inventory
       (product_id, store_id, in_stock, low_stock, optimal_stock, price, supplier_cost, default_purchase_cost)
       VALUES (?, ?, 0, 0, ?, ?, NULL, NULL)`,
      [productId, storeId, optimalStock, price]
    );
    if (Number(result.affectedRows || 0) > 0) newlyRegisteredStoreIds.push(storeId);
  }

  for (const storeId of storeIds) {
    await connection.execute(
      "INSERT IGNORE INTO product_stores (product_id, store_id) VALUES (?, ?)",
      [productId, storeId]
    );
  }

  return newlyRegisteredStoreIds;
}

async function initializeExistingProductVariantStocks(connection, existingProduct, product, storeIds) {
  if (!existingProduct || Boolean(Number(existingProduct.has_variants)) !== Boolean(product.hasVariants)) {
    throw httpError(409, "This item already exists with a different variant setup. Update its variants before registering it in another branch.");
  }
  if (!product.hasVariants) return;
  const [variants] = await connection.execute(
    "SELECT id, variant_name FROM product_variants WHERE product_id = ? ORDER BY sort_order, id",
    [existingProduct.id]
  );
  if (variants.length !== product.variants.length) {
    throw httpError(409, "Match all existing variants before registering this item in another branch.");
  }
  for (const variant of variants) {
    const submitted = (product.variants || []).find(function (entry) {
      return entry.name && entry.name.toLowerCase() === String(variant.variant_name || "").toLowerCase();
    });
    if (!submitted) throw httpError(409, "Match all existing variants before registering this item in another branch.");
    for (const storeId of storeIds || []) {
      const requestedStock = submitted && submitted.storeStocks.find(function (stock) {
        return Number(stock.storeId) === Number(storeId);
      });
      await connection.execute(
        `INSERT IGNORE INTO product_variant_store_inventory (variant_id, store_id, in_stock, is_available, selling_price)
         VALUES (?, ?, ?, ?, ?)`,
        [
          variant.id,
          storeId,
          requestedStock ? requestedStock.inStock : 0,
          productAvailabilityValue(product),
          requestedStock ? requestedStock.sellingPrice ?? null : null
        ]
      );
    }
  }
}

async function syncProductStores(connection, productId, product) {
  if (!productId) return;
  await connection.execute("DELETE FROM product_stores WHERE product_id = ?", [productId]);
  if (product.availableAllStores) return;
  const storeIds = Array.from(new Set((product.storeIds || []).map(Number).filter(function (id) {
    return Number.isInteger(id) && id > 0;
  })));
  for (const storeId of storeIds) {
    await connection.execute("INSERT IGNORE INTO product_stores (product_id, store_id) VALUES (?, ?)", [productId, storeId]);
  }
}

function selectedProductStoreIds(product) {
  const ids = [];
  if (Array.isArray(product.storeStocks)) {
    product.storeStocks.forEach(function (stock) {
      const storeId = Number(stock && stock.storeId);
      if (Number.isInteger(storeId) && storeId > 0) ids.push(storeId);
    });
  }
  if (!product.availableAllStores && Array.isArray(product.storeIds)) {
    product.storeIds.forEach(function (id) {
      const storeId = Number(id);
      if (Number.isInteger(storeId) && storeId > 0) ids.push(storeId);
    });
  }
  return Array.from(new Set(ids));
}

async function pruneUnselectedProductStoreInventory(connection, productId, product) {
  if (!productId || product.availableAllStores) return;
  const storeIds = selectedProductStoreIds(product);
  if (!storeIds.length) {
    await connection.execute("DELETE FROM product_store_inventory WHERE product_id = ?", [productId]);
    return;
  }
  await connection.query(
    "DELETE FROM product_store_inventory WHERE product_id = ? AND store_id NOT IN (?)",
    [productId, storeIds]
  );
}

async function initializeProductStoreStocks(connection, productId, product) {
  if (!productId) return;

  await pruneUnselectedProductStoreInventory(connection, productId, product);

  if (product.storeStocks.length) {
    await upsertProductStoreStocks(connection, productId, product.storeStocks);
    await syncProductStockTotal(connection, productId);
    return;
  }

  const [rows] = await connection.execute(
    "SELECT store_id FROM product_store_inventory WHERE product_id = ? FOR UPDATE",
    [productId]
  );
  const existingStoreIds = new Set(rows.map(function (row) { return Number(row.store_id); }));
  let storeIds = [];
  if (product.availableAllStores) {
    const [storeRows] = await connection.execute("SELECT id FROM stores WHERE is_active = 1 ORDER BY id ASC");
    storeIds = storeRows.map(function (row) { return Number(row.id); }).filter(function (id) {
      return Number.isInteger(id) && id > 0;
    });
  } else {
    storeIds = Array.from(new Set((product.storeIds || []).map(Number).filter(function (id) {
      return Number.isInteger(id) && id > 0;
    })));
  }
  if (!storeIds.length) {
    await syncProductStockTotal(connection, productId);
    return;
  }

  for (const storeId of storeIds) {
    if (existingStoreIds.has(Number(storeId))) continue;
    await connection.execute(
      `INSERT IGNORE INTO product_store_inventory
       (product_id, store_id, in_stock, low_stock, optimal_stock, price, supplier_cost, default_purchase_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [productId, storeId, storeIds.length === 1 ? product.inStock : 0, product.lowStock, product.optimalStock, product.price, product.cost, product.defaultPurchaseCost]
    );
  }
  await syncProductStockTotal(connection, productId);
}

async function upsertProductStoreStocks(connection, productId, storeStocks) {
  for (const stock of storeStocks) {
    await connection.execute(
      `INSERT INTO product_store_inventory
       (product_id, store_id, in_stock, low_stock, optimal_stock, price, supplier_cost, default_purchase_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         in_stock = VALUES(in_stock),
         low_stock = VALUES(low_stock),
         optimal_stock = VALUES(optimal_stock),
         price = COALESCE(VALUES(price), price),
         supplier_cost = VALUES(supplier_cost),
         default_purchase_cost = VALUES(default_purchase_cost),
         updated_at = CURRENT_TIMESTAMP`,
      [productId, stock.storeId, stock.inStock, stock.lowStock, stock.optimalStock, stock.price, stock.supplierCost, stock.defaultPurchaseCost]
    );
  }
}

async function syncProductVariants(connection, productId, product, storeIds, user) {
  if (!product.variantsProvided) return null;
  const isAvailable = productAvailabilityValue(product);
  const [existingRows] = await connection.execute(
    `SELECT product_variants.id,
            COALESCE((SELECT SUM(product_variant_store_inventory.in_stock)
                      FROM product_variant_store_inventory
                      WHERE product_variant_store_inventory.variant_id = product_variants.id), 0) AS total_stock
     FROM product_variants
     WHERE product_variants.product_id = ?
     FOR UPDATE`,
    [productId]
  );
  const existingById = new Map(existingRows.map(function (row) {
    return [Number(row.id), row];
  }));
  if (!product.hasVariants) {
    if (existingRows.some(function (row) { return Number(row.total_stock || 0) > 0; })) {
      throw httpError(409, "Variants with stock cannot be removed. Reduce their stock to zero through Inventory Management first.");
    }
    await connection.execute("DELETE FROM product_variants WHERE product_id = ?", [productId]);
    return [];
  }

  const submittedIds = new Set();
  for (const variant of product.variants) {
    if (variant.id !== null) {
      if (!existingById.has(variant.id)) throw httpError(400, "A product variant does not belong to this item.");
      submittedIds.add(variant.id);
    }
  }
  const removedRows = existingRows.filter(function (row) {
    return !submittedIds.has(Number(row.id));
  });
  if (removedRows.some(function (row) { return Number(row.total_stock || 0) > 0; })) {
    throw httpError(409, "Variants with stock cannot be removed. Reduce their stock to zero through Inventory Management first.");
  }
  if (removedRows.length) {
    await connection.query(
      "DELETE FROM product_variants WHERE product_id = ? AND id IN (?)",
      [productId, removedRows.map(function (row) { return Number(row.id); })]
    );
  }

  const savedVariants = [];
  for (let index = 0; index < product.variants.length; index += 1) {
    const variant = product.variants[index];
    if (product.autoGenerateBarcode && product.hasVariants && needsGeneratedBarcode(variant.barcode)) {
      variant.barcode = await reserveUniqueBarcode(connection, nullablePositiveId(user?.id));
    }
    let variantId = variant.id;
    if (variantId === null) {
      const [result] = await connection.execute(
        `INSERT INTO product_variants (product_id, variant_name, barcode, selling_price, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
        [productId, variant.name, variant.barcode, variant.price, index]
      );
      variantId = Number(result.insertId);
    } else {
      await connection.execute(
        `UPDATE product_variants
         SET variant_name = ?, barcode = ?, selling_price = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND product_id = ?`,
        [variant.name, variant.barcode, variant.price, index, variantId, productId]
      );
    }

    for (const storeId of storeIds || []) {
      const stock = variant.storeStocks.find(function (item) {
        return Number(item.storeId) === Number(storeId);
      });
      await connection.execute(
        `INSERT INTO product_variant_store_inventory (variant_id, store_id, in_stock, is_available, selling_price)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE is_available = VALUES(is_available),
           selling_price = COALESCE(VALUES(selling_price), selling_price)`,
        [
          variantId,
          storeId,
          stock ? stock.inStock : 0,
          isAvailable,
          stock ? stock.sellingPrice ?? null : null
        ]
      );
    }
    variant.id = variantId;
    if (product.autoGenerateBarcode && product.hasVariants) {
      await markBarcodeReservationUsed(connection, variant.barcode, productId);
    }
    savedVariants.push({
      id: variantId,
      name: variant.name,
      barcode: variant.barcode || "",
      price: variant.price,
      stocks: Object.fromEntries((variant.storeStocks || []).map(function (stock) {
        return [String(stock.storeId), Number(stock.inStock || 0)];
      })),
      storeStocks: (variant.storeStocks || []).map(function (stock) {
        const storeStock = {
          storeId: Number(stock.storeId),
          inStock: Number(stock.inStock || 0),
          isAvailable: Boolean(isAvailable)
        };
        if (stock.sellingPrice !== undefined && stock.sellingPrice !== null) {
          storeStock.sellingPrice = Number(stock.sellingPrice);
        }
        return storeStock;
      })
    });
  }
  await connection.execute(
    `UPDATE product_variant_store_inventory
     INNER JOIN product_variants ON product_variants.id = product_variant_store_inventory.variant_id
     SET product_variant_store_inventory.is_available = ?
     WHERE product_variants.product_id = ?`,
    [isAvailable, productId]
  );
  return savedVariants;
}

async function syncProductVariantBranchTotals(connection, productId, storeIds) {
  if (storeIds && storeIds.length) {
    await connection.query(
      `UPDATE product_store_inventory
       SET in_stock = COALESCE((
         SELECT SUM(product_variant_store_inventory.in_stock)
         FROM product_variants
         JOIN product_variant_store_inventory
           ON product_variant_store_inventory.variant_id = product_variants.id
         WHERE product_variants.product_id = product_store_inventory.product_id
           AND product_variant_store_inventory.store_id = product_store_inventory.store_id
       ), 0),
       updated_at = CURRENT_TIMESTAMP
       WHERE product_id = ? AND store_id IN (?)`,
      [productId, storeIds]
    );
  }
  await syncProductStockTotal(connection, productId);
}

async function saveProduct(body, user) {
  const connection = await pool.getConnection();
  try {
    await ensureProductStoreAvailability();
    await ensureProductVariantTables();
    await ensureProductBarcodeReservationsTable();
    await ensureInventoryHistoryTable();
    const product = applyUserStoreAccess(normalizeProduct(body || {}), user);
    if (!product.name) throw httpError(400, "Item name is required.");
    validateProductPricing(product);
    if (requiresBranchInitialStock(product)) {
      throw httpError(400, "Initial stock requires exactly one selected branch. Use branch inventory actions for multi-branch stock.");
    }
    await ensureInventoryBatches();
    await connection.beginTransaction();
    const targetStoreIds = await resolveProductTargetStoreIds(connection, product, user);
    validateProductInitialBatches(product, targetStoreIds);
    await validateInitialBatchSuppliers(connection, product.initialBatches);
    applyInitialBatchCostDefaults(product);
    validateProductVariants(product, targetStoreIds);
    applyVariantBatchTotals(product, targetStoreIds);
    applyVariantStockTotals(product, targetStoreIds);
    const reuseProductId = Number(body && (body.useExistingProductId || body.use_existing_product_id));
    if (Number.isInteger(reuseProductId) && reuseProductId > 0) {
      const [reuseRows] = await connection.execute(
        `SELECT id, name, in_stock, low_stock, optimal_stock, default_purchase_cost, cost, barcode, has_variants
         FROM products
         WHERE id = ? AND barcode IS NOT NULL AND barcode <> ''
         LIMIT 1
         FOR UPDATE`,
        [reuseProductId]
      );
      if (!reuseRows[0]) throw httpError(404, "Existing product not found.");
      const response = await registerExistingProductToBranches(connection, reuseRows[0], product, targetStoreIds, user);
      await initializeExistingProductVariantStocks(connection, reuseRows[0], product, targetStoreIds);
      await recordInitialProductBatches(connection, reuseRows[0].id, product.initialBatches);
      const barcodeLabel = await loadBarcodeLabelData(connection, reuseRows[0].id, targetStoreIds);
      await connection.commit();
      return Object.assign({}, response, { barcode: reuseRows[0].barcode, barcodeLabel, reusedBarcode: true, message: "Existing product barcode reused." });
    }
    const duplicateBranchProduct = await findProductRegisteredInTargetBranches(connection, product, targetStoreIds);
    if (duplicateBranchProduct) {
      throw httpError(409, "Item already registered in this branch. Use Stock Adjustment to update inventory.");
    }
    const existingProduct = await findExistingProductForRegistration(connection, product);
    if (existingProduct) {
      const response = await registerExistingProductToBranches(connection, existingProduct, product, targetStoreIds, user);
      await initializeExistingProductVariantStocks(connection, existingProduct, product, targetStoreIds);
      await recordInitialProductBatches(connection, existingProduct.id, product.initialBatches);
      const barcodeLabel = await loadBarcodeLabelData(connection, existingProduct.id, targetStoreIds);
      await connection.commit();
      return Object.assign({}, response, { barcode: existingProduct.barcode, barcodeLabel });
    }
    if (needsGeneratedBarcode(product.barcode)) {
      product.autoGenerateBarcode = true;
    }
    if (product.autoGenerateBarcode) {
      product.barcode = await reserveUniqueBarcode(connection, nullablePositiveId(user?.id));
      product.barcodeSource = "system_generated";
      product.barcodeGeneratedAt = new Date();
      console.log("[Barcode Generator] Barcode generated", { barcode: product.barcode, productName: product.name });
    }
    const result = await insertProductWithBarcodeRetry(connection, product);
    const productId = await resolveProductId(connection, result.insertId, product);
    await syncProductStores(connection, productId, product);
    await initializeProductStoreStocks(connection, productId, product);
    const savedVariants = await syncProductVariants(connection, productId, product, targetStoreIds, user);
    await recordInitialProductBatches(connection, productId, product.initialBatches);
    if (product.hasVariants) await syncProductVariantBranchTotals(connection, productId, targetStoreIds);
    if (result.insertId && product.autoGenerateBarcode) {
      await writeBarcodeCreationAudit(connection, productId, product, user);
      await markBarcodeReservationUsed(connection, product.barcode, productId);
    }
    if (result.insertId) {
      await writeOpeningStockHistories(connection, productId, product, user);
    }
    const barcodeLabel = await loadBarcodeLabelData(connection, productId, targetStoreIds);
    await connection.commit();
    if (product.autoGenerateBarcode) {
      console.log("[Barcode Generator] Barcode saved", { productId, barcode: product.barcode });
      console.log("[Barcode Generator] Product updated", { productId, productName: product.name });
      console.log("[Barcode Generator] Barcode status updated", { productId, status: "Generated" });
    }
    return {
      id: productId || null,
      barcode: product.barcode || null,
      barcodeLabel,
      hasVariants: product.hasVariants,
      variants: savedVariants,
      message: "Item saved."
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "BARCODE_ALLOCATION_EXHAUSTED") throw httpError(409, error.message);
    if (error && error.code === "ER_DUP_ENTRY") throw httpError(409, "Item already registered in this branch. Use Stock Adjustment to update inventory.");
    throw error;
  } finally {
    connection.release();
  }
}

async function loadBarcodeLabelData(connection, productId, storeIds) {
  const [productRows] = await connection.execute(
    `SELECT id, name, barcode, price, expiration_date
     FROM products
     WHERE id = ?
     LIMIT 1`,
    [productId]
  );
  const product = productRows[0];
  if (!product) throw httpError(500, "Saved barcode product could not be loaded.");
  const variantExpiryStoreFilter = storeIds && storeIds.length
    ? "AND variant_batch.store_id IN (" + storeIds.map(function () { return "?"; }).join(", ") + ")"
    : "";
  const currentVariantExpiryStoreFilter = storeIds && storeIds.length
    ? "AND current_variant_batch.store_id IN (" + storeIds.map(function () { return "?"; }).join(", ") + ")"
    : "";
  const variantExpiryStoreParams = storeIds && storeIds.length
    ? storeIds.concat(storeIds)
    : [];
  const [variantRows] = await connection.execute(
    `SELECT product_variants.id, product_variants.variant_name,
            product_variants.barcode, product_variants.selling_price,
            CASE WHEN EXISTS (
              SELECT 1
              FROM inventory_batches AS current_variant_batch
              WHERE current_variant_batch.product_id = product_variants.product_id
                AND current_variant_batch.variant_id = product_variants.id
                AND current_variant_batch.quantity_remaining > 0
                ${currentVariantExpiryStoreFilter}
            ) THEN (
              SELECT DATE_FORMAT(MIN(variant_batch.expiration_date), '%Y-%m-%d')
              FROM inventory_batches AS variant_batch
              WHERE variant_batch.product_id = product_variants.product_id
                AND variant_batch.variant_id = product_variants.id
                AND variant_batch.quantity_remaining > 0
                AND variant_batch.expiration_date IS NOT NULL
                ${variantExpiryStoreFilter}
            ) ELSE DATE_FORMAT(products.expiration_date, '%Y-%m-%d') END AS expiration_date
     FROM product_variants
     JOIN products ON products.id = product_variants.product_id
     WHERE product_variants.product_id = ?
       AND product_variants.barcode IS NOT NULL AND product_variants.barcode <> ''
     ORDER BY product_variants.sort_order, product_variants.id`,
    variantExpiryStoreParams.concat([productId])
  );

  let storeName = "";
  if (storeIds && storeIds.length) {
    const [storeRows] = await connection.query(
      `SELECT stores.name
       FROM stores
       WHERE stores.id IN (?) AND stores.is_active = 1
         AND EXISTS (
           SELECT 1
           FROM product_store_inventory
           WHERE product_store_inventory.product_id = ?
             AND product_store_inventory.store_id = stores.id
         )
       ORDER BY stores.id ASC`,
      [storeIds, productId]
    );
    storeName = storeRows.map(function (store) {
      return store.name;
    }).filter(Boolean).join(", ");
  }

  return {
    id: product.id,
    storeName,
    productName: product.name,
    barcode: product.barcode,
    price: product.price === null ? null : Number(product.price),
    expirationDate: formatDateOnly(product.expiration_date),
    variantLabels: variantRows.map(function (variant) {
      return {
        id: Number(variant.id),
        variantName: variant.variant_name,
        productName: product.name + " - " + variant.variant_name,
        barcode: variant.barcode,
        price: Number(variant.selling_price),
        expirationDate: formatDateOnly(variant.expiration_date)
      };
    })
  };
}

async function reserveProductBarcode(user) {
  await ensureProductStoreAvailability();
  await ensureProductBarcodeReservationsTable();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const barcode = await reserveUniqueBarcode(connection, nullablePositiveId(user?.id));
    await connection.commit();
    console.log("[Barcode Generator] Barcode reserved", { barcode, userId: user?.id || null });
    return { barcode };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "BARCODE_ALLOCATION_EXHAUSTED") {
      throw httpError(409, error.message);
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function markBarcodeReservationUsed(connection, barcode, productId) {
  const value = nullableText(barcode);
  const id = nullablePositiveId(productId);
  if (!value || !id) return;
  await connection.execute(
    `UPDATE product_barcode_reservations
     SET used_product_id = ?, used_at = CURRENT_TIMESTAMP
     WHERE barcode = ? AND used_at IS NULL`,
    [id, value]
  );
}

async function releaseUnusedBarcodeReservation(connection, barcode) {
  const value = nullableText(barcode);
  if (!value) return;
  await connection.execute(
    "DELETE FROM product_barcode_reservations WHERE barcode = ? AND used_at IS NULL",
    [value]
  );
}

async function writeBarcodeCreationAudit(connection, productId, product, user) {
  const reference = "BARCODE-" + String(productId).padStart(6, "0");
  await writeProductAuditHistory(connection, productId, product, user, "Product Created", "Product created from Barcode Creation page.", reference);
  await writeProductAuditHistory(connection, productId, product, user, "Barcode Generated", "Generated barcode: " + product.barcode, reference);
}

async function writeProductAuditHistory(connection, productId, product, user, reason, notes, reference) {
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, notes, adjustment, stock_after, unit_cost, reference)
     VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, 0, 0, NULL, ?)`,
    [
      productId,
      product.name,
      nullablePositiveId(user?.id),
      historyEmployeeName(user),
      historyEmployeeName(user),
      reason,
      notes,
      reference
    ]
  );
}

async function insertProductWithBarcodeRetry(connection, product) {
  const maxAttempts = product.autoGenerateBarcode ? MAX_BARCODE_INSERT_RETRIES : 1;
  const rejectedBarcodes = new Set();
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const [result] = await connection.execute(
        `INSERT INTO products
         (name, category, expiration_date, description, price, cost, product_code, barcode, barcode_source, barcode_generated_at, sold_by, is_available, available_all_stores, has_variants, is_composite, track_stock,
          in_stock, low_stock, optimal_stock, stock_unit, primary_supplier, default_purchase_cost, off_brand, off_quantity, off_image_url, off_raw)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          product.name, product.category, product.expirationDate, product.description, product.price, product.cost, product.productCode,
          product.barcode, product.barcodeSource, product.barcodeGeneratedAt, product.soldBy, product.isAvailable, product.availableAllStores, product.hasVariants ? 1 : 0, product.isComposite, product.trackStock,
          product.inStock, product.lowStock, product.optimalStock, product.stockUnit, product.primarySupplier, product.defaultPurchaseCost,
          product.offBrand, product.offQuantity, product.offImageUrl, JSON.stringify(product.offRaw || null)
        ]
      );
      return result;
    } catch (error) {
      if (!product.autoGenerateBarcode || error.code !== "ER_DUP_ENTRY") throw error;
      if (attempt === maxAttempts - 1) {
        throw httpError(409, "Unable to assign a unique barcode due to concurrent registration conflicts. Please try again.");
      }
      rejectedBarcodes.add(product.barcode);
      await releaseUnusedBarcodeReservation(connection, product.barcode);
      product.barcode = await reserveUniqueBarcode(connection, null, { excludeBarcodes: Array.from(rejectedBarcodes) });
    }
  }
  throw httpError(409, "Unable to assign a unique barcode due to concurrent registration conflicts. Please try again.");
}

async function writeOpeningStockHistories(connection, productId, product, user) {
  if (product.storeStocks.length) {
    for (const stock of product.storeStocks) {
      if (Number(stock.inStock || 0) <= 0) continue;
      await writeOpeningStockHistory(connection, productId, product, stock.storeId, stock.inStock, stock.defaultPurchaseCost, user);
    }
    return;
  }
  if (product.inStock > 0 && !product.availableAllStores && product.storeIds.length === 1) {
    await writeOpeningStockHistory(connection, productId, product, product.storeIds[0], product.inStock, product.defaultPurchaseCost, user);
  }
}

async function recordInitialProductBatches(connection, productId, batches) {
  const variantBatches = (batches || []).filter(function (batch) {
    return Boolean(batch.variantName);
  });
  let variantIdsByName = new Map();
  if (variantBatches.length) {
    const [variantRows] = await connection.execute(
      "SELECT id, variant_name FROM product_variants WHERE product_id = ?",
      [productId]
    );
    variantIdsByName = new Map(variantRows.map(function (variant) {
      return [String(variant.variant_name || "").trim().toLowerCase(), Number(variant.id)];
    }));
  }
  for (const batch of batches || []) {
    const variantId = batch.variantName
      ? variantIdsByName.get(batch.variantName.trim().toLowerCase())
      : null;
    if (batch.variantName && !variantId) {
      throw httpError(409, "An opening stock batch refers to a product variant that could not be saved.");
    }
    await recordInventoryBatch(connection, {
      productId,
      variantId: variantId || null,
      storeId: batch.storeId,
      quantity: batch.quantity,
      unitCost: batch.unitCost,
      expirationDate: batch.expirationDate,
      stockCondition: "sellable",
      sourceType: "item_registration",
      sourceReference: batch.sourceReference,
      supplierId: batch.sourceType === "supplier" ? batch.supplierId : null
    });
  }
}

function roundedStock(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

function validateVariantConversionSummary(storeIds, existingByStore, actualByStore, submittedSummary) {
  const allowedStoreIds = new Set((storeIds || []).map(Number));
  const summaries = new Map();
  (submittedSummary || []).forEach(function (summary) {
    if (!Number.isInteger(summary.storeId) || summaries.has(summary.storeId)) {
      throw httpError(400, "The stock reconciliation preview contains an invalid branch.");
    }
    summaries.set(summary.storeId, summary);
  });
  if (summaries.size !== allowedStoreIds.size) {
    throw httpError(409, "Review the stock reconciliation preview for every branch before saving.");
  }
  const reconciliation = new Map();
  for (const storeId of storeIds || []) {
    const id = Number(storeId);
    const summary = summaries.get(id);
    const existingStock = existingByStore.get(id);
    const actualStock = actualByStore.get(id) || 0;
    const adjustment = roundedStock(actualStock - existingStock);
    if (!summary || !Number.isFinite(summary.existingStock) ||
        !Number.isFinite(summary.actualStock) || !Number.isFinite(summary.adjustment) ||
        Math.abs(roundedStock(summary.existingStock) - existingStock) > 0.001 ||
        Math.abs(roundedStock(summary.actualStock) - actualStock) > 0.001 ||
        Math.abs(roundedStock(summary.adjustment) - adjustment) > 0.001) {
      throw httpError(409, "Inventory changed after the reconciliation preview. Reload the item and review the updated stock before saving.");
    }
    reconciliation.set(id, { existingStock, actualStock, adjustment });
  }
  return reconciliation;
}

async function prepareVariantConversion(connection, productId, product, storeIds) {
  const allowedStoreIds = new Set((storeIds || []).map(Number));
  const variantByName = new Map(product.variants.map(function (variant) {
    return [String(variant.name || "").trim().toLowerCase(), variant];
  }));
  const [inventoryRows] = await connection.query(
    `SELECT store_id, in_stock
     FROM product_store_inventory
     WHERE product_id = ? AND store_id IN (?)
     FOR UPDATE`,
    [productId, storeIds]
  );
  const existingByStore = new Map(inventoryRows.map(function (row) {
    return [Number(row.store_id), roundedStock(row.in_stock)];
  }));
  if ((storeIds || []).some(function (storeId) {
    return !existingByStore.has(Number(storeId));
  })) {
    throw httpError(409, "Register this item in every selected branch before converting it to variants.");
  }

  const [batchRows] = await connection.query(
    `SELECT id, store_id, variant_id, quantity_remaining, unit_cost
     FROM inventory_batches
     WHERE product_id = ? AND quantity_remaining > 0
     ORDER BY id ASC
     FOR UPDATE`,
    [productId]
  );
  const snapshotsById = new Map();
  (product.existingBatchSnapshots || []).forEach(function (snapshot) {
    if (!Number.isInteger(snapshot.batchId) || snapshot.batchId <= 0 ||
        !Number.isInteger(snapshot.storeId) || snapshot.storeId <= 0 ||
        !Number.isFinite(snapshot.recordedQuantity) || snapshot.recordedQuantity < 0 ||
        snapshotsById.has(snapshot.batchId)) {
      throw httpError(400, "Existing batch snapshots are invalid. Reload the product and review inventory.");
    }
    snapshotsById.set(snapshot.batchId, snapshot);
  });
  if (snapshotsById.size !== batchRows.length) {
    throw httpError(409, "Existing batch stock changed after loading the conversion form. Reload and review the current inventory.");
  }

  const actualByStore = new Map((storeIds || []).map(function (storeId) {
    return [Number(storeId), 0];
  }));
  const actualByVariantStore = new Map();
  function addVariantStock(variantName, storeId, quantity) {
    const amount = Number(quantity);
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_STOCK_QUANTITY ||
        (product.soldBy !== "weight_volume" && !Number.isInteger(amount))) {
      throw httpError(409, "A batch quantity is invalid for this item's stock unit. Resolve it before conversion.");
    }
    const normalizedName = String(variantName || "").trim().toLowerCase();
    const variant = variantByName.get(normalizedName);
    if (!variant) throw httpError(400, "Every batch must be assigned to a variant defined for this item.");
    if (!allowedStoreIds.has(Number(storeId))) {
      throw httpError(400, "Batch stock can only be assigned to a branch selected for this item.");
    }
    const key = normalizedName + ":" + Number(storeId);
    const variantTotal = roundedStock((actualByVariantStore.get(key) || 0) + amount);
    const storeTotal = roundedStock((actualByStore.get(Number(storeId)) || 0) + amount);
    if (variantTotal > MAX_STOCK_QUANTITY || storeTotal > MAX_STOCK_QUANTITY) {
      throw httpError(400, "Combined stock for a variant or branch cannot exceed 999,999,999.999.");
    }
    actualByVariantStore.set(key, variantTotal);
    actualByStore.set(Number(storeId), storeTotal);
    return variant;
  }

  batchRows.forEach(function (row) {
    const batchId = Number(row.id);
    const snapshot = snapshotsById.get(batchId);
    if (!snapshot || Number(snapshot.storeId) !== Number(row.store_id) ||
        roundedStock(snapshot.recordedQuantity) !== roundedStock(row.quantity_remaining)) {
      throw httpError(409, "Existing batch stock changed after loading the conversion form. Reload and review the current inventory.");
    }
    if (row.variant_id !== null) {
      throw httpError(409, "A remaining batch is already linked to a variant. Resolve its inventory before converting this product.");
    }
    if (!allowedStoreIds.has(Number(row.store_id))) {
      throw httpError(409, "Keep every branch with existing batch stock selected during conversion.");
    }
  });

  const validationProduct = Object.assign({}, product, {
    storeStocks: (product.storeStocks || []).map(function (stock) { return Object.assign({}, stock); }),
    initialBatches: (product.initialBatches || []).map(function (batch) { return Object.assign({}, batch); })
  });
  validateProductInitialBatches(validationProduct, storeIds);
  (product.initialBatches || []).forEach(function (batch) {
    addVariantStock(batch.variantName, Number(batch.storeId), Number(batch.quantity));
  });

  product.variants.forEach(function (variant) {
    const normalizedName = String(variant.name || "").trim().toLowerCase();
    variant.storeStocks = (storeIds || []).map(function (storeId) {
      return {
        storeId: Number(storeId),
        inStock: actualByVariantStore.get(normalizedName + ":" + Number(storeId)) || 0
      };
    });
  });

  const reconciliation = validateVariantConversionSummary(
    storeIds,
    existingByStore,
    actualByStore,
    product.variantConversionSummary
  );
  const hasExistingBatchCosts = batchRows.length > 0 && batchRows.every(function (row) {
    return Number.isFinite(Number(row.unit_cost)) && Number(row.unit_cost) >= 0;
  });
  return { existingByStore, actualByStore, reconciliation, hasExistingBatchCosts, batchRows };
}

async function archiveVariantConversionBatches(connection, productId, product, user, conversion) {
  const employeeId = nullablePositiveId(user && user.id);
  const employeeName = historyEmployeeName(user);
  const reference = "VARIANT-CONVERSION-" + productId;
  for (const batch of conversion.batchRows || []) {
    const batchId = Number(batch.id);
    const storeId = Number(batch.store_id);
    const quantity = roundedStock(batch.quantity_remaining);
    const [result] = await connection.execute(
      `UPDATE inventory_batches
       SET quantity_remaining = 0
       WHERE id = ? AND product_id = ? AND store_id = ?
         AND variant_id IS NULL AND quantity_remaining = ?`,
      [batchId, productId, storeId, quantity]
    );
    if (!result.affectedRows) {
      throw httpError(409, "An existing batch changed while conversion was saving. No conversion was applied.");
    }
    const [storeRows] = await connection.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [storeId]);
    const storeName = storeRows[0] && storeRows[0].name || null;
    const branchStock = conversion.existingByStore.get(storeId) || 0;
    const notes = "Existing batch #" + batchId + " retained with original received quantity, purchase source, supplier, cost, and expiration history. Its remaining quantity (" + quantity + ") was closed during variant conversion; the newly counted variant batches are the active stock source.";
    await connection.execute(
      `INSERT INTO inventory_history
       (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
        reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        productId, product.name, storeId, storeName, employeeId, employeeName, employeeName,
        "Variant Conversion", notes, branchStock, branchStock, Number(batch.unit_cost || 0), reference
      ]
    );
  }
}

async function recordVariantConversionAdjustments(connection, productId, product, user, conversion) {
  const reference = "VARIANT-CONVERSION-" + productId;
  const employeeId = nullablePositiveId(user && user.id);
  const employeeName = historyEmployeeName(user);
  for (const [storeId, entry] of conversion.reconciliation.entries()) {
    const existingStock = entry.existingStock;
    const actualStock = entry.actualStock;
    const adjustment = entry.adjustment;
    if (adjustment === 0) continue;
    const [storeRows] = await connection.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [storeId]);
    const storeName = storeRows[0] && storeRows[0].name || null;
    const notes = "Variant conversion reconciliation. Existing batch records were retained for history and their remaining quantities were closed; new variant batches contain the confirmed physical counts.";
    await connection.execute(
      `INSERT INTO stock_adjustments
       (reference, product_id, item_name, store_id, store_name, employee_id, employee_name,
        reason, quantity_adjustment, stock_before, stock_after, cost, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [reference, productId, product.name, storeId, storeName, employeeId, employeeName,
        "Variant Conversion", adjustment, existingStock, actualStock, Number(product.cost || 0), notes]
    );
    await connection.execute(
      `INSERT INTO inventory_history
       (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
        reason, notes, stock_before, adjustment, stock_after, unit_cost, reference)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [productId, product.name, storeId, storeName, employeeId, employeeName, employeeName,
        "Variant Conversion", notes, existingStock, adjustment, actualStock, Number(product.cost || 0), reference]
    );
  }
}

async function writeOpeningStockHistory(connection, productId, product, storeId, inStock, unitCost, user) {
  const [storeRows] = await connection.execute("SELECT name FROM stores WHERE id = ? LIMIT 1", [storeId]);
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, notes, adjustment, stock_after, unit_cost, reference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      productId,
      product.name,
      storeId,
      storeRows[0]?.name || null,
      nullablePositiveId(user?.id),
      historyEmployeeName(user),
      historyEmployeeName(user),
      "Opening Stock",
      "Initial stock from item creation.",
      inStock,
      inStock,
      unitCost,
      null
    ]
  );
}

async function updateProduct(id, body, user) {
  const productId = Number(id);
  if (!Number.isInteger(productId) || productId <= 0) throw httpError(400, "Valid item id is required.");
  const requestedBody = body || {};
  const requestedVariants = requestedBody.variants === undefined
    ? requestedBody.product_variants
    : requestedBody.variants;
  const requestsVariants = isTrueValue(
    requestedBody.hasVariants === undefined ? requestedBody.has_variants : requestedBody.hasVariants
  ) || (Array.isArray(requestedVariants) && requestedVariants.length > 0);
  if (requestsVariants) {
    await ensureInventoryBatchTables();
    await ensureStockAdjustmentsTable();
  }
  const connection = await pool.getConnection();
  try {
    await ensureProductStoreAvailability();
    await ensureProductVariantTables();
    await ensureProductBarcodeReservationsTable();
    await connection.beginTransaction();
    await assertProductStoreAccess(connection, productId, user);
    const product = applyUserStoreAccess(normalizeProduct(body || {}), user);
    if (!product.name) throw httpError(400, "Item name is required.");
    const [existingRows] = await connection.execute(
      "SELECT product_code, barcode, barcode_source, barcode_generated_at, has_variants, is_available FROM products WHERE id = ? FOR UPDATE",
      [productId]
    );
    const existingProduct = existingRows[0];
    if (!existingProduct) {
      await connection.rollback();
      throw httpError(404, "Item not found.");
    }
    if (!product.variantsProvided) product.hasVariants = Boolean(existingProduct.has_variants);
    validateVariantConversionReadiness(existingProduct, product);
    const isVariantConversion = !Boolean(Number(existingProduct.has_variants)) && product.hasVariants;
    const sourceProvided = body.barcodeSource !== undefined || body.barcode_source !== undefined;
    const barcodeUnchanged = nullableText(existingProduct.barcode) === product.barcode;
    const productCodeUnchanged = nullableText(existingProduct.product_code) === product.productCode;
    if (existingProduct.barcode_source === "system_generated" && (!barcodeUnchanged || !productCodeUnchanged || (sourceProvided && product.barcodeSource !== "system_generated"))) {
      await connection.rollback();
      throw httpError(403, "System-generated barcodes cannot be changed.");
    }
    if (existingProduct.barcode_source === "system_generated") {
      product.productCode = nullableText(existingProduct.product_code);
      product.barcode = nullableText(existingProduct.barcode);
      product.barcodeSource = "system_generated";
      product.barcodeGeneratedAt = existingProduct.barcode_generated_at || product.barcodeGeneratedAt;
    }
    if (barcodeUnchanged && !sourceProvided) {
      product.barcodeSource = existingProduct.barcode_source || product.barcodeSource;
      product.barcodeGeneratedAt = existingProduct.barcode_generated_at || product.barcodeGeneratedAt;
    }
    const targetStoreIds = await resolveProductTargetStoreIds(connection, product, user);
    let conversion = null;
    if (isVariantConversion) {
      if (!targetStoreIds.length) {
        throw httpError(409, "Select at least one branch with inventory before converting this item.");
      }
      conversion = await prepareVariantConversion(connection, productId, product, targetStoreIds);
      await validateInitialBatchSuppliers(connection, product.initialBatches);
    }
    validateProductPricing(product, conversion && conversion.hasExistingBatchCosts);
    if (product.variantsProvided) {
      validateProductVariants(product, targetStoreIds);
      if (product.initialBatches.length && !isVariantConversion) {
        if (!Boolean(Number(existingProduct.has_variants))) {
          throw httpError(409, "Opening batches can only be added to an existing variant product.");
        }
        validateProductInitialBatches(product, targetStoreIds);
        await validateInitialBatchSuppliers(connection, product.initialBatches);
        await validateNewVariantBatchInventory(connection, productId, product);
        applyNewVariantBatchTotals(product);
      }
      applyVariantStockTotals(product, targetStoreIds);
    } else if (product.initialBatches.length && !isVariantConversion) {
      throw httpError(409, "Opening batches require an existing variant product.");
    }
    if (product.autoGenerateBarcode && !existingProduct.barcode) {
      product.barcode = await reserveUniqueBarcode(connection, nullablePositiveId(user?.id));
      product.barcodeSource = "system_generated";
      product.barcodeGeneratedAt = new Date();
    }
    const updateAttempts = product.autoGenerateBarcode && !existingProduct.barcode ? MAX_BARCODE_INSERT_RETRIES : 1;
    const rejectedBarcodes = new Set();
    let result;
    for (let attempt = 0; attempt < updateAttempts; attempt += 1) {
      try {
        [result] = await connection.execute(
          `UPDATE products
           SET name = ?, category = ?, expiration_date = ?, description = ?, product_code = ?,
               barcode = ?, barcode_source = ?, barcode_generated_at = ?, sold_by = ?, is_available = ?, available_all_stores = ?, has_variants = ?, variant_sales_blocked = 0, stock_unit = ?, primary_supplier = ?,
               price = ?, cost = ?, default_purchase_cost = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            product.name, product.category, product.expirationDate, product.description, product.productCode,
            product.barcode, product.barcodeSource, product.barcodeGeneratedAt, product.soldBy, product.isAvailable, product.availableAllStores, product.hasVariants ? 1 : 0, product.stockUnit, product.primarySupplier,
            product.price, product.cost, product.defaultPurchaseCost,
            productId
          ]
        );
        break;
      } catch (error) {
        if (!product.autoGenerateBarcode || error.code !== "ER_DUP_ENTRY") throw error;
        if (attempt === updateAttempts - 1) {
          throw httpError(409, "Unable to assign a unique barcode due to concurrent registration conflicts. Please try again.");
        }
        rejectedBarcodes.add(product.barcode);
        await releaseUnusedBarcodeReservation(connection, product.barcode);
        product.barcode = await reserveUniqueBarcode(connection, nullablePositiveId(user?.id), {
          excludeBarcodes: Array.from(rejectedBarcodes)
        });
        product.barcodeSource = "system_generated";
        product.barcodeGeneratedAt = new Date();
      }
    }
    if (!result.affectedRows) {
      await connection.rollback();
      throw httpError(404, "Item not found.");
    }
    if (product.perStoreSellingPrice) {
      for (const stock of product.storeStocks) {
        if (stock.price === null || stock.price === undefined) continue;
        await connection.execute(
          "UPDATE product_store_inventory SET price = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND store_id = ?",
          [stock.price, productId, stock.storeId]
        );
      }
    } else {
      await connection.execute(
        "UPDATE product_store_inventory SET price = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ?",
        [product.price, productId]
      );
    }
    const registeredToBranches = await ensureProductBranchAssociations(
      connection,
      productId,
      product,
      targetStoreIds
    );
    const savedVariants = await syncProductVariants(connection, productId, product, targetStoreIds, user);
    if (isVariantConversion) {
      await archiveVariantConversionBatches(connection, productId, product, user, conversion);
      await recordInitialProductBatches(connection, productId, product.initialBatches);
    } else if (product.initialBatches.length) {
      await persistNewVariantBatchStocks(connection, product);
      await recordInitialProductBatches(connection, productId, product.initialBatches);
    }
    if (product.variantsProvided && product.hasVariants) {
      await syncProductVariantBranchTotals(connection, productId, targetStoreIds);
    }
    if (isVariantConversion) {
      await recordVariantConversionAdjustments(connection, productId, product, user, conversion);
    }
    if (product.autoGenerateBarcode && product.barcode) {
      await markBarcodeReservationUsed(connection, product.barcode, productId);
    }
    await connection.commit();
    return {
      id: productId,
      barcode: product.barcode || null,
      barcodeSource: product.barcodeSource,
      barcodeGeneratedAt: product.barcodeGeneratedAt,
      variants: savedVariants,
      registeredToBranches,
      message: "Item updated."
    };
  } catch (error) {
    await connection.rollback().catch(function () {});
    if (error && error.code === "BARCODE_ALLOCATION_EXHAUSTED") throw httpError(409, error.message);
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteProduct(id, user) {
  const productId = Number(id);
  if (!Number.isInteger(productId) || productId <= 0) throw httpError(400, "Valid item id is required.");
  const connection = await pool.getConnection();
  try {
    await ensureProductStoreAvailability();
    await connection.beginTransaction();
    await assertProductStoreAccess(connection, productId, user);
    let result;
    try {
      [result] = await connection.execute("DELETE FROM products WHERE id = ?", [productId]);
    } catch (error) {
      if (!isProductParentDeleteConstraintError(error)) throw error;
      result = await deleteProductWithManualReferenceCleanup(connection, productId);
    }
    if (!result.affectedRows) {
      await connection.rollback();
      throw httpError(404, "Item not found.");
    }
    await connection.commit();
    return { message: "Item deleted." };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

function isProductParentDeleteConstraintError(error) {
  const message = String(error && (error.sqlMessage || error.message) || "");
  return Boolean(error && (error.code === "ER_ROW_IS_REFERENCED_2" || Number(error.errno) === 1451) && /REFERENCES `products` \(`id`\)/i.test(message));
}

async function deleteProductWithManualReferenceCleanup(connection, productId) {
  const setNullReferences = [
    ["cashier_transaction_items", "product_id"],
    ["inventory_count_items", "product_id"],
    ["inventory_history", "product_id"],
    ["pos_void_item_audit_logs", "product_id"],
    ["product_barcode_reservations", "used_product_id"],
    ["stock_adjustments", "product_id"],
    ["transfer_order_items", "product_id"]
  ];
  for (const reference of setNullReferences) {
    await updateNullableProductReference(connection, reference[0], reference[1], productId);
  }
  await deleteProductChildRows(connection, "product_store_inventory", productId);
  await deleteProductChildRows(connection, "product_stores", productId);

  await connection.execute("SET FOREIGN_KEY_CHECKS = 0");
  try {
    const [result] = await connection.execute("DELETE FROM products WHERE id = ?", [productId]);
    return result;
  } finally {
    await connection.execute("SET FOREIGN_KEY_CHECKS = 1");
  }
}

async function updateNullableProductReference(connection, tableName, columnName, productId) {
  try {
    await connection.execute(
      "UPDATE " + safeSqlIdentifier(tableName) + " SET " + safeSqlIdentifier(columnName) + " = NULL WHERE " + safeSqlIdentifier(columnName) + " = ?",
      [productId]
    );
  } catch (error) {
    if (!isMissingReferenceTargetError(error)) throw error;
  }
}

async function deleteProductChildRows(connection, tableName, productId) {
  try {
    await connection.execute("DELETE FROM " + safeSqlIdentifier(tableName) + " WHERE product_id = ?", [productId]);
  } catch (error) {
    if (!isMissingReferenceTargetError(error)) throw error;
  }
}

function safeSqlIdentifier(value) {
  const name = String(value || "");
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error("Unsafe SQL identifier: " + name);
  return "`" + name + "`";
}

function isMissingReferenceTargetError(error) {
  return Boolean(error && (error.code === "ER_NO_SUCH_TABLE" || error.code === "ER_BAD_FIELD_ERROR"));
}

async function deleteProductFromStore(id, storeId, user) {
  const productId = Number(id);
  const targetStoreId = Number(storeId);
  if (!Number.isInteger(productId) || productId <= 0) throw httpError(400, "Valid item id is required.");
  if (!Number.isInteger(targetStoreId) || targetStoreId <= 0) throw httpError(400, "Select a branch before deleting this barcode record.");
  const connection = await pool.getConnection();
  try {
    await ensureProductStoreAvailability();
    await connection.beginTransaction();
    await assertProductStoreAccess(connection, productId, user);
    const [targetRows] = await connection.execute(
      "SELECT store_id FROM product_store_inventory WHERE product_id = ? AND store_id = ? FOR UPDATE",
      [productId, targetStoreId]
    );
    if (!targetRows.length) {
      await connection.rollback();
      throw httpError(404, "Product is not registered in the selected branch.");
    }

    await connection.execute(
      "DELETE FROM product_store_inventory WHERE product_id = ? AND store_id = ?",
      [productId, targetStoreId]
    );
    await connection.execute(
      "DELETE FROM product_stores WHERE product_id = ? AND store_id = ?",
      [productId, targetStoreId]
    );

    const [remainingRows] = await connection.execute(
      "SELECT COUNT(*) AS branch_count FROM product_store_inventory WHERE product_id = ?",
      [productId]
    );
    const branchCount = Number(remainingRows[0] && remainingRows[0].branch_count || 0);
    if (branchCount === 0) {
      await connection.execute("DELETE FROM products WHERE id = ?", [productId]);
      await connection.commit();
      return { message: "Item deleted from the last branch.", deletedProduct: true };
    }

    await syncProductStockTotal(connection, productId);
    await connection.commit();
    return { message: "Item removed from selected branch.", deletedProduct: false };
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function completeCashierSale(body, user) {
  try {
    return await retryTransientTransaction(function () {
      return completeCashierSaleAttempt(body, user);
    }, "cashier sale");
  } catch (error) {
    if (!isSaleIdentityDuplicate(body, error)) throw error;
    return retryTransientTransaction(function () {
      return completeCashierSaleAttempt(body, user);
    }, "cashier sale idempotent retry", 1);
  }
}

async function completeCashierSaleAttempt(body, user) {
  await ensureProductStoreAvailability();
  await ensureCashierTransactionTables();
  await ensureInventoryBatches();
  await ensureDiscountsTable();
  await ensureEmployeeTables();
  const saleStoreId = resolveCashierSaleStoreId(body || {}, user || {});
  if (!saleStoreId) throw httpError(400, "Cashier sales require an assigned branch.");
  const saleStatus = normalizeSaleStatus(body?.status || body?.transactionStatus || "Completed");
  if (!["Completed", "Paid"].includes(saleStatus)) {
    throw httpError(400, "Inventory is deducted only after a sale is Completed or Paid.");
  }
  const items = Array.isArray(body && body.items) ? body.items : [];

  // --- Phase 7 Hardening: Explicit Reward Item Detection ---
  const rewardRedemptionCodes = [];
  items.forEach(function (item) {
    const rawId = item && (item.productId || item.id);
    const explicitCode = nullableText(item && (item.rewardRedemptionCode || item.reward_redemption_code || item.redemptionCode || item.redemption_code));
    if (explicitCode) rewardRedemptionCodes.push(explicitCode);
    if (typeof rawId === "string" && rawId.startsWith("reward-")) {
      const code = rawId.slice("reward-".length).trim();
      if (code) rewardRedemptionCodes.push(code);
    }
  });
  const uniqueRewardRedemptionCodes = Array.from(new Set(rewardRedemptionCodes));

  const saleItems = aggregateSaleItems(items.map(function (item) {
    const rawVariantId = item && (item.variantId ?? item.variant_id);
    const variantId = rawVariantId === undefined || rawVariantId === null || rawVariantId === ""
      ? null
      : Number(rawVariantId);
    if (variantId !== null && (!Number.isInteger(variantId) || variantId <= 0)) {
      throw httpError(400, "Select a valid product variant.");
    }
    return {
      productId: Number(item.productId || item.id),
      variantId,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice ?? item.price ?? 0)
    };
  }).filter(function (item) {
    return Number.isInteger(item.productId) && item.productId > 0 && Number.isFinite(item.quantity) && item.quantity > 0;
  }));

  if (!saleItems.length && !uniqueRewardRedemptionCodes.length) {
    throw httpError(400, "Add at least one item to complete the sale.");
  }
  // Regular sales do not touch loyalty tables. Initialize them only for a
  // reward redemption; customer QR lookup initializes them when a customer is
  // actually attached to the sale.
  if (uniqueRewardRedemptionCodes.length) await ensureCustomerLoyaltyTables();
  const saleCustomer = await resolveSaleCustomer(body || {});

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const saleStore = await assertActiveBranch(saleStoreId, { connection });
    const saleStoreName = saleStore.name || null;
    const existingSale = await findIdempotentSale(connection, body || {}, user || {}, saleStoreId);
    if (existingSale) {
      await connection.commit();
      return existingSale;
    }
    const heldTransactionId = nullableText(body?.heldTransactionId || body?.held_transaction_id || body?.holdTransactionId || body?.hold_transaction_id);
    const completedHold = heldTransactionId ? await deleteHeldTransactionForCompletedSale(connection, heldTransactionId, user) : null;
    if (completedHold && Number(completedHold.storeId || 0) !== Number(saleStoreId)) {
      throw httpError(403, "Held transaction belongs to another branch.");
    }
    for (const item of saleItems) {
      const [productRows] = await connection.execute(
        "SELECT id, name, has_variants, is_available FROM products WHERE id = ? FOR UPDATE",
        [item.productId]
      );
      const product = productRows[0];
      if (!product) throw httpError(404, "A cart item was not found.");
      if (!Number(product.is_available || 0)) throw httpError(403, product.name + " is not available for sale.");
      if (item.variantId === null) {
        if (Number(product.has_variants)) {
          throw httpError(400, "Select a variant for " + product.name + " before completing the sale.");
        }
        continue;
      }
      if (!Number(product.has_variants)) {
        throw httpError(400, product.name + " does not have variants.");
      }
      const [variantRows] = await connection.execute(
        `SELECT product_variants.id, product_variants.variant_name, product_variants.selling_price,
                product_variant_store_inventory.selling_price AS branch_selling_price
         FROM product_variants
         INNER JOIN product_variant_store_inventory
           ON product_variant_store_inventory.variant_id = product_variants.id
          AND product_variant_store_inventory.store_id = ?
         WHERE product_variants.id = ? AND product_variants.product_id = ?
         LIMIT 1 FOR UPDATE`,
        [saleStoreId, item.variantId, item.productId]
      );
      const variant = variantRows[0];
      if (!variant) {
        throw httpError(403, "This variant is not available in the active branch.");
      }
      const authoritativePrice = Number(
        variant.branch_selling_price === null || variant.branch_selling_price === undefined
          ? variant.selling_price
          : variant.branch_selling_price
      );
      if (!Number.isFinite(authoritativePrice) || authoritativePrice < 0) {
        throw httpError(409, "A valid selling price is not configured for " + variant.variant_name + ".");
      }
      if (Math.abs(Number(item.unitPrice || 0) - authoritativePrice) > 0.009) {
        throw httpError(409, "The price for " + variant.variant_name + " changed. Refresh the product list and review the cart.");
      }
      item.unitPrice = authoritativePrice;
      item.variantName = variant.variant_name;
      item.itemName = product.name + " - " + variant.variant_name;
    }
    const receiptConfiguration = saleReceiptSnapshot(
      body || {},
      await cashierReceiptConfiguration(saleStoreId)
    );
    const transactionReference = await nextReceiptNumber(connection);
    if (completedHold) {
      await setCompletedHoldReceiptReference(connection, completedHold, transactionReference);
    }
    const rewardClaimItems = uniqueRewardRedemptionCodes.length
      ? await rewardClaimTransactionItems(connection, uniqueRewardRedemptionCodes, saleStoreId)
      : [];
    const transactionType = saleItems.length && rewardClaimItems.length
      ? "mixed"
      : rewardClaimItems.length ? "redemption" : "sale";
    const subtotalAmount = roundMoney(saleItems.reduce(function (sum, item) {
      return sum + Number(item.unitPrice || 0) * Number(item.quantity || 0);
    }, 0));
    const saleDiscount = await resolveSaleDiscount(connection, body || {}, user, saleStoreId, subtotalAmount, transactionReference);
    const totalAmount = roundMoney(Math.max(0, subtotalAmount - saleDiscount.discountAmount));
    const loyaltyPointsEarned = saleCustomer ? await calculateLoyaltyPointsForPurchase(totalAmount) : 0;
    const salePayment = resolveSalePayment(body || {});
    const paymentMethod = transactionType === "redemption" ? "loyalty" : salePayment.paymentMethod;
    const paymentProvider = transactionType === "redemption" ? null : salePayment.paymentProvider;
    const walletProvider = transactionType === "redemption" ? null : salePayment.walletProvider;
    const isWalletPayment = transactionType === "redemption" ? false : salePayment.isWalletPayment;
    const clientTransactionId = nullableText(body?.clientTransactionId || body?.client_transaction_id);
    if (clientTransactionId && !/^[A-Za-z0-9_-]{16,64}$/.test(clientTransactionId)) {
      throw httpError(400, "Client transaction id must be a valid 16-64 character identifier.");
    }
    const temporaryOfflineReference = resolveTemporaryOfflineReference(body || {}, clientTransactionId);
    const paymentStatus = resolveWalletPaymentStatus(body || {}, isWalletPayment);
    const walletReferenceNumber = nullableText(body?.walletReferenceNumber || body?.wallet_reference_number || body?.referenceNumber || body?.reference_number || body?.paymentReference || body?.payment_reference || body?.reference);
    if (isWalletPayment && !walletProvider) {
      throw httpError(400, "E-wallet provider is required.");
    }
    const paymentReference = nullableText(body?.paymentReference || body?.payment_reference || body?.reference || walletReferenceNumber);
    const gcashReferenceNumber = nullableText(body?.gcashReferenceNumber || body?.gcash_reference_number || walletReferenceNumber || paymentReference);
    const amountReceived = roundMoney(body?.amountReceived ?? body?.amount_received);
    const amountPaid = roundMoney(body?.amountPaid ?? body?.amount_paid ?? body?.amountReceived ?? body?.amount_received);
    if (amountPaid + 0.009 < totalAmount) {
      throw httpError(400, "Payment amount must cover the discounted total.");
    }
    const [transactionResult] = await connection.execute(
      `INSERT INTO cashier_transactions
       (reference_number, store_id, store_name, cashier_id, cashier_name, status,
        customer_user_id, customer_account_id, customer_code, loyalty_points_earned, transaction_type,
        payment_method, payment_status, client_transaction_id, temporary_offline_reference, payment_provider, payment_reference, wallet_provider, wallet_reference_number,
       gcash_reference_number, gcash_sender_name, payment_notes,
        amount_received, amount_paid, discount_amount, discount_id, discount_name,
        discount_type, discount_value, receipt_profile_json, tax_profile_json, total_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        transactionReference,
        saleStoreId,
        saleStoreName,
        nullablePositiveId(user?.id),
        historyEmployeeName(user),
        saleStatus,
        saleCustomer ? nullablePositiveId(saleCustomer.id) : null,
        saleCustomer ? nullablePositiveId(saleCustomer.loyaltyId || saleCustomer.loyalty_id) : null,
        saleCustomer ? nullableText(saleCustomer.customerId || saleCustomer.customer_id) : null,
        loyaltyPointsEarned,
        transactionType,
        paymentMethod,
        paymentStatus,
        clientTransactionId,
        temporaryOfflineReference,
        paymentProvider,
        paymentReference,
        isWalletPayment ? walletProvider : null,
        isWalletPayment ? walletReferenceNumber : null,
        isWalletPayment && String(walletProvider || "").toLowerCase() === "gcash" ? gcashReferenceNumber : null,
        nullableText(body?.gcashSenderName || body?.gcash_sender_name),
        nullableText(body?.paymentNotes || body?.payment_notes || body?.notes),
        amountReceived,
        amountPaid,
        saleDiscount.discountAmount,
        saleDiscount.discountId,
        saleDiscount.discountName,
        saleDiscount.discountType,
        saleDiscount.discountValue,
        JSON.stringify(receiptConfiguration.receiptProfile || {}),
        JSON.stringify(receiptConfiguration.taxProfile || {}),
        totalAmount
      ]
    );
    const transactionId = transactionResult.insertId;
    const completedItems = [];

    for (const rewardItem of rewardClaimItems) {
      // Deduct from branch inventory (same logic as normal products)
      const [productRows] = await connection.execute(
        "SELECT id, name, category, price, track_stock, cost, default_purchase_cost, is_available, (expiration_date IS NOT NULL AND expiration_date < CURRENT_DATE) AS is_expired FROM products WHERE id = ? FOR UPDATE",
        [rewardItem.productId]
      );
      const linkedProduct = productRows[0];
      if (!linkedProduct) {
        throw httpError(400, "Linked product for reward was not found.");
      }
      if (!Number(linkedProduct.is_available || 0)) {
        throw httpError(400, linkedProduct.name + " is not available for sale.");
      }
      const [branchItemRows] = await connection.execute(
        `SELECT product_stores.product_id
         FROM product_stores
         INNER JOIN product_store_inventory
           ON product_store_inventory.product_id = product_stores.product_id
          AND product_store_inventory.store_id = product_stores.store_id
         WHERE product_stores.product_id = ? AND product_stores.store_id = ?
         LIMIT 1 FOR UPDATE`,
        [linkedProduct.id, saleStoreId]
      );
      if (!branchItemRows.length) {
        throw httpError(403, linkedProduct.name + " is not assigned to this branch.");
      }

      let stockBefore = 0;
      let stockAfter = 0;
      let unitCost = linkedProduct.default_purchase_cost ?? linkedProduct.cost ?? 0;
      let rewardBatchAllocations = [];

      if (Number(linkedProduct.track_stock)) {
        const storeStock = await lockStoreStock(connection, linkedProduct, saleStoreId, false);
        stockBefore = Number(storeStock.inStock || 0);
        unitCost = storeStock.unitCost ?? 0;

        console.info("[reward-redemption-debug]", JSON.stringify({
          stage: "checkout_reward_stock_deduction",
          reward_id: rewardItem.redeemItemId,
          reward_name: rewardItem.rewardName,
          linked_inventory_item_id: linkedProduct.id,
          linked_inventory_item_name: linkedProduct.name,
          current_branch_id: saleStoreId,
          branch_stock_quantity: stockBefore,
          cart_product_id: rewardItem.cartProductId,
          transaction_product_id: linkedProduct.id
        }));

        if (stockBefore <= 0) {
          console.error({
            reward_id: rewardItem.redeemItemId,
            reward_name: rewardItem.rewardName,
            linked_inventory_item_id: linkedProduct.id,
            linked_inventory_item_name: linkedProduct.name,
            current_branch_id: saleStoreId,
            branch_stock_quantity: stockBefore,
            cartProductId: rewardItem.cartProductId,
            branchId: saleStoreId,
            inventoryRecord: storeStock.inventoryRecord || null,
            availableStock: stockBefore,
            validationSource: "completeCashierSale.lockStoreStock",
            errorReason: "ACTUAL_STOCK_ZERO"
          });
          throw httpError(400, "Reward item is out of stock.");
        }

        rewardBatchAllocations = await consumeInventoryBatches(connection, {
          productId: linkedProduct.id,
          storeId: saleStoreId,
          quantity: 1,
          sellableOnly: true
        });
        if (rewardBatchAllocations.reduce(function (cost, allocation) {
          return cost + allocation.quantity * allocation.unitCost;
        }, 0) > 0) {
          unitCost = rewardBatchAllocations.reduce(function (cost, allocation) {
            return cost + allocation.quantity * allocation.unitCost;
          }, 0);
        }
        stockAfter = await setStoreStock(connection, linkedProduct, saleStoreId, roundStock(stockBefore - 1), false, { skipBatchSync: true });

        await connection.execute(
          `INSERT INTO inventory_history
           (product_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
             reason, stock_before, adjustment, stock_after, unit_cost, reference)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'Reward Redemption', ?, -1, ?, ?, ?)`,
          [
            linkedProduct.id,
            linkedProduct.name,
            saleStoreId,
            saleStoreName,
            nullablePositiveId(user?.id),
            historyEmployeeName(user),
            historyEmployeeName(user),
            stockBefore,
            stockAfter,
            roundMoney(unitCost),
            rewardItem.redemptionCode
          ]
        );
      }

      const [rewardTransactionItem] = await connection.execute(
        `INSERT INTO cashier_transaction_items
         (transaction_id, product_id, item_name, category, line_type, reward_claim_id, redemption_code, quantity, unit_price, unit_cost, stock_before, stock_after)
         VALUES (?, ?, ?, ?, 'redemption', ?, ?, 1, ?, ?, ?, ?)`,
        [
          transactionId,
          linkedProduct.id,
          linkedProduct.name,
          linkedProduct.category || null,
          rewardItem.claimId,
          rewardItem.redemptionCode,
          roundMoney(linkedProduct.price || 0),
          roundMoney(unitCost),
          stockBefore,
          stockAfter
        ]
      );
      if (rewardBatchAllocations.length) {
        await connection.query(
          `INSERT INTO inventory_batch_movements
             (movement_type, reference_type, reference_id, batch_id, quantity)
           VALUES ?`,
          [rewardBatchAllocations.map(function (allocation) {
            return ["sale", "cashier_transaction_item", Number(rewardTransactionItem.insertId), allocation.batchId, allocation.quantity];
          })]
        );
      }
      completedItems.push({
        productId: linkedProduct.id,
        product_id: linkedProduct.id,
        itemName: linkedProduct.name,
        item_name: linkedProduct.name,
        name: linkedProduct.name,
        category: linkedProduct.category || "",
        type: "Redemption",
        lineType: "redemption",
        line_type: "redemption",
        rewardClaimId: rewardItem.claimId,
        reward_claim_id: rewardItem.claimId,
        redemptionCode: rewardItem.redemptionCode,
        redemption_code: rewardItem.redemptionCode,
        quantity: 1,
        unitPrice: roundMoney(linkedProduct.price || 0),
        unit_price: roundMoney(linkedProduct.price || 0),
        unitCost: roundMoney(unitCost),
        unit_cost: roundMoney(unitCost),
        lineTotal: 0,
        line_total: 0
      });
    }

    for (const item of saleItems) {
      const [rows] = await connection.execute(
        "SELECT id, name, category, sold_by, in_stock, track_stock, cost, default_purchase_cost, is_available, has_variants, (expiration_date IS NOT NULL AND expiration_date < CURRENT_DATE) AS is_expired FROM products WHERE id = ? FOR UPDATE",
        [item.productId]
      );
      const product = rows[0];
      if (!product) throw httpError(404, "A cart item was not found.");
      const isVariantSale = Number.isInteger(Number(item.variantId)) && Number(item.variantId) > 0;
      if (isVariantSale && !Number(product.has_variants)) {
        throw httpError(400, product.name + " does not have variants.");
      }
      if (!isVariantSale && Number(product.has_variants)) {
        throw httpError(400, "Select a variant for " + product.name + " before completing the sale.");
      }
      if (!Number(product.is_available || 0)) throw httpError(400, product.name + " is not available for sale.");
      const [branchItemRows] = await connection.execute(
        `SELECT product_stores.product_id
         FROM product_stores
         INNER JOIN product_store_inventory
           ON product_store_inventory.product_id = product_stores.product_id
          AND product_store_inventory.store_id = product_stores.store_id
         WHERE product_stores.product_id = ? AND product_stores.store_id = ?
         LIMIT 1 FOR UPDATE`,
        [product.id, saleStoreId]
      );
      if (!branchItemRows.length) {
        throw httpError(403, product.name + " is not assigned to this branch.");
      }

      const quantity = product.sold_by === "weight_volume" ? roundStock(item.quantity) : Math.trunc(item.quantity);
      if (quantity <= 0) throw httpError(400, "Enter a valid quantity for " + product.name + ".");
      let stockBefore = 0;
      let stockAfter = 0;
      let unitCost = product.default_purchase_cost ?? product.cost ?? 0;
      let batchAllocations = [];
      if (isVariantSale || Number(product.track_stock)) {
        const storeStock = isVariantSale
          ? await lockVariantStock(connection, product, item.variantId, saleStoreId)
          : await lockStoreStock(connection, product, saleStoreId, false);
        if (!storeStock) throw httpError(403, "This variant is not registered in the active branch.");
        stockBefore = Number(storeStock.inStock || 0);
        unitCost = storeStock.unitCost ?? product.default_purchase_cost;
        if (quantity > stockBefore) throw httpError(400, "Sale quantity is higher than current stock for " + product.name + ".");
        batchAllocations = await consumeInventoryBatches(connection, {
          productId: product.id,
          variantId: isVariantSale ? item.variantId : null,
          strictVariant: isVariantSale,
          storeId: saleStoreId,
          quantity,
          sellableOnly: true
        });
        const batchCost = batchAllocations.reduce(function (total, allocation) {
          return total + allocation.quantity * allocation.unitCost;
        }, 0);
        if (batchCost > 0) unitCost = batchCost / quantity;
        stockAfter = isVariantSale
          ? await setVariantStoreStock(
            connection,
            product,
            item.variantId,
            saleStoreId,
            roundStock(stockBefore - quantity),
            { skipBatchSync: true }
          )
          : await setStoreStock(connection, product, saleStoreId, roundStock(stockBefore - quantity), false, { skipBatchSync: true });
        await connection.execute(
          `INSERT INTO inventory_history
           (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
             reason, stock_before, adjustment, stock_after, unit_cost, reference)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            product.id,
            isVariantSale ? item.variantId : null,
            item.itemName || product.name,
            saleStoreId,
            saleStoreName,
            nullablePositiveId(user?.id),
            historyEmployeeName(user),
            historyEmployeeName(user),
            "Sale",
            stockBefore,
            -quantity,
            stockAfter,
            unitCost,
            transactionReference
          ]
        );
      }
      const [transactionItemResult] = await connection.execute(
        `INSERT INTO cashier_transaction_items
         (transaction_id, product_id, variant_id, variant_name, item_name, category, line_type, quantity, unit_price, unit_cost, stock_before, stock_after)
         VALUES (?, ?, ?, ?, ?, ?, 'sale', ?, ?, ?, ?, ?)`,
        [
          transactionId,
          product.id,
          isVariantSale ? item.variantId : null,
          isVariantSale ? item.variantName : null,
          item.itemName || product.name,
          product.category,
          quantity,
          roundMoney(item.unitPrice),
          roundMoney(unitCost),
          stockBefore,
          stockAfter
        ]
      );
      if (batchAllocations.length) {
        const batchMovementRows = batchAllocations.map(function (allocation) {
          return [
            "sale",
            "cashier_transaction_item",
            Number(transactionItemResult.insertId),
            allocation.batchId,
            allocation.quantity
          ];
        });
        await connection.query(
          `INSERT INTO inventory_batch_movements
             (movement_type, reference_type, reference_id, batch_id, quantity)
           VALUES ?`,
          [batchMovementRows]
        );
      }
      completedItems.push({
        productId: product.id,
        product_id: product.id,
        variantId: isVariantSale ? item.variantId : null,
        variant_id: isVariantSale ? item.variantId : null,
        variantName: isVariantSale ? item.variantName : "",
        variant_name: isVariantSale ? item.variantName : "",
        itemName: item.itemName || product.name,
        item_name: item.itemName || product.name,
        name: item.itemName || product.name,
        category: product.category || "",
        type: "Sale",
        lineType: "sale",
        line_type: "sale",
        quantity,
        unitPrice: roundMoney(item.unitPrice),
        unit_price: roundMoney(item.unitPrice),
        unitCost: roundMoney(unitCost),
        unit_cost: roundMoney(unitCost),
        lineTotal: roundMoney(quantity * Number(item.unitPrice || 0)),
        line_total: roundMoney(quantity * Number(item.unitPrice || 0))
      });
    }
    if (rewardClaimItems.length) {
      await completeRewardClaimsInTransaction(
        connection,
        rewardClaimItems,
        transactionId,
        user,
        saleStoreId,
        saleStoreName
      );
    }

    let loyaltyUpdate = null;
    if (saleCustomer && loyaltyPointsEarned > 0) {
      loyaltyUpdate = await addCustomerPointsInTransaction(connection, saleCustomer.loyaltyId || saleCustomer.loyalty_id, loyaltyPointsEarned, {
        referenceType: "sale",
        referenceId: transactionReference,
        note: "Purchase " + transactionReference,
        storeId: saleStoreId,
        storeName: saleStoreName
      });
    } else if (saleCustomer) {
      loyaltyUpdate = Object.assign({}, saleCustomer, {
        pointsEarned: 0,
        points_earned: 0
      });
    }
    await connection.commit();
    const response = {
      message: "Sale completed and inventory updated.",
      sale: {
        id: transactionId,
        referenceNumber: transactionReference,
        storeId: saleStoreId,
        store_id: saleStoreId,
        branchId: saleStoreId,
        branch_id: saleStoreId,
        storeName: saleStoreName,
        store_name: saleStoreName,
        branchName: saleStoreName,
        branch_name: saleStoreName,
        status: saleStatus,
        transactionType,
        transaction_type: transactionType,
        type: transactionType === "redemption" ? "Redemption" : transactionType === "mixed" ? "Mixed" : "Sale",
        createdAt: new Date().toISOString(),
        subtotalAmount,
        discountAmount: saleDiscount.discountAmount,
        discountId: saleDiscount.discountId,
        discountName: saleDiscount.discountName,
        discountType: saleDiscount.discountType,
        discountValue: saleDiscount.discountValue,
        discountAuthorizationId: saleDiscount.discountAuthorizationId,
        discountAuthorizedBy: saleDiscount.discountAuthorizedBy,
        receiptProfile: receiptConfiguration.receiptProfile,
        taxProfile: receiptConfiguration.taxProfile,
        paymentMethod,
        payment_method: paymentMethod,
        paymentStatus,
        payment_status: paymentStatus,
        clientTransactionId,
        client_transaction_id: clientTransactionId,
        temporaryOfflineReference,
        temporary_offline_reference: temporaryOfflineReference,
        offlineOrigin: Boolean(temporaryOfflineReference),
        offline_origin: Boolean(temporaryOfflineReference),
        syncStatus: temporaryOfflineReference ? "synced" : "",
        sync_status: temporaryOfflineReference ? "synced" : "",
        paymentProvider,
        payment_provider: paymentProvider,
        walletProvider,
        wallet_provider: walletProvider,
        cardProvider: salePayment.cardProvider,
        card_provider: salePayment.cardProvider,
        paymentReference,
        payment_reference: paymentReference,
        walletReferenceNumber,
        wallet_reference_number: walletReferenceNumber,
        totalAmount,
        items: completedItems,
        customer: saleCustomer ? {
          id: saleCustomer.id,
          customerId: saleCustomer.customerId || saleCustomer.customer_id,
          customer_id: saleCustomer.customerId || saleCustomer.customer_id,
          fullName: saleCustomer.fullName || "",
          email: saleCustomer.email || "",
          pointsBalance: loyaltyUpdate ? loyaltyUpdate.pointsBalance : saleCustomer.pointsBalance,
          points_balance: loyaltyUpdate ? loyaltyUpdate.points_balance : saleCustomer.points_balance
        } : null,
        loyaltyPointsEarned,
        loyalty_points_earned: loyaltyPointsEarned,
        loyalty: loyaltyUpdate,
        loyaltyError: ""
      },
      loyalty: loyaltyUpdate,
      loyaltyError: ""
    };
    queueNotification(async function () {
      await notifySaleCompleted(response, user);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function retryTransientTransaction(operation, operationName, maxAttempts = 3) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!isTransientTransactionError(error) || attempt === maxAttempts) throw error;
      console.warn("[database] retrying transient transaction", {
        operation: operationName || "transaction",
        attempt,
        maxAttempts,
        code: error.code || null,
        errno: Number(error.errno || 0) || null
      });
      await new Promise(function (resolve) {
        setTimeout(resolve, attempt * 40);
      });
    }
  }
}

function isSaleIdentityDuplicate(body, error) {
  if (!error || error.code !== "ER_DUP_ENTRY") return false;
  return Boolean(nullableText(body && (
    body.clientTransactionId || body.client_transaction_id ||
    body.transactionReference || body.receiptNumber || body.receipt_number
  )));
}

function isTransientTransactionError(error) {
  if (!error) return false;
  return error.code === "ER_LOCK_DEADLOCK" ||
    error.code === "ER_LOCK_WAIT_TIMEOUT" ||
    Number(error.errno || 0) === 1213 ||
    Number(error.errno || 0) === 1205;
}

async function voidCashierSale(identifier, user, authorization) {
  await ensureProductStoreAvailability();
  await ensureEmployeeTables();
  await ensureCashierTransactionTables();
  await ensureInventoryBatches();
  await ensureCustomerLoyaltyTables();
  const authorizationId = nullablePositiveId(authorization?.id);
  if (!authorizationId || String(authorization?.actionType || "").toLowerCase() !== "void sale") {
    throw httpError(403, "Manager authorization is required to void this sale.");
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const transaction = await lockCashierTransaction(connection, identifier, user);
    const authorizedStoreId = nullablePositiveId(authorization?.branchId || authorization?.branch_id || authorization?.storeId || authorization?.store_id);
    if (!authorizedStoreId || authorizedStoreId !== Number(transaction.store_id)) {
      throw httpError(403, "Manager authorization is not valid for this branch.");
    }
    if (!["Completed", "Paid", "Partially Refunded"].includes(transaction.status)) {
      throw httpError(400, "Only completed or paid transactions can be voided.");
    }
    const items = await listCashierTransactionItems(connection, transaction.id);
    for (const item of items) {
      if (Number(item.stock_restored || 0)) continue;
      await restoreTransactionItemStock(connection, transaction, item, Number(item.quantity || 0) - Number(item.returned_quantity || 0), "Void", user);
      await connection.execute(
        "UPDATE cashier_transaction_items SET stock_restored = 1, returned_quantity = quantity WHERE id = ?",
        [item.id]
      );
    }
    const loyaltyAdjustment = await reverseVoidedSaleLoyaltyPoints(connection, transaction);
    const rewardPointRestorations = await restoreVoidedRewardPoints(connection, transaction);
    await connection.execute(
      "UPDATE cashier_transactions SET status = 'Voided', voided_at = CURRENT_TIMESTAMP, voided_by = ? WHERE id = ?",
      [nullablePositiveId(user?.id), transaction.id]
    );
    if (authorizationId) {
      await logVoidedSaleAction({
        authorizationLogId: authorizationId,
        approver: {
          id: authorization.approvedById,
          full_name: authorization.approvedBy,
          role: authorization.approvedRole
        },
        requester: user || null,
        branch: {
          storeId: transaction.store_id,
          storeName: transaction.store_name
        },
        reason: authorization.reason || null,
        transactionReference: transaction.reference_number,
        detail: Object.assign({}, authorization.detail || {}, {
          transactionDatabaseId: transaction.id,
          transactionId: transaction.reference_number,
          receiptNumber: normalizeReceiptNumber(transaction.reference_number),
          branchId: transaction.store_id,
          branch: transaction.store_name,
          cashierId: transaction.cashier_id,
          cashierName: transaction.cashier_name,
          originalTotal: roundMoney(Number(transaction.total_amount || 0) + Number(transaction.discount_amount || 0)),
          discountAmount: transaction.discount_amount,
          taxAmount: authorization.detail?.taxAmount || authorization.detail?.tax_amount || authorization.detail?.tax || 0,
          finalAmount: transaction.total_amount
        })
      }, connection);
    }
    await connection.commit();
    console.info("[void-audit] void_sale.commit", JSON.stringify({
      transactionId: transaction.id,
      transactionReference: transaction.reference_number,
      authorizationId,
      status: "Voided"
    }));
    const response = {
      message: "Transaction voided and inventory restored.",
      sale: {
        id: transaction.id,
        referenceNumber: normalizeReceiptNumber(transaction.reference_number),
        storeId: transaction.store_id,
        store_id: transaction.store_id,
        branchId: transaction.store_id,
        branch_id: transaction.store_id,
        storeName: transaction.store_name,
        store_name: transaction.store_name,
        branchName: transaction.store_name,
        branch_name: transaction.store_name,
        totalAmount: transaction.total_amount,
        total_amount: transaction.total_amount,
        status: "Voided",
        loyaltyAdjustment,
        loyalty_adjustment: loyaltyAdjustment,
        rewardPointRestorations,
        reward_point_restorations: rewardPointRestorations
      }
    };
    queueNotification(async function () {
      await notifySaleVoided(response, user);
      await syncLowStockNotifications();
    });
    return response;
  } catch (error) {
    await connection.rollback().catch(function () {});
    throw error;
  } finally {
    connection.release();
  }
}

async function getCashierTransactionStoreId(identifier, user) {
  await ensureCashierTransactionTables();
  const value = nullableText(identifier);
  if (!value) throw httpError(400, "Transaction reference is required.");
  const saleStoreIds = accessibleStoreIds(user);
  const byId = Number(value);
  const isId = Number.isInteger(byId) && byId > 0;
  const referenceExpression = receiptNumberWithoutNbspSql("reference_number");
  const [rows] = await pool.execute(
    `SELECT id, store_id FROM cashier_transactions
     WHERE ${isId ? "id = ?" : "(reference_number = ? OR " + referenceExpression + " = ?)"}
     LIMIT 1`,
    isId ? [byId] : [value, normalizeReceiptNumber(value)]
  );
  const transaction = rows[0];
  if (!transaction) throw httpError(404, "Transaction was not found.");
  if (saleStoreIds.length && !saleStoreIds.includes(Number(transaction.store_id))) {
    throw httpError(403, "Transaction belongs to another branch.");
  }
  return nullablePositiveId(transaction.store_id);
}

function aggregateSaleItems(items) {
  const byProduct = new Map();
  items.forEach(function (item) {
    const key = String(item.productId) + ":" + String(item.variantId || "");
    const existing = byProduct.get(key) || {
      productId: item.productId,
      variantId: item.variantId || null,
      quantity: 0,
      unitPrice: item.unitPrice
    };
    existing.quantity += Number(item.quantity || 0);
    if (Number.isFinite(item.unitPrice) && item.unitPrice > 0) existing.unitPrice = item.unitPrice;
    byProduct.set(key, existing);
  });
  return Array.from(byProduct.values());
}

async function rewardClaimTransactionItems(connection, redemptionCodes, saleStoreId) {
  const codes = Array.from(new Set((redemptionCodes || []).map(nullableText).filter(Boolean)));
  if (!codes.length) return [];
  const placeholders = codes.map(function () { return "?"; }).join(",");
  const [rows] = await connection.execute(
    `SELECT customer_reward_claims_live.redemption_code,
            customer_reward_claims_live.id,
            customer_reward_claims_live.customer_account_id,
            customer_reward_claims_live.user_id,
            customer_reward_claims_live.points_used,
            customer_reward_claims_live.reward_name,
            customer_reward_claims_live.claimed_store_id,
            customer_reward_claims_live.status,
            customer_reward_claims_live.transaction_id,
            customer_reward_claims_live.redeem_item_id,
            customer_reward_claims_live.reward_product_id,
            customer_reward_claims_live.reward_barcode,
            customer_reward_claims_live.reward_item_code,
            customer_reward_claims_live.reward_store_id,
            customer_reward_claims_live.expires_at,
            customer_reward_claims_live.created_at,
            redeem_items.product_id AS redeem_product_id,
            redeem_items.barcode,
            redeem_items.item_code,
            redeem_items.store_id AS redeem_store_id
     FROM customer_reward_claims_live
     LEFT JOIN redeem_items ON redeem_items.id = customer_reward_claims_live.redeem_item_id
     WHERE redemption_code IN (${placeholders})
     FOR UPDATE`,
    codes
  );

  const byCode = new Map(rows.map(function (row) {
    return [String(row.redemption_code || ""), row];
  }));

  const results = [];

  for (const code of codes) {
    const row = byCode.get(code);
    if (!row) throw httpError(404, "Reward claim was not found.");
    if (String(row.status || "").toLowerCase() !== "pending_claim") {
      if (String(row.status || "").toLowerCase() === "claimed") {
        throw httpError(400, "This Reward QR Code has already been redeemed.");
      }
      if (String(row.status || "").toLowerCase() === "expired") {
        throw httpError(400, "This Reward QR Code has expired.");
      }
      throw httpError(400, "Reward claim is not pending cashier validation.");
    }
    const expirationResult = await expirePendingRewardClaimsInTransaction(connection, { claimIds: [row.id] });
    if (expirationResult.expiredCount > 0) {
      throw httpError(400, "This Reward QR Code has expired.");
    }
    if (row.transaction_id !== null && row.transaction_id !== undefined) {
      throw httpError(400, "Reward claim is already linked to a transaction.");
    }
    if (!nullablePositiveId(row.redeem_item_id) &&
        !nullablePositiveId(row.reward_product_id) &&
        !nullableText(row.reward_barcode) && !nullableText(row.reward_item_code)) {
      throw httpError(400, "Reward item is no longer available.");
    }

    const rewardStoreId = nullablePositiveId(row.redeem_store_id || row.reward_store_id);
    if (rewardStoreId && Number(rewardStoreId) !== Number(saleStoreId)) {
      throw httpError(403, "Reward item belongs to another branch.");
    }

    // Prefer the Inventory Item selector's product_id; barcode/code is only a legacy fallback.
    const linkedProductId = nullablePositiveId(row.redeem_product_id || row.reward_product_id);
    const barcode = nullableText(row.barcode || row.reward_barcode);
    const itemCode = nullableText(row.item_code || row.reward_item_code);

    if (!linkedProductId && !barcode && !itemCode) {
      console.error({
        reward_id: row.redeem_item_id,
        reward_name: row.reward_name || "Reward Item",
        linked_inventory_item_id: null,
        linked_inventory_item_name: null,
        current_branch_id: saleStoreId,
        branch_stock_quantity: null,
        cartProductId: "reward-" + code,
        branchId: saleStoreId,
        inventoryRecord: null,
        availableStock: null,
        validationSource: "rewardClaimTransactionItems.redeem_items.barcode_or_item_code",
        errorReason: "REWARD_PRODUCT_NOT_LINKED"
      });
      throw httpError(400, "Reward validation failed: linked product not found.");
    }

    const [productRows] = linkedProductId
      ? await connection.execute(
        `SELECT id, name, track_stock
         FROM products
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [linkedProductId]
      )
      : await connection.execute(
        `SELECT id, name, track_stock
         FROM products
         WHERE (barcode = ? OR product_code = ?)
         LIMIT 1
         FOR UPDATE`,
        [barcode || itemCode || "", itemCode || barcode || ""]
      );

    const product = productRows[0];
    if (!product) {
      console.error({
        reward_id: row.redeem_item_id,
        reward_name: row.reward_name || "Reward Item",
        linked_inventory_item_id: linkedProductId,
        linked_inventory_item_name: null,
        current_branch_id: saleStoreId,
        branch_stock_quantity: null,
        cartProductId: "reward-" + code,
        branchId: saleStoreId,
        inventoryRecord: null,
        availableStock: null,
        validationSource: linkedProductId ? "rewardClaimTransactionItems.products.id" : "rewardClaimTransactionItems.products.barcode_or_product_code",
        errorReason: "LINKED_PRODUCT_NOT_FOUND"
      });
      throw httpError(400, "Reward validation failed: linked product not found.");
    }

    // Verify branch inventory record exists
    const [inventoryRows] = await connection.execute(
      `SELECT product_store_inventory.in_stock, products.is_available
       FROM product_store_inventory
       INNER JOIN product_stores
         ON product_stores.product_id = product_store_inventory.product_id
        AND product_stores.store_id = product_store_inventory.store_id
       INNER JOIN products ON products.id = product_store_inventory.product_id
       WHERE product_store_inventory.product_id = ? AND product_store_inventory.store_id = ?
       LIMIT 1`,
      [product.id, saleStoreId]
    );
    const inventoryRecord = inventoryRows[0];
    const inventoryRecordFound = Boolean(inventoryRecord);
    const availableStock = inventoryRecord ? Number(inventoryRecord.in_stock || 0) : null;

    if (!inventoryRecordFound) {
      console.error({
        reward_id: row.redeem_item_id,
        reward_name: row.reward_name || "Reward Item",
        linked_inventory_item_id: product.id,
        linked_inventory_item_name: product.name,
        current_branch_id: saleStoreId,
        branch_stock_quantity: null,
        cartProductId: "reward-" + code,
        branchId: saleStoreId,
        inventoryRecord: null,
        availableStock,
        validationSource: "rewardClaimTransactionItems.product_store_inventory",
        errorReason: "INVENTORY_RECORD_MISSING"
      });
      throw httpError(400, "Reward validation failed: branch inventory record missing.");
    }
    if (!Number(inventoryRecord.is_available || 0)) {
      throw httpError(400, product.name + " is not available for sale.");
    }

    console.info("[reward-redemption-debug]", JSON.stringify({
      stage: "checkout_reward_validation",
      reward_id: row.redeem_item_id,
      reward_name: row.reward_name || "Reward Item",
      linked_inventory_item_id: product.id,
      linked_inventory_item_name: product.name,
      current_branch_id: saleStoreId,
      branch_stock_quantity: availableStock,
      reward_record_product_id: linkedProductId,
      cart_product_id: "reward-" + code,
      transaction_product_id: product.id,
      validation_source: linkedProductId ? "redeem_items.product_id" : "redeem_items.barcode_or_item_code"
    }));

    if (Number(product.track_stock)) {
      if (availableStock <= 0) {
        console.error({
          reward_id: row.redeem_item_id,
          reward_name: row.reward_name || "Reward Item",
          linked_inventory_item_id: product.id,
          linked_inventory_item_name: product.name,
          current_branch_id: saleStoreId,
          branch_stock_quantity: availableStock,
          cartProductId: "reward-" + code,
          branchId: saleStoreId,
          inventoryRecord,
          availableStock,
          validationSource: "rewardClaimTransactionItems.product_store_inventory",
          errorReason: "ACTUAL_STOCK_ZERO"
        });
        throw httpError(400, "Reward validation failed: actual stock is zero.");
      } else {
        console.info("[reward-stock-validation]", JSON.stringify({
          reason: "PASS",
          reward_id: row.redeem_item_id,
          reward_name: row.reward_name || "Reward Item",
          rewardProductId: row.redeem_item_id,
          linked_inventory_item_id: product.id,
          linked_inventory_item_name: product.name,
          cartProductId: product.id,
          current_branch_id: saleStoreId,
          branch_stock_quantity: availableStock,
          inventoryRecordFound
        }));
      }
    }

    const claimedStoreId = nullablePositiveId(row.claimed_store_id);
    if (claimedStoreId && Number(claimedStoreId) !== Number(saleStoreId)) {
      throw httpError(403, "Reward claim belongs to another branch.");
    }

    results.push({
      claimId: Number(row.id),
      claim_id: Number(row.id),
      redemptionCode: code,
      redeemItemId: nullablePositiveId(row.redeem_item_id),
      rewardName: row.reward_name || "Reward Item",
      productId: product.id,
      productName: product.name,
      linkedInventoryItemId: product.id,
      linkedInventoryItemName: product.name,
      cartProductId: "reward-" + code
    });
  }

  return results;
}

async function completeRewardClaimsInTransaction(connection, rewardClaimItems, transactionId, user, saleStoreId, saleStoreName) {
  for (const rewardItem of rewardClaimItems || []) {
    const [claimUpdate] = await connection.execute(
      `UPDATE customer_reward_claims_live
       SET status = 'claimed',
           transaction_id = ?,
           claimed_by_user_id = ?,
           claimed_by_name = ?,
           claimed_store_id = ?,
           claimed_store_name = ?,
           claimed_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE redemption_code = ?
         AND status = 'pending_claim'
         AND transaction_id IS NULL`,
      [
        transactionId,
        nullablePositiveId(user?.id),
        historyEmployeeName(user),
        saleStoreId,
        saleStoreName,
        rewardItem.redemptionCode
      ]
    );
    if (!claimUpdate.affectedRows) {
      throw httpError(400, "Reward claim could not be completed for this sale.");
    }
  }
}

async function resolveSaleDiscount(connection, body, user, saleStoreId, subtotalAmount, transactionReference) {
  const discountId = nullablePositiveId(body.discountId || body.discount_id || body.selectedDiscountId || body.selected_discount_id);
  if (discountId) {
    const [rows] = await connection.execute(
      `SELECT id, name, discount_type, value, restricted_access
       FROM discounts
       WHERE id = ?
         AND is_active = 1
         AND (available_all_stores = 1 OR EXISTS (
           SELECT 1 FROM discount_stores
           WHERE discount_stores.discount_id = discounts.id
             AND discount_stores.store_id = ?
         ))
       LIMIT 1`,
      [discountId, saleStoreId]
    );
    const discount = rows[0];
    if (!discount) throw httpError(400, "Selected discount is not available for this branch.");
    const authorizationRequired = Number(discount.restricted_access || 0)
      ? await isSecurityActionRequired("discounts", saleStoreId)
      : false;
    const authorization = authorizationRequired
      ? await validateRestrictedDiscountAuthorization(connection, body, user, saleStoreId, transactionReference)
      : { id: null, approvedBy: null };
    const discountAmount = calculateDiscountAmount(discount.discount_type, discount.value, subtotalAmount);
    validateOfflineDiscountSnapshot(body, discount, discountAmount);
    return {
      discountId: discount.id,
      discountName: discount.name,
      discountType: discount.discount_type,
      discountValue: roundMoney(discount.value),
      discountAuthorizationId: authorization.id,
      discountAuthorizedBy: authorization.approvedBy,
      discountAmount
    };
  }

  const manualDiscount = Math.min(subtotalAmount, Math.max(0, roundMoney(body.discountAmount ?? body.discount_amount ?? body.discount)));
  if (manualDiscount > 0) {
    throw httpError(403, "Cashiers can only apply configured discounts.");
  }
  return {
    discountId: null,
    discountName: null,
    discountType: null,
    discountValue: null,
    discountAuthorizationId: null,
    discountAuthorizedBy: null,
    discountAmount: 0
  };
}

function validateOfflineDiscountSnapshot(body, discount, discountAmount) {
  const source = body || {};
  if (source.offlineOrigin !== true && source.offline_origin !== true) return;
  const fields = ["discountName", "discountType", "discountValue", "discountAmount"];
  if (!fields.some(function (field) {
    return Object.prototype.hasOwnProperty.call(source, field);
  })) return;

  const mismatches = [];
  if (Object.prototype.hasOwnProperty.call(source, "discountName") &&
      String(source.discountName || "") !== String(discount.name || "")) mismatches.push("name");
  if (Object.prototype.hasOwnProperty.call(source, "discountType") &&
      String(source.discountType || "").toLowerCase() !== String(discount.discount_type || "").toLowerCase()) {
    mismatches.push("type");
  }
  if (Object.prototype.hasOwnProperty.call(source, "discountValue") &&
      Math.abs(Number(source.discountValue || 0) - Number(discount.value || 0)) > 0.0001) {
    mismatches.push("value");
  }
  if (Object.prototype.hasOwnProperty.call(source, "discountAmount") &&
      Math.abs(Number(source.discountAmount || 0) - discountAmount) > 0.009) {
    mismatches.push("amount");
  }
  if (mismatches.length) {
    throw httpError(409, "The saved discount changed while this register was offline. Refresh discounts and review the sale.");
  }
}

async function validateRestrictedDiscountAuthorization(connection, body, user, saleStoreId, transactionReference) {
  const authorizationId = nullablePositiveId(body.discountAuthorizationId || body.discount_authorization_id || body.authorizationId || body.authorization_id);
  const requesterId = nullablePositiveId(user?.id);
  if (!authorizationId) throw httpError(403, "Manager authorization is required for this discount.");
  if (!requesterId) throw httpError(401, "Authentication is required.");

  const [rows] = await connection.execute(
    `SELECT id, approved_by_name, transaction_reference, offline_approval_id
     FROM pos_authorization_audit_logs
     WHERE id = ?
       AND action_type = 'Apply Restricted Discount'
       AND authorization_status = 'approved'
       AND requested_by = ?
       AND store_id = ?
       AND created_at >= DATE_SUB(NOW(), INTERVAL 4 HOUR)
     LIMIT 1
     FOR UPDATE`,
    [authorizationId, requesterId, saleStoreId]
  );
  const authorization = rows[0];
  if (!authorization) throw httpError(403, "Manager authorization is required for this discount.");
  const existingReference = nullableText(authorization.transaction_reference);
  const clientTransactionId = nullableText(body.clientTransactionId || body.client_transaction_id);
  if (authorization.offline_approval_id &&
      (!clientTransactionId || existingReference !== "sakamotoCashierDraft:" + clientTransactionId)) {
    throw httpError(403, "This offline discount approval is associated with a different sale.");
  }
  if (existingReference && existingReference !== transactionReference && !existingReference.startsWith("sakamotoCashierDraft:")) {
    throw httpError(403, "This discount authorization has already been used.");
  }
  await connection.execute(
    "UPDATE pos_authorization_audit_logs SET transaction_reference = ? WHERE id = ?",
    [transactionReference, authorizationId]
  );
  return {
    id: authorization.id,
    approvedBy: authorization.approved_by_name || null
  };
}

function calculateDiscountAmount(type, value, subtotalAmount) {
  const subtotal = Math.max(0, roundMoney(subtotalAmount));
  const discountValue = Math.max(0, Number(value || 0));
  if (!subtotal || !discountValue) return 0;
  if (String(type || "").toLowerCase() === "percentage") {
    return Math.min(subtotal, roundMoney(subtotal * Math.min(100, discountValue) / 100));
  }
  return Math.min(subtotal, roundMoney(discountValue));
}

function normalizeSaleStatus(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "paid") return "Paid";
  if (normalized === "completed" || normalized === "complete") return "Completed";
  if (normalized === "cancelled" || normalized === "canceled") return "Cancelled";
  return "Completed";
}

function resolveSalePayment(body) {
  const source = body || {};
  const rawMethod = nullableText(source.paymentMethod || source.payment_method) || "cash";
  const methodKey = paymentMethodKey(rawMethod);
  const isWalletPayment = isWalletPaymentMethod(rawMethod);
  const isCardPayment = isCardPaymentMethod(rawMethod);
  const explicitProvider = nullableText(source.paymentProvider || source.payment_provider || source.provider);
  const walletProvider = nullableText(source.walletProvider || source.wallet_provider || (isWalletPayment ? explicitProvider : null));
  const cardProvider = nullableText(source.cardProvider || source.card_provider || source.cardType || source.card_type || (isCardPayment ? explicitProvider : null));

  if (methodKey === "cash") {
    return {
      paymentMethod: "Cash",
      paymentProvider: null,
      walletProvider: null,
      cardProvider: null,
      isWalletPayment: false,
      isCardPayment: false
    };
  }

  if (isWalletPayment) {
    const provider = walletProvider || explicitProvider;
    return {
      paymentMethod: provider || "Digital Wallet",
      paymentProvider: provider || "Digital Wallet",
      walletProvider: provider || null,
      cardProvider: null,
      isWalletPayment: true,
      isCardPayment: false
    };
  }

  if (isCardPayment) {
    const provider = cardProvider || explicitProvider;
    return {
      paymentMethod: provider || paymentDisplayText(rawMethod) || "Card",
      paymentProvider: provider || null,
      walletProvider: null,
      cardProvider: provider || null,
      isWalletPayment: false,
      isCardPayment: true
    };
  }

  return {
    paymentMethod: paymentDisplayText(rawMethod) || explicitProvider || "Cash",
    paymentProvider: explicitProvider || null,
    walletProvider: null,
    cardProvider: null,
    isWalletPayment: false,
    isCardPayment: false
  };
}

function resolveWalletPaymentStatus(body, isWalletPayment) {
  if (!isWalletPayment) return null;
  const source = body || {};
  const status = String(source.paymentStatus || source.payment_status || "").trim().toLowerCase();
  if (status !== "received") {
    throw httpError(400, "Confirm that the e-wallet payment was received before completing the sale.");
  }
  return "received";
}

function paymentMethodKey(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function isWalletPaymentMethod(value) {
  return ["ewallet", "digitalwallet", "wallet"].includes(paymentMethodKey(value));
}

function isCardPaymentMethod(value) {
  return ["card", "creditcard", "debitcard"].includes(paymentMethodKey(value));
}

function paymentDisplayText(value) {
  const text = nullableText(value);
  if (!text) return "";
  const key = paymentMethodKey(text);
  if (key === "cash") return "Cash";
  if (isWalletPaymentMethod(text)) return "Digital Wallet";
  if (key === "card") return "Card";
  if (key === "creditcard") return "Credit Card";
  if (key === "debitcard") return "Debit Card";
  return text;
}

function resolveCashierSaleStoreId(body, user) {
  const requested = nullablePositiveId(body.storeId || body.store_id || body.branchId || body.branch_id);
  if (String(user && user.role || "").toLowerCase() === "cashier") {
    return resolveCashierBranchId(user, requested);
  }
  const allowedStoreIds = accessibleStoreIds(user);
  if (allowedStoreIds.length) {
    if (requested) {
      if (!allowedStoreIds.includes(requested)) {
        throw httpError(403, "This cashier cannot create sales for the selected branch.");
      }
      return requested;
    }
    if (allowedStoreIds.length === 1) return allowedStoreIds[0];
    throw httpError(400, "Select a branch before completing the sale.");
  }
  if (requested) return requested;
  const fallback = nullablePositiveId(user?.branchId || user?.branch_id || user?.storeId || user?.store_id);
  if (fallback) return fallback;
  throw httpError(400, "Cashier sales require an assigned branch.");
}

async function findIdempotentSale(connection, body, user, saleStoreId) {
  const clientTransactionId = nullableText(body.clientTransactionId || body.client_transaction_id);
  const transactionReference = nullableText(body.transactionReference || body.receiptNumber || body.receipt_number);
  const temporaryOfflineReference = resolveTemporaryOfflineReference(body, clientTransactionId);
  if (!clientTransactionId && !transactionReference) return null;
  if (clientTransactionId && !/^[A-Za-z0-9_-]{16,64}$/.test(clientTransactionId)) {
    throw httpError(400, "Client transaction id must be a valid 16-64 character identifier.");
  }

  const identityConditions = [];
  const identityValues = [];
  if (clientTransactionId) {
    identityConditions.push("client_transaction_id = ?");
    identityValues.push(clientTransactionId);
  } else if (transactionReference) {
    identityConditions.push("reference_number = ?");
    identityValues.push(transactionReference);
  }
  let [rows] = await connection.execute(
    `SELECT *
     FROM cashier_transactions
     WHERE ${identityConditions.join(" OR ")}
     LIMIT 2
     FOR UPDATE`,
    identityValues
  );
  if (!rows.length && clientTransactionId && transactionReference) {
    [rows] = await connection.execute(
      `SELECT *
       FROM cashier_transactions
       WHERE reference_number = ?
       LIMIT 2
       FOR UPDATE`,
      [transactionReference]
    );
  }
  if (!rows.length) return null;
  if (rows.length !== 1) throw httpError(409, "Offline transaction identity conflicts with an existing sale.");

  const existing = rows[0];
  const matchingClientTransactionId = Boolean(clientTransactionId) &&
    String(existing.client_transaction_id || "") === clientTransactionId;
  const matchingTransactionReference = Boolean(transactionReference) &&
    String(existing.reference_number || "") === String(transactionReference);
  if (temporaryOfflineReference && !matchingClientTransactionId) {
    throw httpError(409, "Offline transaction identity does not match the existing client transaction ID.");
  }
  if (!matchingClientTransactionId && !matchingTransactionReference) {
    throw httpError(409, "The existing transaction could not be matched safely; reconcile this sale before retrying.");
  }
  if (transactionReference && !matchingTransactionReference && !matchingClientTransactionId) {
    throw httpError(409, "The existing transaction does not match this sale; reconcile it before retrying.");
  }
  const payment = resolveSalePayment(body);
  const paymentStatus = resolveWalletPaymentStatus(body, payment.isWalletPayment);
  const walletReferenceNumber = nullableText(body.walletReferenceNumber || body.wallet_reference_number ||
    body.referenceNumber || body.reference_number || body.paymentReference || body.payment_reference || body.reference);
  const paymentReference = nullableText(body.paymentReference || body.payment_reference || body.reference || walletReferenceNumber);
  const gcashReferenceNumber = nullableText(body.gcashReferenceNumber || body.gcash_reference_number ||
    walletReferenceNumber || paymentReference);
  const gcashSenderName = nullableText(body.gcashSenderName || body.gcash_sender_name);
  const paymentNotes = nullableText(body.paymentNotes || body.payment_notes || body.notes);
  const amountReceived = roundMoney(body.amountReceived ?? body.amount_received);
  const amountPaid = roundMoney(body.amountPaid ?? body.amount_paid ?? body.amountReceived ?? body.amount_received);
  const totalAmount = roundMoney(body.totalAmount ?? body.total_amount);
  const expectedItems = aggregateSaleItems((Array.isArray(body.items) ? body.items : []).map(function (item) {
    const rawVariantId = item && (item.variantId ?? item.variant_id);
    return {
      productId: Number(item && (item.productId || item.id)),
      variantId: rawVariantId === undefined || rawVariantId === null || rawVariantId === "" ? null : Number(rawVariantId),
      quantity: Number(item && item.quantity),
      unitPrice: Number(item && (item.unitPrice ?? item.price ?? 0))
    };
  }).filter(function (item) {
    return Number.isInteger(item.productId) && item.productId > 0 &&
      (item.variantId === null || Number.isInteger(item.variantId) && item.variantId > 0) &&
      Number.isFinite(item.quantity) && item.quantity > 0;
  })).map(function (item) {
    return [Number(item.productId), item.variantId === null ? 0 : Number(item.variantId), Number(item.quantity), roundMoney(item.unitPrice)];
  }).sort(function (left, right) {
    return left[0] - right[0] || left[1] - right[1];
  });
  const matches = Number(existing.store_id) === Number(saleStoreId) &&
    Number(existing.cashier_id) === Number(user && user.id) &&
    (!transactionReference || matchingTransactionReference || matchingClientTransactionId) &&
    ["completed", "paid"].includes(String(existing.status || "").toLowerCase()) &&
    String(existing.transaction_type || "").toLowerCase() === "sale" &&
    String(existing.payment_method || "").toLowerCase() === String(payment.paymentMethod || "").toLowerCase() &&
    String(existing.payment_status || "") === String(paymentStatus || "") &&
    String(existing.payment_provider || "") === String(payment.paymentProvider || "") &&
    String(existing.payment_reference || "") === String(paymentReference || "") &&
    String(existing.wallet_provider || "") === String(payment.walletProvider || "") &&
    String(existing.wallet_reference_number || "") === String(payment.isWalletPayment ? walletReferenceNumber || "" : "") &&
    String(existing.gcash_reference_number || "") === String(payment.isWalletPayment &&
      String(payment.walletProvider || "").toLowerCase() === "gcash" ? gcashReferenceNumber || "" : "") &&
    String(existing.gcash_sender_name || "") === String(gcashSenderName || "") &&
    String(existing.payment_notes || "") === String(paymentNotes || "") &&
    Math.abs(Number(existing.amount_received || 0) - amountReceived) < 0.01 &&
    Math.abs(Number(existing.amount_paid || 0) - amountPaid) < 0.01 &&
    Math.abs(Number(existing.total_amount || 0) - totalAmount) < 0.01 &&
    Math.abs(Number(existing.discount_amount || 0) - Number(body.discountAmount || body.discount_amount || 0)) < 0.01 &&
    (!temporaryOfflineReference || !existing.temporary_offline_reference ||
      isEquivalentTemporaryOfflineReference(existing.temporary_offline_reference, temporaryOfflineReference, clientTransactionId));
  if (!matches) {
    throw httpError(409, "The existing transaction does not match this sale; reconcile it before retrying.");
  }

  const [itemRows] = await connection.execute(
    `SELECT product_id, variant_id, variant_name, quantity, unit_price, item_name, category
     FROM cashier_transaction_items
     WHERE transaction_id = ? AND line_type = 'sale'
     ORDER BY product_id, variant_id`,
    [existing.id]
  );
  const savedItems = itemRows.map(function (item) {
    return [
      Number(item.product_id),
      item.variant_id === null || item.variant_id === undefined ? 0 : Number(item.variant_id),
      Number(item.quantity),
      roundMoney(item.unit_price)
    ];
  }).sort(function (left, right) {
    return left[0] - right[0] || left[1] - right[1];
  });
  if (JSON.stringify(savedItems) !== JSON.stringify(expectedItems)) {
    throw httpError(409, "Offline transaction identity conflicts with the saved sale items.");
  }

  if (temporaryOfflineReference && !existing.temporary_offline_reference) {
    await connection.execute(
      "UPDATE cashier_transactions SET temporary_offline_reference = ? WHERE id = ? AND temporary_offline_reference IS NULL",
      [temporaryOfflineReference, existing.id]
    );
  }

  const savedTemporaryOfflineReference = existing.temporary_offline_reference || temporaryOfflineReference || null;
  return {
    message: matchingClientTransactionId
      ? "Sale was already synchronized."
      : "Sale was already completed and has been reconciled by transaction reference.",
    sale: {
      id: Number(existing.id),
      referenceNumber: normalizeReceiptNumber(existing.reference_number),
      storeId: Number(existing.store_id),
      store_id: Number(existing.store_id),
      storeName: existing.store_name || "",
      store_name: existing.store_name || "",
      status: existing.status,
      transactionType: existing.transaction_type,
      transaction_type: existing.transaction_type,
      paymentMethod: existing.payment_method,
      payment_method: existing.payment_method,
      paymentStatus: existing.payment_status || "",
      payment_status: existing.payment_status || "",
      clientTransactionId: existing.client_transaction_id || clientTransactionId,
      client_transaction_id: existing.client_transaction_id || clientTransactionId,
      temporaryOfflineReference: savedTemporaryOfflineReference,
      temporary_offline_reference: savedTemporaryOfflineReference,
      offlineOrigin: Boolean(savedTemporaryOfflineReference),
      offline_origin: Boolean(savedTemporaryOfflineReference),
      syncStatus: savedTemporaryOfflineReference ? "synced" : "",
      sync_status: savedTemporaryOfflineReference ? "synced" : "",
      paymentProvider: existing.payment_provider || "",
      payment_provider: existing.payment_provider || "",
      paymentReference: existing.payment_reference || "",
      payment_reference: existing.payment_reference || "",
      walletProvider: existing.wallet_provider || "",
      wallet_provider: existing.wallet_provider || "",
      walletReferenceNumber: existing.wallet_reference_number || "",
      wallet_reference_number: existing.wallet_reference_number || "",
      amountReceived: Number(existing.amount_received || 0),
      amountPaid: Number(existing.amount_paid || 0),
      discountAmount: Number(existing.discount_amount || 0),
      totalAmount: Number(existing.total_amount || 0),
      items: itemRows.map(function (item) {
        return {
          productId: Number(item.product_id),
          variantId: item.variant_id === null || item.variant_id === undefined ? null : Number(item.variant_id),
          variantName: item.variant_name || "",
          itemName: item.item_name,
          name: item.item_name,
          category: item.category || "",
          quantity: Number(item.quantity),
          unitPrice: Number(item.unit_price)
        };
      })
    }
  };
}

function resolveTemporaryOfflineReference(body, clientTransactionId) {
  const source = body || {};
  const offlineOrigin = source.offlineOrigin === true || source.offline_origin === true;
  const suppliedReference = nullableText(
    source.temporaryOfflineReference || source.temporary_offline_reference
  );
  if (!offlineOrigin) {
    if (suppliedReference) {
      throw httpError(400, "Temporary offline references require an offline-origin transaction.");
    }
    return null;
  }
  if (!clientTransactionId || !/^[A-Za-z0-9_-]{16,64}$/.test(clientTransactionId)) {
    throw httpError(400, "Offline-origin sales require a valid client transaction ID.");
  }
  const legacyReference = "OFFLINE-" + clientTransactionId;
  if (suppliedReference === legacyReference ||
      suppliedReference === temporaryOfflineReferenceForClientId(clientTransactionId)) {
    return suppliedReference;
  }
  const registerId = nullableText(source.registerId || source.register_id);
  const shortReferenceMatch = suppliedReference && suppliedReference.match(/^OFF-(\d{6})-([A-Z0-9]{7})$/);
  if (shortReferenceMatch &&
      shortReferenceMatch[2] === offlineReferenceSuffix(clientTransactionId)) {
    return suppliedReference;
  }
  const referenceMatch = suppliedReference && suppliedReference.match(/^OFF-(\d{6})-(\d{3,})-([A-Za-z0-9_-]+)$/);
  const expectedRegisterSuffix = registerId ? Buffer.from(registerId, "utf8").toString("base64url") : "";
  const compactRegisterSuffix = registerId ? compactOfflineRegisterSuffix(registerId) : "";
  if (!referenceMatch || !/^[A-Za-z0-9_-]{16,64}$/.test(registerId) ||
      ![expectedRegisterSuffix, compactRegisterSuffix].includes(referenceMatch[3])) {
    throw httpError(400, "Temporary offline reference does not match the client transaction ID.");
  }
  return suppliedReference;
}

function offlineReferenceSuffix(clientTransactionId) {
  const value = String(clientTransactionId || "");
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(7, "0");
}

function compactOfflineRegisterSuffix(registerId) {
  const value = String(registerId || "");
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(7, "0");
}

function temporaryOfflineReferenceForClientId(clientTransactionId) {
  const clientId = String(clientTransactionId || "");
  const hexId = clientId.replace(/-/g, "");
  if (!/^[a-f0-9]{32}$/i.test(hexId)) return "OFFLINE-" + clientId;
  return "OFF-" + Buffer.from(hexId, "hex").toString("base64url");
}

function isEquivalentTemporaryOfflineReference(savedReference, expectedReference, clientTransactionId) {
  return String(savedReference) === expectedReference ||
    String(savedReference) === "OFFLINE-" + String(clientTransactionId || "") ||
    String(savedReference) === temporaryOfflineReferenceForClientId(clientTransactionId);
}

async function lockCashierTransaction(connection, identifier, user) {
  const value = nullableText(identifier);
  if (!value) throw httpError(400, "Transaction reference is required.");
  const saleStoreIds = accessibleStoreIds(user);
  const byId = Number(value);
  const isId = Number.isInteger(byId) && byId > 0;
  const referenceExpression = receiptNumberWithoutNbspSql("reference_number");
  const [rows] = await connection.execute(
    `SELECT * FROM cashier_transactions
     WHERE ${isId ? "id = ?" : "(reference_number = ? OR " + referenceExpression + " = ?)"}
     LIMIT 1
     FOR UPDATE`,
    isId ? [byId] : [value, normalizeReceiptNumber(value)]
  );
  const transaction = rows[0];
  if (!transaction) throw httpError(404, "Transaction was not found.");
  if (saleStoreIds.length && !saleStoreIds.includes(Number(transaction.store_id))) {
    throw httpError(403, "Transaction belongs to another branch.");
  }
  return transaction;
}

async function listCashierTransactionItems(connection, transactionId) {
  const [rows] = await connection.execute(
    `SELECT cashier_transaction_items.*, products.track_stock, products.sold_by, products.default_purchase_cost,
            products.expiration_date
     FROM cashier_transaction_items
     LEFT JOIN products ON products.id = cashier_transaction_items.product_id
     WHERE cashier_transaction_items.transaction_id = ?
     FOR UPDATE`,
    [transactionId]
  );
  return rows;
}

async function restoreTransactionItemStock(connection, transaction, item, quantity, reason, user) {
  const restoreQuantity = roundStock(quantity);
  const variantId = Number(item.variant_id || 0);
  const isVariant = Number.isInteger(variantId) && variantId > 0;
  if (restoreQuantity <= 0 || (!isVariant && !Number(item.track_stock || 0)) || !item.product_id) return;
  const product = {
    id: item.product_id,
    name: item.item_name,
    default_purchase_cost: item.default_purchase_cost,
    expiration_date: item.expiration_date
  };
  const storeStock = isVariant
    ? await lockVariantStock(connection, product, variantId, transaction.store_id)
    : await lockStoreStock(connection, product, transaction.store_id, false);
  if (!storeStock) throw httpError(409, "The original variant is no longer registered in its sale branch.");
  const stockBefore = Number(storeStock.inStock || 0);
  const restoredFromOriginalBatches = await restoreInventoryBatchAllocations(connection, item.id, restoreQuantity);
  const stockAfter = isVariant
    ? await setVariantStoreStock(
      connection,
      product,
      variantId,
      transaction.store_id,
      roundStock(stockBefore + restoreQuantity),
      { skipBatchSync: restoredFromOriginalBatches }
    )
    : await setStoreStock(
      connection,
      product,
      transaction.store_id,
      roundStock(stockBefore + restoreQuantity),
      false,
      { skipBatchSync: restoredFromOriginalBatches }
    );
  await connection.execute(
    `INSERT INTO inventory_history
     (product_id, variant_id, item_name, store_id, store_name, employee_id, employee_name, created_by,
      reason, stock_before, adjustment, stock_after, unit_cost, reference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.product_id,
      isVariant ? variantId : null,
      item.item_name,
      transaction.store_id,
      transaction.store_name,
      nullablePositiveId(user?.id),
      historyEmployeeName(user),
      historyEmployeeName(user),
      reason,
      stockBefore,
      restoreQuantity,
      stockAfter,
      storeStock.unitCost ?? item.default_purchase_cost,
      transaction.reference_number
    ]
  );
}

async function reverseVoidedSaleLoyaltyPoints(connection, transaction) {
  const accountId = nullablePositiveId(transaction.customer_account_id);
  const earned = nullablePositiveId(transaction.loyalty_points_earned);
  if (!accountId || !earned) return null;
  await expireCustomerPointsInTransaction(connection, accountId);

  const [accountRows] = await connection.execute(
    `SELECT id, user_id, points_balance
     FROM customer_loyalty_accounts_live
     WHERE id = ?
     FOR UPDATE`,
    [accountId]
  );
  const account = accountRows[0];
  if (!account) return null;

  const idempotencyKey = ["void", accountId, transaction.reference_number].join(":").slice(0, 190);
  const [existingRows] = await connection.execute(
    `SELECT id, balance_after
     FROM customer_loyalty_ledger_live
     WHERE idempotency_key = ?
     LIMIT 1`,
    [idempotencyKey]
  );
  if (existingRows.length) {
    return {
      customerAccountId: accountId,
      pointsReversed: 0,
      balanceAfter: Number(existingRows[0].balance_after || account.points_balance || 0),
      alreadyReversed: true
    };
  }

  const [reversalRows] = await connection.execute(
    `SELECT COALESCE(SUM(CASE WHEN points_delta < 0 THEN -points_delta ELSE 0 END), 0) AS reversed_points
     FROM customer_loyalty_ledger_live
     WHERE customer_account_id = ?
       AND reference_id = ?
       AND reference_type IN ('refund', 'void')`,
    [accountId, transaction.reference_number]
  );
  const alreadyReversed = nullablePositiveId(reversalRows[0] && reversalRows[0].reversed_points) || 0;
  const target = Math.max(0, earned - alreadyReversed);
  if (target <= 0) return null;
  const balance = Number(account.points_balance || 0);
  const balanceDeducted = Math.min(balance, target);
  const nextBalance = Math.max(0, balance - target);
  await connection.execute(
    "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [nextBalance, accountId]
  );
  await connection.execute(
    `INSERT INTO customer_loyalty_ledger_live
     (customer_account_id, user_id, store_id, store_name, action, points_delta, balance_after,
      reference_type, reference_id, idempotency_key, note)
     VALUES (?, ?, ?, ?, 'adjusted', ?, ?, 'void', ?, ?, ?)`,
    [
      accountId,
      account.user_id,
      transaction.store_id || null,
      transaction.store_name || null,
      -target,
      nextBalance,
      transaction.reference_number,
      idempotencyKey,
      "Voided sale " + transaction.reference_number
    ]
  );
  return {
    customerAccountId: accountId,
    pointsReversed: target,
    points_reversed: target,
    balanceDeducted,
    balance_deducted: balanceDeducted,
    balanceAfter: nextBalance,
    balance_after: nextBalance
  };
}

async function restoreVoidedRewardPoints(connection, transaction) {
  const [claimRows] = await connection.execute(
    `SELECT id, customer_account_id, user_id, reward_name, points_used, redemption_code
     FROM customer_reward_claims_live
     WHERE transaction_id = ?
       AND status = 'claimed'
       AND points_used > 0
     FOR UPDATE`,
    [transaction.id]
  );
  const restoreExpiresAtSql = claimRows.length
    ? loyaltyExpirationSql(await getLoyaltyConfiguration())
    : "NULL";
  const restorations = [];
  for (const claim of claimRows) {
    const accountId = nullablePositiveId(claim.customer_account_id);
    const pointsUsed = nullablePositiveId(claim.points_used);
    if (!accountId || !pointsUsed) continue;
    const idempotencyKey = ["reward-void", accountId, claim.id].join(":").slice(0, 190);
    const [existingRows] = await connection.execute(
      `SELECT id
       FROM customer_loyalty_ledger_live
       WHERE idempotency_key = ?
       LIMIT 1`,
      [idempotencyKey]
    );
    if (existingRows[0]) continue;
    const [accountRows] = await connection.execute(
      `SELECT id, user_id, points_balance
       FROM customer_loyalty_accounts_live
       WHERE id = ?
       FOR UPDATE`,
      [accountId]
    );
    const account = accountRows[0];
    if (!account) continue;
    const nextBalance = Number(account.points_balance || 0) + pointsUsed;
    await connection.execute(
      "UPDATE customer_loyalty_accounts_live SET points_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [nextBalance, accountId]
    );
    await connection.execute(
      `INSERT INTO customer_loyalty_ledger_live
       (customer_account_id, user_id, store_id, store_name, action, points_delta, expires_at, balance_after,
        reference_type, reference_id, idempotency_key, note)
       VALUES (?, ?, ?, ?, 'adjusted', ?, ${restoreExpiresAtSql}, ?, 'reward_void', ?, ?, ?)`,
      [
        accountId,
        account.user_id,
        transaction.store_id || null,
        transaction.store_name || null,
        pointsUsed,
        nextBalance,
        transaction.reference_number,
        idempotencyKey,
        "Reward points restored by void " + transaction.reference_number
      ]
    );
    await connection.execute(
      `UPDATE customer_reward_claims_live
       SET status = 'cancelled',
           cancelled_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [claim.id]
    );
    restorations.push({
      claimId: Number(claim.id),
      claim_id: Number(claim.id),
      redemptionCode: claim.redemption_code || "",
      redemption_code: claim.redemption_code || "",
      rewardName: claim.reward_name || "",
      reward_name: claim.reward_name || "",
      pointsRestored: pointsUsed,
      points_restored: pointsUsed,
      balanceAfter: nextBalance,
      balance_after: nextBalance
    });
  }
  return restorations;
}

function roundMoney(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? Math.max(0, Math.round(number * 100) / 100) : 0;
}

function historyEmployeeName(user) {
  return nullableText(user?.fullName || user?.full_name || user?.username) || "System";
}

async function resolveSaleCustomer(body) {
  const customerIdentifier = nullableText(
    body.customerQr ||
    body.customer_qr ||
    body.qrPayload ||
    body.qr_payload ||
    body.customerCode ||
    body.customer_code ||
    body.customerId ||
    body.customer_id
  );
  if (!customerIdentifier) return null;
  return lookupCustomerByQr(customerIdentifier);
}

function nullablePositiveId(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function roundStock(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

module.exports = {
  getInventorySyncState,
  cashierReceiptConfiguration,
  completeCashierSale,
  getCashierTransactionStoreId,
  voidCashierSale,
  deleteCategory,
  deleteDiscount,
  deleteProduct,
  deleteProductFromStore,
  listCategories,
  listDiscounts,
  listProducts,
  listProductConversionBatches,
  queryProductInventoryAttributes,
  findSimilarProducts,
  reserveProductBarcode,
  saveCategory,
  saveDiscount,
  saveProduct,
  updateCategory,
  updateDiscount,
  updateProduct,
  __test: {
    isTransientTransactionError,
    retryTransientTransaction,
    mapProductRow,
    branchStockForProduct,
    summarizeStoreStockAttention,
    resolveWalletPaymentStatus,
    resolveSaleDiscount,
    resolveTemporaryOfflineReference,
    temporaryOfflineReferenceForClientId,
    findIdempotentSale,
    isSaleIdentityDuplicate,
    saleReceiptSnapshot,
    rewardClaimTransactionItems,
    completeRewardClaimsInTransaction,
    normalizeProductVariants,
    validateProductPricing,
    validateProductVariants,
    validateVariantConversionReadiness,
    normalizeVariantConversionSummary,
    normalizeExistingBatchSnapshots,
    validateVariantConversionSummary,
    aggregateVariantStoreStocks,
    applyVariantStockTotals,
    applyVariantBatchTotals,
    applyNewVariantBatchTotals,
    validateNewVariantBatchInventory,
    persistNewVariantBatchStocks,
    validateProductInitialBatches,
    applyInitialBatchCostDefaults,
    syncProductVariants,
    initializeExistingProductVariantStocks,
    aggregateSaleItems,
    loadBarcodeLabelData
  }
};
