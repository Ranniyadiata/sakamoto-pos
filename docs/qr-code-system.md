# QR Code System

Last source scan: 2026-06-13

Primary source files: `backend/services/customerLoyaltyService.js`, `backend/api/cashier/loyaltyApi.js`, `views/customer/dashboard.html`, `views/cashier/dashboard.html`, `package.json`.

## Purpose

The QR code system identifies loyalty customers quickly at checkout and on the customer dashboard.

## How It Works

Each loyalty account receives a customer code and QR payload. The payload prefix is `SAKAMOTO_CUSTOMER:` followed by the customer code. QR SVG output is generated with the `qrcode-generator` package and stored with the loyalty account response data.

Cashier lookup normalizes scanned values so it can accept either the full QR payload or just the customer code.

## Business Logic

- Customer codes are generated with a `CUS-` prefix and random hexadecimal characters.
- QR payloads use a stable prefix so random text scans are not confused with customer QR codes.
- Lookup returns customer identity and points balance for POS attachment.
- Sale completion stores the customer account and customer code on the transaction.

## Important Rules

- Valid loyalty QR payloads begin with `SAKAMOTO_CUSTOMER:`.
- Cashier lookup must be branch-authenticated because it is under cashier APIs.
- QR codes identify loyalty accounts, not payment instruments.
- The QR code is not a password and should not be treated as authentication.

## User Flow

1. Customer opens their dashboard.
2. Dashboard displays the stored QR code.
3. Cashier scans or enters the code during checkout.
4. Backend looks up the loyalty account.
5. Sale attaches customer and awards points on completion.

## Example Scenarios

- Customer presents QR from mobile dashboard.
- Cashier manually enters the customer code if scanner fails.
- The same QR code can be reused for future purchases because it maps to a persistent loyalty account.

## Limitations

- QR lookup does not prove the customer owns the account beyond possession of the QR/customer code.
- Scanner hardware behavior is frontend/browser dependent.
- QR code format changes must preserve backward compatibility or migrate existing account payloads.

