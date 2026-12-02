const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createOwnerRagService, createManagerRagService } = require("../backend/services/ownerRagService");

const root = path.resolve(__dirname, "..");

function createService(factory, requests) {
  return factory({
    settings: { apiKey: "inventory-count-net-change-test" },
    fetchImpl: async function (_url, options) {
      requests.push(JSON.parse(options.body));
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: "Net Stock Change is the signed change in counted salable pieces." }] } }] };
        }
      };
    }
  });
}

test("Owner and Manager Inventory Count Details guides document the verified stock formula and examples", function () {
  for (const role of ["owner", "manager"]) {
    const guidePath = path.join(root, "RAG", role, role === "owner" ? "03-inventory" : "03-inventory", "inventory-count-details.md");
    const guide = fs.readFileSync(guidePath, "utf8");
    assert.match(guide, /item net change = final counted salable stock .* live salable stock used as the count baseline/i);
    assert.match(guide, /Net Stock Change = Total Stock Added .* Total Stock Removed .* Unattributed Net Change/i);
    assert.match(guide, /Counting Error\*\* is a corrected actual-stock target/i);
    assert.match(guide, /Damage.*reduce salable stock/i);
    assert.match(guide, /No net change with offsetting reasons/i);
    assert.match(guide, /PHP 100\.00/i);
    assert.match(guide, /stock_adjustments.*inventory_history/i);
  }
});

test("Owner RAG retrieves Net Stock Change explanation for the question and consecutive follow-ups", async function () {
  const requests = [];
  const service = createService(createOwnerRagService, requests);
  const history = [];
  for (const question of [
    "What is Net Stock Change?",
    "How do you calculate it?",
    "Can you give me an example?",
    "What if the counted stock is lower than the system stock?",
    "What happens if some items are damaged?"
  ]) {
    const result = await service.answer({ question, messages: history });
    assert.ok(result.sources.includes("Inventory Count Details"), question);
    const body = JSON.stringify(requests[requests.length - 1].contents);
    assert.match(body, /Net Stock Change/i, question);
    history.push({ role: "user", content: question }, { role: "assistant", content: result.reply });
  }
  assert.match(JSON.stringify(requests[1].contents), /Total Stock Added.*Total Stock Removed.*Unattributed Net Change/i);
  assert.match(JSON.stringify(requests[2].contents), /40 pcs/);
  assert.match(JSON.stringify(requests[2].contents), /PHP 100\.00/);
  assert.match(JSON.stringify(requests[4].contents), /damaged.*salable stock/i);
});

test("Manager RAG retrieves the same verified calculation only within the inventory permission", async function () {
  const requests = [];
  const service = createService(createManagerRagService, requests);
  const result = await service.answer({
    question: "How is Net Stock Change calculated?",
    allowedPermissionGroups: ["inventory"],
    availableAllStores: false
  });
  assert.ok(result.sources.includes("Inventory Count Details"));
  assert.match(JSON.stringify(requests[0].contents), /Net Stock Change = Total Stock Added.*Total Stock Removed.*Unattributed Net Change/i);

  const denied = await service.answer({
    question: "How is Net Stock Change calculated?",
    allowedPermissionGroups: ["reports"],
    availableAllStores: false
  });
  assert.ok(!denied.sources.includes("Inventory Count Details"));
  assert.doesNotMatch(JSON.stringify(requests[1].contents), /Document: Inventory Count Details/);
});
