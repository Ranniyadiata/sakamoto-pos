const PWA_VERSION = "sakamoto-pos-pwa-2026-12-16-session-cookie-warning-v14";
const STATIC_CACHE = `${PWA_VERSION}-static`;
const PAGE_CACHE = `${PWA_VERSION}-pages`;
const IMAGE_CACHE = `${PWA_VERSION}-images`;
const API_CACHE = `${PWA_VERSION}-api`;

const OFFLINE_URL = "/pwa/offline.html";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/pwa/pwa.js",
  "/pwa/session-bootstrap.js?v=pwa-session-cookie-warning-20261216-3",
  "/pwa/icons/icon-72x72.png",
  "/pwa/icons/icon-96x96.png",
  "/pwa/icons/icon-128x128.png",
  "/pwa/icons/icon-144x144.png",
  "/pwa/icons/icon-152x152.png",
  "/pwa/icons/icon-192x192.png",
  "/pwa/icons/icon-384x384.png",
  "/pwa/icons/icon-512x512.png",
  "/assets/images/cropped_circle_image.png",
  "/assets/images/sakamoto.png"
];

const STATIC_EXTENSIONS = /\.(?:css|js|mjs|json|webmanifest|woff2?|ttf|otf|eot|svg|ico)$/i;
const IMAGE_EXTENSIONS = /\.(?:png|jpe?g|gif|webp|avif|bmp)$/i;
const WORKSPACE_NAVIGATION_PATH = /^\/views\/(?:owner|manager|user)(?:\/|$)/i;
const PROTECTED_WORKSPACE_NAVIGATION_PATH = /^\/views\/(?:owner|manager|user|admin|cashier|customer)(?:\/|$)/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        if (clients.length) return;
        return caches.keys()
          .then((keys) => Promise.all(keys
            .filter((key) => key.startsWith("sakamoto-pos-pwa-") && !key.startsWith(PWA_VERSION))
            .map((key) => caches.delete(key))));
      })
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.cache === "only-if-cached" && request.mode !== "same-origin") return;

  const url = new URL(request.url);

  if (request.destination === "manifest" || /(?:^|\/)manifest\.webmanifest$/i.test(url.pathname)) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    const diagnostics = createNavigationDiagnostics(request);
    if (diagnostics) reportNavigationStage(diagnostics, "fetch-event-received");
    let pageCacheWork = Promise.resolve();
    const responsePromise = networkFirstPage(request, diagnostics, function (work) {
      pageCacheWork = work;
    });
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(function () { return pageCacheWork; }, function () { return pageCacheWork; }));
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirstApi(request));
    return;
  }

  if (isImageRequest(request, url)) {
    event.respondWith(staleWhileRevalidate(request, IMAGE_CACHE));
    return;
  }

  if (isStaticRequest(request, url)) {
    event.respondWith(networkFirstAsset(request, STATIC_CACHE));
  }
});

async function networkFirstAsset(request, cacheName) {
  const cache = await caches.open(cacheName);
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
  await putIfCacheable(cacheName, request, response);
  return response;
}

async function networkFirstPage(request, diagnostics, keepAlive) {
  const startedAt = performanceNow();
  let cache;
  async function openPageCache() {
    if (cache) return cache;
    const cacheStartedAt = performanceNow();
    if (diagnostics) reportNavigationStage(diagnostics, "cache-open-started");
    try {
      cache = await caches.open(PAGE_CACHE);
    } catch (error) {
      if (diagnostics) reportNavigationStage(diagnostics, "cache-open-failed", {
        message: error && error.message || String(error)
      });
      throw error;
    }
    if (diagnostics) {
      reportNavigationStage(diagnostics, "cache-open-completed", {
        durationMs: Math.round((performanceNow() - cacheStartedAt) * 100) / 100
      });
    }
    return cache;
  }

  const fetchRequest = diagnostics ? addNavigationDiagnosticHeader(request, diagnostics.requestId) : request;
  const fetchStartedAt = performanceNow();
  if (diagnostics) reportNavigationStage(diagnostics, "fetch-started");
  let response;
  try {
    response = await fetch(fetchRequest);
  } catch (error) {
    if (diagnostics) reportNavigationStage(diagnostics, "fetch-failed", {
      durationMs: Math.round((performanceNow() - fetchStartedAt) * 100) / 100,
      message: error && error.message || String(error)
    });
    const fallbackResult = await findNavigationFallback(request, diagnostics);
    const fallback = fallbackResult && fallbackResult.response || createNavigationUnavailableResponse();
    reportWorkspaceNavigationTiming(
      request,
      fallbackResult ? "network-failure-fallback" : "network-failure",
      performanceNow() - startedAt,
      fallback.status
    );
    if (diagnostics) {
      reportNavigationStage(diagnostics, "fallback-returned", {
        source: fallbackResult ? fallbackResult.source : "unavailable-response",
        reason: "network-failure",
        status: fallback.status
      });
    }
    return fallback;
  }
  if (diagnostics) {
    reportNavigationStage(diagnostics, "fetch-completed", {
      durationMs: Math.round((performanceNow() - fetchStartedAt) * 100) / 100,
      status: response.status
    });
  }

  if (isCacheableCashierShell(request, response)) {
    const shellCacheWrite = openPageCache().then(async (pageCache) => {
      if (diagnostics) reportNavigationStage(diagnostics, "cache-put-started", { cache: "cashier-shell" });
      await pageCache.put(cashierShellCacheKey(request), response.clone());
      if (diagnostics) reportNavigationStage(diagnostics, "cache-put-completed", { cache: "cashier-shell" });
    }).catch((error) => {
      if (diagnostics) reportNavigationStage(diagnostics, "cache-put-failed", {
        cache: "cashier-shell",
        message: error && error.message || String(error)
      });
      console.warn("[PWA] Cashier shell could not be cached.", {
        url: request.url,
        message: error && error.message || String(error)
      });
    });
    // Make the dashboard shell available before the online navigation completes,
    // so an immediate offline refresh can use it. Its dependencies stay in the
    // background so caching assets does not delay rendering the POS.
    keepAlive(shellCacheWrite);
    await shellCacheWrite;
    const dependencyCacheWrite = cacheCashierDependencies(response.clone(), request.url).catch((error) => {
      console.warn("[PWA] Cashier dependencies could not be cached.", {
        url: request.url,
        message: error && error.message || String(error)
      });
    });
    keepAlive(dependencyCacheWrite);
  } else if (!isProtectedWorkspaceNavigation(request) && isCacheablePage(response)) {
    const cacheWrite = openPageCache().then(async (pageCache) => {
      if (diagnostics) reportNavigationStage(diagnostics, "cache-put-started", { cache: "pages" });
      await pageCache.put(request, response.clone());
      if (diagnostics) reportNavigationStage(diagnostics, "cache-put-completed", { cache: "pages" });
    }).catch((error) => {
      if (diagnostics) reportNavigationStage(diagnostics, "cache-put-failed", {
        cache: "pages",
        message: error && error.message || String(error)
      });
      console.warn("[PWA] Navigation page could not be cached.", {
        url: request.url,
        message: error && error.message || String(error)
      });
    });
    // Keep Cache Storage work alive without making a successful page navigation wait for it.
    keepAlive(cacheWrite);
  } else if (diagnostics) {
    reportNavigationStage(diagnostics, "cache-put-skipped", {
      reason: isProtectedWorkspaceNavigation(request) ? "protected-workspace-page" : "response-not-cacheable"
    });
  }
  reportWorkspaceNavigationTiming(request, "network", performanceNow() - startedAt, response.status);
  if (diagnostics) reportNavigationStage(diagnostics, "response-returned", { status: response.status });
  return response;
}

async function findNavigationFallback(request, diagnostics) {
  const lookup = (async () => {
    if (!isProtectedWorkspaceNavigation(request)) {
      const cache = await caches.open(PAGE_CACHE);
      const cached = isCashierShellRequest(request)
        ? await cache.match(cashierShellCacheKey(request))
        : await cache.match(request);
      if (cached) return { response: cached, source: "page-cache" };
    }

    const offline = await caches.match(OFFLINE_URL);
    return offline ? { response: offline, source: "offline-shell" } : null;
  })().catch((error) => {
    if (diagnostics) reportNavigationStage(diagnostics, "fallback-cache-failed", {
      message: error && error.message || String(error)
    });
    return null;
  });

  const result = await lookup;
  if (!result && diagnostics) {
    reportNavigationStage(diagnostics, "fallback-cache-miss");
  }
  return result;
}

function isProtectedWorkspaceNavigation(request) {
  return PROTECTED_WORKSPACE_NAVIGATION_PATH.test(new URL(request.url).pathname) &&
    !isCashierShellRequest(request);
}

function createNavigationUnavailableResponse() {
  return new Response("This page could not be loaded. Check your connection and try again.", {
    status: 503,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8"
    }
  });
}

function createNavigationDiagnostics(request) {
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) ||
      !WORKSPACE_NAVIGATION_PATH.test(url.pathname)) return null;
  const requestId = self.crypto && typeof self.crypto.randomUUID === "function"
    ? self.crypto.randomUUID()
    : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  return {
    requestId,
    path: url.pathname,
    startedAt: performanceNow(),
    networkInterfaceOnline: self.navigator && typeof self.navigator.onLine === "boolean"
      ? self.navigator.onLine
      : null
  };
}

function addNavigationDiagnosticHeader(request, requestId) {
  const headers = new Headers(request.headers);
  headers.set("X-POS-Navigation-Diagnostic-ID", requestId);
  return new Request(request, { headers });
}

function reportNavigationStage(diagnostics, stage, details) {
  console.info("[PWA navigation diagnostic]", Object.assign({
    requestId: diagnostics.requestId,
    path: diagnostics.path,
    stage,
    timestamp: new Date().toISOString(),
    networkInterfaceOnline: diagnostics.networkInterfaceOnline,
    elapsedMs: Math.round((performanceNow() - diagnostics.startedAt) * 100) / 100
  }, details || {}));
}

function performanceNow() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function reportWorkspaceNavigationTiming(request, outcome, durationMs, status) {
  const path = new URL(request.url).pathname
    .replace(/\/(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[a-z]{1,8}-\d[\w-]*|[a-z0-9_-]{24,})(?=\/|$)/gi, "/:id");
  if (!WORKSPACE_NAVIGATION_PATH.test(path)) return;
  console.info("[PWA navigation timing]", {
    path,
    outcome,
    status: Number(status || 0),
    workerDurationMs: Math.round(durationMs * 100) / 100
  });
}

async function cacheCashierDependencies(response, pageUrl) {
  const html = await response.text();
  const page = new URL(pageUrl);
  const tags = html.match(/<(?:script|link|img)\b[^>]*>/gi) || [];
  const dependencies = new Set();

  for (const tag of tags) {
    const isStylesheet = /^<link\b/i.test(tag) && /\brel\s*=\s*["']?stylesheet\b/i.test(tag);
    const isScript = /^<script\b/i.test(tag);
    const isImage = /^<img\b/i.test(tag);
    if (!isStylesheet && !isScript && !isImage) continue;
    const attribute = tag.match(isScript || isImage
      ? /\bsrc\s*=\s*(["'])(.*?)\1/i
      : /\bhref\s*=\s*(["'])(.*?)\1/i);
    if (!attribute) continue;

    const url = new URL(attribute[2].replace(/&amp;/g, "&"), page);
    if (url.origin !== page.origin || !/\.(?:css|js|mjs|png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i.test(url.pathname)) {
      continue;
    }
    dependencies.add(url.href);
  }

  await Promise.all(Array.from(dependencies, async (dependency) => {
    const url = new URL(dependency);
    const cacheName = IMAGE_EXTENSIONS.test(url.pathname) ? IMAGE_CACHE : STATIC_CACHE;
    try {
      const asset = await fetch(dependency, { credentials: "same-origin" });
      if (!asset.ok) {
        console.error("[PWA] Cashier dependency could not be cached.", {
          url: dependency,
          status: asset.status
        });
        return;
      }
      const cache = await caches.open(cacheName);
      await cache.put(dependency, asset.clone());
    } catch (error) {
      console.error("[PWA] Cashier dependency could not be cached.", {
        url: dependency,
        message: error && error.message || String(error)
      });
    }
  }));
}

async function networkFirstApi(request) {
  if (isSensitiveApiRequest(request)) {
    return fetch(request);
  }

  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    if (isCacheableApiResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request) || await caches.match(request);
  const network = fetch(request)
    .then((response) => {
      if (isCacheableAsset(response)) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  return await network || caches.match(OFFLINE_URL);
}

async function putIfCacheable(cacheName, request, response) {
  if (!isCacheableAsset(response)) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response.clone());
}

function isImageRequest(request, url) {
  return request.destination === "image" || IMAGE_EXTENSIONS.test(url.pathname);
}

function isStaticRequest(request, url) {
  return ["style", "script", "font", "manifest"].includes(request.destination) ||
    STATIC_EXTENSIONS.test(url.pathname);
}

function isCacheableAsset(response) {
  return response && (response.ok || response.type === "opaque") && !hasNoStore(response);
}

function isCacheablePage(response) {
  const contentType = response.headers.get("content-type") || "";
  return response.ok && contentType.includes("text/html") && !hasNoStore(response);
}

function isCacheableCashierShell(request, response) {
  if (!isCashierShellRequest(request)) return false;
  const requestUrl = new URL(request.url);
  const contentType = response.headers.get("content-type") || "";
  return request.method === "GET" &&
    response.ok &&
    contentType.includes("text/html") &&
    response.url &&
    new URL(response.url).origin === requestUrl.origin &&
    new URL(response.url).pathname.toLowerCase() === requestUrl.pathname.toLowerCase() &&
    (response.headers.get("X-Offline-Shell") === "cashier" || !response.redirected);
}

function isCashierShellRequest(request) {
  return request.method === "GET" &&
    new URL(request.url).pathname.toLowerCase() === "/views/cashier/dashboard.html";
}

function cashierShellCacheKey(request) {
  const url = new URL(request.url);
  return new Request(url.origin + url.pathname, { method: "GET" });
}

function isCacheableApiResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  return response.ok && contentType.includes("application/json") && !hasNoStore(response);
}

function hasNoStore(response) {
  const cacheControl = response.headers.get("cache-control") || "";
  return /no-store|private/i.test(cacheControl);
}

function isSensitiveApiRequest(request) {
  const url = new URL(request.url);
  const path = url.pathname.toLowerCase();
  if (request.headers.has("authorization")) return true;

  return [
    "/api/auth",
    "/api/shared/store-configuration",
    "/api/shared/notifications/stream",
    "/api/shared/notifications/module-preferences",
    "/api/shared/notifications/email-preferences",
    "/api/shared/notifications/reports/email-preferences"
  ].some((prefix) => path.startsWith(prefix)) ||
    /auth|password|token|session|lock|account|authorization|security|receipt|report|sale|transaction|payment/.test(path);
}
