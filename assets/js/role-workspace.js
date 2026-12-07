(function () {
  function ensureGlobalModalFocusManager() {
    if (window.SakamotoModalFocusManager || document.querySelector("script[data-modal-focus-manager]")) return;
    const currentScript = document.currentScript;
    const script = document.createElement("script");
    script.dataset.modalFocusManager = "true";
    script.src = currentScript
      ? new URL("modal-focus-manager.js?v=modal-focus-2", currentScript.src).href
      : "/assets/js/modal-focus-manager.js?v=modal-focus-2";
    document.head.appendChild(script);
  }

  ensureGlobalModalFocusManager();

  function initRoleWorkspace(config) {
    const role = config.role;
    const prefix = config.prefix;
    const rootMarker = "/views/" + role + "/";
    const rawPath = window.location.pathname.replace(/\\/g, "/");
    const normalizedPath = decodePath(rawPath);
    const normalizedPathLower = normalizedPath.toLowerCase();
    const rootIndex = normalizedPathLower.indexOf(rootMarker);
    const basePath = rootIndex >= 0 ? normalizedPath.slice(0, rootIndex + rootMarker.length) : "";
    const apiBase = resolveApiBase();
    const permissions = readPermissions(config);
    const visibleNavItems = (config.navItems || []).filter(function (item) {
      return !item.permission || permissions[item.permission] !== false;
    });
    let sessionHydrationPromise = null;
    let inventoryBadgeRefreshPromise = null;

    function decodePath(path) {
      try {
        return decodeURIComponent(path);
      } catch (error) {
        return path;
      }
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

    function readPermissions(config) {
      if (!config.permissionsKey) return {};
      try {
        const saved = JSON.parse(window.localStorage.getItem(config.permissionsKey) || "null");
        return Object.assign({}, config.defaultPermissions || {}, saved || {});
      } catch (error) {
        return Object.assign({}, config.defaultPermissions || {});
      }
    }

    function linkFor(path) {
      return basePath + path;
    }

    function isActive(path) {
      const paths = [path].concat(config.activePathAliases[path] || []);
      return paths.some(function (candidate) {
        return normalizedPathLower.endsWith((rootMarker + candidate).toLowerCase());
      });
    }

    function itemContainsPath(item) {
      if (item.href && isActive(item.href)) return true;
      return Boolean(item.children && item.children.some(function (child) {
        return isActive(child[1]);
      }));
    }

    function currentRouteAllowed() {
      if (!config.permissionsKey) return true;
      const matchedItem = (config.navItems || []).find(itemContainsPath);
      return !matchedItem || !matchedItem.permission || permissions[matchedItem.permission] !== false;
    }

    function routeMatches(paths) {
      return (paths || []).some(function (path) {
        return normalizedPathLower.endsWith((rootMarker + path).toLowerCase());
      });
    }

    function isReportHeaderTintRoute() {
      const ownerRoutes = [
        "product/item-list.html",
        "product/categories.html",
        "product/barcode.html",
        "product/discount.html",
        "product/redeemable-items.html",
        "inventory/purchase-orders.html",
        "inventory/transfer-requests.html",
        "inventory/transfer-items.html",
        "inventory/stock-adjustments.html",
        "inventory/inventory-counts.html",
        "inventory/suppliers.html",
        "inventory/inventory-history.html",
        "inventory/inventory-valuation.html",
        "employees/employess.html",
        "customers/customer.html"
      ];
      const managerRoutes = [
        "product/item-list.html",
        "product/categories.html",
        "product/barcode-management.html",
        "product/discounts.html",
        "product/redeemable-items.html",
        "inventory-management/purchase-order.html",
        "inventory-management/transfer-requests.html",
        "inventory-management/transfer-items.html",
        "inventory-management/stock-adjustments.html",
        "inventory-management/inventory-counts.html",
        "inventory-management/suppliers.html",
        "inventory-management/inventory-history.html",
        "inventory-management/inventory-valuation.html",
        "cashier list/cashier.html"
      ];
      return routeMatches(role === "owner" ? ownerRoutes : managerRoutes);
    }

    function injectReportHeaderTintStyles() {
      if (document.getElementById("report-header-tint-styles")) return;
      const style = document.createElement("style");
      style.id = "report-header-tint-styles";
      style.textContent = `
        .owner-page.owner-page.report-header-tint-page :is(.export-header, .table-header, .panel-header, .section-header, .table-actions),
        .manager-page.manager-page.report-header-tint-page :is(.export-header, .table-header, .panel-header, .section-header, .table-actions) {
          background-color: #FFF1F3 !important;
          color: #171717 !important;
        }

        .owner-page.owner-page.report-header-tint-page :is(.export-header, .table-header, .panel-header, .section-header, .table-actions) :is(h1, h2, h3),
        .manager-page.manager-page.report-header-tint-page :is(.export-header, .table-header, .panel-header, .section-header, .table-actions) :is(h1, h2, h3) {
          color: #171717 !important;
        }

        .owner-page.owner-page.report-header-tint-page table thead th,
        .manager-page.manager-page.report-header-tint-page table thead th {
          background-color: #FFF1F3 !important;
          color: #171717 !important;
        }
      `;
      document.head.appendChild(style);
    }

    function userProfileHidden() {
      const app = document.querySelector("[data-" + role + "-layout]");
      const page = document.querySelector("." + prefix + "-page");
      const isManualPurchaseRecordRoute =
        normalizedPathLower.endsWith((rootMarker + "purchasing/manual-purchases.html").toLowerCase()) &&
        Boolean(new URLSearchParams(window.location.search).get("listId"));
      return Boolean(
        config.hideUserProfile ||
        isManualPurchaseRecordRoute ||
        routeMatches(config.hideUserProfilePaths) ||
        document.body.dataset.hideUserProfile === "true" ||
        (app && app.dataset.hideUserProfile === "true") ||
        (page && page.dataset.hideUserProfile === "true")
      );
    }

    function removeUserSummary() {
      document.querySelectorAll("." + prefix + "-user-card").forEach(function (card) {
        card.remove();
      });
      removeNotificationBell();
      removeFloatingAiChatbot();
    }

    function pageTitle() {
      const matchedItem = (config.navItems || []).find(itemContainsPath);
      if (matchedItem) {
        if (matchedItem.href) return matchedItem.label;
        const matchedChild = (matchedItem.children || []).find(function (child) {
          return isActive(child[1]);
        });
        if (matchedChild) return matchedChild[0];
      }
      return document.title.replace(/\s*\|\s*Sakamoto POS\s*$/i, "").trim() || config.titleFallback || role;
    }

    function escapeHtml(value) {
      return String(value).replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];
      });
    }

    function jsonAttribute(value) {
      return JSON.stringify(String(value || "")).replace(/"/g, "&quot;");
    }

    function fallbackCopy(title) {
      const copy = config.fallbackCopy || {};
      return copy[title] || ["No records yet.", "Records will appear here when data is available."];
    }

    function renderFallbackPage() {
      const page = document.querySelector("." + prefix + "-page");
      if (!page || page.innerHTML.trim() || routeMatches(config.blankRoutes)) return;

      const title = pageTitle();
      if (!currentRouteAllowed()) {
        page.innerHTML = '' +
          '<section class="' + prefix + '-fallback-page" aria-label="Access restricted">' +
            '<div class="page-toolbar"><div class="page-title"><h1>' + escapeHtml(title) + "</h1></div></div>" +
            '<section class="empty-panel" aria-label="Access restricted">' +
              '<div class="empty-content"><h2>Access restricted.</h2><p>Your owner has not enabled this section for manager accounts.</p></div>' +
            "</section>" +
          "</section>";
        return;
      }

      const copy = fallbackCopy(title);
      page.innerHTML = '' +
        '<section class="' + prefix + '-fallback-page" aria-label="' + escapeHtml(title) + '">' +
          '<div class="page-toolbar"><div class="page-title"><h1>' + escapeHtml(title) + "</h1></div></div>" +
          '<section class="empty-panel" aria-label="' + escapeHtml(copy[0]) + '">' +
            '<div class="empty-content"><h2>' + escapeHtml(copy[0]) + "</h2><p>" + escapeHtml(copy[1]) + "</p></div>" +
          "</section>" +
        "</section>";
    }

    function renderEmptyTable(table, message) {
      const body = table.querySelector("tbody");
      if (!body) return;
      const columnCount = Math.max(1, table.querySelectorAll("thead th").length || table.rows[0]?.cells.length || 1);
      body.innerHTML = '<tr class="empty-row"><td colspan="' + columnCount + '"><strong>' + escapeHtml(message) + "</strong></td></tr>";
    }

    function clearSeedData() {
      if (!config.clearSeedData) return;
      const page = document.querySelector("." + prefix + "-page");
      if (!page || page.dataset.databaseConnected) return;

      [
        "sakamoto.inventoryCounts",
        "sakamoto.inventoryCountDetails",
        "sakamoto.selectedInventoryCount",
        "sakamoto.activeInventoryCount"
      ].forEach(function (key) {
        localStorage.removeItem(key);
      });

      if (window.location.pathname.toLowerCase().includes("/add-")) return;

      page.querySelectorAll("table").forEach(function (table) {
        if (table.matches("[data-dynamic-table]")) return;
        const body = table.querySelector("tbody");
        if (!body || body.querySelector("input, select, textarea, button:not(.text-button)")) return;
        renderEmptyTable(table, "No records yet");
      });

      page.querySelectorAll(".summary-value, .item-sales, [data-summary-value]").forEach(function (item) {
        const text = item.textContent.trim();
        if (/^php\s+/i.test(text)) item.textContent = "PHP 0.00";
        else if (/^\d+(\.\d+)?%?$/.test(text)) item.textContent = text.endsWith("%") ? "0%" : "0";
      });

      page.querySelectorAll(".summary-change").forEach(function (item) {
        item.textContent = "PHP 0.00 (0%)";
        item.classList.add("neutral");
      });
    }

    function renderItem(item) {
      if (item.children) {
        const hasActiveChild = item.children.some(function (child) {
          return isActive(child[1]);
        });
        const children = item.children.map(function (child) {
          const childIsActive = isActive(child[1]);
          const activeClass = childIsActive ? " active" : "";
          const ariaCurrent = childIsActive ? ' aria-current="page"' : "";
          const notificationType = child[2];
          const notificationAttributes = notificationType
            ? ' data-inventory-notification-tab="' + escapeHtml(notificationType) + '"'
            : "";
          const childLabel = notificationType
            ? '<span class="' + prefix + '-submenu-label">' + child[0] + "</span>"
            : child[0];
          const placeholderAttribute = child[3] ? ' data-nav-placeholder="true"' : "";
          const badge = notificationType
            ? '<span class="' + prefix + '-inventory-tab-badge" data-inventory-notification-badge="' + escapeHtml(notificationType) + '" aria-label="0 unread notifications" hidden></span>'
            : "";
          return '<a class="' + activeClass.trim() + '" href="' + (child[3] ? "#" : linkFor(child[1])) + '"' + ariaCurrent + notificationAttributes + placeholderAttribute + ">" + childLabel + badge + "</a>";
        }).join("");

        return '' +
          '<div class="' + prefix + '-nav-group' + (hasActiveChild ? " open" : "") + '">' +
            '<button class="' + prefix + '-nav-toggle" type="button" aria-expanded="' + String(hasActiveChild) + '">' +
              '<span class="' + prefix + '-icon">' + item.icon + "</span>" +
              item.label +
              '<span class="' + prefix + '-arrow">&rsaquo;</span>' +
            "</button>" +
            '<div class="' + prefix + '-submenu">' + children + "</div>" +
          "</div>";
      }

      const linkIsActive = isActive(item.href);
      const activeClass = linkIsActive ? " active" : "";
      const ariaCurrent = linkIsActive ? ' aria-current="page"' : "";
      return '' +
        '<div class="' + prefix + '-nav-group">' +
          '<a class="' + prefix + '-nav-link' + activeClass + '" href="' + linkFor(item.href) + '"' + ariaCurrent + ">" +
            '<span class="' + prefix + '-icon">' + item.icon + "</span>" +
            item.label +
          "</a>" +
        "</div>";
    }

    function logoutHref() {
      return basePath ? basePath + "../auth/login.html" : "/views/auth/login.html";
    }

    async function handleLogout() {
      try {
        await fetch(apiBase + "/api/auth/logout", {
          method: "POST",
          headers: authHeaders(),
          keepalive: true
        }).catch(function () {});
        window.localStorage.removeItem("sakamotoAuthToken");
        window.localStorage.removeItem("sakamotoUser");
        window.sessionStorage.removeItem("sakamotoAuthToken");
        window.sessionStorage.removeItem("sakamotoUser");
      } catch (error) {
        // Storage can fail in private browsing, but logout should still redirect.
      }
      window.location.href = logoutHref();
    }

    function isBranchFilterPage() {
      return (config.storeFilterPages || []).some(function (path) {
        return normalizedPathLower.endsWith((rootMarker + path).toLowerCase());
      });
    }

    async function requestJson(path, options) {
      const requestOptions = options || {};
      const startedAt = workspacePerformanceNow();
      let status = 0;
      try {
        const response = await fetch(apiBase + path, Object.assign({}, requestOptions, {
          headers: Object.assign({ "Content-Type": "application/json" }, authHeaders(), requestOptions.headers || {})
        }));
        status = response.status;
        const rawBody = await response.text().catch(function () {
          return "";
        });
        let data = {};
        if (rawBody) {
          try {
            data = JSON.parse(rawBody);
          } catch (error) {
            data = { message: rawBody.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() };
          }
        }
        if (!response.ok) {
          const message = data.message && !/^<!doctype html/i.test(data.message)
            ? data.message
            : "Request failed. Please refresh the page and try again.";
          const error = new Error(message);
          error.status = response.status;
          error.data = data;
          throw error;
        }
        return data;
      } finally {
        reportWorkspaceApiTiming(path, requestOptions.method, status, workspacePerformanceNow() - startedAt);
      }
    }

    function workspacePerformanceNow() {
      return window.performance && typeof window.performance.now === "function"
        ? window.performance.now()
        : Date.now();
    }

    function reportWorkspaceApiTiming(path, method, status, durationMs) {
      const detail = {
        path: String(path || "").split("?")[0]
          .replace(/\/(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[a-z]{1,8}-\d[\w-]*|[a-z0-9_-]{24,})(?=\/|$)/gi, "/:id"),
        method: String(method || "GET").toUpperCase(),
        status: Number(status || 0),
        durationMs: Math.round(durationMs * 100) / 100
      };
      window.dispatchEvent(new CustomEvent("sakamoto:api-timing", { detail: detail }));
      if ((detail.status >= 400 || detail.durationMs >= 250) && typeof console.info === "function") {
        console.info("[POS API timing]", detail);
      }
    }

    function authHeaders() {
      try {
        const token = window.localStorage.getItem("sakamotoAuthToken") || window.sessionStorage.getItem("sakamotoAuthToken");
        return token ? { Authorization: "Bearer " + token } : {};
      } catch (error) {
        return {};
      }
    }

    function currentUser() {
      try {
        return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
      } catch (error) {
        return {};
      }
    }

    function persistCurrentUser(user) {
      if (!user || typeof user !== "object") return {};
      const nextUser = Object.assign({}, currentUser(), user);
      const value = JSON.stringify(nextUser);
      let saved = false;
      ["localStorage", "sessionStorage"].forEach(function (storageName) {
        try {
          const storage = window[storageName];
          if (!storage) return;
          if (!storage.getItem("sakamotoAuthToken") && !storage.getItem("sakamotoUser")) return;
          storage.setItem("sakamotoUser", value);
          saved = true;
        } catch (error) {}
      });
      if (!saved) {
        try {
          window.sessionStorage.setItem("sakamotoUser", value);
        } catch (error) {}
      }
      return nextUser;
    }

    function hydrateCurrentUserFromSession() {
      if (sessionHydrationPromise) return sessionHydrationPromise;
      sessionHydrationPromise = requestJson("/api/auth/session-status", {
        headers: { Accept: "application/json" }
      }).then(function (status) {
        if (!status || !status.authenticated || !status.user) return;
        persistCurrentUser(status.user);
        refreshUserSummary();
        if (status.user.authorizationPinMustChange || status.user.authorization_pin_must_change) {
          window.setTimeout(function () {
            openAuthorizationPinDialog({ required: true });
          }, 0);
        }
      }).catch(function () {
        // Protected pages can still render from the stored login payload.
      }).finally(function () {
        sessionHydrationPromise = null;
      });
      return sessionHydrationPromise;
    }

    function userDisplayName(user) {
      return firstText(user.fullName, user.full_name, user.name, user.username, user.email, "User");
    }

    function userRoleLabel(user) {
      const rawRole = firstText(user.role, role);
      return rawRole ? rawRole.charAt(0).toUpperCase() + rawRole.slice(1).toLowerCase() : "";
    }

    function userBranchLabel(user) {
      if (userHasAllBranchAccess(user)) return "All Branches";
      const names = userAssignedBranchNames(user);
      return selectedBranchAccessLabel(names, userBranchIds(user).length);
    }

    function userHasAllBranchAccess(user) {
      return [
        user.availableAllStores,
        user.available_all_branches,
        user.allBranchAccess,
        user.all_branch_access
      ].some(function (grant) {
        return grant === true || grant === 1 ||
          String(grant || "").toLowerCase() === "true" || String(grant || "") === "1";
      });
    }

    function userAssignedBranchNames(user) {
      const assignedBranches = []
        .concat(user.assignedBranches || [])
        .concat(user.assigned_branches || []);
      const names = assignedBranches.map(function (branch) {
        if (branch && typeof branch === "object") {
          return firstText(branch.name, branch.storeName, branch.store_name, branch.branchName, branch.branch_name);
        }
        return firstText(branch);
      }).concat(user.accessibleBranchNames || [])
        .concat(user.accessible_branch_names || [])
        .concat(user.storeNames || [])
        .concat(user.store_names || [])
        .concat(user.branchNames || [])
        .concat(user.branch_names || []);
      const seen = new Set();
      return names.map(function (value) {
        return String(value || "").trim();
      }).filter(function (name) {
        const key = name.toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    function selectedBranchAccessLabel(names, assignedCount) {
      const branchNames = Array.isArray(names) ? names : [];
      const branchCount = Math.max(branchNames.length, Number(assignedCount || 0));
      if (branchCount > 5) return branchCount + " Branches";
      if (branchNames.length) return branchNames.join("\n");
      return "No branch assigned";
    }

    function branchAccessMarkup(label) {
      return String(label || "").split("\n").map(escapeHtml).join("<br>");
    }

    function branchAccessTitle(label) {
      return String(label || "").split("\n").join(", ");
    }

    function userBranchIds(user) {
      const assignedBranchIds = []
        .concat(user.assignedBranches || [])
        .concat(user.assigned_branches || [])
        .map(function (branch) {
          if (!branch || typeof branch !== "object") return 0;
          return branch.id || branch.storeId || branch.store_id || branch.branchId || branch.branch_id;
        });
      return []
        .concat(assignedBranchIds)
        .concat(user.accessibleBranches || [])
        .concat(user.accessible_branches || [])
        .concat(user.storeIds || [])
        .concat(user.store_ids || [])
        .concat(user.branchIds || [])
        .concat(user.branch_ids || [])
        .concat([user.branchId, user.branch_id, user.storeId, user.store_id])
        .map(Number)
        .filter(function (id) { return Number.isInteger(id) && id > 0; })
        .filter(function (id, index, ids) { return ids.indexOf(id) === index; });
    }

    function userInitials(name) {
      const words = String(name || "").trim().split(/\s+/).filter(Boolean);
      if (!words.length) return "U";
      return words.slice(0, 2).map(function (word) {
        return word.charAt(0).toUpperCase();
      }).join("");
    }

    function firstText() {
      for (let index = 0; index < arguments.length; index += 1) {
        const value = String(arguments[index] || "").trim();
        if (value) return value;
      }
      return "";
    }

    function userProfileImage(user) {
      return firstText(user.profileImageUrl, user.profile_image_url);
    }

    function renderUserSummary() {
      if (userProfileHidden()) return "";
      const user = currentUser();
      const name = userDisplayName(user);
      const roleLabel = userRoleLabel(user);
      const branchLabel = userBranchLabel(user);
      const profileImage = userProfileImage(user);
      const canChangePin = /^(owner|manager)$/i.test(String(user.role || ""));
      const avatarClass = prefix + "-user-avatar" + (profileImage ? " has-photo" : "");
      const avatarStyle = profileImage ? ' style="background-image:url(' + jsonAttribute(profileImage) + ')"' : "";
      const avatarContent = profileImage ? "" : escapeHtml(userInitials(name));
      return '' +
        '<section class="' + prefix + '-user-card" aria-label="Logged in user">' +
          '<button class="' + prefix + '-profile-trigger" type="button" aria-haspopup="true" aria-expanded="false" data-user-profile-trigger>' +
            '<span class="' + avatarClass + '"' + avatarStyle + ">" + avatarContent + "</span>" +
          "</button>" +
          '<div class="' + prefix + '-profile-dropdown" role="menu" data-user-profile-menu hidden>' +
            '<div class="' + prefix + '-profile-header">' +
              '<button class="' + avatarClass + '" type="button" data-user-picture-change aria-label="Change profile picture"' + avatarStyle + ">" + avatarContent + "</button>" +
              '<div class="' + prefix + '-user-meta">' +
                '<strong title="' + escapeHtml(name) + '">' + escapeHtml(name) + "</strong>" +
                '<span title="' + escapeHtml(roleLabel) + '">' + escapeHtml(roleLabel) + "</span>" +
                '<span title="' + escapeHtml(branchAccessTitle(branchLabel)) + '" data-user-branch>' + branchAccessMarkup(branchLabel) + "</span>" +
              "</div>" +
            "</div>" +
            '<button class="' + prefix + '-profile-menu-item" type="button" role="menuitem" data-user-profile-view>' +
              '<span class="' + prefix + '-profile-menu-icon"><svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path><path d="M4 20a8 8 0 0 1 16 0"></path></svg></span>' +
              "View Profile" +
            "</button>" +
            '<button class="' + prefix + '-profile-menu-item" type="button" role="menuitem" data-user-picture-change>' +
              '<span class="' + prefix + '-profile-menu-icon"><svg viewBox="0 0 24 24"><path d="M12 5v14"></path><path d="M5 12h14"></path><path d="M4 19h16"></path></svg></span>' +
              (profileImage ? "Change Photo" : "Upload Photo") +
            "</button>" +
            '<button class="' + prefix + '-profile-menu-item" type="button" role="menuitem" data-user-picture-remove' + (profileImage ? "" : " hidden") + '>' +
              '<span class="' + prefix + '-profile-menu-icon"><svg viewBox="0 0 24 24"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path></svg></span>' +
              "Remove Photo" +
            "</button>" +
            (canChangePin ? '<button class="' + prefix + '-profile-menu-item" type="button" role="menuitem" data-user-pin-change><span class="' + prefix + '-profile-menu-icon"><svg viewBox="0 0 24 24"><path d="M7 11V8a5 5 0 0 1 10 0v3"></path><path d="M5 11h14v10H5z"></path><path d="M12 15v3"></path></svg></span>Change PIN</button>' : "") +
            '<button class="' + prefix + '-profile-menu-item danger" type="button" role="menuitem" data-' + role + '-logout>' +
              '<span class="' + prefix + '-profile-menu-icon"><svg viewBox="0 0 24 24"><path d="M10 5H5v14h5"></path><path d="M14 8l4 4-4 4"></path><path d="M18 12H9"></path></svg></span>' +
              "Logout" +
            "</button>" +
          "</div>" +
          '<input class="' + prefix + '-user-picture-input" type="file" accept="image/png,image/jpeg,image/webp" data-user-picture-input hidden>' +
        "</section>";
    }

    function renderNotificationBell() {
      const menuId = prefix + "-notifications-menu";
      return '' +
        '<div class="' + prefix + '-notification-shell" data-user-notifications>' +
          '<button class="' + prefix + '-notification-button" type="button" aria-label="Notifications" title="Notifications" aria-haspopup="true" aria-expanded="false" aria-controls="' + menuId + '" data-notification-trigger>' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' +
              '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path>' +
              '<path d="M13.73 21a2 2 0 0 1-3.46 0"></path>' +
            '</svg>' +
            '<span class="' + prefix + '-notification-badge" data-notification-badge aria-hidden="true" hidden></span>' +
          '</button>' +
          '<div class="' + prefix + '-notification-dropdown" id="' + menuId + '" role="region" aria-label="Notifications" data-notification-menu hidden>' +
            '<div class="' + prefix + '-notification-header"><strong>Notifications</strong><button class="' + prefix + '-notification-mark-all" type="button" data-notification-mark-all hidden>Mark all read</button></div>' +
            '<div class="' + prefix + '-notification-list" data-notification-list>' +
              '<div class="' + prefix + '-notification-empty">No new notifications</div>' +
            '</div>' +
            '<div class="' + prefix + '-notification-footer"><a class="' + prefix + '-notification-view-all" href="' + linkFor(config.notificationHistoryHref || "notifications.html") + '">View all</a></div>' +
          '</div>' +
        '</div>';
    }

    function positiveUnreadCountFrom(element) {
      if (!element) return 0;
      const raw = element.getAttribute("data-unread-count") || element.getAttribute("data-notification-unread-count");
      const count = Number(raw);
      return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
    }

    function notificationUnreadCount(shell) {
      if (!shell) return 0;
      const directCount = positiveUnreadCountFrom(shell);
      if (shell.hasAttribute("data-unread-count") || shell.hasAttribute("data-notification-unread-count")) return directCount;

      const list = shell.querySelector("[data-notification-list]");
      const listCount = positiveUnreadCountFrom(list);
      if (list && (list.hasAttribute("data-unread-count") || list.hasAttribute("data-notification-unread-count"))) return listCount;
      if (!list) return 0;

      return Array.prototype.slice.call(list.children).filter(function (item) {
        if (!item || item.hidden || item.classList.contains(prefix + "-notification-empty")) return false;
        return item.matches('[data-notification-unread="true"], [data-unread="true"], .is-unread, .unread');
      }).length;
    }

    function syncNotificationBadge(shell) {
      if (!shell) return;
      const trigger = shell.querySelector("[data-notification-trigger]");
      const badge = shell.querySelector("[data-notification-badge]");
      if (!trigger || !badge) return;
      const unreadCount = notificationUnreadCount(shell);
      badge.hidden = unreadCount <= 0;
      const unreadLabel = unreadCount === 1 ? "Notifications, 1 unread" : "Notifications, " + unreadCount + " unread";
      const label = unreadCount > 0 ? unreadLabel : "Notifications";
      trigger.setAttribute("aria-label", label);
      trigger.title = label;
    }

    function notificationApi() {
      const api = window.SakamotoApi;
      if (!api || typeof api.getNotifications !== "function" || typeof api.getNotificationUnreadCount !== "function") return null;
      return api;
    }

    function setNotificationUnreadCount(shell, count) {
      if (!shell) return;
      const normalized = Math.max(0, Number(count || 0));
      shell.setAttribute("data-unread-count", String(normalized));
      syncNotificationBadge(shell);
    }

    function updateInventoryTabBadges(counts) {
      const values = counts && typeof counts === "object" ? counts : {};
      document.querySelectorAll("[data-inventory-notification-badge]").forEach(function (badge) {
        const type = badge.getAttribute("data-inventory-notification-badge");
        const rawCount = Number(values[type] || 0);
        const count = Number.isFinite(rawCount) ? Math.max(0, Math.floor(rawCount)) : 0;
        badge.textContent = String(count);
        badge.hidden = count === 0;
        badge.setAttribute("aria-label", count + " unread notifications");
        const link = badge.closest("a");
        if (link) {
          if (count > 0) link.setAttribute("aria-label", link.textContent.trim() + ", " + count + " unread notifications");
          else link.removeAttribute("aria-label");
        }
      });
    }

    function refreshInventoryTabBadges() {
      if (document.visibilityState === "hidden") return Promise.resolve();
      const api = window.SakamotoApi;
      if (!document.querySelector("[data-inventory-notification-badge]") ||
          !api || typeof api.getInventoryNotificationCounts !== "function") return Promise.resolve();
      if (inventoryBadgeRefreshPromise) return inventoryBadgeRefreshPromise;
      inventoryBadgeRefreshPromise = api.getInventoryNotificationCounts().then(function (result) {
        updateInventoryTabBadges(result && result.counts);
      }).catch(function (error) {
        console.warn("[inventory-notifications] Unable to refresh sidebar counts.", error);
      }).finally(function () {
        inventoryBadgeRefreshPromise = null;
      });
      return inventoryBadgeRefreshPromise;
    }

    function markInventoryTabRead(type) {
      const api = window.SakamotoApi;
      if (!type || !api || typeof api.markInventoryTabNotificationsRead !== "function") return Promise.resolve();
      return api.markInventoryTabNotificationsRead(type).then(function (result) {
        updateInventoryTabBadges(result && result.counts);
      });
    }

    function bindInventoryNotificationTabs() {
      const links = document.querySelectorAll("[data-inventory-notification-tab]");
      if (!links.length) return;

      const activeTab = Array.prototype.reduce.call(config.navItems || [], function (result, item) {
        if (result || !item.children) return result;
        const activeChild = item.children.find(function (child) {
          return child[2] && isActive(child[1]);
        });
        return activeChild ? activeChild[2] : result;
      }, "");
      if (activeTab) {
        markInventoryTabRead(activeTab).catch(function (error) {
          console.warn("[inventory-notifications] Unable to mark viewed tab notifications as read.", error);
          return refreshInventoryTabBadges();
        });
      } else {
        refreshInventoryTabBadges();
      }
      window.setInterval(refreshInventoryTabBadges, 30000);
      window.addEventListener("sakamoto:notifications-updated", refreshInventoryTabBadges);
    }

    function setNotificationListState(shell, state, message) {
      const list = shell && shell.querySelector("[data-notification-list]");
      if (!list) return;
      const markAll = shell.querySelector("[data-notification-mark-all]");
      if (markAll) markAll.hidden = true;
      list.removeAttribute("data-unread-count");
      const className = prefix + "-notification-empty";
      list.innerHTML = '<div class="' + className + '">' + escapeHtml(message || state || "No new notifications") + "</div>";
    }

    function notificationTimeLabel(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    }

    function notificationModuleLabel(notification) {
      const moduleName = String(notification && notification.module || "").trim();
      if (!moduleName) return "System";
      return moduleName.charAt(0).toUpperCase() + moduleName.slice(1);
    }

    function renderNotificationItem(notification) {
      const unread = !notification.isRead && !notification.readAt;
      const severity = String(notification.severity || "info").toLowerCase();
      const created = notificationTimeLabel(notification.createdAt);
      return '' +
        '<button class="' + prefix + '-notification-item ' + (unread ? "is-unread " : "") + 'severity-' + escapeHtml(severity) + '" type="button" data-notification-item data-notification-id="' + escapeHtml(notification.id) + '"' + (unread ? ' data-notification-unread="true"' : "") + '>' +
          '<span class="' + prefix + '-notification-item-dot" aria-hidden="true"></span>' +
          '<span class="' + prefix + '-notification-item-body">' +
            '<span class="' + prefix + '-notification-item-title">' + escapeHtml(notification.title || "Notification") + "</span>" +
            '<span class="' + prefix + '-notification-item-message">' + escapeHtml(notification.message || "") + "</span>" +
            '<span class="' + prefix + '-notification-item-meta">' + escapeHtml(notificationModuleLabel(notification)) + (created ? " &middot; " + escapeHtml(created) : "") + "</span>" +
          "</span>" +
        "</button>";
    }

    function renderNotificationList(shell, result) {
      const list = shell && shell.querySelector("[data-notification-list]");
      const markAll = shell && shell.querySelector("[data-notification-mark-all]");
      if (!list) return;
      const notifications = Array.isArray(result && result.notifications) ? result.notifications : [];
      const unreadCount = Math.max(0, Number(result && result.unreadCount || 0));
      setNotificationUnreadCount(shell, unreadCount);
      list.setAttribute("data-unread-count", String(unreadCount));
      if (markAll) markAll.hidden = unreadCount <= 0;
      if (!notifications.length) {
        setNotificationListState(shell, "empty", "No new notifications");
        return;
      }
      list.innerHTML = notifications.map(renderNotificationItem).join("");
    }

    function refreshNotificationSummary(shell) {
      if (document.visibilityState === "hidden") return Promise.resolve();
      const api = notificationApi();
      if (!shell || !api) return Promise.resolve();
      if (shell._notificationSummaryPromise) return shell._notificationSummaryPromise;
      const now = Date.now();
      if (shell._notificationSummaryLastRequestAt && now - shell._notificationSummaryLastRequestAt < 1000) {
        return Promise.resolve();
      }
      shell._notificationSummaryLastRequestAt = now;
      shell._notificationSummaryPromise = api.getNotificationUnreadCount().then(function (result) {
        setNotificationUnreadCount(shell, result && result.unreadCount);
      }).catch(function () {}).finally(function () {
        shell._notificationSummaryPromise = null;
      });
      return shell._notificationSummaryPromise;
    }

    function loadNotificationMenu(shell) {
      const api = notificationApi();
      if (!shell) return Promise.resolve();
      if (!api) {
        setNotificationListState(shell, "unavailable", "Notifications are unavailable");
        return Promise.resolve();
      }
      setNotificationListState(shell, "loading", "Loading notifications...");
      return api.getNotifications({ limit: 10 }).then(function (result) {
        renderNotificationList(shell, result || {});
      }).catch(function () {
        setNotificationListState(shell, "error", "Unable to load notifications");
      });
    }

    function dispatchNotificationRealtimeEvent(eventName, payload) {
      try {
        window.dispatchEvent(new CustomEvent("sakamoto:notifications-updated", {
          detail: Object.assign({ eventName: eventName }, payload || {})
        }));
      } catch (error) {}
    }

    function applyRealtimeNotificationUpdate(payload, reloadOpenMenus) {
      const unreadCount = payload && payload.unreadCount;
      document.querySelectorAll("." + prefix + "-notification-shell").forEach(function (shell) {
        if (unreadCount !== undefined && unreadCount !== null) setNotificationUnreadCount(shell, unreadCount);
        const menu = shell.querySelector("[data-notification-menu]");
        if (reloadOpenMenus && menu && !menu.hidden) loadNotificationMenu(shell);
      });
    }

    function startNotificationRealtime() {
      if (window.__sakamotoNotificationRealtimeBound) return;
      const api = notificationApi();
      if (!api || typeof api.streamNotifications !== "function") return;
      window.__sakamotoNotificationRealtimeBound = true;

      let connection = null;
      let lockRequestPending = false;
      let releaseStreamLock = null;
      let lockRetryTimer = null;
      const user = currentUser();
      const userId = firstText(user.id, user.userId, user.user_id);
      const lockName = userId
        ? "sakamoto-notification-stream-" + role + "-" + userId
        : "";
      const channel = lockName && typeof window.BroadcastChannel === "function"
        ? new window.BroadcastChannel(lockName)
        : null;

      function publish(message) {
        if (!channel) return;
        try {
          channel.postMessage(message);
        } catch (error) {
          console.warn("[notifications] Unable to broadcast a notification update.", error);
        }
      }

      if (channel) {
        channel.addEventListener("message", function (event) {
          const message = event.data || {};
          if (message.type === "unread-count" && Number.isFinite(Number(message.unreadCount))) {
            const update = { unreadCount: Number(message.unreadCount) };
            applyRealtimeNotificationUpdate(update, false);
            dispatchNotificationRealtimeEvent("unread-count", update);
          } else if (message.type === "notification") {
            applyRealtimeNotificationUpdate({}, true);
            dispatchNotificationRealtimeEvent("notification", {});
          }
        });
      }

      function startStream() {
        connection = api.streamNotifications({
          onReady(data) {
            applyRealtimeNotificationUpdate(data || {}, false);
            publish({
              type: "unread-count",
              unreadCount: Number(data && data.unreadCount || 0)
            });
            dispatchNotificationRealtimeEvent("ready", data || {});
          },
          onNotification(data) {
            applyRealtimeNotificationUpdate(data || {}, true);
            publish({ type: "notification" });
            dispatchNotificationRealtimeEvent("notification", data || {});
          },
          onUnreadCount(data) {
            applyRealtimeNotificationUpdate(data || {}, false);
            publish({
              type: "unread-count",
              unreadCount: Number(data && data.unreadCount || 0)
            });
            dispatchNotificationRealtimeEvent("unread-count", data || {});
          }
        });
      }

      function connect() {
        if (connection || lockRequestPending || document.visibilityState === "hidden") return;
        if (!lockName || !navigator.locks || typeof navigator.locks.request !== "function") {
          startStream();
          return;
        }

        lockRequestPending = true;
        navigator.locks.request(lockName, { ifAvailable: true }, function (lock) {
          lockRequestPending = false;
          if (!lock) {
            if (!lockRetryTimer) {
              lockRetryTimer = window.setTimeout(function () {
                lockRetryTimer = null;
                connect();
              }, 5000);
            }
            return;
          }

          let release;
          const lockReleased = new Promise(function (resolve) { release = resolve; });
          releaseStreamLock = release;
          if (document.visibilityState === "hidden") {
            release();
          } else {
            startStream();
          }
          return lockReleased;
        }).catch(function (error) {
          lockRequestPending = false;
          console.error("[notifications] Unable to acquire the stream lock.", error);
        });
      }

      function disconnect() {
        if (lockRetryTimer) window.clearTimeout(lockRetryTimer);
        lockRetryTimer = null;
        if (connection && typeof connection.close === "function") connection.close();
        connection = null;
        if (releaseStreamLock) releaseStreamLock();
        releaseStreamLock = null;
      }

      connect();
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") {
          disconnect();
        } else {
          connect();
        }
      });
      window.addEventListener("pagehide", disconnect);
      window.addEventListener("pageshow", connect);
      window.addEventListener("beforeunload", function () {
        disconnect();
        if (channel) channel.close();
      }, { once: true });
    }

    function scheduleNotificationSummaryRefresh(shell) {
      if (!shell || shell._notificationSummaryScheduled) return;
      shell._notificationSummaryScheduled = true;
      window.setTimeout(function () { refreshNotificationSummary(shell); }, 150);
      startNotificationRealtime();
      if (!window["__sakamoto_" + prefix + "_notification_poll_bound"]) {
        window["__sakamoto_" + prefix + "_notification_poll_bound"] = true;
        window.setInterval(function () {
          document.querySelectorAll("." + prefix + "-notification-shell").forEach(refreshNotificationSummary);
        }, 60000);
        window.addEventListener("focus", function () {
          document.querySelectorAll("." + prefix + "-notification-shell").forEach(refreshNotificationSummary);
        });
      }
    }

    function refreshUserSummary() {
      if (userProfileHidden()) {
        removeUserSummary();
        return;
      }
      const card = ensureUserCard();
      if (!card) return;
      card.outerHTML = renderUserSummary();
      bindUserPictureControls();
      bindLogoutControls();
      updateUserSummaryBranch();
      mountProfileInPageToolbar();
    }

    function updateUserSummaryBranch() {
      const branchNodes = Array.prototype.slice.call(document.querySelectorAll("." + prefix + "-user-card [data-user-branch]"));
      if (!branchNodes.length) return;
      const user = currentUser();
      const initialLabel = userBranchLabel(user);
      updateStoreAccessNodes(branchNodes, initialLabel);
      if (userHasAllBranchAccess(user)) return;
      const ids = userBranchIds(user);
      if (!ids.length) return;
      getAccessibleStores().then(function (stores) {
        const names = ids.map(function (id) {
          const store = (stores || []).find(function (item) {
            return Number(item.id) === Number(id);
          });
          return store && store.name ? store.name : "";
        }).filter(Boolean);
        if (!names.length) return;
        updateStoreAccessNodes(branchNodes, selectedBranchAccessLabel(names, ids.length));
      }).catch(function () {});
    }

    function updateStoreAccessNodes(branchNodes, label) {
      const markup = branchAccessMarkup(label);
      const title = branchAccessTitle(label);
      branchNodes.forEach(function (branchNode) {
        branchNode.innerHTML = markup;
        branchNode.title = title;
      });
    }

    function showRoleDropdown(menu, trigger) {
      if (!menu || !trigger) return;
      window.clearTimeout(menu._roleDropdownCloseTimer);
      menu._roleDropdownCloseTimer = null;
      menu.classList.remove("is-closing");
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
    }

    function hideRoleDropdown(menu, trigger) {
      if (!menu || !trigger) return;
      window.clearTimeout(menu._roleDropdownCloseTimer);
      trigger.setAttribute("aria-expanded", "false");
      if (menu.hidden) {
        menu.classList.remove("is-closing");
        return;
      }
      menu.classList.add("is-closing");
      menu._roleDropdownCloseTimer = window.setTimeout(function () {
        if (trigger.getAttribute("aria-expanded") === "true") return;
        menu.hidden = true;
        menu.classList.remove("is-closing");
        menu._roleDropdownCloseTimer = null;
      }, 120);
    }

    function bindUserPictureControls() {
      const card = document.querySelector("." + prefix + "-user-card");
      if (!card || card.dataset.userPictureBound === "true") return;
      card.dataset.userPictureBound = "true";
      const fileInput = card.querySelector("[data-user-picture-input]");
      card.querySelectorAll("[data-user-picture-change]").forEach(function (button) {
        button.addEventListener("click", function () {
          if (fileInput) fileInput.click();
        });
      });
      if (fileInput) {
        fileInput.addEventListener("change", function () {
          const file = fileInput.files && fileInput.files[0];
          fileInput.value = "";
          if (!file) return;
          updateProfilePicture(file);
        });
      }
      const removeButton = card.querySelector("[data-user-picture-remove]");
      if (removeButton) {
        removeButton.addEventListener("click", removeProfilePicture);
      }
      const pinButton = card.querySelector("[data-user-pin-change]");
      if (pinButton) {
        pinButton.addEventListener("click", openAuthorizationPinDialog);
      }
      const trigger = card.querySelector("[data-user-profile-trigger]");
      const menu = card.querySelector("[data-user-profile-menu]");
      const viewButton = card.querySelector("[data-user-profile-view]");
      function closeMenu() {
        hideRoleDropdown(menu, trigger);
      }
      function toggleMenu(event) {
        event.preventDefault();
        event.stopPropagation();
        if (!menu || !trigger) return;
        const willOpen = menu.hidden || menu.classList.contains("is-closing");
        if (willOpen) closeNotificationDropdown();
        if (willOpen) showRoleDropdown(menu, trigger);
        else hideRoleDropdown(menu, trigger);
      }
      if (trigger) trigger.addEventListener("click", toggleMenu);
      if (viewButton) {
        viewButton.addEventListener("click", function () {
          openProfileDetailsDialog();
          closeMenu();
        });
      }
      if (!window["__sakamoto_" + prefix + "_profile_menu_bound"]) {
        window["__sakamoto_" + prefix + "_profile_menu_bound"] = true;
        document.addEventListener("click", function (event) {
          closeUserProfileMenus(event.target.closest("." + prefix + "-user-card"));
        });
        document.addEventListener("keydown", function (event) {
          if (event.key !== "Escape") return;
          closeUserProfileMenus();
        });
      }
    }

    function closeUserProfileMenus(exceptCard) {
      document.querySelectorAll("." + prefix + "-user-card").forEach(function (profileCard) {
        if (exceptCard && profileCard === exceptCard) return;
        const profileMenu = profileCard.querySelector("[data-user-profile-menu]");
        const profileTrigger = profileCard.querySelector("[data-user-profile-trigger]");
        hideRoleDropdown(profileMenu, profileTrigger);
      });
    }

    function removeNotificationBell() {
      document.querySelectorAll("." + prefix + "-notification-shell").forEach(function (bell) {
        bell.remove();
      });
    }

    function closeNotificationDropdown(exceptShell) {
      document.querySelectorAll("." + prefix + "-notification-shell").forEach(function (shell) {
        if (exceptShell && shell === exceptShell) return;
        const menu = shell.querySelector("[data-notification-menu]");
        const trigger = shell.querySelector("[data-notification-trigger]");
        hideRoleDropdown(menu, trigger);
      });
    }

    function bindNotificationControls(shell) {
      if (!shell || shell.dataset.notificationBound === "true") return;
      shell.dataset.notificationBound = "true";
      const trigger = shell.querySelector("[data-notification-trigger]");
      const menu = shell.querySelector("[data-notification-menu]");
      if (!trigger || !menu) return;
      syncNotificationBadge(shell);
      scheduleNotificationSummaryRefresh(shell);
      const list = shell.querySelector("[data-notification-list]");
      const markAll = shell.querySelector("[data-notification-mark-all]");
      if (!shell._notificationBadgeObserver && window.MutationObserver) {
        const observer = new MutationObserver(function () {
          syncNotificationBadge(shell);
        });
        observer.observe(shell, { attributes: true, attributeFilter: ["data-unread-count", "data-notification-unread-count"] });
        if (list) {
          observer.observe(list, {
            attributes: true,
            attributeFilter: ["class", "data-unread", "data-notification-unread", "data-unread-count", "data-notification-unread-count", "hidden"],
            childList: true,
            subtree: true
          });
        }
        shell._notificationBadgeObserver = observer;
      }
      if (markAll) {
        markAll.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          const api = notificationApi();
          if (!api || typeof api.markAllNotificationsRead !== "function") return;
          markAll.disabled = true;
          api.markAllNotificationsRead().then(function (result) {
            setNotificationUnreadCount(shell, result && result.unreadCount);
            return loadNotificationMenu(shell);
          }).finally(function () {
            markAll.disabled = false;
          });
        });
      }
      if (list) {
        list.addEventListener("click", function (event) {
          const item = event.target.closest("[data-notification-item]");
          if (!item) return;
          const id = item.getAttribute("data-notification-id");
          if (!id || !item.hasAttribute("data-notification-unread")) return;
          const api = notificationApi();
          if (!api || typeof api.markNotificationRead !== "function") return;
          api.markNotificationRead(id).then(function (result) {
            item.classList.remove("is-unread");
            item.removeAttribute("data-notification-unread");
            setNotificationUnreadCount(shell, result && result.unreadCount);
            if (markAll) markAll.hidden = notificationUnreadCount(shell) <= 0;
          }).catch(function () {});
        });
      }
      trigger.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        const willOpen = menu.hidden || menu.classList.contains("is-closing");
        closeUserProfileMenus();
        closeNotificationDropdown(shell);
        if (willOpen) {
          showRoleDropdown(menu, trigger);
          loadNotificationMenu(shell);
        }
        else hideRoleDropdown(menu, trigger);
      });
      trigger.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        closeUserProfileMenus();
        closeNotificationDropdown(shell);
        showRoleDropdown(menu, trigger);
        loadNotificationMenu(shell);
      });
      if (!window["__sakamoto_" + prefix + "_notification_menu_bound"]) {
        window["__sakamoto_" + prefix + "_notification_menu_bound"] = true;
        document.addEventListener("click", function (event) {
          closeNotificationDropdown(event.target.closest("." + prefix + "-notification-shell"));
        });
        document.addEventListener("keydown", function (event) {
          if (event.key !== "Escape") return;
          closeNotificationDropdown();
        });
      }
    }

    function bindLogoutControls() {
      document.querySelectorAll("[data-" + role + "-logout]").forEach(function (logoutButton) {
        if (logoutButton.dataset.logoutBound === "true") return;
        logoutButton.dataset.logoutBound = "true";
        logoutButton.addEventListener("click", handleLogout);
      });
    }

    function recordNavigationStart(anchor, event) {
      if (!anchor || !anchor.href || !event || event.defaultPrevented ||
          event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      try {
        const destination = new URL(anchor.href, window.location.href);
        if (destination.origin !== window.location.origin) return;
        window.sessionStorage.setItem("sakamotoWorkspaceNavigationStart", JSON.stringify({
          from: window.location.pathname,
          to: destination.pathname,
          startedAt: Date.now()
        }));
      } catch (error) {
        console.debug("[POS navigation timing] Unable to record navigation start.", error);
      }
    }

    function syncProfileHeaderWithBrand() {
      const brand = document.querySelector("." + prefix + "-brand");
      const main = document.querySelector("." + prefix + "-main");
      const header = document.querySelector("." + prefix + "-top-header");
      if (!brand || !main || !header) return;
      const brandRect = brand.getBoundingClientRect();
      const mainRect = main.getBoundingClientRect();
      header.style.setProperty("--role-brand-offset", Math.max(0, brandRect.top - mainRect.top) + "px");
      header.style.setProperty("--role-brand-height", Math.max(0, brandRect.height) + "px");
    }

    function bindProfileHeaderAlignment() {
      syncProfileHeaderWithBrand();
      if (window["__sakamoto_" + prefix + "_profile_align_bound"]) return;
      window["__sakamoto_" + prefix + "_profile_align_bound"] = true;
      window.addEventListener("resize", syncProfileHeaderWithBrand);
      window.addEventListener("orientationchange", syncProfileHeaderWithBrand);
      window.setTimeout(syncProfileHeaderWithBrand, 60);
      window.setTimeout(syncProfileHeaderWithBrand, 240);
    }

    function ensureUserCard() {
      if (userProfileHidden()) {
        removeUserSummary();
        return null;
      }
      let card = document.querySelector("." + prefix + "-user-card");
      if (card) return card;
      const header = document.querySelector("." + prefix + "-top-header");
      if (!header) return null;
      header.insertAdjacentHTML("beforeend", renderUserSummary());
      card = document.querySelector("." + prefix + "-user-card");
      bindUserPictureControls();
      bindLogoutControls();
      updateUserSummaryBranch();
      return card;
    }

    function ensureNotificationBell() {
      if (userProfileHidden()) {
        removeNotificationBell();
        return null;
      }
      let bell = document.querySelector("." + prefix + "-notification-shell");
      if (bell) {
        bindNotificationControls(bell);
        return bell;
      }
      const header = document.querySelector("." + prefix + "-top-header");
      if (!header) return null;
      const wrapper = document.createElement("div");
      wrapper.innerHTML = renderNotificationBell();
      bell = wrapper.firstElementChild;
      if (!bell) return null;
      const card = document.querySelector("." + prefix + "-user-card");
      if (card && card.parentElement === header) header.insertBefore(bell, card);
      else header.appendChild(bell);
      bindNotificationControls(bell);
      return bell;
    }

    function profileToolbarHost(page) {
      if (!page) return null;
      const hostSelectors = [
        ".store-info-top-filters",
        ".branch-top-filters",
        ".loyalty-top-filters",
        ".settings-top-filters",
        ".tax-top-filters",
        ".history-filters",
        ".report-toolbar",
        ".po-filters-bar",
        ".employee-top-filters",
        ".customer-top-filters",
        ".page-toolbar",
        ".page-topbar",
        ".items-toolbar",
        ".barcode-filters-bar",
        ".table-header-actions",
        ".toolbar-actions",
        ".table-header",
        ".panel-header"
      ];
      for (const selector of hostSelectors) {
        const host = page.querySelector(selector);
        if (host) return host;
      }
      return null;
    }

    function layoutProfileToolbarOptions() {
      const layout = document.querySelector("[data-" + role + "-layout]");
      const physicalViewportWidth = Math.round(
        ((window.screen && window.screen.width) || window.innerWidth) * (window.devicePixelRatio || 1)
      );
      const nonTouchDesktop = Number(navigator.maxTouchPoints || 0) === 0;
      return {
        layout: layout,
        physicalViewportWidth: physicalViewportWidth,
        nonTouchDesktop: nonTouchDesktop,
        useDesktopDeviceLayout: layout && layout.dataset.profileToolbarDesktopDevice === "true"
      };
    }

    function isDesktopDeviceToolbarLayout() {
      const options = layoutProfileToolbarOptions();
      return Boolean(
        options.useDesktopDeviceLayout &&
        options.nonTouchDesktop &&
        options.physicalViewportWidth >= 1280 &&
        window.innerWidth >= 900
      );
    }

    function useMobileHeaderProfile() {
      const options = layoutProfileToolbarOptions();
      const layout = options.layout;
      if (isDesktopDeviceToolbarLayout()) return false;
      if (
        role === "owner" &&
        options.nonTouchDesktop &&
        options.physicalViewportWidth >= 1280 &&
        window.innerWidth >= 900
      ) return false;
      if (
        role === "owner" &&
        document.querySelector(".owner-page .po-page") &&
        (window.innerWidth >= 900 || (options.nonTouchDesktop && options.physicalViewportWidth >= 1280))
      ) return false;
      if (options.useDesktopDeviceLayout && window.innerWidth >= 900) return false;
      const configuredBreakpoint = Number(layout && layout.dataset.profileToolbarBreakpoint);
      const breakpoint = Number.isFinite(configuredBreakpoint) && configuredBreakpoint > 0
        ? configuredBreakpoint
        : 1024;
      if (window.matchMedia) return window.matchMedia("(max-width: " + breakpoint + "px)").matches;
      return window.innerWidth <= breakpoint;
    }

    function removeProfileToolbarHostClass() {
      document.querySelectorAll("." + prefix + "-profile-toolbar-host").forEach(function (host) {
        clearProfileToolbarRows(host);
        host.classList.remove(prefix + "-profile-toolbar-host");
      });
    }

    const profileToolbarOriginalStyles = new WeakMap();

    function rememberToolbarStyle(element, property) {
      let values = profileToolbarOriginalStyles.get(element);
      if (!values) {
        values = {};
        profileToolbarOriginalStyles.set(element, values);
      }
      if (Object.prototype.hasOwnProperty.call(values, property)) return;
      values[property] = {
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property)
      };
    }

    function restoreToolbarStyle(element, property) {
      const values = profileToolbarOriginalStyles.get(element);
      const original = values && values[property];
      if (original && original.value) element.style.setProperty(property, original.value, original.priority);
      else element.style.removeProperty(property);
    }

    function setToolbarImportant(element, property, value) {
      if (!element) return;
      rememberToolbarStyle(element, property);
      if (element.style.getPropertyValue(property) === value && element.style.getPropertyPriority(property) === "important") return;
      element.style.setProperty(property, value, "important");
    }

    function clearProfileToolbarRows(host) {
      if (!host) return;
      host.querySelectorAll(":scope > ." + prefix + "-profile-toolbar-break").forEach(function (element) { element.remove(); });
      host.querySelectorAll("[data-profile-toolbar-ordered='" + prefix + "']").forEach(function (element) {
        [
          "align-items",
          "display",
          "flex",
          "flex-wrap",
          "gap",
          "justify-content",
          "max-width",
          "min-width",
          "order",
          "width"
        ].forEach(function (property) {
          restoreToolbarStyle(element, property);
        });
        element.removeAttribute("data-profile-toolbar-ordered");
      });
      ["display", "flex-flow", "align-items", "justify-content", "column-gap", "row-gap", "width", "min-width", "max-width"].forEach(function (property) {
        restoreToolbarStyle(host, property);
      });
    }

    function tabletToolbarGroupSelector() {
      return ":scope > .toolbar-group, :scope > .filter-row, :scope > .filter-group, :scope > .po-filters, :scope > .transfer-filters, :scope > .transfer-secondary-filters, :scope > .notification-history-filters";
    }

    function enforceManagerTabletFilterRow(host) {
      if (prefix !== "manager" || !host) return;
      host.querySelectorAll(tabletToolbarGroupSelector()).forEach(function (group) {
        setToolbarImportant(group, "display", "flex");
        setToolbarImportant(group, "align-items", "center");
        setToolbarImportant(group, "justify-content", "flex-start");
        setToolbarImportant(group, "flex", "1 0 100%");
        setToolbarImportant(group, "flex-wrap", "wrap");
        setToolbarImportant(group, "gap", "12px");
        setToolbarImportant(group, "min-width", "0");
        setToolbarImportant(group, "order", "2");
        setToolbarImportant(group, "width", "100%");
        group.setAttribute("data-profile-toolbar-ordered", prefix);
      });
    }

    function enforceProfileToolbarRows(host, card, bell) {
      if (!host || !card || !bell) return;
      const isTablet = window.matchMedia
        ? window.matchMedia("(min-width: 761px) and (max-width: 1100px)").matches
        : window.innerWidth >= 761 && window.innerWidth <= 1100;
      if (!isTablet || isDesktopDeviceToolbarLayout()) {
        clearProfileToolbarRows(host);
        return;
      }

      setToolbarImportant(host, "display", "flex");
      setToolbarImportant(host, "flex-flow", "row wrap");
      setToolbarImportant(host, "align-items", "flex-start");
      setToolbarImportant(host, "justify-content", "flex-start");
      setToolbarImportant(host, "column-gap", "12px");
      setToolbarImportant(host, "row-gap", "12px");
      setToolbarImportant(host, "width", "100%");
      setToolbarImportant(host, "min-width", "0");
      setToolbarImportant(host, "max-width", "100%");
      setToolbarImportant(bell, "order", "1");
      setToolbarImportant(card, "order", "1");
      bell.setAttribute("data-profile-toolbar-ordered", prefix);
      card.setAttribute("data-profile-toolbar-ordered", prefix);

      host.querySelectorAll(":scope > .tablet-profile-row-break").forEach(function (element) { element.remove(); });
      let rowBreak = host.querySelector(":scope > ." + prefix + "-profile-toolbar-break");
      if (!rowBreak) {
        rowBreak = document.createElement("span");
        rowBreak.className = prefix + "-profile-toolbar-break";
        rowBreak.setAttribute("aria-hidden", "true");
        host.appendChild(rowBreak);
      }
      if (host.lastElementChild !== rowBreak) host.appendChild(rowBreak);
      setToolbarImportant(rowBreak, "display", "block");
      setToolbarImportant(rowBreak, "flex", "0 0 100%");
      setToolbarImportant(rowBreak, "height", "0");
      setToolbarImportant(rowBreak, "margin", "0");
      setToolbarImportant(rowBreak, "order", "1");
      setToolbarImportant(rowBreak, "padding", "0");
      setToolbarImportant(rowBreak, "pointer-events", "none");

      function orderFilterItem(child) {
        if (!child || child === bell || child === card || child === rowBreak) return;
        setToolbarImportant(child, "order", "2");
        child.setAttribute("data-profile-toolbar-ordered", prefix);
        if (window.getComputedStyle(child).display !== "contents") return;
        Array.from(child.children).forEach(orderFilterItem);
      }

      Array.from(host.children).forEach(function (child) {
        if (child === bell || child === card || child === rowBreak) return;
        orderFilterItem(child);
      });
      enforceManagerTabletFilterRow(host);
    }

    function mountProfileInTopHeader() {
      if (userProfileHidden()) {
        removeUserSummary();
        return;
      }
      const header = document.querySelector("." + prefix + "-top-header");
      if (!header) {
        removeFloatingAiChatbot();
        return;
      }
      const card = ensureUserCard();
      const bell = ensureNotificationBell();
      if (!card || !bell) {
        removeFloatingAiChatbot();
        return;
      }
      const spacer = header.querySelector("." + prefix + "-top-spacer");
      const anchor = spacer ? spacer.nextSibling : null;
      if (bell.parentElement !== header || bell.previousElementSibling !== spacer) {
        header.insertBefore(bell, anchor);
      }
      if (card.parentElement !== header || bell.nextElementSibling !== card) {
        header.insertBefore(card, bell.nextSibling);
      }
      removeProfileToolbarHostClass();
      mountFloatingAiChatbot(card, bell);
    }

    function mountProfileInPageToolbar() {
      if (userProfileHidden()) {
        removeUserSummary();
        return;
      }
      if (useMobileHeaderProfile()) {
        mountProfileInTopHeader();
        return;
      }
      const page = document.querySelector("." + prefix + "-page");
      const card = ensureUserCard();
      const bell = ensureNotificationBell();
      const host = profileToolbarHost(page);
      if (!page || !card || !bell || !host) {
        removeFloatingAiChatbot();
        return;
      }
      if (card.parentElement !== host) host.appendChild(card);
      if (bell && (bell.parentElement !== host || bell.nextElementSibling !== card)) {
        host.insertBefore(bell, card);
      }
      host.classList.add(prefix + "-profile-toolbar-host");
      enforceProfileToolbarRows(host, card, bell);
      mountFloatingAiChatbot(card, bell);
    }

    function mountFloatingAiChatbot(card, bell) {
      if (!/^(owner|manager)$/i.test(String(role || "")) || userProfileHidden() || !card || !bell) {
        removeFloatingAiChatbot();
        return;
      }
      if (!card.isConnected || !bell.isConnected) {
        removeFloatingAiChatbot();
        return;
      }

      const initialize = function () {
        if (!window.SakamotoFloatingAiChatbot) return;
        window.SakamotoFloatingAiChatbot.init({
          role: role,
          prefix: prefix
        });
      };

      if (!document.getElementById("sakamoto-floating-ai-chatbot-styles")) {
        const stylesheet = document.createElement("link");
        stylesheet.id = "sakamoto-floating-ai-chatbot-styles";
        stylesheet.rel = "stylesheet";
        stylesheet.href = apiBase + "/assets/css/floating-ai-chatbot.css?v=floating-ai-chatbot-22";
        document.head.appendChild(stylesheet);
      }

      if (window.SakamotoFloatingAiChatbot) {
        initialize();
        return;
      }

      const existingScript = document.getElementById("sakamoto-floating-ai-chatbot-script");
      if (existingScript) {
        existingScript.addEventListener("load", initialize, { once: true });
        return;
      }

      const script = document.createElement("script");
      script.id = "sakamoto-floating-ai-chatbot-script";
      script.src = apiBase + "/assets/js/floating-ai-chatbot.js?v=floating-ai-chatbot-30&owner-ai-stream-20261129-1&owner-chat-context-20261129-5&manager-rag-chat-20261129-1";
      script.onload = initialize;
      document.head.appendChild(script);
    }

    function removeFloatingAiChatbot() {
      if (window.SakamotoFloatingAiChatbot && typeof window.SakamotoFloatingAiChatbot.destroy === "function") {
        window.SakamotoFloatingAiChatbot.destroy();
        return;
      }
      document.querySelectorAll(".sakamoto-floating-ai-chatbot").forEach(function (widget) {
        widget.remove();
      });
    }

    function bindProfileToolbarPlacement() {
      mountProfileInPageToolbar();
      window.setTimeout(mountProfileInPageToolbar, 0);
      window.setTimeout(mountProfileInPageToolbar, 80);
      window.setTimeout(mountProfileInPageToolbar, 240);
      window.setTimeout(mountProfileInPageToolbar, 800);
      const page = document.querySelector("." + prefix + "-page");
      if (!page || page.dataset.profilePlacementBound === "true") return;
      page.dataset.profilePlacementBound = "true";
      const observer = new MutationObserver(function () {
        window.clearTimeout(window["__sakamoto_" + prefix + "_profile_place_timer"]);
        window["__sakamoto_" + prefix + "_profile_place_timer"] = window.setTimeout(mountProfileInPageToolbar, 20);
      });
      observer.observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
      if (window["__sakamoto_" + prefix + "_profile_media_bound"]) return;
      window["__sakamoto_" + prefix + "_profile_media_bound"] = true;
      const remountProfileControls = function () {
        window.clearTimeout(window["__sakamoto_" + prefix + "_profile_resize_timer"]);
        window["__sakamoto_" + prefix + "_profile_resize_timer"] = window.setTimeout(mountProfileInPageToolbar, 40);
      };
      if (window.matchMedia) {
        const mobileProfileQuery = window.matchMedia("(max-width: 1024px)");
        if (mobileProfileQuery.addEventListener) {
          mobileProfileQuery.addEventListener("change", remountProfileControls);
        } else if (mobileProfileQuery.addListener) {
          mobileProfileQuery.addListener(remountProfileControls);
        }
      }
      window.addEventListener("resize", remountProfileControls);
      window.addEventListener("orientationchange", remountProfileControls);
    }

    async function openProfileDetailsDialog() {
      let user = currentUser();
      if (!firstText(user.fullName, user.full_name, user.username, user.email)) {
        await hydrateCurrentUserFromSession();
        user = currentUser();
      }
      const name = userDisplayName(user);
      const roleLabel = userRoleLabel(user);
      const branchLabel = userBranchLabel(user);
      const email = firstText(user.email);
      const currentUsername = firstText(user.username, user.email);
      let savedEmail = normalizeProfileEmail(email);
      const existing = document.querySelector("[data-profile-details-modal]");
      if (existing) existing.remove();
      const modal = document.createElement("section");
      modal.className = "profile-pin-modal";
      modal.setAttribute("data-profile-details-modal", "");
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.innerHTML =
        '<div class="profile-pin-backdrop" data-profile-details-close></div>' +
        '<div class="profile-pin-card profile-details-card">' +
          '<div class="profile-modal-header">' +
            '<div><h2>Profile</h2><div class="profile-account-meta"><span>' + escapeHtml(roleLabel) + '</span><span>' + escapeHtml(branchLabel) + '</span></div></div>' +
            '<button class="profile-modal-close" type="button" data-profile-details-close aria-label="Close profile">Close</button>' +
          '</div>' +
          '<form class="profile-section" data-profile-form>' +
            '<h3>Profile Information</h3>' +
            '<label><span>Name</span><input name="fullName" autocomplete="name" required value="' + escapeHtml(name) + '"></label>' +
            '<label><span>Email</span><input name="email" type="email" autocomplete="email" required value="' + escapeHtml(email) + '"></label>' +
            '<p class="profile-pin-error" data-profile-message hidden></p>' +
            '<div class="profile-pin-actions"><button type="submit" data-profile-submit>Save Profile</button></div>' +
          '</form>' +
          '<form class="profile-section profile-password-section" data-password-form>' +
            '<h3>Security</h3>' +
            '<label><span>Current Password</span><input name="currentPassword" type="password" autocomplete="current-password"></label>' +
            '<label><span>New Password</span><input name="newPassword" type="password" autocomplete="new-password" minlength="8"></label>' +
            '<label><span>Confirm Password</span><input name="confirmPassword" type="password" autocomplete="new-password" minlength="8"></label>' +
            '<p class="profile-pin-error" data-password-message hidden></p>' +
            '<div class="profile-pin-actions"><button type="submit" data-password-submit>Change Password</button></div>' +
          '</form>' +
        '</div>';
      injectProfilePinStyles();
      document.body.appendChild(modal);
      const profileForm = modal.querySelector("[data-profile-form]");
      const passwordForm = modal.querySelector("[data-password-form]");
      const messageNode = modal.querySelector("[data-profile-message]");
      const passwordMessageNode = modal.querySelector("[data-password-message]");
      modal.querySelectorAll("[data-profile-details-close]").forEach(function (button) {
        button.addEventListener("click", function () {
          modal.remove();
        });
      });
      profileForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const fullName = profileForm.elements.fullName.value.trim();
        const nextEmail = profileForm.elements.email.value.trim();
        const normalizedNextEmail = normalizeProfileEmail(nextEmail);
        const emailChanged = normalizedNextEmail !== savedEmail;
        let currentPassword = "";
        if (!fullName || !nextEmail) {
          setProfileMessage(messageNode, "Name and email are required.", true);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
          setProfileMessage(messageNode, "Enter a valid email address.", true);
          profileForm.elements.email.focus();
          return;
        }
        if (emailChanged) {
          currentPassword = await promptForEmailChangePassword();
          if (!currentPassword) return;
        }
        const submitButton = profileForm.querySelector("[data-profile-submit]");
        if (submitButton) {
          submitButton.disabled = true;
          submitButton.textContent = "Saving Profile...";
        }
        try {
          const payload = {
            fullName,
            full_name: fullName,
            username: currentUsername,
            email: nextEmail
          };
          if (emailChanged) {
            payload.currentPassword = currentPassword;
            payload.current_password = currentPassword;
          }
          const result = await requestJson("/api/shared/profile", {
            method: "PUT",
            body: JSON.stringify(payload)
          });
          updateStoredUser(result.user || {
            fullName,
            full_name: fullName,
            email: nextEmail
          });
          refreshUserSummary();
          savedEmail = normalizeProfileEmail((result.user && result.user.email) || nextEmail);
          profileForm.elements.email.value = (result.user && result.user.email) || nextEmail;
          profileForm.elements.fullName.value = (result.user && (result.user.fullName || result.user.full_name)) || fullName;
          setProfileMessage(messageNode, result.message || "Profile saved.", false);
        } catch (error) {
          setProfileMessage(messageNode, error.message || "Unable to update profile.", true);
        } finally {
          if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = "Save Profile";
          }
        }
      });
      passwordForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const currentPassword = passwordForm.elements.currentPassword.value;
        const newPassword = passwordForm.elements.newPassword.value;
        const confirmPassword = passwordForm.elements.confirmPassword.value;
        if (!currentPassword || !newPassword || !confirmPassword) {
          setProfileMessage(passwordMessageNode, "All password fields are required.", true);
          return;
        }
        if (newPassword.length < 8) {
          setProfileMessage(passwordMessageNode, "New password must be at least 8 characters.", true);
          passwordForm.elements.newPassword.focus();
          return;
        }
        if (newPassword !== confirmPassword) {
          setProfileMessage(passwordMessageNode, "New password and confirmation do not match.", true);
          passwordForm.elements.confirmPassword.focus();
          return;
        }
        if (newPassword === currentPassword) {
          setProfileMessage(passwordMessageNode, "New password must be different from the current password.", true);
          passwordForm.elements.newPassword.focus();
          return;
        }
        const submitButton = passwordForm.querySelector("[data-password-submit]");
        if (submitButton) {
          submitButton.disabled = true;
          submitButton.textContent = "Changing Password...";
        }
        try {
          const result = await requestJson("/api/shared/profile/password", {
            method: "PUT",
            body: JSON.stringify({
              currentPassword,
              current_password: currentPassword,
              newPassword,
              new_password: newPassword,
              confirmPassword,
              confirm_password: confirmPassword
            })
          });
          passwordForm.reset();
          setProfileMessage(passwordMessageNode, result.message || "Password changed.", false);
        } catch (error) {
          setProfileMessage(passwordMessageNode, error.message || "Unable to change password.", true);
        } finally {
          if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = "Change Password";
          }
        }
      });
      window.setTimeout(function () {
        profileForm.elements.fullName.focus();
      }, 0);
    }

    function setProfileMessage(node, message, isError) {
      if (!node) return;
      node.hidden = false;
      node.textContent = message || "";
      node.classList.toggle("success", !isError);
    }

    function normalizeProfileEmail(value) {
      return String(value || "").trim().toLowerCase();
    }

    function promptForEmailChangePassword() {
      injectProfilePinStyles();
      const existing = document.querySelector("[data-profile-email-password-modal]");
      if (existing) existing.remove();
      return new Promise(function (resolve) {
        const modal = document.createElement("section");
        modal.className = "profile-pin-modal profile-email-password-modal";
        modal.setAttribute("data-profile-email-password-modal", "");
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.innerHTML =
          '<div class="profile-pin-backdrop" data-profile-email-password-cancel></div>' +
          '<form class="profile-pin-card profile-email-password-card" data-profile-email-password-form>' +
            '<h2>Confirm Email Change</h2>' +
            '<p>Enter your current password to save the new login email.</p>' +
            '<label><span>Current Password</span><input name="emailCurrentPassword" type="password" autocomplete="current-password"></label>' +
            '<p class="profile-pin-error" data-profile-email-password-message hidden></p>' +
            '<div class="profile-pin-actions"><button type="button" data-profile-email-password-cancel>Cancel</button><button type="submit">Verify & Save</button></div>' +
          '</form>';
        document.body.appendChild(modal);
        const form = modal.querySelector("[data-profile-email-password-form]");
        const messageNode = modal.querySelector("[data-profile-email-password-message]");
        const passwordInput = form.elements.emailCurrentPassword;
        let settled = false;

        function finish(value) {
          if (settled) return;
          settled = true;
          document.removeEventListener("keydown", onKeydown);
          modal.remove();
          resolve(value || "");
        }

        function onKeydown(event) {
          if (event.key === "Escape") finish("");
        }

        modal.querySelectorAll("[data-profile-email-password-cancel]").forEach(function (button) {
          button.addEventListener("click", function () {
            finish("");
          });
        });
        form.addEventListener("submit", function (event) {
          event.preventDefault();
          const password = passwordInput.value;
          if (!password) {
            setProfileMessage(messageNode, "Current password is required to change email address.", true);
            passwordInput.focus();
            return;
          }
          finish(password);
        });
        document.addEventListener("keydown", onKeydown);
        window.setTimeout(function () {
          passwordInput.focus();
        }, 0);
      });
    }

    async function openAuthorizationPinDialog(options) {
      const pinOptions = options || {};
      injectProfilePinStyles();
      const existing = document.querySelector("[data-profile-pin-modal]");
      if (existing) existing.remove();
      const modal = document.createElement("section");
      modal.className = "profile-pin-modal";
      modal.setAttribute("data-profile-pin-modal", "");
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.innerHTML =
        '<div class="profile-pin-backdrop" data-profile-pin-cancel></div>' +
        '<form class="profile-pin-card" data-profile-pin-form>' +
          '<h2>Change Authorization PIN</h2>' +
          '<label><span>Current PIN</span><input name="currentPin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required></label>' +
          '<button class="profile-forgot-pin" type="button" data-profile-forgot-pin>Forgot PIN?</button>' +
          '<label><span>New PIN</span><input name="newPin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required></label>' +
          '<label><span>Confirm PIN</span><input name="confirmPin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required></label>' +
          '<p class="profile-pin-error" data-profile-pin-error hidden></p>' +
          '<div class="profile-pin-actions"><button type="button" data-profile-pin-cancel>Cancel</button><button type="submit">Save PIN</button></div>' +
        '</form>';
      document.body.appendChild(modal);
      const form = modal.querySelector("[data-profile-pin-form]");
      const errorNode = modal.querySelector("[data-profile-pin-error]");
      const forgotPinButton = modal.querySelector("[data-profile-forgot-pin]");
      function clearPinDialogState() {
        form.reset();
        modal.classList.remove("profile-pin-change-required");
        errorNode.textContent = "";
        errorNode.classList.remove("success");
        errorNode.hidden = true;
        forgotPinButton.disabled = false;
        forgotPinButton.textContent = "Forgot PIN?";
        const submitButton = form.querySelector('button[type="submit"]');
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = "Save PIN";
        }
      }
      function closePinDialog() {
        document.removeEventListener("keydown", onPinKeydown);
        clearPinDialogState();
        modal.remove();
      }
      function onPinKeydown(event) {
        if (event.key === "Escape" && !document.querySelector("[data-profile-pin-confirm-modal]")) closePinDialog();
      }
      if (pinOptions.required) {
        modal.classList.add("profile-pin-change-required");
        errorNode.textContent = "Use the temporary PIN from your email, or your current PIN if you remember it, then create a new permanent PIN.";
        errorNode.classList.add("success");
        errorNode.hidden = false;
      }
      modal.querySelectorAll("input").forEach(function (input) {
        input.addEventListener("input", function () {
          input.value = input.value.replace(/\D/g, "").slice(0, 6);
          errorNode.hidden = true;
        });
      });
      modal.querySelectorAll("[data-profile-pin-cancel]").forEach(function (button) {
        button.addEventListener("click", function () {
          closePinDialog();
        });
      });
      document.addEventListener("keydown", onPinKeydown);
      forgotPinButton.addEventListener("click", async function () {
        if (!navigator.onLine) {
          await openProfilePinConfirmDialog({
            title: "PIN Change Unavailable",
            message: "You cannot reset your Authorization PIN while the POS is offline. Your current synchronized PIN remains available for offline authorization. Reconnect to update or reset it.",
            confirmText: "Got it",
            alertOnly: true
          });
          return;
        }
        const confirmed = await openProfilePinConfirmDialog({
          title: "Reset Authorization PIN?",
          message: "A temporary PIN will be sent to your registered email address. It expires in 15 minutes and can be used in the Current PIN field if you do not remember your current PIN.",
          confirmText: "Send PIN"
        });
        if (!confirmed) return;
        forgotPinButton.disabled = true;
        forgotPinButton.textContent = "Sending...";
        errorNode.hidden = true;
        errorNode.classList.remove("success");
        try {
          const result = await requestJson("/api/shared/profile/authorization-pin/forgot", {
            method: "POST",
            body: JSON.stringify({})
          });
          errorNode.textContent = (result.message || "A temporary PIN has been sent to your registered email address.") + " You can use it as the Current PIN, or use your current PIN if you remember it.";
          errorNode.classList.add("success");
          errorNode.hidden = false;
          modal.classList.add("profile-pin-change-required");
          form.elements.currentPin.value = "";
          form.elements.currentPin.focus();
        } catch (error) {
          errorNode.textContent = !navigator.onLine
            ? "PIN Change Unavailable. Your current synchronized PIN remains available for offline authorization. Reconnect to reset it."
            : error.message || "Unable to reset Authorization PIN.";
          errorNode.classList.remove("success");
          errorNode.hidden = false;
        } finally {
          forgotPinButton.disabled = false;
          forgotPinButton.textContent = "Forgot PIN?";
        }
      });
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!navigator.onLine) {
          errorNode.textContent = "PIN Change Unavailable. Your current synchronized PIN remains available for offline authorization. Reconnect to update it.";
          errorNode.hidden = false;
          return;
        }
        const currentPin = form.elements.currentPin.value.trim();
        const newPin = form.elements.newPin.value.trim();
        const confirmPin = form.elements.confirmPin.value.trim();
        if (!/^\d{4,6}$/.test(newPin)) {
          errorNode.textContent = "New PIN must be 4 to 6 digits.";
          errorNode.hidden = false;
          form.elements.newPin.focus();
          return;
        }
        if (newPin !== confirmPin) {
          errorNode.textContent = "New PIN and confirmation do not match.";
          errorNode.hidden = false;
          form.elements.confirmPin.focus();
          return;
        }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        submit.textContent = "Saving...";
        try {
          const result = await requestJson("/api/shared/profile/authorization-pin", {
            method: "PUT",
            body: JSON.stringify({ currentPin: currentPin, newPin: newPin, confirmPin: confirmPin })
          });
          updateStoredUser(result.user || {
            authorizationPinMustChange: false,
            authorization_pin_must_change: false,
            temporaryAuthorizationPinExpiresAt: null,
            temporary_authorization_pin_expires_at: null
          });
          refreshUserSummary();
          closePinDialog();
          await openProfilePinConfirmDialog({
            title: "Authorization PIN Updated",
            message: result.message || "Authorization PIN updated.",
            confirmText: "OK",
            alertOnly: true
          });
        } catch (error) {
          errorNode.textContent = !navigator.onLine
            ? "PIN Change Unavailable. Your current synchronized PIN remains available for offline authorization. Reconnect to update it."
            : error.message || "Unable to update Authorization PIN.";
          errorNode.hidden = false;
          submit.disabled = false;
          submit.textContent = "Save PIN";
        }
      });
      window.setTimeout(function () {
        form.elements.currentPin.focus();
      }, 0);
    }

    function openProfilePinConfirmDialog(options) {
      const dialogOptions = options || {};
      injectProfilePinStyles();
      const existing = document.querySelector("[data-profile-pin-confirm-modal]");
      if (existing) existing.remove();
      return new Promise(function (resolve) {
        let settled = false;
        const modal = document.createElement("section");
        modal.className = "profile-pin-confirm-modal";
        modal.setAttribute("data-profile-pin-confirm-modal", "");
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.innerHTML =
          '<div class="profile-pin-confirm-backdrop" data-profile-pin-confirm-cancel></div>' +
          '<div class="profile-pin-confirm-card">' +
            '<h2>' + escapeHtml(dialogOptions.title || "Confirm Action") + '</h2>' +
            '<p>' + escapeHtml(dialogOptions.message || "Are you sure you want to continue?") + '</p>' +
            '<div class="profile-pin-confirm-actions">' +
              (dialogOptions.alertOnly ? "" : '<button type="button" data-profile-pin-confirm-cancel>Cancel</button>') +
              '<button type="button" data-profile-pin-confirm-ok>' + escapeHtml(dialogOptions.confirmText || "OK") + '</button>' +
            '</div>' +
          '</div>';
        document.body.appendChild(modal);
        const confirmButton = modal.querySelector("[data-profile-pin-confirm-ok]");
        function finish(value) {
          if (settled) return;
          settled = true;
          document.removeEventListener("keydown", onKeydown);
          modal.remove();
          resolve(value);
        }
        function onKeydown(event) {
          if (event.key === "Escape") finish(Boolean(dialogOptions.alertOnly));
        }
        modal.querySelectorAll("[data-profile-pin-confirm-cancel]").forEach(function (button) {
          button.addEventListener("click", function () {
            finish(false);
          });
        });
        confirmButton.addEventListener("click", function () {
          finish(true);
        });
        document.addEventListener("keydown", onKeydown);
        window.setTimeout(function () {
          confirmButton.focus();
        }, 0);
      });
    }

    function injectProfilePinStyles() {
      if (document.getElementById("profile-pin-modal-styles")) return;
      const style = document.createElement("style");
      style.id = "profile-pin-modal-styles";
      style.textContent = [
        ".profile-pin-modal{position:fixed;inset:0;z-index:20000;display:grid;place-items:center;padding:18px;box-sizing:border-box;overflow:auto;overscroll-behavior:contain}",
        ".profile-pin-backdrop{position:absolute;inset:0;background:rgba(17,24,39,.38)}",
        ".profile-pin-card{position:relative;width:min(420px,100%);max-width:calc(100vw - 36px);max-height:calc(100dvh - 36px);display:grid;gap:12px;border:1px solid var(--border,#d6dbe1);border-radius:6px;background:var(--panel,#fff);box-shadow:var(--shadow-sm,none);padding:18px;color:var(--text,#1f2933);box-sizing:border-box;overflow:auto;overscroll-behavior:contain}",
        ".profile-details-card{width:min(540px,100%);gap:16px}",
        ".profile-email-password-card{width:min(380px,100%)}",
        ".profile-modal-header{position:sticky;top:0;z-index:2;display:flex;align-items:flex-start;justify-content:space-between;gap:14px;background:var(--panel,#fff)}",
        ".profile-modal-close{height:34px;border:1px solid var(--border,#d6dbe1);border-radius:6px;background:var(--panel,#fff);color:var(--text,#1f2933);font:inherit;font-size:.82rem;font-weight:750;padding:0 11px}",
        ".profile-modal-close:hover{background:var(--surface-muted,#FFF1F3)}",
        ".profile-account-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:5px;color:var(--muted,#697386);font-size:.8rem;font-weight:700}",
        ".profile-account-meta span+span{border-left:1px solid var(--border,#d6dbe1);padding-left:8px}",
        ".profile-section{display:grid;gap:10px;border-top:1px solid var(--border,#d6dbe1);padding-top:14px}",
        ".profile-section h3{margin:0;color:var(--primary-dark,#111827);font-size:.92rem;font-weight:800}",
        ".profile-pin-card h2{margin:0;color:var(--primary-dark,#111827);font-size:1.05rem;font-weight:750}",
        ".profile-pin-card p{margin:0;color:var(--text,#1f2933);font-size:.9rem;font-weight:550}",
        ".profile-pin-card label{display:grid;gap:6px;color:var(--muted,#697386);font-size:.82rem;font-weight:750}",
        ".profile-pin-card input{height:40px;border:1px solid var(--border,#d6dbe1);border-radius:6px;background:var(--panel,#fff);color:var(--text,#1f2933);padding:0 10px;font:inherit;font-weight:650}",
        ".profile-pin-card input:focus{border-color:var(--primary,#1f2933);outline:0;box-shadow:0 0 0 3px rgba(32,36,42,.1)}",
        ".profile-forgot-pin{justify-self:end;margin-top:-7px;border:0!important;background:transparent!important;color:var(--primary,#1f2933)!important;height:auto!important;padding:2px 0!important;font-size:.78rem!important;text-align:right;text-decoration:underline;cursor:pointer}",
        ".profile-password-section{display:grid;gap:10px;border-top:1px solid var(--border,#d6dbe1);padding-top:12px}",
        ".profile-pin-error{margin:0;color:var(--danger,#9b1c1c);font-weight:750}",
        ".profile-pin-error.success{color:var(--success,#16794c)}",
        ".profile-pin-error[hidden]{display:none!important}",
        ".profile-pin-actions{position:sticky;bottom:0;z-index:2;display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;background:var(--panel,#fff)}",
        ".profile-pin-actions button{height:38px;border:1px solid var(--border,#d6dbe1);border-radius:6px;background:var(--panel,#fff);color:var(--text,#1f2933);font:inherit;font-weight:750;padding:0 13px}",
        ".profile-pin-actions button:hover{background:var(--surface-muted,#FFF1F3)}",
        ".profile-pin-actions button[type=submit]{background:var(--primary,#1f2933);border-color:var(--primary,#1f2933);color:#fff}",
        ".profile-pin-actions button[type=submit]:hover{background:var(--primary-dark,#111827);border-color:var(--primary-dark,#111827)}",
        ".profile-pin-actions button:disabled{opacity:.72;cursor:not-allowed}",
        ".profile-pin-confirm-modal{position:fixed;inset:0;z-index:20020;display:grid;place-items:center;padding:18px;box-sizing:border-box}",
        ".profile-pin-confirm-backdrop{position:absolute;inset:0;background:rgba(17,24,39,.28)}",
        ".profile-pin-confirm-card{position:relative;width:min(450px,100%);display:grid;gap:12px;border:1px solid var(--border,#d6dbe1);border-radius:8px;background:var(--panel,#fff);box-shadow:0 18px 50px rgba(15,23,42,.22);padding:20px;color:var(--text,#1f2933);box-sizing:border-box}",
        ".profile-pin-confirm-card h2{margin:0;color:var(--primary-dark,#111827);font-size:1rem;font-weight:800}",
        ".profile-pin-confirm-card p{margin:0;color:var(--text,#1f2933);font-size:.9rem;font-weight:550;line-height:1.5}",
        ".profile-pin-confirm-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}",
        ".profile-pin-confirm-actions button{height:38px;border:1px solid var(--border,#d6dbe1);border-radius:6px;background:var(--panel,#fff);color:var(--text,#1f2933);font:inherit;font-weight:750;padding:0 14px}",
        ".profile-pin-confirm-actions button:hover{background:var(--surface-muted,#FFF1F3)}",
        ".profile-pin-confirm-actions [data-profile-pin-confirm-ok]{background:var(--primary,#1f2933);border-color:var(--primary,#1f2933);color:#fff}",
        ".profile-pin-confirm-actions [data-profile-pin-confirm-ok]:hover{background:var(--primary-dark,#111827);border-color:var(--primary-dark,#111827)}",
        "@media (min-width:761px) and (max-width:1366px){.profile-pin-modal{padding:16px}.profile-pin-card{max-width:calc(100vw - 32px);max-height:calc(100dvh - 32px)}.profile-pin-card input,.profile-pin-card select,.profile-pin-card textarea{box-sizing:border-box;max-width:100%;min-width:0;width:100%}.profile-pin-actions button{flex:0 1 auto}}"
      ].join("");
      document.head.appendChild(style);
    }

    async function updateProfilePicture(file) {
      try {
        const imageUrl = await readProfilePicture(file);
        try {
          const result = await requestJson("/api/shared/profile/picture", {
            method: "PUT",
            body: JSON.stringify({ profileImageUrl: imageUrl })
          });
          updateStoredUser(result.user || { profileImageUrl: imageUrl, profile_image_url: imageUrl });
        } catch (error) {
          if (!canUseLocalProfilePictureFallback(error)) throw error;
          updateStoredUser({ profileImageUrl: imageUrl, profile_image_url: imageUrl });
        }
        refreshUserSummary();
      } catch (error) {
        window.alert(error.message || "Unable to update profile picture.");
      }
    }

    async function removeProfilePicture() {
      try {
        try {
          const result = await requestJson("/api/shared/profile/picture", { method: "DELETE" });
          updateStoredUser(result.user || { profileImageUrl: null, profile_image_url: null });
        } catch (error) {
          if (!canUseLocalProfilePictureFallback(error)) throw error;
          updateStoredUser({ profileImageUrl: null, profile_image_url: null });
        }
        refreshUserSummary();
      } catch (error) {
        window.alert(error.message || "Unable to remove profile picture.");
      }
    }

    function canUseLocalProfilePictureFallback(error) {
      if (!error) return false;
      if (error.status === 400) return /request failed/i.test(error.message || "");
      if (error.status === 401 || error.status === 403 || error.status === 413) return false;
      if (!error.status) return /request failed|failed to fetch|network/i.test(error.message || "");
      return error.status === 404 || error.status === 405 || error.status >= 500;
    }

    function readProfilePicture(file) {
      if (!/^image\/(png|jpe?g|webp)$/i.test(file.type || "")) {
        return Promise.reject(new Error("Upload a PNG, JPG, or WebP profile picture."));
      }
      return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function () {
          const image = new Image();
          image.onload = function () {
            const canvas = document.createElement("canvas");
            const size = 160;
            canvas.width = size;
            canvas.height = size;
            const context = canvas.getContext("2d");
            if (!context) return reject(new Error("Unable to process profile picture."));
            const scale = Math.max(size / image.width, size / image.height);
            const width = image.width * scale;
            const height = image.height * scale;
            context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
            resolve(canvas.toDataURL("image/jpeg", 0.82));
          };
          image.onerror = function () {
            reject(new Error("Unable to read profile picture."));
          };
          image.src = String(reader.result || "");
        };
        reader.onerror = function () {
          reject(new Error("Unable to read profile picture."));
        };
        reader.readAsDataURL(file);
      });
    }

    function updateStoredUser(updates) {
      const existing = currentUser();
      const nextUser = Object.assign({}, existing, updates || {});
      ["localStorage", "sessionStorage"].forEach(function (storageName) {
        try {
          const storage = window[storageName];
          if (!storage || !storage.getItem("sakamotoUser")) return;
          storage.setItem("sakamotoUser", JSON.stringify(nextUser));
        } catch (error) {}
      });
    }

    function canShowAllStoresOption(stores) {
      return uniqueStoresById(stores || []).length >= 2;
    }

    window.SakamotoStoreAccess = Object.assign({}, window.SakamotoStoreAccess || {}, {
      canShowAllStoresOption,
      currentUser,
      getAccessibleStores,
      refreshAccessibleStores: refreshAccessibleStores,
      applySingleBranchFilterVisibility: removeSingleBranchAllStoresControls,
      removeSingleBranchAllStoresControls,
      isSingleBranchHidden
    });

    let accessibleStoresCache = null;
    let accessibleStoresCacheAt = 0;
    let accessibleStoresPromise = null;
    let accessibleStoresError = null;
    let accessibleStoresRetryAt = 0;
    let accessibleStoresRequestId = 0;
    const accessibleStoresCacheTtl = 30000;

    function getAccessibleStores(forceRefresh) {
      const now = Date.now();
      if (forceRefresh) {
        accessibleStoresCache = null;
        accessibleStoresCacheAt = 0;
        accessibleStoresError = null;
        accessibleStoresRetryAt = 0;
      }
      if (accessibleStoresPromise) return accessibleStoresPromise;
      if (accessibleStoresCache && now - accessibleStoresCacheAt < accessibleStoresCacheTtl) {
        return Promise.resolve(accessibleStoresCache);
      }
      if (accessibleStoresError && now < accessibleStoresRetryAt) {
        return Promise.reject(accessibleStoresError);
      }

      const requestId = ++accessibleStoresRequestId;
      accessibleStoresPromise = requestJson("/api/shared/stores", { cache: "no-store" }).then(function (data) {
        const stores = uniqueStoresById(data.stores || []);
        if (requestId === accessibleStoresRequestId) {
          accessibleStoresCache = stores;
          accessibleStoresCacheAt = Date.now();
          accessibleStoresError = null;
          accessibleStoresRetryAt = 0;
        }
        return stores;
      }).catch(function (error) {
        if (requestId === accessibleStoresRequestId) {
          accessibleStoresCache = null;
          accessibleStoresCacheAt = 0;
          accessibleStoresError = error;
          accessibleStoresRetryAt = Date.now() + 5000;
        }
        throw error;
      }).finally(function () {
        if (requestId === accessibleStoresRequestId) accessibleStoresPromise = null;
      });
      return accessibleStoresPromise;
    }

    function refreshAccessibleStores() {
      if (accessibleStoresPromise) {
        return accessibleStoresPromise.then(refreshAccessibleStores, refreshAccessibleStores);
      }
      accessibleStoresCache = null;
      accessibleStoresCacheAt = 0;
      accessibleStoresError = null;
      accessibleStoresRetryAt = 0;
      return getAccessibleStores(true);
    }

    function normalizeBranchLabel(value) {
      return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    }

    function isAllStoresText(value) {
      const text = normalizeBranchLabel(value);
      return text === "all branches" || text === "all branch";
    }

    function isBranchSelect(select) {
      if (!select) return false;
      if (select.hasAttribute("data-preserve-branch-options")) return false;
      if (
        select.hasAttribute("data-store-filter") ||
        select.hasAttribute("data-real-store-filter") ||
        select.hasAttribute("data-branch-filter")
      ) return true;
      const label = [
        select.id,
        select.name,
        select.getAttribute("aria-label")
      ].join(" ");
      return /\bstore\b|\bstores\b|\bbranch\b|\bbranches\b/i.test(label);
    }

    function ensureSingleBranchOption(select, onlyBranch) {
      const desiredValue = String(onlyBranch.id);
      const previousValue = select.value;
      Array.from(select.options).forEach(function (option) {
        if (!isAllStoresText(option.textContent) && !isAllStoresText(option.value)) return;
        option.remove();
      });
      if (!Array.from(select.options).some(function (option) { return option.value === desiredValue; })) {
        const option = document.createElement("option");
        option.value = desiredValue;
        option.textContent = onlyBranch.name || "Assigned Branch";
        option.dataset.storeName = onlyBranch.name || "";
        select.appendChild(option);
      }
      if (select.value !== desiredValue) {
        select.value = desiredValue;
      }
      if (select.value !== previousValue) {
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    function removeSingleBranchAllStoresControls(root, storeList) {
      const storesPromise = Array.isArray(storeList)
        ? Promise.resolve(uniqueStoresById(storeList))
        : getAccessibleStores().catch(function (error) {
          console.error("[BRANCH ACCESS] Unable to load accessible branches", error);
          return [];
        });
      return storesPromise.then(function (stores) {
        const scope = root || document;
        if (stores.length > 1) {
          restoreBranchSelectionVisibility(scope);
          return;
        }
        const onlyBranch = stores[0] || null;

        scope.querySelectorAll("select").forEach(function (select) {
          if (!isBranchSelect(select)) return;
          if (onlyBranch) {
            ensureSingleBranchOption(select, onlyBranch);
          } else {
            Array.from(select.options).forEach(function (option) {
              if (isAllStoresText(option.textContent) || isAllStoresText(option.value)) option.remove();
            });
          }
          hideBranchSelectionContainer(select);
        });

        scope.querySelectorAll("[data-all-stores]").forEach(function (control) {
          control.checked = false;
          const container = control.closest("label, .store-all-option, .store-all-row, .filter-control") || control;
          forceHideElement(container);
        });

        scope.querySelectorAll("[data-store-option]").forEach(function (control) {
          const checked = Boolean(onlyBranch && String(control.value) === String(onlyBranch.id));
          if (control.checked !== checked) {
            control.checked = checked;
            control.dispatchEvent(new Event("change", { bubbles: true }));
          }
        });

        scope.querySelectorAll("[data-store-dropdown], .store-dropdown").forEach(function (control) {
          if (control.querySelector("[data-store-option], [data-all-stores]")) forceHideElement(control);
        });

        scope.querySelectorAll(".filter-control, button, [role='button']").forEach(function (control) {
          if (control.querySelector("select, input, textarea")) return;
          if (isAllStoresText(control.textContent)) forceHideElement(control);
        });
      });
    }

    function restoreBranchSelectionVisibility(scope) {
      scope.querySelectorAll("[data-single-branch-hidden='true']").forEach(function (element) {
        delete element.dataset.singleBranchHidden;
        element.hidden = element.dataset.singleBranchOriginalHidden === "true";
        if (element.dataset.singleBranchOriginalAriaHidden === "__none__") {
          element.removeAttribute("aria-hidden");
        } else if (element.dataset.singleBranchOriginalAriaHidden !== undefined) {
          element.setAttribute("aria-hidden", element.dataset.singleBranchOriginalAriaHidden);
        }
        if (element.dataset.singleBranchOriginalDisplay !== undefined) {
          element.style.setProperty(
            "display",
            element.dataset.singleBranchOriginalDisplay,
            element.dataset.singleBranchOriginalDisplayPriority || ""
          );
        }
        delete element.dataset.singleBranchOriginalHidden;
        delete element.dataset.singleBranchOriginalAriaHidden;
        delete element.dataset.singleBranchOriginalDisplay;
        delete element.dataset.singleBranchOriginalDisplayPriority;
      });
    }

    function hideBranchSelectionContainer(control) {
      const container = control.closest(".filter-control, .field, label, .store-dropdown, .branch-selector, .store-selector") || control;
      forceHideElement(control);
      forceHideElement(container);
      const customContainer = control.closest(".system-select-control, .system-select-wrapper");
      if (customContainer) forceHideElement(customContainer);
      const button = container.querySelector(":scope > .system-select-button");
      const menu = container.querySelector(":scope > .system-select-menu");
      if (button) forceHideElement(button);
      if (menu) forceHideElement(menu);
    }

    function forceHideElement(element) {
      if (!element) return;
      if (element.dataset.singleBranchHidden !== "true") {
        element.dataset.singleBranchOriginalHidden = String(Boolean(element.hidden));
        element.dataset.singleBranchOriginalAriaHidden = element.hasAttribute("aria-hidden")
          ? element.getAttribute("aria-hidden")
          : "__none__";
        element.dataset.singleBranchOriginalDisplay = element.style.getPropertyValue("display");
        element.dataset.singleBranchOriginalDisplayPriority = element.style.getPropertyPriority("display");
      }
      element.dataset.singleBranchHidden = "true";
      element.hidden = true;
      element.setAttribute("aria-hidden", "true");
      element.style.setProperty("display", "none", "important");
    }

    function isSingleBranchHidden(element) {
      return Boolean(element && (
        element.dataset.singleBranchHidden === "true" ||
        element.closest("[data-single-branch-hidden='true']")
      ));
    }

    function storeFilterMarkup() {
      return '' +
        '<svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>' +
        '<select class="filter-select" id="store-filter" aria-label="Branch filter" data-real-store-filter data-menu-skip-selected="true">' +
          '<option value="All Branches">All Branches</option>' +
        "</select>";
    }

    async function initPageBranchFilter() {
      const page = document.querySelector("." + prefix + "-page");
      if (!page || !page.innerHTML.trim()) return;

      let select = page.querySelector("#store-filter");
      if (!select && isBranchFilterPage()) {
        const textControl = Array.from(page.querySelectorAll(".filter-control")).find(function (control) {
          return !control.querySelector("select") && control.textContent.trim().toLowerCase() === "all branches";
        });
        const filterHost = textControl || page.querySelector(".filter-row") || page.querySelector(".report-toolbar") || page.querySelector(".items-toolbar .toolbar-group");
        if (!filterHost) return;

        if (textControl) {
          textControl.innerHTML = storeFilterMarkup();
          textControl.setAttribute("for", "store-filter");
          if (textControl.tagName.toLowerCase() !== "label") textControl.setAttribute("role", "group");
        } else {
          const label = document.createElement("label");
          label.className = "filter-control";
          label.setAttribute("for", "store-filter");
          label.innerHTML = storeFilterMarkup();
          filterHost.appendChild(label);
        }
        select = page.querySelector("#store-filter");
      }

      const selects = pageBranchSelects(page);
      if (select && !selects.includes(select)) selects.push(select);
      if (!selects.length) return;
      const pendingSelects = selects.filter(function (item) {
        return item.dataset.realBranchFilterReady !== "true" &&
          item.dataset.realBranchFilterLoading !== "true" &&
          item.dataset.realBranchFilterError !== "true";
      });
      if (!pendingSelects.length) {
        removeSingleBranchAllStoresControls(page);
        return;
      }
      pendingSelects.forEach(function (item) {
        item.dataset.realBranchFilterLoading = "true";
        const hasBranchOptions = Array.from(item.options).some(function (option) {
          return !isAllStoresText(option.value) && !isAllStoresText(option.textContent) && !option.disabled;
        });
        if (!hasBranchOptions) {
          const loading = new Option("Loading branches...", "__store_filter_loading__");
          loading.disabled = true;
          item.add(loading);
        }
      });

      try {
        const stores = await getAccessibleStores();
        pendingSelects.forEach(function (item) {
          if (!item.isConnected) return;
          populateAccessibleBranchSelect(item, stores);
          item.dataset.realBranchFilterReady = "true";
          delete item.dataset.realBranchFilterError;
        });
      } catch (error) {
        pendingSelects.forEach(function (item) {
          if (!item.isConnected) return;
          const allOption = Array.from(item.options).find(function (option) {
            return isAllStoresText(option.value) || isAllStoresText(option.textContent);
          });
          item.replaceChildren();
          if (allOption) item.appendChild(allOption);
          const option = new Option("Unable to load branches", "__store_filter_error__");
          option.disabled = true;
          item.add(option);
          item.dataset.realBranchFilterError = "true";
        });
        console.error("[BRANCH FILTER] Unable to load accessible branches", error);
      } finally {
        pendingSelects.forEach(function (item) {
          delete item.dataset.realBranchFilterLoading;
        });
      }

      selects.forEach(function (item) {
        if (item.dataset.realBranchFilterChangeBound === "true") return;
        item.addEventListener("change", function () {
          if (item.id === "store-filter") applyBranchTableFilter(page, item.value);
        });
        item.dataset.realBranchFilterChangeBound = "true";
      });
      if (select) applyBranchTableFilter(page, select.value);
      removeSingleBranchAllStoresControls(page);
    }

    function populateAccessibleBranchSelect(select, stores) {
      const previousValue = select.value;
      const existingAll = Array.from(select.options).find(function (option) {
        return isAllStoresText(option.value) || isAllStoresText(option.textContent);
      });
      const allValue = existingAll ? existingAll.value : (select.hasAttribute("data-real-store-filter") ? "All Branches" : "");
      const allLabel = existingAll ? existingAll.textContent : "All Branches";
      select.replaceChildren();
      if (canShowAllStoresOption(stores)) {
        select.add(new Option(allLabel, allValue));
      }
      stores.forEach(function (store) {
        const option = new Option(store.name, String(store.id));
        option.dataset.storeName = store.name;
        select.add(option);
      });
      if (!stores.length) {
        const emptyOption = new Option("No branches available", "__store_filter_empty__");
        emptyOption.disabled = true;
        select.add(emptyOption);
        return;
      }
      if (Array.from(select.options).some(function (option) { return option.value === previousValue; })) {
        select.value = previousValue;
      } else if (canShowAllStoresOption(stores)) {
        select.value = allValue;
      } else {
        select.value = String(stores[0].id);
      }
    }

    function retryPageBranchFilters() {
      const page = document.querySelector("." + prefix + "-page");
      if (!page) return;
      const failedSelects = pageBranchSelects(page)
        .filter(function (select) { return select.dataset.realBranchFilterError === "true"; });
      if (failedSelects.length) {
        failedSelects.forEach(function (select) { delete select.dataset.realBranchFilterError; });
        refreshAccessibleStores().then(function () {
          initPageBranchFilter();
        }).catch(function () {
          failedSelects.forEach(function (select) { select.dataset.realBranchFilterError = "true"; });
        });
        return;
      }
      initPageBranchFilter();
    }

    function refreshPageBranchFilter() {
      const page = document.querySelector("." + prefix + "-page");
      const selects = page ? pageBranchSelects(page) : [];
      if (!selects.length) return;
      selects.forEach(function (item) {
        delete item.dataset.realBranchFilterReady;
        delete item.dataset.realBranchFilterError;
      });
      refreshAccessibleStores().then(function () {
        initPageBranchFilter();
      }).catch(function (error) {
        console.error("[BRANCH FILTER] Unable to refresh accessible branches", error);
        selects.forEach(function (item) { item.dataset.realBranchFilterError = "true"; });
      });
    }

    function refreshStalePageBranchFilter() {
      const page = document.querySelector("." + prefix + "-page");
      if (!page) return;
      const selects = pageBranchSelects(page);
      if (selects.some(function (select) { return select.dataset.realBranchFilterError === "true"; })) {
        retryPageBranchFilters();
        return;
      }
      if (Date.now() - accessibleStoresCacheAt < accessibleStoresCacheTtl) return;
      selects.forEach(function (select) {
        delete select.dataset.realBranchFilterReady;
      });
      initPageBranchFilter();
    }

    function pageBranchSelects(page) {
      const selects = Array.from(page.querySelectorAll(
        "select[data-store-filter]:not([data-page-managed-store-filter='true']), " +
        "select[data-real-store-filter]:not([data-page-managed-store-filter='true']), " +
        "select[data-branch-filter]:not([data-page-managed-store-filter='true'])"
      ));
      const defaultSelect = page.querySelector("#store-filter");
      if (defaultSelect && defaultSelect.dataset.pageManagedBranchFilter !== "true" && !selects.includes(defaultSelect)) {
        selects.push(defaultSelect);
      }
      return selects;
    }

    function applyBranchTableFilter(page, selectedBranch) {
      const storeFilter = page.querySelector("#store-filter");
      const selectedBranchName = selectedBranch === "All Branches"
        ? "All Branches"
        : (storeFilter?.selectedOptions?.[0]?.dataset.storeName || storeFilter?.selectedOptions?.[0]?.textContent || selectedBranch);
      page.querySelectorAll("table").forEach(function (table) {
        const headers = Array.from(table.querySelectorAll("thead th")).map(function (cell) {
          return cell.textContent.trim().toLowerCase();
        });
        const storeIndex = headers.indexOf("store");
        if (storeIndex < 0) return;

        Array.from(table.querySelectorAll("tbody tr")).forEach(function (row) {
          if (row.classList.contains("empty-row")) return;
          const storeCell = row.children[storeIndex];
          const rowBranch = storeCell ? storeCell.textContent.trim() : "";
          row.hidden = selectedBranch !== "All Branches" && rowBranch !== selectedBranchName;
        });
      });
    }

    function uniqueStoresById(stores) {
      const seen = new Set();
      return (stores || []).reduce(function (acc, store) {
        const id = Number(store && store.id);
        const name = String(store && store.name || "").trim();
        if (!Number.isInteger(id) || id <= 0 || !name) return acc;
        if (seen.has(id)) return acc;
        seen.add(id);
        acc.push({ id, name });
        return acc;
      }, []);
    }

    function observePageBranchFilter() {
      const observerKey = "__sakamoto" + config.titleFallback + "BranchFilterObserver";
      if (window[observerKey]) return;
      let pending = false;
      window[observerKey] = new MutationObserver(function () {
        if (pending) return;
        pending = true;
        window.requestAnimationFrame(function () {
          pending = false;
          initPageBranchFilter();
        });
      });
      window[observerKey].observe(document.body, { childList: true, subtree: true });
    }

    function observeSingleBranchAllStoresControls() {
      const observerKey = "__sakamoto" + config.titleFallback + "AllStoresControlObserver";
      if (window[observerKey]) return;
      let pending = false;
      window[observerKey] = new MutationObserver(function () {
        if (pending) return;
        pending = true;
        window.setTimeout(function () {
          pending = false;
          removeSingleBranchAllStoresControls(document);
        }, 80);
      });
      window[observerKey].observe(document.body, { childList: true, subtree: true });
    }

    function normalizePaginationUi(root) {
      (root || document).querySelectorAll(".table-footer, .table-pagination").forEach(function (footer) {
        const pager = footer.querySelector(".pager, .table-pagination-pager");
        if (!pager) return;
        const buttons = Array.from(pager.querySelectorAll("button"));
        const previousButton = footer.querySelector('[aria-label="Previous page"], .previous-page, .previous-page-button, [data-prev-page], [data-pagination-prev]') || buttons[0];
        const nextButton = footer.querySelector('[aria-label="Next page"], .next-page, .next-page-button, [data-next-page], [data-pagination-next]') || buttons[1];
        if (previousButton) {
          if (previousButton.textContent.trim() !== "Previous") previousButton.textContent = "Previous";
          previousButton.setAttribute("aria-label", "Previous page");
          previousButton.classList.add("previous-page");
        }
        if (nextButton) {
          if (nextButton.textContent.trim() !== "Next") nextButton.textContent = "Next";
          nextButton.setAttribute("aria-label", "Next page");
          nextButton.classList.add("next-page");
        }
      });
    }

    function initSharedPagination(root) {
      normalizePaginationUi(root);
      (root || document).querySelectorAll(".table-footer").forEach(function (footer) {
        if (footer.dataset.paginationReady === "true" || footer.dataset.pagination === "manual") return;
        if (footer.querySelector("[data-page-number], [data-prev-page], [data-next-page], [data-rows-per-page]")) return;
        if (footer.querySelector(".previous-page, .next-page, .page-input, [data-page-total], [data-total-pages]")) return;

        const panel = footer.closest("section, .table-panel, .report-card, .panel, .card") || footer.parentElement;
        const table = panel ? panel.querySelector("table") : null;
        const tbody = table ? table.querySelector("tbody") : null;
        const rowsSelect = footer.querySelector(".rows-select");
        const pageInput = footer.querySelector(".small-input");
        const pagerButtons = Array.from(footer.querySelectorAll(".pager button"));
        const previousButton = footer.querySelector('[aria-label="Previous page"]') || pagerButtons[0];
        const nextButton = footer.querySelector('[aria-label="Next page"]') || pagerButtons[1];
        if (!tbody || !rowsSelect || !pageInput || !previousButton || !nextButton) return;

        footer.dataset.paginationReady = "true";
        ensureRowsPerPageOptions(rowsSelect);
        let currentPage = Math.max(1, Number(pageInput.value) || 1);
        let rendering = false;

        function dataRows() {
          return Array.from(tbody.querySelectorAll("tr")).filter(function (row) {
            return !row.classList.contains("empty-row") && !row.hasAttribute("data-pagination-empty");
          });
        }

        function totalPagesFor(rows) {
          const perPage = Number(rowsSelect.value) || 10;
          return Math.max(1, Math.ceil(rows.length / perPage));
        }

        function setTotalLabel(totalPages) {
          const spans = Array.from(footer.querySelectorAll(".pager span"));
          const totalSpan = spans.find(function (span) {
            return /^of\s+\d+/i.test(span.textContent.trim());
          }) || spans[spans.length - 1];
          if (totalSpan) totalSpan.textContent = "of " + totalPages;
        }

        function render() {
          const rows = dataRows();
          const totalPages = totalPagesFor(rows);
          const perPage = Number(rowsSelect.value) || 10;
          currentPage = Math.min(Math.max(currentPage, 1), totalPages);
          const start = (currentPage - 1) * perPage;
          const end = start + perPage;

          rendering = true;
          rows.forEach(function (row, index) {
            row.hidden = index < start || index >= end;
          });
          rendering = false;

          pageInput.value = currentPage;
          setTotalLabel(totalPages);
          previousButton.disabled = !rows.length || currentPage <= 1;
          nextButton.disabled = !rows.length || currentPage >= totalPages;
          rowsSelect.disabled = !rows.length;
        }

        rowsSelect.addEventListener("change", function () {
          currentPage = 1;
          render();
        });
        previousButton.addEventListener("click", function () {
          if (currentPage <= 1) return;
          currentPage -= 1;
          render();
        });
        nextButton.addEventListener("click", function () {
          const totalPages = totalPagesFor(dataRows());
          if (currentPage >= totalPages) return;
          currentPage += 1;
          render();
        });
        pageInput.addEventListener("change", function () {
          const totalPages = totalPagesFor(dataRows());
          currentPage = Math.min(Math.max(Number(pageInput.value) || 1, 1), totalPages);
          render();
        });
        new MutationObserver(function () {
          if (!rendering) render();
        }).observe(tbody, { childList: true });
        render();
      });
    }

    function ensureRowsPerPageOptions(select) {
      [10, 25, 50, 100].forEach(function (value) {
        const exists = Array.from(select.options).some(function (option) {
          return Number(option.value || option.textContent) === value;
        });
        if (!exists) {
          const option = document.createElement("option");
          option.value = String(value);
          option.textContent = String(value);
          select.appendChild(option);
        }
      });
    }

    function observeSharedPagination() {
      const observerKey = "__sakamoto" + config.titleFallback + "PaginationObserver";
      if (window[observerKey]) return;
      window[observerKey] = new MutationObserver(function (mutations) {
        if (mutations.some(function (mutation) { return mutation.addedNodes.length; })) {
          initSharedPagination(document);
        }
      });
      window[observerKey].observe(document.body, { childList: true, subtree: true });
    }

    function labelResponsiveTables(root) {
      (root || document).querySelectorAll(".owner-page table, .manager-page table").forEach(function (table) {
        const headers = Array.from(table.querySelectorAll("thead th")).map(function (header) {
          return header.textContent.trim();
        });
        if (!headers.length) return;

        table.querySelectorAll("tbody tr").forEach(function (row) {
          Array.from(row.children).forEach(function (cell, index) {
            if (cell.tagName.toLowerCase() !== "td" || cell.hasAttribute("data-label")) return;
            cell.setAttribute("data-label", headers[index] || "");
          });
        });
      });
    }

    function observeResponsiveTables() {
      const observerKey = "__sakamoto" + config.titleFallback + "ResponsiveTableObserver";
      if (window[observerKey]) return;
      window[observerKey] = new MutationObserver(function (mutations) {
        if (mutations.some(function (mutation) { return mutation.addedNodes.length; })) {
          labelResponsiveTables(document);
        }
      });
      window[observerKey].observe(document.body, { childList: true, subtree: true });
    }

    function injectMobileModalCenteringStyles() {
      const styleId = "sakamoto-mobile-modal-centering-styles";
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();

      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        @media (max-width: 768px) {
          .owner-page.owner-page .modal-overlay.modal-overlay.open,
          .owner-page.owner-page .confirm-modal-backdrop.confirm-modal-backdrop.open,
          .owner-page.owner-page .customer-modal-backdrop.customer-modal-backdrop:not(.hidden):not([hidden]),
          .owner-page.owner-page .store-modal-backdrop.store-modal-backdrop:not(.hidden):not([hidden]),
          .owner-page.owner-page .employee-modal-backdrop.employee-modal-backdrop:not(.hidden):not([hidden]),
          .owner-page.owner-page .receive-overlay.receive-overlay.visible,
          .owner-page.owner-page .supplier-notice-overlay.supplier-notice-overlay:not(.hidden):not([hidden]),
          .owner-page.owner-page .transfer-details-backdrop.transfer-details-backdrop:not([hidden]),
          .owner-page.owner-page .transfer-action-dialog.transfer-action-dialog:not([hidden]),
          .owner-page.owner-page .adjustment-modal.adjustment-modal.open,
          .owner-page.owner-page [class*="modal-backdrop"][class*="modal-backdrop"]:not(.hidden):not([hidden]),
          .owner-page.owner-page [class*="-modal-backdrop"][class*="-modal-backdrop"]:not(.hidden):not([hidden]),
          .owner-page.owner-page [class*="-details-backdrop"][class*="-details-backdrop"]:not(.hidden):not([hidden]),
          .owner-page.owner-page [class*="-action-dialog"][class*="-action-dialog"]:not([hidden]),
          .manager-page.manager-page .modal-overlay.modal-overlay.open,
          .manager-page.manager-page .confirm-modal-backdrop.confirm-modal-backdrop.open,
          .manager-page.manager-page .customer-modal-backdrop.customer-modal-backdrop:not(.hidden):not([hidden]),
          .manager-page.manager-page .store-modal-backdrop.store-modal-backdrop:not(.hidden):not([hidden]),
          .manager-page.manager-page .employee-modal-backdrop.employee-modal-backdrop:not(.hidden):not([hidden]),
          .manager-page.manager-page .receive-overlay.receive-overlay.visible,
          .manager-page.manager-page .supplier-notice-overlay.supplier-notice-overlay:not(.hidden):not([hidden]),
          .manager-page.manager-page .transfer-details-backdrop.transfer-details-backdrop:not([hidden]),
          .manager-page.manager-page .transfer-action-dialog.transfer-action-dialog:not([hidden]),
          .manager-page.manager-page .adjustment-modal.adjustment-modal.open,
          .manager-page.manager-page [class*="modal-backdrop"][class*="modal-backdrop"]:not(.hidden):not([hidden]),
          .manager-page.manager-page [class*="-modal-backdrop"][class*="-modal-backdrop"]:not(.hidden):not([hidden]),
          .manager-page.manager-page [class*="-details-backdrop"][class*="-details-backdrop"]:not(.hidden):not([hidden]),
          .manager-page.manager-page [class*="-action-dialog"][class*="-action-dialog"]:not([hidden]),
          .save-confirmation-modal.save-confirmation-modal.open,
          .add-item-duplicate-dialog.add-item-duplicate-dialog:not([hidden]),
          .add-item-category-dialog.add-item-category-dialog:not([hidden]) {
            align-items: center !important;
            justify-content: center !important;
            place-items: center !important;
            padding: 16px !important;
            overflow-x: hidden !important;
            overflow-y: hidden !important;
            overscroll-behavior: contain !important;
          }

          .owner-page.owner-page .modal-overlay.modal-overlay > *,
          .owner-page.owner-page .confirm-modal.confirm-modal,
          .owner-page.owner-page .customer-modal.customer-modal,
          .owner-page.owner-page .store-modal.store-modal,
          .owner-page.owner-page .employee-modal.employee-modal,
          .owner-page.owner-page .discount-modal.discount-modal,
          .owner-page.owner-page .category-modal.category-modal,
          .owner-page.owner-page .redeem-modal.redeem-modal,
          .owner-page.owner-page .receive-modal.receive-modal,
          .owner-page.owner-page .supplier-notice-modal.supplier-notice-modal,
          .owner-page.owner-page .transfer-details-modal.transfer-details-modal,
          .owner-page.owner-page .transfer-action-card.transfer-action-card,
          .owner-page.owner-page .adjustment-modal-card.adjustment-modal-card,
          .owner-page.owner-page .modal-card.modal-card,
          .owner-page.owner-page [role="dialog"][role="dialog"],
          .manager-page.manager-page .modal-overlay.modal-overlay > *,
          .manager-page.manager-page .confirm-modal.confirm-modal,
          .manager-page.manager-page .customer-modal.customer-modal,
          .manager-page.manager-page .store-modal.store-modal,
          .manager-page.manager-page .employee-modal.employee-modal,
          .manager-page.manager-page .discount-modal.discount-modal,
          .manager-page.manager-page .category-modal.category-modal,
          .manager-page.manager-page .redeem-modal.redeem-modal,
          .manager-page.manager-page .receive-modal.receive-modal,
          .manager-page.manager-page .supplier-notice-modal.supplier-notice-modal,
          .manager-page.manager-page .transfer-details-modal.transfer-details-modal,
          .manager-page.manager-page .transfer-action-card.transfer-action-card,
          .manager-page.manager-page .adjustment-modal-card.adjustment-modal-card,
          .manager-page.manager-page .modal-card.modal-card,
          .manager-page.manager-page [role="dialog"][role="dialog"],
          .save-confirmation-dialog.save-confirmation-dialog {
            margin-top: 0 !important;
            margin-bottom: 0 !important;
            box-sizing: border-box !important;
            display: flex !important;
            flex-direction: column !important;
            min-width: 0 !important;
            max-width: calc(100vw - 32px) !important;
            max-height: calc(100dvh - 32px) !important;
            overflow: hidden !important;
            overscroll-behavior: contain !important;
          }

          .owner-page.owner-page .modal-overlay.modal-overlay > * > :where(.modal-body, .modal-form, .details-body, .store-form, .employee-form, .transfer-details-body, .modal-details-main, .transfer-action-body),
          .owner-page.owner-page :where(.confirm-modal, .customer-modal, .store-modal, .employee-modal, .discount-modal, .category-modal, .redeem-modal, .receive-modal, .supplier-notice-modal, .transfer-details-modal, .transfer-action-card, .adjustment-modal-card, .modal-card, [role="dialog"]) > :where(.modal-body, .modal-form, .details-body, .store-form, .employee-form, .transfer-details-body, .modal-details-main, .transfer-action-body, .receive-body, .supplier-notice-body),
          .manager-page.manager-page .modal-overlay.modal-overlay > * > :where(.modal-body, .modal-form, .details-body, .store-form, .employee-form, .transfer-details-body, .modal-details-main, .transfer-action-body),
          .manager-page.manager-page :where(.confirm-modal, .customer-modal, .store-modal, .employee-modal, .discount-modal, .category-modal, .redeem-modal, .receive-modal, .supplier-notice-modal, .transfer-details-modal, .transfer-action-card, .adjustment-modal-card, .modal-card, [role="dialog"]) > :where(.modal-body, .modal-form, .details-body, .store-form, .employee-form, .transfer-details-body, .modal-details-main, .transfer-action-body, .receive-body, .supplier-notice-body),
          .save-confirmation-dialog.save-confirmation-dialog > :where(.modal-body, .save-confirmation-body),
          .transfer-action-card.transfer-action-card > .transfer-action-body {
            min-height: 0 !important;
            max-width: 100% !important;
            overflow-x: auto !important;
            overflow-y: auto !important;
            overscroll-behavior: contain !important;
          }

          .owner-page.owner-page :where(.modal-overlay, .confirm-modal-backdrop, .customer-modal-backdrop, .store-modal-backdrop, .employee-modal-backdrop, .receive-overlay, .supplier-notice-overlay, .transfer-details-backdrop, .transfer-action-dialog, .adjustment-modal)[hidden],
          .owner-page.owner-page :where(.modal-overlay, .confirm-modal-backdrop, .customer-modal-backdrop, .store-modal-backdrop, .employee-modal-backdrop, .receive-overlay, .supplier-notice-overlay, .transfer-details-backdrop, .transfer-action-dialog, .adjustment-modal).hidden,
          .owner-page.owner-page :where(.modal-overlay, .confirm-modal-backdrop, .customer-modal-backdrop, .store-modal-backdrop, .employee-modal-backdrop, .receive-overlay, .supplier-notice-overlay, .transfer-details-backdrop, .transfer-action-dialog, .adjustment-modal)[aria-hidden="true"],
          .manager-page.manager-page :where(.modal-overlay, .confirm-modal-backdrop, .customer-modal-backdrop, .store-modal-backdrop, .employee-modal-backdrop, .receive-overlay, .supplier-notice-overlay, .transfer-details-backdrop, .transfer-action-dialog, .adjustment-modal)[hidden],
          .manager-page.manager-page :where(.modal-overlay, .confirm-modal-backdrop, .customer-modal-backdrop, .store-modal-backdrop, .employee-modal-backdrop, .receive-overlay, .supplier-notice-overlay, .transfer-details-backdrop, .transfer-action-dialog, .adjustment-modal).hidden,
          .manager-page.manager-page :where(.modal-overlay, .confirm-modal-backdrop, .customer-modal-backdrop, .store-modal-backdrop, .employee-modal-backdrop, .receive-overlay, .supplier-notice-overlay, .transfer-details-backdrop, .transfer-action-dialog, .adjustment-modal)[aria-hidden="true"],
          :where(.save-confirmation-modal, .add-item-duplicate-dialog, .add-item-category-dialog)[hidden],
          :where(.save-confirmation-modal, .add-item-duplicate-dialog, .add-item-category-dialog).hidden,
          :where(.save-confirmation-modal, .add-item-duplicate-dialog, .add-item-category-dialog)[aria-hidden="true"] {
            display: none !important;
          }
        }
      `;
      document.head.appendChild(style);
    }

    function injectMobilePaginationStyles() {
      const styleId = "sakamoto-mobile-pagination-styles";
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();

      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        @media (max-width: 640px) {
          .owner-page.owner-page .table-footer.table-footer,
          .owner-page.owner-page .table-pagination.table-pagination,
          .manager-page.manager-page .table-footer.table-footer,
          .manager-page.manager-page .table-pagination.table-pagination {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: flex-start !important;
            flex-wrap: nowrap !important;
            width: 100% !important;
            min-height: 0 !important;
            padding: 10px 12px !important;
            gap: 8px !important;
            box-sizing: border-box !important;
            overflow-x: auto !important;
            overflow-y: hidden !important;
            -webkit-overflow-scrolling: touch !important;
            scrollbar-width: thin !important;
          }

          .owner-page.owner-page .table-footer.table-footer :where(.pager, .rows-control, .table-settings),
          .owner-page.owner-page .table-pagination.table-pagination :where(.table-pagination-pager, .table-pagination-size, .pager, .table-settings),
          .manager-page.manager-page .table-footer.table-footer :where(.pager, .rows-control, .table-settings),
          .manager-page.manager-page .table-pagination.table-pagination :where(.table-pagination-pager, .table-pagination-size, .pager, .table-settings) {
            display: flex !important;
            align-items: center !important;
            justify-content: flex-start !important;
            flex-wrap: nowrap !important;
            flex: 0 0 auto !important;
            width: max-content !important;
            min-width: max-content !important;
            min-height: 0 !important;
            margin: 0 !important;
            gap: 6px !important;
            font-size: 0.84rem !important;
            white-space: nowrap !important;
            box-sizing: border-box !important;
          }

          .owner-page.owner-page .table-footer.table-footer :where(.pager),
          .owner-page.owner-page .table-pagination.table-pagination :where(.table-pagination-pager, .pager),
          .manager-page.manager-page .table-footer.table-footer :where(.pager),
          .manager-page.manager-page .table-pagination.table-pagination :where(.table-pagination-pager, .pager),
          .owner-page.owner-page .table-footer.table-footer :where(.rows-control, .table-settings),
          .owner-page.owner-page .table-pagination.table-pagination :where(.table-pagination-size, .table-settings),
          .manager-page.manager-page .table-footer.table-footer :where(.rows-control, .table-settings),
          .manager-page.manager-page .table-pagination.table-pagination :where(.table-pagination-size, .table-settings) {
            flex-wrap: nowrap !important;
          }

          .owner-page.owner-page .table-footer.table-footer :where(.pager button, .table-pagination-button),
          .owner-page.owner-page .table-pagination.table-pagination :where(.pager button, .table-pagination-button),
          .manager-page.manager-page .table-footer.table-footer :where(.pager button, .table-pagination-button),
          .manager-page.manager-page .table-pagination.table-pagination :where(.pager button, .table-pagination-button) {
            flex: 0 0 auto !important;
            width: 64px !important;
            min-width: 64px !important;
            max-width: 64px !important;
            height: 32px !important;
            min-height: 32px !important;
            padding: 0 6px !important;
            font-size: 0.8rem !important;
            box-sizing: border-box !important;
          }

          .owner-page.owner-page .table-footer.table-footer :where(.pager span, .rows-control span, .table-settings span, .table-pagination-pager span, .table-pagination-size span),
          .owner-page.owner-page .table-pagination.table-pagination :where(.pager span, .rows-control span, .table-settings span, .table-pagination-pager span, .table-pagination-size span),
          .manager-page.manager-page .table-footer.table-footer :where(.pager span, .rows-control span, .table-settings span, .table-pagination-pager span, .table-pagination-size span),
          .manager-page.manager-page .table-pagination.table-pagination :where(.pager span, .rows-control span, .table-settings span, .table-pagination-pager span, .table-pagination-size span) {
            flex: 0 0 auto !important;
            min-width: 0 !important;
            white-space: nowrap !important;
          }

          .owner-page.owner-page .table-footer.table-footer :where(.small-input),
          .owner-page.owner-page .table-pagination.table-pagination :where(.small-input),
          .manager-page.manager-page .table-footer.table-footer :where(.small-input),
          .manager-page.manager-page .table-pagination.table-pagination :where(.small-input) {
            flex: 0 0 42px !important;
            width: 42px !important;
            min-width: 42px !important;
            max-width: 42px !important;
            height: 32px !important;
            min-height: 32px !important;
            padding: 0 6px !important;
            text-align: center !important;
            box-sizing: border-box !important;
          }

          .owner-page.owner-page .table-footer.table-footer :where(.rows-select),
          .owner-page.owner-page .table-pagination.table-pagination :where(.rows-select, select),
          .manager-page.manager-page .table-footer.table-footer :where(.rows-select),
          .manager-page.manager-page .table-pagination.table-pagination :where(.rows-select, select) {
            flex: 0 0 78px !important;
            width: 84px !important;
            min-width: 84px !important;
            max-width: 84px !important;
            height: 32px !important;
            min-height: 32px !important;
            box-sizing: border-box !important;
          }
        }
      `;
      document.head.appendChild(style);
    }

    function injectCleanControlStyles() {
      const styleId = "sakamoto-clean-control-styles";
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();

      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        .owner-page :where(.filter-control, .search-field),
        .manager-page :where(.filter-control, .search-field) {
          position: relative !important;
        }

        .owner-page :where(.search-field input),
        .manager-page :where(.search-field input) {
          width: 100% !important;
          border: 0 !important;
          outline: 0 !important;
          box-shadow: none !important;
          background-color: transparent !important;
        }

        .owner-page :where(.filter-control select),
        .manager-page :where(.filter-control select) {
          width: fit-content !important;
          max-width: 100% !important;
          white-space: nowrap !important;
          border: 0 !important;
          outline: 0 !important;
          box-shadow: none !important;
          background-color: transparent !important;
        }

        .owner-page :where(.filter-control > span),
        .manager-page :where(.filter-control > span) {
          flex: 0 0 auto !important;
          min-width: max-content !important;
          white-space: nowrap !important;
        }

        .owner-page :where(.filter-control > select),
        .manager-page :where(.filter-control > select) {
          flex: 0 1 auto !important;
          min-width: 0 !important;
          width: fit-content !important;
          max-width: 100% !important;
        }

        .owner-page :where(.counts-page .filter-control),
        .manager-page :where(.counts-page .filter-control) {
          min-width: 0 !important;
          width: fit-content !important;
          justify-content: flex-start !important;
        }

        .owner-page :where(.counts-page .filter-row),
        .manager-page :where(.counts-page .filter-row) {
          width: auto !important;
          flex: 0 1 auto !important;
          align-self: flex-start !important;
          justify-content: flex-start !important;
          flex-wrap: nowrap !important;
        }

        .owner-page :where(.counts-page .page-toolbar),
        .manager-page :where(.counts-page .page-toolbar) {
          justify-content: flex-start !important;
          align-items: center !important;
          gap: 10px !important;
        }

        .owner-page :where(.counts-page .add-count-button),
        .manager-page :where(.counts-page .add-count-button) {
          margin-left: 0 !important;
          padding-inline: 12px !important;
          gap: 8px !important;
        }

        .owner-page :where(.counts-page .panel-header),
        .manager-page :where(.counts-page .panel-header) {
          justify-content: flex-end !important;
        }

        .owner-page :where(.counts-page .table-header-actions),
        .manager-page :where(.counts-page .table-header-actions) {
          width: 100% !important;
          margin-left: auto !important;
          justify-content: flex-end !important;
          gap: 10px !important;
        }

        .owner-page :where(.counts-page .table-header-actions .search-field),
        .manager-page :where(.counts-page .table-header-actions .search-field) {
          margin-left: 0 !important;
        }

        .owner-page :where(.filter-control, .date-control),
        .manager-page :where(.filter-control, .date-control) {
          min-height: 38px !important;
          height: 38px !important;
          width: fit-content !important;
          max-width: 100% !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          gap: 9px !important;
          padding: 0 12px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          color: #20242a !important;
          box-shadow: none !important;
          flex: 0 1 auto !important;
          margin: 0 !important;
        }

        .owner-page :where(.filter-control:hover, .date-control:hover),
        .manager-page :where(.filter-control:hover, .date-control:hover) {
          border-color: #c9d0d8 !important;
          background: #ffffff !important;
        }

        .owner-page :where(.filter-control:focus-within, .date-control:focus-within, .search-field:focus-within),
        .manager-page :where(.filter-control:focus-within, .date-control:focus-within, .search-field:focus-within) {
          border-color: #555555 !important;
          outline: 2px solid #dddddd !important;
          outline-offset: 2px !important;
          background: #ffffff !important;
        }

        .owner-page :where(select, .filter-control select, .filter-select, .time-select, .rows-select, .export-select, .field select, .input-field select),
        .manager-page :where(select, .filter-control select, .filter-select, .time-select, .rows-select, .export-select, .field select, .input-field select) {
          min-height: 38px !important;
          height: 38px !important;
          width: auto !important;
          min-width: min(120px, 100%) !important;
          max-width: 100% !important;
          field-sizing: content;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background-color: #ffffff !important;
          color: #20242a !important;
          font: inherit !important;
          font-size: 0.88rem !important;
          font-weight: 700 !important;
          line-height: 1.2 !important;
          padding: 0 36px 0 12px !important;
          box-shadow: none !important;
          cursor: pointer !important;
          flex: 0 1 auto !important;
        }

        .owner-page :where(.filter-control select, .filter-control .filter-select, .filter-control .time-select),
        .manager-page :where(.filter-control select, .filter-control .filter-select, .filter-control .time-select) {
          min-height: 36px !important;
          height: 36px !important;
          min-width: min(78px, 100%) !important;
          border: 0 !important;
          border-radius: 0 !important;
          background: #ffffff !important;
          background-color: #ffffff !important;
          padding: 0 28px 0 0 !important;
          outline: 0 !important;
        }

        .owner-page .report-page .time-filter .filter-control,
        .manager-page .report-page .time-filter .filter-control {
          height: 38px !important;
          box-sizing: border-box !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          background-color: #ffffff !important;
          box-shadow: none !important;
          padding: 0 !important;
          position: relative !important;
          overflow: visible !important;
        }

        .owner-page .report-page .time-filter .filter-control svg,
        .manager-page .report-page .time-filter .filter-control svg {
          position: absolute !important;
          left: 13px !important;
          top: 50% !important;
          transform: translateY(-50%) !important;
          pointer-events: none !important;
          z-index: 1 !important;
        }

        .owner-page .report-page .time-filter .filter-select,
        .manager-page .report-page .time-filter .filter-select {
          height: 38px !important;
          box-sizing: border-box !important;
          border: 0 !important;
          background-color: transparent !important;
          padding-left: 39px !important;
          padding-right: 28px !important;
        }

        .owner-page :where(.filter-control > select, .filter-control > input, .filter-control > .filter-select, .filter-control > .filter-select-auto, .filter-control > .time-select),
        .manager-page :where(.filter-control > select, .filter-control > input, .filter-control > .filter-select, .filter-control > .filter-select-auto, .filter-control > .time-select) {
          border: 0 !important;
          border-radius: 0 !important;
          outline: 0 !important;
          box-shadow: none !important;
          background: transparent !important;
          background-color: transparent !important;
        }

        .owner-page .filter-control > input[type="search"],
        .manager-page .filter-control > input[type="search"],
        .owner-page .filter-control > input#item-filter,
        .manager-page .filter-control > input#item-filter {
          min-height: 36px !important;
          height: 36px !important;
          border: 0 !important;
          border-left: 0 !important;
          border-right: 0 !important;
          border-radius: 0 !important;
          outline: 0 !important;
          outline-offset: 0 !important;
          box-shadow: none !important;
          background: transparent !important;
          background-color: transparent !important;
          padding: 0 !important;
        }

        .owner-page :where(.filter-control:has(select)),
        .manager-page :where(.filter-control:has(select)) {
          padding-right: 10px !important;
        }

        .owner-page :where(select:hover, .filter-select:hover, .time-select:hover, .rows-select:hover, .export-select:hover, .field select:hover, .input-field select:hover),
        .manager-page :where(select:hover, .filter-select:hover, .time-select:hover, .rows-select:hover, .export-select:hover, .field select:hover, .input-field select:hover) {
          border-color: #c9d0d8 !important;
          background-color: #ffffff !important;
        }

        .owner-page :where(select:focus, .filter-select:focus, .time-select:focus, .rows-select:focus, .export-select:focus, .field select:focus, .input-field select:focus) ,
        .manager-page :where(select:focus, .filter-select:focus, .time-select:focus, .rows-select:focus, .export-select:focus, .field select:focus, .input-field select:focus) {
          border-color: #555555 !important;
          outline: 2px solid #dddddd !important;
          outline-offset: 2px !important;
          background-color: #ffffff !important;
          box-shadow: none !important;
        }

        .owner-page :where(.filter-control select:focus, .filter-control .filter-select:focus, .filter-control .time-select:focus),
        .manager-page :where(.filter-control select:focus, .filter-control .filter-select:focus, .filter-control .time-select:focus) {
          border: 0 !important;
          outline: 0 !important;
        }

        .owner-page :where(.table-footer, .table-pagination),
        .manager-page :where(.table-footer, .table-pagination) {
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: space-between !important;
          flex-wrap: wrap !important;
          gap: 14px 18px !important;
          min-height: 58px !important;
          padding: 12px 18px !important;
          border-top: 1px solid #eceff3 !important;
          color: #1f2933 !important;
          font-size: 0.88rem !important;
          font-weight: 700 !important;
        }

        .owner-page :where(.pager, .rows-control, .table-settings, .table-pagination-pager, .table-pagination-size),
        .manager-page :where(.pager, .rows-control, .table-settings, .table-pagination-pager, .table-pagination-size) {
          display: inline-flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex-wrap: nowrap !important;
          gap: 10px !important;
          width: auto !important;
          max-width: 100% !important;
          min-height: 38px !important;
          white-space: nowrap !important;
        }

        .owner-page :where(.rows-control, .table-settings, .table-pagination-size),
        .manager-page :where(.rows-control, .table-settings, .table-pagination-size) {
          margin-left: auto !important;
          padding-left: 12px !important;
        }

        .owner-page :where(.pager span, .rows-control span, .table-settings span, .table-pagination-pager span, .table-pagination-size span),
        .manager-page :where(.pager span, .rows-control span, .table-settings span, .table-pagination-pager span, .table-pagination-size span) {
          display: inline-flex !important;
          align-items: center !important;
          min-height: 38px !important;
          white-space: nowrap !important;
        }

        .owner-page :where(.pager button, .table-pagination-button),
        .manager-page :where(.pager button, .table-pagination-button) {
          width: auto !important;
          min-width: 88px !important;
          height: 38px !important;
          min-height: 38px !important;
          flex: 0 0 auto !important;
          padding: 0 14px !important;
          border: 1px solid #d6dbe1 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          color: #1f2933 !important;
          font-size: 0.88rem !important;
          font-weight: 700 !important;
          line-height: 1 !important;
          cursor: pointer !important;
          transition: background 160ms ease, border-color 160ms ease, color 160ms ease !important;
        }

        .owner-page :where(.pager button:hover:not(:disabled), .table-pagination-button:hover:not(:disabled)),
        .manager-page :where(.pager button:hover:not(:disabled), .table-pagination-button:hover:not(:disabled)) {
          background: #FFF1F3 !important;
          border-color: #c9d0d8 !important;
        }

        .owner-page :where(.pager button:focus-visible, .table-pagination-button:focus-visible),
        .manager-page :where(.pager button:focus-visible, .table-pagination-button:focus-visible) {
          outline: 2px solid #dddddd !important;
          outline-offset: 2px !important;
          border-color: #555555 !important;
        }

        .owner-page :where(.pager button:disabled, .table-pagination-button:disabled),
        .manager-page :where(.pager button:disabled, .table-pagination-button:disabled) {
          color: #697386 !important;
          cursor: not-allowed !important;
          opacity: 0.55 !important;
        }

        .owner-page .table-footer .pager button,
        .manager-page .table-footer .pager button,
        .owner-page .table-pagination .table-pagination-button,
        .manager-page .table-pagination .table-pagination-button {
          width: auto !important;
          min-width: 88px !important;
          height: 38px !important;
          min-height: 38px !important;
          flex: 0 0 auto !important;
          padding: 0 14px !important;
          border: 1px solid #d6dbe1 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          color: #1f2933 !important;
          font-size: 0.88rem !important;
          font-weight: 700 !important;
          line-height: 1 !important;
        }

        .owner-page .table-footer .pager button:hover:not(:disabled),
        .manager-page .table-footer .pager button:hover:not(:disabled),
        .owner-page .table-pagination .table-pagination-button:hover:not(:disabled),
        .manager-page .table-pagination .table-pagination-button:hover:not(:disabled) {
          background: #FFF1F3 !important;
          border-color: #c9d0d8 !important;
        }

        .owner-page .table-footer .pager button:disabled,
        .manager-page .table-footer .pager button:disabled,
        .owner-page .table-pagination .table-pagination-button:disabled,
        .manager-page .table-pagination .table-pagination-button:disabled {
          color: #697386 !important;
          cursor: not-allowed !important;
          opacity: 0.55 !important;
        }

        .owner-page :where(.small-input),
        .manager-page :where(.small-input) {
          width: 58px !important;
          min-width: 58px !important;
          height: 38px !important;
          min-height: 38px !important;
          flex: 0 0 58px !important;
        }

        .owner-page :where(.rows-select),
        .manager-page :where(.rows-select) {
          width: 92px !important;
          min-width: 92px !important;
          max-width: 92px !important;
          height: 38px !important;
          min-height: 38px !important;
          flex: 0 0 92px !important;
        }

        @media (max-width: 640px) {
          .owner-page :where(.table-footer, .table-pagination),
          .manager-page :where(.table-footer, .table-pagination) {
            flex-direction: row !important;
            align-items: center !important;
            justify-content: flex-start !important;
          }

          .owner-page :where(.rows-control, .table-settings, .table-pagination-size),
          .manager-page :where(.rows-control, .table-settings, .table-pagination-size) {
            margin-left: 0 !important;
            padding-left: 0 !important;
          }

          .owner-page :where(.filter-control, .date-control, select, .filter-select, .rows-select, .time-select, .export-select),
          .manager-page :where(.filter-control, .date-control, select, .filter-select, .rows-select, .time-select, .export-select) {
            width: 100% !important;
            max-width: none !important;
          }

          .owner-page :where(.rows-select),
          .manager-page :where(.rows-select) {
            width: 92px !important;
            min-width: 92px !important;
            max-width: 92px !important;
            flex: 0 0 92px !important;
          }

          .owner-page :where(.filter-control select, .filter-control .filter-select, .filter-control .time-select),
          .manager-page :where(.filter-control select, .filter-control .filter-select, .filter-control .time-select) {
            width: 100% !important;
            min-width: 0 !important;
          }
        }

        .owner-page :is(.filter-control, .date-control, .export-select, .rows-select, .filter-select, select),
        .manager-page :is(.filter-control, .date-control, .export-select, .rows-select, .filter-select, select),
        .owner-page :is(.filter-control select, .filter-control .filter-select, .filter-control .time-select),
        .manager-page :is(.filter-control select, .filter-control .filter-select, .filter-control .time-select) {
          background: #ffffff !important;
          background-color: #ffffff !important;
        }

        .owner-page :where(.filter-control.system-select-control),
        .manager-page :where(.filter-control.system-select-control) {
          position: relative !important;
          overflow: visible !important;
          z-index: 2000 !important;
        }

        .owner-page :where(.filter-control.system-select-control.system-select-open),
        .manager-page :where(.filter-control.system-select-control.system-select-open) {
          z-index: 10000 !important;
        }

        .owner-page :where(.page-toolbar, .page-topbar, .items-toolbar, .toolbar-actions, .table-header, .panel-header, .section-header, .export-header, .history-filters, .filter-row, .filter-group, .table-actions, .table-header-actions, .export-actions, .time-filter, .report-page, .report-toolbar, .summary-panel, .export-panel, .items-page, .redeem-page, .items-page .toolbar-group, .redeem-page .page-toolbar),
        .manager-page :where(.page-toolbar, .page-topbar, .items-toolbar, .toolbar-actions, .table-header, .panel-header, .section-header, .export-header, .history-filters, .filter-row, .filter-group, .table-actions, .table-header-actions, .export-actions, .time-filter, .report-page, .report-toolbar, .summary-panel, .export-panel, .items-page, .redeem-page, .items-page .toolbar-group, .redeem-page .page-toolbar) {
          overflow: visible !important;
        }

        .owner-page :where(.page-toolbar, .page-topbar, .items-toolbar, .toolbar-actions, .table-header, .panel-header, .section-header, .export-header, .history-filters, .filter-row, .filter-group, .table-actions, .table-header-actions, .export-actions, .time-filter, .report-toolbar, .items-page .toolbar-group, .redeem-page .page-toolbar),
        .manager-page :where(.page-toolbar, .page-topbar, .items-toolbar, .toolbar-actions, .table-header, .panel-header, .section-header, .export-header, .history-filters, .filter-row, .filter-group, .table-actions, .table-header-actions, .export-actions, .time-filter, .report-toolbar, .items-page .toolbar-group, .redeem-page .page-toolbar) {
          position: relative !important;
          z-index: 7000 !important;
        }

        .owner-page :where(.page-toolbar, .page-topbar, .items-toolbar, .toolbar-actions, .table-header, .panel-header, .section-header, .export-header, .history-filters, .filter-row, .filter-group, .table-actions, .table-header-actions, .export-actions, .time-filter, .report-toolbar, .items-page .toolbar-group, .redeem-page .page-toolbar):has(.system-select-open),
        .manager-page :where(.page-toolbar, .page-topbar, .items-toolbar, .toolbar-actions, .table-header, .panel-header, .section-header, .export-header, .history-filters, .filter-row, .filter-group, .table-actions, .table-header-actions, .export-actions, .time-filter, .report-toolbar, .items-page .toolbar-group, .redeem-page .page-toolbar):has(.system-select-open) {
          z-index: 11000 !important;
        }

        .owner-page .report-page .filter-row:has(.time-filter .filter-control.system-select-open),
        .manager-page .report-page .filter-row:has(.time-filter .filter-control.system-select-open) {
          position: relative !important;
          z-index: 15000 !important;
          overflow: visible !important;
        }

        .owner-page .report-page .filter-row:has(.time-filter .filter-control.system-select-open) > .time-filter,
        .manager-page .report-page .filter-row:has(.time-filter .filter-control.system-select-open) > .time-filter,
        .owner-page .report-page .time-filter:has(.filter-control.system-select-open),
        .manager-page .report-page .time-filter:has(.filter-control.system-select-open) {
          position: relative !important;
          z-index: 15050 !important;
          overflow: visible !important;
        }

        .owner-page :where(.table-panel:has(.filter-control.system-select-control), .panel:has(.filter-control.system-select-control), .summary-panel:has(.filter-control.system-select-control), .export-panel:has(.filter-control.system-select-control), .report-card:has(.filter-control.system-select-control), .card:has(.filter-control.system-select-control)),
        .manager-page :where(.table-panel:has(.filter-control.system-select-control), .panel:has(.filter-control.system-select-control), .summary-panel:has(.filter-control.system-select-control), .export-panel:has(.filter-control.system-select-control), .report-card:has(.filter-control.system-select-control), .card:has(.filter-control.system-select-control)) {
          overflow: visible !important;
        }

        .owner-page :where(.summary-panel, .export-panel),
        .manager-page :where(.summary-panel, .export-panel) {
          position: relative !important;
          z-index: 1 !important;
        }

        .owner-page :where(.filter-control.system-select-control > .system-select-button),
        .manager-page :where(.filter-control.system-select-control > .system-select-button) {
          width: auto !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          color: #111827 !important;
          overflow: hidden !important;
          text-overflow: clip !important;
        }

        .owner-page :where(.system-select-wrapper),
        .manager-page :where(.system-select-wrapper) {
          position: relative !important;
          display: inline-flex !important;
          align-items: center !important;
          flex: 0 1 auto !important;
        }

        .owner-page :where(.system-select-native),
        .manager-page :where(.system-select-native) {
          position: absolute !important;
          inset: 0 !important;
          width: 100% !important;
          height: 100% !important;
          opacity: 0 !important;
          visibility: hidden !important;
          pointer-events: none !important;
          border: 0 !important;
          outline: 0 !important;
          box-shadow: none !important;
          appearance: none !important;
          -webkit-appearance: none !important;
        }

        .owner-page :where(.system-select-button),
        .manager-page :where(.system-select-button) {
          min-height: 36px !important;
          height: 36px !important;
          border: 0 !important;
          outline: 0 !important;
          box-shadow: none !important;
          background: transparent !important;
          color: #20242a !important;
          cursor: pointer !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex: 1 1 0 !important;
          min-width: 0 !important;
          max-width: 100% !important;
          font: inherit !important;
          font-size: 0.88rem !important;
          font-weight: 700 !important;
          line-height: 1 !important;
          padding: 0 28px 0 0 !important;
          position: relative !important;
          text-align: left !important;
          white-space: nowrap !important;
          overflow: visible !important;
          text-overflow: clip !important;
          z-index: 1 !important;
        }

        .owner-page :where(.filter-control.system-select-control)::before,
        .owner-page :where(.filter-control.system-select-control)::after,
        .manager-page :where(.filter-control.system-select-control)::before,
        .manager-page :where(.filter-control.system-select-control)::after,
        .owner-page :where(.system-export-wrapper)::before,
        .owner-page :where(.system-export-wrapper)::after,
        .manager-page :where(.system-export-wrapper)::before,
        .manager-page :where(.system-export-wrapper)::after {
          content: none !important;
          display: none !important;
        }

        .owner-page :where(.filter-control.system-select-control > .system-select-button),
        .manager-page :where(.filter-control.system-select-control > .system-select-button),
        .owner-page :where(.system-export-wrapper > .system-select-button),
        .manager-page :where(.system-export-wrapper > .system-select-button) {
          background-image: none !important;
          appearance: none !important;
          -webkit-appearance: none !important;
        }

        .owner-page :where(.system-export-wrapper .system-select-button),
        .manager-page :where(.system-export-wrapper .system-select-button) {
          width: 108px !important;
          min-width: 108px !important;
          min-height: 38px !important;
          height: 38px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          padding: 0 34px 0 14px !important;
        }

        .owner-page :where(.system-select-button)::after,
        .manager-page :where(.system-select-button)::after {
          content: "" !important;
          position: absolute !important;
          right: 8px !important;
          top: 50% !important;
          width: 8px !important;
          height: 8px !important;
          border-right: 2px solid #20242a !important;
          border-bottom: 2px solid #20242a !important;
          transform: translateY(-65%) rotate(45deg) !important;
        }

        .owner-page .history-page :where(.filter-control.system-select-control > .system-select-button),
        .manager-page .history-page :where(.filter-control.system-select-control > .system-select-button),
        .manager-page .history-page :where(.history-select-button) {
          align-items: center !important;
          box-sizing: border-box !important;
          display: inline-flex !important;
          height: 36px !important;
          justify-content: flex-start !important;
          line-height: 1 !important;
          min-height: 36px !important;
          overflow: hidden !important;
          padding: 0 34px 0 0 !important;
          position: relative !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }

        .owner-page .history-page :where(.filter-control.system-select-control > .system-select-button)::after,
        .manager-page .history-page :where(.filter-control.system-select-control > .system-select-button)::after,
        .manager-page .history-page :where(.history-select-button)::after {
          right: 13px !important;
          top: 50% !important;
          transform: translateY(-50%) rotate(45deg) !important;
        }

        .owner-page :where(.filter-control.system-select-control > svg + .system-select-native + .system-select-button),
        .manager-page :where(.filter-control.system-select-control > svg + .system-select-native + .system-select-button) {
          border-left: 0 !important;
          margin-left: 0 !important;
        }

        @media (min-width: 761px) and (max-width: 1366px) and (orientation: portrait) {
          .manager-page .manager-profile-toolbar-host .filter-control.system-select-control {
            min-width: 132px !important;
          }

          .manager-page .manager-profile-toolbar-host .filter-control.system-select-control > .system-select-button {
            padding-right: 38px !important;
            width: 100% !important;
          }

          .manager-page .manager-profile-toolbar-host .filter-control.system-select-control > .system-select-button::after {
            right: 14px !important;
          }
        }

        .owner-page :where(.system-export-wrapper .system-select-button)::after,
        .manager-page :where(.system-export-wrapper .system-select-button)::after {
          right: 13px !important;
        }

        .owner-page :where(.system-select-menu),
        .manager-page :where(.system-select-menu) {
          position: absolute !important;
          top: calc(100% + 4px) !important;
          left: -1px !important;
          z-index: 10001 !important;
          display: none !important;
          min-width: calc(100% + 2px) !important;
          width: calc(100% + 2px) !important;
          max-width: calc(100% + 2px) !important;
          max-height: min(320px, calc(100vh - 160px)) !important;
          box-sizing: border-box !important;
          border: 1px solid #d1d5db !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          box-shadow: 0 4px 10px rgba(17, 24, 39, 0.12) !important;
          padding: 4px 0 !important;
          outline: 0 !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          overscroll-behavior: contain !important;
        }

        .owner-page :where(.system-select-open > .system-select-menu),
        .manager-page :where(.system-select-open > .system-select-menu) {
          display: grid !important;
        }

        .owner-page :where(.system-select-option),
        .manager-page :where(.system-select-option) {
          min-height: 24px !important;
          width: 100% !important;
          box-sizing: border-box !important;
          border: 0 !important;
          background: #ffffff !important;
          color: #111827 !important;
          cursor: pointer !important;
          font: inherit !important;
          font-size: 0.88rem !important;
          font-weight: 400 !important;
          line-height: 1.25 !important;
          padding: 10px 12px !important;
          text-align: left !important;
          white-space: nowrap !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }

        .owner-page :where(.filter-control .system-select-option),
        .manager-page :where(.filter-control .system-select-option) {
          padding-left: 12px !important;
          padding-right: 12px !important;
        }

        .owner-page :where(.system-select-option:hover),
        .manager-page :where(.system-select-option:hover) {
          background: #f3f5f7 !important;
          color: #111827 !important;
        }

        .owner-page :where(.system-select-option.is-selected),
        .manager-page :where(.system-select-option.is-selected) {
          background: #ffffff !important;
          color: #111827 !important;
          font-weight: 400 !important;
        }

        .owner-page :where(.filter-control:has(#employee-filter) .system-select-menu, .filter-control:has(#cashier-filter) .system-select-menu),
        .manager-page :where(.filter-control:has(#employee-filter) .system-select-menu, .filter-control:has(#cashier-filter) .system-select-menu) {
          box-sizing: border-box !important;
          max-height: min(320px, calc(100vh - 160px)) !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          border: 1px solid #d1d5db !important;
          border-radius: 6px !important;
          background: #ffffff !important;
        }

        .owner-page .filter-control.system-select-control:has(#employee-filter) > .system-select-menu,
        .owner-page .filter-control.system-select-control:has(#cashier-filter) > .system-select-menu,
        .manager-page .filter-control.system-select-control:has(#employee-filter) > .system-select-menu,
        .manager-page .filter-control.system-select-control:has(#cashier-filter) > .system-select-menu {
          max-height: min(320px, calc(100vh - 160px)) !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
        }

        .owner-page :where(.filter-control:has(#employee-filter) .system-select-option, .filter-control:has(#cashier-filter) .system-select-option),
        .manager-page :where(.filter-control:has(#employee-filter) .system-select-option, .filter-control:has(#cashier-filter) .system-select-option) {
          box-sizing: border-box !important;
          padding: 10px 12px !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }

        .owner-page :where(input[type="search"], .search-field input),
        .manager-page :where(input[type="search"], .search-field input) {
          border: 0 !important;
          outline: 0 !important;
          box-shadow: none !important;
          background-color: transparent !important;
        }

        .owner-page .search-field,
        .manager-page .search-field {
          min-width: 260px !important;
          width: auto !important;
          max-width: 100% !important;
          min-height: 38px !important;
          height: 38px !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          gap: 9px !important;
          padding: 0 12px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          color: #20242a !important;
          box-shadow: none !important;
          cursor: text !important;
          flex: 0 1 260px !important;
          margin: 0 !important;
        }

        .owner-page .search-field:hover,
        .manager-page .search-field:hover {
          border-color: #c9d0d8 !important;
          background: #ffffff !important;
        }

        .owner-page .search-field:focus-within,
        .manager-page .search-field:focus-within {
          border-color: #555555 !important;
          outline: 2px solid #dddddd !important;
          outline-offset: 2px !important;
          background: #ffffff !important;
        }

        .owner-page .search-field svg,
        .manager-page .search-field svg {
          width: 18px !important;
          height: 18px !important;
          flex: 0 0 18px !important;
          color: #667085 !important;
          fill: none !important;
          stroke: currentColor !important;
          stroke-width: 2 !important;
          stroke-linecap: round !important;
          stroke-linejoin: round !important;
        }

        .owner-page .search-field:not(:has(svg))::before,
        .manager-page .search-field:not(:has(svg))::before {
          content: "" !important;
          width: 18px !important;
          height: 18px !important;
          flex: 0 0 18px !important;
          background: #667085 !important;
          -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3Cpath d='M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z'/%3E%3C/svg%3E") center / contain no-repeat !important;
          mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3Cpath d='M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z'/%3E%3C/svg%3E") center / contain no-repeat !important;
        }

        .owner-page .search-field input,
        .manager-page .search-field input {
          width: 200px !important;
          min-width: 0 !important;
          height: 36px !important;
          min-height: 0 !important;
          padding: 0 !important;
          border: 0 !important;
          border-radius: 0 !important;
          outline: 0 !important;
          background: transparent !important;
          color: #111827 !important;
          font: inherit !important;
          font-size: 0.88rem !important;
          font-weight: 600 !important;
          line-height: 1.2 !important;
          box-shadow: none !important;
        }

        .owner-page .search-field input::placeholder,
        .manager-page .search-field input::placeholder {
          color: #8a94a3 !important;
          opacity: 1 !important;
        }

        .owner-page input[type="search"]:not(.search-field input),
        .manager-page input[type="search"]:not(.search-field input) {
          min-height: 38px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          padding: 0 12px !important;
          background: #ffffff !important;
          color: #111827 !important;
          font: inherit !important;
          font-size: 0.88rem !important;
          font-weight: 600 !important;
          box-shadow: none !important;
        }

        .owner-page input[type="search"]:not(.search-field input):hover,
        .manager-page input[type="search"]:not(.search-field input):hover {
          border-color: #c9d0d8 !important;
        }

        .owner-page input[type="search"]:not(.search-field input):focus,
        .manager-page input[type="search"]:not(.search-field input):focus {
          border-color: #555555 !important;
          outline: 2px solid #dddddd !important;
          outline-offset: 2px !important;
          box-shadow: none !important;
        }

        .owner-page :where(.filter-control > select, .filter-control > input, .filter-control > .filter-select, .filter-control > .filter-select-auto, .filter-control > .time-select),
        .manager-page :where(.filter-control > select, .filter-control > input, .filter-control > .filter-select, .filter-control > .filter-select-auto, .filter-control > .time-select) {
          border: 0 !important;
          border-radius: 0 !important;
          outline: 0 !important;
          outline-offset: 0 !important;
          box-shadow: none !important;
          background: transparent !important;
          background-color: transparent !important;
        }

        .owner-page :where(.page-toolbar, .page-topbar) > .page-title,
        .manager-page :where(.page-toolbar, .page-topbar) > .page-title {
          display: none !important;
        }

        .owner-page :where(.page-toolbar, .page-topbar):has(> .page-title),
        .manager-page :where(.page-toolbar, .page-topbar):has(> .page-title) {
          justify-content: flex-end !important;
        }

        .owner-page :where(.page-toolbar, .page-topbar):has(> .page-title:only-child),
        .manager-page :where(.page-toolbar, .page-topbar):has(> .page-title:only-child) {
          display: none !important;
        }

        .owner-page .redeem-page > .page-toolbar,
        .manager-page .redeem-page > .page-toolbar {
          justify-content: flex-start !important;
        }

        .owner-page .redeem-page > .page-toolbar > .filter-row,
        .manager-page .redeem-page > .page-toolbar > .filter-row {
          margin-left: 0 !important;
          margin-right: auto !important;
          justify-content: flex-start !important;
        }

        .owner-page .system-add-button,
        .manager-page .system-add-button {
          min-height: 34px !important;
          height: 34px !important;
          min-width: max-content !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 8px !important;
          padding: 0 12px !important;
          border: 1px solid #20242a !important;
          border-radius: 6px !important;
          background: #20242a !important;
          color: #ffffff !important;
          font: inherit !important;
          font-size: 0.8125rem !important;
          font-weight: 800 !important;
          line-height: 1 !important;
          box-shadow: none !important;
          white-space: nowrap !important;
          cursor: pointer !important;
          flex: 0 0 auto !important;
        }

        .owner-page .discount-page .add-discount-button.system-add-button,
        .manager-page .discount-page .add-discount-button.system-add-button,
        .owner-page .redeemable-page button.primary-button[data-open-redeemable-modal],
        .manager-page .redeemable-page button.primary-button[data-open-redeemable-modal],
        .owner-page .counts-page .add-count-button.system-add-button,
        .manager-page .counts-page .add-count-button.system-add-button,
        .manager-page .count-audit-page .add-count-button.system-add-button,
        .owner-page .suppliers-page .add-supplier-button.system-add-button,
        .manager-page .suppliers-page .add-supplier-button.system-add-button,
        .owner-page .suppliers-page .add-supplier-empty-button.system-add-button,
        .manager-page .suppliers-page .add-supplier-empty-button.system-add-button {
          font-weight: 400 !important;
        }

        .owner-page .system-add-button:hover,
        .manager-page .system-add-button:hover {
          background: #111827 !important;
          border-color: #111827 !important;
          color: #ffffff !important;
        }

        .owner-page .system-add-button::before,
        .manager-page .system-add-button::before {
          content: "+" !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          width: 16px !important;
          height: 16px !important;
          font-size: 1.05rem !important;
          font-weight: 400 !important;
          line-height: 1 !important;
          color: currentColor !important;
        }

        .owner-page .system-add-button > svg:first-child,
        .manager-page .system-add-button > svg:first-child {
          display: none !important;
        }

        .manager-page .suppliers-page .add-supplier-button.system-add-button::before {
          content: none !important;
          display: none !important;
        }

        .manager-page .suppliers-page .add-supplier-button.system-add-button > svg:first-child {
          display: block !important;
          flex: 0 0 18px !important;
          height: 18px !important;
          width: 18px !important;
        }

        @media (min-width: 721px) and (max-width: 1366px) {
          .owner-page .system-add-button,
          .manager-page .system-add-button,
          .owner-page :where(.toolbar-actions, .history-actions, .table-header-actions, .discount-actions, .table-actions, .table-action-right, .panel-header) > :where(.primary-button[class*="add"], button.primary-button[data-add], button.primary-button[data-open]),
          .manager-page :where(.toolbar-actions, .history-actions, .table-header-actions, .discount-actions, .table-actions, .table-action-right, .panel-header) > :where(.primary-button[class*="add"], button.primary-button[data-add], button.primary-button[data-open]),
          .owner-page :is(.add-item-button, .add-category-button, .add-supplier-button, .add-supplier-empty-button, .add-po-button, .add-po-empty-button, .add-count-button, .add-adjust-button, .add-transfer-button, .add-redeem-button, .primary-button[data-add-store], .primary-button[data-add-branch], .primary-button[data-add-employee], .primary-button[data-open-redeemable-modal]),
          .manager-page :is(.add-item-button, .add-category-button, .add-supplier-button, .add-supplier-empty-button, .add-po-button, .add-po-empty-button, .add-count-button, .add-adjust-button, .add-transfer-button, .add-redeem-button, .primary-button[data-add-store], .primary-button[data-add-branch], .primary-button[data-add-employee], .primary-button[data-open-redeemable-modal]) {
            min-height: 32px !important;
            height: 32px !important;
            min-width: max-content !important;
            width: auto !important;
            padding: 0 10px !important;
            font-size: 0.78rem !important;
            font-weight: 400 !important;
            line-height: 1 !important;
            white-space: nowrap !important;
            flex: 0 0 auto !important;
          }
        }

        .owner-page .po-page,
        .manager-page .po-page {
          gap: 18px !important;
        }

        .owner-page .po-page .panel-header,
        .manager-page .po-page .panel-header {
          min-height: 58px !important;
          align-items: center !important;
          gap: 12px !important;
        }

        .owner-page .po-page .table-header-actions,
        .manager-page .po-page .table-header-actions {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-end !important;
          gap: 10px !important;
          flex-wrap: wrap !important;
          margin-left: auto !important;
        }

        .owner-page .po-page .add-po-button,
        .owner-page .po-page .add-po-button.system-add-button,
        .manager-page .po-page .add-po-button,
        .manager-page .po-page .add-po-button.system-add-button {
          min-height: 38px !important;
          height: 38px !important;
          margin: 0 !important;
          padding: 0 14px !important;
          gap: 8px !important;
          border-radius: 6px !important;
          line-height: 1 !important;
          white-space: nowrap !important;
        }

        .owner-page .po-page .search-field,
        .manager-page .po-page .search-field {
          min-height: 38px !important;
          height: 38px !important;
          margin: 0 !important;
        }

        .owner-page .history-page .history-filters.owner-profile-toolbar-host,
        .manager-page .history-page .history-filters.manager-profile-toolbar-host {
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex-wrap: nowrap !important;
          gap: 12px !important;
          width: 100% !important;
          padding-top: 8px !important;
          overflow: visible !important;
        }

        .owner-page .history-page .history-filters.owner-profile-toolbar-host > .filter-group,
        .manager-page .history-page .history-filters.manager-profile-toolbar-host > .filter-group {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex-wrap: wrap !important;
          flex: 1 1 auto !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .history-page .history-filters.owner-profile-toolbar-host .date-range,
        .owner-page .history-page .history-filters.owner-profile-toolbar-host .date-picker,
        .owner-page .history-page .history-filters.owner-profile-toolbar-host .filter-control,
        .manager-page .history-page .history-filters.manager-profile-toolbar-host .date-range,
        .manager-page .history-page .history-filters.manager-profile-toolbar-host .date-picker,
        .manager-page .history-page .history-filters.manager-profile-toolbar-host .filter-control {
          flex: 0 0 auto !important;
        }

        .owner-page .history-page .history-filters.owner-profile-toolbar-host > .owner-user-card,
        .manager-page .history-page .history-filters.manager-profile-toolbar-host > .manager-user-card {
          flex: 0 0 auto !important;
          margin-left: auto !important;
          margin-right: 0 !important;
          margin-bottom: 0 !important;
        }

        .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host,
        .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host {
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex-wrap: nowrap !important;
          gap: 12px !important;
          width: 100% !important;
          padding-top: 8px !important;
          overflow: visible !important;
        }

        .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host > .filter-group,
        .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host > .filter-group {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex-wrap: wrap !important;
          flex: 1 1 auto !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host .date-range,
        .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host .date-picker,
        .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host .filter-control,
        .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host .date-range,
        .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host .date-picker,
        .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host .filter-control {
          flex: 0 0 auto !important;
        }

        .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host > .owner-user-card,
        .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host > .manager-user-card {
          flex: 0 0 auto !important;
          margin-left: auto !important;
          margin-right: 0 !important;
          margin-bottom: 0 !important;
        }

        .owner-page .transfer-orders-page,
        .manager-page .transfer-orders-page {
          gap: 18px !important;
        }

        .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host,
        .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host {
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex-wrap: nowrap !important;
          gap: 12px !important;
          width: 100% !important;
          padding-top: 8px !important;
          overflow: visible !important;
        }

        .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host > .filter-group,
        .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host > .filter-group {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex-wrap: wrap !important;
          flex: 1 1 auto !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host .date-range,
        .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host .date-picker,
        .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host .filter-control,
        .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host .date-range,
        .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host .date-picker,
        .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host .filter-control {
          flex: 0 0 auto !important;
        }

        .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host > .owner-user-card,
        .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host > .manager-user-card {
          flex: 0 0 auto !important;
          margin-left: auto !important;
          margin-right: 0 !important;
          margin-bottom: 0 !important;
        }

        .owner-page.owner-page .owner-profile-toolbar-host.owner-profile-toolbar-host > .owner-notification-shell.owner-notification-shell,
        .manager-page.manager-page .manager-profile-toolbar-host.manager-profile-toolbar-host > .manager-notification-shell.manager-notification-shell {
          display: inline-flex !important;
          align-self: center !important;
          margin-left: auto !important;
          margin-right: 0 !important;
          margin-bottom: 0 !important;
          padding: 0 !important;
          transform: none !important;
          flex: 0 0 auto !important;
        }

        .owner-page.owner-page .owner-profile-toolbar-host.owner-profile-toolbar-host > .owner-notification-shell.owner-notification-shell + .owner-user-card.owner-user-card,
        .manager-page.manager-page .manager-profile-toolbar-host.manager-profile-toolbar-host > .manager-notification-shell.manager-notification-shell + .manager-user-card.manager-user-card {
          margin-left: 0 !important;
        }

        @media (min-width: 761px) {
          .owner-page .owner-profile-toolbar-host:has(.owner-notification-dropdown:not([hidden])),
          .owner-page .owner-profile-toolbar-host:has(.owner-profile-dropdown:not([hidden])),
          .manager-page .manager-profile-toolbar-host:has(.manager-notification-dropdown:not([hidden])),
          .manager-page .manager-profile-toolbar-host:has(.manager-profile-dropdown:not([hidden])) {
            position: relative !important;
            overflow: visible !important;
            z-index: 18000 !important;
          }

          .owner-page .owner-profile-toolbar-host > .owner-notification-shell,
          .owner-page .owner-profile-toolbar-host > .owner-user-card,
          .manager-page .manager-profile-toolbar-host > .manager-notification-shell,
          .manager-page .manager-profile-toolbar-host > .manager-user-card {
            position: relative !important;
            z-index: 18001 !important;
          }

          .owner-page .owner-profile-toolbar-host .owner-notification-dropdown,
          .owner-page .owner-profile-toolbar-host .owner-profile-dropdown,
          .manager-page .manager-profile-toolbar-host .manager-notification-dropdown,
          .manager-page .manager-profile-toolbar-host .manager-profile-dropdown {
            z-index: 18002 !important;
          }
        }

        .owner-page :where(.toolbar-actions, .table-header-actions, .discount-actions, .table-actions, .panel-header) > .system-add-button + .search-field,
        .manager-page :where(.toolbar-actions, .table-header-actions, .discount-actions, .table-actions, .panel-header) > .system-add-button + .search-field {
          margin-left: 0 !important;
        }

        @media (max-width: 900px) {
          .owner-page .search-field,
          .manager-page .search-field {
            flex: 1 1 260px !important;
            width: auto !important;
          }

          .owner-page .history-page .history-filters.owner-profile-toolbar-host,
          .manager-page .history-page .history-filters.manager-profile-toolbar-host {
            flex-direction: row !important;
            flex-wrap: wrap !important;
            align-items: center !important;
          }

          .owner-page .history-page .history-filters.owner-profile-toolbar-host > .filter-group,
          .manager-page .history-page .history-filters.manager-profile-toolbar-host > .filter-group {
            order: 2 !important;
            flex: 1 0 100% !important;
            width: 100% !important;
          }

          .owner-page .history-page .history-filters.owner-profile-toolbar-host > .owner-user-card,
          .manager-page .history-page .history-filters.manager-profile-toolbar-host > .manager-user-card {
            order: 1 !important;
            margin-left: auto !important;
          }

          .owner-page .po-page :where(.history-filters, .filter-group, .po-filters, .table-header-actions),
          .manager-page .po-page :where(.history-filters, .filter-group, .po-filters, .table-header-actions) {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            min-height: 0 !important;
          }

          .owner-page .po-page :where([data-po-content]),
          .manager-page .po-page :where([data-po-content]) {
            margin-top: 0 !important;
            min-height: 0 !important;
          }

          .owner-page .po-page :where(.panel-header),
          .manager-page .po-page :where(.panel-header) {
            gap: 12px !important;
            padding-bottom: 12px !important;
          }

          .owner-page .po-page :where(.table-header-actions),
          .manager-page .po-page :where(.table-header-actions) {
            margin-left: 0 !important;
          }

          .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host,
          .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host {
            flex-wrap: wrap !important;
          }

          .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host > .filter-group,
          .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host > .filter-group {
            order: 2 !important;
            flex: 1 0 100% !important;
            width: 100% !important;
          }

          .owner-page .po-page .po-filters-bar.owner-profile-toolbar-host > .owner-user-card,
          .manager-page .po-page .po-filters-bar.manager-profile-toolbar-host > .manager-user-card {
            order: 1 !important;
            margin-left: auto !important;
          }

          .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host,
          .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host {
            flex-wrap: wrap !important;
          }

          .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host > .filter-group,
          .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host > .filter-group {
            order: 2 !important;
            flex: 1 0 100% !important;
            width: 100% !important;
          }

          .owner-page .transfer-orders-page .po-filters-bar.owner-profile-toolbar-host > .owner-user-card,
          .manager-page .transfer-orders-page .po-filters-bar.manager-profile-toolbar-host > .manager-user-card {
            order: 1 !important;
            margin-left: auto !important;
          }

          .owner-page.owner-page .owner-profile-toolbar-host.owner-profile-toolbar-host > .owner-notification-shell.owner-notification-shell,
          .manager-page.manager-page .manager-profile-toolbar-host.manager-profile-toolbar-host > .manager-notification-shell.manager-notification-shell {
            order: 1 !important;
            margin-left: auto !important;
          }

          .owner-page.owner-page .owner-profile-toolbar-host.owner-profile-toolbar-host > .owner-notification-shell.owner-notification-shell + .owner-user-card.owner-user-card,
          .manager-page.manager-page .manager-profile-toolbar-host.manager-profile-toolbar-host > .manager-notification-shell.manager-notification-shell + .manager-user-card.manager-user-card {
            order: 1 !important;
            margin-left: 0 !important;
          }

          .owner-page .transfer-orders-page :where(.history-filters, .filter-group, .transfer-filters, .po-filters, .transfer-toolbar-actions),
          .manager-page .transfer-orders-page :where(.history-filters, .filter-group, .transfer-filters, .po-filters, .transfer-toolbar-actions) {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            min-height: 0 !important;
          }

          .owner-page .transfer-orders-page :where(.search-field),
          .manager-page .transfer-orders-page :where(.search-field) {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            height: 38px !important;
            min-height: 38px !important;
            flex: 0 0 auto !important;
          }

          .owner-page .transfer-orders-page :where(.search-field input),
          .manager-page .transfer-orders-page :where(.search-field input) {
            width: 100% !important;
            min-width: 0 !important;
            height: 36px !important;
            min-height: 0 !important;
            flex: 1 1 auto !important;
          }

          .owner-page .transfer-orders-page :where(.panel-header),
          .manager-page .transfer-orders-page :where(.panel-header) {
            gap: 12px !important;
            padding-bottom: 12px !important;
          }

          .owner-page .transfer-orders-page :where(.table-wrap),
          .manager-page .transfer-orders-page :where(.table-wrap) {
            margin-top: 10px !important;
          }

          .owner-page .adjust-page :where(.history-filters, .filter-group, .adjust-header-filters, .po-filters),
          .manager-page .adjust-page :where(.history-filters, .filter-group, .adjust-header-filters, .po-filters) {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            min-height: 0 !important;
          }

          .owner-page .adjust-page :where(.filter-control),
          .manager-page .adjust-page :where(.filter-control) {
            height: 38px !important;
            min-height: 38px !important;
            flex: 0 0 auto !important;
          }

          .owner-page .adjust-page :where(.search-field),
          .manager-page .adjust-page :where(.search-field) {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            height: 38px !important;
            min-height: 38px !important;
            flex: 0 0 auto !important;
          }

          .owner-page .adjust-page :where(.search-field input),
          .manager-page .adjust-page :where(.search-field input) {
            width: 100% !important;
            min-width: 0 !important;
            height: 36px !important;
            min-height: 0 !important;
            flex: 1 1 auto !important;
          }

          .owner-page .adjust-page :where(.panel-header),
          .manager-page .adjust-page :where(.panel-header) {
            gap: 12px !important;
            padding-bottom: 12px !important;
          }

          .owner-page .history-page :where(.export-header, .export-actions),
          .manager-page .history-page :where(.export-header, .export-actions) {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            min-height: 0 !important;
          }

          .owner-page .history-page .filter-group,
          .manager-page .history-page .filter-group,
          .owner-page .history-page .filter-control,
          .manager-page .history-page .filter-control,
          .owner-page .history-page .filter-control.system-select-control,
          .manager-page .history-page .filter-control.system-select-control {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            max-width: 100% !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .history-page .filter-control select,
          .manager-page .history-page .filter-control select,
          .owner-page .history-page .system-select-native,
          .manager-page .history-page .system-select-native,
          .owner-page .history-page .system-select-button,
          .manager-page .history-page .system-select-button {
            flex: 1 1 auto !important;
            max-width: 100% !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .history-page .system-select-menu,
          .manager-page .history-page .system-select-menu {
            max-width: calc(100% + 2px) !important;
            min-width: calc(100% + 2px) !important;
            width: calc(100% + 2px) !important;
          }

          .owner-page .history-page .search-field,
          .manager-page .history-page .search-field {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            height: 38px !important;
            min-height: 38px !important;
            max-height: 38px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .history-page .search-field input,
          .manager-page .history-page .search-field input {
            flex: 1 1 auto !important;
            height: 36px !important;
            min-height: 0 !important;
            max-height: 36px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .employees-page .filter-row,
          .manager-page .employees-page .filter-row,
          .owner-page .employees-page .filter-control,
          .manager-page .employees-page .filter-control,
          .owner-page .employees-page .filter-control.system-select-control,
          .manager-page .employees-page .filter-control.system-select-control {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            max-width: 100% !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .employees-page .filter-control select,
          .manager-page .employees-page .filter-control select,
          .owner-page .employees-page .system-select-native,
          .manager-page .employees-page .system-select-native,
          .owner-page .employees-page .system-select-button,
          .manager-page .employees-page .system-select-button {
            flex: 1 1 auto !important;
            max-width: 100% !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .employees-page .system-select-menu,
          .manager-page .employees-page .system-select-menu {
            max-width: calc(100% + 2px) !important;
            min-width: calc(100% + 2px) !important;
            width: calc(100% + 2px) !important;
          }

          .owner-page .employees-page .search-field,
          .manager-page .employees-page .search-field {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            height: 38px !important;
            min-height: 38px !important;
            max-height: 38px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .employees-page .search-field input,
          .manager-page .employees-page .search-field input {
            flex: 1 1 auto !important;
            height: 36px !important;
            min-height: 0 !important;
            max-height: 36px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .employees-page .row-actions,
          .manager-page .employees-page .row-actions {
            align-items: stretch !important;
            display: grid !important;
            gap: 8px !important;
            grid-template-columns: 1fr !important;
            justify-content: stretch !important;
            width: 100% !important;
          }

          .owner-page .employees-page .row-actions .text-button,
          .manager-page .employees-page .row-actions .text-button {
            border: 1px solid #d8dde3 !important;
            border-radius: 6px !important;
            display: inline-flex !important;
            justify-content: center !important;
            min-width: 0 !important;
            padding: 0 12px !important;
            white-space: nowrap !important;
            width: 100% !important;
          }

          .owner-page .employees-page .row-actions .text-button.delete,
          .manager-page .employees-page .row-actions .text-button.delete {
            border-color: #f1a6a6 !important;
            background: #fffafa !important;
          }

          .owner-page .customers-page .search-field,
          .manager-page .customers-page .search-field {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            height: 38px !important;
            min-height: 38px !important;
            max-height: 38px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .customers-page .search-field input,
          .manager-page .customers-page .search-field input {
            flex: 1 1 auto !important;
            height: 36px !important;
            min-height: 0 !important;
            max-height: 36px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .customers-page .table-footer,
          .manager-page .customers-page .table-footer {
            align-items: center !important;
            flex-direction: row !important;
            gap: 12px !important;
            justify-content: flex-start !important;
          }

          .owner-page .customers-page .pager,
          .manager-page .customers-page .pager {
            display: inline-flex !important;
            align-items: center !important;
            gap: 10px !important;
            width: auto !important;
          }

          .owner-page .customers-page .pager .small-input,
          .manager-page .customers-page .pager .small-input {
            border: 1px solid #d8dde3 !important;
            border-radius: 6px !important;
            height: 38px !important;
            min-height: 38px !important;
            min-width: 58px !important;
            padding: 0 10px !important;
            text-align: center !important;
            width: 58px !important;
          }

          .owner-page .customers-page .pager button,
          .manager-page .customers-page .pager button {
            height: 38px !important;
            min-height: 38px !important;
            min-width: 88px !important;
            padding: 0 14px !important;
            width: auto !important;
          }

          .owner-page .customers-page .pager span,
          .manager-page .customers-page .pager span,
          .owner-page .customers-page .rows-control span,
          .manager-page .customers-page .rows-control span {
            color: #20242a !important;
            font-weight: 800 !important;
          }

          .owner-page .customers-page .page-summary,
          .manager-page .customers-page .page-summary {
            display: inline-flex !important;
            min-height: 38px !important;
            width: auto !important;
          }

          .owner-page .customers-page .rows-control,
          .manager-page .customers-page .rows-control {
            gap: 10px !important;
            justify-content: flex-start !important;
            margin-left: 0 !important;
            padding-left: 0 !important;
            width: 100% !important;
          }

          .owner-page .customers-page .rows-select,
          .manager-page .customers-page .rows-select {
            height: 38px !important;
            min-height: 38px !important;
            width: 92px !important;
          }

          .owner-page .store-page .table-header,
          .manager-page .store-page .table-header {
            align-items: stretch !important;
            flex-direction: column !important;
            gap: 12px !important;
          }

          .owner-page .store-page .table-header-actions,
          .manager-page .store-page .table-header-actions {
            align-items: stretch !important;
            flex: 0 0 auto !important;
            flex-direction: column !important;
            gap: 10px !important;
            margin-left: 0 !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .store-page .table-header-actions .primary-button,
          .manager-page .store-page .table-header-actions .primary-button,
          .owner-page .store-page .table-header-actions .search-field,
          .manager-page .store-page .table-header-actions .search-field {
            flex: 0 0 auto !important;
            max-width: 100% !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .store-page .search-field,
          .manager-page .store-page .search-field {
            height: 38px !important;
            min-height: 38px !important;
            max-height: 38px !important;
          }

          .owner-page .store-page .search-field input,
          .manager-page .store-page .search-field input {
            flex: 1 1 auto !important;
            height: 36px !important;
            min-height: 0 !important;
            max-height: 36px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .suppliers-page :where([data-supplier-content], .supplier-controls, .filter-row, .supplier-filter-toolbar, .supplier-filter-group, .history-filters, .filter-group, .table-actions, .table-action-right),
          .manager-page .suppliers-page :where([data-supplier-content], .supplier-controls, .filter-row, .supplier-filter-toolbar, .supplier-filter-group, .history-filters, .filter-group, .table-actions, .table-action-right) {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            min-height: 0 !important;
          }

          .owner-page .suppliers-page :where(.supplier-controls, .filter-row, .supplier-filter-toolbar, .supplier-filter-group, .history-filters, .filter-group, .table-actions, .table-action-right),
          .manager-page .suppliers-page :where(.supplier-controls, .filter-row, .supplier-filter-toolbar, .supplier-filter-group, .history-filters, .filter-group, .table-actions, .table-action-right) {
            align-items: stretch !important;
            flex-direction: column !important;
            gap: 10px !important;
            width: 100% !important;
          }

          .owner-page .suppliers-page :where(.filter-control, .filter-control.system-select-control, .filter-control select, .system-select-native, .system-select-button, .date-range, .date-picker, .date-range-button, .primary-button, .secondary-button, .danger-button, .search-field, .search-field input),
          .manager-page .suppliers-page :where(.filter-control, .filter-control.system-select-control, .filter-control select, .system-select-native, .system-select-button, .date-range, .date-picker, .date-range-button, .primary-button, .secondary-button, .danger-button, .search-field, .search-field input) {
            max-width: 100% !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .suppliers-page .search-field,
          .manager-page .suppliers-page .search-field {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            height: 38px !important;
            min-height: 38px !important;
            max-height: 38px !important;
          }

          .owner-page .suppliers-page .search-field input,
          .manager-page .suppliers-page .search-field input {
            flex: 1 1 auto !important;
            height: 36px !important;
            min-height: 0 !important;
            max-height: 36px !important;
          }

          .owner-page .counts-page :where(.page-toolbar, .filter-row, .table-header-actions, .panel-header),
          .manager-page .counts-page :where(.page-toolbar, .filter-row, .table-header-actions, .panel-header) {
            flex: 0 0 auto !important;
            flex-basis: auto !important;
            min-height: 0 !important;
          }

          .owner-page .counts-page .filter-row,
          .manager-page .counts-page .filter-row {
            align-items: stretch !important;
            flex-direction: column !important;
            gap: 10px !important;
            width: 100% !important;
          }

          .owner-page .counts-page .filter-control,
          .manager-page .counts-page .filter-control,
          .owner-page .counts-page .filter-control.system-select-control,
          .manager-page .counts-page .filter-control.system-select-control {
            flex: 0 0 auto !important;
            height: 38px !important;
            max-width: 100% !important;
            min-height: 38px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .counts-page .filter-control select,
          .manager-page .counts-page .filter-control select,
          .owner-page .counts-page .system-select-native,
          .manager-page .counts-page .system-select-native,
          .owner-page .counts-page .system-select-button,
          .manager-page .counts-page .system-select-button {
            flex: 1 1 auto !important;
            height: 36px !important;
            max-width: 100% !important;
            min-height: 36px !important;
            min-width: 0 !important;
            width: 100% !important;
          }

          .owner-page .counts-page .system-select-menu,
          .manager-page .counts-page .system-select-menu {
            max-width: calc(100% + 2px) !important;
            min-width: calc(100% + 2px) !important;
            width: calc(100% + 2px) !important;
          }

          .owner-page .counts-page :where(.panel-header),
          .manager-page .counts-page :where(.panel-header) {
            gap: 12px !important;
            padding-bottom: 12px !important;
          }

          .owner-page .counts-page :where(.search-field),
          .manager-page .counts-page :where(.search-field) {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            height: 38px !important;
            min-height: 38px !important;
            flex: 0 0 auto !important;
          }

          .owner-page .counts-page :where(.search-field input),
          .manager-page .counts-page :where(.search-field input) {
            width: 100% !important;
            min-width: 0 !important;
            height: 36px !important;
            min-height: 0 !important;
            flex: 1 1 auto !important;
          }

          .owner-page .counts-page :where(.table-wrap),
          .manager-page .counts-page :where(.table-wrap) {
            margin-top: 10px !important;
          }

          .owner-page .redeem-page .search-field,
          .manager-page .redeem-page .search-field {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            height: 38px !important;
            min-height: 38px !important;
            flex: 0 0 auto !important;
          }

          .owner-page .redeem-page .search-field input,
          .manager-page .redeem-page .search-field input {
            width: 100% !important;
            min-width: 0 !important;
            height: 36px !important;
            min-height: 0 !important;
            flex: 1 1 auto !important;
          }

          .owner-page .redeem-page .panel-header,
          .manager-page .redeem-page .panel-header {
            gap: 12px !important;
            padding-bottom: 12px !important;
          }

          .owner-page .redeem-page .table-wrap,
          .manager-page .redeem-page .table-wrap {
            margin-top: 10px !important;
          }

          .owner-page .discount-page .search-field,
          .manager-page .discount-page .search-field {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            height: 38px !important;
            min-height: 38px !important;
            flex: 0 0 auto !important;
          }

          .owner-page .discount-page .search-field input,
          .manager-page .discount-page .search-field input {
            width: 100% !important;
            min-width: 0 !important;
            height: 36px !important;
            min-height: 0 !important;
            flex: 1 1 auto !important;
          }

          .owner-page .discount-page .panel-header,
          .manager-page .discount-page .panel-header {
            gap: 12px !important;
            padding-bottom: 12px !important;
          }

          .owner-page .discount-page .table-wrap,
          .manager-page .discount-page .table-wrap {
            margin-top: 10px !important;
          }
        }

        @media (max-width: 640px) {
          .owner-page .search-field,
          .owner-page .search-field input,
          .manager-page .search-field,
          .manager-page .search-field input {
            width: 100% !important;
            max-width: none !important;
          }

          .owner-page :where(.counts-page .table-header-actions),
          .manager-page :where(.counts-page .table-header-actions),
          .owner-page :where(.counts-page .table-header-actions .search-field),
          .manager-page :where(.counts-page .table-header-actions .search-field) {
            margin-left: 0 !important;
          }

          .owner-page :where(.counts-page .filter-row),
          .manager-page :where(.counts-page .filter-row) {
            flex-wrap: wrap !important;
            width: 100% !important;
          }

          .owner-page :where(.counts-page .add-count-button),
          .manager-page :where(.counts-page .add-count-button) {
            margin-left: 0 !important;
          }
        }

        .owner-page .report-page .time-filter,
        .manager-page .report-page .time-filter,
        .report-page .time-filter {
          display: inline-flex !important;
          align-items: center !important;
          gap: 10px !important;
          flex-wrap: wrap !important;
          min-width: 0 !important;
        }

        .owner-page .report-page .time-filter .filter-control,
        .manager-page .report-page .time-filter .filter-control,
        .report-page .time-filter .filter-control {
          height: 38px !important;
          box-sizing: border-box !important;
          min-height: 38px !important;
          padding: 0 12px !important;
          gap: 9px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          background-color: #ffffff !important;
          box-shadow: 0 1px 2px rgba(17, 24, 39, 0.06) !important;
          overflow: visible !important;
        }

        .owner-page .report-page .time-filter .filter-control svg,
        .manager-page .report-page .time-filter .filter-control svg,
        .report-page .time-filter .filter-control svg {
          position: static !important;
          transform: none !important;
          flex: 0 0 18px !important;
          pointer-events: none !important;
        }

        .owner-page .report-page .time-filter .filter-select,
        .manager-page .report-page .time-filter .filter-select,
        .report-page .time-filter .filter-select {
          height: 36px !important;
          min-height: 36px !important;
          box-sizing: border-box !important;
          padding: 0 36px 0 0 !important;
          border: 0 !important;
          border-radius: 0 !important;
          background: transparent !important;
          background-color: transparent !important;
          color: #20242a !important;
          box-shadow: none !important;
          white-space: nowrap !important;
        }

        .owner-page .report-page .custom-time-controls,
        .manager-page .report-page .custom-time-controls,
        .report-page .custom-time-controls {
          align-items: center !important;
          gap: 10px !important;
          min-width: 0 !important;
        }

        .owner-page .report-page .custom-time-controls.visible,
        .manager-page .report-page .custom-time-controls.visible,
        .report-page .custom-time-controls.visible {
          display: inline-flex !important;
        }

        .owner-page .report-page :where(.filter-control.system-select-open > .system-select-menu),
        .manager-page .report-page :where(.filter-control.system-select-open > .system-select-menu),
        .report-page :where(.filter-control.system-select-open > .system-select-menu) {
          z-index: 14060 !important;
        }

        .owner-page .report-page .time-filter:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]),
        .manager-page .report-page .time-filter:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]),
        .report-page .time-filter:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]),
        .owner-page .report-page .time-filter:has(.filter-control.system-select-open) .custom-time-controls.visible,
        .manager-page .report-page .time-filter:has(.filter-control.system-select-open) .custom-time-controls.visible,
        .report-page .time-filter:has(.filter-control.system-select-open) .custom-time-controls.visible {
          visibility: hidden !important;
          opacity: 0 !important;
          pointer-events: none !important;
        }

        .owner-page .report-page .custom-time-controls .time-select,
        .manager-page .report-page .custom-time-controls .time-select,
        .owner-page .report-page .time-filter > .time-select,
        .manager-page .report-page .time-filter > .time-select,
        .report-page .custom-time-controls .time-select,
        .report-page .time-filter > .time-select {
          width: auto !important;
          min-width: 136px !important;
          max-width: 152px !important;
          height: 38px !important;
          min-height: 38px !important;
          padding: 0 32px 0 12px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          background-color: #ffffff !important;
          color: #20242a !important;
          box-shadow: 0 1px 2px rgba(17, 24, 39, 0.06) !important;
          font-weight: 700 !important;
        }

        @media (max-width: 640px) {
          .owner-page .report-page .time-filter,
          .manager-page .report-page .time-filter,
          .report-page .time-filter,
          .owner-page .report-page .time-filter .filter-control,
          .manager-page .report-page .time-filter .filter-control,
          .report-page .time-filter .filter-control,
          .owner-page .report-page .custom-time-controls,
          .manager-page .report-page .custom-time-controls,
          .report-page .custom-time-controls,
          .owner-page .report-page .custom-time-controls .time-select,
          .manager-page .report-page .custom-time-controls .time-select,
          .report-page .custom-time-controls .time-select,
          .owner-page .report-page .time-filter > .time-select,
          .manager-page .report-page .time-filter > .time-select,
          .report-page .time-filter > .time-select {
            width: 100% !important;
            max-width: none !important;
          }

          .owner-page .report-page .custom-time-controls.visible,
          .manager-page .report-page .custom-time-controls.visible,
          .report-page .custom-time-controls.visible {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
          }

          .owner-page .report-page .time-filter.custom-selected,
          .manager-page .report-page .time-filter.custom-selected,
          .report-page .time-filter.custom-selected,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible),
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible),
          .report-page .time-filter:has(.custom-time-controls.visible),
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])),
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])),
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) {
            display: grid !important;
            grid-template-columns: minmax(136px, 1fr) minmax(142px, 1.08fr) !important;
            align-items: center !important;
            gap: 6px !important;
            width: 100% !important;
            max-width: none !important;
          }

          .owner-page .report-page .time-filter.custom-selected .filter-control,
          .manager-page .report-page .time-filter.custom-selected .filter-control,
          .report-page .time-filter.custom-selected .filter-control,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control,
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control,
          .report-page .time-filter:has(.custom-time-controls.visible) .filter-control,
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control,
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control,
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control {
            width: auto !important;
            min-width: 0 !important;
            max-width: none !important;
            padding-left: 8px !important;
            padding-right: 8px !important;
            gap: 6px !important;
          }

          .owner-page .report-page .time-filter.custom-selected .filter-control svg,
          .manager-page .report-page .time-filter.custom-selected .filter-control svg,
          .report-page .time-filter.custom-selected .filter-control svg,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control svg,
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control svg,
          .report-page .time-filter:has(.custom-time-controls.visible) .filter-control svg,
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg,
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg,
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg {
            flex-basis: 16px !important;
            width: 16px !important;
            height: 16px !important;
          }

          .owner-page .report-page .time-filter.custom-selected .system-select-button,
          .manager-page .report-page .time-filter.custom-selected .system-select-button,
          .report-page .time-filter.custom-selected .system-select-button,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible) .system-select-button,
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible) .system-select-button,
          .report-page .time-filter:has(.custom-time-controls.visible) .system-select-button,
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button,
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button,
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button {
            min-width: 0 !important;
            padding-right: 20px !important;
            font-size: 0.8rem !important;
          }

          .owner-page .report-page .time-filter.custom-selected .custom-time-controls,
          .manager-page .report-page .time-filter.custom-selected .custom-time-controls,
          .report-page .time-filter.custom-selected .custom-time-controls,
          .owner-page .report-page .time-filter .custom-time-controls.visible,
          .manager-page .report-page .time-filter .custom-time-controls.visible,
          .report-page .time-filter .custom-time-controls.visible,
          .owner-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]),
          .manager-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]),
          .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) {
            display: flex !important;
            align-items: center !important;
            gap: 5px !important;
            width: auto !important;
            min-width: 0 !important;
            max-width: none !important;
          }

          .owner-page .report-page .time-filter.custom-selected .custom-time-controls span,
          .manager-page .report-page .time-filter.custom-selected .custom-time-controls span,
          .report-page .time-filter.custom-selected .custom-time-controls span,
          .owner-page .report-page .time-filter .custom-time-controls.visible span,
          .manager-page .report-page .time-filter .custom-time-controls.visible span,
          .report-page .time-filter .custom-time-controls.visible span,
          .owner-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span,
          .manager-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span,
          .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span {
            flex: 0 0 auto !important;
            font-size: 0.72rem !important;
            line-height: 1 !important;
          }

          .owner-page .report-page .time-filter.custom-selected .custom-time-controls .time-select,
          .manager-page .report-page .time-filter.custom-selected .custom-time-controls .time-select,
          .report-page .time-filter.custom-selected .custom-time-controls .time-select,
          .owner-page .report-page .time-filter .custom-time-controls.visible .time-select,
          .manager-page .report-page .time-filter .custom-time-controls.visible .time-select,
          .report-page .time-filter .custom-time-controls.visible .time-select,
          .owner-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select,
          .manager-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select,
          .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select {
            flex: 1 1 0 !important;
            width: auto !important;
            min-width: 58px !important;
            max-width: none !important;
            height: 38px !important;
            min-height: 38px !important;
            padding-left: 8px !important;
            padding-right: 20px !important;
            font-size: 0.78rem !important;
          }
        }

        @media (max-width: 300px) {
          .owner-page .report-page .time-filter.custom-selected,
          .manager-page .report-page .time-filter.custom-selected,
          .report-page .time-filter.custom-selected,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible),
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible),
          .report-page .time-filter:has(.custom-time-controls.visible),
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])),
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])),
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) {
            grid-template-columns: minmax(112px, 1fr) minmax(118px, 1.05fr) !important;
            gap: 4px !important;
          }

          .owner-page .report-page .time-filter.custom-selected .filter-control,
          .manager-page .report-page .time-filter.custom-selected .filter-control,
          .report-page .time-filter.custom-selected .filter-control,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control,
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control,
          .report-page .time-filter:has(.custom-time-controls.visible) .filter-control,
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control,
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control,
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control {
            padding-left: 6px !important;
            padding-right: 6px !important;
            gap: 4px !important;
          }

          .owner-page .report-page .time-filter.custom-selected .filter-control svg,
          .manager-page .report-page .time-filter.custom-selected .filter-control svg,
          .report-page .time-filter.custom-selected .filter-control svg,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control svg,
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible) .filter-control svg,
          .report-page .time-filter:has(.custom-time-controls.visible) .filter-control svg,
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg,
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg,
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg {
            display: none !important;
          }

          .owner-page .report-page .time-filter.custom-selected .system-select-button,
          .manager-page .report-page .time-filter.custom-selected .system-select-button,
          .report-page .time-filter.custom-selected .system-select-button,
          .owner-page .report-page .time-filter:has(.custom-time-controls.visible) .system-select-button,
          .manager-page .report-page .time-filter:has(.custom-time-controls.visible) .system-select-button,
          .report-page .time-filter:has(.custom-time-controls.visible) .system-select-button,
          .owner-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button,
          .manager-page .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button,
          .report-page.sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button {
            padding-right: 16px !important;
            font-size: 0.74rem !important;
          }

          .owner-page .report-page .time-filter.custom-selected .custom-time-controls,
          .manager-page .report-page .time-filter.custom-selected .custom-time-controls,
          .report-page .time-filter.custom-selected .custom-time-controls,
          .owner-page .report-page .time-filter .custom-time-controls.visible,
          .manager-page .report-page .time-filter .custom-time-controls.visible,
          .report-page .time-filter .custom-time-controls.visible,
          .owner-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]),
          .manager-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]),
          .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) {
            gap: 4px !important;
          }

          .owner-page .report-page .time-filter.custom-selected .custom-time-controls span,
          .manager-page .report-page .time-filter.custom-selected .custom-time-controls span,
          .report-page .time-filter.custom-selected .custom-time-controls span,
          .owner-page .report-page .time-filter .custom-time-controls.visible span,
          .manager-page .report-page .time-filter .custom-time-controls.visible span,
          .report-page .time-filter .custom-time-controls.visible span,
          .owner-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span,
          .manager-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span,
          .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span {
            font-size: 0.68rem !important;
          }

          .owner-page .report-page .time-filter.custom-selected .custom-time-controls .time-select,
          .manager-page .report-page .time-filter.custom-selected .custom-time-controls .time-select,
          .report-page .time-filter.custom-selected .custom-time-controls .time-select,
          .owner-page .report-page .time-filter .custom-time-controls.visible .time-select,
          .manager-page .report-page .time-filter .custom-time-controls.visible .time-select,
          .report-page .time-filter .custom-time-controls.visible .time-select,
          .owner-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select,
          .manager-page .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select,
          .report-page.sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select {
            min-width: 48px !important;
            padding-left: 6px !important;
            padding-right: 16px !important;
            font-size: 0.72rem !important;
          }
        }

        @media (max-width: 760px) {
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 10px !important;
            width: 100% !important;
            min-height: 48px !important;
            padding: 10px 14px 6px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header h2,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-title,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header h2,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-title,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header h2,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-title {
            flex: 1 1 auto !important;
            min-width: 0 !important;
            margin: 0 !important;
            font-size: 0.98rem !important;
            line-height: 1.2 !important;
            text-align: left !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options {
            flex: 0 0 auto !important;
            display: flex !important;
            justify-content: flex-end !important;
            align-items: center !important;
            width: auto !important;
            min-width: 0 !important;
            max-width: 112px !important;
            margin-left: auto !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options select,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) [data-chart-type],
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options select,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) [data-chart-type],
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options select,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) [data-chart-type] {
            flex: 0 0 auto !important;
            width: auto !important;
            min-width: 86px !important;
            max-width: 112px !important;
            height: 34px !important;
            min-height: 34px !important;
            padding: 0 28px 0 10px !important;
            font-size: 0.78rem !important;
            white-space: nowrap !important;
          }
        }

        @media (max-width: 340px) {
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header {
            gap: 8px !important;
            padding-left: 12px !important;
            padding-right: 12px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header h2,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-title,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header h2,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-title,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-header h2,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-title {
            font-size: 0.9rem !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options {
            max-width: 96px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options select,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) [data-chart-type],
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options select,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) [data-chart-type],
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .chart-options select,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) [data-chart-type] {
            min-width: 78px !important;
            max-width: 96px !important;
            padding-left: 9px !important;
            padding-right: 24px !important;
            font-size: 0.74rem !important;
          }
        }

        @media (max-width: 760px) {
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header {
            display: grid !important;
            grid-template-columns: minmax(0, 1fr) auto auto !important;
            grid-template-areas:
              "title title title"
              ". export fields" !important;
            align-items: center !important;
            gap: 8px 10px !important;
            width: 100% !important;
            padding: 12px 14px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2 {
            grid-area: title !important;
            min-width: 0 !important;
            margin: 0 !important;
            font-size: 0.98rem !important;
            line-height: 1.2 !important;
            text-align: left !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions {
            display: contents !important;
            width: auto !important;
            min-width: 0 !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper {
            grid-area: export !important;
            justify-self: end !important;
            width: 92px !important;
            min-width: 92px !important;
            max-width: 92px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button {
            width: 92px !important;
            min-width: 92px !important;
            max-width: 92px !important;
            height: 34px !important;
            min-height: 34px !important;
            padding-left: 10px !important;
            padding-right: 28px !important;
            font-size: 0.78rem !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-wrapper,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-wrapper,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-wrapper {
            grid-area: fields !important;
            justify-self: end !important;
            width: auto !important;
            max-width: 100% !important;
            position: relative !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button {
            width: auto !important;
            min-width: 132px !important;
            max-width: min(170px, calc(100vw - 28px)) !important;
            height: 34px !important;
            min-height: 34px !important;
            padding: 0 11px !important;
            justify-content: center !important;
            font-size: 0.78rem !important;
            white-space: nowrap !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-panel,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-panel,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-panel {
            left: auto !important;
            right: 0 !important;
            width: min(280px, calc(100vw - 28px)) !important;
            max-width: min(280px, calc(100vw - 28px)) !important;
          }
        }

        @media (min-width: 360px) and (max-width: 760px) {
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header {
            grid-template-areas: "title export fields" !important;
          }
        }

        @media (min-width: 360px) and (max-width: 429px) {
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header {
            gap: 6px !important;
            padding-left: 12px !important;
            padding-right: 12px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2 {
            font-size: 0.78rem !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button {
            width: 78px !important;
            min-width: 78px !important;
            max-width: 78px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button {
            min-width: 98px !important;
            max-width: 98px !important;
            padding-left: 7px !important;
            padding-right: 7px !important;
            font-size: 0.64rem !important;
          }
        }

        @media (max-width: 340px) {
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header {
            gap: 7px 8px !important;
            padding-left: 12px !important;
            padding-right: 12px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-header h2 {
            font-size: 0.84rem !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .export-select,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .export-actions > .system-export-wrapper,
          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .system-export-wrapper .system-select-button {
            width: 84px !important;
            min-width: 84px !important;
            max-width: 84px !important;
          }

          .owner-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button,
          .manager-page .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button,
          .report-page:is(.sales-summary-page, .sales-summary-live-page) .fields-button {
            min-width: 104px !important;
            max-width: 104px !important;
            height: 32px !important;
            min-height: 32px !important;
            padding-left: 7px !important;
            padding-right: 7px !important;
            font-size: 0.68rem !important;
          }
        }

        .owner-page :where(.table-footer, .table-pagination),
        .manager-page :where(.table-footer, .table-pagination) {
          min-height: 48px !important;
          padding: 8px 16px !important;
          gap: 10px 14px !important;
          font-size: 0.82rem !important;
        }

        .owner-page :where(.table-footer, .table-pagination) :where(.pager, .rows-control, .table-settings, .table-pagination-pager, .table-pagination-size),
        .manager-page :where(.table-footer, .table-pagination) :where(.pager, .rows-control, .table-settings, .table-pagination-pager, .table-pagination-size) {
          min-height: 32px !important;
          gap: 8px !important;
        }

        .owner-page :where(.table-footer, .table-pagination) :where(.pager button, .table-pagination-button),
        .manager-page :where(.table-footer, .table-pagination) :where(.pager button, .table-pagination-button) {
          min-width: 60px !important;
          height: 28px !important;
          min-height: 28px !important;
          padding: 0 8px !important;
          font-size: 0.76rem !important;
        }

        .owner-page :where(.table-footer, .table-pagination) :where(.small-input),
        .manager-page :where(.table-footer, .table-pagination) :where(.small-input) {
          width: 50px !important;
          min-width: 50px !important;
          height: 32px !important;
          min-height: 32px !important;
          flex-basis: 50px !important;
          padding: 0 8px !important;
          text-align: center !important;
        }

        .owner-page :where(.table-footer, .table-pagination) :where(.rows-select),
        .manager-page :where(.table-footer, .table-pagination) :where(.rows-select) {
          width: 56px !important;
          min-width: 56px !important;
          max-width: 56px !important;
          height: 32px !important;
          min-height: 32px !important;
          flex-basis: 56px !important;
          padding: 0 18px 0 8px !important;
          appearance: none !important;
          background-image: linear-gradient(45deg, transparent 50%, #1f2933 50%), linear-gradient(135deg, #1f2933 50%, transparent 50%) !important;
          background-position: calc(100% - 13px) 13px, calc(100% - 8px) 13px !important;
          background-size: 5px 5px, 5px 5px !important;
          background-repeat: no-repeat !important;
        }

        .owner-page .table-footer,
        .manager-page .table-footer,
        .owner-page .table-pagination,
        .manager-page .table-pagination {
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: space-between !important;
          flex-wrap: wrap !important;
          min-height: 60px !important;
          padding: 12px 18px !important;
          gap: 14px 18px !important;
          border-top: 1px solid #edf0f3 !important;
          color: #20242a !important;
          font-size: 0.88rem !important;
          font-weight: 700 !important;
        }

        .owner-page .table-footer .pager,
        .manager-page .table-footer .pager,
        .owner-page .table-footer .rows-control,
        .manager-page .table-footer .rows-control,
        .owner-page .table-footer .table-settings,
        .manager-page .table-footer .table-settings,
        .owner-page .table-pagination .table-pagination-pager,
        .manager-page .table-pagination .table-pagination-pager,
        .owner-page .table-pagination .table-pagination-size,
        .manager-page .table-pagination .table-pagination-size {
          display: inline-flex !important;
          align-items: center !important;
          flex-wrap: nowrap !important;
          min-height: 38px !important;
          gap: 10px !important;
          white-space: nowrap !important;
        }

        .owner-page .table-footer .rows-control,
        .manager-page .table-footer .rows-control,
        .owner-page .table-footer .table-settings,
        .manager-page .table-footer .table-settings,
        .owner-page .table-pagination .table-pagination-size,
        .manager-page .table-pagination .table-pagination-size {
          margin-left: auto !important;
        }

        .owner-page .table-footer .pager button,
        .manager-page .table-footer .pager button,
        .owner-page .table-pagination .table-pagination-button,
        .manager-page .table-pagination .table-pagination-button {
          min-width: 88px !important;
          height: 38px !important;
          min-height: 38px !important;
          padding: 0 14px !important;
          font-size: 0.88rem !important;
          font-weight: 700 !important;
        }

        .owner-page .table-footer .small-input,
        .manager-page .table-footer .small-input,
        .owner-page .table-pagination .small-input,
        .manager-page .table-pagination .small-input {
          width: 58px !important;
          min-width: 58px !important;
          height: 38px !important;
          min-height: 38px !important;
          flex-basis: 58px !important;
          padding: 0 8px !important;
          text-align: center !important;
        }

        .owner-page .table-footer .rows-select,
        .manager-page .table-footer .rows-select,
        .owner-page .table-pagination .rows-select,
        .manager-page .table-pagination .rows-select {
          width: 92px !important;
          min-width: 92px !important;
          max-width: 92px !important;
          height: 38px !important;
          min-height: 38px !important;
          flex-basis: 92px !important;
          padding: 0 34px 0 14px !important;
          appearance: none !important;
          background-color: #ffffff !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%2320242a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") !important;
          background-position: right 12px center !important;
          background-size: 16px 16px !important;
          background-repeat: no-repeat !important;
        }
      `;
      document.head.appendChild(style);
    }

    function filterSelectTargets(root) {
      return Array.from((root || document).querySelectorAll(
        ".owner-page .filter-control select, " +
        ".manager-page .filter-control select, " +
        ".owner-page select.filter-select, " +
        ".manager-page select.filter-select, " +
        ".owner-page select.time-select, " +
        ".manager-page select.time-select, " +
        ".owner-page select.export-select, " +
        ".manager-page select.export-select"
      )).filter(function (select) {
        if (select.matches(".history-page .export-select")) return false;
        if (select.matches(".history-page .history-select-native")) return false;
        if (select.classList.contains("system-select-native")) return false;
        return !select.closest(".field, .input-field, .supplier-form-panel, .modal-overlay, .modal-card, .date-popover, .table-footer, .rows-control");
      });
    }

    function selectedOptionText(select) {
      const option = select.options && select.options[select.selectedIndex];
      return ((option && option.textContent) || select.value || "").replace(/\s+/g, " ").trim();
    }

    function measureFilterText(select, text) {
      const canvas = window.__sakamotoFilterSelectCanvas || (window.__sakamotoFilterSelectCanvas = document.createElement("canvas"));
      const context = canvas.getContext("2d");
      const styles = window.getComputedStyle(select);
      context.font = [
        styles.fontStyle,
        styles.fontVariant,
        styles.fontWeight,
        styles.fontSize,
        styles.fontFamily
      ].filter(Boolean).join(" ");
      return Math.ceil(context.measureText(text || "All").width);
    }

    function ensureFilterSelectId(select) {
      if (!select.dataset.filterSelectId) {
        const id = "fs-" + Math.random().toString(36).slice(2, 9);
        select.dataset.filterSelectId = id;
      }
      const control = select.closest(".filter-control");
      if (control && !control.dataset.filterControlId) {
        control.dataset.filterControlId = select.dataset.filterSelectId;
      }
    }

    function updateFilterSelectWidths(root) {
      const targets = filterSelectTargets(root);
      if (!targets.length) return;

      const rules = [];
      targets.forEach(function (select) {
        ensureFilterSelectId(select);
        select.classList.add("filter-select");
        select.classList.add("filter-select-auto");

        const control = select.closest(".filter-control");
        const isHistoryFilter = Boolean(control && control.closest(".history-page"));
        const isTimeFilter = Boolean(control && control.closest(".time-filter"));
        const isCustomTimeSelect = select.classList.contains("time-select") && Boolean(select.closest(".custom-time-controls"));
        const isCompactProductFilter = Boolean(control && control.closest(".items-page, .redeem-page, .po-page"));
        const hasLeadingIcon = Boolean(control && control.querySelector(":scope > svg"));
        const selectedTextWidth = measureFilterText(select, selectedOptionText(select));
        const longestTextWidth = Math.max.apply(null, Array.from(select.options || []).map(function (option) {
          return measureFilterText(select, option.textContent);
        }).concat([selectedTextWidth]));
        const textWidth = select.dataset.filterWidth === "longest-option"
          ? longestTextWidth
          : selectedTextWidth;
        const menuWidth = isTimeFilter
          ? Math.max.apply(null, Array.from(select.options || []).map(function (option) {
            return measureFilterText(select, option.textContent);
          }).concat([longestTextWidth]))
          : 0;
        const isManagerTabletPortrait = Boolean(
          control &&
          control.closest(".manager-page") &&
          window.matchMedia &&
          window.matchMedia("(min-width: 761px) and (max-width: 1366px) and (orientation: portrait)").matches
        );
        const controlPaddingWidth = isManagerTabletPortrait
          ? (hasLeadingIcon ? (isCompactProductFilter ? 86 : 94) : 74)
          : (hasLeadingIcon ? (isCompactProductFilter ? 70 : 78) : 58);
        const menuPaddingWidth = control && control.classList.contains("filter-control") ? 52 : 28;
        const selectedControlWidth = textWidth + controlPaddingWidth;
        const customTimeWidth = Math.max(92, Math.min(136, selectedTextWidth + 54));
        const controlWidth = isCustomTimeSelect
          ? customTimeWidth
          : (control
            ? (isTimeFilter ? Math.max(108, Math.min(220, selectedControlWidth)) : Math.max(96, Math.min(420, selectedControlWidth)))
            : Math.max(88, Math.min(340, textWidth + 46)));
        const selectWidth = isCustomTimeSelect
          ? customTimeWidth
          : (isHistoryFilter ? controlWidth : (isTimeFilter ? Math.max(68, Math.min(180, textWidth + 34)) : controlWidth));
        const optionMenuWidth = isTimeFilter
          ? Math.max(controlWidth, Math.min(190, menuWidth + 60))
          : (control ? Math.max(controlWidth, Math.min(420, longestTextWidth + menuPaddingWidth)) : 0);
        const matchedControlWidth = controlWidth;
        const matchedSelectWidth = selectWidth;

        rules.push(
          '.owner-page [data-filter-select-id="' + select.dataset.filterSelectId + '"], ' +
          '.manager-page [data-filter-select-id="' + select.dataset.filterSelectId + '"], ' +
          '.owner-page .report-page .time-filter [data-filter-select-id="' + select.dataset.filterSelectId + '"], ' +
          '.manager-page .report-page .time-filter [data-filter-select-id="' + select.dataset.filterSelectId + '"] {' +
          'width:' + matchedSelectWidth + 'px !important;' +
          'min-width:' + matchedSelectWidth + 'px !important;' +
          'max-width:min(100%, ' + matchedSelectWidth + 'px) !important;' +
          '}'
        );

        if (control) {
          rules.push(
            '.owner-page [data-filter-control-id="' + select.dataset.filterSelectId + '"], ' +
            '.manager-page [data-filter-control-id="' + select.dataset.filterSelectId + '"], ' +
            '.owner-page .report-page .time-filter [data-filter-control-id="' + select.dataset.filterSelectId + '"], ' +
            '.manager-page .report-page .time-filter [data-filter-control-id="' + select.dataset.filterSelectId + '"] {' +
            'width:fit-content !important;' +
            'min-width:' + matchedControlWidth + 'px !important;' +
            'max-width:min(100%, 420px) !important;' +
            'flex:0 0 auto !important;' +
            '}'
          );

          rules.push(
            '.owner-page [data-filter-control-id="' + select.dataset.filterSelectId + '"] > .system-select-button, ' +
            '.manager-page [data-filter-control-id="' + select.dataset.filterSelectId + '"] > .system-select-button {' +
            'width:' + (isManagerTabletPortrait ? '100%' : 'fit-content') + ' !important;' +
            'min-width:0 !important;' +
            'max-width:100% !important;' +
            'box-sizing:border-box !important;' +
            'border:0 !important;' +
            'outline:0 !important;' +
            'box-shadow:none !important;' +
            'color:#111827 !important;' +
            'overflow:visible !important;' +
            (isManagerTabletPortrait ? 'padding-right:28px !important;' : '') +
            'text-overflow:clip !important;' +
            'flex:1 1 auto !important;' +
            '}'
          );

          if (optionMenuWidth) {
            rules.push(
              '.owner-page [data-filter-control-id="' + select.dataset.filterSelectId + '"] > .system-select-menu, ' +
              '.manager-page [data-filter-control-id="' + select.dataset.filterSelectId + '"] > .system-select-menu {' +
              'width:calc(100% + 2px) !important;' +
              'min-width:calc(100% + 2px) !important;' +
              'max-width:calc(100% + 2px) !important;' +
              '}'
            );
          }
        }
      });

      const styleId = "sakamoto-filter-select-width-rules";
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = rules.join("\n");
      document.head.appendChild(style);
      window.setTimeout(function () {
        document.querySelectorAll(".system-select-native").forEach(applyCustomSelectInlineWidth);
      }, 0);
    }

    function bindFilterSelectAutosize(root) {
      filterSelectTargets(root).forEach(function (select) {
        if (select.dataset.filterSelectAutosizeBound) return;
        select.dataset.filterSelectAutosizeBound = "true";
        select.addEventListener("change", function () {
          updateFilterSelectWidths(document);
        });
      });
      updateFilterSelectWidths(root || document);
    }

    function observeFilterSelectAutosize() {
      if (window.__sakamotoFilterSelectAutosizeObserver) return;
      window.__sakamotoFilterSelectAutosizeObserver = new MutationObserver(function () {
        window.clearTimeout(window.__sakamotoFilterSelectAutosizeTimer);
        window.__sakamotoFilterSelectAutosizeTimer = window.setTimeout(function () {
          bindFilterSelectAutosize(document);
        }, 40);
      });
      window.__sakamotoFilterSelectAutosizeObserver.observe(document.body, { childList: true, subtree: true });
      window.addEventListener("resize", function () {
        updateFilterSelectWidths(document);
      });
    }

    window.SakamotoResizeFilterSelects = function (root) {
      bindFilterSelectAutosize(root || document);
      refreshCustomSelects(root || document);
    };

    function customSelectTargets(root) {
      return Array.from((root || document).querySelectorAll(
        ".owner-page .filter-control > select, " +
        ".manager-page .filter-control > select, " +
        ".owner-page .employee-role-select > select, " +
        ".owner-page select.export-select, " +
        ".manager-page select.export-select"
      )).filter(function (select) {
        if (select.multiple) return false;
        if (select.classList.contains("system-select-native")) return false;
        if (select.classList.contains("history-select-native")) return false;
        if (select.closest(".date-popover, .table-footer, .rows-control, .input-field, .modal-overlay, .modal-card, .supplier-form-panel")) return false;
        if (select.closest(".field") && !select.closest(".employee-role-select")) return false;
        return true;
      });
    }

    function selectedSelectText(select) {
      const option = select.options && select.options[select.selectedIndex];
      if (select.classList.contains("export-select")) return "Export";
      return ((option && option.textContent) || select.value || "").replace(/\s+/g, " ").trim();
    }

    function selectContainer(select) {
      return select.closest(".system-select-wrapper") ||
        select.closest(".filter-control") ||
        select.closest(".employee-role-select");
    }

    function buildCustomSelect(select) {
      const isExport = select.classList.contains("export-select");
      let container;
      if (isExport) {
        container = select.closest(".system-select-wrapper");
        if (!container) {
          container = document.createElement("div");
          container.className = "system-select-wrapper system-export-wrapper";
          select.parentNode.insertBefore(container, select);
          container.appendChild(select);
        }
      } else {
        container = select.closest(".filter-control") || select.closest(".employee-role-select");
        if (!container) return;
        container.classList.add("system-select-control");
      }

      select.classList.add("system-select-native");

      let button = container.querySelector(":scope > .system-select-button");
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "system-select-button";
        button.setAttribute("aria-haspopup", "listbox");
        button.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          const willOpen = !container.classList.contains("system-select-open");
          closeCustomSelects();
          container.classList.toggle("system-select-open", willOpen);
          button.setAttribute("aria-expanded", String(willOpen));
        });
        select.insertAdjacentElement("afterend", button);
      }

      if (!container.dataset.systemSelectControlBound) {
        container.dataset.systemSelectControlBound = "true";
        container.addEventListener("click", function (event) {
          const directSelectTarget = event.target.closest(".system-select-button, .system-select-menu, .system-select-native, select, input, textarea, button");
          if (directSelectTarget) return;
          event.preventDefault();
          event.stopPropagation();
          button.click();
        });
      }

      let menu = container.querySelector(":scope > .system-select-menu");
      if (!menu) {
        menu = document.createElement("div");
        menu.className = "system-select-menu";
        menu.setAttribute("role", "listbox");
        button.insertAdjacentElement("afterend", menu);
      }

      renderCustomSelectMenu(select);
      syncCustomSelect(select);
      if (!select.dataset.systemSelectBound) {
        select.dataset.systemSelectBound = "true";
        select.addEventListener("change", function () {
          window.setTimeout(function () {
            renderCustomSelectMenu(select);
            syncCustomSelect(select);
          }, 0);
        });
      }
    }

    function renderCustomSelectMenu(select) {
      const container = selectContainer(select);
      const menu = container && container.querySelector(":scope > .system-select-menu");
      if (!menu) return;
      const isExport = select.classList.contains("export-select");
      const seenOptions = new Set();
      const availableOptions = Array.from(select.options || []).filter(function (option) {
        return !option.hidden;
      });
      const preserveDuplicateLabels = select.matches(".sales-summary-live-page [data-employee-filter]");
      let options = availableOptions.filter(function (option) {
        if (option.hidden) return false;
        if (select.dataset.menuSkipSelected === "true" && option.selected) return false;
        const optionKey = preserveDuplicateLabels
          ? String(option.value)
          : ((option.textContent || option.value || "")).replace(/\s+/g, " ").trim().toLowerCase();
        if (seenOptions.has(optionKey)) return false;
        seenOptions.add(optionKey);
        if (!isExport) return true;
        return option.value && String(option.value).toLowerCase() !== "excel";
      });
      if (!options.length && select.dataset.menuSkipSelected === "true") {
        seenOptions.clear();
        options = availableOptions.filter(function (option) {
          const optionKey = preserveDuplicateLabels
            ? String(option.value)
            : ((option.textContent || option.value || "")).replace(/\s+/g, " ").trim().toLowerCase();
          if (seenOptions.has(optionKey)) return false;
          seenOptions.add(optionKey);
          if (!isExport) return true;
          return option.value && String(option.value).toLowerCase() !== "excel";
        });
      }
      const menuHtml = options.map(function (option) {
        return '<button class="system-select-option" type="button" role="option" title="' + escapeHtml(option.textContent) + '" data-value="' + escapeHtml(option.value) + '"' + (option.disabled ? " disabled" : "") + ">" + escapeHtml(option.textContent) + "</button>";
      }).join("");
      if (menu.dataset.systemSelectMenuHtml === menuHtml) return;
      menu.dataset.systemSelectMenuHtml = menuHtml;
      menu.innerHTML = menuHtml;
      menu.querySelectorAll(".system-select-option").forEach(function (optionButton) {
        function chooseOption(event) {
          event.preventDefault();
          event.stopPropagation();
          if (optionButton.disabled) return;
          if (optionButton.dataset.optionChosen === "true" && event.type === "click") return;
          optionButton.dataset.optionChosen = "true";
          select.value = optionButton.dataset.value || "";
          select.dispatchEvent(new Event("change", { bubbles: true }));
          syncCustomSelect(select);
          closeCustomSelects();
          window.setTimeout(function () {
            delete optionButton.dataset.optionChosen;
          }, 0);
        }

        optionButton.addEventListener("pointerdown", chooseOption);
        optionButton.addEventListener("click", function (event) {
          chooseOption(event);
        });
      });
    }

    function syncCustomSelect(select) {
      const container = selectContainer(select);
      if (!container) return;
      const button = container.querySelector(":scope > .system-select-button");
      if (button) {
        const label = selectedSelectText(select);
        const containsSalesSummaryFilter = Boolean(
          button.closest(".sales-summary-live-page .sales-summary-toolbar > .filter-row")
        );
        if (containsSalesSummaryFilter) {
          let labelElement = button.querySelector(":scope > .system-select-label");
          if (!labelElement) {
            labelElement = document.createElement("span");
            labelElement.className = "system-select-label";
            button.replaceChildren(labelElement);
          }
          if (labelElement.textContent !== label) labelElement.textContent = label;
          button.title = label;
        } else if (button.textContent !== label) {
          button.textContent = label;
        }
        button.setAttribute("aria-expanded", String(container.classList.contains("system-select-open")));
      }
      applyCustomSelectInlineWidth(select);
      container.querySelectorAll(":scope > .system-select-menu .system-select-option").forEach(function (optionButton) {
        const isSelected = String(optionButton.dataset.value || "") === String(select.value || "");
        optionButton.classList.toggle("is-selected", isSelected);
        optionButton.setAttribute("aria-selected", String(isSelected));
      });
    }

    function applyCustomSelectInlineWidth(select) {
      const container = selectContainer(select);
      if (!container || !container.classList.contains("filter-control")) return;
      const button = container.querySelector(":scope > .system-select-button");
      const menu = container.querySelector(":scope > .system-select-menu");
      if (!button || !menu) return;

      const usesFullWidthMobileFilter = window.matchMedia && (
        window.matchMedia("(max-width: 640px)").matches ||
        (container.classList.contains("receiving-reports-filter") &&
          window.matchMedia("(max-width: 760px)").matches)
      );
      if (usesFullWidthMobileFilter) {
        [container, button, menu].forEach(function (element) {
          element.style.removeProperty("width");
          element.style.removeProperty("min-width");
          element.style.removeProperty("max-width");
          element.style.removeProperty("flex");
        });
        return;
      }

      const hasLeadingIcon = Boolean(container.querySelector(":scope > svg"));
      const selectedWidth = select.dataset.filterWidth === "longest-option"
        ? Math.max.apply(null, Array.from(select.options || []).map(function (option) {
          return measureFilterText(select, option.textContent);
        }))
        : measureFilterText(button, button.textContent || selectedSelectText(select));
      const isCompactProductFilter = Boolean(container.closest(".items-page, .redeem-page, .po-page"));
      const isManagerTabletPortrait = Boolean(
        container.closest(".manager-page") &&
        window.matchMedia &&
        window.matchMedia("(min-width: 761px) and (max-width: 1366px) and (orientation: portrait)").matches
      );
      const selectedPadding = isManagerTabletPortrait
        ? (hasLeadingIcon ? (isCompactProductFilter ? 86 : 94) : 74)
        : (hasLeadingIcon ? (isCompactProductFilter ? 70 : 78) : 58);
      const minClosedWidth = isCompactProductFilter ? 96 : 96;
      const selectedClosedWidth = Math.max(minClosedWidth, Math.min(420, selectedWidth + selectedPadding));
      const closedWidth = selectedClosedWidth;

      container.style.setProperty("width", "fit-content", "important");
      container.style.setProperty("min-width", closedWidth + "px", "important");
      container.style.setProperty("max-width", "min(100%, 420px)", "important");
      container.style.setProperty("flex", "0 0 auto", "important");
      button.style.setProperty("width", isManagerTabletPortrait ? "100%" : "fit-content", "important");
      button.style.setProperty("min-width", "0", "important");
      button.style.setProperty("max-width", "100%", "important");
      if (isManagerTabletPortrait) button.style.setProperty("padding-right", "28px", "important");
      else button.style.removeProperty("padding-right");
      menu.style.setProperty("width", "calc(100% + 2px)", "important");
      menu.style.setProperty("min-width", "calc(100% + 2px)", "important");
      menu.style.setProperty("max-width", "calc(100% + 2px)", "important");
    }

    function closeCustomSelects() {
      document.querySelectorAll(".system-select-open").forEach(function (container) {
        container.classList.remove("system-select-open");
        const button = container.querySelector(":scope > .system-select-button");
        if (button) button.setAttribute("aria-expanded", "false");
      });
    }

    function enhanceCustomSelects(root) {
      customSelectTargets(root).forEach(buildCustomSelect);
    }

    function refreshCustomSelects(root) {
      Array.from((root || document).querySelectorAll(".system-select-native")).forEach(function (select) {
        renderCustomSelectMenu(select);
        syncCustomSelect(select);
      });
    }

    function observeCustomSelects() {
      if (window.__sakamotoCustomSelectObserver) return;
      window.__sakamotoCustomSelectObserver = new MutationObserver(function () {
        window.clearTimeout(window.__sakamotoCustomSelectTimer);
        window.__sakamotoCustomSelectTimer = window.setTimeout(function () {
          enhanceCustomSelects(document);
          refreshCustomSelects(document);
        }, 60);
      });
      window.__sakamotoCustomSelectObserver.observe(document.body, { childList: true, subtree: true });
      document.addEventListener("click", function (event) {
        if (!event.target.closest(".system-select-wrapper, .filter-control.system-select-control")) {
          closeCustomSelects();
        }
      });
    }

    function isInsideExcludedAddArea(element) {
      return Boolean(element.closest(
        ".modal-overlay, .redeem-modal, .discount-modal, .category-modal, .customer-modal, .store-modal, .employee-modal, .confirm-modal, .modal-card, .form-card, .supplier-form-panel, .date-popover, .store-dropdown-panel, .table-wrap"
      ));
    }

    function isPageAddButton(button) {
      if (!button || button.dataset.addSearchNormalized === "ignore") return false;
      if (!button.matches("button.primary-button, a.primary-button")) return false;
      if (isInsideExcludedAddArea(button)) return false;
      return /^Add\b/i.test((button.textContent || "").replace(/\s+/g, " ").trim());
    }

    function isSearchField(field) {
      return Boolean(field && field.matches(".search-field") && field.querySelector('input[type="search"]') && !field.closest(".modal-overlay, .date-popover, .store-dropdown-panel"));
    }

    function preferredSearchField(page) {
      const selectors = [
        ".table-header-actions .search-field",
        ".toolbar-actions .search-field",
        ".discount-actions .search-field",
        ".table-actions .search-field",
        ".panel-header .search-field",
        ".table-header .search-field",
        ".items-toolbar .search-field",
        ".filter-row .search-field",
        ".search-field"
      ];
      for (const selector of selectors) {
        const match = Array.from(page.querySelectorAll(selector)).find(isSearchField);
        if (match) return match;
      }
      return null;
    }

    function normalizeAddButtonsAndSearch() {
      const page = document.querySelector(".owner-page, .manager-page");
      if (!page) return;

      const addButtons = Array.from(page.querySelectorAll("button.primary-button, a.primary-button")).filter(isPageAddButton);
      addButtons.forEach(function (button) {
        button.classList.add("system-add-button");
      });

      const movableAddButtons = addButtons.filter(function (button) {
        if (button.closest(".empty-panel")) return false;
        return !button.closest(".toolbar-actions, .table-header-actions, .discount-actions, .table-actions") ||
          !isSearchField(button.nextElementSibling);
      });

      movableAddButtons.forEach(function (button) {
        const search = preferredSearchField(page);
        if (!search || search.previousElementSibling === button) return;
        const target = search.parentElement;
        if (!target || isInsideExcludedAddArea(target)) return;
        target.insertBefore(button, search);
        target.classList.add("add-search-actions");
      });
    }

    function observeAddSearchLayout() {
      if (window.__sakamotoAddSearchObserver) return;
      window.__sakamotoAddSearchObserver = new MutationObserver(function () {
        window.clearTimeout(window.__sakamotoAddSearchTimer);
        window.__sakamotoAddSearchTimer = window.setTimeout(normalizeAddButtonsAndSearch, 30);
      });
      window.__sakamotoAddSearchObserver.observe(document.body, { childList: true, subtree: true });
    }

    function customTimeControlsFor(select) {
      const timeFilter = select.closest(".time-filter");
      if (!timeFilter) return null;
      return timeFilter.querySelector(".custom-time-controls, [data-time-controls]");
    }

    function isCustomPeriodValue(value) {
      return String(value || "").trim().toLowerCase() === "custom";
    }

    function setNativeSelectValue(select, value) {
      if (!select) return;
      const wanted = String(value);
      const hasValue = Array.from(select.options || []).some(function (option) {
        return String(option.value) === wanted;
      });
      if (hasValue) select.value = wanted;
    }

    function syncPeriodTimeFilter(select, options) {
      if (!select || !select.matches("[data-time-filter], #time-filter, #receipt-time-filter, #summary-time-filter")) return;
      const page = select.closest(".owner-page, .manager-page");
      const reportPage = select.closest(".report-page");
      if (!page || !reportPage) return;
      const controls = customTimeControlsFor(select);
      if (!controls) return;
      const settings = options || {};
      const isCustom = isCustomPeriodValue(select.value);
      const timeFilter = select.closest(".time-filter");

      controls.hidden = !isCustom;
      controls.toggleAttribute("hidden", !isCustom);
      controls.setAttribute("aria-hidden", String(!isCustom));
      controls.classList.toggle("visible", isCustom);
      if (timeFilter) {
        timeFilter.classList.toggle("custom-selected", isCustom);
        if (!isCustom) {
          timeFilter.classList.remove("system-select-open");
          timeFilter.querySelectorAll(".system-select-open").forEach(function (element) {
            element.classList.remove("system-select-open");
          });
          timeFilter.querySelectorAll(".system-select-button[aria-expanded='true']").forEach(function (button) {
            button.setAttribute("aria-expanded", "false");
          });
        }
      }

      controls.querySelectorAll("select, input, button").forEach(function (control) {
        control.disabled = !isCustom;
      });

      if (!isCustom && settings.resetAllDayRange !== false) {
        setNativeSelectValue(controls.querySelector("[data-start-hour], #start-time"), "0");
        setNativeSelectValue(controls.querySelector("[data-end-hour], #end-time"), "23");
      }
    }

    function syncPeriodTimeFilters(root, options) {
      const scope = root || document;
      scope.querySelectorAll("[data-time-filter], #time-filter, #receipt-time-filter, #summary-time-filter").forEach(function (select) {
        syncPeriodTimeFilter(select, options);
      });
    }

    function bindPeriodTimeFilterSync() {
      if (window.__sakamotoPeriodTimeFilterSyncBound) return;
      window.__sakamotoPeriodTimeFilterSyncBound = true;
      document.addEventListener("change", function (event) {
        const select = event.target && event.target.closest && event.target.closest("[data-time-filter], #time-filter, #receipt-time-filter, #summary-time-filter");
        if (!select) return;
        syncPeriodTimeFilter(select, { resetAllDayRange: true });
      }, true);
    }

    function observePeriodTimeFilters() {
      if (window.__sakamotoPeriodTimeFilterObserver) return;
      window.__sakamotoPeriodTimeFilterObserver = new MutationObserver(function () {
        window.clearTimeout(window.__sakamotoPeriodTimeFilterTimer);
        window.__sakamotoPeriodTimeFilterTimer = window.setTimeout(function () {
          syncPeriodTimeFilters(document, { resetAllDayRange: false });
        }, 40);
      });
      window.__sakamotoPeriodTimeFilterObserver.observe(document.body, { childList: true, subtree: true });
    }

    function injectReportToolbarMobileLayout() {
      const id = "sakamoto-report-toolbar-mobile-layout";
      let style = document.getElementById(id);
      if (!style) {
        style = document.createElement("style");
        style.id = id;
        document.head.appendChild(style);
      } else if (style.nextSibling) {
        document.head.appendChild(style);
      }
      style.textContent = `
        @media (max-width: 768px) {
          .owner-page .report-page .export-header:has(.export-actions),
          .manager-page .report-page .export-header:has(.export-actions) {
            display: grid !important;
            grid-template-columns: minmax(70px, 1fr) 78px 104px !important;
            grid-template-areas: "title export fields" "search search search" !important;
            align-items: center !important;
            gap: 8px 6px !important;
            width: 100% !important;
            min-width: 0 !important;
            min-height: 50px !important;
            padding: 10px 12px !important;
            overflow: visible !important;
          }

          .owner-page .report-page .export-header:has(.export-actions):not(:has(.fields-wrapper)):not(:has(.fields-button)),
          .manager-page .report-page .export-header:has(.export-actions):not(:has(.fields-wrapper)):not(:has(.fields-button)) {
            grid-template-columns: minmax(92px, 1fr) auto !important;
            grid-template-areas: "title export" "search search" !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) > h2,
          .owner-page .report-page .export-header:has(.export-actions) > .table-title-group,
          .manager-page .report-page .export-header:has(.export-actions) > h2,
          .manager-page .report-page .export-header:has(.export-actions) > .table-title-group {
            grid-area: title !important;
            min-width: 0 !important;
            margin: 0 !important;
            justify-self: start !important;
          }

          .owner-page .report-page:not(.void-report-page) .export-header:has(.export-actions) h2,
          .manager-page .report-page:not(.void-report-page) .export-header:has(.export-actions) h2 {
            min-width: 0 !important;
            margin: 0 !important;
            font-size: 0.72rem !important;
            line-height: 1.2 !important;
            text-align: left !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) > .export-actions,
          .manager-page .report-page .export-header:has(.export-actions) > .export-actions {
            display: contents !important;
            width: auto !important;
            min-width: 0 !important;
            margin: 0 !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .search-field,
          .manager-page .report-page .export-header:has(.export-actions) .search-field {
            grid-area: search !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-self: stretch !important;
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            height: 38px !important;
            min-height: 38px !important;
            margin: 0 !important;
            overflow: hidden !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .search-field input,
          .manager-page .report-page .export-header:has(.export-actions) .search-field input {
            width: 100% !important;
            min-width: 0 !important;
            border: 0 !important;
            border-left: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: transparent !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .export-actions > .export-select,
          .owner-page .report-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
          .manager-page .report-page .export-header:has(.export-actions) .export-actions > .export-select,
          .manager-page .report-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper {
            grid-area: export !important;
            justify-self: end !important;
            width: 78px !important;
            min-width: 78px !important;
            max-width: 78px !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .export-select,
          .owner-page .report-page .export-header:has(.export-actions) .system-export-wrapper .system-select-button,
          .manager-page .report-page .export-header:has(.export-actions) .export-select,
          .manager-page .report-page .export-header:has(.export-actions) .system-export-wrapper .system-select-button {
            box-sizing: border-box !important;
            width: 78px !important;
            min-width: 78px !important;
            max-width: 78px !important;
            height: 34px !important;
            min-height: 34px !important;
            padding-left: 10px !important;
            padding-right: 22px !important;
            font-size: 0.74rem !important;
            font-weight: 750 !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .fields-wrapper,
          .manager-page .report-page .export-header:has(.export-actions) .fields-wrapper {
            grid-area: fields !important;
            justify-self: end !important;
            width: 104px !important;
            min-width: 104px !important;
            max-width: 104px !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .fields-button,
          .manager-page .report-page .export-header:has(.export-actions) .fields-button {
            position: relative !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: flex-start !important;
            box-sizing: border-box !important;
            width: 104px !important;
            min-width: 104px !important;
            max-width: 104px !important;
            height: 34px !important;
            min-height: 34px !important;
            justify-content: center !important;
            padding: 0 18px 0 8px !important;
            font-size: 0.58rem !important;
            font-weight: 750 !important;
            letter-spacing: 0 !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .fields-button > span:first-child,
          .manager-page .report-page .export-header:has(.export-actions) .fields-button > span:first-child {
            min-width: 0 !important;
            overflow: hidden !important;
            font-size: inherit !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .fields-button > span:first-child::before,
          .manager-page .report-page .export-header:has(.export-actions) .fields-button > span:first-child::before {
            content: none !important;
          }

          .owner-page .report-page .export-header:has(.export-actions) .fields-chevron,
          .manager-page .report-page .export-header:has(.export-actions) .fields-chevron {
            position: absolute !important;
            right: 8px !important;
            top: 50% !important;
            width: 6px !important;
            height: 6px !important;
            border-right: 1.5px solid currentColor !important;
            border-bottom: 1.5px solid currentColor !important;
            transform: translateY(-65%) rotate(45deg) !important;
            flex: 0 0 auto !important;
          }
        }

        @media (max-width: 340px) {
          .owner-page .report-page .export-header:has(.export-actions),
          .manager-page .report-page .export-header:has(.export-actions) {
            grid-template-columns: 78px 104px minmax(0, 1fr) !important;
            grid-template-areas: "title title title" "export fields ." "search search search" !important;
            justify-content: start !important;
          }

          .owner-page .report-page .export-header:has(.export-actions):not(:has(.fields-wrapper)):not(:has(.fields-button)),
          .manager-page .report-page .export-header:has(.export-actions):not(:has(.fields-wrapper)):not(:has(.fields-button)) {
            grid-template-columns: minmax(0, 1fr) auto !important;
            grid-template-areas: "title export" "search search" !important;
          }
        }
      `;
    }

    function injectTabletAddButtonStyles() {
      const id = "sakamoto-tablet-add-button-style";
      let style = document.getElementById(id);
      if (!style) {
        style = document.createElement("style");
        style.id = id;
        document.head.appendChild(style);
      }
      style.textContent = `
        @media (min-width: 721px) and (max-width: 1366px) {
          .owner-page .system-add-button,
          .manager-page .system-add-button,
          .owner-page button:is([class*="add"], [data-add], [data-add-store], [data-add-branch], [data-add-employee], [data-add-cashier], [data-open-redeemable-modal], [data-bulk-generate]),
          .manager-page button:is([class*="add"], [data-add], [data-add-store], [data-add-branch], [data-add-employee], [data-add-cashier], [data-open-redeemable-modal], [data-bulk-generate]),
          .owner-page :where(.page-toolbar, .toolbar-actions, .history-actions, .table-header-actions, .discount-actions, .table-actions, .table-action-right, .transfer-toolbar-actions, .adjust-table-actions, .redeemable-table-actions, .branch-header-actions, .store-admin-actions, .tax-receipt-actions, .header-actions, .action-group, .panel-header, .items-toolbar) > :where(.primary-button[class*="add"], .secondary-button[class*="add"], [class*="add"][class*="button"], button[data-add], button[data-add-store], button[data-add-branch], button[data-add-employee], button[data-add-cashier], button[data-open], button[data-open-redeemable-modal], button[data-create], button[data-bulk-generate]),
          .manager-page :where(.page-toolbar, .toolbar-actions, .history-actions, .table-header-actions, .discount-actions, .table-actions, .table-action-right, .transfer-toolbar-actions, .adjust-table-actions, .redeemable-table-actions, .branch-header-actions, .store-admin-actions, .tax-receipt-actions, .header-actions, .action-group, .panel-header, .items-toolbar) > :where(.primary-button[class*="add"], .secondary-button[class*="add"], [class*="add"][class*="button"], button[data-add], button[data-add-store], button[data-add-branch], button[data-add-employee], button[data-add-cashier], button[data-open], button[data-open-redeemable-modal], button[data-create], button[data-bulk-generate]) {
            align-items: center !important;
            background: #20242a !important;
            border: 1px solid #20242a !important;
            border-radius: 6px !important;
            color: #ffffff !important;
            display: inline-flex !important;
            flex: 0 0 auto !important;
            font-family: Arial, Helvetica, sans-serif !important;
            font-size: 0.78rem !important;
            font-weight: 400 !important;
            gap: 8px !important;
            height: 32px !important;
            justify-content: center !important;
            line-height: 1 !important;
            margin-top: 0 !important;
            margin-bottom: 0 !important;
            max-height: 32px !important;
            min-height: 32px !important;
            min-width: max-content !important;
            padding: 0 10px !important;
            white-space: nowrap !important;
            width: auto !important;
          }
        }
      `;
    }

    function tabletAddButtonTargets(root) {
      return Array.from((root || document).querySelectorAll([
        ".owner-page button[class*='add']",
        ".manager-page button[class*='add']",
        ".owner-page button[data-add]",
        ".manager-page button[data-add]",
        ".owner-page button[data-add-store]",
        ".manager-page button[data-add-store]",
        ".owner-page button[data-add-branch]",
        ".manager-page button[data-add-branch]",
        ".owner-page button[data-add-employee]",
        ".manager-page button[data-add-employee]",
        ".owner-page button[data-add-cashier]",
        ".manager-page button[data-add-cashier]",
        ".owner-page button[data-open-redeemable-modal]",
        ".manager-page button[data-open-redeemable-modal]",
        ".owner-page button[data-bulk-generate]",
        ".manager-page button[data-bulk-generate]"
      ].join(","))).filter(function (button) {
        return !button.closest(".modal-overlay, .modal-card, .date-popover, .system-select-menu");
      });
    }

    function applyTabletAddButtonDesign(root) {
      const isTablet = window.matchMedia("(min-width: 721px) and (max-width: 1366px)").matches;
      tabletAddButtonTargets(root).forEach(function (button) {
        if (!isTablet) {
          if (button.dataset.tabletAddButtonStyled !== "true") return;
          [
            "align-items", "background", "border", "border-radius", "color", "display", "flex",
            "font-family", "font-size", "font-weight", "gap", "height", "justify-content",
            "line-height", "margin-bottom", "margin-top", "max-height", "min-height",
            "min-width", "padding", "white-space", "width"
          ].forEach(function (property) {
            button.style.removeProperty(property);
          });
          delete button.dataset.tabletAddButtonStyled;
          return;
        }

        button.dataset.tabletAddButtonStyled = "true";
        button.style.setProperty("align-items", "center", "important");
        button.style.setProperty("background", "#20242a", "important");
        button.style.setProperty("border", "1px solid #20242a", "important");
        button.style.setProperty("border-radius", "6px", "important");
        button.style.setProperty("color", "#ffffff", "important");
        button.style.setProperty("display", "inline-flex", "important");
        button.style.setProperty("flex", "0 0 auto", "important");
        button.style.setProperty("font-family", "Arial, Helvetica, sans-serif", "important");
        button.style.setProperty("font-size", "0.78rem", "important");
        button.style.setProperty("font-weight", "400", "important");
        button.style.setProperty("gap", "8px", "important");
        button.style.setProperty("height", "32px", "important");
        button.style.setProperty("justify-content", "center", "important");
        button.style.setProperty("line-height", "1", "important");
        button.style.setProperty("margin-bottom", "0", "important");
        button.style.setProperty("margin-top", "0", "important");
        button.style.setProperty("max-height", "32px", "important");
        button.style.setProperty("min-height", "32px", "important");
        button.style.setProperty("min-width", "max-content", "important");
        button.style.setProperty("padding", "0 10px", "important");
        button.style.setProperty("white-space", "nowrap", "important");
        button.style.setProperty("width", "auto", "important");
      });
    }

    function observeTabletAddButtonDesign() {
      if (window.__sakamotoTabletAddButtonObserver) return;
      window.__sakamotoTabletAddButtonObserver = new MutationObserver(function () {
        window.clearTimeout(window.__sakamotoTabletAddButtonTimer);
        window.__sakamotoTabletAddButtonTimer = window.setTimeout(function () {
          applyTabletAddButtonDesign(document);
        }, 40);
      });
      window.__sakamotoTabletAddButtonObserver.observe(document.body, { childList: true, subtree: true });
      window.addEventListener("resize", function () {
        applyTabletAddButtonDesign(document);
      });
    }

    function initLayout() {
      const app = document.querySelector("[data-" + role + "-layout]");
      if (!app) return;
      injectCleanControlStyles();
      injectMobileModalCenteringStyles();
      injectMobilePaginationStyles();
      injectTabletAddButtonStyles();

      const routeAllowed = currentRouteAllowed();
      const pageClass = [prefix + "-page"]
        .concat(routeAllowed && config.extraPageClass ? [config.extraPageClass] : [])
        .concat(isReportHeaderTintRoute() ? ["report-header-tint-page"] : [])
        .join(" ");
      if (isReportHeaderTintRoute()) injectReportHeaderTintStyles();

      app.innerHTML = '' +
        '<div class="' + prefix + '-overlay" data-' + role + '-close></div>' +
        '<div class="' + prefix + '-layout">' +
          '<aside class="' + prefix + '-sidebar" aria-label="' + config.titleFallback + ' navigation">' +
            '<a class="' + prefix + '-brand" href="' + linkFor(config.brandHref) + '">' +
              '<img src="' + linkFor("../../assets/images/cropped_circle_image.png") + '" alt="Sakamoto logo">' +
              '<span><strong>Sakamoto POS</strong><span>' + config.brandSubtitle + "</span></span>" +
            "</a>" +
            '<nav class="' + prefix + '-nav">' + visibleNavItems.map(renderItem).join("") + "</nav>" +
          "</aside>" +
          '<main class="' + prefix + '-main">' +
            '<header class="' + prefix + '-top-header" aria-label="' + config.titleFallback + ' header">' +
              '<button class="' + prefix + '-menu-button" type="button" aria-label="Open sidebar">' +
                '<svg viewBox="0 0 24 24" fill="none"><path d="M4 7h16"></path><path d="M4 12h16"></path><path d="M4 17h16"></path></svg>' +
              "</button>" +
              '<div class="' + prefix + '-top-spacer"></div>' +
              (userProfileHidden() ? "" : renderUserSummary()) +
            "</header>" +
            '<section class="' + pageClass + '" aria-label="Page content"></section>' +
          "</main>" +
        "</div>";

      document.querySelectorAll("." + prefix + "-nav-toggle").forEach(function (toggle) {
        toggle.addEventListener("click", function () {
          const group = toggle.closest("." + prefix + "-nav-group");
          const isOpen = group.classList.toggle("open");
          toggle.setAttribute("aria-expanded", String(isOpen));
        });
      });
      bindInventoryNotificationTabs();

      document.querySelector("." + prefix + "-menu-button").addEventListener("click", function () {
        document.body.classList.add(prefix + "-sidebar-open");
      });

      document.querySelectorAll("[data-" + role + "-close], ." + prefix + "-nav a").forEach(function (target) {
        target.addEventListener("click", function (event) {
          if (target.hasAttribute("data-nav-placeholder")) {
            event.preventDefault();
          } else if (target.matches("." + prefix + "-nav a")) {
            recordNavigationStart(target, event);
          }
          document.body.classList.remove(prefix + "-sidebar-open");
        });
      });

      bindLogoutControls();
      bindUserPictureControls();
      updateUserSummaryBranch();
      bindProfileHeaderAlignment();
      bindProfileToolbarPlacement();
      hydrateCurrentUserFromSession().finally(retryPageBranchFilters);
      bindPeriodTimeFilterSync();

      window.setTimeout(renderFallbackPage, 0);
      window.setTimeout(function () { removeSingleBranchAllStoresControls(document); }, 170);
      observePageBranchFilter();
      observeSingleBranchAllStoresControls();
      window.setTimeout(clearSeedData, 30);
      window.setTimeout(function () { initSharedPagination(document); }, 80);
      window.setTimeout(function () { labelResponsiveTables(document); }, 90);
      window.setTimeout(normalizeAddButtonsAndSearch, 100);
      window.setTimeout(function () { applyTabletAddButtonDesign(document); }, 101);
      window.setTimeout(function () { syncPeriodTimeFilters(document, { resetAllDayRange: false }); }, 105);
      window.setTimeout(function () { bindFilterSelectAutosize(document); }, 110);
      window.setTimeout(injectCleanControlStyles, 120);
      window.setTimeout(injectMobileModalCenteringStyles, 125);
      window.setTimeout(injectMobilePaginationStyles, 128);
      window.setTimeout(injectReportToolbarMobileLayout, 129);
      window.setTimeout(injectTabletAddButtonStyles, 131);
      window.setTimeout(function () { enhanceCustomSelects(document); }, 130);
      window.setTimeout(function () { syncPeriodTimeFilters(document, { resetAllDayRange: false }); }, 135);
      window.setTimeout(function () { bindFilterSelectAutosize(document); }, 150);
      window.setTimeout(injectCleanControlStyles, 360);
      window.setTimeout(injectMobileModalCenteringStyles, 365);
      window.setTimeout(injectMobilePaginationStyles, 368);
      window.setTimeout(injectReportToolbarMobileLayout, 369);
      window.setTimeout(injectTabletAddButtonStyles, 371);
      window.setTimeout(function () { applyTabletAddButtonDesign(document); }, 372);
      window.setTimeout(function () { enhanceCustomSelects(document); }, 390);
      window.setTimeout(function () { syncPeriodTimeFilters(document, { resetAllDayRange: false }); }, 400);
      window.setTimeout(normalizeAddButtonsAndSearch, 420);
      window.setTimeout(function () { bindFilterSelectAutosize(document); }, 460);
      window.setTimeout(injectCleanControlStyles, 800);
      window.setTimeout(injectMobileModalCenteringStyles, 805);
      window.setTimeout(injectMobilePaginationStyles, 808);
      window.setTimeout(injectReportToolbarMobileLayout, 809);
      window.setTimeout(injectTabletAddButtonStyles, 811);
      window.setTimeout(function () { applyTabletAddButtonDesign(document); }, 812);
      window.setTimeout(normalizeAddButtonsAndSearch, 860);
      window.setTimeout(function () { bindFilterSelectAutosize(document); }, 900);
      window.setTimeout(function () { enhanceCustomSelects(document); }, 930);
      window.setTimeout(function () { syncPeriodTimeFilters(document, { resetAllDayRange: false }); }, 940);
      window.setTimeout(function () { removeSingleBranchAllStoresControls(document); }, 960);
      window.setTimeout(injectMobileModalCenteringStyles, 1400);
      window.setTimeout(injectMobilePaginationStyles, 1405);
      window.setTimeout(injectTabletAddButtonStyles, 1410);
      window.setTimeout(function () { applyTabletAddButtonDesign(document); }, 1411);
      window.setTimeout(injectTabletAddButtonStyles, 2500);
      window.setTimeout(injectTabletAddButtonStyles, 5000);
      window.setTimeout(function () { applyTabletAddButtonDesign(document); }, 2501);
      window.setTimeout(function () { applyTabletAddButtonDesign(document); }, 5001);
      observeSharedPagination();
      observeResponsiveTables();
      observeAddSearchLayout();
      observeFilterSelectAutosize();
      observeCustomSelects();
      observePeriodTimeFilters();
      observeTabletAddButtonDesign();
      window.addEventListener("focus", refreshStalePageBranchFilter);
      window.addEventListener("online", refreshStalePageBranchFilter);
      window.addEventListener("sakamoto:stores-changed", refreshPageBranchFilter);
      window.addEventListener("pageshow", function (event) {
        if (event.persisted) refreshStalePageBranchFilter();
      });
      window.addEventListener("storage", function (event) {
        if (event.key === "sakamotoStoresUpdatedAt") refreshPageBranchFilter();
      });
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) refreshStalePageBranchFilter();
      });
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initLayout);
    } else {
      initLayout();
    }
  }

  window.SakamotoRoleWorkspace = {
    init: initRoleWorkspace
  };
})();
