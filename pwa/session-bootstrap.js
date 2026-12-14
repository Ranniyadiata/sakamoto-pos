(function () {
  "use strict";

  var isStandalone = Boolean(
    window.matchMedia && window.matchMedia("(display-mode: standalone)").matches
  ) || navigator.standalone === true;
  var pathname = String(window.location.pathname || "");
  var isProtectedPage = /^\/views\/(?:owner|manager|user|cashier|customer)(?:\/|$)/i.test(pathname);
  var isAuthPage = /^\/views\/auth\/(?:login|customer-login)\.html$/i.test(pathname);
  var initialState = { checked: false, authenticated: null, offline: false };
  window.__SAKAMOTO_PWA_SESSION_READY__ = Promise.resolve(initialState);

  if (!isStandalone || (!isProtectedPage && !isAuthPage)) return;

  var nativeFetch = window.fetch.bind(window);
  var checkingClass = "sakamoto-pwa-session-checking";
  var redirecting = false;
  var verificationFailed = false;

  if (isProtectedPage) {
    document.documentElement.classList.add(checkingClass);
    var style = document.createElement("style");
    style.textContent = "html." + checkingClass + " body{visibility:hidden!important}";
    document.head.appendChild(style);
  }

  var sessionResponseReceived = false;
  var sessionPromise = nativeFetch("/api/auth/session-status?remember=1", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: Object.assign({ Accept: "application/json" }, authHeaders())
  }).then(function (response) {
    sessionResponseReceived = true;
    if (response.status === 401 || response.status === 403) {
      return unauthenticatedState();
    }
    if (!response.ok) {
      throw new Error("Session verification returned HTTP " + response.status + ".");
    }
    return response.json().then(function (status) {
      var state = Object.assign({ checked: true }, status || {});
      if (state.authenticated === true && state.user && typeof state.user === "object") {
        persistUser(state.user);
        migrateExistingSessionToken();
        if (state.sessionCookieAvailable === false) {
          return confirmSessionCookie().then(function (cookieAvailable) {
            if (!cookieAvailable) {
              showCookieNotice(true);
              return state;
            }
            var destinationAfterCookieCheck = destinationForAuthenticatedUser(state.user);
            if (destinationAfterCookieCheck) redirect(destinationAfterCookieCheck);
            return state;
          });
        }
        var destination = destinationForAuthenticatedUser(state.user);
        if (destination) redirect(destination);
        return state;
      }
      if (state.authenticated === false) return unauthenticatedState();
      throw new Error("Session status did not include an authentication result.");
    });
  }).catch(function (error) {
    var cachedUser = readStoredUser();
    if (!sessionResponseReceived && cachedUser) {
      return { checked: true, authenticated: true, user: cachedUser, offline: true };
    }
    if (navigator.onLine === false && isProtectedPage) {
      redirect("/pwa/offline.html");
      return { checked: true, authenticated: false, offline: true };
    }
    verificationFailed = true;
    showVerificationError(error);
    return { checked: true, authenticated: null, verificationFailed: true, error: error };
  }).finally(function () {
    if (!redirecting && !verificationFailed) {
      document.documentElement.classList.remove(checkingClass);
    }
  });

  window.__SAKAMOTO_PWA_SESSION_READY__ = sessionPromise;
  window.fetch = function (input, init) {
    if (!isProtectedPage || !isApiRequest(input) || isSessionBootstrapRequest(input)) {
      return nativeFetch(input, init);
    }
    return sessionPromise.then(function (state) {
      if (redirecting || !state || state.authenticated !== true) {
        return Promise.reject(createSessionGateError());
      }
      return nativeFetch(input, init);
    });
  };

  function unauthenticatedState() {
    var state = { checked: true, authenticated: false, user: null };
    if (isProtectedPage) redirect(loginPath());
    else if (isAuthPage) showCookieNotice(false);
    return state;
  }

  function authHeaders() {
    try {
      var token = window.localStorage.getItem("sakamotoAuthToken") ||
        window.sessionStorage.getItem("sakamotoAuthToken");
      return token ? { Authorization: "Bearer " + token } : {};
    } catch (error) {
      return {};
    }
  }

  function confirmSessionCookie() {
    return nativeFetch("/api/auth/session-status?remember=1", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    }).then(function (response) {
      if (!response.ok) return false;
      return response.json().then(function (status) {
        return Boolean(status && status.authenticated === true && status.sessionCookieAvailable === true);
      });
    }).catch(function () {
      return false;
    });
  }

  function persistUser(user) {
    try {
      var value = JSON.stringify(user);
      window.localStorage.setItem("sakamotoUser", value);
      window.sessionStorage.setItem("sakamotoUser", value);
    } catch (error) {}
  }

  function migrateExistingSessionToken() {
    try {
      var localToken = window.localStorage.getItem("sakamotoAuthToken");
      var sessionToken = window.sessionStorage.getItem("sakamotoAuthToken");
      if (!localToken && sessionToken) window.localStorage.setItem("sakamotoAuthToken", sessionToken);
      if (sessionToken) window.sessionStorage.removeItem("sakamotoAuthToken");
    } catch (error) {}
  }

  function readStoredUser() {
    try {
      var user = JSON.parse(window.localStorage.getItem("sakamotoUser") ||
        window.sessionStorage.getItem("sakamotoUser") || "null");
      return user && typeof user === "object" ? user : null;
    } catch (error) {
      return null;
    }
  }

  function destinationForAuthenticatedUser(user) {
    var role = String(user && user.role || "").toLowerCase();
    var isCustomerPath = /^\/views\/customer(?:\/|$)/i.test(pathname);
    var isCashierPath = /^\/views\/cashier(?:\/|$)/i.test(pathname);

    if (isAuthPage) return roleHome(role, user);
    if (isCustomerPath && role !== "customer") return roleHome(role, user);
    if (!isCustomerPath && role === "customer") return "/views/customer/dashboard.html";
    if (isCashierPath && role !== "cashier") return roleHome(role, user);
    if (role === "cashier" && needsBranchSelection(user) &&
        !/\/views\/cashier\/select-branch\.html$/i.test(pathname)) {
      return "/views/cashier/select-branch.html";
    }
    return "";
  }

  function roleHome(role, user) {
    if (role === "customer") return "/views/customer/dashboard.html";
    if (role === "cashier") {
      return needsBranchSelection(user)
        ? "/views/cashier/select-branch.html"
        : "/views/cashier/dashboard.html";
    }
    if (role === "owner") return "/views/owner/reports/sales-summary.html";
    if (role === "manager" || role === "user") return "/views/manager/reports/Sales-summary.html";
    return "/views/auth/login.html";
  }

  function needsBranchSelection(user) {
    return Boolean(user && (user.branchSelectionRequired || user.branch_selection_required));
  }

  function loginPath() {
    return /^\/views\/customer(?:\/|$)/i.test(pathname)
      ? "/views/auth/customer-login.html"
      : "/views/auth/login.html";
  }

  function isApiRequest(input) {
    try {
      var url = new URL(typeof input === "string" ? input : input.url, window.location.href);
      return url.origin === window.location.origin && /^\/api\//i.test(url.pathname);
    } catch (error) {
      return false;
    }
  }

  function isSessionBootstrapRequest(input) {
    try {
      var url = new URL(typeof input === "string" ? input : input.url, window.location.href);
      return url.origin === window.location.origin &&
        /^\/api\/auth\/(?:session-status|login|customer-login|logout)(?:\/|$)/i.test(url.pathname);
    } catch (error) {
      return false;
    }
  }

  function showVerificationError(error) {
    if (!isProtectedPage) {
      document.documentElement.classList.remove(checkingClass);
      return;
    }
    var show = function () {
      if (!document.body || document.getElementById("sakamoto-pwa-session-error")) return;
      document.documentElement.classList.remove(checkingClass);
      document.body.innerHTML = "";
      var panel = document.createElement("main");
      panel.id = "sakamoto-pwa-session-error";
      panel.setAttribute("role", "alert");
      panel.style.cssText = "max-width:440px;margin:12vh auto;padding:28px;border:1px solid #d9dee8;border-radius:14px;background:#fff;color:#1f2937;font:16px/1.5 system-ui,sans-serif;text-align:center;box-shadow:0 12px 36px #1112";
      var title = document.createElement("h1");
      title.textContent = "Unable to verify your session";
      title.style.cssText = "font-size:21px;margin:0 0 12px";
      var detail = document.createElement("p");
      detail.textContent = "Check your internet connection, then try again. Your account and branch access have not been changed.";
      var retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Try again";
      retry.style.cssText = "margin-top:12px;padding:11px 20px;border:0;border-radius:8px;background:#e11d48;color:#fff;font:inherit;font-weight:700;cursor:pointer";
      retry.addEventListener("click", function () { window.location.reload(); });
      panel.appendChild(title);
      panel.appendChild(detail);
      panel.appendChild(retry);
      document.body.appendChild(panel);
      console.warn("[PWA] Session verification failed; protected page requests were held.", error);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", show, { once: true });
    } else {
      show();
    }
  }

  function showCookieNotice(cookieMissing) {
    var show = function () {
      if (!document.body || document.getElementById("sakamoto-pwa-cookie-notice")) return;
      var notice = document.createElement("aside");
      notice.id = "sakamoto-pwa-cookie-notice";
      notice.setAttribute("role", cookieMissing ? "alert" : "note");
      notice.style.cssText = cookieMissing
        ? "position:fixed;z-index:2147483000;top:calc(10px + env(safe-area-inset-top, 0px));left:12px;right:12px;max-width:760px;margin:0 auto;padding:13px 16px;border:1px solid #f2c66d;border-radius:10px;background:#fff8e6;color:#5a3b00;font:14px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px #1112"
        : "margin:14px 0 0;padding:11px 13px;border:1px solid #d8e4f2;border-radius:9px;background:#f4f8fc;color:#44566c;font:13px/1.45 system-ui,sans-serif;text-align:left";
      var domain = String(window.location.hostname || "this site");
      notice.textContent = cookieMissing
        ? "Cookies are blocked or unavailable for " + domain + ". Allow cookies for this site in your browser settings so SAKAMOTO can keep your secure sign-in session. Reload the app after enabling them."
        : "Keep cookies enabled for " + domain + " so SAKAMOTO can maintain your secure sign-in when you reopen the app.";
      if (cookieMissing) {
        var close = document.createElement("button");
        close.type = "button";
        close.setAttribute("aria-label", "Dismiss cookie notice");
        close.textContent = "×";
        close.style.cssText = "float:right;margin:-5px -7px 0 10px;border:0;background:transparent;color:inherit;font-size:22px;line-height:1;cursor:pointer";
        close.addEventListener("click", function () { notice.remove(); });
        notice.appendChild(close);
      }
      if (isAuthPage) {
        var loginMessage = document.querySelector(".login-message");
        if (loginMessage && loginMessage.parentNode) loginMessage.parentNode.insertBefore(notice, loginMessage.nextSibling);
        else document.body.appendChild(notice);
      } else {
        document.body.appendChild(notice);
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", show, { once: true });
    } else {
      show();
    }
  }

  function redirect(path) {
    if (!path || redirecting) return;
    redirecting = true;
    window.location.replace(path);
  }

  function createSessionGateError() {
    var error = new Error(verificationFailed
      ? "Session verification is unavailable. Retry after reconnecting."
      : "Redirecting to sign in.");
    error.name = verificationFailed ? "PwaSessionVerificationUnavailable" : "PwaAuthenticationRedirect";
    return error;
  }
})();
