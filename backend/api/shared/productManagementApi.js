const express = require("express");
const {
  deleteRedeemItem,
  listEligibleRedeemProducts,
  listRedeemItems,
  saveRedeemItem,
  saveRedeemItemImage,
  updateRedeemItem,
  updateRedeemItemStatus
} = require("../../services/redeemItemService");
const {
  deleteCategory,
  deleteDiscount,
  deleteProduct,
  deleteProductFromStore,
  listCategories,
  listDiscounts,
  listProducts,
  listProductConversionBatches,
  findSimilarProducts,
  reserveProductBarcode,
  saveCategory,
  saveDiscount,
  saveProduct,
  updateCategory,
  updateDiscount,
  updateProduct
} = require("../../services/productService");

function createProductManagementApi() {
  const router = express.Router();

  router.get("/", async (req, res, next) => {
    try {
      const categoryName = typeof req.query.categoryName === "string" ? req.query.categoryName : "";
      res.json({
        products: await listProducts(req.user || null, categoryName ? { categoryName } : undefined)
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/categories", async (req, res, next) => {
    try {
      res.json({ categories: await listCategories(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/categories", async (req, res, next) => {
    try {
      res.status(201).json(await saveCategory(req.body || {}));
    } catch (error) {
      next(error);
    }
  });

  router.put("/categories/:id", async (req, res, next) => {
    try {
      res.json(await updateCategory(req.params.id, req.body || {}));
    } catch (error) {
      next(error);
    }
  });

  router.delete("/categories/:id", async (req, res, next) => {
    try {
      res.json(await deleteCategory(req.params.id));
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

  router.post("/discounts", async (req, res, next) => {
    try {
      res.status(201).json(await saveDiscount(req.body || {}));
    } catch (error) {
      next(error);
    }
  });

  router.put("/discounts/:id", async (req, res, next) => {
    try {
      res.json(await updateDiscount(req.params.id, req.body || {}));
    } catch (error) {
      next(error);
    }
  });

  router.delete("/discounts/:id", async (req, res, next) => {
    try {
      res.json(await deleteDiscount(req.params.id));
    } catch (error) {
      next(error);
    }
  });

  registerRedeemItemRoutes(router, "/redeem-items");

  router.post("/barcodes/reserve", async (req, res, next) => {
    try {
      res.status(201).json(await reserveProductBarcode(req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.post("/similar", async (req, res, next) => {
    try {
      res.json(await findSimilarProducts(req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.post("/", async (req, res, next) => {
    try {
      res.status(201).json(await saveProduct(req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id/conversion-batches", async (req, res, next) => {
    try {
      res.json(await listProductConversionBatches(req.params.id, req.user || null, {
        displayOnly: req.query.displayOnly === "true"
      }));
    } catch (error) {
      next(error);
    }
  });

  router.put("/:id", async (req, res, next) => {
    try {
      res.json(await updateProduct(req.params.id, req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:id", async (req, res, next) => {
    try {
      const storeId = req.query.storeId || req.query.store_id || req.body?.storeId || req.body?.store_id;
      if (storeId) {
        res.json(await deleteProductFromStore(req.params.id, storeId, req.user || null));
        return;
      }
      res.json(await deleteProduct(req.params.id, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

function createRedeemItemManagementApi() {
  const router = express.Router();
  registerRedeemItemRoutes(router, "");
  return router;
}

function registerRedeemItemRoutes(router, prefix) {
  const root = prefix || "/";

  router.get((prefix || "") + "/eligible-products", async (req, res, next) => {
    try {
      res.json(await listEligibleRedeemProducts(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get(root, async (req, res, next) => {
    try {
      res.json({ redeemItems: await listRedeemItems(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post(root, async (req, res, next) => {
    try {
      res.status(201).json(await saveRedeemItem(req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.post((prefix || "") + "/image", async (req, res, next) => {
    try {
      res.status(201).json(await saveRedeemItemImage(req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.put((prefix || "") + "/:id", async (req, res, next) => {
    try {
      res.json(await updateRedeemItem(req.params.id, req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.patch((prefix || "") + "/:id/status", async (req, res, next) => {
    try {
      const body = req.body || {};
      res.json(await updateRedeemItemStatus(req.params.id, body.isAvailable ?? body.is_available, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.delete((prefix || "") + "/:id", async (req, res, next) => {
    try {
      res.json(await deleteRedeemItem(req.params.id, req.user || null));
    } catch (error) {
      next(error);
    }
  });
}

module.exports = createProductManagementApi();
module.exports.createProductManagementApi = createProductManagementApi;
module.exports.createRedeemItemManagementApi = createRedeemItemManagementApi;
