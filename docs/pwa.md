# Progressive Web App and Offline Behavior

Last source scan: 2026-10-26

Primary source files: `pwa/pwa.js`, `pwa/service-worker.js`, `pwa/offline.html`, and the application manifest.

## Purpose

The PWA layer supports browser installation, cached static assets, network-first page navigation, and an offline fallback page. It does not turn POS transactions into offline transactions.

## Installation

1. Open Sakamoto POS in a browser that supports service workers.
2. Use a secure context (HTTPS, or localhost during development).
3. When the browser emits `beforeinstallprompt`, the app displays its Install App prompt unless it was dismissed recently or is already running standalone.
4. Accept the browser's installation prompt.

The browser controls installation eligibility and may not offer an install prompt on every device. The service worker registers at the site root and updates may display a reload prompt.

## Caching and Offline Behavior

- The service worker precaches the offline page, PWA bootstrap script, and selected icons.
- Navigations use a network-first strategy. If a network request fails, the worker uses a previously cached page or the offline page.
- Same-origin API GET requests use network-first behavior. Successful public JSON responses may be cached unless the response is private or `no-store`.
- Requests with an Authorization header and sensitive API paths (including authentication, reports, receipts, sales, transactions, payments, sessions, and security) bypass the API cache.
- Static assets use network-first behavior with a cached fallback when offline; images use stale-while-revalidate behavior.
- Authenticated report HTML is not stored, and report script and stylesheet URLs include versions derived from each file's modification time and size. Updated report assets therefore receive new cache keys without disabling browser caching for the rest of the application.
- The service worker contains no background-sync queue for sales, inventory changes, or other POS writes. There is no guarantee that a write made while offline will be saved or synchronized later.

## Limitations and Troubleshooting

- POS writes and sensitive/live business data require a working network and authorized API access.
- Offline pages and assets may use cached copies. While online, navigations and static assets check the network first.
- Installation requires service-worker support and a secure context.
- If a page is unavailable offline, only a previously cached page or the offline fallback can be shown.
- Do not interpret an offline page, cached public response, or local product display as confirmation that a transaction or inventory change reached the server.

## Offline Manager/Owner Approvals

The cashier POS supports offline Manager/Owner approval for configured restricted discounts attached to an eligible queued offline sale, read-only Shift Summary access from an explicitly cached report snapshot, and **Void Item/Void Sale on the current unsaved cart only**. Offline void actions require an online-issued, branch/register/cashier/action-scoped credential, a Manager/Owner PIN, and a reason; the void authorization is marked pending until the server validates it after reconnect. The void credential uses `OFFLINE_APPROVAL_TTL_HOURS` (default 8 hours, maximum 24). Offline voiding does not reverse a completed/server-synced receipt, restore its stock, or reverse loyalty points. Refunds and shift modification/closing are not supported offline.

To enable offline approvals, configure `OFFLINE_APPROVAL_SIGNING_SECRET` with a unique secret of at least 32 characters on the server and set `OFFLINE_APPROVAL_TTL_HOURS` to an integer from 1 to 24 (default 8). Do not commit or share the signing secret. Apply `database/migrations/20261026_offline_manager_owner_pin_approvals.sql` to the existing POS authorization audit table; the runtime schema initializer also creates/adds the unique offline approval ID column.

The POS automatically synchronizes a Manager/Owner offline credential in the background after any successful online Manager/Owner PIN authorization, including cashier overrides and Shift Summary access. No separate setup button or activation step is required. The PIN is not written to localStorage or IndexedDB. The browser derives a salted PBKDF2-SHA-256 verifier (600,000 iterations) and uses a PIN-derived AES-GCM key to encrypt the server-signed, branch/register/cashier/action-scoped credential in IndexedDB. Incorrect attempts trigger a 15-minute lock after five failures for that cached identity on this register. Approval events are durable IndexedDB records with UUIDs, manager/cashier/branch/register/action/reference/time, and synchronization status. They sync before the associated offline sale; the server rechecks signature, expiry at approval time, current PIN fingerprint, account state, branch access, action policy, and unique approval ID. Rejected approvals remain local as conflicts and block associated discount sale synchronization pending review.

Online authorization can still succeed when `OFFLINE_APPROVAL_SIGNING_SECRET` is missing, but the POS cannot synchronize offline credentials in that case. Set a unique secret of at least 32 characters in the server's environment and restart the server. PIN changes and resets require an online connection. When a register reconnects, it automatically validates its saved credentials and removes any credential invalidated by a PIN change. The new PIN is synchronized automatically the next time a Manager/Owner successfully enters it for an ordinary online approval; raw PINs are never retained for background retries. A register that stays completely offline cannot learn of remote PIN changes until it reconnects or its credential expires.

An online POS periodically revalidates cached credentials and removes ones invalidated by PIN, account, branch, or policy changes. A completely disconnected device cannot immediately learn about a PIN change, account revocation, permission change, or branch reassignment made elsewhere. Until the credential expires or the device reconnects, offline use can therefore reflect the last cached state. Browser storage and client-side attempt limits are not tamper-proof against someone with control of the device/browser profile; offline approvals must be used only on managed registers. When connectivity returns, invalid approvals are rejected rather than treated as valid, and their associated sales stay pending for supervisor review.
