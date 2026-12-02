const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { __test } = require("../backend/services/productService");

const root = path.resolve(__dirname, "..");

test("cashier sale request includes the exact receipt settings used by its renderer", function () {
  const dashboard = fs.readFileSync(path.join(root, "views/cashier/dashboard.html"), "utf8");
  const match = dashboard.match(/    function buildSaleRequestPayload\(sale\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "cashier sale payload builder should exist");

  const receiptProfile = { headerText: "Official Receipt", showLoyaltyPoints: true };
  const taxProfile = { taxType: "Non-VAT", taxRate: "0" };
  const renderer = {
    receiptProfileForTransaction(settings, sale) {
      return { headerText: settings.receiptProfiles[String(sale.branchId)].headerText, showLoyaltyPoints: true };
    },
    taxProfileForTransaction(settings, sale) {
      return settings.storeProfiles[String(sale.branchId)];
    }
  };
  const buildPayload = vm.runInNewContext(match[0] + "\nbuildSaleRequestPayload;", {
    window: { SakamotoReceiptRenderer: renderer },
    receiptConfiguration: {
      receiptProfiles: { "2": receiptProfile },
      storeProfiles: { "2": taxProfile }
    },
    resumedHoldTransactionId: null
  });
  const payload = buildPayload({
    id: "cashier-transaction-id-1234",
    branchId: 2,
    items: [],
    customer: null,
    totalAmount: 30
  });

  assert.deepEqual(payload.receiptProfile, {
    headerText: "Official Receipt",
    showLoyaltyPoints: true
  });
  assert.deepEqual(payload.taxProfile, taxProfile);
});

test("sale transaction stores cashier receipt snapshots instead of incomplete server defaults", function () {
  const receiptProfile = {
    headerText: "Official Receipt",
    address: "Configured branch address",
    websiteUrl: "https://sakamoto.example",
    showLoyaltyPoints: true
  };
  const taxProfile = { taxType: "Non-VAT", taxRate: "0" };
  const snapshot = __test.saleReceiptSnapshot(
    { receiptProfile, taxProfile },
    {
      receiptProfile: { headerText: "", showLoyaltyPoints: false },
      taxProfile: { taxType: "VAT", taxRate: "12" }
    }
  );

  assert.deepEqual(snapshot.receiptProfile, receiptProfile);
  assert.deepEqual(snapshot.taxProfile, taxProfile);
});

test("sale transaction falls back to server receipt settings when client snapshots are absent", function () {
  const receiptProfile = { storeName: "Main branch" };
  const taxProfile = { taxType: "VAT", taxRate: "12" };
  const snapshot = __test.saleReceiptSnapshot({}, { receiptProfile, taxProfile });

  assert.deepEqual(snapshot, { receiptProfile, taxProfile });
});
