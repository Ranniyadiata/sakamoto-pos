# Manager RAG Documentation

`RAG/manager/` is a Manager-only knowledge base for the existing POS chatbot. It follows the Owner RAG Markdown/index/chunk conventions but has a separate index, generated cache, retrieval instance, prompt, and `/api/ai/manager-rag` endpoint. The Manager service indexes only documents registered with role `manager`; it never searches the Owner index.

## Modules

- `01-customers/`: Manager customer and loyalty pages.
- `02-employees/`: Cashier List.
- `03-inventory/`: Inventory counts, valuation, history, alerts, adjustments, transfers, purchase orders, and receiving.
- `04-products/`: Products, categories, barcode pages, discounts, promotions, and redeemable items.
- `05-purchasing/`: Manual purchases and returns/claims.
- `06-reports/`: Sales, receipts, tax, redemption, discount, and void reports.
- `07-store-settings/`: Branch, store, loyalty, tax, and settings pages.
- `08-notifications/`: Notifications.

Each document records a `permission_group`. The Manager RAG endpoint resolves groups from authenticated server-side grants before it retrieves chunks. The Manager navigation currently uses five browser-side groups (`reports`, `product`, `inventory`, `cashierList`, and `store`) with all enabled by default. Those localStorage values are presentation state and are not trusted by the chatbot backend. Server-side overrides are stored in `manager_rag_page_permissions`; absent rows use those same verified defaults. `customers` and `notifications` currently have no Manager navigation toggle and default to available to authenticated Managers, consistent with their existing Manager routes.

Server-side overrides are provisioned by the database administrator. For example, inserting `(manager_user_id, 'reports', 0)` denies that Manager all `reports` RAG pages; add rows for each denied or explicitly allowed group as needed. If no row exists for a group, the workspace default (`true`) applies. Never send permission values from the browser as authorization evidence.

The Manager session's authorized branch assignments remain the source of branch scope. The RAG contains static guidance only, not live store, customer, sales, or inventory records. `Other Branch Stock` is indexed only for a Manager who does not have all-branch access, matching the existing Manager navigation condition.

## Index and generated cache

`00-index/manager-rag-index.json` is the allowlist. Only its `manager` documents are indexed. Each registered document includes an actual Manager `source_html`, one permission group, and a verification status. `00-index/manager-rag-chunks.json` is generated from the Markdown documents and rebuilt when indexed source content or metadata changes. Do not hand-edit the generated cache.

## Verification status

- `not_documented`: no supporting guide is registered.
- `partially_verified`: Manager page and access group are confirmed; some workflow details are shared-page adaptations or remain incomplete.
- `fully_verified`: the Manager UI, API behavior, authorization, and workflow have all been checked.

Only include steps verified against Manager sources. Do not copy Owner-only capabilities into a Manager guide. If a Manager route or permission is uncertain, leave the guide incomplete and tell the user what is not documented.
