# Owner RAG Documentation Structure

This directory defines the organization for the Owner-only Sakamoto POS knowledge base.

## Purpose

The `RAG/owner/` knowledge base separates Owner documentation from general project documentation and from Manager, Cashier, and Customer knowledge. The Owner chatbot indexes only Owner-role documents registered in `owner-rag-index.json`. It splits those Markdown pages into local chunks and retrieves relevant chunks for Gemini; it does not use embeddings or a vector database.

## Module Organization

- `01-customers/`: Customer records and loyalty workflows.
- `02-employees/`: Employee management.
- `03-inventory/`: Inventory counts, valuation, alerts, adjustments, transfers, purchase orders, receiving, and suppliers.
- `04-products/`: Products, categories, discounts, promotions, barcodes, and redeemable items.
- `05-purchasing/`: Manual purchases and supplier returns or claims.
- `06-reports/`: Sales, receipt, tax, discount, void, redemption, and receiving reports.
- `07-store-settings/`: Store, branch, loyalty, tax, security, configuration, Activity Logs, and Login History.
- `08-notifications/`: Notifications and notification configuration.

## Documentation Naming

Use lowercase kebab-case names, such as `customer-list.md`, `inventory-counts.md`, `sales-summary.md`, or `store-information.md`.

Each Markdown file should document one individual page or one clearly distinct workflow. Do not rename application source files.

## Page Template

Create new page documentation from `_templates/page-documentation-template.md`. Keep the template reusable and fill it only with information verified from actual application source files.

## Owner RAG Index

`owner-rag-index.json` records the knowledge base schema and registered documents. Each document entry uses:

- `document_id`: A stable identifier such as `owner-inventory-counts`.
- `page_name`: The display name of the page.
- `role`: `owner`.
- `module`: One of the configured Owner modules.
- `source_html`: The actual Owner HTML source path.
- `related_sources`: Related JavaScript and backend source paths.
- `documentation_path`: The path relative to `RAG/owner/`.
- `verification_status`: The current documentation verification status.

Only documents verified against their source should be registered. A related page name in another document is not evidence that the route or workflow is active.

`owner-rag-chunks.json` is generated from registered Markdown pages. At startup, the Owner RAG service compares cached chunk IDs, document hashes, and indexed metadata with the current source files. It rebuilds the cache only when it is missing, invalid, or out of date. The Owner-only `/api/ai/owner-rag/reindex` endpoint can also rebuild it explicitly.

## Verification Statuses

- `not_documented`: No page documentation has been created.
- `partially_verified`: Some page behavior is verified, but gaps remain.
- `fully_verified`: The documented page behavior has been checked against actual source files.

## Registering New Owner Pages

When adding or changing page documentation:

1. Create the Markdown file in the appropriate module directory.
2. Use the verified source HTML path and exact page name.
3. Record all relevant JavaScript, backend, and database sources.
4. Set the verification status based on source evidence.
5. Add one entry to `owner-rag-index.json`.
6. Avoid duplicate entries for the same Owner page or workflow.
