# Settings

Last source scan: 2026-06-13

Primary source files: `backend/services/storeConfigurationService.js`, `backend/api/shared/storeConfigurationApi.js`, `backend/services/storeService.js`, `backend/api/shared/storesApi.js`, `backend/services/productService.js`, `assets/js/owner-store-module.js`, `assets/js/receipt-renderer.js`, `views/owner/stores/index.html`, `views/owner/settings/index.html`.

## Purpose

Settings store business information, tax and receipt configuration, branch records, and operational store preferences used by receipt printing and administration.

## How It Works

Store configuration is saved in `store_configuration` as JSON by section. Valid sections are `business-info`, `tax-info`, `loyalty-settings`, and `settings`. `store-info` is migrated to `business-info` if found. GET access is available to authenticated owner, manager, admin, and cashier users through `/api/shared/store-configuration/:section`; the Owner workspace manages the global loyalty section.

Branches are managed through `/api/shared/stores` for owner, manager, and admin routes, with service-layer access filtering.

## Business Logic

- `business-info` normalizes logo, business name, email, contact number, main office address, description, and business rules.
- `tax-info` normalizes receipt profiles, branch receipt profiles, and website URLs.
- `loyalty-settings` is the global source of truth for earning, redemption, minimum purchase, and point expiration behavior.
- Website URLs are required to be valid HTTP or HTTPS URLs when present.
- Cashier receipt configuration resolves the branch-specific receipt profile and tax profile for printing and sale snapshots.
- Store records require name, address, city, province, and postal code.

## Important Rules

- The configuration route allows owner, manager, and admin roles. Service-layer rules limit managers to authorized branch-profile data; manager saves do not change global loyalty settings. Owners manage the global loyalty section.
- Branch name cannot be `All Stores`.
- Branch manager must be an active manager user.
- Receipt settings are branch-sensitive for cashiers.
- Receipt snapshots stored on transactions preserve historical print data.

## User Flow

1. Owner or manager opens the store or settings pages available to their role.
2. User edits a permitted setting or branch profile.
3. Backend checks role and branch scope, normalizes the request, and saves JSON settings or store rows.
4. Cashier dashboard loads receipt configuration for the active branch.
5. Completed sales snapshot receipt and tax profiles.

## Example Scenarios

- Owner updates business phone number shown on receipts.
- Owner adds a website URL to receipt profile settings.
- Owner creates a new branch and assigns an active manager.
- Cashier prints a receipt using the active branch profile.

## Limitations

- Store configuration is flexible JSON, so frontend and receipt renderer must stay aligned with expected keys.
- Settings changes affect future receipts, not historical receipt snapshots.
- Branch deletion can affect related data if database constraints are not configured to protect history.
