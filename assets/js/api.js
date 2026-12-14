(function () {
  installGlobalModalFocusManager();

  const apiBase = resolveApiBase();
  const roleBase = getRoleBase();
  const BACKGROUND_REQUEST_TIMEOUT_MS = 8000;
  const REPORT_REQUEST_TIMEOUT_MS = 45000;
  let cashierBranchesRequest = null;

  window.SakamotoApi = {
    getActivityLogs(params) {
      return request("/api/owner/activity-logs" + queryString(params || {}), { cache: "no-store" });
    },
    getLoginHistory(params, options) {
      return request("/api/owner/login-history" + queryString(params || {}), Object.assign({
        cache: "no-store"
      }, options || {}));
    },
    downloadLoginHistoryPdf(params) {
      return download("/api/owner/login-history/export.pdf" + queryString(params || {}));
    },
    downloadActivityLogsPdf(params) {
      return download("/api/owner/activity-logs/export.pdf" + queryString(params || {}));
    },
    login(credentials, options) {
      const remember = shouldRememberSession(options);
      const payload = Object.assign({}, credentials || {}, { remember: remember });
      return request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }).then(function (result) {
        saveSession(result, remember);
        return result;
      });
    },
    customerLogin(credentials, options) {
      const remember = shouldRememberSession(options);
      const payload = Object.assign({}, credentials || {}, { remember: remember });
      return request("/api/auth/customer-login", { method: "POST", body: JSON.stringify(payload) }).then(function (result) {
        saveSession(result, remember);
        return result;
      });
    },
    getCustomerReceipts(params) {
      return request("/api/customer/receipts" + queryString(params || {}), { cache: "no-store" });
    },
    getCustomerReceipt(identifier) {
      return request("/api/customer/receipts/" + encodeURIComponent(identifier), { cache: "no-store" });
    },
    downloadCustomerReceiptPdf(identifier) {
      return download("/api/customer/receipts/" + encodeURIComponent(identifier) + "/pdf");
    },
    getGoogleAuthConfig() {
      return request("/api/auth/google/config", { cache: "no-store" });
    },
    googleAuth(credential, options) {
      const payload = typeof credential === "string" ? { credential: credential } : Object.assign({}, credential || {});
      const remember = shouldRememberSession(options);
      payload.remember = remember;
      return request("/api/auth/google", {
        method: "POST",
        body: JSON.stringify(payload)
      }).then(function (result) {
        if (result && result.token) saveSession(result, remember);
        return result;
      });
    },
    completeGoogleCustomerRegistration(profile, options) {
      const remember = shouldRememberSession(options);
      const payload = Object.assign({}, profile || {}, { remember: remember });
      return request("/api/auth/customer-google/complete-registration", {
        method: "POST",
        body: JSON.stringify(payload)
      }).then(function (result) {
        saveSession(result, remember);
        return result;
      });
    },
    lockCashierSession(payload) {
      return request("/api/auth/lock", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    unlockCashierSession(payload) {
      return request("/api/auth/unlock", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    holdCashierTransactionForSwitch(payload) {
      return request("/api/auth/switch-account/hold", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    switchCashierAccount(credentials) {
      const remember = isRememberedSession() || isInstalledPwa();
      const payload = Object.assign({}, credentials || {}, { remember: remember });
      return request("/api/auth/switch-account", { method: "POST", body: JSON.stringify(payload) }).then(function (result) {
        saveSession(result, remember);
        return result;
      });
    },
    getCashierBranches() {
      if (cashierBranchesRequest) return cashierBranchesRequest;
      cashierBranchesRequest = request("/api/auth/branches").finally(function () {
        cashierBranchesRequest = null;
      });
      return cashierBranchesRequest;
    },
    selectCashierBranch(branchId) {
      return request("/api/auth/select-branch", {
        method: "POST",
        body: JSON.stringify({ branchId: branchId })
      }).then(function (result) {
        saveUser(result.user);
        return result;
      });
    },
    changeCashierBranch(branchId) {
      return request("/api/auth/change-branch", {
        method: "POST",
        body: JSON.stringify({ branchId: branchId })
      }).then(function (result) {
        saveUser(result.user);
        return result;
      });
    },
    lookupBarcode(barcode) {
      return request("/api/shared/open-food-facts/" + encodeURIComponent(barcode));
    },
    askSalesSummaryQuestion(question, messages, reportFilters) {
      return request("/api/ai/sales-summary/chat", {
        method: "POST",
        body: JSON.stringify({
          question: question,
          messages: messages || [],
          reportFilters: reportFilters || {}
        })
      });
    },
    askOwnerQuestion(question, messages) {
      return request("/api/ai/owner-rag/chat", {
        method: "POST",
        body: JSON.stringify({
          question: question,
          messages: messages || []
        })
      });
    },
    askOwnerQuestionStream(question, messages, onToken) {
      return streamRagQuestion("owner", question, messages, onToken);
    },
    askManagerQuestion(question, messages) {
      return request("/api/ai/manager-rag/chat", {
        method: "POST",
        body: JSON.stringify({ question: question, messages: messages || [] })
      });
    },
    askManagerQuestionStream(question, messages, onToken) {
      return streamRagQuestion("manager", question, messages, onToken);
    },
    getProducts(params) {
      return request(roleBase + "/products" + queryString(params || {}));
    },
    getCategoryProducts(categoryName) {
      return request(roleBase + "/products" + queryString({ categoryName: categoryName }));
    },
    getOtherBranchStock() {
      return request("/api/shared/products/other-branch-stock", { cache: "no-store" });
    },
    getCashierBranchStock() {
      return request("/api/cashier/products/branch-stock", { cache: "no-store" });
    },
    getInventoryDamageAlerts() {
      return request("/api/shared/inventory-alerts/damage", { cache: "no-store" });
    },
    getInventoryMissingAlerts() {
      return request("/api/shared/inventory-alerts/missing", { cache: "no-store" });
    },
    getPendingRefundReturns() {
      return request("/api/shared/inventory-alerts/refund-returns", { cache: "no-store" });
    },
    saveInventoryAlertDisposition(disposition) {
      return request("/api/shared/inventory-alerts/dispositions", {
        method: "POST",
        body: JSON.stringify(disposition || {})
      });
    },
    saveRefundReturnDisposition(disposition) {
      return request("/api/shared/inventory-alerts/refund-returns/dispositions", {
        method: "POST",
        body: JSON.stringify(disposition || {})
      });
    },
    reserveProductBarcode() {
      return request(roleBase + "/products/barcodes/reserve", { method: "POST", body: JSON.stringify({}) });
    },
    findSimilarProducts(product) {
      return request(roleBase + "/products/similar", { method: "POST", body: JSON.stringify(product || {}) });
    },
    getInventorySyncState() {
      return request("/api/shared/products/inventory-sync-state", {
        requestTimeoutMs: BACKGROUND_REQUEST_TIMEOUT_MS
      });
    },
    getCategories() {
      return request(roleBase + "/products/categories");
    },
    saveCategory(category) {
      return request(roleBase + "/products/categories", { method: "POST", body: JSON.stringify(category) });
    },
    updateCategory(id, category) {
      return request(roleBase + "/products/categories/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(category) });
    },
    deleteCategory(id) {
      return request(roleBase + "/products/categories/" + encodeURIComponent(id), { method: "DELETE" });
    },
    getSuppliers() {
      return request(roleBase + "/inventory/suppliers");
    },
    saveSupplier(supplier) {
      return request(roleBase + "/inventory/suppliers", { method: "POST", body: JSON.stringify(supplier) });
    },
    updateSupplier(id, supplier) {
      return request(roleBase + "/inventory/suppliers/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(supplier) });
    },
    deleteSupplier(id) {
      return request(roleBase + "/inventory/suppliers/" + encodeURIComponent(id), { method: "DELETE" });
    },
    updateSupplierStatus(ids, status) {
      return request(roleBase + "/inventory/suppliers/status", { method: "POST", body: JSON.stringify({ ids, status }) });
    },
    getStores(params) {
      return request("/api/shared/stores" + queryString(params || {}), { cache: "no-store" });
    },
    getTransferRequestSourceBranches() {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(function () { controller.abort(); }, 10000);
      return request("/api/shared/stores/transfer-request-sources", {
        cache: "no-store",
        signal: controller.signal
      }).catch(function (error) {
        if (controller.signal.aborted) {
          throw new Error("Loading source branches timed out. Refresh and try again.");
        }
        throw error;
      }).finally(function () {
        window.clearTimeout(timeoutId);
      });
    },
    getTransferRequestSourceProducts(storeId) {
      return request("/api/shared/products" + queryString({
        scope: "request-transfer-source",
        storeId: storeId
      }), { cache: "no-store" });
    },
    getBranchAssignmentIssues(params) {
      return request("/api/shared/branch-assignment-issues" + queryString(params || {}), { cache: "no-store" });
    },
    getBranchAssignmentIssue(id) {
      return request("/api/shared/branch-assignment-issues/" + encodeURIComponent(id), { cache: "no-store" });
    },
    reviewBranchAssignmentIssue(id, reason) {
      return request("/api/shared/branch-assignment-issues/" + encodeURIComponent(id) + "/review", {
        method: "POST",
        body: JSON.stringify({ reason })
      });
    },
    resolveBranchAssignmentIssue(id, action, reason) {
      return request("/api/shared/branch-assignment-issues/" + encodeURIComponent(id) + "/resolve", {
        method: "POST",
        body: JSON.stringify({ action, reason })
      });
    },
    getStoreConfiguration(section) {
      return request("/api/shared/store-configuration/" + encodeURIComponent(section || ""), {
        cache: "no-store"
      });
    },
    getLoyaltySettings() {
      return request("/api/shared/store-configuration/loyalty-settings");
    },
    getReceiptConfiguration(storeId) {
      return request(roleBase + "/receipt-configuration" + queryString(storeId ? { storeId } : {}), {
        cache: "no-store"
      });
    },
    saveStoreConfiguration(section, settings) {
      return request("/api/shared/store-configuration/" + encodeURIComponent(section || ""), {
        method: "PUT",
        body: JSON.stringify({ settings: settings || {} })
      });
    },
    getNotifications(params) {
      return request("/api/shared/notifications" + queryString(params || {}));
    },
    getNotificationUnreadCount() {
      return request("/api/shared/notifications/unread-count", {
        requestTimeoutMs: BACKGROUND_REQUEST_TIMEOUT_MS
      });
    },
    getInventoryNotificationCounts() {
      return request("/api/shared/notifications/inventory-badges", {
        requestTimeoutMs: BACKGROUND_REQUEST_TIMEOUT_MS
      });
    },
    markInventoryTabNotificationsRead(type) {
      return request("/api/shared/notifications/inventory-badges/" + encodeURIComponent(type) + "/read", {
        method: "POST",
        body: JSON.stringify({})
      });
    },
    streamNotifications(handlers) {
      return streamEventRequest("/api/shared/notifications/stream", handlers || {});
    },
    getNotificationModules() {
      return request("/api/shared/notifications/modules");
    },
    getNotificationEmailPreferences() {
      return request("/api/shared/notifications/email-preferences");
    },
saveNotificationEmailPreferences(preferences) {
      return request("/api/shared/notifications/email-preferences", {
        method: "PUT",
        body: JSON.stringify({ preferences: preferences || {} })
      });
    },
    getNotificationModulePreferences() {
      return request("/api/shared/notifications/module-preferences", { cache: "no-store" });
    },
    saveNotificationModulePreferences(preferences) {
      return request("/api/shared/notifications/module-preferences", {
        method: "PUT",
        cache: "no-store",
        body: JSON.stringify({ preferences: preferences || {} })
      });
    },
    getSecuritySettings() {
      return request("/api/shared/security-settings");
    },
    getSecuritySettingsForPOS() {
      return request("/api/shared/security-settings/pos");
    },
    saveSecuritySettings(settings) {
      return request("/api/shared/security-settings", {
        method: "PUT",
        body: JSON.stringify({ settings: settings || {} })
      });
    },
    getBusinessReportEmailPreferences() {
      return request("/api/shared/notifications/reports/email-preferences");
    },
    saveBusinessReportEmailPreferences(preferences) {
      return request("/api/shared/notifications/reports/email-preferences", {
        method: "PUT",
        body: JSON.stringify({ preferences: preferences || {} })
      });
    },
    sendBusinessReportEmail(reportKey, options) {
      return request("/api/shared/notifications/reports/" + encodeURIComponent(reportKey) + "/send", {
        method: "POST",
        body: JSON.stringify(options || {})
      });
    },
    markNotificationRead(id) {
      return request("/api/shared/notifications/" + encodeURIComponent(id) + "/read", { method: "POST", body: JSON.stringify({}) });
    },
    sendNotificationEmail(id) {
      return request("/api/shared/notifications/" + encodeURIComponent(id) + "/send-email", { method: "POST", body: JSON.stringify({}) });
    },
    markAllNotificationsRead() {
      return request("/api/shared/notifications/read-all", { method: "POST", body: JSON.stringify({}) });
    },
    getTransferDestinationStores() {
      return request("/api/shared/stores?scope=transfer-destination");
    },
    getEmployees() {
      return request(roleBase + "/employees", { cache: "no-store" });
    },
    checkEmployeeEmail(email, excludeId) {
      const query = "?email=" + encodeURIComponent(email || "") + (excludeId ? "&excludeId=" + encodeURIComponent(excludeId) : "");
      return request(roleBase + "/employees/email-availability" + query);
    },
    saveEmployee(employee) {
      return request(roleBase + "/employees", { method: "POST", body: JSON.stringify(employee) }).then(function (result) {
        notifyEmployeeListChanged();
        return result;
      });
    },
    updateEmployee(id, employee) {
      return request(roleBase + "/employees/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(employee) }).then(function (result) {
        notifyEmployeeListChanged();
        return result;
      });
    },
    authorizeManagerOverride(payload) {
      return request("/api/shared/authorization/manager-override", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    issueOfflineApprovalCredential(payload) {
      return request("/api/shared/authorization/offline-credential", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    },
    validateOfflineApprovalCredentials(credentials) {
      return request("/api/shared/authorization/offline-credentials/validate", {
        method: "POST",
        body: JSON.stringify({ credentials: Array.isArray(credentials) ? credentials : [] })
      });
    },
    syncOfflineApprovals(approvals) {
      return request("/api/cashier/offline-approvals/sync", {
        method: "POST",
        body: JSON.stringify({ approvals: Array.isArray(approvals) ? approvals : [] })
      });
    },
    resendEmployeeInvitation(id, options) {
      return request(roleBase + "/employees/" + encodeURIComponent(id) + "/resend-invitation", {
        method: "POST",
        body: JSON.stringify(options || {})
      });
    },
    updateEmployeeStatus(id, isActive) {
      return request(roleBase + "/employees/" + encodeURIComponent(id) + "/status", {
        method: "PATCH",
        body: JSON.stringify({ isActive: Boolean(isActive) })
      }).then(function (result) {
        notifyEmployeeListChanged();
        return result;
      });
    },
    deleteEmployee(id) {
      return request(roleBase + "/employees/" + encodeURIComponent(id), { method: "DELETE" }).then(function (result) {
        notifyEmployeeListChanged();
        return result;
      });
    },
    saveStore(store) {
      return request("/api/shared/stores", { method: "POST", body: JSON.stringify(store) }).then(function (result) {
        notifyBranchListChanged();
        return result;
      });
    },
    updateStore(id, store) {
      return request("/api/shared/stores/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(store) }).then(function (result) {
        notifyBranchListChanged();
        return result;
      });
    },
    deleteStore(id) {
      return request("/api/shared/stores/" + encodeURIComponent(id), { method: "DELETE" }).then(function (result) {
        notifyBranchListChanged();
        return result;
      });
    },
    deleteStores(ids) {
      return request("/api/shared/stores/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids: ids || [] })
      }).then(function (result) {
        notifyBranchListChanged();
        return result;
      });
    },
    getInventoryHistory() {
      return request(roleBase + "/inventory/history");
    },
    getStockAdjustments() {
      return request(roleBase + "/inventory/stock-adjustments");
    },
    getStockAdjustment(id) {
      return request(roleBase + "/inventory/stock-adjustments/" + encodeURIComponent(id));
    },
    saveStockAdjustment(adjustment) {
      return request(roleBase + "/inventory/stock-adjustments", { method: "POST", body: JSON.stringify(adjustment) });
    },
    getInventoryCounts() {
      return request(roleBase + "/inventory/counts");
    },
    getInventoryCount(number) {
      return request(roleBase + "/inventory/counts/" + encodeURIComponent(number), { cache: "no-store" });
    },
    saveInventoryCount(count) {
      return request(roleBase + "/inventory/counts", { method: "POST", body: JSON.stringify(count) });
    },
    updateInventoryCount(number, count) {
      return request(roleBase + "/inventory/counts/" + encodeURIComponent(number), { method: "PUT", body: JSON.stringify(count) });
    },
    removeInventoryCountItem(number, countItemId) {
      return request(roleBase + "/inventory/counts/" + encodeURIComponent(number) +
        "/items/" + encodeURIComponent(countItemId), { method: "DELETE" });
    },
    completeInventoryCount(number, count) {
      return request(roleBase + "/inventory/counts/" + encodeURIComponent(number) + "/complete", { method: "POST", body: JSON.stringify(count) });
    },
    saveProduct(product) {
      return request(roleBase + "/products", { method: "POST", body: JSON.stringify(product) });
    },
    updateProduct(id, product) {
      return request(roleBase + "/products/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(product) });
    },
    getProductConversionBatches(id, options) {
      const query = options && options.displayOnly ? "?displayOnly=true" : "";
      return request(roleBase + "/products/" + encodeURIComponent(id) + "/conversion-batches" + query);
    },
    deleteProduct(id, options) {
      const storeId = options && (options.storeId || options.store_id);
      const query = storeId ? "?storeId=" + encodeURIComponent(storeId) : "";
      return request(roleBase + "/products/" + encodeURIComponent(id) + query, { method: "DELETE" });
    },
    getDiscounts() {
      return request(roleBase + "/products/discounts");
    },
    getDiscountsForBranch(storeId) {
      const query = storeId ? "?storeId=" + encodeURIComponent(storeId) : "";
      return request(roleBase + "/products/discounts" + query);
    },
    saveDiscount(discount) {
      return request(roleBase + "/products/discounts", { method: "POST", body: JSON.stringify(discount) });
    },
    updateDiscount(id, discount) {
      return request(roleBase + "/products/discounts/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(discount) });
    },
    deleteDiscount(id) {
      return request(roleBase + "/products/discounts/" + encodeURIComponent(id), { method: "DELETE" });
    },
    getRedeemItems() {
      return request(roleBase + "/products/redeem-items");
    },
    getEligibleRedeemProducts(params) {
      const query = queryString(params || {});
      return request(roleBase + "/products/redeem-items/eligible-products" + query).catch(function (error) {
        if (error && error.status === 404) {
          return request(roleBase + "/prod_redeem-items/eligible-products" + query);
        }
        throw error;
      });
    },
    saveRedeemItem(item) {
      return request(roleBase + "/products/redeem-items", { method: "POST", body: JSON.stringify(item) });
    },
    uploadRedeemItemImage(image) {
      return request(roleBase + "/products/redeem-items/image", { method: "POST", body: JSON.stringify(image || {}) });
    },
    uploadRedeemItemImageFile(file, legacyPayload) {
      return uploadToPrivateStorage(file, "reward-image").then(function (pathname) {
        if (pathname) {
          return request(roleBase + "/products/redeem-items/image", {
            method: "POST",
            body: JSON.stringify({ blobPathname: pathname, fileName: file.name })
          });
        }
        return request(roleBase + "/products/redeem-items/image", {
          method: "POST",
          body: JSON.stringify(legacyPayload || {})
        });
      });
    },
    uploadTransferEvidence(file, transferId) {
      return uploadToPrivateStorage(file, "transfer-evidence", transferId).then(function (pathname) {
        if (pathname) return { blobPathname: pathname, name: file.name };
        return browserFileToDataUrl(file).then(function (data) { return { data: data, name: file.name }; });
      });
    },
    updateRedeemItem(id, item) {
      return request(roleBase + "/products/redeem-items/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(item) });
    },
    updateRedeemItemStatus(id, isAvailable) {
      return request(roleBase + "/products/redeem-items/" + encodeURIComponent(id) + "/status", {
        method: "PATCH",
        body: JSON.stringify({ isAvailable: Boolean(isAvailable) })
      });
    },
    deleteRedeemItem(id) {
      return request(roleBase + "/products/redeem-items/" + encodeURIComponent(id), { method: "DELETE" });
    },
    getLoyaltyCustomers(params) {
      return request(roleBase + "/customers/loyalty-customers" + queryString(params || {}));
    },
    lookupLoyaltyCustomer(params) {
      return request(roleBase + "/customers/loyalty-customers/lookup" + queryString(params || {}));
    },
    getLoyaltyHistory(params) {
      return request(roleBase + "/customers/loyalty-history" + queryString(params || {}));
    },
    adjustLoyaltyPoints(payload) {
      return request(roleBase + "/customers/point-adjustments", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    getLoyaltyAdjustmentAudit(params) {
      return request(roleBase + "/customers/point-adjustments/audit" + queryString(params || {}));
    },
    getPurchaseOrders() {
      return request(roleBase + "/inventory/purchase-orders");
    },
    getManualPurchases() {
      return request(roleBase + "/inventory/manual-purchases");
    },
    getManualPurchaseLists() {
      return request(roleBase + "/inventory/manual-purchase-lists", { cache: "no-store" });
    },
    getManualPurchaseList(id) {
      return request(roleBase + "/inventory/manual-purchase-lists/" + encodeURIComponent(id));
    },
    getManualPurchaseReceiptDraft(id) {
      return request(roleBase + "/inventory/manual-purchase-lists/" + encodeURIComponent(id) + "/receipt-draft", {
        cache: "no-store"
      });
    },
    saveManualPurchaseReceiptDraft(id, productId, variantId, batches, sellingPrice) {
      return request(roleBase + "/inventory/manual-purchase-lists/" + encodeURIComponent(id) +
        "/receipt-draft/items/" + encodeURIComponent(productId), {
        method: "PUT",
        body: JSON.stringify({ variantId: variantId || null, batches: batches || [], sellingPrice: sellingPrice })
      });
    },
    getManualPurchaseListGroup(id) {
      return request(roleBase + "/inventory/manual-purchase-list-groups/" + encodeURIComponent(id));
    },
    createManualPurchaseList(list) {
      return request(roleBase + "/inventory/manual-purchase-lists", { method: "POST", body: JSON.stringify(list || {}) });
    },
    createGroupedManualPurchaseList(group) {
      return request(roleBase + "/inventory/manual-purchase-list-groups", { method: "POST", body: JSON.stringify(group || {}) });
    },
    updateManualPurchaseList(id, list) {
      return request(roleBase + "/inventory/manual-purchase-lists/" + encodeURIComponent(id), {
        method: "PUT",
        body: JSON.stringify(list || {})
      });
    },
    downloadManualPurchaseListPdf(id) {
      return download(roleBase + "/inventory/manual-purchase-lists/" + encodeURIComponent(id) + "/pdf");
    },
    saveManualPurchase(purchase) {
      return request(roleBase + "/inventory/manual-purchases", { method: "POST", body: JSON.stringify(purchase || {}) });
    },
    getSupplierReturnClaims() {
      return request(roleBase + "/inventory/supplier-return-claims", { cache: "no-store" });
    },
    downloadSupplierReturnPdf(id) {
      return download(roleBase + "/inventory/supplier-return-claims/" + encodeURIComponent(id) + "/pdf");
    },
    createSupplierReturnClaim(claim) {
      return request(roleBase + "/inventory/supplier-return-claims", { method: "POST", body: JSON.stringify(claim || {}) });
    },
    updateSupplierReturnClaim(id, claim) {
      return request(roleBase + "/inventory/supplier-return-claims/" + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify(claim || {})
      });
    },
    completeSupplierReturnGroup(id) {
      return request(roleBase + "/inventory/supplier-return-claims/" + encodeURIComponent(id) + "/complete", {
        method: "POST"
      });
    },
    getInventoryExpiryBatches() {
      return request(roleBase + "/inventory/expiry-batches", { cache: "no-store" });
    },
    getInventoryBatches() {
      return request(roleBase + "/inventory/batches", { cache: "no-store" });
    },
    getInventoryBatchUsage(productId, storeId) {
      return request(roleBase + "/inventory/batch-usage" + queryString({
        productId: productId,
        storeId: storeId
      }), { cache: "no-store" });
    },
    savePurchaseOrder(purchaseOrder) {
      return request(roleBase + "/inventory/purchase-orders", { method: "POST", body: JSON.stringify(purchaseOrder) });
    },
    updatePurchaseOrder(id, purchaseOrder) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id), {
        method: "PUT",
        body: JSON.stringify(purchaseOrder)
      });
    },
    getPurchaseOrder(id) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id));
    },
    getPurchaseOrderReceiptDraft(id) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/receipt-draft", {
        cache: "no-store"
      });
    },
    savePurchaseOrderReceiptDraft(id, itemId, batches, sellingPrice) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) +
        "/receipt-draft/items/" + encodeURIComponent(itemId), {
        method: "PUT",
        body: JSON.stringify({ batches: batches || [], sellingPrice: sellingPrice })
      });
    },
    receivePurchaseOrder(id, payload) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/receive", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    },
    sendPurchaseOrderEmail(id, payload) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/send", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    },
    downloadPurchaseOrderPdf(id) {
      return download(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/pdf");
    },
    downloadSupplierPurchaseOrderPdf(id) {
      return download(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/supplier-pdf");
    },
    duplicatePurchaseOrder(id) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/duplicate", {
        method: "POST",
        body: JSON.stringify({})
      });
    },
    cancelRemainingPurchaseOrderItems(id) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/cancel-remaining", {
        method: "POST",
        body: JSON.stringify({})
      });
    },
    cancelPurchaseOrder(id) {
      return request(roleBase + "/inventory/purchase-orders/" + encodeURIComponent(id) + "/cancel", {
        method: "POST",
        body: JSON.stringify({})
      });
    },
    getTransferOrders() {
      return request(roleBase + "/inventory/transfer-orders");
    },
    getTransferRequests() {
      return request(roleBase + "/inventory/transfer-requests");
    },
    getTransferRequest(id) {
      return request(roleBase + "/inventory/transfer-requests/" + encodeURIComponent(id));
    },
    saveTransferRequest(transferRequest) {
      return request(roleBase + "/inventory/transfer-requests", { method: "POST", body: JSON.stringify(transferRequest || {}) });
    },
    updateTransferRequestStatus(id, status, details) {
      return request(roleBase + "/inventory/transfer-requests/" + encodeURIComponent(id) + "/status", {
        method: "PATCH",
        body: JSON.stringify(Object.assign({}, details || {}, { status }))
      });
    },
    getTransferOrder(id) {
      return request(roleBase + "/inventory/transfer-orders/" + encodeURIComponent(id));
    },
    saveTransferOrder(transferOrder) {
      return request(roleBase + "/inventory/transfer-orders", { method: "POST", body: JSON.stringify(transferOrder) });
    },
    updateTransferOrderStatus(id, status) {
      return request(roleBase + "/inventory/transfer-orders/" + encodeURIComponent(id) + "/status", {
        method: "POST",
        body: JSON.stringify({ status })
      });
    },
    receiveTransferOrder(id, payload) {
      return request(roleBase + "/inventory/transfer-orders/" + encodeURIComponent(id) + "/receive", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    },
    resolveTransferException(id, exceptionId, payload) {
      return request(
        roleBase + "/inventory/transfer-orders/" + encodeURIComponent(id) +
          "/exceptions/" + encodeURIComponent(exceptionId) + "/resolve",
        {
          method: "POST",
          body: JSON.stringify(payload || {})
        }
      );
    },
    cancelTransferOrder(id) {
      return request(roleBase + "/inventory/transfer-orders/" + encodeURIComponent(id) + "/cancel", {
        method: "POST",
        body: JSON.stringify({})
      });
    },
    completeSale(sale) {
      return request("/api/cashier/products/sale", { method: "POST", body: JSON.stringify(sale || {}) });
    },
    getHoldTransactions(params) {
      return request("/api/cashier/hold-transactions" + queryString(params || {}));
    },
    saveHoldTransaction(payload) {
      return request("/api/cashier/hold-transactions", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    getHoldTransaction(identifier) {
      return request("/api/cashier/hold-transactions/" + encodeURIComponent(identifier));
    },
    getActiveHoldTransaction() {
      return request("/api/cashier/hold-transactions/active/resumed");
    },
    resumeHoldTransaction(identifier) {
      return request("/api/cashier/hold-transactions/" + encodeURIComponent(identifier) + "/resume", {
        method: "POST",
        body: JSON.stringify({})
      });
    },
    deleteHoldTransaction(identifier) {
      return request("/api/cashier/hold-transactions/" + encodeURIComponent(identifier), { method: "DELETE" });
    },
    authorizeShiftSummary(payload) {
      return request("/api/cashier/shift-summary/authorize", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    },
    getShiftSummaryReport(params) {
      return request("/api/cashier/shift-summary/report" + queryString(params || {}));
    },
    lookupCustomerLoyalty(code) {
      return request("/api/cashier/loyalty/lookup?code=" + encodeURIComponent(code || ""));
    },
    getCustomerLoyaltyRewards(params) {
      return request("/api/cashier/loyalty/rewards" + queryString(params || {}));
    },
    previewCustomerLoyalty(params) {
      return request("/api/cashier/loyalty/preview" + queryString(params || {}));
    },
    earnCustomerLoyalty(payload) {
      return request("/api/cashier/loyalty/earn", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    redeemCustomerLoyalty(payload) {
      return request("/api/cashier/loyalty/redeem", { method: "POST", body: JSON.stringify(payload || {}) }).then(function (result) {
        notifyRedemptionsUpdated();
        return result;
      });
    },
    previewRewardClaim(payload) {
      return request("/api/cashier/loyalty/reward-preview", { method: "POST", body: JSON.stringify(payload || {}) });
    },
    finalizeRewardClaim(payload) {
      return request("/api/cashier/loyalty/reward-finalize", { method: "POST", body: JSON.stringify(payload || {}) }).then(function (result) {
        notifyRedemptionsUpdated();
        return result;
      });
    },
    voidSale(identifier, payload) {
      return request("/api/cashier/products/sale/" + encodeURIComponent(identifier) + "/void", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    },
    getReceiptReport(params) {
      return request(roleBase + "/reports/receipts" + queryString(params || {}), { cache: "no-store" });
    },
    getReceivingReports(params) {
      return request(roleBase + "/reports/receiving-reports" + queryString(params || {}), { cache: "no-store" });
    },
    getReceivingReportDetail(identifier) {
      return request(roleBase + "/reports/receiving-reports/" + encodeURIComponent(identifier));
    },
    downloadReceivingReportsPdf(identifiers) {
      return download(roleBase + "/reports/receiving-reports/pdf", {
        method: "POST",
        body: JSON.stringify({ identifiers: identifiers || [] })
      });
    },
    getSalesByEmployeeReport(params) {
      return request(roleBase + "/reports/sales-by-employee" + queryString(params || {}), { cache: "no-store" });
    },
    getSalesByPaymentTypeReport(params) {
      return request(roleBase + "/reports/sales-by-payment-type" + queryString(params || {}), { cache: "no-store" });
    },
    getSalesSummaryReport(params) {
      return request(roleBase + "/reports/sales-summary" + queryString(params || {}), { cache: "no-store" });
    },
    getSalesByCategoryReport(params) {
      return request(roleBase + "/reports/sales-by-category" + queryString(params || {}), { cache: "no-store" });
    },
    getSalesByItemReport(params) {
      return request(roleBase + "/reports/sales-by-item" + queryString(params || {}), { cache: "no-store" });
    },
    getSalesByItemPerformanceReport(params) {
      return request(roleBase + "/reports/sales-by-item" + queryString(params || {}), { cache: "no-store" });
    },
    getDiscountReport(params) {
      return request(roleBase + "/reports/discounts" + queryString(params || {}), { cache: "no-store" });
    },
    getTaxesReport(params) {
      return request(roleBase + "/reports/taxes" + queryString(params || {}), { cache: "no-store" });
    },
    getLoyaltyActivityReport(params) {
      return request(roleBase + "/reports/loyalty-activity" + queryString(params || {}));
    },
    getRedeemedItemsReport(params) {
      return request(roleBase + "/reports/redeemed-items" + queryString(params || {}), { cache: "no-store" });
    },
    getVoidedItemsReport(params) {
      return request(roleBase + "/reports/voided-items" + queryString(params || {}), { cache: "no-store" });
    },
    getVoidedItemsAnalytics(params) {
      return request(roleBase + "/reports/voided-items/analytics" + queryString(params || {}), { cache: "no-store" });
    },
    getVoidedSalesReport(params) {
      return request(roleBase + "/reports/voided-sales" + queryString(params || {}), { cache: "no-store" });
    },
    getReceiptDetail(identifier) {
      return request(roleBase + "/reports/receipts/" + encodeURIComponent(identifier), { cache: "no-store" });
    },
    logReceiptReprint(identifier) {
      return request(roleBase + "/reports/receipts/" + encodeURIComponent(identifier) + "/reprints", {
        method: "POST",
        body: JSON.stringify({})
      });
    },
    authorizeReceiptRefund(identifier, payload) {
      return request(roleBase + "/reports/receipts/" + encodeURIComponent(identifier) + "/refund-authorizations", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    },
    refundReceipt(identifier, payload) {
      return request(roleBase + "/reports/receipts/" + encodeURIComponent(identifier) + "/refunds", {
        method: "POST",
        body: JSON.stringify(payload || {})
      });
    }
  };

  let privateBlobClientPromise = null;
  async function uploadToPrivateStorage(file, purpose, transferId) {
    const config = await request("/api/shared/uploads/config", { cache: "no-store" });
    if (!config || config.directUploads !== true) return "";
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(String(file.type || "").toLowerCase())) {
      throw new Error("Upload a JPG, PNG, or WEBP image.");
    }
    if (file.size > 5 * 1024 * 1024) throw new Error("Images must be 5 MB or smaller.");
    await loadPrivateBlobClient();
    const extension = ({ "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" })[file.type.toLowerCase()];
    const random = window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : Array.from(window.crypto.getRandomValues(new Uint8Array(16))).map(function (byte) { return byte.toString(16).padStart(2, "0"); }).join("");
    const user = readStoredUser();
    const userId = Number(user && (user.id || user.userId || user.user_id));
    if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error("Your session needs to be refreshed before uploading.");
    const pathname = purpose === "transfer-evidence"
      ? "transfer-evidence/" + encodeURIComponent(String(transferId)) + "/" + userId + "/" + random + extension
      : "reward-images/" + userId + "/" + random + extension;
    const clientPayload = JSON.stringify({ purpose: purpose, transferId: transferId || null, contentType: file.type });
    const result = await window.SakamotoPrivateBlobUpload(
      pathname,
      file,
      apiBase + "/api/shared/uploads/client",
      clientPayload,
      authHeaders()
    );
    return String(result && result.pathname || "");
  }

  function loadPrivateBlobClient() {
    if (window.SakamotoPrivateBlobUpload) return Promise.resolve();
    if (privateBlobClientPromise) return privateBlobClientPromise;
    privateBlobClientPromise = new Promise(function (resolve, reject) {
      const script = document.createElement("script");
      script.src = apiBase + "/assets/js/vendor/vercel-blob-client.js?v=oidc-presigned-20261205-1";
      script.async = true;
      script.onload = function () {
        if (window.SakamotoPrivateBlobUpload) resolve();
        else reject(new Error("The secure upload client did not initialize."));
      };
      script.onerror = function () { reject(new Error("The secure upload client could not be loaded.")); };
      document.head.appendChild(script);
    });
    return privateBlobClientPromise;
  }

  function readStoredUser() {
    try {
      return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null");
    } catch (_error) { return null; }
  }

  function browserFileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("Unable to read the selected image.")); };
      reader.readAsDataURL(file);
    });
  }

  function installGlobalModalFocusManager() {
    if (window.SakamotoModalFocusManager) return;

    const modalRootSelector = [
      "[aria-modal='true']",
      ".modal-overlay",
      ".confirm-modal-backdrop",
      ".customer-modal-backdrop",
      ".store-modal-backdrop",
      ".employee-modal-backdrop",
      ".redeemable-modal-backdrop",
      ".customer-detail-backdrop",
      ".transfer-details-backdrop",
      ".transfer-action-dialog",
      ".adjustment-modal",
      ".receipt-detail-modal",
      ".void-detail-backdrop",
      ".count-modal-backdrop",
      ".save-confirmation-modal",
      ".add-item-duplicate-dialog",
      ".add-item-category-dialog",
      ".receive-overlay",
      ".supplier-notice-overlay",
      ".checkout-modal",
      ".receipt-modal",
      ".product-browser",
      ".gcash-reference-modal",
      ".manager-authorization-modal",
      ".reward-validation-modal",
      ".branch-switch-modal",
      ".cashier-lock-overlay",
      "[class*='modal-backdrop']",
      "[class*='-modal-backdrop']",
      "[class*='-details-backdrop']",
      "[class*='-action-dialog']"
    ].join(",");
    const focusableSelector = [
      "button:not([disabled])",
      "[href]",
      "input:not([disabled]):not([type='hidden'])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      "[tabindex]:not([tabindex='-1'])",
      "[contenteditable='true']"
    ].join(",");
    const modalState = new WeakMap();
    const originalSetAttribute = Element.prototype.setAttribute;
    const originalRemoveAttribute = Element.prototype.removeAttribute;
    let lastOutsideFocus = null;
    let restoreInProgress = false;
    const hiddenOnCloseSelector = [
      ".save-confirmation-modal",
      ".add-item-duplicate-dialog",
      ".add-item-category-dialog",
      ".transfer-action-dialog",
      ".count-modal-backdrop",
      ".checkout-modal",
      ".discount-selection-modal",
      ".gcash-reference-modal",
      ".receipt-modal",
      ".resume-held-modal",
      ".branch-switch-modal",
      ".cashier-lock-overlay",
      ".product-browser",
      "[data-delete-modal]",
      "[data-complete-modal]",
      "[data-regenerate-modal]",
      "[data-selection-warning-modal]",
      "[data-label-print-modal]",
      "[data-delete-barcode-modal]"
    ].join(",");
    const hiddenClassOnCloseSelector = [
      ".store-modal-backdrop",
      ".employee-modal-backdrop",
      ".customer-modal-backdrop",
      ".redeemable-modal-backdrop",
      ".customer-detail-backdrop"
    ].join(",");

    function closestModal(node) {
      return node && node.nodeType === 1 ? node.closest(modalRootSelector) : null;
    }

    function isModalRoot(node) {
      return node && node.nodeType === 1 && node.matches(modalRootSelector);
    }

    function safeActiveElement() {
      try {
        return document.activeElement;
      } catch (error) {
        return null;
      }
    }

    function isFocusable(element) {
      if (!element || element.nodeType !== 1 || !element.isConnected) return false;
      if (element.disabled) return false;
      if (element.getAttribute("aria-hidden") === "true") return false;
      if (element.closest("[hidden], [aria-hidden='true'], .hidden")) return false;
      const style = window.getComputedStyle ? window.getComputedStyle(element) : null;
      if (style && (style.display === "none" || style.visibility === "hidden")) return false;
      return element === document.body || element.getClientRects().length > 0;
    }

    function rememberOutsideElement(element) {
      if (!isFocusable(element)) return;
      if (closestModal(element)) return;
      lastOutsideFocus = element;
    }

    function getState(root) {
      let state = modalState.get(root);
      if (!state) {
        state = { opener: null, lastFocused: null };
        modalState.set(root, state);
      }
      return state;
    }

    function rememberModalOpen(root) {
      if (!isModalRoot(root)) return;
      const state = getState(root);
      if (!state.opener && isFocusable(lastOutsideFocus)) {
        state.opener = lastOutsideFocus;
      }
      if ("inert" in root) root.inert = false;
    }

    function safeFallback(root) {
      const state = getState(root);
      const candidates = [
        state.opener,
        lastOutsideFocus,
        document.querySelector(".owner-page button, .manager-page button, .cashier-main button, main button"),
        document.querySelector(".owner-page, .manager-page, .cashier-main, main, .cashier-shell"),
        document.body
      ];
      for (const candidate of candidates) {
        if (candidate && candidate !== root && !root.contains(candidate) && isFocusable(candidate)) return candidate;
      }
      if (!document.body.hasAttribute("tabindex")) document.body.setAttribute("tabindex", "-1");
      return document.body;
    }

    function firstFocusableIn(root) {
      return Array.from(root.querySelectorAll(focusableSelector)).find(isFocusable) || null;
    }

    function focusElement(element) {
      if (!element) return false;
      restoreInProgress = true;
      try {
        element.focus({ preventScroll: true });
      } catch (error) {
        try {
          element.focus();
        } catch (ignored) {
          restoreInProgress = false;
          return false;
        }
      }
      restoreInProgress = false;
      return true;
    }

    function visibleModalOutside(container) {
      return Array.from(document.querySelectorAll(modalRootSelector)).find(function (modal) {
        if (container.contains(modal)) return false;
        if (modal.hidden || modal.getAttribute("aria-hidden") === "true" || modal.classList.contains("hidden")) return false;
        const style = window.getComputedStyle ? window.getComputedStyle(modal) : null;
        if (style && (style.display === "none" || style.visibility === "hidden")) return false;
        return modal.getClientRects().length > 0;
      }) || null;
    }

    function isClosed(root) {
      return root.hidden || root.getAttribute("aria-hidden") === "true" || root.classList.contains("hidden");
    }

    function isVisibleModal(root) {
      if (!isModalRoot(root) || isClosed(root)) return false;
      const style = window.getComputedStyle ? window.getComputedStyle(root) : null;
      if (style && (style.display === "none" || style.visibility === "hidden")) return false;
      return root.getClientRects().length > 0;
    }

    function anyVisibleModalExcept(root) {
      return Array.from(document.querySelectorAll(modalRootSelector)).some(function (modal) {
        return modal !== root && isVisibleModal(modal);
      });
    }

    function topVisibleModal() {
      const modals = Array.from(document.querySelectorAll(modalRootSelector)).filter(isVisibleModal);
      return modals[modals.length - 1] || null;
    }

    function moveFocusBeforeAriaHidden(container) {
      const active = safeActiveElement();
      if (!active || !container.contains(active)) return;
      if (isModalRoot(container)) {
        moveFocusOut(container);
        return;
      }

      const modal = visibleModalOutside(container);
      if (modal && focusElement(firstFocusableIn(modal) || modal)) return;
      const fallback = document.querySelector(".owner-page, .manager-page, .cashier-main, main, .cashier-shell") || document.body;
      if (!fallback.hasAttribute("tabindex")) fallback.setAttribute("tabindex", "-1");
      focusElement(fallback);
    }

    function moveFocusOut(root) {
      if (!isModalRoot(root) || restoreInProgress) return;
      const active = safeActiveElement();
      if (!active || !root.contains(active)) return;

      const fallback = safeFallback(root);
      focusElement(fallback);
    }

    function rememberModalFocus(element) {
      const root = closestModal(element);
      if (!root) return;
      getState(root).lastFocused = element;
    }

    function syncModalState(root) {
      if (!isModalRoot(root)) return;
      if (isClosed(root)) {
        moveFocusOut(root);
        if ("inert" in root) root.inert = true;
      } else {
        rememberModalOpen(root);
      }
    }

    function closeModal(root) {
      if (!isModalRoot(root)) return;
      moveFocusOut(root);
      root.classList.remove("open", "visible", "is-open", "active");
      if (root.matches(hiddenOnCloseSelector)) {
        if ("hidden" in root) root.hidden = true;
      } else if (root.matches(hiddenClassOnCloseSelector)) {
        root.classList.add("hidden");
      }
      if ("inert" in root) root.inert = true;
      originalSetAttribute.call(root, "aria-hidden", "true");
      window.setTimeout(function () {
        if (!anyVisibleModalExcept(root)) document.body.classList.remove("modal-open", "cashier-profile-modal-open", "adjustment-modal-open");
      }, 0);
    }

    Element.prototype.setAttribute = function (name, value) {
      const normalizedName = String(name).toLowerCase();
      const normalizedValue = String(value).toLowerCase();
      if (normalizedName === "aria-hidden" && normalizedValue === "true") {
        moveFocusBeforeAriaHidden(this);
      }
      const result = originalSetAttribute.apply(this, arguments);
      if (normalizedName === "aria-hidden" && isModalRoot(this)) {
        syncModalState(this);
      }
      return result;
    };

    Element.prototype.removeAttribute = function (name) {
      const normalizedName = String(name).toLowerCase();
      const result = originalRemoveAttribute.apply(this, arguments);
      if ((normalizedName === "aria-hidden" || normalizedName === "hidden") && isModalRoot(this)) {
        syncModalState(this);
      }
      return result;
    };

    document.addEventListener("pointerdown", function (event) {
      const target = event.target && event.target.nodeType === 1 ? event.target : null;
      if (!target) return;
      if (closestModal(target)) {
        rememberModalFocus(target);
      } else {
        rememberOutsideElement(target);
      }
    }, true);

    document.addEventListener("click", function (event) {
      const target = event.target && event.target.nodeType === 1 ? event.target : null;
      if (!target) return;
      const closeControl = target.closest("[data-modal-close], [data-close-modal], [data-cancel-modal], .modal-close, .close-modal, .cancel-button, .secondary-button[data-dismiss]");
      if (closeControl) {
        const modal = closestModal(closeControl);
        if (modal) closeModal(modal);
        return;
      }
      const modal = isModalRoot(target) ? target : null;
      if (modal && event.target === modal) closeModal(modal);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const modal = topVisibleModal();
      if (!modal) return;
      event.preventDefault();
      closeModal(modal);
    });

    document.addEventListener("focusin", function (event) {
      const target = event.target && event.target.nodeType === 1 ? event.target : null;
      if (!target) return;
      if (closestModal(target)) {
        rememberModalFocus(target);
      } else {
        rememberOutsideElement(target);
      }
    }, true);

    const observer = new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        const target = mutation.target;
        if (!isModalRoot(target)) return;
        if (mutation.attributeName === "class" || mutation.attributeName === "hidden" || mutation.attributeName === "style" || mutation.attributeName === "aria-hidden") {
          syncModalState(target);
        }
      });
    });

    function startObserver() {
      if (!document.body) return;
      observer.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "hidden", "style", "aria-hidden"]
      });
      document.querySelectorAll(modalRootSelector).forEach(syncModalState);
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", startObserver, { once: true });
    } else {
      startObserver();
    }

    window.SakamotoModalFocusManager = {
      rememberOpener: rememberOutsideElement,
      beforeHide: moveFocusOut,
      close: closeModal,
      sync: syncModalState,
      selector: modalRootSelector
    };
  }

  async function request(path, options) {
    const requestOptions = options || {};
    const isReportRequest = /^\/api\/(?:owner|manager)\/reports(?:\/|$)/i.test(path);
    const requestedTimeoutMs = isReportRequest ? REPORT_REQUEST_TIMEOUT_MS : Number(requestOptions.requestTimeoutMs);
    const timeoutMs = Number.isFinite(requestedTimeoutMs) && requestedTimeoutMs > 0
      ? requestedTimeoutMs
      : 0;
    const shouldMeasure = /^\/views\/(?:owner|manager)(?:\/|$)/i.test(String(window.location.pathname || ""));
    const isAuthorizationRequest = /^\/api\/(?:shared\/authorization\/(?:manager-override|offline-credential|offline-credentials\/validate)|cashier\/offline-approvals\/sync|cashier\/products\/sale\/[^/]+\/void|cashier\/shift-summary\/(?:authorize|report)|(?:cashier|owner|manager)\/reports\/receipts\/[^/]+\/refund-authorizations|(?:cashier|owner|manager)\/reports\/receipts\/[^/]+\/refunds)(?:[/?]|$)/i.test(path);
    // OAuth codes are single-use and may have already succeeded server-side if
    // a response was lost. Replaying the request can duplicate account work.
    const maxAttempts = 1;
    let lastError = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0) {
        await new Promise(resolve => setTimeout(resolve, Math.min(1000 * attempt, 3000)));
      }
      const timeoutController = timeoutMs ? new AbortController() : null;
      let timedOut = false;
      const timeoutId = timeoutController
        ? window.setTimeout(function () {
          timedOut = true;
          timeoutController.abort();
        }, timeoutMs)
        : null;
      let removeExternalAbortListener = null;
      if (timeoutController && requestOptions.signal) {
        const externalSignal = requestOptions.signal;
        const forwardAbort = function () { timeoutController.abort(); };
        if (externalSignal.aborted) {
          forwardAbort();
        } else {
          externalSignal.addEventListener("abort", forwardAbort, { once: true });
          removeExternalAbortListener = function () {
            externalSignal.removeEventListener("abort", forwardAbort);
          };
        }
      }
      const requestStartedAt = shouldMeasure ? performanceNow() : 0;
      let responseStatus = 0;
      let timingError = null;
      try {
        const fetchOptions = Object.assign({}, requestOptions, {
          headers: Object.assign({ "Content-Type": "application/json" }, authHeaders(), requestOptions.headers || {})
        });
        delete fetchOptions.requestTimeoutMs;
        if (timeoutController) fetchOptions.signal = timeoutController.signal;
        const response = await fetch(apiBase + path, fetchOptions);
        responseStatus = response.status;
        let rawText = "";
        let data = {};
        try {
          rawText = await response.text();
          data = rawText ? JSON.parse(rawText) : {};
        } catch (error) {
          data = {};
        }
        if (!response.ok) {
          if (data.code === "SESSION_LOCKED") {
            try { window.dispatchEvent(new CustomEvent("sakamoto:session-locked", { detail: data || {} })); } catch (error) {}
          }
          if (data.code === "BRANCH_SELECTION_REQUIRED") {
            try { window.location.replace("/views/cashier/select-branch.html"); } catch (error) {}
          }
          const httpError = new Error(data.message || fallbackErrorMessage(path, response));
          httpError.status = response.status;
          httpError.statusText = response.statusText;
          httpError.errorCode = data.errorCode || null;
          httpError.response = data;
          throw httpError;
        }
        if (isInventoryWrite(path, requestOptions.method)) notifyInventoryUpdated();
        if (isCategoryWrite(path, requestOptions.method)) notifyCategoryUpdated();
        return data;
      } catch (error) {
        const requestError = timedOut
          ? Object.assign(new Error(isReportRequest
            ? "Report request timed out after 45 seconds. Check the server/database connection and try again."
            : "Background request timed out after " + timeoutMs + "ms."), {
            code: isReportRequest ? "REPORT_REQUEST_TIMEOUT" : "API_REQUEST_TIMEOUT"
          })
          : error;
        timingError = requestError;
        responseStatus = Number(requestError && requestError.status || responseStatus || 0);
        if (isReportRequest) {
          console.error("[report-api] request_failed", {
            path: path,
            status: requestError && requestError.status || 0,
            code: requestError && requestError.code || "",
            message: requestError && requestError.message || "Unknown report request error."
          });
        }
        if (requestError && requestError.status) throw requestError;
        if (isAuthorizationRequest) {
          const authorizationError = new Error("Authorization could not be completed due to a system error. Please try again.");
          authorizationError.errorCode = "AUTH_SYSTEM_ERROR";
          throw authorizationError;
        }
        lastError = requestError;
      } finally {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        if (removeExternalAbortListener) removeExternalAbortListener();
        if (shouldMeasure) {
          reportApiTiming(path, requestOptions.method, responseStatus, performanceNow() - requestStartedAt, timingError);
        }
      }
    }
    throw lastError || new Error("Cannot connect to the POS server. It may be restarting — please wait a moment and try again.");

    let rawText = "";
    let data = {};
    try {
      rawText = await response.text();
      data = rawText ? JSON.parse(rawText) : {};
    } catch (error) {
      data = {};
    }

    if (!response.ok) {
      if (response.status === 423 || data.code === "SESSION_LOCKED") {
        try {
          window.dispatchEvent(new CustomEvent("sakamoto:session-locked", { detail: data || {} }));
        } catch (error) {}
      }
      if (response.status === 428 || data.code === "BRANCH_SELECTION_REQUIRED") {
        try {
          window.location.replace("/views/cashier/select-branch.html");
        } catch (error) {}
      }
      const error = new Error(data.message || fallbackErrorMessage(path, response));
      error.status = response.status;
      error.statusText = response.statusText;
      error.response = data;
      throw error;
    }
    if (isInventoryWrite(path, requestOptions.method)) notifyInventoryUpdated();
    if (isCategoryWrite(path, requestOptions.method)) notifyCategoryUpdated();
    return data;
  }

  async function streamRagQuestion(role, question, messages, onToken) {
    const assistantLabel = "Sakamoto AI";
    const controller = new AbortController();
    const timeoutId = window.setTimeout(function () { controller.abort(); }, 35000);
    let streamReply = "";
    try {
      const response = await fetch(apiBase + "/api/ai/" + role + "-rag/chat/stream", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, authHeaders()),
        body: JSON.stringify({ question: question, messages: messages || [] }),
        signal: controller.signal
      });
      if (!response.ok) {
        let errorData = {};
        try { errorData = await response.json(); } catch (_error) {}
        throw new Error(errorData.message || assistantLabel + " is temporarily unavailable. Please try again in a moment.");
      }
      if (!response.body || typeof response.body.getReader !== "function") {
        throw new Error(assistantLabel + " is temporarily unavailable. Please try again in a moment.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const result = { reply: "", sources: [], completed: false };
      const processEvent = function (eventText) {
        const eventName = (eventText.match(/^event:\s*(.+)$/m) || [])[1] || "";
        const dataText = (eventText.match(/^data:\s*(.+)$/m) || [])[1] || "";
        if (!dataText) return;
        let data;
        try { data = JSON.parse(dataText); } catch (_error) { return; }
        if (eventName === "token") {
          result.reply += String(data || "");
          streamReply = result.reply;
          if (typeof onToken === "function") onToken(result.reply);
        } else if (eventName === "sources") {
          result.sources = Array.isArray(data) ? data : [];
        } else if (eventName === "done") {
          result.reply = String(data.reply || result.reply);
          result.sources = Array.isArray(data.sources) ? data.sources : result.sources;
          result.completed = true;
        } else if (eventName === "error") {
          throw new Error(data.message || assistantLabel + " is temporarily unavailable. Please try again in a moment.");
        }
      };
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || "";
        events.forEach(processEvent);
      }
      buffer += decoder.decode();
      if (buffer.trim()) processEvent(buffer);
      if (!result.completed) throw new Error(assistantLabel + " is temporarily unavailable. Please try again in a moment.");
      if (!result.reply.trim()) throw new Error(assistantLabel + " is temporarily unavailable. Please try again in a moment.");
      return result;
    } catch (error) {
      if (error && error.name === "AbortError") throw new Error(assistantLabel + " is temporarily unavailable. Please try again in a moment.");
      // A stream can fail after the AI request succeeds (for example, when a
      // proxy or browser drops the SSE connection). Retry once through the
      // regular JSON endpoint so the user can still receive the answer.
      const fallbackController = new AbortController();
      const fallbackTimeoutId = window.setTimeout(function () { fallbackController.abort(); }, 35000);
      try {
        const fallbackResponse = await fetch(apiBase + "/api/ai/" + role + "-rag/chat", {
          method: "POST",
          headers: Object.assign({ "Content-Type": "application/json" }, authHeaders()),
          body: JSON.stringify({ question: question, messages: messages || [] }),
          signal: fallbackController.signal
        });
        let fallbackData = {};
        try { fallbackData = await fallbackResponse.json(); } catch (_error) {}
        if (!fallbackResponse.ok) {
          throw new Error(fallbackData.message || error.message || assistantLabel + " is temporarily unavailable. Please try again in a moment.");
        }
        const fallbackReply = String(fallbackData.reply || "").trim();
        if (!fallbackReply) throw error;
        if (typeof onToken === "function" && fallbackReply !== streamReply) onToken(fallbackReply);
        return { reply: fallbackReply, sources: Array.isArray(fallbackData.sources) ? fallbackData.sources : [] };
      } catch (fallbackError) {
        if (fallbackError && fallbackError.name === "AbortError") {
          throw new Error(assistantLabel + " is temporarily unavailable. Please try again in a moment.");
        }
        throw fallbackError;
      } finally {
        window.clearTimeout(fallbackTimeoutId);
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  function reportApiTiming(path, method, status, durationMs, error) {
    const detail = {
      path: String(path || "").split("?")[0]
        .replace(/\/(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[a-z]{1,8}-\d[\w-]*|[a-z0-9_-]{24,})(?=\/|$)/gi, "/:id"),
      method: String(method || "GET").toUpperCase(),
      status: Number(status || 0),
      durationMs: Math.round(durationMs * 100) / 100,
      error: error ? String(error.code || error.name || "RequestError") : ""
    };
    window.dispatchEvent(new CustomEvent("sakamoto:api-timing", { detail: detail }));
    if ((detail.status >= 400 || detail.error || detail.durationMs >= 250) &&
        typeof console.info === "function") {
      console.info("[POS API timing]", detail);
    }
  }

  function performanceNow() {
    return window.performance && typeof window.performance.now === "function"
      ? window.performance.now()
      : Date.now();
  }

  function streamEventRequest(path, handlers) {
    let stopped = false;
    let reconnectTimer = null;
    let stableConnectionTimer = null;
    let activeController = null;
    let retryCount = 0;
    const maxReconnectAttempts = 5;
    const streamHandlers = handlers || {};

    function close() {
      stopped = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (stableConnectionTimer) window.clearTimeout(stableConnectionTimer);
      if (activeController) activeController.abort();
    }

    function reconnect() {
      if (stopped) return;
      if (retryCount >= maxReconnectAttempts) {
        stopped = true;
        if (typeof streamHandlers.onError === "function") streamHandlers.onError(new Error("Notification stream stopped after repeated connection failures. Refresh to reconnect."));
        return;
      }
      const delayMs = Math.min(30000, 1000 * Math.pow(2, retryCount));
      retryCount += 1;
      reconnectTimer = window.setTimeout(connect, delayMs);
    }

    async function connect() {
      if (stopped) return;
      activeController = new AbortController();
      try {
        const response = await fetch(apiBase + path, {
          headers: authHeaders(),
          signal: activeController.signal
        });
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) stopped = true;
          throw new Error(fallbackErrorMessage(path, response));
        }
        if (stableConnectionTimer) window.clearTimeout(stableConnectionTimer);
        stableConnectionTimer = window.setTimeout(function () { retryCount = 0; }, 60000);
        if (typeof streamHandlers.onOpen === "function") streamHandlers.onOpen();
        await consumeEventStream(response.body, streamHandlers, function () { return stopped; });
      } catch (error) {
        if (!stopped && typeof streamHandlers.onError === "function") streamHandlers.onError(error);
      } finally {
        if (stableConnectionTimer) {
          window.clearTimeout(stableConnectionTimer);
          stableConnectionTimer = null;
        }
        activeController = null;
        if (!stopped) reconnect();
      }
    }

    connect();
    return { close };
  }

  async function consumeEventStream(body, handlers, isStopped) {
    if (!body || typeof body.getReader !== "function") throw new Error("Notification stream is not available in this browser.");
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!isStopped()) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || "";
        events.forEach(function (entry) {
          dispatchEventStreamEntry(entry, handlers);
        });
      }
      if (buffer.trim()) dispatchEventStreamEntry(buffer, handlers);
    } finally {
      try {
        reader.releaseLock();
      } catch (error) {}
    }
  }

  function dispatchEventStreamEntry(entry, handlers) {
    const lines = String(entry || "").split(/\r?\n/);
    let eventName = "message";
    const dataLines = [];
    lines.forEach(function (line) {
      if (line.indexOf("event:") === 0) eventName = line.slice(6).trim() || "message";
      if (line.indexOf("data:") === 0) dataLines.push(line.slice(5).trim());
    });
    const data = parseSseJson(dataLines.join("\n"));
    if (typeof handlers.onEvent === "function") handlers.onEvent(eventName, data);
    if (eventName === "ready" && typeof handlers.onReady === "function") handlers.onReady(data);
    if (eventName === "notification" && typeof handlers.onNotification === "function") handlers.onNotification(data);
    if (eventName === "unread-count" && typeof handlers.onUnreadCount === "function") handlers.onUnreadCount(data);
    if (eventName === "heartbeat" && typeof handlers.onHeartbeat === "function") handlers.onHeartbeat(data);
  }

  async function download(path, options) {
    const requestOptions = options || {};
    const headers = Object.assign(
      {},
      requestOptions.body ? { "Content-Type": "application/json" } : {},
      authHeaders(),
      requestOptions.headers || {}
    );
    let response;
    try {
      response = await fetch(apiBase + path, {
        method: requestOptions.method || "GET",
        headers,
        body: requestOptions.body,
        cache: "no-store"
      });
    } catch (error) {
      throw new Error("Cannot connect to the POS server. Start the backend with npm start, then open the app from the server IP on port 3000 instead of file://.");
    }
    if (!response.ok) {
      let errorMessage = "Unable to download file.";
      try {
        const result = await response.json();
        errorMessage = result.message || errorMessage;
      } catch (error) {}
      throw new Error(errorMessage);
    }
    const disposition = response.headers.get("Content-Disposition") || "";
    const filenameMatch = disposition.match(/filename=\"?([^\";]+)\"?/i);
    const filename = filenameMatch ? filenameMatch[1] : "download.pdf";
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return { filename, size: blob.size };
  }

  function queryString(params) {
    const entries = Object.keys(params || {}).filter(function (key) {
      return params[key] !== undefined && params[key] !== null && String(params[key]).trim() !== "";
    }).map(function (key) {
      return encodeURIComponent(key) + "=" + encodeURIComponent(params[key]);
    });
    return entries.length ? "?" + entries.join("&") : "";
  }

  function getRoleBase() {
    const path = window.location.pathname.toLowerCase();
    if (path.includes("/manager/")) return "/api/manager";
    if (path.includes("/cashier/")) return "/api/cashier";
    return "/api/owner";
  }

  function resolveApiBase() {
    if (window.location.protocol === "file:") return "";
    const hostname = String(window.location.hostname || "");
    const port = String(window.location.port || "");
    const apachePort = !port || port === "80" || port === "8080";
    if (apachePort && /\/capstone\//i.test(window.location.pathname)) {
      const host = backendHost(hostname);
      return host ? window.location.protocol + "//" + host + ":3000" : "";
    }
    return "";
  }

  function backendHost(hostname) {
    return hostname.includes(":") && hostname.charAt(0) !== "[" ? "[" + hostname + "]" : hostname;
  }

  function saveSession(result, remember) {
    if (!result || !result.token) return;
    const storage = remember ? window.localStorage : window.sessionStorage;
    const otherStorage = remember ? window.sessionStorage : window.localStorage;
    try {
      storage.setItem("sakamotoAuthToken", result.token);
      storage.setItem("sakamotoUser", JSON.stringify(result.user || null));
      otherStorage.removeItem("sakamotoAuthToken");
      otherStorage.removeItem("sakamotoUser");
    } catch (error) {}
  }

  function shouldRememberSession(options) {
    return Boolean(options && options.remember) || isInstalledPwa();
  }

  function isInstalledPwa() {
    try {
      return Boolean(
        window.matchMedia && window.matchMedia("(display-mode: standalone)").matches
      ) || navigator.standalone === true;
    } catch (error) {
      return false;
    }
  }

  function saveUser(user) {
    if (!user) return;
    try {
      const value = JSON.stringify(user);
      if (window.localStorage.getItem("sakamotoAuthToken")) window.localStorage.setItem("sakamotoUser", value);
      if (window.sessionStorage.getItem("sakamotoAuthToken")) window.sessionStorage.setItem("sakamotoUser", value);
    } catch (error) {}
  }

  function isRememberedSession() {
    try {
      return Boolean(window.localStorage.getItem("sakamotoAuthToken"));
    } catch (error) {
      return false;
    }
  }

  function authHeaders() {
    try {
      const token = window.localStorage.getItem("sakamotoAuthToken") || window.sessionStorage.getItem("sakamotoAuthToken");
      return token ? { Authorization: "Bearer " + token } : {};
    } catch (error) {
      return {};
    }
  }

  function fallbackErrorMessage(path, response) {
    if (response.status === 404 && String(path || "").startsWith("/api/auth/")) {
      return "Authentication route is not available. Restart the POS server and try again.";
    }
    return "Request failed (" + response.status + " " + response.statusText + ").";
  }

  function isInventoryWrite(path, method) {
    const requestMethod = String(method || "GET").toUpperCase();
    if (requestMethod === "GET") return false;
    return path.includes("/inventory/") || path.includes("/inventory-alerts/dispositions") ||
      path.includes("/products") || path.includes("/sale") || path.includes("/refund");
  }

  function isCategoryWrite(path, method) {
    const requestMethod = String(method || "GET").toUpperCase();
    return requestMethod !== "GET" && path.includes("/products/categories");
  }

  function notifyInventoryUpdated() {
    const updatedAt = String(Date.now());
    try {
      window.localStorage.setItem("sakamotoInventoryUpdatedAt", updatedAt);
      window.dispatchEvent(new CustomEvent("sakamoto:inventory-updated", { detail: { updatedAt: updatedAt } }));
    } catch (error) {}
  }

  function notifyCategoryUpdated() {
    const updatedAt = String(Date.now());
    try {
      window.localStorage.setItem("sakamotoCategoriesUpdatedAt", updatedAt);
      window.dispatchEvent(new CustomEvent("sakamoto:categories-updated", { detail: { updatedAt: updatedAt } }));
    } catch (error) {}
  }

  function notifyBranchListChanged() {
    try {
      window.localStorage.setItem("sakamotoStoresUpdatedAt", String(Date.now()));
    } catch (error) {}
    window.dispatchEvent(new CustomEvent("sakamoto:stores-changed"));
  }

  function notifyEmployeeListChanged() {
    try {
      window.localStorage.setItem("sakamotoEmployeesUpdatedAt", String(Date.now()));
    } catch (error) {}
    window.dispatchEvent(new CustomEvent("sakamoto:employees-changed"));
  }

  function notifyRedemptionsUpdated() {
    try {
      window.localStorage.setItem("sakamotoRedemptionsUpdatedAt", String(Date.now()));
    } catch (error) {}
    window.dispatchEvent(new CustomEvent("sakamoto:redemptions-updated"));
  }

  function startInventorySyncPolling() {
    if (isAuthPage()) return;

    let previousVersion = "";
    let polling = false;

    async function poll() {
      if (polling || document.hidden || !authHeaders().Authorization) return;
      polling = true;
      try {
        const result = await request("/api/shared/products/inventory-sync-state", {
          requestTimeoutMs: BACKGROUND_REQUEST_TIMEOUT_MS
        });
        const version = String(result.version || "0");
        if (previousVersion && version !== previousVersion) notifyInventoryUpdated();
        previousVersion = version;
      } catch (error) {
      } finally {
        polling = false;
      }
    }

    window.setInterval(poll, 10000);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) poll();
    });
    poll();
  }

  function persistInstalledAppSession() {
    if (isAuthPage() || !isInstalledPwa() || !authHeaders().Authorization) return;
    request("/api/auth/session-status?remember=1").catch(function () {});
  }

  function isAuthPage() {
    return /\/views\/auth\/|\/login(?:$|[?#])/i.test(String(window.location.pathname || ""));
  }

  persistInstalledAppSession();
  startInventorySyncPolling();

})();
