# Redeem Items

## Page Information
- Document ID: owner-redeem-items
- Page Name: Redeem Items
- User Role: Owner
- Module: Reports
- Source HTML: `views/owner/reports/redeem-items.html`
- Related JavaScript: `assets/js/redeemed-items-report.js`
- Backend References: `backend/api/shared/receiptReportApi.js`, `backend/services/loyaltyReportService.js`
- Database References: `customer_reward_claims_live`, `customer_loyalty_accounts_live`, `users`, `cashier_transactions`
- Verification Status: Fully Verified

## 1. Purpose
Reports completed reward redemptions and loyalty points consumed.

## When to Use This Page

Use this page when you need to review completed reward claims and the loyalty points consumed. Use Redeemable Items to manage reward offers rather than report completed claims.

## 2. Page Overview
The report shows claimed reward records, customer, points used, redemption code, cashier/branch, and claimed date. It includes summary and ranking analytics.

## 3. Available Features
- Date/store/cashier/time filters.
- Search.
- Total redemption, unique customer, and points-used summaries.
- Most-redeemed item/customer/cashier insights.

## 4. Available Actions
- Apply filters.
- Search.
- Export or print.

## 5. Step-by-Step Instructions
1. Select date and store/cashier/time filters.
2. Search reward/customer details.
3. Review claimed redemptions and analytics.

## 6. Required Information
Optional filters and date range.

## 7. Actual System Behavior
The service includes only reward claims with status `claimed`. Totals count completed redemptions, distinct customer accounts, and sum `points_used`.

## 8. Permissions and Restrictions
Only claimed rewards appear; pending, cancelled, or expired claims do not.

## 9. Related Pages
- Redeemable Items
- Customer Loyalty
- Receipts

## 10. Frequently Asked Questions
- **Does pending redemption appear?** No; only status `claimed`.
- **Are loyalty points deducted?** Points used is captured from the completed claim record.

## 11. Limitations and Important Notes
The report does not represent pending redemption offers or customer balance totals.

## 12. Source Verification
- `views/owner/reports/redeem-items.html`
- `assets/js/redeemed-items-report.js`
- `backend/services/loyaltyReportService.js`

## 13. Documentation Status
- [x] Fully Verified
- [ ] Partially Verified
- [ ] Unverified
