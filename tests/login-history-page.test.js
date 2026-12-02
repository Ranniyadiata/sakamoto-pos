const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const page = fs.readFileSync(
  path.join(__dirname, "..", "views", "owner", "store", "login-history.html"),
  "utf8"
);
const ownerNavigation = fs.readFileSync(
  path.join(__dirname, "..", "views", "owner", "assets", "owner-nav.js"),
  "utf8"
);
const api = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "api.js"),
  "utf8"
);

test("Login History is an Owner navigation page using Activity Logs workspace styling", function () {
  assert.match(ownerNavigation, /\["Login History", "store\/login-history\.html"\]/);
  assert.doesNotMatch(ownerNavigation, /\["Login History", "#", null, true\]/);
  assert.ok(
    ownerNavigation.indexOf('["Settings", "store/settings.html"]') >
      ownerNavigation.indexOf('["Login History", "store/login-history.html"]')
  );
  assert.match(page, /assets\/css\/role-workspace\.css/);
  assert.match(page, /assets\/css\/item-list-reference\.css/);
  assert.match(page, /class="items-page login-history-page"/);
  assert.match(page, /class="table-panel"/);
  assert.match(page, /class="table-header-actions"/);
  assert.match(page, /class="table-footer"/);
});

test("Login History has the agreed columns and loads actual records through its API", function () {
  const table = page.match(/<table class="items-table login-history-table">([\s\S]*?)<\/table>/);
  assert.ok(table);
  const headers = Array.from(table[1].matchAll(/<th>([\s\S]*?)<\/th>/g), function (match) {
    return match[1].replace(/&amp;/g, "&");
  });
  const body = table[1].match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.deepEqual(headers, ["Date & Time", "User", "Event", "Status", "Branch", "IP / Device"]);
  assert.ok(body);
  assert.match(body[1], /Loading login history/);
  assert.doesNotMatch(body[1], /<tr(?! class="empty-row")[^>]*>/);
  assert.doesNotMatch(page, /id="login-history-(?:branch|event|status)-filter"[^>]*disabled/);
  assert.doesNotMatch(page, /id="login-history-search"[^>]*disabled/);
  assert.doesNotMatch(page, /class="tool-button[^"]*" type="button" disabled/);
  assert.match(page, /window\.SakamotoApi\.getLoginHistory\(filters,\s*\{ signal:/);
  assert.match(page, /window\.SakamotoApi\.downloadLoginHistoryPdf\(loginHistoryFilters\(page\)\)/);
  assert.match(page, /loginHistoryFilters\(page\)/);
  assert.doesNotMatch(page, /login-history-(?:event|status)-filter/);
  assert.doesNotMatch(page, /eventType:|status:/);
  assert.match(page, /assets\/js\/api\.js\?v=login-history-api-/);
});

test("Login History places the icon-free PDF control after search like Activity Logs", function () {
  const searchPosition = page.indexOf('<label class="search-field" for="login-history-search">');
  const pdfPosition = page.indexOf('<button class="tool-button login-history-pdf-button" type="button">Download PDF</button>');
  assert.ok(searchPosition >= 0 && pdfPosition > searchPosition);
  assert.doesNotMatch(page.slice(pdfPosition, page.indexOf("</button>", pdfPosition)), /<svg/);
});

test("Login History shows compact device labels and IP without a details control", function () {
  assert.match(page, /deviceLabel\.textContent = formatLoginHistoryDevice\(record\.userAgent\)/);
  assert.match(page, /ip\.textContent = record\.ipAddress \|\| "IP unavailable"/);
  assert.doesNotMatch(page, /View Details|login-history-details-modal/);
  assert.match(page, /text-overflow:\s*ellipsis/);
  assert.match(page, /table-layout:\s*fixed/);
  assert.match(page, /login-history-table th:nth-child\(1\)[\s\S]*?width:\s*260px !important/);
  assert.match(page, /login-history-table th:nth-child\(2\)[\s\S]*?width:\s*195px !important/);
  assert.match(page, /owner-page \.login-history-page \.items-table td\s*\{\s*white-space:\s*normal !important/);
});

test("Login History formats common user-agents as short platform and browser labels", function () {
  const inlineScript = page.split("<script>").pop().split("</script>")[0];
  const context = {
    document: { addEventListener: function () {} },
    window: {}
  };
  vm.runInNewContext(inlineScript, context);

  assert.equal(
    context.formatLoginHistoryDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36"),
    "Windows 10 · Chrome 158"
  );
  assert.equal(
    context.formatLoginHistoryDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15"),
    "macOS 10.15.7 · Safari 17"
  );
  assert.equal(context.formatLoginHistoryDevice(""), "Unknown device");
});

test("Login History displays the recorded branch context without deriving it from assignments", function () {
  const inlineScript = page.split("<script>").pop().split("</script>")[0];
  const context = {
    document: { addEventListener: function () {} },
    window: {}
  };
  vm.runInNewContext(inlineScript, context);

  assert.equal(context.loginHistoryBranchLabel({
    eventType: "logout",
    storeId: 7,
    storeName: "Session Store"
  }), "Session Store");
  assert.equal(context.loginHistoryBranchLabel({
    eventType: "logout",
    storeId: 7,
    storeName: ""
  }), "Branch 7");
  assert.equal(context.loginHistoryBranchLabel({
    eventType: "login",
    storeId: null,
    storeName: "All Branch"
  }), "All Branch");
  assert.equal(context.loginHistoryBranchLabel({
    eventType: "login",
    storeId: null,
    storeName: ""
  }), "—");
  assert.equal(context.loginHistoryBranchLabel({
    eventType: "branch_switch",
    previousStoreId: 4,
    previousStoreName: "Previous Store",
    storeId: 5,
    storeName: "Current Store"
  }), "Previous Store → Current Store");
  assert.equal(context.loginHistoryBranchLabel({
    eventType: "branch_switch",
    previousStoreId: null,
    previousStoreName: "",
    storeId: 5,
    storeName: "Current Store"
  }), "Current Store");
  assert.equal(context.loginHistoryBranchLabel({
    eventType: "branch_switch",
    previousStoreId: 4,
    previousStoreName: "Previous Store",
    storeId: null,
    storeName: ""
  }), "Previous Store");
  assert.equal(context.loginHistoryBranchLabel({
    eventType: "branch_switch",
    previousStoreId: null,
    previousStoreName: "",
    storeId: null,
    storeName: ""
  }), "—");
});

test("Login History pagination commits successful responses and clears loading after errors", function () {
  const loadStart = page.indexOf("async function loadLoginHistory(page, requestedPage)");
  const pagerStart = page.indexOf("function updateLoginHistoryPager", loadStart);
  assert.ok(loadStart >= 0 && pagerStart > loadStart);
  const loadFunction = page.slice(loadStart, pagerStart);
  assert.match(loadFunction, /state\.requestController\.abort\(\)/);
  assert.match(loadFunction, /filters\.page = targetPage/);
  assert.match(loadFunction, /getLoginHistory\(filters, \{ signal: controller\.signal \}\)/);
  assert.match(loadFunction, /Promise\.race\(\[/);
  assert.match(loadFunction, /reject\(new Error\("Login History request timed out/);
  assert.match(loadFunction, /renderLoginHistoryError\(/);
  assert.match(loadFunction, /finally\s*\{[\s\S]*?state\.loading = false/);
  assert.doesNotMatch(loadFunction, /state\.page = targetPage/);
  assert.match(page, /buttons\[0\]\.addEventListener\("click", function \(\) \{ loadLoginHistory\(page, state\.page - 1\)/);
  assert.match(page, /buttons\[1\]\.addEventListener\("click", function \(\) \{ loadLoginHistory\(page, state\.page \+ 1\)/);
  assert.match(api, /getLoginHistory\(params, options\)[\s\S]*?options \|\| \{\}/);
});
