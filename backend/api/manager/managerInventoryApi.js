const express = require("express");
const { createInventoryManagementApi } = require("../shared/inventoryManagementApi");

const router = express.Router();

router.use((req, res, next) => {
  req.apiRole = "manager";
  next();
});
router.use(createInventoryManagementApi());

module.exports = router;
