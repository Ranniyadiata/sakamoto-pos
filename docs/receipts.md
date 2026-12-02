# Receipts

Last source scan: 2026-10-26

Primary source files: `backend/api/cashier/cashierReceiptsApi.js`, `backend/api/shared/receiptReportApi.js`, `backend/services/receiptWorkflowService.js`, `backend/services/receiptReportService.js`, `backend/services/productService.js`, `assets/js/receipt-renderer.js`, `views/cashier/assets/cashier-receipts.js`, `assets/js/receipts-report.js`.

## Purpose

Receipts provide customer-facing proof of sale and back-office transaction history, including detail view, reprint logging, refund authorization, and refund processing.

## How It Works

Cashier receipt APIs live under `/api/cashier/reports`. Owner and manager receipt report APIs live under `/api/owner/reports` and `/api/manager/reports`. Receipt details are loaded from transaction header and item rows, enriched with refund audit and reprint logs, and rendered by the shared receipt renderer.

Receipt profile and tax profile snapshots are stored on the transaction when the sale is completed. Current branch receipt settings can be loaded through `/api/cashier/receipt-configuration`; configuration reads bypass browser, service-worker, and intermediary caches so new prints and reprints use the latest saved values. Legacy top-level receipt and tax settings are attributed to the matching branch, or the first branch when no branch name matches, until that branch has an explicit branch-keyed profile.

The cashier receipt workflow supports rendering, printing, and reprinting receipts. No cashier workflow or route for emailing a receipt to a customer was found; notification email and purchase-order email are separate features and do not imply receipt email support.

Receipt Settings preview, POS sale printing, cashier reprints, and owner/manager report printing all use `assets/js/receipt-renderer.js`. The saved branch profile is authoritative for configured receipt text and toggles; transaction snapshots are fallback data. Saved message strings are rendered in their matching sections without text substitution. Keep this shared renderer as the receipt layout source of truth and update its versioned script URL on each receipt page when changing its output; the PWA caches static scripts by URL. The configured Footer Message is the final text in the footer section.

The Receipt Setup preview reflects the current form, including unsaved edits. Only a successful save to the store-configuration API updates checkout receipts. If saved settings cannot be loaded, the page must show an error and prevent saving defaults over the saved branch profile; after a save failure, the page must clearly state that the preview has not been applied.

## Business Logic

- New internal POS receipt numbers use `POS-YYMMDD-NNNNNN` (for example, `POS-261026-000001`). One shared MySQL sequence is keyed by the `Asia/Manila` business date and is global across branches, cashiers, and terminals. The sequence resets to `000001` each new day and expands beyond six digits if needed. Official sales invoice numbering remains separate. Holds and refunds retain their distinct `HOLD` and `RF` references. Offline receipts remain labeled as pending until synchronization assigns the server number.
- Historical transaction and refund references are not rewritten and remain searchable. Client transaction UUIDs, database IDs, payment-provider references, and configured/legal invoice details remain separate.
- Reprints insert rows into `cashier_receipt_reprint_logs`.
- Refund authorization requires owner or manager credentials and branch access.
- Refund processing requires an approved, unconsumed authorization for the same receipt and requester.
- Partial refunds restore selected item quantities and update returned quantities.
- Full refunds restore all refundable remaining quantities.
- Refunds reverse loyalty points proportionally, capped by current balance and previous reversals.

## Important Rules

- Only completed, paid, or partially refunded receipts can be refunded.
- Fully refunded receipts cannot be refunded again.
- Refund reason is required.
- Refund authorization is valid for 30 minutes.
- Receipt configuration is branch-sensitive and can be denied when requesting an unauthorized branch.
- The transaction branch ID selects its receipt and tax profiles. Legacy top-level settings are only assigned to their designated legacy target branch and never used as a general fallback for another branch.
- Current branch receipt settings override transaction snapshots when generating new prints or reprints; snapshots remain available when no matching current branch setting exists.

## User Flow

1. Cashier opens receipt history.
2. User filters or searches receipts.
3. User opens receipt details.
4. User may reprint, which logs the reprint.
5. For refunds, cashier enters owner or manager credentials.
6. User chooses full or partial refund and submits a reason.
7. Backend restores stock, updates transaction status, writes refund audit, and consumes authorization.

## Example Scenarios

- Cashier reprints a duplicate customer receipt and the action is logged.
- Manager authorizes a full refund for a receipt from the same branch.
- Cashier partially refunds one item from a multi-item receipt.
- Owner views refund audit details from the owner receipt report.

## Limitations

- Receipt rendering depends on stored JSON profile fields and current renderer compatibility.
- Refund cash movement is represented as transaction/audit data, not a separate cash drawer ledger.
- External printer behavior is handled in the browser and is not guaranteed by the backend.
