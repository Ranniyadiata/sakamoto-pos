const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { createManagerRagService } = require("../services/managerRagService");
const { resolveManagerPermissions } = require("../services/managerRagPermissionService");
const { managerAiLimit, managerAiConcurrency, usage } = require("../middleware/externalApiProtection");

const router = express.Router();
const managerRagService = createManagerRagService();

function recordGeminiUsage(res, providerUsage) {
  const current = res.locals.providerUsage || {};
  res.locals.providerUsage = {
    promptTokenCount: Number(current.promptTokenCount || 0) + Number(providerUsage.promptTokenCount || 0),
    candidatesTokenCount: Number(current.candidatesTokenCount || 0) + Number(providerUsage.candidatesTokenCount || 0),
    totalTokenCount: Number(current.totalTokenCount || 0) + Number(providerUsage.totalTokenCount || 0)
  };
}

function recordGeminiRequest(res) {
  res.locals.providerRequestCount = Number(res.locals.providerRequestCount || 0) + 1;
}

function sendEvent(res, event, payload) {
  res.write("event: " + event + "\ndata: " + JSON.stringify(payload) + "\n\n");
  if (typeof res.flush === "function") res.flush();
}

router.use(requireAuth, allowRoles("manager"));

async function answerInput(req, res, streaming) {
  if (!res.locals.aiAbortController) {
    res.locals.aiAbortController = new AbortController();
    res.once("close", () => { if (!res.writableEnded) res.locals.aiAbortController.abort(); });
  }
  const user = req.user || {};
  const branchIds = Array.isArray(user.storeIds) ? user.storeIds.map(Number).filter((id) => Number.isInteger(id) && id > 0) : [];
  if (!branchIds.length) {
    const error = new Error("Your Manager account has no authorized branch access.");
    error.status = 403;
    error.publicMessage = error.message;
    throw error;
  }
  const permissions = await resolveManagerPermissions(user);
  const allowedPermissionGroups = Object.keys(permissions).filter((key) => permissions[key] === true);
  const input = {
    question: req.body && req.body.question,
    messages: req.body && req.body.messages,
    signal: res.locals.aiAbortController && res.locals.aiAbortController.signal,
    onUsage: (providerUsage) => recordGeminiUsage(res, providerUsage),
    onRequest: () => recordGeminiRequest(res),
    allowedPermissionGroups,
    availableAllStores: Boolean(user.availableAllStores || user.available_all_stores || user.allBranchAccess)
  };
  if (!streaming) return managerRagService.answer(input);
  input.onSources = (sources) => sendEvent(res, "sources", sources);
  input.onToken = (text) => sendEvent(res, "token", text);
  return managerRagService.answer(input);
}

router.post("/chat", managerAiLimit, managerAiConcurrency, usage("gemini", "manager-rag-chat"), async function (req, res, next) {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.json(await answerInput(req, res, false));
  } catch (error) {
    next(error);
  }
});

router.post("/chat/stream", managerAiLimit, managerAiConcurrency, usage("gemini", "manager-rag-chat-stream"), async function (req, res, next) {
  try {
    res.status(200);
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.flushHeaders();
    const result = await answerInput(req, res, true);
    sendEvent(res, "done", { reply: result.reply, sources: result.sources || [] });
    res.end();
  } catch (error) {
    if (res.headersSent) {
      sendEvent(res, "error", { message: error.publicMessage || "Sakamoto AI is temporarily unavailable. Please try again in a moment." });
      return res.end();
    }
    next(error);
  }
});

module.exports = router;
