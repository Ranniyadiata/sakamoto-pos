const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createProductMatchingService, normalizeProductText } = require("../backend/services/productMatchingService");

const products = [
  { id: 81, name: "COCA COLA 50CL", barcode: "5000112558272", productCode: "CC50", aliases: [] },
  { id: 82, name: "Coca Cola Zero", barcode: "5000112558000", productCode: "CCZERO", aliases: [] },
  { id: 83, name: "Coca-Cola", barcode: "5000112558111", productCode: "CCREG", aliases: [] },
  { id: 90, name: "Sprite 500ml", barcode: "480001", productCode: "SPR500", aliases: [] },
  { id: 91, name: "Lucky Me Pancit Canton", barcode: "480002", productCode: "LMPC", aliases: [] },
  { id: 92, name: "Wilkins Distilled Water", barcode: "480003", productCode: "WILK1", aliases: [] },
  { id: 93, name: "White Sugar 1/4", barcode: "480004", productCode: "WS14", aliases: ["quarter sugar"] }
];

function serviceWith(candidates) {
  return createProductMatchingService({ providers: { async fetchCandidates() { return candidates; } } });
}

test("product matching normalizes filler words, case, hyphens, spacing, and plurals", function () {
  assert.equal(normalizeProductText("Tell me about the Coca-Cola"), "coca cola");
  assert.equal(normalizeProductText("CocaCola"), "cocacola");
  assert.equal(normalizeProductText("New Branch A"), "new branch a");
  assert.equal(normalizeProductText("wilkins"), "wilkin");
  assert.equal(normalizeProductText("how about our White Sugars"), "white sugar");
});

test("exact name, barcode, and product code matches are deterministic", async function () {
  const service = serviceWith(products);
  for (const [query, expectedId] of [["COCA COLA 50CL", 81], ["coca-cola", 83], ["5000112558272", 81], ["cc50", 81]]) {
    const result = await service.matchProduct({ role: "owner" }, { query });
    assert.equal(result.status, "matched", query);
    assert.equal(result.product.id, expectedId, query);
  }
});

test("partial, compact, alias, and fuzzy references resolve human product wording", async function () {
  const cases = [
    ["sprite", 90],
    ["lucky me", 91],
    ["wilkin", 92],
    ["suger", 93],
    ["quarter sugar", 93]
  ];
  for (const [query, expectedId] of cases) {
    const result = await serviceWith(products).matchProduct({ role: "owner" }, { query });
    assert.equal(result.status, "matched", query);
    assert.equal(result.product.id, expectedId, query);
  }
  for (const query of ["cocacola", "coka cola", "coac cola"]) {
    const result = await serviceWith([products[0]]).matchProduct({ role: "owner" }, { query });
    assert.equal(result.status, "matched", query);
    assert.equal(result.product.id, 81, query);
  }
  const alias = await serviceWith([products[0]]).matchProduct({ role: "owner" }, { query: "coke" });
  assert.equal(alias.status, "matched");
  assert.equal(alias.product.id, 81);
});

test("volume plus alias wording disambiguates the intended product", async function () {
  const result = await serviceWith(products).matchProduct({ role: "owner" }, { query: "50cl coke" });
  assert.equal(result.status, "matched");
  assert.equal(result.product.id, 81);
});

test("broad matches return ranked clarification candidates instead of guessing", async function () {
  const result = await serviceWith(products).matchProduct({ role: "owner" }, { query: "coca cola" });
  assert.equal(result.status, "ambiguous");
  assert.ok(result.candidates.length >= 2);
  assert.equal(result.candidates[0].name, "COCA COLA 50CL");
  assert.ok(result.candidates.some(function (candidate) { return candidate.name === "COCA COLA 50CL"; }));
  assert.ok(result.candidates.some(function (candidate) { return candidate.name === "Coca Cola Zero"; }));
});

test("matcher returns a safe no-match result", async function () {
  const result = await serviceWith(products).matchProduct({ role: "owner" }, { query: "completely unrelated item" });
  assert.equal(result.status, "none");
  assert.match(result.reason, /No product matched/i);
});

test("barcode lookups do not fuzzy-match a different barcode", async function () {
  const service = serviceWith([products[0]]);
  const barcode = await service.matchProduct({ role: "owner" }, { query: "5000112558273" });
  const productCode = await service.matchProduct({ role: "owner" }, { query: "CC51" });
  assert.equal(barcode.status, "none");
  assert.equal(productCode.status, "none");
});

test("branch-qualified product names do not match a different product", async function () {
  const service = serviceWith([{
    id: 101,
    name: "New Branch B Isolation Test Product",
    barcode: "4800000000002",
    productCode: "FLOW-NEW-B",
    aliases: []
  }]);
  const barcode = await service.matchProduct({ role: "owner" }, { query: "4800000000001" });
  const name = await service.matchProduct({ role: "owner" }, { query: "New Branch A Flow Test Product" });
  assert.equal(barcode.status, "none");
  assert.equal(name.status, "none");
});

test("product inventory lookup resolves an ID through the matcher before SQL", function () {
  const source = fs.readFileSync(path.join(__dirname, "../backend/services/productService.js"), "utf8");
  assert.match(source, /productMatchingService\.matchProduct/);
  assert.match(source, /conditions\.push\("products\.id = \?"\)/);
  assert.doesNotMatch(source, /LOWER\(TRIM\(products\.name\)\)/);
  const matcher = fs.readFileSync(path.join(__dirname, "../backend/services/productMatchingService.js"), "utf8");
  assert.match(matcher, /products\.barcode/);
  assert.match(matcher, /products\.product_code/);
  assert.match(matcher, /product_aliases\.alias/);
});
