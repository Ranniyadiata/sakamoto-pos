const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const dashboard = fs.readFileSync(
  path.join(__dirname, "..", "views", "cashier", "dashboard.html"),
  "utf8"
);
const cashierStyles = fs.readFileSync(
  path.join(__dirname, "..", "views", "cashier", "assets", "cashier.css"),
  "utf8"
);
const paymentRendererSource = dashboard.match(
  /    function renderSalePaymentFields\(modal, prefix, sale\) \{[\s\S]*?\n    \}/
);
assert.ok(paymentRendererSource, "payment modal renderer should exist");

const renderSalePaymentFields = Function(
  "formatMoney",
  paymentRendererSource[0] + "\nreturn renderSalePaymentFields;"
)(function (amount) {
  return "PHP " + Number(amount || 0).toFixed(2);
});

function createModal(prefix) {
  const elements = new Map();
  return {
    elements: elements,
    querySelector: function (selector) {
      const expectedStart = "[data-" + prefix + "-";
      assert.ok(selector.startsWith(expectedStart) && selector.endsWith("]"), "unexpected selector: " + selector);
      const key = selector.slice(expectedStart.length, -1);
      if (!elements.has(key)) {
        elements.set(key, {
          hidden: false,
          textContent: "",
          classes: {},
          classList: {
            toggle: function (name, enabled) {
              this.owner.classes[name] = enabled;
            },
            owner: null
          }
        });
        elements.get(key).classList.owner = elements.get(key);
      }
      return elements.get(key);
    }
  };
}

for (const prefix of ["confirm", "success"]) {
  test(prefix + " modal shows cash tender and hides wallet rows", function () {
    const modal = createModal(prefix);
    renderSalePaymentFields(modal, prefix, {
      paymentMethod: "cash",
      walletProvider: "GCash",
      referenceNumber: "WALLET-123",
      paymentStatus: "received",
      amountReceived: 50,
      changeAmount: 10
    });

    assert.equal(modal.elements.get("payment").textContent, "Cash");
    assert.equal(modal.elements.get("received-row").hidden, false);
    assert.equal(modal.elements.get("change-row").hidden, false);
    assert.equal(modal.elements.get("received").textContent, "PHP 50.00");
    assert.equal(modal.elements.get("change").textContent, "PHP 10.00");
    assert.equal(modal.elements.get("wallet-provider-row").hidden, true);
    assert.equal(modal.elements.get("wallet-reference-row").hidden, true);
    assert.equal(modal.elements.get("wallet-status-row").hidden, true);
  });

  test(prefix + " modal shows wallet details and hides cash rows", function () {
    const modal = createModal(prefix);
    renderSalePaymentFields(modal, prefix, {
      paymentMethod: "ewallet",
      walletProvider: "GCash",
      referenceNumber: "WALLET-123",
      paymentStatus: "received",
      amountReceived: 40,
      changeAmount: 0
    });

    assert.equal(modal.elements.get("payment").textContent, "E-wallet");
    assert.equal(modal.elements.get("wallet-provider-row").hidden, false);
    assert.equal(modal.elements.get("wallet-provider").textContent, "GCash");
    assert.equal(modal.elements.get("wallet-reference-row").hidden, false);
    assert.equal(modal.elements.get("wallet-reference").textContent, "WALLET-123");
    assert.equal(modal.elements.get("wallet-status-row").hidden, false);
    assert.equal(modal.elements.get("wallet-status").textContent, "Cashier confirmed receipt");
    assert.equal(modal.elements.get("received-row").hidden, true);
    assert.equal(modal.elements.get("change-row").hidden, true);
  });

  test(prefix + " modal omits empty wallet reference and unrecorded status", function () {
    const modal = createModal(prefix);
    renderSalePaymentFields(modal, prefix, {
      paymentMethod: "ewallet",
      walletProvider: "Maya",
      referenceNumber: "",
      paymentStatus: "",
      amountReceived: 25,
      changeAmount: 0
    });

    assert.equal(modal.elements.get("wallet-provider-row").hidden, false);
    assert.equal(modal.elements.get("wallet-reference-row").hidden, true);
    assert.equal(modal.elements.get("wallet-status-row").hidden, true);
    assert.equal(modal.elements.get("received-row").hidden, true);
    assert.equal(modal.elements.get("change-row").hidden, true);
  });
}

test("both checkout modals use the shared payment renderer", function () {
  assert.match(dashboard, /renderSalePaymentFields\(saleConfirmationModal, "confirm", sale\)/);
  assert.match(dashboard, /renderSalePaymentFields\(saleSuccessModal, "success", sale\)/);
});

test("hidden checkout detail rows are removed from the layout", function () {
  assert.match(cashierStyles, /\.checkout-detail-list \[hidden\]\s*\{\s*display:\s*none\s*!important;/);
});
