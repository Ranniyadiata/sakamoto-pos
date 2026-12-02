# Product Matching Audit

Audit date: 2026-07-04

## Runtime Flow

Named Product and Inventory lookups no longer compare a user string directly in inventory SQL.

1. The intent router extracts the human product reference.
2. `productMatchingService.matchProduct` loads only products registered in the user's authorized branch scope.
3. Candidates are ranked across product name, barcode, product code, configured aliases, brand metadata, and synonym variants.
4. A unique match returns a product ID.
5. Product/Inventory SQL filters with `products.id = ?`.
6. Multiple credible matches return a numbered clarification prompt instead of guessing.

## Supported Matching

- Literal and case-insensitive names
- Partial names and token-order differences
- Hyphen, punctuation, whitespace, and compact-name normalization
- Filler phrase removal
- Basic singular/plural normalization
- Barcode and product-code identifiers
- Configured aliases from `product_aliases`
- Synonym groups such as Coke/Coca-Cola
- Levenshtein-based token and full-string typo tolerance
- Similarity ranking and ambiguity detection

## Match Precedence

1. Barcode or product-code identifier
2. Literal case-insensitive product name
3. Exact configured/generated alias
4. Normalized/compact name
5. Partial token match
6. Fuzzy token/string match

When similarly ranked products remain, the response is:

`I found multiple matching products ... Which one do you mean?`

## Data Sources

- `products.name`
- `products.barcode`
- `products.product_code`
- `products.off_brand`
- `product_aliases.alias`
- `product_store_inventory.store_id` for authorization scope

The aliases table is defined in `database/migrations/20260704_product_aliases.sql` and enforced by `databaseSchemaService.ensureProductAliasesTable`.

## Safety

- Restricted users never receive candidates from unauthorized branches.
- Ambiguous references do not execute attribute SQL.
- The matcher returns a product ID; the live Product/Inventory query remains the only source for stock, thresholds, price, cost, margin, and status.
