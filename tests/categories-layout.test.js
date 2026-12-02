const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("mobile Add Category button matches the compact regular Arial typography", () => {
  for (const relativePath of [
    "views/owner/product/categories.html",
    "views/manager/product/categories.html"
  ]) {
    const html = read(relativePath);
    const mobileRuleIndex = html.lastIndexOf("@media (max-width: 760px)");
    const mobileStyles = html.slice(mobileRuleIndex, html.indexOf("</style>", mobileRuleIndex));

    assert.ok(mobileRuleIndex > -1, `${relativePath} should have a mobile-only button typography override`);
    assert.match(mobileStyles, /categories-page \.table-header-actions \.add-category-button/);
    assert.match(mobileStyles, /font-size: 12\.48px !important/);
    assert.match(mobileStyles, /font-weight: 400 !important/);
    assert.match(mobileStyles, /line-height: 12\.48px !important/);
  }
});

test("owner categories table fills the panel on desktop and tablet", () => {
  const html = read("views/owner/product/categories.html");
  const maxContentIndex = html.indexOf("width: max-content !important;");
  const desktopOverrideIndex = html.indexOf("@media (min-width: 761px)", maxContentIndex);
  const nextMobileOverrideIndex = html.indexOf("@media (max-width: 760px)", desktopOverrideIndex);

  assert.ok(maxContentIndex > -1, "the older max-content rule should remain for cascade context");
  assert.ok(desktopOverrideIndex > maxContentIndex, "desktop/tablet fix should override max-content");
  assert.ok(nextMobileOverrideIndex > desktopOverrideIndex, "desktop/tablet fix should not be inside mobile rules");

  const desktopOverride = html.slice(desktopOverrideIndex, nextMobileOverrideIndex);
  assert.match(desktopOverride, /width:\s*100% !important/);
  assert.match(desktopOverride, /min-width:\s*0 !important/);
  assert.match(desktopOverride, /table-layout:\s*fixed !important/);
  assert.match(desktopOverride, /text-overflow:\s*ellipsis !important/);
});

test("owner and manager category deletion use the application modal flow", () => {
  for (const relativePath of [
    "views/owner/product/categories.html",
    "views/manager/product/categories.html"
  ]) {
    const html = read(relativePath);
    const deleteFlowStart = html.indexOf("function deleteSelectedCategories()");
    const deleteFlowEnd = html.indexOf("function openCategoryEditor(", deleteFlowStart);

    assert.match(html, /data-category-delete-modal/);
    assert.match(html, /<h2 id="delete-category-title">Delete Category<\/h2>/);
    assert.match(html, /category-delete-header/);
    assert.match(html, /category-delete-body/);
    assert.match(html, /category-delete-footer/);
    assert.match(html, /class="category-delete-close" type="button"/);
    assert.match(html, /The items assigned to this category will be moved to No Category\./);
    assert.ok(deleteFlowStart > -1, `${relativePath} should define category deletion`);
    assert.ok(deleteFlowEnd > deleteFlowStart, `${relativePath} should delimit the category delete flow`);
    assert.doesNotMatch(html.slice(deleteFlowStart, deleteFlowEnd), /window\.(?:confirm|alert)\s*\(/);
    assert.match(html, /closeCategoryDeleteButton\.addEventListener\("click", closeCategoryDeleteModal\)/);
    assert.match(html.slice(deleteFlowStart, deleteFlowEnd), /SakamotoApi\.deleteCategory/);
    assert.match(html.slice(deleteFlowStart, deleteFlowEnd), /await loadData\(\)/);
    assert.match(html.slice(deleteFlowStart, deleteFlowEnd), /showCategoryDeleteToast/);
  }
});

test("owner and manager category tables paginate filtered API categories", () => {
  for (const relativePath of [
    "views/owner/product/categories.html",
    "views/manager/product/categories.html"
  ]) {
    const html = read(relativePath);
    const renderStart = html.indexOf("function renderCategories() {");
    const renderEnd = html.indexOf("\n      function toggleAllCategories(", renderStart);
    const renderFunction = html.slice(renderStart, renderEnd);
    const context = {
      categories: Array.from({ length: 18 }, (_, index) => ({
        name: (index < 12 ? "Match " : "Other ") + (index + 1),
        createdAt: "2026-01-01"
      })),
      products: [],
      searchInput: { value: "" },
      rowsPerPageSelect: { value: "10" },
      currentPage: 1,
      currentPageInput: { value: "", max: "" },
      pageCountTarget: { textContent: "" },
      previousPageButton: { disabled: false },
      nextPageButton: { disabled: false },
      countTarget: { textContent: "" },
      rowsBody: {
        innerHTML: "",
        querySelectorAll: () => []
      },
      selectedCategories: new Set(),
      updateCategorySelectionState: () => {},
      getCategoryProducts: () => [],
      formatDate: () => "",
      escapeAttribute: value => value,
      escapeHtml: value => value
    };
    const render = vm.runInNewContext("(" + renderFunction + ")", context);

    render();
    assert.equal((context.rowsBody.innerHTML.match(/class="category-row/g) || []).length, 10);
    assert.equal(context.pageCountTarget.textContent, "of 2");
    assert.equal(context.currentPageInput.value, "1");
    assert.equal(context.previousPageButton.disabled, true);
    assert.equal(context.nextPageButton.disabled, false);

    context.currentPage = 2;
    render();
    assert.equal((context.rowsBody.innerHTML.match(/class="category-row/g) || []).length, 8);
    assert.equal(context.currentPageInput.value, "2");
    assert.equal(context.previousPageButton.disabled, false);
    assert.equal(context.nextPageButton.disabled, true);

    context.searchInput.value = "Match";
    context.currentPage = 1;
    render();
    assert.equal((context.rowsBody.innerHTML.match(/class="category-row/g) || []).length, 10);
    assert.equal(context.countTarget.textContent, "12 categories");
    assert.equal(context.pageCountTarget.textContent, "of 2");
    assert.equal(context.currentPageInput.value, "1");
    assert.equal(context.previousPageButton.disabled, true);
    assert.equal(context.nextPageButton.disabled, false);

    context.currentPage = 2;
    render();
    assert.equal((context.rowsBody.innerHTML.match(/class="category-row/g) || []).length, 2);
    assert.equal(context.countTarget.textContent, "12 categories");
    assert.equal(context.pageCountTarget.textContent, "of 2");
    assert.equal(context.currentPageInput.value, "2");
    assert.equal(context.previousPageButton.disabled, false);
    assert.equal(context.nextPageButton.disabled, true);

    context.searchInput.value = "Other";
    context.currentPage = 2;
    render();
    assert.equal((context.rowsBody.innerHTML.match(/class="category-row/g) || []).length, 6);
    assert.equal(context.countTarget.textContent, "6 categories");
    assert.equal(context.pageCountTarget.textContent, "of 1");
    assert.equal(context.currentPageInput.value, "1");
    assert.equal(context.previousPageButton.disabled, true);
    assert.equal(context.nextPageButton.disabled, true);

    context.searchInput.value = "";
    context.rowsPerPageSelect.value = "25";
    context.currentPage = 1;
    render();
    assert.equal((context.rowsBody.innerHTML.match(/class="category-row/g) || []).length, 18);
    assert.equal(context.pageCountTarget.textContent, "of 1");
    assert.match(html, /searchInput\.addEventListener\("input", function \(\) \{\s*currentPage = 1;\s*renderCategories\(\);\s*\}\);/);
    assert.match(html, /rowsPerPageSelect\.addEventListener\("change", function \(\) \{\s*currentPage = 1;\s*renderCategories\(\);\s*\}\);/);
  }
});

test("category creation restores inactive matches and rejects only active normalized duplicates", () => {
  const productService = read("backend/services/productService.js");
  const saveCategoryStart = productService.indexOf("async function saveCategory(body)");
  const saveCategoryEnd = productService.indexOf("async function updateCategory(", saveCategoryStart);
  const saveCategory = productService.slice(saveCategoryStart, saveCategoryEnd);
  const deleteCategoryStart = productService.indexOf("async function deleteCategory(");
  const deleteCategoryEnd = productService.indexOf("function normalizeDiscount(", deleteCategoryStart);
  const deleteCategory = productService.slice(deleteCategoryStart, deleteCategoryEnd);

  assert.match(deleteCategory, /UPDATE categories SET is_active = 0/);
  assert.match(saveCategory, /LOWER\(TRIM\(name\)\) = LOWER\(\?\)/);
  assert.match(saveCategory, /Number\(category\.is_active\) === 1/);
  assert.match(saveCategory, /Number\(category\.is_active\) === 0/);
  assert.match(saveCategory, /UPDATE categories SET name = \?, is_active = 1/);
  assert.match(saveCategory, /\brestored,/);
  assert.match(saveCategory, /ER_DUP_ENTRY/);
  for (const relativePath of [
    "views/manager/product/categories.html",
    "views/owner/product/categories.html"
  ]) {
    const html = read(relativePath);
    assert.match(html, /saveResult && saveResult\.restored/);
    assert.match(html, /Category restored successfully\./);
  }
});
