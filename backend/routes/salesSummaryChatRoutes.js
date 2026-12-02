const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const env = require("../config/env");
const {
  createSalesSummaryRagService,
  isCurrentValueQuestion
} = require("../services/salesSummaryRagService");
const { listSalesSummaryReport } = require("../services/salesSummaryReportService");
const { resolveSalesSummaryDateIntent } = require("../utils/salesSummaryDateIntent");
const { activityAuditMiddleware } = require("../middleware/activityAuditMiddleware");
const { salesSummaryAiLimit, salesSummaryAiConcurrency, usage } = require("../middleware/externalApiProtection");

const router = express.Router();
const salesSummaryRagService = createSalesSummaryRagService();

router.use(requireAuth, allowRoles("owner", "manager"));
router.use(activityAuditMiddleware);
router.post("/chat", salesSummaryAiLimit, salesSummaryAiConcurrency, usage("gemini", "sales-summary-chat"), async function (req, res, next) {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    const controller = new AbortController();
    res.once("close", () => { if (!res.writableEnded) controller.abort(); });
    const question = req.body && req.body.question;
    const reportFilters = normalizeReportFilters(req.body && req.body.reportFilters);
    const requestedDateRange = resolveSalesSummaryDateIntent(question, {
      timeZone: env.timezone
    });
    if (requestedDateRange) Object.assign(reportFilters, requestedDateRange);
    const reportSnapshot = isCurrentValueQuestion(question)
      ? createReportSnapshot(await listSalesSummaryReport(reportFilters, req.user || null, {
        includeFilterOptions: false
      }), reportFilters)
      : null;
    const result = await salesSummaryRagService.answer({
      question,
      messages: req.body && req.body.messages,
      reportSnapshot,
      signal: controller.signal,
      onUsage: (providerUsage) => {
        res.locals.providerUsage = providerUsage;
      },
      onRequest: () => { res.locals.providerRequestCount = Number(res.locals.providerRequestCount || 0) + 1; }
    });
    res.json(Object.assign({}, result, { appliedFilters: reportFilters }));
  } catch (error) {
    if (!error.publicMessage && Number(error.status || 500) >= 500) {
      error.publicMessage = "Sakamoto AI is temporarily unavailable. Please try again in a moment.";
    }
    next(error);
  }
});

function createReportSnapshot(report, filters) {
  return {
    summary: report.summary,
    rows: report.rows,
    filters
  };
}

function normalizeReportFilters(value) {
  const filters = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const startDate = String(filters.startDate || "").trim();
  const endDate = String(filters.endDate || "").trim();
  if (!isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) {
    const error = new Error("Choose a valid Sales Summary date range and try again.");
    error.status = 400;
    error.publicMessage = error.message;
    error.skipSystemNotification = true;
    throw error;
  }

  const normalized = { startDate, endDate };
  ["storeId", "employeeId"].forEach(function (key) {
    const raw = String(filters[key] || "").trim();
    if (!raw) return;
    if (!/^[1-9]\d*$/.test(raw)) {
      const error = new Error("The selected Sales Summary filter is invalid. Refresh the report and try again.");
      error.status = 400;
      error.publicMessage = error.message;
      error.skipSystemNotification = true;
      throw error;
    }
    normalized[key] = raw;
  });

  const startHour = String(filters.startHour || "").trim();
  const endHour = String(filters.endHour || "").trim();
  if (startHour || endHour) {
    if (!/^(?:[0-9]|1\d|2[0-3])$/.test(startHour) ||
        !/^(?:[0-9]|1\d|2[0-3])$/.test(endHour)) {
      const error = new Error("The selected Sales Summary time range is invalid. Refresh the report and try again.");
      error.status = 400;
      error.publicMessage = error.message;
      error.skipSystemNotification = true;
      throw error;
    }
    normalized.startHour = startHour;
    normalized.endHour = endHour;
  }
  return normalized;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

module.exports = router;
