# Rewards

Last source scan: 2026-06-22

Primary source files: `backend/services/redeemItemService.js`, `backend/services/customerLoyaltyService.js`, `backend/api/shared/productManagementApi.js`, `backend/api/cashier/loyaltyApi.js`, `backend/routes/customerRoutes.js`, `database/schema.sql`.

## Purpose

Rewards define the items or benefits customers can redeem with loyalty points.

## How It Works

Owner and manager product management APIs expose redeem item management. Redeem items store reward name, required points, uploaded reward image path, availability, and active state. Rewards are global and available across branches. Customers can redeem through customer routes, and cashiers can redeem for a looked-up customer through cashier loyalty routes.

## Business Logic

- Required points must be greater than zero.
- Rewards can be available or unavailable and active or soft-deleted.
- Rewards are global; branch or store scope is not used in Phase 1.
- Redemption requires enough customer points.
- Redemption writes a negative loyalty ledger entry.

## Important Rules

- Deleted rewards are soft-deleted with inactive state.
- Unavailable rewards cannot be redeemed.
- Point balance is checked before the ledger write.
- Redeeming points creates a pending reward claim and deducts loyalty points; it does not reserve linked product stock at that time. The cashier sale workflow validates linked branch stock and decrements it when the reward claim is completed. A reward can therefore become unavailable before cashier confirmation if the stock is consumed elsewhere.

## User Flow

1. Owner or manager creates a global redeem item with point cost, image, and enabled status.
2. Customer earns points through purchases.
3. Customer or cashier selects a reward.
4. Backend validates availability and balance.
5. System writes the ledger redemption.

## Example Scenarios

- Owner creates a 50-point free drink reward.
- Customer redeems from the customer dashboard.
- Cashier redeems a reward for a customer who presented a loyalty QR code.
- Owner disables a reward so it no longer appears for redemption.

## Limitations

- Reward fulfillment outside the POS, such as handing over an item, is operational and not separately tracked beyond the ledger entry.
- Reward catalog management is grouped under product management, not a standalone route group.
