const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

test("Sales Summary assistant is limited to owner and manager Sales Summary pages", function () {
  const workspace = read("assets/js/role-workspace.js");
  const cashier = read("views/cashier/assets/cashier.js");
  const widget = read("assets/js/floating-ai-chatbot.js");

  assert.match(workspace, /mountFloatingAiChatbot\(card, bell\)/);
  assert.match(workspace, /floating-ai-chatbot\.js\?v=floating-ai-chatbot-28/);
  assert.match(cashier, /function mountFloatingAiChatbot\(\)/);
  assert.match(cashier, /floating-ai-chatbot\.js\?v=floating-ai-chatbot-27/);
  assert.doesNotMatch(widget, /data-chatbot-suggestions|ai-chatbot-suggestion|View Products|Create Purchase|Manage Branches/);
  assert.match(widget, /const assistantTitle = "Sakamoto AI"/);
  assert.match(widget, /Sakamoto AI is thinking/);
  assert.match(widget, /isGreetingMessage/);
  assert.match(widget, /data-chatbot-toggle/);
  assert.match(widget, /data-chatbot-close/);
  assert.match(widget, /data-chatbot-minimize/);
  assert.ok(widget.includes("(?:owner|manager)"));
  assert.ok(widget.includes("sales-summary\\.html$/i"));
  assert.doesNotMatch(widget, /role === "cashier"/);
});

test("chat UI asks questions only through the Sales Summary API helper", function () {
  const widget = read("assets/js/floating-ai-chatbot.js");
  const api = read("assets/js/api.js");

  assert.match(widget, /SakamotoApi\.askSalesSummaryQuestion/);
  assert.match(widget, /shouldUseSalesSummary\(question, history, reportPage\)/);
  assert.match(widget, /isSalesSummaryTopic\(history\[index\]\.content\)/);
  assert.doesNotMatch(widget, /if \(reportPage\) \{/);
  assert.match(widget, /textarea rows="1" maxlength="2000"/);
  assert.match(widget, /Sakamoto AI can make mistakes\. Please verify important information\./);
  assert.match(widget, /SakamotoReportFilters\.fromPage\(reportPage\)/);
  assert.match(widget, /SakamotoSalesSummaryReport\.setDateRange/);
  assert.match(api, /askSalesSummaryQuestion\(question, messages, reportFilters\)/);
  assert.match(api, /\/api\/ai\/sales-summary\/chat/);
});

test("Sales Summary chat endpoint is role-protected and combines page knowledge with authorized report totals", function () {
  const app = read("backend/app.js");
  const route = read("backend/routes/salesSummaryChatRoutes.js");
  const service = read("backend/services/salesSummaryRagService.js");

  assert.match(app, /\/api\/ai\/sales-summary/);
  assert.match(route, /requireAuth, allowRoles\("owner", "manager"\)/);
  assert.match(route, /salesSummaryRagService\.answer/);
  assert.match(route, /listSalesSummaryReport\(reportFilters, req\.user/);
  assert.match(route, /resolveSalesSummaryDateIntent\(question/);
  assert.match(route, /appliedFilters: reportFilters/);
  assert.match(route, /includeFilterOptions: false/);
  assert.match(service, /RAG", "reports", "sales-summary\.docs/);
  assert.doesNotMatch(service, /salesSummaryReportService|pool\.execute|require\(["'][^"']*database/);
  assert.equal(exists("RAG/reports/sales-summary.docs"), true);
});

test("chatbot displays concise page-source citations without internal document labels", function () {
  const widget = read("assets/js/floating-ai-chatbot.js");
  const styles = read("assets/css/floating-ai-chatbot.css");

  assert.match(widget, /appendMessageSources/);
  assert.match(widget, /Sources: /);
  assert.match(widget, /normalizeMessageSources\(result && result\.sources\)/);
  assert.match(styles, /\.ai-chatbot-source/);
  assert.doesNotMatch(widget, /Related POS pages:|Owner documentation:|Manager documentation:/);
  assert.doesNotMatch(widget, /ai-chatbot-message-time/);
});

test("chat history opens, switches, and persists conversations per authenticated role and user", function () {
  const widget = read("assets/js/floating-ai-chatbot.js");

  assert.match(widget, /data-ai-chatbot-history-toggle/);
  assert.match(widget, /aria-label="Chat history"/);
  assert.match(widget, /data-ai-chatbot-history-list/);
  assert.match(widget, /data-ai-conversation-open/);
  assert.match(widget, /function beginNewChat[\s\S]*?state\.messages = \[\];[\s\S]*?renderMessages\(widget\)/);
  assert.match(widget, /function openConversation[\s\S]*?state\.messages = conversation\.messages\.map\(copyMessage\)/);
  assert.match(widget, /sakamoto-ai-chat-history:[\s\S]*?hash/);
  assert.match(widget, /localStorage\.setItem\(state\.storageKey/);
  assert.match(widget, /state\.messages\.filter\(function \(message\) \{[\s\S]*?!message\.pending && !message\.excludeFromHistory/);
  assert.match(widget, /pendingRequests: 0/);
  assert.match(widget, /input\.disabled = false/);
  assert.match(widget, /isShortContextOnlyQuestion\(question\) && !hasRelevantConversation/);
  assert.match(widget, /\.slice\(-80\)/);
});

test("RAG stream failures show a Sakamoto AI error and clear the pending request", function () {
  const api = read("assets/js/api.js");

  assert.match(api, /window\.setTimeout\(function \(\) \{ controller\.abort\(\); \}, 35000\)/);
  assert.match(api, /if \(!result\.completed\) throw new Error\(assistantLabel \+ " is temporarily unavailable/);
  assert.match(api, /const assistantLabel = "Sakamoto AI"/);
  assert.match(api, /result\.completed = true/);
  assert.match(api, /streamRagQuestion\("manager"/);
});

test("the shared chatbot shows Manager pages and calls the Manager-only RAG stream", function () {
  const widget = read("assets/js/floating-ai-chatbot.js");
  const api = read("assets/js/api.js");

  assert.match(widget, /isManagerPage = \/\^manager\$\/i/);
  assert.match(widget, /askManagerQuestionStream\(question, history/);
  assert.match(api, /streamRagQuestion\("manager", question, messages, onToken\)/);
  assert.match(api, /"\/api\/ai\/" \+ role \+ "-rag\/chat\/stream"/);
});
