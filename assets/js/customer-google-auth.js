(function () {
  const buttons = Array.from(document.querySelectorAll("[data-google-auth-placeholder]"));
  if (!buttons.length || !window.SakamotoApi) return;

  let initialized = false;
  let initPromise = null;
  let initializationCount = 0;
  let googleCodeClient = null;
  let cachedGoogleClientId = "";

  function isMobileDevice() {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|mobile/i.test(navigator.userAgent)
      || window.innerWidth < 768;
  }

  function isPrivateIP(hostname) {
    hostname = (hostname || window.location.hostname).toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") return true;
    var parts = hostname.split(".").map(Number);
    if (parts.length !== 4 || parts.some(isNaN)) return false;
    if (parts[0] === 10) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }

  function getRedirectUri() {
    return window.location.protocol + "//" + window.location.host + "/views/auth/customer-login.html";
  }

  function consumeGoogleRedirectResponse() {
    var params = new URLSearchParams(window.location.search);
    var code = params.get("code");
    var status = params.get("gsi_status");

    if (code) {
      if (status !== "failure") {
        console.log("[sakamoto-google-auth] Redirect detected with code, cleaning URL and processing...");
        window.history.replaceState({}, document.title, getRedirectUri());
        debugGoogleAuth("redirect-response", {
          origin: window.location.origin,
          hasCode: true,
          status: status || "success"
        });
        window.setTimeout(function () {
          handleGoogleCode({ code: code });
        }, 0);
        return true;
      }
      var error = params.get("error") || "";
      window.history.replaceState({}, document.title, getRedirectUri());
      debugGoogleAuth("redirect-error", {
        origin: window.location.origin,
        error: error,
        status: status
      });
      if (error !== "access_denied" && error !== "user_cancelled") {
        var message = resolveMessage(document.querySelector("[data-google-auth-placeholder]"));
        setMessage(message, "Google Sign-In failed. Please try again.");
      }
      return true;
    }

    if (status === "failure") {
      var error = params.get("error") || "";
      window.history.replaceState({}, document.title, getRedirectUri());
      debugGoogleAuth("redirect-error", {
        origin: window.location.origin,
        error: error,
        status: status
      });
      if (error !== "access_denied" && error !== "user_cancelled") {
        var message = resolveMessage(document.querySelector("[data-google-auth-placeholder]"));
        setMessage(message, "Google Sign-In failed. Please try again.");
      }
      return true;
    }

    if (params.has("error")) {
      var error = params.get("error") || "";
      window.history.replaceState({}, document.title, getRedirectUri());
      debugGoogleAuth("redirect-error-raw", {
        origin: window.location.origin,
        error: error
      });
      if (error !== "access_denied" && error !== "user_cancelled") {
        var message = resolveMessage(document.querySelector("[data-google-auth-placeholder]"));
        setMessage(message, "Google Sign-In failed. Please try again.");
      }
      return true;
    }

    return false;
  }

  var useMobileRedirect = isMobileDevice() && !isPrivateIP();
  console.log("[sakamoto-google-auth] isMobileDevice:", isMobileDevice(), "isPrivateIP:", isPrivateIP(), "useMobileRedirect:", useMobileRedirect);

  if (consumeGoogleRedirectResponse()) {
    return;
  }

  debugGoogleAuth("script-loaded", {
    origin: window.location.origin,
    href: window.location.href,
    buttonCount: buttons.length,
    hasSakamotoApi: Boolean(window.SakamotoApi),
    hasGoogleClientId: Boolean(window.GOOGLE_CLIENT_ID),
    hasGoogleAuth: typeof window.SakamotoApi.googleAuth === "function",
    initialized: initialized,
    useMobileRedirect: useMobileRedirect
  });

  if (!window.GOOGLE_CLIENT_ID && typeof window.SakamotoApi.getGoogleAuthConfig === "function") {
    window.SakamotoApi.getGoogleAuthConfig().then(function (config) {
      if (config && config.clientId) cachedGoogleClientId = config.clientId;
    }).catch(function () {});
  }

  function resolveClientId() {
    return window.GOOGLE_CLIENT_ID || cachedGoogleClientId || "";
  }

  function buildGoogleAuthUrl() {
    var clientId = resolveClientId();
    if (!clientId) {
      console.error("[sakamoto-google-auth] GOOGLE_CLIENT_ID not available on page");
      return "";
    }
    var redirectUri = getRedirectUri();
    var params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "offline",
      prompt: "select_account",
      state: ""
    });
    return "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString();
  }

  buttons.forEach(function (button) {
    button.addEventListener("click", function () {
      var message = resolveMessage(button);
      setMessage(message, "");
      console.log("[sakamoto-google-auth] Button clicked, useMobileRedirect:", useMobileRedirect);
      if (useMobileRedirect) {
        var clientId = resolveClientId();
        if (!clientId) {
          if (typeof window.SakamotoApi.getGoogleAuthConfig === "function") {
            setMessage(message, "Connecting...");
            window.SakamotoApi.getGoogleAuthConfig().then(function (config) {
              if (config && config.clientId) {
                cachedGoogleClientId = config.clientId;
                var authUrl = buildGoogleAuthUrl();
                if (authUrl) window.location.href = authUrl;
              } else {
                setMessage(message, "Google Sign-In is not configured.");
              }
            }).catch(function () {
              setMessage(message, "Google Sign-In is not available right now.");
            });
          } else {
            setMessage(message, "Google Sign-In is not configured.");
          }
          return;
        }
        var authUrl = buildGoogleAuthUrl();
        console.log("[sakamoto-google-auth] Synchronous redirect to:", authUrl);
        window.location.href = authUrl;
        return;
      }
      ensureGoogleInitialized().then(function () {
        console.log("[sakamoto-google-auth] Popup mode, calling requestCode...");
        googleCodeClient.requestCode();
      }).catch(function (error) {
        console.log("[sakamoto-google-auth] Button click error:", error.message);
        setMessage(message, error.message || "Google Sign-In is not available right now.");
      });
    });
  });

  async function ensureGoogleInitialized() {
    if (initialized) {
      debugGoogleAuth("initialize-skip-already-initialized", {
        origin: window.location.origin,
        initializationCount: initializationCount
      });
      return;
    }
    if (initPromise) {
      debugGoogleAuth("initialize-skip-existing-promise", {
        origin: window.location.origin,
        initializationCount: initializationCount
      });
      return initPromise;
    }
    initPromise = initializeGoogle();
    return initPromise;
  }

  async function initializeGoogle() {
    var clientId = window.GOOGLE_CLIENT_ID || "";
    if (!clientId) {
      throw new Error("Google Sign-In is not configured.");
    }
    debugGoogleAuth("config-loaded", {
      origin: window.location.origin,
      clientId: clientId,
      initialized: initialized,
      initializationCount: initializationCount
    });
    await loadGoogleIdentityScript();
    initializationCount += 1;
    debugGoogleAuth("initialize-start", {
      origin: window.location.origin,
      clientId: clientId,
      initialized: initialized,
      initializationCount: initializationCount
    });
    var clientOptions = {
      client_id: clientId,
      scope: "openid email profile",
      callback: handleGoogleCode,
      error_callback: handleGooglePopupError
    };
    clientOptions.ux_mode = "popup";
    googleCodeClient = window.google.accounts.oauth2.initCodeClient(clientOptions);
    initialized = true;
    debugGoogleAuth("initialize-complete", {
      origin: window.location.origin,
      clientId: clientId,
      initialized: initialized,
      initializationCount: initializationCount,
      uxMode: "popup"
    });
  }

  function loadGoogleIdentityScript() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      debugGoogleAuth("gis-script-already-loaded", {
        origin: window.location.origin
      });
      return Promise.resolve();
    }
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
      if (existing) {
        debugGoogleAuth("gis-script-existing-tag", {
          origin: window.location.origin
        });
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", function () {
          reject(new Error("Unable to load Google Sign-In."));
        }, { once: true });
        return;
      }
      var script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = function () {
        debugGoogleAuth("gis-script-loaded", {
          origin: window.location.origin
        });
        resolve();
      };
      script.onerror = function () {
        reject(new Error("Unable to load Google Sign-In."));
      };
      document.head.appendChild(script);
    });
  }

  async function handleGoogleCode(response) {
    var code = response && response.code;
    var message = resolveMessage(document.querySelector("[data-google-auth-placeholder]"));
    console.log("[sakamoto-google-auth] handleGoogleCode called", {
      hasCode: Boolean(code),
      useMobileRedirect: useMobileRedirect,
      origin: window.location.origin
    });
    debugGoogleAuth("code-response", {
      origin: window.location.origin,
      hasCode: Boolean(code),
      error: response && response.error || ""
    });
    if (!code) {
      console.log("[sakamoto-google-auth] No code in response, showing error");
      setMessage(message, "Google did not return an authorization code. Please try again.");
      return;
    }

    console.log("[sakamoto-google-auth] Code received, calling Google auth API...");
    setGoogleButtonsBusy(true);
    setMessage(message, "");
    try {
      if (typeof window.SakamotoApi.googleAuth !== "function") {
        throw new Error("Google Sign-In API is not loaded. Refresh the page and restart the POS server if this continues.");
      }
      var payload = { code: code };
      if (useMobileRedirect) {
        payload.redirect_uri = getRedirectUri();
        console.log("[sakamoto-google-auth] Mobile redirect mode, sending redirect_uri:", payload.redirect_uri);
      } else {
        console.log("[sakamoto-google-auth] Popup mode (or undetermined), no redirect_uri sent");
      }
      var result = await window.SakamotoApi.googleAuth(payload, { remember: true });
    console.log("[sakamoto-google-auth] Backend response received:", result && result.status || "unknown");
      if (result && result.status === "authenticated") {
        console.log("[sakamoto-google-auth] Authentication successful, redirecting to dashboard...");
        console.log("[sakamoto-google-auth] Navigating to:", result.redirectUrl, "fallback:", "../customer/dashboard.html");
        var tokenInStorage = false;
        try { tokenInStorage = Boolean(window.localStorage.getItem("sakamotoAuthToken") || window.sessionStorage.getItem("sakamotoAuthToken")); } catch (e) {}
        console.log("[sakamoto-google-auth] Token in storage after login:", tokenInStorage);
        navigateToAppPath(result.redirectUrl, "../customer/dashboard.html");
        console.log("[sakamoto-google-auth] navigateToAppPath executed, page should be navigating...");
        return;
      }
      if (result && result.status === "needs_registration") {
        console.log("[sakamoto-google-auth] Registration needed, redirecting to completion page...");
        storeGoogleRegistration(result);
        navigateToAppPath(result.redirectUrl, "customer-google-complete-registration.html");
        return;
      }
      console.log("[sakamoto-google-auth] Unexpected status:", result && result.status);
      throw new Error("Google Sign-In did not return a valid authentication result.");
    } catch (error) {
      console.warn("[sakamoto-google-auth] Authentication failed.");
      setMessage(message, error.message || "Google Sign-In failed. Please try again.");
      setGoogleButtonsBusy(false);
    }
  }

  function handleGooglePopupError(error) {
    var type = error && error.type || "";
    debugGoogleAuth("code-popup-error", {
      origin: window.location.origin,
      type: type,
      message: error && error.message || ""
    });
    var isCancellation = type === "popup_closed" || type === "popup_closed_by_user" || type === "user_cancelled";
    var message = resolveMessage(document.querySelector("[data-google-auth-placeholder]"));
    if (isCancellation) {
      setMessage(message, "");
      setGoogleButtonsBusy(false);
      return;
    }
    console.warn("[sakamoto-google-auth] OAuth error:", error);
    if (type === "popup_failed_to_open") {
      if (isPrivateIP()) {
        setMessage(message, "Google Sign-In requires a domain name, not a local IP. Use a domain or access from the server's hostname.");
      } else {
        setMessage(message, "Google Sign-In popup was blocked. Please allow popups and try again.");
      }
    } else {
      setMessage(message, error && error.message || "Google Sign-In failed. Please try again.");
    }
    setGoogleButtonsBusy(false);
  }

  function storeGoogleRegistration(result) {
    try {
      window.sessionStorage.setItem("sakamotoGoogleRegistrationToken", result.registrationToken || result.registration_token || "");
      window.sessionStorage.setItem("sakamotoGoogleRegistrationProfile", JSON.stringify(result.profile || {}));
    } catch (error) {}
  }

  function setGoogleButtonsBusy(isBusy) {
    buttons.forEach(function (button) {
      button.disabled = Boolean(isBusy);
      if (isBusy) {
        button.dataset.previousLabel = button.textContent;
        var label = button.querySelector("span");
        if (label) label.textContent = "Connecting to Google...";
      } else {
        var label = button.querySelector("span");
        if (label) label.textContent = "Continue with Google";
        delete button.dataset.previousLabel;
      }
    });
  }

  function resolveMessage(button) {
    var form = button && button.closest("form");
    return form && form.querySelector(".login-message, [data-google-registration-message]");
  }

  function setMessage(element, text) {
    if (!element) return;
    element.classList.remove("success");
    element.textContent = text || "";
  }

  function navigateToAppPath(path, fallback) {
    var target = String(path || fallback || "");
    if (!target) return;
    if (target.charAt(0) !== "/") {
      window.location.href = target;
      return;
    }
    var currentPath = String(window.location.pathname || "");
    var viewsIndex = currentPath.toLowerCase().indexOf("/views/");
    if (viewsIndex > 0 && target.indexOf("/views/") === 0) {
      window.location.href = currentPath.slice(0, viewsIndex) + target;
      return;
    }
    window.location.href = target;
  }

  function debugGoogleAuth(stage, details) {
    try {
      console.info("[sakamoto-google-auth]", Object.assign({
        stage: stage,
        origin: window.location.origin,
        gisInitialized: initialized,
        initializationCount: initializationCount
      }, details || {}));
    } catch (error) {}
  }
})();
