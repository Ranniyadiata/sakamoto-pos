(function () {
  let verificationInFlight = null;
  const VERIFY_TIMEOUT_MS = 8000;

  window.addEventListener("pageshow", verifySession);
  window.addEventListener("popstate", verifySession);

  function verifySession() {
    if (verificationInFlight) return verificationInFlight;
    document.documentElement.classList.add("cashier-session-checking");
    const request = fetchWithTimeout(apiUrl("/api/auth/session-status"), {
      method: "GET",
      credentials: resolveApiBase() ? "omit" : "same-origin",
      cache: "no-store",
      headers: Object.assign({ Accept: "application/json" }, authHeaders())
    }, VERIFY_TIMEOUT_MS);
    verificationInFlight = request
      .then(function (response) {
        if (!response.ok) {
          const error = new Error("Session verification failed.");
          error.status = response.status;
          throw error;
        }
        return response.json().catch(function () { return {}; });
      })
      .then(function (status) {
        if (!status.authenticated) {
          window.location.replace(appPath("/views/auth/login.html"));
          return;
        }
        if (status.locked) {
          persistServerLock(status);
          window.location.replace(currentCashierUrl());
          return;
        }
        if ((status.branchSelectionRequired || status.branch_selection_required ||
            status.user && (status.user.branchSelectionRequired || status.user.branch_selection_required)) &&
            !isBranchSelectionPage()) {
          window.location.replace(appPath("/views/cashier/select-branch.html"));
          return;
        }
        document.documentElement.classList.remove("cashier-session-checking");
      })
      .catch(function (error) {
        console.warn("[auth] cashier session verification did not complete.", error);
        document.documentElement.classList.remove("cashier-session-checking");
        if (error && (error.status === 401 || error.status === 403)) {
          window.location.replace(appPath("/views/auth/login.html"));
        }
      })
      .finally(function () {
        verificationInFlight = null;
      });
    return verificationInFlight;
  }

  function persistServerLock(status) {
    try {
      window.localStorage.setItem("sakamotoCashierLock", JSON.stringify({
        locked: true,
        lockTime: status.lockedAt || new Date().toISOString(),
        userId: status.user && status.user.id || null
      }));
    } catch (error) {}
  }

  function currentCashierUrl() {
    return window.location.pathname + window.location.search + window.location.hash;
  }

  function isBranchSelectionPage() {
    return /\/views\/cashier\/select-branch\.html$/i.test(window.location.pathname);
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

  function apiUrl(path) {
    return resolveApiBase() + path;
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

  function appPath(path) {
    const match = String(window.location.pathname || "").match(/^(\/CAPSTONE)(?:\/|$)/i);
    return match ? match[1] + path : path;
  }

  function authHeaders() {
    try {
      const token = window.localStorage.getItem("sakamotoAuthToken") || window.sessionStorage.getItem("sakamotoAuthToken");
      return token ? { Authorization: "Bearer " + token } : {};
    } catch (error) {
      return {};
    }
  }
})();
