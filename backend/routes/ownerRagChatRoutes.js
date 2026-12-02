const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { createOwnerRagService } = require("../services/ownerRagService");
const { ownerAiLimit, ownerAiConcurrency, ownerUsageLimit, usage } = require("../middleware/externalApiProtection");
const { getUsageSummary } = require("../services/apiUsageProtectionService");

const router = express.Router();
const ownerRagService = createOwnerRagService();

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

router.use(requireAuth, allowRoles("owner"));
router.post("/chat", ownerAiLimit, ownerAiConcurrency, usage("gemini", "owner-rag-chat"), async function (req, res, next) {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    const controller = new AbortController();
    res.once("close", () => { if (!res.writableEnded) controller.abort(); });
    const result = await ownerRagService.answer({
      question: req.body && req.body.question,
      messages: req.body && req.body.messages,
      signal: controller.signal,
      onUsage: (providerUsage) => recordGeminiUsage(res, providerUsage),
      onRequest: () => recordGeminiRequest(res)
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});
router.post("/chat/stream", ownerAiLimit, ownerAiConcurrency, usage("gemini", "owner-rag-chat-stream"), async function (req, res, next) {
  try {
    res.status(200);
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.flushHeaders();
    const send = (event, data) => {
      res.write("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
      if (typeof res.flush === "function") res.flush();
    };
    const controller = new AbortController();
    res.once("close", () => { if (!res.writableEnded) controller.abort(); });
    const result = await ownerRagService.answer({
      question: req.body && req.body.question,
      messages: req.body && req.body.messages,
      signal: controller.signal,
      onUsage: (providerUsage) => recordGeminiUsage(res, providerUsage),
      onRequest: () => recordGeminiRequest(res),
      onSources: (sources) => send("sources", sources),
      onToken: (text) => send("token", text)
    });
    send("done", { reply: result.reply, sources: result.sources || [] });
    res.end();
  } catch (error) {
    if (res.headersSent) {
      res.write("event: error\ndata: " + JSON.stringify({ message: error.publicMessage || "Sakamoto AI is temporarily unavailable. Please try again in a moment." }) + "\n\n");
      return res.end();
    }
    next(error);
  }
});
router.post("/reindex", async function (req, res, next) {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    const result = ownerRagService.reindex(req.body && req.body.force === true);
    res.json(result);
  } catch (error) {
    next(error);
  }
});
router.get("/stats", async function (req, res, next) {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.json(ownerRagService.getStats());
  } catch (error) {
    next(error);
  }
});
router.get("/usage", ownerUsageLimit, async function (_req, res, next) {
  try {
    res.set("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.json({ windowHours: 24, integrations: await getUsageSummary() });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
