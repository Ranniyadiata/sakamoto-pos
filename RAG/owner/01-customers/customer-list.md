# Customer List

## Page Information

- Document ID: owner-customer-list
- Page Name: Customer List
- User Role: Owner
- Module: Customers
- Source HTML: `views/owner/customers/customer.html`
- Related JavaScript: `assets/js/customer-list-page.js`, `assets/js/api.js`, `assets/js/role-workspace.js`
- Backend References: `backend/api/shared/customerLoyaltyAdminApi.js`, `backend/services/customerLoyaltyService.js`, `backend/services/loyaltyReportService.js`, `backend/routes/ownerRoutes.js`
- Database References: `users`, `roles`, `customer_loyalty_accounts_live`, `customer_loyalty_ledger_live`
- Verification Status: Fully Verified

## 1. Purpose

The Customer List page displays active, activated loyalty customers and summarizes their loyalty account values. It also opens customer details and earned or redeemed loyalty activity.

## 2. Page Overview

The page contains:

- A **Customer List** page title.
- A loyalty customer table titled **Loyalty Customers**.
- A customer search field.
- Pagination controls.
- Rows-per-page options of 10, 25, 50, and 100.
- Customer detail dialog opened by selecting a row.
- A customer profile area with phone, email, customer ID, and registration date.
- A loyalty summary showing total, available, and redeemed points.
- Earned History and Redemption History tabs.

The table can display customer name, phone number, customer ID, total points, redeemed points, available points, and registration date.

## 3. Available Features

- Load active, activated customer loyalty accounts.
- Search across customer name, phone, customer code, email, and registration date.
- Navigate customer table pages.
- Change rows per page.
- Open a customer detail dialog.
- View earned loyalty transactions.
- View redemption transactions.
- Switch between earned and redemption history.
- Close the detail dialog with the close button, backdrop, or Escape key.

## 4. Available Actions

- Type in **Search customer** to filter the currently loaded customer list.
- Use **Previous** and **Next** to change pages.
- Enter a page number or use the page number field.
- Select 10, 25, 50, or 100 rows per page.
- Click or press Enter/Space on a customer row to open details.
- Select **Earned History** or **Redemption History**.
- Select the close button or press Escape to close customer details.

## 5. Step-by-Step Instructions

1. Open the Owner Customers area and select Customer List.
2. Wait for the loyalty customer table to load.
3. Enter text in **Search customer** to narrow the visible results.
4. Adjust **Rows per page** or use the pager to navigate.
5. Click or keyboard-select a customer row.
6. Review profile and loyalty totals in the detail dialog.
7. Select **Earned History** or **Redemption History**.
8. Close the dialog when finished.

## 6. Required Information

No required form input is needed to open or filter the customer list.

Search is optional and performs a browser-side text filter. The backend customer report may apply date, branch, and search filters when supplied.

Pagination values are constrained by the available rows:

- Minimum page: 1.
- Maximum page: Number of visible rows divided by rows per page, rounded up.
- Rows per page: 10, 25, 50, or 100.

## 7. Actual System Behavior

The page requests the loyalty activity report through `SakamotoApi.getLoyaltyActivityReport()`.

The Owner route is:

- `GET /api/owner/reports/loyalty-activity`

The page maps the returned customer fields and removes expired points through the backend loyalty report flow. Customers must be active and activated, and each result is associated with a loyalty account.

If loading fails, the table clears customers and shows the returned error message or a general inability-to-load message.

Opening a customer calls these API actions concurrently:

- `GET /api/owner/customers/loyalty-history`
- `GET /api/owner/customers/loyalty-customers/lookup`

The history is split into earned/bonus entries and redeemed entries:

- Earned entries show date, points earned, reference, and balance after.
- Redemption entries show date, reward or note, points used, reference, and balance after.

If detail loading fails, the profile may remain visible with an error message and without complete history.

The backend loyalty report is scoped to the signed-in user's branch access. Restricted users receive only permitted branch data. It expires eligible loyalty points before calculating returned values.

## 8. Permissions and Restrictions

- The page is served only to authenticated Owner users under `/views/owner`.
- Backend Owner routes require an authenticated Owner session.
- Customer and loyalty report records are filtered by accessible stores.
- The Owner page can display active and activated customer users; inactive or unactivated customer accounts are excluded from the search/list.
- This page does not create, edit, deactivate, or delete customers.
- This page does not manually adjust points.

## 9. Related Pages

- `loyalty-history.md`
- `point-adjustment.md`
- Owner redemption reports
- Owner store and loyalty settings
- Customer dashboard and My Points in the Customer role

## 10. Frequently Asked Questions

### How do I view customer information?

Open the Customer List, use the search field if needed, and click or keyboard-select a customer row. The detail dialog shows contact information, customer ID, registration date, and loyalty totals.

### How can I check loyalty history?

Open a customer and select Earned History or Redemption History. The earned tab shows positive earned/bonus entries; the redemption tab shows redeemed entries.

### How do I adjust loyalty points?

There is no point-adjustment control on the current Customer List UI. The Owner Point Adjustment URL redirects to Customer List, so this interface does not provide a separate adjustment page or a verified adjustment workflow.

### Can I export the customer list?

No customer-list export action is implemented in `customer-list-page.js`.

### Are unregistered or inactive customers shown?

The page loads loyalty accounts for active, activated Customer-role users. Inactive or unactivated users are excluded.

## 11. Limitations and Important Notes

- Loyalty account loading is limited to 500 customer rows in the report service.
- The detail dialog does not show every possible ledger action; it groups entries as earned/bonus or redeemed.
- `loyalty-history.html` and `point-adjustment.html` redirect to Customer List; they are not separate implementations. The current customer UI provides loyalty history tabs but no point-adjustment action.
- The browser-side search is applied after the report loads.
- The page does not expose direct editing controls.

## 12. Source Verification

- `views/owner/customers/customer.html`
- `assets/js/customer-list-page.js`
- `assets/js/api.js`
- `assets/js/role-workspace.js`
- `backend/routes/ownerRoutes.js`
- `backend/api/shared/customerLoyaltyAdminApi.js`
- `backend/api/shared/receiptReportApi.js`
- `backend/services/customerLoyaltyService.js`
- `backend/services/loyaltyReportService.js`
- `backend/utils/storeAccess.js`

## 13. Documentation Status

- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
