const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { normalizeItems } = require("../backend/services/transferRequestService");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("transfer request normalization keeps variants separate and combines duplicate variant lines", function () {
  assert.deepEqual(normalizeItems([
    { productId: 7, variantId: 31, quantity: 2 },
    { productId: 7, variant_id: 32, quantity: 3 },
    { productId: 7, variantId: 31, quantity: 4 },
    { productId: 8, quantity: 1 }
  ]), [
    { productId: 7, variantId: 31, quantity: 6 },
    { productId: 7, variantId: 32, quantity: 3 },
    { productId: 8, variantId: null, quantity: 1 }
  ]);
});

test("transfer request variants are stock-validated, persisted, and returned with their identity", function () {
  const service = read("backend/services/transferRequestService.js");
  const createStart = service.indexOf("async function createTransferRequest");
  const createEnd = service.indexOf("function accessFilter", createStart);
  const createFunction = service.slice(createStart, createEnd);

  assert.match(service, /variant_id BIGINT UNSIGNED DEFAULT NULL/);
  assert.match(service, /variant_name VARCHAR\(180\) DEFAULT NULL/);
  assert.match(createFunction, /product_variant_store_inventory\.variant_id = product_variants\.id/);
  assert.match(createFunction, /product_variant_store_inventory\.store_id = \?/);
  assert.match(createFunction, /if \(!variant\)/);
  assert.match(createFunction, /variant_id, product_name, variant_name, requested_quantity, source_stock/);
  assert.match(service, /variantId: item\.variant_id == null \? null : Number\(item\.variant_id\)/);
});

test("approving a request transfers the selected variant stock and retains variant identity", function () {
  const requests = read("backend/services/transferRequestService.js");
  const orders = read("backend/services/transferOrderService.js");
  const page = read("assets/js/request-transfer-items-page-v4.js");

  assert.match(requests, /SELECT id, product_id, variant_id, product_name, variant_name, requested_quantity, source_stock/);
  assert.match(orders, /variantId: nullablePositiveInteger\(item\.variant_id \|\| item\.variantId\)/);
  assert.match(orders, /lockTransferStoreStock\(connection, product, sourceStore\.id, false, item\.variantId\)/);
  assert.match(orders, /readTransferStoreStock\(connection, product, destinationStore\.id, item\.variantId\)/);
  assert.match(orders, /transfer_order_id, product_id, variant_id, item_name, source_stock/);
  assert.match(page, /requestProduct\(product, branchId, variant\)/);
  assert.match(page, /variantId: item\.variantId/);
  assert.match(page, /item\.productId, variantId: item\.variantId, quantity: item\.quantity/);
});

test("source product API includes only available, stocked variants for the selected branch", function () {
  const api = read("backend/api/shared/productReadApi.js");
  const transferRequests = read("assets/js/transfer-requests-page.js");

  assert.match(api, /if \(product && product\.hasVariants\)/);
  assert.match(api, /if \(!product \|\| product\.isAvailable !== true\) return false/);
  assert.match(api, /return variantStock && Number\(variantStock\.inStock \?\? variantStock\.in_stock \?\? 0\) > 0/);
  assert.match(transferRequests, /item\.variantName \|\| item\.variant_name/);
});

test("request submission sends source and requesting store IDs using the API field names", function () {
  const page = read("assets/js/request-transfer-items-page-v4.js");
  const submitHandlerStart = page.indexOf('page.querySelector(".submit-request-button")');
  const submitHandlerEnd = page.indexOf("\n    });", submitHandlerStart);
  const submitHandler = page.slice(submitHandlerStart, submitHandlerEnd);
  const service = read("backend/services/transferRequestService.js");

  assert.notEqual(submitHandlerStart, -1);
  assert.notEqual(submitHandlerEnd, -1);
  assert.doesNotMatch(submitHandler, /const\s+requestingBranchId\s*=/);
  assert.match(submitHandler, /if \(!requestingBranchId\)/);
  assert.match(submitHandler, /sourceStoreId:\s*sourceBranchId,\s*requestingStoreId:\s*requestingBranchId,\s*reason:/);
  assert.match(service, /body && \(body\.sourceStoreId/);
  assert.match(service, /body && \(body\.requestingStoreId/);
});

test("request submission uses the source branch carried by its selected items", function () {
  const page = read("assets/js/request-transfer-items-page-v4.js");
  const helperStart = page.indexOf("  function selectedItemsSourceBranchId(");
  const helperEnd = page.indexOf("\n  function ", helperStart + 4);
  const helper = page.slice(helperStart, helperEnd);
  const resolveSourceBranchId = vm.runInNewContext(`(function () {
    ${helper}
    return selectedItemsSourceBranchId;
  })()`);

  assert.equal(resolveSourceBranchId([{ sourceBranchId: 12 }, { sourceBranchId: 12 }]), 12);
  assert.equal(resolveSourceBranchId([{ sourceBranchId: 12 }, { sourceBranchId: 13 }]), 0);
  assert.equal(resolveSourceBranchId([{ sourceBranchId: 0 }]), 0);
  assert.match(page, /sourceBranchId: targetBranchId/);
  assert.match(page, /selectedRequestSourceBranchId\(requestFromBranch, sourceBranches, selectedItems, loadedSourceBranchId\)/);
  assert.match(page, /loadedSourceBranchId = branchId/);
});

test("request submission resolves the selected source branch from the live selector", function () {
  const page = read("assets/js/request-transfer-items-page-v4.js");
  const helperStart = page.indexOf("  function optionBranchId(");
  const helperEnd = page.indexOf("\n  function branchOptionValue", helperStart);
  const helpers = page.slice(helperStart, helperEnd);
  const resolveSourceBranchId = vm.runInNewContext(`(function () {
    function branchName(branch) {
      if (branch && typeof branch === "object") {
        return String(branch.name || branch.branchName || branch.branch_name || branch.storeName || branch.store_name || "").trim();
      }
      return String(branch || "").trim();
    }
    ${helpers}
    return selectedRequestSourceBranchId;
  })()`);
  const selectedBranch = {
    selectedIndex: 1,
    options: [
      { value: "", dataset: {}, textContent: "Select branch" },
      { value: "Branch A", dataset: {}, textContent: "Branch A" }
    ]
  };

  assert.equal(resolveSourceBranchId(selectedBranch, [{ id: 21, name: "Branch A" }], [], 0), 21);
  assert.equal(resolveSourceBranchId(selectedBranch, [], [], 22), 22);
  assert.equal(resolveSourceBranchId({ selectedIndex: 0, options: selectedBranch.options }, [{ id: 21, name: "Branch A" }], [{ sourceBranchId: 21 }], 22), 0);
});

test("source branch ID resolves from the selected option or its displayed name", function () {
  const page = read("assets/js/request-transfer-items-page-v4.js");
  const helperStart = page.indexOf("  function optionBranchId(");
  const helperEnd = page.indexOf("\n  function ", helperStart + 4);
  const helper = page.slice(helperStart, helperEnd);
  const resolveBranchId = vm.runInNewContext(`(function () {
    function branchName(branch) {
      if (branch && typeof branch === "object") {
        return String(branch.name || branch.branchName || branch.branch_name || branch.storeName || branch.store_name || "").trim();
      }
      return String(branch || "").trim();
    }
    ${helper}
    return optionBranchId;
  })()`);

  assert.equal(resolveBranchId({ dataset: { branchId: "14" }, textContent: "Branch A" }, []), 14);
  assert.equal(resolveBranchId({ value: "16", dataset: {}, textContent: "Branch A" }, []), 16);
  assert.equal(resolveBranchId({ dataset: {}, textContent: "Branch A" }, [{ id: 15, name: "Branch A" }]), 15);
  assert.match(page, /const value = id > 0 \? id : name/);
});
