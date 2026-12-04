const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("redeemable items page uses the Phase 1 loyalty rewards fields", () => {
  const source = read("assets/js/redeemable-items-page.js");

  assert.match(source, /<th>Reward<\/th><th>Required Points<\/th><th>Status<\/th><th>Actions<\/th>/);
  assert.match(source, /Inventory Item \*/);
  assert.match(source, /Reward Display Name \*/);
  assert.match(source, /name="linkedProductId"/);
  assert.match(source, /data-product-search/);
  assert.match(source, /Search product name or barcode/);
  assert.match(source, /data-load-more-products/);
  assert.match(source, /getEligibleRedeemProducts/);
  assert.match(source, /name="name" type="text"/);
  assert.match(source, /Required Points \*/);
  assert.match(source, /Reward Image/);
  assert.match(source, /Required for new rewards/);
  assert.match(source, /Reward image is required for new rewards/);
  assert.match(source, /type="file"/);
  assert.match(source, /image\/jpeg,image\/png,image\/webp/);
  assert.match(source, /data-reward-image-preview/);
  assert.match(source, /reward-placeholder\.svg/);
  assert.match(source, /class="switch"/);
  assert.match(source, /Disabled/);
  assert.match(source, /Enabled/);
  assert.match(source, /No loyalty rewards available yet\./);

  assert.doesNotMatch(source, /redeemable-branch-filter/);
  assert.doesNotMatch(source, /Product Code \/ Barcode/);
  assert.doesNotMatch(source, /name="itemCode"/);
  assert.match(source, /Select an inventory item for this reward/);
  assert.doesNotMatch(source, /Image URL/);
  assert.doesNotMatch(source, /name="imageUrl"/);
  assert.doesNotMatch(source, /<th>Branch<\/th>/);
  assert.doesNotMatch(source, /<th>Availability<\/th>/);
  assert.doesNotMatch(source, /data-toggle-redeemable/);
  assert.doesNotMatch(source, /127873/);
});

test("mobile redeemable table hides repeated labels while keeping column headers", () => {
  const source = read("assets/js/redeemable-items-page.js");
  const owner = read("views/owner/product/redeemable-items.html");
  const manager = read("views/manager/product/redeemable-items.html");
  const mobileStyles = source.match(/@media\(max-width:640px\)\{[\s\S]*?\.redeemable-page \.reward-image-preview\{min-height:150px\}\}/);

  assert.ok(mobileStyles, "the page should retain its mobile-specific table styles");
  assert.match(mobileStyles[0], /\.redeemable-table thead,[\s\S]*?display:table-header-group!important/);
  assert.match(source, /@media\(max-width:640px\)\{\.owner-page \.redeemable-page \.redeemable-table td::before,.manager-page \.redeemable-page \.redeemable-table td::before\{content:none!important;display:none!important\}\}/);
  assert.match(owner, /redeemable-items-page\.js\?v=redeemable-delete-modal-1/);
  assert.match(manager, /redeemable-items-page\.js\?v=redeemable-delete-modal-1/);
});

test("redeemable deletion uses an accessible in-page confirmation modal", () => {
  const source = read("assets/js/redeemable-items-page.js");

  assert.match(source, /data-delete-redeemable-modal/);
  assert.match(source, /role="dialog" aria-modal="true" aria-labelledby="delete-redeemable-title"/);
  assert.match(source, /function openDeleteModal\(button\)/);
  assert.match(source, /function confirmDelete\(\)/);
  assert.match(source, /function closeDeleteModal\(restoreFocus, force\)/);
  assert.match(source, /deleteDescription\.textContent/);
  assert.match(source, /data-delete-redeemable-error role="alert"/);
  assert.doesNotMatch(source, /window\.confirm\(/);
  assert.doesNotMatch(source, /window\.alert\(error\.message \|\| "Unable to delete reward\."/);
});

test("reward placeholder uses a local image asset instead of an emoji", () => {
  const svg = read("assets/images/reward-placeholder.svg");

  assert.match(svg, /<svg/);
  assert.match(svg, /Reward gift box/);
  assert.match(svg, /linearGradient/);
  assert.doesNotMatch(svg, /127873/);
});

test("redeem item service stores global rewards with inventory product links and uploaded image paths", () => {
  const source = read("backend/services/redeemItemService.js");

  assert.match(source, /async function saveRedeemItemImage/);
  assert.match(source, /assets", "uploads", "rewards"/);
  assert.match(source, /"\/assets\/uploads\/rewards\/" \+ fileName/);
  assert.match(source, /MAX_REWARD_IMAGE_BYTES = 5 \* 1024 \* 1024/);
  assert.match(source, /Reward image is required\./);
  assert.match(source, /async function resolveRewardLinkedProduct/);
  assert.match(source, /async function listEligibleRedeemProducts/);
  assert.match(source, /COUNT\(DISTINCT stores\.id\) = \?/);
  assert.match(source, /MIN\(product_store_inventory\.in_stock\) > 0/);
  assert.match(source, /itemCode: linkedProduct\.itemCode/);
  assert.match(source, /barcode: linkedProduct\.barcode/);
  assert.match(source, /Selected inventory product must be available and in stock in every active branch/);
  assert.match(source, /stockLimit: 0/);
  assert.match(source, /storeId: null/);
  assert.match(source, /WHERE redeem_items\.is_active = 1/);

  assert.doesNotMatch(source, /Select a store assigned/);
  assert.doesNotMatch(source, /No store access is assigned/);
  assert.doesNotMatch(source, /You do not have permission to manage this redeem item/);
});

test("redeem item edits validate inventory only when the saved reward is enabled", () => {
  const service = read("backend/services/redeemItemService.js");
  const page = read("assets/js/redeemable-items-page.js");

  assert.match(service, /validateInventory: willBeAvailable/);
  assert.match(service, /settings\.validateInventory === false\s*\? await findRewardProduct\(criteria\)\s*:\s*await findEligibleRewardProduct\(criteria\)/);
  assert.match(service, /if \(willBeAvailable\) \{\s*await resolveRewardLinkedProduct/);
  assert.match(service, /SELECT id, product_id, item_code, barcode, store_id, is_available, is_active FROM redeem_items/);
  assert.match(page, /!payload\.productId && \(!editingItemId \|\| payload\.isAvailable\)/);

  assert.match(service, /async function saveRedeemItem\(body, user\) \{\s*const item = await normalizeRedeemItem\(body \|\| \{\}\)/);
  assert.match(service, /MIN\(product_store_inventory\.in_stock\) > 0/);
});

test("reward-linked inventory products are excluded from new reward choices and duplicate links are rejected", () => {
  const service = read("backend/services/redeemItemService.js");
  const page = read("assets/js/redeemable-items-page.js");

  assert.match(service, /LEFT JOIN redeem_items linked_reward[\s\S]*?linked_reward\.is_active = 1[\s\S]*?linked_reward\.id <> \?[\s\S]*?linked_reward\.id IS NULL/);
  assert.match(service, /async function assertRewardProductNotLinked\([\s\S]*?SELECT id FROM products WHERE id = \? FOR UPDATE[\s\S]*?SELECT id FROM redeem_items[\s\S]*?product_id = \? AND is_active = 1 AND id <> \?[\s\S]*?already linked to a loyalty reward/);
  assert.match(service, /assertRewardProductNotLinked\(connection, item\.productId, 0\)/);
  assert.match(service, /assertRewardProductNotLinked\(connection, item\.productId, itemId\)/);
  assert.match(page, /excludeRedeemItemId: editingItemId \|\| 0/);
});

test("redeem item APIs keep the legacy typo route available for cached clients", () => {
  const productApi = read("backend/api/shared/productManagementApi.js");
  const ownerRoutes = read("backend/routes/ownerRoutes.js");
  const managerRoutes = read("backend/routes/managerRoutes.js");

  assert.match(productApi, /function createRedeemItemManagementApi/);
  assert.match(ownerRoutes, /"\/prod_redeem-items"/);
  assert.match(managerRoutes, /"\/prod_redeem-items"/);
});

test("legacy redeem item pages redirect to the redesigned rewards module", () => {
  [
    read("views/owner/product/item-redeem-selection.html"),
    read("views/manager/product/Item-redeem.html")
  ].forEach((html) => {
    assert.match(html, /url=redeemable-items\.html/);
    assert.match(html, /window\.location\.replace\("redeemable-items\.html"\)/);
    assert.doesNotMatch(html, /Product Code \/ Barcode/);
    assert.doesNotMatch(html, /Redeem Stock Limit/);
    assert.doesNotMatch(html, /store-filter/);
  });
});
