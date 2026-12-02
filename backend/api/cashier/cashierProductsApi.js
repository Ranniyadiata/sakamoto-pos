const express = require("express");
const { createProductReadApi } = require("../shared/productReadApi");
const { completeCashierSale, getCashierTransactionStoreId, listProducts, voidCashierSale } = require("../../services/productService");
const { listStores } = require("../../services/storeService");
const { buildCashierBranchStockCatalog } = require("../../services/cashierBranchStockService");
const { authorizeManagerOverride } = require("../../services/authorizationService");
const { cashierBranchStockViewUser } = require("../../utils/cashierBranchAccess");
const { assertActiveBranch } = require("../../utils/branchStatus");

const router = express.Router();

router.use((req, res, next) => {
  req.apiRole = "cashier";
  next();
});
router.get("/branch-stock", async (req, res, next) => {
  try {
    const user = req.user || null;
    const stockViewUser = cashierBranchStockViewUser(user);
    await assertActiveBranch(stockViewUser.activeBranchId);
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
    const [stores, products] = await Promise.all([
      listStores(stockViewUser),
      listProducts(stockViewUser)
    ]);
    res.json(buildCashierBranchStockCatalog(products, stores, stockViewUser.activeBranchId, {
      includeVariants: true
    }));
  } catch (error) {
    next(error);
  }
});
router.post("/sale", async (req, res, next) => {
  try {
    res.json(await completeCashierSale(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});
router.post("/sale/:identifier/void", async (req, res, next) => {
  try {
    const storeId = await getCashierTransactionStoreId(req.params.identifier, req.user || null);
    const authorizationResult = await authorizeManagerOverride(Object.assign({}, req.body || {}, {
      actionType: "Void Sale",
      storeId,
      transactionReference: req.params.identifier,
      reasonRequired: true,
      skipVoidSaleLog: true
    }), req.user || null, storeId);
    const authorization = authorizationResult.authorization || null;
    res.json(await voidCashierSale(req.params.identifier, req.user || null, authorization));
  } catch (error) {
    next(error);
  }
});
router.post("/sale/:identifier/returns", async (req, res, next) => {
  try {
    res.status(410).json({ message: "Refunds are processed through the receipt refund workflow." });
  } catch (error) {
    next(error);
  }
});
router.use(createProductReadApi());

module.exports = router;
