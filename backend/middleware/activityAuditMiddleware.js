"use strict";

const crypto = require("crypto");
const { beginActivityLog, completeActivityLog } = require("../services/activityLogService");

const detailKeys = new Set([
  "storeid", "store_id", "branchid", "branch_id", "storeids", "store_ids", "branchids", "branch_ids",
  "sourcestoreid", "source_store_id", "destinationstoreid", "destination_store_id",
  "requestingstoreid", "requesting_store_id", "productid", "product_id", "categoryid", "category_id",
  "supplierid", "supplier_id", "status", "counttype", "count_type", "quantity", "totalamount",
  "total_amount", "discountamount", "discount_amount", "discountid", "discount_id", "discountname",
  "discount_name", "reason", "section", "format", "reportkey", "report_key", "transactionidentifier",
  "transaction_identifier", "receiptnumber", "receipt_number", "ordernumber", "order_number",
  "countnumber", "count_number", "statusremarks", "status_remarks", "rejectionreason", "rejection_reason",
  "fromdate", "from_date", "todate", "to_date", "points", "adjustment", "adjustmentdirection",
  "adjustment_direction", "adjustmenttype", "adjustment_type", "paymentmethod", "payment_method",
  "itemcount", "item_count", "type", "settings", "receiptprofile", "receipt_profile",
  "receiptsettings", "receipt_settings", "receiptprofiles", "receipt_profiles", "branchprofiles",
  "branch_profiles", "branchsettings", "branch_settings", "storesettings", "store_settings",
  "businessname", "store_name", "taxrate", "tax_rate", "vatrate", "vat_rate", "taxenabled",
  "tax_enabled", "vatenabled", "vat_enabled", "showtinonreceipt", "show_vat_breakdown",
  "showcashiername", "showloyaltypoints", "receiptretentionmonths", "receipt_retention_months",
  "requiremanageroverridevoids", "requiremanageroverriderefunds", "requiremanageroverridediscounts",
  "sessiontimeout", "session_timeout", "headertext", "footer_message", "thankyoumessage",
  "returnpolicytext", "qrcodelabel", "showvatbreakdown", "showcashiername", "showloyaltypoints",
  "businessname", "address", "contactnumber",
  "showtinonreceipt", "thank_you_message", "return_policy_text", "name", "storename",
  "branchname", "description", "city", "province", "postalcode", "postal_code", "productname",
  "category", "price", "cost", "productcode", "product_code", "sku", "barcode", "isavailable",
  "is_available", "availableallstores", "available_all_stores", "trackstock", "track_stock",
  "instock", "in_stock", "lowstock", "low_stock", "optimalstock", "optimal_stock", "stockunit",
  "stock_unit", "suppliername", "supplier_name", "ordernumber", "order_number", "expecteddeliverydate",
  "expected_delivery_date", "items", "itemid", "item_id", "itemname", "item_name", "refundamount",
  "refund_amount", "amount", "customeraccountid", "customer_account_id", "customerid", "customer_id",
  "selecteddiscountid", "selected_discount_id", "discountvalue", "discount_value", "amountpaid",
  "amount_paid", "amountreceived", "amount_received", "stockbefore", "stock_before", "stockafter",
  "stock_after", "previouspoints", "previous_points", "newpoints", "new_points", "pointsbalance",
  "points_balance", "pointsearned", "points_earned", "startdate",
  "start_date", "enddate", "end_date", "starthour", "start_hour", "endhour", "end_hour",
  "employeeid", "employee_id", "ids", "transferorderids", "transfer_order_ids", "identifiers",
  "supplierids", "supplier_ids", "amountspent", "amount_spent", "previousbalance",
  "previous_balance", "balanceafter", "balance_after", "reportfilters", "report_filters",
  "manualpurchaselist", "manual_purchase_list", "manualpurchaselistgroup",
  "manual_purchase_list_group", "listid", "list_id", "purchaselistid",
  "purchase_list_id", "groupid", "group_id", "groupnumber", "group_number",
  "purchasenumber", "purchase_number", "purchasedate", "purchase_date",
  "merchantname", "merchant_name", "receiptreference", "receipt_reference",
  "subtotal", "notes", "sellingprice", "selling_price", "linetotal", "line_total",
  "expirationdate", "expiration_date", "plannedquantity", "planned_quantity",
  "id", "listnumber", "list_number"
]);

async function activityAuditMiddleware(req, res, next) {
  const event = classifyActivity(req);
  if (!event) return next();

  const branchIds = collectBranchIds(req, event);
  try {
    const pending = await beginActivityLog({
      requestId: createAuditRequestId(req),
      actor: req.user || event.actor || null,
      module: event.module,
      action: event.action,
      recordType: event.recordType,
      recordId: event.recordId || (event.recordIds || []).join(",") || findRecordId(req.body) || "",
      recordIds: event.recordIds,
      snapshot: event.snapshot,
      scope: event.isGlobal ? "global" : event.scope,
      isGlobal: event.isGlobal,
      branchIds,
      method: req.method,
      path: String(req.originalUrl || req.url || "").split("?")[0],
      summary: event.summary,
      requestData: captureDetails(req.body),
      detail: event.detail,
      ipAddress: requestIp(req),
      userAgent: req.get("user-agent")
    });
    const auditBranchIds = pending.branchIds || branchIds;

    let finalized = false;
    let sending = false;
    const originalJson = res.json;
    const originalSend = res.send;
    const startFinalization = function (body) {
      if (finalized) return Promise.resolve();
      finalized = true;
      const responseBody = body && typeof body === "object" ? body : null;
      const reportedFailure = responseBody && (responseBody.ok === false || responseBody.success === false);
      const shiftAuthorization = event.recordType === "shift summary authorization" &&
        responseBody && responseBody.authorization;
      const authorizationDetails = shiftAuthorization ? {
        cashierName: shiftAuthorization.cashierName || "",
        cashierId: shiftAuthorization.cashierId || null,
        branchName: shiftAuthorization.branchName || "",
        branchId: shiftAuthorization.branchId || null,
        shiftStartTime: shiftAuthorization.shiftStartTime || null,
        shiftEndTime: shiftAuthorization.shiftEndTime || null
      } : null;
      const outcome = {
        status: res.statusCode >= 200 && res.statusCode < 400 && !reportedFailure ? "success" : "failed",
        recordId: event.recordId || (event.recordIds || []).join(",") || findRecordId(responseBody) || "",
        branchIds: outputBranchIds(auditBranchIds, event, responseBody, pending.scope),
        initialBranchIds: auditBranchIds,
        initialBranchNames: pending.branchNames,
        scope: pending.scope || (event.isGlobal ? "global" : event.scope),
        summary: outcomeSummary(event, responseBody),
        after: captureDetails(responseBody),
        detail: authorizationDetails
          ? Object.assign({}, event.detail || {}, authorizationDetails)
          : mergeDetails(captureDetails(req.body), event.detail),
        snapshot: event.snapshot,
        actor: responseActor(responseBody)
      };
      return completeActivityLog(pending.id, outcome).catch(function (error) {
        console.error("[activity-logs] Unable to finalize operation audit record.", {
          logId: pending.id,
          message: error && error.message || String(error)
        });
      });
    };

    res.json = function (body) {
      if (sending) return originalJson.call(this, body);
      sending = true;
      return startFinalization(body).then(function () {
        return originalJson.call(res, body);
      });
    };
    res.send = function (body) {
      if (sending) return originalSend.call(this, body);
      sending = true;
      return startFinalization(body).then(function () {
        return originalSend.call(res, body);
      });
    };
    res.once("finish", function () {
      if (finalized) return;
      startFinalization(null);
    });
    next();
  } catch (error) {
    next(error);
  }
}

function createAuditRequestId(req) {
  const body = req.body || {};
  const idempotencyKey = req.get("idempotency-key") ||
    body.idempotencyKey || body.idempotency_key ||
    body.clientTransactionId || body.client_transaction_id;
  if (!idempotencyKey) return "";
  const source = [
    String(req.method || "").toUpperCase(),
    String(req.originalUrl || req.url || "").split("?")[0],
    String(req.user && req.user.id || ""),
    String(idempotencyKey)
  ].join("\n");
  const hash = crypto.createHash("sha256").update(source).digest("hex").slice(0, 32).split("");
  hash[12] = "5";
  hash[16] = "a";
  const value = hash.join("");
  return value.slice(0, 8) + "-" + value.slice(8, 12) + "-" + value.slice(12, 16) + "-" +
    value.slice(16, 20) + "-" + value.slice(20);
}

function classifyActivity(req) {
  const method = String(req.method || "").toUpperCase();
  const path = String(req.originalUrl || req.url || "").split("?")[0].replace(/\/+$/, "") || "/";
  const body = req.body || {};
  const params = req.params || {};
  let match;
  const event = function (module, action, recordType, summary, options) {
    const settings = options || {};
    return {
      module,
      action,
      recordType,
      summary,
      scope: settings.scope || "",
      isGlobal: Boolean(settings.isGlobal),
      recordId: settings.recordId || params.id || params.identifier || params.number || routeRecordId(path, recordType) || "",
      snapshot: settings.snapshot || snapshotFor(recordType),
      detail: settings.detail || null,
      recordIds: settings.recordIds || [],
      actor: settings.actor || null
    };
  };
  const branchSettings = { scope: "branch" };

  if (path === "/api/shared/stores/bulk-delete" && ["POST", "DELETE"].includes(method)) {
    return event("Branch Management", "Bulk delete branches", "store", "Bulk deleted branches", {
      scope: "multi_branch", recordIds: Array.isArray(body.ids) ? body.ids : []
    });
  }
  if (path === "/api/shared/stores" && method === "POST") {
    return event("Branch Management", "Create branch", "store", "Created a branch", branchSettings);
  }
  match = path.match(/^\/api\/shared\/stores\/(\d+)$/);
  if (match && method === "PUT") {
    return event("Branch Management", "Update branch information", "store", "Updated branch information", {
      scope: "branch", recordId: match[1], snapshot: { table: "stores" }
    });
  }
  if (match && method === "DELETE") {
    return event("Branch Management", "Delete branch", "store", "Deleted a branch", {
      scope: "branch", recordId: match[1], snapshot: { table: "stores" }
    });
  }
  if (path.startsWith("/api/shared/store-configuration/") && method === "PUT") {
    const section = path.split("/").pop();
    const settings = body.settings && typeof body.settings === "object" ? body.settings : body;
    const branchIds = configurationBranchIds(settings);
    const hasStoreId = Boolean(settings.storeId || settings.store_id || settings.branchId || settings.branch_id);
    return event("Branch Management", "Update branch configuration", "store configuration", "Updated branch configuration", {
      scope: branchIds.length > 1 ? "multi_branch" : "branch",
      isGlobal: !branchIds.length && !hasStoreId,
      detail: { section }
    });
  }
  if (path === "/api/shared/security-settings" && method === "PUT") {
    return event("Branch Management", "Update global POS security settings", "security settings", "Updated global POS security settings", {
      isGlobal: true,
      detail: { section: "global POS security" }
    });
  }

  if (/\/purchase-orders(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    if (/\/duplicate$/.test(path)) return event("Purchasing Management", "Duplicate purchase order", "purchase order", "Duplicated a purchase order", branchSettings);
    if (/\/send$/.test(path)) return event("Purchasing Management", "Send purchase order via email", "purchase order", "Sent a purchase order via email", branchSettings);
    if (/\/receive$/.test(path)) return event("Purchasing Management", "Receive purchase order", "purchase order", "Received a purchase order", branchSettings);
    if (/\/cancel(?:-remaining)?$/.test(path)) return event("Purchasing Management", "Cancel purchase order", "purchase order", "Cancelled a purchase order", branchSettings);
    if (method === "POST" && /\/purchase-orders$/.test(path)) return event("Purchasing Management", "Create purchase order", "purchase order", "Created a purchase order", branchSettings);
    return event("Purchasing Management", "Update purchase order", "purchase order", "Updated a purchase order", branchSettings);
  }
  if (/\/manual-purchases$/.test(path) && method === "POST") {
    return event("Purchasing Management", "Create manual purchase", "manual purchase", "Created a manual purchase", branchSettings);
  }
  if (/\/manual-purchase-lists(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const action = method === "POST" && !(body.id || body.listId || body.list_id)
      ? "Create purchase list" : "Update purchase list";
    return event("Purchasing Management", action, "purchase list", action, branchSettings);
  }
  if (/\/manual-purchase-list-groups$/.test(path) && method === "POST") {
    const updating = Boolean(body.id || body.groupId || body.group_id);
    const action = updating ? "Update purchase list group" : "Create purchase list group";
    return event("Purchasing Management", action, "purchase list group", action, branchSettings);
  }
  if (/\/supplier-return-claims(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    if (/\/complete$/.test(path)) return event("Purchasing Management", "Complete supplier return", "supplier return", "Completed a supplier return", branchSettings);
    if (/\/supplier-return-claims$/.test(path)) return event("Purchasing Management", "Create supplier return", "supplier return", "Created a supplier return", branchSettings);
    return event("Purchasing Management", "Update supplier return", "supplier return", "Updated a supplier return", branchSettings);
  }

  if (/\/counts(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    if (/\/items\/[^/]+$/.test(path)) return event("Inventory Management", "Remove item from inventory count", "inventory count", "Removed an item from an inventory count", branchSettings);
    if (/\/complete$/.test(path)) return event("Inventory Management", "Complete inventory count", "inventory count", "Completed an inventory count", branchSettings);
    if (/\/counts$/.test(path) && method === "POST") return event("Inventory Management", "Create inventory count", "inventory count", "Created an inventory count", branchSettings);
    return event("Inventory Management", "Update inventory count", "inventory count", "Updated an inventory count", branchSettings);
  }
  if (/\/stock-adjustments$/.test(path) && method === "POST") {
    return event("Inventory Management", "Create stock adjustment", "stock adjustment", "Created a stock adjustment", branchSettings);
  }
  if (/\/inventory-alerts\/dispositions$/.test(path) && method === "POST") {
    return event("Inventory Management", "Record damage/missing stock disposition", "inventory disposition", "Recorded a damage or missing stock disposition", branchSettings);
  }
  if (/\/transfer-requests(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const requestedStatus = String(body.status || body.decision || "").toLowerCase();
    if (/\/status$/.test(path)) {
      const action = requestedStatus === "approved" || requestedStatus === "approve" ? "Approve transfer request"
        : requestedStatus === "rejected" || requestedStatus === "reject" ? "Reject transfer request" : "Update transfer request status";
      return event("Inventory Management", action, "transfer request", action, { scope: "multi_branch" });
    }
    return event("Inventory Management", "Create transfer request", "transfer request", "Created a transfer request", { scope: "multi_branch" });
  }
  if (/\/transfer-orders(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    if (/\/receive$/.test(path)) return event("Inventory Management", "Receive transfer order", "transfer order", "Received a transfer order", { scope: "multi_branch" });
    if (/\/cancel$/.test(path)) return event("Inventory Management", "Cancel transfer order", "transfer order", "Cancelled a transfer order", { scope: "multi_branch" });
    if (/\/exceptions\/[^/]+\/resolve$/.test(path)) return event("Inventory Management", "Resolve transfer exceptions", "transfer order", "Resolved transfer exceptions", { scope: "multi_branch" });
    if (/\/status$/.test(path)) return event("Inventory Management", "Update transfer order status", "transfer order", "Updated transfer order status", { scope: "multi_branch" });
    if (/\/transfer-orders$/.test(path) && method === "DELETE") return event("Inventory Management", "Delete transfer order", "transfer order", "Deleted transfer order", {
      scope: "multi_branch",
      recordIds: Array.isArray(body.ids) ? body.ids : [],
      snapshot: { table: "transfer_orders", branchColumns: ["source_store_id", "destination_store_id"] }
    });
    if (/\/transfer-orders$/.test(path)) return event("Inventory Management", "Create transfer order", "transfer order", "Created transfer order", { scope: "multi_branch" });
  }
  if (/\/suppliers(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    if (/\/status$/.test(path)) return event("Supplier Management", "Change supplier status", "supplier", "Changed supplier status", {
      isGlobal: true,
      recordIds: Array.isArray(body.ids) ? body.ids : [],
      snapshot: { table: "suppliers" }
    });
    if (/\/suppliers$/.test(path) && method === "POST") return event("Supplier Management", "Create supplier", "supplier", "Created a supplier", { isGlobal: true });
    if (method === "DELETE") return event("Supplier Management", "Delete supplier", "supplier", "Deleted a supplier", { isGlobal: true });
    return event("Supplier Management", "Update supplier", "supplier", "Updated a supplier", { isGlobal: true });
  }

  if (/\/categories(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const action = method === "POST" ? "Create product category" : method === "DELETE" ? "Delete product category" : "Update product category";
    return event("Product Management", action, "product category", action, { isGlobal: true });
  }
  if (/\/products(?:\/|$)/.test(path) && ["POST", "PUT", "PATCH", "DELETE"].includes(method) &&
      !/\/(image|barcodes\/reserve|similar|sale)(?:\/|$)/.test(path)) {
    const storeId = req.query && (req.query.storeId || req.query.store_id) || body.storeId || body.store_id;
    const allStores = body.availableAllStores === undefined ? body.available_all_stores : body.availableAllStores;
    const global = allStores === true || allStores === 1 || String(allStores || "").toLowerCase() === "true";
    const action = method === "POST" ? "Create product"
      : method === "DELETE" && storeId ? "Delete product from branch"
        : method === "DELETE" ? "Delete product" : "Update product";
    return event("Product Management", action, "product", action, {
      scope: global ? "global" : branchSettings.scope,
      isGlobal: global,
      detail: storeId ? { storeId: storeId } : null
    });
  }

  if (path === "/api/cashier/products/sale" && method === "POST") {
    const discountUsed = Number(body.discountAmount || body.discount_amount || body.discount || 0) > 0 ||
      Boolean(body.discountId || body.discount_id || body.selectedDiscountId || body.selected_discount_id);
    return event("POS & Sales", discountUsed ? "Complete sale (discount used)" : "Complete sale", "sale",
      discountUsed ? "Completed a sale with a discount" : "Completed a sale", branchSettings);
  }
  if ((match = path.match(/^\/api\/cashier\/products\/sale\/([^/]+)\/void$/)) && method === "POST") {
    return event("POS & Sales", "Void sale", "sale", "Voided a sale", { scope: "branch", recordId: decodeURIComponent(match[1]) });
  }
  if (path === "/api/cashier/hold-transactions" && method === "POST") {
    return event("POS & Sales", "Hold transaction", "held transaction", "Held a transaction", branchSettings);
  }
  if ((match = path.match(/^\/api\/cashier\/hold-transactions\/([^/]+)\/resume$/)) && method === "POST") {
    return event("POS & Sales", "Resume held transaction", "held transaction", "Resumed a held transaction", { scope: "branch", recordId: decodeURIComponent(match[1]) });
  }
  if ((match = path.match(/^\/api\/cashier\/hold-transactions\/([^/]+)$/)) && method === "DELETE") {
    return event("POS & Sales", "Delete held transaction", "held transaction", "Deleted a held transaction", { scope: "branch", recordId: decodeURIComponent(match[1]) });
  }
  if (/\/receipts\/[^/]+\/refund-authorizations$/.test(path) && method === "POST") {
    return event("Refund & Receipt Management", "Authorize refund", "refund", "Authorized a refund", branchSettings);
  }
  if (/\/receipts\/[^/]+\/refunds$/.test(path) && method === "POST") {
    return event("Refund & Receipt Management", "Process refund", "refund", "Processed a refund", branchSettings);
  }
  if (/\/receipts\/[^/]+\/reprints$/.test(path) && method === "POST") {
    return event("Refund & Receipt Management", "Reprint receipt", "receipt", "Reprinted a receipt", branchSettings);
  }
  if (/\/point-adjustments$/.test(path) && method === "POST") {
    const adjustmentType = String(body.adjustmentType || body.adjustment_type || "").toLowerCase();
    const deduct = adjustmentType === "deduct";
    return event("Loyalty Management", deduct ? "Manually deduct customer points" : "Manually add customer points",
      "loyalty points", deduct ? "Deducted customer loyalty points" : "Added customer loyalty points", branchSettings);
  }
  if (/\/loyalty\/earn$/.test(path) && method === "POST") {
    return event("Loyalty Management", "Award loyalty points", "loyalty points", "Awarded loyalty points", branchSettings);
  }
  if (/\/loyalty\/(?:redeem|reward-finalize)$/.test(path) && method === "POST") {
    return event("Loyalty Management", "Customer reward redemption", "loyalty reward", "Redeemed a customer reward", branchSettings);
  }
  if (/^\/api\/customer\/rewards\/[^/]+\/redeem$/.test(path) && method === "POST") {
    return event("Loyalty Management", "Customer reward redemption", "loyalty reward", "Redeemed a customer reward", { isGlobal: true });
  }
  if (path === "/api/cashier/shift-summary/authorize" && method === "POST") {
    return event("Cashier Operations", "Authorize Shift Summary access", "shift summary authorization",
      "Authorized access to Shift Summary", branchSettings);
  }

  if (path === "/api/auth/customer-register/verify-otp" && method === "POST") {
    return event("Customer Accounts", "Customer registration", "customer account", "Registered a customer account", {
      actor: { role: "public" }, isGlobal: true
    });
  }
  if (path === "/api/auth/customer-google/complete-registration" && method === "POST") {
    return event("Customer Accounts", "Customer registration", "customer account", "Registered a customer account", {
      actor: { role: "public" }, isGlobal: true
    });
  }
  if (path === "/api/auth/activate-account" && method === "POST") {
    return event("Customer Accounts", "Customer account activation", "customer account", "Activated a customer account", {
      actor: { role: "public" }, isGlobal: true
    });
  }
  if (path === "/api/auth/reset-password" && method === "POST") {
    return event("Customer Accounts", "Password reset", "customer account", "Reset a customer account password", {
      actor: { role: "public" }, isGlobal: true
    });
  }

  if (/\/notifications\/(?:email-preferences|reports\/email-preferences|module-preferences)$/.test(path) && method === "PUT") {
    return event("Notifications & Reports", "Update notification preferences", "notification preferences", "Updated notification preferences", {
      isGlobal: true
    });
  }
  if (/\/notifications\/reports\/[^/]+\/send$/.test(path) && method === "POST") {
    return event("Notifications & Reports", "Send report email", "report email", "Sent a report email", branchSettings);
  }
  if (/\/notifications\/[^/]+\/send-email$/.test(path) && method === "POST") {
    return event("Notifications & Reports", "Send notification email", "notification email", "Sent a notification email", branchSettings);
  }
  if (/\/notifications\/read-all$/.test(path) && method === "POST") {
    return event("Notifications & Reports", "Mark all notifications as read", "notifications", "Marked all notifications as read", { isGlobal: true });
  }
  if (/\/notifications\/(?:[^/]+\/read|inventory-badges\/[^/]+\/read)$/.test(path) && method === "POST") {
    return event("Notifications & Reports", "Mark notification as read", "notification", "Marked a notification as read", { isGlobal: true });
  }
  if (/\/reports\/receiving-reports\/pdf$/.test(path) && method === "POST") {
    return event("Notifications & Reports", "Export report", "report", "Exported a receiving report", {
      scope: "branch",
      recordIds: Array.isArray(body.identifiers) ? body.identifiers : []
    });
  }
  if (path === "/api/ai/sales-summary/chat" && method === "POST" && body.reportFilters) {
    return event("Notifications & Reports", "Generate AI report", "AI report", "Generated an AI report", branchSettings);
  }
  return null;
}

function collectBranchIds(req, event) {
  const ids = [];
  if (event.scope === "global" || event.isGlobal) return ids;
  const add = function (value) {
    if (Array.isArray(value)) return value.forEach(add);
    if (value && typeof value === "object") {
      if (value.id !== undefined) add(value.id);
      else if (value.storeId !== undefined || value.store_id !== undefined) add(value.storeId || value.store_id);
      return;
    }
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
  };
  const candidates = [
    "storeId", "store_id", "branchId", "branch_id", "sourceStoreId", "source_store_id",
    "destinationStoreId", "destination_store_id", "requestingStoreId", "requesting_store_id",
    "storeIds", "store_ids", "branchIds", "branch_ids", "affectedStoreIds", "affected_store_ids"
  ];
  const candidateSet = new Set(candidates);
  const branchProfileMaps = new Set(["branchProfiles", "branch_profiles", "branchSettings", "branch_settings", "storeProfiles", "store_profiles", "storeSettings", "store_settings", "receiptProfiles", "receipt_profiles", "branchReceiptProfiles", "branch_receipt_profiles"]);
  const walk = function (source, depth) {
    if (!source || typeof source !== "object" || depth > 4) return;
    if (Array.isArray(source)) return source.forEach(function (item) { walk(item, depth + 1); });
    Object.keys(source).forEach(function (key) {
      if (candidateSet.has(key)) add(source[key]);
      else if (branchProfileMaps.has(key)) {
        Object.keys(source[key] || {}).forEach(add);
        walk(source[key], depth + 1);
      }
      else if (source[key] && typeof source[key] === "object") walk(source[key], depth + 1);
    });
  };
  walk(req.body || {}, 0);
  walk(req.query || {}, 0);
  const path = String(req.originalUrl || "").split("?")[0];
  if (/\/api\/shared\/stores\/bulk-delete$/.test(path)) add(req.body && req.body.ids);
  if (/\/api\/shared\/stores\/\d+$/.test(path)) add(path.split("/").pop());
  if (event.scope !== "global" && !ids.length &&
      !(event.snapshot && Array.isArray(event.snapshot.branchColumns)) &&
      !(event.recordType === "store" && event.action === "Create branch")) {
    const user = req.user || {};
    add(user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id);
  }
  return ids;
}

function configurationBranchIds(settings) {
  const ids = [];
  const add = function (value) {
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
  };
  [
    "branchProfiles", "branch_profiles", "storeProfiles", "store_profiles", "receiptProfiles",
    "receipt_profiles", "branchReceiptProfiles", "branch_receipt_profiles", "branchSettings",
    "branch_settings", "storeSettings", "store_settings"
  ].forEach(function (key) {
    const profileMap = settings[key];
    if (!profileMap || typeof profileMap !== "object" || Array.isArray(profileMap)) return;
    Object.keys(profileMap).forEach(add);
  });
  add(settings.storeId || settings.store_id || settings.branchId || settings.branch_id);
  return ids;
}

function routeRecordId(path, recordType) {
  if (recordType === "product category" && !/\/categories\/[^/]+$/.test(path)) return "";
  const patterns = [
    /\/rewards\/([^/]+)\/redeem/,
    /\/notifications\/([^/]+)\/(?:read|send-email)$/,
    /\/point-adjustments\/([^/]+)/,
    /\/purchase-orders\/([^/]+)/,
    /\/notifications\/reports\/([^/]+)\/send$/,
    /\/manual-purchase-lists\/([^/]+)/,
    /\/counts\/([^/]+)/,
    /\/transfer-requests\/([^/]+)/,
    /\/transfer-orders\/([^/]+)/,
    /\/supplier-return-claims\/([^/]+)/,
    /\/categories\/([^/]+)/,
    /\/suppliers\/([^/]+)/,
    /\/products\/([^/]+)/,
    /\/sale\/([^/]+)/,
    /\/hold-transactions\/([^/]+)/,
    /\/receipts\/([^/]+)/
  ];
  for (let index = 0; index < patterns.length; index += 1) {
    const match = path.match(patterns[index]);
    if (match && !["status", "bulk-delete"].includes(match[1])) return decodeURIComponent(match[1]);
  }
  if (recordType === "shift summary" || recordType === "shift summary report") return "";
  return "";
}

function snapshotFor(recordType) {
  const manualPurchaseSnapshot = {
    table: "manual_purchases",
    branchColumns: ["store_id"]
  };
  const snapshots = {
    store: { table: "stores" },
    product: { table: "products", branchColumns: ["__branch_ids"] },
    "product category": { table: "categories" },
    supplier: { table: "suppliers" },
    "purchase order": { table: "purchase_orders", branchColumns: ["store_id"] },
    "manual purchase": manualPurchaseSnapshot,
    "purchase list": manualPurchaseSnapshot,
    "inventory count": { table: "inventory_counts", keyColumn: "count_number", branchColumns: ["store_id"] },
    "transfer request": { table: "transfer_requests", branchColumns: ["source_store_id", "requesting_store_id"] },
    "transfer order": { table: "transfer_orders", branchColumns: ["source_store_id", "destination_store_id"] },
    sale: { table: "cashier_transactions", keyColumn: "reference_number", branchColumns: ["store_id"] }
  };
  return snapshots[recordType] || null;
}

function outputBranchIds(currentIds, event, body, scope) {
  if (scope === "global") return [];
  const authorization = event.recordType === "shift summary authorization" && body && body.authorization;
  if (authorization && typeof authorization === "object") {
    const authorizedBranchId = Number(
      authorization.branchId || authorization.branch_id ||
      authorization.storeId || authorization.store_id
    );
    if (Number.isSafeInteger(authorizedBranchId) && authorizedBranchId > 0) return [authorizedBranchId];
  }
  const ids = currentIds.slice();
  const add = function (value) {
    if (Array.isArray(value)) return value.forEach(add);
    if (value && typeof value === "object") {
      Object.keys(value).forEach(function (key) {
        if (/^(store|branch)(id|_id)$/i.test(key) || /^(store|branch)(ids|_ids)$/i.test(key)) add(value[key]);
        else if (["store", "branch", "data", "record", "authorization"].includes(key.toLowerCase())) add(value[key]);
      });
      return;
    }
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
  };
  add(body);
  if (event.recordType === "store" && event.action === "Create branch") add(findRecordId(body));
  return ids;
}

function captureDetails(value, depth) {
  const level = Number(depth) || 0;
  if (value === null || value === undefined || level > 5) return null;
  if (Array.isArray(value)) {
    return value.slice(0, 30).map(function (item) { return captureDetails(item, level + 1); }).filter(function (item) { return item !== null; });
  }
  if (typeof value !== "object") {
    return typeof value === "string" ? value.slice(0, 300) : (typeof value === "number" || typeof value === "boolean" ? value : null);
  }
  const result = {};
  Object.keys(value).slice(0, 100).forEach(function (key) {
    const normalized = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
    if (!detailKeys.has(key.toLowerCase()) && !detailKeys.has(normalized)) return;
    result[key] = captureDetails(value[key], level + 1);
  });
  return result;
}

function mergeDetails(request, extra) {
  const merged = Object.assign({}, request || {});
  if (extra && typeof extra === "object") Object.assign(merged, extra);
  return Object.keys(merged).length ? merged : null;
}

function findRecordId(value) {
  if (!value || typeof value !== "object") return "";
  const names = [
    "recordId", "record_id", "id", "saleId", "sale_id", "purchaseOrderId", "purchase_order_id",
    "transferOrderId", "transfer_order_id", "requestId", "request_id", "countNumber", "count_number",
    "orderNumber", "order_number", "transactionIdentifier", "transaction_identifier", "referenceNumber",
    "reference_number", "receiptNumber", "receipt_number", "customerAccountId", "customer_account_id",
    "customerId", "customer_id", "identifier"
  ];
  for (let index = 0; index < names.length; index += 1) {
    if (value[names[index]] !== undefined && value[names[index]] !== null) return String(value[names[index]]);
  }
  const nestedNames = [
    "data", "record", "user", "store", "product", "category", "supplier",
    "purchaseOrder", "purchase_order", "manualPurchaseList", "manual_purchase_list",
    "purchaseList", "purchase_list", "manualPurchaseListGroup", "manual_purchase_list_group",
    "transferOrder", "transfer_order", "request", "count", "transaction", "authorization"
  ];
  for (let index = 0; index < nestedNames.length; index += 1) {
    const found = findRecordId(value[nestedNames[index]]);
    if (found) return found;
  }
  return "";
}

function responseActor(body) {
  const authorization = body && body.authorization;
  if (authorization && typeof authorization === "object" && authorization.authorizedBy) {
    return {
      id: authorization.authorizerId,
      fullName: authorization.authorizedBy,
      role: authorization.authorizerRole
    };
  }
  const user = body && body.user;
  if (!user || typeof user !== "object") return null;
  return {
    id: user.id,
    fullName: user.fullName || user.full_name || user.name || user.username,
    role: user.role
  };
}

function outcomeSummary(event, body) {
  if (body && (body.ok === false || body.success === false)) return event.summary + " (reported failure)";
  const authorization = body && body.authorization;
  if (event.recordType === "shift summary authorization" && authorization) {
    const cashier = authorization.cashierName || "the cashier";
    const branch = authorization.branchName ? " at " + authorization.branchName : "";
    return "Approved Shift Summary access for " + cashier + branch;
  }
  return event.summary;
}

function requestIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return (forwarded || req.ip || req.socket && req.socket.remoteAddress || "").slice(0, 64);
}

module.exports = {
  activityAuditMiddleware,
  captureDetails,
  classifyActivity,
  collectBranchIds,
  createAuditRequestId,
  findRecordId,
  outputBranchIds
};
