(function () {
  const REPORT_REQUEST_TIMEOUT_MS = 45000;
  const metrics = {
    grossSales: "Gross Sales",
    refunds: "Refunds",
    discounts: "Discounts",
    netSales: "Net Sales",
    grossProfit: "Gross Profit"
  };
  const columns = [
    ["date", "Date", "12%"],
    ["grossSales", "Gross Sales", "12%"],
    ["refunds", "Refunds", "10%"],
    ["discounts", "Discounts", "11%"],
    ["netSales", "Net Sales", "11%"],
    ["costOfGoods", "Cost of Goods", "12%"],
    ["grossProfit", "Gross Profit", "12%"],
    ["margin", "Margin", "9%"],
    ["taxes", "Taxes", "11%"]
  ];
  const moneyColumns = new Set(["grossSales", "refunds", "discounts", "netSales", "costOfGoods", "grossProfit", "taxes"]);

  function initializeReport() {
    if (!/sales-summary/i.test(window.location.pathname)) return;
    const initialize = function () {
      const page = document.querySelector(".owner-page, .manager-page");
      if (!page) return false;
      if (page.dataset.salesSummaryInitialized === "true") return true;
      page.dataset.salesSummaryInitialized = "true";
      try {
        if (!window.SakamotoApi || !window.SakamotoApi.getSalesSummaryReport) {
          throw new Error("Sales summary service is unavailable. Refresh the page and try again.");
        }
        if (!window.SakamotoReportDateRangePicker || !window.SakamotoReportFilters) {
          throw new Error("Sales summary filters failed to initialize. Refresh the page and try again.");
        }
        render(page);
      } catch (error) {
        showLoadError(page, error);
      }
      return true;
    };

    if (initialize()) return;
    const observer = new MutationObserver(function () {
      if (initialize()) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeReport, { once: true });
  } else {
    initializeReport();
  }

  window.SakamotoSalesSummaryReport = {
    setDateRange: function (startDate, endDate) {
      const page = document.querySelector(".sales-summary-live-page");
      if (!page || page.dataset.salesSummaryInitialized !== "true" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(String(startDate || "")) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(String(endDate || "")) ||
          startDate > endDate) return false;
      if (page.querySelector("[data-start-date]").value !== startDate ||
          page.querySelector("[data-end-date]").value !== endDate) {
        setRange(page, startDate, endDate, "");
      }
      return true;
    }
  };

  function render(page) {
    page.innerHTML = markup();
    injectStyles();
    const state = {
      rows: [],
      series: [],
      summary: {},
      previousSummary: null,
      metric: "grossSales",
      page: 1,
      pageSize: 10,
      loading: false,
      loadingKey: "",
      pendingRequestKey: "",
      lastSettledKey: "",
      lastSettledAt: 0
    };
    page._salesSummaryState = state;
    populateHours(page);
    bind(page, state);
    bindChartTypeDropdown(page);
    repairFilterVisibility(page);
    [50, 250, 900, 1600].forEach(function (delay) {
      window.setTimeout(function () {
        repairFilterVisibility(page);
        applyBranchAccessVisibility(page, page._salesSummaryStores);
      }, delay);
    });
    const initialRange = window.SakamotoReportDateRangePicker.getDateRanges().last7;
    setRange(page, initialRange[0], initialRange[1], "");
  }

  function markup() {
    return `
      <section class="report-page sales-summary-live-page" aria-label="Sales summary report">
        <div class="page-toolbar">
          <div class="page-title"><h1>Sales Summary</h1></div>
        </div>
        <div class="report-toolbar sales-summary-toolbar">
          <div class="date-picker">
            <button class="date-control" type="button" data-date-trigger aria-label="Open date range picker" aria-expanded="false">
              <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M3 10h18"></path><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z"></path></svg><span data-date-label></span></span>
            </button>
            <div class="date-popover" data-date-popover aria-label="Date range options">
              <div class="quick-ranges">
                ${[
                  ["today", "Today"], ["yesterday", "Yesterday"], ["thisWeek", "This Week"],
                  ["lastWeek", "Last Week"], ["thisMonth", "This Month"], ["lastMonth", "Last Month"],
                  ["last7", "Last 7 Days"], ["last30", "Last 30 Days"]
                ].map(item => '<button class="quick-range" type="button" data-range="' + item[0] + '">' + item[1] + "</button>").join("")}
              </div>
              <div class="manual-range">
                <div class="manual-grid">
                  <div class="input-field"><label for="summary-start-date">Start date</label><input id="summary-start-date" type="date" data-start-date></div>
                  <div class="input-field"><label for="summary-end-date">End date</label><input id="summary-end-date" type="date" data-end-date></div>
                </div>
                <p class="filter-error" data-filter-error role="alert"></p>
                <div class="date-actions">
                  <button class="cancel-date" type="button" data-date-cancel>Cancel</button>
                  <button class="apply-date" type="button" data-date-apply>Apply</button>
                </div>
              </div>
            </div>
          </div>
          <div class="filter-row" aria-label="Report filters">
            <div class="time-filter">
              <label class="filter-control" for="summary-time-filter">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"></path><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"></path></svg>
                <select class="filter-select" id="summary-time-filter" data-time-filter aria-label="Time filter" data-menu-skip-selected="true">
                  <option value="allDay">All Day</option><option value="custom">Custom Period</option>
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
              <select class="filter-select" id="store-filter" data-store-filter data-page-managed-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true"><option value="">All Branches</option></select>
            </label>
            <label class="filter-control" for="employee-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
              <select class="filter-select" id="employee-filter" data-employee-filter aria-label="Cashier filter" data-menu-skip-selected="true"><option value="">All Cashiers</option></select>
            </label>
          </div>
        </div>

        <section class="summary-panel">
          <div class="summary-cards">
            ${Object.keys(metrics).map(function (key, index) {
              return '<article class="summary-card' + (index === 0 ? " active" : "") + '" role="button" tabindex="0" aria-pressed="' + (index === 0 ? "true" : "false") + '" data-metric="' + key + '">' +
                '<div class="summary-label">' + metrics[key] + '</div><div class="summary-value">PHP 0.00</div><div class="summary-change neutral">Selected period</div></article>';
            }).join("")}
          </div>
          <div class="chart-header">
            <h2 class="chart-title" data-chart-title>Gross Sales</h2>
            <div class="chart-options">
              <select class="summary-chart-type-select" data-chart-type aria-label="Chart type"><option value="area">Area</option><option value="line">Line</option><option value="bar">Bar</option></select>
            </div>
          </div>
          <div class="chart-wrap" data-chart><div class="chart-loading">Loading sales summary...</div></div>
        </section>

        <section class="export-panel" aria-label="Exportable sales summary table">
          <div class="export-header">
            <h2>Sales Summary</h2>
            <div class="export-actions">
              <select class="export-select" data-export aria-label="Export report"><option value="">Export</option><option value="excel">Excel (.xlsx)</option><option value="pdf">PDF</option></select>
              <div class="fields-wrapper">
                <button class="fields-button" type="button" aria-expanded="false" data-fields-button><span>Displayed Fields</span><span class="fields-chevron" aria-hidden="true"></span></button>
                <div class="fields-panel" aria-label="Displayed fields">
                  <div class="fields-panel-title">Displayed fields</div>
                  ${columns.map(function (column, index) {
                    return '<label class="field-option' + (index === 0 ? " disabled" : "") + '"><input type="checkbox" data-column-toggle="' + column[0] + '" checked' + (index === 0 ? " disabled" : "") + '> ' + column[1] + "</label>";
                  }).join("")}
                </div>
              </div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="sales-table report-table">
              <colgroup>${columns.map(column => '<col data-column="' + column[0] + '" style="width:' + column[2] + '">').join("")}</colgroup>
              <thead><tr>${columns.map(column => '<th data-column="' + column[0] + '">' + column[1] + "</th>").join("")}</tr></thead>
              <tbody data-report-body><tr class="empty-row"><td colspan="${columns.length}"><strong>Loading sales summary...</strong></td></tr></tbody>
            </table>
          </div>
          <div class="table-footer" data-pagination="manual">
            <div class="pager">
              <button type="button" data-previous aria-label="Previous page">Previous</button>
              <button type="button" data-next aria-label="Next page">Next</button>
              <span>Page:</span><input class="small-input" type="number" min="1" value="1" data-page aria-label="Current page"><span data-page-total>of 1</span>
            </div>
            <label class="table-settings">Rows per page: <select class="rows-select" data-page-size aria-label="Rows per page"><option>10</option><option>25</option><option>50</option><option>100</option></select></label>
          </div>
        </section>
      </section>`;
  }

  function bind(page, state) {
    const popover = page.querySelector("[data-date-popover]");
    const datePicker = popover.closest(".date-picker");
    const trigger = page.querySelector("[data-date-trigger]");
    trigger.addEventListener("click", function () {
      const open = datePicker.classList.toggle("open");
      trigger.setAttribute("aria-expanded", String(open));
    });
    page.querySelectorAll("[data-range]").forEach(function (button) {
      button.addEventListener("click", function () {
        const range = getDateRanges()[button.dataset.range];
        if (range) setRange(page, range[0], range[1], button.dataset.range);
      });
    });
    page.querySelector("[data-date-apply]").addEventListener("click", function () {
      const start = page.querySelector("[data-start-date]").value;
      const end = page.querySelector("[data-end-date]").value;
      const error = page.querySelector("[data-filter-error]");
      if (!start || !end || start > end) {
        error.textContent = "Choose a valid start and end date.";
        return;
      }
      error.textContent = "";
      updateDateLabel(page);
      closeDatePicker(page);
      state.page = 1;
      load(page, state);
    });
    page.querySelector("[data-date-cancel]").addEventListener("click", function () { closeDatePicker(page); });
    page.querySelector("[data-time-filter]").addEventListener("change", function (event) {
      syncTimeFilterState(page, { resetAllDayRange: true });
      state.page = 1;
      load(page, state);
    });
    ["[data-start-hour]", "[data-end-hour]", "[data-store-filter]", "[data-employee-filter]"].forEach(function (selector) {
      page.querySelector(selector).addEventListener("change", function () {
        state.page = 1;
        load(page, state);
      });
    });
    page.querySelectorAll("[data-metric]").forEach(function (card) {
      function activate() {
        state.metric = card.dataset.metric;
        page.querySelectorAll("[data-metric]").forEach(function (item) {
          const active = item === card;
          item.classList.toggle("active", active);
          item.setAttribute("aria-pressed", String(active));
        });
        renderChart(page, state);
      }
      card.addEventListener("click", activate);
      card.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      });
    });
    page.querySelector("[data-chart-type]").addEventListener("change", function () { renderChart(page, state); });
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
      state.page = Math.min(totalPages(state), state.page + 1);
      renderTable(page, state);
    });
    page.querySelector("[data-page]").addEventListener("change", function (event) {
      state.page = Math.min(totalPages(state), Math.max(1, Number(event.target.value || 1)));
      renderTable(page, state);
    });
    const fieldsWrapper = page.querySelector(".fields-wrapper");
    const fieldsButton = page.querySelector("[data-fields-button]");
    fieldsButton.addEventListener("click", function () {
      const open = fieldsWrapper.classList.toggle("open");
      fieldsButton.setAttribute("aria-expanded", String(open));
      const fieldsPanel = fieldsWrapper.querySelector(".fields-panel");
      if (window.matchMedia("(min-width: 320px) and (max-width: 480px)").matches) {
        if (open) {
          const buttonRect = fieldsButton.getBoundingClientRect();
          const desiredHeight = Math.min(fieldsPanel.scrollHeight, window.innerHeight - 24);
          const spaceBelow = Math.max(0, window.innerHeight - buttonRect.bottom - 20);
          fieldsWrapper.classList.remove("mobile-menu-above");
          fieldsPanel.style.setProperty(
            "--fields-mobile-menu-max-height",
            Math.min(desiredHeight, spaceBelow) + "px"
          );
        } else {
          fieldsWrapper.classList.remove("mobile-menu-above");
          fieldsPanel.style.removeProperty("--fields-mobile-menu-max-height");
        }
      } else {
        fieldsWrapper.classList.remove("mobile-menu-above");
        fieldsPanel.style.removeProperty("--fields-mobile-menu-max-height");
      }
    });
    page.querySelectorAll("[data-column-toggle]").forEach(function (toggle) {
      toggle.addEventListener("change", function () { applyVisibleColumns(page); });
    });
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      const format = event.target.value;
      if (format === "excel") exportExcel(page, state);
      if (format === "pdf") exportPdf(page, state);
      event.target.value = "";
    });
    document.addEventListener("click", function (event) {
      if (!popover.contains(event.target) && !trigger.contains(event.target)) closeDatePicker(page);
      if (!fieldsWrapper.contains(event.target)) {
        fieldsWrapper.classList.remove("open");
        fieldsButton.setAttribute("aria-expanded", "false");
      }
    });
  }

  function bindChartTypeDropdown(page) {
    const select = page.querySelector("[data-chart-type]");
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "sales-summary-mobile-chart-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", "sales-summary-chart-type-menu");
    trigger.setAttribute("aria-label", "Chart type");
    const value = document.createElement("span");
    trigger.appendChild(value);
    select.insertAdjacentElement("afterend", trigger);

    const menu = document.createElement("div");
    menu.className = "sales-summary-mobile-chart-menu";
    menu.id = "sales-summary-chart-type-menu";
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", "Chart type");
    menu.hidden = true;
    document.body.appendChild(menu);
    let open = false;

    function sync() {
      const selected = select.options[select.selectedIndex];
      value.textContent = selected ? selected.textContent.trim() : "";
      trigger.setAttribute("aria-label", "Chart type: " + value.textContent);
      Array.from(menu.children).forEach(function (option) {
        const isSelected = option.dataset.value === select.value;
        option.setAttribute("aria-selected", String(isSelected));
        if (isSelected) trigger.setAttribute("aria-activedescendant", option.id);
      });
    }

    function close(returnFocus) {
      if (!open) return;
      open = false;
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (returnFocus) trigger.focus();
    }

    function renderOptions() {
      menu.replaceChildren();
      Array.from(select.options).forEach(function (option, index) {
        if (option.disabled || option.hidden) return;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sales-summary-mobile-chart-option";
        button.id = "sales-summary-chart-type-option-" + index;
        button.setAttribute("role", "option");
        button.setAttribute("tabindex", "-1");
        button.dataset.value = option.value;
        button.textContent = option.textContent.trim();
        button.addEventListener("click", function () {
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          sync();
          close(true);
        });
        button.addEventListener("keydown", function (event) {
          const options = Array.from(menu.children);
          const currentIndex = options.indexOf(button);
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const delta = event.key === "ArrowDown" ? 1 : -1;
            options[(currentIndex + delta + options.length) % options.length].focus();
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            options[event.key === "Home" ? 0 : options.length - 1].focus();
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            button.click();
          } else if (event.key === "Escape") {
            event.preventDefault();
            close(true);
          }
        });
        menu.appendChild(button);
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

    function showMenu() {
      if (open) return;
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

    function updateMode() {
      select.classList.add("sales-summary-mobile-chart-native");
      select.setAttribute("aria-hidden", "true");
      select.tabIndex = -1;
      trigger.hidden = false;
    }

    trigger.addEventListener("click", function () {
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
    document.addEventListener("pointerdown", function (event) {
      if (open && !menu.contains(event.target) && !trigger.contains(event.target)) close(false);
    });
    window.addEventListener("resize", function () {
      if (open) close(false);
      updateMode();
    });
    window.addEventListener("scroll", function () {
      if (open) close(false);
    }, true);
    renderOptions();
    updateMode();
  }

  async function load(page, state) {
    let requestKey = "";
    let started = false;
    try {
      const params = currentReportParams(page);
      requestKey = JSON.stringify(params);
      if (state.loading) {
        if (state.loadingKey !== requestKey) state.pendingRequestKey = requestKey;
        return;
      }
      if (state.lastSettledKey === requestKey && Date.now() - state.lastSettledAt < 3000) return;

      state.loading = true;
      state.loadingKey = requestKey;
      state.pendingRequestKey = "";
      started = true;
      const body = page.querySelector("[data-report-body]");
      body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '"><strong>Loading sales summary...</strong></td></tr>';
      page.querySelector("[data-chart]").innerHTML = '<div class="chart-loading">Loading sales summary...</div>';
      const previousParams = previousPeriodParams(params);
      const results = await withTimeout(
        Promise.all([
          window.SakamotoApi.getSalesSummaryReport(params),
          previousParams
            ? window.SakamotoApi.getSalesSummaryReport(previousParams).catch(function () { return null; })
            : Promise.resolve(null)
        ]),
        REPORT_REQUEST_TIMEOUT_MS,
        "Sales summary request timed out after 45 seconds. Check the server/database connection and try again."
      );
      if (JSON.stringify(currentReportParams(page)) !== requestKey) return;
      const result = results[0];
      const previousResult = results[1];
      if (!isSalesSummaryResponse(result)) {
        throw new Error("The server returned an invalid sales summary response. Refresh the report and try again.");
      }
      if (previousResult && !isSalesSummaryResponse(previousResult)) {
        state.previousSummary = null;
      } else {
        state.previousSummary = previousResult ? previousResult.summary : null;
      }
      state.rows = result.rows;
      state.series = result.series;
      state.summary = result.summary;
      populateFilters(page, result.filters || {});
      repairFilterVisibility(page);
      renderSummary(page, state);
      renderChart(page, state);
      renderTable(page, state);
    } catch (error) {
      const currentKey = currentReportKey(page);
      if (requestKey && currentKey && currentKey !== requestKey) return;
      state.rows = [];
      state.series = [];
      state.summary = null;
      state.previousSummary = null;
      showLoadError(page, error);
    } finally {
      if (!started) return;
      state.loading = false;
      state.loadingKey = "";
      const pendingKey = state.pendingRequestKey;
      state.pendingRequestKey = "";
      const currentKey = currentReportKey(page);
      if (!currentKey) {
        showLoadError(page, new Error("Sales summary filters could not be read. Check the selected filters and try again."));
        return;
      }
      const nextKey = pendingKey && pendingKey !== requestKey ? pendingKey : currentKey;
      if (nextKey !== requestKey) {
        load(page, state);
      } else {
        state.lastSettledKey = requestKey;
        state.lastSettledAt = Date.now();
      }
    }
  }

  function currentReportKey(page) {
    try {
      return JSON.stringify(currentReportParams(page));
    } catch (error) {
      return "";
    }
  }

  function showLoadError(page, error) {
    const message = escapeHtml(error && error.message || "Request failed.");
    const body = page.querySelector("[data-report-body]");
    const chart = page.querySelector("[data-chart]");
    page.querySelectorAll("[data-metric] .summary-value").forEach(function (value) {
      value.textContent = "Unavailable";
    });
    if (body) {
      body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '"><strong>Unable to load sales summary</strong><span>' + message + "</span></td></tr>";
    }
    if (chart) {
      chart.innerHTML = '<div class="chart-empty">Unable to load chart data. ' + message + "</div>";
    }
    if (!body && !chart) {
      page.innerHTML = '<section class="report-page sales-summary-live-page" aria-label="Sales summary report"><h1>Sales Summary</h1><p class="chart-empty" role="alert">Unable to initialize the sales summary. ' + message + "</p></section>";
    }
  }

  function isSalesSummaryResponse(result) {
    if (!result || !Array.isArray(result.rows) || !Array.isArray(result.series) ||
        !result.summary || typeof result.summary !== "object" || Array.isArray(result.summary)) {
      return false;
    }
    return ["grossSales", "refunds", "discounts", "netSales", "grossProfit"].every(function (key) {
      return typeof result.summary[key] === "number" && Number.isFinite(result.summary[key]);
    });
  }

  function previousPeriodParams(params) {
    const start = parseIsoDate(params.startDate);
    const end = parseIsoDate(params.endDate);
    if (!start || !end || end < start) return null;
    const periodDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    const previousEnd = new Date(start.getTime() - 86400000);
    const previousStart = new Date(start.getTime() - periodDays * 86400000);
    return Object.assign({}, params, {
      startDate: toIsoDate(previousStart),
      endDate: toIsoDate(previousEnd)
    });
  }

  function parseIsoDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() === Number(match[2]) - 1 &&
      date.getUTCDate() === Number(match[3]) ? date : null;
  }

  function toIsoDate(date) {
    return date.toISOString().slice(0, 10);
  }

  function currentReportParams(page) {
    syncTimeFilterState(page, { resetAllDayRange: false });
    return window.SakamotoReportFilters.fromPage(page);
  }

  function syncTimeFilterState(page, options) {
    const settings = options || {};
    const timeFilter = page.querySelector("[data-time-filter]");
    const timeWrapper = timeFilter && timeFilter.closest(".time-filter");
    const timeControls = page.querySelector("[data-time-controls]");
    const startHour = page.querySelector("[data-start-hour]");
    const endHour = page.querySelector("[data-end-hour]");
    const isCustom = Boolean(timeFilter && timeFilter.value === "custom");

    if (timeControls) {
      timeControls.hidden = !isCustom;
      timeControls.toggleAttribute("hidden", !isCustom);
      timeControls.setAttribute("aria-hidden", String(!isCustom));
      timeControls.querySelectorAll("select, button").forEach(function (control) {
        control.disabled = !isCustom;
      });
    }

    if (timeWrapper) {
      timeWrapper.classList.toggle("custom-selected", isCustom);
      if (!isCustom) {
        timeWrapper.classList.remove("system-select-open");
        timeWrapper.querySelectorAll(".system-select-open").forEach(function (element) {
          element.classList.remove("system-select-open");
        });
        timeWrapper.querySelectorAll(".system-select-button[aria-expanded='true']").forEach(function (button) {
          button.setAttribute("aria-expanded", "false");
        });
      }
    }

    if (!isCustom && settings.resetAllDayRange !== false) {
      if (startHour) startHour.value = "0";
      if (endHour) endHour.value = "23";
    }

    repairFilterVisibility(page);
    return isCustom;
  }

  function withTimeout(promise, timeoutMs, message) {
    let timer = null;
    const timeout = new Promise(function (_, reject) {
      timer = window.setTimeout(function () {
        reject(new Error(message || "Request timed out."));
      }, timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(function () {
      window.clearTimeout(timer);
    });
  }

  function renderSummary(page, state) {
    page.querySelectorAll("[data-metric]").forEach(function (card) {
      const metric = card.dataset.metric;
      const value = Number(state.summary[metric] || 0);
      const change = card.querySelector(".summary-change");
      card.querySelector(".summary-value").textContent = formatMoney(value);
      if (!state.previousSummary) {
        change.textContent = "Comparison unavailable";
        change.classList.add("neutral");
        change.classList.remove("negative");
        return;
      }
      const previous = Number(state.previousSummary[metric] || 0);
      const difference = value - previous;
      let primaryText;
      let secondaryText = "Compared to previous period";
      if (previous === 0) {
        primaryText = difference === 0
          ? "No change"
          : value > 0 ? "New" : formatComparisonDelta(difference);
      } else {
        const percent = difference / Math.abs(previous) * 100;
        primaryText = difference === 0 ? "No change" : formatComparisonDelta(difference);
        const percentText = (percent > 0 ? "+" : percent < 0 ? "-" : "") + Math.abs(percent).toFixed(1) + "%";
        secondaryText += " (" + percentText + ")";
      }
      change.innerHTML = '<span class="summary-change-primary">' + primaryText + '</span>' +
        '<span class="summary-change-secondary">' + secondaryText + '</span>';
      change.classList.toggle("neutral", difference === 0);
      change.classList.toggle("negative", difference < 0);
    });
  }

  function formatComparisonDelta(difference) {
    const formattedAmount = Math.abs(difference).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return (difference > 0 ? "Increased by " : "Decreased by ") + "₱" + formattedAmount;
  }

  function renderChart(page, state) {
    const target = page.querySelector("[data-chart]");
    const metric = state.metric;
    const type = page.querySelector("[data-chart-type]").value;
    const startDate = page.querySelector("[data-start-date]").value;
    const endDate = page.querySelector("[data-end-date]").value;
    const timeSeries = window.SakamotoReportTimeSeries;
    page.querySelector("[data-chart-title]").textContent = metrics[metric];
    if (!state.series.length) {
      target.innerHTML = '<div class="chart-empty">No completed sales match the selected filters.</div>';
      return;
    }
    if (!timeSeries) {
      target.innerHTML = '<div class="chart-empty">Chart utilities are unavailable.</div>';
      return;
    }
    const result = timeSeries.buildContinuousSeries(state.series, {
      startDate: startDate,
      endDate: endDate,
      metrics: Object.keys(metrics)
    });
    const interval = result.granularity;
    const series = result.buckets;
    if (!series.length) {
      target.innerHTML = '<div class="chart-empty">No completed sales match the selected filters.</div>';
      return;
    }
    const left = 96;
    const right = 36;
    const top = 30;
    const bottom = 58;
    const bucketSpacing = interval === "day" ? 82 : interval === "week" ? 116 : interval === "month" ? 90 : 96;
    const width = Math.min(3600, Math.max(980, left + right + Math.max(series.length, 1) * bucketSpacing));
    const height = 330;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const values = series.map(row => Number(row[metric] || 0));
    const maxValue = niceAxisMaximum(Math.max.apply(null, values.concat([0])));
    const xPadding = series.length > 1 ? Math.min(24, plotWidth / Math.max(series.length, 2) / 2) : 0;
    const x = index => series.length === 1
      ? left + plotWidth / 2
      : left + xPadding + (plotWidth - xPadding * 2) * index / (series.length - 1);
    const baseline = top + plotHeight;
    const y = value => baseline - (Number(value || 0) / maxValue) * plotHeight;
    let grid = "";
    for (let index = 0; index <= 4; index += 1) {
      const gridY = top + plotHeight * index / 4;
      const labelValue = maxValue * (4 - index) / 4;
      grid += '<line class="grid-line" x1="' + left + '" y1="' + gridY + '" x2="' + (width - right) + '" y2="' + gridY + '"></line>' +
        '<text class="axis-text" x="' + (left - 10) + '" y="' + (gridY + 4) + '" text-anchor="end">' + escapeHtml(shortMoney(labelValue)) + "</text>";
    }
    const maxLabels = Math.max(2, Math.floor(plotWidth / (interval === "day" ? 78 : interval === "week" ? 112 : 86)));
    const labelStep = Math.max(1, Math.ceil(series.length / maxLabels));
    const labels = series.map(function (row, index) {
      if (index % labelStep !== 0 && index !== series.length - 1) return "";
      return '<text class="axis-text" x="' + x(index) + '" y="' + (height - 18) + '" text-anchor="middle">' + escapeHtml(row.label) + "<title>" + escapeHtml(row.tooltipLabel) + "</title></text>";
    }).join("");
    let data = "";
    if (type === "bar") {
      const barWidth = Math.max(8, Math.min(58, plotWidth / Math.max(series.length, 1) * 0.58));
      data = series.map(function (row, index) {
        if (Number(row[metric] || 0) <= 0) return "";
        const barY = y(row[metric]);
        return '<rect class="summary-chart-bar" rx="3" x="' + (x(index) - barWidth / 2) + '" y="' + barY + '" width="' + barWidth + '" height="' + Math.max(2, baseline - barY) + '"><title>' + escapeHtml(row.tooltipLabel + ": " + formatMoney(row[metric])) + "</title></rect>";
      }).join("");
    } else {
      const points = series.map((row, index) => [x(index), y(row[metric]), row]);
      if (points.length === 1) {
        const halfWidth = Math.min(110, plotWidth * 0.18);
        const line = "M" + (points[0][0] - halfWidth) + " " + points[0][1] + " L" + (points[0][0] + halfWidth) + " " + points[0][1];
        if (type === "area") {
          data += '<path class="chart-area" d="' + line + " L" + (points[0][0] + halfWidth) + " " + baseline + " L" + (points[0][0] - halfWidth) + " " + baseline + ' Z"></path>';
        }
        data += '<path class="chart-line" d="' + line + '"></path>';
      } else {
        const line = points.map((point, index) => (index ? "L" : "M") + point[0] + " " + point[1]).join(" ");
        if (type === "area") data += '<path class="chart-area" d="' + line + " L" + points[points.length - 1][0] + " " + baseline + " L" + points[0][0] + " " + baseline + ' Z"></path>';
        data += '<path class="chart-line" d="' + line + '"></path>';
      }
      data += points.map(function (point) {
        return '<circle class="chart-point" cx="' + point[0] + '" cy="' + point[1] + '" r="4"><title>' + escapeHtml(point[2].tooltipLabel + ": " + formatMoney(point[2][metric])) + "</title></circle>";
      }).join("");
    }
    target.innerHTML = '<svg class="sales-chart summary-dynamic-chart" style="min-width:' + width + 'px" viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="' + escapeHtml(metrics[metric] + " chart grouped " + timeSeries.intervalLabel(interval).toLowerCase()) + '">' + grid + labels + data + "</svg>";
  }

  function niceAxisMaximum(value) {
    const maximum = Number(value || 0);
    if (maximum <= 0) return 100;
    const padded = maximum * 1.12;
    const magnitude = Math.pow(10, Math.floor(Math.log10(padded)));
    const normalized = padded / magnitude;
    const steps = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];
    const nice = steps.find(step => normalized <= step) || 10;
    return nice * magnitude;
  }

  function renderTable(page, state) {
    const body = page.querySelector("[data-report-body]");
    const pages = totalPages(state);
    state.page = Math.min(pages, Math.max(1, state.page));
    const start = (state.page - 1) * state.pageSize;
    const rows = state.rows.slice(start, start + state.pageSize);
    if (!rows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '"><strong>No records found</strong></td></tr>';
    } else {
      body.innerHTML = rows.map(function (row) {
        return "<tr>" + columns.map(function (column) {
          const value = column[0] === "date" ? formatDate(row.date) : moneyColumns.has(column[0]) ? formatMoney(row[column[0]]) : Number(row[column[0]] || 0).toFixed(2) + "%";
          return '<td data-column="' + column[0] + '">' + escapeHtml(value) + "</td>";
        }).join("") + "</tr>";
      }).join("");
    }
    page.querySelector("[data-page]").value = state.page;
    page.querySelector("[data-page-total]").textContent = "of " + pages;
    page.querySelector("[data-previous]").disabled = state.page <= 1;
    page.querySelector("[data-next]").disabled = state.page >= pages;
    applyVisibleColumns(page);
  }

  function totalPages(state) {
    return Math.max(1, Math.ceil(state.rows.length / state.pageSize));
  }

  function applyVisibleColumns(page) {
    page.querySelectorAll("[data-column-toggle]").forEach(function (toggle) {
      page.querySelectorAll('[data-column="' + toggle.dataset.columnToggle + '"]').forEach(function (cell) {
        cell.classList.toggle("is-hidden", !toggle.checked);
      });
    });
  }

  function visibleColumns(page) {
    const enabled = new Set(["date"]);
    page.querySelectorAll("[data-column-toggle]:checked").forEach(toggle => enabled.add(toggle.dataset.columnToggle));
    return columns.filter(column => enabled.has(column[0]));
  }

  function exportData(page, state, formatExportDate) {
    const selected = visibleColumns(page);
    const formatDateValue = formatExportDate || formatDate;
    return [selected.map(column => column[1])].concat(state.rows.map(function (row) {
      return selected.map(function (column) {
        if (column[0] === "date") return formatDateValue(row.date);
        if (moneyColumns.has(column[0])) return Number(row[column[0]] || 0).toFixed(2);
        return Number(row[column[0]] || 0).toFixed(2) + "%";
      });
    }));
  }

  function exportExcel(page, state) {
    const selected = visibleColumns(page);
    const dateColumn = selected.findIndex(column => column[0] === "date");
    const columnWidths = selected.map(function (column) {
      const longestValue = state.rows.reduce(function (longest, row) {
        let value = "";
        if (column[0] === "date") {
          value = "31-Dec-9999";
        } else if (moneyColumns.has(column[0])) {
          value = Number(row[column[0]] || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        } else {
          value = Number(row[column[0]] || 0).toFixed(2) + "%";
        }
        return Math.max(longest, value.length);
      }, column[1].length);
      return Math.max(column[0] === "date" ? 16 : 12, Math.min(28, longestValue + 3));
    });
    const worksheetRows = [];
    const headers = selected.map(function (column, index) {
      return inlineStringCell(excelColumnName(index + 1) + "1", column[1], 2);
    }).join("");
    worksheetRows.push('<row r="1" ht="24" customHeight="1">' + headers + "</row>");

    state.rows.forEach(function (row, rowIndex) {
      const rowNumber = rowIndex + 2;
      const cells = selected.map(function (column, columnIndex) {
        const address = excelColumnName(columnIndex + 1) + rowNumber;
        if (columnIndex === dateColumn) {
          const dateSerial = excelDateSerial(row.date);
          return dateSerial === null
            ? inlineStringCell(address, row.date, 0)
            : '<c r="' + address + '" s="1"><v>' + dateSerial + "</v></c>";
        }
        const value = Number(row[column[0]] || 0);
        const safeValue = Number.isFinite(value) ? value : 0;
        if (column[0] === "margin") {
          return '<c r="' + address + '" s="4"><v>' + (safeValue / 100).toFixed(6) + "</v></c>";
        }
        return '<c r="' + address + '" s="3"><v>' + safeValue.toFixed(2) + "</v></c>";
      }).join("");
      worksheetRows.push('<row r="' + rowNumber + '" ht="21" customHeight="1">' + cells + "</row>");
    });

    const lastColumn = excelColumnName(selected.length);
    const lastRow = state.rows.length + 1;
    const columnsXml = columnWidths.map(function (width, index) {
      return '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + width + '" customWidth="1"/>';
    }).join("");
    const files = {
      "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        "</Types>",
      "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
      "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Sales Summary" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        "</Relationships>",
      "xl/styles.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd-mmm-yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF1F8"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="5">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>' +
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>' +
        '<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>' +
        '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      "xl/worksheets/sheet1.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<dimension ref="A1:' + lastColumn + lastRow + '"/>' +
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
        '<sheetFormatPr defaultRowHeight="21"/><cols>' + columnsXml + '</cols><sheetData>' + worksheetRows.join("") +
        '</sheetData><autoFilter ref="A1:' + lastColumn + lastRow + '"/></worksheet>'
    };
    download("sales-summary.xlsx", createStoredZip(files), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  function inlineStringCell(address, value, style) {
    return '<c r="' + address + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' +
      escapeXml(value) + "</t></is></c>";
  }

  function excelColumnName(columnNumber) {
    let name = "";
    while (columnNumber > 0) {
      const remainder = (columnNumber - 1) % 26;
      name = String.fromCharCode(65 + remainder) + name;
      columnNumber = Math.floor((columnNumber - 1) / 26);
    }
    return name;
  }

  function excelDateSerial(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value == null ? "" : value));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return Math.round((date.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
  }

  function escapeXml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[character];
    });
  }

  function createStoredZip(files) {
    const encoder = new TextEncoder();
    const localRecords = [];
    const centralRecords = [];
    let localOffset = 0;
    const fileNames = Object.keys(files);

    fileNames.forEach(function (fileName) {
      const nameBytes = encoder.encode(fileName);
      const fileBytes = encoder.encode(files[fileName]);
      const checksum = zipCrc32(fileBytes);
      const localRecord = new Uint8Array(30 + nameBytes.length + fileBytes.length);
      const localView = new DataView(localRecord.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0, true);
      localView.setUint16(8, 0, true);
      localView.setUint16(10, 0, true);
      localView.setUint16(12, 0, true);
      localView.setUint32(14, checksum, true);
      localView.setUint32(18, fileBytes.length, true);
      localView.setUint32(22, fileBytes.length, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);
      localRecord.set(nameBytes, 30);
      localRecord.set(fileBytes, 30 + nameBytes.length);
      localRecords.push(localRecord);

      const centralRecord = new Uint8Array(46 + nameBytes.length);
      const centralView = new DataView(centralRecord.buffer);
      centralView.setUint32(0, 0x02014b50, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 0, true);
      centralView.setUint16(10, 0, true);
      centralView.setUint16(12, 0, true);
      centralView.setUint16(14, 0, true);
      centralView.setUint32(16, checksum, true);
      centralView.setUint32(20, fileBytes.length, true);
      centralView.setUint32(24, fileBytes.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint16(30, 0, true);
      centralView.setUint16(32, 0, true);
      centralView.setUint16(34, 0, true);
      centralView.setUint16(36, 0, true);
      centralView.setUint32(38, 0, true);
      centralView.setUint32(42, localOffset, true);
      centralRecord.set(nameBytes, 46);
      centralRecords.push(centralRecord);
      localOffset += localRecord.length;
    });

    const centralSize = centralRecords.reduce((size, record) => size + record.length, 0);
    const endRecord = new Uint8Array(22);
    const endView = new DataView(endRecord.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(4, 0, true);
    endView.setUint16(6, 0, true);
    endView.setUint16(8, fileNames.length, true);
    endView.setUint16(10, fileNames.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, localOffset, true);
    endView.setUint16(20, 0, true);

    const archive = new Uint8Array(localOffset + centralSize + endRecord.length);
    let archiveOffset = 0;
    localRecords.concat(centralRecords, [endRecord]).forEach(function (record) {
      archive.set(record, archiveOffset);
      archiveOffset += record.length;
    });
    return archive;
  }

  function zipCrc32(bytes) {
    let checksum = 0xffffffff;
    bytes.forEach(function (byte) {
      checksum ^= byte;
      for (let bit = 0; bit < 8; bit++) {
        checksum = (checksum >>> 1) ^ ((checksum & 1) ? 0xedb88320 : 0);
      }
    });
    return (checksum ^ 0xffffffff) >>> 0;
  }

  function exportPdf(page, state) {
    const data = exportData(page, state);
    const selected = visibleColumns(page);
    const pageWidth = 792;
    const pageHeight = 612;
    const margin = 36;
    const tableWidth = pageWidth - margin * 2;
    const rowHeight = 18;
    const rowsPerPage = 22;
    const bodyRows = data.slice(1);
    if (!bodyRows.length) {
      window.SakamotoReportExportModal.showNoRecords(page, "sales summary");
      return;
    }
    const totalPages = Math.max(1, Math.ceil(bodyRows.length / rowsPerPage));
    const columnWeightTotal = selected.reduce(function (total, column) {
      return total + parseFloat(column[2]);
    }, 0);
    const pdfColumns = selected.map(function (column, index) {
      const previousWidth = selected.slice(0, index).reduce(function (total, previous) {
        return total + tableWidth * parseFloat(previous[2]) / columnWeightTotal;
      }, 0);
      return {
        x: margin + previousWidth,
        width: index === selected.length - 1
          ? pageWidth - margin - (margin + previousWidth)
          : tableWidth * parseFloat(column[2]) / columnWeightTotal,
        align: column[0] === "date" ? "left" : "right"
      };
    });
    const dateRange = page.querySelector("[data-date-label]").textContent;
    const pages = [];

    for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
      const commands = [];
      const pageRows = bodyRows.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage);
      summaryPdfText(commands, "Sales Summary", margin, pageHeight - 42, 18, "F2");
      summaryPdfText(commands, dateRange, margin, pageHeight - 62, 10, "F1");
      summaryPdfText(commands, "Page " + (pageIndex + 1) + " of " + totalPages, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      summaryPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);

      data[0].forEach(function (header, columnIndex) {
        summaryPdfCell(commands, header, pdfColumns[columnIndex], pageHeight - 102, 8, "F2");
      });
      summaryPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      if (!pageRows.length) {
        summaryPdfText(commands, "No records found for the selected filters.", margin, pageHeight - 135, 10, "F1");
      } else {
        pageRows.forEach(function (row, rowIndex) {
          const y = pageHeight - 132 - rowIndex * rowHeight;
          row.forEach(function (value, columnIndex) {
            summaryPdfCell(commands, value, pdfColumns[columnIndex], y, 8, "F1");
          });
        });
      }

      pages.push(commands.join("\n"));
    }

    download("sales-summary.pdf", summaryMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function summaryPdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value);
    const limit = Math.max(6, Math.floor(column.width / (size * 0.48)));
    const truncated = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(column.x, column.x + column.width - truncated.length * size * 0.48)
      : column.x;
    summaryPdfText(commands, truncated, x, y, size, font);
  }

  function summaryPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + summaryPdfEscape(value) + ") Tj ET");
  }

  function summaryPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function summaryPdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function summaryMinimalPdf(pageContents, width, height) {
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

  function populateFilters(page, filters) {
    page._salesSummaryStores = filters.stores || [];
    populateSelect(page.querySelector("[data-store-filter]"), filters.stores, "All Branches");
    populateSelect(page.querySelector("[data-employee-filter]"), filters.employees, "All Cashiers");
    if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
    repairFilterVisibility(page);
    applyBranchAccessVisibility(page, filters.stores);
  }

  function repairFilterVisibility(page) {
    const toolbar = page.querySelector(".sales-summary-toolbar");
    const row = toolbar && toolbar.querySelector(":scope > .filter-row");
    if (!toolbar || !row) return;
    const compact = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
    if (!compact) {
      clearMobileFilterRepair(toolbar, row);
      applyDesktopFilterRowLayout(row);
      return;
    }

    toolbar.style.setProperty("display", "grid", "important");
    toolbar.style.setProperty("grid-template-columns", "1fr", "important");
    toolbar.style.setProperty("align-items", "stretch", "important");
    toolbar.style.setProperty("gap", "10px", "important");
    toolbar.style.setProperty("overflow", "visible", "important");

    const datePicker = toolbar.querySelector(":scope > .date-picker");
    if (datePicker) {
      datePicker.hidden = false;
      datePicker.removeAttribute("aria-hidden");
      datePicker.style.setProperty("order", "1", "important");
      datePicker.style.setProperty("width", "100%", "important");
      datePicker.style.setProperty("display", "block", "important");
      datePicker.style.setProperty("visibility", "visible", "important");
      datePicker.style.setProperty("opacity", "1", "important");
    }

    row.hidden = false;
    row.removeAttribute("aria-hidden");
    row.style.setProperty("order", "2", "important");
    row.style.setProperty("display", "grid", "important");
    row.style.setProperty("grid-template-columns", "1fr", "important");
    row.style.setProperty("gap", "10px", "important");
    row.style.setProperty("width", "100%", "important");
    row.style.setProperty("height", "auto", "important");
    row.style.setProperty("min-height", "0", "important");
    row.style.setProperty("visibility", "visible", "important");
    row.style.setProperty("opacity", "1", "important");
    row.style.setProperty("pointer-events", "auto", "important");
    row.style.setProperty("overflow", "visible", "important");

    row.querySelectorAll(".time-filter, .filter-control, label").forEach(function (control) {
      if (isSingleBranchHidden(control)) return;
      control.hidden = false;
      control.removeAttribute("aria-hidden");
      control.style.setProperty("display", "flex", "important");
      control.style.setProperty("align-items", "center", "important");
      control.style.setProperty("visibility", "visible", "important");
      control.style.setProperty("opacity", "1", "important");
      control.style.setProperty("pointer-events", "auto", "important");
      control.style.setProperty("width", "100%", "important");
      control.style.setProperty("max-width", "100%", "important");
    });

    row.querySelectorAll("select").forEach(function (select) {
      if (isSingleBranchHidden(select)) return;
      select.hidden = false;
      select.removeAttribute("aria-hidden");
      if (select.classList.contains("time-select")) {
        select.style.setProperty("display", "block", "important");
        select.style.setProperty("position", "static", "important");
        select.style.removeProperty("inset");
        select.style.setProperty("opacity", "1", "important");
        select.style.setProperty("visibility", "visible", "important");
        select.style.setProperty("pointer-events", "auto", "important");
        select.style.setProperty("width", "auto", "important");
        select.style.setProperty("min-width", "58px", "important");
        select.style.setProperty("max-width", "none", "important");
        select.style.setProperty("height", "38px", "important");
        select.style.setProperty("appearance", "auto", "important");
        select.style.setProperty("-webkit-appearance", "auto", "important");
        return;
      }
      select.style.setProperty("display", "block", "important");
      select.style.setProperty("position", "absolute", "important");
      select.style.setProperty("inset", "0", "important");
      select.style.setProperty("opacity", "0", "important");
      select.style.setProperty("visibility", "hidden", "important");
      select.style.setProperty("pointer-events", "none", "important");
      select.style.setProperty("width", "100%", "important");
      select.style.setProperty("min-width", "0", "important");
      select.style.setProperty("max-width", "100%", "important");
      select.style.setProperty("height", "38px", "important");
      select.style.setProperty("appearance", "none", "important");
      select.style.setProperty("-webkit-appearance", "none", "important");
    });

    row.querySelectorAll(".time-filter").forEach(function (timeFilter) {
      const customControls = timeFilter.querySelector(".custom-time-controls:not([hidden])");
      if (!customControls) return;
      timeFilter.style.setProperty("display", "grid", "important");
      timeFilter.style.setProperty("grid-template-columns", "minmax(136px,1fr) minmax(142px,1.08fr)", "important");
      timeFilter.style.setProperty("align-items", "center", "important");
      timeFilter.style.setProperty("gap", "6px", "important");
      timeFilter.style.setProperty("width", "100%", "important");
      timeFilter.style.setProperty("max-width", "100%", "important");
      timeFilter.style.setProperty("overflow", "visible", "important");
      const trigger = timeFilter.querySelector(".filter-control");
      if (trigger) {
        trigger.style.setProperty("width", "auto", "important");
        trigger.style.setProperty("min-width", "0", "important");
        trigger.style.setProperty("max-width", "none", "important");
        trigger.style.setProperty("padding-left", "8px", "important");
        trigger.style.setProperty("padding-right", "8px", "important");
        trigger.style.setProperty("gap", "6px", "important");
      }
      customControls.style.setProperty("position", "static", "important");
      customControls.style.setProperty("display", "flex", "important");
      customControls.style.setProperty("align-items", "center", "important");
      customControls.style.setProperty("gap", "5px", "important");
      customControls.style.setProperty("width", "auto", "important");
      customControls.style.setProperty("min-width", "0", "important");
      customControls.style.setProperty("max-width", "none", "important");
      customControls.style.setProperty("padding", "0", "important");
      customControls.style.setProperty("border", "0", "important");
      customControls.style.setProperty("background", "transparent", "important");
      customControls.style.setProperty("box-shadow", "none", "important");
      customControls.querySelectorAll("span").forEach(function (label) {
        label.style.setProperty("flex", "0 0 auto", "important");
        label.style.setProperty("font-size", ".72rem", "important");
        label.style.setProperty("line-height", "1", "important");
      });
    });

    row.querySelectorAll(".filter-control > .system-select-button").forEach(function (element) {
      element.style.setProperty("display", "inline-flex", "important");
    });
    row.querySelectorAll(".filter-control > .system-select-menu").forEach(function (element) {
      element.style.removeProperty("display");
    });
  }

  function clearMobileFilterRepair(toolbar, row) {
    const datePicker = toolbar.querySelector(":scope > .date-picker");
    clearInlineStyles(toolbar, ["display", "grid-template-columns", "align-items", "gap", "overflow"]);
    if (datePicker) clearInlineStyles(datePicker, ["order", "width", "display", "visibility", "opacity"]);
    clearInlineStyles(row, ["order", "display", "grid-template-columns", "gap", "width", "height", "min-height", "visibility", "opacity", "pointer-events", "overflow"]);
    row.querySelectorAll(".time-filter, .filter-control, label").forEach(function (control) {
      if (isSingleBranchHidden(control)) return;
      clearInlineStyles(control, ["display", "align-items", "visibility", "opacity", "pointer-events", "width", "max-width"]);
    });
    row.querySelectorAll("select").forEach(function (select) {
      if (isSingleBranchHidden(select)) return;
      clearInlineStyles(select, ["display", "position", "inset", "opacity", "visibility", "pointer-events", "width", "min-width", "max-width", "height", "appearance", "-webkit-appearance"]);
    });
    row.querySelectorAll(".time-filter").forEach(function (timeFilter) {
      if (isSingleBranchHidden(timeFilter)) return;
      clearInlineStyles(timeFilter, ["display", "grid-template-columns", "align-items", "gap", "width", "max-width", "overflow"]);
      const trigger = timeFilter.querySelector(".filter-control");
      if (trigger) clearInlineStyles(trigger, ["width", "min-width", "max-width", "padding-left", "padding-right", "gap"]);
      const customControls = timeFilter.querySelector(".custom-time-controls");
      if (customControls) {
        clearInlineStyles(customControls, ["position", "display", "align-items", "gap", "width", "min-width", "max-width", "padding", "border", "background", "box-shadow"]);
        customControls.querySelectorAll("span").forEach(function (label) {
          clearInlineStyles(label, ["flex", "font-size", "line-height"]);
        });
      }
    });
    row.querySelectorAll(".filter-control > .system-select-button, .filter-control > .system-select-menu").forEach(function (element) {
      if (isSingleBranchHidden(element)) return;
      clearInlineStyles(element, ["display"]);
    });
  }

  function applyDesktopFilterRowLayout(row) {
    const desktop = window.matchMedia && window.matchMedia("(min-width: 1025px)").matches;
    if (!desktop) {
      clearInlineStyles(row, ["flex", "flex-wrap"]);
      return;
    }
    row.style.setProperty("flex", "1 0 auto", "important");
    row.style.setProperty("flex-wrap", "nowrap", "important");
  }

  function clearInlineStyles(element, properties) {
    properties.forEach(function (property) {
      element.style.removeProperty(property);
    });
  }

  function populateSelect(select, options, allLabel) {
    const selected = select.value;
    const showAll = select.hasAttribute("data-store-filter")
      ? (!window.SakamotoStoreAccess || window.SakamotoStoreAccess.canShowAllStoresOption(options || []))
      : true;
    select.innerHTML = (showAll ? '<option value="">' + allLabel + "</option>" : "") + (options || []).map(function (option) {
      return '<option value="' + escapeHtml(option.id) + '">' + escapeHtml(option.name) + "</option>";
    }).join("");
    if (Array.from(select.options).some(option => option.value === selected)) {
      select.value = selected;
    } else if (!showAll && select.options[0]) {
      select.value = select.options[0].value;
    }
  }

  function applyBranchAccessVisibility(page, stores) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, stores);
    }
  }

  function isSingleBranchHidden(element) {
    return Boolean(element && (
      element.dataset.singleBranchHidden === "true" ||
      element.closest("[data-single-branch-hidden='true']")
    ));
  }

  function populateHours(page) {
    const labels = ["12 AM", "1 AM", "2 AM", "3 AM", "4 AM", "5 AM", "6 AM", "7 AM", "8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM", "4 PM", "5 PM", "6 PM", "7 PM", "8 PM", "9 PM", "10 PM", "11 PM"];
    ["[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      page.querySelector(selector).innerHTML = labels.map((label, hour) => '<option value="' + hour + '">' + label + "</option>").join("");
    });
    page.querySelector("[data-start-hour]").value = "0";
    page.querySelector("[data-end-hour]").value = "23";
  }

  function setRange(page, start, end, activeRange) {
    page.querySelector("[data-start-date]").value = start;
    page.querySelector("[data-end-date]").value = end;
    page.querySelectorAll("[data-range]").forEach(button => button.classList.toggle("active", button.dataset.range === activeRange));
    updateDateLabel(page);
    closeDatePicker(page);
    const state = page._salesSummaryState;
    state.page = 1;
    load(page, state);
  }

  function updateDateLabel(page) {
    page.querySelector("[data-date-label]").textContent = formatDate(page.querySelector("[data-start-date]").value) + " - " + formatDate(page.querySelector("[data-end-date]").value);
  }

  function closeDatePicker(page) {
    page.querySelector(".date-picker").classList.remove("open");
    page.querySelector("[data-date-trigger]").setAttribute("aria-expanded", "false");
  }

  function getDateRanges() {
    return window.SakamotoReportDateRangePicker.getDateRanges();
  }

  function formatDate(value) {
    return window.SakamotoReportDateRangePicker.formatDate(value);
  }

  function formatMoney(value) {
    return "PHP " + Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function shortMoney(value) {
    const number = Number(value || 0);
    if (number >= 1000000) return "PHP " + (number / 1000000).toFixed(1) + "M";
    if (number >= 1000) return "PHP " + (number / 1000).toFixed(1) + "K";
    return "PHP " + number.toFixed(0);
  }

  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type: type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function injectStyles() {
    if (document.getElementById("sales-summary-live-styles")) return;
    const style = document.createElement("style");
    style.id = "sales-summary-live-styles";
    style.textContent = `
      .sales-summary-live-page .summary-change.negative{color:#b42318!important}
      .sales-summary-live-page .summary-change.neutral{color:#667085!important}      .sales-summary-live-page .date-picker{position:relative!important}
      .sales-summary-live-page .date-popover{
        box-sizing:border-box!important;
        width:min(460px,calc(100vw - 32px))!important;
        height:auto!important;
        max-width:none!important;
        min-width:min(420px,calc(100vw - 32px))!important;
        max-height:min(340px,calc(100vh - 110px))!important;
        grid-template-columns:200px minmax(220px,1fr)!important;
        align-items:start!important;
        overflow-x:hidden!important;
        overflow-y:auto!important;
      }
      .sales-summary-live-page .quick-ranges{
        box-sizing:border-box!important;
        display:grid!important;
        grid-template-columns:repeat(2,minmax(0,1fr))!important;
        align-content:start!important;
        align-self:start!important;
        gap:4px!important;
        padding:8px!important;
        overflow:visible!important;
      }
      .sales-summary-live-page .quick-range{
        min-width:0!important;
        min-height:30px!important;
        height:30px!important;
        padding:4px 6px!important;
        text-align:center!important;
        white-space:normal!important;
        font-size:.76rem!important;
      }
      .sales-summary-live-page .manual-range{
        box-sizing:border-box!important;
        min-width:0!important;
        padding:8px 10px!important;
        gap:6px!important;
        align-content:start!important;
        align-self:start!important;
        overflow:visible!important;
      }
      .sales-summary-live-page .manual-grid{grid-template-columns:1fr!important;gap:6px!important}
      .sales-summary-live-page .manual-range .input-field{gap:3px!important}
      .sales-summary-live-page .manual-range .input-field label{font-size:.72rem!important}
      .sales-summary-live-page .manual-range .input-field input{
        height:34px!important;
        padding:0 8px!important;
        font-size:.78rem!important;
      }
      .sales-summary-live-page .date-actions{
        position:static!important;
        display:flex!important;
        justify-content:flex-end!important;
        gap:7px!important;
        margin-top:0!important;
        padding:0!important;
      }
      .sales-summary-live-page .date-actions button{
        position:static!important;
        flex:0 0 auto!important;
        width:auto!important;
        min-width:64px!important;
        height:30px!important;
        padding:0 9px!important;
        font-size:.78rem!important;
      }
      .sales-summary-live-page .filter-error{margin:0;color:#b42318;font-size:.7rem;font-weight:700}
      .sales-summary-live-page .filter-error:empty{display:none!important}
      .owner-page .sales-summary-live-page .sales-summary-toolbar,
      .manager-page .sales-summary-live-page .sales-summary-toolbar{
        display:flex!important;
        align-items:center!important;
        justify-content:flex-start!important;
        flex-wrap:wrap!important;
        gap:10px!important;
        width:100%!important;
        min-width:0!important;
        max-width:100%!important;
        position:relative!important;
        z-index:13000!important;
        overflow:visible!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar>.date-picker,
      .manager-page .sales-summary-live-page .sales-summary-toolbar>.date-picker{
        flex:0 0 auto!important;
        order:1!important;
        min-width:0!important;
        max-width:100%!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar .date-control,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .date-control{
        width:auto!important;
        min-width:0!important;
        max-width:none!important;
        justify-content:flex-start!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row,
      .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row{
        display:flex!important;
        align-items:center!important;
        justify-content:flex-start!important;
        flex-wrap:wrap!important;
        gap:10px!important;
        flex:0 1 auto!important;
        order:1!important;
        width:auto!important;
        min-width:0!important;
        max-width:100%!important;
        position:relative!important;
        z-index:13000!important;
        overflow:visible!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter,
      .owner-page .sales-summary-live-page .sales-summary-toolbar .filter-control,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .filter-control{
        flex:0 0 auto!important;
        width:auto!important;
        max-width:100%!important;
        position:relative!important;
        z-index:13000!important;
        overflow:visible!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar .filter-control.system-select-open,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .filter-control.system-select-open,
      .owner-page .sales-summary-live-page .sales-summary-toolbar .date-picker.open,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .date-picker.open{
        z-index:14000!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar .system-select-menu,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .system-select-menu,
      .owner-page .sales-summary-live-page .sales-summary-toolbar .date-popover,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .date-popover{
        z-index:14030!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar.owner-profile-toolbar-host>.owner-notification-shell,
      .manager-page .sales-summary-live-page .sales-summary-toolbar.manager-profile-toolbar-host>.manager-notification-shell{
        flex:0 0 auto!important;
        order:2!important;
        margin-left:auto!important;
        margin-right:0!important;
        align-self:center!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar.owner-profile-toolbar-host>.owner-user-card,
      .manager-page .sales-summary-live-page .sales-summary-toolbar.manager-profile-toolbar-host>.manager-user-card{
        flex:0 0 auto!important;
        order:2!important;
        margin-left:0!important;
        margin-right:0!important;
        align-self:center!important;
      }
      .sales-summary-live-page .custom-time-controls{display:flex;align-items:center;gap:8px}
      .sales-summary-live-page .custom-time-controls[hidden]{display:none!important}
      .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter{
        display:inline-flex!important;
        align-items:center!important;
        flex-wrap:nowrap!important;
        gap:8px!important;
        min-width:0!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls{
        flex:0 0 auto!important;
        min-width:0!important;
        white-space:nowrap!important;
      }
      .owner-page .sales-summary-live-page .sales-summary-toolbar .time-select,
      .manager-page .sales-summary-live-page .sales-summary-toolbar .time-select{
        flex:0 0 auto!important;
        width:104px!important;
        min-width:96px!important;
        max-width:116px!important;
      }
      @media(min-width:761px){
        .owner-page .sales-summary-live-page .sales-summary-toolbar,
        .manager-page .sales-summary-live-page .sales-summary-toolbar{
          column-gap:10px!important;
          row-gap:10px!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.date-picker,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.date-picker{
          flex:0 0 auto!important;
          width:auto!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .date-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .date-control{
          width:auto!important;
          max-width:none!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row{
          flex:0 1 auto!important;
          width:auto!important;
          min-width:0!important;
          max-width:none!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter{
          position:relative!important;
          flex:0 0 auto!important;
          width:auto!important;
          max-width:none!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls:not([hidden]),
        .manager-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls:not([hidden]){
          position:absolute!important;
          left:0!important;
          top:calc(100% + 8px)!important;
          display:flex!important;
          align-items:center!important;
          gap:8px!important;
          width:max-content!important;
          min-width:286px!important;
          max-width:min(360px,calc(100vw - 48px))!important;
          padding:8px!important;
          border:1px solid #d8dde3!important;
          border-radius:8px!important;
          background:#ffffff!important;
          box-shadow:0 12px 28px rgba(17,24,39,.14)!important;
          z-index:14010!important;
          white-space:nowrap!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]),
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]){
          visibility:hidden!important;
          opacity:0!important;
          pointer-events:none!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls:not([hidden])::before,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls:not([hidden])::before{
          content:""!important;
          position:absolute!important;
          left:18px!important;
          top:-6px!important;
          width:10px!important;
          height:10px!important;
          background:#ffffff!important;
          border-left:1px solid #d8dde3!important;
          border-top:1px solid #d8dde3!important;
          transform:rotate(45deg)!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls:not([hidden]) .time-select,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .custom-time-controls:not([hidden]) .time-select{
          width:112px!important;
          min-width:112px!important;
          max-width:112px!important;
        }
      }
      @media(min-width:1181px){
        .owner-page .sales-summary-live-page .sales-summary-toolbar,
        .manager-page .sales-summary-live-page .sales-summary-toolbar{
          flex-wrap:nowrap!important;
          align-items:center!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.date-picker,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.date-picker{
          flex:0 0 auto!important;
          width:auto!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .date-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .date-control{
          max-width:300px!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row{
          flex:0 1 auto!important;
          flex-wrap:nowrap!important;
          width:auto!important;
          min-width:0!important;
          max-width:none!important;
          align-items:center!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter .filter-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter .filter-control{
          flex:0 1 150px!important;
          min-width:132px!important;
          max-width:160px!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.filter-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.filter-control{
          flex:0 1 168px!important;
          min-width:138px!important;
          max-width:190px!important;
        }
      }
      @media(min-width:761px) and (max-width:1180px){
        .owner-page .sales-summary-live-page .sales-summary-toolbar,
        .manager-page .sales-summary-live-page .sales-summary-toolbar{
          align-items:center!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.date-picker,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.date-picker{
          flex:0 0 auto!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row{
          flex:0 1 auto!important;
          min-width:0!important;
          align-items:center!important;
        }
      }
      @media(min-width:768px) and (max-width:991px){
        .owner-page .sales-summary-live-page .sales-summary-toolbar{
          display:flex!important;
          flex-wrap:wrap!important;
          align-items:center!important;
          justify-content:flex-start!important;
          gap:10px!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.date-picker{
          flex:0 1 auto!important;
          order:1!important;
          width:auto!important;
          max-width:100%!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row{
          display:contents!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.time-filter{
          order:2!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.filter-control{
          order:3!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.filter-control:has([data-employee-filter]){
          order:4!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.time-filter,
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.filter-control,
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row>.time-filter>.filter-control{
          flex:0 1 auto!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
      }
      @media(min-width:1025px){
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row{
          flex:1 0 auto!important;
          flex-wrap:nowrap!important;
        }
      }
      /* Keep generated custom-select text inside desktop Sales Summary controls.
         Shared autosizing intentionally uses fit-content/visible overflow, but
         these toolbar items can still shrink when the profile controls are present. */
      @media(min-width:1025px){
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row .filter-control.system-select-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row .filter-control.system-select-control{
          box-sizing:border-box!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row .filter-control.system-select-control>.system-select-button,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row .filter-control.system-select-control>.system-select-button{
          box-sizing:border-box!important;
          flex:1 1 0!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
          overflow:hidden!important;
          text-overflow:ellipsis!important;
          white-space:nowrap!important;
          padding-right:28px!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row .filter-control.system-select-control>.system-select-button>.system-select-label,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row .filter-control.system-select-control>.system-select-button>.system-select-label{
          display:block!important;
          flex:1 1 auto!important;
          min-width:0!important;
          max-width:100%!important;
          overflow:hidden!important;
          text-overflow:ellipsis!important;
          white-space:nowrap!important;
        }
      }
      .sales-summary-live-page .chart-loading,.sales-summary-live-page .chart-empty{min-height:290px;display:grid;place-items:center;color:#687386;font-weight:700}
      .sales-summary-live-page .summary-dynamic-chart{width:100%;height:auto;min-height:300px}
      .owner-page.owner-page.owner-page .sales-summary-live-page .summary-dynamic-chart .chart-line,
      .manager-page.manager-page.manager-page .sales-summary-live-page .summary-dynamic-chart .chart-line{stroke:#15803d!important}
      .owner-page.owner-page.owner-page .sales-summary-live-page .summary-dynamic-chart .chart-point,
      .manager-page.manager-page.manager-page .sales-summary-live-page .summary-dynamic-chart .chart-point{fill:#15803d!important;stroke:#15803d!important}
      .owner-page.owner-page.owner-page .sales-summary-live-page .summary-dynamic-chart .chart-area,
      .manager-page.manager-page.manager-page .sales-summary-live-page .summary-dynamic-chart .chart-area{fill:rgba(21,128,61,.16)!important}
      .owner-page.owner-page.owner-page .sales-summary-live-page .summary-dynamic-chart .summary-chart-bar,
      .manager-page.manager-page.manager-page .sales-summary-live-page .summary-dynamic-chart .summary-chart-bar{fill:#15803d!important}
      .sales-summary-live-page .table-wrap{width:100%!important;max-width:100%!important;overflow-x:auto!important;overflow-y:auto!important;padding-bottom:6px!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important}
      .sales-summary-live-page .sales-table.report-table{
        width:max-content!important;
        min-width:1040px!important;
        max-width:none!important;
        table-layout:auto!important;
      }
      .sales-summary-live-page .sales-table.report-table th,
      .sales-summary-live-page .sales-table.report-table td{
        padding-left:12px!important;
        padding-right:12px!important;
        overflow:hidden!important;
        text-overflow:ellipsis!important;
      }
      .sales-summary-live-page .sales-table.report-table th:first-child,
      .sales-summary-live-page .sales-table.report-table td:first-child{text-align:left!important}
      .sales-summary-live-page .is-hidden{display:none!important}
      .sales-summary-live-page .empty-row span{display:block;margin-top:5px;font-weight:500;color:#687386}
      .sales-summary-live-page .pager button:disabled{opacity:.45;cursor:not-allowed}
      @media(min-width:761px){
        .owner-page .sales-summary-live-page .export-header,
        .manager-page .sales-summary-live-page .export-header{
          display:flex!important;
          align-items:center!important;
          justify-content:space-between!important;
          gap:16px!important;
          width:100%!important;
        }
        .owner-page .sales-summary-live-page .export-header h2,
        .manager-page .sales-summary-live-page .export-header h2{
          flex:0 0 auto!important;
          margin:0!important;
        }
        .owner-page .sales-summary-live-page .export-actions,
        .manager-page .sales-summary-live-page .export-actions{
          display:flex!important;
          align-items:center!important;
          justify-content:flex-end!important;
          gap:10px!important;
          margin-left:auto!important;
          width:auto!important;
          min-width:0!important;
          flex:0 0 auto!important;
        }
        .owner-page .sales-summary-live-page .fields-wrapper,
        .manager-page .sales-summary-live-page .fields-wrapper{
          flex:0 0 auto!important;
          margin-left:0!important;
        }
      }
      .owner-page .sales-summary-live-page .fields-button,
      .manager-page .sales-summary-live-page .fields-button{
        box-sizing:border-box!important;
        display:inline-flex!important;
        align-items:center!important;
        justify-content:space-between!important;
        position:relative!important;
        min-width:150px!important;
        height:38px!important;
        padding:0 30px 0 12px!important;
        border:1px solid #d8dde3!important;
        border-radius:8px!important;
        background:#ffffff!important;
        color:#20242a!important;
        box-shadow:0 1px 2px rgba(17,24,39,.06)!important;
        overflow:visible!important;
      }
      @media (min-width:769px) and (max-width:1024px){
        .sales-summary-live-page .fields-button,
        .sales-summary-live-page .fields-button > span:first-child{
          font-size:.88rem!important;
          line-height:1.2!important;
        }
      }
      .owner-page .sales-summary-live-page .fields-chevron,
      .manager-page .sales-summary-live-page .fields-chevron{
        position:absolute!important;
        right:11px!important;
        top:50%!important;
        display:block!important;
        width:6px!important;
        height:6px!important;
        border-right:1.5px solid currentColor!important;
        border-bottom:1.5px solid currentColor!important;
        transform:translateY(-65%) rotate(45deg)!important;
        pointer-events:none!important;
      }
      .owner-page .sales-summary-live-page .fields-wrapper.open .fields-chevron,
      .manager-page .sales-summary-live-page .fields-wrapper.open .fields-chevron{
        transform:translateY(-35%) rotate(225deg)!important;
      }
      @media(max-width:760px){
        .sales-summary-live-page .sales-summary-toolbar>.filter-row{
          visibility:visible!important;
          opacity:1!important;
          pointer-events:auto!important;
          transform:none!important;
        }
        .sales-summary-live-page .sales-summary-toolbar .filter-control>select{
          display:block!important;
          position:absolute!important;
          inset:0!important;
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
          height:38px!important;
          min-height:38px!important;
          opacity:0!important;
          visibility:hidden!important;
          pointer-events:none!important;
          appearance:none!important;
          -webkit-appearance:none!important;
        }
        .sales-summary-live-page .sales-summary-toolbar .filter-control>.system-select-button{
          display:inline-flex!important;
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .sales-summary-live-page .sales-summary-toolbar .filter-control.system-select-open>.system-select-menu{
          display:grid!important;
          width:calc(100% + 2px)!important;
          min-width:calc(100% + 2px)!important;
          max-width:calc(100% + 2px)!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.date-picker,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.date-picker,
        .owner-page .sales-summary-live-page .sales-summary-toolbar>.filter-row,
        .manager-page .sales-summary-live-page .sales-summary-toolbar>.filter-row{
          flex:1 0 100%!important;
          width:100%!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .date-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .date-control{
          width:100%!important;
          min-width:0!important;
        }
        .sales-summary-live-page .date-popover{
          left:0!important;
          width:min(460px,calc(100vw - 24px))!important;
          min-width:0!important;
          grid-template-columns:1fr!important;
          max-height:calc(100vh - 90px)!important;
        }
        .sales-summary-live-page .quick-ranges{
          border-right:0!important;
          border-bottom:1px solid #edf0f3!important;
        }
        .sales-summary-live-page .manual-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
        .sales-summary-live-page .filter-row,.sales-summary-live-page .time-filter{width:100%}
        .sales-summary-live-page .filter-control,.sales-summary-live-page .custom-time-controls{width:100%!important}
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])){
          display:grid!important;
          grid-template-columns:1fr!important;
          align-items:stretch!important;
          gap:8px!important;
          width:100%!important;
          max-width:none!important;
        }
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control{
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
          padding-left:13px!important;
          padding-right:13px!important;
          gap:10px!important;
          justify-content:space-between!important;
        }
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg{
          flex-basis:16px!important;
          width:16px!important;
          height:16px!important;
        }
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button{
          min-width:0!important;
          padding-right:20px!important;
          font-size:.8rem!important;
        }
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]){
          display:grid!important;
          grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)!important;
          align-items:center!important;
          gap:8px!important;
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span{
          flex:0 0 auto!important;
          font-size:.72rem!important;
          line-height:1!important;
        }
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select{
          flex:1 1 0!important;
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
          height:38px!important;
          min-height:38px!important;
          padding-left:8px!important;
          padding-right:20px!important;
          font-size:.78rem!important;
        }
        .sales-summary-live-page .chart-header{
          display:flex!important;
          flex-direction:row!important;
          align-items:center!important;
          justify-content:space-between!important;
          gap:10px!important;
          width:100%!important;
          min-height:48px!important;
          padding:10px 14px 6px!important;
        }
        .sales-summary-live-page .chart-header h2,
        .sales-summary-live-page .chart-title{
          flex:1 1 auto!important;
          min-width:0!important;
          margin:0!important;
          font-size:.98rem!important;
          line-height:1.2!important;
          text-align:left!important;
          white-space:nowrap!important;
          overflow:hidden!important;
          text-overflow:ellipsis!important;
        }
        .sales-summary-live-page .chart-options{
          flex:0 0 auto!important;
          display:flex!important;
          justify-content:flex-end!important;
          align-items:center!important;
          width:auto!important;
          min-width:0!important;
          max-width:112px!important;
          margin-left:auto!important;
        }
        .sales-summary-live-page .chart-options select,
        .sales-summary-live-page [data-chart-type]{
          flex:0 0 auto!important;
          width:auto!important;
          min-width:86px!important;
          max-width:112px!important;
          height:34px!important;
          min-height:34px!important;
          padding:0 28px 0 10px!important;
          font-size:.78rem!important;
          white-space:nowrap!important;
        }
        .sales-summary-live-page .export-header{
          display:grid!important;
          grid-template-columns:minmax(0,1fr) auto auto!important;
          grid-template-areas:"title title title" ". export fields"!important;
          align-items:center!important;
          gap:8px 10px!important;
          width:100%!important;
          padding:12px 14px!important;
        }
        .sales-summary-live-page .export-header h2{
          grid-area:title!important;
          min-width:0!important;
          margin:0!important;
          font-size:.98rem!important;
          line-height:1.2!important;
          text-align:left!important;
          white-space:nowrap!important;
          overflow:hidden!important;
          text-overflow:ellipsis!important;
        }
        .sales-summary-live-page .export-actions{
          display:contents!important;
          width:auto!important;
          min-width:0!important;
        }
        .sales-summary-live-page .export-actions>.export-select,
        .sales-summary-live-page .export-actions>.system-export-wrapper{
          grid-area:export!important;
          justify-self:end!important;
          width:92px!important;
          min-width:92px!important;
          max-width:92px!important;
        }
        .sales-summary-live-page .export-actions>.export-select,
        .sales-summary-live-page .system-export-wrapper .system-select-button{
          width:92px!important;
          min-width:92px!important;
          max-width:92px!important;
          height:34px!important;
          min-height:34px!important;
          padding-left:10px!important;
          padding-right:28px!important;
          font-size:.78rem!important;
        }
        .sales-summary-live-page .fields-wrapper{
          grid-area:fields!important;
          justify-self:end!important;
          width:auto!important;
          max-width:100%!important;
          position:relative!important;
        }
        .sales-summary-live-page .fields-button{
          width:auto!important;
          min-width:132px!important;
          max-width:min(170px,calc(100vw - 28px))!important;
          height:34px!important;
          min-height:34px!important;
          padding:0 11px!important;
          justify-content:center!important;
          font-size:.78rem!important;
          white-space:nowrap!important;
        }
        .sales-summary-live-page .fields-panel{
          left:auto!important;
          right:0!important;
          width:min(280px,calc(100vw - 28px))!important;
          max-width:min(280px,calc(100vw - 28px))!important;
        }
      }
      @media(min-width:360px) and (max-width:760px){
        .sales-summary-live-page .export-header{
          grid-template-areas:"title export fields"!important;
        }
      }
      @media(min-width:360px) and (max-width:429px){
        .sales-summary-live-page .export-header{
          gap:6px!important;
          padding-left:12px!important;
          padding-right:12px!important;
        }
        .sales-summary-live-page .export-header h2{
          font-size:.78rem!important;
        }
        .sales-summary-live-page .export-actions>.export-select,
        .sales-summary-live-page .export-actions>.system-export-wrapper,
        .sales-summary-live-page .system-export-wrapper .system-select-button{
          width:78px!important;
          min-width:78px!important;
          max-width:78px!important;
        }
        .sales-summary-live-page .fields-button{
          min-width:98px!important;
          max-width:98px!important;
          padding-left:7px!important;
          padding-right:7px!important;
          font-size:.64rem!important;
        }
      }
      @media(max-width:300px){
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])){
          grid-template-columns:minmax(112px,1fr) minmax(118px,1.05fr)!important;
          gap:4px!important;
        }
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control{
          padding-left:6px!important;
          padding-right:6px!important;
          gap:4px!important;
        }
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control svg{
          display:none!important;
        }
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .system-select-button{
          padding-right:16px!important;
          font-size:.74rem!important;
        }
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]){
          gap:4px!important;
        }
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) span{
          font-size:.68rem!important;
        }
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select{
          min-width:48px!important;
          padding-left:6px!important;
          padding-right:16px!important;
          font-size:.72rem!important;
        }
      }
      @media(max-width:340px){
        .sales-summary-live-page .chart-header{
          gap:8px!important;
          padding-left:12px!important;
          padding-right:12px!important;
        }
        .sales-summary-live-page .chart-header h2,
        .sales-summary-live-page .chart-title{
          font-size:.9rem!important;
        }
        .sales-summary-live-page .chart-options{
          max-width:96px!important;
        }
        .sales-summary-live-page .chart-options select,
        .sales-summary-live-page [data-chart-type]{
          min-width:78px!important;
          max-width:96px!important;
          padding-left:9px!important;
          padding-right:24px!important;
          font-size:.74rem!important;
        }
      }
      @media(max-width:340px){
        .sales-summary-live-page .export-header{
          gap:7px 8px!important;
          padding-left:12px!important;
          padding-right:12px!important;
        }
        .sales-summary-live-page .export-header h2{
          font-size:.84rem!important;
        }
        .sales-summary-live-page .export-actions>.export-select,
        .sales-summary-live-page .export-actions>.system-export-wrapper,
        .sales-summary-live-page .system-export-wrapper .system-select-button{
          width:84px!important;
          min-width:84px!important;
          max-width:84px!important;
        }
        .sales-summary-live-page .fields-button{
          min-width:104px!important;
          max-width:104px!important;
          height:32px!important;
          min-height:32px!important;
          padding-left:7px!important;
          padding-right:7px!important;
          font-size:.68rem!important;
        }
      }
      @media(max-width:768px){
        .owner-page .sales-summary-live-page .export-header{
          display:grid!important;
          grid-template-columns:minmax(74px,1fr) 78px 112px!important;
          grid-template-areas:"title export fields"!important;
          align-items:center!important;
          gap:10px!important;
          min-height:50px!important;
          padding:10px 12px!important;
        }
        .owner-page .sales-summary-live-page .export-header h2{
          grid-area:title!important;
          min-width:0!important;
          margin:0!important;
          font-size:.86rem!important;
          line-height:1.2!important;
          white-space:nowrap!important;
          overflow:hidden!important;
          text-overflow:ellipsis!important;
        }
        .owner-page .sales-summary-live-page .export-actions{
          display:contents!important;
          width:auto!important;
          min-width:0!important;
          margin:0!important;
        }
        .owner-page .sales-summary-live-page .export-actions>.export-select,
        .owner-page .sales-summary-live-page .export-actions>.system-export-wrapper{
          grid-area:export!important;
          justify-self:end!important;
          width:78px!important;
          min-width:78px!important;
          max-width:78px!important;
        }
        .owner-page .sales-summary-live-page .export-select,
        .owner-page .sales-summary-live-page .system-export-wrapper .system-select-button{
          width:78px!important;
          min-width:78px!important;
          max-width:78px!important;
          height:34px!important;
          min-height:34px!important;
          padding-left:10px!important;
          padding-right:22px!important;
          font-size:.74rem!important;
        }
        .owner-page .sales-summary-live-page .system-export-wrapper .system-select-button::after{
          right:10px!important;
          width:5px!important;
          height:5px!important;
          border-right:1.5px solid #20242a!important;
          border-bottom:1.5px solid #20242a!important;
        }
        .owner-page .sales-summary-live-page .fields-wrapper{
          grid-area:fields!important;
          justify-self:end!important;
          width:112px!important;
          min-width:112px!important;
          max-width:112px!important;
        }
        .owner-page .sales-summary-live-page .fields-button{
          position:relative!important;
          width:112px!important;
          min-width:112px!important;
          max-width:112px!important;
          height:34px!important;
          min-height:34px!important;
          justify-content:center!important;
          padding-left:6px!important;
          padding-right:18px!important;
          font-size:.66rem!important;
          letter-spacing:0!important;
          white-space:nowrap!important;
        }
        .owner-page .sales-summary-live-page .fields-chevron{
          position:absolute!important;
          right:9px!important;
          top:50%!important;
          width:5px!important;
          height:5px!important;
          border-right:1.5px solid currentColor!important;
          border-bottom:1.5px solid currentColor!important;
          transform:translateY(-65%) rotate(45deg)!important;
        }
        .owner-page .sales-summary-live-page .fields-wrapper.open .fields-chevron{
          transform:translateY(-35%) rotate(225deg)!important;
        }
      }
      @media(max-width:340px){
        .owner-page .sales-summary-live-page .export-header{
          grid-template-columns:minmax(64px,1fr) 70px 100px!important;
          gap:5px!important;
          padding-left:10px!important;
          padding-right:10px!important;
        }
        .owner-page .sales-summary-live-page .export-header h2{font-size:.74rem!important;}
        .owner-page .sales-summary-live-page .export-actions>.export-select,
        .owner-page .sales-summary-live-page .export-actions>.system-export-wrapper,
        .owner-page .sales-summary-live-page .export-select,
        .owner-page .sales-summary-live-page .system-export-wrapper .system-select-button{
          width:70px!important;
          min-width:70px!important;
          max-width:70px!important;
        }
        .owner-page .sales-summary-live-page .fields-wrapper,
        .owner-page .sales-summary-live-page .fields-button{
          width:100px!important;
          min-width:100px!important;
          max-width:100px!important;
        }
        .owner-page .sales-summary-live-page .fields-button{
          padding-left:5px!important;
          padding-right:16px!important;
          font-size:.58rem!important;
        }
      }
      @media(max-width:440px){
        .sales-summary-live-page .date-popover{left:50%!important;transform:translateX(-50%)!important;width:calc(100vw - 20px)!important}
        .sales-summary-live-page .quick-ranges{grid-template-columns:repeat(2,minmax(0,1fr))!important;padding:10px!important}
        .sales-summary-live-page .manual-range{padding:11px!important}
        .sales-summary-live-page .manual-grid{grid-template-columns:1fr!important}
        .sales-summary-live-page .date-actions{justify-content:stretch!important}
        .sales-summary-live-page .date-actions button{flex:1 1 0!important;min-width:0!important}
      }
      @media(max-width:760px){
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter:has(.custom-time-controls:not([hidden])),
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter:has(.custom-time-controls:not([hidden])),
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])){
          display:grid!important;
          grid-template-columns:minmax(136px,1fr) minmax(142px,1.08fr)!important;
          gap:6px!important;
          width:100%!important;
          max-width:100%!important;
          align-items:center!important;
          position:relative!important;
          overflow:visible!important;
          z-index:14000!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter:has(.custom-time-controls:not([hidden])) .filter-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter:has(.custom-time-controls:not([hidden])) .filter-control,
        .sales-summary-live-page .time-filter:has(.custom-time-controls:not([hidden])) .filter-control,
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter.custom-selected .filter-control,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter.custom-selected .filter-control,
        .sales-summary-live-page .time-filter.custom-selected .filter-control{
          width:100%!important;
          min-width:0!important;
          max-width:none!important;
          justify-content:space-between!important;
          padding-left:8px!important;
          padding-right:8px!important;
          gap:6px!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter.custom-selected,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter.custom-selected,
        .sales-summary-live-page .time-filter.custom-selected{
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
          position:relative!important;
          z-index:14000!important;
          margin-bottom:0!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]),
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]),
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]){
          position:static!important;
          left:auto!important;
          top:auto!important;
          display:flex!important;
          grid-template-columns:none!important;
          gap:5px!important;
          width:auto!important;
          min-width:0!important;
          max-width:none!important;
          align-items:center!important;
          justify-self:auto!important;
          padding:0!important;
          border:0!important;
          border-radius:0!important;
          background:transparent!important;
          box-shadow:none!important;
          z-index:auto!important;
          box-sizing:border-box!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden])::before,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden])::before,
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden])::before{
          content:none!important;
          display:none!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .time-select,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .time-select,
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .time-select{
          flex:1 1 0!important;
          width:auto!important;
          min-width:58px!important;
          max-width:none!important;
          height:38px!important;
          min-height:38px!important;
          font-size:.78rem!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper,
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper{
          display:inline-flex!important;
          flex:1 1 0!important;
          width:auto!important;
          min-width:58px!important;
          max-width:none!important;
          height:38px!important;
          min-height:38px!important;
          position:relative!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper>.system-select-button,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper>.system-select-button,
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper>.system-select-button{
          display:inline-flex!important;
          width:100%!important;
          min-width:58px!important;
          max-width:none!important;
          height:38px!important;
          min-height:38px!important;
          padding-left:10px!important;
          padding-right:24px!important;
          border:1px solid #d8dde3!important;
          border-radius:6px!important;
          background:#fff!important;
          font-size:.78rem!important;
          box-sizing:border-box!important;
          overflow:hidden!important;
        }
        .owner-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper>.system-select-menu,
        .manager-page .sales-summary-live-page .sales-summary-toolbar .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper>.system-select-menu,
        .sales-summary-live-page .time-filter .custom-time-controls:not([hidden]) .system-select-wrapper>.system-select-menu{
          z-index:14020!important;
        }
      }
      @media print{
        .owner-sidebar,.manager-sidebar,.owner-header,.manager-header,.sales-summary-live-page .report-toolbar,.sales-summary-live-page .summary-panel,.sales-summary-live-page .export-actions,.sales-summary-live-page .table-footer{display:none!important}
        .sales-summary-live-page .export-panel{box-shadow:none!important;border:0!important}
      }`;
    style.textContent += `
      .sales-summary-live-page .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .sales-summary-live-page .export-header h2 { color: #171717 !important; }
      .sales-summary-live-page .sales-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
      .sales-summary-live-page .chart-options select.summary-chart-type-select{
        box-sizing:border-box!important;
        flex:0 0 76px!important;
        width:76px!important;
        min-width:76px!important;
        max-width:76px!important;
        height:40px!important;
        min-height:40px!important;
        padding:0 28px 0 10px!important;
        border:1px solid #d8dde3!important;
        border-radius:6px!important;
        box-shadow:none!important;
        color:#20242a!important;
        font-size:.88rem!important;
        font-weight:700!important;
        line-height:1.2!important;
        -webkit-appearance:none!important;
        appearance:none!important;
        background-color:#fff!important;
        background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")!important;
        background-repeat:no-repeat!important;
        background-position:right 18px center!important;
        background-size:10px 6px!important;
      }
      .sales-summary-mobile-chart-trigger[hidden],
      .sales-summary-mobile-chart-menu[hidden]{display:none!important}
      .sales-summary-mobile-chart-native{
        position:absolute!important;
        width:1px!important;
        height:1px!important;
        padding:0!important;
        overflow:hidden!important;
        clip:rect(0,0,0,0)!important;
        white-space:nowrap!important;
        clip-path:inset(50%)!important;
        pointer-events:none!important;
      }
      .sales-summary-live-page .chart-options>.sales-summary-mobile-chart-trigger{
        position:relative!important;
        display:inline-flex!important;
        flex:0 0 76px!important;
        align-items:center!important;
        justify-content:flex-start!important;
        box-sizing:border-box!important;
        width:76px!important;
        min-width:76px!important;
        max-width:76px!important;
        height:40px!important;
        min-height:40px!important;
        padding:0 28px 0 10px!important;
        border:1px solid #d8dde3!important;
        border-radius:6px!important;
        box-shadow:none!important;
        color:#20242a!important;
        background-color:#fff!important;
        background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")!important;
        background-repeat:no-repeat!important;
        background-position:right 18px center!important;
        background-size:10px 6px!important;
        font:inherit!important;
        font-size:.78rem!important;
        font-weight:700!important;
        line-height:1.2!important;
        text-align:left!important;
        white-space:nowrap!important;
        cursor:pointer!important;
      }
      .sales-summary-mobile-chart-menu{
        position:fixed!important;
        z-index:30000!important;
        display:grid!important;
        box-sizing:border-box!important;
        overflow-x:hidden!important;
        overflow-y:auto!important;
        border:1px solid #d8dde3!important;
        border-radius:6px!important;
        background:#fff!important;
        box-shadow:0 4px 12px rgba(17,24,39,.14)!important;
        color:#20242a!important;
        font:inherit!important;
      }
      .sales-summary-mobile-chart-option{
        display:flex!important;
        align-items:center!important;
        box-sizing:border-box!important;
        min-width:0!important;
        min-height:38px!important;
        padding:0 10px!important;
        overflow:hidden!important;
        border:0!important;
        color:#20242a!important;
        background:#fff!important;
        font-size:.78rem!important;
        font-weight:700!important;
        line-height:1.2!important;
        text-align:left!important;
        text-overflow:ellipsis!important;
        white-space:nowrap!important;
        cursor:pointer!important;
      }
      .sales-summary-mobile-chart-option[aria-selected=\"true\"],
      .sales-summary-mobile-chart-option:focus{
        outline:none!important;
        background:#f3f4f6!important;
      }
      @media(max-width:480px){
        .sales-summary-live-page .chart-options select.summary-chart-type-select,
        .sales-summary-live-page .chart-options>.sales-summary-mobile-chart-trigger{
          flex:0 0 68px!important;
          width:68px!important;
          min-width:68px!important;
          max-width:68px!important;
          height:34px!important;
          min-height:34px!important;
          padding-left:8px!important;
          padding-right:22px!important;
          background-position:right 8px center!important;
        }
      }
      @media(max-width:720px){
        .sales-summary-live-page .chart-options select.summary-chart-type-select{font-size:.78rem!important}
      }
      @media(max-width:340px){
        .sales-summary-live-page .chart-options select.summary-chart-type-select,
        .sales-summary-live-page .chart-options>.sales-summary-mobile-chart-trigger,
        .sales-summary-mobile-chart-option{font-size:.74rem!important}
      }
      @media(min-width:320px) and (max-width:480px){
        .owner-page.owner-page .report-page.sales-summary-live-page .export-header h2,
        .manager-page.manager-page .report-page.sales-summary-live-page .export-header h2,
        .owner-page.owner-page.owner-page .report-page.sales-summary-live-page .export-panel .export-header h2,
        .owner-page.owner-page .report-page.sales-summary-live-page .chart-title,
        .manager-page.manager-page .report-page.sales-summary-live-page .chart-title{
          color:#171717!important;
          font-family:Arial,Helvetica,sans-serif!important;
          font-size:.72rem!important;
          font-weight:700!important;
          letter-spacing:normal!important;
          line-height:1.2!important;
          margin:0!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions){
          grid-template-columns:minmax(0,1fr) 62px 116px!important;
          column-gap:12px!important;
        }
        @media(max-width:340px){
          .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions){
            grid-template-areas:"title title title" ". export fields" "search search search"!important;
          }
        }
        .owner-page.owner-page .report-page.sales-summary-live-page .chart-options>.sales-summary-mobile-chart-trigger,
        .manager-page.manager-page .report-page.sales-summary-live-page .chart-options>.sales-summary-mobile-chart-trigger{
          box-sizing:border-box!important;
          flex:0 0 56px!important;
          width:56px!important;
          min-width:56px!important;
          max-width:56px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 14px 0 5px!important;
          background-position:right 10px center!important;
          background-size:8px 5px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .sales-summary-mobile-chart-menu.sales-summary-mobile-chart-menu{
          box-sizing:border-box!important;
          width:56px!important;
          max-width:calc(100vw - 16px)!important;
          max-height:calc(100vh - 16px)!important;
          overflow-x:hidden!important;
          overflow-y:auto!important;
        }
        .sales-summary-mobile-chart-menu .sales-summary-mobile-chart-option{
          box-sizing:border-box!important;
          width:100%!important;
          min-height:26px!important;
          height:26px!important;
          max-height:26px!important;
          padding:0 5px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper{
          box-sizing:border-box!important;
          flex:0 0 62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper>.system-select-button{
          box-sizing:border-box!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 17px 0 7px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper>.system-select-button::after{
          right:9px!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper{
          box-sizing:border-box!important;
          width:116px!important;
          min-width:116px!important;
          max-width:116px!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button{
          box-sizing:border-box!important;
          display:inline-flex!important;
          justify-content:flex-start!important;
          width:116px!important;
          min-width:116px!important;
          max-width:116px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 18px 0 7px!important;
          border:1px solid #d8dde3!important;
          border-radius:6px!important;
          border-color:#d8dde3!important;
          font-size:.64rem!important;
          line-height:1!important;
          white-space:nowrap!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-chevron{
          right:9px!important;
          width:5px!important;
          height:5px!important;
          border-right:1px solid #20242a!important;
          border-bottom:1px solid #20242a!important;
          transform:translateY(-78%) rotate(45deg)!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-panel{
          box-sizing:border-box!important;
          right:0!important;
          left:auto!important;
          top:calc(100% + 8px)!important;
          width:min(190px,calc(100vw - 24px))!important;
          max-width:min(190px,calc(100vw - 24px))!important;
          max-height:var(--fields-mobile-menu-max-height,min(220px,calc(100vh - 24px)))!important;
          padding:10px!important;
          gap:6px!important;
          overflow-x:hidden!important;
          overflow-y:auto!important;
          border-radius:6px!important;
        }
        .sales-summary-live-page.sales-summary-live-page .export-actions>.system-export-wrapper>.system-select-menu{
          box-sizing:border-box!important;
          top:32px!important;
          left:-1px!important;
          width:56px!important;
          min-width:56px!important;
          max-width:calc(100vw - 16px)!important;
          max-height:calc(100vh - 16px)!important;
          overflow-x:hidden!important;
          overflow-y:auto!important;
        }
        .sales-summary-live-page.sales-summary-live-page .export-actions>.system-export-wrapper>.system-select-menu>.system-select-option{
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
      .sales-summary-live-page .export-actions>.system-export-wrapper>.system-select-button::after{
        width:10px!important;
        height:6px!important;
        border:0!important;
        background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
        background-repeat:no-repeat!important;
        background-position:center!important;
        background-size:10px 6px!important;
        right:10px!important;
        transform:none!important;
      }
      @media(max-width:480px){
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper>.system-select-button{
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;
          background-position:right 10px calc(50% - 1px)!important;
          background-size:8px 5px!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper>.system-select-button::after{
          content:none!important;
          display:none!important;
        }
      }
      @media(min-width:481px) and (max-width:768px){
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper>.system-select-button::after{
          top:calc(50% - 3px)!important;
        }
      }
      @media(max-width:768px){
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button{
          border-radius:6px!important;
          font-size:.74rem!important;
          line-height:1!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child{
          font-size:.74rem!important;
          line-height:1!important;
        }
      }
      @media(min-width:320px) and (max-width:480px){
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button,
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child{
          font-size:.64rem!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper,
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button{
          width:116px!important;
          min-width:116px!important;
          max-width:116px!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child{
          flex:0 0 auto!important;
          width:auto!important;
          max-width:none!important;
          overflow:visible!important;
          text-overflow:clip!important;
        }
      }
      @media(max-width:319px){
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper,
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button{
          width:122px!important;
          min-width:122px!important;
          max-width:122px!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child{
          flex:0 0 auto!important;
          width:auto!important;
          max-width:none!important;
          overflow:visible!important;
          text-overflow:clip!important;
        }
      }
      @media(min-width:320px) and (max-width:480px){
        .owner-page.owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper,
        .manager-page.manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper{
          box-sizing:border-box!important;
          flex:0 0 62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          margin:0!important;
          padding:0!important;
          position:relative!important;
          transform:none!important;
        }
        .owner-page.owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .system-export-wrapper>.system-select-button,
        .manager-page.manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .system-export-wrapper>.system-select-button,
        .owner-page.owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.export-select,
        .manager-page.manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.export-select{
          box-sizing:border-box!important;
          flex:0 0 62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 17px 0 7px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .owner-page.owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .system-export-wrapper>.system-select-button,
        .manager-page.manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .system-export-wrapper>.system-select-button{
          background-image:none!important;
        }
        .owner-page.owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .system-export-wrapper>.system-select-button::after,
        .manager-page.manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .system-export-wrapper>.system-select-button::after{
          content:""!important;
          display:block!important;
          position:absolute!important;
          top:50%!important;
          right:9px!important;
          box-sizing:border-box!important;
          width:5px!important;
          height:5px!important;
          border-right:1px solid #20242a!important;
          border-bottom:1px solid #20242a!important;
          background:none!important;
          transform:translateY(-78%) rotate(45deg)!important;
        }
      }
      @media(min-width:481px) and (max-width:768px){
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper,
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button{
          width:132px!important;
          min-width:132px!important;
          max-width:132px!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions) .fields-button>span:first-child{
          flex:0 0 auto!important;
          width:auto!important;
          max-width:none!important;
          overflow:visible!important;
          text-overflow:clip!important;
        }
      }
      @media(max-width:768px){
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions),
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions){
          box-sizing:border-box!important;
          grid-template-columns:minmax(0,1fr) auto!important;
          grid-template-areas:"title controls"!important;
          align-items:center!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>h2,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>h2{
          grid-area:title!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions{
          display:flex!important;
          flex-direction:row!important;
          grid-area:controls!important;
          justify-self:end!important;
          align-items:center!important;
          flex-wrap:nowrap!important;
          gap:10px!important;
          width:max-content!important;
          min-width:0!important;
          margin:0!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.system-export-wrapper,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.system-export-wrapper,
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.export-select,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.export-select{
          grid-area:auto!important;
          flex:0 0 78px!important;
          width:78px!important;
          min-width:78px!important;
          max-width:78px!important;
          justify-self:auto!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.system-export-wrapper,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.system-export-wrapper{
          transform:translateX(3px)!important;
        }
      }
      @media(max-width:359px){
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions),
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions){
          grid-template-columns:minmax(0,1fr) auto!important;
          grid-template-areas:"title title" ". controls"!important;
        }
      }
      @media(max-width:319px){
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions),
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions){
          gap:7px 4px!important;
          padding-left:6px!important;
          padding-right:6px!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions{
          gap:8px!important;
        }
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.system-export-wrapper,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.system-export-wrapper,
        .owner-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.export-select,
        .manager-page .report-page.sales-summary-live-page .export-header:has(.export-actions)>.export-actions>.export-select{
          flex-basis:66px!important;
          width:66px!important;
          min-width:66px!important;
          max-width:66px!important;
        }
      }
      @media(min-width:769px) and (max-width:1024px){
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper>.system-select-button{
          display:inline-flex!important;
          align-items:center!important;
          justify-content:flex-start!important;
          background-image:none!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper>.system-select-button::after{
          content:""!important;
          display:block!important;
          position:static!important;
          flex:0 0 10px!important;
          width:10px!important;
          height:6px!important;
          margin-left:9px!important;
          border:0!important;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;
          background-position:center!important;
          background-size:10px 6px!important;
          transform:none!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper>.fields-button{
          box-sizing:border-box!important;
          display:inline-flex!important;
          align-items:center!important;
          justify-content:flex-start!important;
          gap:9px!important;
          height:38px!important;
          min-height:38px!important;
          padding:0 34px 0 14px!important;
          border:1px solid #d8dde3!important;
          border-radius:6px!important;
          background:#fff!important;
          color:#20242a!important;
          font-size:.88rem!important;
          font-weight:700!important;
          line-height:1!important;
          white-space:nowrap!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper>.fields-button>span:first-child{
          font-size:.88rem!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper>.fields-button>.fields-chevron{
          position:static!important;
          flex:0 0 10px!important;
          width:10px!important;
          height:6px!important;
          margin:0!important;
          border:0!important;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;
          background-position:center!important;
          background-size:10px 6px!important;
          transform:none!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper.open>.fields-panel{
          box-sizing:border-box!important;
          top:calc(100% + 8px)!important;
          right:0!important;
          bottom:auto!important;
          left:auto!important;
          width:260px!important;
          min-width:0!important;
          max-width:calc(100vw - 32px)!important;
          max-height:min(480px,calc(100vh - 32px))!important;
          padding:12px!important;
          gap:8px!important;
          overflow-x:hidden!important;
          overflow-y:auto!important;
          border:1px solid #d8dde3!important;
          border-radius:8px!important;
          background:#fff!important;
          box-shadow:0 8px 24px rgba(17,24,39,.16)!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper.open>.fields-panel>.fields-panel-title{
          min-width:0!important;
          margin:0 0 2px!important;
          color:#20242a!important;
          font-size:.84rem!important;
          line-height:1.25!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper.open>.fields-panel>.field-option{
          box-sizing:border-box!important;
          display:flex!important;
          align-items:center!important;
          gap:10px!important;
          width:100%!important;
          min-width:0!important;
          min-height:32px!important;
          margin:0!important;
          padding:5px 8px!important;
          border-radius:4px!important;
          background:#fff!important;
          font-size:.86rem!important;
          line-height:1.25!important;
          white-space:normal!important;
        }
        .report-page.sales-summary-live-page.sales-summary-live-page .export-header:has(.export-actions) .fields-wrapper.open>.fields-panel>.field-option>input{
          flex:0 0 16px!important;
          margin:0!important;
        }
      }
    `;
    document.head.appendChild(style);
  }
})();
