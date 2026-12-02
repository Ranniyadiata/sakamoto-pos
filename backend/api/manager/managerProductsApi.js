const express = require("express");
const { createProductManagementApi } = require("../shared/productManagementApi");

const router = express.Router();

router.use((req, res, next) => {
  req.apiRole = "manager";
  next();
});
router.use(createProductManagementApi());

module.exports = router;
