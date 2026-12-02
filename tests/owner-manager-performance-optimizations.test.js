const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function extractFunction(source, signature, nextSignature) {
  const start = source.indexOf(signature);
  const end = source.indexOf(nextSignature, start);
  assert.ok(start >= 0, "missing function: " + signature);
  assert.ok(end > start, "missing function boundary: " + nextSignature);
  return source.slice(start, end).trim();
}

function compileFunction(source, signature, nextSignature, context) {
  return vm.runInNewContext(
    "(" + extractFunction(source, signature, nextSignature) + ")",
    context
  );
}

const categoryPages = [
  "views/owner/product/categories.html",
  "views/manager/product/categories.html"
];

const countPages = [
  "views/owner/inventory/inventory-counting.html",
  "views/manager/inventory-management/inventory-counting.html"
];

test("Owner and Manager category initialization loads summaries, not the product inventory", async function () {
  for (const relativePath of categoryPages) {
    const source = read(relativePath);
    let categoryRequests = 0;
    let productRequests = 0;
    let renders = 0;
    const context = {
      rowsBody: { innerHTML: "" },
      categories: [],
      products: [{ id: 1 }],
      categoryLoadInFlight: null,
      categoryLoadQueued: false,
      window: {
        SakamotoApi: {
          async getCategories() {
            categoryRequests += 1;
            return { categories: [{ name: "Bakery", itemCount: 7, activeItemCount: 5 }] };
          },
          async getProducts() {
            productRequests += 1;
            return { products: [] };
          }
        }
      },
      renderCategories() {
        renders += 1;
      },
      escapeHtml(value) {
        return String(value);
      }
    };
    const loadData = compileFunction(source, "function loadData()", "function renderCategories()", context);

    await loadData();

    assert.equal(categoryRequests, 1, relativePath);
    assert.equal(productRequests, 0, relativePath);
    assert.equal(context.products.length, 0, relativePath);
    assert.equal(renders, 1, relativePath);
  }
});

test("Owner and Manager category refresh events coalesce and schedule one follow-up", async function () {
  for (const relativePath of categoryPages) {
    const source = read(relativePath);
    const responses = [];
    let categoryRequests = 0;
    let renders = 0;
    const context = {
      rowsBody: { innerHTML: "" },
      categories: [],
      products: [],
      categoryLoadInFlight: null,
      categoryLoadQueued: false,
      window: {
        SakamotoApi: {
          getCategories() {
            categoryRequests += 1;
            return new Promise(function (resolve) {
              responses.push(resolve);
            });
          }
        }
      },
      renderCategories() {
        renders += 1;
      },
      escapeHtml(value) {
        return String(value);
      }
    };
    const loadData = compileFunction(source, "function loadData()", "function renderCategories()", context);

    const initialLoad = loadData();
    loadData();
    loadData();
    assert.equal(categoryRequests, 1, relativePath);

    responses[0]({ categories: [{ name: "Bakery" }] });
    for (let attempt = 0; categoryRequests === 1 && attempt < 5; attempt += 1) {
      await new Promise(function (resolve) { setImmediate(resolve); });
    }
    assert.equal(categoryRequests, 2, relativePath);
    assert.equal(categoryRequests, 2, relativePath);
    responses[1]({ categories: [{ name: "Bakery" }] });
    await initialLoad;

    assert.equal(renders, 2, relativePath);
    assert.equal(context.categoryLoadInFlight, null);
    assert.equal(context.categoryLoadQueued, false);
  }
});

test("category item lists are fetched lazily and stale modal responses are ignored", async function () {
  for (const relativePath of categoryPages) {
    const source = read(relativePath);
    const requests = [];
    let renders = 0;
    const context = {
      categoryProductsRequestId: 0,
      products: [],
      editingCategory: { name: "Bakery" },
      itemRowsBody: { innerHTML: "" },
      window: {
        SakamotoApi: {
          getCategoryProducts(name) {
            return new Promise(function (resolve) {
              requests.push({ name, resolve });
            });
          }
        }
      },
      renderCategoryItems() {
        renders += 1;
      },
      escapeHtml(value) {
        return String(value);
      },
      showCategoryMessage() {}
    };
    const loadCategoryProducts = compileFunction(
      source,
      "async function loadCategoryProducts(categoryName)",
      "async function saveCategory()",
      context
    );

    const oldRequest = loadCategoryProducts("Bakery");
    context.editingCategory = { name: "Produce" };
    const currentRequest = loadCategoryProducts("Produce");
    assert.equal(context.itemRowsBody.innerHTML.includes("Loading category items"), true);
    assert.deepEqual(requests.map(function (request) { return request.name; }), ["Bakery", "Produce"]);

    requests[1].resolve({ products: [{ id: 2, category: "Produce" }] });
    await currentRequest;
    requests[0].resolve({ products: [{ id: 1, category: "Bakery" }] });
    await oldRequest;

    assert.deepEqual(Array.from(context.products, function (product) { return product.id; }), [2]);
    assert.equal(renders, 1);
  }
});

test("category list counts render from the branch-scoped summary", function () {
  for (const relativePath of categoryPages) {
    const source = read(relativePath);
    const context = {
      categories: [{ name: "Bakery", itemCount: 7, activeItemCount: 5, createdAt: "2026-01-01" }],
      searchInput: { value: "" },
      rowsPerPageSelect: { value: "10" },
      currentPage: 1,
      currentPageInput: { value: "", max: "" },
      pageCountTarget: { textContent: "" },
      previousPageButton: { disabled: false },
      nextPageButton: { disabled: false },
      countTarget: { textContent: "" },
      rowsBody: { innerHTML: "", querySelectorAll: function () { return []; } },
      selectedCategories: new Set(),
      updateCategorySelectionState() {},
      getCategoryProducts() {
        throw new Error("category rendering must not load/filter the full product inventory");
      },
      formatDate() { return ""; },
      escapeAttribute(value) { return value; },
      escapeHtml(value) { return value; }
    };
    const renderCategories = compileFunction(
      source,
      "function renderCategories()",
      "function toggleAllCategories(",
      context
    );

    renderCategories();

    assert.match(context.rowsBody.innerHTML, /data-label="Items">7</);
    assert.match(context.rowsBody.innerHTML, /data-label="Active Items">5</);
  }
});

test("category summaries and product details retain manager branch scope", async function () {
  const productService = read("backend/services/productService.js");
  let summaryQuery = "";
  let summaryParams = [];
  let accessibleIds = [2, 5];
  let restrictedWithoutAccess = false;
  const listCategories = compileFunction(
    productService,
    "async function listCategories(user)",
    "async function saveCategory(",
    {
      ensureCategoriesTable: async function () {},
      accessibleStoreIds: function () { return accessibleIds; },
      noStoreAccess: function () { return restrictedWithoutAccess; },
      pool: {
        async execute(sql, params) {
          summaryQuery = sql;
          summaryParams = params;
          return [[{
            id: 3,
            name: "Bakery",
            is_active: 1,
            item_count: 7,
            active_item_count: 5
          }]];
        }
      },
      mapCategoryRow: function (row) {
        return {
          name: row.name,
          itemCount: Number(row.item_count),
          activeItemCount: Number(row.active_item_count)
        };
      }
    }
  );

  const categories = await listCategories({ role: "manager" });
  assert.match(summaryQuery, /category_inventory\.store_id IN \(\?, \?\)/);
  assert.deepEqual(Array.from(summaryParams), [2, 5]);
  assert.equal(categories[0].itemCount, 7);
  assert.equal(categories[0].activeItemCount, 5);

  accessibleIds = [];
  summaryParams = [];
  await listCategories({ role: "owner", availableAllStores: true });
  assert.doesNotMatch(summaryQuery, /category_inventory|store_id IN/);
  assert.deepEqual(Array.from(summaryParams), []);

  restrictedWithoutAccess = true;
  await listCategories({ role: "manager" });
  assert.match(summaryQuery, /products\.category = categories\.name AND 1 = 0/);
  assert.deepEqual(Array.from(summaryParams), []);

  let productQuery = "";
  let productParams = [];
  const listProducts = compileFunction(
    productService,
    "async function listProducts(user, options)",
    "async function queryProductInventoryAttributes(",
    {
      ensureProductStoreAvailability: async function () {},
      ensureInventoryBatches: async function () {},
      noStoreAccess: function () { return false; },
      accessibleStoreIds: function () { return [2, 5]; },
      normalizeProductSearchTerms: function () { return []; },
      normalizeProductQueryLimit: function () { return 0; },
      mapProductRow: function (row) { return row; },
      applyStoreStockView: function (product) { return product; },
      pool: {
        async query(sql, params) {
          productQuery = sql;
          productParams = params;
          return [[]];
        }
      }
    }
  );

  await listProducts({ role: "manager" }, { categoryName: "Bakery" });
  assert.match(productQuery, /products\.available_all_stores = 1 OR EXISTS \(SELECT 1 FROM product_store_inventory psi_filter/);
  assert.match(productQuery, /products\.category = \?/);
  assert.deepEqual(Array.from(productParams.slice(0, 4), function (ids) { return Array.from(ids); }), [
    [2, 5], [2, 5], [2, 5], [2, 5]
  ]);
  assert.equal(productParams[4], "Bakery");
});

function deferredRequestTracker() {
  const pending = [];
  let active = 0;
  let maxActive = 0;
  return {
    pending,
    get maxActive() { return maxActive; },
    request(path) {
      active += 1;
      maxActive = Math.max(maxActive, active);
      return new Promise(function (resolve) {
        pending.push({
          path,
          resolve(value) {
            active -= 1;
            resolve(value);
          }
        });
      });
    },
    resolveBatch(startIndex) {
      pending.slice(startIndex, startIndex + 2).forEach(function (request) {
        request.resolve(request.path === "count" || request.path.includes("/counts/")
          ? { inventoryCount: { items: [] } }
          : { products: [] });
      });
    }
  };
}

test("Owner and Manager inventory-count refresh triggers coalesce in-flight requests", async function () {
  for (const relativePath of countPages) {
    const source = read(relativePath);
    const tracker = deferredRequestTracker();
    const context = {
      refreshInFlight: null,
      refreshQueued: false,
      countItemsRevision: 0,
      isSaving: false,
      document: { hidden: false },
      countItems: [],
      products: [],
      activeCount: { number: "IC-1", status: "In Progress" },
      count: { number: "IC-1", status: "In Progress" },
      window: {
        SakamotoApi: {
          getInventoryCount() { return tracker.request("count"); },
          getProducts() { return tracker.request("products"); }
        }
      },
      fetchJson(path) { return tracker.request(path); },
      uniqueItems(items) { return items; },
      productToCountItem(item) { return item; },
      calculateProjectedStock(value) { return value; },
      renderItemOptions() {},
      renderOptions() {},
      renderTable() {},
      updateReasonProjection() {},
      reasonsModal: { classList: { contains() { return false; } } }
    };
    const refreshLiveInventory = compileFunction(
      source,
      "async function refreshLiveInventory()",
      relativePath.includes("/owner/")
        ? "function addToCounted()"
        : "function renderOptions()",
      context
    );

    const first = refreshLiveInventory();
    refreshLiveInventory();
    refreshLiveInventory();
    assert.equal(tracker.pending.length, 2, relativePath);
    tracker.resolveBatch(0);
    await first;
    assert.equal(tracker.pending.length, 4, relativePath);
    assert.equal(tracker.maxActive, 2, relativePath);

    const queuedRefresh = context.refreshInFlight;
    tracker.resolveBatch(2);
    await queuedRefresh;
    assert.equal(tracker.maxActive, 2, relativePath);
  }
});

