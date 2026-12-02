(function () {
  let verificationInFlight = null;
  const VERIFY_TIMEOUT_MS = 8000;
  let loginRequestInProgress = false;

  window.addEventListener("load", verifySession);
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) verifySession();
  });
  document.addEventListener("submit", function (event) {
    if (event.target && event.target.matches && event.target.matches(".login-card")) {
      loginRequestInProgress = true;
    }
  }, true);

  function verifySession() {
    if (loginRequestInProgress) return Promise.resolve();
    if (verificationInFlight) return verificationInFlight;
    const apiBase = resolveApiBase();
    verificationInFlight = fetchWithTimeout(apiBase + "/api/auth/session-status", {
      method: "GET",
      credentials: apiBase ? "omit" : "same-origin",
      cache: "no-store",
      headers: Object.assign({ Accept: "application/json" }, authHeaders())
    }, VERIFY_TIMEOUT_MS)
      .then(function (response) {
        if (!response.ok) {
          const error = new Error("Session verification failed.");
          error.status = response.status;
          throw error;
        }
        return response.json().catch(function () { return {}; });
      })
      .then(function (status) {
        rememberStatus(status);
        if (!status.authenticated) {
          return;
        }
        if (status.locked) {
          window.location.replace(safeCashierPath(status.returnTo));
          return;
        }
        window.location.replace(roleHome(status.user && status.user.role));
      })
      .catch(function (error) {
        console.warn("[auth] login session verification did not complete.", error);
      })
      .finally(function () {
        verificationInFlight = null;
      });
    return verificationInFlight;
  }

  function safeCashierPath(value) {
    const path = String(value || "");
    return appPath(path.startsWith("/views/cashier/") ? path : "/views/cashier/dashboard.html");
  }

  function roleHome(role) {
    if (String(role || "").toLowerCase() === "cashier" && window.__lastSessionStatus &&
      (window.__lastSessionStatus.branchSelectionRequired || window.__lastSessionStatus.branch_selection_required ||
        window.__lastSessionStatus.user && (window.__lastSessionStatus.user.branchSelectionRequired || window.__lastSessionStatus.user.branch_selection_required))) {
      return appPath("/views/cashier/select-branch.html");
    }
    const paths = {
      owner: "/views/owner/reports/sales-summary.html",
      manager: "/views/manager/reports/Sales-summary.html",
      cashier: "/views/cashier/dashboard.html",
      customer: "/views/customer/dashboard.html"
    };
    return appPath(paths[String(role || "").toLowerCase()] || "/views/auth/login.html");
  }

  function rememberStatus(status) {
    window.__lastSessionStatus = status || {};
    return status;
  }

  function apiUrl(path) {
    return resolveApiBase() + path;
  }

  function appPath(path) {
    const base = appBase();
    return base ? base + path : path;
  }

  function appBase() {
    const match = String(window.location.pathname || "").match(/^(\/CAPSTONE)(?:\/|$)/i);
    return match ? match[1] : "";
  }

  function resolveApiBase() {
    if (window.location.protocol === "file:") return "";
    const hostname = String(window.location.hostname || "");
    const port = String(window.location.port || "");
    const apachePort = !port || port === "80" || port === "8080";
    if (apachePort && /\/capstone\//i.test(window.location.pathname)) {
      const host = backendHost(hostname);
      return host ? window.location.protocol + "//" + host + ":3000" : "";
    }
    return "";
  }

  function backendHost(hostname) {
    return hostname.includes(":") && hostname.charAt(0) !== "[" ? "[" + hostname + "]" : hostname;
  }

  function authHeaders() {
    try {
      const token = window.localStorage.getItem("sakamotoAuthToken") || window.sessionStorage.getItem("sakamotoAuthToken");
      return token ? { Authorization: "Bearer " + token } : {};
    } catch (error) {
      return {};
    }
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = window.setTimeout(function () {
      if (controller) controller.abort();
    }, timeoutMs);
    const requestOptions = Object.assign({}, options || {});
    if (controller) requestOptions.signal = controller.signal;
    return fetch(url, requestOptions).finally(function () {
      window.clearTimeout(timer);
    });
  }
})();
