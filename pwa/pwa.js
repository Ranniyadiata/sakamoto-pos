(function () {
  "use strict";

  const SW_URL = "/service-worker.js";
  const INSTALL_PROMPT_ID = "sakamoto-pwa-install-prompt";
  const INSTALL_BUTTON_ID = "sakamoto-pwa-install";
  const INSTALL_DISMISS_KEY = "sakamoto:pwa-install-dismissed-at";
  const INSTALL_DISMISS_DURATION = 7 * 24 * 60 * 60 * 1000;
  const STATUS_EVENT = "sakamoto:pwa-status";
  const apiTimingEvents = [];
  let installPromptEvent = null;

  window.addEventListener("sakamoto:api-timing", (event) => {
    const detail = event && event.detail || {};
    const path = String(detail.path || "").split("?")[0];
    if (!/^\/api\//i.test(path)) return;
    apiTimingEvents.push({
      path,
      method: String(detail.method || "GET").toUpperCase(),
      status: Number(detail.status || 0),
      durationMs: Math.round(Number(detail.durationMs || 0) * 100) / 100
    });
    if (apiTimingEvents.length > 50) apiTimingEvents.shift();
  });

  injectStyles();
  showStandaloneSplash();
  setupInstallPrompt();
  registerServiceWorker();
  setupLaunchDiagnostics();

  function setupLaunchDiagnostics() {
    window.SakamotoPwaDebug = collectLaunchDiagnostics;
    const debugEnabled = new URLSearchParams(window.location.search).get("pwa-debug") === "1";
    if (!debugEnabled && !hasPendingWorkspaceNavigation()) return;

    if (debugEnabled) collectLaunchDiagnostics("bootstrap");
    window.addEventListener("load", () => {
      window.setTimeout(() => collectLaunchDiagnostics("window-load"), 0);
    }, { once: true });

    if (debugEnabled && "serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        collectLaunchDiagnostics("controller-change");
      });
    }
  }

  function hasPendingWorkspaceNavigation() {
    try {
      return Boolean(window.sessionStorage.getItem("sakamotoWorkspaceNavigationStart"));
    } catch (_error) {
      return false;
    }
  }

  async function collectLaunchDiagnostics(stage) {
    const manifestLink = document.querySelector('link[rel="manifest"]');
    const manifestUrl = manifestLink ? new URL(manifestLink.href, window.location.href).href : "";
    const serviceWorker = {
      supported: "serviceWorker" in navigator,
      secureContext: window.isSecureContext,
      controlled: Boolean(navigator.serviceWorker && navigator.serviceWorker.controller),
      networkInterfaceOnline: window.navigator.onLine === true,
      controller: navigator.serviceWorker && navigator.serviceWorker.controller
        ? navigator.serviceWorker.controller.scriptURL
        : "",
      scope: "",
      installing: "",
      waiting: "",
      active: ""
    };

    if (serviceWorker.supported) {
      try {
        const registration = await navigator.serviceWorker.getRegistration("/");
        if (registration) {
          serviceWorker.scope = registration.scope;
          serviceWorker.installing = registration.installing ? registration.installing.state : "";
          serviceWorker.waiting = registration.waiting ? registration.waiting.state : "";
          serviceWorker.active = registration.active ? registration.active.state : "";
        }
      } catch (error) {
        serviceWorker.error = error && error.message ? error.message : String(error);
      }
    }

    const displayMode = currentDisplayMode();
    const diagnostics = {
      stage: stage || "manual",
      displayMode,
      launchContext: document.referrer.startsWith("android-app://") ? "twa" : displayMode,
      standalone: window.matchMedia("(display-mode: standalone)").matches,
      navigatorStandalone: window.navigator.standalone === true,
      referrer: document.referrer || "",
      userAgent: window.navigator.userAgent,
      currentUrl: window.location.href,
      origin: window.location.origin,
      manifestUrl,
      serviceWorker,
      navigationTiming: isOwnerManagerPage() ? collectNavigationTiming(stage) : null
    };

    if (manifestUrl) {
      try {
        const response = await fetch(manifestUrl, { cache: "no-store" });
        const manifest = response.ok ? await response.json() : null;
        diagnostics.manifestResponse = {
          ok: response.ok,
          status: response.status,
          finalUrl: response.url,
          contentType: response.headers.get("content-type") || "",
          cacheControl: response.headers.get("cache-control") || "",
          etag: response.headers.get("etag") || "",
          lastModified: response.headers.get("last-modified") || "",
          id: manifest && manifest.id || "",
          startUrl: manifest && manifest.start_url || "",
          scope: manifest && manifest.scope || "",
          display: manifest && manifest.display || "",
          displayOverride: manifest && manifest.display_override || []
        };
      } catch (error) {
        diagnostics.manifestResponse = {
          ok: false,
          error: error && error.message ? error.message : String(error)
        };
      }
    }

    console.info("[PWA DEBUG] " + JSON.stringify(diagnostics, null, 2));
    return diagnostics;
  }

  function collectNavigationTiming(stage) {
    const performanceApi = window.performance;
    if (!performanceApi || typeof performanceApi.getEntriesByType !== "function") return null;
    const navigation = performanceApi.getEntriesByType("navigation")[0];
    if (!navigation) return null;

    const timing = {
      workerStart: navigation.workerStart,
      fetchStart: navigation.fetchStart,
      requestStart: navigation.requestStart,
      responseStart: navigation.responseStart,
      responseEnd: navigation.responseEnd,
      domContentLoadedEventEnd: navigation.domContentLoadedEventEnd,
      loadEventEnd: navigation.loadEventEnd,
      duration: navigation.duration,
      apiRequests: {
        timings: apiTimingEvents.slice(),
        resources: collectApiResourceTimings()
      }
    };
    if (stage !== "window-load") return timing;

    try {
      const rawStart = window.sessionStorage.getItem("sakamotoWorkspaceNavigationStart");
      if (!rawStart) return timing;
      const start = JSON.parse(rawStart);
      const currentPath = window.location.pathname;
      const timeOrigin = Number(performanceApi.timeOrigin || 0);
      timing.navigationFrom = String(start.from || "");
      timing.navigationTo = String(start.to || "");
      timing.navigationTargetMatched = timing.navigationTo === currentPath;
      if (Number.isFinite(Number(start.startedAt)) && timeOrigin > 0) {
        timing.clickToDomContentLoadedMs = Math.max(
          0,
          Math.round(timeOrigin + navigation.domContentLoadedEventEnd - Number(start.startedAt))
        );
        timing.clickToLoadMs = Math.max(
          0,
          Math.round(timeOrigin + navigation.loadEventEnd - Number(start.startedAt))
        );
      }
      window.sessionStorage.removeItem("sakamotoWorkspaceNavigationStart");
    } catch (error) {
      timing.navigationTimingError = error && error.message || String(error);
    }
    return timing;
  }

  function collectApiResourceTimings() {
    const performanceApi = window.performance;
    if (!performanceApi || typeof performanceApi.getEntriesByType !== "function") return [];
    return performanceApi.getEntriesByType("resource")
      .filter((entry) => {
        try {
          const url = new URL(entry.name, window.location.href);
          return url.origin === window.location.origin && /^\/api\//i.test(url.pathname);
        } catch (_error) {
          return false;
        }
      })
      .slice(-50)
      .map((entry) => ({
        path: new URL(entry.name, window.location.href).pathname,
        initiatorType: String(entry.initiatorType || ""),
        startTimeMs: Math.round(Number(entry.startTime || 0) * 100) / 100,
        durationMs: Math.round(Number(entry.duration || 0) * 100) / 100,
        responseStatus: Number(entry.responseStatus || 0),
        workerStartMs: Math.round(Number(entry.workerStart || 0) * 100) / 100
      }));
  }

  function isOwnerManagerPage() {
    return /^\/views\/(?:owner|manager|user)(?:\/|$)/i.test(String(window.location.pathname || ""));
  }

  function currentDisplayMode() {
    return ["fullscreen", "standalone", "minimal-ui", "window-controls-overlay"]
      .find((mode) => window.matchMedia("(display-mode: " + mode + ")").matches) || "browser";
  }

  function registerServiceWorker() {
    if (!window.isSecureContext) {
      reportStatus("unavailable", {
        reason: "insecure-context",
        message: "PWA installation requires HTTPS, except on localhost."
      });
      return;
    }

    if (!("serviceWorker" in navigator)) {
      reportStatus("unavailable", {
        reason: "service-worker-unsupported",
        message: "This browser does not support service workers."
      });
      return;
    }

    window.addEventListener("load", () => {
      navigator.serviceWorker.register(SW_URL, { scope: "/", updateViaCache: "none" })
        .then((registration) => {
          reportStatus("registered", {
            scope: registration.scope,
            active: Boolean(registration.active)
          });

          return registration.update().catch((error) => {
            console.error("[PWA] Service worker update check failed.", error);
          }).then(() => registration);
        })
        .then(() => navigator.serviceWorker.ready)
        .then((registration) => {
          reportStatus("ready", {
            scope: registration.scope,
            active: Boolean(registration.active),
            controlled: Boolean(navigator.serviceWorker.controller)
          });
        })
        .catch((error) => {
          reportStatus("error", {
            reason: "registration-failed",
            message: error && error.message ? error.message : String(error)
          });
          console.error("[PWA] Service worker registration failed.", error);
        });
    });

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      reportStatus("controlled", {
        scriptURL: navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL || ""
      });
    });
  }

  function setupInstallPrompt() {
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      installPromptEvent = event;
      showInstallButton();
    });

    window.addEventListener("appinstalled", () => {
      installPromptEvent = null;
      removeElement(INSTALL_PROMPT_ID);
    });

    if (isStandalone()) {
      removeElement(INSTALL_PROMPT_ID);
    }
  }

  function showInstallButton() {
    if (
      !installPromptEvent ||
      document.getElementById(INSTALL_PROMPT_ID) ||
      isStandalone() ||
      isInstallPromptDismissed()
    ) return;

    const prompt = document.createElement("div");
    prompt.id = INSTALL_PROMPT_ID;

    const button = document.createElement("button");
    button.id = INSTALL_BUTTON_ID;
    button.type = "button";
    button.textContent = "Install App";
    button.setAttribute("aria-label", "Install Sakamoto POS");
    button.addEventListener("click", async () => {
      if (!installPromptEvent) return;
      const promptEvent = installPromptEvent;
      installPromptEvent = null;
      promptEvent.prompt();
      await promptEvent.userChoice.catch(() => null);
      removeElement(INSTALL_PROMPT_ID);
    });

    const dismissButton = document.createElement("button");
    dismissButton.type = "button";
    dismissButton.className = "sakamoto-pwa-install-dismiss";
    dismissButton.textContent = "✕";
    dismissButton.setAttribute("aria-label", "Dismiss Install App prompt for 7 days");
    dismissButton.addEventListener("click", () => {
      saveInstallPromptDismissal();
      installPromptEvent = null;
      prompt.remove();
    });

    prompt.appendChild(button);
    prompt.appendChild(dismissButton);
    document.body.appendChild(prompt);
  }

  function isInstallPromptDismissed() {
    try {
      const dismissedAt = Number(window.localStorage.getItem(INSTALL_DISMISS_KEY));
      if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
      if (Date.now() - dismissedAt < INSTALL_DISMISS_DURATION) return true;
      window.localStorage.removeItem(INSTALL_DISMISS_KEY);
    } catch (_error) {
      return false;
    }
    return false;
  }

  function saveInstallPromptDismissal() {
    try {
      window.localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    } catch (_error) {
      // The current prompt can still be dismissed when storage is unavailable.
    }
  }

  function showStandaloneSplash() {
    if (!isStandalone() || document.readyState === "complete") return;

    const splash = document.createElement("div");
    splash.id = "sakamoto-pwa-splash";
    splash.innerHTML = '<img src="/pwa/icons/icon-192x192.png" alt="Sakamoto POS">';
    document.documentElement.appendChild(splash);

    const removeSplash = () => {
      splash.classList.add("is-hidden");
      window.setTimeout(() => splash.remove(), 220);
    };

    window.addEventListener("load", removeSplash, { once: true });
    window.setTimeout(removeSplash, 1400);
  }

  function injectStyles() {
    if (document.getElementById("sakamoto-pwa-style")) return;

    const style = document.createElement("style");
    style.id = "sakamoto-pwa-style";
    style.textContent = `
      #${INSTALL_PROMPT_ID} {
        position: fixed;
        right: max(16px, env(safe-area-inset-right));
        bottom: max(16px, env(safe-area-inset-bottom));
        z-index: 2147483000;
      }

      #${INSTALL_BUTTON_ID} {
        min-height: 40px;
        border: 0;
        border-radius: 8px;
        padding: 0 14px;
        background: #e11d48;
        color: #fff;
        box-shadow: 0 12px 30px rgba(16, 24, 40, 0.2);
        font: 700 14px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
        cursor: pointer;
      }

      #${INSTALL_PROMPT_ID} .sakamoto-pwa-install-dismiss {
        position: absolute;
        top: -8px;
        right: -8px;
        z-index: 2147483001;
        display: grid;
        place-items: center;
        width: 20px;
        height: 20px;
        min-width: 20px;
        min-height: 20px;
        border: 1px solid #d0d5dd;
        border-radius: 50%;
        padding: 0;
        background: #ffffff;
        color: #667085;
        box-shadow: 0 2px 6px rgba(16, 24, 40, 0.14);
        font: 700 11px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
        cursor: pointer;
      }

      #${INSTALL_PROMPT_ID} .sakamoto-pwa-install-dismiss:hover {
        background: #f2f4f7;
      }

      #${INSTALL_PROMPT_ID} .sakamoto-pwa-install-dismiss:focus-visible {
        outline: 2px solid #98a2b3;
        outline-offset: 2px;
      }

      #sakamoto-pwa-splash {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        display: grid;
        place-items: center;
        background: #f5f6f8;
        transition: opacity 180ms ease;
      }

      #sakamoto-pwa-splash.is-hidden {
        opacity: 0;
        pointer-events: none;
      }

      #sakamoto-pwa-splash img {
        width: 112px;
        height: 112px;
        object-fit: contain;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 20px 48px rgba(16, 24, 40, 0.16);
      }

    `;
    document.head.appendChild(style);
  }

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }

  function removeElement(id) {
    const element = document.getElementById(id);
    if (element) element.remove();
  }

  function reportStatus(status, detail) {
    const payload = Object.assign({ status }, detail || {});
    document.documentElement.dataset.pwaStatus = status;
    window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: payload }));
    if (status === "error" || status === "unavailable") {
      console.warn("[PWA]", payload.message || payload.reason || status);
    }
  }

})();
