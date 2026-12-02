const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { retrieve } = require("../backend/services/ownerRagService");
const { createManagerRagService } = require("../backend/services/managerRagService");
const { createManagerRagPermissionResolver } = require("../backend/services/managerRagPermissionService");

function tempManagerWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sakamoto-manager-rag-"));
  const managerRoot = path.join(root, "RAG", "manager");
  fs.mkdirSync(path.join(managerRoot, "00-index"), { recursive: true });
  fs.mkdirSync(path.join(managerRoot, "04-products"), { recursive: true });
  fs.mkdirSync(path.join(managerRoot, "03-inventory"), { recursive: true });
  fs.mkdirSync(path.join(root, "views", "manager", "product"), { recursive: true });
  fs.mkdirSync(path.join(root, "views", "manager", "inventory-management"), { recursive: true });
  fs.writeFileSync(path.join(managerRoot, "04-products", "item-list.md"), [
    "# Item List",
    "## Purpose",
    "Managers can search and view products available to their assigned branches."
  ].join("\n\n"), "utf8");
  fs.writeFileSync(path.join(managerRoot, "03-inventory", "inventory-counts.md"), [
    "# Inventory Counts",
    "## Purpose",
    "Managers can review inventory counts for their assigned branches."
  ].join("\n\n"), "utf8");
  fs.writeFileSync(path.join(root, "views", "manager", "product", "item-list.html"), "<h1>Item List</h1>", "utf8");
  fs.writeFileSync(path.join(root, "views", "manager", "inventory-management", "inventory-counts.html"), "<h1>Inventory Counts</h1>", "utf8");
  const documents = [
    { document_id: "manager-item-list", page_name: "Item List", role: "manager", module: "products", permission_group: "product", source_html: "views/manager/product/item-list.html", documentation_path: "RAG/manager/04-products/item-list.md", verification_status: "partially_verified" },
    { document_id: "manager-inventory-counts", page_name: "Inventory Counts", role: "manager", module: "inventory", permission_group: "inventory", source_html: "views/manager/inventory-management/inventory-counts.html", documentation_path: "RAG/manager/03-inventory/inventory-counts.md", verification_status: "partially_verified", branch_access: "assigned_only" },
    { document_id: "owner-secret", page_name: "Owner Secret", role: "owner", module: "products", permission_group: "product", source_html: "views/owner/secret.html", documentation_path: "RAG/owner/secret.md", verification_status: "fully_verified" }
  ];
  fs.writeFileSync(path.join(managerRoot, "00-index", "manager-rag-index.json"), JSON.stringify({
    schema_version: "1.0", knowledge_base: "sakamoto-manager-rag", role: "manager", modules: ["products", "inventory"], documents
  }), "utf8");
  return { root, managerRoot, documents };
}

test("Manager RAG indexes Manager documents only and enforces page groups before Gemini", async function () {
  const workspace = tempManagerWorkspace();
  const bodies = [];
  const service = createManagerRagService({
    ownerRoot: workspace.managerRoot,
    projectRoot: workspace.root,
    indexPath: path.join(workspace.managerRoot, "00-index", "manager-rag-index.json"),
    cachePath: path.join(workspace.managerRoot, "00-index", "manager-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      bodies.push(JSON.parse(options.body));
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text: "Manager item guidance." }] } }] };
      } };
    }
  });

  const denied = await service.answer({ question: "How do I search products?", allowedPermissionGroups: ["reports"] });
  assert.deepEqual(denied.sources, []);
  assert.match(denied.reply, /verified Manager documentation/);
  assert.equal(bodies.length, 0);

  const allowed = await service.answer({ question: "How do I search products?", allowedPermissionGroups: ["product"] });
  assert.deepEqual(allowed.sources, ["Item List"]);
  assert.match(JSON.stringify(bodies[0].contents), /Managers can search and view products/);
  assert.doesNotMatch(JSON.stringify(bodies[0].contents), /Owner Secret|owner-secret|RAG\/owner/);

  const cache = JSON.parse(fs.readFileSync(path.join(workspace.managerRoot, "00-index", "manager-rag-chunks.json"), "utf8"));
  assert.ok(cache.chunks.every((chunk) => chunk.role === "manager"));
});

test("Manager RAG permissions are resolved from authenticated server records, not request input", async function () {
  const calls = [];
  const database = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (/^SELECT permission_key/i.test(sql)) {
        return [[{ permission_key: "reports", is_allowed: 0 }, { permission_key: "product", is_allowed: 0 }], []];
      }
      return [[], []];
    }
  };
  const resolve = createManagerRagPermissionResolver({ pool: database, ensurePermissionTable: async function () {} });
  const permissions = await resolve({ id: 51, role: "manager" });
  assert.equal(permissions.reports, false);
  assert.equal(permissions.product, false);
  assert.equal(permissions.inventory, true);
  assert.deepEqual(calls[0].params, [51]);
  await assert.rejects(resolve({ id: 51, role: "owner" }), /Manager access is required/);
});

test("Manager conversations keep context for follow-ups and greet without a Gemini call", async function () {
  const workspace = tempManagerWorkspace();
  const bodies = [];
  const service = createManagerRagService({
    ownerRoot: workspace.managerRoot,
    projectRoot: workspace.root,
    indexPath: path.join(workspace.managerRoot, "00-index", "manager-rag-index.json"),
    cachePath: path.join(workspace.managerRoot, "00-index", "manager-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      bodies.push(JSON.parse(options.body));
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text: "Open the Item List." }] } }] };
      } };
    }
  });
  const greeting = await service.answer({ question: "Hi" });
  assert.match(greeting.reply, /How can I help/);
  assert.equal(bodies.length, 0);
  const typoGreeting = await service.answer({ question: "heloo" });
  assert.match(typoGreeting.reply, /Hello! What can I help you with/);
  assert.equal(bodies.length, 0);
  const reply = await service.answer({
    question: "Where can I find it?",
    messages: [
      { role: "user", content: "How do I search products?" },
      { role: "assistant", content: "You can search from the Item List." }
    ],
    allowedPermissionGroups: ["product"]
  });
  assert.equal(reply.reply, "Open the Item List.");
  assert.deepEqual(reply.sources, ["Item List"]);
  assert.match(JSON.stringify(bodies[0].contents), /How do I search products/);
  assert.match(JSON.stringify(bodies[0].contents), /Where can I find it/);
});

test("branch-conditioned Manager pages are excluded for all-branch accounts", function () {
  const chunks = [
    { chunk_id: "a", role: "manager", page_name: "Inventory Counts", module: "inventory", permission_group: "inventory", branch_access: "assigned_only", heading: "Purpose", content: "Inventory count procedures branch. Each Manager branch must have counts." },
    { chunk_id: "b", role: "manager", page_name: "Inventory Counts", module: "inventory", permission_group: "inventory", branch_access: "assigned", heading: "Purpose", content: "Inventory count general overview and information." }
  ];
  const allBranch = retrieve(chunks, "inventory count branch procedures", undefined, {
    role: "manager", allowedPermissionGroups: ["inventory"], availableAllStores: true
  });
  const assignedOnly = retrieve(chunks, "inventory count branch procedures", undefined, {
    role: "manager", allowedPermissionGroups: ["inventory"], availableAllStores: false
  });
  assert.ok(allBranch.every((chunk) => chunk.branch_access !== "assigned_only"));
  assert.ok(assignedOnly.some((chunk) => chunk.chunk_id === "a"));
});

test("registered Manager RAG docs point only to existing Manager pages and use valid groups", function () {
  const root = path.resolve(__dirname, "..");
  const index = JSON.parse(fs.readFileSync(path.join(root, "RAG/manager/00-index/manager-rag-index.json"), "utf8"));
  const groups = new Set(index.permission_groups);
  assert.equal(index.role, "manager");
  assert.ok(index.documents.length > 40);
  for (const document of index.documents) {
    assert.equal(document.role, "manager");
    assert.ok(groups.has(document.permission_group));
    assert.ok(fs.existsSync(path.join(root, document.source_html)), document.source_html);
    assert.ok(fs.existsSync(path.join(root, document.documentation_path)), document.documentation_path);
    assert.doesNotMatch(document.source_html, /views\/owner\//);
    assert.ok(["fully_verified", "partially_verified"].includes(document.verification_status));
  }
  const otherBranch = index.documents.find((document) => document.page_name === "Other Branch Stock");
  assert.equal(otherBranch.branch_access, "assigned_only");
});

test("the registered Other Branch Stock guide follows the Manager all-branch visibility rule", function () {
  createManagerRagService();
  const cachePath = path.join(__dirname, "../RAG/manager/00-index/manager-rag-chunks.json");
  const cache = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  const query = "Other Branch Stock page";
  const allBranch = retrieve(cache.chunks, query, undefined, {
    role: "manager", allowedPermissionGroups: ["product"], availableAllStores: true
  });
  const assignedBranches = retrieve(cache.chunks, query, undefined, {
    role: "manager", allowedPermissionGroups: ["product"], availableAllStores: false
  });
  assert.ok(allBranch.every((chunk) => chunk.page_name !== "Other Branch Stock"));
  assert.ok(assignedBranches.some((chunk) => chunk.page_name === "Other Branch Stock"));
});

test("Manager chat route is authenticated and excludes Owner accounts", function () {
  const route = fs.readFileSync(path.join(__dirname, "../backend/routes/managerRagChatRoutes.js"), "utf8");
  assert.match(route, /router\.use\(requireAuth, allowRoles\("manager"\)\)/);
  assert.match(route, /resolveManagerPermissions\(user\)/);
  assert.doesNotMatch(route, /req\.body\.allowedPermissionGroups/);
});
