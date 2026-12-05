const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const pool = require("../backend/config/database");
const PDFDocument = require("pdfkit");
const { completeActivityLog } = require("../backend/services/activityLogService");
const {
  classifyActivity,
  captureDetails,
  collectBranchIds,
  createAuditRequestId,
  findRecordId,
  outputBranchIds
} = require("../backend/middleware/activityAuditMiddleware");
const {
  createActivityLogsPdf,
  listActivityLogs,
  normalizeActivityIds,
  sanitizeActivityData
} = require("../backend/services/activityLogService");

test("Activity Logs page loads the API client before calling its endpoint", function () {
  const page = fs.readFileSync(require.resolve("../views/owner/store/activity-logs.html"), "utf8");
  assert.match(page, /<script src="\.\.\/\.\.\/\.\.\/assets\/js\/api\.js\?v=activity-logs-api-[^"]+"><\/script>/);
  assert.match(page, /window\.SakamotoApi\.getActivityLogs\(filters\)/);
  assert.match(page, /excludeStockMovements:\s*true/);
  assert.match(page, /activityIds:\s*selectedActivityIds\.join\(","\),\s*excludeStockMovements:\s*true/);
  [
    ['value=""', "All Modules"],
    ['value="Branch Management"', "Branches"],
    ['value="Product Management"', "Products"],
    ['value="Purchasing Management"', "Purchases"],
    ['value="Inventory Management"', "Inventory Actions"],
    ['value="Supplier Management"', "Suppliers"],
    ['value="Refund &amp; Receipt Management"', "Refunds &amp; Receipts"],
    ['value="POS &amp; Sales"', "Sales &amp; Transactions"],
    ['value="Cashier Operations"', "Cashier Shift Summary"]
  ].forEach(function (option) {
    assert.match(page, new RegExp("<option " + option[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ">" + option[1] + "<\\/option>"));
  });
  assert.doesNotMatch(page, /id="activity-module-filter"[^>]*data-filter-width=/);
  assert.match(page, /SakamotoResizeFilterSelects\(page\)/);
  assert.match(page, /\.activity-module-filter-control \.system-select-option[\s\S]*?white-space:\s*nowrap/);
  ["Authentication &amp; Security", "Customer Accounts", "Loyalty Management", "Notifications &amp; Reports"].forEach(function (module) {
    assert.doesNotMatch(page, new RegExp("<option(?:\\s+value=\"[^\"]*\")?>" + module.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "<\\/option>"));
  });
  assert.match(page, /row\.activityLog = activity/);
  assert.doesNotMatch(page, /Activity records will appear here after logging is implemented/);
});

test("Activity Logs puts the newest actions first without mutating API results", function () {
  const page = fs.readFileSync(require.resolve("../views/owner/store/activity-logs.html"), "utf8");
  const inlineScript = page.split("<script>").pop().split("</script>")[0];
  const context = {
    document: { addEventListener: function () {} },
    window: {}
  };
  vm.runInNewContext(inlineScript, context);

  const activities = [
    { id: 8, createdAt: "2026-12-01T02:10:00Z" },
    { id: 11, createdAt: "2026-11-30T23:00:00Z" },
    { id: 9, createdAt: "2026-12-01T02:10:00Z" },
    { id: 12, createdAt: "invalid date" }
  ];
  const ordered = context.sortActivityLogsNewestFirst(activities);

  assert.deepEqual(Array.from(ordered, function (activity) { return activity.id; }), [9, 8, 11, 12]);
  assert.deepEqual(activities.map(function (activity) { return activity.id; }), [8, 11, 9, 12]);
});

test("Activity Logs excludes stock-movement-only actions while retaining user audit actions", async function () {
  const movementActions = [
    "Complete sale",
    "Complete sale (discount used)",
    "Sale",
    "Refund",
    "Receive Items",
    "Transfer In",
    "Transfer Out",
    "Production"
  ];
  const retainedActions = [
    "Void sale",
    "Process refund",
    "Authorize refund",
    "Create inventory count",
    "Create stock adjustment",
    "Receive purchase order"
  ];
  const rows = movementActions.concat(retainedActions).map(function (action, index) {
    return activityLogRow({ id: index + 1, action });
  });
  const result = await withActivityLogRows(rows, function (calls) {
    return listActivityLogs(
      { excludeStockMovements: "true" },
      { role: "owner", allBranchAccess: true }
    ).then(function (response) {
      const activityQueries = calls.filter(function (call) {
        return /FROM activity_logs al/.test(call.sql);
      });
      assert.ok(activityQueries.length >= 2);
      activityQueries.forEach(function (call) {
        assert.match(call.sql, /LOWER\(TRIM\(al\.action\)\) NOT IN/);
        movementActions.forEach(function (action) {
          assert.ok(call.params.includes(action.toLowerCase()));
        });
      });
      return response;
    });
  });

  assert.deepEqual(result.activities.map(function (activity) { return activity.action; }), retainedActions);
  assert.equal(result.pagination.total, retainedActions.length);
});

test("Activity Logs omits Notifications & Reports while retaining other modules", async function () {
  const rows = [
    activityLogRow({ id: 1, module: "Inventory Management", action: "Create inventory count" }),
    activityLogRow({ id: 2, module: "POS & Sales", action: "Void sale" }),
    activityLogRow({ id: 3, module: "Notifications & Reports", action: "Export report" }),
    activityLogRow({ id: 4, module: "Purchasing Management", action: "Receive purchase order" }),
    activityLogRow({ id: 5, module: "Loyalty Management", action: "Manually add customer points" }),
    activityLogRow({ id: 6, module: "Product Management", action: "Update product" })
  ];

  const result = await withActivityLogRows(rows, function (calls) {
    return listActivityLogs({}, { role: "owner", allBranchAccess: true }).then(function (response) {
      calls.filter(function (call) {
        return /FROM activity_logs al/.test(call.sql);
      }).forEach(function (call) {
        assert.match(call.sql, /al\.module <> 'Notifications & Reports'/);
      });
      return response;
    });
  });

  assert.deepEqual(result.activities.map(function (activity) { return activity.module; }), [
    "Inventory Management",
    "POS & Sales",
    "Purchasing Management",
    "Loyalty Management",
    "Product Management"
  ]);
  assert.equal(result.pagination.total, 5);

  const selectedResult = await withActivityLogRows(rows, function (calls) {
    return listActivityLogs(
      { activityIds: "1,6" },
      { role: "owner", allBranchAccess: true }
    ).then(function (response) {
      const selectedQuery = calls.find(function (call) {
        return /al\.id IN \(\?,\?\)/.test(call.sql);
      });
      assert.ok(selectedQuery);
      assert.match(selectedQuery.sql, /al\.module <> 'Notifications & Reports'/);
      return response;
    });
  });
  assert.deepEqual(selectedResult.activities.map(function (activity) { return activity.id; }), [1, 6]);
});

test("Activity Logs displays the linked user's full name instead of a generic actor label", async function () {
  const row = activityLogRow({
    actor_name: "System",
    resolved_actor_name: "Maria Santos"
  });

  const result = await withActivityLogRows([row], function (calls) {
    return listActivityLogs({}, { role: "owner", allBranchAccess: true }).then(function (response) {
      const activityQuery = calls.find(function (call) {
        return /SELECT al\.\*/.test(call.sql);
      });
      assert.ok(activityQuery);
      assert.match(activityQuery.sql, /LEFT JOIN users activity_actor ON activity_actor\.id = al\.actor_user_id/);
      assert.match(activityQuery.sql, /LEFT JOIN pos_authorization_audit_logs activity_authorization/);
      assert.match(activityQuery.sql, /authorization_actor\.full_name/);
      assert.match(activityQuery.sql, /NULLIF\(TRIM\(activity_actor\.full_name\), ''\)/);
      assert.match(activityQuery.sql, /LOWER\(TRIM\(al\.actor_name\)\) <> LOWER\(TRIM\(COALESCE\(al\.actor_role, ''\)\)\)/);
      assert.match(activityQuery.sql, /'owner', 'manager', 'cashier'/);
      return response;
    });
  });

  assert.equal(result.activities[0].actorName, "Maria Santos");
});

test("Activity Logs recovers legacy Shift Summary branch from its authorization record", async function () {
  const row = activityLogRow({
    actor_name: "System",
    actor_user_id: null,
    actor_role: "cashier",
    module: "Cashier Operations",
    action: "Authorize Shift Summary access",
    record_type: "shift summary authorization",
    record_id: "118",
    branch_scope: "branch",
    branch_names: "Sakamoto North"
  });

  const result = await withActivityLogRows([row], function (calls) {
    return listActivityLogs(
      { module: "Cashier Operations" },
      { role: "owner", allBranchAccess: true }
    ).then(function (response) {
      const activityQuery = calls.find(function (call) {
        return /SELECT al\.\*/.test(call.sql);
      });
      assert.ok(activityQuery);
      assert.match(activityQuery.sql, /activity_authorization\.id = CAST\(al\.record_id AS UNSIGNED\)/);
      assert.match(activityQuery.sql, /activity_authorization\.store_name/);
      assert.match(activityQuery.sql, /authorization_store\.name/);
      assert.match(activityQuery.sql, /LEFT JOIN stores branch_store ON branch_store\.id = b\.branch_id/);
      assert.match(activityQuery.sql, /activity_authorization\.store_id/);
      return response;
    });
  });

  assert.equal(result.activities[0].branchNames, "Sakamoto North");
});

test("Cashier Shift Summary shows only successful activities linked to the same real approval", async function () {
  const rows = [
    activityLogRow({
      id: 120,
      module: "Cashier Operations",
      record_type: "shift summary authorization",
      record_id: "120",
      actor_user_id: 10,
      actor_name: "Rhezhan Nasser",
      status: "success",
      valid_shift_authorization: true
    }),
    activityLogRow({
      id: 119,
      module: "Cashier Operations",
      record_type: "shift summary authorization",
      record_id: "119",
      status: "success",
      valid_shift_authorization: false
    }),
    activityLogRow({
      id: 118,
      module: "Cashier Operations",
      record_type: "shift summary authorization",
      record_id: "",
      status: "failed",
      valid_shift_authorization: false
    })
  ];

  const result = await withActivityLogRows(rows, function (calls) {
    return listActivityLogs(
      { module: "Cashier Operations" },
      { role: "owner", allBranchAccess: true }
    ).then(function (response) {
      calls.filter(function (call) {
        return /FROM activity_logs al/.test(call.sql);
      }).forEach(function (call) {
        assert.match(call.sql, /activity_authorization\.approved_by = al\.actor_user_id/);
        assert.match(call.sql, /TIMESTAMPDIFF\(SECOND, activity_authorization\.created_at, al\.created_at\)/);
        assert.match(call.sql, /al\.status = 'success' AND activity_authorization\.id IS NOT NULL/);
      });
      return response;
    });
  });

  assert.deepEqual(result.activities.map(function (activity) { return activity.id; }), [120]);
});

test("branch-scoped Activity Logs use the authorization branch for Shift Summary entries", async function () {
  const result = await withActivityLogRows([
    activityLogRow({
      id: 118,
      module: "Cashier Operations",
      record_type: "shift summary authorization",
      record_id: "118",
      branch_scope: "branch"
    })
  ], function (calls) {
    return listActivityLogs(
      { storeId: 2 },
      { role: "manager", assignedStoreIds: [2] }
    ).then(function (response) {
      const queries = calls.filter(function (call) {
        return /FROM activity_logs al/.test(call.sql);
      });
      assert.equal(queries.length, 2);
      queries.forEach(function (query) {
        assert.match(query.sql, /activity_authorization\.store_id IN \(\?\)/);
      });
      const rowQuery = queries.find(function (query) { return /SELECT al\.\*/.test(query.sql); });
      assert.ok(rowQuery);
      assert.match(rowQuery.sql, /activity_authorization\.store_id = \?/);
      return response;
    });
  });

  assert.equal(result.activities.length, 1);
});

test("Shift Summary authorization uses its authorized branch instead of the cashier's active branch", function () {
  const event = { recordType: "shift summary authorization" };
  assert.deepEqual(outputBranchIds(
    [7],
    event,
    { authorization: { branchId: 2, branchName: "Main Branch" } },
    "branch"
  ), [2]);
  assert.deepEqual(outputBranchIds(
    [7],
    event,
    { authorization: { branchName: "Main Branch" } },
    "branch"
  ), [7]);
});

test("Activity Logs displays timestamps in the app's Manila timezone", function () {
  const page = fs.readFileSync(require.resolve("../views/owner/store/activity-logs.html"), "utf8");
  const formatter = page.match(/function formatActivityDate\(value\)\s*\{([\s\S]*?)\n    \}/);
  assert.ok(formatter);
  assert.match(formatter[1], /timeZone:\s*"Asia\/Manila"/);
  assert.match(formatter[1], /minute:\s*"2-digit"/);
  assert.doesNotMatch(formatter[1], /second:/);
  const activityService = fs.readFileSync(require.resolve("../backend/services/activityLogService"), "utf8");
  const pdfFormatter = activityService.match(/function formatActivityPdfDate\(value\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(pdfFormatter);
  assert.match(pdfFormatter[1], /timeZone:\s*"Asia\/Manila"/);
  assert.match(pdfFormatter[1], /minute:\s*"2-digit"/);
  assert.doesNotMatch(pdfFormatter[1], /second:/);
});

test("Activity Logs does not present a role label as a user's name", async function () {
  const row = activityLogRow({
    actor_user_id: null,
    actor_name: "Cashier",
    resolved_actor_name: "Unknown user"
  });

  const result = await withActivityLogRows([row], function () {
    return listActivityLogs({}, { role: "owner", allBranchAccess: true });
  });

  assert.equal(result.activities[0].actorName, "Unknown user");
});

test("Activity Logs module filters return only the selected tracked module", async function () {
  const modules = [
    ["Branch Management", "Create branch"],
    ["Product Management", "Update product"],
    ["Purchasing Management", "Create purchase order"],
    ["Inventory Management", "Create inventory count"],
    ["Supplier Management", "Create supplier"],
    ["Refund & Receipt Management", "Authorize refund"],
    ["POS & Sales", "Void sale"],
    ["Cashier Operations", "Generate shift summary report"]
  ];
  const rows = modules.map(function (entry, index) {
    return activityLogRow({ id: index + 1, module: entry[0], action: entry[1] });
  });

  for (let index = 0; index < modules.length; index += 1) {
    const module = modules[index][0];
    const result = await withActivityLogRows(rows, function (calls) {
      return listActivityLogs(
        { module: module, excludeStockMovements: true },
        { role: "owner", allBranchAccess: true }
      ).then(function (response) {
        const activityQueries = calls.filter(function (call) {
          return /FROM activity_logs al/.test(call.sql);
        });
        assert.ok(activityQueries.length >= 2);
        activityQueries.forEach(function (call) {
          assert.match(call.sql, /al\.module = \?/);
          assert.doesNotMatch(call.sql, /al\.module NOT IN/);
          assert.ok(call.params.includes(module));
        });
        return response;
      });
    });
    assert.deepEqual(result.activities.map(function (activity) { return activity.module; }), [module]);
  }
});

test("Shift Summary report reads are not logged as repeated activities", async function () {
  const rows = [
    activityLogRow({
      id: 21,
      module: "Cashier Operations",
      action: "Generate shift summary report",
      request_method: "GET",
      request_path: "/api/cashier/shift-summary/report"
    }),
    activityLogRow({
      id: 22,
      module: "Cashier Operations",
      action: "Authorize Shift Summary access",
      record_type: "shift summary authorization",
      request_method: "POST",
      request_path: "/api/cashier/shift-summary/authorize"
    })
  ];

  const result = await withActivityLogRows(rows, function (calls) {
    return listActivityLogs(
      { module: "Cashier Operations" },
      { role: "owner", allBranchAccess: true }
    ).then(function (response) {
      const activityQueries = calls.filter(function (call) {
        return /FROM activity_logs al/.test(call.sql);
      });
      activityQueries.forEach(function (call) {
        assert.match(call.sql, /al\.request_method = 'GET' AND al\.request_path = '\/api\/cashier\/shift-summary\/report'/);
      });
      return response;
    });
  });

  assert.deepEqual(result.activities.map(function (activity) { return activity.id; }), [22]);
});

test("Shift Summary authorization activity has an approver-facing action and reference ID", function () {
  const reportRead = classifyActivity({
    method: "GET",
    originalUrl: "/api/cashier/shift-summary/report"
  });
  assert.equal(reportRead, null);

  const authorization = classifyActivity({
    method: "POST",
    originalUrl: "/api/cashier/shift-summary/authorize",
    user: { id: 12, role: "cashier", activeBranchId: 7 }
  });
  assert.equal(authorization.action, "Authorize Shift Summary access");
  assert.equal(authorization.recordType, "shift summary authorization");
  assert.deepEqual(collectBranchIds({
    user: { id: 12, role: "cashier", activeBranchId: 7 },
    body: {},
    query: {},
    originalUrl: "/api/cashier/shift-summary/authorize"
  }, authorization), [7]);
  const purchaseOrderEvent = {
    scope: "branch",
    snapshot: { table: "purchase_orders", branchColumns: ["store_id"] }
  };
  assert.deepEqual(collectBranchIds({
    user: { id: 12, role: "cashier", activeBranchId: 7 },
    body: {},
    query: {},
    originalUrl: "/api/cashier/purchase-orders/PO-84/receive"
  }, purchaseOrderEvent), []);
  assert.deepEqual(collectBranchIds({
    user: { id: 12, role: "cashier", activeBranchId: 7 },
    body: { branchId: 19 },
    query: {},
    originalUrl: "/api/cashier/purchase-orders/PO-84/receive"
  }, purchaseOrderEvent), [19]);
  assert.equal(findRecordId({ authorization: { id: 84 } }), "84");

  const middleware = fs.readFileSync(require.resolve("../backend/middleware/activityAuditMiddleware"), "utf8");
  assert.match(middleware, /fullName: authorization\.authorizedBy/);
  assert.match(middleware, /cashierName: shiftAuthorization\.cashierName/);
  assert.match(middleware, /Approved Shift Summary access for /);
});

test("Activity Logs table uses the six requested columns and exposes the complete row record", function () {
  const page = fs.readFileSync(require.resolve("../views/owner/store/activity-logs.html"), "utf8");
  const table = page.match(/<table class="items-table activity-table">([\s\S]*?)<\/table>/);
  assert.ok(table);
  const headers = Array.from(table[1].matchAll(/<th>([\s\S]*?)<\/th>/g), function (match) {
    return match[1].replace(/&amp;/g, "&");
  });
  assert.deepEqual(headers, ["Date & Time", "User", "Action", "Module", "Branch", "Reference"]);
  assert.match(page, /row\.activityLog = activity/);
  assert.match(page, /renderActivityDetails\(page, row\.activityLog\)/);
  assert.match(page, /class="store-modal-backdrop hidden" data-activity-details-modal/);
  assert.match(page, /Activity ID: /);
  assert.match(page, /Shift Summary Access/);
  assert.match(page, /\["Details", cashierName \? "Opened Shift Summary for " \+ cashierName : "Opened Shift Summary"\]/);
  assert.match(page, /appendActivityDetailsSection\(body, "User Information"/);
  assert.match(page, /appendActivityDetailsSection\(body, "Activity Information"/);
  assert.match(page, /heading\.textContent = "Changes Made"/);
  assert.match(page, /const rows = activityChangeRows\(activity\);\s*if \(!rows\.length\) return;/);
  assert.doesNotMatch(page, /No field changes recorded\./);
  assert.match(page, /\["Field", "Before", "After"\]/);
  assert.match(page, /activityChangeRows\(activity\)/);
  assert.match(page, /activityRecordLabel\(activity\) \+ " Name"/);
  assert.match(page, /if \(String\(key \|\| ""\)\.toLowerCase\(\) === "items" && Array\.isArray\(value\)\)/);
  assert.match(page, /class="select-all-activities"/);
  assert.match(page, /className = "activity-select"/);
  assert.match(page, /cell\.colSpan = 7/);
  assert.match(page, /activityIds: selectedActivityIds\.join\(","\)/);
  const searchPosition = page.indexOf('<label class="search-field" for="activity-search">');
  const pdfPosition = page.indexOf('<button class="tool-button activity-pdf-button"');
  assert.ok(searchPosition >= 0 && pdfPosition > searchPosition);
  assert.doesNotMatch(page.slice(pdfPosition, page.indexOf("</button>", pdfPosition)), /<svg/);
  assert.doesNotMatch(page, /activity-details-pdf-button/);
  assert.doesNotMatch(page, /data-close-activity-details/);
  assert.match(page, /#AUD-/);
});

test("normalizes selected Activity Log IDs for targeted PDF exports", function () {
  assert.deepEqual(normalizeActivityIds("3, 5,3"), [3, 5]);
  assert.deepEqual(normalizeActivityIds(["2", "7"]), [2, 7]);
  assert.deepEqual(normalizeActivityIds(""), []);
  assert.throws(function () { normalizeActivityIds("3,not-an-id"); }, { status: 400 });
  assert.throws(function () {
    normalizeActivityIds(Array.from({ length: 501 }, function (_, index) { return index + 1; }));
  }, { status: 400 });
});

test("single Activity Logs PDF includes the selected database record and its complete details", async function () {
  const row = activityLogRow({
    id: 3,
    actor_name: "Jerico Salador",
    actor_role: "manager",
    module: "Store & Branch Management",
    action: "Update category",
    record_type: "Category",
    record_id: "3",
    branch_scope: "branch",
    branch_names: "Main Branch",
    status: "success",
    summary: "Updated category details",
    before_json: JSON.stringify({ name: "Beverages", is_active: 1 }),
    after_json: JSON.stringify({ name: "Beveragesss", is_active: 1 }),
    detail_json: JSON.stringify({ category_id: 3, reason: "must not appear" }),
    created_at: new Date("2026-11-23T12:15:20.000Z")
  });
  const textCalls = [];
  let queryCalls = [];
  const originalText = PDFDocument.prototype.text;
  PDFDocument.prototype.text = function (text) {
    if (typeof text === "string") textCalls.push(text);
    return originalText.apply(this, arguments);
  };
  try {
    const pdf = await withActivityLogRows([row], function (calls) {
      queryCalls = calls;
      return createActivityLogsPdf({ activityIds: "3" }, { role: "owner", allBranchAccess: true });
    });
    assert.equal(pdf.buffer.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.match(pdf.filename, /AUD-0003/);
    assert.ok(queryCalls.some(function (call) {
      return /al\.id IN \(\?\)/.test(call.sql) && call.params.includes(3);
    }));
    const pdfText = textCalls.join("\n");
    [
      "Activity Log Details",
      "Total exported records: 1",
      "Jerico Salador (Manager)",
      "November 23, 2026 at 8:15 PM",
      "Update category",
      "Store & Branch Management",
      "Main Branch",
      "Category #3",
      "#AUD-0003",
      "success",
      "Beverages",
      "Beveragesss",
      "Category Id"
    ].forEach(function (value) { assert.ok(pdfText.includes(value), "Expected PDF to include " + value); });
    assert.ok(!pdfText.includes("8:15:20 PM"));
    assert.doesNotMatch(pdfText, /must not appear/);
  } finally {
    PDFDocument.prototype.text = originalText;
  }
});

test("Activity Logs hides empty change tables while preserving real before/after edits", async function () {
  const recordWithoutChanges = activityLogRow({
    id: 8,
    action: "Create purchase list",
    record_type: "purchase list",
    record_id: "8",
    before_json: null,
    after_json: JSON.stringify({
      id: 8,
      purchase_number: "MPL-20261123-000008",
      store_id: 14,
      items: [{ product_id: 68, quantity: 3 }]
    })
  });
  const textCalls = [];
  const originalText = PDFDocument.prototype.text;
  PDFDocument.prototype.text = function (text) {
    if (typeof text === "string") textCalls.push(text);
    return originalText.apply(this, arguments);
  };
  try {
    await withActivityLogRows([recordWithoutChanges], function () {
      return createActivityLogsPdf({ activityIds: "8" }, { role: "owner", allBranchAccess: true });
    });
    assert.ok(!textCalls.includes("Changes Made"));
    assert.ok(textCalls.includes("Activity Details"));
  } finally {
    PDFDocument.prototype.text = originalText;
  }
});

test("multiple Activity Logs export all filtered records in chronological order in one report", async function () {
  const rows = [
    activityLogRow({
      id: 4,
      module: "Product Management",
      action: "Complete purchase order",
      record_type: "Purchase Order",
      record_id: "PO-4",
      branch_scope: "branch",
      branch_names: "North Branch",
      detail_json: JSON.stringify({ total_amount: 850, item_count: 2 }),
      created_at: new Date("2026-11-23T12:30:00.000Z")
    }),
    activityLogRow({
      id: 3,
      module: "Product Management",
      action: "Update stock adjustment",
      record_type: "Stock Adjustment",
      record_id: "3",
      branch_scope: "global",
      detail_json: JSON.stringify({ quantity: 5 }),
      created_at: new Date("2026-11-23T12:00:00.000Z")
    })
  ];
  const textCalls = [];
  const originalText = PDFDocument.prototype.text;
  const originalAddPage = PDFDocument.prototype.addPage;
  const pageOptions = [];
  PDFDocument.prototype.text = function (text) {
    if (typeof text === "string") textCalls.push(text);
    return originalText.apply(this, arguments);
  };
  PDFDocument.prototype.addPage = function (options) {
    pageOptions.push(options);
    return originalAddPage.apply(this, arguments);
  };
  try {
    const pdf = await withActivityLogRows(rows, function () {
      return createActivityLogsPdf({ module: "Product Management", startDate: "2026-11-23" }, {
        role: "owner",
        allBranchAccess: true
      });
    });
    assert.equal(pdf.buffer.subarray(0, 5).toString("ascii"), "%PDF-");
    const pdfText = textCalls.join("\n");
    assert.ok(pdfText.includes("Total exported records: 2"));
    assert.ok(pdfText.includes("ACTIVITY 1 | Purchase Order #PO-4"));
    assert.ok(pdfText.includes("ACTIVITY 2 | Stock Adjustment #3"));
    assert.ok(pdfText.includes("850"));
    assert.ok(pdfText.includes("North Branch"));
    assert.ok(pdfText.includes("All Branches"));
    assert.ok(pdfText.indexOf("ACTIVITY 1 |") < pdfText.indexOf("ACTIVITY 2 |"));
    assert.ok(pageOptions.some(function (options) {
      return options && options.size === "A4" && options.layout === "landscape";
    }));
  } finally {
    PDFDocument.prototype.text = originalText;
    PDFDocument.prototype.addPage = originalAddPage;
  }
});

test("Activity Logs PDF labels all-branch and single-branch filters", async function () {
  const rows = [activityLogRow({ branch_scope: "branch", branch_names: "Second Branch" })];
  const originalText = PDFDocument.prototype.text;
  const allBranchText = [];
  PDFDocument.prototype.text = function (text) {
    if (typeof text === "string") allBranchText.push(text);
    return originalText.apply(this, arguments);
  };
  try {
    await withActivityLogRows(rows, function () {
      return createActivityLogsPdf({}, { role: "owner", allBranchAccess: true });
    });
    assert.ok(allBranchText.includes("Branch filter: All Branches"));

    const singleBranchText = [];
    PDFDocument.prototype.text = function (text) {
      if (typeof text === "string") singleBranchText.push(text);
      return originalText.apply(this, arguments);
    };
    await withActivityLogRows(rows, function () {
      return createActivityLogsPdf({ storeId: "4" }, { role: "owner", allBranchAccess: true });
    });
    assert.ok(singleBranchText.includes("Branch filter: Second Branch"));
  } finally {
    PDFDocument.prototype.text = originalText;
  }
});

test("multiple Activity Logs PDF export fetches every matching record beyond the list page size", async function () {
  const rows = Array.from({ length: 101 }, function (_, index) {
    const id = 101 - index;
    return activityLogRow({
      id,
      record_type: "Category",
      record_id: String(id),
      created_at: new Date("2026-11-23T12:00:00.000Z")
    });
  });
  const textCalls = [];
  let queryCalls = [];
  const originalText = PDFDocument.prototype.text;
  PDFDocument.prototype.text = function (text) {
    if (typeof text === "string") textCalls.push(text);
    return originalText.apply(this, arguments);
  };
  try {
    const pdf = await withActivityLogRows(rows, function (calls) {
      queryCalls = calls;
      return createActivityLogsPdf({ startDate: "2026-11-23" }, { role: "owner", allBranchAccess: true });
    });
    assert.equal(pdf.buffer.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(textCalls.includes("Total exported records: 101"));
    assert.ok(textCalls.includes("ACTIVITY 101 | Category #1"));
    const activityQueries = queryCalls.filter(function (call) { return /SELECT al\.\*/.test(call.sql); });
    assert.equal(activityQueries.length, 2);
    assert.equal(activityQueries[1].params[activityQueries[1].params.length - 1], 100);
  } finally {
    PDFDocument.prototype.text = originalText;
  }
});

test("Activity Logs PDF repeats change-table headers when long activity details continue on another page", async function () {
  const before = {};
  const after = {};
  for (let index = 0; index < 12; index += 1) {
    before["field_" + index] = "before value " + index + " " + "x".repeat(360);
    after["field_" + index] = "after value " + index + " " + "y".repeat(360);
  }
  const row = activityLogRow({
    id: 9,
    action: "Update record",
    before_json: JSON.stringify(before),
    after_json: JSON.stringify(after)
  });
  const textCalls = [];
  const addedPages = [];
  const originalText = PDFDocument.prototype.text;
  const originalAddPage = PDFDocument.prototype.addPage;
  PDFDocument.prototype.text = function (text) {
    if (typeof text === "string") textCalls.push(text);
    return originalText.apply(this, arguments);
  };
  PDFDocument.prototype.addPage = function () {
    addedPages.push(true);
    return originalAddPage.apply(this, arguments);
  };
  try {
    const pdf = await withActivityLogRows([row], function () {
      return createActivityLogsPdf({ activityIds: "9" }, { role: "owner", allBranchAccess: true });
    });
    assert.equal(pdf.buffer.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(addedPages.length > 1, "Expected long changes to span multiple pages");
    assert.ok(textCalls.filter(function (text) { return text === "Field"; }).length > 1);
    assert.ok(textCalls.filter(function (text) { return text === "Before"; }).length > 1);
    assert.ok(textCalls.filter(function (text) { return text === "After"; }).length > 1);
  } finally {
    PDFDocument.prototype.text = originalText;
    PDFDocument.prototype.addPage = originalAddPage;
  }
});

test("Activity Logs maps detailed operations to concise action and module labels", function () {
  const page = fs.readFileSync(require.resolve("../views/owner/store/activity-logs.html"), "utf8");
  assert.match(page, /process:\s*\/refund\/i\.test\(action\)\s*\?\s*"Refunded"\s*:\s*"Processed"/);
  assert.match(page, /recordType === "product category" \|\| recordType === "category"\) return "Category Management"/);
  assert.match(page, /"Purchasing Management": "Purchasing"/);
  assert.match(page, /"POS & Sales": "POS"/);
});

test("classifies backend sale and refund mutations without relying on frontend actions", function () {
  const sale = classifyActivity({
    method: "POST",
    originalUrl: "/api/cashier/products/sale",
    body: { selectedDiscountId: 7 }
  });
  assert.equal(sale.module, "POS & Sales");
  assert.equal(sale.action, "Complete sale (discount used)");

  const refund = classifyActivity({
    method: "POST",
    originalUrl: "/api/cashier/reports/receipts/RCPT-10/refunds",
    body: {}
  });
  assert.equal(refund.module, "Refund & Receipt Management");
  assert.equal(refund.action, "Process refund");
});

test("manual purchase-list audits use the saved record ID and database snapshots", function () {
  const event = classifyActivity({
    method: "POST",
    originalUrl: "/api/owner/manual-purchase-lists",
    body: {
      storeId: 14,
      items: [{ productId: 68, quantity: 3 }]
    },
    user: { id: 2, role: "owner", activeBranchId: 14 }
  });
  assert.equal(event.module, "Purchasing Management");
  assert.equal(event.recordType, "purchase list");
  assert.equal(event.snapshot.table, "manual_purchases");
  assert.deepEqual(event.snapshot.branchColumns, ["store_id"]);
  const response = {
    manualPurchaseList: {
      id: 5,
      listNumber: "MPL-20261123-000005",
      storeId: 14,
      storeName: "Testing Branch",
      items: [{ productId: 68, productName: "Test Product", quantity: 3 }]
    }
  };
  assert.equal(findRecordId(response), "5");
  assert.deepEqual(captureDetails(response), response);
});

test("audit finalization reuses the captured branch set when unchanged", function () {
  const middleware = fs.readFileSync(require.resolve("../backend/middleware/activityAuditMiddleware"), "utf8");
  const service = fs.readFileSync(require.resolve("../backend/services/activityLogService"), "utf8");

  assert.match(middleware, /initialBranchIds: auditBranchIds/);
  assert.match(middleware, /initialBranchNames: pending\.branchNames/);
  assert.match(service, /const branchSetUnchanged = JSON\.stringify\(initialBranchIds\) === JSON\.stringify\(requestedIds\)/);
  assert.match(service, /if \(branchRows\.length && !branchSetUnchanged\)/);
});

test("manual purchase-list completion stores the persisted database record as its after snapshot", async function () {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const queryCalls = [];
  let updateParams = null;
  const connection = {
    async beginTransaction() {},
    async execute(sql, params) {
      queryCalls.push(sql);
      if (/UPDATE activity_logs/.test(sql)) updateParams = params;
      return [{ affectedRows: 1 }, []];
    },
    async query() { return [[], []]; },
    async commit() {},
    async rollback() {},
    release() {}
  };
  pool.execute = async function (sql) {
    queryCalls.push(sql);
    if (/FROM `manual_purchases`/.test(sql)) {
      return [[{
        id: 5,
        purchase_number: "MPL-20261123-000005",
        store_id: 14,
        store_name: "Testing Branch",
        purchase_date: "2026-11-23",
        merchant_name: "Local Supplier",
        status: "planned",
        subtotal: 240
      }], []];
    }
    if (/FROM manual_purchase_items/.test(sql)) {
      return [[{
        product_id: 68,
        item_name: "Test Product",
        quantity: 3,
        unit_cost: 80
      }], []];
    }
    return [[], []];
  };
  pool.getConnection = async function () { return connection; };
  try {
    await completeActivityLog(901, {
      status: "success",
      recordId: "5",
      branchIds: [14],
      initialBranchIds: [14],
      initialBranchNames: { 14: "Testing Branch" },
      scope: "branch",
      snapshot: { table: "manual_purchases" },
      after: { manualPurchaseList: { id: 5, storeId: 14 } }
    });
    assert.ok(queryCalls.some(function (sql) { return /FROM `manual_purchases`/.test(sql); }));
    assert.ok(queryCalls.some(function (sql) { return /FROM manual_purchase_items/.test(sql); }));
    const after = JSON.parse(updateParams[4]);
    assert.equal(after.id, 5);
    assert.equal(after.purchase_number, "MPL-20261123-000005");
    assert.equal(after.store_name, "Testing Branch");
    assert.deepEqual(after.items, [{
      product_id: 68,
      item_name: "Test Product",
      quantity: 3,
      unit_cost: 80
    }]);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
});

test("unchanged audit branch scope avoids redundant branch lookup queries", async function () {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const connectionQueries = [];
  const connection = {
    async beginTransaction() {},
    async execute(sql) {
      connectionQueries.push(sql);
      return [{ affectedRows: 1 }, []];
    },
    async query(sql) {
      connectionQueries.push(sql);
      return [{ affectedRows: 1 }, []];
    },
    async commit() {},
    async rollback() {},
    release() {}
  };

  pool.execute = async function () { return [{ affectedRows: 0 }, []]; };
  pool.getConnection = async function () { return connection; };
  try {
    await completeActivityLog(901, {
      status: "success",
      branchIds: [2, 5],
      initialBranchIds: [5, 2],
      initialBranchNames: { 2: "North", 5: "South" }
    });
    assert.equal(connectionQueries.length, 1);
    assert.match(connectionQueries[0], /UPDATE activity_logs/);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
});

test("does not mistake the product category collection for a created record ID", function () {
  const created = classifyActivity({
    method: "POST",
    originalUrl: "/api/owner/products/categories",
    body: { name: "Test category" }
  });
  const updated = classifyActivity({
    method: "PUT",
    originalUrl: "/api/owner/products/categories/42",
    params: { id: "42" },
    body: { name: "Updated category" }
  });
  assert.equal(created.recordId, "");
  assert.equal(updated.recordId, "42");
});

test("keeps login, logout, and session operations out of Activity Logs", function () {
  [
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/lock",
    "/api/auth/select-branch"
  ].forEach(function (path) {
    assert.equal(classifyActivity({ method: "POST", originalUrl: path, body: {} }), null);
  });
});

test("classifies global settings and records nested multi-branch targets", function () {
  const settingsRequest = {
    method: "PUT",
    originalUrl: "/api/shared/security-settings",
    body: { settings: { sessionTimeout: "45" } }
  };
  assert.equal(classifyActivity(settingsRequest).isGlobal, true);

  const storeConfigRequest = {
    method: "PUT",
    originalUrl: "/api/shared/store-configuration/tax-info",
    body: { settings: { receiptProfiles: { "3": { showVatBreakdown: true }, "7": { showVatBreakdown: false } } } }
  };
  const event = classifyActivity(storeConfigRequest);
  assert.equal(event.module, "Branch Management");
  assert.deepEqual(collectBranchIds(storeConfigRequest, event), [3, 7]);
});

test("derives stable audit request IDs from operation idempotency keys", function () {
  function request(key) {
    return {
      method: "POST",
      originalUrl: "/api/cashier/products/sale",
      user: { id: 8 },
      body: { clientTransactionId: key },
      get: function () { return undefined; }
    };
  }
  const first = createAuditRequestId(request("sale-100"));
  assert.equal(first, createAuditRequestId(request("sale-100")));
  assert.notEqual(first, createAuditRequestId(request("sale-101")));
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("redacts authentication secrets recursively from audit snapshots", function () {
  const sanitized = sanitizeActivityData({
    password: "pass",
    nested: {
      pinCode: "1234",
      otp: "987654",
      accessToken: "secret",
      reset_token: "token",
      sessionId: "session",
      jwt: "jwt",
      amount: 25
    }
  });
  assert.deepEqual(sanitized, { nested: { amount: 25 } });
});

function activityLogRow(overrides) {
  return Object.assign({
    id: 1,
    request_id: "request-" + (overrides && overrides.id || 1),
    actor_user_id: 7,
    actor_name: "Test User",
    actor_role: "cashier",
    module: "Product Management",
    action: "Complete sale",
    record_type: "Transaction",
    record_id: "TX-1",
    branch_scope: "branch",
    branch_names: "Main Branch",
    status: "success",
    request_method: "POST",
    request_path: "/api/cashier/sales",
    summary: "Completed a sale",
    before_json: null,
    after_json: null,
    detail_json: null,
    created_at: new Date("2026-11-23T12:00:00.000Z")
  }, overrides || {});
}

async function withActivityLogRows(rows, callback) {
  const originalExecute = pool.execute;
  const originalQuery = pool.query;
  const calls = [];
  pool.execute = async function () { return [[], []]; };
  pool.query = async function (sql, params) {
    const values = params || [];
    calls.push({ sql, params: values.slice() });
    if (/^SELECT id, name FROM stores WHERE id IN/.test(sql)) {
      return [values.map(function (id) { return { id: Number(id), name: "Second Branch" }; }), []];
    }
    const idMatch = sql.match(/al\.id IN \(([^)]+)\)/);
    const moduleFilterIndex = sql.includes("al.module = ?")
      ? (sql.includes("al.created_at >= ?") ? 1 : 0) +
        (sql.includes("al.created_at < DATE_ADD(?, INTERVAL 1 DAY)") ? 1 : 0)
      : -1;
    const requestedModule = moduleFilterIndex >= 0 ? values[moduleFilterIndex] : "";
    const requestedIds = idMatch
      ? values.slice(0, idMatch[1].split(",").length).map(Number)
      : [];
    const excludesStockMovements = /LOWER\(TRIM\(al\.action\)\) NOT IN/.test(sql);
    const stockMovementActions = new Set([
      "sale",
      "sales",
      "sale movement",
      "complete sale",
      "complete sale (discount used)",
      "refund",
      "refund movement",
      "receive item",
      "receive items",
      "transfer in",
      "transfer out",
      "production",
      "production movement"
    ]);
    const matchingRows = rows.filter(function (row) {
      const matchesId = !requestedIds.length || requestedIds.includes(Number(row.id));
      const matchesVisibleModule = row.module !== "Notifications & Reports";
      const matchesModuleFilter = !requestedModule || row.module === requestedModule;
      const matchesValidShiftAuthorization = !/al\.status = 'success' AND activity_authorization\.id IS NOT NULL/.test(sql) ||
        row.record_type !== "shift summary authorization" ||
        (row.status === "success" && row.valid_shift_authorization !== false);
      const matchesMovementFilter = !excludesStockMovements ||
        !stockMovementActions.has(String(row.action || "").trim().toLowerCase());
      const excludesShiftSummaryRead = /al\.request_method = 'GET' AND al\.request_path = '\/api\/cashier\/shift-summary\/report'/.test(sql);
      const matchesShiftSummaryReadFilter = !excludesShiftSummaryRead ||
        !(row.request_method === "GET" && row.request_path === "/api/cashier/shift-summary/report");
      return matchesId && matchesVisibleModule && matchesModuleFilter && matchesValidShiftAuthorization && matchesMovementFilter && matchesShiftSummaryReadFilter;
    });
    if (/SELECT COUNT\(\*\) AS total FROM activity_logs/.test(sql)) {
      return [[{ total: matchingRows.length }], []];
    }
    const limit = Number(values[values.length - 2]);
    const offset = Number(values[values.length - 1]);
    return [matchingRows.slice(offset, offset + limit).map(function (row) {
      return Object.assign({}, row, {
        resolved_actor_name: row.resolved_actor_name || row.actor_name
      });
    }), []];
  };
  try {
    return await callback(calls);
  } finally {
    pool.execute = originalExecute;
    pool.query = originalQuery;
  }
}
