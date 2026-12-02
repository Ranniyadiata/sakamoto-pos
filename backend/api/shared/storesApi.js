const express = require("express");
const {
  deleteStore,
  deleteStores,
  listStores,
  listTransferRequestSourceBranches,
  saveStore,
  updateStore
} = require("../../services/storeService");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    const user = req.user || null;
    const role = String(user?.role || "").toLowerCase();
    const includeInactive = ["owner", "admin"].includes(role) &&
      ["1", "true", "yes", "all"].includes(String(req.query.includeInactive || req.query.include_inactive || "").toLowerCase());
    res.json({ stores: await listStores(req.user || null, { includeInactive }) });
  } catch (error) {
    next(error);
  }
});

router.get("/transfer-request-sources", async (req, res, next) => {
  try {
    res.json({ branches: await listTransferRequestSourceBranches(req.user || null) });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    res.status(201).json(await saveStore(req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    res.json(await updateStore(req.params.id, req.body || {}, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.delete("/bulk-delete", async (req, res, next) => {
  try {
    res.json(await deleteStores(req.body && req.body.ids, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/bulk-delete", async (req, res, next) => {
  try {
    res.json(await deleteStores(req.body && req.body.ids, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    res.json(await deleteStore(req.params.id, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
