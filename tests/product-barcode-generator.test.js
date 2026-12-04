const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const {
  DEFAULT_START_BARCODE,
  MAX_BARCODE_STORAGE_LENGTH,
  MAX_GENERATED_BARCODE_LENGTH,
  needsGeneratedBarcode,
  reserveUniqueBarcode
} = require("../backend/services/productBarcodeGenerator");
const { createBarcodeScannerDetector } = require("../assets/js/barcode-scanner-detector");
const productService = require("../backend/services/productService");
const root = path.resolve(__dirname, "..");

function createConnection(products, reservedBarcodes, raceBarcodes, variants) {
  const reservations = reservedBarcodes || new Set();
  const simulatedConcurrentClaims = raceBarcodes || new Set();
  return {
    reservations,
    async execute(sql, params) {
      if (sql.includes("FROM products")) {
        return [products.map(function (product) {
          return { barcode: product.barcode ?? null, product_code: product.product_code ?? null };
        })];
      }
      if (sql.includes("FROM product_variants")) {
        return [(variants || []).map(function (variant) { return { barcode: variant.barcode ?? null }; })];
      }
      if (sql.includes("FROM product_barcode_reservations")) {
        return [Array.from(reservations).map(function (barcode) { return { barcode }; })];
      }
      if (sql.includes("INSERT INTO product_barcode_reservations")) {
        const barcode = params[0];
        if (simulatedConcurrentClaims.has(barcode)) {
          simulatedConcurrentClaims.delete(barcode);
          reservations.add(barcode);
          const error = new Error("Duplicate reservation from concurrent allocator");
          error.code = "ER_DUP_ENTRY";
          throw error;
        }
        if (reservations.has(barcode)) {
          const error = new Error("Duplicate reservation");
          error.code = "ER_DUP_ENTRY";
          throw error;
        }
        reservations.add(barcode);
        return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected SQL: " + sql);
    }
  };
}

test("six-digit and longer numeric barcodes render as CODE128 and scan intact", function () {
  let encoded;
  const renderer = fs.readFileSync(path.join(root, "assets/js/barcode-image-renderer.js"), "utf8");
  const context = {
    fillRect() {},
    fillText() {},
    drawImage() {}
  };
  const browser = {
    Intl,
    Date,
    String,
    Number,
    Math,
    window: {
      JsBarcode(canvas, barcode, options) {
        encoded = { barcode, format: options.format };
        canvas.width = 300;
      }
    },
    document: {
      createElement() {
        return { width: 0, height: 0 };
      }
    }
  };
  vm.runInNewContext(renderer, browser);
  const scanned = [];
  ["200001", "100000", "12345678901234567890123456789012"].forEach(function (candidate) {
    browser.window.SakamotoBarcodeImageRenderer.render({
      width: 0,
      height: 0,
      getContext() { return context; }
    }, { barcode: candidate });
    assert.deepEqual(encoded, { barcode: candidate, format: "CODE128" });

    const scanner = createBarcodeScannerDetector({
      setTimer() { return 1; },
      clearTimer() {},
      onScan(barcode) { scanned.push(barcode); }
    });
    candidate.split("").forEach(function (key, index) {
      scanner.handleKeydown({ key, timeStamp: index * 20 });
    });
    scanner.handleKeydown({ key: "Enter", timeStamp: candidate.length * 20, preventDefault() {}, stopPropagation() {} });
  });
  assert.deepEqual(scanned, ["200001", "100000", "12345678901234567890123456789012"]);
});

test("manufacturer barcodes remain unchanged while internal allocation uses another range", async function () {
  const manufacturer = { id: 7, name: "SaniCare Cotton", barcode: "480922158371" };
  const internalRangeManufacturer = { id: 8, name: "Manufacturer assigned numeric SKU", barcode: "200001" };
  const generated = { id: 9, name: "Previously generated", barcode: "200002" };
  const connection = createConnection([manufacturer, internalRangeManufacturer, generated], new Set(["200003"]));
  const barcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });

  assert.equal(barcode, "200004");
  assert.deepEqual(manufacturer, { id: 7, name: "SaniCare Cotton", barcode: "480922158371" });
  assert.deepEqual(internalRangeManufacturer, { id: 8, name: "Manufacturer assigned numeric SKU", barcode: "200001" });
  assert.deepEqual(generated, { id: 9, name: "Previously generated", barcode: "200002" });
});

test("barcode generation is requested only when the submitted barcode is blank", function () {
  assert.equal(needsGeneratedBarcode(""), true);
  assert.equal(needsGeneratedBarcode("   "), true);
  assert.equal(needsGeneratedBarcode("480946780943"), false);
  assert.equal(needsGeneratedBarcode("480922158371"), false);
  assert.equal(needsGeneratedBarcode("200001"), false);
});

test("allocator skips product barcodes and product codes already assigned", async function () {
  const connection = createConnection([{ id: 1, barcode: "200001" }, { id: 2, product_code: "200002" }]);
  const barcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });

  assert.equal(barcode, "200003");
  assert.deepEqual(Array.from(connection.reservations), ["200003"]);
});

test("allocator skips barcodes already assigned to product variants", async function () {
  const connection = createConnection([], undefined, undefined, [{ barcode: "200001" }, { barcode: "4801234567890" }]);
  const barcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });

  assert.equal(barcode, "200002");
  assert.deepEqual(Array.from(connection.reservations), ["200002"]);
});

test("barcode creation page supports variant barcode labels and the cashier variant scan path", function () {
  const pageSource = fs.readFileSync(path.join(root, "assets/js/add-item-page.js"), "utf8");
  const apiSource = fs.readFileSync(path.join(root, "assets/js/add-item-api.js"), "utf8");
  const cashierSource = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
  const serviceSource = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");

  assert.match(pageSource, /isProductEntryPage \|\| isBarcodeCreationPage \? \[/);
  assert.match(apiSource, /const variantsEnabled = Boolean\(page\.querySelector\("\[data-variants-enabled\]"\)\?\.checked\)/);
  assert.match(serviceSource, /product\.autoGenerateBarcode && product\.hasVariants && needsGeneratedBarcode\(variant\.barcode\)/);
  assert.match(serviceSource, /variantLabels: variantRows\.map/);
  assert.match(apiSource, /printAllGeneratedBarcodes\(\)/);
  assert.match(cashierSource, /variant\.barcode \|\| ""/);
});

test("duplicate reservations retry until a free candidate is reserved", async function () {
  const connection = createConnection([], new Set(["200001"]));
  const barcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });

  assert.equal(barcode, "200002");
});

test("allocator skips thousands of registered manufacturer and generated barcodes", async function () {
  const products = [];
  for (let offset = 0; offset < 5000; offset += 1) {
    products.push({
      id: offset + 1,
      barcode: String(200001 + offset)
    });
  }
  const connection = createConnection(products);
  const barcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });

  assert.equal(barcode, "205001");
  assert.equal(connection.reservations.has(barcode), true);
});

test("allocator continues from 99999 to 100000 without changing barcode width rules", async function () {
  const connection = createConnection([{ id: 1, barcode: "99999" }]);
  const barcode = await reserveUniqueBarcode(connection, null, { startBarcode: "99999" });

  assert.equal(barcode, "100000");
  assert.match(barcode, /^\d+$/);
});

test("allocator reports exhaustion only when the storage limit is reached", async function () {
  const connection = createConnection([{ id: 1, barcode: "999999" }]);
  await assert.rejects(
    reserveUniqueBarcode(connection, null, {
      startBarcode: "999999",
      maxLength: 6
    }),
    function (error) {
      assert.equal(error.code, "BARCODE_ALLOCATION_EXHAUSTED");
      assert.match(error.message, /6-digit CODE128 label limit/);
      return true;
    }
  );
  assert.equal(connection.reservations.size, 0);
});

test("allocator reports exhaustion at the maximum scannable CODE128 label length", async function () {
  const maximumBarcode = "9".repeat(MAX_GENERATED_BARCODE_LENGTH);
  const connection = createConnection([{ id: 1, barcode: maximumBarcode }]);

  await assert.rejects(
    reserveUniqueBarcode(connection, null, { startBarcode: maximumBarcode }),
    function (error) {
      assert.equal(error.code, "BARCODE_ALLOCATION_EXHAUSTED");
      assert.match(error.message, /32-digit CODE128 label limit/);
      return true;
    }
  );
});

test("allocator rejects a duplicate code claimed concurrently after the database scan", async function () {
  const connection = createConnection([], new Set(), new Set(["200001"]));
  const barcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });

  assert.equal(barcode, "200002");
  assert.equal(connection.reservations.has("200001"), true);
  assert.equal(connection.reservations.has("200002"), true);
});

test("repeated product registrations receive different barcodes after the prior product is stored", async function () {
  const products = [];
  const connection = createConnection(products);
  const firstBarcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });
  products.push({ id: 1, barcode: firstBarcode });
  const secondBarcode = await reserveUniqueBarcode(connection, null, { startBarcode: "200001" });

  assert.equal(firstBarcode, "200001");
  assert.equal(secondBarcode, "200002");
});

test("concurrent allocations cannot reserve the same candidate", async function () {
  const connection = createConnection([]);
  const barcodes = await Promise.all([
    reserveUniqueBarcode(connection, null, { startBarcode: "200001" }),
    reserveUniqueBarcode(connection, null, { startBarcode: "200001" })
  ]);

  assert.deepEqual(new Set(barcodes), new Set(["200001", "200002"]));
  assert.equal(connection.reservations.size, 2);
});

test("internal barcode range rolls over as a numeric string within database storage capacity", function () {
  assert.equal(DEFAULT_START_BARCODE, "200001");
  assert.equal(MAX_BARCODE_STORAGE_LENGTH, 80);
  assert.equal(MAX_GENERATED_BARCODE_LENGTH, 32);

  const schema = fs.readFileSync(path.join(root, "database/schema.sql"), "utf8");
  assert.match(schema, /barcode VARCHAR\(80\) DEFAULT NULL UNIQUE/);
  assert.match(schema, /barcode VARCHAR\(100\) NOT NULL UNIQUE/);
  assert.match(schema, /barcode VARCHAR\(100\) DEFAULT NULL/);
});

test("product registration checks for an existing item before allocating a barcode", function () {
  const service = fs.readFileSync(path.join(root, "backend/services/productService.js"), "utf8");
  const registration = service.slice(service.indexOf("async function saveProduct("), service.indexOf("async function loadBarcodeLabelData("));
  const retry = service.slice(service.indexOf("async function insertProductWithBarcodeRetry("), service.indexOf("async function writeOpeningStockHistories("));

  assert.ok(registration.indexOf("findProductRegisteredInTargetBranches") < registration.indexOf("reserveUniqueBarcode"));
  assert.ok(registration.indexOf("findExistingProductForRegistration") < registration.indexOf("reserveUniqueBarcode"));
  assert.match(registration, /if \(duplicateBranchProduct\) \{\s*throw httpError\(409/);
  assert.match(registration, /if \(needsGeneratedBarcode\(product\.barcode\)\) \{\s*product\.autoGenerateBarcode = true;\s*\}/);
  assert.ok(registration.indexOf("if (existingProduct)") < registration.indexOf("if (needsGeneratedBarcode"));
  assert.match(retry, /error\.code !== "ER_DUP_ENTRY"[\s\S]*?releaseUnusedBarcodeReservation[\s\S]*?reserveUniqueBarcode/);
});

test("barcode management delegates generated assignment to the server", function () {
  const page = fs.readFileSync(path.join(root, "assets/js/barcode-management-page.js"), "utf8");

  assert.match(page, /autoGenerateBarcode:\s*true/);
  assert.match(page, /const nextBarcode = result && result\.barcode/);
  assert.doesNotMatch(page, /function generateBarcode\(\)|Math\.random\(\)/);

  const cashier = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
  assert.match(cashier, /String\(variant\.barcode \|\| ""\)\.toLowerCase\(\) === normalized/);
});

test("unique-index bootstrap checks duplicates and only accepts a single-column unique barcode index", function () {
  const schema = fs.readFileSync(path.join(root, "backend/services/databaseSchemaService.js"), "utf8");
  const indexSetup = schema.slice(schema.indexOf("async function ensureProductBarcodeUniqueIndex("), schema.indexOf("async function repairProductSetNullForeignKeys("));

  assert.match(indexSetup, /SHOW INDEX FROM products/);
  assert.match(indexSetup, /indexRows\.length === 1[\s\S]*?indexRows\[0\]\.Column_name === "barcode"/);
  assert.ok(indexSetup.indexOf("HAVING COUNT(*) > 1") < indexSetup.indexOf("ALTER TABLE products ADD UNIQUE INDEX"));
});

test("saved barcode label branch query is compatible with TiDB DISTINCT ordering rules", async function () {
  let branchQuery = "";
  const label = await productService.__test.loadBarcodeLabelData({
    async execute(sql) {
      if (/FROM product_variants/.test(sql)) {
        return [[{ id: 3, variant_name: "Small", barcode: "200002", selling_price: 15 }]];
      }
      return [[{ id: 12, name: "Test product", barcode: "200001", price: 25, expiration_date: null }]];
    },
    async query(sql) {
      branchQuery = sql;
      return [[{ name: "Main branch" }, { name: "Second branch" }]];
    }
  }, 12, [1, 2]);

  assert.match(branchQuery, /SELECT\s+stores\.name/);
  assert.doesNotMatch(branchQuery, /SELECT\s+DISTINCT/i);
  assert.match(branchQuery, /ORDER BY stores\.id ASC/);
  assert.equal(label.storeName, "Main branch, Second branch");
  assert.deepEqual(label.variantLabels, [{
    id: 3,
    variantName: "Small",
    productName: "Test product - Small",
    barcode: "200002",
    price: 15,
    expirationDate: null
  }]);
});
