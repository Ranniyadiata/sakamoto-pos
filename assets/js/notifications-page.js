(function () {
  const FALLBACK_MODULES = [
    { key: "inventory", label: "Inventory" },
    { key: "purchase_orders", label: "Purchase Orders" },
    { key: "transfers", label: "Transfers" },
    { key: "sales", label: "Sales" },
    { key: "loyalty", label: "Loyalty" },
    { key: "system", label: "System" }
  ];
  const DEFAULT_PAGE_SIZE = 10;
  const MAX_NOTIFICATION_LOAD = 250;
  document.addEventListener("DOMContentLoaded", function () {
    if (!document.querySelector("[data-notification-history]")) return;
    waitForWorkspacePage(initNotificationHistoryPage);
  });

  function waitForWorkspacePage(callback) {
    let attempts = 0;
    const timer = window.setInterval(function () {
      const page = document.querySelector(".owner-page, .manager-page");
      attempts += 1;
      if (!page && attempts < 25) return;
      window.clearInterval(timer);
      if (page) callback(page);
    }, 20);
  }

  async function initNotificationHistoryPage(page) {
    const api = window.SakamotoApi;
    if (!api || typeof api.getNotifications !== "function") {
      renderUnavailable(page);
      return;
    }

    const state = {
      modules: FALLBACK_MODULES,
      stores: [],
      notifications: [],
      unreadCount: 0,
      dateRangeInitialized: false,
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE
    };

    renderShell(page, state);
    await Promise.all([
      loadModules(state),
      loadStores(state)
    ]);
    renderFilters(page, state);
    initializeDefaultDateRange(page, state);
    bindControls(page, state);
    bindRealtimeRefresh(page, state);
    await loadNotifications(page, state);
  }

  function renderUnavailable(page) {
    page.innerHTML = '<section class="notification-history-page"><div class="page-toolbar"><div class="page-title"><h1>Notifications</h1></div></div><section class="empty-panel"><div class="empty-content"><h2>Notifications are unavailable.</h2><p>Restart the POS server and try again.</p></div></section></section>';
  }

  function renderShell(page, state) {
    page.innerHTML = '' +
      '<section class="notification-history-page" aria-label="Notification history">' +
        '<div class="page-toolbar notification-history-toolbar">' +
          '<form class="notification-history-filters" data-notification-history-filters>' + filtersHtml(state) + '</form>' +
        '</div>' +
        '<section class="panel notification-history-panel">' +
          '<div class="notification-history-panel-header">' +
            '<div><h2>History</h2><span data-notification-history-count>Loading notifications...</span></div>' +
            '<button class="secondary-button notification-history-mark-all" type="button" data-notification-history-mark-all>Mark all read</button>' +
          '</div>' +
          '<div class="notification-history-list" data-notification-history-list>' +
            '<div class="notification-history-empty">Loading notifications...</div>' +
          '</div>' +
          '<div class="table-pagination notification-history-pagination" data-notification-history-pagination>' +
            '<div class="table-pagination-pager">' +
              '<button class="table-pagination-button" type="button" data-notification-history-prev>Previous</button>' +
              '<button class="table-pagination-button" type="button" data-notification-history-next>Next</button>' +
              '<span>Page:</span>' +
              '<input class="small-input" type="number" min="1" value="1" aria-label="Current page" data-notification-history-page>' +
              '<span data-notification-history-total-pages>of 1</span>' +
            '</div>' +
            '<label class="table-pagination-size"><span>Rows per page:</span><select class="rows-select" data-notification-history-page-size aria-label="Rows per page"><option value="10">10</option><option value="25">25</option><option value="50">50</option><option value="100">100</option></select></label>' +
          '</div>' +
        '</section>' +
      '</section>';
  }

  function renderFilters(page, state) {
    const form = page.querySelector("[data-notification-history-filters]");
    if (!form) return;
    const values = currentFilters(form);
    form.innerHTML = filtersHtml(state);
    delete form.dataset.bound;
    Object.keys(values).forEach(function (key) {
      if (form.elements[key]) form.elements[key].value = values[key];
    });
    updateDateRangeLabel(form);
    if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(form);
  }

  function initializeDefaultDateRange(page, state) {
    if (!page || !state || state.dateRangeInitialized) return;
    const form = page.querySelector("[data-notification-history-filters]");
    if (!form || !form.elements.dateFrom || !form.elements.dateTo) return;
    const range = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    form.elements.dateFrom.value = range[0];
    form.elements.dateTo.value = range[1];
    syncManualDateInputs(form);
    updateDateRangeLabel(form);
    clearActiveDateRange(form);
    state.dateRangeInitialized = true;
  }

  function filtersHtml(state) {
    const defaultRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    const defaultStart = defaultRange[0];
    const defaultEnd = defaultRange[1];
    const defaultLabel = formatDate(defaultStart) + " - " + formatDate(defaultEnd);
    const moduleOptions = (state.modules || FALLBACK_MODULES).map(function (module) {
      return '<option value="' + escapeHtml(module.key) + '">' + escapeHtml(module.label) + '</option>';
    }).join("");
    const storeOptions = (state.stores || []).map(function (store) {
      return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + '</option>';
    }).join("");
    return '' +
      '<div class="date-picker notification-history-date-picker" data-notification-date-picker>' +
        '<button class="date-control notification-history-date-control" type="button" aria-label="Open date range picker" aria-expanded="false" data-notification-date-trigger>' +
          '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M3 10h18"></path><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z"></path></svg><span data-notification-date-label>' + escapeHtml(defaultLabel) + '</span></span>' +
        '</button>' +
        '<div class="date-popover notification-history-date-popover" aria-label="Date range options">' +
          '<div class="quick-ranges">' +
            '<button class="quick-range" type="button" data-notification-range="today">Today</button>' +
            '<button class="quick-range" type="button" data-notification-range="yesterday">Yesterday</button>' +
            '<button class="quick-range" type="button" data-notification-range="thisWeek">This Week</button>' +
            '<button class="quick-range" type="button" data-notification-range="lastWeek">Last Week</button>' +
            '<button class="quick-range" type="button" data-notification-range="thisMonth">This Month</button>' +
            '<button class="quick-range" type="button" data-notification-range="lastMonth">Last Month</button>' +
            '<button class="quick-range" type="button" data-notification-range="last7">Last 7 Days</button>' +
            '<button class="quick-range" type="button" data-notification-range="last30">Last 30 Days</button>' +
          '</div>' +
          '<div class="manual-range">' +
            '<div class="manual-grid">' +
              '<div class="input-field"><label for="notification-start-date">Start date</label><input id="notification-start-date" type="date" value="' + escapeHtml(defaultStart) + '" placeholder="mm/dd/yyyy" data-notification-start-date></div>' +
              '<div class="input-field"><label for="notification-end-date">End date</label><input id="notification-end-date" type="date" value="' + escapeHtml(defaultEnd) + '" placeholder="mm/dd/yyyy" data-notification-end-date></div>' +
            '</div>' +
            '<div class="date-actions"><button class="cancel-date" type="button" data-notification-date-cancel>Cancel</button><button class="apply-date" type="button" data-notification-date-apply>Apply</button></div>' +
          '</div>' +
        '</div>' +
        '<input name="dateFrom" type="hidden" value="' + escapeHtml(defaultStart) + '" data-notification-date-from>' +
        '<input name="dateTo" type="hidden" value="' + escapeHtml(defaultEnd) + '" data-notification-date-to>' +
      '</div>' +
      '<label class="filter-control notification-history-filter"><select name="status" aria-label="Notification status"><option value="">All Statuses</option><option value="unread">Unread</option><option value="read">Read</option></select></label>' +
      '<label class="filter-control notification-history-filter"><select name="module" aria-label="Notification module"><option value="">All Modules</option>' + moduleOptions + '</select></label>' +
      '<label class="filter-control notification-history-filter"><select name="storeId" aria-label="Notification branch"><option value="">All Branches</option>' + storeOptions + '</select></label>';
  }

  async function loadModules(state) {
    const api = window.SakamotoApi;
    if (!api || typeof api.getNotificationModules !== "function") return;
    try {
      const result = await api.getNotificationModules();
      if (Array.isArray(result.modules) && result.modules.length) state.modules = result.modules;
    } catch (error) {}
  }

  async function loadStores(state) {
    const api = window.SakamotoApi;
    if (!api || typeof api.getStores !== "function") return;
    try {
      const result = await api.getStores();
      state.stores = Array.isArray(result.stores) ? result.stores : [];
    } catch (error) {
      state.stores = [];
    }
  }

  function bindControls(page, state) {
    const form = page.querySelector("[data-notification-history-filters]");
    if (form && form.dataset.bound !== "true") {
      form.dataset.bound = "true";
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        state.page = 1;
        loadNotifications(page, state);
      });
      form.querySelectorAll("select,input[name]").forEach(function (field) {
        field.addEventListener("change", function () {
          state.page = 1;
          loadNotifications(page, state);
        });
      });
    }

    bindDateRangePicker(page, state);

    const markAll = page.querySelector("[data-notification-history-mark-all]");
    if (markAll && markAll.dataset.bound !== "true") {
      markAll.dataset.bound = "true";
      markAll.addEventListener("click", async function () {
        const api = window.SakamotoApi;
        if (!api || typeof api.markAllNotificationsRead !== "function") return;
        markAll.disabled = true;
        try {
          const result = await api.markAllNotificationsRead();
          syncHeaderBadge(result && result.unreadCount);
          await loadNotifications(page, state);
        } finally {
          markAll.disabled = false;
        }
      });
    }

    const list = page.querySelector("[data-notification-history-list]");
    if (list && list.dataset.bound !== "true") {
      list.dataset.bound = "true";
      list.addEventListener("click", async function (event) {
        const api = window.SakamotoApi;
        const emailButton = event.target.closest("[data-notification-history-email]");
        if (emailButton) {
          const id = emailButton.getAttribute("data-notification-history-email");
          if (!id || !api || typeof api.sendNotificationEmail !== "function") return;
          emailButton.disabled = true;
          emailButton.textContent = "Sending...";
          try {
            const result = await api.sendNotificationEmail(id);
            emailButton.textContent = result && result.deliveryStatus === "sent" ? "Email sent" : "Email queued";
            await loadNotifications(page, state);
          } catch (error) {
            emailButton.textContent = "Send failed";
            window.setTimeout(function () {
              emailButton.disabled = false;
              emailButton.textContent = "Send email";
            }, 1800);
          }
          return;
        }

        const button = event.target.closest("[data-notification-history-read]");
        if (!button) return;
        const id = button.getAttribute("data-notification-history-read");
        if (!id || !api || typeof api.markNotificationRead !== "function") return;
        button.disabled = true;
        try {
          const result = await api.markNotificationRead(id);
          syncHeaderBadge(result && result.unreadCount);
          await loadNotifications(page, state);
        } finally {
          button.disabled = false;
        }
      });
    }

    const previousPage = page.querySelector("[data-notification-history-prev]");
    if (previousPage && previousPage.dataset.bound !== "true") {
      previousPage.dataset.bound = "true";
      previousPage.addEventListener("click", function () {
        state.page -= 1;
        renderPaginatedNotifications(page, state);
      });
    }

    const nextPage = page.querySelector("[data-notification-history-next]");
    if (nextPage && nextPage.dataset.bound !== "true") {
      nextPage.dataset.bound = "true";
      nextPage.addEventListener("click", function () {
        state.page += 1;
        renderPaginatedNotifications(page, state);
      });
    }

    const pageInput = page.querySelector("[data-notification-history-page]");
    if (pageInput && pageInput.dataset.bound !== "true") {
      pageInput.dataset.bound = "true";
      pageInput.addEventListener("change", function () {
        state.page = Number(pageInput.value || 1);
        renderPaginatedNotifications(page, state);
      });
    }

    const pageSize = page.querySelector("[data-notification-history-page-size]");
    if (pageSize && pageSize.dataset.bound !== "true") {
      pageSize.dataset.bound = "true";
      pageSize.addEventListener("change", function () {
        state.pageSize = Number(pageSize.value || DEFAULT_PAGE_SIZE);
        state.page = 1;
        renderPaginatedNotifications(page, state);
      });
    }
  }

  function bindDateRangePicker(page, state) {
    const picker = page.querySelector("[data-notification-date-picker]");
    if (!picker || picker.dataset.bound === "true") return;
    picker.dataset.bound = "true";
    const form = page.querySelector("[data-notification-history-filters]");
    const trigger = picker.querySelector("[data-notification-date-trigger]");
    const apply = picker.querySelector("[data-notification-date-apply]");
    const cancel = picker.querySelector("[data-notification-date-cancel]");
    const ranges = getDateRanges();

    syncManualDateInputs(form);
    updateDateRangeLabel(form);

    if (trigger) {
      trigger.addEventListener("click", function () {
        const isOpen = picker.classList.toggle("open");
        trigger.setAttribute("aria-expanded", String(isOpen));
      });
    }

    picker.querySelectorAll("[data-notification-range]").forEach(function (button) {
      button.addEventListener("click", function () {
        const range = ranges[button.dataset.notificationRange];
        if (!range || !form) return;
        form.elements.dateFrom.value = range[0];
        form.elements.dateTo.value = range[1];
        syncManualDateInputs(form);
        updateDateRangeLabel(form);
        setActiveDateRange(form, button.dataset.notificationRange);
        picker.classList.remove("open");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
        state.page = 1;
        loadNotifications(page, state);
      });
    });

    if (apply) {
      apply.addEventListener("click", function () {
        const start = picker.querySelector("[data-notification-start-date]");
        const end = picker.querySelector("[data-notification-end-date]");
        if (!form || !start || !end) return;
        form.elements.dateFrom.value = start.value || "";
        form.elements.dateTo.value = end.value || "";
        updateDateRangeLabel(form);
        clearActiveDateRange(form);
        picker.classList.remove("open");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
        state.page = 1;
        loadNotifications(page, state);
      });
    }

    if (cancel) {
      cancel.addEventListener("click", function () {
        syncManualDateInputs(form);
        picker.classList.remove("open");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
      });
    }

    document.addEventListener("click", function (event) {
      if (!picker.contains(event.target)) {
        picker.classList.remove("open");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
      }
    });
  }

  function syncManualDateInputs(form) {
    if (!form) return;
    const start = form.querySelector("[data-notification-start-date]");
    const end = form.querySelector("[data-notification-end-date]");
    if (start && form.elements.dateFrom) start.value = form.elements.dateFrom.value || "";
    if (end && form.elements.dateTo) end.value = form.elements.dateTo.value || "";
  }

  function updateDateRangeLabel(form) {
    if (!form) return;
    const label = form.querySelector("[data-notification-date-label]");
    if (!label) return;
    const start = form.elements.dateFrom ? form.elements.dateFrom.value : "";
    const end = form.elements.dateTo ? form.elements.dateTo.value : "";
    label.textContent = start && end ? formatDate(start) + " - " + formatDate(end) : "Date Range";
  }

  function setActiveDateRange(form, activeRange) {
    if (!form) return;
    form.querySelectorAll("[data-notification-range]").forEach(function (button) {
      button.classList.toggle("active", button.dataset.notificationRange === activeRange);
    });
  }

  function clearActiveDateRange(form) {
    if (!form) return;
    form.querySelectorAll("[data-notification-range]").forEach(function (button) {
      button.classList.remove("active");
    });
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value + "T00:00:00");
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }

  function getDateRanges() {
    return window.SakamotoReportDateRangePicker.getDateRanges();
  }

  async function loadNotifications(page, state) {
    const api = window.SakamotoApi;
    const list = page.querySelector("[data-notification-history-list]");
    const count = page.querySelector("[data-notification-history-count]");
    const markAll = page.querySelector("[data-notification-history-mark-all]");
    if (!list || !api) return;
    list.innerHTML = '<div class="notification-history-empty">Loading notifications...</div>';
    if (count) count.textContent = "Loading notifications...";
    try {
      const result = await api.getNotifications(Object.assign(currentFilters(page.querySelector("[data-notification-history-filters]")), { limit: MAX_NOTIFICATION_LOAD }));
      state.notifications = Array.isArray(result.notifications) ? result.notifications : [];
      state.unreadCount = Number(result.unreadCount || 0);
      state.page = 1;
      syncHeaderBadge(state.unreadCount);
      if (markAll) markAll.hidden = state.unreadCount <= 0;
      renderPaginatedNotifications(page, state);
    } catch (error) {
      state.notifications = [];
      state.unreadCount = 0;
      list.innerHTML = '<div class="notification-history-empty">Unable to load notifications.</div>';
      if (count) count.textContent = "Request failed";
      updatePagination(page, state);
    }
  }

  function renderPaginatedNotifications(page, state) {
    const list = page.querySelector("[data-notification-history-list]");
    const count = page.querySelector("[data-notification-history-count]");
    if (!list) return;
    const notifications = state.notifications || [];
    const totalPages = Math.max(1, Math.ceil(notifications.length / state.pageSize));
    state.page = Math.min(totalPages, Math.max(1, Number(state.page || 1)));
    const start = (state.page - 1) * state.pageSize;
    const visibleNotifications = notifications.slice(start, start + state.pageSize);
    if (count) {
      const startLabel = notifications.length ? start + 1 : 0;
      const endLabel = notifications.length ? start + visibleNotifications.length : 0;
      count.textContent = startLabel + "-" + endLabel + " of " + notifications.length + " shown" + (Number(state.unreadCount || 0) > 0 ? " | " + state.unreadCount + " unread" : "");
    }
    renderList(list, visibleNotifications, state);
    updatePagination(page, state);
  }

  function updatePagination(page, state) {
    const notifications = state.notifications || [];
    const totalPages = Math.max(1, Math.ceil(notifications.length / state.pageSize));
    const hasNotifications = notifications.length > 0;
    const previousPage = page.querySelector("[data-notification-history-prev]");
    const nextPage = page.querySelector("[data-notification-history-next]");
    const pageInput = page.querySelector("[data-notification-history-page]");
    const totalPagesLabel = page.querySelector("[data-notification-history-total-pages]");
    const pageSize = page.querySelector("[data-notification-history-page-size]");
    state.page = Math.min(totalPages, Math.max(1, Number(state.page || 1)));
    if (previousPage) previousPage.disabled = !hasNotifications || state.page <= 1;
    if (nextPage) nextPage.disabled = !hasNotifications || state.page >= totalPages;
    if (pageInput) {
      pageInput.value = state.page;
      pageInput.max = totalPages;
      pageInput.disabled = !hasNotifications;
    }
    if (totalPagesLabel) totalPagesLabel.textContent = "of " + totalPages;
    if (pageSize) {
      pageSize.value = String(state.pageSize);
      pageSize.disabled = !hasNotifications;
    }
  }

  function bindRealtimeRefresh(page, state) {
    if (!page || page.dataset.notificationHistoryRealtimeBound === "true") return;
    page.dataset.notificationHistoryRealtimeBound = "true";
    let refreshTimer = null;
    window.addEventListener("sakamoto:notifications-updated", function () {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(function () {
        loadNotifications(page, state);
      }, 120);
    });
  }

  function currentFilters(form) {
    if (!form) return {};
    return {
      status: form.elements.status ? form.elements.status.value : "",
      module: form.elements.module ? form.elements.module.value : "",
      storeId: form.elements.storeId ? form.elements.storeId.value : "",
      dateFrom: form.elements.dateFrom ? form.elements.dateFrom.value : "",
      dateTo: form.elements.dateTo ? form.elements.dateTo.value : ""
    };
  }

  function renderList(list, notifications, state) {
    if (!notifications.length) {
      list.innerHTML = '<div class="notification-history-empty">No notifications match the current filters.</div>';
      return;
    }
    list.innerHTML = notifications.map(function (notification) {
      const unread = !notification.isRead && !notification.readAt;
      const severity = String(notification.severity || "info").toLowerCase();
      const emailStatus = String(notification.emailDeliveryStatus || "").toLowerCase();
      const emailFinished = emailStatus === "sent";
      const emailQueued = ["pending", "processing", "retry_scheduled"].includes(emailStatus);
      const emailButtonLabel = emailFinished ? "Email sent" : (emailQueued ? "Email queued" : (emailStatus === "failed" ? "Retry email" : "Send email"));
      return '' +
        '<article class="notification-history-item ' + (unread ? "is-unread " : "") + 'severity-' + escapeHtml(severity) + '">' +
          '<span class="notification-history-dot" aria-hidden="true"></span>' +
          '<div class="notification-history-body">' +
            '<div class="notification-history-title-row">' +
              '<h3>' + escapeHtml(notification.title || "Notification") + '</h3>' +
              '<span>' + escapeHtml(timeLabel(notification.createdAt)) + '</span>' +
            '</div>' +
            '<p>' + escapeHtml(notification.message || "") + '</p>' +
            '<div class="notification-history-meta">' +
              '<span>' + escapeHtml(moduleLabel(notification.module, state)) + '</span>' +
              (notification.storeName ? '<span>' + escapeHtml(notification.storeName) + '</span>' : "") +
              (emailStatus ? '<span>Email: ' + escapeHtml(emailDeliveryLabel(emailStatus)) + '</span>' : "") +
              '<span>' + (unread ? "Unread" : "Read") + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="notification-history-actions">' +
            '<button class="text-button notification-history-email" type="button" data-notification-history-email="' + escapeHtml(notification.id) + '"' + (emailFinished || emailQueued ? ' disabled' : '') + '>' + emailButtonLabel + '</button>' +
            (unread ? '<button class="text-button notification-history-read" type="button" data-notification-history-read="' + escapeHtml(notification.id) + '">Mark read</button>' : "") +
          '</div>' +
        '</article>';
    }).join("");
  }

  function emailDeliveryLabel(status) {
    const labels = {
      pending: "Pending",
      processing: "Sending",
      retry_scheduled: "Retry scheduled",
      sent: "Sent",
      failed: "Permanently failed"
    };
    return labels[String(status || "").toLowerCase()] || "Not queued";
  }

  function moduleLabel(value, state) {
    const key = String(value || "").trim();
    const match = (state.modules || FALLBACK_MODULES).find(function (module) {
      return module.key === key;
    });
    return match ? match.label : (key ? key.replace(/_/g, " ").replace(/\b\w/g, function (letter) { return letter.toUpperCase(); }) : "System");
  }

  function timeLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function syncHeaderBadge(count) {
    const normalized = Math.max(0, Number(count || 0));
    document.querySelectorAll("[data-user-notifications]").forEach(function (shell) {
      shell.setAttribute("data-unread-count", String(normalized));
      const badge = shell.querySelector("[data-notification-badge]");
      const trigger = shell.querySelector("[data-notification-trigger]");
      if (badge) badge.hidden = normalized <= 0;
      if (trigger) {
        const label = normalized > 0 ? "Notifications, " + normalized + " unread" : "Notifications";
        trigger.setAttribute("aria-label", label);
        trigger.title = label;
      }
    });
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }
})();
