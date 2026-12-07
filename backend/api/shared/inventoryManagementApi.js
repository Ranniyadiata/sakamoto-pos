const express = require("express");
const { purchaseOrderEmailLimit } = require("../../middleware/externalApiProtection");
const {
  completeInventoryCount,
  createInventoryCount,
  getInventoryCount,
  listInventoryCounts,
  removeInventoryCountItem,
  updateInventoryCount
} = require("../../services/inventoryCountService");
const { createStockAdjustment, getStockAdjustment, listInventoryHistory, listStockAdjustments } = require("../../services/inventoryService");
const {
  cancelPurchaseOrder,
  cancelRemainingPurchaseOrderItems,
  createPurchaseOrder,
  downloadPurchaseOrderPdf,
  downloadSupplierPurchaseOrderPdf,
  duplicatePurchaseOrder,
  getPurchaseOrder,
  getPurchaseOrderReceiptDraft,
  listPurchaseOrders,
  receivePurchaseOrder,
  savePurchaseOrderReceiptDraft,
  sendPurchaseOrderEmail,
  updatePurchaseOrder
} = require("../../services/purchaseOrderService");
const { cancelTransferOrder, createTransferOrder, deleteTransferOrders, getTransferOrder, listTransferOrders, receiveTransferOrder, resolveTransferException, updateTransferOrderStatus } = require("../../services/transferOrderService");
const { createTransferRequest, getTransferRequest, listTransferRequests, updateTransferRequestStatus } = require("../../services/transferRequestService");
const { deleteSupplier, listSuppliers, saveSupplier, updateSupplier, updateSupplierStatus } = require("../../services/supplierService");
const { refreshInventoryNotificationCounts } = require("../../services/inventoryWorkflowNotificationService");
const {
  createManualPurchase,
  getManualPurchaseReceiptDraft,
  listManualPurchases,
  saveManualPurchaseReceiptDraft
} = require("../../services/manualPurchaseService");
const {
  createGroupedManualPurchaseList,
  createManualPurchaseList,
  downloadManualPurchaseListPdf,
  getManualPurchaseList,
  getManualPurchaseListGroup,
  listManualPurchaseLists,
  updateManualPurchaseList
} = require("../../services/manualPurchaseListService");
const {
  completeSupplierReturnGroup,
  createSupplierReturnClaim,
  listSupplierReturnClaims,
  updateSupplierReturnClaim
} = require("../../services/supplierReturnClaimService");
const { downloadSupplierReturnPdf } = require("../../services/supplierReturnPdfService");
const {
  listInventoryBatchUsageForValuation,
  listInventoryTransferBatchSourcesForValuation,
  listInventoryBatchesForValuation,
  listInventoryExpiryBatches
} = require("../../services/inventoryBatchService");

function createInventoryManagementApi() {
  const router = express.Router();

  async function refreshWorkflowNotifications(user) {
    try {
      await refreshInventoryNotificationCounts(user);
    } catch (error) {
      console.error("[inventory-notifications] Unable to synchronize workflow notifications.", error);
    }
  }

  router.get("/purchase-orders", async (req, res, next) => {
    try {
      res.json({ purchaseOrders: await listPurchaseOrders(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/purchase-orders/:id", async (req, res, next) => {
    try {
      res.json({ purchaseOrder: await getPurchaseOrder(req.params.id, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/purchase-orders/:id/receipt-draft", async (req, res, next) => {
    try {
      res.json(await getPurchaseOrderReceiptDraft(req.params.id, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.put("/purchase-orders/:id/receipt-draft/items/:itemId", async (req, res, next) => {
    try {
      res.json(await savePurchaseOrderReceiptDraft(req.params.id, req.params.itemId, req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/purchase-orders/:id/pdf", async (req, res, next) => {
    try {
      const attachment = await downloadPurchaseOrderPdf(req.params.id, req.user || null);
      res.setHeader("Content-Type", attachment.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${attachment.filename}"`);
      res.send(attachment.buffer);
    } catch (error) {
      next(error);
    }
  });

  router.get("/purchase-orders/:id/supplier-pdf", async (req, res, next) => {
    try {
      const attachment = await downloadSupplierPurchaseOrderPdf(req.params.id, req.user || null);
      res.setHeader("Content-Type", attachment.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${attachment.filename}"`);
      res.send(attachment.buffer);
    } catch (error) {
      next(error);
    }
  });

  router.post("/purchase-orders", async (req, res, next) => {
    try {
      const result = await createPurchaseOrder(req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.put("/purchase-orders/:id", async (req, res, next) => {
    try {
      const result = await updatePurchaseOrder(req.params.id, req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/purchase-orders/:id/receive", async (req, res, next) => {
    try {
      const result = await receivePurchaseOrder(req.params.id, req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/purchase-orders/:id/duplicate", async (req, res, next) => {
    try {
      const result = await duplicatePurchaseOrder(req.params.id, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/purchase-orders/:id/cancel-remaining", async (req, res, next) => {
    try {
      const result = await cancelRemainingPurchaseOrderItems(req.params.id, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/purchase-orders/:id/cancel", async (req, res, next) => {
    try {
      const result = await cancelPurchaseOrder(req.params.id, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/purchase-orders/:id/send", purchaseOrderEmailLimit, async (req, res, next) => {
    try {
      res.json(await sendPurchaseOrderEmail(req.params.id, req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.get("/manual-purchases", async (req, res, next) => {
    try {
      res.json({ manualPurchases: await listManualPurchases(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/manual-purchases", async (req, res, next) => {
    try {
      const result = await createManualPurchase(req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/manual-purchase-lists/:id/receipt-draft", async (req, res, next) => {
    try {
      res.json(await getManualPurchaseReceiptDraft(req.params.id, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  router.put("/manual-purchase-lists/:id/receipt-draft/items/:productId", async (req, res, next) => {
    try {
      res.json(await saveManualPurchaseReceiptDraft(
        req.params.id,
        req.params.productId,
        req.body || {},
        req.user || null
      ));
    } catch (error) {
      next(error);
    }
  });

  router.get("/manual-purchase-lists", async (req, res, next) => {
    try {
      res.json({ manualPurchaseLists: await listManualPurchaseLists(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/manual-purchase-lists", async (req, res, next) => {
    try {
      res.status(201).json({ manualPurchaseList: await createManualPurchaseList(req.body || {}, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/manual-purchase-list-groups", async (req, res, next) => {
    try {
      res.status(201).json({
        manualPurchaseListGroup: await createGroupedManualPurchaseList(req.body || {}, req.user || null)
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/manual-purchase-list-groups/:id", async (req, res, next) => {
    try {
      res.json({ manualPurchaseListGroup: await getManualPurchaseListGroup(req.params.id, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/manual-purchase-lists/:id/pdf", async (req, res, next) => {
    try {
      const attachment = await downloadManualPurchaseListPdf(req.params.id, req.user || null);
      res.setHeader("Content-Type", attachment.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${attachment.filename}"`);
      res.send(attachment.buffer);
    } catch (error) {
      next(error);
    }
  });

  router.get("/manual-purchase-lists/:id", async (req, res, next) => {
    try {
      res.json({ manualPurchaseList: await getManualPurchaseList(req.params.id, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.put("/manual-purchase-lists/:id", async (req, res, next) => {
    try {
      res.json({ manualPurchaseList: await updateManualPurchaseList(req.params.id, req.body || {}, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/supplier-return-claims", async (req, res, next) => {
    try {
      res.json({ claims: await listSupplierReturnClaims(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/supplier-return-claims/:id/pdf", async (req, res, next) => {
    try {
      const attachment = await downloadSupplierReturnPdf(req.params.id, req.user || null);
      res.setHeader("Content-Type", attachment.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${attachment.filename}"`);
      res.send(attachment.buffer);
    } catch (error) {
      next(error);
    }
  });

  router.post("/supplier-return-claims", async (req, res, next) => {
    try {
      const result = await createSupplierReturnClaim(req.body || {}, req.user || null);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/supplier-return-claims/:id/complete", async (req, res, next) => {
    try {
      const result = await completeSupplierReturnGroup(req.params.id, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/supplier-return-claims/:id", async (req, res, next) => {
    try {
      const result = await updateSupplierReturnClaim(req.params.id, req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/expiry-batches", async (req, res, next) => {
    try {
      res.json({ batches: await listInventoryExpiryBatches(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/batches", async (req, res, next) => {
    try {
      res.json({ batches: await listInventoryBatchesForValuation(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/batch-usage", async (req, res, next) => {
    try {
      res.json({
        movements: await listInventoryBatchUsageForValuation(req.user || null, {
          productId: req.query.productId,
          storeId: req.query.storeId
        }),
        transferMovements: await listInventoryTransferBatchSourcesForValuation(req.user || null, {
          productId: req.query.productId,
          storeId: req.query.storeId
        })
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/transfer-orders", async (req, res, next) => {
    try {
      res.json({ transferOrders: await listTransferOrders(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/transfer-requests", async (req, res, next) => {
    try {
      res.json({ transferRequests: await listTransferRequests(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/transfer-requests/:id", async (req, res, next) => {
    try {
      res.json({ transferRequest: await getTransferRequest(req.params.id, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/transfer-requests", async (req, res, next) => {
    try {
      const result = await createTransferRequest(req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/transfer-requests/:id/status", async (req, res, next) => {
    try {
      const result = await updateTransferRequestStatus(req.params.id, req.body?.status, req.user || null, req.body || {});
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/transfer-orders/:id", async (req, res, next) => {
    try {
      res.json({ transferOrder: await getTransferOrder(req.params.id, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/counts", async (req, res, next) => {
    try {
      res.json({ inventoryCounts: await listInventoryCounts(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/counts/:number", async (req, res, next) => {
    try {
      res.json({ inventoryCount: await getInventoryCount(req.params.number, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/counts", async (req, res, next) => {
    try {
      const result = await createInventoryCount(req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.put("/counts/:number", async (req, res, next) => {
    try {
      const result = await updateInventoryCount(req.params.number, req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/counts/:number/items/:itemId", async (req, res, next) => {
    try {
      const result = await removeInventoryCountItem(req.params.number, req.params.itemId, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/counts/:number/complete", async (req, res, next) => {
    try {
      const result = await completeInventoryCount(req.params.number, req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/transfer-orders", async (req, res, next) => {
    try {
      const result = await createTransferOrder(req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/transfer-orders", async (req, res, next) => {
    try {
      const result = await deleteTransferOrders(req.body?.ids || [], req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/transfer-orders/:id/status", async (req, res, next) => {
    try {
      const result = await updateTransferOrderStatus(req.params.id, req.body?.status, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/transfer-orders/:id/cancel", async (req, res, next) => {
    try {
      const result = await cancelTransferOrder(req.params.id, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/transfer-orders/:id/receive", async (req, res, next) => {
    try {
      const result = await receiveTransferOrder(req.params.id, req.body || {}, req.user || null);
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/transfer-orders/:id/exceptions/:exceptionId/resolve", async (req, res, next) => {
    try {
      const result = await resolveTransferException(
        req.params.id,
        req.params.exceptionId,
        req.body || {},
        req.user || null
      );
      await refreshWorkflowNotifications(req.user || null);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/suppliers", async (req, res, next) => {
    try {
      res.json({ suppliers: await listSuppliers(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/suppliers", async (req, res, next) => {
    try {
      res.status(201).json(await saveSupplier(req.body || {}));
    } catch (error) {
      next(error);
    }
  });

  router.put("/suppliers/:id", async (req, res, next) => {
    try {
      res.json(await updateSupplier(req.params.id, req.body || {}));
    } catch (error) {
      next(error);
    }
  });

  router.post("/suppliers/status", async (req, res, next) => {
    try {
      res.json(await updateSupplierStatus(req.body?.ids || [], req.body?.status));
    } catch (error) {
      next(error);
    }
  });

  router.delete("/suppliers/:id", async (req, res, next) => {
    try {
      res.json(await deleteSupplier(req.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.get("/history", async (req, res, next) => {
    try {
      res.json({ history: await listInventoryHistory(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/stock-adjustments", async (req, res, next) => {
    try {
      res.json({ stockAdjustments: await listStockAdjustments(req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/stock-adjustments/:id", async (req, res, next) => {
    try {
      res.json({ stockAdjustment: await getStockAdjustment(req.params.id, req.user || null) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/stock-adjustments", async (req, res, next) => {
    try {
      res.status(201).json(await createStockAdjustment(req.body || {}, req.user || null));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = {
  createInventoryManagementApi
};
