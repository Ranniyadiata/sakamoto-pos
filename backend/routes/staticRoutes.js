const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { requirePageAuth } = require("../middleware/authMiddleware");
const { allowPageRoles } = require("../middleware/roleMiddleware");
const {
  injectCashierSessionGuard,
  injectLoginSessionGuard,
  renderCashierLockDocument,
  resolveCashierHtmlPath,
  setPrivateNoStore
} = require("../services/cashierLockPageService");
const env = require("../config/env");
const { createPwaHtmlHandler, injectPwaAssets } = require("../services/pwaPageService");

const navigationDiagnosticsEnabled = process.env.PERF_NAV_DIAGNOSTICS === "1";
const navigationDiagnosticPath = /^\/views\/owner\/product\/(?:item-list|categories)\.html$/i;

function createStaticRoutes(publicRoot) {
  const router = express.Router();

  router.get("/assets/api.js", (req, res) => {
    res.sendFile(path.join(publicRoot, "assets", "js", "api.js"));
  });

  router.get("/assets/add-item-api.js", (req, res) => {
    res.sendFile(path.join(publicRoot, "assets", "js", "add-item-api.js"));
  });

  router.get("/favicon.ico", (req, res) => {
    res.type("png").sendFile(path.join(publicRoot, "assets", "images", "cropped_circle_image.png"));
  });

  router.get(["/service-worker.js", "/sw.js"], (req, res) => {
    res.set({
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/"
    });
    res.type("application/javascript").sendFile(path.join(publicRoot, "pwa", "service-worker.js"));
  });

  router.get("/manifest.webmanifest", (req, res) => {
    res.set("Cache-Control", "no-cache, no-store, must-revalidate");
    res.type("application/manifest+json").sendFile(path.join(publicRoot, "pwa", "manifest.webmanifest"));
  });

  router.use("/pwa", express.static(path.join(publicRoot, "pwa"), {
    setHeaders(res, filePath) {
      if (filePath.endsWith(".webmanifest")) {
        res.type("application/manifest+json");
        res.set("Cache-Control", "no-cache, no-store, must-revalidate");
      }
    }
  }));

  const landingRoot = path.join(publicRoot, "views", "landing");
  router.get("/", async (_req, res, next) => {
    try {
      const filePath = path.join(landingRoot, "index.html");
      const html = await fs.promises.readFile(filePath, "utf8");
      const rootedHtml = html.replace("<head>", '<head>\n    <base href="/views/landing/">');
      res.type("html").send(injectPwaAssets(rootedHtml));
    } catch (error) {
      next(error);
    }
  });

  router.get(["/views/landingpage", "/views/landingpage/*"], (_req, res) => res.redirect(301, "/views/landing/"));
  router.use("/views/landing", createPwaHtmlHandler(landingRoot), express.static(landingRoot));

  router.get("/forgot-password", sendPwaHtml(publicRoot, "views", "auth", "forgot-password.html"));

  router.get("/reset-password", sendPwaHtml(publicRoot, "views", "auth", "reset-password.html"));

  router.get("/activate-account", sendPwaHtml(publicRoot, "views", "auth", "activate-account.html"));

  // Transfer evidence is served only by the authenticated, branch-checked API.
  router.get("/assets/uploads/transfer-evidence/*", (_req, res) => {
    res.status(404).type("text").send("Not found");
  });
  router.use("/assets", express.static(path.join(publicRoot, "assets")));
  const authRoot = path.join(publicRoot, "views", "auth");
  router.get(["/login", "/views/auth/login.html"], createLoginPageHandler(publicRoot));
  router.get("/views/auth/customer-login.html", async function (req, res, next) {
    try {
      setPrivateNoStore(res);
      const filePath = path.join(authRoot, "customer-login.html");
      let html = await fs.promises.readFile(filePath, "utf8");
      const clientId = env.google && env.google.clientId || "";
      html = html.replace("</head>", '<script>window.GOOGLE_CLIENT_ID=' + JSON.stringify(clientId) + '</script></head>');
      res.type("html").send(injectPwaAssets(html));
    } catch (error) {
      next(error);
    }
  });
  router.get("/views/auth/customer-register.html", async function (req, res, next) {
    try {
      setPrivateNoStore(res);
      const filePath = path.join(authRoot, "customer-register.html");
      const clientId = env.google && env.google.clientId || "";
      console.log("[static] Serving customer-register.html, clientId present:", Boolean(clientId));
      let html = await fs.promises.readFile(filePath, "utf8");
      html = html.replace("</head>", '<script>window.GOOGLE_CLIENT_ID=' + JSON.stringify(clientId) + '</script></head>');
      res.type("html").send(injectPwaAssets(html));
    } catch (error) {
      next(error);
    }
  });
  router.get("/views/auth/customer-register-email.html", async function (req, res, next) {
    try {
      setPrivateNoStore(res);
      const filePath = path.join(authRoot, "customer-register-email.html");
      let html = await fs.promises.readFile(filePath, "utf8");
      const clientId = env.google && env.google.clientId || "";
      html = html.replace("</head>", '<script>window.GOOGLE_CLIENT_ID=' + JSON.stringify(clientId) + '</script></head>');
      res.type("html").send(injectPwaAssets(html));
    } catch (error) {
      next(error);
    }
  });
  router.get("/views/auth/customer-google-complete-registration.html", sendPwaHtml(publicRoot, "views", "auth", "customer-google-complete-rgistration.html"));
  router.use("/views/auth", createPwaHtmlHandler(authRoot), express.static(authRoot));
  const ownerRoot = path.join(publicRoot, "views", "owner");
  const managerRoot = path.join(publicRoot, "views", "manager");
  router.get(
    "/views/owner/reports/receiving-reports.html",
    requirePageAuth,
    serveLockedSessionPage,
    requireReceivingReportsOwner,
    sendPwaHtml(publicRoot, "views", "owner", "reports", "receiving-reports.html")
  );
  router.get(
    "/views/owner/reports/receiving-report-details.html",
    requirePageAuth,
    serveLockedSessionPage,
    requireReceivingReportsOwner,
    sendPwaHtml(publicRoot, "views", "owner", "reports", "receiving-report-details.html")
  );
  router.get(
    "/view/owner/reports/sales-by-payment-type.html",
    requirePageAuth,
    serveLockedSessionPage,
    allowPageRoles("owner"),
    (_req, res) => res.redirect(302, "/views/owner/reports/sales-by-payment-type.html")
  );
  router.use("/views/owner", logOwnerNavigationRequest, requirePageAuth, serveLockedSessionPage, allowPageRoles("owner"), createPwaHtmlHandler(ownerRoot), express.static(ownerRoot));
  const adminRoot = path.join(publicRoot, "views", "admin");
  router.use("/views/admin", requirePageAuth, serveLockedSessionPage, allowPageRoles("admin"), createPwaHtmlHandler(adminRoot), express.static(adminRoot));
  router.use("/views/manager", requirePageAuth, serveLockedSessionPage, allowPageRoles("owner", "manager"), createPwaHtmlHandler(managerRoot), express.static(managerRoot));
  router.use("/views/user", requirePageAuth, serveLockedSessionPage, allowPageRoles("owner", "manager"), createPwaHtmlHandler(managerRoot), express.static(managerRoot));
  const cashierRoot = path.join(publicRoot, "views", "cashier");
  router.use("/views/cashier/assets", express.static(path.join(cashierRoot, "assets")));
  router.use(
    "/views/cashier",
    requirePageAuth,
    serveLockedSessionPage,
    allowPageRoles("cashier"),
    createCashierPageHandler(cashierRoot),
    express.static(cashierRoot)
  );
  const customerRoot = path.join(publicRoot, "views", "customer");
  router.use("/views/customer", requirePageAuth, serveLockedSessionPage, allowPageRoles("customer"), createPwaHtmlHandler(customerRoot), express.static(customerRoot));

  return router;
}

function logOwnerNavigationRequest(req, res, next) {
  const url = String(req.originalUrl || req.url || "");
  const pathname = url.split("?")[0];
  if (!navigationDiagnosticsEnabled ||
      !["localhost", "127.0.0.1"].includes(String(req.hostname || "").toLowerCase()) ||
      !navigationDiagnosticPath.test(pathname)) return next();

  const requestId = String(req.get("X-POS-Navigation-Diagnostic-ID") || "") || crypto.randomUUID();
  const startedAt = Date.now();
  const arrivalTime = new Date(startedAt).toISOString();
  res.setHeader("X-POS-Navigation-Diagnostic-ID", requestId);
  console.info("[navigation:express:arrival]", { requestId, url, arrivalTime });

  let completed = false;
  function reportCompletion(outcome) {
    if (completed) return;
    completed = true;
    const completedAt = Date.now();
    console.info("[navigation:express:complete]", {
      requestId,
      url,
      responseStatus: Number(res.statusCode || 0),
      completionTime: new Date(completedAt).toISOString(),
      durationMs: completedAt - startedAt,
      outcome
    });
  }

  res.once("finish", function () { reportCompletion("finish"); });
  res.once("close", function () {
    if (!res.writableFinished) reportCompletion("close");
  });
  next();
}

function sendPwaHtml(publicRoot, ...segments) {
  const filePath = path.join(publicRoot, ...segments);
  return async function servePwaDocument(req, res, next) {
    try {
      const html = await fs.promises.readFile(filePath, "utf8");
      return res.type("html").send(injectPwaAssets(html));
    } catch (error) {
      next(error);
    }
  };
}

function serveLockedSessionPage(req, res, next) {
  if (!req.authSession || !req.authSession.locked) return next();
  setPrivateNoStore(res);
  res.set("X-Session-Locked", "true");
  return res.status(423).type("html").send(
    renderCashierLockDocument(req.user, req.authSession, req.authSession.lockReturnTo)
  );
}

function requireReceivingReportsOwner(req, res, next) {
  if (String(req.user?.role || "").trim().toLowerCase() === "owner") return next();
  return res.status(403).type("text").send("Forbidden");
}

function createLoginPageHandler(publicRoot) {
  return async function serveLoginPage(req, res, next) {
    try {
      setPrivateNoStore(res);
      const loginPath = path.join(publicRoot, "views", "auth", "login.html");
      const html = await fs.promises.readFile(loginPath, "utf8");
      return res.type("html").send(injectPwaAssets(injectLoginSessionGuard(html)));
    } catch (error) {
      next(error);
    }
  };
}

function roleHomePath(user) {
  if (String(user && user.role || "").toLowerCase() === "cashier" &&
    (user.requiresBranchSelection || user.requires_branch_selection || user.branchSelectionRequired || user.branch_selection_required)) {
    return "/views/cashier/select-branch.html";
  }
  const paths = {
    owner: "/views/owner/reports/sales-summary.html",
    manager: "/views/manager/reports/Sales-summary.html",
    cashier: "/views/cashier/dashboard.html",
    customer: "/views/customer/dashboard.html"
  };
  return paths[String(user && user.role || "").toLowerCase()] || "/views/auth/login.html";
}

function createCashierPageHandler(cashierRoot) {
  return async function serveCashierPage(req, res, next) {
    try {
      setPrivateNoStore(res);
      if (req.authSession && req.authSession.locked) {
        res.set("X-Session-Locked", "true");
        return res.status(423).type("html").send(
          renderCashierLockDocument(req.user, req.authSession, req.originalUrl)
        );
      }

      if (req.method !== "GET" && req.method !== "HEAD") return next();
      const filePath = resolveCashierHtmlPath(cashierRoot, req.path);
      if (!filePath) return next();
      const html = await fs.promises.readFile(filePath, "utf8");
      const requestPath = String(req.originalUrl || req.path || "").split("?")[0].toLowerCase();
      if (["/dashboard.html", "/views/cashier/dashboard.html"].includes(requestPath) ||
          String(req.path || "").toLowerCase() === "/dashboard.html") {
        res.set("X-Offline-Shell", "cashier");
      }
      return res.type("html").send(injectPwaAssets(injectCashierSessionGuard(html)));
    } catch (error) {
      if (error && error.code === "ENOENT") return next();
      next(error);
    }
  };
}

module.exports = createStaticRoutes;
module.exports.createCashierPageHandler = createCashierPageHandler;
module.exports.createLoginPageHandler = createLoginPageHandler;
module.exports.serveLockedSessionPage = serveLockedSessionPage;
