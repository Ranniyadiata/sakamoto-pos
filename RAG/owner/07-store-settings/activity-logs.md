# Activity Logs

## Page Information

- Document ID: owner-activity-logs
- Page Name: Activity Logs
- User Role: Owner
- Module: Store Settings
- Source HTML: `views/owner/store/activity-logs.html`
- Related JavaScript: `assets/js/api.js`, `assets/js/report-date-range-picker.js`
- Backend References: `backend/api/owner/activityLogsApi.js`, `backend/services/activityLogService.js`, `backend/utils/storeAccess.js`
- Verification Status: Fully Verified

## 1. Purpose

Activity Logs is an Owner audit page for reviewing recorded actions across POS modules. It helps identify who performed an action, when it happened, which module and branch it affected, and the record or reference involved. The audit middleware currently classifies Branch Management, Purchasing Management, Inventory Management, Supplier Management, Product Management, POS & Sales, Refund & Receipt Management, Cashier Operations, Customer Accounts, Loyalty Management, and Notifications & Reports events.

## 2. Page Overview

The table displays date and time, user, action, module, branch, and reference. Selecting a row opens an activity-details dialog with the record's available detail information.

## 3. When to Use This Page

Use Activity Logs when you need to investigate a recorded operational change or review activity by user, module, date, or branch. Use Login History for authentication and session events such as sign-ins or branch switches.

## 4. Available Features

- Date-range filtering.
- Branch and module filters.
- Search across user, module, action, summary, record, request, and branch details supported by the service.
- Select visible activity records.
- Review an activity-details dialog.
- Download a PDF for the current filters or selected records.
- Pagination and 10, 25, or 50 rows per page.

## 5. Available Actions

- Apply a date range, branch, or module filter.
- Search the activity history.
- Select a row to inspect its details.
- Select records and download a PDF, or download the filtered result set.
- Move between pages or change the page size.

## 6. Step-by-Step Instructions

1. Open **Branch > Activity Logs**.
2. Choose a date range and, if needed, a branch and module.
3. Search or browse the matching activity rows.
4. Select a row to review its details.
5. Download a PDF of the filtered records, or select records before exporting.

## 7. Required Information

No input is required to browse the page. Date range, branch, module, and search are optional filters. A branch filter is limited to the Owner's authorized branch scope.

## 8. Actual System Behavior

The page reads audit records created by `activityAuditMiddleware`. The middleware classifies supported mutating API requests, writes a pending audit row, and completes it with the request outcome. A row can therefore show a successful or failed operation. Read-only page visits are not a complete audit stream.

Records can include the actor, action, module, record type and reference, branch scope, request method/path, status, summary, and selected before/after or request details. Details are sanitized; not every field from a request or response is included. Owner results are restricted to the Owner's authorized branches.

## 9. Products Module: Purpose and Recorded Activities

The **Products** module maintains the product catalog and product categories used by POS workflows. In Activity Logs, the Products filter selects records whose stored module is `Product Management`. Product activities appear because the middleware records supported create, update, and delete API requests. It covers product and category changes; it does not mean that every product-related read or stock movement is logged.

The Product Management actions recorded are **Create product**, **Update product**, **Delete product**, **Delete product from branch**, **Create product category**, **Update product category**, and **Delete product category**. Product actions connect to Add Items and Item List; category actions connect to Category Management. Product records are also used by inventory and sales workflows, while branch-specific availability connects product setup with Branch Management.

### Create product

A `POST` request to the products API is recorded as **Create product**. It appears because a supported product-creation operation was submitted. It points to a new catalog entry used by product, inventory, and sales workflows.

### Update product

A `PUT` or `PATCH` request to the products API is recorded as **Update product**. It appears when an existing catalog record is changed. Use the record reference and available before/after details to identify which product data changed.

### Delete product or delete product from branch

A `DELETE` request to the products API is recorded as **Delete product from branch** when the request includes `storeId` or `store_id`; without a branch ID it is recorded as **Delete product**. The audit scope is global when the request marks the product as available to all stores, otherwise branch-scoped. The branch form concerns availability at that branch; the unqualified form concerns the product record. Do not assume a stock movement from this action label.

### Create, update, or delete product category

`POST`, `PUT`/`PATCH`, and `DELETE` requests to `/api/owner/products/categories` are recorded as **Create product category**, **Update product category**, and **Delete product category**, respectively. These entries concern category organization, not creation or editing of a product. The category record type is shown in the Activity Logs row as **Category Management**, even though the stored module and filter value remain `Product Management` / **Products**.

Product image requests, reserved-barcode requests, similar-product lookups, sale routes, and ordinary read requests are explicitly excluded from the product classifier. Do not describe them as separate logged product activities.

**Known classification limitation:** the middleware also matches mutation requests under `/api/owner/products/discounts` with the general products rule. Discount create/update/delete requests can therefore be labeled **Create product**, **Update product**, or **Delete product** in Activity Logs. For these rows, check the request path and captured discount fields; the action label alone does not prove that a product record changed. This distinction matters because discount setup affects POS sales but is not the same as editing the product catalog.

## 10. Recorded Activity Across POS Modules

These are the actions explicitly classified by the current audit middleware. The module name below is the stored audit category; labels in the page may be shorter. The event names below are the ones the middleware records, not an assumption based on page names.

The classified categories are **Branch Management**, **Purchasing Management**, **Inventory Management**, **Supplier Management**, **Product Management**, **POS & Sales**, **Refund & Receipt Management**, **Cashier Operations**, **Customer Accounts**, **Loyalty Management**, and **Notifications & Reports**.

### Branch Management

Activity Logs records these Branch Management actions: **Create branch**, **Update branch information**, **Delete branch**, **Bulk delete branches**, **Update branch configuration**, and **Update global POS security settings**. These entries concern branch records, branch-specific configuration, or global POS security settings. They connect to branch assignments and the settings used by other branch workflows.

### Purchasing Management

Activity Logs records these Purchasing Management actions: **Create purchase order**, **Update purchase order**, **Duplicate purchase order**, **Send purchase order via email**, **Receive purchase order**, **Cancel purchase order**, **Create manual purchase**, **Create/Update purchase list**, **Create/Update purchase list group**, **Create supplier return**, **Update supplier return**, and **Complete supplier return**. Purchase receiving connects to Inventory Management; supplier and return records connect to Supplier Management and purchase workflows.

### Inventory Management

Activity Logs records these Inventory Management actions: **Create inventory count**, **Update inventory count**, **Remove item from inventory count**, **Complete inventory count**, **Create stock adjustment**, **Record damage/missing stock disposition**, **Create transfer request**, **Approve transfer request**, **Reject transfer request**, **Update transfer request status**, **Create transfer order**, **Update transfer order status**, **Receive transfer order**, **Cancel transfer order**, **Resolve transfer exceptions**, and **Delete transfer order**. Counts and adjustments document stock-control operations. Transfers connect source and destination branches and reference products managed in the Products module.

### Supplier Management

Activity Logs records these Supplier Management actions: **Create supplier**, **Update supplier**, **Delete supplier**, and **Change supplier status**. These concern supplier master data. This category is separate from purchase orders and supplier returns, which are classified under Purchasing Management.

### POS & Sales

Activity Logs records these POS & Sales actions: **Complete sale**, **Complete sale (discount used)**, **Void sale**, **Hold transaction**, **Resume held transaction**, and **Delete held transaction**. These concern cashier sales and held transactions. Sales use the product catalog; receipts and refunds are separate Refund & Receipt Management activities.

### Refund & Receipt Management

Activity Logs records these Refund & Receipt Management actions: **Authorize refund**, **Process refund**, and **Reprint receipt**. They concern authorization or processing of a refund, or a receipt reprint, and relate to a POS transaction/receipt.

### Cashier Operations

Activity Logs records **Authorize Shift Summary access** under Cashier Operations. It records approval of access to a cashier's Shift Summary for a branch. The page joins the event to its authorization record to show the approver and authorized branch. This does not mean every report read is logged.

### Customer Accounts

Activity Logs records these Customer Accounts actions: **Customer registration** through OTP verification or Google registration completion, **Customer account activation**, and **Password reset** for a customer account. These are customer account lifecycle events, distinct from editing a customer profile or loyalty balance.

### Loyalty Management

Activity Logs records these Loyalty Management actions: **Manually add customer points**, **Manually deduct customer points**, **Award loyalty points**, and **Customer reward redemption**. These concern a loyalty balance or reward, connecting customer records with eligible sales/redemptions.

### Notifications & Reports

Activity Logs records these Notifications & Reports actions: **Update notification preferences**, **Send report email**, **Send notification email**, **Mark all notifications as read**, **Mark notification as read**, **Export report** for receiving reports, and **Generate AI report**. These concern notification/report settings, delivery, read status, export, or report generation. A notification read-state change is not the same as the underlying business transaction.

The current Activity Logs module selector offers **Branches, Products, Purchases, Inventory Actions, Suppliers, Refunds & Receipts, Sales & Transactions,** and **Cashier Shift Summary**. `Customer Accounts` rows can appear under **All Modules**, but there is no dedicated selector option. `Loyalty Management` and `Notifications & Reports` are stored by the audit middleware but are excluded from the unfiltered result set and have no selector option in this page. Do not tell users they can filter for categories the UI does not offer.

The `Authentication & Security` value is accepted by the service's module validator, but the current middleware does not classify a new authentication event under that module. Sign-ins, sign-outs, and session events belong to the separate **Login History** page. Employee/Manager account changes and ordinary report/page reads are not classified by the current middleware as Activity Logs events; do not promise that they appear here.

## 11. Why an Activity Appears (or Does Not)

- A row appears when a request matches an operation explicitly classified by the audit middleware. Its action describes the submitted API operation, not every side effect of that workflow.
- The row is first written as pending and finalized as successful or failed using the HTTP response and response flags. A failed attempt can therefore have an audit row.
- Branch IDs and before/after details are captured only when the route and available request/response data support them. Some records have no branch reference or no detailed field diff.
- The **All Modules** view excludes Purchasing Management, Inventory Management, POS & Sales, Notifications & Reports, and Loyalty Management by default. Select an available matching module to include its records. The page also requests exclusion of stock-movement-only action names.
- Login/session events are in Login History. Read-only visits are not comprehensively logged. An unsupported or unmatched API route does not create a row through this middleware.

## 12. Permissions and Restrictions

- The page and API are Owner-only.
- Branch-scoped records are filtered to authorized branches.
- The page reviews audit records; it does not perform or undo the logged action.

## 13. Related Pages

- Login History for authentication and session events.
- Add Items, Item List, and Category Management for product and category changes.
- Inventory pages for counts, adjustments, transfers, and stock dispositions.
- Purchase Orders, Manual Purchases, Suppliers, and Returns & Claims for purchasing events.
- POS, Receipts & Refunds, Customer List, and Branch Management for the corresponding transaction, customer, or branch workflow.

## 14. Limitations and Important Notes

Only actions classified by the activity audit middleware appear. The module selector and default filters limit what is visible in the page. This is not a complete event stream for every POS action or read-only page visit.

## 15. Source Verification

- `views/owner/store/activity-logs.html`
- `views/owner/assets/owner-nav.js`
- `backend/routes/ownerRoutes.js`
- `backend/api/owner/activityLogsApi.js`
- `backend/services/activityLogService.js`
- `backend/utils/storeAccess.js`
- `backend/api/owner/ownerProductsApi.js` and `backend/api/shared/productManagementApi.js` (product/category/discount endpoints)
- `backend/services/productService.js` (product, category, and discount operations)
- `backend/routes/sharedRoutes.js`, `backend/routes/managerRoutes.js`, `backend/routes/cashierRoutes.js`, `backend/routes/customerRoutes.js`, and `backend/routes/authRoutes.js` (audit middleware mounting)
- `backend/middleware/activityAuditMiddleware.js` (event classification and request finalization)
- `backend/services/shiftSummaryService.js` and `backend/api/cashier/shiftSummaryApi.js` (Shift Summary authorization record)

## 16. Documentation Status

- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
