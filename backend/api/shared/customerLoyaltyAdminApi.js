const express = require("express");
const {
  adjustCustomerLoyaltyPoints,
  listLoyaltyAdjustmentAudit,
  lookupCustomerByQr,
  searchLoyaltyCustomers
} = require("../../services/customerLoyaltyService");
const { listLoyaltyActivityReport } = require("../../services/loyaltyReportService");

function createCustomerLoyaltyAdminApi() {
  const router = express.Router();

  router.get("/loyalty-customers", async (req, res, next) => {
    try {
      res.json({ customers: await searchLoyaltyCustomers(req.query || {}, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/loyalty-customers/lookup", async (req, res, next) => {
    try {
      const value = req.query.code || req.query.qr || req.query.qrPayload || req.query.customerCode || req.query.customer_code || req.query.customerId || req.query.customer_id || req.query.search || "";
      res.json({ customer: await lookupCustomerByQr(value) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/loyalty-history", async (req, res, next) => {
    try {
      res.json(await listLoyaltyActivityReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/point-adjustments/audit", async (req, res, next) => {
    try {
      res.json(await listLoyaltyAdjustmentAudit(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.post("/point-adjustments", async (req, res, next) => {
    try {
      res.status(201).json(await adjustCustomerLoyaltyPoints(req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = createCustomerLoyaltyAdminApi();
module.exports.createCustomerLoyaltyAdminApi = createCustomerLoyaltyAdminApi;
