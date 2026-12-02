const express = require("express");
const { allowRoles } = require("../../middleware/roleMiddleware");
const { listDiscountReport } = require("../../services/discountReportService");
const { listLoyaltyActivityReport, listRedeemedItemsReport } = require("../../services/loyaltyReportService");
const { getReceiptDetail, listReceiptReport } = require("../../services/receiptReportService");
const { listSalesByEmployeeReport } = require("../../services/salesByEmployeeReportService");
const { listSalesByPaymentTypeReport } = require("../../services/salesByPaymentTypeReportService");
const { listSalesByCategoryReport } = require("../../services/salesByCategoryReportService");
const {
  listSalesByItemDetailsReport,
  listSalesByItemPerformanceReport,
  listSalesByItemReport
} = require("../../services/salesByItemReportService");
const { listSalesSummaryReport } = require("../../services/salesSummaryReportService");
const { listTaxReport } = require("../../services/taxReportService");
const { getVoidedItemsAnalytics, listVoidedItemsReport, listVoidedSalesReport } = require("../../services/voidReportService");
const { processReceiptRefund } = require("../../services/receiptWorkflowService");
const { getReceivingReportDetail, listReceivingReports } = require("../../services/receivingReportService");
const { createReceivingReportsPdf } = require("../../services/receivingReportPdfService");

function createReceiptReportApi() {
  const router = express.Router();

  router.get("/receipts", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listReceiptReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/receiving-reports", allowRoles("owner"), async (req, res, next) => {
    try {
      res.json(await listReceivingReports(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.post("/receiving-reports/pdf", allowRoles("owner"), async (req, res, next) => {
    try {
      const pdf = await createReceivingReportsPdf(req.body?.identifiers, req.user || null);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", 'attachment; filename="' + pdf.filename + '"');
      res.setHeader("Content-Length", pdf.buffer.length);
      res.send(pdf.buffer);
    } catch (error) {
      next(error);
    }
  });

  router.get("/receiving-reports/:identifier", allowRoles("owner"), async (req, res, next) => {
    try {
      res.json(await getReceivingReportDetail(req.params.identifier, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/sales-by-employee", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listSalesByEmployeeReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/sales-by-payment-type", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listSalesByPaymentTypeReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/sales-summary", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listSalesSummaryReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/sales-by-category", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listSalesByCategoryReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/sales-by-item", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      const query = req.query || {};
      const includePerformance = String(query.includePerformance || "").toLowerCase();
      const report = includePerformance === "false"
        ? await listSalesByItemDetailsReport(query, req.user || null)
        : includePerformance === "true"
          ? await listSalesByItemPerformanceReport(query, req.user || null)
          : await listSalesByItemReport(query, req.user || null);
      res.json(report);
    } catch (error) {
      next(error);
    }
  });

  router.get("/discounts", async (req, res, next) => {
    try {
      res.json(await listDiscountReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/taxes", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listTaxReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/loyalty-activity", async (req, res, next) => {
    try {
      res.json(await listLoyaltyActivityReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/redeemed-items", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listRedeemedItemsReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/voided-items", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listVoidedItemsReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/voided-items/analytics", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await getVoidedItemsAnalytics(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/voided-sales", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await listVoidedSalesReport(req.query || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/receipts/:identifier", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.json(await getReceiptDetail(req.params.identifier, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.post("/receipts/:identifier/refunds", async (req, res, next) => {
    try {
      res.json(await processReceiptRefund(req.params.identifier, req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = {
  createReceiptReportApi
};
