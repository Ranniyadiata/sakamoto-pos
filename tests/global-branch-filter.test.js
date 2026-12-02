const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "role-workspace.js"),
  "utf8"
);
const start = source.indexOf("    function populateAccessibleBranchSelect(select, stores) {");
const end = source.indexOf("\n    function retryPageBranchFilters()", start);
const functionSource = source.slice(start, end);
const salesByItemSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "sales-by-item-report.js"),
  "utf8"
);
const salesSummarySource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "sales-summary-report.js"),
  "utf8"
);
const salesSummaryPageSource = fs.readFileSync(
  path.join(__dirname, "..", "views", "owner", "reports", "sales-summary.html"),
  "utf8"
);
const visibilityStart = salesByItemSource.indexOf("  function applyBranchAccessVisibility(page, stores) {");
const visibilityEnd = salesByItemSource.indexOf("\n  function ", visibilityStart + 1);
const visibilitySource = salesByItemSource.slice(visibilityStart, visibilityEnd);
const cashierListSource = fs.readFileSync(
  path.join(__dirname, "..", "views", "manager", "cashier list", "cashier.html"),
  "utf8"
);
const discountSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "discount-page.js"),
  "utf8"
);
const pointAdjustmentSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "point-adjustment-page.js"),
  "utf8"
);
const manualPurchasesSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "manual-purchases-page.js"),
  "utf8"
);
const receivingReportsSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "receiving-reports.js"),
  "utf8"
);
const transferOrdersSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "transfer-orders-list-page.js"),
  "utf8"
);

function createSelect() {
  const allOption = { value: "All Branches", textContent: "All Branches" };
  return {
    value: "All Branches",
    options: [allOption],
    hasAttribute: function (name) { return name === "data-real-store-filter"; },
    replaceChildren: function () { this.options = []; },
    add: function (option) { this.options.push(option); }
  };
}

test("global branch filter populates accessible branch options", () => {
  assert.ok(start >= 0);
  assert.ok(end > start);
  const populate = new vm.Script(
    "(function () { " + functionSource + "; return populateAccessibleBranchSelect; })()"
  ).runInNewContext({
    isAllStoresText: function (value) { return String(value).toLowerCase() === "all branches"; },
    canShowAllStoresOption: function (stores) { return stores.length > 1; },
    Option: function (text, value) {
      return { textContent: text, value: value, dataset: {}, disabled: false };
    }
  });
  const select = createSelect();

  populate(select, [
    { id: 4, name: "Main Branch" },
    { id: 7, name: "Second Branch" }
  ]);

  assert.deepEqual(select.options.map(function (option) { return option.value; }), [
    "All Branches", "4", "7"
  ]);
  assert.equal(select.options[1].textContent, "Main Branch");
  assert.equal(select.value, "All Branches");
});

test("sales-by-item branch visibility uses the supplied store list", () => {
  assert.ok(visibilityStart >= 0);
  assert.ok(visibilityEnd > visibilityStart);
  const applyVisibility = new vm.Script(
    "(function () { " + visibilitySource + "; return applyBranchAccessVisibility; })()"
  ).runInNewContext({ window: {} });

  assert.doesNotThrow(function () {
    applyVisibility({ querySelector: function () { return null; } }, [
      { id: 4, name: "Main Branch" },
      { id: 7, name: "Second Branch" }
    ]);
  });
});

test("report branch filters consume the stores field returned by report APIs", () => {
  assert.match(
    salesSummarySource,
    /populateSelect\(page\.querySelector\("\[data-store-filter\]"\), filters\.stores, "All Branches"\)/
  );
  assert.match(salesSummaryPageSource, /populateSelect\(storeFilter, filters && filters\.stores, "All Branches"\)/);
  assert.match(
    salesByItemSource,
    /populateOptions\(page\.querySelector\("\[data-store-filter\]"\), result\.filters && result\.filters\.stores, "All Branches"\)/
  );
});

test("manager cashier branch labels handle store arrays returned by the API", () => {
  const start = cashierListSource.indexOf("      function cashierStores(cashier) {");
  const end = cashierListSource.indexOf("\n      function cashierBranchIds", start);
  assert.ok(start >= 0);
  assert.ok(end > start);
  const cashierStores = new vm.Script(
    "(function () { " + cashierListSource.slice(start, end) + "; return cashierStores; })()"
  ).runInNewContext({
    systemStores: [],
    storeById: function () { return null; }
  });

  assert.deepEqual(Array.from(cashierStores({ stores: ["Main Branch"] })), ["Main Branch"]);
});

test("discount branch choices render from the branch list without a missing variable", () => {
  const start = discountSource.indexOf("    function renderBranchOptions() {");
  const end = discountSource.indexOf("\n    function openModal", start);
  assert.ok(start >= 0);
  assert.ok(end > start);
  const storeList = {
    innerHTML: "",
    querySelector: function () { return { addEventListener: function () {} }; },
    querySelectorAll: function () { return []; }
  };
  const renderBranchOptions = new vm.Script(
    "(function () { " + discountSource.slice(start, end) + "; return renderBranchOptions; })()"
  ).runInNewContext({
    storeList,
    storeAllOptionMarkup: function () { return ""; },
    branches: [{ id: 4, name: "Main Branch" }],
    escapeHtml: function (value) { return String(value); },
    syncBranchSelectionState: function () {}
  });

  assert.doesNotThrow(renderBranchOptions);
  assert.match(storeList.innerHTML, /Main Branch/);
});

test("point adjustment loads branch options from the stores API response", async () => {
  const start = pointAdjustmentSource.indexOf("    async function loadStores() {");
  const end = pointAdjustmentSource.indexOf("\n    async function searchCustomers()", start);
  assert.ok(start >= 0);
  assert.ok(end > start);
  const form = { elements: { storeId: { innerHTML: "", value: "" } } };
  const loadStores = new vm.Script(
    "(function () { " + pointAdjustmentSource.slice(start, end) + "; return loadStores; })()"
  ).runInNewContext({
    stores: [],
    form,
    window: { SakamotoApi: { getStores: async function () {
      return { stores: [{ id: 4, name: "Main Branch" }] };
    } } },
    uniqueStores: function (stores) { return stores; },
    escapeHtml: function (value) { return String(value); }
  });

  await loadStores();
  assert.match(form.elements.storeId.innerHTML, /Main Branch/);
  assert.equal(form.elements.storeId.value, "4");
});

test("manual purchase selectors and linked branch lookup use the loaded stores", () => {
  assert.match(manualPurchasesSource, /stores = Array\.isArray\(results\[1\]\.stores\) \? results\[1\]\.stores : \[\]/);
  assert.match(manualPurchasesSource, /storeSelect\.innerHTML = '[^']*' \+ stores\.map/);
  assert.match(manualPurchasesSource, /storeFilter\.innerHTML = '[^']*' \+ stores\.map/);
  assert.match(manualPurchasesSource, /const linkedBranch = stores\.find/);
  assert.doesNotMatch(manualPurchasesSource, /\bbranches\.(?:map|find)\(/);
});

test("receiving reports populate branch options from accessible stores", async () => {
  const start = receivingReportsSource.indexOf("  async function refreshBranchOptions(page) {");
  const end = receivingReportsSource.indexOf("\n  function populateSelect", start);
  assert.ok(start >= 0);
  assert.ok(end > start);
  const select = { value: "" };
  const page = { querySelector: function () { return select; } };
  let populatedStores;
  const refreshBranchOptions = new vm.Script(
    "(function () { " + receivingReportsSource.slice(start, end) + "; return refreshBranchOptions; })()"
  ).runInNewContext({
    window: {
      SakamotoStoreAccess: { getAccessibleStores: async function () {
        return [{ id: 8, name: "Receiving Branch" }];
      } }
    },
    populateSelect: function (_select, _label, stores, _valueKey) { populatedStores = stores; },
    refreshSelects: function () {},
    applyBranchFilterVisibility: function () {}
  });

  await refreshBranchOptions(page);
  assert.deepEqual(Array.from(populatedStores, function (store) { return store.name; }), ["Receiving Branch"]);
});

test("transfer item filters render options from authorized stores", () => {
  const start = transferOrdersSource.indexOf("    function populateFilters() {");
  const end = transferOrdersSource.indexOf("\n    function refreshFilterControls()", start);
  assert.ok(start >= 0);
  assert.ok(end > start);
  const sourceBranchFilter = { value: "", innerHTML: "" };
  const destinationBranchFilter = { value: "", innerHTML: "" };
  const statusFilter = { value: "", innerHTML: "" };
  const createdByFilter = { value: "", innerHTML: "" };
  const populateFilters = new vm.Script(
    "(function () { " + transferOrdersSource.slice(start, end) + "; return populateFilters; })()"
  ).runInNewContext({
    statusFilter,
    sourceBranchFilter,
    destinationBranchFilter,
    createdByFilter,
    transferOrders: [],
    stores: [{ value: "8", label: "Transfer Branch" }],
    STATUS_OPTIONS: [],
    uniqueSortedLabels: function () { return []; },
    normalizeStatus: function (value) { return value; },
    uniqueStatusOptions: function () { return []; },
    statusLabel: function (value) { return value; },
    escapeHtml: function (value) { return String(value); },
    restoreSelectValue: function () {},
    refreshFilterControls: function () {}
  });

  populateFilters();
  assert.match(sourceBranchFilter.innerHTML, /Transfer Branch/);
  assert.match(destinationBranchFilter.innerHTML, /Transfer Branch/);
});
