(function () {
  window.SakamotoRedeemedItemsReportLive = true;

  const columns = [
    ["customer", "Customer Name"],
    ["item", "Redeemed Item"],
    ["qr", "QR Code Number"],
    ["points", "Points Used"],
    ["date", "Redemption Date and Time"],
    ["cashier", "Cashier"]
  ];

  document.addEventListener("DOMContentLoaded", function () {
    if (!/\/reports\/redeem-items(?:\.html)?$/i.test(window.location.pathname)) return;
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi || !window.SakamotoApi.getRedeemedItemsReport || !window.SakamotoReportDateRangePicker) return;
    render(page);
  });

  function render(page) {
    const state = {
      rows: [],
      page: 1,
      pageSize: 10,
      itemLimit: 5,
      searchTimer: null,
      loadSequence: 0
    };

    injectStyles();
    page.classList.add("manager-report-wide-page");
    page.innerHTML = `
      <section class="report-page redeemed-items-report" aria-label="Redeemed items report">
        <div class="report-toolbar redeemed-items-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("redeemed-items")}
          <div class="filter-row" aria-label="Report filters">
            <div class="time-filter">
              <label class="filter-control" for="time-filter">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"></path><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"></path></svg>
                <select class="filter-select" id="time-filter" data-time-filter aria-label="Time filter" data-menu-skip-selected="true">
                  <option value="allDay">All Day</option>
                  <option value="custom">Custom Period</option>
                </select>
              </label>
              <div class="custom-time-controls" data-time-controls hidden aria-label="Custom time range">
                <select class="time-select" data-start-hour aria-label="Start time"></select>
                <span>to</span>
                <select class="time-select" data-end-hour aria-label="End time"></select>
              </div>
            </div>
            <label class="filter-control" for="store-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
              <select class="filter-select" id="store-filter" data-store-filter data-page-managed-store-filter="true" data-keep-single-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true">
                <option value="">All Branches</option>
              </select>
            </label>
            <label class="filter-control" for="cashier-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
              <select class="filter-select" id="cashier-filter" data-employee-filter aria-label="Cashier filter" data-menu-skip-selected="true">
                <option value="">All Cashiers</option>
              </select>
            </label>
          </div>
        </div>

        <section class="redemption-analytics" aria-label="Redemption analytics" aria-live="polite">
          <div class="redemption-kpis" data-redemption-kpis></div>
          <section class="redemption-insights" aria-label="Top Redemption Insights">
            <div class="redemption-insights-heading">
              <label class="redemption-limit">Show:
                <select data-item-limit aria-label="Number of top redeemed items">
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                </select>
              </label>
              <h2 class="report-main-heading">Top Redemption Insights</h2>
            </div>
            <div class="redemption-insights-grid">
              <article class="redemption-insight-card">
                <div class="redemption-insight-heading">
                  <h3>Most Redeemed Items</h3>
                </div>
                <ol class="redemption-ranking" data-top-items></ol>
              </article>
              <article class="redemption-insight-card">
                <div class="redemption-insight-heading"><h3>Most Frequent Redeeming Customers</h3></div>
                <ol class="redemption-ranking" data-frequent-customers></ol>
              </article>
              <article class="redemption-insight-card">
                <div class="redemption-insight-heading"><h3>Most Active Redemption Cashiers</h3></div>
                <ol class="redemption-ranking" data-active-cashiers></ol>
              </article>
            </div>
          </section>
        </section>

        <section class="export-panel" aria-label="Redeemed items table">
          <div class="export-header">
            <div class="table-title-group">
              <h2 class="report-table-heading report-main-heading">Redeemed Items</h2>
            </div>
            <div class="export-actions">
              <label class="search-field" for="redeem-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="redeem-search" data-search type="search" placeholder="Search redeemed items">
              </label>
              <select class="export-select" data-export aria-label="Export report">
                <option value="">Export</option>
                <option value="excel">Excel</option>
                <option value="pdf">PDF</option>
              </select>
            </div>
          </div>

          <div class="table-wrap">
            <table class="report-table">
              <colgroup>${columns.map(function (column) {
                return '<col data-column-col="' + column[0] + '">';
              }).join("")}</colgroup>
              <thead><tr>${columns.map(function (column) {
                return '<th data-column="' + column[0] + '">' + column[1] + "</th>";
              }).join("")}</tr></thead>
              <tbody data-report-body><tr class="empty-row"><td colspan="6">Loading redeemed items...</td></tr></tbody>
            </table>
          </div>

          <div class="table-footer">
            <div class="pager">
              <button type="button" data-previous>Previous</button>
              <button type="button" data-next>Next</button>
              <span>Page:</span>
              <input class="small-input" type="number" min="1" value="1" data-page aria-label="Current page">
              <span data-page-total>of 1</span>
            </div>
            <label class="table-settings">Rows per page:
              <select class="rows-select" data-page-size aria-label="Rows per page">
                <option>10</option><option>25</option><option>50</option><option>100</option>
              </select>
            </label>
          </div>
        </section>
      </section>`;

    const ranges = window.SakamotoReportDateRangePicker.getDateRanges();
    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: ranges.yesterdayToday[0],
      endDate: ranges.yesterdayToday[1],
      activePreset: "",
      onApply: function () {
        state.page = 1;
        load(page, state);
      }
    });
    populateHours(page);
    bind(page, state);
    bindMobileItemLimitDropdown(page);
    refreshSelects(page);
    load(page, state);
    window.addEventListener("sakamoto:inventory-updated", function () {
      state.page = 1;
      load(page, state);
    });
    window.addEventListener("sakamoto:stores-changed", function () {
      state.page = 1;
      load(page, state);
    });
    window.addEventListener("sakamoto:employees-changed", function () {
      state.page = 1;
      load(page, state);
    });
    window.addEventListener("sakamoto:redemptions-updated", function () {
      state.page = 1;
      load(page, state);
    });
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt" ||
          event.key === "sakamotoStoresUpdatedAt" ||
          event.key === "sakamotoEmployeesUpdatedAt" ||
          event.key === "sakamotoRedemptionsUpdatedAt") {
        state.page = 1;
        load(page, state);
      }
    });
    window.addEventListener("pageshow", function (event) {
      if (!event.persisted) return;
      state.page = 1;
      load(page, state);
    });
  }

  function bind(page, state) {
    ["[data-store-filter]", "[data-employee-filter]", "[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      page.querySelector(selector).addEventListener("change", function () {
        state.page = 1;
        load(page, state);
      });
    });
    page.querySelector("[data-time-filter]").addEventListener("change", function (event) {
      syncTimeFilterState(page, { resetAllDayRange: true });
      state.page = 1;
      load(page, state);
    });
    page.querySelector("[data-search]").addEventListener("input", function () {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(function () {
        state.page = 1;
        load(page, state);
      }, 180);
    });
    page.querySelector("[data-page-size]").addEventListener("change", function (event) {
      state.pageSize = Number(event.target.value || 10);
      state.page = 1;
      renderTable(page, state);
    });
    page.querySelector("[data-previous]").addEventListener("click", function () {
      state.page = Math.max(1, state.page - 1);
      renderTable(page, state);
    });
    page.querySelector("[data-next]").addEventListener("click", function () {
      state.page = Math.min(pageCount(state), state.page + 1);
      renderTable(page, state);
    });
    page.querySelector("[data-page]").addEventListener("change", function (event) {
      state.page = Math.min(pageCount(state), Math.max(1, Number(event.target.value || 1)));
      renderTable(page, state);
    });
    page.querySelector("[data-item-limit]").addEventListener("change", function (event) {
      state.itemLimit = Number(event.target.value) === 10 ? 10 : 5;
      renderAnalytics(page, state);
    });
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      if (event.target.value === "excel") exportExcel(page, state);
      if (event.target.value === "pdf") exportPdf(page, state);
      event.target.value = "";
    });
    page.querySelectorAll("[data-column-toggle]").forEach(function (toggle) {
      toggle.addEventListener("change", function () {
        applyVisibleColumns(page);
      });
    });
  }

  async function load(page, state) {
    const requestId = ++state.loadSequence;
    const body = page.querySelector("[data-report-body]");
    body.innerHTML = '<tr class="empty-row"><td colspan="6">Loading redeemed items...</td></tr>';
    try {
      syncTimeFilterState(page, { resetAllDayRange: false });
      const result = await window.SakamotoApi.getRedeemedItemsReport(Object.assign(
        window.SakamotoReportFilters.fromPage(page),
        { search: page.querySelector("[data-search]").value }
      ));
      if (requestId !== state.loadSequence) return;
      if (!Array.isArray(result.rows)) throw new Error("Redeemed items data is missing from the report response.");
      const storeOptionsChanged = populateSelect(page.querySelector("[data-store-filter]"), "All Branches", result.filters && result.filters.stores);
      const cashierOptionsChanged = populateSelect(page.querySelector("[data-employee-filter]"), "All Cashiers", result.filters && result.filters.employees);
      if (storeOptionsChanged || cashierOptionsChanged) {
        load(page, state);
        return;
      }
      state.rows = result.rows || result.redeemedItems || result.redeemed_items || [];
      const derived = deriveAnalytics(state.rows);
      state.summary = Object.assign({}, derived.summary, result.summary || {});
      state.analytics = result.analytics || derived.analytics;
      state.page = 1;
      renderAnalytics(page, state);
      renderTable(page, state);
      applyVisibleColumns(page);
      refreshSelects(page);
      applyBranchAccessVisibility(page, result.filters && result.filters.stores);
    } catch (error) {
      if (requestId !== state.loadSequence) return;
      console.error("[redeemed-items-report] load_failed", {
        params: {
          startDate: page.querySelector("[data-start-date]").value,
          endDate: page.querySelector("[data-end-date]").value,
          storeId: page.querySelector("[data-store-filter]").value,
          employeeId: page.querySelector("[data-employee-filter]").value,
          search: page.querySelector("[data-search]").value
        },
        error: error
      });
      state.rows = [];
      state.summary = {};
      state.analytics = { topItems: [], frequentCustomers: [], activeCashiers: [] };
      renderAnalytics(page, state);
      body.innerHTML = '<tr class="empty-row"><td colspan="6"><strong>Unable to load report</strong><span>' + escapeHtml(error.message || "Request failed.") + "</span></td></tr>";
      updatePager(page, state);
    }
  }

  function renderAnalytics(page, state) {
    const summary = state.summary || {};
    const analytics = state.analytics || {};
    const mostRedeemedItem = summary.mostRedeemedItem || (analytics.topItems || [])[0];
    const mostActiveCustomer = summary.mostActiveCustomer || (analytics.frequentCustomers || [])[0];
    const mostActiveCashier = summary.mostActiveCashier || (analytics.activeCashiers || [])[0];
    const kpis = [
      ["Total Redemptions", formatNumber(summary.totalRedemptions || summary.total_redemptions || 0)],
      ["Most Redeemed Item", mostRedeemedItem ? mostRedeemedItem.itemName : "—"],
      ["Most Active Customer", mostActiveCustomer ? mostActiveCustomer.customerName : "—"],
      ["Most Active Cashier", mostActiveCashier ? mostActiveCashier.cashierName : "—"]
    ];
    page.querySelector("[data-redemption-kpis]").innerHTML = kpis.map(function (kpi) {
      return '<article class="redemption-kpi"><span>' + escapeHtml(kpi[0]) + '</span><strong title="' + escapeHtml(kpi[1]) + '">' + escapeHtml(kpi[1]) + "</strong></article>";
    }).join("");
    renderRanking(page.querySelector("[data-top-items]"), (analytics.topItems || []).slice(0, state.itemLimit), "item");
    renderRanking(page.querySelector("[data-frequent-customers]"), (analytics.frequentCustomers || []).slice(0, 5), "customer");
    renderRanking(page.querySelector("[data-active-cashiers]"), (analytics.activeCashiers || []).slice(0, 5), "cashier");
  }

  function deriveAnalytics(rows) {
    const items = new Map();
    const customers = new Map();
    const cashiers = new Map();
    (rows || []).forEach(function (row) {
      const itemName = row.redeemedItem || row.redeemed_item || row.rewardName || row.reward_name || "Reward Item";
      const customerName = row.customerName || row.customer_name || "Customer";
      const customerId = row.customerAccountId || row.customer_account_id || row.customerCode || row.customer_code || customerName;
      const cashierName = row.cashierName || row.cashier_name || "Unknown cashier";
      const cashierId = row.cashierId || row.cashier_id || cashierName;

      if (!items.has(itemName)) items.set(itemName, { itemName, redemptions: 0, customers: new Map() });
      const item = items.get(itemName);
      item.redemptions += 1;
      item.customers.set(customerName, (item.customers.get(customerName) || 0) + 1);

      const customerKey = String(customerId);
      if (!customers.has(customerKey)) customers.set(customerKey, { customerName, redemptions: 0, items: new Map() });
      const customer = customers.get(customerKey);
      customer.redemptions += 1;
      customer.items.set(itemName, (customer.items.get(itemName) || 0) + 1);

      const cashierKey = String(cashierId);
      if (!cashiers.has(cashierKey)) cashiers.set(cashierKey, { cashierId: row.cashierId || row.cashier_id || null, cashierName, redemptions: 0 });
      cashiers.get(cashierKey).redemptions += 1;
    });

    const topItems = Array.from(items.values()).map(function (item) {
      const rankedCustomers = Array.from(item.customers, entry => ({ customerName: entry[0], redemptions: entry[1] }))
        .sort((left, right) => right.redemptions - left.redemptions || left.customerName.localeCompare(right.customerName));
      const highestCount = rankedCustomers.length ? rankedCustomers[0].redemptions : 0;
      return {
        itemName: item.itemName,
        redemptions: item.redemptions,
        topCustomers: rankedCustomers.filter(customer => customer.redemptions === highestCount).map(customer => customer.customerName)
      };
    }).sort((left, right) => right.redemptions - left.redemptions || left.itemName.localeCompare(right.itemName));
    const frequentCustomers = Array.from(customers.values()).map(function (customer) {
      const favorite = Array.from(customer.items, entry => ({ itemName: entry[0], redemptions: entry[1] }))
        .sort((left, right) => right.redemptions - left.redemptions || left.itemName.localeCompare(right.itemName))[0];
      return {
        customerName: customer.customerName,
        redemptions: customer.redemptions,
        mostRedeemedItem: favorite ? favorite.itemName : ""
      };
    }).sort((left, right) => right.redemptions - left.redemptions || left.customerName.localeCompare(right.customerName));
    const activeCashiers = Array.from(cashiers.values())
      .sort((left, right) => right.redemptions - left.redemptions || left.cashierName.localeCompare(right.cashierName));

    return {
      summary: {
        totalRedemptions: (rows || []).length,
        uniqueCustomers: customers.size,
        mostRedeemedItem: topItems[0] || null,
        mostActiveCustomer: frequentCustomers[0] || null,
        mostActiveCashier: activeCashiers[0] || null
      },
      analytics: { topItems, frequentCustomers, activeCashiers }
    };
  }

  function renderRanking(list, rows, type) {
    if (!rows.length) {
      list.innerHTML = '<li class="redemption-ranking-empty">No redemption data for the selected filters.</li>';
      return;
    }
    const maxCount = Math.max.apply(null, rows.map(row => Number(row.redemptions || 0)));
    list.innerHTML = rows.map(function (row, index) {
      const title = type === "item" ? row.itemName :
        type === "customer" ? row.customerName : row.cashierName;
      const count = Number(row.redemptions || 0);
      const rank = index + 1;
      const rankTone = rank <= 2 ? "green" :
        rank <= 4 ? "light-green" :
          rank <= 6 ? "amber" :
            rank <= 8 ? "orange" : "red";
      return '<li class="redemption-ranking-row rank-tone-' + rankTone + '">' +
        '<div class="redemption-ranking-main"><span class="redemption-rank">' + (index + 1) + '</span><span class="redemption-ranking-copy"><strong title="' + escapeHtml(title || "") + '">' + escapeHtml(title || "—") + '</strong></span><b>' + formatNumber(count) + "</b></div>" +
        "</li>";
    }).join("");
  }

  function renderTable(page, state) {
    const body = page.querySelector("[data-report-body]");
    const pages = pageCount(state);
    state.page = Math.min(pages, Math.max(1, state.page || 1));
    const start = (state.page - 1) * state.pageSize;
    const visibleRows = (state.rows || []).slice(start, start + state.pageSize);

    if (!visibleRows.length) {
      body.innerHTML = `
<tr class="empty-row">
  <td colspan="6">
    <div class="empty-state">
      <div class="empty-title">No redeemed items found</div>
      <div class="empty-description">
        No claimed rewards match the selected filters.
      </div>
    </div>
  </td>
</tr>`;
    } else {
      body.innerHTML = visibleRows.map(function (row) {
        return "<tr>" +
          '<td data-column-cell="customer"><strong>' + escapeHtml(row.customerName || row.customer_name || "Customer") + "</strong></td>" +
          '<td data-column-cell="item">' + escapeHtml(row.redeemedItem || row.redeemed_item || row.rewardName || row.reward_name || "Reward Item") + "</td>" +
          '<td data-column-cell="qr">' + escapeHtml(row.qrCodeNumber || row.qr_code_number || row.redemptionCode || row.redemption_code || "") + "</td>" +
          '<td data-column-cell="points">' + formatNumber(row.pointsUsed || row.points_used || 0) + "</td>" +
          '<td data-column-cell="date">' + escapeHtml(formatDateTime(row.claimedAt || row.claimed_at || row.redemptionDateTime || row.redemption_date_time)) + "</td>" +
          '<td data-column-cell="cashier">' + escapeHtml(row.cashierName || row.cashier_name || "Unknown cashier") + "</td>" +
        "</tr>";
      }).join("");
    }
    updatePager(page, state);
    applyVisibleColumns(page);
  }

  function populateSelect(select, label, rows) {
    if (!select) return false;
    const current = select.value;
    const options = rows || [];
    const showAllOption = label !== "All Branches" ||
      !window.SakamotoStoreAccess ||
      window.SakamotoStoreAccess.canShowAllStoresOption(options);
    select.innerHTML = (showAllOption ? '<option value="">' + label + "</option>" : "") + options.map(function (row) {
      return '<option value="' + row.id + '">' + escapeHtml(row.name) + "</option>";
    }).join("");
    if (Array.from(select.options).some(option => option.value === current)) {
      select.value = current;
    } else {
      select.value = !showAllOption && options[0] ? String(options[0].id) : "";
    }
    return select.value !== current;
  }

  function applyVisibleColumns(page) {
    const table = page.querySelector(".report-table");
    const visibleCount = Math.max(1, visibleColumnKeys(page).length);
    columns.forEach(function (column) {
      const key = column[0];
      const toggle = page.querySelector('[data-column-toggle="' + key + '"]');
      const hidden = toggle && !toggle.checked;
      const col = table.querySelector('[data-column-col="' + key + '"]');
      const heading = table.querySelector('[data-column="' + key + '"]');
      if (col) col.style.display = hidden ? "none" : "";
      if (heading) heading.hidden = hidden;
      table.querySelectorAll('[data-column-cell="' + key + '"]').forEach(function (cell) {
        cell.hidden = hidden;
      });
    });
    table.querySelectorAll(".empty-row td").forEach(function (cell) {
      cell.colSpan = visibleCount;
    });
  }

  function visibleColumnKeys(page) {
    return columns.map(column => column[0]).filter(function (key) {
      const toggle = page.querySelector('[data-column-toggle="' + key + '"]');
      return !toggle || toggle.checked;
    });
  }

  function updatePager(page, state) {
    const pages = pageCount(state);
    page.querySelector("[data-page]").value = Math.min(pages, Math.max(1, state.page || 1));
    page.querySelector("[data-page-total]").textContent = "of " + pages;
    page.querySelector("[data-previous]").disabled = (state.page || 1) <= 1;
    page.querySelector("[data-next]").disabled = (state.page || 1) >= pages;
  }

  function exportRows(page, state) {
    const keys = visibleColumnKeys(page);
    return [keys.map(function (key) {
      return columns.find(column => column[0] === key)[1];
    })].concat((state.rows || []).map(function (row) {
      const values = {
        customer: row.customerName || row.customer_name || "Customer",
        item: row.redeemedItem || row.redeemed_item || row.rewardName || row.reward_name || "Reward Item",
        qr: row.qrCodeNumber || row.qr_code_number || row.redemptionCode || row.redemption_code || "",
        points: formatNumber(row.pointsUsed || row.points_used || 0),
        date: formatDateTime(row.claimedAt || row.claimed_at || row.redemptionDateTime || row.redemption_date_time),
        cashier: row.cashierName || row.cashier_name || "Unknown cashier"
      };
      return keys.map(key => values[key]);
    }));
  }

  function exportExcel(page, state) {
    const html = "<table>" + exportRows(page, state).map(function (row, index) {
      const tag = index ? "td" : "th";
      return "<tr>" + row.map(value => "<" + tag + ">" + escapeHtml(value) + "</" + tag + ">").join("") + "</tr>";
    }).join("") + "</table>";
    download("redeemed-items-report.xls", html, "application/vnd.ms-excel");
  }

  function exportPdf(page, state) {
    const data = exportRows(page, state);
    const headers = data[0] || [];
    const bodyRows = data.slice(1);
    if (!bodyRows.length) {
      window.SakamotoReportExportModal.showNoRecords(page, "redeemed items");
      return;
    }
    const pageWidth = 1191;
    const pageHeight = 842;
    const margin = 30;
    const tableWidth = pageWidth - margin * 2;
    const weights = { customer: 1.8, item: 2.2, qr: 1.5, points: 0.9, date: 2, cashier: 1.5 };
    const keys = visibleColumnKeys(page);
    const weightTotal = keys.reduce(function (total, key) {
      return total + (weights[key] || 1);
    }, 0);
    const pdfColumns = keys.map(function (key, index) {
      const previousWidth = keys.slice(0, index).reduce(function (total, previous) {
        return total + tableWidth * (weights[previous] || 1) / weightTotal;
      }, 0);
      const weight = weights[key] || 1;
      return {
        x: margin + previousWidth,
        width: index === keys.length - 1
          ? pageWidth - margin - (margin + previousWidth)
          : tableWidth * weight / weightTotal,
        align: key === "points" ? "right" : "left",
        padding: 6
      };
    });
    const dateRange = page.querySelector("[data-date-label]").textContent.trim();
    const filters = ["[data-store-filter]", "[data-employee-filter]"].map(function (selector) {
      const select = page.querySelector(selector);
      const option = select && select.options[select.selectedIndex];
      return option && option.value ? option.textContent.trim() : "";
    }).filter(Boolean);
    const search = page.querySelector("[data-search]").value.trim();
    if (search) filters.push("Search: " + search);
    const metadata = [dateRange].concat(filters).filter(Boolean).join(" | ");
    const textColumnIndexes = keys.map(function (key, index) {
      return key === "points" ? -1 : index;
    }).filter(function (index) { return index >= 0; });
    const rowLayouts = bodyRows.map(function (row) {
      const wrapped = {};
      let lineCount = 1;
      textColumnIndexes.forEach(function (index) {
        wrapped[index] = redeemedPdfWrap(row[index], pdfColumns[index], 10);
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
      redeemedPdfText(commands, "Redeemed Items", margin, pageHeight - 42, 18, "F2");
      redeemedPdfCell(commands, metadata, { x: margin, width: tableWidth - 80, align: "left" }, pageHeight - 62, 10, "F1");
      redeemedPdfText(commands, "Page " + (pageIndex + 1) + " of " + rowPages.length, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      redeemedPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);
      headers.forEach(function (header, columnIndex) {
        redeemedPdfCell(commands, header, pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
      });
      redeemedPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      if (!pageRows.length) {
        redeemedPdfText(commands, "No redeemed items found.", margin, pageHeight - 135, 10, "F1");
      } else {
        let usedHeight = 0;
        pageRows.forEach(function (layout) {
          const y = pageHeight - 132 - usedHeight;
          layout.row.forEach(function (value, columnIndex) {
            if (layout.wrapped[columnIndex]) {
              layout.wrapped[columnIndex].forEach(function (line, lineIndex) {
                redeemedPdfText(commands, line, pdfColumns[columnIndex].x + pdfColumns[columnIndex].padding, y - lineIndex * 12, 10, "F1");
              });
            } else {
              redeemedPdfCell(commands, value, pdfColumns[columnIndex], y, 10, "F1");
            }
          });
          usedHeight += layout.height;
        });
      }
      return commands.join("\n");
    });
    download("redeemed-items-report.pdf", redeemedItemsMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function redeemedPdfWrap(value, column, size) {
    const width = Math.max(0, column.width - (column.padding || 0) * 2);
    const limit = Math.max(1, Math.floor(width / (size * 0.48)));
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

  function redeemedPdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value);
    const padding = column.padding || 0;
    const width = Math.max(0, column.width - padding * 2);
    const limit = Math.max(6, Math.floor(width / (size * 0.48)));
    const truncated = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(column.x + padding, column.x + column.width - padding - truncated.length * size * 0.48)
      : column.x + padding;
    redeemedPdfText(commands, truncated, x, y, size, font);
  }

  function redeemedPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + redeemedPdfEscape(value) + ") Tj ET");
  }

  function redeemedPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function redeemedPdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function redeemedItemsMinimalPdf(pageContents, width, height) {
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

  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type: type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function populateHours(page) {
    const options = Array.from({ length: 24 }, function (_, hour) {
      const label = new Date(2000, 0, 1, hour).toLocaleTimeString("en-US", { hour: "numeric" });
      return '<option value="' + hour + '">' + label + "</option>";
    }).join("");
    page.querySelector("[data-start-hour]").innerHTML = options;
    page.querySelector("[data-end-hour]").innerHTML = options;
    page.querySelector("[data-start-hour]").value = "0";
    page.querySelector("[data-end-hour]").value = "23";
  }

  function syncTimeFilterState(page, options) {
    const settings = options || {};
    const timeFilter = page.querySelector("[data-time-filter]");
    const controls = page.querySelector("[data-time-controls]");
    const group = timeFilter && timeFilter.closest(".time-filter");
    const isCustom = Boolean(timeFilter && timeFilter.value === "custom");
    if (controls) {
      controls.hidden = !isCustom;
      controls.toggleAttribute("hidden", !isCustom);
      controls.setAttribute("aria-hidden", String(!isCustom));
      controls.classList.toggle("visible", isCustom);
      controls.querySelectorAll("select, button").forEach(function (control) {
        control.disabled = !isCustom;
      });
    }
    if (group) {
      group.classList.toggle("custom-selected", isCustom);
      if (!isCustom) {
        group.classList.remove("system-select-open");
        group.querySelectorAll(".system-select-open").forEach(function (element) {
          element.classList.remove("system-select-open");
        });
        group.querySelectorAll(".system-select-button[aria-expanded='true']").forEach(function (button) {
          button.setAttribute("aria-expanded", "false");
        });
      }
    }
    if (!isCustom && settings.resetAllDayRange !== false) {
      page.querySelector("[data-start-hour]").value = "0";
      page.querySelector("[data-end-hour]").value = "23";
    }
    return isCustom;
  }

  function pageCount(state) {
    return Math.max(1, Math.ceil((state.rows || []).length / state.pageSize));
  }

  function applyBranchAccessVisibility(page, stores) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, stores);
    }
  }

  function refreshSelects(page) {
    if (typeof window.SakamotoResizeFilterSelects === "function") window.SakamotoResizeFilterSelects(page);
  }

  function bindMobileItemLimitDropdown(page) {
    const select = page.querySelector("[data-item-limit]");
    const mobile = window.matchMedia("(max-width: 720px)");
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "redeemed-items-mobile-limit-trigger";
    trigger.id = "redeemed-items-mobile-limit";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-controls", trigger.id + "-menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", select.getAttribute("aria-label") || "Choose an option");
    const value = document.createElement("span");
    trigger.appendChild(value);
    select.insertAdjacentElement("afterend", trigger);

    const menu = document.createElement("div");
    menu.className = "redeemed-items-mobile-limit-menu";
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
        menuOption.className = "redeemed-items-mobile-limit-option";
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
        select.classList.add("redeemed-items-mobile-limit-native");
        select.setAttribute("aria-hidden", "true");
        select.tabIndex = -1;
        trigger.hidden = false;
      } else {
        close(false);
        select.classList.remove("redeemed-items-mobile-limit-native");
        select.removeAttribute("aria-hidden");
        select.removeAttribute("tabindex");
        trigger.hidden = true;
      }
    }

    document.addEventListener("pointerdown", function (event) {
      if (open && !menu.contains(event.target) && !trigger.contains(event.target)) close(false);
    });
    window.addEventListener("resize", function () {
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

  function formatDateTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }

  function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-PH");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function injectStyles() {
    if (document.getElementById("redeemed-items-report-styles")) return;
    const style = document.createElement("style");
    style.id = "redeemed-items-report-styles";
    style.textContent = `
      .owner-page.manager-report-wide-page,.manager-page.manager-report-wide-page{width:100%!important;max-width:none!important;margin:0!important}
      .redeemed-items-report{display:grid;gap:16px;width:100%;min-width:0;max-width:none;margin:0}
      .redeemed-items-report>*{width:100%;min-width:0;max-width:none}
      .redeemed-items-report .redeemed-items-toolbar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;overflow:visible}
      .redeemed-items-report .time-filter{position:relative!important;display:inline-flex!important;align-items:center!important;gap:8px!important;flex-wrap:nowrap!important;min-width:0!important;overflow:visible!important;z-index:13000!important}
      .redeemed-items-report .custom-time-controls{display:flex;align-items:center;gap:8px;min-width:0}
      .redeemed-items-report .custom-time-controls[hidden]{display:none!important}
      .redeemed-items-report .time-select{height:42px!important;min-width:104px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important;font:inherit!important;font-size:.88rem!important;font-weight:700!important;padding:0 12px!important;outline:none!important}
      @media(min-width:761px){
        .redeemed-items-report .redeemed-items-toolbar .custom-time-controls:not([hidden]){
          position:absolute!important;left:0!important;top:calc(100% + 8px)!important;display:flex!important;align-items:center!important;gap:8px!important;width:max-content!important;min-width:286px!important;max-width:min(360px,calc(100vw - 48px))!important;padding:8px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;box-shadow:0 12px 28px rgba(17,24,39,.14)!important;z-index:14010!important;white-space:nowrap!important
        }
        .redeemed-items-report .redeemed-items-toolbar .time-filter:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]){visibility:hidden!important;opacity:0!important;pointer-events:none!important}
        .redeemed-items-report .redeemed-items-toolbar .custom-time-controls:not([hidden])::before{content:""!important;position:absolute!important;left:18px!important;top:-6px!important;width:10px!important;height:10px!important;background:#fff!important;border-left:1px solid #d8dde3!important;border-top:1px solid #d8dde3!important;transform:rotate(45deg)!important}
        .redeemed-items-report .redeemed-items-toolbar .custom-time-controls:not([hidden]) .time-select{width:112px!important;min-width:112px!important;max-width:112px!important}
      }
      .redeemed-items-report .export-panel{width:100%;max-width:none;overflow:visible}
      .redeemed-items-report .export-header{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:68px;padding:14px 16px;border-bottom:1px solid #edf0f3}
      .redeemed-items-report .export-header h2{margin:0;color:#111827;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif;font-size:.95rem;font-weight:700;letter-spacing:0;line-height:1.2}
      .redeemed-items-report .export-actions{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-left:auto;min-width:0}
      .redeemed-items-report .search-field{display:inline-flex!important;align-items:center!important;width:min(280px,42vw);min-width:220px;max-width:420px;height:38px;min-height:38px;box-sizing:border-box}
      .redeemed-items-report .search-field input{width:100%!important;min-width:0!important;height:36px!important;border:0!important;outline:0!important;background:transparent!important;font:inherit!important}
      .redeemed-items-report .export-select{height:38px;min-width:108px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font:inherit;font-size:.86rem;font-weight:750;padding:0 12px}
      .redeemed-items-report .table-wrap{width:100%;max-width:100%;min-width:0}
      .redeemed-items-report .report-table{width:100%!important;min-width:980px!important;border-collapse:separate;border-spacing:0;table-layout:auto}
      .redeemed-items-report .report-table th,.redeemed-items-report .report-table td{border-bottom:1px solid #edf0f3;padding:14px 16px;height:52px;text-align:left;vertical-align:middle}
      .redeemed-items-report .report-table th{height:46px;background:#FFF1F3;color:#4b5563;font-size:.82rem;font-weight:700;box-shadow:inset 0 -1px 0 #d8dde3}
      .redeemed-items-report .report-table td{color:#111827;font-size:.9rem;font-weight:600}
      .redeemed-items-report .empty-row td{height:180px;text-align:center!important;color:#717680;font-weight:700}
      .redeemed-items-report .empty-state{display:grid;gap:7px;place-items:center}
      .redeemed-items-report .empty-title{color:#20242a;font-size:.98rem;font-weight:800}
      .redeemed-items-report .empty-description{font-size:.88rem}
      @media(min-width:761px) and (max-width:900px){
        .owner-page .redeemed-items-report .redeemed-items-toolbar,.manager-page .redeemed-items-report .redeemed-items-toolbar{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex-wrap:nowrap!important;gap:8px!important;width:100%!important}
        .owner-page .redeemed-items-report .redeemed-items-toolbar>.report-date-range-picker,.owner-page .redeemed-items-report .redeemed-items-toolbar>.date-picker,.manager-page .redeemed-items-report .redeemed-items-toolbar>.report-date-range-picker,.manager-page .redeemed-items-report .redeemed-items-toolbar>.date-picker{flex:0 0 auto!important;width:auto!important;min-width:0!important}
        .owner-page .redeemed-items-report .redeemed-items-toolbar .date-control,.manager-page .redeemed-items-report .redeemed-items-toolbar .date-control{width:auto!important;min-width:0!important;max-width:none!important}
        .owner-page .redeemed-items-report .filter-row,.manager-page .redeemed-items-report .filter-row{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex:1 1 auto!important;flex-wrap:nowrap!important;gap:8px!important;width:auto!important;min-width:0!important}
        .owner-page .redeemed-items-report .filter-row>.time-filter,.owner-page .redeemed-items-report .filter-row>.filter-control,.manager-page .redeemed-items-report .filter-row>.time-filter,.manager-page .redeemed-items-report .filter-row>.filter-control{flex:0 1 auto!important;width:auto!important;min-width:0!important;max-width:100%!important}
        .owner-page .redeemed-items-report .export-header,.manager-page .redeemed-items-report .export-header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:10px!important;padding-left:12px!important;padding-right:12px!important}
        .owner-page .redeemed-items-report .table-title-group,.manager-page .redeemed-items-report .table-title-group{flex:0 0 auto!important;width:auto!important;min-width:max-content!important}
        .owner-page .redeemed-items-report .export-actions,.manager-page .redeemed-items-report .export-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;flex:1 1 auto!important;flex-wrap:nowrap!important;gap:10px!important;width:auto!important;min-width:0!important;margin-left:auto!important}
        .owner-page .redeemed-items-report .export-actions .search-field,.manager-page .redeemed-items-report .export-actions .search-field{flex:0 1 300px!important;width:min(300px,32vw)!important;min-width:220px!important;max-width:300px!important;height:38px!important;min-height:38px!important}
        .owner-page .redeemed-items-report .export-actions>.export-select,.owner-page .redeemed-items-report .export-actions>.system-export-wrapper,.manager-page .redeemed-items-report .export-actions>.export-select,.manager-page .redeemed-items-report .export-actions>.system-export-wrapper{flex:0 0 auto!important;width:84px!important;min-width:84px!important;max-width:84px!important;overflow:visible!important}
        .owner-page .redeemed-items-report .export-actions>.export-select,.owner-page .redeemed-items-report .export-actions>.system-export-wrapper>.system-select-button,.manager-page .redeemed-items-report .export-actions>.export-select,.manager-page .redeemed-items-report .export-actions>.system-export-wrapper>.system-select-button{box-sizing:border-box!important;width:84px!important;min-width:84px!important;max-width:84px!important;padding-left:10px!important;padding-right:28px!important;overflow:visible!important}
        .owner-page .redeemed-items-report .export-actions>.system-export-wrapper>.system-select-button::after,.manager-page .redeemed-items-report .export-actions>.system-export-wrapper>.system-select-button::after{right:10px!important}
      }
      @media(min-width:768px) and (max-width:991px){
        .owner-page .redeemed-items-report .redeemed-items-toolbar{
          display:flex!important;
          align-items:center!important;
          justify-content:flex-start!important;
          flex-wrap:wrap!important;
          gap:8px!important;
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
          overflow:visible!important;
        }
        .owner-page .redeemed-items-report .redeemed-items-toolbar>.report-date-range-picker,
        .owner-page .redeemed-items-report .redeemed-items-toolbar>.date-picker{
          flex:0 1 auto!important;
          order:1!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .owner-page .redeemed-items-report .filter-row{
          display:contents!important;
        }
        .owner-page .redeemed-items-report .filter-row>.time-filter{
          order:2!important;
        }
        .owner-page .redeemed-items-report .filter-row>.filter-control{
          order:3!important;
        }
        .owner-page .redeemed-items-report .filter-row>.filter-control:has([data-employee-filter]),
        .owner-page .redeemed-items-report .filter-row>.filter-control:has(#cashier-filter){
          order:4!important;
        }
        .owner-page .redeemed-items-report .filter-row>.time-filter,
        .owner-page .redeemed-items-report .filter-row>.filter-control,
        .owner-page .redeemed-items-report .filter-row>.time-filter>.filter-control{
          flex:0 1 auto!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
      }
      @media(max-width:760px){
        .owner-page.manager-report-wide-page,.manager-page.manager-report-wide-page{max-width:100%!important}
        .redeemed-items-report .redeemed-items-toolbar{display:grid!important;grid-template-columns:1fr!important;align-items:stretch!important;gap:10px!important;width:100%!important}
        .redeemed-items-report .filter-row{display:grid!important;grid-template-columns:1fr!important;gap:10px!important}
        .redeemed-items-report .export-header{display:grid!important;grid-template-columns:minmax(0,1fr) 62px!important;grid-template-areas:"title export" "search search"!important;align-items:center!important;gap:8px!important;padding:10px 12px!important}
        .redeemed-items-report .table-title-group{grid-area:title;min-width:0}
        .redeemed-items-report .export-header h2{font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .redeemed-items-report .export-actions{display:contents!important}
        .redeemed-items-report .search-field{grid-area:search;width:100%!important;min-width:0!important;max-width:100%!important;height:38px!important;min-height:38px!important;margin:0!important}
        .redeemed-items-report .search-field input{width:100%!important;min-width:0!important;font-size:.78rem!important}
        .redeemed-items-report .export-select,.redeemed-items-report .system-export-wrapper,.redeemed-items-report .system-export-wrapper .system-select-button,.redeemed-items-report .system-export-wrapper>.system-select-button{grid-area:export!important;justify-self:end!important;width:76px!important;min-width:76px!important;max-width:76px!important;height:34px!important;min-height:34px!important;font-size:.74rem!important;padding-left:9px!important;padding-right:22px!important}
        .redeemed-items-report .system-export-wrapper .system-select-button::after{right:10px!important}
        .redeemed-items-report .table-wrap{overflow-x:auto}
        .redeemed-items-report .report-table{min-width:820px!important}
        .owner-page .redeemed-items-report .export-header,.manager-page .redeemed-items-report .export-header{display:grid!important;grid-template-columns:minmax(0,1fr) 62px!important;grid-template-areas:"title export" "search search"!important;align-items:center!important}
        .owner-page .redeemed-items-report .table-title-group,.manager-page .redeemed-items-report .table-title-group{grid-area:title!important;min-width:0!important}
        .owner-page .redeemed-items-report .export-actions,.manager-page .redeemed-items-report .export-actions{display:contents!important;width:auto!important;min-width:0!important;margin:0!important}
        .owner-page .redeemed-items-report .search-field,.manager-page .redeemed-items-report .search-field{grid-area:search!important;justify-self:stretch!important;width:100%!important;min-width:0!important;max-width:100%!important}
        .owner-page .redeemed-items-report .export-actions>.export-select,.manager-page .redeemed-items-report .export-actions>.export-select,.owner-page .redeemed-items-report .export-actions>.system-export-wrapper,.manager-page .redeemed-items-report .export-actions>.system-export-wrapper,.owner-page .redeemed-items-report .system-export-wrapper,.manager-page .redeemed-items-report .system-export-wrapper{grid-area:export!important;justify-self:end!important;align-self:center!important;width:76px!important;min-width:76px!important;max-width:76px!important}
      }`;
    style.textContent += `
      .redeemed-items-report .redemption-analytics{display:grid;gap:14px;min-width:0}
      .redeemed-items-report .redemption-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
      .redeemed-items-report .redemption-kpi,.redeemed-items-report .redemption-insights{border:1px solid #dde1e6;border-radius:6px;background:#fff;box-shadow:0 1px 3px rgba(17,24,39,.06)}
      .redeemed-items-report .redemption-kpi{display:grid;align-content:center;gap:4px;min-width:0;min-height:58px;padding:10px 14px;border-left:4px solid #475569}
      .redeemed-items-report .redemption-kpi:nth-child(1){border-left-color:#16a34a}
      .redeemed-items-report .redemption-kpi:nth-child(2){border-left-color:#dc2626}
      .redeemed-items-report .redemption-kpi:nth-child(3){border-left-color:#475569}
      .redeemed-items-report .redemption-kpi:nth-child(4){border-left-color:#16a34a}
      .redeemed-items-report .redemption-kpi>span{overflow:hidden;color:#667085;font-size:.78rem;font-weight:800;line-height:1.2;text-overflow:ellipsis;white-space:nowrap}
      .redeemed-items-report .redemption-kpi>strong{overflow:hidden;color:#111827;font-size:1.1rem;font-weight:900;line-height:1.15;text-overflow:ellipsis;white-space:nowrap}
      .redeemed-items-report .redemption-insights{overflow:hidden}
      .redeemed-items-report .redemption-insights-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;background:#fff1f3}
      .redeemed-items-report .redemption-insights-heading h2{margin:0;color:#171717;font-size:.95rem;font-weight:750}
      .redeemed-items-report .redemption-insights-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0}
      .redeemed-items-report .redemption-insight-card{min-width:0;padding:14px 16px}
      .redeemed-items-report .redemption-insight-card+.redemption-insight-card{border-left:1px solid #edf0f3}
      .redeemed-items-report .redemption-insight-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px}
      .redeemed-items-report .redemption-insight-heading h3{margin:0;color:#252a31;font-size:.84rem;font-weight:750}
      .redeemed-items-report .redemption-limit{display:inline-flex;align-items:center;gap:5px;color:#626b77;font-size:.72rem;font-weight:700;white-space:nowrap}
      .redeemed-items-report .redemption-insights-heading .redemption-limit{order:1}
      .redeemed-items-report .redemption-insights-heading h2{order:0}
      .redeemed-items-report .redemption-limit select{height:30px;padding:0 7px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#252a31;font:inherit}
      .redeemed-items-mobile-limit-trigger[hidden]{display:none!important}
      @media(max-width:720px){
        .owner-page .redeemed-items-report .redeemed-items-mobile-limit-trigger,
        .manager-page .redeemed-items-report .redeemed-items-mobile-limit-trigger{
          position:relative!important;display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:flex-start!important;
          box-sizing:border-box!important;width:88px!important;min-width:88px!important;max-width:88px!important;height:40px!important;min-height:40px!important;
          padding:0 28px 0 10px!important;border:1px solid #d8dde3!important;border-radius:6px!important;box-shadow:none!important;
          color:#20242a!important;background-color:#fff!important;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;background-position:right 18px center!important;background-size:10px 6px!important;
          font:inherit!important;font-size:.78rem!important;font-weight:700!important;line-height:1.2!important;text-align:left!important;white-space:nowrap!important;cursor:pointer!important
        }
        .owner-page .redeemed-items-report .redeemed-items-mobile-limit-native,
        .manager-page .redeemed-items-report .redeemed-items-mobile-limit-native{
          position:absolute!important;width:1px!important;height:1px!important;padding:0!important;overflow:hidden!important;
          clip:rect(0,0,0,0)!important;white-space:nowrap!important;clip-path:inset(50%)!important;pointer-events:none!important
        }
        .redeemed-items-mobile-limit-menu[hidden]{display:none!important}
        .redeemed-items-mobile-limit-menu{
          position:fixed!important;z-index:30000!important;display:grid!important;box-sizing:border-box!important;
          overflow-x:hidden!important;overflow-y:auto!important;border:1px solid #d8dde3!important;border-radius:6px!important;
          background:#fff!important;box-shadow:0 4px 12px rgba(17,24,39,.14)!important;color:#20242a!important;font:inherit!important
        }
        .redeemed-items-mobile-limit-option{
          display:flex!important;align-items:center!important;box-sizing:border-box!important;min-width:0!important;min-height:38px!important;
          padding:0 10px!important;overflow:hidden!important;color:#20242a!important;background:#fff!important;font-size:.78rem!important;
          font-weight:700!important;line-height:1.2!important;text-overflow:ellipsis!important;white-space:nowrap!important;cursor:pointer!important
        }
        .redeemed-items-mobile-limit-option[aria-selected="true"],
        .redeemed-items-mobile-limit-option:focus{outline:none!important;background:#f3f4f6!important}
      }
      @media(max-width:340px){
        .owner-page .redeemed-items-report .redeemed-items-mobile-limit-trigger,
        .manager-page .redeemed-items-report .redeemed-items-mobile-limit-trigger,
        .redeemed-items-mobile-limit-option{font-size:.74rem!important}
      }
      @media(min-width:1024px){
        .owner-page.owner-page .redeemed-items-report .redemption-limit select[data-item-limit],
        .manager-page.manager-page .redeemed-items-report .redemption-limit select[data-item-limit]{
          width:82px!important;min-width:82px!important;max-width:82px!important;box-sizing:border-box!important;
          padding:0 24px 0 8px!important;-webkit-appearance:none!important;appearance:none!important;
          background-color:#fff!important;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;background-position:right 10px center!important;background-size:10px 6px!important
        }
      }
      .redeemed-items-report .redemption-ranking{display:grid;gap:0;margin:8px 0 0;padding:0;list-style:none}
      .redeemed-items-report .redemption-ranking-row{min-width:0;padding:13px 0;border-bottom:1px solid #edf0f3}
      .redeemed-items-report .redemption-ranking-main{display:grid;grid-template-columns:24px minmax(0,1fr) auto;align-items:center;gap:9px}
      .redeemed-items-report .redemption-rank{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#eef1f4;color:#222;font-family:inherit;font-size:.75rem;font-weight:800;line-height:1.45;letter-spacing:normal}
      .redeemed-items-report .redemption-ranking-copy{display:grid;min-width:0}
      .redeemed-items-report .redemption-ranking-copy strong{overflow:hidden;color:#222;font-family:inherit;font-size:inherit;font-weight:700;line-height:1.45;letter-spacing:normal;text-overflow:ellipsis;white-space:nowrap}
      .redeemed-items-report .redemption-ranking-main>b{color:#222;font-family:inherit;font-size:inherit;font-weight:700;line-height:1.45;letter-spacing:normal}
      .redeemed-items-report .redemption-ranking-empty{padding:14px 0;color:#737b86;font-size:.78rem}
      @media(min-width:761px) and (max-width:1100px){
        .redeemed-items-report .redemption-kpis{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
        .redeemed-items-report .redemption-kpi{padding:10px 12px}
        .redeemed-items-report .redemption-kpi>span{font-size:.68rem}
        .redeemed-items-report .redemption-kpi>strong{font-size:.9rem}
      }
      @media(max-width:900px){
        .redeemed-items-report .redemption-insights-grid{grid-template-columns:minmax(0,1fr)}
        .redeemed-items-report .redemption-insight-card+.redemption-insight-card{border-top:1px solid #edf0f3;border-left:0}
      }
      @media(max-width:760px){
        .redeemed-items-report .redemption-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
        .redeemed-items-report .redemption-kpi{padding:11px 12px}
      }
      @media(min-width:320px) and (max-width:480px){
        .redeemed-items-report .redemption-kpis{grid-template-columns:minmax(0,1fr);gap:10px}
      }
      @media(max-width:768px){
        .owner-page.owner-page .redeemed-items-report .redemption-insights-heading h2,
        .manager-page.manager-page .redeemed-items-report .redemption-insights-heading h2{
          font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;
          font-size:.72rem!important;
          font-weight:700!important;
          letter-spacing:normal!important;
          line-height:1.2!important;
        }
        .owner-page.owner-page .redeemed-items-report .redemption-insights-heading,
        .manager-page.manager-page .redeemed-items-report .redemption-insights-heading{
          padding-left:12px!important;
        }
      }
      @media(max-width:420px){
        .owner-page.owner-page .redeemed-items-report .redemption-insights-heading,
        .manager-page.manager-page .redeemed-items-report .redemption-insights-heading{
          padding-left:26px!important;
        }
      }
      @media(min-width:320px) and (max-width:480px){
        .owner-page.owner-page .report-page.redeemed-items-report .redemption-insights-heading .redeemed-items-mobile-limit-trigger,
        .manager-page.manager-page .report-page.redeemed-items-report .redemption-insights-heading .redeemed-items-mobile-limit-trigger{
          box-sizing:border-box!important;
          flex:0 0 56px!important;
          width:56px!important;
          min-width:56px!important;
          max-width:56px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 17px 0 7px!important;
          background-position:right 9px center!important;
          background-size:8px 5px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .redeemed-items-mobile-limit-menu{
          box-sizing:border-box!important;
          width:56px!important;
          min-width:56px!important;
          max-width:calc(100vw - 16px)!important;
          padding:2px 0!important;
        }
        .redeemed-items-mobile-limit-option{
          min-height:26px!important;
          height:26px!important;
          padding:0 5px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .owner-page.owner-page .report-page.redeemed-items-report > .export-panel > .export-header .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.redeemed-items-report > .export-panel > .export-header .export-actions > .system-export-wrapper{
          box-sizing:border-box!important;
          padding:0!important;
          flex:0 0 62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
        }
        .owner-page.owner-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-button,
        .owner-page.owner-page .report-page.redeemed-items-report > .export-panel > .export-header .export-actions > .export-select,
        .manager-page.manager-page .report-page.redeemed-items-report > .export-panel > .export-header .export-actions > .export-select{
          box-sizing:border-box!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 17px 0 7px!important;
          border-radius:6px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .owner-page.owner-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-button{
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;
          background-position:right 9px center!important;
          background-size:8px 5px!important;
        }
        .owner-page.owner-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-button::after,
        .manager-page.manager-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-button::after{
          content:none!important;
          display:none!important;
        }
        .owner-page.owner-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-menu,
        .manager-page.manager-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-menu{
          box-sizing:border-box!important;
          top:32px!important;
          left:0!important;
          right:auto!important;
          transform:none!important;
          width:62px!important;
          min-width:62px!important;
          max-width:calc(100vw - 16px)!important;
          padding:2px 0!important;
        }
        .owner-page.owner-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-menu > .system-select-option,
        .manager-page.manager-page .report-page.redeemed-items-report > .export-panel > .export-header .system-export-wrapper > .system-select-menu > .system-select-option{
          box-sizing:border-box!important;
          width:100%!important;
          min-height:26px!important;
          height:26px!important;
          max-height:26px!important;
          padding:0 5px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
      }
      .redeemed-items-report .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .redeemed-items-report .export-header h2 { color: #171717 !important; }
      .redeemed-items-report .report-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
    `;
    document.head.appendChild(style);
  }
})();
