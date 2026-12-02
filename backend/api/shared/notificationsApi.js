const express = require("express");
const {
  getNotificationEmailPreferences,
  getUnreadNotificationCount,
  listNotificationModules,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  saveNotificationEmailPreferences,
  sendNotificationEmailNow,
  subscribeToNotificationEvents,
  getUserNotificationModulePreferences,
  saveUserNotificationModulePreferences
} = require("../../services/notificationService");
const {
  getInventoryNotificationCounts,
  markInventoryNotificationsForTabRead,
  refreshInventoryAlertNotifications
} = require("../../services/inventoryWorkflowNotificationService");
const {
  getBusinessReportEmailPreferences,
  saveBusinessReportEmailPreferences,
  sendBusinessReportEmailNow
} = require("../../services/businessReportEmailService");

const router = express.Router();
const { reportEmailLimit, notificationEmailLimit } = require("../../middleware/externalApiProtection");

async function refreshBellInventoryAlerts() {
  try {
    await refreshInventoryAlertNotifications();
  } catch (error) {
    console.error("[inventory-notifications] Unable to refresh bell inventory alerts.", error);
  }
}

router.get("/", async (req, res, next) => {
  try {
    await refreshBellInventoryAlerts();
    res.json(await listNotifications(req.user || null, req.query || {}));
  } catch (error) {
    next(error);
  }
});

router.get("/unread-count", async (req, res, next) => {
  try {
    await refreshBellInventoryAlerts();
    res.json({ unreadCount: await getUnreadNotificationCount(req.user || null, { skipSync: true }) });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory-badges", async (req, res, next) => {
  try {
    res.json(await getInventoryNotificationCounts(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/inventory-badges/:type/read", async (req, res, next) => {
  try {
    res.json(await markInventoryNotificationsForTabRead(req.params.type, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.get("/modules", async (req, res, next) => {
  try {
    res.json(listNotificationModules());
  } catch (error) {
    next(error);
  }
});

router.get("/email-preferences", async (req, res, next) => {
  try {
    res.json(await getNotificationEmailPreferences(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.put("/email-preferences", async (req, res, next) => {
  try {
    res.json(await saveNotificationEmailPreferences(req.user || null, req.body || {}));
  } catch (error) {
    next(error);
  }
});

router.get("/reports/email-preferences", async (req, res, next) => {
  try {
    res.json(await getBusinessReportEmailPreferences(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.put("/reports/email-preferences", async (req, res, next) => {
  try {
    res.json(await saveBusinessReportEmailPreferences(req.user || null, req.body || {}));
  } catch (error) {
    next(error);
  }
});

router.get("/module-preferences", async (req, res, next) => {
  try {
    res.json(await getUserNotificationModulePreferences(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.put("/module-preferences", async (req, res, next) => {
  try {
    res.json(await saveUserNotificationModulePreferences(req.user || null, req.body || {}));
  } catch (error) {
    next(error);
  }
});

router.post("/reports/:key/send", reportEmailLimit, async (req, res, next) => {
  try {
    res.json(await sendBusinessReportEmailNow(req.user || null, req.params.key, req.body || {}));
  } catch (error) {
    next(error);
  }
});

router.get("/stream", async (req, res, next) => {
  let heartbeat = null;
  let unsubscribe = function () {};
  let closed = false;

  function send(eventName, payload) {
    if (closed || res.destroyed || res.writableEnded) return;
    res.write("event: " + eventName + "\n");
    res.write("data: " + JSON.stringify(payload || {}) + "\n\n");
  }

  function cleanup() {
    if (closed) return;
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    unsubscribe();
  }

  req.once("aborted", cleanup);
  res.once("close", cleanup);

  try {
    res.status(200);
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });
    if (typeof res.flushHeaders === "function") res.flushHeaders();
    if (closed) return;

    unsubscribe = subscribeToNotificationEvents(req.user || null, {
      emit: send,
      close: cleanup
    });
    if (closed) {
      unsubscribe();
      return;
    }

    const unreadCount = await getUnreadNotificationCount(req.user || null, { skipSync: true });
    if (closed) return;
    send("ready", {
      unreadCount,
      serverTime: new Date().toISOString()
    });

    heartbeat = setInterval(function () {
      send("heartbeat", { serverTime: new Date().toISOString() });
    }, 30000);
  } catch (error) {
    cleanup();
    if (res.headersSent) {
      res.end();
      return;
    }
    next(error);
  }
});

router.post("/read-all", async (req, res, next) => {
  try {
    res.json(await markAllNotificationsRead(req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/send-email", notificationEmailLimit, async (req, res, next) => {
  try {
    res.json(await sendNotificationEmailNow(req.params.id, req.user || null));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/read", async (req, res, next) => {
  try {
    res.json(await markNotificationRead(req.params.id, req.user || null));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
