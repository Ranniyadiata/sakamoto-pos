const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createOwnerRagService, retrieve } = require("../backend/services/ownerRagService");

function tempOwnerWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sakamoto-owner-rag-"));
  const ownerRoot = path.join(root, "RAG", "owner");
  const documentDir = path.join(ownerRoot, "06-reports");
  fs.mkdirSync(path.join(ownerRoot, "00-index"), { recursive: true });
  fs.mkdirSync(documentDir, { recursive: true });
  fs.writeFileSync(path.join(documentDir, "sales-summary.md"), [
    "# Sales Summary",
    "## Page Information",
    "- Verification Status: Fully Verified",
    "## Purpose",
    "Summarizes sales and refunds."
  ].join("\n"), "utf8");
  fs.writeFileSync(path.join(ownerRoot, "00-index", "owner-rag-index.json"), JSON.stringify({
    schema_version: "1.0",
    role: "owner",
    documents: [{
      document_id: "owner-sales-summary",
      page_name: "Sales Summary",
      role: "owner",
      module: "reports",
      source_html: "views/owner/reports/sales-summary.html",
      documentation_path: "RAG/owner/06-reports/sales-summary.md",
      verification_status: "fully_verified"
    }]
  }), "utf8");
  return root;
}

function addFixtureDocument(root, document, content) {
  const ownerRoot = path.join(root, "RAG", "owner");
  const absolute = path.join(ownerRoot, document.documentation_path);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content, "utf8");
  const indexPath = path.join(ownerRoot, "00-index", "owner-rag-index.json");
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  index.documents.push(Object.assign({
    role: "owner",
    verification_status: "fully_verified"
  }, document, {
    documentation_path: path.join("RAG", "owner", document.documentation_path).replace(/\\/g, "/")
  }));
  fs.writeFileSync(indexPath, JSON.stringify(index), "utf8");
}

test("owner RAG indexes only the central index and marks role owner", function () {
  const root = tempOwnerWorkspace();
  fs.writeFileSync(path.join(root, "RAG", "owner", "06-reports", "ignored.md"), "# Ignored\nDo not index.", "utf8");
  const ownerRoot = path.join(root, "RAG", "owner");
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" }
  });
  const stats = service.reindex(true);
  assert.equal(stats.document_count, 1);
  assert.ok(stats.chunk_count >= 1);
  const cache = JSON.parse(fs.readFileSync(path.join(ownerRoot, "00-index", "owner-rag-chunks.json"), "utf8"));
  assert.ok(cache.chunks.every((chunk) => chunk.role === "owner"));
  assert.ok(cache.chunks.every((chunk) => chunk.document_id === "owner-sales-summary"));
});

test("owner RAG retrieval is role-filtered and duplicate chunks are deduplicated", function () {
  const chunks = [
    { chunk_id: "a", role: "owner", page_name: "Sales Summary", module: "reports", source_html: "a.html", verification_status: "fully_verified", heading: "Purpose", content: "Sales summary refunds", terms: ["sales", "summary", "refunds"] },
    { chunk_id: "a", role: "owner", page_name: "Sales Summary", module: "reports", source_html: "a.html", verification_status: "fully_verified", heading: "Purpose", content: "Sales summary refunds", terms: ["sales", "summary", "refunds"] },
    { chunk_id: "b", role: "manager", page_name: "Manager Page", module: "reports", source_html: "b.html", verification_status: "fully_verified", heading: "Purpose", content: "sales summary", terms: ["sales", "summary"] }
  ];
  const retrieved = retrieve(chunks, "sales summary");
  assert.equal(retrieved.length, 1);
  assert.equal(retrieved[0].role, "owner");
});

test("owner RAG re-index updates document hash and chunk count", function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  const options = {
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" }
  };
  const service = createOwnerRagService(options);
  const before = service.reindex(true);
  fs.writeFileSync(path.join(ownerRoot, "06-reports", "sales-summary.md"), "# Sales Summary\n## Purpose\nUpdated sales report behavior.", "utf8");
  const after = service.reindex(true);
  const cache = JSON.parse(fs.readFileSync(path.join(ownerRoot, "00-index", "owner-rag-chunks.json"), "utf8"));
  assert.ok(after.chunk_count >= 1);
  assert.ok(after.chunk_count >= before.chunk_count - 1);
  assert.ok(cache.chunks.every((chunk) => chunk.document_hash));
});

test("owner RAG sends retrieved evidence and never trusts frontend role text", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let requestBody;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: "Use the Sales Summary report." }] } }] };
        }
      };
    }
  });
  const result = await service.answer({ question: "How do I use Sales Summary?", role: "manager" });
  assert.equal(result.reply, "Use the Sales Summary report.");
  assert.deepEqual(result.sources, ["Sales Summary"]);
  assert.match(requestBody.systemInstruction.parts[0].text, /You are Sakamoto AI/);
  assert.match(JSON.stringify(requestBody.contents), /Sales Summary/);
});

test("a rephrased POS question directly retrieves the matching Owner guide", async function () {
  const root = tempOwnerWorkspace();
  addFixtureDocument(root, {
    document_id: "owner-add-items",
    page_name: "Add Items",
    module: "products",
    source_html: "views/owner/product/add-items/add-items.html",
    documentation_path: "04-products/add-items.md"
  }, [
    "# Add Items",
    "## Step-by-Step Instructions",
    "Register a new product from Product > Item List > Add Item. Enter name, category, barcode or SKU, pricing, and branch registration, then save.",
    "## Required Information",
    "The backend requires item name and valid pricing."
  ].join("\n"));
  const ownerRoot = path.join(root, "RAG", "owner");
  const bodies = [];
  let generationCalls = 0;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      const body = JSON.parse(options.body);
      bodies.push(body);
      generationCalls += 1;
      const text = "Open Product > Item List > Add Item, enter the product details, then save.";
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text }] } }] };
      } };
    }
  });
  const result = await service.answer({ question: "How do I register a new SKU?" });
  assert.equal(result.reply, "Open Product > Item List > Add Item, enter the product details, then save.");
  assert.deepEqual(result.sources, ["Add Items"]);
  assert.equal(bodies.length, 1);
  assert.match(JSON.stringify(bodies[0].contents), /Register a new product/);
});

test("Owner greetings and common courtesies are answered without calling Gemini", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let calls = 0;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "" },
    fetchImpl: async function () {
      calls += 1;
      throw new Error("Unexpected Gemini request");
    }
  });
  const cases = [
    ["Hi!", /How can I help/],
    ["hii", /How can I help/],
    ["helo", /Hello! What can I help/],
    ["heloo", /Hello! What can I help/],
    ["heelo", /Hello! What can I help/],
    ["helloo", /Hello! What can I help/],
    ["gm", /Good morning!/],
    ["Hello", /What can I help you with/],
    ["Good morning!", /Good morning!/],
    ["Good afternoon", /Good afternoon!/],
    ["How are you?", /I’m doing well/],
    ["Thank you!", /You’re welcome/],
    ["You’re welcome", /Glad I could help/],
    ["Goodbye", /Goodbye!/],
    ["What can you do?", /Sakamoto POS features, pages, and documented workflows/]
  ];
  for (const [question, expected] of cases) {
    const result = await service.answer({ question });
    assert.match(result.reply, expected);
    assert.deepEqual(result.sources, []);
  }
  assert.equal(calls, 0);
});

test("Gemini errors use the generic Sakamoto AI fallback wording", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function () { throw new Error("private network details"); }
  });
  await assert.rejects(service.answer({ question: "How do I use Sales Summary?" }), function (error) {
    return error.status === 502 && /Sakamoto AI is temporarily unavailable/.test(error.publicMessage);
  });
});

test("a why follow-up after greetings asks for context without Gemini or Owner retrieval", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let calls = 0;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function () { calls += 1; throw new Error("Unexpected Gemini request"); }
  });
  const result = await service.answer({
    question: "why?",
    messages: [
      { role: "user", content: "hi" },
      { role: "assistant", content: "Hi! How can I help you today?" },
      { role: "user", content: "hello" },
      { role: "assistant", content: "Hello! What can I help you with?" }
    ]
  });
  assert.equal(result.reply, "What would you like me to explain?");
  assert.deepEqual(result.sources, []);
  assert.equal(calls, 0);
});

test("a why follow-up to Owner discussion retrieves with the relevant prior turn", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  const requestBodies = [];
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBodies.push(JSON.parse(options.body));
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text: "It helps review the recorded sales and refunds." }] } }] };
      } };
    }
  });
  const firstQuestion = "How do I view Sales Summary?";
  const firstAnswer = await service.answer({ question: firstQuestion });
  const secondQuestion = "Where can I find it?";
  const secondAnswer = await service.answer({
    question: secondQuestion,
    messages: [
      { role: "user", content: firstQuestion },
      { role: "assistant", content: firstAnswer.reply }
    ]
  });
  const result = await service.answer({
    question: "why?",
    messages: [
      { role: "user", content: firstQuestion },
      { role: "assistant", content: firstAnswer.reply },
      { role: "user", content: secondQuestion },
      { role: "assistant", content: secondAnswer.reply }
    ]
  });
  assert.match(result.reply, /review the recorded sales/);
  assert.deepEqual(result.sources, ["Sales Summary"]);
  assert.equal(requestBodies.length, 3);
  assert.match(JSON.stringify(requestBodies[1].contents), /How do I view Sales Summary/);
  assert.match(JSON.stringify(requestBodies[1].contents), /Where can I find it/);
  assert.match(JSON.stringify(requestBodies[2].contents), /Where can I find it/);
  assert.match(JSON.stringify(requestBodies[2].contents), /why\?/);
});

test("an implicit product-details follow-up uses the whole relevant Owner discussion", async function () {
  const root = tempOwnerWorkspace();
  addFixtureDocument(root, {
    document_id: "owner-add-items",
    page_name: "Add Items",
    module: "products",
    source_html: "views/owner/product/add-items/add-items.html",
    documentation_path: path.join("04-products", "add-items.md")
  }, [
    "# Add Items",
    "## Page Information",
    "- Verification Status: Fully Verified",
    "- Module: Products",
    "## Required Information",
    "The product form requires an item name and valid pricing. Select a category and branch scope. A barcode can be entered or generated when left empty."
  ].join("\n"));
  const ownerRoot = path.join(root, "RAG", "owner");
  const requestBodies = [];
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBodies.push(JSON.parse(options.body));
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text: "You’ll need the product name, valid pricing, a category, and branch scope. You can enter a barcode or leave it blank for generation." }] } }] };
      } };
    }
  });
  const result = await service.answer({
    question: "What information do I need?",
    messages: [
      { role: "user", content: "How do I add a product?" },
      { role: "assistant", content: "You can add a product through the Add Items page." },
      { role: "user", content: "Where can I find it?" },
      { role: "assistant", content: "It is in the Products module." }
    ]
  });
  assert.match(result.reply, /product name, valid pricing/);
  assert.deepEqual(result.sources, ["Add Items"]);
  assert.equal(requestBodies.length, 1);
  assert.match(JSON.stringify(requestBodies[0].contents), /How do I add a product/);
  assert.match(JSON.stringify(requestBodies[0].contents), /Where can I find it/);
  assert.match(JSON.stringify(requestBodies[0].contents), /What information do I need/);
  assert.match(JSON.stringify(requestBodies[0].contents), /barcode can be entered or generated/);
});

test("product, required-details, barcode, blank, and conditional follow-ups stay on the Add Items RAG thread", async function () {
  const root = tempOwnerWorkspace();
  addFixtureDocument(root, {
    document_id: "owner-add-items",
    page_name: "Add Items",
    module: "products",
    source_html: "views/owner/product/add-items/add-items.html",
    documentation_path: path.join("04-products", "add-items.md")
  }, [
    "# Add Items",
    "## Step-by-Step Instructions",
    "From Product > Item List, open Add Item. Enter item details, branch scope, and save.",
    "## Required Information",
    "The form requires item name and valid pricing, with a category and branch registration.",
    "## Barcode",
    "Enter a manufacturer barcode or leave the barcode empty to let the system generate a barcode when applicable. System-generated barcodes cannot be changed after creation."
  ].join("\n\n"));
  const ownerRoot = path.join(root, "RAG", "owner");
  const requestBodies = [];
  const answers = [
    "Open Add Item from Product > Item List and enter the product details.",
    "Provide an item name, valid pricing, category, and branch registration.",
    "You can enter the manufacturer barcode or leave it empty for system generation when applicable.",
    "Yes. The barcode may be left empty for system generation when applicable.",
    "If left empty, the system generates a barcode when applicable; the generated barcode cannot be changed later."
  ];
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBodies.push(JSON.parse(options.body));
      const text = answers[requestBodies.length - 1];
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text }] } }] };
      } };
    }
  });
  const transcript = [];
  const questions = [
    "How do I add a new product?",
    "What information do I need to provide?",
    "What about the barcode?",
    "Can I leave it blank?",
    "What happens if I do?"
  ];
  const results = [];
  for (const question of questions) {
    const result = await service.answer({ question, messages: transcript });
    results.push(result);
    transcript.push({ role: "user", content: question }, { role: "assistant", content: result.reply });
    assert.deepEqual(result.sources, ["Add Items"]);
  }
  assert.match(results[1].reply, /item name, valid pricing, category, and branch/);
  assert.match(results[3].reply, /barcode may be left empty/);
  assert.match(results[4].reply, /generates a barcode/);
  assert.equal(requestBodies.length, questions.length);

  const requiredInfoRequest = JSON.stringify(requestBodies[1].contents);
  assert.match(requiredInfoRequest, /How do I add a new product/);
  assert.match(requiredInfoRequest, /What information do I need to provide/);
  assert.match(requiredInfoRequest, /The form requires item name and valid pricing/);
  const finalQueryRequest = JSON.stringify(requestBodies[4].contents);
  assert.match(finalQueryRequest, /What about the barcode/);
  assert.match(finalQueryRequest, /Can I leave the barcode blank/i);
  assert.match(finalQueryRequest, /What happens if I leave the barcode blank/i);
});

test("global follow-ups retain the right Owner RAG topic across documented POS modules", async function () {
  const root = tempOwnerWorkspace();
  const cases = [
    ["Add Items", "products", "How do I add a product?", "What information do I need?", "Add a product with an item name, category, barcode, and price."],
    ["Inventory History", "inventory", "How do I review inventory history?", "What happens next?", "Inventory History shows stock movement and adjustment records."],
    ["Sales Summary", "reports", "How do I view the Sales Summary?", "Can I edit it?", "Sales Summary displays sales totals, refunds, and discounts for a filtered date range."],
    ["Receipts", "reports", "How do I review a transaction receipt?", "What if I make a mistake?", "Receipts lists completed sales transactions and their receipt details."],
    ["Purchase Order Receiving", "inventory", "How do I receive a purchase order?", "Can I do that again?", "Purchase Order Receiving records received, damaged, and missing quantities for order items."],
    ["Branch Management", "store-settings", "How do I manage branches?", "What about the other branch?", "Branch Management lets authorized users review and manage registered branches."],
    ["Customer List", "customers", "How do I find a customer?", "Where can I find it?", "Customer List supports searching and viewing customer information."],
    ["Employee Management", "employees", "Who can access employee accounts?", "Who can access it?", "Employee Management controls employee accounts and role assignments."],
    ["Sales by Item", "reports", "How do I view sales by item?", "Can you explain that further?", "Sales by Item reports sales grouped by product for the selected date range."],
    ["Notifications", "notifications", "How do I review notifications?", "Is it automatic?", "Notifications shows user-scoped history and unread status and refreshes from realtime events."],
    ["Settings", "store-settings", "How do I update store settings?", "Can I change it?", "Settings contains the documented store configuration options and save behavior."]
  ];
  cases.forEach(function (item, index) {
    addFixtureDocument(root, {
      document_id: "owner-global-context-" + index,
      page_name: item[0],
      module: item[1],
      source_html: "views/owner/" + item[1] + "/page.html",
      documentation_path: item[1] + "/global-context-" + index + ".md"
    }, "# " + item[0] + "\n## Step-by-Step Instructions\n" + item[4] + "\n## Required Information\n" + item[4]);
  });

  const ownerRoot = path.join(root, "RAG", "owner");
  const bodies = [];
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      bodies.push(JSON.parse(options.body));
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text: "I found the verified POS guidance." }] } }] };
      } };
    }
  });

  for (const item of cases) {
    const first = await service.answer({ question: item[2] });
    assert.ok(first.sources.includes(item[0]), item[0] + " root question should retrieve its page");
    const history = [
      { role: "user", content: item[2] },
      { role: "assistant", content: first.reply }
    ];
    const followUp = await service.answer({ question: item[3], messages: history });
    assert.ok(followUp.sources.includes(item[0]), item[0] + " follow-up should keep its topic");
    const sent = bodies[bodies.length - 1].contents[0].parts[0].text;
    assert.match(sent, new RegExp(item[2].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
    history.push({ role: "user", content: item[3] }, { role: "assistant", content: followUp.reply });
    const next = await service.answer({ question: "What happens next?", messages: history });
    assert.ok(next.sources.includes(item[0]), item[0] + " consecutive follow-up should keep its topic");
  }

  const switched = await service.answer({
    question: "Where can I find it?",
    messages: [
      { role: "user", content: "How do I view the Sales Summary?" },
      { role: "assistant", content: "It shows sales totals." },
      { role: "user", content: "How do I add a product?" },
      { role: "assistant", content: "Use Add Items." }
    ]
  });
  assert.ok(switched.sources.includes("Add Items"));
  assert.ok(!switched.sources.includes("Sales Summary"));
  const switchedByModule = await service.answer({
    question: "What about inventory?",
    messages: [
      { role: "user", content: "How do I view the Sales Summary?" },
      { role: "assistant", content: "It shows sales totals." }
    ]
  });
  assert.ok(switchedByModule.sources.some((page) => /inventory/i.test(page)));
  assert.ok(!switchedByModule.sources.includes("Sales Summary"));
  const afterSwitch = await service.answer({
    question: "What information do I need?",
    messages: [
      { role: "user", content: "How do I view the Sales Summary?" },
      { role: "assistant", content: "It shows sales totals." },
      { role: "user", content: "What about inventory?" },
      { role: "assistant", content: switchedByModule.reply }
    ]
  });
  assert.ok(afterSwitch.sources.some((page) => /inventory/i.test(page)));
  assert.ok(!afterSwitch.sources.includes("Sales Summary"));
  const unrelatedFollowUp = await service.answer({
    question: "What about my assignment?",
    messages: [
      { role: "user", content: "How do I view the Sales Summary?" },
      { role: "assistant", content: "It shows sales totals." }
    ]
  });
  assert.match(unrelatedFollowUp.reply, /designed to assist with the Sakamoto POS system/);
  assert.deepEqual(unrelatedFollowUp.sources, []);
});

test("add-item retrieval includes the procedure and required fields instead of only page purpose", function () {
  const root = tempOwnerWorkspace();
  addFixtureDocument(root, {
    document_id: "owner-add-items",
    page_name: "Add Items",
    module: "products",
    source_html: "views/owner/product/add-items/add-items.html",
    documentation_path: path.join("04-products", "add-items.md")
  }, [
    "# Add Items",
    "## Purpose",
    "Registers a new product in selected branches.",
    "## Step-by-Step Instructions",
    "1. Open Add Items. 2. Enter item name and required pricing/category details. 3. Select branches and save.",
    "## Required Information",
    "The product requires an item name and valid pricing."
  ].join("\n\n"));
  const ownerRoot = path.join(root, "RAG", "owner");
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" }
  });
  const cache = JSON.parse(fs.readFileSync(path.join(ownerRoot, "00-index", "owner-rag-chunks.json"), "utf8"));
  const retrieved = retrieve(cache.chunks, "How to add new item?");
  assert.ok(retrieved.some((chunk) => /Step-by-Step Instructions/i.test(chunk.heading)));
  assert.ok(retrieved.some((chunk) => /required pricing/i.test(chunk.content)));
});

test("a follow-up to an unrelated discussion is redirected to Sakamoto POS", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let requestBody;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBody = JSON.parse(options.body);
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text: JSON.stringify({
          intent: "out_of_scope", confidence: 0.99, reply: "Because water droplets separate the sunlight into colors."
        }) }] } }] };
      } };
    }
  });
  const result = await service.answer({
    question: "why?",
    messages: [
      { role: "user", content: "What makes a rainbow?" },
      { role: "assistant", content: "Sunlight passing through water separates colors." }
    ]
  });
  assert.match(result.reply, /Sakamoto AI, designed to assist with the Sakamoto POS system/);
  assert.doesNotMatch(result.reply, /water droplets/);
  assert.deepEqual(result.sources, []);
  assert.match(JSON.stringify(requestBody.contents), /What makes a rainbow/);
  assert.doesNotMatch(JSON.stringify(requestBody.contents), /Owner documentation excerpts|Summarizes sales/);
});

test("a clear new unrelated topic after Owner discussion is redirected", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let requestBody;
  let calls = 0;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      calls += 1;
      requestBody = JSON.parse(options.body);
      return { ok: true, json: async function () {
        return { candidates: [{ content: { parts: [{ text: JSON.stringify({
          intent: "out_of_scope", confidence: 0.99, reply: "Gas prices vary by location and date."
        }) }] } }] };
      } };
    }
  });
  const result = await service.answer({
    question: "How much is a gallon of gas?",
    messages: [
      { role: "user", content: "How do I add a product?" },
      { role: "assistant", content: "You can add a product through the Add Items page." }
    ]
  });
  assert.match(result.reply, /Sakamoto AI, designed to assist with the Sakamoto POS system/);
  assert.doesNotMatch(result.reply, /Gas prices/);
  assert.deepEqual(result.sources, []);
  assert.equal(calls, 1);
  assert.doesNotMatch(JSON.stringify(requestBody.contents), /Owner documentation excerpts|Summarizes sales/);
});

test("uncertain intent asks for clarification instead of answering or retrieving", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let calls = 0;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      calls += 1;
      const requestBody = JSON.parse(options.body);
      assert.equal(requestBody.generationConfig.responseMimeType, "application/json");
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: JSON.stringify({
            intent: "owner_system",
            confidence: 0.3,
            reply: "",
            retrieval_query: "unrelated",
            relevant_history_indices: []
          }) }] } }] };
        }
      };
    }
  });
  const result = await service.answer({ question: "Can you help me with that?" });
  assert.match(result.reply, /Could you name the page/);
  assert.deepEqual(result.sources, []);
  assert.equal(calls, 1);
});

test("unrelated questions use classification only and receive a POS scope redirect", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let requestBody;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: JSON.stringify({
            intent: "out_of_scope",
            confidence: 0.99,
            reply: "Paris is the capital of France."
          }) }] } }] };
        }
      };
    }
  });
  const result = await service.answer({ question: "What is the capital of France?" });
  assert.match(result.reply, /Sakamoto AI, designed to assist with the Sakamoto POS system/);
  assert.doesNotMatch(result.reply, /Paris/);
  assert.deepEqual(result.sources, []);
  assert.equal(requestBody.generationConfig.responseMimeType, "application/json");
  assert.doesNotMatch(JSON.stringify(requestBody.contents), /Owner RAG source excerpts|Summarizes sales/);
});

test("mixed greetings and Owner questions retrieve documentation in one Gemini call", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let calls = 0;
  let requestBody;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      calls += 1;
      requestBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: "The Sales Summary guide covers sales and refunds." }] } }] };
        }
      };
    }
  });
  const result = await service.answer({ question: "Good morning! How do I use Sales Summary?" });
  assert.equal(calls, 1);
  assert.deepEqual(result.sources, ["Sales Summary"]);
  assert.match(JSON.stringify(requestBody.contents), /Summarizes sales and refunds/);
});

test("follow-up retrieval uses selected history and excludes unrelated messages", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  const requestBodies = [];
  let providerRequests = 0;
  const responses = [
    JSON.stringify({
      intent: "follow_up",
      confidence: 0.98,
      reply: "",
      retrieval_query: "Sales Summary filters",
      relevant_history_indices: [0, 1]
    }),
    "You can review sales and refunds in the Sales Summary."
  ];
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBodies.push(JSON.parse(options.body));
      const text = responses.shift();
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text }] } }] };
        }
      };
    }
  });
  const result = await service.answer({
    question: "What can I filter there?",
    onRequest: function () { providerRequests += 1; },
    messages: [
      { role: "user", content: "How do I view the Sales Summary?" },
      { role: "assistant", content: "It summarizes sales and refunds." },
      { role: "user", content: "What is the weather today?" },
      { role: "assistant", content: "I do not have live weather data." }
    ]
  });
  assert.match(result.reply, /Sales Summary/);
  assert.equal(requestBodies.length, 2);
  assert.equal(providerRequests, 2);
  assert.match(JSON.stringify(requestBodies[1].contents), /How do I view the Sales Summary/);
  assert.doesNotMatch(JSON.stringify(requestBodies[1].contents), /weather today/);
  assert.ok(requestBodies[1].contents.every((content) => content.role === "user"));
});

test("weak greeting word overlap does not retrieve Owner documentation", function () {
  const chunks = makeChunks(
    "Transfer Receiving",
    "owner-transfer-receiving",
    "inventory",
    "Record good, damaged, and missing quantities."
  );
  assert.deepEqual(retrieve(chunks, "Good morning"), []);
});

test("Owner chunk cache is rebuilt when indexed Markdown changes", function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  const options = {
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" }
  };
  const service = createOwnerRagService(options);
  const cachePath = options.cachePath;
  const before = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  const currentService = createOwnerRagService(options);
  assert.equal(currentService.getStats().generated_at, before.generated_at);
  fs.writeFileSync(
    path.join(ownerRoot, "06-reports", "sales-summary.md"),
    "# Sales Summary\n## Purpose\nUpdated verified sales dashboard behavior.",
    "utf8"
  );
  createOwnerRagService(options);
  const after = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  assert.notEqual(after.chunks[0].document_hash, before.chunks[0].document_hash);
  assert.match(after.chunks.map((chunk) => chunk.content).join("\n"), /Updated verified sales dashboard behavior/);
});

test("customer point questions stay within indexed evidence when Point Adjustment is unregistered", async function () {
  const root = tempOwnerWorkspace();
  addFixtureDocument(root, {
    document_id: "owner-customer-list",
    page_name: "Customer List",
    module: "customers",
    source_html: "views/owner/customers/customer.html",
    documentation_path: path.join("01-customers", "customer-list.md")
  }, "# Customer List\n## Permissions\nCustomer List does not manually adjust loyalty points.");
  const ownerRoot = path.join(root, "RAG", "owner");
  let requestBody;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function (_url, options) {
      requestBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{
            text: "Customer List does not provide point adjustments, and I can’t verify that a usable adjustment page is available."
          }] } }] };
        }
      };
    }
  });
  const result = await service.answer({ question: "Can I adjust customer loyalty points?" });
  assert.deepEqual(result.sources, ["Customer List"]);
  assert.match(result.reply, /can’t verify/);
  assert.match(requestBody.systemInstruction.parts[0].text, /does not prove that the page or workflow is active/);
});

test("multiple related topics can retrieve more than one Owner page", function () {
  const chunks = [
    ...makeChunks("Returns and Claims", "owner-returns-claims", "purchasing", "manage supplier returns and create a claim"),
    ...makeChunks("Return Receiving", "owner-return-receiving", "purchasing", "receive replacement items for a supplier return")
  ];
  const pages = retrieve(chunks, "How do I manage a supplier return and receive replacement items?");
  assert.deepEqual(pages.map((chunk) => chunk.page_name), ["Return Receiving", "Returns and Claims"]);
});

test("unmatched Owner workflow returns a clear limitation without calling Gemini", async function () {
  const root = tempOwnerWorkspace();
  const ownerRoot = path.join(root, "RAG", "owner");
  let calls = 0;
  const service = createOwnerRagService({
    ownerRoot,
    projectRoot: root,
    indexPath: path.join(ownerRoot, "00-index", "owner-rag-index.json"),
    cachePath: path.join(ownerRoot, "00-index", "owner-rag-chunks.json"),
    settings: { apiKey: "test-key" },
    fetchImpl: async function () {
      calls += 1;
      throw new Error("Unexpected Gemini request");
    }
  });
  const result = await service.answer({ question: "How do I configure POS telemetry for unicorn devices?" });
  assert.match(result.reply, /don’t have enough verified Owner documentation/);
  assert.deepEqual(result.sources, []);
  assert.equal(calls, 0);
});

test("retrieval ranks canonical workflow pages above overlapping detail and history pages", function () {
  const chunks = [
    ...makeChunks("Inventory Counting", "owner-inventory-counting", "inventory", "complete inventory count complete updates stock"),
    ...makeChunks("Inventory Count Details", "owner-inventory-count-details", "inventory", "inventory count details history"),
    ...makeChunks("Add Items", "owner-add-items", "products", "add new product register item save"),
    ...makeChunks("Item List", "owner-item-list", "products", "view product item list"),
    ...makeChunks("Manual Purchases", "owner-manual-purchases", "purchasing", "record manual purchase add stock"),
    ...makeChunks("Manual Purchase History", "owner-manual-purchase-history", "purchasing", "manual purchase history view"),
    ...makeChunks("Tax Information", "owner-tax-information", "store-settings", "change tax settings save tax profile"),
    ...makeChunks("Settings", "owner-settings", "store-settings", "general settings save")
  ];
  assert.equal(retrieve(chunks, "How do I complete an inventory count?")[0].page_name, "Inventory Counting");
  assert.equal(retrieve(chunks, "How do I add a new product?")[0].page_name, "Add Items");
  assert.equal(retrieve(chunks, "How do I add a product?")[0].page_name, "Add Items");
  assert.equal(retrieve(chunks, "How do I record a manual purchase?")[0].page_name, "Manual Purchases");
  assert.equal(retrieve(chunks, "How do I change tax settings?")[0].page_name, "Tax Information");
});

test("plural customer wording retrieves the Customer List page", function () {
  const chunks = [
    ...makeChunks("Customer List", "owner-customer-list", "customers", "view customer details and loyalty account information"),
    ...makeChunks("Redeemable Items", "owner-redeemable-items", "products", "view redeemable reward items")
  ];
  assert.equal(retrieve(chunks, "How do I view my customers?")[0].page_name, "Customer List");
});

test("retrieval handles role questions and unsupported questions without false positives", function () {
  const chunks = [
    ...makeChunks("Employee Management", "owner-employee-list", "employees", "roles owner manager cashier stores"),
    ...makeChunks("Branch Management", "owner-branch-management", "store-settings", "manager assigned branch role"),
    ...makeChunks("Add Categories", "owner-add-categories", "products", "redeem item interface")
  ];
  assert.equal(retrieve(chunks, "Which roles can be assigned?")[0].page_name, "Employee Management");
  assert.deepEqual(retrieve(chunks, "What is the weather today?"), []);
});

function makeChunks(pageName, documentId, module, content) {
  return [
    {
      chunk_id: documentId + "-purpose",
      role: "owner",
      document_id: documentId,
      page_name: pageName,
      module,
      source_html: "views/owner/" + module + "/page.html",
      verification_status: "fully_verified",
      heading: "Purpose",
      content,
      terms: content.toLowerCase().split(/\W+/).filter(Boolean)
    }
  ];
}
