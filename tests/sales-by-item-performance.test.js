const test = require("node:test");
const assert = require("node:assert/strict");
const {
  aggregateItems,
  buildHourRangeCondition,
  buildItemPerformanceRows,
  buildItemPerformanceRankings,
  buildRegisteredProductsQuery,
  buildTransactionFilter,
  buildStoreOptionsQuery,
  buildEmployeeOptionsQuery,
  registeredItemScopeSql,
  selectNeedsAttention,
  selectTopItems
} = require("../backend/services/salesByItemReportService");

test("custom time ranges apply exact selected boundaries for forward and overnight periods", function () {
  assert.deepEqual(buildHourRangeCondition(8, 20), {
    sql: "TIME(cashier_transactions.created_at) BETWEEN ? AND ?",
    params: ["08:00:00", "20:00:00"]
  });
  assert.deepEqual(buildHourRangeCondition(20, 8), {
    sql: "(TIME(cashier_transactions.created_at) >= ? OR TIME(cashier_transactions.created_at) <= ?)",
    params: ["20:00:00", "08:00:00"]
  });
  assert.deepEqual(buildHourRangeCondition(20, 20).params, ["20:00:00", "20:00:00"]);
});

test("custom period, store, and cashier are combined in the database filter", function () {
  const filter = buildTransactionFilter({
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    storeId: "3",
    employeeId: "17",
    startHour: "20",
    endHour: "8"
  }, [2, 3]);

  assert.deepEqual(filter.filters.slice(-4), [
    "cashier_transactions.store_id IN (?,?)",
    "cashier_transactions.store_id = ?",
    "cashier_transactions.cashier_id = ?",
    "cashier_transactions.created_at BETWEEN ? AND ?"
  ]);
  assert.deepEqual(filter.params.slice(-6), [
    2, 3, 3, 17, "2026-10-05 20:00:00", "2026-10-06 08:00:00"
  ]);
  assert.equal(filter.storeId, 3);
});

test("new active branches and their cashiers are discovered from database-backed filter queries", function () {
  const newBranchId = 987654;
  const otherBranchId = 987655;
  const stores = buildStoreOptionsQuery([newBranchId, otherBranchId]);
  const employees = buildEmployeeOptionsQuery([otherBranchId], newBranchId);

  assert.match(stores.sql, /FROM stores WHERE stores\.is_active = 1 AND stores\.id IN \(\?,\?\) ORDER BY stores\.name$/);
  assert.doesNotMatch(stores.sql, /\bLIMIT\b|\b(987654|987655)\b/);
  assert.deepEqual(stores.params, [newBranchId, otherBranchId]);
  const allStoreOptions = buildStoreOptionsQuery([]);
  assert.match(allStoreOptions.sql, /FROM stores WHERE stores\.is_active = 1 ORDER BY stores\.name$/);
  assert.doesNotMatch(allStoreOptions.sql, /\bLIMIT\b|\bstores\.id IN\b/);
  assert.deepEqual(allStoreOptions.params, []);
  assert.match(employees.sql, /users\.is_active = 1[\s\S]*roles\.name = 'cashier' AND \(users\.available_all_stores = 1 OR user_stores\.store_id IN \(\?\)\)/);
  assert.deepEqual(employees.params, [newBranchId]);
  const allCashierOptions = buildEmployeeOptionsQuery([], 0);
  assert.doesNotMatch(allCashierOptions.sql, /user_stores\.store_id IN/);
  assert.deepEqual(allCashierOptions.params, []);

  const selectedBranchProducts = buildRegisteredProductsQuery([newBranchId, otherBranchId], newBranchId);
  const allAuthorizedBranchProducts = buildRegisteredProductsQuery([newBranchId, otherBranchId], 0);
  assert.match(selectedBranchProducts.sql, /stores\.is_active = 1/);
  assert.match(selectedBranchProducts.sql, /product_store_inventory\.store_id IN \(\?\)/);
  assert.deepEqual(selectedBranchProducts.params, [newBranchId]);
  assert.match(allAuthorizedBranchProducts.sql, /product_store_inventory\.store_id IN \(\?,\?\)/);
  assert.deepEqual(allAuthorizedBranchProducts.params, [newBranchId, otherBranchId]);
});

test("an active branch with no transactions produces empty sales and rankings without cross-branch fallback", function () {
  const noSales = aggregateItems([], {});
  const newBranchProduct = {
    product_id: 9876541,
    item: "New Branch Product",
    category: "General",
    selling_price: 12
  };

  assert.deepEqual(noSales.rows, []);
  assert.deepEqual(noSales.series, []);
  assert.deepEqual(selectTopItems(buildItemPerformanceRows(noSales.rows), 5), []);
  assert.deepEqual(selectNeedsAttention([newBranchProduct], noSales.rows).map(function (row) {
    return row.item;
  }), ["New Branch Product"]);
});

test("sale details include only products registered in their transaction branch", function () {
  const scope = registeredItemScopeSql();
  assert.match(scope, /registered_inventory\.product_id = cashier_transaction_items\.product_id/);
  assert.match(scope, /registered_inventory\.store_id = cashier_transactions\.store_id/);
  assert.match(scope, /registered_product\.is_available = 1/);
  assert.match(scope, /cashier_transaction_items\.variant_id IS NOT NULL AND registered_product\.has_variants = 1/);
  assert.match(scope, /registered_store\.is_active = 1/);
  assert.match(scope, /cashier_transaction_items\.product_id IS NULL/);
  assert.match(scope, /registered_product\.name = cashier_transaction_items\.item_name/);
  assert.match(scope, /registered_product\.is_available = 1/);
});

test("variant sales remain distinct in item reports even though the parent is unavailable", function () {
  const report = aggregateItems([
    {
      product_id: 7,
      variant_id: 31,
      variant_name: "Small",
      item_name: "Tea - Small",
      line_type: "sale",
      quantity: 1,
      unit_price: 12,
      unit_cost: 4,
      transaction_gross: 30
    },
    {
      product_id: 7,
      variant_id: 32,
      variant_name: "Large",
      item_name: "Tea - Large",
      line_type: "sale",
      quantity: 1,
      unit_price: 18,
      unit_cost: 6,
      transaction_gross: 30
    }
  ], {});

  assert.deepEqual(report.rows.map(function (row) {
    return [row.productId, row.variantId, row.variantName, row.item, row.itemsSold];
  }).sort(function (left, right) {
    return left[1] - right[1];
  }), [
    [7, 31, "Small", "Tea - Small", 1],
    [7, 32, "Large", "Tea - Large", 1]
  ]);
});

test("item performance contains only saleable registered products with actual sales", function () {
  const rows = buildItemPerformanceRows([
    { productId: 1, item: "Sold Item", type: "Sale", itemsSold: 5, netSales: 100 },
    { productId: 1, item: "Sold Item", type: "Redemption", itemsSold: 1, netSales: 0 },
    { productId: 4, item: "Low Item", type: "Sale", itemsSold: 1, netSales: 5 },
    { productId: 2, item: "Unsold Registered Product", type: "Sale", itemsSold: 0, netSales: 0 },
    { productId: 99, item: "Other Branch Product", type: "Redemption", itemsSold: 1, netSales: 0 }
  ]);

  assert.deepEqual(rows.map(function (row) { return [row.item, row.itemsSold, row.netSales]; }), [
    ["Sold Item", 5, 100],
    ["Low Item", 1, 5]
  ]);
  assert.equal(rows.reduce(function (total, row) { return total + row.netSales; }, 0), 105);
});

test("variant sales aggregate into one parent item for Item Performance", function () {
  const rows = buildItemPerformanceRows([
    { productId: 7, variantId: 31, variantName: "Small", item: "Tea - Small", category: "Drinks", type: "Sale", itemsSold: 2, netSales: 24 },
    { productId: 7, variantId: 32, variantName: "Large", item: "Tea - Large", category: "Drinks", type: "Sale", itemsSold: 3, netSales: 54 }
  ]);

  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    productId: 7,
    variantId: 31,
    item: "Tea",
    category: "Drinks",
    barcode: "N/A",
    sellingPrice: 0,
    itemsSold: 5,
    netSales: 78
  });
});

test("duplicate ranked rows are collapsed into unique products", function () {
  const duplicateRows = [
    { productId: 7, item: "Tea", category: "Drinks", itemsSold: 2, netSales: 24 },
    { productId: 7, item: "Tea", category: "Drinks", itemsSold: 3, netSales: 54 },
    { productId: 8, item: "Coffee", category: "Drinks", itemsSold: 1, netSales: 30 }
  ];

  assert.deepEqual(selectTopItems(duplicateRows, 5).map(function (row) {
    return row.productId;
  }), [7, 8]);
  assert.equal(selectNeedsAttention([
    { product_id: 7, item: "Tea", category: "Drinks" },
    { product_id: 7, item: "Tea", category: "Drinks" },
    { product_id: 8, item: "Coffee", category: "Drinks" }
  ], [], 5).length, 2);
});

test("exactly three registered branch sales produce exactly three Item Performance results", function () {
  const branchSales = [
    { productId: 11, item: "Branch Item A", type: "Sale", itemsSold: 3, netSales: 30 },
    { productId: 12, item: "Branch Item B", type: "Sale", itemsSold: 2, netSales: 20 },
    { productId: 13, item: "Branch Item C", type: "Sale", itemsSold: 1, netSales: 10 }
  ];
  const rows = buildItemPerformanceRows(branchSales);

  assert.equal(rows.length, 3);
  assert.deepEqual(selectTopItems(rows, 5).map(function (row) { return row.item; }), [
    "Branch Item A",
    "Branch Item B",
    "Branch Item C"
  ]);
  assert.deepEqual(selectNeedsAttention([
    { product_id: 11, item: "Branch Item A" },
    { product_id: 12, item: "Branch Item B" },
    { product_id: 13, item: "Branch Item C" }
  ], branchSales), []);
});

test("Top 5 never returns more than five sold items", function () {
  const rows = Array.from({ length: 8 }, function (_, index) {
    return { item: "Item " + index, itemsSold: index + 1, netSales: index + 1 };
  });

  assert.deepEqual(selectTopItems(rows, 5).map(function (row) { return row.item; }), [
    "Item 7",
    "Item 6",
    "Item 5",
    "Item 4",
    "Item 3"
  ]);
});

test("Top 10 returns up to ten sold items using the existing ranking order", function () {
  const rows = Array.from({ length: 12 }, function (_, index) {
    return { item: "Item " + index, itemsSold: index + 1, netSales: index + 1 };
  });

  assert.deepEqual(selectTopItems(rows, 10).map(function (row) { return row.item; }), [
    "Item 11",
    "Item 10",
    "Item 9",
    "Item 8",
    "Item 7",
    "Item 6",
    "Item 5",
    "Item 4",
    "Item 3",
    "Item 2"
  ]);
  assert.equal(selectTopItems(rows.slice(0, 3), 10).length, 3);
});

test("Top 10 shows five items when only five valid products had sales", function () {
  const fiveSoldProducts = Array.from({ length: 5 }, function (_, index) {
    return {
      productId: index + 1,
      item: "Sold Product " + (index + 1),
      itemsSold: 5 - index,
      netSales: 50 - index * 10
    };
  });

  const topItems = selectTopItems(buildItemPerformanceRows(fiveSoldProducts), 10);
  assert.equal(topItems.length, 5);
  assert.deepEqual(topItems.map(function (row) { return row.item; }), [
    "Sold Product 1",
    "Sold Product 2",
    "Sold Product 3",
    "Sold Product 4",
    "Sold Product 5"
  ]);
});

test("Needs Attention is empty when all registered branch products had actual sales", function () {
  const registeredProducts = [
    { product_id: 14, item: "Branch Item A", category: "Food", selling_price: 10 },
    { product_id: 15, item: "Branch Item B", category: "Drinks", selling_price: 20 }
  ];
  const salesRows = [
    { productId: 14, item: "Branch Item A", type: "Sale", itemsSold: 3, netSales: 30 },
    { productId: 15, item: "Branch Item B", type: "Sale", itemsSold: 1, netSales: 20 }
  ];

  assert.deepEqual(selectNeedsAttention(registeredProducts, salesRows), []);
});

test("Needs Attention returns only unsold products from the selected branch", function () {
  const registeredProducts = [
    { product_id: 14, item: "Sold Branch Item", category: "Food", selling_price: 10 },
    { product_id: 15, item: "Unsold Branch Item", category: "Drinks", selling_price: 20 }
  ];
  const salesRows = [
    { productId: 14, item: "Sold Branch Item", type: "Sale", itemsSold: 3, netSales: 30 },
    { productId: 99, item: "Other Branch Item", type: "Sale", itemsSold: 8, netSales: 80 }
  ];

  assert.deepEqual(selectNeedsAttention(registeredProducts, salesRows).map(function (row) {
    return row.item;
  }), ["Unsold Branch Item"]);
});

test("All Stores combines shared products once and does not flag them when sold in any authorized branch", function () {
  const registeredProducts = [
    { product_id: 14, item: "Shared Product", category: "Food", selling_price: 10 },
    { product_id: 14, item: "Shared Product", category: "Food", selling_price: 10 },
    { product_id: 15, item: "Branch B Only", category: "Drinks", selling_price: 20 }
  ];
  const salesRows = [
    { productId: 14, item: "Shared Product", type: "Sale", itemsSold: 3, netSales: 30 },
    { productId: 15, item: "Branch B Only", type: "Sale", itemsSold: 0, netSales: 0 }
  ];

  assert.deepEqual(selectNeedsAttention(registeredProducts, salesRows).map(function (row) {
    return row.item;
  }), ["Branch B Only"]);
});

test("All Stores aggregates sales for a shared product without duplicating quantity or revenue", function () {
  const report = aggregateItems([
    { store_id: 2, product_id: 14, item_name: "Shared Product", category: "Food", line_type: "sale", quantity: 2, returned_quantity: 0, unit_price: 10, unit_cost: 0, transaction_gross: 20 },
    { store_id: 3, product_id: 14, item_name: "Shared Product", category: "Food", line_type: "sale", quantity: 3, returned_quantity: 0, unit_price: 10, unit_cost: 0, transaction_gross: 30 },
    { store_id: 3, product_id: 15, item_name: "Branch B Only", category: "Drinks", line_type: "sale", quantity: 1, returned_quantity: 0, unit_price: 20, unit_cost: 0, transaction_gross: 20 }
  ], {});

  assert.equal(report.rows.length, 2);
  const shared = report.rows.find(function (row) { return row.item === "Shared Product"; });
  assert.equal(shared.itemsSold, 5);
  assert.equal(shared.netSales, 50);
});

test("Top 10 includes ten qualifying sold products aggregated across all branches", function () {
  const branchSales = Array.from({ length: 10 }, function (_, index) {
    return {
      store_id: index % 3 + 1,
      product_id: index + 1,
      item_name: "Branch Product " + String(index + 1).padStart(2, "0"),
      category: "General",
      line_type: "sale",
      quantity: 1,
      returned_quantity: 0,
      unit_price: 10 + index,
      unit_cost: 0,
      transaction_gross: 10 + index
    };
  });

  const aggregated = aggregateItems(branchSales, {});
  const performanceRows = buildItemPerformanceRows(aggregated.rows);
  const top5 = selectTopItems(performanceRows, 5);
  const top10 = selectTopItems(performanceRows, 10);

  assert.equal(aggregated.rows.length, 10);
  assert.equal(top5.length, 5);
  assert.equal(top10.length, 10);
  assert.deepEqual(top10.slice(0, 5).map(function (row) { return row.productId; }), top5.map(function (row) {
    return row.productId;
  }));
  assert.deepEqual(top10.map(function (row) { return row.item; }), [
    "Branch Product 10",
    "Branch Product 09",
    "Branch Product 08",
    "Branch Product 07",
    "Branch Product 06",
    "Branch Product 05",
    "Branch Product 04",
    "Branch Product 03",
    "Branch Product 02",
    "Branch Product 01"
  ]);
});

test("Needs Attention displays up to ten qualifying registered products", function () {
  const registeredProducts = Array.from({ length: 100 }, function (_, index) {
    return {
      product_id: index + 1,
      item: "Product " + String(index + 1).padStart(3, "0"),
      category: "General",
      selling_price: 10
    };
  });
  const salesRows = registeredProducts.slice(0, 95).map(function (product) {
    return {
      productId: product.product_id,
      item: product.item,
      type: "Sale",
      itemsSold: 1,
      netSales: 10
    };
  });

  const attention = selectNeedsAttention(registeredProducts, salesRows);
  assert.equal(attention.length, 5);
  assert.deepEqual(attention.map(function (row) { return row.item; }), [
    "Product 096",
    "Product 097",
    "Product 098",
    "Product 099",
    "Product 100"
  ]);

  const allUnsold = selectNeedsAttention(registeredProducts, []);
  assert.equal(allUnsold.length, 10);
  assert.deepEqual(allUnsold.map(function (row) { return row.item; }), [
    "Product 001",
    "Product 002",
    "Product 003",
    "Product 004",
    "Product 005",
    "Product 006",
    "Product 007",
    "Product 008",
    "Product 009",
    "Product 010"
  ]);

  assert.equal(selectNeedsAttention(registeredProducts.slice(0, 5), []).length, 5);
  assert.deepEqual(selectNeedsAttention([], []), []);
  assert.equal(selectNeedsAttention(registeredProducts, [], 5).length, 5);
  assert.equal(selectNeedsAttention(registeredProducts.slice(0, 3), [], 10).length, 3);
});

test("one requested ranking limit caps Top Items and Needs Attention", function () {
  const salesRows = Array.from({ length: 12 }, function (_, index) {
    return {
      productId: index + 1,
      item: "Sold Product " + index,
      itemsSold: index + 1,
      netSales: index + 1
    };
  });
  const registeredProducts = Array.from({ length: 12 }, function (_, index) {
    return {
      product_id: index + 1,
      item: "Product " + String(index).padStart(2, "0"),
      category: "General",
      selling_price: 10
    };
  });
  const unsoldSales = salesRows.slice(0, 2);

  [5, 10, 5].forEach(function (limit) {
    const topItems = selectTopItems(buildItemPerformanceRows(salesRows), limit);
    const needsAttention = selectNeedsAttention(registeredProducts, unsoldSales, limit);
    assert.equal(topItems.length, limit);
    assert.equal(needsAttention.length, limit);
  });

  const shortBranchSales = salesRows.slice(0, 3);
  const shortBranchProducts = registeredProducts.slice(0, 3);
  [5, 10].forEach(function (limit) {
    assert.equal(selectTopItems(buildItemPerformanceRows(shortBranchSales), limit).length, 3);
    assert.deepEqual(selectNeedsAttention(shortBranchProducts, shortBranchSales, limit), []);
  });
});

test("report response rankings never exceed the requested limit and return only available branch products", function () {
  const performanceRows = Array.from({ length: 12 }, function (_, index) {
    return {
      productId: index + 1,
      item: "Sold Product " + String(index + 1).padStart(2, "0"),
      itemsSold: index + 1,
      netSales: (index + 1) * 10
    };
  });
  const registeredProducts = Array.from({ length: 12 }, function (_, index) {
    return {
      product_id: index + 1,
      item: "Branch Product " + String(index + 1).padStart(2, "0"),
      category: "General",
      selling_price: 10
    };
  });

  [5, 10, 5].forEach(function (limit) {
    const reportRankings = buildItemPerformanceRankings(
      performanceRows,
      registeredProducts,
      [],
      limit
    );

    assert.equal(reportRankings.topItems.length, limit);
    assert.equal(reportRankings.needsAttention.length, limit);
    assert.ok(reportRankings.topItems.length <= limit);
    assert.ok(reportRankings.needsAttention.length <= limit);
  });

  const shortBranchRankings = buildItemPerformanceRankings(
    performanceRows.slice(0, 3),
    registeredProducts.slice(0, 3),
    performanceRows.slice(0, 3),
    5
  );
  assert.equal(shortBranchRankings.topItems.length, 3);
  assert.equal(shortBranchRankings.needsAttention.length, 0);

  const fewUnsoldBranchRankings = buildItemPerformanceRankings(
    performanceRows,
    registeredProducts.slice(0, 3).map(function (product, index) {
      return Object.assign({}, product, { product_id: index + 101 });
    }),
    performanceRows,
    5
  );
  assert.equal(fewUnsoldBranchRankings.needsAttention.length, 3);
  assert.deepEqual(
    fewUnsoldBranchRankings.needsAttention.map(function (row) { return row.item; }),
    ["Branch Product 01", "Branch Product 02", "Branch Product 03"]
  );
});

test("Needs Attention recognizes legacy sales matched by branch product name", function () {
  const registeredProducts = [
    { product_id: 14, item: "Legacy Branch Item", category: "Food", selling_price: 10 }
  ];
  const salesRows = [
    { productId: null, item: "Legacy Branch Item", type: "Sale", itemsSold: 1, netSales: 10 }
  ];

  assert.deepEqual(selectNeedsAttention(registeredProducts, salesRows), []);
});

test("Needs Attention product scope is constrained to the selected or authorized branches", function () {
  const selectedBranch = buildRegisteredProductsQuery([2, 3], 14);
  assert.match(selectedBranch.sql, /product_store_inventory\.store_id IN \(\?\)/);
  assert.match(selectedBranch.sql, /products\.is_available = 1/);
  assert.match(selectedBranch.sql, /products\.has_variants = 1/);
  assert.match(selectedBranch.sql, /stores\.is_active = 1/);
  assert.doesNotMatch(selectedBranch.sql, /\bLIMIT\b/i);
  assert.deepEqual(selectedBranch.params, [14]);

  const authorizedBranches = buildRegisteredProductsQuery([2, 3], 0);
  assert.match(authorizedBranches.sql, /product_store_inventory\.store_id IN \(\?,\?\)/);
  assert.deepEqual(authorizedBranches.params, [2, 3]);

  const allAccessibleBranches = buildRegisteredProductsQuery([], 0);
  assert.match(allAccessibleBranches.sql, /SELECT DISTINCT/);
  assert.match(allAccessibleBranches.sql, /stores\.is_active = 1/);
  assert.doesNotMatch(allAccessibleBranches.sql, /product_store_inventory\.store_id IN/);
  assert.deepEqual(allAccessibleBranches.params, []);
});
