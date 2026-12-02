# Point Adjustment

## Page Information

- Document ID: owner-point-adjustment
- Page Name: Point Adjustment
- User Role: Owner
- Module: Customers
- Source HTML: `views/owner/customers/point-adjustment.html`
- Related JavaScript: `assets/js/point-adjustment-page.js` is present but is not loaded by this HTML source
- Backend References: `backend/api/shared/customerLoyaltyAdminApi.js`, `backend/services/customerLoyaltyService.js`
- Database References: `customer_loyalty_accounts_live`, `customer_loyalty_ledger_live`, `customer_loyalty_adjustment_audit_live`
- Verification Status: Partially Verified

## 1. Purpose

This source entry currently acts as a redirect alias. The Owner Point Adjustment HTML file does not provide a point-adjustment form directly.

## 2. Page Overview

The file sends the browser to `customer.html` using both a meta refresh and `window.location.replace("customer.html")`.

No point-adjustment form or audit table is included in this HTML file.

## 3. Available Features

Verified feature:

- Redirect to the Customer List page.

Confirmed backend functionality exists in `customerLoyaltyService.js`, including point adjustment and adjustment audit listing. A standalone `point-adjustment-page.js` also defines a form and audit table, but this HTML source does not load that script. Therefore, point adjustment cannot be confirmed as active at this route.

## 4. Available Actions

- The browser automatically navigates to `customer.html`.
- Customer List actions remain available after the redirect.

## 5. Step-by-Step Instructions

1. Open `/views/owner/customers/point-adjustment.html`.
2. The browser redirects to `/views/owner/customers/customer.html`.
3. The standalone adjustment workflow is not loaded by this route.

## 6. Required Information

No required form input is part of this redirect source.

The backend adjustment API requires a customer identifier, branch, adjustment type, positive whole-number points, reason, and optional notes. Notes are required by the frontend implementation but are nullable in the lower service unless the frontend sends them.

## 7. Actual System Behavior

The HTML uses:

- `<meta http-equiv="refresh" content="0; url=customer.html">`
- `window.location.replace("customer.html")`

The verified backend `POST /api/owner/customers/point-adjustments` workflow:

- Requires a customer code or QR identifier.
- Supports `add` or `deduct`.
- Requires points greater than zero.
- Requires a reason.
- Resolves the selected branch.
- Prevents deductions below zero.
- Updates `customer_loyalty_accounts_live.points_balance`.
- Inserts an adjustment audit record.
- Inserts an `adjusted` entry in `customer_loyalty_ledger_live`.
- Queues an Owner-visible loyalty adjustment notification.

This backend behavior exists even though this source HTML does not expose the standalone frontend form.

## 8. Permissions and Restrictions

- Owner static page access applies to the redirect source.
- The point-adjustment API is registered under `/api/owner/customers`.
- A restricted Owner or Manager-style user is still subject to backend store-access checks where applicable.
- A deduction cannot exceed the customer's current available points.
- The customer must be active and activated.
- The standalone route is not an active workflow from the verified HTML.

## 9. Related Pages

- `customer-list.md`
- `loyalty-history.md`
- Owner Loyalty Settings
- Customer My Points

## 10. Frequently Asked Questions

### How do I adjust loyalty points?

This route redirects to Customer List. The standalone adjustment workflow is implemented in `point-adjustment-page.js` and the Owner loyalty API, but it is not loaded by the verified Point Adjustment HTML file.

### What happens after an adjustment?

The backend updates the loyalty balance and creates both a manual-adjustment ledger entry and an audit entry. Deduction is rejected when it would make the balance negative.

### Are there restrictions?

The adjustment requires a valid active customer, positive whole-number points, a reason, and a valid authorized branch. The backend prevents overdrafting points.

## 11. Limitations and Important Notes

- This file is byte-for-byte identical to `loyalty-history.html`.
- It does not contain a usable adjustment form.
- `point-adjustment-page.js` exists but is not sourced by this HTML file.
- The standalone frontend must not be described as currently active at this route without route wiring verification.
- The audit table and adjustment form should remain unclaimed until that wiring is confirmed.

## 12. Source Verification

- `views/owner/customers/point-adjustment.html`
- `views/owner/customers/customer.html`
- `assets/js/point-adjustment-page.js`
- `assets/js/api.js`
- `backend/api/shared/customerLoyaltyAdminApi.js`
- `backend/services/customerLoyaltyService.js`
- `backend/utils/storeAccess.js`

## 13. Documentation Status

- [ ] Fully Verified
- [x] Partially Verified
- [ ] Unverified
