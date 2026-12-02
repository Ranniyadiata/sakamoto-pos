# Loyalty System

Last source scan: 2026-06-22

Primary source files: `backend/services/customerLoyaltyService.js`, `backend/services/loyaltyConfigurationService.js`, `backend/services/redeemItemService.js`, `backend/services/customerRegistrationService.js`, `backend/api/cashier/loyaltyApi.js`, `backend/routes/customerRoutes.js`, `backend/services/productService.js`, `backend/services/receiptWorkflowService.js`, `database/schema.sql`.

## Purpose

The loyalty system lets customers earn points from purchases, view their account, redeem item rewards, and provide a QR code for cashier lookup.

## How It Works

Customer registration creates a customer user and loyalty account. Loyalty accounts store customer code, QR payload, QR SVG, and point balance. Ledger entries in `customer_loyalty_ledger` record earned, redeemed, expired, and adjusted point movements.

Cashiers can look up customers by QR payload or customer code. Completed sales award points when a customer is attached. Redeemable item redemptions and refunds write ledger entries to keep balances auditable.

## Business Logic

- Earning rate, minimum purchase, earning toggle, redemption toggle, and expiration setting come from global loyalty settings.
- Expiration is applied FIFO to the unspent portion of eligible earning lots and writes an `expired` ledger entry.
- Balance-bearing dashboard, QR, checkout, redemption, history, search, refund, void, and report paths synchronize expiration before returning or changing points.
- A loyalty account is created automatically if a customer dashboard is opened and no account exists.
- Ledger entries use idempotency keys when a reference id exists.
- Refunds and voids reverse earned points with `adjusted` entries, capped by current balance and prior reversals.
- Redemption is item-based only. A redeemable item has required points, global availability, enabled/disabled status, and an optional uploaded reward image.
- Reward redemption writes a negative `redeemed` ledger entry with the redeemed item name in the note.

## Important Rules

- Purchases below the configured minimum purchase earn zero points.
- Custom expiration requires at least 1 day.
- QR lookup accepts either raw customer code or full QR payload.
- Redeeming requires enough point balance.
- Loyalty redemption only deducts the required points for a configured global redeemable item.
- Reward inventory stock, reservations, approvals, expiration campaigns, and branch-specific rewards are out of scope for Phase 1.
- Customer registration OTP expires after 10 minutes.

## User Flow

1. Customer registers and verifies OTP, or an existing customer opens the dashboard.
2. System ensures a loyalty account and QR code exist.
3. Cashier scans or enters customer QR/customer code during checkout.
4. Completed sale awards points.
5. Customer or cashier redeems a configured item reward when enough points are available.
6. Ledger history shows earning, redemption, and adjustment activity.

## Example Scenarios

- Owner configures PHP 50 = 1 point, then a PHP 250 purchase earns 5 points.
- Owner changes earning to PHP 100 = 1 point, then a PHP 250 purchase earns 2 points.
- Cashier scans `SAKAMOTO_CUSTOMER:CUS-...` and attaches the customer to the sale.
- Customer redeems Coffee for 100 points and balance decreases by 100.
- Full refund reverses remaining earned points from the original sale.

## Limitations

- Point reversal cannot subtract more than the available current balance.
- Loyalty logic depends on consistent sale references for idempotency.
