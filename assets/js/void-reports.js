(function () {
  function start() {
    const path = window.location.pathname.toLowerCase();
    const type = path.includes("voided-items") ? "items" : path.includes("voided-sales") ? "sales" : "";
    if (!type) return;
    waitForReportShell(type, 0);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  function waitForReportShell(type, attempt) {
    const page = document.querySelector(".owner-page, .manager-page");
    if (page && window.SakamotoApi && window.SakamotoReportDateRangePicker) {
      if (page.dataset.voidReportInitialized === "true") return;
      page.dataset.databaseConnected = "true";
      render(page, type);
      return;
    }
    if (attempt >= 50) {
      console.warn("[void-audit] report.init_failed", {
        type,
        hasPage: Boolean(page),
        hasApi: Boolean(window.SakamotoApi),
        hasDatePicker: Boolean(window.SakamotoReportDateRangePicker)
      });
      return;
    }
    window.setTimeout(function () {
      waitForReportShell(type, attempt + 1);
    }, 50);
  }

  const config = {
    items: {
      title: "Voided Items",
      label: "Voided items report",
      endpoint: "getVoidedItemsReport",
      filename: "voided-items-report",
      empty: "No voided items found",
      columns: [
        ["dateTime", "Date & Time", formatDateTime, "dateTime"],
        ["voidId", "Void ID", text, "voidId"],
        ["branch", "Branch", text, "branch"],
        ["productName", "Product Name", text, "productName"],
        ["cashierName", "Cashier Name", text, "cashierName"],
        ["authorizedBy", "Authorized By", text, "authorizedBy"],
        ["totalAmountVoided", "Total Amount Voided", formatMoney, "totalAmountVoided"]
      ]
    },
    sales: {
      title: "Voided Sales",
      label: "Voided sales report",
      endpoint: "getVoidedSalesReport",
      filename: "voided-sales-report",
      empty: "No voided sales found",
      columns: [
        ["dateTime", "Date & Time", formatDateTime, "dateTime"],
        ["voidId", "Void ID", text, "voidId"],
        ["transactionNumber", "Transaction Number", text, "transactionNumber"],
        ["branch", "Branch", text, "branch"],
        ["cashierName", "Cashier Name", text, "cashierName"],
        ["finalAmount", "Final Amount", formatMoney, "finalAmount"],
        ["authorizedBy", "Authorized By", text, "authorizedBy"]
      ]
    }
  };

  function render(page, type) {
    const report = config[type];
    const state = {
      type,
      rows: [],
      selected: null,
      page: 1,
      pageSize: 10,
      totalPages: 1,
      total: 0,
      sortBy: "dateTime",
      sortDir: "desc",
      searchTimer: null,
      loadSeq: 0,
      pendingLoadKey: "",
      lastSuccessfulLoadKey: "",
      analyticsLoadSeq: 0,
      topLimit: 5
    };
    page.dataset.voidReportInitialized = "true";
    page.dataset.databaseConnected = "true";
    page.innerHTML = markup(report, type);
    injectStyles();
    const initialRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: initialRange[0],
      endDate: initialRange[1],
      activePreset: "",
      onApply: function () {
        state.page = 1;
        load(page, state);
      }
    });
    bind(page, state);
    if ((page.classList.contains("owner-page") || page.classList.contains("manager-page")) && (type === "items" || type === "sales")) {
      bindMobileRankingLimit(page);
    }
    if (type === "items" || type === "sales") {
      populateTimeFilterHours(page);
      page.querySelector("[data-time-filter]").value = "allDay";
      syncTimeFilterState(page);
    }
    refreshSelects(page);
    load(page, state);
  }

  function voidTimeFilterMarkup(type) {
    const filterId = "void-" + type + "-time-filter";
    return `
      <div class="time-filter void-items-time-group">
        <label class="filter-control" for="${filterId}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"></path><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"></path></svg>
          <select class="filter-select" id="${filterId}" data-time-filter aria-label="Time filter" data-menu-skip-selected="true">
            <option value="allDay" selected>All Day</option><option value="custom">Custom Period</option>
          </select>
        </label>
        <div class="custom-time-controls" data-time-controls hidden aria-label="Custom time range">
          <select class="time-select void-items-time-select" data-start-hour aria-label="Start time"></select>
          <span>to</span>
          <select class="time-select void-items-time-select" data-end-hour aria-label="End time"></select>
        </div>
      </div>`;
  }

  function populateTimeFilterHours(page) {
    const labels = [
      "12 AM", "1 AM", "2 AM", "3 AM", "4 AM", "5 AM",
      "6 AM", "7 AM", "8 AM", "9 AM", "10 AM", "11 AM",
      "12 PM", "1 PM", "2 PM", "3 PM", "4 PM", "5 PM",
      "6 PM", "7 PM", "8 PM", "9 PM", "10 PM", "11 PM"
    ];
    const options = labels.map(function (label, hour) {
      return '<option value="' + hour + '">' + label + "</option>";
    }).join("");
    page.querySelector("[data-start-hour]").innerHTML = options;
    page.querySelector("[data-end-hour]").innerHTML = options;
    page.querySelector("[data-end-hour]").value = "23";
  }

  function syncTimeFilterState(page) {
    const isCustom = value(page, "[data-time-filter]") === "custom";
    const controls = page.querySelector("[data-time-controls]");
    const group = controls.closest(".time-filter");
    controls.hidden = !isCustom;
    controls.toggleAttribute("hidden", !isCustom);
    controls.setAttribute("aria-hidden", String(!isCustom));
    controls.classList.toggle("visible", isCustom);
    group.classList.toggle("custom-selected", isCustom);
    controls.querySelectorAll("select").forEach(function (control) {
      control.disabled = !isCustom;
    });
    if (!isCustom) {
      page.querySelector("[data-start-hour]").value = "0";
      page.querySelector("[data-end-hour]").value = "23";
    }
  }

  function markup(report, type) {
    return `
      <section class="report-page void-report-page void-report-${type}" aria-label="${report.label}">
        <div class="report-toolbar void-report-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("void-" + type)}
          ${type === "items" || type === "sales" ? voidTimeFilterMarkup(type) : ""}
          <div class="filter-row void-report-filter-row" aria-label="Report filters">
            <label class="filter-control" for="void-${type}-store-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
              <select class="filter-select" id="void-${type}-store-filter" data-store-filter data-page-managed-store-filter="true" data-native-report-filter="true" aria-label="Branch filter"><option value="">All Branches</option></select>
            </label>
            <label class="filter-control" for="void-${type}-cashier-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
              <select class="filter-select" id="void-${type}-cashier-filter" data-cashier-filter data-native-report-filter="true" aria-label="Cashier filter"><option value="">All Cashiers</option></select>
            </label>
            <label class="filter-control" for="void-${type}-authorizer-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path><path d="m17 11 2 2 4-4"></path></svg>
              <select class="filter-select" id="void-${type}-authorizer-filter" data-authorizer-filter data-native-report-filter="true" aria-label="Authorized by filter"><option value="">All Approvers</option></select>
            </label>
          </div>
        </div>
        ${type === "items" ? voidAnalyticsMarkup() : type === "sales" ? voidSalesAnalyticsMarkup() : ""}
        <section class="export-panel table-panel void-report-panel" aria-label="${report.title} table">
          <div class="export-header">
            <div class="table-title-group">
              <h2 class="report-table-heading report-main-heading">${report.title}</h2>
            </div>
            <div class="export-actions">
              <label class="search-field">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input type="search" data-report-search placeholder="Search audit records" aria-label="Search audit records">
              </label>
              <select class="export-select" data-export aria-label="Export report"><option value="">Export as</option><option value="excel">Excel</option><option value="pdf">PDF</option></select>
            </div>
          </div>
          <div class="table-wrap">
            <table class="report-table void-report-table" data-dynamic-table="true">
              <thead><tr>${report.columns.map(function (column) { return sortableHeader(column); }).join("")}</tr></thead>
              <tbody data-report-body><tr class="empty-row"><td colspan="${report.columns.length}"><div class="void-empty-state">Loading ${report.title.toLowerCase()}...</div></td></tr></tbody>
            </table>
          </div>
          <div class="table-footer">
            <div class="pager">
              <button type="button" data-prev-page>Previous</button>
              <button type="button" data-next-page>Next</button>
              <span>Page:</span><input class="small-input" type="number" min="1" value="1" data-page-input aria-label="Current page"><span data-page-total>of 1</span>
            </div>
            <label class="table-settings"><span>Rows per page:</span><select class="rows-select" data-page-size aria-label="Rows per page"><option selected>10</option><option>25</option><option>50</option><option>100</option></select></label>
          </div>
        </section>
        <div class="void-detail-backdrop" data-detail-modal aria-hidden="true">
          <section class="void-detail-card" role="dialog" aria-modal="true" aria-labelledby="void-detail-title">
            <div class="void-detail-header">
              <h2 id="void-detail-title">${report.title} Detail</h2>
              <button class="modal-close-button" type="button" data-close-detail aria-label="Close">x</button>
            </div>
            <div class="void-detail-content" data-detail-content></div>
          </section>
        </div>
      </section>`;
  }

  function voidAnalyticsMarkup() {
    return `
      <section class="void-analytics" aria-label="Void Activity Analytics" aria-live="polite">
        <div class="void-kpis">
          <article class="void-kpi">
            <span>Total Voided Items</span>
            <strong data-total-voided-items>0</strong>
          </article>
          <article class="void-kpi">
            <span>Total Void Transactions</span>
            <strong data-total-void-transactions>0</strong>
          </article>
          <article class="void-kpi">
            <span>Most Voided Item</span>
            <strong data-most-voided-item>—</strong>
            <small data-most-voided-item-count>0 items voided</small>
          </article>
          <article class="void-kpi">
            <span>Cashier with Most Voids</span>
            <strong data-cashier-most-voids>—</strong>
            <small data-cashier-most-voids-count>0 transactions</small>
          </article>
        </div>
        <section class="void-activity-panel" aria-label="Void Activity">
          <div class="void-activity-heading">
            <label class="void-activity-limit">Show:
              <select data-void-ranking-limit aria-label="Number of void activity rankings">
                <option value="5">Top 5</option>
                <option value="10">Top 10</option>
              </select>
            </label>
            <h2 class="report-main-heading">Void Activity</h2>
          </div>
          <div class="void-activity-grid">
            <article class="void-ranking-card">
              <div class="void-ranking-heading"><h3>Cashier with Most Voided Items</h3></div>
              <ol class="void-ranking" data-cashier-void-ranking><li class="void-ranking-empty">Loading...</li></ol>
            </article>
            <article class="void-ranking-card">
              <div class="void-ranking-heading"><h3>Most Frequent Void Approver</h3></div>
              <ol class="void-ranking" data-approver-void-ranking><li class="void-ranking-empty">Loading...</li></ol>
            </article>
          </div>
        </section>
      </section>`;
  }

  function voidSalesAnalyticsMarkup() {
    return `
      <section class="void-analytics" aria-label="Voided Sales Analytics" aria-live="polite">
        <div class="void-kpis">
          <article class="void-kpi">
            <span>Total Voided Sales</span>
            <strong data-total-voided-sales>0</strong>
          </article>
          <article class="void-kpi">
            <span>Total Voided Amount</span>
            <strong data-total-voided-amount>—</strong>
          </article>
          <article class="void-kpi">
            <span>Cashier with Most Voided Sales</span>
            <strong data-top-void-sales-cashier>—</strong>
            <small data-top-void-sales-cashier-total>0 sales</small>
          </article>
          <article class="void-kpi">
            <span>Most Frequent Void Approver</span>
            <strong data-top-void-sales-approver>—</strong>
            <small data-top-void-sales-approver-total>0 approvals</small>
          </article>
        </div>
        <section class="void-activity-panel" aria-label="Void Sales Analytics">
          <div class="void-activity-heading">
            <label class="void-activity-limit">Show:
              <select data-void-ranking-limit aria-label="Number of void sales rankings">
                <option value="5">Top 5</option>
                <option value="10">Top 10</option>
              </select>
            </label>
            <h2 class="report-main-heading">Void Sales Analytics</h2>
          </div>
          <div class="void-activity-grid">
            <article class="void-ranking-card">
              <div class="void-ranking-heading"><h3>Cashiers with Most Voided Sales</h3></div>
              <ol class="void-ranking" data-void-sales-cashier-ranking><li class="void-ranking-empty">Loading...</li></ol>
            </article>
            <article class="void-ranking-card">
              <div class="void-ranking-heading"><h3>Most Frequent Void Approvers</h3></div>
              <ol class="void-ranking" data-void-sales-approver-ranking><li class="void-ranking-empty">Loading...</li></ol>
            </article>
          </div>
        </section>
      </section>`;
  }

  function bind(page, state) {
    ["[data-store-filter]", "[data-cashier-filter]", "[data-authorizer-filter]", "[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      const element = page.querySelector(selector);
      if (!element) return;
      element.addEventListener("change", function () {
        state.page = 1;
        load(page, state);
      });
    });
    const timeFilter = page.querySelector("[data-time-filter]");
    if (timeFilter) timeFilter.addEventListener("change", function () {
      syncTimeFilterState(page);
      state.page = 1;
      load(page, state);
    });
    const rankingLimit = page.querySelector("[data-void-ranking-limit]");
    if (rankingLimit) rankingLimit.addEventListener("change", function () {
      state.topLimit = Number(rankingLimit.value) === 10 ? 10 : 5;
      if (state.type === "sales") renderSalesAnalytics(page, state.salesAnalyticsRows || []);
      else loadAnalytics(page, state);
    });
    page.querySelector("[data-report-search]").addEventListener("input", function () {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(function () {
        state.page = 1;
        load(page, state, state.type === "items");
      }, 250);
    });
    page.querySelector("[data-page-size]").addEventListener("change", function (event) {
      state.pageSize = Number(event.target.value || 10);
      state.page = 1;
      load(page, state, false);
    });
    page.querySelector("[data-prev-page]").addEventListener("click", function () {
      state.page = Math.max(1, state.page - 1);
      load(page, state, false);
    });
    page.querySelector("[data-next-page]").addEventListener("click", function () {
      state.page = Math.min(state.totalPages, state.page + 1);
      load(page, state, false);
    });
    page.querySelector("[data-page-input]").addEventListener("change", function (event) {
      state.page = Math.min(state.totalPages, Math.max(1, Number(event.target.value || 1)));
      load(page, state, false);
    });
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      const format = event.target.value;
      event.target.value = "";
      if (!format) return;
      if (state.type === "items") {
        exportFilteredReport(page, state, format);
      } else {
        if (format === "excel") exportExcel(state);
        if (format === "pdf") exportFilteredReport(page, state, format);
      }
    });
    page.querySelectorAll("[data-sort]").forEach(function (button) {
      button.addEventListener("click", function () {
        const nextSort = button.dataset.sort;
        if (state.sortBy === nextSort) {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        } else {
          state.sortBy = nextSort;
          state.sortDir = "asc";
        }
        state.page = 1;
        load(page, state, false);
      });
    });
    page.querySelectorAll("[data-close-detail]").forEach(function (button) {
      button.addEventListener("click", function () {
        closeDetail(page);
      });
    });
    page.querySelector("[data-detail-modal]").addEventListener("click", function (event) {
      if (event.target === event.currentTarget) closeDetail(page);
    });
  }

  async function load(page, state, refreshAnalytics) {
    const report = config[state.type];
    const requestParams = params(page, state);
    const requestKey = JSON.stringify(requestParams);
    if (requestKey === state.pendingLoadKey || requestKey === state.lastSuccessfulLoadKey) return;
    if (state.type === "items" && refreshAnalytics !== false) state.analyticsLoadSeq += 1;
    const requestSeq = ++state.loadSeq;
    state.lastSuccessfulLoadKey = "";
    state.pendingLoadKey = requestKey;
    const body = page.querySelector("[data-report-body]");
    body.innerHTML = '<tr class="empty-row"><td colspan="' + report.columns.length + '"><div class="void-empty-state">Loading ' + report.title.toLowerCase() + "...</div></td></tr>";
    try {
      const result = await window.SakamotoApi[report.endpoint](requestParams);
      if (requestSeq !== state.loadSeq) return;
      state.rows = result.rows || [];
      state.total = Number(result.pagination && result.pagination.total || state.rows.length);
      state.totalPages = Math.max(1, Number(result.pagination && result.pagination.totalPages || 1));
      state.page = Math.min(state.totalPages, Math.max(1, Number(result.pagination && result.pagination.page || state.page)));
      populateFilters(page, result.filters || {});
      renderTable(page, state);
      refreshSelects(page);
      applyBranchAccessVisibility(page, result.filters && result.filters.stores);
      state.pendingLoadKey = "";
      state.lastSuccessfulLoadKey = requestKey;
      if (refreshAnalytics !== false) loadAnalytics(page, state);
      console.info("[void-audit] report.api_response", {
        type: state.type,
        rows: state.rows.length,
        total: state.total,
        page: state.page,
        endpoint: report.endpoint
      });
    } catch (error) {
      if (requestSeq !== state.loadSeq) return;
      state.pendingLoadKey = "";
      console.error("[void-audit] report.load_failed", {
        type: state.type,
        endpoint: report.endpoint,
        params: params(page, state),
        error: error
      });
      state.rows = [];
      state.total = 0;
      state.totalPages = 1;
      state.page = 1;
      body.innerHTML = '<tr class="empty-row"><td colspan="' + report.columns.length + '"><div class="void-empty-state"><strong>Unable to load report</strong><span>' + escapeHtml(error.message || "Request failed.") + "</span></div></td></tr>";
      updatePager(page, state);
      if (refreshAnalytics !== false) loadAnalytics(page, state);
    }
  }

  async function loadAnalytics(page, state) {
    if (state.type === "sales") {
      await loadSalesAnalytics(page, state);
      return;
    }
    if (state.type !== "items") return;
    const requestSeq = ++state.analyticsLoadSeq;
    try {
      const result = await window.SakamotoApi.getVoidedItemsAnalytics({
        startDate: value(page, "[data-start-date]"),
        endDate: value(page, "[data-end-date]"),
        startHour: selectedStartHour(page),
        endHour: selectedEndHour(page),
        storeId: value(page, "[data-store-filter]"),
        cashierId: value(page, "[data-cashier-filter]"),
        authorizedById: value(page, "[data-authorizer-filter]"),
        search: value(page, "[data-report-search]"),
        topLimit: state.topLimit
      });
      if (requestSeq !== state.analyticsLoadSeq) return;
      renderAnalytics(page, result || {});
    } catch (error) {
      if (requestSeq !== state.analyticsLoadSeq) return;
      console.error("[void-audit] analytics.load_failed", {
        params: {
          startDate: value(page, "[data-start-date]"),
          endDate: value(page, "[data-end-date]"),
          startHour: selectedStartHour(page),
          endHour: selectedEndHour(page),
          storeId: value(page, "[data-store-filter]"),
          cashierId: value(page, "[data-cashier-filter]"),
          authorizedById: value(page, "[data-authorizer-filter]"),
          search: value(page, "[data-report-search]"),
          topLimit: state.topLimit
        },
        error: error
      });
      renderAnalyticsError(page, error);
    }
  }

  async function loadSalesAnalytics(page, state) {
    const requestSeq = ++state.analyticsLoadSeq;
    try {
      const query = params(page, state);
      query.page = 1;
      query.pageSize = 100;
      const firstPage = await window.SakamotoApi.getVoidedSalesReport(query);
      const rows = (firstPage && firstPage.rows || []).slice();
      const totalPages = Math.max(1, Number(firstPage && firstPage.pagination && firstPage.pagination.totalPages || 1));
      for (let currentPage = 2; currentPage <= totalPages; currentPage += 1) {
        query.page = currentPage;
        const result = await window.SakamotoApi.getVoidedSalesReport(query);
        rows.push.apply(rows, result && result.rows || []);
        if (requestSeq !== state.analyticsLoadSeq) return;
      }
      if (requestSeq !== state.analyticsLoadSeq) return;
      state.salesAnalyticsRows = rows;
      renderSalesAnalytics(page, rows);
      refreshSelects(page);
    } catch (error) {
      if (requestSeq !== state.analyticsLoadSeq) return;
      console.error("[void-audit] sales_analytics.load_failed", {
        params: params(page, state),
        error: error
      });
      renderSalesAnalyticsError(page, error);
    }
  }

  function renderSalesAnalytics(page, rows) {
    const totalAmount = rows.reduce(function (sum, row) {
      return sum + Number(row.finalAmount || 0);
    }, 0);
    const cashiers = aggregateSalesRanking(rows, "cashierName");
    const approvers = aggregateSalesRanking(rows, "authorizedBy");
    page.querySelector("[data-total-voided-sales]").textContent = formatQuantity(rows.length);
    page.querySelector("[data-total-voided-amount]").textContent = plainMoney(totalAmount);
    page.querySelector("[data-top-void-sales-cashier]").textContent = cashiers[0] ? cashiers[0].name : "—";
    page.querySelector("[data-top-void-sales-cashier-total]").textContent = cashiers[0]
      ? formatQuantity(cashiers[0].count) + " sales · " + plainMoney(cashiers[0].amount)
      : "0 sales";
    page.querySelector("[data-top-void-sales-approver]").textContent = approvers[0] ? approvers[0].name : "—";
    page.querySelector("[data-top-void-sales-approver-total]").textContent = approvers[0]
      ? formatQuantity(approvers[0].count) + " approvals · " + plainMoney(approvers[0].amount)
      : "0 approvals";
    renderSalesRanking(page.querySelector("[data-void-sales-cashier-ranking]"), cashiers, "No voided sales for the selected filters.");
    renderSalesRanking(page.querySelector("[data-void-sales-approver-ranking]"), approvers, "No voided sales for the selected filters.");
  }

  function aggregateSalesRanking(rows, field) {
    const grouped = new Map();
    rows.forEach(function (row) {
      const name = String(row[field] || "").trim();
      if (!name) return;
      const aggregate = grouped.get(name) || { name, count: 0, amount: 0 };
      aggregate.count += 1;
      aggregate.amount += Number(row.finalAmount || 0);
      grouped.set(name, aggregate);
    });
    return Array.from(grouped.values()).sort(function (left, right) {
      return right.count - left.count || right.amount - left.amount || left.name.localeCompare(right.name);
    });
  }

  function renderSalesRanking(list, rows, emptyMessage) {
    const limit = Number(list.closest(".void-analytics").querySelector("[data-void-ranking-limit]").value) === 10 ? 10 : 5;
    const rankedRows = rows.slice(0, limit);
    if (!rankedRows.length) {
      list.innerHTML = '<li class="void-ranking-empty">' + escapeHtml(emptyMessage) + "</li>";
      return;
    }
    list.innerHTML = rankedRows.map(function (row, index) {
      return '<li class="void-ranking-row"><div class="void-ranking-main"><span class="void-ranking-rank">' + (index + 1) + '</span>' +
        '<span class="void-ranking-copy"><strong title="' + escapeHtml(row.name) + '">' + escapeHtml(row.name) + '</strong></span>' +
        '<b>' + escapeHtml(formatQuantity(row.count)) + "</b></div></li>";
    }).join("");
  }

  function renderSalesAnalyticsError(page, error) {
    const message = "Unable to load void sales analytics: " + (error && error.message || "Request failed.");
    ["[data-total-voided-sales]", "[data-total-voided-amount]", "[data-top-void-sales-cashier-total]", "[data-top-void-sales-approver-total]"].forEach(function (selector) {
      page.querySelector(selector).textContent = "—";
    });
    page.querySelector("[data-top-void-sales-cashier]").textContent = "—";
    page.querySelector("[data-top-void-sales-approver]").textContent = "—";
    renderRanking(page.querySelector("[data-void-sales-cashier-ranking]"), [], message);
    renderRanking(page.querySelector("[data-void-sales-approver-ranking]"), [], message);
  }

  function renderAnalytics(page, result) {
    const summary = result.summary || {};
    const mostVoidedItem = summary.mostVoidedItem || {};
    const cashierLeader = summary.cashierWithMostVoids || {};
    page.querySelector("[data-total-voided-items]").textContent = formatQuantity(summary.totalVoidedItems);
    page.querySelector("[data-total-void-transactions]").textContent = formatQuantity(summary.totalVoidTransactions);
    page.querySelector("[data-most-voided-item]").textContent = mostVoidedItem.name || "—";
    page.querySelector("[data-most-voided-item-count]").textContent = formatQuantity(mostVoidedItem.voidCount) + " items voided";
    page.querySelector("[data-cashier-most-voids]").textContent = cashierLeader.name || "—";
    page.querySelector("[data-cashier-most-voids-count]").textContent = formatQuantity(cashierLeader.voidCount) + " transactions";
    renderRanking(page.querySelector("[data-cashier-void-ranking]"), result.cashierRankings || [], "No void activity for the selected filters.");
    renderRanking(page.querySelector("[data-approver-void-ranking]"), result.approverRankings || [], "No void activity for the selected filters.");
    refreshSelects(page);
  }

  function renderAnalyticsError(page, error) {
    const message = "Unable to load void activity: " + (error && error.message || "Request failed.");
    ["[data-total-voided-items]", "[data-total-void-transactions]", "[data-most-voided-item-count]", "[data-cashier-most-voids-count]"].forEach(function (selector) {
      page.querySelector(selector).textContent = "—";
    });
    page.querySelector("[data-most-voided-item]").textContent = "—";
    page.querySelector("[data-cashier-most-voids]").textContent = "—";
    renderRanking(page.querySelector("[data-cashier-void-ranking]"), [], message);
    renderRanking(page.querySelector("[data-approver-void-ranking]"), [], message);
  }

  function renderRanking(list, rows, emptyMessage) {
    if (!rows.length) {
      list.innerHTML = '<li class="void-ranking-empty">' + escapeHtml(emptyMessage) + "</li>";
      return;
    }
    list.innerHTML = rows.map(function (row, index) {
      return '<li class="void-ranking-row"><div class="void-ranking-main"><span class="void-ranking-rank">' + (index + 1) + '</span>' +
        '<span class="void-ranking-copy"><strong title="' + escapeHtml(row.name || "") + '">' + escapeHtml(row.name || "—") + '</strong></span>' +
        '<b>' + escapeHtml(formatQuantity(row.count)) + "</b></div></li>";
    }).join("");
  }

  function params(page, state) {
    return {
      startDate: value(page, "[data-start-date]"),
      endDate: value(page, "[data-end-date]"),
      startHour: selectedStartHour(page),
      endHour: selectedEndHour(page),
      storeId: value(page, "[data-store-filter]"),
      cashierId: value(page, "[data-cashier-filter]"),
      authorizedById: value(page, "[data-authorizer-filter]"),
      search: value(page, "[data-report-search]"),
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      page: state.page,
      pageSize: state.pageSize
    };
  }

  function selectedStartHour(page) {
    return value(page, "[data-time-filter]") === "custom" ? value(page, "[data-start-hour]") : "";
  }

  function selectedEndHour(page) {
    return value(page, "[data-time-filter]") === "custom" ? value(page, "[data-end-hour]") : "";
  }

  function renderTable(page, state) {
    const report = config[state.type];
    const body = page.querySelector("[data-report-body]");
    if (!state.rows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="' + report.columns.length + '"><div class="void-empty-state"><strong>' + report.empty + '</strong><span>No approved void audit records match the selected filters.</span></div></td></tr>';
    } else {
      body.innerHTML = state.rows.map(function (row, index) {
        return '<tr class="void-report-row" data-row-index="' + index + '" tabindex="0" aria-label="View details for void record ' + escapeHtml(row.voidId || row.id || "") + '">' + report.columns.map(function (column) {
          const value = column[2](row[column[0]], row);
          return '<td data-label="' + escapeHtml(column[1]) + '" class="' + columnClass(column[0]) + '">' + value + "</td>";
        }).join("") + "</tr>";
      }).join("");
      body.querySelectorAll("[data-row-index]").forEach(function (row) {
        row.addEventListener("click", function () {
          openDetail(page, state, Number(row.dataset.rowIndex));
        });
        row.addEventListener("keydown", function (event) {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          openDetail(page, state, Number(row.dataset.rowIndex));
        });
      });
    }
    updateSortIndicators(page, state);
    updatePager(page, state);
  }

  function updatePager(page, state) {
    page.querySelector("[data-page-input]").value = Math.min(state.totalPages, Math.max(1, state.page || 1));
    page.querySelector("[data-page-total]").textContent = "of " + state.totalPages;
    page.querySelector("[data-prev-page]").disabled = state.page <= 1;
    page.querySelector("[data-next-page]").disabled = state.page >= state.totalPages;
  }

  function populateFilters(page, filters) {
    populateSelect(page.querySelector("[data-store-filter]"), "All Branches", filters.stores);
    populateSelect(page.querySelector("[data-cashier-filter]"), "All Cashiers", filters.cashiers);
    populateSelect(page.querySelector("[data-authorizer-filter]"), "All Approvers", filters.authorizers);
  }

  function populateSelect(select, label, rows) {
    if (!select) return;
    const current = select.value;
    const options = rows || [];
    const showAllOption = label !== "All Branches" ||
      !window.SakamotoStoreAccess ||
      window.SakamotoStoreAccess.canShowAllStoresOption(options);
    select.innerHTML = (showAllOption ? '<option value="">' + label + "</option>" : "") + options.map(function (row) {
      return '<option value="' + escapeHtml(row.id) + '">' + escapeHtml(row.name) + "</option>";
    }).join("");
    if (Array.from(select.options).some(option => option.value === current)) {
      select.value = current;
    } else {
      select.value = !showAllOption && options[0] ? String(options[0].id) : "";
    }
  }

  function applyBranchAccessVisibility(page, stores) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, stores);
    }
  }

  function openDetail(page, state, index) {
    const row = state.rows[index];
    if (!row) return;
    state.selected = row;
    const modal = page.querySelector("[data-detail-modal]");
    page.querySelector("[data-detail-content]").innerHTML = detailMarkup(row, state.type);
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  }

  function closeDetail(page) {
    const modal = page.querySelector("[data-detail-modal]");
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }

  function detailMarkup(row, type) {
    const fields = type === "items"
      ? compactDetailFields([
        ["Date & Time", plainDateTime(row.dateTime)],
        ["Void ID", row.voidId || row.id],
        ["Transaction Number", row.transactionNumber],
        ["Receipt Number", row.receiptNumber],
        ["Branch", row.branch],
        ["Product Name", row.productName || row.itemName],
        ["Category", row.category],
        ["Quantity Voided", formatQuantity(row.quantityVoided)],
        ["Unit Price", plainMoney(row.unitPrice)],
        ["Total Amount Voided", plainMoney(row.totalAmountVoided)],
        ["Cashier Name", row.cashierName],
        ["Authorized Manager/Owner Name", row.authorizedBy],
        ["Authorized Role", row.authorizedRole],
        ["Void Reason", row.voidReason]
      ])
      : [
        ["Date & Time", plainDateTime(row.dateTime)],
        ["Void ID", row.voidId || row.id],
        ["Transaction Number", row.transactionNumber],
        ["Receipt Number", row.receiptNumber],
        ["Branch", row.branch],
        ["Original Sale Amount", plainMoney(row.originalTotal || row.totalSaleAmount)],
        ["Discount Amount", plainMoney(row.discountAmount)],
        ["Tax Amount", plainMoney(row.taxAmount)],
        ["Final Amount", plainMoney(row.finalAmount)],
        ["Cashier Name", row.cashierName],
        ["Authorized Manager/Owner Name", row.authorizedBy],
        ["Authorized Role", row.authorizedRole],
        ["Void Reason", row.voidReason]
      ];
    const items = type === "sales" && row.detail && Array.isArray(row.detail.items) ? row.detail.items : [];
    return '<div class="void-detail-grid">' + fields.map(function (field) {
      return '<div class="' + detailFieldClass(field[0]) + '"><span>' + escapeHtml(field[0]) + '</span><strong>' + escapeHtml(field[1] ?? "") + "</strong></div>";
    }).join("") + "</div>" + (items.length ? saleItemsMarkup(items) : "");
  }

  function detailFieldClass(label) {
    return label === "Void Reason" ? "void-detail-wide" : "";
  }

  function compactDetailFields(fields) {
    return fields.filter(function (field) {
      const label = field[0];
      const value = String(field[1] ?? "").trim();
      if (label === "Transaction Number") return Boolean(value);
      if (label === "Receipt Number") return Boolean(value) && value !== "Not issued";
      return true;
    });
  }

  function saleItemsMarkup(items) {
    return '<section class="void-detail-items"><h3>Voided Sale Items</h3><div class="void-detail-items-scroll"><table><thead><tr><th>Item</th><th>Category</th><th>Qty</th><th>Unit Price</th><th>Line Total</th></tr></thead><tbody>' +
      items.map(function (item) {
        return "<tr><td>" + escapeHtml(item.name || item.itemName || item.productName || "") + "</td><td>" + escapeHtml(item.category || item.itemCategory || "") + "</td><td>" + escapeHtml(formatQuantity(item.quantity)) + "</td><td>" + escapeHtml(plainMoney(item.unitPrice)) + "</td><td>" + escapeHtml(plainMoney(item.lineTotal)) + "</td></tr>";
      }).join("") + "</tbody></table></div></section>";
  }

  function exportRows(state) {
    const report = config[state.type];
    return [report.columns.map(function (column) { return column[1]; })].concat(state.rows.map(function (row) {
      return report.columns.map(function (column) {
        return plainCell(column[2](row[column[0]], row));
      });
    }));
  }

  function exportExcel(state) {
    const report = config[state.type];
    const html = "<table>" + exportRows(state).map(function (row, index) {
      const tag = index ? "td" : "th";
      return "<tr>" + row.map(function (value) { return "<" + tag + ">" + escapeHtml(value) + "</" + tag + ">"; }).join("") + "</tr>";
    }).join("") + "</table>";
    download(report.filename + ".xls", html, "application/vnd.ms-excel");
  }

  async function exportFilteredReport(page, state, format) {
    try {
      const rows = await fetchAllVoidedRows(page, state);
      if (format === "pdf" && !rows.length) {
        window.SakamotoReportExportModal.showNoRecords(page, state.type === "items" ? "voided item" : "voided sale");
        return;
      }
      if (format === "excel") {
        exportItemsExcel(rows);
      } else if (format === "pdf") {
        exportVoidedPdf(page, state, rows);
      }
    } catch (error) {
      console.error("[void-audit] report.export_failed", {
        type: state.type,
        format,
        params: params(page, state),
        error
      });
      window.alert("Unable to export the filtered report: " + (error.message || "Request failed."));
    }
  }

  async function fetchAllVoidedRows(page, state) {
    const report = config[state.type];
    const query = params(page, state);
    query.page = 1;
    query.pageSize = 100;
    const getReport = window.SakamotoApi[report.endpoint].bind(window.SakamotoApi);
    const firstPage = await getReport(query);
    const rows = (firstPage && firstPage.rows || []).slice();
    const totalPages = Math.max(1, Number(firstPage && firstPage.pagination && firstPage.pagination.totalPages || 1));
    for (let currentPage = 2; currentPage <= totalPages; currentPage += 1) {
      query.page = currentPage;
      const result = await getReport(query);
      rows.push.apply(rows, result && result.rows || []);
    }
    return rows;
  }

  function exportItemsExcel(rows) {
    const report = config.items;
    const html = "<table>" + exportRowsForRows(report, rows).map(function (row, index) {
      const tag = index ? "td" : "th";
      return "<tr>" + row.map(function (value) { return "<" + tag + ">" + escapeHtml(value) + "</" + tag + ">"; }).join("") + "</tr>";
    }).join("") + "</table>";
    download(report.filename + ".xls", html, "application/vnd.ms-excel");
  }

  function exportVoidedPdf(page, state, rows) {
    const report = config[state.type];
    const data = exportRowsForRows(report, rows);
    const headers = data[0] || [];
    const bodyRows = data.slice(1);
    const pageWidth = 1191;
    const pageHeight = 842;
    const margin = 30;
    const tableWidth = pageWidth - margin * 2;
    const weights = state.type === "items"
      ? { dateTime: 1.4, voidId: 0.8, branch: 1.1, productName: 2, cashierName: 1.1, authorizedBy: 1.1, totalAmountVoided: 1.3 }
      : { dateTime: 1.3, voidId: 0.8, transactionNumber: 1.4, branch: 1.1, cashierName: 1.1, finalAmount: 1.2, authorizedBy: 1.1 };
    const weightTotal = report.columns.reduce(function (total, column) {
      return total + (weights[column[0]] || 1);
    }, 0);
    const pdfColumns = report.columns.map(function (column, index) {
      const previousWidth = report.columns.slice(0, index).reduce(function (total, previous) {
        return total + tableWidth * (weights[previous[0]] || 1) / weightTotal;
      }, 0);
      const weight = weights[column[0]] || 1;
      return {
        x: margin + previousWidth,
        width: index === report.columns.length - 1
          ? pageWidth - margin - (margin + previousWidth)
          : tableWidth * weight / weightTotal,
        padding: 8,
        align: column[0] === "totalAmountVoided" || column[0] === "finalAmount" ? "right" : "left"
      };
    });
    const dateLabel = page.querySelector("[data-date-label]");
    const metadataParts = [dateLabel && dateLabel.textContent.trim()];
    [
      ["[data-store-filter]", "Branch"],
      ["[data-cashier-filter]", "Cashier"],
      ["[data-authorizer-filter]", "Authorized by"]
    ].forEach(function (filter) {
      const select = page.querySelector(filter[0]);
      const selected = select && select.options[select.selectedIndex];
      if (selected && selected.value) metadataParts.push(filter[1] + ": " + selected.textContent.trim());
    });
    const search = value(page, "[data-report-search]").trim();
    if (search) metadataParts.push("Search: " + search);
    const metadata = metadataParts.filter(Boolean).join(" | ");
    const textColumnIndexes = report.columns.map(function (column, index) {
      return column[0] === "totalAmountVoided" || column[0] === "finalAmount" ? -1 : index;
    }).filter(function (index) { return index >= 0; });
    const rowLayouts = bodyRows.map(function (row) {
      const wrapped = {};
      let lineCount = 1;
      textColumnIndexes.forEach(function (index) {
        wrapped[index] = voidPdfWrap(row[index], pdfColumns[index], 10);
        lineCount = Math.max(lineCount, wrapped[index].length);
      });
      return { row: row, wrapped: wrapped, height: Math.max(18, lineCount * 12 + 6) };
    });
    const rowCapacity = pageHeight - 132 - margin;
    const rowPages = [];
    let currentRows = [];
    let currentHeight = 0;
    rowLayouts.forEach(function (layout) {
      if (currentRows.length && currentHeight + layout.height > rowCapacity) {
        rowPages.push(currentRows);
        currentRows = [];
        currentHeight = 0;
      }
      currentRows.push(layout);
      currentHeight += layout.height;
    });
    if (currentRows.length || !rowPages.length) rowPages.push(currentRows);

    const pages = rowPages.map(function (pageRows, pageIndex) {
      const commands = [];
      voidPdfText(commands, report.title, margin, pageHeight - 42, 18, "F2");
      voidPdfCell(commands, metadata, { x: margin, width: tableWidth - 80, align: "left" }, pageHeight - 62, 10, "F1");
      voidPdfText(commands, "Page " + (pageIndex + 1) + " of " + rowPages.length, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      voidPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);
      headers.forEach(function (header, columnIndex) {
        voidPdfCell(commands, header, pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
      });
      voidPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      if (!pageRows.length) {
        voidPdfText(commands, report.empty + ".", margin, pageHeight - 135, 10, "F1");
      } else {
        let usedHeight = 0;
        pageRows.forEach(function (layout) {
          const y = pageHeight - 132 - usedHeight;
          layout.row.forEach(function (value, columnIndex) {
            if (layout.wrapped[columnIndex]) {
              layout.wrapped[columnIndex].forEach(function (line, lineIndex) {
                voidPdfText(commands, line, pdfColumns[columnIndex].x + pdfColumns[columnIndex].padding, y - lineIndex * 12, 10, "F1");
              });
            } else {
              voidPdfCell(commands, value, pdfColumns[columnIndex], y, 10, "F1");
            }
          });
          usedHeight += layout.height;
        });
      }
      return commands.join("\n");
    });
    download(report.filename + ".pdf", voidMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function voidPdfWrap(value, column, size) {
    const contentWidth = Math.max(1, column.width - (column.padding || 0) * 2);
    const limit = Math.max(1, Math.floor(contentWidth / (size * 0.48)));
    const words = String(value == null ? "" : value).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    words.forEach(function (word) {
      while (word.length > limit) {
        if (line) {
          lines.push(line);
          line = "";
        }
        lines.push(word.slice(0, limit));
        word = word.slice(limit);
      }
      if (!word) return;
      const candidate = line ? line + " " + word : word;
      if (candidate.length > limit) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  function voidPdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value).replace(/₱/g, "PHP ");
    const padding = column.padding || 0;
    const contentX = column.x + padding;
    const contentWidth = Math.max(1, column.width - padding * 2);
    const limit = Math.max(1, Math.floor(contentWidth / (size * 0.48)));
    const displayed = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(contentX, contentX + contentWidth - displayed.length * size * 0.48)
      : contentX;
    voidPdfText(commands, displayed, x, y, size, font);
  }

  function voidPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + voidPdfEscape(value) + ") Tj ET");
  }

  function voidPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function voidPdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function voidMinimalPdf(pageContents, width, height) {
    const objects = ["<< /Type /Catalog /Pages 2 0 R >>", null];
    const contentIds = [];
    const pageIds = [];
    pageContents.forEach(function (content) {
      const contentId = objects.length + 1;
      contentIds.push(contentId);
      objects.push("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
    });
    const regularFontId = objects.length + 1;
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const boldFontId = objects.length + 1;
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    contentIds.forEach(function (contentId) {
      const pageId = objects.length + 1;
      pageIds.push(pageId);
      objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Resources << /Font << /F1 " + regularFontId + " 0 R /F2 " + boldFontId + " 0 R >> >> /Contents " + contentId + " 0 R >>");
    });
    objects[1] = "<< /Type /Pages /Kids [" + pageIds.map(function (id) { return id + " 0 R"; }).join(" ") + "] /Count " + pageIds.length + " >>";
    let pdf = "%PDF-1.4\n";
    const offsets = [];
    objects.forEach(function (object, index) {
      offsets.push(pdf.length);
      pdf += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
    });
    const xrefOffset = pdf.length;
    pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
    offsets.forEach(function (offset) {
      pdf += String(offset).padStart(10, "0") + " 00000 n \n";
    });
    pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
    return pdf;
  }

  function exportRowsForRows(report, rows) {
    return [report.columns.map(function (column) { return column[1]; })].concat((rows || []).map(function (row) {
      return report.columns.map(function (column) {
        return plainCell(column[2](row[column[0]], row));
      });
    }));
  }

  function value(root, selector) {
    const element = root.querySelector(selector);
    return element ? element.value : "";
  }

  function sortableHeader(column) {
    const sortKey = column[3];
    const className = columnClass(column[0]);
    if (!sortKey) return '<th class="' + className + '">' + escapeHtml(column[1]) + "</th>";
    return '<th class="' + className + '"><button class="void-sort-button" type="button" data-sort="' + escapeHtml(sortKey) + '">' +
      '<span>' + escapeHtml(column[1]) + '</span><span class="void-sort-indicator" data-sort-indicator="' + escapeHtml(sortKey) + '"></span>' +
      "</button></th>";
  }

  function columnClass(key) {
    const classes = ["void-column-" + String(key || "").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()];
    if (key === "totalAmountVoided" || key === "finalAmount") classes.push("void-amount-cell");
    return classes.join(" ");
  }

  function updateSortIndicators(page, state) {
    page.querySelectorAll("[data-sort-indicator]").forEach(function (indicator) {
      const active = indicator.dataset.sortIndicator === state.sortBy;
      indicator.textContent = active ? (state.sortDir === "asc" ? "▲" : "▼") : "";
    });
  }

  function text(value) {
    return escapeHtml(value ?? "");
  }

  function optionalText(value) {
    return escapeHtml(value ?? "");
  }

  function formatMoney(value) {
    return escapeHtml(plainMoney(value));
  }

  function plainMoney(value) {
    return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0));
  }

  function formatQuantity(value) {
    const number = Number(value || 0);
    return Number.isInteger(number) ? String(number) : number.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  }

  function formatDateTime(value) {
    return escapeHtml(plainDateTime(value));
  }

  function plainDateTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("en-PH", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "numeric",
      minute: "2-digit"
    }).format(date);
  }

  function plainCell(value) {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = String(value ?? "");
    return wrapper.textContent || wrapper.innerText || "";
  }

  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function refreshSelects(page) {
    if (typeof window.SakamotoResizeFilterSelects === "function") {
      window.SakamotoResizeFilterSelects(page);
    }
  }

  function bindMobileRankingLimit(page) {
    const select = page.querySelector("[data-void-ranking-limit]");
    const mobile = window.matchMedia("(max-width: 720px)");
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "void-mobile-ranking-trigger";
    trigger.id = "void-mobile-ranking-limit";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-controls", trigger.id + "-menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", select.getAttribute("aria-label") || "Choose an option");
    const value = document.createElement("span");
    trigger.appendChild(value);
    select.insertAdjacentElement("afterend", trigger);

    const menu = document.createElement("div");
    menu.className = "void-mobile-ranking-menu";
    menu.id = trigger.id + "-menu";
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", select.getAttribute("aria-label") || "Options");
    menu.hidden = true;
    document.body.appendChild(menu);

    let open = false;

    function sync() {
      const selected = select.options[select.selectedIndex];
      value.textContent = selected ? selected.textContent.trim() : "";
      trigger.setAttribute("aria-label", (select.getAttribute("aria-label") || "Choose an option") + ": " + value.textContent);
      Array.from(menu.children).forEach(function (optionButton) {
        const selectedOption = optionButton.dataset.value === select.value;
        optionButton.setAttribute("aria-selected", String(selectedOption));
        if (selectedOption) trigger.setAttribute("aria-activedescendant", optionButton.id);
      });
    }

    function renderOptions() {
      menu.replaceChildren();
      Array.from(select.options).forEach(function (option, optionIndex) {
        if (option.disabled || option.hidden) return;
        const menuOption = document.createElement("div");
        menuOption.className = "void-mobile-ranking-option";
        menuOption.id = trigger.id + "-option-" + optionIndex;
        menuOption.setAttribute("role", "option");
        menuOption.setAttribute("tabindex", "-1");
        menuOption.dataset.value = option.value;
        menuOption.textContent = option.textContent.trim();
        menuOption.addEventListener("click", function () {
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          close(true);
        });
        menuOption.addEventListener("keydown", function (event) {
          const options = Array.from(menu.children);
          const currentIndex = options.indexOf(menuOption);
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const delta = event.key === "ArrowDown" ? 1 : -1;
            options[(currentIndex + delta + options.length) % options.length].focus();
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            options[event.key === "Home" ? 0 : options.length - 1].focus();
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            menuOption.click();
          } else if (event.key === "Escape") {
            event.preventDefault();
            close(true);
          }
        });
        menu.appendChild(menuOption);
      });
      sync();
    }

    function placeMenu() {
      const rect = trigger.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(rect.width, viewportWidth);
      menu.style.width = width + "px";
      menu.style.maxHeight = Math.max(0, viewportHeight - 16) + "px";
      const height = menu.getBoundingClientRect().height;
      const left = Math.max(0, Math.min(rect.left, viewportWidth - width));
      let top = rect.bottom;
      if (top + height > viewportHeight && rect.top - height >= 0) top = rect.top - height;
      else top = Math.max(0, Math.min(top, viewportHeight - height));
      menu.style.left = left + "px";
      menu.style.top = top + "px";
    }

    function close(returnFocus) {
      if (!open) return;
      open = false;
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (returnFocus) trigger.focus();
    }

    function showMenu() {
      if (!mobile.matches || open) return;
      renderOptions();
      open = true;
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      placeMenu();
      const selected = Array.from(menu.children).find(function (option) {
        return option.dataset.value === select.value;
      });
      if (selected) selected.focus();
    }

    trigger.addEventListener("click", function (event) {
      event.preventDefault();
      if (open) close(false);
      else showMenu();
    });
    trigger.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        showMenu();
      } else if (event.key === "Escape") {
        close(false);
      }
    });
    select.addEventListener("change", sync);

    function updateMode() {
      if (mobile.matches) {
        select.classList.add("void-mobile-ranking-native");
        select.setAttribute("aria-hidden", "true");
        select.tabIndex = -1;
        trigger.hidden = false;
      } else {
        close(false);
        select.classList.remove("void-mobile-ranking-native");
        select.removeAttribute("aria-hidden");
        select.removeAttribute("tabindex");
        trigger.hidden = true;
      }
    }

    document.addEventListener("pointerdown", function (event) {
      if (open && !menu.contains(event.target) && !trigger.contains(event.target)) close(false);
    });
    window.addEventListener("resize", function () {
      updateMode();
      if (open) close(false);
    });
    window.addEventListener("scroll", function () {
      if (open) close(false);
    }, true);
    if (mobile.addEventListener) mobile.addEventListener("change", updateMode);
    else mobile.addListener(updateMode);
    sync();
    updateMode();
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      }[char];
    });
  }

  function injectStyles() {
    if (document.getElementById("void-reports-style")) return;
    const style = document.createElement("style");
    style.id = "void-reports-style";
    style.textContent = `
      .void-report-page {
        display: grid;
        grid-template-rows: auto auto;
        align-content: start;
        gap: 16px;
        width: 100%;
        max-width: 100%;
        min-width: 0;
        overflow: visible;
      }
      .void-report-toolbar {
        display: flex;
        align-items: center;
        align-content: flex-start;
        gap: 12px 14px;
        flex-wrap: wrap;
        width: 100%;
        min-width: 0;
      }
      .void-items-time-group {
        display: flex !important;
        align-items: center !important;
        gap: 10px !important;
        flex-wrap: wrap !important;
        min-width: 0 !important;
        height: auto !important;
      }
      .void-items-time-group > .filter-control {
        display: inline-flex !important;
        align-items: center !important;
        gap: 10px !important;
        width: fit-content !important;
        min-width: 108px !important;
        min-height: 42px !important;
        height: 42px !important;
        max-width: min(100%, 420px) !important;
        box-sizing: border-box !important;
        padding: 0 13px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 8px !important;
        background: #fff !important;
        color: #20242a !important;
        box-shadow: 0 1px 2px rgba(17,24,39,.06) !important;
        position: relative !important;
        z-index: 13000 !important;
        overflow: visible !important;
      }
      .void-items-time-group > .filter-control > svg {
        flex: 0 0 18px !important;
        width: 18px !important;
        height: 18px !important;
        color: #667085 !important;
        stroke: currentColor !important;
        stroke-width: 1.8 !important;
        fill: none !important;
      }
      .void-items-time-group .filter-select {
        width: fit-content !important;
        min-width: 0 !important;
        max-width: 100% !important;
        height: 32px !important;
        color: #20242a !important;
        background-color: transparent !important;
        font-weight: 700 !important;
      }
      .void-items-time-group .custom-time-controls {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .void-items-time-group .custom-time-controls[hidden] { display: none !important; }
      .void-items-time-select {
        height: 42px !important;
        min-width: 104px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 8px !important;
        background: #fff !important;
        color: #20242a !important;
        box-shadow: 0 1px 2px rgba(17,24,39,.06) !important;
        font: inherit !important;
        font-size: .88rem !important;
        font-weight: 700 !important;
        padding: 0 12px !important;
      }
      @media (min-width: 761px) {
        .void-items-time-group { position: relative !important; }
        .void-items-time-group .custom-time-controls:not([hidden]) {
          position: absolute !important;
          left: 0 !important;
          top: calc(100% + 8px) !important;
          display: flex !important;
          align-items: center !important;
          gap: 8px !important;
          width: max-content !important;
          min-width: 286px !important;
          max-width: min(360px, calc(100vw - 48px)) !important;
          padding: 8px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 8px !important;
          background: #fff !important;
          box-shadow: 0 12px 28px rgba(17,24,39,.14) !important;
          z-index: 14010 !important;
          white-space: nowrap !important;
        }
        .void-items-time-group .custom-time-controls:not([hidden]) .void-items-time-select {
          width: 112px !important;
          min-width: 112px !important;
          max-width: 112px !important;
        }
      }
      .void-analytics { display: grid; gap: 14px; min-width: 0; }
      .void-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .void-kpi {
        display: grid;
        align-content: center;
        gap: 4px;
        min-width: 0;
        min-height: 68px;
        padding: 10px 14px;
        border-left: 4px solid #16a34a;
        background: #fff;
        border-top: 1px solid #dde1e6;
        border-right: 1px solid #dde1e6;
        border-bottom: 1px solid #dde1e6;
        border-radius: 6px;
        box-shadow: 0 1px 3px rgba(17,24,39,.06);
      }
      .void-kpi:nth-child(2) { border-left-color: #dc2626; }
      .void-kpi:nth-child(3) { border-left-color: #475569; }
      .void-kpi:nth-child(4) { border-left-color: #16a34a; }
      .void-kpi > span { overflow: hidden; color: #667085; font-size: .78rem; font-weight: 800; line-height: 1.2; text-overflow: ellipsis; white-space: nowrap; }
      .void-kpi > strong { overflow: hidden; color: #111827; font-size: 1.1rem; font-weight: 900; line-height: 1.15; text-overflow: ellipsis; white-space: nowrap; }
      .void-kpi > small { overflow: hidden; color: #737b86; font-size: .72rem; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
      .void-activity-panel {
        min-width: 0;
        overflow: hidden;
        background: #fff;
        border: 1px solid #dde1e6;
        border-radius: 6px;
        box-shadow: 0 1px 3px rgba(17,24,39,.06);
      }
      .void-activity-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 16px;
        background: #fff1f3;
      }
      .void-activity-heading h2 { order: 0; margin: 0; color: #171717; font-size: .95rem; font-weight: 750; }
      .void-activity-limit { order: 1; display: inline-flex; align-items: center; gap: 5px; color: #626b77; font-size: .72rem; font-weight: 700; white-space: nowrap; }
      .void-activity-limit select { height: 30px; padding: 0 7px; border: 1px solid #d8dde3; border-radius: 6px; background: #fff; color: #252a31; font: inherit; cursor: pointer; }
      .void-mobile-ranking-trigger[hidden] { display: none !important; }
      @media (max-width: 720px) {
        .owner-page .void-report-page .void-mobile-ranking-trigger,
        .manager-page .void-report-page .void-mobile-ranking-trigger {
          position: relative !important;
          display: inline-flex !important;
          flex: 0 0 auto !important;
          align-items: center !important;
          justify-content: flex-start !important;
          box-sizing: border-box !important;
          width: 88px !important;
          min-width: 88px !important;
          max-width: 88px !important;
          height: 40px !important;
          min-height: 40px !important;
          padding: 0 28px 0 10px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          box-shadow: none !important;
          color: #20242a !important;
          background-color: #fff !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 18px center !important;
          background-size: 10px 6px !important;
          font: inherit !important;
          font-size: .78rem !important;
          font-weight: 700 !important;
          line-height: 1.2 !important;
          text-align: left !important;
          white-space: nowrap !important;
          cursor: pointer !important;
        }
        .owner-page .void-report-page .void-mobile-ranking-native,
        .manager-page .void-report-page .void-mobile-ranking-native {
          position: absolute !important;
          width: 1px !important;
          height: 1px !important;
          padding: 0 !important;
          overflow: hidden !important;
          clip: rect(0, 0, 0, 0) !important;
          white-space: nowrap !important;
          clip-path: inset(50%) !important;
          pointer-events: none !important;
        }
        .void-mobile-ranking-menu[hidden] { display: none !important; }
        .void-mobile-ranking-menu {
          position: fixed !important;
          z-index: 30000 !important;
          display: grid !important;
          box-sizing: border-box !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #fff !important;
          box-shadow: 0 4px 12px rgba(17, 24, 39, .14) !important;
          color: #20242a !important;
          font: inherit !important;
        }
        .void-mobile-ranking-option {
          display: flex !important;
          align-items: center !important;
          box-sizing: border-box !important;
          min-width: 0 !important;
          min-height: 38px !important;
          padding: 0 10px !important;
          overflow: hidden !important;
          color: #20242a !important;
          background: #fff !important;
          font-size: .78rem !important;
          font-weight: 700 !important;
          line-height: 1.2 !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
          cursor: pointer !important;
        }
        .void-mobile-ranking-option[aria-selected="true"],
        .void-mobile-ranking-option:focus {
          outline: none !important;
          background: #f3f4f6 !important;
        }
      }
      @media (min-width: 320px) and (max-width: 480px) {
        .owner-page.owner-page .void-report-page .void-mobile-ranking-trigger,
        .manager-page.manager-page .void-report-page .void-mobile-ranking-trigger {
          width: 56px !important;
          min-width: 56px !important;
          max-width: 56px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 17px 0 7px !important;
          background-position: right 9px center !important;
          background-size: 8px 5px !important;
          font-size: .64rem !important;
          line-height: 1 !important;
        }
        .void-mobile-ranking-menu {
          padding: 2px 0 !important;
        }
        .void-mobile-ranking-menu .void-mobile-ranking-option {
          min-height: 26px !important;
          height: 26px !important;
          max-height: 26px !important;
          padding: 0 5px !important;
          font-size: .64rem !important;
          line-height: 1 !important;
        }
      }
      @media (max-width: 340px) {
        .void-mobile-ranking-option { font-size: .74rem !important; }
      }
      @media (min-width: 1024px) {
        .owner-page.owner-page .void-report-items .void-activity-limit select[data-void-ranking-limit],
        .manager-page.manager-page .void-report-items .void-activity-limit select[data-void-ranking-limit],
        .owner-page.owner-page .void-report-sales .void-activity-limit select[data-void-ranking-limit],
        .manager-page.manager-page .void-report-sales .void-activity-limit select[data-void-ranking-limit] {
          width: 82px !important;
          min-width: 82px !important;
          max-width: 82px !important;
          box-sizing: border-box !important;
          padding: 0 24px 0 8px !important;
          -webkit-appearance: none !important;
          appearance: none !important;
          background-color: #fff !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 10px center !important;
          background-size: 10px 6px !important;
        }
      }
      .void-activity-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .void-ranking-card { min-width: 0; padding: 14px 16px; }
      .void-ranking-card + .void-ranking-card { border-left: 1px solid #edf0f3; }
      .void-ranking-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 30px; }
      .void-ranking-heading h3 { margin: 0; color: #252a31; font-size: .84rem; font-weight: 750; }
      .void-ranking { display: grid; gap: 0; margin: 8px 0 0; padding: 0; list-style: none; }
      .void-ranking-row { min-width: 0; padding: 13px 0; border-bottom: 1px solid #edf0f3; }
      .void-ranking-main { display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; align-items: center; gap: 9px; }
      .void-ranking-rank { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #eef1f4; color: #222; font-family: inherit; font-size: .75rem; font-weight: 800; line-height: 1.45; letter-spacing: normal; }
      .void-ranking-copy { display: grid; min-width: 0; }
      .void-ranking-copy strong { overflow: hidden; color: #222; font-family: inherit; font-size: inherit; font-weight: 700; line-height: 1.45; letter-spacing: normal; text-overflow: ellipsis; white-space: nowrap; }
      .void-ranking-main > b { color: #222; font-family: inherit; font-size: inherit; font-weight: 700; line-height: 1.45; letter-spacing: normal; text-align: right; }
      .void-ranking-empty { padding: 14px 0; color: #737b86; font-size: .78rem; }
      .owner-page .void-report-page .void-report-panel,
      .manager-page .void-report-page .void-report-panel {
        align-self: stretch;
        display: grid !important;
        grid-template-rows: auto auto auto;
        width: 100% !important;
        max-width: none !important;
        height: auto;
        min-width: 0;
        min-height: 0;
        overflow: hidden !important;
        background: #fff;
        border: 1px solid #d8dde3;
        border-radius: 7px;
        box-shadow: 0 2px 8px rgba(17,24,39,.05);
      }
      .void-report-page .export-header {
        min-height: 72px;
        border-bottom: 1px solid #dde1e6;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px 20px;
        padding: 14px 20px;
        flex-wrap: wrap;
      }
      .void-report-page .export-header h2 { margin: 0; color: #111827; font-size: 1rem; font-weight: 700; text-transform: none; }
      .void-report-page .table-title-group { display: grid; min-width: 130px; }
      .void-report-page .export-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 10px;
        flex-wrap: wrap;
        min-width: 0;
        margin-left: auto;
      }
      .void-report-page .search-field { min-width: min(280px, 100%); }
      .void-report-page .search-field svg { width: 18px; height: 18px; flex: 0 0 auto; fill: none; stroke: #697386; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .void-report-page .search-field input { width: 230px; min-width: 0; border: 0; outline: 0; font: inherit; font-weight: 600; background: transparent; }
      .void-report-page .export-select { height: 38px; border: 1px solid #d8dde3; border-radius: 6px; background: #fff; color: #20242a; font: inherit; font-size: .86rem; font-weight: 700; padding: 0 12px; cursor: pointer; }
      .owner-page .void-report-page .table-wrap,
      .manager-page .void-report-page .table-wrap {
        width: 100% !important;
        max-width: 100% !important;
        height: auto;
        max-height: min(62vh, 640px);
        min-width: 0 !important;
        min-height: 0;
        overflow-x: auto !important;
        overflow-y: auto !important;
        scroll-behavior: smooth;
        scrollbar-width: thin;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
        padding-bottom: 0;
        background: #fff;
      }
      .void-report-page .table-wrap::-webkit-scrollbar { height: 12px; }
      .void-report-page .table-wrap::-webkit-scrollbar-track { background: #edf0f3; border-radius: 999px; }
      .void-report-page .table-wrap::-webkit-scrollbar-thumb { background: #aeb6bf; border: 3px solid #edf0f3; border-radius: 999px; }
      .owner-page .void-report-page .void-report-table,
      .manager-page .void-report-page .void-report-table {
        width: 100% !important;
        min-width: 0 !important;
        border-collapse: separate !important;
        border-spacing: 0;
        table-layout: auto;
      }
      .void-report-table th, .void-report-table td {
        border-bottom: 1px solid #edf0f3;
        padding: 14px 16px;
        height: 52px;
        text-align: left;
        vertical-align: middle;
      }
      .void-report-table th {
        position: sticky;
        top: 0;
        z-index: 2;
        height: 46px;
        background: #FFF1F3;
        color: #4b5563;
        font-size: .82rem;
        font-weight: 700;
        text-transform: none;
        box-shadow: inset 0 -1px 0 #d8dde3;
      }
      .void-report-table td { color: #111827; font-size: .9rem; font-weight: 600; overflow-wrap: anywhere; }
      .owner-page .void-report-page .void-report-table :where(th, td),
      .manager-page .void-report-page .void-report-table :where(th, td) {
        white-space: normal !important;
      }
      .owner-page .void-report-page .void-report-table :where(.void-column-date-time, .void-column-void-id, .void-amount-cell),
      .manager-page .void-report-page .void-report-table :where(.void-column-date-time, .void-column-void-id, .void-amount-cell) {
        white-space: nowrap !important;
      }
      .void-report-items .void-report-table :where(.void-column-date-time, .void-column-void-id, .void-column-total-amount-voided) {
        width: 1%;
        white-space: nowrap !important;
      }
      .void-report-items .void-column-date-time { min-width: 19ch; }
      .void-report-items .void-column-void-id { min-width: 11ch; }
      .void-report-items .void-column-branch { min-width: 12ch; }
      .void-report-items .void-column-product-name { min-width: 16ch; }
      .void-report-items .void-column-cashier-name,
      .void-report-items .void-column-authorized-by { min-width: 14ch; }
      .void-report-items .void-column-total-amount-voided { min-width: 17ch; }
      .void-report-sales .void-report-table :where(th, td):nth-child(1) { width: 16%; }
      .void-report-sales .void-report-table :where(th, td):nth-child(2) { width: 10%; }
      .void-report-sales .void-report-table :where(th, td):nth-child(3) { width: 18%; }
      .void-report-sales .void-report-table :where(th, td):nth-child(4) { width: 13%; }
      .void-report-sales .void-report-table :where(th, td):nth-child(5) { width: 13%; }
      .void-report-sales .void-report-table :where(th, td):nth-child(6) { width: 14%; }
      .void-report-sales .void-report-table :where(th, td):nth-child(7) { width: 16%; }
      .void-report-table .void-amount-cell { text-align: right; font-variant-numeric: tabular-nums; }
      .void-report-table th.void-amount-cell .void-sort-button {
        width: 100%;
        flex-direction: row-reverse;
        justify-content: flex-start;
        text-align: right;
      }
      .void-report-items .void-column-total-amount-voided {
        text-align: center;
      }
      .void-report-items th.void-column-total-amount-voided .void-sort-button {
        flex-direction: row;
        justify-content: center;
        text-align: center;
      }
      .void-sort-button { border: 0; background: transparent; color: inherit; display: inline-flex; align-items: center; gap: 6px; padding: 0; font: inherit; font-weight: 700; cursor: pointer; }
      .void-sort-button:hover { color: #111827; }
      .void-sort-indicator { display: none; }
      .void-report-row { cursor: pointer; transition: background .14s ease; }
      .void-report-row:hover td { background: #f6f8fa; }
      .void-report-row:focus-visible td { outline: 2px solid #9aa4b2; outline-offset: -2px; background: #FFF1F3; }
      .void-report-page .empty-row td { height: 220px; padding: 42px 18px; border-bottom: 0; text-align: center !important; color: #717680; font-weight: 700; }
      .void-report-page .void-empty-state {
        display: grid;
        place-content: center;
        width: 100%;
        min-height: 132px;
        text-align: center;
      }
      .void-report-page .empty-row strong { display: block; margin-bottom: 7px; color: #20242a; font-size: .98rem; }
      .void-report-page .empty-row span { display: block; font-size: .88rem; }
      .owner-page .void-report-page .table-footer,
      .manager-page .void-report-page .table-footer {
        min-height: 52px !important;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px 18px !important;
        padding: 8px 16px !important;
        flex-wrap: wrap;
        border-top: 1px solid #edf0f3 !important;
        background: #fff;
        position: relative;
        z-index: 3;
      }
      .void-report-page .pager, .void-report-page .table-settings { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; color: #20242a; font-size: .88rem; font-weight: 700; }
      .void-report-page .table-settings { margin-left: auto; justify-content: flex-end; }
      .void-report-page .pager button { min-width: 78px; height: 36px; border: 1px solid #d8dde3; background: #fff; border-radius: 6px; color: #20242a; cursor: pointer; font: inherit; }
      .void-report-page .pager button:disabled { color: #9aa3af; cursor: not-allowed; }
      .void-report-page .small-input, .void-report-page .rows-select { height: 34px; border: 1px solid #d8dde3; border-radius: 6px; background: #fff; color: #20242a; font: inherit; padding: 0 9px; }
      .void-report-page .small-input { width: 58px; text-align: center; }
      .void-detail-backdrop { position: fixed; inset: 0; z-index: 16000; display: none; align-items: center; justify-content: center; padding: 24px; background: rgba(17,24,39,.42); }
      .void-detail-backdrop.open { display: flex; }
      .void-detail-card { width: min(820px, 100%); max-height: min(760px, calc(100vh - 48px)); overflow: auto; background: #fff; border: 1px solid #dde1e6; border-radius: 8px; box-shadow: 0 22px 54px rgba(17,24,39,.22); }
      .void-detail-header { min-height: 70px; display: flex; align-items: center; justify-content: space-between; flex-direction: row; flex-wrap: nowrap; gap: 14px; padding: 16px 20px; border-bottom: 1px solid #edf0f3; }
      .void-detail-header h2 { flex: 1 1 auto; min-width: 0; margin: 0; font-size: 1rem; }
      .modal-close-button { height: 36px; border: 1px solid #d8dde3; border-radius: 8px; background: #fff; color: #20242a; font: inherit; font-weight: 800; padding: 0 12px; cursor: pointer; }
      .void-detail-header .modal-close-button { flex: 0 0 36px; width: 36px; min-width: 36px; max-width: 36px; height: 36px; min-height: 36px; max-height: 36px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
      .void-detail-content { padding: 20px; display: grid; gap: 18px; }
      .void-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 18px; }
      .void-detail-grid div { border-bottom: 1px solid #edf0f3; padding: 0 0 12px; min-width: 0; }
      .void-detail-grid .void-detail-wide { grid-column: 1 / -1; }
      .void-detail-grid span { display: block; color: #6b7280; font-size: .78rem; font-weight: 800; margin-bottom: 6px; }
      .void-detail-grid strong { color: #111827; font-size: .94rem; overflow-wrap: anywhere; }
      .void-detail-items { display: grid; gap: 10px; min-width: 0; }
      .void-detail-items h3 { margin: 0; font-size: .95rem; }
      .void-detail-items-scroll { min-width: 0; max-width: 100%; overflow-x: auto; overflow-y: visible; -webkit-overflow-scrolling: touch; }
      .void-detail-items table { width: 100%; border-collapse: collapse; }
      .void-detail-items th, .void-detail-items td { border-bottom: 1px solid #edf0f3; padding: 10px; text-align: left; font-size: .86rem; }
      @media (min-width: 761px) {
        .owner-page .void-report-page .void-report-toolbar,
        .manager-page .void-report-page .void-report-toolbar {
          align-items: center !important;
          column-gap: 10px !important;
          row-gap: 10px !important;
          flex-wrap: wrap !important;
        }
        .owner-page .void-report-page .void-report-toolbar > .date-picker,
        .manager-page .void-report-page .void-report-toolbar > .date-picker,
        .owner-page .void-report-page .void-report-toolbar > .report-date-range-picker,
        .manager-page .void-report-page .void-report-toolbar > .report-date-range-picker {
          flex: 0 0 164px !important;
          width: 164px !important;
          min-width: 164px !important;
          max-width: 164px !important;
        }
        .owner-page .void-report-page .void-report-toolbar .date-control,
        .manager-page .void-report-page .void-report-toolbar .date-control {
          width: 164px !important;
          min-width: 0 !important;
          max-width: 164px !important;
          padding-left: 8px !important;
          padding-right: 8px !important;
          white-space: nowrap !important;
        }
        .owner-page .void-report-page .void-report-toolbar .date-control > span,
        .manager-page .void-report-page .void-report-toolbar .date-control > span {
          min-width: 0 !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }
        .owner-page .void-report-page .void-report-toolbar > .void-report-filter-row,
        .manager-page .void-report-page .void-report-toolbar > .void-report-filter-row {
          display: flex !important;
          align-items: center !important;
          flex: 0 1 auto !important;
          flex-wrap: nowrap !important;
          gap: 10px !important;
          width: auto !important;
          min-width: 0 !important;
          max-width: none !important;
        }
        .owner-page .void-report-page .void-report-toolbar .filter-control,
        .manager-page .void-report-page .void-report-toolbar .filter-control {
          flex: 0 1 auto !important;
          width: auto !important;
          min-width: 88px !important;
          max-width: 120px !important;
          height: 38px !important;
          min-height: 38px !important;
          padding-left: 8px !important;
          padding-right: 8px !important;
          white-space: nowrap !important;
        }
        .owner-page .void-report-page .void-report-toolbar .filter-control:has([data-cashier-filter]),
        .manager-page .void-report-page .void-report-toolbar .filter-control:has([data-cashier-filter]),
        .owner-page .void-report-page .void-report-toolbar .filter-control:has([data-authorizer-filter]),
        .manager-page .void-report-page .void-report-toolbar .filter-control:has([data-authorizer-filter]) {
          min-width: 112px !important;
          max-width: 132px !important;
        }
        .owner-page .void-report-page .void-report-toolbar .filter-control svg,
        .manager-page .void-report-page .void-report-toolbar .filter-control svg,
        .owner-page .void-report-page .void-report-toolbar .date-control svg,
        .manager-page .void-report-page .void-report-toolbar .date-control svg {
          width: 16px !important;
          height: 16px !important;
        }
      }
      @media (max-width: 1180px) {
        .void-report-table th, .void-report-table td { padding-inline: 12px; }
        .owner-page .void-report-page .void-report-table,
        .manager-page .void-report-page .void-report-table { min-width: 920px !important; }
      }
      @media (min-width: 768px) and (max-width: 991px) {
        .owner-page .void-report-page,
        .manager-page .void-report-page,
        .owner-page .void-report-page .void-report-toolbar,
        .manager-page .void-report-page .void-report-toolbar,
        .owner-page .void-report-page .void-report-filter-row,
        .manager-page .void-report-page .void-report-filter-row {
          overflow: visible !important;
        }
        .owner-page .void-report-page .void-report-toolbar,
        .manager-page .void-report-page .void-report-toolbar {
          position: relative !important;
          z-index: 14000 !important;
        }
        .owner-page .void-report-page .void-report-toolbar .filter-control,
        .manager-page .void-report-page .void-report-toolbar .filter-control {
          position: relative !important;
          overflow: visible !important;
          z-index: 14001 !important;
        }
        .owner-page .void-report-page .void-report-toolbar .filter-control.system-select-open,
        .manager-page .void-report-page .void-report-toolbar .filter-control.system-select-open {
          z-index: 14050 !important;
        }
        .owner-page .void-report-page .void-report-toolbar .system-select-menu,
        .manager-page .void-report-page .void-report-toolbar .system-select-menu {
          z-index: 14060 !important;
          width: max(100%, 220px) !important;
          min-width: max(100%, 220px) !important;
          max-width: min(280px, calc(100vw - 32px)) !important;
          min-height: 38px !important;
          max-height: min(320px, calc(100vh - 160px)) !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          overscroll-behavior: contain !important;
        }
        .owner-page .void-report-page .void-report-toolbar .filter-control.system-select-open > .system-select-menu,
        .manager-page .void-report-page .void-report-toolbar .filter-control.system-select-open > .system-select-menu {
          display: grid !important;
          visibility: visible !important;
          opacity: 1 !important;
          pointer-events: auto !important;
        }
        .owner-page .void-report-page .void-report-toolbar .system-select-option,
        .manager-page .void-report-page .void-report-toolbar .system-select-option {
          display: flex !important;
          align-items: center !important;
          min-height: 38px !important;
          padding: 10px 12px !important;
          color: #111827 !important;
          background: #ffffff !important;
          font-weight: 400 !important;
          visibility: visible !important;
          opacity: 1 !important;
          white-space: nowrap !important;
        }
        .owner-page .void-report-page .void-report-panel,
        .manager-page .void-report-page .void-report-panel {
          position: relative !important;
          z-index: 1 !important;
        }
      }
      @media (max-width: 900px) {
        .void-report-page { padding-top: 0; }
        .void-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .void-activity-grid { grid-template-columns: minmax(0, 1fr); }
        .void-ranking-card + .void-ranking-card { border-top: 1px solid #edf0f3; border-left: 0; }
        .void-report-page .export-header { align-items: flex-start; }
        .void-report-page .export-actions { width: 100%; margin-left: 0; justify-content: flex-start; }
        .owner-page .void-report-page .void-report-table,
        .manager-page .void-report-page .void-report-table { min-width: 760px !important; }
      }
      @media (min-width: 320px) and (max-width: 480px) {
        .void-kpis { grid-template-columns: minmax(0, 1fr); gap: 10px; }
      }
      @media (min-width: 761px) and (max-width: 860px) {
        .owner-page .void-report-page .export-header,
        .manager-page .void-report-page .export-header {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          flex-direction: row !important;
          flex-wrap: nowrap !important;
          gap: 10px !important;
          padding-left: 14px !important;
          padding-right: 14px !important;
        }
        .owner-page .void-report-page .table-title-group,
        .manager-page .void-report-page .table-title-group {
          flex: 0 0 auto !important;
          width: auto !important;
          min-width: max-content !important;
        }
        .owner-page .void-report-page .export-actions,
        .manager-page .void-report-page .export-actions {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-end !important;
          flex: 1 1 auto !important;
          flex-wrap: nowrap !important;
          gap: 10px !important;
          width: auto !important;
          min-width: 0 !important;
          margin-left: auto !important;
        }
        .owner-page .void-report-page .export-actions .search-field,
        .manager-page .void-report-page .export-actions .search-field {
          flex: 0 1 300px !important;
          width: min(300px, 32vw) !important;
          min-width: 240px !important;
          max-width: 300px !important;
          height: 38px !important;
          min-height: 38px !important;
        }
        .owner-page .void-report-page .export-actions > .export-select,
        .owner-page .void-report-page .export-actions > .system-export-wrapper,
        .manager-page .void-report-page .export-actions > .export-select,
        .manager-page .void-report-page .export-actions > .system-export-wrapper {
          flex: 0 0 auto !important;
          width: 84px !important;
          min-width: 84px !important;
          max-width: 84px !important;
          overflow: visible !important;
        }
        .owner-page .void-report-page .export-actions > .export-select,
        .owner-page .void-report-page .export-actions > .system-export-wrapper > .system-select-button,
        .manager-page .void-report-page .export-actions > .export-select,
        .manager-page .void-report-page .export-actions > .system-export-wrapper > .system-select-button {
          box-sizing: border-box !important;
          width: 84px !important;
          min-width: 84px !important;
          max-width: 84px !important;
          padding-left: 10px !important;
          padding-right: 28px !important;
          overflow: visible !important;
        }
        .owner-page .void-report-page .export-actions > .system-export-wrapper > .system-select-button::after,
        .manager-page .void-report-page .export-actions > .system-export-wrapper > .system-select-button::after {
          right: 10px !important;
        }
        .owner-page .void-report-page .void-report-panel,
        .manager-page .void-report-page .void-report-panel {
          overflow: hidden !important;
        }
        .owner-page .void-report-page .table-wrap,
        .manager-page .void-report-page .table-wrap {
          overflow-x: auto !important;
          overflow-y: auto !important;
          max-height: min(62vh, 620px) !important;
          padding-bottom: 6px !important;
          -webkit-overflow-scrolling: touch !important;
          overscroll-behavior-inline: contain !important;
        }
        .owner-page .void-report-page .void-report-table,
        .manager-page .void-report-page .void-report-table {
          width: max-content !important;
          min-width: 920px !important;
          max-width: none !important;
          table-layout: auto !important;
          border-collapse: collapse !important;
        }
        .owner-page .void-report-page .void-report-table th,
        .manager-page .void-report-page .void-report-table th,
        .owner-page .void-report-page .void-report-table td,
        .manager-page .void-report-page .void-report-table td {
          min-width: max-content !important;
          height: 52px !important;
          padding: 13px 14px !important;
          white-space: nowrap !important;
          word-break: normal !important;
          overflow-wrap: normal !important;
          line-height: 1.35 !important;
        }
        .owner-page .void-report-page .void-report-table th,
        .manager-page .void-report-page .void-report-table th {
          height: 46px !important;
          font-size: .8rem !important;
          font-weight: 700 !important;
        }
        .owner-page .void-report-page .void-report-table td,
        .manager-page .void-report-page .void-report-table td {
          font-size: .88rem !important;
          font-weight: 600 !important;
        }
        .owner-page .void-report-page .void-report-table .void-sort-button,
        .manager-page .void-report-page .void-report-table .void-sort-button {
          max-width: 100% !important;
          white-space: nowrap !important;
          line-height: 1.2 !important;
        }
        .void-report-items .void-column-date-time,
        .void-report-items .void-column-void-id,
        .void-report-items .void-column-branch,
        .void-report-items .void-column-product-name,
        .void-report-items .void-column-cashier-name,
        .void-report-items .void-column-authorized-by,
        .void-report-items .void-column-total-amount-voided {
          min-width: max-content !important;
        }
        .owner-page .void-report-page .void-report-table :where(.void-column-date-time, .void-column-void-id, .void-amount-cell),
        .manager-page .void-report-page .void-report-table :where(.void-column-date-time, .void-column-void-id, .void-amount-cell),
        .void-report-items .void-report-table :where(.void-column-date-time, .void-column-void-id, .void-column-total-amount-voided) {
          white-space: nowrap !important;
        }
        .void-report-page .pager,
        .void-report-page .table-settings {
          gap: 8px !important;
          font-size: .8rem !important;
        }
        .void-report-page .pager button {
          min-width: 72px !important;
          height: 34px !important;
        }
        .owner-page .void-report-page .empty-row td,
        .manager-page .void-report-page .empty-row td {
          height: 156px !important;
          padding: 30px 18px !important;
          font-size: .86rem !important;
          text-align: center !important;
          white-space: normal !important;
        }
        .void-report-page .void-empty-state {
          gap: 7px !important;
          max-width: 420px !important;
          min-height: 88px !important;
          margin: 0 auto !important;
          line-height: 1.45 !important;
        }
        .void-report-page .empty-row strong {
          font-size: .92rem !important;
          line-height: 1.3 !important;
        }
        .void-report-page .empty-row span {
          font-size: .82rem !important;
          line-height: 1.45 !important;
        }
      }
@media (max-width: 760px) {
  .void-kpi { min-height: 62px; padding: 10px 12px; }
  .void-items-time-group { width: 100% !important; }
  .void-items-time-group > .filter-control { width: 100% !important; justify-content: space-between !important; }
  .void-items-time-group .custom-time-controls:not([hidden]) {
    display: grid !important;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    width: 100%;
  }
  .void-items-time-select { width: 100% !important; min-width: 0 !important; }
  .void-detail-backdrop {
          box-sizing: border-box !important;
          max-height: 100dvh !important;
          overflow: hidden !important;
          padding-block: max(2svh, env(safe-area-inset-top)) max(2svh, env(safe-area-inset-bottom)) !important;
          padding-inline: max(2svw, env(safe-area-inset-left)) max(2svw, env(safe-area-inset-right)) !important;
          align-items: center !important;
          justify-content: center !important;
          z-index: 20000 !important;
        }
        .void-detail-card {
          box-sizing: border-box !important;
          width: min(100%, 52rem) !important;
          max-height: 100% !important;
          height: auto !important;
          min-height: 0 !important;
          border-radius: 8px !important;
          display: flex !important;
          flex-direction: column !important;
          overflow: hidden !important;
          background: #fff !important;
        }
        .void-detail-header {
          align-items: center !important;
          flex: 0 0 auto !important;
          flex-direction: row !important;
          flex-wrap: nowrap !important;
          justify-content: space-between !important;
          position: relative !important;
          top: auto !important;
          z-index: 2 !important;
          background: #fff !important;
          border-bottom: 1px solid #edf0f3 !important;
          min-height: 0 !important;
        }
        .void-detail-header h2 {
          flex: 1 1 auto !important;
          min-width: 0 !important;
        }
        .void-detail-header .modal-close-button {
          flex: 0 0 36px !important;
          width: 36px !important;
          min-width: 36px !important;
          max-width: 36px !important;
          height: 36px !important;
          min-height: 36px !important;
          max-height: 36px !important;
          padding: 0 !important;
        }
        .void-detail-content {
          flex: 1 1 auto !important;
          min-height: 0 !important;
          max-width: 100% !important;
          overflow-y: auto !important;
          overflow-x: hidden !important;
          -webkit-overflow-scrolling: touch !important;
          padding: 20px !important;
          display: grid !important;
          gap: 18px !important;
          align-content: start !important;
        }
        .void-detail-grid {
          grid-template-columns: 1fr !important;
          gap: 8px 0 !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }
        .void-detail-items {
          min-width: 0 !important;
          max-width: 100% !important;
          overflow: visible !important;
          margin: 0 !important;
          padding: 0 0 20px !important;
        }
        .void-detail-items-scroll {
          width: calc(100% + 40px) !important;
          max-width: calc(100% + 40px) !important;
          min-width: 0 !important;
          overflow-x: auto !important;
          overflow-y: visible !important;
          -webkit-overflow-scrolling: touch !important;
          margin: 0 -20px !important;
          padding: 0 20px !important;
          overscroll-behavior-x: contain !important;
        }
        .void-detail-items table,
        .owner-page .void-detail-items table,
        .manager-page .void-detail-items table {
          display: table !important;
          width: 100% !important;
          min-width: max-content !important;
          border-collapse: collapse !important;
        }
        .void-detail-items thead,
        .owner-page .void-detail-items thead,
        .manager-page .void-detail-items thead {
          display: table-header-group !important;
        }
        .void-detail-items tbody,
        .owner-page .void-detail-items tbody,
        .manager-page .void-detail-items tbody {
          display: table-row-group !important;
        }
        .void-detail-items tr,
        .owner-page .void-detail-items tr,
        .manager-page .void-detail-items tr {
          display: table-row !important;
        }
        .void-detail-items th,
        .void-detail-items td,
        .owner-page .void-detail-items th,
        .owner-page .void-detail-items td,
        .manager-page .void-detail-items th,
        .manager-page .void-detail-items td {
          display: table-cell !important;
          width: auto !important;
          min-width: 0 !important;
          padding: 10px !important;
          border-bottom: 1px solid #edf0f3 !important;
          text-align: left !important;
          white-space: nowrap !important;
        }
        .void-detail-items th,
        .owner-page .void-detail-items th,
        .manager-page .void-detail-items th {
          font-size: .86rem !important;
          font-weight: 700 !important;
        }
        .void-detail-items td,
        .owner-page .void-detail-items td,
        .manager-page .void-detail-items td {
          font-size: .86rem !important;
        }
        .void-detail-items td::before,
        .owner-page .void-detail-items td::before,
        .manager-page .void-detail-items td::before {
          content: none !important;
          display: none !important;
        }
        .void-report-page { min-height: 0; padding-top: 0; }
        .owner-page .void-report-page .void-report-toolbar,
        .manager-page .void-report-page .void-report-toolbar {
          display: grid !important;
          grid-template-columns: 1fr !important;
          align-items: stretch !important;
          gap: 10px !important;
          width: 100% !important;
          overflow: visible !important;
        }
        .owner-page .void-report-page .void-report-toolbar .report-date-range-picker,
        .manager-page .void-report-page .void-report-toolbar .report-date-range-picker,
        .owner-page .void-report-page .void-report-toolbar .date-picker,
        .manager-page .void-report-page .void-report-toolbar .date-picker,
        .owner-page .void-report-page .void-report-toolbar .date-control,
        .manager-page .void-report-page .void-report-toolbar .date-control {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }
        .owner-page .void-report-page .void-report-filter-row,
        .manager-page .void-report-page .void-report-filter-row {
          display: grid !important;
          grid-template-columns: 1fr !important;
          gap: 10px !important;
          width: 100% !important;
        }
        .owner-page .void-report-page .filter-control,
        .manager-page .void-report-page .filter-control {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          justify-content: space-between !important;
          overflow: visible !important;
          position: relative !important;
          z-index: 13000 !important;
        }
        .owner-page .void-report-page .filter-control.system-select-open,
        .manager-page .void-report-page .filter-control.system-select-open {
          z-index: 14000 !important;
        }
        .owner-page .void-report-page .filter-control:has([data-cashier-filter]) > .system-select-menu,
        .manager-page .void-report-page .filter-control:has([data-cashier-filter]) > .system-select-menu,
        .owner-page .void-report-page .filter-control:has([data-authorizer-filter]) > .system-select-menu,
        .manager-page .void-report-page .filter-control:has([data-authorizer-filter]) > .system-select-menu {
          z-index: 14001 !important;
          max-height: min(360px, calc(100vh - 150px)) !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          overscroll-behavior: contain !important;
        }
        .owner-page .void-report-page .export-header,
        .manager-page .void-report-page .export-header {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) 78px !important;
          grid-template-areas: "title export" "search search" !important;
          align-items: center !important;
          gap: 8px 6px !important;
          min-height: 50px !important;
          padding: 10px 16px !important;
          flex-direction: initial !important;
        }
        .owner-page .void-report-page .table-title-group,
        .manager-page .void-report-page .table-title-group {
          grid-area: title !important;
          min-width: 0 !important;
        }
        .owner-page .void-report-page .export-header h2,
        .manager-page .void-report-page .export-header h2 {
          min-width: 0 !important;
          margin: 0 !important;
          font-size: .86rem !important;
          line-height: 1.2 !important;
          white-space: nowrap !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }
        .owner-page .void-report-page .export-actions,
        .manager-page .void-report-page .export-actions {
          display: contents !important;
          width: auto !important;
          min-width: 0 !important;
          margin: 0 !important;
        }
        .owner-page .void-report-page .search-field,
        .manager-page .void-report-page .search-field {
          grid-area: search !important;
          justify-self: stretch !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          height: 38px !important;
          min-height: 38px !important;
          margin: 0 !important;
        }
        .owner-page .void-report-page .search-field input,
        .manager-page .void-report-page .search-field input {
          width: 100% !important;
          min-width: 0 !important;
          font-size: .78rem !important;
        }
        .owner-page .void-report-page .export-actions > .export-select,
        .manager-page .void-report-page .export-actions > .export-select,
        .owner-page .void-report-page .export-actions > .system-export-wrapper,
        .manager-page .void-report-page .export-actions > .system-export-wrapper {
          grid-area: export !important;
          justify-self: end !important;
          width: 78px !important;
          min-width: 78px !important;
          max-width: 78px !important;
        }
        .owner-page .void-report-page .export-select,
        .manager-page .void-report-page .export-select,
        .owner-page .void-report-page .system-export-wrapper .system-select-button,
        .manager-page .void-report-page .system-export-wrapper .system-select-button {
          width: 78px !important;
          min-width: 78px !important;
          max-width: 78px !important;
          height: 34px !important;
          min-height: 34px !important;
          padding-left: 10px !important;
          padding-right: 22px !important;
          font-size: .74rem !important;
        }
        .owner-page .void-report-page .system-export-wrapper .system-select-button::after,
        .manager-page .void-report-page .system-export-wrapper .system-select-button::after {
          right: 10px !important;
          width: 5px !important;
          height: 5px !important;
          border-right: 1.5px solid #20242a !important;
          border-bottom: 1.5px solid #20242a !important;
        }
        .owner-page .void-report-page .table-wrap,
        .manager-page .void-report-page .table-wrap {
          overflow-x: auto !important;
          overflow-y: auto !important;
          padding-bottom: 6px !important;
          -webkit-overflow-scrolling: touch !important;
          overscroll-behavior-inline: contain !important;
        }
        .owner-page .void-report-page .void-report-table,
        .manager-page .void-report-page .void-report-table {
          display: table !important;
          width: max-content !important;
          min-width: 920px !important;
          border-collapse: collapse !important;
          border-spacing: 0 !important;
          table-layout: auto !important;
        }
        .owner-page .void-report-page .void-report-table thead,
        .manager-page .void-report-page .void-report-table thead {
          position: static !important;
          display: table-header-group !important;
          width: auto !important;
          height: auto !important;
          overflow: visible !important;
          clip: auto !important;
        }
        .owner-page .void-report-page .void-report-table tbody,
        .manager-page .void-report-page .void-report-table tbody {
          display: table-row-group !important;
          gap: 0 !important;
        }
        .owner-page .void-report-page .void-report-table tr,
        .manager-page .void-report-page .void-report-table tr,
        .owner-page .void-report-page .void-report-table tbody tr,
        .manager-page .void-report-page .void-report-table tbody tr {
          display: table-row !important;
          grid-template-columns: none !important;
          border: 0 !important;
          border-radius: 0 !important;
          background: transparent !important;
          overflow: visible !important;
        }
        .owner-page .void-report-page .void-report-table th,
        .manager-page .void-report-page .void-report-table th,
        .owner-page .void-report-page .void-report-table td,
        .manager-page .void-report-page .void-report-table td,
        .owner-page .void-report-page .void-report-table tbody td,
        .manager-page .void-report-page .void-report-table tbody td {
          display: table-cell !important;
          min-width: auto !important;
          width: auto !important;
          padding: 14px 16px !important;
          border: 0 !important;
          border-bottom: 1px solid #edf0f3 !important;
          white-space: nowrap !important;
          overflow-wrap: normal !important;
        }
        .owner-page .void-report-page .void-report-table td::before,
        .manager-page .void-report-page .void-report-table td::before,
        .owner-page .void-report-page .void-report-table tbody td::before,
        .manager-page .void-report-page .void-report-table tbody td::before {
          content: none !important;
          display: none !important;
        }
        .void-report-page .table-settings { margin-left: 0; justify-content: flex-start; }
        .owner-page .void-report-page .table-footer,
        .manager-page .void-report-page .table-footer {
          align-items: flex-start !important;
          flex-direction: column !important;
        }
        .void-detail-grid { grid-template-columns: 1fr; }
      }
      @media (max-width: 340px) {
        .owner-page .void-report-page .export-header,
        .manager-page .void-report-page .export-header {
          grid-template-columns: minmax(0, 1fr) 70px !important;
          gap: 5px !important;
          padding-left: 16px !important;
          padding-right: 16px !important;
        }
        .owner-page .void-report-page .export-header h2,
        .manager-page .void-report-page .export-header h2 { font-size: .74rem !important; }
        .owner-page .void-report-page .export-actions > .export-select,
        .manager-page .void-report-page .export-actions > .export-select,
        .owner-page .void-report-page .export-actions > .system-export-wrapper,
        .manager-page .void-report-page .export-actions > .system-export-wrapper,
        .owner-page .void-report-page .export-select,
        .manager-page .void-report-page .export-select,
        .owner-page .void-report-page .system-export-wrapper .system-select-button,
        .manager-page .void-report-page .system-export-wrapper .system-select-button {
          width: 70px !important;
          min-width: 70px !important;
          max-width: 70px !important;
        }
      }
      @media (min-width: 861px) and (max-width: 1024px) {
        .owner-page .void-report-page .export-header,
        .manager-page .void-report-page .export-header {
          padding-left: 12px !important;
          padding-right: 12px !important;
        }
      }
    `;
    style.textContent += `
      .void-report-page .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .void-report-page .export-header h2 { color: #171717 !important; }
      .void-report-page .void-report-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
      @media (min-width: 961px) {
        .owner-page .void-report-page .void-report-toolbar > .date-picker,
        .manager-page .void-report-page .void-report-toolbar > .date-picker,
        .owner-page .void-report-page .void-report-toolbar > .report-date-range-picker,
        .manager-page .void-report-page .void-report-toolbar > .report-date-range-picker {
          box-sizing: border-box !important;
          flex: 0 0 auto !important;
          width: max-content !important;
          min-width: max-content !important;
          max-width: none !important;
        }
        .owner-page .void-report-page .void-report-toolbar .date-control,
        .manager-page .void-report-page .void-report-toolbar .date-control {
          box-sizing: border-box !important;
          flex: 0 0 auto !important;
          width: max-content !important;
          min-width: max-content !important;
          max-width: none !important;
          overflow: visible !important;
        }
        .owner-page .void-report-page .void-report-toolbar .date-control > span,
        .manager-page .void-report-page .void-report-toolbar .date-control > span,
        .owner-page .void-report-page .void-report-toolbar .date-control [data-date-label],
        .manager-page .void-report-page .void-report-toolbar .date-control [data-date-label] {
          box-sizing: border-box !important;
          flex: 0 0 auto !important;
          width: max-content !important;
          min-width: max-content !important;
          max-width: none !important;
          overflow: visible !important;
          text-overflow: clip !important;
          white-space: nowrap !important;
        }
      }
      @media (min-width: 320px) and (max-width: 480px) {
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions),
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) {
          grid-template-columns: minmax(0, 1fr) 62px !important;
        }
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .export-actions > .export-select,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .export-actions > .export-select,
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .export-select,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .export-select,
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper .system-select-button,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper .system-select-button {
          box-sizing: border-box !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 17px 0 7px !important;
          font-size: .64rem !important;
          line-height: 1 !important;
        }
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper {
          display: block !important;
          box-sizing: border-box !important;
          flex: 0 0 62px !important;
          margin: 0 !important;
          padding: 0 !important;
          position: relative !important;
        }
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          display: inline-flex !important;
          box-sizing: border-box !important;
          margin: 0 !important;
        }
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 9px center !important;
          background-size: 8px 5px !important;
        }
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after {
          content: none !important;
          display: none !important;
        }
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu {
          position: absolute !important;
          right: auto !important;
          top: 32px !important;
          left: 0 !important;
          transform: none !important;
          box-sizing: border-box !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: calc(100vw - 16px) !important;
          padding: 2px 0 !important;
        }
        .owner-page.owner-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu > .system-select-option,
        .manager-page.manager-page .void-report-page .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu > .system-select-option {
          box-sizing: border-box !important;
          width: 100% !important;
          min-height: 26px !important;
          height: 26px !important;
          max-height: 26px !important;
          padding: 0 5px !important;
          font-size: .64rem !important;
          line-height: 1 !important;
        }
      }
    `;
    document.head.appendChild(style);
  }
})();
