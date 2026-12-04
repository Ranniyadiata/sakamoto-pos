const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const vm = require("node:vm");
const express = require("express");
const createStaticRoutes = require("../backend/routes/staticRoutes");
const { createPwaHtmlHandler, injectPwaAssets, versionReportAssets } = require("../backend/services/pwaPageService");

const root = path.resolve(__dirname, "..");
const { createCashierPageHandler } = createStaticRoutes;

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("pwa manifest uses required app metadata and icon sizes", function () {
  const manifest = JSON.parse(read("pwa/manifest.webmanifest"));
  assert.equal(manifest.name, "Sakamoto POS");
  assert.equal(manifest.short_name, "POS");
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "/views/auth/login.html");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.deepEqual(manifest.display_override, ["standalone"]);
  assert.equal(manifest.orientation, "any");
  assert.equal(manifest.theme_color, "#E11D48");
  assert.equal(manifest.background_color, "#f5f6f8");

  const requiredSizes = ["72x72", "96x96", "128x128", "144x144", "152x152", "192x192", "384x384", "512x512"];
  assert.deepEqual(manifest.icons.map((icon) => icon.sizes), requiredSizes);
  manifest.icons.forEach((icon) => {
    assert.equal(icon.type, "image/png");
    assert.match(icon.purpose, /maskable/);
    assert.ok(fs.existsSync(path.join(root, icon.src.replace(/^\//, ""))), `${icon.src} should exist`);
  });
});

test("pwa assets are injected into html once", function () {
  const html = "<!doctype html><html><head><title>Test</title></head><body></body></html>";
  const injected = injectPwaAssets(html);
  assert.match(injected, /\/manifest\.webmanifest/);
  assert.match(injected, /\/pwa\/pwa\.js/);
  assert.match(injected, /name="theme-color" content="#E11D48"/);
  assert.equal(injectPwaAssets(injected), injected);
});

test("landing page stylesheet resolves when opened at the root URL", function () {
  const html = read("views/landing/index.html");
  assert.match(html, /href="\/views\/landing\/style\.css\?v=landing-css-root-path-1"/);
  assert.ok(fs.existsSync(path.join(root, "views", "landing", "style.css")));
});

test("report page script and stylesheet URLs use file versions without changing other pages", async function () {
  const pagePath = path.join(root, "views", "owner", "reports", "sales-summary.html");
  const reportHtml = read("views/owner/reports/sales-summary.html");
  const versionedReportHtml = await versionReportAssets(reportHtml, pagePath, path.join(root, "views", "owner"));
  assert.match(versionedReportHtml, /sales-summary-report\.js\?[^"]*report-asset=/);
  assert.match(versionedReportHtml, /role-workspace\.css\?[^"]*report-asset=/);
  const reportScriptStat = await fs.promises.stat(path.join(root, "assets", "js", "sales-summary-report.js"));
  const reportScriptVersion = Math.trunc(reportScriptStat.mtimeMs).toString(36) + "-" + reportScriptStat.size.toString(36);
  assert.ok(versionedReportHtml.includes("report-asset=" + reportScriptVersion));
  assert.ok(versionedReportHtml.includes("date-range-default-3&chart-solid-green="));

  const ordinaryPagePath = path.join(root, "views", "owner", "employees", "employess.html");
  const ordinaryHtml = '<script src="../assets/js/no-report-version.js"></script>';
  assert.equal(await versionReportAssets(ordinaryHtml, ordinaryPagePath, path.join(root, "views", "owner")), ordinaryHtml);
});

test("pwa registration reports insecure origins and worker failures", function () {
  const client = read("pwa/pwa.js");
  assert.match(client, /window\.isSecureContext/);
  assert.match(client, /reason: "insecure-context"/);
  assert.match(client, /navigator\.serviceWorker\.ready/);
  assert.match(client, /console\.error\("\[PWA\] Service worker registration failed\."/);
  assert.match(client, /window\.SakamotoPwaDebug = collectLaunchDiagnostics/);
  assert.match(client, /const debugEnabled = new URLSearchParams\(window\.location\.search\)\.get\("pwa-debug"\) === "1"/);
  assert.match(client, /window\.matchMedia\("\(display-mode: standalone\)"\)\.matches/);
  assert.match(client, /navigatorStandalone: window\.navigator\.standalone === true/);
  assert.match(client, /referrer: document\.referrer/);
  assert.match(client, /userAgent: window\.navigator\.userAgent/);
  assert.match(client, /etag: response\.headers\.get\("etag"\)/);
  assert.match(client, /document\.referrer\.startsWith\("android-app:\/\/"\) \? "twa" : displayMode/);
  assert.match(client, /console\.info\("\[PWA DEBUG\] " \+ JSON\.stringify/);
  assert.match(client, /register\(SW_URL, \{ scope: "\/", updateViaCache: "none" \}\)/);
  assert.match(client, /registration\.update\(\)/);
  assert.doesNotMatch(client, /window\.location\.reload\(\)/);
  assert.doesNotMatch(client, /postMessage\(\{ type: "SKIP_WAITING" \}\)/);
  assert.match(client, /close all POS tabs to apply it/);
  assert.match(read("backend/services/pwaPageService.js"), /PWA_ASSET_VERSION = "pwa-2026-11-21-1"/);
  assert.match(read("views/cashier/dashboard.html"), /offline-sales\.js\?v=offline-sales-sync-ui-10/);
});

test("launch diagnostics are opt-in while the manual debug hook remains available", function () {
  const client = read("pwa/pwa.js");
  const start = client.indexOf("  function setupLaunchDiagnostics() {");
  const end = client.indexOf("  function hasPendingWorkspaceNavigation()", start);
  const setupSource = client.slice(start, end).trim();
  let calls = [];

  function runSetup(search, pendingNavigation) {
    const handlers = {};
    const window = {
      location: { search },
      sessionStorage: {
        getItem() { return pendingNavigation ? "pending" : null; }
      },
      addEventListener(type, handler) { handlers[type] = handler; },
      setTimeout(callback) { callback(); }
    };
    const setup = vm.runInNewContext("(" + setupSource + ")", {
      URLSearchParams,
      window,
      navigator: {},
      hasPendingWorkspaceNavigation() { return Boolean(pendingNavigation); },
      collectLaunchDiagnostics(stage) { calls.push(stage); }
    });
    setup();
    return { window, handlers };
  }

  const { window } = runSetup("");
  assert.deepEqual(calls, []);
  assert.equal(typeof window.SakamotoPwaDebug, "function");

  runSetup("?pwa-debug=1");
  assert.deepEqual(calls, ["bootstrap"]);

  calls = [];
  const pendingNavigation = runSetup("", true);
  pendingNavigation.handlers.load();
  assert.deepEqual(calls, ["window-load"]);
});

test("install prompt can be dismissed for seven days without changing installation", function () {
  const client = read("pwa/pwa.js");
  assert.match(client, /INSTALL_DISMISS_DURATION = 7 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(client, /window\.localStorage\.setItem\(INSTALL_DISMISS_KEY, String\(Date\.now\(\)\)\)/);
  assert.match(client, /Date\.now\(\) - dismissedAt < INSTALL_DISMISS_DURATION/);
  assert.match(client, /dismissButton\.textContent = "✕"/);
  assert.match(client, /promptEvent\.prompt\(\)/);
  assert.match(client, /width: 20px;[\s\S]*height: 20px;[\s\S]*border-radius: 50%/);
});

test("service worker refreshes static assets while keeping sensitive routes out of api cache", function () {
  const worker = read("pwa/service-worker.js");
  assert.match(worker, /const PWA_VERSION = "sakamoto-pos-pwa-[^"]+"/);
  assert.match(worker, /2026-11-29-navigation-no-timeout-v10/);
  assert.doesNotMatch(worker, /PAGE_NAVIGATION_TIMEOUT_MS|controller\.abort\(\)/);
  assert.match(worker, /PAGE_FALLBACK_TIMEOUT_MS = 1000/);
  assert.doesNotMatch(worker, /self\.skipWaiting\(\)/);
  assert.doesNotMatch(worker, /self\.clients\.claim\(\)/);
  assert.match(worker, /self\.clients\.matchAll\(\{ type: "window", includeUncontrolled: true \}\)/);
  assert.doesNotMatch(worker, /indexedDB|sakamoto-pos-offline-sales|syncPending/);
  assert.doesNotMatch(worker, /^\s*"\/(?:pwa\/)?manifest\.webmanifest",?$/m);
  assert.match(worker, /request\.destination === "manifest"/);
  assert.match(worker, /event\.respondWith\(fetch\(request\)\)/);
  assert.match(worker, /networkFirstPage/);
  assert.match(worker, /isCacheableCashierShell/);
  assert.match(worker, /X-Offline-Shell/);
  assert.match(worker, /networkFirstApi/);
  assert.match(worker, /event\.respondWith\(networkFirstAsset\(request, STATIC_CACHE\)\)/);
  assert.match(worker, /async function networkFirstAsset\(request, cacheName\)/);
  assert.doesNotMatch(worker, /event\.respondWith\(cacheFirst\(request, STATIC_CACHE\)\)/);
  assert.match(worker, /staleWhileRevalidate/);
  assert.match(worker, /request\.headers\.has\("authorization"\)/);
  assert.match(worker, /\/api\/auth/);
  assert.match(worker, /\/api\/ai/);
  assert.match(worker, /receipt\|report\|sale\|transaction\|payment/);
  assert.match(worker, /no-store\|private/);
});

test("service worker activation preserves old caches while clients are open and cleans them when idle", async function () {
  const worker = read("pwa/service-worker.js");

  async function activate(openWindowCount) {
    const handlers = {};
    const cacheNames = [
      "sakamoto-pos-pwa-2026-10-25-offline-shell-v3-static",
      "sakamoto-pos-pwa-2026-10-25-offline-shell-v8-static"
    ];
    const deleted = [];
    vm.runInNewContext(worker, {
      URL,
      caches: {
        async keys() { return cacheNames.slice(); },
        async delete(name) {
          deleted.push(name);
          return true;
        }
      },
      self: {
        addEventListener(type, handler) { handlers[type] = handler; },
        clients: {
          async matchAll(options) {
            assert.deepEqual(JSON.parse(JSON.stringify(options)), {
              type: "window",
              includeUncontrolled: true
            });
            return Array.from({ length: openWindowCount }, () => ({}));
          }
        }
      }
    });
    let activation;
    handlers.activate({ waitUntil(promise) { activation = promise; } });
    await activation;
    return deleted;
  }

  assert.deepEqual(await activate(1), []);
  assert.deepEqual(await activate(0), [
    "sakamoto-pos-pwa-2026-10-25-offline-shell-v3-static",
    "sakamoto-pos-pwa-2026-10-25-offline-shell-v8-static"
  ]);
});

test("service worker never caches protected workspace page responses regardless of headers", async function () {
  const worker = read("pwa/service-worker.js");
  const handlers = {};
  const origin = "https://pos.example";
  let cacheOpens = 0;
  function response(url) {
    return {
      status: 200,
      ok: true,
      url,
      headers: {
        get(name) {
          return {
            "content-type": "text/html"
          }[String(name).toLowerCase()] || null;
        }
      },
      clone() { return this; }
    };
  }

  vm.runInNewContext(worker, {
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    caches: {
      async open() {
        cacheOpens += 1;
        throw new Error("Cache Storage should not be needed for private page responses.");
      }
    },
    fetch: async function (request) { return response(request.url); },
    console,
    self: {
      location: { origin },
      addEventListener(type, handler) { handlers[type] = handler; }
    }
  });

  const protectedPaths = [
    "/views/owner/product/item-list.html",
    "/views/manager/reports/sales-summary.html",
    "/views/user/reports/sales-summary.html",
    "/views/admin/users.html",
    "/views/cashier/reports.html",
    "/views/customer/dashboard.html"
  ];
  for (const pathname of protectedPaths) {
    let navigation;
    handlers.fetch({
      request: {
        url: origin + pathname,
        method: "GET",
        mode: "navigate",
        cache: "default"
      },
      respondWith(promise) { navigation = promise; },
      waitUntil() {}
    });

    assert.equal((await navigation).status, 200, pathname);
  }
  assert.equal(cacheOpens, 0);
});

test("service worker waits for slow navigation responses beyond the former timeout", async function () {
  const worker = read("pwa/service-worker.js");
  const handlers = {};
  const origin = "https://pos.example";
  const cacheLookups = [];
  let pageCacheOpens = 0;
  let timeoutScheduled = false;
  let fetchAborted = false;
  const offlineResponse = { status: 200, url: origin + "/pwa/offline.html" };
  const slowResponse = {
    status: 200,
    ok: true,
    url: origin + "/views/owner/reports/sales-summary.html",
    headers: { get() { return "private, no-store"; } },
    clone() { return this; }
  };

  vm.runInNewContext(worker, {
    URL,
    AbortController,
    setTimeout(callback, delay, ...args) {
      if (delay >= 10) {
        timeoutScheduled = true;
        return setTimeout(callback, 5, ...args);
      }
      return setTimeout(callback, delay, ...args);
    },
    clearTimeout,
    caches: {
      async open() {
        pageCacheOpens += 1;
        return { async match() { return null; } };
      },
      async match(request) {
        cacheLookups.push(request);
        return request === "/pwa/offline.html" ? offlineResponse : null;
      }
    },
    fetch(request, options) {
      return new Promise((resolve, reject) => {
        const responseTimer = setTimeout(() => resolve(slowResponse), 25);
        if (options && options.signal) {
          options.signal.addEventListener("abort", () => {
            fetchAborted = true;
            clearTimeout(responseTimer);
            reject(new Error("aborted"));
          }, { once: true });
        }
      });
    },
    console,
    self: {
      location: { origin },
      addEventListener(type, handler) { handlers[type] = handler; }
    }
  });

  let navigation;
  handlers.fetch({
    request: {
      url: origin + "/views/owner/reports/sales-summary.html",
      method: "GET",
      mode: "navigate",
      cache: "default"
    },
    respondWith(promise) { navigation = promise; },
    waitUntil() {}
  });

  assert.equal(await navigation, slowResponse);
  assert.equal(timeoutScheduled, false);
  assert.equal(fetchAborted, false);
  assert.equal(pageCacheOpens, 0);
  assert.deepEqual(cacheLookups, []);
});

test("service worker uses the offline shell only after a rejected network fetch", async function () {
  const worker = read("pwa/service-worker.js");
  const handlers = {};
  const origin = "https://pos.example";
  const cacheLookups = [];
  let pageCacheOpens = 0;
  const offlineResponse = { status: 200, url: origin + "/pwa/offline.html" };

  vm.runInNewContext(worker, {
    URL,
    setTimeout,
    clearTimeout,
    caches: {
      async open() {
        pageCacheOpens += 1;
        throw new Error("Protected page cache must not be read.");
      },
      async match(request) {
        cacheLookups.push(request);
        return request === "/pwa/offline.html" ? offlineResponse : null;
      }
    },
    fetch: async function () { throw new TypeError("Failed to fetch."); },
    console,
    self: {
      location: { origin },
      navigator: { onLine: true },
      addEventListener(type, handler) { handlers[type] = handler; }
    }
  });

  let navigation;
  handlers.fetch({
    request: {
      url: origin + "/views/customer/dashboard.html",
      method: "GET",
      mode: "navigate",
      cache: "default"
    },
    respondWith(promise) { navigation = promise; },
    waitUntil() {}
  });

  assert.equal(await navigation, offlineResponse);
  assert.equal(pageCacheOpens, 0);
  assert.deepEqual(cacheLookups, ["/pwa/offline.html"]);
});

test("service worker can load precached image assets from static cache", async function () {
  const worker = read("pwa/service-worker.js");
  const handlers = {};
  const origin = "https://pos.example";
  const cacheNames = [];
  const cacheLookups = [];
  let fetchStarted = false;
  const request = {
    url: origin + "/pwa/icons/icon-192x192.png",
    method: "GET",
    mode: "no-cors",
    cache: "default",
    destination: "image"
  };
  const cachedImage = { status: 200, url: request.url };

  vm.runInNewContext(worker, {
    URL,
    caches: {
      async open(name) {
        cacheNames.push(name);
        return { async match() { return null; } };
      },
      async match(key) {
        cacheLookups.push(key);
        return key === request ? cachedImage : null;
      }
    },
    fetch() {
      fetchStarted = true;
      return new Promise(function () {});
    },
    console,
    self: {
      location: { origin },
      addEventListener(type, handler) { handlers[type] = handler; }
    }
  });

  let image;
  handlers.fetch({
    request,
    respondWith(promise) { image = promise; }
  });

  assert.equal(await image, cachedImage);
  assert.equal(fetchStarted, true);
  assert.deepEqual(cacheNames, ["sakamoto-pos-pwa-2026-11-29-navigation-no-timeout-v10-images"]);
  assert.deepEqual(cacheLookups, [request]);
});

test("service worker bypasses Cache Storage for notification event streams", async function () {
  const worker = read("pwa/service-worker.js");
  const handlers = {};
  const origin = "https://pos.example";
  let cacheOpens = 0;
  const response = {
    status: 200,
    ok: true,
    headers: {
      get(name) {
        return {
          "content-type": "text/event-stream",
          "cache-control": "no-cache, no-transform"
        }[String(name).toLowerCase()] || null;
      }
    }
  };

  vm.runInNewContext(worker, {
    URL,
    caches: {
      async open() {
        cacheOpens += 1;
        throw new Error("Cache Storage should not be opened for event streams.");
      }
    },
    fetch: async function () { return response; },
    console,
    self: {
      location: { origin },
      addEventListener(type, handler) { handlers[type] = handler; }
    }
  });

  let stream;
  handlers.fetch({
    request: {
      url: origin + "/api/shared/notifications/stream",
      method: "GET",
      mode: "cors",
      cache: "default",
      headers: { has() { return false; } }
    },
    respondWith(promise) { stream = promise; }
  });

  assert.equal((await stream).status, 200);
  assert.equal(cacheOpens, 0);
});

test("cashier shell and its local dependencies are cached for query-independent offline reloads", async function () {
  const stored = new Map();
  const fetched = [];
  let offline = false;
  const origin = "http://localhost:3000";
  const html = [
    '<link rel="stylesheet" href="assets/cashier.css?v=1">',
    '<script src="../../assets/js/offline-sales.js?v=1"></script>',
    '<script src="../../assets/vendor/qrcode-generator.js?v=1"></script>',
    '<script src="../../assets/js/receipt-qr.js?v=1"></script>',
    '<script src="../../assets/js/receipt-renderer.js?v=1"></script>',
    '<img src="../../assets/images/cropped_circle_image.png">'
  ].join("");
  const cacheName = "sakamoto-pos-pwa-2026-11-29-navigation-no-timeout-v10-pages";
  const staticCacheName = "sakamoto-pos-pwa-2026-11-29-navigation-no-timeout-v10-static";
  const imageCacheName = "sakamoto-pos-pwa-2026-11-29-navigation-no-timeout-v10-images";
  const getKey = (request) => typeof request === "string" ? request : request.url;
  let handlers = {};
  const cacheStorage = {
    async open(name) {
      return {
        async match(request) {
          return stored.get(name + ":" + getKey(request));
        },
        async put(request, response) {
          stored.set(name + ":" + getKey(request), response.clone());
        }
      };
    },
    async match(request) {
      return stored.get(staticCacheName + ":" + getKey(request)) || null;
    }
  };
  class TestRequest {
    constructor(url, options) {
      this.url = typeof url === "string" ? url : url.url;
      this.method = options && options.method || "GET";
    }
  }
  function response(url, body, headers) {
    return {
      url,
      status: 200,
      ok: true,
      redirected: false,
      headers: {
        get(name) {
          return headers[String(name).toLowerCase()] || null;
        }
      },
      async text() { return body; },
      clone() { return response(url, body, headers); }
    };
  }
  const fetchRequest = async (request) => {
    if (offline) throw new Error("Network unavailable.");
    const url = typeof request === "string" ? request : request.url;
    fetched.push(url);
    if (new URL(url).pathname === "/views/cashier/dashboard.html") {
      return response(url, html, {
        "content-type": "text/html",
        "cache-control": "private, no-store"
      });
    }
    return response(url, "cached asset", { "content-type": "text/plain" });
  };
  function startServiceWorker() {
    handlers = {};
    vm.runInNewContext(read("pwa/service-worker.js"), {
      URL,
      Headers,
      Request: TestRequest,
      AbortController,
      setTimeout,
      clearTimeout,
      caches: cacheStorage,
      console,
      fetch: fetchRequest,
      self: {
        location: { origin },
        addEventListener(type, handler) { handlers[type] = handler; },
        skipWaiting() {},
        clients: { claim() {} }
      }
    });
  }
  startServiceWorker();

  async function navigate(url) {
    let result;
    let lifetime;
    handlers.fetch({
      request: { url, method: "GET", mode: "navigate", cache: "default" },
      respondWith(promise) { result = promise; },
      waitUntil(promise) { lifetime = promise; }
    });
    const navigationResponse = await result;
    if (lifetime) await lifetime;
    return navigationResponse;
  }

  const initialUrl = origin + "/views/cashier/dashboard.html";
  const initialResponse = await navigate(initialUrl);
  assert.equal(initialResponse.status, 200);
  assert.ok(fetched.some((url) => url.includes("/views/cashier/assets/cashier.css?v=1")));
  assert.ok(fetched.some((url) => url.includes("/assets/js/offline-sales.js?v=1")));
  assert.ok(fetched.some((url) => url.includes("/assets/js/receipt-renderer.js?v=1")));
  assert.ok(fetched.some((url) => url.includes("/assets/js/receipt-qr.js?v=1")));
  assert.ok(fetched.some((url) => url.includes("/assets/vendor/qrcode-generator.js?v=1")));
  assert.ok(fetched.some((url) => url.includes("/assets/images/cropped_circle_image.png")));
  assert.ok(stored.has(cacheName + ":" + initialUrl));
  assert.ok(Array.from(stored.keys()).some((key) => key === staticCacheName + ":" + origin + "/assets/js/offline-sales.js?v=1"));
  assert.ok(Array.from(stored.keys()).some((key) => key === imageCacheName + ":" + origin + "/assets/images/cropped_circle_image.png"));

  offline = true;
  startServiceWorker();
  const refreshedResponse = await navigate(initialUrl + "?hard-refresh=1");
  assert.equal(refreshedResponse.status, 200);
  assert.match(await refreshedResponse.text(), /offline-sales\.js/);
});

test("static routes expose root-scoped service worker and pwa folder", function () {
  const routes = read("backend/routes/staticRoutes.js");
  assert.match(routes, /"\/service-worker\.js", "\/sw\.js"/);
  assert.match(routes, /router\.get\("\/manifest\.webmanifest"/);
  assert.match(routes, /Service-Worker-Allowed/);
  assert.match(routes, /router\.use\("\/pwa"/);
  assert.match(routes, /createPwaHtmlHandler\(ownerRoot\)/);
  assert.match(routes, /injectPwaAssets\(injectLoginSessionGuard\(html\)\)/);
});

test("cashier dashboard response explicitly marks its static shell for offline caching", async function () {
  const handler = createCashierPageHandler(path.join(root, "views", "cashier"));
  for (const request of [
    { path: "/dashboard.html", originalUrl: "/dashboard.html" },
    { path: "/dashboard.html", originalUrl: "/views/cashier/dashboard.html" }
  ]) {
    let shellHeader = "";
    let html = "";

    await new Promise(function (resolve, reject) {
      handler(
        { method: "GET", path: request.path, originalUrl: request.originalUrl },
        {
          set(name, value) {
            if (typeof name === "string" && name.toLowerCase() === "x-offline-shell") shellHeader = value;
            if (name && typeof name === "object") {
              for (const [header, headerValue] of Object.entries(name)) {
                if (header.toLowerCase() === "x-offline-shell") shellHeader = headerValue;
              }
            }
            return this;
          },
          type() { return this; },
          send(value) {
            html = value;
            resolve();
          }
        },
        reject
      );
    });

    assert.equal(shellHeader, "cashier", request.originalUrl);
    assert.match(html, /offline-sales\.js/);
  }
});

test("report HTML handler fingerprints deployed report assets", async function () {
  const reportPages = [
    ["owner", "sales-summary.html"],
    ["owner", "sales-by-item.html"],
    ["owner", "sales-by-category.html"],
    ["owner", "sales-by-employee.html"],
    ["owner", "receipts.html"],
    ["owner", "redeem-items.html"],
    ["owner", "discounts.html"],
    ["manager", "Sales-summary.html"],
    ["manager", "Sale-by-item.html"],
    ["manager", "Sales-by-category.html"],
    ["manager", "Sales-by-employee.html"],
    ["manager", "Receipts.html"],
    ["manager", "Redeem-items.html"],
    ["manager", "Discount.html"]
  ];

  for (const [role, filename] of reportPages) {
    const pageRoot = path.join(root, "views", role);
    const handler = createPwaHtmlHandler(pageRoot);
    let resultHtml;
    await new Promise(function (resolve, reject) {
      handler(
        { method: "GET", path: "/reports/" + filename },
        {
          type() { return this; },
          send(html) {
            resultHtml = html;
            resolve();
          }
        },
        reject
      );
    });
    assert.match(resultHtml, /report-asset=/, `${role} ${filename} should fingerprint local assets`);
    assert.match(resultHtml, /role-workspace\.css\?[^"]*report-asset=/, `${role} ${filename} should fingerprint workspace styles`);
  }
});

test("pwa resources are served with installable URLs, MIME types, and headers", async function () {
  const app = express();
  app.use(createStaticRoutes(root));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const manifestResponse = await fetch(baseUrl + "/manifest.webmanifest");
    assert.equal(manifestResponse.status, 200);
    assert.match(manifestResponse.headers.get("content-type") || "", /^application\/manifest\+json\b/i);
    assert.match(manifestResponse.headers.get("cache-control") || "", /no-store/i);

    const manifest = await manifestResponse.json();
    const startUrl = new URL(manifest.start_url, baseUrl);
    const scopeUrl = new URL(manifest.scope, baseUrl);
    assert.equal(startUrl.origin, new URL(baseUrl).origin);
    assert.ok(startUrl.pathname.startsWith(scopeUrl.pathname));

    const startResponse = await fetch(startUrl);
    assert.equal(startResponse.status, 200);
    assert.match(startResponse.headers.get("content-type") || "", /^text\/html\b/i);
    assert.match(await startResponse.text(), /rel="manifest" href="\/manifest\.webmanifest"/);

    const workerResponse = await fetch(baseUrl + "/service-worker.js");
    assert.equal(workerResponse.status, 200);
    assert.match(workerResponse.headers.get("content-type") || "", /javascript/i);
    assert.equal(workerResponse.headers.get("service-worker-allowed"), "/");

    for (const icon of manifest.icons) {
      const iconUrl = new URL(icon.src, baseUrl);
      assert.equal(iconUrl.origin, startUrl.origin);
      const iconResponse = await fetch(iconUrl);
      assert.equal(iconResponse.status, 200, `${icon.src} should load`);
      assert.match(iconResponse.headers.get("content-type") || "", /^image\/png\b/i);
    }
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
