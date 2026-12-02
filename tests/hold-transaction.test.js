const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { __test } = require("../backend/services/holdTransactionService");

test("rebuilds a complete held cart from database item rows", function () {
  const draft = __test.fallbackDraft({}, {
    id: 41,
    reference_number: "HOLD-41",
    discount_amount: 10,
    discount_id: 3,
    discount_name: "Senior",
    discount_type: "percentage",
    discount_value: 10,
    payment_method: "Cash",
    amount_received: 500,
    total_amount: 215,
    customer_account_id: null,
    resolved_customer_account_id: null
  }, [
    {
      product_id: 7,
      item_name: "Coffee",
      category: "Beverages",
      quantity: 2,
      unit_price: 75
    },
    {
      product_id: 9,
      item_name: "Bread",
      category: "Bakery",
      quantity: 1,
      unit_price: 75
    }
  ]);

  assert.equal(draft.cart.length, 2);
  assert.deepEqual(draft.cart[0], {
    product: {
      id: 7,
      name: "Coffee",
      category: "Beverages",
      price: 75,
      unitPrice: 75
    },
    quantity: 2
  });
  assert.equal(draft.subtotalAmount, 225);
  assert.equal(draft.discount, 10);
  assert.equal(draft.totalAmount, 215);
  assert.equal(draft.heldTransactionId, 41);
});

test("rejects held variants when item-level availability is disabled", function () {
  const cart = __test.normalizeHoldDraft({
    cart: [{
      product: {
        id: 114,
        name: "final test - test 3",
        variantId: 5,
        variantName: "test 3",
        price: 20
      },
      quantity: 1
    }]
  }).cart;
  assert.throws(function () {
    __test.normalizeHoldItems(
      cart,
      new Map([[114, { id: 114, name: "final test", has_variants: 1, is_available: 0, price: 20 }]]),
      new Map([["114:5", { id: 5, product_id: 114, variant_name: "test 3", is_available: 1 }]]),
      "Ranniya"
    );
  }, /final test - test 3 is not available for sale at Ranniya/);
});

test("held variants follow item availability instead of stale branch flags", function () {
  const cart = __test.normalizeHoldDraft({
    cart: [{
      product: {
        id: 114,
        name: "final test - test 3",
        variantId: 5,
        variantName: "test 3",
        price: 20
      },
      quantity: 1
    }]
  }).cart;

  const items = __test.normalizeHoldItems(
    cart,
    new Map([[114, { id: 114, name: "final test", has_variants: 1, is_available: 1, price: 20 }]]),
    new Map([["114:5", { id: 5, product_id: 114, variant_name: "test 3", is_available: 0 }]]),
    "Ranniya"
  );
  assert.equal(items[0].product.variantId, 5);
});

test("non-variant products retain parent-level availability validation", function () {
  const cart = __test.normalizeHoldDraft({
    cart: [{ product: { id: 7, name: "Coffee" }, quantity: 1 }]
  }).cart;

  assert.throws(function () {
    __test.normalizeHoldItems(
      cart,
      new Map([[7, { id: 7, name: "Coffee", has_variants: 0, is_available: 0 }]]),
      new Map(),
      "Ranniya"
    );
  }, /Coffee is not available for sale\./);
});

test("resume navigation uses the database claim instead of a localStorage cart handoff", function () {
  const heldOrders = fs.readFileSync(path.join(__dirname, "../views/cashier/held-orders.html"), "utf8");
  const dashboard = fs.readFileSync(path.join(__dirname, "../views/cashier/dashboard.html"), "utf8");

  assert.match(heldOrders, /SakamotoApi\.resumeHoldTransaction\(identifier\)/);
  assert.match(heldOrders, /dashboard\.html\?resumeHold=/);
  assert.doesNotMatch(heldOrders, /localStorage\.setItem\(currentDraftStorageKey\(\), JSON\.stringify\(draft\)\)/);
  assert.match(dashboard, /SakamotoApi\.getActiveHoldTransaction\(\)/);
  assert.match(dashboard, /SakamotoApi\.getHoldTransaction\(requestedHoldId\)/);
});

test("guarded resume returns the active transaction to Hold before claiming another", function () {
  const heldOrders = fs.readFileSync(path.join(__dirname, "../views/cashier/held-orders.html"), "utf8");

  assert.match(heldOrders, />Resume Held Transaction</);
  assert.match(heldOrders, />You already have an active transaction\.</);
  assert.match(heldOrders, />What would you like to do\?</);
  assert.match(heldOrders, />Return Current Transaction to Hold</);
  assert.match(heldOrders, />Cancel</);
  assert.match(heldOrders, /"sakamotoCashierDraft:" \+ identifier \+ ":" \+ branchId/);
  assert.match(heldOrders, /heldTransactionId: existingHoldId/);

  const savePosition = heldOrders.indexOf("SakamotoApi.saveHoldTransaction");
  const claimPosition = heldOrders.indexOf("await claimHeldTransaction(targetIdentifier)");
  assert.ok(savePosition >= 0);
  assert.ok(claimPosition > savePosition);
});

test("dashboard keeps the newest active draft on refresh and restores hold notes", function () {
  const dashboard = fs.readFileSync(path.join(__dirname, "../views/cashier/dashboard.html"), "utf8");

  assert.match(dashboard, /const localDraft = requestedHoldId \? null : readDraftTransaction\(\)/);
  assert.match(dashboard, /const draft = localDraft \|\| databaseDraft/);
  assert.match(dashboard, /paymentNotes: gcashNotesInput\.value/);
  assert.match(dashboard, /gcashNotesInput\.value = String\(draft\.paymentNotes \|\| ""\)/);
});

test("cashier hold and resume workflows support local offline storage", function () {
  const dashboard = fs.readFileSync(path.join(__dirname, "../views/cashier/dashboard.html"), "utf8");
  const heldOrders = fs.readFileSync(path.join(__dirname, "../views/cashier/held-orders.html"), "utf8");
  const offlineSales = fs.readFileSync(path.join(__dirname, "../assets/js/offline-sales.js"), "utf8");

  assert.match(dashboard, /if \(!navigator\.onLine\) \{\s*const hold = await window\.SakamotoOfflineSales\.saveHold/);
  assert.match(dashboard, /SakamotoOfflineSales\.deleteHold\(\s*voidedHoldTransactionId/);
  assert.match(dashboard, /navigator\.onLine \|\| \w+/, "Offline hold checks remain in the dashboard");
  assert.match(heldOrders, /offline-sales\.js\?v=variant-master-availability-1/);
  assert.match(heldOrders, /SakamotoOfflineSales\.listHolds\(user\.id, branchId\)/);
  assert.match(heldOrders, /SakamotoOfflineSales\.getHold\(identifier, user\.id, branchId\)/);
  assert.match(offlineSales, /const HOLD_STORE = "offlineHolds"/);
  assert.match(offlineSales, /saveHold: saveHold/);
  assert.match(offlineSales, /syncPendingHolds: syncPendingHolds/);
});
