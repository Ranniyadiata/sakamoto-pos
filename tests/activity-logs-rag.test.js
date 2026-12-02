const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { classifyActivity } = require("../backend/middleware/activityAuditMiddleware");
const { createOwnerRagService } = require("../backend/services/ownerRagService");

const guidePath = path.join(__dirname, "..", "RAG", "owner", "07-store-settings", "activity-logs.md");

function makeService(requests) {
  return createOwnerRagService({
    settings: { apiKey: "activity-logs-rag-test" },
    fetchImpl: async function (_url, options) {
      requests.push(JSON.parse(options.body));
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: "Here are the verified Activity Logs details." }] } }] };
        }
      };
    }
  });
}

test("Activity Logs guide documents actual product and category audit actions", function () {
  const guide = fs.readFileSync(guidePath, "utf8");
  const cases = [
    ["POST", "/api/owner/products", {}, "Create product"],
    ["PUT", "/api/owner/products/12", {}, "Update product"],
    ["DELETE", "/api/owner/products/12", {}, "Delete product"],
    ["DELETE", "/api/owner/products/12", {}, "Delete product from branch", { storeId: 4 }],
    ["POST", "/api/owner/products/categories", {}, "Create product category"],
    ["PUT", "/api/owner/products/categories/5", {}, "Update product category"],
    ["DELETE", "/api/owner/products/categories/5", {}, "Delete product category"]
  ];

  for (const [method, originalUrl, body, action, query] of cases) {
    const event = classifyActivity({ method, originalUrl, body, query });
    assert.equal(event.module, "Product Management", originalUrl);
    assert.equal(event.action, action, originalUrl);
    assert.ok(guide.includes(action), "guide should explain " + action);
  }
  assert.match(guide, /\*\*Products\*\* module maintains the product catalog and product categories/i);
  assert.match(guide, /Product image requests, reserved-barcode requests, similar-product lookups, sale routes, and ordinary read requests are explicitly excluded/i);

  const discountEvent = classifyActivity({ method: "POST", originalUrl: "/api/owner/products/discounts", body: {} });
  assert.equal(discountEvent.module, "Product Management");
  assert.equal(discountEvent.action, "Create product");
  assert.match(guide, /discount create\/update\/delete requests can therefore be labeled/i);
});

test("Activity Logs guide catalogs actual event modules and explains page visibility limits", function () {
  const guide = fs.readFileSync(guidePath, "utf8");
  const middleware = fs.readFileSync(path.join(__dirname, "..", "backend", "middleware", "activityAuditMiddleware.js"), "utf8");
  const modules = [
    "Branch Management", "Purchasing Management", "Inventory Management", "Supplier Management",
    "Product Management", "POS & Sales", "Refund & Receipt Management", "Cashier Operations",
    "Customer Accounts", "Loyalty Management", "Notifications & Reports"
  ];

  for (const module of modules) {
    assert.ok(middleware.includes('event("' + module + '"'), "middleware should classify " + module);
    assert.ok(guide.includes(module), "guide should explain " + module);
  }
  assert.match(guide, /All Modules.*excludes Purchasing Management, Inventory Management, POS & Sales, Notifications & Reports, and Loyalty Management/s);
  assert.match(guide, /Sign-ins, sign-outs, and session events belong to the separate \*\*Login History\*\* page/);
  assert.match(guide, /Employee\/Manager account changes and ordinary report\/page reads are not classified/);
});

test("Owner RAG retrieves Activity Logs event meanings for natural questions and follow-ups", async function () {
  const requests = [];
  const service = makeService(requests);
  const first = await service.answer({ question: "What product activities are recorded in Activity Logs?" });
  assert.ok(first.sources.includes("Activity Logs"));
  const firstPrompt = JSON.stringify(requests.at(-1).contents);
  assert.match(firstPrompt, /Create product/);
  assert.match(firstPrompt, /Delete product category/);
  assert.match(firstPrompt, /Product Management/);

  const messages = [
    { role: "user", content: "What product activities are recorded in Activity Logs?" },
    { role: "assistant", content: first.reply }
  ];
  const followUp = await service.answer({
    question: "Why do those activities appear, and what other modules are included?",
    messages
  });
  assert.ok(followUp.sources.includes("Activity Logs"));
  const followUpPrompt = JSON.stringify(requests.at(-1).contents);
  assert.match(followUpPrompt, /middleware records supported create, update, and delete API requests/);
  assert.match(followUpPrompt, /Purchasing Management/);
  assert.match(followUpPrompt, /Notifications & Reports/);

  const moduleCases = [
    ["Branch Management", "Update branch configuration"],
    ["Purchasing Management", "Receive purchase order"],
    ["Inventory Management", "Complete inventory count"],
    ["Supplier Management", "Change supplier status"],
    ["POS & Sales", "Void sale"],
    ["Refund & Receipt Management", "Process refund"],
    ["Cashier Operations", "Authorize Shift Summary access"],
    ["Customer Accounts", "Customer registration"],
    ["Loyalty Management", "Award loyalty points"],
    ["Notifications & Reports", "Generate AI report"]
  ];
  for (const [module, action] of moduleCases) {
    await service.answer({ question: "What actions are recorded for " + module + " in Activity Logs?" });
    assert.match(JSON.stringify(requests.at(-1).contents), new RegExp(action));
  }
});

test("Owner RAG interprets rough English and contextual Activity Logs follow-ups", async function () {
  const requests = [];
  const service = makeService(requests);
  const messages = [];
  const first = await service.answer({ question: "idk understand the brnches in the activty logs" });
  assert.ok(first.sources.includes("Activity Logs"));
  assert.match(JSON.stringify(requests.at(-1).contents), /purpose/);
  messages.push(
    { role: "user", content: "idk understand the brnches in the activty logs" },
    { role: "assistant", content: first.reply }
  );

  for (const question of ["what this branches do?", "who did that changes?", "where i can see it?", "why this happen?"]) {
    const result = await service.answer({ question, messages });
    assert.ok(result.sources.includes("Activity Logs"), question + " should retain the Activity Logs topic");
    const prompt = JSON.stringify(requests.at(-1).contents);
    assert.match(prompt, /Activity Logs/);
    messages.push({ role: "user", content: question }, { role: "assistant", content: result.reply });
  }
});

test("Manager natural-language rewriting stays within authorized Manager documentation", async function () {
  const requests = [];
  const { createManagerRagService } = require("../backend/services/managerRagService");
  const service = createManagerRagService({
    settings: { apiKey: "activity-logs-manager-test" },
    fetchImpl: async function (_url, options) {
      requests.push(JSON.parse(options.body));
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: "Here is the verified Manager page guidance." }] } }] };
        }
      };
    }
  });
  const result = await service.answer({
    question: "what this branches do?",
    allowedPermissionGroups: ["store"]
  });
  assert.ok(result.sources.length > 0);
  assert.doesNotMatch(JSON.stringify(requests[0].contents), /Owner-only Activity Logs|Owner documentation excerpts|owner-activity-logs/);

  const productResult = await service.answer({
    question: "what does the prodcut list do?",
    allowedPermissionGroups: ["product"]
  });
  assert.ok(productResult.sources.includes("Item List"));
  assert.match(JSON.stringify(requests[1].contents), /purpose/);
  assert.doesNotMatch(JSON.stringify(requests[1].contents), /Owner-only Activity Logs|owner-activity-logs/);
});

test("uninterpretable text asks for clarification instead of surfacing a provider error", async function () {
  const { createOwnerRagService } = require("../backend/services/ownerRagService");
  const service = createOwnerRagService({
    settings: { apiKey: "activity-logs-clarification-test" },
    fetchImpl: async function () { throw new Error("simulated intent provider failure"); }
  });
  const result = await service.answer({ question: "what does that thing do?" });
  assert.match(result.reply, /not sure|which page|describe what/i);
  assert.doesNotMatch(result.reply, /temporarily unavailable/i);
  assert.deepEqual(result.sources, []);
});
