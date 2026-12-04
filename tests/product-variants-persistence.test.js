const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const productService = require(path.join(root, "backend/services/productService"));
const inventoryBatchService = require(path.join(root, "backend/services/inventoryBatchService"));
const serviceSource = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");
const schemaSource = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");

test("variant stock normalization retains only valid positive store ids", () => {
  const [variant] = productService.__test.normalizeProductVariants([{
    id: 12,
    name: "Large",
    price: "14.50",
    stocks: { "3": "2", "7": "5", "0": "9", invalid: "1" }
  }]);

  assert.equal(variant.id, 12);
  assert.equal(variant.name, "Large");
  assert.equal(variant.price, 14.5);
  assert.deepEqual(variant.storeStocks, [
    { storeId: 3, inStock: 2 },
    { storeId: 7, inStock: 5 }
  ]);
});

test("variant branch availability normalizes independently without changing recorded stock", () => {
  const [variant] = productService.__test.normalizeProductVariants([{
    id: 12,
    name: "Large",
    price: 14.5,
    storeStocks: [
      { storeId: 2, inStock: 13, isAvailable: false },
      { storeId: 3, inStock: 4, isAvailable: true }
    ]
  }]);

  assert.deepEqual(variant.storeStocks, [
    { storeId: 2, inStock: 13, isAvailable: false },
    { storeId: 3, inStock: 4, isAvailable: true }
  ]);
  const product = {
    hasVariants: true,
    storeStocks: [{ storeId: 2, inStock: 0 }, { storeId: 3, inStock: 0 }],
    variants: [variant]
  };
  productService.__test.applyVariantStockTotals(product, [2, 3]);

  assert.deepEqual(product.storeStocks.map((stock) => stock.inStock), [13, 4]);
  assert.deepEqual(variant.storeStocks.map((stock) => stock.isAvailable), [false, true]);
});

test("variant product list totals come from its variants, not stale parent stock", () => {
  const product = {
    hasVariants: true,
    storeStocks: [
      { storeId: 2, inStock: 15, sellableStock: 15 },
      { storeId: 3, inStock: 8, sellableStock: 8 }
    ],
    variants: [{
      storeStocks: [
        { storeId: 2, inStock: 9, sellableStock: 9 },
        { storeId: 3, inStock: 4, sellableStock: 3, expiredStock: 1 }
      ]
    }]
  };

  productService.__test.aggregateVariantStoreStocks([product]);

  assert.deepEqual(product.storeStocks.map(function (stock) {
    return [stock.storeId, stock.inStock, stock.sellableStock, stock.expiredStock];
  }), [
    [2, 9, 9, 0],
    [3, 4, 3, 1]
  ]);
  assert.equal(product.inStock, 13);
  assert.equal(product.sellableInStock, 12);
  assert.equal(product.expiredInStock, 1);
});

test("variant list includes unassigned batches only when a branch has one registered variant", () => {
  const variantLoader = serviceSource.slice(
    serviceSource.indexOf("async function loadProductVariants"),
    serviceSource.indexOf("function aggregateVariantStoreStocks")
  );

  assert.match(variantLoader, /variant_batches\.variant_id = product_variants\.id/);
  assert.match(variantLoader, /variant_batches\.variant_id IS NULL/);
  assert.match(variantLoader, /SELECT COUNT\(\*\)[\s\S]*registered_variants\.product_id = product_variants\.product_id/);
  assert.match(variantLoader, /registered_variant_inventory\.store_id = product_variant_store_inventory\.store_id[\s\S]*\) = 1/);
  assert.equal((variantLoader.match(/AND \$\{variantBatchAllocation\}/g) || []).length, 4);
});

test("variant branch selling prices normalize and reject invalid values", () => {
  const [variant] = productService.__test.normalizeProductVariants([{
    id: 12,
    name: "Large",
    price: 14.5,
    storeStocks: [{ storeId: 2, isAvailable: true, sellingPrice: "17.25" }]
  }]);

  assert.deepEqual(variant.storeStocks, [{
    storeId: 2,
    inStock: 0,
    isAvailable: true,
    sellingPrice: 17.25
  }]);
  productService.__test.validateProductVariants({
    hasVariants: true,
    variants: [variant]
  }, [2]);

  const [invalidVariant] = productService.__test.normalizeProductVariants([{
    name: "Large",
    price: 14.5,
    storeStocks: [{ storeId: 2, sellingPrice: "not-a-price" }]
  }]);
  assert.throws(function () {
    productService.__test.validateProductVariants({
      hasVariants: true,
      variants: [invalidVariant]
    }, [2]);
  }, /Variant branch selling prices must be zero or greater/);
});

test("registering an existing variant saves only the selected branch price without stock", async () => {
  const inserts = [];
  await productService.__test.initializeExistingProductVariantStocks({
    async execute(sql, params) {
      if (/SELECT id, variant_name FROM product_variants/.test(sql)) {
        return [[{ id: 91, variant_name: "Small" }]];
      }
      inserts.push({ sql, params });
      return [{ affectedRows: 1 }];
    }
  }, {
    id: 44,
    has_variants: 1
  }, {
    hasVariants: true,
    variants: [{
      name: "Small",
      storeStocks: [{
        storeId: 2,
        inStock: 0,
        isAvailable: true,
        sellingPrice: 27.5
      }]
    }]
  }, [2]);

  assert.equal(inserts.length, 1);
  assert.match(inserts[0].sql, /INSERT IGNORE INTO product_variant_store_inventory/);
  assert.deepEqual(inserts[0].params, [91, 2, 0, 1, 27.5]);
});

test("variant branch sale availability is read from the product master", () => {
  assert.match(serviceSource, /isAvailable: Boolean\(product\.isAvailable\)/);
  assert.match(serviceSource, /SET product_variant_store_inventory\.is_available = \?[\s\S]*WHERE product_variants\.product_id = \?/);
});

test("opening batches may be received while the product is disabled for sale", () => {
  assert.doesNotThrow(function () {
    productService.__test.validateProductInitialBatches({
      hasVariants: true,
      soldBy: "each",
      storeStocks: [{ storeId: 2, inStock: 0 }],
      variants: [{
        name: "Large",
        storeStocks: [{ storeId: 2, inStock: 0, isAvailable: false }]
      }],
      initialBatches: [{
        storeId: 2,
        variantName: "Large",
        quantity: 3,
        unitCost: 4,
        sourceType: "local_grocery",
        sourceReference: "Local market"
      }]
    }, [2]);
  });
});

test("new opening batches update only the selected variant and branch stock total", () => {
  const product = {
    variants: [{
      id: 8,
      name: "Blue",
      storeStocks: [
        { storeId: 2, inStock: 0, isAvailable: true },
        { storeId: 3, inStock: 7, isAvailable: true }
      ]
    }],
    initialBatches: [
      { storeId: 2, variantName: "Blue", quantity: 2 },
      { storeId: 2, variantName: "Blue", quantity: 3 }
    ]
  };

  productService.__test.applyNewVariantBatchTotals(product);

  assert.deepEqual(product.variants[0].storeStocks, [
    { storeId: 2, inStock: 5, isAvailable: true },
    { storeId: 3, inStock: 7, isAvailable: true }
  ]);
});

test("new variant batches require a registered, empty branch with no saved batch history", async () => {
  const product = {
    variants: [{
      id: 8,
      name: "Blue",
      storeStocks: [{ storeId: 2, inStock: 0, isAvailable: true }]
    }],
    initialBatches: [{ storeId: 2, variantName: "Blue", quantity: 2 }]
  };
  const validate = async function (stock, hasSavedBatch, isAvailable) {
    product.variants[0].storeStocks[0].isAvailable = isAvailable;
    await productService.__test.validateNewVariantBatchInventory({
      async execute(sql) {
        if (/SELECT id FROM product_variants/.test(sql)) return [[{ id: 8 }]];
        if (/SELECT in_stock/.test(sql)) return [[{ in_stock: stock }]];
        if (/FROM inventory_batches/.test(sql)) return [hasSavedBatch ? [{ id: 41 }] : []];
        throw new Error("Unexpected query: " + sql);
      }
    }, 11, product);
  };

  await assert.doesNotReject(validate(0, false, true));
  await assert.rejects(validate(4, false, true), /already has stock or batch history/);
  await assert.rejects(validate(0, true, true), /already has stock or batch history/);
  await assert.doesNotReject(validate(0, false, false));
});

test("existing variant product opening batches do not require sales to be blocked", () => {
  const editValidation = serviceSource.match(
    /if \(product\.initialBatches\.length && !isVariantConversion\) \{[\s\S]*?validateNewVariantBatchInventory\(connection, productId, product\);/
  );
  assert.ok(editValidation, "existing variant opening batches should pass through inventory validation");
  assert.match(editValidation[0], /if \(!Boolean\(Number\(existingProduct\.has_variants\)\)\)/);
  assert.doesNotMatch(editValidation[0], /existingProduct\.variant_sales_blocked/);
});

test("new variant batch persistence only writes the empty variant-branch association", async () => {
  const updates = [];
  await productService.__test.persistNewVariantBatchStocks({
    async execute(sql, params) {
      updates.push({ sql, params });
      return [{ affectedRows: 1 }];
    }
  }, {
    variants: [{ id: 8, name: "Blue" }],
    initialBatches: [
      { storeId: 2, variantName: "Blue", quantity: 2 },
      { storeId: 2, variantName: "Blue", quantity: 3 }
    ]
  });

  assert.equal(updates.length, 1);
  assert.match(updates[0].sql, /WHERE variant_id = \? AND store_id = \? AND in_stock = 0/);
  assert.deepEqual(updates[0].params, [5, 8, 2]);
});

test("saving variants applies item availability without changing recorded branch stock", async () => {
  const statements = [];
  const saved = await productService.__test.syncProductVariants({
    async execute(sql, params) {
      statements.push({ sql, params });
      if (/SELECT product_variants\.id/.test(sql)) {
        return [[{ id: 12, total_stock: 13 }]];
      }
      return [{ affectedRows: 1 }];
    },
    async query() {
      return [[], []];
    }
  }, 4, {
    variantsProvided: true,
    hasVariants: true,
    isAvailable: true,
    variants: [{
      id: 12,
      name: "Large",
      barcode: null,
      price: 14.5,
      storeStocks: [{ storeId: 2, inStock: 13, isAvailable: false }]
    }]
  }, [2]);

  const availabilityUpdate = statements.find((entry) => /ON DUPLICATE KEY UPDATE is_available/.test(entry.sql));
  assert.ok(availabilityUpdate);
  assert.match(availabilityUpdate.sql, /VALUES\(is_available\)/);
  assert.doesNotMatch(availabilityUpdate.sql, /ON DUPLICATE KEY UPDATE[^;]*in_stock/i);
  assert.deepEqual(availabilityUpdate.params, [12, 2, 13, 1, null]);
  const masterUpdate = statements.find((entry) => /SET product_variant_store_inventory\.is_available = \?/.test(entry.sql));
  assert.deepEqual(masterUpdate.params, [1, 4]);
  assert.deepEqual(saved.map((variant) => variant.stocks), [{ "2": 13 }]);
});

test("system-generated variant products receive a reserved barcode for each variant", async () => {
  const statements = [];
  const reservations = new Set(["200001"]);
  const saved = await productService.__test.syncProductVariants({
    async execute(sql, params) {
      statements.push({ sql, params });
      if (/SELECT product_variants\.id/.test(sql)) return [[]];
      if (/FROM products/.test(sql)) return [[{ barcode: "200001", product_code: null }]];
      if (/FROM product_barcode_reservations/.test(sql)) {
        return [Array.from(reservations).map(function (barcode) { return { barcode }; })];
      }
      if (/SELECT barcode FROM product_variants/.test(sql)) return [[]];
      if (/INSERT INTO product_barcode_reservations/.test(sql)) {
        reservations.add(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (/INSERT INTO product_variants/.test(sql)) return [{ insertId: 45 }];
      return [{ affectedRows: 1 }];
    },
    async query() { return [[], []]; }
  }, 4, {
    variantsProvided: true,
    autoGenerateBarcode: true,
    hasVariants: true,
    isAvailable: true,
    variants: [{ id: null, name: "Small", barcode: null, price: 15, storeStocks: [] }]
  }, [], { id: 7 });

  assert.equal(saved[0].id, 45);
  assert.equal(saved[0].barcode, "200002");
  assert.deepEqual(Array.from(reservations), ["200001", "200002"]);
  assert.ok(statements.some(function (entry) {
    return /UPDATE product_barcode_reservations/.test(entry.sql) && entry.params[1] === "200002";
  }));
});

test("saving a disabled item synchronizes availability in all registered branches", async () => {
  const statements = [];
  await productService.__test.syncProductVariants({
    async execute(sql, params) {
      statements.push({ sql, params });
      if (/SELECT product_variants\.id/.test(sql)) {
        return [[{ id: 12, total_stock: 13 }]];
      }
      return [{ affectedRows: 1 }];
    },
    async query() {
      return [[], []];
    }
  }, 4, {
    variantsProvided: true,
    hasVariants: true,
    isAvailable: false,
    variants: [{
      id: 12,
      name: "Large",
      barcode: null,
      price: 14.5,
      storeStocks: [{ storeId: 2, inStock: 13 }]
    }]
  }, [2]);

  const branchUpdate = statements.find((entry) => /ON DUPLICATE KEY UPDATE is_available/.test(entry.sql));
  assert.deepEqual(branchUpdate.params, [12, 2, 13, 0, null]);
  const masterUpdate = statements.find((entry) => /SET product_variant_store_inventory\.is_available = \?/.test(entry.sql));
  assert.deepEqual(masterUpdate.params, [0, 4]);
});

test("variant stock is limited to selected stores and updates the branch total", () => {
  const product = {
    hasVariants: true,
    lowStock: 2,
    optimalStock: 8,
    price: 14.5,
    cost: null,
    defaultPurchaseCost: 4,
    storeStocks: [
      { storeId: 3, inStock: 99, lowStock: 2, optimalStock: 8 },
      { storeId: 7, inStock: 99, lowStock: 1, optimalStock: 6 }
    ],
    variants: productService.__test.normalizeProductVariants([
      { name: "Small", price: 12, stocks: { "3": "2", "7": "9" } },
      { name: "Large", price: 14.5, stocks: { "3": "5" } }
    ])
  };

  assert.throws(function () {
    productService.__test.validateProductVariants(product, [3]);
  }, /Variant stock can only be assigned to branches selected for this item/);
  product.variants = productService.__test.normalizeProductVariants([
    { name: "Small", price: 12, stocks: { "3": "2" } },
    { name: "Large", price: 14.5, stocks: { "3": "5" } }
  ]);
  productService.__test.validateProductVariants(product, [3]);
  productService.__test.applyVariantStockTotals(product, [3]);

  assert.equal(product.storeStocks.length, 1);
  assert.equal(product.storeStocks[0].storeId, 3);
  assert.equal(product.storeStocks[0].inStock, 7);
  assert.equal(product.inStock, 7);
});

test("regular-to-variant conversion requires explicit reconciliation confirmation", () => {
  const validateReadiness = productService.__test.validateVariantConversionReadiness;

  assert.throws(function () {
    validateReadiness({ has_variants: 0 }, { hasVariants: true });
  }, /Confirm the stock reconciliation preview/);

  assert.doesNotThrow(function () {
    validateReadiness({ has_variants: 0 }, { hasVariants: true, variantConversionConfirmed: true });
    validateReadiness({ has_variants: 1 }, { hasVariants: true });
    validateReadiness({ has_variants: 0 }, { hasVariants: false });
  });

  assert.doesNotThrow(function () {
    validateReadiness(
      { has_variants: 0, variant_sales_blocked: 1 },
      { hasVariants: true, variantConversionConfirmed: true }
    );
  });

  assert.throws(function () {
    validateReadiness({ has_variants: 1 }, { hasVariants: false });
  }, /variant stock, batch history, and sales records are safely reconciled/);
});

test("saved conversion batches retain supplier details and display assigned zero-quantity records", () => {
  assert.match(serviceSource, /LEFT JOIN suppliers ON suppliers\.id = batches\.supplier_id/);
  assert.match(
    serviceSource,
    /batches\.quantity_remaining > 0 OR \(batches\.variant_id IS NOT NULL AND \? = 1\)/
  );
  assert.match(serviceSource, /supplierName: row\.supplier_name \|\| ""/);
});

test("conversion payload normalization retains per-store preview and existing batch snapshots", () => {
  const summary = productService.__test.normalizeVariantConversionSummary([{
    storeId: "2",
    existingStock: "50",
    actualStock: "70",
    adjustment: "20"
  }]);
  const snapshots = productService.__test.normalizeExistingBatchSnapshots([{
    batchId: "81",
    storeId: "2",
    recordedQuantity: "60"
  }]);

  assert.deepEqual(summary, [{
    storeId: 2,
    existingStock: 50,
    actualStock: 70,
    adjustment: 20
  }]);
  assert.deepEqual(snapshots, [{
    batchId: 81,
    storeId: 2,
    recordedQuantity: 60
  }]);
});

test("variant conversion reconciles equal, positive, and negative stock independently per branch", () => {
  const reconcile = productService.__test.validateVariantConversionSummary;
  const result = reconcile(
    [2, 3, 4],
    new Map([[2, 50], [3, 10], [4, 12]]),
    new Map([[2, 50], [3, 18], [4, 7]]),
    [
      { storeId: 2, existingStock: 50, actualStock: 50, adjustment: 0 },
      { storeId: 3, existingStock: 10, actualStock: 18, adjustment: 8 },
      { storeId: 4, existingStock: 12, actualStock: 7, adjustment: -5 }
    ]
  );

  assert.deepEqual(Array.from(result.entries()), [
    [2, { existingStock: 50, actualStock: 50, adjustment: 0 }],
    [3, { existingStock: 10, actualStock: 18, adjustment: 8 }],
    [4, { existingStock: 12, actualStock: 7, adjustment: -5 }]
  ]);
  assert.throws(function () {
    reconcile(
      [2, 3],
      new Map([[2, 50], [3, 10]]),
      new Map([[2, 50], [3, 18]]),
      [{ storeId: 2, existingStock: 50, actualStock: 68, adjustment: 18 }]
    );
  }, /every branch/);
});

test("variant physical batches can exceed or fall below recorded stock independently per branch", () => {
  const product = {
    hasVariants: true,
    storeStocks: [{ storeId: 2, inStock: 50 }, { storeId: 3, inStock: 20 }],
    variants: [
      { name: "Green", storeStocks: [] },
      { name: "Blue", storeStocks: [] }
    ],
    initialBatches: [
      { storeId: 2, variantName: "Green", quantity: 50 },
      { storeId: 2, variantName: "Blue", quantity: 40 },
      { storeId: 3, variantName: "Green", quantity: 15 },
      { storeId: 3, variantName: "Blue", quantity: 10 }
    ]
  };
  productService.__test.applyVariantBatchTotals(product, [2, 3]);
  productService.__test.applyVariantStockTotals(product, [2, 3]);
  const reconciliation = productService.__test.validateVariantConversionSummary(
    [2, 3],
    new Map([[2, 50], [3, 20]]),
    new Map(product.storeStocks.map((stock) => [stock.storeId, stock.inStock])),
    [
      { storeId: 2, existingStock: 50, actualStock: 90, adjustment: 40 },
      { storeId: 3, existingStock: 20, actualStock: 25, adjustment: 5 }
    ]
  );

  assert.deepEqual(product.variants.map((variant) => variant.storeStocks.map((stock) => stock.inStock)), [
    [50, 15],
    [40, 10]
  ]);
  assert.deepEqual(Array.from(reconciliation.entries()), [
    [2, { existingStock: 50, actualStock: 90, adjustment: 40 }],
    [3, { existingStock: 20, actualStock: 25, adjustment: 5 }]
  ]);
});

test("variant conversion retires existing remaining stock without deleting or reassigning its batch records", () => {
  assert.match(serviceSource, /UPDATE inventory_batches\s+SET quantity_remaining = 0\s+WHERE id = \? AND product_id = \? AND store_id = \?\s+AND variant_id IS NULL AND quantity_remaining = \?/);
  assert.match(serviceSource, /Existing batch #.*retained with original received quantity, purchase source, supplier, cost, and expiration history/);
  assert.match(serviceSource, /archiveVariantConversionBatches\(connection, productId, product, user, conversion\)/);
  assert.match(serviceSource, /Variant conversion reconciliation\. Existing batch records were retained for history and their remaining quantities were closed/);
  assert.doesNotMatch(serviceSource, /UPDATE inventory_batches SET variant_id = \?/);
});

test("store batch quantities respect DECIMAL stock limits and provide purchase-cost defaults", () => {
  const validateProductPricing = productService.__test.validateProductPricing;
  const validateProductInitialBatches = productService.__test.validateProductInitialBatches;
  const applyInitialBatchCostDefaults = productService.__test.applyInitialBatchCostDefaults;
  validateProductPricing({
    price: 12,
    perStoreSellingPrice: true,
    primarySupplier: null,
    cost: null,
    defaultPurchaseCost: null,
    storeStocks: []
  });

  const product = {
    hasVariants: false,
    soldBy: "each",
    inStock: 0,
    defaultPurchaseCost: null,
    storeStocks: [{ storeId: 2, inStock: 0, defaultPurchaseCost: null }],
    initialBatches: [
      { storeId: 2, quantity: 2, unitCost: 10, sourceType: "supplier", supplierId: 11, sourceReference: "Supplier" },
      { storeId: 2, quantity: 3, unitCost: 20, sourceType: "local_grocery", sourceReference: "Local Grocery" }
    ]
  };
  validateProductInitialBatches(product, [2]);
  applyInitialBatchCostDefaults(product);

  assert.equal(product.storeStocks[0].inStock, 5);
  assert.equal(product.inStock, 5);
  assert.equal(product.storeStocks[0].defaultPurchaseCost, 16);
  assert.equal(product.defaultPurchaseCost, 16);
  assert.throws(function () {
    validateProductInitialBatches({
      hasVariants: false,
      soldBy: "each",
      inStock: 0,
      storeStocks: [{ storeId: 2, inStock: 0 }],
      initialBatches: [
        { storeId: 2, quantity: 1000000000, unitCost: 1, sourceType: "supplier", supplierId: 11, sourceReference: "Supplier" }
      ]
    }, [2]);
  }, /Batch quantity must be positive, valid/);
  assert.throws(function () {
    validateProductInitialBatches({
      hasVariants: false,
      soldBy: "each",
      inStock: 0,
      storeStocks: [
        { storeId: 2, inStock: 0 },
        { storeId: 3, inStock: 0 }
      ],
      initialBatches: [
        { storeId: 2, quantity: 600000000, unitCost: 1, sourceType: "supplier", supplierId: 11, sourceReference: "Supplier" },
        { storeId: 3, quantity: 600000000, unitCost: 1, sourceType: "supplier", supplierId: 11, sourceReference: "Supplier" }
      ]
    }, [2, 3]);
  }, /Combined stock across branches cannot exceed/);
});

test("opening batch unit costs satisfy the product purchase-cost requirement", () => {
  const validateProductPricing = productService.__test.validateProductPricing;
  const baseProduct = {
    price: 12,
    perStoreSellingPrice: false,
    primarySupplier: null,
    cost: null,
    defaultPurchaseCost: null,
    storeStocks: [],
    initialBatches: [{ unitCost: 85 }]
  };

  assert.doesNotThrow(function () {
    validateProductPricing(baseProduct);
  });
  assert.throws(function () {
    validateProductPricing(Object.assign({}, baseProduct, { initialBatches: [] }));
  }, /Manual Purchase Cost is required when no primary supplier is selected/);
});

test("supplier opening batches require a registered supplier and persist its id", async () => {
  const validate = productService.__test.validateProductInitialBatches;
  const product = function (batch) {
    return {
      hasVariants: false,
      soldBy: "each",
      inStock: 0,
      storeStocks: [{ storeId: 2, inStock: 0 }],
      initialBatches: [Object.assign({
        storeId: 2,
        quantity: 1,
        unitCost: 4,
        sourceType: "supplier",
        sourceReference: "Northwind Foods"
      }, batch)]
    };
  };
  assert.throws(function () {
    validate(product({ supplierId: null }), [2]);
  }, /Select a registered supplier/);
  validate(product({ supplierId: 9 }), [2]);
  assert.throws(function () {
    validate(product({
      sourceType: "local_grocery",
      supplierId: null,
      sourceReference: ""
    }), [2]);
  }, /purchase location/);

  let insertedQuery = "";
  let insertedParameters = [];
  await inventoryBatchService.recordInventoryBatch({
    execute: async function (query, parameters) {
      insertedQuery = query;
      insertedParameters = parameters;
      return [{ insertId: 42 }];
    }
  }, {
    productId: 3,
    storeId: 2,
    quantity: 1,
    unitCost: 4,
    sourceType: "item_registration",
    sourceReference: "Northwind Foods",
    supplierId: 9
  });
  assert.match(insertedQuery, /supplier_id/);
  assert.equal(insertedParameters[5], 9);
});

test("product reads and writes persist variants and branch inventory", () => {
  assert.match(serviceSource, /await ensureProductVariantTables\(\)/);
  assert.match(serviceSource, /INSERT INTO product_variants/);
  assert.match(serviceSource, /product_variant_store_inventory/);
  assert.match(serviceSource, /loadProductVariants\(products, storeIds\)/);
  assert.match(serviceSource, /product_variant_store_inventory\.is_available/);
  assert.match(serviceSource, /ON DUPLICATE KEY UPDATE is_available = VALUES\(is_available\)/);
  assert.match(serviceSource, /isAvailable: Boolean\(product\.isAvailable\)/);
  assert.match(serviceSource, /has_variants = \?, variant_sales_blocked = 0/);
  assert.match(serviceSource, /SELECT id, store_id, variant_id, quantity_remaining[\s\S]*FOR UPDATE/);
  assert.match(serviceSource, /UPDATE inventory_batches\s+SET quantity_remaining = 0/);
  assert.match(serviceSource, /archiveVariantConversionBatches\(connection, productId, product, user, conversion\)/);
  assert.match(serviceSource, /INSERT INTO stock_adjustments/);
  assert.match(serviceSource, /INSERT INTO inventory_history/);
  assert.match(serviceSource, /variantConversionConfirmed/);
  assert.doesNotMatch(serviceSource, /variantSalesBlocked|variant_sales_blocked[^\n]*temporarily unavailable/i);
  assert.match(serviceSource, /validateVariantConversionSummary\(/);
  assert.match(serviceSource, /connection\.beginTransaction\(\)/);
  assert.match(serviceSource, /await connection\.commit\(\)/);
  assert.match(schemaSource, /CREATE TABLE IF NOT EXISTS product_variants/);
  assert.match(schemaSource, /CREATE TABLE IF NOT EXISTS product_variant_store_inventory/);
  assert.match(schemaSource, /is_available TINYINT\(1\) NOT NULL DEFAULT 1/);
  assert.match(schemaSource, /supplier_id INT UNSIGNED DEFAULT NULL/);
  assert.match(schemaSource, /fk_inventory_batches_supplier/);
  assert.match(schemaSource, /"variant_sales_blocked"/);
});
