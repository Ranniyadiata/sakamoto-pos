(function () {
  const ownerDiagnostics = /\/views\/owner\/reports\/sales-by-item\.html$/i.test(window.location.pathname);
  if (ownerDiagnostics) console.log("[OWNER REPORT] page script started");

  const columns = [
    ["item", "Item"],
    ["type", "Type"],
    ["sellingPrice", "Selling Price"],
    ["barcode", "Barcode"],
    ["category", "Category"],
    ["itemsSold", "Items Sold"],
    ["grossSales", "Gross Sales"],
    ["itemsRefunded", "Items Refunded"],
    ["refunds", "Refunds"],
    ["discounts", "Discounts"],
    ["netSales", "Net Sales"],
    ["costOfGoods", "Cost of Goods"],
    ["grossProfit", "Gross Profit"],
    ["margin", "Margin"],
    ["taxes", "Taxes"]
  ];
  const moneyColumns = new Set(["grossSales", "refunds", "discounts", "netSales", "costOfGoods", "grossProfit", "taxes"]);

  document.addEventListener("DOMContentLoaded", function () {
    if (ownerDiagnostics) console.log("[OWNER REPORT] DOM ready");
    if (!/sales?-by-item/i.test(window.location.pathname)) return;
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi || !window.SakamotoApi.getSalesByItemReport) {
      if (ownerDiagnostics) console.error("[OWNER REPORT] initialization prerequisites missing", {
        pageFound: Boolean(page),
        apiFound: Boolean(window.SakamotoApi && window.SakamotoApi.getSalesByItemReport)
      });
      return;
    }
    render(page);
  });

  function render(page) {
    if (ownerDiagnostics) console.log("[OWNER REPORT] live report initialization started");
    page.innerHTML = `
      <section class="report-page item-sales-live-page" aria-label="Sales by Item report">
        <div class="report-toolbar item-sales-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("item-sales")}
          <div class="filter-row item-sales-filter-bar" aria-label="Report filters">
            <div class="time-filter item-sales-time-group">
              <label class="filter-control item-sales-filter-pill" for="item-sales-time-filter">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"></path><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"></path></svg>
                <select class="filter-select" id="item-sales-time-filter" data-time-filter aria-label="Time filter" data-menu-skip-selected="true">
                  <option value="allDay">All Day</option><option value="custom">Custom Period</option>
                </select>
              </label>
              <div class="custom-time-controls" data-time-controls hidden aria-label="Custom time range">
                <select class="time-select item-sales-time-select" data-start-hour aria-label="Start time"></select>
                <span>to</span>
                <select class="time-select item-sales-time-select" data-end-hour aria-label="End time"></select>
              </div>
            </div>
            <label class="filter-control item-sales-filter-pill" for="store-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
              <select class="filter-select" id="store-filter" data-store-filter data-page-managed-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true"><option value="">All Branches</option></select>
            </label>
            <label class="filter-control item-sales-filter-pill" for="item-sales-employee-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
              <select class="filter-select" id="item-sales-employee-filter" data-employee-filter aria-label="Cashier filter" data-menu-skip-selected="true"><option value="">All Cashiers</option></select>
            </label>
          </div>
        </div>

        <section class="item-sales-chart-panel" aria-label="Sales by item chart">
          <div class="chart-area-card">
            <div class="chart-head">
              <div class="export-header"><h2 class="report-main-heading">Sales by Item Chart</h2></div>
              <div class="chart-controls">
                <select data-chart-type aria-label="Chart type"><option value="line">Line</option><option value="bar">Bar</option></select>
              </div>
            </div>
            <div class="item-chart-wrap" data-chart></div>
          </div>
        </section>

        <section class="item-performance" aria-label="Item Performance">
          <header class="item-performance-header">
            <div id="item-performance-title-context" class="item-performance-title-context">
              <div class="export-header"><h2 class="report-main-heading">Item Performance</h2></div>
              <label class="item-performance-limit" for="item-sales-top-count">
                <span>Show:</span>
                <select id="item-sales-top-count" data-item-performance-limit aria-label="Maximum results in Item Performance">
                  <option value="5" selected>Top 5</option>
                  <option value="10">Top 10</option>
                </select>
              </label>
            </div>
          </header>
          <div class="item-performance-grid">
            <section class="item-ranking-card item-ranking-best" aria-labelledby="item-top-title">
              <h3 id="item-top-title">Top 5 Items</h3>
              <div class="item-ranking-table-wrap">
                <table class="item-ranking-table keep-table">
                  <thead>
                    <tr><th scope="col">Rank</th><th scope="col">Item</th><th scope="col">Category</th><th scope="col">Net Sales</th><th scope="col">Share of Total</th></tr>
                  </thead>
                  <tbody data-top-items-body>
                    <tr><td colspan="5">Loading item performance...</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
            <section class="item-ranking-card item-ranking-attention" aria-labelledby="item-attention-title">
              <h3 id="item-attention-title">Needs Attention</h3>
              <div class="item-ranking-table-wrap">
                <table class="item-ranking-table keep-table">
                  <thead>
                    <tr><th scope="col">Rank</th><th scope="col">Item</th><th scope="col">Category</th><th scope="col">Net Sales</th><th scope="col">Share of Total</th></tr>
                  </thead>
                  <tbody data-needs-attention-body>
                    <tr><td colspan="5">Loading item performance...</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </section>

        <section class="export-panel" aria-label="Sales by item table">
          <div class="export-header">
            <h2 class="report-table-heading report-main-heading">Item Sales Details</h2>
            <div class="export-actions">
              <select class="export-select" data-export aria-label="Export report"><option value="">Export</option><option value="excel">Excel</option><option value="pdf">PDF</option></select>
              <div class="fields-wrapper">
                <button id="item-sales-fields-button" class="fields-button" type="button" aria-expanded="false" data-fields-button><span>Displayed Fields</span><span class="fields-chevron" aria-hidden="true"></span></button>
                <div class="fields-panel" aria-label="Displayed fields">
                  <div class="fields-panel-title">Displayed fields</div>
                  ${columns.map(function (column, index) {
                    const isRequired = index === 0 || column[0] === "type";
                    return '<label class="field-option' + (isRequired ? " disabled" : "") + '"><input type="checkbox" data-column-toggle="' + column[0] + '" checked' + (isRequired ? " disabled" : "") + '> ' + column[1] + "</label>";
                  }).join("")}
                </div>
              </div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="report-table item-sales-table">
              <thead><tr>${columns.map(column => "<th>" + column[1] + "</th>").join("")}</tr></thead>
              <tbody data-report-body><tr class="empty-row"><td colspan="13">Loading item sales...</td></tr></tbody>
            </table>
          </div>
          <div class="table-footer">
            <div class="pager">
              <button type="button" data-previous>Previous</button>
              <button type="button" data-next>Next</button>
              <span>Page:</span><input class="small-input" type="number" min="1" value="1" data-page aria-label="Current page"><span data-page-total>of 1</span>
            </div>
            <label class="table-settings">Rows per page: <select class="rows-select" data-page-size aria-label="Rows per page"><option>10</option><option>25</option><option>50</option><option>100</option></select></label>
          </div>
        </section>
      </section>`;
    injectStyles();
    const ranges = window.SakamotoReportDateRangePicker.getDateRanges();
    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: ranges.last7[0],
      endDate: ranges.last7[1],
      activePreset: "",
      onApply: function () {
        page._itemSalesPage = 1;
        load(page);
      }
    });
    populateHours(page);
    bind(page);
    bindChartDropdowns(page);
    if (ownerDiagnostics) console.log("[OWNER REPORT] filters initialized");
    repairFilterVisibility(page);
    refreshSharedSelects(page);
    [50, 250, 750].forEach(function (delay) {
      window.setTimeout(function () {
        repairFilterVisibility(page);
        refreshSharedSelects(page);
        applyBranchAccessVisibility(page, page._itemSalesStores);
      }, delay);
    });
    load(page);
    if (ownerDiagnostics) console.log("[OWNER REPORT] page initialization complete");
  }

  function bind(page) {
    ["[data-store-filter]", "[data-employee-filter]", "[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      page.querySelector(selector).addEventListener("change", function () {
        page._itemSalesPage = 1;
        load(page);
      });
    });
    page.querySelector("[data-item-performance-limit]").addEventListener("change", function () {
      loadItemPerformance(page, page._itemSalesQuery, selectedItemPerformanceLimit(page));
    });
    page.querySelector("[data-time-filter]").addEventListener("change", function (event) {
      syncTimeFilterState(page, { resetAllDayRange: true });
      page._itemSalesPage = 1;
      load(page);
    });
    page.querySelector("[data-chart-type]").addEventListener("change", function () { renderChart(page); });
    page.querySelector("[data-page-size]").addEventListener("change", function () {
      page._itemSalesPage = 1;
      renderTable(page);
    });
    page.querySelector("[data-previous]").addEventListener("click", function () {
      page._itemSalesPage = Math.max(1, (page._itemSalesPage || 1) - 1);
      renderTable(page);
    });
    page.querySelector("[data-next]").addEventListener("click", function () {
      page._itemSalesPage = Math.min(page._itemSalesPages || 1, (page._itemSalesPage || 1) + 1);
      renderTable(page);
    });
    page.querySelector("[data-page]").addEventListener("change", function (event) {
      page._itemSalesPage = Math.min(page._itemSalesPages || 1, Math.max(1, Number(event.target.value || 1)));
      renderTable(page);
    });
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      if (event.target.value === "excel") exportExcel(page);
      if (event.target.value === "pdf") exportPdf(page);
      event.target.value = "";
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
          fieldsPanel.style.setProperty(
            "--fields-mobile-menu-max-height",
            Math.max(0, Math.min(desiredHeight, spaceBelow)) + "px"
          );
        } else {
          fieldsPanel.style.removeProperty("--fields-mobile-menu-max-height");
        }
      } else {
        fieldsPanel.style.removeProperty("--fields-mobile-menu-max-height");
      }
    });
    page.querySelectorAll("[data-column-toggle]").forEach(function (toggle) {
      toggle.addEventListener("change", function () { applyVisibleColumns(page); });
    });
    document.addEventListener("click", function (event) {
      if (fieldsWrapper.contains(event.target)) return;
      fieldsWrapper.classList.remove("open");
      fieldsButton.setAttribute("aria-expanded", "false");
    });
  }

  function bindChartDropdowns(page) {
    const entries = Array.from(page.querySelectorAll("[data-chart-type], [data-item-performance-limit]")).map(function (select, index) {
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "item-sales-mobile-select-trigger";
      trigger.id = "item-sales-mobile-select-" + index;
      trigger.setAttribute("role", "combobox");
      trigger.setAttribute("aria-haspopup", "listbox");
      trigger.setAttribute("aria-controls", trigger.id + "-menu");
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-label", select.getAttribute("aria-label") || "Choose an option");
      const value = document.createElement("span");
      value.className = "item-sales-mobile-select-value";
      trigger.appendChild(value);
      select.insertAdjacentElement("afterend", trigger);

      const menu = document.createElement("div");
      menu.className = "item-sales-mobile-select-menu";
      menu.classList.add(select.matches("[data-chart-type]")
        ? "item-sales-mobile-chart-type-menu"
        : "item-sales-mobile-performance-limit-menu");
      menu.id = trigger.id + "-menu";
      menu.setAttribute("role", "listbox");
      menu.setAttribute("aria-label", select.getAttribute("aria-label") || "Options");
      menu.hidden = true;
      document.body.appendChild(menu);

      const entry = { select: select, trigger: trigger, value: value, menu: menu, open: false };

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
          menuOption.className = "item-sales-mobile-select-option";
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
        if (!entry.open) return;
        entry.open = false;
        menu.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
        if (returnFocus) trigger.focus();
      }

      function open() {
        if (entry.open) return;
        entries.forEach(function (other) {
          if (other !== entry) other.close(false);
        });
        renderOptions();
        entry.open = true;
        menu.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
        placeMenu();
        const selected = Array.from(menu.children).find(function (option) {
          return option.dataset.value === select.value;
        });
        if (selected) selected.focus();
      }

      entry.close = close;
      trigger.addEventListener("click", function (event) {
        event.preventDefault();
        if (entry.open) close(false);
        else open();
      });
      trigger.addEventListener("keydown", function (event) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          open();
        } else if (event.key === "Escape") {
          close(false);
        }
      });
      select.addEventListener("change", sync);
      renderOptions();
      return entry;
    });

    function updateMode() {
      entries.forEach(function (entry) {
        entry.select.classList.add("item-sales-mobile-select-native");
        entry.select.setAttribute("aria-hidden", "true");
        entry.select.tabIndex = -1;
        entry.trigger.hidden = false;
      });
    }

    document.addEventListener("pointerdown", function (event) {
      entries.forEach(function (entry) {
        if (entry.open && !entry.menu.contains(event.target) && !entry.trigger.contains(event.target)) entry.close(false);
      });
    });
    window.addEventListener("resize", function () {
      entries.forEach(function (entry) {
        if (entry.open) entry.close(false);
      });
    });
    window.addEventListener("scroll", function () {
      entries.forEach(function (entry) {
        if (entry.open) entry.close(false);
      });
    }, true);
    updateMode();
  }

  function load(page) {
    const detailsRequestId = (page._itemSalesDetailsRequestId || 0) + 1;
    page._itemSalesDetailsRequestId = detailsRequestId;
    const body = page.querySelector("[data-report-body]");
    page._itemSalesRows = [];
    page._itemPerformanceRows = [];
    page._itemSalesSeries = [];
    body.innerHTML = '<tr class="empty-row"><td colspan="13">Loading item sales...</td></tr>';
    renderItemPerformance(page, "Loading item performance...");
    renderChart(page);
    syncTimeFilterState(page, { resetAllDayRange: false });
    const query = Object.assign(window.SakamotoReportFilters.fromPage(page), {
      includePerformance: false
    });
    page._itemSalesQuery = query;
    const performanceLimit = selectedItemPerformanceLimit(page);
    const performanceRequestId = (page._itemSalesPerformanceRequestId || 0) + 1;
    page._itemSalesPerformanceRequestId = performanceRequestId;
    page._itemSalesTopItems = [];
    page._itemSalesNeedsAttention = [];
    loadItemSalesDetails(page, query, detailsRequestId);
    loadItemPerformance(page, query, performanceLimit, performanceRequestId);
  }

  async function loadItemSalesDetails(page, query, requestId) {
    const body = page.querySelector("[data-report-body]");
    try {
      const result = await window.SakamotoApi.getSalesByItemReport(query);
      if (requestId !== page._itemSalesDetailsRequestId) return;
      if (!Array.isArray(result.rows)) {
        throw new Error("Item sales data is missing from the report response.");
      }
      const storeChanged = populateOptions(page.querySelector("[data-store-filter]"), result.filters && result.filters.stores, "All Branches");
      const employeeChanged = populateOptions(page.querySelector("[data-employee-filter]"), result.filters && result.filters.employees, "All Cashiers");
      if (storeChanged || employeeChanged) {
        load(page);
        return;
      }
      page._itemSalesRows = result.rows;
      page._itemPerformanceRows = buildPerformanceRowsFromSales(result.rows);
      page._itemSalesSeries = result.series || [];
      page._itemSalesStores = result.filters && result.filters.stores || [];
      repairFilterVisibility(page);
      refreshSharedSelects(page);
      applyBranchAccessVisibility(page, result.filters && result.filters.stores);
      renderItemPerformance(page);
      renderChart(page);
      renderTable(page);
    } catch (error) {
      if (requestId !== page._itemSalesDetailsRequestId) return;
      if (ownerDiagnostics) console.error("[OWNER REPORT] item sales details failed", error);
      page._itemSalesRows = [];
      page._itemPerformanceRows = [];
      page._itemSalesSeries = [];
      body.innerHTML = '<tr class="empty-row"><td colspan="13"><strong>Unable to load Item Sales Details</strong><span>' + escapeHtml(error.message || "Request failed.") + "</span></td></tr>";
      renderChart(page);
    }
  }

  async function loadItemPerformance(page, query, limit, requestId) {
    if (!query) return;
    const currentRequestId = requestId === undefined
      ? (page._itemSalesPerformanceRequestId || 0) + 1
      : requestId;
    page._itemSalesPerformanceRequestId = currentRequestId;
    renderItemPerformance(page, "Loading item performance...");
    try {
      if (!window.SakamotoApi.getSalesByItemPerformanceReport) {
        throw new Error("Item performance API is unavailable.");
      }
      const result = await window.SakamotoApi.getSalesByItemPerformanceReport(
        Object.assign({}, query, { includePerformance: true, limit: limit })
      );
      if (currentRequestId !== page._itemSalesPerformanceRequestId) return;
      if (!Array.isArray(result.topItems) || !Array.isArray(result.needsAttention)) {
        throw new Error("Item performance rankings are missing from the report response.");
      }
      const topItems = deduplicateItemPerformanceRows(result.topItems).slice(0, limit);
      const needsAttention = deduplicateItemPerformanceRows(result.needsAttention).slice(0, limit);
      validateItemPerformanceRows(topItems, limit, "Top Items", false);
      validateItemPerformanceRows(needsAttention, limit, "Needs Attention", true);
      page._itemSalesTopItems = topItems;
      page._itemSalesNeedsAttention = needsAttention;
      renderItemPerformance(page);
    } catch (error) {
      if (currentRequestId !== page._itemSalesPerformanceRequestId) return;
      if (ownerDiagnostics) console.error("[OWNER REPORT] item performance failed", error);
      page._itemSalesTopItems = [];
      page._itemSalesNeedsAttention = [];
      renderItemPerformance(page, "Unable to load item performance: " + (error.message || "Request failed."));
    }
  }

  function repairFilterVisibility(page) {
    const livePage = page.querySelector(".item-sales-live-page");
    const toolbar = page.querySelector(".item-sales-toolbar");
    const bar = page.querySelector(".item-sales-filter-bar");
    if (!livePage || !toolbar || !bar) return;
    if (bar.parentElement !== toolbar) toolbar.appendChild(bar);

    const compact = window.matchMedia && window.matchMedia("(max-width: 720px)").matches;
    if (!compact) {
      clearMobileFilterRepair(toolbar, bar);
      return;
    }

    toolbar.style.setProperty("display", "grid", "important");
    toolbar.style.setProperty("grid-template-columns", "1fr", "important");
    toolbar.style.setProperty("align-items", "stretch", "important");
    toolbar.style.setProperty("gap", "10px", "important");
    toolbar.style.setProperty("width", "100%", "important");
    toolbar.style.setProperty("overflow", "visible", "important");

    const datePicker = toolbar.querySelector(":scope > .report-date-range-picker");
    if (datePicker) {
      datePicker.hidden = false;
      datePicker.removeAttribute("aria-hidden");
      datePicker.style.setProperty("order", "1", "important");
      datePicker.style.setProperty("display", "block", "important");
      datePicker.style.setProperty("visibility", "visible", "important");
      datePicker.style.setProperty("opacity", "1", "important");
      datePicker.style.setProperty("width", "100%", "important");
    }

    bar.hidden = false;
    bar.removeAttribute("aria-hidden");
    bar.style.setProperty("order", "2", "important");
    bar.style.setProperty("display", compact ? "grid" : "flex", "important");
    bar.style.setProperty("visibility", "visible", "important");
    bar.style.setProperty("opacity", "1", "important");
    bar.style.setProperty("pointer-events", "auto", "important");
    bar.style.setProperty("width", "100%", "important");
    bar.style.setProperty("grid-template-columns", "1fr", "important");
    bar.style.setProperty("gap", "10px", "important");

    bar.querySelectorAll(".item-sales-time-group, .item-sales-filter-pill").forEach(function (control) {
      if (isSingleBranchHidden(control)) return;
      control.hidden = false;
      control.removeAttribute("aria-hidden");
      control.style.setProperty("display", "flex", "important");
      control.style.setProperty("visibility", "visible", "important");
      control.style.setProperty("opacity", "1", "important");
      control.style.setProperty("pointer-events", "auto", "important");
      control.style.setProperty("max-width", "100%", "important");
      control.style.setProperty("width", "100%", "important");
    });

    bar.querySelectorAll("select").forEach(function (select) {
      if (isSingleBranchHidden(select)) return;
      if (select.closest(".item-sales-filter-pill")) return;
      if (select.classList.contains("system-select-native")) return;
      select.hidden = false;
      select.removeAttribute("aria-hidden");
      select.style.setProperty("display", "block", "important");
      select.style.setProperty("position", "static", "important");
      select.style.setProperty("opacity", "1", "important");
      select.style.setProperty("visibility", "visible", "important");
      select.style.setProperty("pointer-events", "auto", "important");
    });
  }

  function refreshSharedSelects(page) {
    if (window.SakamotoResizeFilterSelects) {
      window.SakamotoResizeFilterSelects(page);
    }
  }

  function clearMobileFilterRepair(toolbar, bar) {
    const datePicker = toolbar.querySelector(":scope > .report-date-range-picker");
    clearInlineStyles(toolbar, ["display", "grid-template-columns", "align-items", "gap", "width", "overflow"]);
    if (datePicker) clearInlineStyles(datePicker, ["order", "display", "visibility", "opacity", "width"]);
    clearInlineStyles(bar, ["order", "display", "visibility", "opacity", "pointer-events", "width", "grid-template-columns", "gap"]);
    bar.querySelectorAll(".item-sales-time-group, .item-sales-filter-pill").forEach(function (control) {
      if (isSingleBranchHidden(control)) return;
      clearInlineStyles(control, ["display", "visibility", "opacity", "pointer-events", "max-width", "width"]);
    });
    bar.querySelectorAll("select").forEach(function (select) {
      if (isSingleBranchHidden(select)) return;
      if (select.closest(".item-sales-filter-pill")) return;
      clearInlineStyles(select, ["display", "position", "opacity", "visibility", "pointer-events", "width"]);
    });
  }

  function clearInlineStyles(element, properties) {
    properties.forEach(function (property) {
      element.style.removeProperty(property);
    });
  }

  function renderItemPerformance(page, errorMessage) {
    const rows = page._itemPerformanceRows || [];
    const topItems = page._itemSalesTopItems || [];
    const topCount = selectedItemPerformanceLimit(page);
    const needsAttention = page._itemSalesNeedsAttention || [];
    const topBody = page.querySelector("[data-top-items-body]");
    const attentionBody = page.querySelector("[data-needs-attention-body]");
    const totalNetSales = rows.reduce(function (total, row) {
      const netSales = Number(row.netSales);
      return total + (Number.isFinite(netSales) ? netSales : 0);
    }, 0);
    page.querySelector("#item-top-title").textContent = "Top " + topCount + " Items";
    if (errorMessage) {
      topBody.innerHTML = `<tr><td colspan="5">${escapeHtml(errorMessage)}</td></tr>`;
      attentionBody.innerHTML = `<tr><td colspan="5">${escapeHtml(errorMessage)}</td></tr>`;
      return;
    }

    if (!(page._itemSalesRows || []).length || !rows.length) {
      const selectedBranch = page.querySelector("[data-store-filter]").value;
      const noSalesMessage = selectedBranch
        ? "No sales data available for this branch."
        : "No sales data available for the selected branches.";
      topBody.innerHTML = `<tr><td colspan="5">${escapeHtml(noSalesMessage)}</td></tr>`;
    } else if (!topItems.length) {
      const selectedBranch = page.querySelector("[data-store-filter]").value;
      const message = selectedBranch
        ? "No sales data available for this branch."
        : "No sales data available for the selected branches.";
      topBody.innerHTML = `<tr><td colspan="5">${escapeHtml(message)}</td></tr>`;
    } else {
      topBody.innerHTML = topItems.map(function (row, index) {
        return renderItemRankingRow(row, index + 1, topItems.length, totalNetSales);
      }).join("");
    }

    attentionBody.innerHTML = needsAttention.length
      ? needsAttention.map(function (row, index) {
        return renderItemRankingRow(row, index + 1, needsAttention.length, totalNetSales);
      }).join("")
      : '<tr><td colspan="5">No items need attention.</td></tr>';
  }

  function selectedItemPerformanceLimit(page) {
    return Number(page.querySelector("[data-item-performance-limit]").value) === 5 ? 5 : 10;
  }

  function deduplicateItemPerformanceRows(rows) {
    const uniqueRows = [];
    const seen = new Set();
    (Array.isArray(rows) ? rows : []).forEach(function (row) {
      if (!row || typeof row !== "object") return;
      const productId = Number(row.productId || 0);
      const identity = productId > 0
        ? "product:" + productId
        : "item:" + String(row.item || "").trim().toLocaleLowerCase();
      if (seen.has(identity)) {
        const current = uniqueRows.find(function (item) {
          const itemProductId = Number(item.productId || 0);
          const itemIdentity = itemProductId > 0
            ? "product:" + itemProductId
            : "item:" + String(item.item || "").trim().toLocaleLowerCase();
          return itemIdentity === identity;
        });
        if (current) {
          current.itemsSold = Number(current.itemsSold || 0) + Number(row.itemsSold || 0);
          current.netSales = Number(current.netSales || 0) + Number(row.netSales || 0);
        }
        return;
      }
      seen.add(identity);
      uniqueRows.push(Object.assign({}, row));
    });
    return uniqueRows;
  }

  function validateItemPerformanceRows(rows, limit, rankingName, requireProductId) {
    if (rows.length > limit) {
      throw new Error(rankingName + " returned more items than the selected maximum.");
    }

    const seenProducts = new Set();
    rows.forEach(function (row) {
      if (!row || typeof row !== "object" || !String(row.item || "").trim()) {
        throw new Error(rankingName + " contains invalid item data.");
      }

      const productId = Number(row.productId || 0);
      if (requireProductId && (!Number.isInteger(productId) || productId <= 0)) {
        throw new Error(rankingName + " contains an item that is not registered to a branch.");
      }
      const identity = productId > 0
        ? "product:" + productId
        : "item:" + String(row.item).trim().toLocaleLowerCase();
      if (seenProducts.has(identity)) {
        return;
      }
      seenProducts.add(identity);
    });
  }

  function buildPerformanceRowsFromSales(salesRows) {
    return (salesRows || []).filter(function (row) {
      return String(row.type || "").toLowerCase() !== "redemption" &&
        Number(row.itemsSold) > 0;
    }).map(function (row) {
      return {
        productId: row.productId == null ? null : Number(row.productId),
        item: row.item,
        category: row.category,
        barcode: row.barcode || row.sku,
        sellingPrice: row.sellingPrice,
        itemsSold: Number(row.itemsSold),
        netSales: Number(row.netSales || 0)
      };
    });
  }

  function renderItemRankingRow(row, rank, totalItems, totalNetSales) {
    const netSales = Number(row.netSales || 0);
    const share = totalNetSales > 0 ? netSales / totalNetSales * 100 : 0;
    const barShare = Math.max(0, Math.min(100, share));
    const rankTone = rank <= 2 ? "green" :
      rank <= 4 ? "light-green" :
        rank <= 6 ? "amber" :
          rank <= 8 ? "orange" : "red";
    const shareContent = netSales === 0 && Number(row.itemsSold || 0) === 0
      ? '<span class="item-no-sales">No sales this period</span>'
      : `<div class="item-ranking-share">` +
          `<div class="item-ranking-progress" role="progressbar" aria-label="${escapeHtml(row.item || "Item")} share of total sales" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}">` +
            `<div class="item-ranking-progress-bar" style="width: ${barShare}%"></div>` +
          `</div>` +
          `<span class="item-ranking-percent">${share.toFixed(1)}%</span>` +
        `</div>`;
    return `<tr class="rank-tone-${rankTone}">` +
      `<td><span class="item-ranking-rank">${rank}</span> / ${totalItems}</td>` +
      `<td>${escapeHtml(row.item || "Unknown Item")}` +
        `<span class="item-ranking-secondary">${escapeHtml(row.category || "Uncategorized")}</span>` +
      `</td>` +
      `<td>${escapeHtml(row.category || "Uncategorized")}</td>` +
      `<td>${formatMoney(netSales)}</td>` +
      `<td>${shareContent}</td>` +
      "</tr>";
  }

  function renderChart(page) {
    const target = page.querySelector("[data-chart]");
    const itemSeries = normalizeItemSeries(page._itemSalesSeries || [], page._itemSalesRows || []);
    if (!itemSeries.length) {
      target.innerHTML = '<div class="empty-state chart-empty">No sales data available</div>';
      return;
    }
    const width = 1040;
    const height = 250;
    const left = 88;
    const right = 38;
    const top = 25;
    const bottom = 78;
    const max = Math.max.apply(null, itemSeries.map(point => point.netSales).concat([1]));
    const ceiling = Math.ceil(max / 10) * 10 || 10;
    const type = page.querySelector("[data-chart-type]").value;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const edgePadding = itemSeries.length > 1 ? (type === "bar" ? 32 : 14) : 0;
    const usablePlotWidth = Math.max(1, plotWidth - (edgePadding * 2));
    const points = itemSeries.map(function (point, index) {
      return {
        label: point.item + " | " + (point.type || "Sale"),
        value: point.netSales,
        x: left + edgePadding + (itemSeries.length === 1 ? usablePlotWidth / 2 : (usablePlotWidth * index) / (itemSeries.length - 1)),
        y: top + plotHeight - (point.netSales / ceiling) * plotHeight
      };
    });
    const ticks = [0, .25, .5, .75, 1];
    const grid = ticks.map(function (tick) {
      const y = top + plotHeight - tick * plotHeight;
      return '<line x1="' + left + '" y1="' + y + '" x2="' + (width - right) + '" y2="' + y + '"></line><text x="' + (left - 10) + '" y="' + (y + 4) + '" text-anchor="end">' + compactMoney(ceiling * tick) + "</text>";
    }).join("");
    const labels = points.map(function (point) {
      return '<text x="' + point.x + '" y="' + (height - 48) + '" text-anchor="end" transform="rotate(-28 ' + point.x + " " + (height - 48) + ')">' + escapeHtml(truncateChartLabel(point.label)) + "<title>" + escapeHtml(point.label) + "</title></text>";
    }).join("");
    const path = points.map((point, index) => (index ? "L" : "M") + point.x + " " + point.y).join(" ");
    let dataMarkup = "";
    if (type === "bar") {
      const barWidth = Math.max(10, Math.min(48, plotWidth / Math.max(points.length, 1) * .55));
      dataMarkup = points.map(point => '<rect class="chart-bar" x="' + (point.x - barWidth / 2) + '" y="' + point.y + '" width="' + barWidth + '" height="' + (top + plotHeight - point.y) + '"><title>' + escapeHtml(point.label) + ": " + formatMoney(point.value) + "</title></rect>").join("");
    } else {
      dataMarkup += '<path class="chart-line" d="' + path + '"></path>' + points.map(point => '<circle class="chart-point" cx="' + point.x + '" cy="' + point.y + '" r="4"><title>' + escapeHtml(point.label) + ": " + formatMoney(point.value) + "</title></circle>").join("");
    }
    target.innerHTML = '<svg class="item-sales-chart" viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="Net sales by item"><g class="chart-grid">' + grid + '</g><g class="chart-labels"><text x="18" y="' + (top + plotHeight / 2) + '" text-anchor="middle" transform="rotate(-90 18 ' + (top + plotHeight / 2) + ')">Net Sales (PHP)</text>' + labels + '</g><g class="chart-data">' + dataMarkup + "</g></svg>";
  }

  function normalizeItemSeries(series, rows) {
    const source = Array.isArray(series) && series.length ? series : rows;
    return (Array.isArray(source) ? source : []).map(function (point) {
      return {
        item: String(point.item || "").trim(),
        type: String(point.type || "Sale").trim(),
        netSales: Number(point.netSales || 0)
      };
    }).filter(function (point) {
      return point.item && Number.isFinite(point.netSales);
    }).sort(function (a, b) {
      return b.netSales - a.netSales || a.item.localeCompare(b.item);
    }).slice(0, 10);
  }

  function truncateChartLabel(value) {
    const label = String(value || "");
    return label.length > 18 ? label.slice(0, 17) + "..." : label;
  }

  function renderTable(page) {
    const body = page.querySelector("[data-report-body]");
    const rows = page._itemSalesRows || [];
    const pageSize = Number(page.querySelector("[data-page-size]").value || 10);
    page._itemSalesPages = Math.max(1, Math.ceil(rows.length / pageSize));
    page._itemSalesPage = Math.min(page._itemSalesPages, Math.max(1, page._itemSalesPage || 1));
    const start = (page._itemSalesPage - 1) * pageSize;
    const visibleRows = rows.slice(start, start + pageSize);
    if (!visibleRows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="13"><strong>No item sales found</strong><span>No completed sales match the selected filters.</span></td></tr>';
    } else {
      body.innerHTML = visibleRows.map(function (row) {
        return "<tr>" + columns.map(function (column, index) {
          const value = formatColumn(column[0], valueForColumn(row, column[0]));
          return '<td data-label="' + column[1] + '"' + (index === 0 || column[0] === "netSales" || column[0] === "grossProfit" ? ' class="emphasis"' : "") + ">" + escapeHtml(value) + "</td>";
        }).join("") + "</tr>";
      }).join("");
    }
    page.querySelector("[data-page]").value = page._itemSalesPage;
    page.querySelector("[data-page-total]").textContent = "of " + page._itemSalesPages;
    page.querySelector("[data-previous]").disabled = page._itemSalesPage <= 1;
    page.querySelector("[data-next]").disabled = page._itemSalesPage >= page._itemSalesPages;
    applyVisibleColumns(page);
  }

  function applyVisibleColumns(page) {
    const selected = new Set(selectedColumns(page).map(column => column[0]));
    columns.forEach(function (column, index) {
      page.querySelectorAll(".item-sales-table tr").forEach(function (row) {
        if (row.children[index]) row.children[index].hidden = !selected.has(column[0]);
      });
    });
  }

  function selectedColumns(page) {
    const selected = new Set(Array.from(page.querySelectorAll("[data-column-toggle]:checked")).map(toggle => toggle.dataset.columnToggle));
    return columns.filter(column => selected.has(column[0]));
  }

  function populateOptions(select, options, allLabel) {
    if (!select) return false;
    const selected = select.value;
    const rows = options || [];
    const showAll = select.hasAttribute("data-store-filter")
      ? (!window.SakamotoStoreAccess || window.SakamotoStoreAccess.canShowAllStoresOption(rows))
      : true;
    select.innerHTML = (showAll ? '<option value="">' + allLabel + "</option>" : "") + rows.map(option => '<option value="' + option.id + '">' + escapeHtml(option.name) + "</option>").join("");
    if (Array.from(select.options).some(option => option.value === selected)) {
      select.value = selected;
    } else if (!showAll && select.options[0]) {
      select.value = select.options[0].value;
    }
    return select.value !== selected;
  }

  function applyBranchAccessVisibility(page, stores) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, stores);
    }
    if (!Array.isArray(stores)) return;
    const uniqueBranchIds = new Set(stores.map(function (store) {
      return Number(store && store.id);
    }).filter(function (id) {
      return Number.isInteger(id) && id > 0;
    }));
    const control = page.querySelector("[data-store-filter]")?.closest(".filter-control");
    if (!control) return;
    if (uniqueBranchIds.size <= 1) {
      if (control.dataset.singleBranchOriginalHidden === undefined) {
        control.dataset.singleBranchOriginalHidden = String(Boolean(control.hidden));
        control.dataset.singleBranchOriginalAriaHidden = control.hasAttribute("aria-hidden")
          ? control.getAttribute("aria-hidden")
          : "__none__";
        control.dataset.singleBranchOriginalDisplay = control.style.getPropertyValue("display");
        control.dataset.singleBranchOriginalDisplayPriority = control.style.getPropertyPriority("display");
      }
      control.dataset.singleBranchHidden = "true";
      control.hidden = true;
      control.setAttribute("aria-hidden", "true");
      control.style.setProperty("display", "none", "important");
      control.classList.remove("system-select-open");
      control.querySelectorAll(".system-select-button, .system-select-menu").forEach(function (element) {
        element.hidden = true;
        element.setAttribute("aria-hidden", "true");
        element.style.setProperty("display", "none", "important");
      });
      return;
    }
    if (control.dataset.singleBranchHidden === "true") {
      delete control.dataset.singleBranchHidden;
      control.hidden = control.dataset.singleBranchOriginalHidden === "true";
      if (control.dataset.singleBranchOriginalAriaHidden === "__none__") {
        control.removeAttribute("aria-hidden");
      } else if (control.dataset.singleBranchOriginalAriaHidden !== undefined) {
        control.setAttribute("aria-hidden", control.dataset.singleBranchOriginalAriaHidden);
      }
      if (control.dataset.singleBranchOriginalDisplay !== undefined) {
        control.style.setProperty(
          "display",
          control.dataset.singleBranchOriginalDisplay,
          control.dataset.singleBranchOriginalDisplayPriority || ""
        );
      }
      delete control.dataset.singleBranchOriginalHidden;
      delete control.dataset.singleBranchOriginalAriaHidden;
      delete control.dataset.singleBranchOriginalDisplay;
      delete control.dataset.singleBranchOriginalDisplayPriority;
      control.querySelectorAll(".system-select-button, .system-select-menu").forEach(function (element) {
        element.hidden = false;
        element.removeAttribute("aria-hidden");
        element.style.removeProperty("display");
      });
    }
  }

  function isSingleBranchHidden(element) {
    return Boolean(element && (
      element.dataset.singleBranchHidden === "true" ||
      element.closest("[data-single-branch-hidden='true']")
    ));
  }

  function populateHours(page) {
    const options = Array.from({ length: 24 }, function (_, hour) {
      const label = new Date(2000, 0, 1, hour).toLocaleTimeString("en-US", { hour: "numeric" });
      return '<option value="' + hour + '">' + label + "</option>";
    }).join("");
    page.querySelector("[data-start-hour]").innerHTML = options;
    page.querySelector("[data-end-hour]").innerHTML = options;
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
    repairFilterVisibility(page);
    return isCustom;
  }

  function formatColumn(key, value) {
    if (moneyColumns.has(key)) return formatMoney(value);
    if (key === "margin") return Number(value || 0).toLocaleString("en-PH", { maximumFractionDigits: 2 }) + "%";
    if (key === "itemsSold" || key === "itemsRefunded") return Number(value || 0).toLocaleString("en-PH", { maximumFractionDigits: 3 });
    return String(value == null ? "" : value);
  }

  function valueForColumn(row, key) {
    if (key === "barcode") return row.barcode || row.sku || "";
    if (key === "type") return row.type || "Sale";
    return row[key];
  }

  function exportRows(page) {
    const visibleColumns = selectedColumns(page);
    return [visibleColumns.map(column => column[1])].concat((page._itemSalesRows || []).map(function (row) {
      return visibleColumns.map(column => formatColumn(column[0], valueForColumn(row, column[0])));
    }));
  }

  function exportExcel(page) {
    const html = "<table>" + exportRows(page).map(function (row, index) {
      const tag = index ? "td" : "th";
      return "<tr>" + row.map(value => "<" + tag + ">" + escapeHtml(value) + "</" + tag + ">").join("") + "</tr>";
    }).join("") + "</table>";
    download("sales-by-item.xls", html, "application/vnd.ms-excel");
  }

  function exportPdf(page) {
    const selected = selectedColumns(page);
    const bodyRows = (page._itemSalesRows || []).map(function (row) {
      return selected.map(function (column) {
        const value = valueForColumn(row, column[0]);
        if (moneyColumns.has(column[0]) || column[0] === "sellingPrice") {
          return Number(value || 0).toFixed(2);
        }
        if (column[0] === "margin") {
          return Number(value || 0).toFixed(2) + "%";
        }
        if (column[0] === "itemsSold" || column[0] === "itemsRefunded") {
          return Number(value || 0).toLocaleString("en-PH", { maximumFractionDigits: 3 });
        }
        return String(value == null ? "" : value);
      });
    });
    if (!bodyRows.length) {
      window.SakamotoReportExportModal.showNoRecords(page, "sales by item");
      return;
    }
    const headers = selected.map(function (column) { return column[1]; });
    const pageWidth = 1191;
    const pageHeight = 842;
    const margin = 30;
    const tableWidth = pageWidth - margin * 2;
    const weights = {
      item: 3.2,
      barcode: 1.2,
      category: 1.2,
      type: 0.8
    };
    const weightTotal = selected.reduce(function (total, column) {
      return total + (weights[column[0]] || 1);
    }, 0);
    const pdfColumns = selected.map(function (column, index) {
      const previousWidth = selected.slice(0, index).reduce(function (total, previous) {
        return total + tableWidth * (weights[previous[0]] || 1) / weightTotal;
      }, 0);
      const weight = weights[column[0]] || 1;
      return {
        x: margin + previousWidth,
        width: index === selected.length - 1
          ? pageWidth - margin - (margin + previousWidth)
          : tableWidth * weight / weightTotal,
        align: ["item", "type", "barcode", "category"].includes(column[0]) ? "left" : "right",
        key: column[0]
      };
    });
    const dateRange = page.querySelector("[data-date-label]").textContent.trim();
    const filters = ["[data-store-filter]", "[data-employee-filter]"].map(function (selector) {
      const select = page.querySelector(selector);
      const option = select && select.options[select.selectedIndex];
      return option && option.value ? option.textContent.trim() : "";
    }).filter(Boolean);
    const metadata = [dateRange].concat(filters).filter(Boolean).join(" | ");
    const rowPages = [];
    const itemColumnIndex = selected.findIndex(function (column) { return column[0] === "item"; });
    const rowLayouts = bodyRows.map(function (row) {
      const itemLines = itemPdfWrap(row[itemColumnIndex] || "", pdfColumns[itemColumnIndex], 10);
      return {
        row: row,
        itemLines: itemLines,
        height: Math.max(18, itemLines.length * 12 + 6)
      };
    });
    const rowCapacity = pageHeight - 132 - margin;
    let pageRows = [];
    let pageRowsHeight = 0;
    rowLayouts.forEach(function (layout) {
      if (pageRows.length && pageRowsHeight + layout.height > rowCapacity) {
        rowPages.push(pageRows);
        pageRows = [];
        pageRowsHeight = 0;
      }
      pageRows.push(layout);
      pageRowsHeight += layout.height;
    });
    if (pageRows.length || !rowPages.length) rowPages.push(pageRows);
    const totalPages = rowPages.length;
    const pages = [];

    rowPages.forEach(function (pageRows, pageIndex) {
      const commands = [];
      itemPdfText(commands, "Sales by Item", margin, pageHeight - 42, 18, "F2");
      itemPdfCell(commands, metadata, {
        x: margin,
        width: tableWidth - 80,
        align: "left"
      }, pageHeight - 62, 10, "F1");
      itemPdfText(commands, "Page " + (pageIndex + 1) + " of " + totalPages, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      itemPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);

      headers.forEach(function (header, columnIndex) {
        itemPdfCell(commands, header, pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
      });
      itemPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      if (!pageRows.length) {
        itemPdfText(commands, "No records found for the selected filters.", margin, pageHeight - 135, 10, "F1");
      } else {
        let usedHeight = 0;
        pageRows.forEach(function (layout) {
          const y = pageHeight - 132 - usedHeight;
          layout.row.forEach(function (value, columnIndex) {
            if (columnIndex === itemColumnIndex) {
              layout.itemLines.forEach(function (line, lineIndex) {
                itemPdfText(commands, line, pdfColumns[columnIndex].x, y - lineIndex * 12, 10, "F1");
              });
            } else {
              itemPdfCell(commands, value, pdfColumns[columnIndex], y, 10, "F1");
            }
          });
          usedHeight += layout.height;
        });
      }

      pages.push(commands.join("\n"));
    });

    download("sales-by-item.pdf", itemSalesMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function itemPdfWrap(value, column, size) {
    const limit = Math.max(1, Math.floor(column.width / (size * 0.48)));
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

  function itemPdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value);
    const limit = Math.max(6, Math.floor(column.width / (size * 0.48)));
    const truncated = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(column.x, column.x + column.width - truncated.length * size * 0.48)
      : column.x;
    itemPdfText(commands, truncated, x, y, size, font);
  }

  function itemPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + itemPdfEscape(value) + ") Tj ET");
  }

  function itemPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function itemPdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function itemSalesMinimalPdf(pageContents, width, height) {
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
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function formatMoney(value) { return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0)); }
  function compactMoney(value) { return "PHP " + Number(value || 0).toLocaleString("en-PH", { notation: "compact", maximumFractionDigits: 1 }); }
  function escapeHtml(value) { return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]); }

  function injectStyles() {
    const existing = document.querySelector("#item-sales-live-styles");
    if (existing) existing.remove();
    const style = document.createElement("style");
    style.id = "item-sales-live-styles";
    style.textContent = `
      .item-sales-live-page{display:grid;gap:18px;width:100%;max-width:100%;min-width:0;overflow:visible}
      .item-sales-toolbar{
        display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:14px!important;flex-wrap:wrap!important;
        position:relative!important;z-index:7000!important;min-height:0!important;height:auto!important;margin:0!important;
        padding:0!important
      }
      .owner-page .item-sales-live-page .item-sales-toolbar.owner-profile-toolbar-host,
      .manager-page .item-sales-live-page .item-sales-toolbar.manager-profile-toolbar-host{
        padding-top:8px!important
      }
      .item-sales-live-page .item-sales-filter-bar{
        display:flex!important;align-items:center!important;gap:12px!important;flex-wrap:wrap!important;
        flex:0 1 auto!important;width:auto!important;min-width:0!important;height:auto!important;visibility:visible!important;opacity:1!important;
        margin-right:auto!important;
        pointer-events:auto!important;transform:none!important;position:relative!important;z-index:6500!important
      }
      .item-sales-live-page .item-sales-time-group{
        display:flex!important;align-items:center!important;gap:10px!important;flex-wrap:wrap!important;
        min-width:0!important;height:auto!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important
      }
      .item-sales-live-page .item-sales-filter-pill{
        display:inline-flex!important;align-items:center!important;gap:10px!important;min-height:42px!important;height:42px!important;
        width:fit-content!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;padding:0 13px!important;
        border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;
        box-shadow:0 1px 2px rgba(17,24,39,.06)!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important;
        position:relative!important;z-index:13000!important;overflow:visible!important
      }
      .item-sales-live-page .item-sales-time-group .item-sales-filter-pill{min-width:108px!important}
      .item-sales-live-page .item-sales-filter-pill>svg{
        flex:0 0 18px!important;width:18px!important;height:18px!important;color:#667085!important;stroke:currentColor!important;
        stroke-width:1.8!important;fill:none!important;display:block!important
      }
      .item-sales-live-page .report-date-range-picker .date-control{
        width:auto!important;min-width:0!important;max-width:none!important;justify-content:flex-start!important
      }
      .item-sales-live-page .report-date-range-picker .date-control>span{
        min-width:0!important;white-space:nowrap!important
      }
      .item-sales-live-page .report-date-range-picker .quick-range{
        border:0!important;border-radius:7px!important;background:transparent!important;color:#444b55!important
      }
      .item-sales-live-page .report-date-range-picker .quick-range:hover,
      .item-sales-live-page .report-date-range-picker .quick-range.active{
        background:#20242a!important;color:#fff!important
      }
      .item-sales-toolbar .time-filter .filter-control{
        width:fit-content!important;min-width:108px!important;max-width:min(100%,420px)!important;box-sizing:border-box!important;
        background:#fff!important;border:1px solid #d8dde3!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important
      }
      .item-sales-live-page .filter-select{
        width:fit-content!important;min-width:0!important;max-width:100%!important;height:32px!important;color:#20242a!important;
        background-color:transparent!important;white-space:nowrap!important;text-overflow:clip!important;font-weight:700!important
      }
      .item-sales-toolbar .time-filter .filter-select{
        width:fit-content!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important
      }
      .item-sales-live-page .item-sales-toolbar .filter-control{
        display:flex!important;align-items:center!important;gap:10px!important;min-height:42px!important;height:42px!important;
        box-sizing:border-box!important;padding:0 13px!important;border:1px solid #d8dde3!important;border-radius:8px!important;
        background:#fff!important;color:#20242a!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important
      }
      .item-sales-live-page .custom-time-controls{display:flex;align-items:center;gap:8px;min-width:0}
      .item-sales-live-page .custom-time-controls[hidden]{display:none!important}
      .item-sales-live-page .item-sales-time-select{
        height:42px!important;min-width:104px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;
        color:#20242a!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important;font:inherit!important;font-size:.88rem!important;
        font-weight:700!important;padding:0 12px!important;outline:none!important
      }
      .item-sales-live-page .item-sales-time-select:hover{border-color:#c9d0d8!important;background:#fff!important}
      .item-sales-live-page .item-sales-time-select:focus{border-color:#555!important;outline:2px solid #ddd!important;outline-offset:2px!important;background:#fff!important}
      .item-sales-live-page .filter-control:has([data-employee-filter]) .system-select-option{
        box-sizing:border-box!important;padding:10px 12px!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important
      }
      .item-sales-live-page .filter-control:has([data-employee-filter]) .system-select-menu{
        box-sizing:border-box!important;overflow:hidden!important;border:1px solid #d1d5db!important;border-radius:6px!important;background:#fff!important
      }
      .owner-page .item-sales-live-page .report-toolbar,
      .manager-page .item-sales-live-page .report-toolbar,
      .owner-page .item-sales-live-page .filter-row,
      .manager-page .item-sales-live-page .filter-row,
      .owner-page .item-sales-live-page .time-filter,
      .manager-page .item-sales-live-page .time-filter,
      .owner-page .item-sales-live-page .date-picker,
      .manager-page .item-sales-live-page .date-picker,
      .owner-page .item-sales-live-page .date-control,
      .manager-page .item-sales-live-page .date-control,
      .owner-page .item-sales-live-page .filter-control,
      .manager-page .item-sales-live-page .filter-control{
        overflow:visible!important;position:relative!important;z-index:13000!important
      }
      .owner-page .item-sales-live-page .date-picker.open,
      .manager-page .item-sales-live-page .date-picker.open,
      .owner-page .item-sales-live-page .filter-control.system-select-open,
      .manager-page .item-sales-live-page .filter-control.system-select-open{z-index:14000!important}
      .owner-page .item-sales-live-page .filter-row,
      .manager-page .item-sales-live-page .filter-row{
        display:flex!important;visibility:visible!important;opacity:1!important;height:auto!important;min-height:0!important;pointer-events:auto!important;transform:none!important
      }
      .owner-page .item-sales-live-page .time-filter,
      .manager-page .item-sales-live-page .time-filter,
      .owner-page .item-sales-live-page .filter-control,
      .manager-page .item-sales-live-page .filter-control{
        display:flex!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important
      }
      .owner-page .item-sales-live-page .filter-control>svg,
      .manager-page .item-sales-live-page .filter-control>svg,
      .owner-page .item-sales-live-page .filter-control.system-select-control>.system-select-button,
      .manager-page .item-sales-live-page .filter-control.system-select-control>.system-select-button{
        display:inline-flex!important;visibility:visible!important;opacity:1!important;color:#20242a!important
      }
      .owner-page .item-sales-live-page .system-select-menu,
      .manager-page .item-sales-live-page .system-select-menu,
      .owner-page .item-sales-live-page .filter-control:has([data-time-filter]) .system-select-menu,
      .manager-page .item-sales-live-page .filter-control:has([data-time-filter]) .system-select-menu,
      .owner-page .item-sales-live-page .filter-control:has([data-store-filter]) .system-select-menu,
      .manager-page .item-sales-live-page .filter-control:has([data-store-filter]) .system-select-menu,
      .owner-page .item-sales-live-page .filter-control:has([data-employee-filter]) .system-select-menu,
      .manager-page .item-sales-live-page .filter-control:has([data-employee-filter]) .system-select-menu{
        z-index:14060!important;max-height:min(360px,calc(100vh - 150px))!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain!important
      }
      .item-sales-live-page .item-sales-time-group:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]){
        visibility:hidden!important;opacity:0!important;pointer-events:none!important
      }
      @media(min-width:761px){
        .item-sales-live-page .item-sales-time-group{position:relative!important}
        .item-sales-live-page .item-sales-time-group .custom-time-controls:not([hidden]){
          position:absolute!important;left:0!important;top:calc(100% + 8px)!important;display:flex!important;align-items:center!important;gap:8px!important;
          width:max-content!important;min-width:286px!important;max-width:min(360px,calc(100vw - 48px))!important;padding:8px!important;
          border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;box-shadow:0 12px 28px rgba(17,24,39,.14)!important;
          z-index:14010!important;white-space:nowrap!important
        }
        .item-sales-live-page .item-sales-time-group .custom-time-controls:not([hidden])::before{
          content:""!important;position:absolute!important;left:18px!important;top:-6px!important;width:10px!important;height:10px!important;
          background:#fff!important;border-left:1px solid #d8dde3!important;border-top:1px solid #d8dde3!important;transform:rotate(45deg)!important
        }
        .item-sales-live-page .item-sales-time-group .custom-time-controls:not([hidden]) .item-sales-time-select{
          width:112px!important;min-width:112px!important;max-width:112px!important
        }
      }
      .owner-page .item-sales-live-page .item-sales-toolbar.owner-profile-toolbar-host>.owner-notification-shell,
      .manager-page .item-sales-live-page .item-sales-toolbar.manager-profile-toolbar-host>.manager-notification-shell{
        flex:0 0 auto!important;
        order:2!important;
        margin-left:auto!important;
        margin-right:0!important;
        align-self:center!important
      }
      .owner-page .item-sales-live-page .item-sales-toolbar.owner-profile-toolbar-host>.owner-user-card,
      .manager-page .item-sales-live-page .item-sales-toolbar.manager-profile-toolbar-host>.manager-user-card{
        flex:0 0 auto!important;
        order:2!important;
        margin-left:0!important;
        margin-right:0!important;
        align-self:center!important
      }
      .item-sales-chart-panel{width:100%;min-width:0;min-height:0;border:1px solid #dde1e6;border-radius:10px;background:#fff;box-shadow:0 12px 28px rgba(17,24,39,.06);overflow:hidden;box-sizing:border-box}
      .item-performance{width:100%!important;min-width:0!important;padding:12px!important;border:1px solid #e1e4e8!important;border-radius:10px!important;background:#fff!important}
      .item-performance-header{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;min-width:0!important;box-sizing:border-box!important;margin-bottom:10px!important}
      .item-performance-title-context{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;flex-wrap:wrap!important;width:100%!important;min-width:0!important}
      .item-performance-title-context h2{margin:0!important;min-width:0!important}
      .item-performance-limit{display:inline-flex!important;align-items:center!important;gap:5px!important;flex:0 0 auto!important;margin-left:auto!important;color:#20242a!important;font-size:.84rem!important;font-weight:600!important;white-space:nowrap!important}
      .item-performance-limit span{font-weight:700!important}
      .item-performance-grid{display:flex!important;flex-direction:column!important;gap:10px!important}
      .item-ranking-card{width:100%!important;min-width:0!important;overflow:hidden!important;border:1px solid #e1e4e8!important;border-radius:8px!important;background:#fff!important}
      .item-ranking-best{border-color:#e1e4e8!important}
      .item-ranking-attention{border-top-width:2px!important;border-color:#f5d879!important}
      .item-ranking-card h3{margin:0!important;padding:11px 13px!important;color:#20242a!important;font-size:.94rem!important;font-weight:700!important}
      .item-ranking-best h3{background:#fff!important}
      .item-ranking-attention h3{background:#fff!important;color:#854500!important}
      .item-ranking-table-wrap{width:100%!important;overflow-x:auto!important;overflow-y:hidden!important;-webkit-overflow-scrolling:touch!important}
      .item-ranking-table{width:100%!important;min-width:900px!important;border-collapse:collapse!important;table-layout:auto!important}
      .item-ranking-table th,.item-ranking-table td{padding:8px 10px!important;border-top:1px solid #e6e8eb!important;text-align:left!important;vertical-align:middle!important}
      .item-ranking-table tbody td{padding-top:13px!important;padding-bottom:13px!important}
      .item-ranking-table thead th{background:#fff1f3!important;color:#d7193f!important;font-size:.78rem!important;font-weight:700!important;white-space:nowrap!important}
      .item-ranking-attention .item-ranking-table thead th{background:#fff9e8!important;color:#854500!important}
      .item-ranking-table th:first-child,.item-ranking-table td:first-child{width:72px!important;color:#7b838d!important;white-space:nowrap!important}
      .item-ranking-table th:nth-child(2){width:27%!important}
      .item-ranking-table td:nth-child(2){color:#222!important;font-weight:700!important}
      .item-ranking-table th:nth-child(3){width:20%!important}
      .item-ranking-table td:nth-child(3){color:#667085!important}
      .item-ranking-table th:nth-child(4),.item-ranking-table td:nth-child(4){width:130px!important;text-align:right!important;white-space:nowrap!important}
      .item-ranking-table td:nth-child(4){color:#222!important;font-weight:700!important}
      .item-ranking-rank{display:inline-grid!important;place-items:center!important;width:22px!important;height:22px!important;margin-right:9px!important;border-radius:50%!important;background:#eef1f4!important;color:#222!important;font-size:.75rem!important;font-weight:800!important;vertical-align:middle!important}
      .item-ranking-secondary{display:block!important;margin-top:2px!important;color:#667085!important;font-size:.8333em!important;font-weight:400!important;line-height:1.45!important}
      .item-ranking-share{display:flex!important;align-items:center!important;gap:8px!important}
      .item-ranking-progress{flex:1 1 auto!important;min-width:40px!important;height:8px!important;overflow:hidden!important;border-radius:999px!important;background:#f0f1f3!important}
      .item-ranking-progress-bar{height:100%!important;border-radius:inherit!important}
      .item-ranking-best .item-ranking-progress-bar{background:#e31937!important}
      .item-ranking-attention .item-ranking-progress-bar{background:#f5a623!important}
      .item-ranking-table tr.rank-tone-green .item-ranking-progress-bar{background:#16a34a!important}
      .item-ranking-table tr.rank-tone-light-green .item-ranking-progress-bar{background:#84cc16!important}
      .item-ranking-table tr.rank-tone-amber .item-ranking-progress-bar{background:#eab308!important}
      .item-ranking-table tr.rank-tone-orange .item-ranking-progress-bar{background:#f97316!important}
      .item-ranking-table tr.rank-tone-red .item-ranking-progress-bar{background:#dc2626!important}
      .item-ranking-percent{flex:0 0 42px!important;color:#667085!important;font-size:.8333em!important;text-align:right!important;white-space:nowrap!important}
      .item-no-sales{display:inline-block!important;padding:3px 8px!important;border:1px solid #f5d879!important;border-radius:999px!important;background:#fff!important;color:#854500!important;font-size:.73rem!important;font-weight:600!important;white-space:nowrap!important}
      .chart-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
      .chart-head{flex-wrap:nowrap;min-height:62px;margin-bottom:0;padding:0 24px}
      .chart-head h2{margin:0}
      .chart-head h2{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .chart-area-card{min-width:0;width:100%;box-sizing:border-box;padding:0}
      .chart-controls{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:0 0 auto;width:auto;min-width:0;max-width:120px;margin-left:auto;flex-wrap:nowrap}
      .item-chart-wrap{width:100%;max-width:100%;min-height:250px;margin-top:0;padding:12px 24px 26px;box-sizing:border-box;overflow-x:auto;overflow-y:hidden}
      .item-sales-chart{display:block;width:100%;min-width:720px;height:250px}
      .chart-note{margin:0 0 8px;color:#667085;font-size:.82rem;font-weight:700}
      .chart-grid line{stroke:#e6eaee;stroke-width:1}.chart-grid text,.chart-labels text{fill:#54606c;font-size:11px}
      .chart-line{fill:none;stroke:#157347;stroke-width:3}.chart-point,.chart-bar{fill:#157347}
      .owner-page.owner-page.owner-page .item-sales-live-page .item-sales-chart .chart-line,
      .manager-page.manager-page.manager-page .item-sales-live-page .item-sales-chart .chart-line{stroke:#15803d!important}
      .owner-page.owner-page.owner-page .item-sales-live-page .item-sales-chart .chart-point,
      .manager-page.manager-page.manager-page .item-sales-live-page .item-sales-chart .chart-point{stroke:#15803d!important}
      .owner-page.owner-page.owner-page .item-sales-live-page .item-sales-chart .chart-point,
      .manager-page.manager-page.manager-page .item-sales-live-page .item-sales-chart .chart-point{fill:#15803d!important}
      .owner-page.owner-page.owner-page .item-sales-live-page .item-sales-chart .chart-bar,
      .manager-page.manager-page.manager-page .item-sales-live-page .item-sales-chart .chart-bar{fill:#15803d!important}
      .empty-state{color:#667085;padding:18px 0;font-size:.88rem}.chart-empty{display:grid;place-items:center;min-height:260px}
      .owner-page .item-sales-live-page .export-header,.manager-page .item-sales-live-page .export-header{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;flex-wrap:nowrap!important}
      .owner-page .item-sales-live-page .export-header h2,.manager-page .item-sales-live-page .export-header h2{flex:1 1 auto!important;min-width:0!important;margin:0!important;margin-right:auto!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
      .owner-page .item-sales-live-page .export-actions,.manager-page .item-sales-live-page .export-actions{display:flex!important;align-items:center!important;gap:10px!important;margin-left:auto!important;width:auto!important;min-width:0!important;flex:0 0 auto!important;flex-wrap:nowrap!important}
      .owner-page .item-sales-live-page .export-select,.manager-page .item-sales-live-page .export-select{width:112px!important;min-width:112px!important}
      .item-sales-live-page .fields-wrapper{position:relative}
      .owner-page .item-sales-live-page .fields-button,.manager-page .item-sales-live-page .fields-button{position:relative!important;min-width:154px!important;height:38px!important;display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;padding-left:12px!important;padding-right:38px!important;white-space:nowrap!important}
      @media (min-width:769px) and (max-width:1024px){
        .item-sales-live-page .fields-button,
        .item-sales-live-page .fields-button > span:first-child{
          font-size:.88rem!important;
          line-height:1.2!important;
        }
      }
      .item-sales-live-page .fields-chevron{position:absolute;right:15px;top:50%;width:9px;height:9px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:translateY(-65%) rotate(45deg)}
      .item-sales-live-page .fields-wrapper.open .fields-chevron{transform:translateY(-35%) rotate(225deg)}
      .item-sales-live-page .fields-panel{right:0;left:auto}
      .owner-page .item-sales-live-page .table-wrap,.manager-page .item-sales-live-page .table-wrap{width:100%!important;max-width:100%!important;overflow-x:auto!important;overflow-y:auto!important;overscroll-behavior-inline:contain;padding-bottom:6px}
      .owner-page .item-sales-live-page .item-sales-table,.manager-page .item-sales-live-page .item-sales-table{width:max-content!important;min-width:1500px!important;table-layout:auto!important}
      .item-sales-table th,.item-sales-table td{white-space:nowrap}
      .item-sales-table th:nth-child(n+4),.item-sales-table td:nth-child(n+4){text-align:right}
      .item-sales-table .emphasis{font-weight:800}
      .owner-page .item-sales-live-page .item-sales-table :is(th,td)[hidden],.manager-page .item-sales-live-page .item-sales-table :is(th,td)[hidden]{display:none!important}
      .owner-page .item-sales-live-page .table-footer,.manager-page .item-sales-live-page .table-footer{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important}
      .item-sales-live-page .pager,.item-sales-live-page .table-settings{display:flex;align-items:center;gap:8px}
      .item-sales-live-page .pager button,.item-sales-live-page .small-input,.item-sales-live-page .rows-select{height:32px;border:1px solid #d8dde3;border-radius:6px;background:#fff;padding:0 10px}
      .item-sales-live-page .small-input{width:52px}
      @media(max-width:900px){
        .item-sales-toolbar{
          align-items:center!important;
          justify-content:flex-start!important;
          flex-wrap:wrap!important;
          gap:10px!important;
        }
        .item-sales-live-page .report-date-range-picker,
        .item-sales-live-page .report-date-range-picker .date-control{
          flex:0 0 auto!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .item-sales-live-page .item-sales-filter-bar{
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
          display:flex!important;
          align-items:center!important;
          flex-wrap:wrap!important;
          gap:10px!important;
          justify-content:flex-start!important;
        }
        .item-sales-live-page .item-sales-time-group,
        .item-sales-live-page .item-sales-filter-pill{
          flex:0 0 auto!important;
          width:auto!important;
          max-width:100%!important;
        }
        .item-sales-live-page .item-sales-filter-pill{justify-content:space-between!important}
      }
      @media(max-width:720px){
        .item-sales-live-page{gap:14px}
        .item-sales-live-page .item-sales-toolbar>.report-date-range-picker{order:1!important}
        .item-sales-live-page .item-sales-toolbar>.item-sales-filter-bar{order:2!important}
        .item-sales-live-page .report-date-range-picker,.item-sales-live-page .report-date-range-picker .date-control{
          width:100%!important;min-width:0!important
        }
        .item-sales-live-page .report-date-range-picker .date-control{
          height:auto!important;min-height:44px!important
        }
        .item-sales-live-page .report-date-range-picker .date-control>span{
          white-space:normal!important;line-height:1.35!important
        }
        .item-sales-live-page .report-date-range-picker .date-popover{
          box-sizing:border-box!important;left:0!important;width:min(460px,calc(100vw - 24px))!important;min-width:0!important;
          grid-template-columns:1fr!important;max-height:calc(100vh - 90px)!important;border:1px solid #dde1e6!important;
          border-radius:10px!important;box-shadow:0 18px 42px rgba(17,24,39,.16)!important;padding:0!important;
          overflow-x:hidden!important;overflow-y:auto!important;z-index:14001!important
        }
        .item-sales-live-page .report-date-range-picker .quick-ranges{
          box-sizing:border-box!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;
          gap:4px!important;padding:8px!important;border-right:0!important;border-bottom:1px solid #edf0f3!important;
          background:#fafbfc!important
        }
        .item-sales-live-page .report-date-range-picker .quick-range{
          min-width:0!important;min-height:30px!important;height:30px!important;padding:4px 6px!important;
          text-align:center!important;white-space:normal!important;border:1px solid #bfbfbf!important;border-radius:3px!important;
          background:#fff!important;color:#222!important;font:inherit!important;font-size:.76rem!important;font-weight:700!important
        }
        .item-sales-live-page .report-date-range-picker .quick-range:hover,
        .item-sales-live-page .report-date-range-picker .quick-range.active{
          border-color:#20242a!important;background:#20242a!important;color:#fff!important
        }
        .item-sales-live-page .report-date-range-picker .manual-range{
          box-sizing:border-box!important;min-width:0!important;padding:8px 10px!important;display:grid!important;
          gap:6px!important;align-content:start!important;overflow:visible!important
        }
        .item-sales-live-page .report-date-range-picker .manual-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:6px!important}
        .item-sales-live-page .report-date-range-picker .manual-range .input-field{gap:3px!important}
        .item-sales-live-page .report-date-range-picker .manual-range .input-field label{font-size:.72rem!important}
        .item-sales-live-page .report-date-range-picker .manual-range .input-field input{
          box-sizing:border-box!important;width:100%!important;height:34px!important;border:1px solid #d8dde3!important;
          border-radius:8px!important;background:#fff!important;color:#20242a!important;padding:0 8px!important;
          outline:none!important;font:inherit!important;font-size:.78rem!important
        }
        .item-sales-live-page .report-date-range-picker .date-actions{
          position:static!important;display:flex!important;justify-content:flex-end!important;gap:7px!important;margin-top:0!important;padding:0!important
        }
        .item-sales-live-page .report-date-range-picker .date-actions button{
          position:static!important;flex:0 0 auto!important;width:auto!important;min-width:64px!important;height:30px!important;
          border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;
          cursor:pointer!important;padding:0 9px!important;font:inherit!important;font-size:.78rem!important;font-weight:800!important
        }
        .item-sales-live-page .report-date-range-picker .date-actions .apply-date{border-color:#20242a!important;background:#20242a!important;color:#fff!important}
        .item-sales-live-page .item-sales-filter-bar,.item-sales-live-page .item-sales-filter-pill{width:100%!important}
        .item-sales-live-page .item-sales-filter-bar{display:grid!important;grid-template-columns:1fr!important;gap:10px!important;visibility:visible!important;opacity:1!important}
        .item-sales-live-page .item-sales-filter-pill{display:flex!important;align-items:center!important;justify-content:space-between!important;min-height:44px!important;height:44px!important;visibility:visible!important;opacity:1!important}
        .item-sales-live-page .item-sales-time-group{display:flex!important;flex-wrap:wrap!important;width:100%!important;visibility:visible!important;opacity:1!important}
        .item-sales-live-page .custom-time-controls{width:100%}
        .item-sales-live-page .item-sales-time-select{width:100%!important;min-width:0!important}
        .item-sales-live-page .custom-time-controls{display:none;grid-template-columns:1fr 1fr;gap:10px}
        .item-sales-live-page .custom-time-controls:not([hidden]){display:grid!important}
        .item-sales-live-page .item-sales-time-group:has(.custom-time-controls:not([hidden])){
          display:grid!important;grid-template-columns:minmax(136px,1fr) minmax(142px,1.08fr)!important;align-items:center!important;gap:6px!important;width:100%!important;max-width:none!important
        }
        .item-sales-live-page .item-sales-time-group:has(.custom-time-controls:not([hidden])) .item-sales-filter-pill{
          width:auto!important;min-width:0!important;max-width:none!important;padding-left:8px!important;padding-right:8px!important;gap:6px!important
        }
        .item-sales-live-page .item-sales-time-group:has(.custom-time-controls:not([hidden])) .item-sales-filter-pill svg{
          flex-basis:16px!important;width:16px!important;height:16px!important
        }
        .item-sales-live-page .item-sales-time-group:has(.custom-time-controls:not([hidden])) .system-select-button{
          min-width:0!important;padding-right:20px!important;font-size:.8rem!important
        }
        .item-sales-live-page .item-sales-time-group .custom-time-controls:not([hidden]){
          display:flex!important;align-items:center!important;gap:5px!important;width:auto!important;min-width:0!important;max-width:none!important
        }
        .item-sales-live-page .item-sales-time-group .custom-time-controls:not([hidden]) span{flex:0 0 auto!important;font-size:.72rem!important;line-height:1!important}
        .item-sales-live-page .item-sales-time-group .custom-time-controls:not([hidden]) .item-sales-time-select{
          flex:1 1 0!important;width:auto!important;min-width:58px!important;max-width:none!important;height:38px!important;min-height:38px!important;padding-left:8px!important;padding-right:20px!important;font-size:.78rem!important
        }
        .chart-area-card{padding:18px 24px 22px!important}
        .item-chart-wrap{margin-top:20px!important;padding:0!important}
        .chart-head{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;width:100%!important;min-height:0!important;margin-bottom:12px!important;padding:0!important}
        .chart-head h2{flex:1 1 auto!important;min-width:0!important;margin:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
        .chart-controls{flex:0 0 auto!important;width:auto!important;min-width:0!important;max-width:112px!important;margin-left:auto!important}
        .chart-controls select{font-size:.78rem!important;white-space:nowrap!important}
        .item-performance-limit select{font-size:.78rem!important;line-height:1.2!important;white-space:nowrap!important}
        .owner-page .item-sales-live-page .export-header,.manager-page .item-sales-live-page .export-header{align-items:center!important;flex-direction:row!important;gap:8px!important;min-height:50px!important;padding:10px 14px!important}
        .owner-page .item-sales-live-page .export-actions,.manager-page .item-sales-live-page .export-actions{display:flex!important;align-items:center!important;gap:8px!important;margin-left:auto!important;width:auto!important;min-width:0!important;flex:0 0 auto!important;flex-wrap:nowrap!important}
        .owner-page .item-sales-live-page .export-actions>* ,.manager-page .item-sales-live-page .export-actions>*{flex:0 0 auto!important}
        .owner-page .item-sales-live-page .export-select,.manager-page .item-sales-live-page .export-select,.owner-page .item-sales-live-page .export-actions>.system-export-wrapper,.manager-page .item-sales-live-page .export-actions>.system-export-wrapper,.owner-page .item-sales-live-page .system-export-wrapper .system-select-button,.manager-page .item-sales-live-page .system-export-wrapper .system-select-button{width:92px!important;min-width:92px!important;max-width:92px!important;height:34px!important;min-height:34px!important;font-size:.78rem!important}
        .owner-page .item-sales-live-page .fields-wrapper,.manager-page .item-sales-live-page .fields-wrapper{width:auto!important;max-width:100%!important}
        .owner-page .item-sales-live-page .fields-button,.manager-page .item-sales-live-page .fields-button{width:auto!important;min-width:132px!important;max-width:min(170px,calc(100vw - 28px))!important;height:34px!important;min-height:34px!important;justify-content:center!important;padding-left:11px!important;padding-right:28px!important;font-size:.74rem!important}
        .item-sales-live-page .fields-panel{left:auto!important;right:0!important;width:min(280px,calc(100vw - 28px))!important;max-width:min(280px,calc(100vw - 28px))!important}
        .owner-page .item-sales-live-page .table-footer,.manager-page .item-sales-live-page .table-footer{align-items:flex-start!important;flex-direction:column!important}.item-sales-live-page .pager{flex-wrap:wrap}
      }
      @media(max-width:420px){
        .item-sales-live-page .report-date-range-picker .date-popover{left:50%!important;transform:translateX(-50%)!important;width:calc(100vw - 20px)!important}
        .item-sales-live-page .report-date-range-picker .quick-ranges{grid-template-columns:repeat(2,minmax(0,1fr))!important;padding:10px!important}
        .item-sales-live-page .report-date-range-picker .manual-range{padding:11px!important}
        .item-sales-live-page .report-date-range-picker .manual-grid{grid-template-columns:1fr!important}
        .item-sales-live-page .report-date-range-picker .date-actions{justify-content:stretch!important}
        .item-sales-live-page .report-date-range-picker .date-actions button{flex:1 1 0!important;min-width:0!important}
        .item-sales-live-page .date-control,.item-sales-live-page .item-sales-filter-pill{font-size:.84rem!important;padding-left:10px!important;padding-right:10px!important}
      }
      @media(max-width:340px){
        .chart-head{gap:8px!important}
        .chart-controls{max-width:96px!important}
        .chart-controls select{font-size:.74rem!important;white-space:nowrap!important}
        .item-performance-limit select{font-size:.74rem!important;line-height:1.2!important;white-space:nowrap!important}
        .owner-page .item-sales-live-page .export-header,.manager-page .item-sales-live-page .export-header{gap:7px!important;padding-left:12px!important;padding-right:12px!important}
        .owner-page .item-sales-live-page .export-select,.manager-page .item-sales-live-page .export-select,.owner-page .item-sales-live-page .export-actions>.system-export-wrapper,.manager-page .item-sales-live-page .export-actions>.system-export-wrapper,.owner-page .item-sales-live-page .system-export-wrapper .system-select-button,.manager-page .item-sales-live-page .system-export-wrapper .system-select-button{width:84px!important;min-width:84px!important;max-width:84px!important}
        .owner-page .item-sales-live-page .fields-button,.manager-page .item-sales-live-page .fields-button{min-width:112px!important;max-width:112px!important;height:32px!important;min-height:32px!important;padding-left:7px!important;padding-right:20px!important;font-size:.64rem!important}
      }
      @media(max-width:760px){
        .owner-page .item-sales-live-page .export-header{
          display:grid!important;
          grid-template-columns:minmax(74px,1fr) 78px 112px!important;
          grid-template-areas:"title export fields"!important;
          align-items:center!important;
          gap:6px!important;
          min-height:50px!important;
          padding:10px 12px!important
        }
        .owner-page .item-sales-live-page .export-header h2{
          grid-area:title!important;
          min-width:0!important;
          margin:0!important;
          white-space:nowrap!important;
          overflow:hidden!important;
          text-overflow:ellipsis!important
        }
        .owner-page .item-sales-live-page .export-actions{
          display:contents!important;
          width:auto!important;
          min-width:0!important;
          margin:0!important
        }
        .owner-page .item-sales-live-page .export-actions>.export-select,
        .owner-page .item-sales-live-page .export-actions>.system-export-wrapper{
          grid-area:export!important;
          justify-self:end!important;
          width:78px!important;
          min-width:78px!important;
          max-width:78px!important
        }
        .owner-page .item-sales-live-page .export-select,
        .owner-page .item-sales-live-page .system-export-wrapper .system-select-button{
          width:78px!important;
          min-width:78px!important;
          max-width:78px!important;
          height:34px!important;
          min-height:34px!important;
          font-size:.74rem!important
        }
        .owner-page .item-sales-live-page .system-export-wrapper .system-select-button::after{
          right:10px!important;
          width:5px!important;
          height:5px!important;
          border-right-width:1.5px!important;
          border-bottom-width:1.5px!important
        }
        .owner-page .item-sales-live-page .fields-wrapper{
          grid-area:fields!important;
          justify-self:end!important;
          width:112px!important;
          min-width:112px!important;
          max-width:112px!important
        }
        .owner-page .item-sales-live-page .fields-button{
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
          white-space:nowrap!important
        }
        .owner-page .item-sales-live-page .fields-chevron{
          right:9px!important;
          width:5px!important;
          height:5px!important;
          border-right-width:1.5px!important;
          border-bottom-width:1.5px!important
        }
      }
      @media(max-width:340px){
        .owner-page .item-sales-live-page .export-header{
          grid-template-columns:minmax(64px,1fr) 70px 100px!important;
          gap:5px!important;
          padding-left:10px!important;
          padding-right:10px!important
        }
        .owner-page .item-sales-live-page .export-actions>.export-select,
        .owner-page .item-sales-live-page .export-actions>.system-export-wrapper,
        .owner-page .item-sales-live-page .export-select,
        .owner-page .item-sales-live-page .system-export-wrapper .system-select-button{
          width:70px!important;
          min-width:70px!important;
          max-width:70px!important
        }
        .owner-page .item-sales-live-page .fields-wrapper,
        .owner-page .item-sales-live-page .fields-button{
          width:100px!important;
          min-width:100px!important;
          max-width:100px!important
        }
        .owner-page .item-sales-live-page .fields-button{
          padding-left:5px!important;
          padding-right:16px!important;
          font-size:.58rem!important
        }
      }
    `;
    style.textContent += `
      .item-sales-live-page .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .item-sales-live-page .chart-head > .export-header,
      .item-sales-live-page .item-performance-title-context > .export-header { display: contents !important; }
      .owner-page.owner-page .report-page.item-sales-live-page .chart-head > .export-header > h2.report-main-heading { margin-left: -12px !important; }
      .owner-page.owner-page .report-page.item-sales-live-page > .export-panel > .export-header { padding-left: 12px !important; }
      .owner-page.owner-page .report-page.item-sales-live-page > .export-panel > .export-header > h2.report-main-heading { margin-left: 0 !important; }
      @media (min-width: 769px) {
        .owner-page .item-sales-live-page .chart-head,
        .manager-page .item-sales-live-page .chart-head {
          padding-right: 16px !important;
        }
        .owner-page .item-sales-live-page .chart-controls,
        .manager-page .item-sales-live-page .chart-controls {
          display: flex !important;
          flex: 0 0 auto !important;
          justify-content: flex-end !important;
          align-items: center !important;
          width: max-content !important;
          min-width: 0 !important;
          max-width: none !important;
          margin-left: auto !important;
        }
      }
      @media (min-width: 769px) {
        .owner-page.owner-page .report-page.item-sales-live-page .chart-head {
          padding-left: 16px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .chart-head > .export-header > h2.report-main-heading {
          margin-left: 0 !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .item-performance-header {
          margin-left: 0 !important;
          padding-left: 4px !important;
          padding-right: 16px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit {
          display: flex !important;
          justify-content: flex-end !important;
          align-items: center !important;
          gap: 5px !important;
          margin-left: auto !important;
          font-weight: 600 !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .item-ranking-card h3 {
          padding-left: 3px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page > .export-panel > .export-header {
          padding-left: 16px !important;
        }
      }
      @media (max-width: 420px) {
        .owner-page.owner-page .report-page.item-sales-live-page .chart-head {
          padding-left: 2px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .chart-head > .export-header > h2.report-main-heading {
          margin-left: 0 !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .item-performance-title-context > .export-header > h2.report-main-heading {
          margin-left: 14px !important;
        }
      }
      .owner-page.owner-page .report-page.item-sales-live-page .chart-controls select[data-chart-type],
      .manager-page.manager-page .report-page.item-sales-live-page .chart-controls select[data-chart-type],
      .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit],
      .manager-page.manager-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit] {
        height: 40px !important;
        min-height: 40px !important;
        box-sizing: border-box !important;
        padding: 0 28px 0 10px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        box-shadow: none !important;
        color: #20242a !important;
        font-weight: 700 !important;
        line-height: 1.2 !important;
        -webkit-appearance: none !important;
        appearance: none !important;
        background-color: #ffffff !important;
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
        background-repeat: no-repeat !important;
        background-position: right 18px center !important;
        background-size: 10px 6px !important;
      }
      .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit] option,
      .manager-page.manager-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit] option {
        font-weight: 700 !important;
      }
      .owner-page.owner-page .report-page.item-sales-live-page .chart-controls select[data-chart-type],
      .manager-page.manager-page .report-page.item-sales-live-page .chart-controls select[data-chart-type] {
        flex: 0 0 76px !important;
        width: 76px !important;
        min-width: 76px !important;
        max-width: 76px !important;
      }
      .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit],
      .manager-page.manager-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit] {
        flex: 0 0 88px !important;
        width: 88px !important;
        min-width: 88px !important;
        max-width: 88px !important;
        font-size: 0.88rem !important;
      }
      .item-sales-mobile-select-trigger[hidden] {
        display: none !important;
      }
      @media (max-width: 720px) {
        .owner-page.owner-page .report-page.item-sales-live-page .chart-controls select[data-chart-type],
        .manager-page.manager-page .report-page.item-sales-live-page .chart-controls select[data-chart-type],
        .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit],
        .manager-page.manager-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit] {
          font-size: 0.78rem !important;
        }
      }
      @media (max-width: 340px) {
        .owner-page.owner-page .report-page.item-sales-live-page .chart-controls select[data-chart-type],
        .manager-page.manager-page .report-page.item-sales-live-page .chart-controls select[data-chart-type],
        .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit],
        .manager-page.manager-page .report-page.item-sales-live-page .item-performance-limit select[data-item-performance-limit] {
          font-size: 0.74rem !important;
        }
      }
      .owner-page.owner-page .report-page.item-sales-live-page .item-sales-mobile-select-trigger,
      .manager-page.manager-page .report-page.item-sales-live-page .item-sales-mobile-select-trigger {
        position: relative !important;
        display: inline-flex !important;
        flex: 0 0 auto !important;
        align-items: center !important;
        justify-content: flex-start !important;
        box-sizing: border-box !important;
        min-width: 0 !important;
        height: 40px !important;
        min-height: 40px !important;
        padding: 0 28px 0 10px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        box-shadow: none !important;
        color: #20242a !important;
        background-color: #ffffff !important;
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
        background-repeat: no-repeat !important;
        background-position: right 18px center !important;
        background-size: 10px 6px !important;
        font: inherit !important;
        font-size: 0.78rem !important;
        font-weight: 700 !important;
        line-height: 1.2 !important;
        text-align: left !important;
        white-space: nowrap !important;
        cursor: pointer !important;
      }
      .owner-page.owner-page .report-page.item-sales-live-page .chart-controls > .item-sales-mobile-select-trigger,
      .manager-page.manager-page .report-page.item-sales-live-page .chart-controls > .item-sales-mobile-select-trigger {
        flex: 0 0 76px !important;
        width: 76px !important;
        min-width: 76px !important;
        max-width: 76px !important;
      }
      .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit .item-sales-mobile-select-trigger,
      .manager-page.manager-page .report-page.item-sales-live-page .item-performance-limit .item-sales-mobile-select-trigger {
        flex: 0 0 88px !important;
        width: 88px !important;
        min-width: 88px !important;
        max-width: 88px !important;
      }
      .owner-page.owner-page .report-page.item-sales-live-page .item-sales-mobile-select-native,
      .manager-page.manager-page .report-page.item-sales-live-page .item-sales-mobile-select-native {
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
      .item-sales-mobile-select-menu[hidden] {
        display: none !important;
      }
      .item-sales-mobile-select-menu {
        position: fixed !important;
        z-index: 30000 !important;
        display: grid !important;
        box-sizing: border-box !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        background: #ffffff !important;
        box-shadow: 0 4px 12px rgba(17, 24, 39, 0.14) !important;
        color: #20242a !important;
        font: inherit !important;
      }
      .item-sales-mobile-select-option {
        display: flex !important;
        align-items: center !important;
        box-sizing: border-box !important;
        min-width: 0 !important;
        min-height: 38px !important;
        padding: 0 10px !important;
        overflow: hidden !important;
        color: #20242a !important;
        background: #ffffff !important;
        font-size: 0.78rem !important;
        font-weight: 700 !important;
        line-height: 1.2 !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
        cursor: pointer !important;
      }
      .item-sales-mobile-select-option[aria-selected="true"],
      .item-sales-mobile-select-option:focus {
        outline: none !important;
        background: #f3f4f6 !important;
      }
      @media (max-width: 720px) {
        .item-sales-mobile-chart-type-menu,
        .item-sales-mobile-performance-limit-menu {
          width: 56px !important;
          max-width: min(56px, calc(100vw - 16px)) !important;
          padding: 2px 0 !important;
          border-radius: 6px !important;
        }
        .item-sales-mobile-chart-type-menu > .item-sales-mobile-select-option,
        .item-sales-mobile-performance-limit-menu > .item-sales-mobile-select-option {
          box-sizing: border-box !important;
          width: 100% !important;
          min-height: 26px !important;
          height: 26px !important;
          max-height: 26px !important;
          padding: 0 5px !important;
          font-size: 10.24px !important;
          line-height: 1.2 !important;
        }
      }
      @media (max-width: 340px) {
        .owner-page.owner-page .report-page.item-sales-live-page .item-sales-mobile-select-trigger,
        .manager-page.manager-page .report-page.item-sales-live-page .item-sales-mobile-select-trigger,
        .item-sales-mobile-select-option {
          font-size: 0.74rem !important;
        }
      }
      @media (max-width: 720px) {
        .owner-page.owner-page .report-page.item-sales-live-page .chart-controls > .item-sales-mobile-select-trigger,
        .manager-page.manager-page .report-page.item-sales-live-page .chart-controls > .item-sales-mobile-select-trigger,
        .owner-page.owner-page .report-page.item-sales-live-page .item-performance-limit > .item-sales-mobile-select-trigger,
        .manager-page.manager-page .report-page.item-sales-live-page .item-performance-limit > .item-sales-mobile-select-trigger {
          box-sizing: border-box !important;
          flex: 0 0 56px !important;
          width: 56px !important;
          min-width: 56px !important;
          max-width: 56px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 16px 0 6px !important;
          background-position: right 7px center !important;
          background-size: 8px 5px !important;
          font-size: 10.24px !important;
          line-height: 1.2 !important;
        }
      }
      @media (max-width: 720px) {
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .export-actions > .system-export-wrapper {
          flex: 0 0 62px !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          transform: translateX(-8px) !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          box-sizing: border-box !important;
          flex: 0 0 62px !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 16px 0 7px !important;
          font-size: 10.24px !important;
          line-height: 1.2 !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after {
          right: 9px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .fields-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .fields-wrapper {
          flex: 0 0 116px !important;
          width: 116px !important;
          min-width: 116px !important;
          max-width: 116px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .fields-button,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .fields-button {
          box-sizing: border-box !important;
          display: inline-flex !important;
          flex: 0 0 116px !important;
          width: 116px !important;
          min-width: 116px !important;
          max-width: 116px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 18px 0 7px !important;
          font-size: 10.24px !important;
          line-height: 1.2 !important;
          white-space: nowrap !important;
        }
        #item-sales-fields-button {
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .fields-chevron,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel .export-header:has(.export-actions) .fields-chevron {
          right: 8px !important;
        }
      }
      @media (min-width: 320px) and (max-width: 480px) {
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions),
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) {
          grid-template-columns: minmax(0, 1fr) 62px 116px !important;
          grid-template-areas: "title export fields" !important;
          column-gap: 12px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) > h2,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) > h2 {
          grid-area: title !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) > .export-actions,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) > .export-actions {
          display: contents !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper {
          box-sizing: border-box !important;
          grid-area: export !important;
          justify-self: start !important;
          flex: 0 0 62px !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          transform: none !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          box-sizing: border-box !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 17px 0 7px !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
          border-radius: 6px !important;
          border-color: #d8dde3 !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 10px center !important;
          background-size: 8px 5px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after {
          display: none !important;
          content: none !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu {
          box-sizing: border-box !important;
          top: 32px !important;
          left: -1px !important;
          width: 56px !important;
          min-width: 56px !important;
          max-width: calc(100vw - 16px) !important;
          max-height: calc(100vh - 16px) !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu > .system-select-option,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu > .system-select-option {
          box-sizing: border-box !important;
          width: 100% !important;
          min-height: 26px !important;
          height: 26px !important;
          max-height: 26px !important;
          padding: 0 5px !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper {
          box-sizing: border-box !important;
          grid-area: fields !important;
          justify-self: end !important;
          width: 116px !important;
          min-width: 116px !important;
          max-width: 116px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-button,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-button {
          box-sizing: border-box !important;
          display: inline-flex !important;
          justify-content: flex-start !important;
          width: 116px !important;
          min-width: 116px !important;
          max-width: 116px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 18px 0 7px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          border-color: #d8dde3 !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
          white-space: nowrap !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-chevron,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-chevron {
          right: 9px !important;
          width: 5px !important;
          height: 5px !important;
          border-right: 1px solid #20242a !important;
          border-bottom: 1px solid #20242a !important;
          transform: translateY(-78%) rotate(45deg) !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-panel,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-panel {
          box-sizing: border-box !important;
          right: 0 !important;
          left: auto !important;
          top: calc(100% + 8px) !important;
          width: min(190px, calc(100vw - 24px)) !important;
          max-width: min(190px, calc(100vw - 24px)) !important;
          max-height: var(--fields-mobile-menu-max-height, min(220px, calc(100vh - 24px))) !important;
          padding: 10px !important;
          gap: 6px !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          border-radius: 6px !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .fields-panel-title,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .fields-panel-title {
          min-width: 0 !important;
          margin: 0 0 2px !important;
          color: #20242a !important;
          font-size: 0.84rem !important;
          line-height: 1.25 !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option {
          box-sizing: border-box !important;
          display: flex !important;
          align-items: center !important;
          gap: 10px !important;
          width: 100% !important;
          min-width: 0 !important;
          min-height: 32px !important;
          margin: 0 !important;
          padding: 5px 8px !important;
          border-radius: 4px !important;
          background: #fff !important;
          font-size: 0.86rem !important;
          line-height: 1.25 !important;
          white-space: normal !important;
        }
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option > input,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option > input {
          flex: 0 0 16px !important;
          margin: 0 !important;
        }
      }
      @media (min-width: 320px) and (max-width: 340px) {
        .owner-page.owner-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions),
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) {
          grid-template-areas: "title title title" ". export fields" "search search search" !important;
        }
      }
      @media (min-width: 769px) and (max-width: 1024px) {
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) > .export-actions {
          gap: 10px !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .export-select {
          box-sizing: border-box !important;
          flex: 0 0 108px !important;
          width: 108px !important;
          min-width: 108px !important;
          max-width: 108px !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .export-select,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          box-sizing: border-box !important;
          flex: 0 0 108px !important;
          width: 108px !important;
          min-width: 108px !important;
          max-width: 108px !important;
          height: 38px !important;
          min-height: 38px !important;
          max-height: 38px !important;
          font-size: 0.88rem !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .fields-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .fields-wrapper > .fields-button {
          box-sizing: border-box !important;
          flex: 0 0 180px !important;
          width: 180px !important;
          min-width: 180px !important;
          max-width: 180px !important;
          height: 38px !important;
          min-height: 38px !important;
          max-height: 38px !important;
          font-size: 0.88rem !important;
          line-height: 1.2 !important;
        }
      }
      @media (min-width: 481px) and (max-width: 768px) {
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) 78px 132px !important;
          grid-template-areas: "title export fields" !important;
          align-items: center !important;
          column-gap: 7px !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) > h2 {
          grid-area: title !important;
          min-width: 0 !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) > .export-actions {
          display: contents !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .export-select {
          box-sizing: border-box !important;
          grid-area: export !important;
          justify-self: end !important;
          flex: 0 0 78px !important;
          width: 78px !important;
          min-width: 78px !important;
          max-width: 78px !important;
          transform: none !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .export-select,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          box-sizing: border-box !important;
          flex: 0 0 78px !important;
          width: 78px !important;
          min-width: 78px !important;
          max-width: 78px !important;
          height: 34px !important;
          min-height: 34px !important;
          max-height: 34px !important;
          font-size: 0.74rem !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .fields-wrapper,
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .fields-wrapper > .fields-button {
          box-sizing: border-box !important;
          grid-area: fields !important;
          justify-self: end !important;
          flex: 0 0 132px !important;
          width: 132px !important;
          min-width: 132px !important;
          max-width: 132px !important;
          height: 34px !important;
          min-height: 34px !important;
          max-height: 34px !important;
          padding: 0 18px 0 8px !important;
          font-size: 0.74rem !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .fields-wrapper {
          padding: 0 !important;
        }
      }
      @media (min-width: 481px) and (max-width: 1024px) {
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .fields-button {
          border-radius: 6px !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          background-image: none !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after {
          content: "" !important;
          display: block !important;
          position: absolute !important;
          top: 50% !important;
          right: 15px !important;
          box-sizing: border-box !important;
          width: 9px !important;
          height: 9px !important;
          border-right: 2px solid currentColor !important;
          border-bottom: 2px solid currentColor !important;
          border-right-color: #222 !important;
          border-bottom-color: #222 !important;
          background: none !important;
          transform: translateY(-65%) rotate(45deg) !important;
        }
      }
      @media (min-width: 481px) and (max-width: 720px) {
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after {
          right: 8px !important;
          top: 50% !important;
          width: 6px !important;
          height: 6px !important;
          border-right-width: 1px !important;
          border-bottom-width: 1px !important;
        }
      }
      @media (max-width: 480px) {
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button {
          background-image: none !important;
        }
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after {
          content: "" !important;
          display: block !important;
          position: absolute !important;
          top: 50% !important;
          right: 9px !important;
          box-sizing: border-box !important;
          width: 5px !important;
          height: 5px !important;
          border-right: 1px solid #20242a !important;
          border-bottom: 1px solid #20242a !important;
          background: none !important;
          transform: translateY(-78%) rotate(45deg) !important;
        }
      }
      @media (max-width: 319px) {
        .manager-page.manager-page .report-page.item-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-button::after {
          right: 8px !important;
          width: 6px !important;
          height: 6px !important;
          border-right-color: #222 !important;
          border-bottom-color: #222 !important;
          transform: translateY(-65%) rotate(45deg) !important;
        }
      }
      .item-sales-live-page .item-sales-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
    `;
    document.head.appendChild(style);
  }
})();
