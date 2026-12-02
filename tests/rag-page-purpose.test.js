const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createOwnerRagService, createManagerRagService } = require("../backend/services/ownerRagService");

function createService(factory, requests) {
  return factory({
    settings: { apiKey: "page-purpose-test" },
    fetchImpl: async function (_url, options) {
      requests.push(JSON.parse(options.body));
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: "Here is what the documented page is for." }] } }] };
        }
      };
    }
  });
}

test("indexed role pages include verified purpose and feature documentation", function () {
  for (const role of ["owner", "manager"]) {
    const index = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "RAG", role, "00-index", role + "-rag-index.json"), "utf8"));
    for (const document of index.documents) {
      assert.equal(document.role, role);
      assert.ok(fs.existsSync(path.join(__dirname, "..", document.source_html)), document.source_html);
      const guide = fs.readFileSync(path.join(__dirname, "..", document.documentation_path), "utf8");
      // Availability guides explain that legacy URLs redirect; they are not active POS pages.
      if (/Availability$/.test(document.page_name)) continue;
      assert.match(guide, /## (?:1\. )?Purpose/i, document.page_name);
      assert.match(guide, /## (?:2\. )?Page Overview|## Available Actions|## Availability/i, document.page_name);
      if (document.module === "reports") assert.match(guide, /## When to Use This Page/i, document.page_name);
    }
  }
});

test("Owner purpose, alias, comparison, audit, and contextual questions retrieve their verified guides", async function () {
  const requests = [];
  const service = createService(createOwnerRagService, requests);
  const reports = [
    ["What does Sales by Cashier do?", "Sales by Employee"],
    ["Why do we have a Receiving Reports page?", "Receiving Reports"],
    ["What is the difference between Voided Items and Voided Sales?", "Voided Items", "Voided Sales"],
    ["What is the Discounts page for?", "Discounts"]
  ];
  for (const [question, ...pages] of reports) {
    const answer = await service.answer({ question });
    for (const page of pages) assert.ok(answer.sources.includes(page), question + " should retrieve " + page);
  }
  const discountRequest = requests.find((request) => JSON.stringify(request.contents).includes("What is the Discounts page for?"));
  assert.match(JSON.stringify(discountRequest.contents), /Module: products/);
  assert.match(JSON.stringify(discountRequest.contents), /Module: reports/);

  for (const [question, page] of [
    ["What is the purpose of Activity Logs?", "Activity Logs"],
    ["What is Login History for?", "Login History"]
  ]) {
    const answer = await service.answer({ question });
    assert.ok(answer.sources.includes(page), question);
  }

  const first = await service.answer({ question: "What is the Discounts page for?" });
  const history = [
    { role: "user", content: "What is the Discounts page for?" },
    { role: "assistant", content: first.reply }
  ];
  for (const question of ["What information can I see there?", "Can I filter it by date?"]) {
    const answer = await service.answer({ question, messages: history });
    assert.ok(answer.sources.includes("Discounts"), question);
    history.push({ role: "user", content: question }, { role: "assistant", content: answer.reply });
  }
  const taxes = await service.answer({ question: "What about taxes?", messages: history });
  assert.ok(taxes.sources.includes("Taxes"));
  assert.ok(!taxes.sources.includes("Sales Summary"));
});

test("Manager page-purpose retrieval respects the page permission group", async function () {
  const requests = [];
  const service = createService(createManagerRagService, requests);
  const allowed = await service.answer({
    question: "What is the Cashier List page for?",
    allowedPermissionGroups: ["cashierList"]
  });
  assert.ok(allowed.sources.includes("Cashier List"));
  const cashierGuide = fs.readFileSync(path.join(__dirname, "..", "RAG", "manager", "02-employees", "cashier-list.md"), "utf8");
  assert.match(cashierGuide, /server-side `cashierList` permission/);
  assert.match(cashierGuide, /cannot grant a cashier all-branch access/);
  const denied = await service.answer({
    question: "What is the Cashier List page for?",
    allowedPermissionGroups: ["reports"]
  });
  assert.ok(!denied.sources.includes("Cashier List"));
  assert.ok(!JSON.stringify(requests.at(-1).contents).includes("Document: Cashier List"));
});
