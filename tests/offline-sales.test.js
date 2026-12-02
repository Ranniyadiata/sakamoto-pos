const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { randomUUID } = require("node:crypto");

const { __test } = require("../backend/services/productService");

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

function loadOfflineSales(initialSales, isOnline, registerId) {
  const sales = new Map((initialSales || []).map((sale) => [sale.id, structuredClone(sale)]));
  const catalogs = new Map();
  const recordsByStore = { catalogs, sales, offlineHolds: new Map() };
  const localStorageValues = new Map();
  const localRegisterId = registerId || "register-identity-0001";
  const storeNames = new Set(["catalogs", "sales"]);
  const database = {
    objectStoreNames: { contains: (name) => storeNames.has(name) },
    transaction() {
      const transaction = { oncomplete: null, onabort: null, onerror: null, pending: 0 };
      transaction.objectStore = (name) => {
        const records = recordsByStore[name] || new Map();
        return {
          getAll() {
            return enqueue(transaction, () => Array.from(records.values()));
          },
          get(id) {
            return enqueue(transaction, () => records.get(id));
          },
          put(record) {
            return enqueue(transaction, () => {
              const key = record.key || record.id;
              records.set(key, structuredClone(record));
              return key;
            });
          },
          add(record) {
            return enqueue(transaction, () => {
              const key = record.key || record.id;
              if (records.has(key)) throw new Error("Duplicate record.");
              records.set(key, structuredClone(record));
              return key;
            });
          }
        };
      };
      return transaction;
    },
    close() {}
  };
  const indexedDB = {
    open() {
      const request = {};
      setTimeout(() => {
        request.result = database;
        if (request.onsuccess) request.onsuccess();
      }, 0);
      return request;
    }
  };
  const window = {
    indexedDB,
    crypto: { randomUUID },
    localStorage: {
      getItem(key) {
        return key === "sakamotoPosRegisterId"
          ? localRegisterId
          : localStorageValues.get(key) || null;
      },
      setItem(key, value) { localStorageValues.set(key, String(value)); }
    },
    addEventListener(type, handler) {
      eventHandlers[type] = handler;
    },
    setInterval() {}
  };
  const eventHandlers = {};
  const navigator = { onLine: isOnline !== false };
  const context = { window, indexedDB, navigator, setTimeout, structuredClone, console };
  vm.runInNewContext(read("assets/js/offline-sales.js"), context);
  return { api: window.SakamotoOfflineSales, sales, catalogs, eventHandlers, navigator };
}

function enqueue(transaction, operation) {
  const request = {};
  transaction.pending += 1;
  setTimeout(() => {
    try {
      request.result = operation();
      if (request.onsuccess) request.onsuccess();
    } catch (error) {
      request.error = error;
      if (request.onerror) request.onerror();
    } finally {
      transaction.pending -= 1;
      if (!transaction.pending) {
        setTimeout(() => {
          if (transaction.oncomplete) transaction.oncomplete();
        }, 0);
      }
    }
  }, 0);
  return request;
}

function existingWalletSale() {
  return {
    id: 42,
    client_transaction_id: "offline-client-000000000001",
    reference_number: "OFFLINE-SALE-000001",
    store_id: 3,
    store_name: "Branch 3",
    cashier_id: 7,
    status: "Completed",
    transaction_type: "sale",
    payment_method: "GCash",
    payment_status: "received",
    payment_provider: "GCash",
    payment_reference: "GC-123",
    wallet_provider: "GCash",
    wallet_reference_number: "GC-123",
    gcash_reference_number: "GC-123",
    gcash_sender_name: "",
    payment_notes: "",
    amount_received: 25,
    amount_paid: 25,
    total_amount: 25,
    discount_amount: 0
  };
}

function salePayload() {
  return {
    clientTransactionId: "offline-client-000000000001",
    transactionReference: "OFFLINE-SALE-000001",
    status: "Completed",
    paymentMethod: "ewallet",
    paymentStatus: "received",
    paymentProvider: "GCash",
    paymentReference: "GC-123",
    walletProvider: "GCash",
    walletReferenceNumber: "GC-123",
    referenceNumber: "GC-123",
    gcashReferenceNumber: "GC-123",
    amountPaid: 25,
    amountReceived: 25,
    totalAmount: 25,
    storeId: 3,
    items: [{ productId: 15, quantity: 1, unitPrice: 25 }]
  };
}

function idempotencyConnection(existingSale) {
  const statements = [];
  return {
    statements,
    async execute(sql, params) {
      statements.push(sql);
      if (sql.includes("FROM cashier_transactions")) return [[existingSale || existingWalletSale()]];
      if (sql.includes("FROM cashier_transaction_items")) {
        return [[{ product_id: 15, quantity: 1, unit_price: 25, item_name: "Item", category: "Test" }]];
      }
      if (sql.includes("UPDATE cashier_transactions SET temporary_offline_reference")) {
        if (existingSale) existingSale.temporary_offline_reference = params[0];
        else existingWalletSale().temporary_offline_reference = params[0];
        return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected SQL in idempotency test.");
    }
  };
}

test("offline wallet sale and branch stock are committed together in durable IndexedDB storage", function () {
  const offlineSales = read("assets/js/offline-sales.js");
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(offlineSales, /indexedDB\.open\(DATABASE_NAME, DATABASE_VERSION\)/);
  assert.match(offlineSales, /database\.transaction\(\[CATALOG_STORE, SALES_STORE\], "readwrite"\)/);
  assert.match(offlineSales, /cachedProduct\.inStock = Number\(\(Number\(cachedProduct\.inStock\) - quantity\)\.toFixed\(3\)\)/);
  assert.match(offlineSales, /const variantId = Number\(product && product\.variantId \|\| 0\)/);
  assert.match(offlineSales, /variantBranchStock\.sellableStock = remainingStock/);
  assert.match(offlineSales, /pendingByVariant\.set\(key, \(pendingByVariant\.get\(key\) \|\| 0\) \+ quantity\)/);
  assert.doesNotMatch(offlineSales, /Offline checkout does not support product variants/);
  assert.doesNotMatch(dashboard, /Variant checkout requires an online connection/);
  assert.match(offlineSales, /catalogs\.put\(updatedCatalog\)/);
  assert.match(offlineSales, /sales\.add\(record\)/);
  assert.match(offlineSales, /syncStatus: "pending_sync"/);
  assert.match(offlineSales, /syncPayload: syncPayload/);
  assert.match(offlineSales, /source\.paymentStatus !== "received"/);
  assert.match(offlineSales, /!source\.discountId \|\|\s*source\.discountRestricted && !source\.discountAuthorizationId/);
  assert.match(dashboard, /Number\(selectedDiscount\.restricted_access \|\| selectedDiscount\.restrictedAccess \|\| 0\) !== 1 \|\|/);
  assert.match(offlineSales, /item\.storeStocks = branchStock \? \[Object\.assign\(\{\}, branchStock\)\] : \[\]/);
  assert.match(offlineSales, /if \(!navigator\.onLine \|\| !syncHandler\) \{\s*return openDatabase\(\)\.then\(async function/);
  assert.match(offlineSales, /sakamotoPosRegisterId/);
  assert.match(offlineSales, /return cashierId \+ ":" \+ selectedBranchId \+ ":" \+ registerId/);
  assert.match(offlineSales, /sale\.branchKey === key && sale\.syncStatus === "pending_sync"/);
  assert.match(offlineSales, /Number\(product\.inStock\) - pendingQuantity/);
  assert.match(offlineSales, /const nextScope = userId && branchId \? scopedKey\(userId, branchId, registerId\) : null/);
  assert.match(offlineSales, /if \(nextScope !== syncBranchKey\) lastSyncProgressSignature = null/);
  assert.match(offlineSales, /sale\.syncStatus === "pending_sync" && sale\.branchKey === syncBranchKey/);
  assert.match(offlineSales, /retryPermanentFailures \|\| !isPermanentSyncFailure\(sale\)/);
  assert.match(offlineSales, /retryPending: retryPending/);
  assert.match(offlineSales, /receiptNumber: "Pending sync"/);
  assert.match(offlineSales, /temporaryOfflineReference: temporaryOfflineReference/);
  assert.match(offlineSales, /syncPayload\.offlineOrigin = true/);
  assert.match(dashboard, /sale\.clientTransactionId = sale\.id;\s*sale\.temporaryOfflineReference = temporaryOfflineReference/);
  assert.match(offlineSales, /Number\(syncPayload\.storeId \|\| syncPayload\.store_id \|\| syncPayload\.branchId \|\| syncPayload\.branch_id\) !== selectedBranchId/);
  assert.match(dashboard, /discounts = \(catalog\.discounts \|\| \[\]\)/);
  assert.match(dashboard, /SakamotoOfflineSales\.saveDiscounts\(user\.id, branchId, discounts\)/);
  assert.match(dashboard, /if \(navigator\.onLine\) discountsReady = loadDiscounts\(\)/);
});

test("branch discounts cached while online remain available to the same register offline", async function () {
  const branchKey = "7:3:register-identity-0001";
  const { api, catalogs } = loadOfflineSales();
  catalogs.set(branchKey, {
    key: branchKey,
    userId: 7,
    branchId: 3,
    registerId: "register-identity-0001",
    products: [],
    discounts: []
  });

  const discounts = [
    { id: 11, name: "Existing discount", value: 10, restrictedAccess: false, isActive: true }
  ];
  assert.equal(await api.saveDiscounts(7, 3, discounts), true);

  const cachedCatalog = await api.getCatalog(7, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(cachedCatalog.discounts)), discounts);
  assert.ok(cachedCatalog.discountsSavedAt);
});

test("offline configured discount snapshots are accepted only while the saved discount still matches", async function () {
  const resolveSaleDiscount = __test.resolveSaleDiscount;
  const discountRow = {
    id: 11,
    name: "Existing discount",
    discount_type: "percentage",
    value: 10,
    restricted_access: 0
  };
  const connection = {
    async execute() {
      return [[discountRow]];
    }
  };
  const saleSnapshot = {
    offlineOrigin: true,
    discountId: 11,
    discountName: "Existing discount",
    discountType: "percentage",
    discountValue: 10,
    discountAmount: 5
  };

  const result = await resolveSaleDiscount(connection, saleSnapshot, { id: 7 }, 3, 50, "SALE-1");
  assert.equal(result.discountAmount, 5);
  await assert.rejects(
    resolveSaleDiscount(connection, Object.assign({}, saleSnapshot, { discountValue: 15 }), { id: 7 }, 3, 50, "SALE-2"),
    /saved discount changed while this register was offline/i
  );
});

test("offline cashier checkout avoids the sale API and post-sale refresh until synchronization", function () {
  const dashboard = read("views/cashier/dashboard.html");

  assert.match(dashboard, /if \(!navigator\.onLine \|\| usingOfflineCatalog\) \{\s*result = await saveSaleOffline\(sale, requestPayload\)/);
  assert.match(dashboard, /productsReady = savedOffline \? Promise\.resolve\(\) : refreshProductsRealtime\(\)/);
  assert.match(dashboard, /setSyncScope\(syncUser\.id, requestedBranchId\);\s*await updateOfflineSalesStatus\(\);\s*if \(navigator\.onLine\) synchronizePendingOfflineSales\(\);/);
  assert.match(dashboard, /result\.synced\)\s*\{\s*await refreshLastCompletedSaleFromOfflineStorage\(\);\s*await refreshProductsRealtime\(\);/);
  assert.match(dashboard, /SakamotoOfflineSales\.setSyncProgressHandler/);
  assert.match(dashboard, /lastOfflineSyncNoticeKey = ""/);
  assert.match(dashboard, /offline-sales\.js\?v=variant-master-availability-1/);
  assert.doesNotMatch(dashboard, /transactionReference: sale\.receiptNumber/);
  assert.match(dashboard, /const identity = selectedDiscountSaleIdentity \|\| window\.SakamotoOfflineSales\.createSaleIdentity\(\)/);
  assert.match(dashboard, /SakamotoOfflineSales\.listSales\(user\.id, branchId, registerId\)/);
  assert.match(dashboard, /firstFailure\.lastSyncError/);
  assert.match(dashboard, /return renderOfflineSalesNotifications\(\s*pendingSales,\s*conflicts\.filter/);
  assert.match(dashboard, /offlineSalesStatus\.hidden = unresolved\.length === 0 && conflicts\.length === 0 && pending\.length === 0/);
  assert.match(dashboard, /if \(unresolved\.length\) messages\.push\(unresolved\.length/);
  assert.match(dashboard, /searchWarning\.hidden = true;\s*searchWarning\.textContent = ""/);
  assert.match(dashboard, /setSyncProgressHandler\(function \(progress\) \{\s*return updateOfflineSalesStatus\(\);/);
  assert.match(dashboard, /result\.synced\)\s*\{\s*await refreshLastCompletedSaleFromOfflineStorage\(\);/);
  assert.match(dashboard, /if \(savedOffline\) await refreshLastCompletedSaleFromOfflineStorage\(\)/);
  assert.match(dashboard, /await refreshLastCompletedSaleFromOfflineStorage\(\);\s*let sale = lastCompletedSale/);
  assert.match(dashboard, /updateOfflineSalesStatus\(\);\s*window\.addEventListener\("online", synchronizePendingOfflineSales\)/);
  assert.doesNotMatch(dashboard, /showOfflineSyncUpdate/);
  assert.match(dashboard, /paymentStatus: gcashDetails\.paymentStatus \|\| ""/);
  assert.match(dashboard, /walletReferenceNumber: sale\.referenceNumber/);
});

test("cashier replaces the stale Pending sync in-memory receipt after IndexedDB confirms synchronization", async function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    async function refreshLastCompletedSaleFromOfflineStorage\(\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "cashier should define a local synchronized-sale refresh");
  const originalSale = {
    id: "offline-client-000000000001",
    clientTransactionId: "offline-client-000000000001",
    temporaryOfflineReference: "OFF-261026-183M7NJ",
    receiptNumber: "Pending sync",
    syncStatus: "pending_sync",
    branchId: 3
  };
  const context = {
    lastCompletedSale: originalSale,
    saleSuccessModal: { hidden: true },
    readCurrentUser() { return { id: 7 }; },
    currentBranchId() { return 3; },
    window: {
      SakamotoOfflineSales: {
        getRegisterId() { return "register-identity-0001"; },
        temporaryReferenceForClientId(clientId) { return __test.temporaryOfflineReferenceForClientId(clientId); },
        async listSales(userId, branchId, registerId) {
          assert.equal(userId, 7);
          assert.equal(branchId, 3);
          assert.equal(registerId, "register-identity-0001");
          return [{
            id: originalSale.id,
            clientTransactionId: originalSale.clientTransactionId,
            temporaryOfflineReference: originalSale.temporaryOfflineReference,
            receiptNumber: "POS-261026-000042",
            syncStatus: "synced",
            serverTransactionId: 42
          }];
        }
      }
    }
  };
  const refresh = vm.runInNewContext("(" + match[0].trim().replace(/^async function /, "async function ") + ")", context);

  const updated = await refresh();

  assert.equal(updated, true);
  assert.notEqual(context.lastCompletedSale, originalSale);
  assert.equal(context.lastCompletedSale.receiptNumber, "POS-261026-000042");
  assert.equal(context.lastCompletedSale.referenceNumber, "POS-261026-000042");
  assert.equal(context.lastCompletedSale.syncStatus, "synced");
  assert.equal(context.lastCompletedSale.clientTransactionId, originalSale.clientTransactionId);
  assert.equal(context.lastCompletedSale.temporaryOfflineReference, originalSale.temporaryOfflineReference);
  assert.notEqual(context.lastCompletedSale.receiptNumber, "Pending sync");
});

test("offline sale success modal displays the temporary reference rather than Pending sync", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    function openSaleSuccess\(sale\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "cashier should define a success modal renderer");
  const fields = new Map();
  [
    "#sale-success-title",
    "[data-success-receipt-label]",
    "[data-success-receipt]",
    "[data-success-subtotal]",
    "[data-success-discount]",
    "[data-success-total]",
    "[data-success-sync-status-row]",
    "[data-success-sync-status]",
    "[data-success-customer-row]",
    "[data-success-loyalty-row]",
    "[data-success-customer]",
    "[data-success-loyalty]"
  ].forEach((selector) => fields.set(selector, { textContent: "", hidden: false }));
  const context = {
    removeReprintReceiptActions() {},
    saleSuccessModal: {
      hidden: true,
      querySelector(selector) { return fields.get(selector); }
    },
    formatMoney(value) { return String(value); },
    discountDisplay() { return "0"; },
    renderSalePaymentFields() {},
    customerDisplayName() { return ""; },
    formatNumber(value) { return String(value); },
    document: { body: { classList: { add() {} } } },
    cashierShell: { inert: false, setAttribute() {} },
    window: {
      SakamotoOfflineSales: {
        temporaryReferenceForClientId(clientId) { return __test.temporaryOfflineReferenceForClientId(clientId); }
      },
      setTimeout(callback) { callback(); }
    },
    newSaleButton: { focus() {} }
  };
  const open = vm.runInNewContext("(" + match[0].trim().replace(/^function /, "function ") + ")", context);

  open({
    id: "offline-client-000000000001",
    clientTransactionId: "offline-client-000000000001",
    receiptNumber: "Pending sync",
    syncStatus: "pending_sync",
    temporaryOfflineReference: "OFF-261026-183M7NJ",
    subtotalAmount: 18,
    discountAmount: 0,
    totalAmount: 18
  });

  assert.equal(fields.get("[data-success-receipt-label]").textContent, "Temporary Ref:");
  assert.equal(fields.get("[data-success-receipt]").textContent, "OFF-261026-183M7NJ");
  assert.notEqual(fields.get("[data-success-receipt]").textContent, "Pending sync");
});

test("offline notification renderer hides both UI elements when no pending sales remain", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    function renderOfflineSalesNotifications\(pendingSales(?:,\s*approvalConflicts)?(?:,\s*pendingApprovals)?\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "renderer should be defined");
  const searchWarning = {
    hidden: false,
    textContent: "INV-322352: Transaction reference has already been completed.",
    classList: { remove() {} }
  };
  const offlineSalesStatus = { hidden: false, textContent: "3 locally saved sale(s) pending synchronization." };
  const context = {
    offlineSalesStatus,
    searchWarning,
    lastOfflineSyncNoticeKey: "previous",
    showSearchWarning: { timer: 1 },
    window: { clearTimeout() {} },
    clearOfflineSyncWarning: function () {
      this.lastOfflineSyncNoticeKey = "";
      if (!/offline sale|locally saved sale/i.test(this.searchWarning.textContent || "")) return;
      this.window.clearTimeout(this.showSearchWarning.timer);
      this.searchWarning.hidden = true;
      this.searchWarning.textContent = "";
      this.searchWarning.classList.remove();
    }
  };
  const render = vm.runInNewContext("(" + match[0].trim().replace(/^function /, "function ") + ")", context);

  render.call(context, []);

  assert.equal(offlineSalesStatus.hidden, true);
  assert.equal(offlineSalesStatus.textContent, "");
  assert.equal(searchWarning.hidden, true);
  assert.equal(searchWarning.textContent, "");
});

test("offline notification renderer shows one actionable status for unresolved sales", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    function renderOfflineSalesNotifications\(pendingSales(?:,\s*approvalConflicts)?(?:,\s*pendingApprovals)?\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "renderer should be defined");
  const searchWarning = {
    hidden: true,
    textContent: "",
    classList: { remove() {} }
  };
  const offlineSalesStatus = { hidden: true, textContent: "" };
  const context = {
    offlineSalesStatus,
    searchWarning,
    lastOfflineSyncNoticeKey: "",
    showSearchWarning: { timer: 1 },
    window: { clearTimeout() {} },
    clearOfflineSyncWarning: function () {
      if (!/offline sale|locally saved sale/i.test(this.searchWarning.textContent || "")) return;
      this.searchWarning.hidden = true;
      this.searchWarning.textContent = "";
    }
  };
  const render = vm.runInNewContext("(" + match[0].trim().replace(/^function /, "function ") + ")", context);

  render.call(context, [{
    id: "local-sale-1",
    receiptNumber: "INV-322352",
    lastSyncError: "Transaction reference does not match; reconcile this sale."
  }]);

  assert.equal(offlineSalesStatus.hidden, false);
  assert.match(offlineSalesStatus.textContent, /^1 offline sale\(s\) remain pending synchronization\./);
  assert.match(offlineSalesStatus.textContent, /INV-322352: Transaction reference does not match/);
  assert.equal(searchWarning.hidden, true);
  assert.equal(searchWarning.textContent, "");
});

test("offline notification renderer identifies pending approval actions and discount sale status", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    function renderOfflineSalesNotifications\(pendingSales(?:,\s*approvalConflicts)?(?:,\s*pendingApprovals)?\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "renderer should be defined");
  const context = {
    offlineSalesStatus: { hidden: true, textContent: "" },
    searchWarning: { hidden: true, textContent: "", classList: { remove() {} } },
    lastOfflineSyncNoticeKey: "",
    showSearchWarning: { timer: 1 },
    window: { clearTimeout() {} }
  };
  const render = vm.runInNewContext("(" + match[0].trim() + ")", context);

  render.call(context, [], [], [
    { actionType: "Void Sale", syncStatus: "pending" },
    { actionType: "Void Sale", syncStatus: "pending" },
    { actionType: "Apply Restricted Discount", syncStatus: "waiting_for_sale" }
  ]);

  assert.match(context.offlineSalesStatus.textContent, /2 Void Sale approvals/);
  assert.match(context.offlineSalesStatus.textContent, /Restricted discount \(waiting for sale\)/);
});

test("cashier warning gives actionable guidance for genuine transaction conflicts", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    function renderOfflineSalesNotifications\(pendingSales(?:,\s*approvalConflicts)?(?:,\s*pendingApprovals)?\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "renderer should be defined");
  const context = {
    offlineSalesStatus: { hidden: true, textContent: "" },
    searchWarning: { hidden: true, textContent: "", classList: { remove() {} } },
    lastOfflineSyncNoticeKey: "",
    showSearchWarning: { timer: 1 },
    window: { clearTimeout() {} }
  };
  const render = vm.runInNewContext("(" + match[0].trim() + ")", context);

  render.call(context, [{
    id: "local-sale-1",
    receiptNumber: "INV-316521",
    lastSyncError: "The existing transaction does not match this sale; reconcile it before retrying.",
    lastSyncErrorStatus: 409
  }]);

  assert.match(context.offlineSalesStatus.textContent, /Automatic retries are paused/);
  assert.match(context.offlineSalesStatus.textContent, /verify the transaction details with a supervisor/);
});

test("completed-reference synchronization conflicts are not styled as success notifications", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    function notificationStatus\(message\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "notification status classifier should be defined");
  const classify = vm.runInNewContext("(" + match[0].trim().replace(/^function /, "function ") + ")");

  assert.equal(classify("INV-322352: Transaction reference has already been completed."), "danger");
});

test("online zero-pending refresh clears a stale yellow banner and its old error", async function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    async function updateOfflineSalesStatus\(\) \{[\s\S]*?\n    \}/);
  const rendererMatch = dashboard.match(/    function renderOfflineSalesNotifications\(pendingSales(?:,\s*approvalConflicts)?(?:,\s*pendingApprovals)?\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "status refresh should be defined");
  assert.ok(rendererMatch, "notification renderer should be defined");
  const status = {
    hidden: false,
    textContent: "3 offline sale(s) remain pending synchronization. INV-322352: already completed."
  };
  const warning = { hidden: true, textContent: "", classList: { remove() {} } };
  const user = { id: 8, storeId: 2 };
  const context = {
    offlineSalesStatus: status,
    searchWarning: warning,
    lastOfflineSyncNoticeKey: "old-sync-error",
    offlineSalesStatusRefreshGeneration: 0,
    readCurrentUser: () => user,
    currentBranchId: (value) => value.storeId,
    window: {
      SakamotoOfflineSales: {
        getRegisterId: () => "register-identity-0001",
        listSales: async () => []
      },
      clearTimeout() {}
    },
    renderOfflineSalesNotifications(pending) {
      return render.call(this, pending);
    },
    console
  };
  const render = vm.runInNewContext("(" + rendererMatch[0].trim().replace(/^function /, "function ") + ")", context);
  const update = vm.runInNewContext("(" + match[0].trim().replace(/^async function /, "async function ") + ")", context);

  const result = await update.call(context);

  assert.deepEqual(JSON.parse(JSON.stringify(result)), { pending: 0 });
  assert.equal(status.hidden, true);
  assert.equal(status.textContent, "");
  assert.equal(warning.hidden, true);
  assert.equal(warning.textContent, "");
  assert.equal(context.lastOfflineSyncNoticeKey, "");
});

test("a late stale pending read cannot restore the yellow banner after a newer zero-pending read", async function () {
  const dashboard = read("views/cashier/dashboard.html");
  const match = dashboard.match(/    async function updateOfflineSalesStatus\(\) \{[\s\S]*?\n    \}/);
  const rendererMatch = dashboard.match(/    function renderOfflineSalesNotifications\(pendingSales(?:,\s*approvalConflicts)?(?:,\s*pendingApprovals)?\) \{[\s\S]*?\n    \}/);
  assert.ok(match, "status refresh should be defined");
  assert.ok(rendererMatch, "notification renderer should be defined");
  let resolveFirstRead;
  let readCount = 0;
  const status = { hidden: false, textContent: "stale pending warning" };
  const warning = { hidden: true, textContent: "", classList: { remove() {} } };
  const context = {
    offlineSalesStatus: status,
    searchWarning: warning,
    lastOfflineSyncNoticeKey: "",
    offlineSalesStatusRefreshGeneration: 0,
    readCurrentUser: () => ({ id: 8, storeId: 2 }),
    currentBranchId: (user) => user.storeId,
    window: {
      SakamotoOfflineSales: {
        getRegisterId: () => "register-identity-0001",
        listSales: () => {
          readCount += 1;
          if (readCount === 1) {
            return new Promise((resolve) => { resolveFirstRead = resolve; });
          }
          return Promise.resolve([]);
        }
      },
      clearTimeout() {}
    },
    renderOfflineSalesNotifications(pending) {
      return render.call(this, pending);
    },
    console
  };
  const render = vm.runInNewContext("(" + rendererMatch[0].trim().replace(/^function /, "function ") + ")", context);
  const update = vm.runInNewContext("(" + match[0].trim().replace(/^async function /, "async function ") + ")", context);

  const staleRefresh = update.call(context);
  const currentRefresh = update.call(context);
  await currentRefresh;
  resolveFirstRead([{ id: "old-sale", syncStatus: "pending_sync", lastSyncError: "old error" }]);
  await staleRefresh;

  assert.equal(status.hidden, true);
  assert.equal(status.textContent, "");
});

test("a verified stable client ID can reconcile when an older queued payload has no reference", async function () {
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "",
    branchId: 3,
    branchKey: "7:3:register-identity-0001",
    syncStatus: "pending_sync",
    syncPayload: Object.assign(salePayload(), { transactionReference: "", receiptNumber: "", storeId: 3 })
  };
  const { api, sales } = loadOfflineSales([localSale]);
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncHandler(async () => ({
    sale: {
      id: 42,
      referenceNumber: "OFFLINE-SALE-000001",
      clientTransactionId: localSale.id,
      storeId: 3,
      status: "Completed",
      transactionType: "sale"
    }
  }));

  const result = await api.syncPending();

  assert.equal(result.synced, 1);
  assert.equal(result.pending, 0);
  assert.equal(sales.get(localSale.id).syncStatus, "synced");
  assert.equal(sales.get(localSale.id).serverTransactionId, 42);
});

test("sync requires the response to identify the queued transaction and branch", async function () {
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchId: 3,
    branchKey: "7:3:register-identity-0001",
    syncStatus: "pending_sync",
    syncPayload: Object.assign(salePayload(), { storeId: 3 })
  };
  const { api, sales } = loadOfflineSales([localSale]);
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncHandler(async () => ({
    sale: { id: 42, referenceNumber: "A-DIFFERENT-SALE", storeId: 3, status: "Completed", transactionType: "sale" }
  }));

  const result = await api.syncPending();

  assert.equal(result.synced, 0);
  assert.equal(result.pending, 1);
  assert.match(result.failures[0].message, /did not identify this sale/);
  assert.equal(sales.get(localSale.id).syncStatus, "pending_sync");
});

test("sync refuses Pending sync or the temporary reference as a final POS receipt number", async function () {
  const localSale = {
    id: "offline-client-000000000001",
    clientTransactionId: "offline-client-000000000001",
    temporaryOfflineReference: "OFFLINE-offline-client-000000000001",
    receiptNumber: "Pending sync",
    branchId: 3,
    branchKey: "7:3:register-identity-0001",
    syncStatus: "pending_sync",
    syncPayload: Object.assign(salePayload(), { storeId: 3 })
  };

  for (const invalidReference of ["Pending sync", localSale.temporaryOfflineReference]) {
    const { api, sales } = loadOfflineSales([localSale]);
    api.setSyncScope(7, 3, "register-identity-0001");
    api.setSyncHandler(async () => ({
      sale: {
        id: 42,
        referenceNumber: invalidReference,
        clientTransactionId: localSale.clientTransactionId,
        storeId: 3,
        status: "Completed",
        transactionType: "sale"
      }
    }));

    const result = await api.syncPending();

    assert.equal(result.synced, 0);
    assert.equal(result.pending, 1);
    assert.equal(sales.get(localSale.id).syncStatus, "pending_sync");
    assert.equal(sales.get(localSale.id).receiptNumber, "Pending sync");
  }
});

test("sync requires the server response to confirm a completed sale", async function () {
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchId: 3,
    branchKey: "7:3:register-identity-0001",
    syncStatus: "pending_sync",
    syncPayload: Object.assign(salePayload(), { storeId: 3 })
  };
  const { api, sales } = loadOfflineSales([localSale]);
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncHandler(async () => ({
    sale: { id: 42, referenceNumber: "OFFLINE-SALE-000001", storeId: 3 }
  }));

  const result = await api.syncPending();

  assert.equal(result.synced, 0);
  assert.equal(result.pending, 1);
  assert.match(result.failures[0].message, /did not confirm a completed sale/);
  assert.equal(sales.get(localSale.id).syncStatus, "pending_sync");
});

test("an already-completed matching transaction response marks the local sale synced with server ID", async function () {
  const branchKey = "7:3:register-identity-0001";
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchKey,
    syncStatus: "pending_sync",
    syncPayload: salePayload()
  };
  const { api, sales } = loadOfflineSales([localSale]);
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncHandler(async () => ({
    message: "Sale was already completed and has been reconciled by transaction reference.",
    sale: { id: 42, referenceNumber: "OFFLINE-SALE-000001", storeId: 3, status: "Completed", transactionType: "sale" }
  }));

  const result = await api.syncPending();

  assert.equal(result.synced, 1);
  assert.equal(result.pending, 0);
  assert.equal((await api.pendingCount(7, 3, "register-identity-0001")), 0);
  assert.equal(sales.get(localSale.id).syncStatus, "synced");
  assert.equal(sales.get(localSale.id).serverTransactionId, 42);
});

test("connection restoration automatically retries pending sales and clears resolved notifications", async function () {
  const branchKey = "7:3:register-identity-0001";
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchKey,
    syncStatus: "pending_sync",
    lastSyncError: "Transaction reference has already been completed.",
    syncPayload: salePayload()
  };
  const { api, sales, eventHandlers, navigator } = loadOfflineSales([localSale], false);
  let attempts = 0;
  const progress = [];
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncProgressHandler((update) => progress.push(update.pending));
  api.setSyncHandler(async () => {
    attempts += 1;
    return { sale: { id: 42, referenceNumber: "OFFLINE-SALE-000001", storeId: 3, status: "Completed", transactionType: "sale" } };
  });

  assert.equal((await api.syncPending()).pending, 1);
  navigator.onLine = true;
  await eventHandlers.online();

  assert.equal(attempts, 1);
  assert.equal(sales.get(localSale.id).syncStatus, "synced");
  assert.equal(sales.get(localSale.id).serverTransactionId, 42);
  assert.equal(sales.get(localSale.id).lastSyncError, "");
  assert.equal(sales.get(localSale.id).syncedAt.length > 0, true);
  assert.equal(await api.pendingCount(7, 3, "register-identity-0001"), 0);
  assert.deepEqual(progress, [0]);
});

test("successful synchronization persists status, server ID, and clears stale error before progress refresh", async function () {
  const branchKey = "7:3:register-identity-0001";
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchKey,
    branchId: 3,
    syncStatus: "pending_sync",
    lastSyncError: "Transaction reference has already been completed.",
    syncPayload: Object.assign(salePayload(), { storeId: 3 })
  };
  const { api, sales } = loadOfflineSales([localSale]);
  const callbackSnapshots = [];
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncHandler(async () => ({
    sale: { id: 42, referenceNumber: "OFFLINE-SALE-000001", storeId: 3, status: "Completed", transactionType: "sale" }
  }));
  api.setSyncProgressHandler(async () => {
    const record = sales.get(localSale.id);
    callbackSnapshots.push({
      status: record.syncStatus,
      serverTransactionId: record.serverTransactionId,
      lastSyncError: record.lastSyncError
    });
  });

  const result = await api.syncPending();

  assert.equal(result.pending, 0);
  assert.equal(await api.pendingCount(7, 3, "register-identity-0001"), 0);
  assert.deepEqual(callbackSnapshots, [{
    status: "synced",
    serverTransactionId: 42,
    lastSyncError: ""
  }]);
});

test("repeated retry with the same unresolved error does not repeat sync notification updates", async function () {
  const branchKey = "7:3:register-identity-0001";
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchKey,
    syncStatus: "pending_sync",
    syncPayload: salePayload()
  };
  const { api } = loadOfflineSales([localSale]);
  const notifications = [];
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncProgressHandler((update) => notifications.push(update));
  api.setSyncHandler(async () => {
    const error = new Error("Transaction reference could not be matched; reconcile this sale.");
    error.status = 409;
    throw error;
  });

  await api.syncPending();
  await api.syncPending();

  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].pending, 1);
  assert.match(notifications[0].failures[0].message, /could not be matched/);
});

test("permanent duplicate-reference errors stay pending without repeating automatic requests", async function () {
  const branchKey = "7:3:register-identity-0001";
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchKey,
    syncStatus: "pending_sync",
    syncPayload: salePayload()
  };
  const { api, sales } = loadOfflineSales([localSale]);
  let attempts = 0;
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncHandler(async () => {
    attempts += 1;
    const error = new Error("Transaction reference has already been completed.");
    error.status = 409;
    throw error;
  });

  const firstAttempt = await api.syncPending();
  const secondAttempt = await api.syncPending();

  assert.equal(firstAttempt.pending, 1);
  assert.match(firstAttempt.failures[0].message, /already completed/);
  assert.equal(secondAttempt.pending, 1);
  assert.equal(attempts, 2);
  assert.equal(await api.pendingCount(7, 3, "register-identity-0001"), 1);
  assert.equal(sales.get(localSale.id).syncStatus, "pending_sync");
  assert.match(sales.get(localSale.id).lastSyncError, /already completed/);
  assert.equal(sales.get(localSale.id).lastSyncErrorStatus, 409);
  assert.doesNotMatch(secondAttempt.failures[0].message, /retries are paused/);

  await api.retryPending();
  assert.equal(attempts, 4);
  assert.equal(sales.get(localSale.id).syncStatus, "pending_sync");
});

test("offline checkout reconnect and dashboard refresh reconcile existing and new server sales", async function () {
  const branchKey = "7:3:register-identity-0001";
  const identity = {
    clientTransactionId: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001"
  };
  const payload = Object.assign(salePayload(), {
    clientTransactionId: identity.clientTransactionId,
    transactionReference: identity.receiptNumber
  });
  const localSale = {
    id: identity.clientTransactionId,
    receiptNumber: identity.receiptNumber,
    branchKey,
    branchId: 3,
    cashierId: 7,
    syncStatus: "pending_sync",
    syncPayload: payload
  };

  for (const wasProcessedBeforeRefresh of [true, false]) {
    const serverSales = new Map();
    let inventoryDeductions = 0;
    if (wasProcessedBeforeRefresh) {
      serverSales.set(identity.receiptNumber, {
        id: 42,
        referenceNumber: identity.receiptNumber,
        clientTransactionId: identity.clientTransactionId,
        storeId: 3,
        status: "Completed",
        transactionType: "sale"
      });
      inventoryDeductions += 1;
    }

    const offlinePage = loadOfflineSales([localSale], false);
    offlinePage.api.setSyncScope(7, 3, "register-identity-0001");
    assert.equal((await offlinePage.api.syncPending()).pending, 1);
    if (wasProcessedBeforeRefresh) {
      const { eventHandlers, navigator } = offlinePage;
      offlinePage.api.setSyncHandler(async () => {
        const error = new Error("Transaction reference has already been completed.");
        error.status = 409;
        throw error;
      });
      navigator.onLine = true;
      await eventHandlers.online();
      assert.equal(offlinePage.sales.get(identity.clientTransactionId).lastSyncErrorStatus, 409);
    }

    const refreshedPage = loadOfflineSales(Array.from(offlinePage.sales.values()), true);
    let syncCalls = 0;
    refreshedPage.api.setSyncScope(7, 3, "register-identity-0001");
    refreshedPage.api.setSyncHandler(async function (retryPayload) {
      syncCalls += 1;
      assert.equal(retryPayload.clientTransactionId, identity.clientTransactionId);
      assert.equal(retryPayload.transactionReference, identity.receiptNumber);
      assert.equal(retryPayload.storeId, 3);
      assert.equal(retryPayload.totalAmount, 25);
      assert.deepEqual(retryPayload.items, [{ productId: 15, quantity: 1, unitPrice: 25 }]);
      const existing = serverSales.get(identity.receiptNumber);
      if (existing) return { sale: existing };
      const created = {
        id: 43,
        referenceNumber: identity.receiptNumber,
        clientTransactionId: identity.clientTransactionId,
        storeId: 3,
        status: "Completed",
        transactionType: "sale"
      };
      serverSales.set(identity.receiptNumber, created);
      inventoryDeductions += 1;
      return { sale: created };
    });

    const result = await refreshedPage.api.syncPending();
    const persistedSale = refreshedPage.sales.get(identity.clientTransactionId);

    assert.equal(result.synced, 1);
    assert.equal(result.pending, 0);
    assert.equal(await refreshedPage.api.pendingCount(7, 3, "register-identity-0001"), 0);
    assert.equal(persistedSale.syncStatus, "synced");
    assert.equal(persistedSale.serverTransactionId, wasProcessedBeforeRefresh ? 42 : 43);
    assert.equal(persistedSale.receiptNumber, identity.receiptNumber);
    assert.equal(persistedSale.id, identity.clientTransactionId);
    assert.equal(persistedSale.syncPayload.clientTransactionId, identity.clientTransactionId);
    assert.equal(persistedSale.syncPayload.transactionReference, identity.receiptNumber);
    assert.equal(persistedSale.lastSyncError, "");
    assert.equal(inventoryDeductions, 1);
    assert.equal(syncCalls, 1);

    const retryAfterConfirmation = await refreshedPage.api.syncPending();
    assert.equal(retryAfterConfirmation.pending, 0);
    assert.equal(syncCalls, 1);
    assert.equal(inventoryDeductions, 1);
  }
});

test("successful-looking response without server transaction ID remains pending", async function () {
  const branchKey = "7:3:register-identity-0001";
  const localSale = {
    id: "offline-client-000000000001",
    receiptNumber: "OFFLINE-SALE-000001",
    branchKey,
    syncStatus: "pending_sync",
    syncPayload: salePayload()
  };
  const { api, sales } = loadOfflineSales([localSale]);
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncHandler(async () => ({ sale: { referenceNumber: localSale.receiptNumber } }));

  const result = await api.syncPending();

  assert.equal(result.pending, 1);
  assert.match(result.failures[0].message, /did not confirm a transaction ID/);
  assert.equal(sales.get(localSale.id).syncStatus, "pending_sync");
  assert.equal(sales.get(localSale.id).serverTransactionId, undefined);
});

test("matching retry of a synchronized wallet sale returns the existing sale without mutation", async function () {
  const existing = Object.assign(existingWalletSale(), {
    reference_number: "POS-261026-000001"
  });
  const connection = idempotencyConnection(existing);
  const result = await __test.findIdempotentSale(connection, salePayload(), { id: 7 }, 3);

  assert.equal(result.sale.id, 42);
  assert.equal(result.sale.referenceNumber, "POS-261026-000001");
  assert.equal(result.sale.paymentStatus, "received");
  assert.equal(result.sale.walletProvider, "GCash");
  assert.equal(connection.statements.length, 2);
  assert.ok(connection.statements.every((sql) => /^\s*SELECT/i.test(sql)));
});

test("matching committed sale is reconciled by exact reference when legacy client identity differs", async function () {
  const existing = Object.assign(existingWalletSale(), {
    client_transaction_id: "previous-client-transaction-0001"
  });
  const statements = [];
  let transactionLookup = 0;
  const connection = {
    statements,
    async execute(sql) {
      statements.push(sql);
      if (sql.includes("FROM cashier_transactions")) {
        transactionLookup += 1;
        return [transactionLookup === 1 ? [] : [existing]];
      }
      if (sql.includes("FROM cashier_transaction_items")) {
        return [[{ product_id: 15, quantity: 1, unit_price: 25, item_name: "Item", category: "Test" }]];
      }
      throw new Error("Unexpected SQL in legacy reference reconciliation test.");
    }
  };
  const result = await __test.findIdempotentSale(connection, salePayload(), { id: 7 }, 3);

  assert.equal(result.sale.id, 42);
  assert.match(result.message, /reconciled by transaction reference/);
  assert.equal(connection.statements.length, 3);
  assert.ok(connection.statements.every((sql) => /^\s*SELECT/i.test(sql)));
});

test("matching committed sale is reconciled by exact reference when retry has no client identity", async function () {
  const payload = salePayload();
  delete payload.clientTransactionId;
  const connection = idempotencyConnection();
  const result = await __test.findIdempotentSale(connection, payload, { id: 7 }, 3);

  assert.equal(result.sale.id, 42);
  assert.match(result.message, /reconciled by transaction reference/);
  assert.equal(connection.statements.length, 2);
  assert.ok(connection.statements.every((sql) => /^\s*SELECT/i.test(sql)));
});

test("matching stable client transaction ID reconciles without a reference in an older retry payload", async function () {
  const payload = salePayload();
  delete payload.transactionReference;
  delete payload.receiptNumber;
  const connection = idempotencyConnection();

  const result = await __test.findIdempotentSale(connection, payload, { id: 7 }, 3);
  const repeatedRetry = await __test.findIdempotentSale(connection, payload, { id: 7 }, 3);

  assert.equal(result.sale.id, 42);
  assert.equal(result.sale.referenceNumber, "OFFLINE-SALE-000001");
  assert.match(result.message, /already synchronized/);
  assert.equal(repeatedRetry.sale.id, 42);
  assert.equal(connection.statements.length, 4);
  assert.ok(connection.statements.every((sql) => /^\s*SELECT/i.test(sql)));
});

test("reference match does not reconcile a committed sale with different payment details", async function () {
  const existing = Object.assign(existingWalletSale(), {
    client_transaction_id: "previous-client-transaction-0001",
    amount_received: 24
  });
  const connection = idempotencyConnection(existing);

  await assert.rejects(
    __test.findIdempotentSale(connection, salePayload(), { id: 7 }, 3),
    function (error) {
      return error.status === 409;
    }
  );
  assert.equal(connection.statements.length, 1);
});

test("matching client ID accepts the server-assigned number when the retry has an obsolete reference", async function () {
  const existing = Object.assign(existingWalletSale(), {
    reference_number: "A-DIFFERENT-REFERENCE"
  });
  const connection = idempotencyConnection(existing);

  const result = await __test.findIdempotentSale(connection, salePayload(), { id: 7 }, 3);

  assert.equal(result.sale.referenceNumber, "A-DIFFERENT-REFERENCE");
  assert.equal(result.sale.clientTransactionId, "offline-client-000000000001");
  assert.equal(connection.statements.length, 2);
});

test("offline client ID and temporary reference survive synchronization with the server receipt number", async function () {
  const harness = loadOfflineSales([]);
  const identity = harness.api.createSaleIdentity();
  const localSale = {
    id: identity.clientTransactionId,
    clientTransactionId: identity.clientTransactionId,
    temporaryOfflineReference: identity.temporaryOfflineReference,
    receiptNumber: identity.receiptNumber,
    branchKey: "7:3:register-identity-0001",
    registerId: identity.registerId,
    branchId: 3,
    cashierId: 7,
    syncStatus: "pending_sync",
    syncPayload: salePayload()
  };
  localSale.syncPayload.clientTransactionId = identity.clientTransactionId;
  harness.sales.set(localSale.id, structuredClone(localSale));
  harness.api.setSyncScope(7, 3, "register-identity-0001");
  harness.api.setSyncHandler(async function (payload) {
    assert.equal(payload.clientTransactionId, identity.clientTransactionId);
    assert.equal(payload.offlineOrigin, true);
    assert.equal(payload.temporaryOfflineReference, identity.temporaryOfflineReference);
    return {
      sale: {
        id: 314,
        referenceNumber: "POS-261026-000314",
        clientTransactionId: identity.clientTransactionId,
        storeId: 3,
        status: "Completed",
        transactionType: "sale"
      }
    };
  });

  const result = await harness.api.syncPending();
  const syncedSale = harness.sales.get(identity.clientTransactionId);

  assert.match(identity.temporaryOfflineReference, /^OFF-\d{6}-[A-Z0-9]{7}$/);
  assert.equal(result.synced, 1);
  assert.equal(syncedSale.syncStatus, "synced");
  assert.equal(syncedSale.receiptNumber, "POS-261026-000314");
  assert.equal(syncedSale.clientTransactionId, identity.clientTransactionId);
  assert.equal(syncedSale.temporaryOfflineReference, identity.temporaryOfflineReference);
  assert.equal(syncedSale.syncPayload.offlineOrigin, true);
  assert.equal(syncedSale.syncPayload.registerId, identity.registerId);
});

test("already-synced offline sales idempotently persist a missing server temporary reference", async function () {
  const clientTransactionId = "offline-client-000000000001";
  const temporaryOfflineReference = "OFF-261026-02F2A3U";
  const localSale = {
    id: clientTransactionId,
    clientTransactionId,
    temporaryOfflineReference,
    receiptNumber: "POS-261026-000019",
    serverTransactionId: 19,
    syncStatus: "synced",
    branchId: 3,
    branchKey: "7:3:register-identity-0001",
    syncPayload: Object.assign(salePayload(), {
      clientTransactionId,
      temporaryOfflineReference,
      offlineOrigin: true,
      storeId: 3
    })
  };
  const harness = loadOfflineSales([localSale]);
  harness.api.setSyncScope(7, 3, "register-identity-0001");
  let syncCalls = 0;
  harness.api.setSyncHandler(async function (payload) {
    syncCalls += 1;
    assert.equal(payload.clientTransactionId, clientTransactionId);
    assert.equal(payload.offlineOrigin, true);
    assert.equal(payload.temporaryOfflineReference, temporaryOfflineReference);
    return {
      sale: {
        id: 19,
        referenceNumber: "POS-261026-000019",
        clientTransactionId,
        temporaryOfflineReference,
        storeId: 3,
        status: "Completed",
        transactionType: "sale"
      }
    };
  });

  const result = await harness.api.syncPending();
  const repairedSale = harness.sales.get(clientTransactionId);

  assert.equal(syncCalls, 1);
  assert.equal(result.synced, 0);
  assert.equal(result.referenceFailures.length, 0);
  assert.equal(repairedSale.syncStatus, "synced");
  assert.equal(repairedSale.receiptNumber, "POS-261026-000019");
  assert.equal(repairedSale.temporaryOfflineReference, temporaryOfflineReference);
  assert.equal(repairedSale.temporaryReferenceSyncStatus, "synced");
});

test("dated offline references omit the sequence and match the client transaction ID", function () {
  const harness = loadOfflineSales([]);
  const first = harness.api.createSaleIdentity();
  const second = harness.api.createSaleIdentity();
  const firstReference = first.temporaryOfflineReference;
  const secondReference = second.temporaryOfflineReference;
  const otherRegister = loadOfflineSales([], false, "another-register-id-0000001").api.createSaleIdentity();

  assert.match(firstReference, /^OFF-\d{6}-[A-Z0-9]{7}$/);
  assert.match(secondReference, /^OFF-\d{6}-[A-Z0-9]{7}$/);
  assert.match(otherRegister.temporaryOfflineReference, /^OFF-\d{6}-[A-Z0-9]{7}$/);
  assert.notEqual(firstReference, secondReference);
  assert.notEqual(firstReference, otherRegister.temporaryOfflineReference);
  assert.equal(
    __test.resolveTemporaryOfflineReference({
      offlineOrigin: true,
      temporaryOfflineReference: firstReference,
      registerId: first.registerId
    }, first.clientTransactionId),
    firstReference
  );
  assert.equal(
    __test.resolveTemporaryOfflineReference({
      offlineOrigin: true,
      temporaryOfflineReference: firstReference,
      registerId: first.registerId
    }, first.clientTransactionId).length,
    18
  );
  assert.equal(
    __test.resolveTemporaryOfflineReference({
      offlineOrigin: true,
      temporaryOfflineReference: "OFFLINE-" + first.clientTransactionId
    }, first.clientTransactionId),
    "OFFLINE-" + first.clientTransactionId
  );
});

test("idempotent offline retry records origin once using the canonical client transaction ID", async function () {
  const payload = Object.assign(salePayload(), {
    offlineOrigin: true,
    temporaryOfflineReference: "OFFLINE-offline-client-000000000001"
  });
  const existing = existingWalletSale();
  const connection = idempotencyConnection(existing);

  const firstResult = await __test.findIdempotentSale(connection, payload, { id: 7 }, 3);
  const secondResult = await __test.findIdempotentSale(connection, payload, { id: 7 }, 3);

  assert.equal(existing.temporary_offline_reference, "OFFLINE-offline-client-000000000001");
  assert.equal(firstResult.sale.clientTransactionId, "offline-client-000000000001");
  assert.equal(firstResult.sale.temporaryOfflineReference, "OFFLINE-offline-client-000000000001");
  assert.equal(firstResult.sale.syncStatus, "synced");
  assert.equal(secondResult.sale.referenceNumber, existing.reference_number);
  assert.equal(connection.statements.filter((sql) => sql.includes("UPDATE cashier_transactions SET temporary_offline_reference")).length, 1);
});

test("offline retry cannot reconcile a different client ID by receipt reference alone", async function () {
  const existing = Object.assign(existingWalletSale(), {
    client_transaction_id: "another-client-transaction-0001"
  });
  const payload = Object.assign(salePayload(), {
    offlineOrigin: true,
    temporaryOfflineReference: "OFFLINE-offline-client-000000000001"
  });

  await assert.rejects(
    __test.findIdempotentSale(idempotencyConnection(existing), payload, { id: 7 }, 3),
    function (error) {
      return error.status === 409;
    }
  );
});

test("idempotency rejects a retry that changes the confirmed payment amount", async function () {
  const payload = salePayload();
  payload.amountReceived = 24;
  payload.amountPaid = 24;
  const connection = idempotencyConnection();

  await assert.rejects(
    __test.findIdempotentSale(connection, payload, { id: 7 }, 3),
    function (error) {
      return error.status === 409;
    }
  );
  assert.equal(connection.statements.length, 1);
});

test("reference-only duplicate-key races re-enter safe idempotent reconciliation", function () {
  const duplicateError = { code: "ER_DUP_ENTRY" };
  assert.equal(__test.isSaleIdentityDuplicate({
    transactionReference: "OFFLINE-SALE-000001"
  }, duplicateError), true);
  assert.equal(__test.isSaleIdentityDuplicate({
    receiptNumber: "OFFLINE-SALE-000001"
  }, duplicateError), true);
  assert.equal(__test.isSaleIdentityDuplicate({}, duplicateError), false);
  assert.equal(__test.isSaleIdentityDuplicate({
    clientTransactionId: "offline-client-000000000001"
  }, { code: "ER_LOCK_DEADLOCK" }), false);
});

test("two offline sessions create unique durable sale identities and reconcile independently after reload", async function () {
  const branchKey = "7:3:register-identity-0001";
  const firstHarness = loadOfflineSales([]);
  const firstIdentity = firstHarness.api.createSaleIdentity();
  const firstPayload = Object.assign(salePayload(), {
    clientTransactionId: firstIdentity.clientTransactionId
  });
  delete firstPayload.transactionReference;
  delete firstPayload.receiptNumber;
  const firstSale = {
    id: firstIdentity.clientTransactionId,
    receiptNumber: firstIdentity.receiptNumber,
    branchKey,
    syncStatus: "pending_sync",
    syncPayload: firstPayload
  };
  const storedAfterFirstOfflineSession = [firstSale];

  const firstReconnect = loadOfflineSales(storedAfterFirstOfflineSession);
  firstReconnect.api.setSyncScope(7, 3, "register-identity-0001");
  firstReconnect.api.setSyncHandler(async (payload) => ({
    sale: {
      id: 101,
      referenceNumber: "POS-261026-000001",
      clientTransactionId: payload.clientTransactionId,
      storeId: 3,
      status: "Completed",
      transactionType: "sale"
    }
  }));
  const firstResult = await firstReconnect.api.syncPending();
  const storedAcrossReload = Array.from(firstReconnect.sales.values());

  const secondSession = loadOfflineSales(storedAcrossReload);
  const secondIdentity = secondSession.api.createSaleIdentity();
  const secondPayload = Object.assign(salePayload(), {
    clientTransactionId: secondIdentity.clientTransactionId
  });
  delete secondPayload.transactionReference;
  delete secondPayload.receiptNumber;
  const secondSale = {
    id: secondIdentity.clientTransactionId,
    receiptNumber: secondIdentity.receiptNumber,
    branchKey,
    syncStatus: "pending_sync",
    syncPayload: secondPayload
  };
  secondSession.sales.set(secondSale.id, secondSale);
  secondSession.api.setSyncScope(7, 3, "register-identity-0001");
  let stockDeductions = 1;
  const serverSales = new Map([[firstPayload.clientTransactionId, {
    id: 101,
    referenceNumber: "POS-261026-000001"
  }]]);
  secondSession.api.setSyncHandler(async (payload) => {
    const existingByClientId = serverSales.get(payload.clientTransactionId);
    if (existingByClientId) {
      return {
        sale: Object.assign({}, existingByClientId, {
          clientTransactionId: payload.clientTransactionId,
          storeId: 3,
          status: "Completed",
          transactionType: "sale"
        })
      };
    }
    assert.equal(serverSales.has(firstPayload.clientTransactionId), true);
    assert.notEqual(payload.clientTransactionId, firstPayload.clientTransactionId);
    assert.equal(payload.transactionReference, undefined);
    const created = { id: 102, referenceNumber: "POS-261026-000002" };
    serverSales.set(payload.clientTransactionId, created);
    stockDeductions += 1;
    return {
      sale: Object.assign({}, created, {
        clientTransactionId: payload.clientTransactionId,
        storeId: 3,
        status: "Completed",
        transactionType: "sale"
      })
    };
  });

  const secondResult = await secondSession.api.syncPending();
  const reloadedAgain = loadOfflineSales(Array.from(secondSession.sales.values()));
  const finalRecords = Array.from(reloadedAgain.sales.values());
  reloadedAgain.api.setSyncScope(7, 3, "register-identity-0001");
  const retry = await reloadedAgain.api.syncPending();

  assert.equal(firstResult.synced, 1);
  assert.equal(secondResult.synced, 1);
  assert.equal(secondResult.pending, 0);
  assert.notEqual(firstIdentity.clientTransactionId, secondIdentity.clientTransactionId);
  assert.equal(firstIdentity.receiptNumber, "Pending sync");
  assert.equal(secondIdentity.receiptNumber, "Pending sync");
  assert.equal(finalRecords.length, 2);
  assert.equal(finalRecords.find((sale) => sale.id === firstIdentity.clientTransactionId).serverTransactionId, 101);
  assert.equal(finalRecords.find((sale) => sale.id === secondIdentity.clientTransactionId).serverTransactionId, 102);
  assert.ok(finalRecords.every((sale) => sale.syncStatus === "synced"));
  assert.ok(finalRecords.every((sale) => sale.syncPayload.clientTransactionId === sale.id));
  assert.deepEqual(finalRecords.map((sale) => sale.receiptNumber).sort(), [
    "POS-261026-000001",
    "POS-261026-000002"
  ]);
  assert.ok(finalRecords.every((sale) => !sale.syncPayload.transactionReference));
  assert.equal(stockDeductions, 2);
  assert.equal(retry.synced, 0);
  assert.equal(retry.pending, 0);
  assert.equal(await reloadedAgain.api.pendingCount(7, 3, "register-identity-0001"), 0);
  assert.equal(stockDeductions, 2);
});

test("synced offline receipts remain available after reload in each branch scope", async function () {
  const registerId = "register-identity-0001";
  const initialSales = [3, 8].map((branchId, index) => {
    const identity = {
      clientTransactionId: "offline-client-00000000000" + (index + 1),
      receiptNumber: "INV-OFFLINE-00000000000" + (index + 1)
    };
    return {
      id: identity.clientTransactionId,
      receiptNumber: identity.receiptNumber,
      branchKey: "7:" + branchId + ":" + registerId,
      branchId,
      cashierId: 7,
      registerId,
      cashierName: "Cashier " + branchId,
      branchName: "Branch " + branchId,
      completedAt: "2026-10-25T21:00:0" + index + ".000Z",
      totalAmount: 25 + index,
      amountReceived: 30 + index,
      paymentMethod: "cash",
      discountAmount: 0,
      items: [{ product: { id: 15, name: "Test item", price: 25 + index }, quantity: 1 }],
      syncStatus: "pending_sync",
      syncPayload: {
        clientTransactionId: identity.clientTransactionId,
        transactionReference: identity.receiptNumber,
        storeId: branchId
      }
    };
  });
  const { api, sales } = loadOfflineSales(initialSales);
  api.setSyncHandler(async (payload) => ({
    sale: {
      id: Number(payload.storeId) + 100,
      referenceNumber: payload.transactionReference,
      clientTransactionId: payload.clientTransactionId,
      storeId: payload.storeId,
      status: "Completed",
      transactionType: "sale"
    }
  }));

  for (const branchId of [3, 8]) {
    api.setSyncScope(7, branchId, registerId);
    const result = await api.syncPending();
    assert.equal(result.synced, 1);
    assert.equal(result.pending, 0);
  }

  const reloaded = loadOfflineSales(Array.from(sales.values()));
  const receiptContext = {
    window: {
      localStorage: { getItem() { return ""; } },
      location: { search: "" }
    }
  };
  vm.runInNewContext(read("assets/js/receipt-renderer.js"), receiptContext);
  const receiptRenderer = receiptContext.window.SakamotoReceiptRenderer;
  for (const branchId of [3, 8]) {
    const records = await reloaded.api.listSales(7, branchId, registerId);
    assert.equal(records.length, 1);
    assert.equal(records[0].syncStatus, "synced");
    assert.equal(records[0].serverTransactionId, branchId + 100);
    assert.equal(records[0].branchName, "Branch " + branchId);
    assert.equal(records[0].cashierName, "Cashier " + branchId);
    assert.match(records[0].completedAt, /^2026-10-25T21:00:/);
    assert.equal(records[0].items[0].product.name, "Test item");
    assert.equal(records[0].receiptNumber, records[0].syncPayload.transactionReference);
    assert.equal(await reloaded.api.pendingCount(7, branchId, registerId), 0);
    const receiptHtml = receiptRenderer.generateReceiptHTML(records[0], {
      receiptConfiguration: {
        receiptProfiles: {
          [branchId]: { storeName: "Branch " + branchId }
        }
      }
    });
    assert.ok(receiptHtml.includes(records[0].receiptNumber));
    assert.match(receiptHtml, new RegExp("Branch " + branchId));
    assert.match(receiptHtml, new RegExp("Cashier " + branchId));
    assert.match(receiptHtml, /Test item/);
    assert.match(receiptHtml, /2[56]\.00/);
  }
});

test("offline sales sync automatically per active branch, preserve failed sales, and retry without reposting successes", async function () {
  const branchKey = "7:3:register-identity-0001";
  const initialSales = ["OFF-1", "OFF-2", "OFF-3"].map((reference, index) => ({
    id: "client-" + reference,
    receiptNumber: reference,
    branchKey,
    branchId: 3,
    syncStatus: "pending_sync",
    savedLocallyAt: new Date(index * 1000).toISOString(),
    syncPayload: {
      clientTransactionId: "client-" + reference,
      transactionReference: reference,
      storeId: 3
    }
  }));
  const { api, sales, eventHandlers } = loadOfflineSales(initialSales);
  const posted = [];
  const progressCounts = [];
  let failFirstSale = true;
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncProgressHandler((progress) => {
    progressCounts.push(progress.pending);
  });
  api.setSyncHandler(async (payload) => {
    posted.push(payload.clientTransactionId);
    if (payload.clientTransactionId === "client-OFF-1" && failFirstSale) {
      const error = new Error("Temporary database unavailable.");
      error.status = 503;
      throw error;
    }
    return {
      sale: {
        id: Number(payload.clientTransactionId.endsWith("1") ? 101 : payload.clientTransactionId.endsWith("2") ? 102 : 103),
        referenceNumber: payload.transactionReference,
        storeId: payload.storeId,
        status: "Completed",
        transactionType: "sale"
      }
    };
  });

  const firstAttempt = await api.syncPending();
  assert.equal(firstAttempt.synced, 2);
  assert.equal(firstAttempt.pending, 1);
  assert.equal(JSON.stringify(firstAttempt.failures), JSON.stringify([{
    reference: "OFF-1",
    message: "Temporary database unavailable."
  }]));
  assert.equal((await api.pendingCount(7, 3, "register-identity-0001")), 1);
  assert.deepEqual(progressCounts, [3, 2, 1]);
  assert.equal(sales.get("client-OFF-1").lastSyncError, "Temporary database unavailable.");
  assert.equal(sales.get("client-OFF-2").syncStatus, "synced");
  assert.equal(sales.get("client-OFF-3").syncStatus, "synced");
  assert.equal(sales.get("client-OFF-2").serverTransactionId, 102);
  assert.equal(sales.get("client-OFF-3").serverTransactionId, 103);

  const reopened = loadOfflineSales(Array.from(sales.values()));
  assert.equal(await reopened.api.pendingCount(7, 3, "register-identity-0001"), 1);
  assert.equal(reopened.sales.get("client-OFF-1").lastSyncError, "Temporary database unavailable.");

  failFirstSale = false;
  eventHandlers.online();
  const retry = await api.syncPending();
  assert.equal(retry.synced, 1);
  assert.equal(retry.pending, 0);
  assert.equal(sales.get("client-OFF-1").syncStatus, "synced");
  assert.equal(sales.get("client-OFF-1").lastSyncError, "");
  assert.equal(sales.get("client-OFF-1").serverTransactionId, 101);
  assert.equal(await api.pendingCount(7, 3, "register-identity-0001"), 0);
  assert.deepEqual(progressCounts, [3, 2, 1, 0]);

  const callsBeforeNoop = posted.length;
  const noOpRetry = await api.syncPending();
  assert.equal(noOpRetry.synced, 0);
  assert.equal(noOpRetry.pending, 0);
  assert.equal(posted.length, callsBeforeNoop);
});

test("reconnect changes five pending sales to four only after one local record is marked synced", async function () {
  const branchKey = "7:3:register-identity-0001";
  const references = ["INV-322352", "OFFLINE-2", "OFFLINE-3", "OFFLINE-4", "OFFLINE-5"];
  const initialSales = references.map((reference, index) => ({
    id: "client-" + reference,
    receiptNumber: reference,
    branchKey,
    branchId: 3,
    syncStatus: "pending_sync",
    syncPayload: Object.assign(salePayload(), {
      clientTransactionId: "client-" + reference,
      transactionReference: reference,
      storeId: 3
    }),
    savedLocallyAt: new Date(index * 1000).toISOString()
  }));
  const { api, sales, eventHandlers, navigator } = loadOfflineSales(initialSales, false);
  const progress = [];
  api.setSyncScope(7, 3, "register-identity-0001");
  api.setSyncProgressHandler(async (update) => {
    const unresolved = Array.from(sales.values()).filter((sale) =>
      sale.branchKey === branchKey && sale.syncStatus === "pending_sync"
    );
    progress.push({
      reported: update.pending,
      actual: unresolved.length,
      synced: Array.from(sales.values()).filter((sale) => sale.syncStatus === "synced").length
    });
  });
  api.setSyncHandler(async (payload) => {
    if (payload.transactionReference === "INV-322352") {
      const error = new Error("Transaction reference has already been completed.");
      error.status = 409;
      throw error;
    }
    if (payload.transactionReference !== "OFFLINE-2") {
      const error = new Error("Temporary synchronization failure.");
      error.status = 503;
      throw error;
    }
    return {
      sale: {
        id: 100 + Number(payload.transactionReference.slice(-1)),
        referenceNumber: payload.transactionReference,
        storeId: 3,
        status: "Completed",
        transactionType: "sale"
      }
    };
  });

  assert.equal((await api.syncPending()).pending, 5);
  navigator.onLine = true;
  const result = await eventHandlers.online();

  assert.equal(result.synced, 1);
  assert.equal(result.pending, 4);
  assert.equal(await api.pendingCount(7, 3, "register-identity-0001"), 4);
  assert.equal(sales.get("client-INV-322352").syncStatus, "pending_sync");
  assert.match(sales.get("client-INV-322352").lastSyncError, /verify the transaction details with a supervisor/i);
  assert.equal(sales.get("client-OFFLINE-2").syncStatus, "synced");
  assert.ok(sales.get("client-OFFLINE-2").serverTransactionId > 0);
  for (const reference of references.slice(2)) {
    assert.equal(sales.get("client-" + reference).syncStatus, "pending_sync");
    assert.equal(sales.get("client-" + reference).lastSyncError, "Temporary synchronization failure.");
  }
  assert.deepEqual(progress, [
    { reported: 5, actual: 5, synced: 0 },
    { reported: 4, actual: 4, synced: 1 },
    { reported: 4, actual: 4, synced: 1 },
    { reported: 4, actual: 4, synced: 1 },
    { reported: 4, actual: 4, synced: 1 }
  ]);
});

test("offline loyalty queues earning for server sync and never queues reward redemption", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const offlineSales = read("assets/js/offline-sales.js");
  const backend = read("backend/services/productService.js");
  const customerDashboard = read("views/customer/dashboard.html");

  assert.match(dashboard, /customerCode: sale\.customer && \(sale\.customer\.customerId \|\| sale\.customer\.customer_id\)/);
  assert.match(dashboard, /if \(!navigator\.onLine \|\| usingOfflineCatalog\) \{\s*showSearchWarning\("Redeeming points for a reward item requires an online connection\."\)/);
  assert.match(dashboard, /items\.some\(isRewardRedemptionItem\)/);
  assert.match(offlineSales, /product\.rewardClaimId \|\| product\.reward_claim_id/);
  assert.match(offlineSales, /Offline checkout does not support reward redemptions/);
  assert.match(backend, /const loyaltyPointsEarned = saleCustomer \? await calculateLoyaltyPointsForPurchase\(totalAmount\) : 0/);
  assert.match(backend, /addCustomerPointsInTransaction\(connection, saleCustomer\.loyaltyId/);
  assert.match(customerDashboard, /requestJson\("\/api\/customer\/dashboard"\)/);
  assert.match(customerDashboard, /window\.setInterval\(function \(\) \{\s*if \(!document\.hidden\) loadDashboard\(\);\s*\}, 15000\)/);
});
