const assert = require("node:assert/strict");
const test = require("node:test");

const {
  finalizeFinancialRow,
  lineMetrics,
  taxFromInclusiveNet,
  taxProfileForTransaction
} = require("../backend/services/reportCalculationService");

test("report tax calculation does not assume VAT without a tax profile", () => {
  assert.equal(taxFromInclusiveNet(1120), 0);
  assert.equal(taxFromInclusiveNet(1120, { taxType: "Non-VAT", taxRate: "0", taxStatus: "Registered" }), 0);
  assert.equal(taxFromInclusiveNet(1120, { taxType: "VAT", taxRate: "12", taxStatus: "Registered" }), 120);
  assert.equal(taxFromInclusiveNet(1120, { taxType: "VAT", taxRate: "12", taxStatus: "Exempt" }), 0);
});

test("current branch tax settings are the report source of truth", () => {
  const branchSettings = {
    storeProfiles: {
      2: { taxType: "VAT", taxRate: "12", taxStatus: "Registered" }
    }
  };
  const profile = taxProfileForTransaction({
    store_id: 2,
    tax_profile_json: JSON.stringify({ taxType: "Non-VAT", taxRate: "0", taxStatus: "Registered" })
  }, branchSettings);
  assert.equal(profile.taxType, "VAT");
  assert.equal(taxFromInclusiveNet(1120, profile), 120);
});

test("stored transaction tax profile is used only when no branch profile exists", () => {
  const profile = taxProfileForTransaction({
    store_id: 9,
    tax_profile_json: JSON.stringify({ taxType: "VAT", taxRate: "12", taxStatus: "Registered" })
  }, { storeProfiles: {} });
  assert.equal(profile.taxType, "VAT");
  assert.equal(taxFromInclusiveNet(1120, profile), 120);
});

test("line metrics use branch tax settings and finalized rows preserve aggregated tax", () => {
  const row = {
    store_id: 2,
    discount_amount: 0,
    quantity: 1,
    returned_quantity: 0,
    unit_price: 1120,
    unit_cost: 500,
    transaction_gross: 1120
  };
  const nonVatMetrics = lineMetrics(row, {
    taxSettings: {
      storeProfiles: {
        2: { taxType: "Non-VAT", taxRate: "0", taxStatus: "Registered" }
      }
    }
  });
  assert.equal(nonVatMetrics.taxes, 0);

  const vatMetrics = lineMetrics(row, {
    taxSettings: {
      storeProfiles: {
        2: { taxType: "VAT", taxRate: "12", taxStatus: "Registered" }
      }
    }
  });
  assert.equal(vatMetrics.taxes, 120);

  const finalized = finalizeFinancialRow({
    itemsSold: 1,
    itemsRefunded: 0,
    grossSales: 1120,
    refunds: 0,
    discounts: 0,
    netSales: 0,
    costOfGoods: 500,
    grossProfit: 0,
    margin: 0,
    taxes: nonVatMetrics.taxes
  });
  assert.equal(finalized.netSales, 1120);
  assert.equal(finalized.taxes, 0);
});

test("redemption metrics do not receive mixed-transaction discounts", () => {
  const metrics = lineMetrics({
    quantity: 2,
    returned_quantity: 0,
    unit_price: 7.5,
    unit_cost: 7,
    line_type: "redemption",
    transaction_type: "mixed",
    transaction_gross: 30,
    discount_amount: 6
  }, { taxSettings: {} });

  assert.equal(metrics.grossSales, 0);
  assert.equal(metrics.discounts, 0);
  assert.equal(metrics.netSales, 0);
  assert.equal(metrics.costOfGoods, 14);
  assert.equal(metrics.grossProfit, -14);
});

test("sales by item separates same-product sale and redemption lines before aggregation", () => {
  const { aggregateItems } = require("../backend/services/salesByItemReportService");
  const report = aggregateItems([
    {
      product_id: 82,
      item_name: "beng beng chocolate 26.5g",
      line_type: "sale",
      transaction_type: "mixed",
      quantity: 5,
      returned_quantity: 0,
      unit_price: 14,
      unit_cost: 8,
      transaction_gross: 70,
      discount_amount: 8.6,
      barcode: "BENG-82",
      category: "Snacks"
    },
    {
      product_id: 82,
      item_name: "beng beng chocolate 26.5g",
      line_type: "redemption",
      transaction_type: "mixed",
      quantity: 1,
      returned_quantity: 0,
      unit_price: 14,
      unit_cost: 8,
      transaction_gross: 70,
      discount_amount: 8.6,
      barcode: "BENG-82",
      category: "Snacks"
    }
  ], {});

  assert.equal(report.rows.length, 2);
  const sale = report.rows.find(function (row) { return row.type === "Sale"; });
  const redemption = report.rows.find(function (row) { return row.type === "Redemption"; });
  assert.deepEqual({ quantity: sale.itemsSold, gross: sale.grossSales, discounts: sale.discounts, net: sale.netSales, cogs: sale.costOfGoods }, { quantity: 5, gross: 70, discounts: 8.6, net: 61.4, cogs: 40 });
  assert.deepEqual({ quantity: redemption.itemsSold, gross: redemption.grossSales, discounts: redemption.discounts, net: redemption.netSales, cogs: redemption.costOfGoods }, { quantity: 1, gross: 0, discounts: 0, net: 0, cogs: 8 });
});

test("sales by category separates sale and redemption lines before aggregation", () => {
  const { aggregateCategories } = require("../backend/services/salesByCategoryReportService");
  const rows = aggregateCategories([
    { category: "Snacks", line_type: "sale", transaction_type: "mixed", quantity: 5, returned_quantity: 0, unit_price: 14, unit_cost: 8, transaction_gross: 70, discount_amount: 8.6 },
    { category: "Snacks", line_type: "redemption", transaction_type: "mixed", quantity: 1, returned_quantity: 0, unit_price: 14, unit_cost: 8, transaction_gross: 70, discount_amount: 8.6 }
  ], {});

  assert.equal(rows.length, 2);
  const sale = rows.find(function (row) { return row.type === "Sale"; });
  const redemption = rows.find(function (row) { return row.type === "Redemption"; });
  assert.deepEqual({ quantity: sale.itemsSold, gross: sale.grossSales, discounts: sale.discounts, net: sale.netSales, cogs: sale.costOfGoods }, { quantity: 5, gross: 70, discounts: 8.6, net: 61.4, cogs: 40 });
  assert.deepEqual({ quantity: redemption.itemsSold, gross: redemption.grossSales, discounts: redemption.discounts, net: redemption.netSales, cogs: redemption.costOfGoods }, { quantity: 1, gross: 0, discounts: 0, net: 0, cogs: 8 });
});

test("receipt and shift summary services do not use hardcoded VAT assumptions", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.resolve(__dirname, "..");
  const receiptReport = fs.readFileSync(path.join(root, "backend/services/receiptReportService.js"), "utf8");
  const shiftSummary = fs.readFileSync(path.join(root, "backend/services/shiftSummaryService.js"), "utf8");
  const salesSummary = fs.readFileSync(path.join(root, "backend/services/salesSummaryReportService.js"), "utf8");

  assert.doesNotMatch(receiptReport, /VAT_RATE|\/\s*\(1\s*\+\s*0\.12\)|\/\s*1\.12/);
  assert.doesNotMatch(shiftSummary, /VAT_RATE|\/\s*\(1\s*\+\s*0\.12\)|\/\s*1\.12/);
  assert.match(receiptReport, /getStoreConfiguration\("tax-info", null\)/);
  assert.match(receiptReport, /taxProfileForTransaction\(row, taxSettings\)/);
  assert.match(shiftSummary, /getStoreConfiguration\("tax-info", null\)/);
  assert.match(shiftSummary, /lineMetrics\(item, \{ taxSettings \}\)/);
  assert.match(salesSummary, /taxes: row\.taxes/);
});

test("receipt renderer lets branch tax settings override stored transaction snapshots", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const renderer = fs.readFileSync(path.resolve(__dirname, "../assets/js/receipt-renderer.js"), "utf8");
  assert.match(
    renderer,
    /Object\.assign\(\{\}, defaultTaxProfile\(\), receipt\.taxProfile, direct, configured\)/
  );
});
