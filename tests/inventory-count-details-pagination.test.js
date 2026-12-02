const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const pages = [
  "views/owner/inventory/inventory-count-details.html",
  "views/manager/inventory-management/inventory-count-details.html"
].map(relativePath => fs.readFileSync(path.join(root, relativePath), "utf8"));

test("Owner and Manager inventory count details match the Item List pagination", () => {
  const sharedPagination = fs.readFileSync(
    path.join(root, "assets/js/table-pagination.js"),
    "utf8"
  );

  for (const page of pages) {
    assert.match(page, /table-pagination\.js\?v=inventory-count-details-1/);
    assert.match(page, /class="table-pagination table-footer inventory-count-pagination" data-items-pagination/);
    assert.match(page, /<span class="table-count" data-items-count>0 items<\/span>/);
    assert.match(page, /initialRowsPerPage:\s*10/);
    assert.match(page, /rowsPerPageOptions:\s*\[10,\s*25,\s*50,\s*100\]/);
    assert.match(page, /markupVariant:\s*"item-list"/);
    assert.match(page, /itemCount \+ \(itemCount === 1 \? " item" : " items"\)/);
    assert.match(page, /itemsPagination\.setRows\(count\.items,[\s\S]*?resetPage:\s*false/);
    assert.match(page, /renderStockChangeSummary\(\);[\s\S]*?itemsPagination\.setRows\(count\.items/);
    assert.match(page, /<section class="stock-change-summary"[\s\S]*?<\/section>\s*<div class="table-pagination table-footer inventory-count-pagination" data-items-pagination>/);
    assert.match(page, /class="table-wrap keep-table-wrap inventory-count-items-scroll"/);
    assert.match(page, /max-height:\s*440px !important/);
    assert.match(page, /\.stock-change-summary\s*\{[^}]*overflow-y:\s*hidden;[^}]*scrollbar-gutter:\s*stable;[^}]*scrollbar-width:\s*thin;/);
    assert.match(page, /\.details-page \.items-section > \.inventory-count-items-scroll\s*\{[^}]*scrollbar-gutter:\s*stable;/);
    assert.doesNotMatch(page, /\.stock-change-summary\s*\{[^}]*max-height:/);
    assert.match(page, /\.items-table thead th\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/s);
    assert.doesNotMatch(page, /<h3[^>]*>Stock Change Summary<\/h3>/);
    assert.match(page, /<section class="stock-change-summary"[\s\S]*?<\/section>\s*<div class="table-pagination table-footer inventory-count-pagination"/);
  }

  assert.match(sharedPagination, /config\.markupVariant === "item-list"/);
  assert.match(sharedPagination, /class="previous-page"[\s\S]*?data-pagination-prev/);
  assert.match(sharedPagination, /class="next-page"[\s\S]*?data-pagination-next/);
  assert.match(sharedPagination, /class="table-settings"[\s\S]*?class="rows-select" data-pagination-size/);
  assert.match(sharedPagination, /data-total-pages data-pagination-total>of 1/);
  assert.match(sharedPagination, /state\.rows\.slice\(start,\s*start \+ state\.rowsPerPage\)/);
});
