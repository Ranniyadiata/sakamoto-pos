(function () {
  const columns = [
    ["employeeName", "Cashier Name"],
    ["branchName", "Branch"],
    ["receipts", "Receipts"],
    ["grossSales", "Gross Sales"],
    ["discounts", "Discounts"],
    ["refunds", "Refunds"],
    ["netSales", "Net Sales"],
    ["averageSale", "Average Sale"]
  ];

  document.addEventListener("DOMContentLoaded", function () {
    if (!/sales-by-employee/i.test(window.location.pathname)) return;
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;
    renderReport(page);
  });

  function renderReport(page) {
    const defaultRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    const ownerPage = page.classList.contains("owner-page");
    const storeFilterId = ownerPage ? "store-filter" : "employee-sales-store-filter";

    injectEmployeeSalesStyles();
    page.classList.add("manager-report-wide-page");

    page._employeeCurrentPage = 1;
    page._employeeRowsPerPage = 10;
    page._employeeSalesRows = [];
    page._employeeFilteredRows = [];
    page._employeeSearchQuery = "";
    page._employeeSummaryCount = 5;
    page._employeeRequestId = 0;

    page.innerHTML = `
      <section class="report-page employee-sales-live-page">
        <div class="report-toolbar employee-sales-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("employee-sales")}
          <label class="filter-control" for="${storeFilterId}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
            <select class="filter-select" id="${storeFilterId}" data-store-filter data-page-managed-store-filter="true" data-keep-single-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true">
              <option value="">All Branches</option>
            </select>
          </label>
          <label class="filter-control" for="employee-filter">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
            <select class="filter-select" id="employee-filter" data-employee-filter aria-label="Cashier filter" data-menu-skip-selected="true">
              <option value="">All Cashiers</option>
            </select>
          </label>
        </div>

        <section class="employee-performance" aria-label="Cashier Performance">
          <header class="employee-performance-header">
            <div id="employee-performance-title-context" class="export-header employee-performance-title-context">
              <h2 class="report-main-heading">Cashier Performance</h2>
              <div class="export-actions">
                <div class="employee-performance-limit">
                  <span>Show:</span>
                  <select id="employee-summary-count" aria-label="Number of cashiers in each ranking">
                    <option value="5" selected>Top 5</option>
                    <option value="10">Top 10</option>
                  </select>
                </div>
              </div>
            </div>
          </header>
          <div class="employee-performance-grid">
            <section class="employee-ranking-card employee-ranking-best" aria-labelledby="employee-top-title">
              <h3 id="employee-top-title">Top 5 Cashiers</h3>
              <div class="employee-ranking-table-wrap">
                <table class="employee-ranking-table keep-table">
                  <thead>
                    <tr><th scope="col">Rank</th><th scope="col">Cashier</th><th scope="col">Net Sales</th><th scope="col">Share of Total</th></tr>
                  </thead>
                  <tbody data-top-sellers-body>
                    <tr><td colspan="4">Loading cashier performance...</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
            <section class="employee-ranking-card employee-ranking-attention" aria-labelledby="employee-attention-title">
              <h3 id="employee-attention-title">Needs Attention</h3>
              <div class="employee-ranking-table-wrap">
                <table class="employee-ranking-table keep-table">
                  <thead>
                    <tr><th scope="col">Rank</th><th scope="col">Cashier</th><th scope="col">Net Sales</th><th scope="col">Share of Total</th></tr>
                  </thead>
                  <tbody data-needs-attention-body>
                    <tr><td colspan="4">Loading cashier performance...</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </section>

        <section class="export-panel">
          <div class="export-header employee-sales-table-header">
            <h2 class="report-table-heading report-main-heading">Sales by Cashier</h2>
            <div class="export-actions">
              <label class="search-field employee-sales-search" for="employee-sales-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="employee-sales-search" type="search" data-employee-search placeholder="Search cashier..." autocomplete="off">
              </label>
              <select class="export-select" data-export>
                <option value="">Export</option>
                <option value="excel">Excel</option>
                <option value="pdf">PDF</option>
              </select>
            </div>
          </div>

          <div class="table-wrap">
            <table class="report-table employee-sales-table">
              <thead>
                <tr>${columns.map(c => `<th>${c[1]}</th>`).join("")}</tr>
              </thead>
              <tbody data-report-body>
                <tr class="empty-row">
                  <td colspan="8">Loading cashier sales...</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="table-footer">
            <div class="pager">
              <button type="button" data-prev>Previous</button>
              <button type="button" data-next>Next</button>
              <span>Page:</span>
              <input type="number" min="1" value="1" class="small-input" data-page-input>
            </div>
            <div class="table-settings">
              <span>Rows per page:</span>
              <select class="rows-select" data-rows-select>
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </div>
          </div>
        </section>
      </section>`;

    bindPagination(page);
    bindSearch(page);
    page.querySelector("#employee-summary-count").addEventListener("change", function (event) {
      page._employeeSummaryCount = Number(event.target.value) || 5;
      page._employeeCurrentPage = 1;
      loadReport(page);
    });
    bindMobileSummaryCount(page);
    page.querySelector("[data-store-filter]").addEventListener("change", function () {
      page._employeeCurrentPage = 1;
      loadReport(page);
    });
    const employeeFilter = page.querySelector("[data-employee-filter]");
    if (employeeFilter) {
      employeeFilter.addEventListener("change", function () {
        page._employeeCurrentPage = 1;
        loadReport(page);
      });
    }

    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: defaultRange[0],
      endDate: defaultRange[1],
      activePreset: "",
      onApply: function () {
        page._employeeCurrentPage = 1;
        loadReport(page);
      }
    });

    page.querySelector("[data-export]").addEventListener("change", function (event) {
      const rows = page._employeeFilteredRows || [];
      if (event.target.value === "excel") exportExcel(rows);
      if (event.target.value === "pdf") exportPdf(page, rows);
      event.target.value = "";
    });

    loadReport(page);
  }

  function bindMobileSummaryCount(page) {
    const select = page.querySelector("#employee-summary-count");
    const mobile = window.matchMedia("(max-width: 720px)");
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "employee-mobile-summary-trigger";
    trigger.id = "employee-mobile-summary-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-controls", "employee-mobile-summary-menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", select.getAttribute("aria-label"));
    const value = document.createElement("span");
    trigger.appendChild(value);
    select.insertAdjacentElement("afterend", trigger);

    const menu = document.createElement("div");
    menu.className = "employee-mobile-summary-menu";
    menu.id = "employee-mobile-summary-menu";
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", select.getAttribute("aria-label"));
    menu.hidden = true;
    document.body.appendChild(menu);
    let open = false;

    function sync() {
      const selected = select.options[select.selectedIndex];
      value.textContent = selected ? selected.textContent.trim() : "";
      trigger.setAttribute("aria-label", select.getAttribute("aria-label") + ": " + value.textContent);
      Array.from(menu.children).forEach(function (optionButton) {
        const isSelected = optionButton.dataset.value === select.value;
        optionButton.setAttribute("aria-selected", String(isSelected));
        if (isSelected) trigger.setAttribute("aria-activedescendant", optionButton.id);
      });
    }

    function close(returnFocus) {
      if (!open) return;
      open = false;
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (returnFocus) trigger.focus();
    }

    function positionMenu() {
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

    function renderOptions() {
      menu.replaceChildren();
      Array.from(select.options).forEach(function (option, index) {
        if (option.disabled || option.hidden) return;
        const optionButton = document.createElement("div");
        optionButton.className = "employee-mobile-summary-option";
        optionButton.id = "employee-mobile-summary-option-" + index;
        optionButton.setAttribute("role", "option");
        optionButton.setAttribute("tabindex", "-1");
        optionButton.dataset.value = option.value;
        optionButton.textContent = option.textContent.trim();
        optionButton.addEventListener("click", function () {
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          close(true);
        });
        optionButton.addEventListener("keydown", function (event) {
          const options = Array.from(menu.children);
          const currentIndex = options.indexOf(optionButton);
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const delta = event.key === "ArrowDown" ? 1 : -1;
            options[(currentIndex + delta + options.length) % options.length].focus();
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            options[event.key === "Home" ? 0 : options.length - 1].focus();
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            optionButton.click();
          } else if (event.key === "Escape") {
            event.preventDefault();
            close(true);
          }
        });
        menu.appendChild(optionButton);
      });
      sync();
    }

    function showMenu(focusSelected) {
      if (!mobile.matches) return;
      if (open) {
        if (focusSelected) {
          const selectedOption = Array.from(menu.children).find(function (optionButton) {
            return optionButton.dataset.value === select.value;
          });
          if (selectedOption) selectedOption.focus({ preventScroll: true });
        }
        return;
      }
      renderOptions();
      open = true;
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      positionMenu();
      const selected = Array.from(menu.children).find(function (optionButton) {
        return optionButton.dataset.value === select.value;
      });
      if (focusSelected && selected) selected.focus({ preventScroll: true });
    }

    function updateMode() {
      if (mobile.matches) {
        select.classList.add("employee-mobile-summary-native");
        select.setAttribute("aria-hidden", "true");
        select.tabIndex = -1;
        trigger.hidden = false;
      } else {
        close(false);
        select.classList.remove("employee-mobile-summary-native");
        select.removeAttribute("aria-hidden");
        select.removeAttribute("tabindex");
        trigger.hidden = true;
      }
    }

    trigger.addEventListener("click", function (event) {
      event.preventDefault();
      if (open) close(false);
      else showMenu(false);
    });
    trigger.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        showMenu(true);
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
    });
    window.addEventListener("scroll", function () {
      if (open) close(false);
    }, true);
    if (mobile.addEventListener) mobile.addEventListener("change", updateMode);
    else mobile.addListener(updateMode);
    updateMode();
    sync();
  }

  function injectEmployeeSalesStyles() {
    if (document.getElementById("employee-sales-wide-styles")) return;

    const style = document.createElement("style");
    style.id = "employee-sales-wide-styles";
    style.textContent = `
      .owner-page.manager-report-wide-page,
      .manager-page.manager-report-wide-page {
        width: 100% !important;
        max-width: none !important;
        margin: 0 !important;
      }

      .employee-sales-live-page {
        width: 100% !important;
        max-width: none !important;
        min-width: 0 !important;
        margin: 0 !important;
      }

      .employee-sales-live-page > *,
      .employee-sales-live-page .export-panel {
        width: 100% !important;
        max-width: none !important;
        min-width: 0 !important;
      }

      .employee-sales-live-page .employee-performance {
        width: 100% !important;
        min-width: 0 !important;
        padding: 12px !important;
        border: 1px solid #e1e4e8 !important;
        border-radius: 10px !important;
        background: #fff !important;
      }

      .employee-sales-live-page .employee-performance-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 12px !important;
        margin-bottom: 10px !important;
      }

      .employee-sales-live-page #employee-performance-title-context {
        display: contents !important;
      }

      .employee-sales-live-page .employee-performance-limit {
        display: inline-flex !important;
        align-items: center !important;
        gap: 8px !important;
        color: #20242a !important;
        font-size: 0.84rem !important;
        font-weight: 600 !important;
        white-space: nowrap !important;
      }

      .employee-sales-live-page .employee-performance-limit select {
        width: 82px !important;
        min-width: 0 !important;
        max-width: 82px !important;
        min-height: 36px !important;
        padding: 0 24px 0 8px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        box-shadow: 0 1px 2px rgba(17, 24, 39, 0.06) !important;
        background: #fff !important;
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
        background-repeat: no-repeat !important;
        background-position: right 10px center !important;
        background-size: 10px 6px !important;
        -webkit-appearance: none !important;
        appearance: none !important;
        color: #20242a !important;
        font: inherit !important;
        font-size: 0.88rem !important;
        font-weight: 600 !important;
      }

      @media (max-width: 768px) {
        .owner-page .employee-sales-live-page .employee-performance-limit select,
        .manager-page .employee-sales-live-page .employee-performance-limit select {
          font-size: 0.58rem !important;
          font-weight: 750 !important;
        }
      }

      .employee-sales-live-page .employee-performance-grid {
        display: flex !important;
        flex-direction: column !important;
        gap: 10px !important;
      }

      .employee-sales-live-page .employee-ranking-card {
        width: 100% !important;
        min-width: 0 !important;
        overflow: hidden !important;
        border: 1px solid #e1e4e8 !important;
        border-radius: 8px !important;
        background: #fff !important;
      }

      .employee-sales-live-page .employee-ranking-best {
        border-color: #e1e4e8 !important;
      }

      .employee-sales-live-page .employee-ranking-attention {
        border-top-width: 2px !important;
        border-color: #f5d879 !important;
      }

      .employee-sales-live-page .employee-ranking-card h3 {
        margin: 0 !important;
        padding: 11px 13px !important;
        color: #20242a !important;
        font-size: 0.94rem !important;
        font-weight: 700 !important;
      }

      .employee-sales-live-page .employee-ranking-best h3 {
        background: #fff !important;
      }

      .employee-sales-live-page .employee-ranking-attention h3 {
        background: #fff !important;
        color: #854500 !important;
      }

      .employee-sales-live-page .employee-ranking-table-wrap {
        width: 100% !important;
        overflow-x: auto !important;
        overflow-y: hidden !important;
        -webkit-overflow-scrolling: touch !important;
      }

      .employee-sales-live-page .employee-ranking-table {
        width: 100% !important;
        min-width: 760px !important;
        border-collapse: collapse !important;
        table-layout: auto !important;
      }

      .employee-sales-live-page .employee-ranking-table th,
      .employee-sales-live-page .employee-ranking-table td {
        padding: 8px 10px !important;
        border-top: 1px solid #e6e8eb !important;
        text-align: left !important;
        vertical-align: middle !important;
      }

      .employee-sales-live-page .employee-ranking-table tbody td {
        padding-top: 13px !important;
        padding-bottom: 13px !important;
      }

      .employee-sales-live-page .employee-ranking-table thead th {
        background: #fff1f3 !important;
        color: #d7193f !important;
        font-size: 0.78rem !important;
        font-weight: 700 !important;
        white-space: nowrap !important;
      }

      .employee-sales-live-page .employee-ranking-attention .employee-ranking-table thead th {
        background: #fff9e8 !important;
        color: #854500 !important;
      }

      .employee-sales-live-page .employee-ranking-table th:first-child,
      .employee-sales-live-page .employee-ranking-table td:first-child {
        width: 72px !important;
        color: #7b838d !important;
        white-space: nowrap !important;
      }

      .employee-sales-live-page .employee-ranking-table th:nth-child(2) {
        width: 34% !important;
      }

      .employee-sales-live-page .employee-ranking-table td:nth-child(2) {
        color: #222 !important;
        font-family: inherit !important;
        font-size: inherit !important;
        font-weight: 700 !important;
        line-height: 1.45 !important;
        letter-spacing: normal !important;
      }

      .employee-sales-live-page .employee-ranking-branch {
        display: block !important;
        margin-top: 2px !important;
        color: #667085 !important;
        font-size: .8333em !important;
        font-weight: 400 !important;
        line-height: 1.45 !important;
      }

      .employee-sales-live-page .employee-ranking-table th:nth-child(3),
      .employee-sales-live-page .employee-ranking-table td:nth-child(3) {
        width: 130px !important;
        text-align: right !important;
        white-space: nowrap !important;
      }

      .employee-sales-live-page .employee-ranking-table td:nth-child(3) {
        color: #222 !important;
        font-family: inherit !important;
        font-size: inherit !important;
        font-weight: 700 !important;
        line-height: 1.45 !important;
        letter-spacing: normal !important;
      }

      .employee-sales-live-page .employee-ranking-rank {
        display: inline-grid !important;
        place-items: center !important;
        width: 22px !important;
        height: 22px !important;
        margin-right: 9px !important;
        border-radius: 50% !important;
        background: #eef1f4 !important;
        color: #222 !important;
        font-family: inherit !important;
        font-size: .75rem !important;
        font-weight: 800 !important;
        line-height: 1.45 !important;
        letter-spacing: normal !important;
        vertical-align: middle !important;
      }

      .employee-sales-live-page .employee-ranking-share {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
      }

      .employee-sales-live-page .employee-ranking-progress {
        flex: 1 1 auto !important;
        min-width: 40px !important;
        height: 8px !important;
        overflow: hidden !important;
        border-radius: 999px !important;
        background: #f0f1f3 !important;
      }

      .employee-sales-live-page .employee-ranking-progress-bar {
        height: 100% !important;
        border-radius: inherit !important;
      }

      .employee-sales-live-page .employee-ranking-best .employee-ranking-progress-bar {
        background: #e31937 !important;
      }

      .employee-sales-live-page .employee-ranking-attention .employee-ranking-progress-bar {
        background: #f5a623 !important;
      }

      .employee-sales-live-page .employee-ranking-table tr.rank-tone-green .employee-ranking-progress-bar {
        background: #16a34a !important;
      }

      .employee-sales-live-page .employee-ranking-table tr.rank-tone-light-green .employee-ranking-progress-bar {
        background: #84cc16 !important;
      }

      .employee-sales-live-page .employee-ranking-table tr.rank-tone-amber .employee-ranking-progress-bar {
        background: #eab308 !important;
      }

      .employee-sales-live-page .employee-ranking-table tr.rank-tone-orange .employee-ranking-progress-bar {
        background: #f97316 !important;
      }

      .employee-sales-live-page .employee-ranking-table tr.rank-tone-red .employee-ranking-progress-bar {
        background: #dc2626 !important;
      }

      .employee-sales-live-page .employee-ranking-percent {
        flex: 0 0 42px !important;
        color: #667085 !important;
        font-size: .8333em !important;
        font-weight: 400 !important;
        line-height: 1.45 !important;
        text-align: right !important;
        white-space: nowrap !important;
      }

      .owner-page.owner-page.owner-page .employee-sales-live-page .employee-ranking-table tbody td,
      .manager-page.manager-page.manager-page .employee-sales-live-page .employee-ranking-table tbody td {
        font-family: inherit !important;
        font-size: .875rem !important;
        line-height: 1.45 !important;
        letter-spacing: normal !important;
      }

      .owner-page.owner-page.owner-page .employee-sales-live-page .employee-ranking-table tbody td:nth-child(2),
      .owner-page.owner-page.owner-page .employee-sales-live-page .employee-ranking-table tbody td:nth-child(3),
      .manager-page.manager-page.manager-page .employee-sales-live-page .employee-ranking-table tbody td:nth-child(2),
      .manager-page.manager-page.manager-page .employee-sales-live-page .employee-ranking-table tbody td:nth-child(3) {
        color: #222 !important;
        font-weight: 700 !important;
      }

      .owner-page.owner-page.owner-page .employee-sales-live-page .employee-ranking-table tbody td .employee-ranking-rank,
      .manager-page.manager-page.manager-page .employee-sales-live-page .employee-ranking-table tbody td .employee-ranking-rank {
        font-family: inherit !important;
        font-size: .75rem !important;
        font-weight: 800 !important;
        line-height: 1.45 !important;
        letter-spacing: normal !important;
      }

      .owner-page.owner-page.owner-page .employee-sales-live-page .employee-ranking-table tbody td .employee-ranking-branch,
      .manager-page.manager-page.manager-page .employee-sales-live-page .employee-ranking-table tbody td .employee-ranking-branch {
        color: #667085 !important;
        font-size: .8333em !important;
        font-weight: 400 !important;
        line-height: 1.45 !important;
      }

      .owner-page.owner-page.owner-page .employee-sales-live-page .employee-ranking-table tbody td .employee-ranking-percent,
      .manager-page.manager-page.manager-page .employee-sales-live-page .employee-ranking-table tbody td .employee-ranking-percent {
        color: #667085 !important;
        font-size: .8333em !important;
        font-weight: 400 !important;
        line-height: 1.45 !important;
      }

      .employee-sales-live-page .employee-no-sales {
        display: inline-block !important;
        padding: 3px 8px !important;
        border-radius: 999px !important;
        background: #fff !important;
        border: 1px solid #f5d879 !important;
        color: #854500 !important;
        font-size: 0.73rem !important;
        font-weight: 600 !important;
        white-space: nowrap !important;
      }

      .employee-sales-live-page .export-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 16px !important;
        min-height: 62px !important;
        padding: 10px 16px !important;
      }

      .employee-sales-live-page .employee-sales-table-header h2 {
        flex: 0 0 auto !important;
        margin: 0 !important;
        text-transform: none !important;
        white-space: nowrap !important;
      }

      .employee-sales-live-page .export-actions {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-end !important;
        flex: 1 1 auto !important;
        gap: 10px !important;
        margin-left: auto !important;
        min-width: 0 !important;
      }

      .employee-sales-live-page .employee-sales-search {
        display: inline-flex !important;
        align-items: center !important;
        flex: 0 1 320px !important;
        width: 320px !important;
        min-width: 220px !important;
        max-width: 420px !important;
        height: 38px !important;
        min-height: 38px !important;
        gap: 9px !important;
        padding: 0 12px !important;
        box-sizing: border-box !important;
      }

      .employee-sales-live-page .employee-sales-search svg {
        width: 18px !important;
        height: 18px !important;
        flex: 0 0 18px !important;
        fill: none !important;
        stroke: currentColor !important;
        stroke-width: 2 !important;
        stroke-linecap: round !important;
        stroke-linejoin: round !important;
      }

      .employee-sales-live-page .employee-sales-search input {
        width: 100% !important;
        min-width: 0 !important;
        height: 36px !important;
        border: 0 !important;
        outline: 0 !important;
        background: transparent !important;
        font: inherit !important;
      }

      .employee-sales-live-page .export-select {
        flex: 0 0 auto !important;
      }

      .employee-sales-live-page .employee-sales-toolbar > .filter-control {
        box-sizing: border-box !important;
        width: fit-content !important;
        min-width: 0 !important;
        max-width: 100% !important;
      }

      .employee-sales-live-page .employee-sales-toolbar > .filter-control > .filter-select,
      .employee-sales-live-page .employee-sales-toolbar > .filter-control > .system-select-button {
        min-width: 0 !important;
        max-width: 100% !important;
      }

      .employee-sales-live-page .table-wrap {
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
        overflow-x: auto !important;
        -webkit-overflow-scrolling: touch !important;
      }

      .owner-page .employee-sales-live-page .employee-sales-table,
      .manager-page .employee-sales-live-page .employee-sales-table {
        width: 100% !important;
        min-width: 1180px !important;
        table-layout: auto !important;
      }

      @media (min-width: 761px) and (max-width: 900px) {
        .owner-page .employee-sales-live-page .export-header,
        .manager-page .employee-sales-live-page .export-header {
          align-items: center !important;
          flex-direction: row !important;
          flex-wrap: nowrap !important;
        }

        .owner-page .employee-sales-live-page .export-actions,
        .manager-page .employee-sales-live-page .export-actions {
          display: flex !important;
          width: auto !important;
          flex: 1 1 auto !important;
          flex-wrap: nowrap !important;
          justify-content: flex-end !important;
          margin-left: auto !important;
        }

        .owner-page .employee-sales-live-page .export-actions .employee-sales-search,
        .manager-page .employee-sales-live-page .export-actions .employee-sales-search {
          flex: 0 1 300px !important;
          width: min(300px, 32vw) !important;
          min-width: 240px !important;
          max-width: 300px !important;
          height: 38px !important;
          min-height: 38px !important;
        }
      }

      @media (max-width: 760px) {
        .owner-page.manager-report-wide-page,
        .manager-page.manager-report-wide-page {
          max-width: 100% !important;
        }

        .employee-sales-live-page .employee-performance {
          padding: 12px !important;
        }

        .owner-page .employee-sales-live-page .employee-sales-table,
        .manager-page .employee-sales-live-page .employee-sales-table {
          min-width: 980px !important;
        }

        .employee-sales-live-page .export-header {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) 88px !important;
          grid-template-areas:
            "title export"
            "search search" !important;
          width: 100% !important;
          min-height: 0 !important;
          align-items: center !important;
          gap: 10px 8px !important;
          padding: 12px !important;
        }

        .employee-sales-live-page .employee-sales-table-header h2 {
          grid-area: title !important;
          min-width: 0 !important;
          font-size: 0.86rem !important;
          line-height: 1.2 !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }

        .employee-sales-live-page .export-actions {
          display: contents !important;
        }

        .owner-page .employee-sales-live-page .export-actions > .employee-sales-search,
        .manager-page .employee-sales-live-page .export-actions > .employee-sales-search {
          grid-area: search !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }

        .employee-sales-live-page .export-actions > .export-select,
        .employee-sales-live-page .export-actions > .system-export-wrapper {
          grid-area: export !important;
          justify-self: end !important;
          width: 88px !important;
          min-width: 88px !important;
          max-width: 88px !important;
        }

        .employee-sales-live-page .export-select,
        .employee-sales-live-page .system-export-wrapper .system-select-button {
          width: 88px !important;
          min-width: 88px !important;
          max-width: 88px !important;
          height: 34px !important;
          min-height: 34px !important;
          font-size: 0.74rem !important;
        }

        .employee-sales-live-page .system-export-wrapper .system-select-button {
          padding: 0 24px 0 10px !important;
        }

        .employee-sales-live-page .system-export-wrapper .system-select-button::after {
          right: 10px !important;
          width: 6px !important;
          height: 6px !important;
        }

        .employee-sales-live-page .employee-sales-toolbar,
        .employee-sales-live-page .employee-sales-toolbar .report-date-range-picker,
        .employee-sales-live-page .employee-sales-toolbar .date-control,
        .employee-sales-live-page .employee-sales-toolbar > .filter-control {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }

        .employee-sales-live-page .employee-sales-toolbar > .filter-control {
          justify-content: flex-start !important;
        }

        .employee-sales-live-page .employee-sales-toolbar > .filter-control > .filter-select,
        .employee-sales-live-page .employee-sales-toolbar > .filter-control > .system-select-button {
          flex: 1 1 auto !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }
      }`;
    style.textContent += `
      .employee-sales-live-page .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .employee-sales-live-page .export-header h2 { color: #171717 !important; }
      .employee-sales-live-page .employee-sales-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
      @media (max-width: 420px) {
        .owner-page.owner-page .employee-sales-live-page .employee-performance-header,
        .manager-page.manager-page .employee-sales-live-page .employee-performance-header {
          padding-left: 14px !important;
        }
      }
      @media (min-width: 761px) {
        .owner-page.owner-page .employee-sales-live-page .employee-performance-header,
        .manager-page.manager-page .employee-sales-live-page .employee-performance-header {
          margin-left: -12px !important;
          padding-left: 16px !important;
        }
        .owner-page.owner-page .employee-sales-live-page .employee-ranking-card h3,
        .manager-page.manager-page .employee-sales-live-page .employee-ranking-card h3 {
          padding-left: 3px !important;
        }
        .owner-page.owner-page .employee-sales-live-page > .export-panel > .employee-sales-table-header,
        .manager-page.manager-page .employee-sales-live-page > .export-panel > .employee-sales-table-header {
          padding-left: 16px !important;
        }
      }
      .employee-mobile-summary-trigger[hidden],
      .employee-mobile-summary-menu[hidden] {
        display: none !important;
      }
      @media (max-width: 720px) {
        .owner-page.owner-page .employee-sales-live-page .employee-performance-limit,
        .manager-page.manager-page .employee-sales-live-page .employee-performance-limit {
          gap: 5px !important;
          font-size: 0.84rem !important;
        }
        .owner-page.owner-page .employee-sales-live-page .employee-performance-limit span,
        .manager-page.manager-page .employee-sales-live-page .employee-performance-limit span {
          font-weight: 700 !important;
        }
        .owner-page.owner-page .employee-sales-live-page .employee-performance-limit select,
        .manager-page.manager-page .employee-sales-live-page .employee-performance-limit select {
          position: absolute !important;
          width: 1px !important;
          height: 1px !important;
          padding: 0 !important;
          overflow: hidden !important;
          clip: rect(0, 0, 0, 0) !important;
          clip-path: inset(50%) !important;
          white-space: nowrap !important;
          pointer-events: none !important;
        }
        .owner-page.owner-page .employee-sales-live-page .employee-mobile-summary-trigger,
        .manager-page.manager-page .employee-sales-live-page .employee-mobile-summary-trigger {
          position: relative !important;
          display: inline-flex !important;
          flex: 0 0 88px !important;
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
        .employee-mobile-summary-menu {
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
        .employee-mobile-summary-option {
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
        .employee-mobile-summary-option[aria-selected="true"],
        .employee-mobile-summary-option:focus {
          outline: none !important;
          background: #f3f4f6 !important;
        }
        @media (max-width: 340px) {
          .owner-page.owner-page .employee-sales-live-page .employee-mobile-summary-trigger,
          .manager-page.manager-page .employee-sales-live-page .employee-mobile-summary-trigger,
          .employee-mobile-summary-option {
            font-size: 0.74rem !important;
          }
        }
      }
      @media (max-width: 640px) {
        .owner-page.owner-page .report-page.employee-sales-live-page .employee-performance-limit .employee-mobile-summary-trigger,
        .manager-page.manager-page .report-page.employee-sales-live-page .employee-performance-limit .employee-mobile-summary-trigger {
          box-sizing: border-box !important;
          flex: 0 0 56px !important;
          width: 56px !important;
          min-width: 56px !important;
          max-width: 56px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 17px 0 7px !important;
          background-position: right 9px center !important;
          background-size: 8px 5px !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
        }

        .owner-page.owner-page .report-page.employee-sales-live-page .employee-mobile-summary-menu,
        .manager-page.manager-page .report-page.employee-sales-live-page .employee-mobile-summary-menu {
          box-sizing: border-box !important;
          width: 56px !important;
          min-width: 56px !important;
          max-width: calc(100vw - 16px) !important;
          padding: 2px 0 !important;
        }

        .owner-page.owner-page .report-page.employee-sales-live-page .employee-mobile-summary-option,
        .manager-page.manager-page .report-page.employee-sales-live-page .employee-mobile-summary-option {
          min-height: 26px !important;
          height: 26px !important;
          padding: 0 5px !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
        }

        .owner-page.owner-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .export-actions > .system-export-wrapper {
          box-sizing: border-box !important;
          flex: 0 0 62px !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
        }

        .owner-page.owner-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-button {
          box-sizing: border-box !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 17px 0 7px !important;
          border-radius: 6px !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
          background-position: right 9px center !important;
          background-size: 8px 5px !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
        }

        .owner-page.owner-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-button::after,
        .manager-page.manager-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-button::after {
          content: none !important;
          display: none !important;
        }

        .owner-page.owner-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-menu,
        .manager-page.manager-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-menu {
          box-sizing: border-box !important;
          top: calc(100% + 4px) !important;
          left: -1px !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          padding: 2px 0 !important;
          border-radius: 6px !important;
        }

        .owner-page.owner-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-menu > .system-select-option,
        .manager-page.manager-page .report-page.employee-sales-live-page > .export-panel > .employee-sales-table-header .system-export-wrapper > .system-select-menu > .system-select-option {
          box-sizing: border-box !important;
          width: 100% !important;
          min-height: 26px !important;
          height: 26px !important;
          padding: 0 5px !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function bindSearch(page) {
    const searchInput = page.querySelector("[data-employee-search]");
    searchInput.addEventListener("input", function () {
      page._employeeSearchQuery = searchInput.value.trim().toLowerCase();
      page._employeeCurrentPage = 1;
      applySearch(page);
      renderTable(page);
    });
  }

  function applySearch(page) {
    const query = String(page._employeeSearchQuery || "").trim().toLowerCase();
    page._employeeFilteredRows = (page._employeeSalesRows || []).filter(function (row) {
      return !query ||
        String(row.employeeName || "").toLowerCase().includes(query) ||
        String(row.employeeId || "").toLowerCase().includes(query) ||
        String(row.username || "").toLowerCase().includes(query);
    });
  }

  function bindPagination(page) {
    const prevBtn = page.querySelector("[data-prev]");
    const nextBtn = page.querySelector("[data-next]");
    const pageInput = page.querySelector("[data-page-input]");
    const rowsSelect = page.querySelector("[data-rows-select]");

    prevBtn.addEventListener("click", function () {
      page._employeeCurrentPage--;
      renderTable(page);
    });

    nextBtn.addEventListener("click", function () {
      page._employeeCurrentPage++;
      renderTable(page);
    });

    pageInput.addEventListener("change", function () {
      page._employeeCurrentPage = Number(pageInput.value) || 1;
      renderTable(page);
    });

    rowsSelect.addEventListener("change", function () {
      page._employeeRowsPerPage = Number(rowsSelect.value);
      page._employeeCurrentPage = 1;
      renderTable(page);
    });
  }

  async function loadReport(page) {
    const requestId = ++page._employeeRequestId;
    const body = page.querySelector("[data-report-body]");
    body.innerHTML = `<tr class="empty-row"><td colspan="8">Loading cashier sales...</td></tr>`;

    try {
      const result = await window.SakamotoApi.getSalesByEmployeeReport(Object.assign(
        window.SakamotoReportFilters.fromPage(page),
        { rankingLimit: page._employeeSummaryCount }
      ));
      if (requestId !== page._employeeRequestId) return;

      page._employeeSalesRows = result.rows || [];
      populateBranchOptions(page.querySelector("[data-store-filter]"), result.filters && result.filters.stores);
      const employeeFilter = page.querySelector("[data-employee-filter]");
      if (employeeFilter) {
        const employeeFilterChanged = populateEmployeeOptions(employeeFilter, result.filters && result.filters.employees);
        if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
        if (employeeFilterChanged) {
          loadReport(page);
          return;
        }
      }
      renderEmployeePerformance(page, getReportRankings(result, page._employeeSummaryCount));
      applySearch(page);
      renderTable(page);
    } catch (error) {
      if (requestId !== page._employeeRequestId) return;
      body.innerHTML = `<tr class="empty-row"><td colspan="8"><strong>Unable to load report</strong></td></tr>`;
      page.querySelector("[data-top-sellers-body]").innerHTML =
        `<tr><td colspan="4"><strong>Unable to load cashier performance</strong></td></tr>`;
      page.querySelector("[data-needs-attention-body]").innerHTML =
        `<tr><td colspan="4"><strong>Unable to load cashier performance</strong></td></tr>`;
    }
  }

  function renderEmployeePerformance(page, rankings) {
    const topBody = page.querySelector("[data-top-sellers-body]");
    const attentionBody = page.querySelector("[data-needs-attention-body]");
    const count = page._employeeSummaryCount === 10 ? 10 : 5;
    const top = rankings && Array.isArray(rankings.top) ? rankings.top : [];
    const attention = rankings && Array.isArray(rankings.attention) ? rankings.attention : [];
    const totalCashiers = rankings ? Number(rankings.totalCashiers || 0) : 0;

    page.querySelector("#employee-top-title").textContent = "Top " + count + " Cashiers";
    topBody.innerHTML = top.length
      ? top.map(function (row) {
        return renderEmployeeRankingRow(row, totalCashiers);
      }).join("")
      : '<tr><td colspan="4">No cashier sales found</td></tr>';
    attentionBody.innerHTML = attention.length
      ? attention.map(function (row) {
        return renderEmployeeRankingRow(row, totalCashiers);
      }).join("")
      : '<tr><td colspan="4">No cashiers outside the top ranking</td></tr>';
  }

  function getReportRankings(result, selectedLimit) {
    const rows = Array.isArray(result.rows) ? result.rows : [];
    const rankings = result.rankings;
    const cashierCount = new Set(rows.map(function (row) {
      return Number(row.employeeId || 0);
    })).size;
    if (rankings && Array.isArray(rankings.top) && Array.isArray(rankings.attention) &&
        Number(rankings.totalCashiers) === cashierCount) {
      return rankings;
    }

    const cashiers = new Map();
    rows.forEach(function (row) {
      const employeeId = Number(row.employeeId || 0);
      const cashier = cashiers.get(employeeId) || {
        employeeId,
        employeeName: row.employeeName,
        branchName: row.branchName,
        receipts: 0,
        netSales: 0,
        totalNetSales: 0
      };
      cashier.receipts += Number(row.receipts || 0);
      cashier.netSales += Number(row.netSales || 0);
      if (cashier.branchName !== row.branchName) cashier.branchName = "Multiple Branches";
      cashiers.set(employeeId, cashier);
    });

    const totals = Array.from(cashiers.values());
    const totalNetSales = totals.reduce(function (total, cashier) {
      return total + cashier.netSales;
    }, 0);
    totals.forEach(function (cashier) {
      cashier.netSales = Math.round((cashier.netSales + Number.EPSILON) * 100) / 100;
      cashier.totalNetSales = totalNetSales;
    });
    const limit = Number(selectedLimit) === 10 ? 10 : 5;
    const byBestSales = totals.filter(function (cashier) {
      return cashier.netSales > 0;
    }).sort(function (a, b) {
      return b.netSales - a.netSales ||
        String(a.employeeName || "").localeCompare(String(b.employeeName || "")) ||
        a.employeeId - b.employeeId;
    });
    const top = byBestSales.slice(0, limit).map(function (cashier, index) {
      return Object.assign({}, cashier, { rank: index + 1 });
    });
    const topIds = new Set(top.map(function (cashier) { return cashier.employeeId; }));
    const attention = totals.filter(function (cashier) {
      return cashier.netSales === 0 && !topIds.has(cashier.employeeId);
    }).sort(function (a, b) {
      return a.netSales - b.netSales ||
        String(a.employeeName || "").localeCompare(String(b.employeeName || "")) ||
        a.employeeId - b.employeeId;
    }).map(function (cashier, index) {
      return Object.assign({}, cashier, { rank: totals.length - index });
    });

    return { limit, totalCashiers: totals.length, top, attention };
  }

  function renderEmployeeRankingRow(row, totalCashiers) {
    const netSales = Number(row.netSales || 0);
    const totalNetSales = Number(row.totalNetSales || 0);
    const share = totalNetSales > 0 ? netSales / totalNetSales * 100 : 0;
    const barShare = Math.max(0, Math.min(100, share));
    const rankTone = row.rank <= 2 ? "green" :
      row.rank <= 4 ? "light-green" :
        row.rank <= 6 ? "amber" :
          row.rank <= 8 ? "orange" : "red";
    const shareContent = netSales === 0
      ? `<span class="employee-no-sales">No sales this period</span>`
      : `<div class="employee-ranking-share">` +
          `<div class="employee-ranking-progress" role="progressbar" aria-label="${escapeHtml(row.employeeName || "Cashier")} share of total sales" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}">` +
            `<div class="employee-ranking-progress-bar" style="width: ${barShare}%"></div>` +
          `</div>` +
          `<span class="employee-ranking-percent">${share.toFixed(1)}%</span>` +
        `</div>`;
    return `<tr class="rank-tone-${rankTone}">` +
      `<td><span class="employee-ranking-rank">${row.rank}</span> / ${totalCashiers}</td>` +
      `<td>${escapeHtml(row.employeeName || "Unknown")}` +
        (row.branchName ? `<span class="employee-ranking-branch">${escapeHtml(row.branchName)}</span>` : "") +
      `</td>` +
      `<td>${formatMoney(netSales)}</td>` +
      `<td>${shareContent}</td>` +
      "</tr>";
  }

  function populateBranchOptions(select, stores) {
    if (!select) return;
    const selected = select.value;
    const rows = Array.isArray(stores) ? stores : [];
    select.innerHTML = '<option value="">All Branches</option>' + rows.map(function (store) {
      return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + "</option>";
    }).join("");
    if (Array.from(select.options).some(function (option) { return option.value === selected; })) {
      select.value = selected;
    }
  }

  function populateEmployeeOptions(select, employees) {
    const selected = select.value;
    const rows = Array.isArray(employees) ? employees : [];
    select.innerHTML = '<option value="">All Cashiers</option>' + rows.map(function (employee) {
      return '<option value="' + escapeHtml(employee.id) + '">' + escapeHtml(employee.name) + "</option>";
    }).join("");
    if (Array.from(select.options).some(function (option) { return option.value === selected; })) {
      select.value = selected;
    }
    return select.value !== selected;
  }

  function getTotalPages(page) {
    return Math.max(1, Math.ceil(page._employeeFilteredRows.length / page._employeeRowsPerPage));
  }

  function renderTable(page) {
    const body = page.querySelector("[data-report-body]");
    const prevBtn = page.querySelector("[data-prev]");
    const nextBtn = page.querySelector("[data-next]");
    const pageInput = page.querySelector("[data-page-input]");
    const rowsSelect = page.querySelector("[data-rows-select]");

    const totalPages = getTotalPages(page);
    page._employeeCurrentPage = Math.min(Math.max(1, page._employeeCurrentPage), totalPages);

    pageInput.value = page._employeeCurrentPage;

    const hasRows = page._employeeFilteredRows.length > 0;
    prevBtn.disabled = !hasRows || page._employeeCurrentPage <= 1;
    nextBtn.disabled = !hasRows || page._employeeCurrentPage >= totalPages;
    rowsSelect.disabled = !hasRows;

    if (!hasRows) {
      const emptyMessage = page._employeeSearchQuery
        ? "No cashiers match your search"
        : "No cashier sales found";
      body.innerHTML = `<tr class="empty-row"><td colspan="8"><strong>${emptyMessage}</strong></td></tr>`;
      return;
    }

    const startIndex = (page._employeeCurrentPage - 1) * page._employeeRowsPerPage;
    const endIndex = Math.min(startIndex + page._employeeRowsPerPage, page._employeeFilteredRows.length);
    const visibleRows = page._employeeFilteredRows.slice(startIndex, endIndex);

    body.innerHTML = visibleRows.map(function (row) {
      return "<tr>" +
        `<td><strong>${escapeHtml(row.employeeName)}</strong></td>` +
        `<td>${escapeHtml(row.branchName)}</td>` +
        `<td>${Number(row.receipts || 0)}</td>` +
        `<td>${formatMoney(row.grossSales)}</td>` +
        `<td>${formatMoney(row.discounts)}</td>` +
        `<td>${formatMoney(row.refunds)}</td>` +
        `<td><strong>${formatMoney(row.netSales)}</strong></td>` +
        `<td>${formatMoney(row.averageSale)}</td>` +
        "</tr>";
    }).join("");

  }

  function exportExcel(rows) {
    const html =
      "<table>" +
      "<tr>" + columns.map(c => `<th>${c[1]}</th>`).join("") + "</tr>" +
      rows.map(r =>
        "<tr>" + columns.map(c => `<td>${escapeHtml(r[c[0]])}</td>`).join("") + "</tr>"
      ).join("") +
      "</table>";

    download("sales-by-employee.xls", html, "application/vnd.ms-excel");
  }

  function exportPdf(page, rows) {
    const moneyColumns = new Set(["grossSales", "discounts", "refunds", "netSales", "averageSale"]);
    const pdfRows = rows.map(function (row) {
      return columns.map(function (column) {
        const value = row[column[0]];
        if (moneyColumns.has(column[0])) return Number(value || 0).toFixed(2);
        if (column[0] === "receipts") return Number(value || 0).toLocaleString("en-PH");
        return String(value == null ? "" : value);
      });
    });
    if (!pdfRows.length) {
      window.SakamotoReportExportModal.showNoRecords(page, "sales by employee");
      return;
    }
    const pageWidth = 1191;
    const pageHeight = 842;
    const margin = 30;
    const tableWidth = pageWidth - margin * 2;
    const weights = { employeeName: 2.4, branchName: 1.8, receipts: 0.8 };
    const weightTotal = columns.reduce(function (total, column) {
      return total + (weights[column[0]] || 1);
    }, 0);
    const pdfColumns = columns.map(function (column, index) {
      const previousWidth = columns.slice(0, index).reduce(function (total, previous) {
        return total + tableWidth * (weights[previous[0]] || 1) / weightTotal;
      }, 0);
      const weight = weights[column[0]] || 1;
      return {
        x: margin + previousWidth,
        width: index === columns.length - 1
          ? pageWidth - margin - (margin + previousWidth)
          : tableWidth * weight / weightTotal,
        align: ["employeeName", "branchName"].includes(column[0]) ? "left" : "right"
      };
    });
    const dateRange = page.querySelector("[data-date-label]").textContent.trim();
    const filters = ["[data-store-filter]", "[data-employee-filter]"].map(function (selector) {
      const select = page.querySelector(selector);
      const option = select && select.options[select.selectedIndex];
      return option && option.value ? option.textContent.trim() : "";
    }).filter(Boolean);
    const search = page.querySelector("[data-employee-search]").value.trim();
    if (search) filters.push("Search: " + search);
    const metadata = [dateRange].concat(filters).filter(Boolean).join(" | ");
    const nameColumns = columns.map(function (column) { return column[0]; });
    const textColumnIndexes = nameColumns.map(function (key, index) {
      return key === "employeeName" || key === "branchName" ? index : -1;
    }).filter(function (index) { return index >= 0; });
    const rowLayouts = pdfRows.map(function (row) {
      const wrapped = {};
      let lineCount = 1;
      textColumnIndexes.forEach(function (index) {
        wrapped[index] = employeePdfWrap(row[index], pdfColumns[index], 10);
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
      employeePdfText(commands, "Sales by Cashier", margin, pageHeight - 42, 18, "F2");
      employeePdfCell(commands, metadata, { x: margin, width: tableWidth - 80, align: "left" }, pageHeight - 62, 10, "F1");
      employeePdfText(commands, "Page " + (pageIndex + 1) + " of " + rowPages.length, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      employeePdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);
      columns.forEach(function (column, columnIndex) {
        employeePdfCell(commands, column[1], pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
      });
      employeePdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      if (!pageRows.length) {
        employeePdfText(commands, "No cashier sales found.", margin, pageHeight - 135, 10, "F1");
      } else {
        let usedHeight = 0;
        pageRows.forEach(function (layout) {
          const y = pageHeight - 132 - usedHeight;
          layout.row.forEach(function (value, columnIndex) {
            if (layout.wrapped[columnIndex]) {
              layout.wrapped[columnIndex].forEach(function (line, lineIndex) {
                employeePdfText(commands, line, pdfColumns[columnIndex].x, y - lineIndex * 12, 10, "F1");
              });
            } else {
              employeePdfCell(commands, value, pdfColumns[columnIndex], y, 10, "F1");
            }
          });
          usedHeight += layout.height;
        });
      }
      return commands.join("\n");
    });
    download("sales-by-employee.pdf", employeeMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function employeePdfWrap(value, column, size) {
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

  function employeePdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value);
    const limit = Math.max(6, Math.floor(column.width / (size * 0.48)));
    const truncated = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(column.x, column.x + column.width - truncated.length * size * 0.48)
      : column.x;
    employeePdfText(commands, truncated, x, y, size, font);
  }

  function employeePdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + employeePdfEscape(value) + ") Tj ET");
  }

  function employeePdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function employeePdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function employeeMinimalPdf(pageContents, width, height) {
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

  function formatMoney(value) {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP"
    }).format(Number(value || 0));
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (c) {
      return "&#" + c.charCodeAt(0) + ";";
    });
  }
})();
