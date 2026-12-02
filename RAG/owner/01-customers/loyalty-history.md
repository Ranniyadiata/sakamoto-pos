# Loyalty History

## Page Information

- Document ID: owner-loyalty-history
- Page Name: Loyalty History
- User Role: Owner
- Module: Customers
- Source HTML: `views/owner/customers/loyalty-history.html`
- Related JavaScript: `assets/js/loyalty-history-page.js` is present but is not loaded by this HTML source
- Backend References: `backend/api/shared/customerLoyaltyAdminApi.js`, `backend/services/loyaltyReportService.js`
- Database References: `customer_loyalty_ledger_live`, `customer_loyalty_accounts_live`, `users`, `stores`
- Verification Status: Partially Verified

## 1. Purpose

This source entry currently acts as a redirect alias. The Owner Loyalty History HTML file does not provide a loyalty-history interface directly.

## 2. Page Overview

The file sends the browser to `customer.html` using both a meta refresh and `window.location.replace("customer.html")`.

No loyalty-history table or customer filter markup is included in this HTML file.

## 3. Available Features

Verified feature:

- Redirect to the Customer List page.

Not verified as a separate page:

- Loyalty activity table
- Date filtering
- Branch filtering
- Activity-type filtering
- CSV, Excel, or PDF export

A standalone `loyalty-history-page.js` file defines a loyalty history interface, but the verified HTML source does not load it. Therefore, the interface cannot be confirmed as active at this route.

## 4. Available Actions

- The browser automatically navigates to `customer.html`.
- The Customer List actions remain available after the redirect.

## 5. Step-by-Step Instructions

1. Open `/views/owner/customers/loyalty-history.html`.
2. The browser redirects to `/views/owner/customers/customer.html`.
3. Use the Customer List to search and open a customer.
4. Use the customer dialog's Earned History and Redemption History tabs.

## 6. Required Information

No form input is required for this redirect page.

## 7. Actual System Behavior

The HTML uses:

- `<meta http-equiv="refresh" content="0; url=customer.html">`
- `window.location.replace("customer.html")`

The redirect occurs immediately.

The separate `loyalty-history-page.js` includes filters and export controls, and it calls `SakamotoApi.getLoyaltyHistory()`. However, no Owner HTML source in this batch loads that script. This documentation does not claim that standalone interface is active.

## 8. Permissions and Restrictions

- Owner static page access applies to the redirect source.
- The destination Customer List is restricted to authenticated Owner users.
- Backend loyalty history access remains branch-scoped.

## 9. Related Pages

- `customer-list.md`
- `point-adjustment.md`
- Owner Customer List

## 10. Frequently Asked Questions

### How do I check a customer's loyalty history?

The redirect sends you to Customer List. Open a customer row, then select Earned History or Redemption History.

### Does Loyalty History export data separately?

The redirect route does not load an export interface. Separate export behavior in `loyalty-history-page.js` is not confirmed as active from this HTML page.

## 11. Limitations and Important Notes

- This file is byte-for-byte identical to `point-adjustment.html`.
- It does not contain a loyalty-history table.
- `loyalty-history-page.js` exists but is not sourced by this HTML file.
- Any standalone-interface behavior requires separate route verification before being presented as active.

## 12. Source Verification

- `views/owner/customers/loyalty-history.html`
- `views/owner/customers/customer.html`
- `assets/js/loyalty-history-page.js`
- `assets/js/customer-list-page.js`
- `backend/api/shared/customerLoyaltyAdminApi.js`
- `backend/services/loyaltyReportService.js`

## 13. Documentation Status

- [ ] Fully Verified
- [x] Partially Verified
- [ ] Unverified
