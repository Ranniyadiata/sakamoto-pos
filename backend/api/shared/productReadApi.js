const express = require("express");
const { getInventorySyncState, listDiscounts, listProducts } = require("../../services/productService");
const { listInventoryBatchesForValuation } = require("../../services/inventoryBatchService");
const { listTransferRequestSourceBranches } = require("../../services/storeService");
const { buildCashierBranchStockCatalog } = require("../../services/cashierBranchStockService");
const { accessibleStoreIds, hasAllBranchAccess } = require("../../utils/storeAccess");
const { assertActiveBranch } = require("../../utils/branchStatus");
const { cashierBranchScopedUser, resolveCashierBranchId } = require("../../utils/cashierBranchAccess");
const { httpError } = require("../../utils/httpError");

function createProductReadApi(dependencies) {
  const router = express.Router();
  const branchStockServices = Object.assign({
    listTransferRequestSourceBranches,
    listProducts,
    listInventoryBatchesForValuation,
    assertActiveBranch
  }, dependencies || {});

  function otherBranchAccess(user) {
    const role = String(user && user.role || "").toLowerCase();
    if (!["owner", "manager"].includes(role) || hasAllBranchAccess(user)) {
      throw httpError(403, "Other-branch stock is available only to users with limited branch access.");
    }
    const assignedStoreIds = accessibleStoreIds(user);
    if (!assignedStoreIds.length) {
      throw httpError(403, "A branch assignment is required to check other-branch stock.");
    }
    return assignedStoreIds;
  }

  router.get("/other-branch-stock", async (req, res, next) => {
    try {
      const user = req.user || null;
      const assignedStoreIds = otherBranchAccess(user);
      const allBranches = await branchStockServices.listTransferRequestSourceBranches(user);
      const otherBranches = allBranches.filter(function (branch) {
        return !assignedStoreIds.includes(Number(branch.id));
      });
      const allBranchUser = Object.assign({}, user, {
        availableAllStores: true,
        available_all_stores: true,
        allBranchAccess: true,
        all_branch_access: true
      });
      const products = await branchStockServices.listProducts(allBranchUser);
      const hasVariants = products.some(function (product) {
        return product && product.hasVariants && Array.isArray(product.variants) && product.variants.length;
      });
      const batches = hasVariants
        ? await branchStockServices.listInventoryBatchesForValuation(allBranchUser)
        : [];
      const catalog = buildCashierBranchStockCatalog(products, otherBranches, undefined, {
        batches,
        includeVariants: true
      });
      res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.set("Pragma", "no-cache");
      res.set("Expires", "0");
      res.json(catalog);
    } catch (error) {
      next(error);
    }
  });

  router.get("/", async (req, res, next) => {
    try {
      const authenticatedUser = req.user || null;
      const isCashier = String(authenticatedUser && authenticatedUser.role || "").toLowerCase() === "cashier";
      const activeBranchId = isCashier
        ? resolveCashierBranchId(authenticatedUser, req.query.branchId || req.query.branch_id)
        : null;
      const user = isCashier ? cashierBranchScopedUser(authenticatedUser) : authenticatedUser;
      if (String(req.query.scope || "") === "request-transfer-source") {
        const role = String(user && user.role || "").toLowerCase();
        if (!["owner", "manager"].includes(role)) throw httpError(403, "This account cannot request transfer inventory.");
        if (!hasAllBranchAccess(user) && !accessibleStoreIds(user).length) {
          throw httpError(403, "A requesting branch assignment is required to request inventory.");
        }
        const storeId = Number(req.query.storeId || req.query.store_id || 0);
        if (!Number.isInteger(storeId) || storeId <= 0) throw httpError(400, "A valid request branch is required.");
        await assertActiveBranch(storeId);
        const scopedUser = Object.assign({}, user, {
          availableAllStores: false,
          available_all_stores: false,
          allBranchAccess: false,
          all_branch_access: false,
          activeBranchId: storeId,
          active_branch_id: storeId,
          branchId: storeId,
          branch_id: storeId,
          storeId,
          store_id: storeId,
          assignedBranches: [{ id: storeId }],
          assigned_branches: [{ id: storeId }],
          assignedStoreIds: [storeId],
          assigned_store_ids: [storeId],
          accessibleBranches: [storeId],
          accessible_branches: [storeId],
          storeIds: [storeId],
          store_ids: [storeId],
          branchIds: [storeId],
          branch_ids: [storeId]
        });
        const scopedProducts = await listProducts(scopedUser);
        // Server-side branch-stock gate: only products with available stock
        // (> 0) in the selected source branch are returned. Products that
        // exist in other branches but not (or out of stock) in this branch
        // are never exposed for this scope.
        const available = scopedProducts.filter(function (product) {
          if (!product || product.isAvailable !== true) return false;
          if (product && product.hasVariants) {
            return (Array.isArray(product.variants) ? product.variants : []).some(function (variant) {
              const variantStocks = Array.isArray(variant && variant.storeStocks) ? variant.storeStocks : [];
              const variantStock = variantStocks.find(function (stock) {
                return Number(stock.storeId ?? stock.store_id) === storeId;
              });
              return variantStock && Number(variantStock.inStock ?? variantStock.in_stock ?? 0) > 0;
            });
          }
          const stocks = Array.isArray(product && product.storeStocks) ? product.storeStocks : [];
          const entry = stocks.find(function (stock) {
            return Number(stock.storeId ?? stock.store_id) === storeId;
          });
          return entry ? Number(entry.inStock ?? entry.in_stock ?? 0) > 0 : false;
        });
        res.json({ products: available });
        return;
      }
      if (isCashier) {
        const branchId = Number(user.activeBranchId);
        await assertActiveBranch(branchId);
        res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
        res.json({
          branchId,
          products: await listProducts(user, {
            availableOnly: true,
            requireRegisteredStore: true
          })
        });
        return;
      }
      res.json({ products: await listProducts(user) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/inventory-sync-state", async (req, res, next) => {
    try {
      if (String(req.user && req.user.role || "").toLowerCase() === "cashier") {
        res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      }
      res.json(await getInventorySyncState(req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/discounts", async (req, res, next) => {
    try {
      res.json({ discounts: await listDiscounts(req.query || {}, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = createProductReadApi();
module.exports.createProductReadApi = createProductReadApi;
