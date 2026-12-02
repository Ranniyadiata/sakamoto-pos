(function () {
  if (window.SakamotoSalesByCategoryReportLoaded) return;
  window.SakamotoSalesByCategoryReportLoaded = true;

  const columns = [
    ["category", "Category"],
    ["type", "Type"],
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

  let activePage = null;
  let pageObserver = null;

  function initializeReport() {
    if (!/sales-by-category/i.test(window.location.pathname)) {
      disposePage(activePage);
      activePage = null;
      return;
    }

    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) {
      disposePage(activePage);
      activePage = null;
      return;
    }
    if (activePage !== page) {
      disposePage(activePage);
      activePage = page;
    }

    const hasReportMarkup = Boolean(
      page.querySelector(".category-sales-live-page [data-top-categories-body]") &&
      page.querySelector(".category-sales-live-page [data-report-body]")
    );
    if (page._categorySalesReady && hasReportMarkup) return;
    if (page._categorySalesInitializationFailed) return;

    disposePage(page);
    try {
      if (!window.SakamotoApi || !window.SakamotoApi.getSalesByCategoryReport) {
        throw new Error("Sales by Category service is unavailable. Refresh the page and try again.");
      }
      if (!window.SakamotoReportDateRangePicker || !window.SakamotoReportFilters) {
        throw new Error("Sales by Category filters failed to initialize. Refresh the page and try again.");
      }
      render(page);
      page._categorySalesReady = true;
      page._categorySalesInitializationFailed = false;
    } catch (error) {
      page._categorySalesInitializationFailed = true;
      showLoadError(page, error);
    }
  }

  function observePageLifecycle() {
    if (pageObserver || !document.documentElement) return;
    pageObserver = new MutationObserver(initializeReport);
    pageObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      observePageLifecycle();
      initializeReport();
    }, { once: true });
  } else {
    observePageLifecycle();
    initializeReport();
  }
  window.addEventListener("pageshow", initializeReport);
  window.addEventListener("popstate", initializeReport);
  window.addEventListener("pagehide", function () {
    disposePage(activePage);
  });

  function disposePage(page) {
    if (!page) return;
    page._categoryBranchBootstrapId = (page._categoryBranchBootstrapId || 0) + 1;
    page._categoryBranchBootstrapPending = false;
    page._categoryLoadId = (page._categoryLoadId || 0) + 1;
    page._categorySalesReady = false;
    const cleanups = page._categoryCleanup || [];
    page._categoryCleanup = [];
    cleanups.forEach(function (cleanup) {
      cleanup();
    });
  }

  function registerCleanup(page, cleanup) {
    if (typeof cleanup === "function") {
      page._categoryCleanup = page._categoryCleanup || [];
      page._categoryCleanup.push(cleanup);
    }
  }

  async function bootstrapBranchFilterAndLoad(page) {
    const bootstrapId = (page._categoryBranchBootstrapId || 0) + 1;
    page._categoryBranchBootstrapId = bootstrapId;
    page._categoryBranchBootstrapPending = true;
    const storeAccess = window.SakamotoStoreAccess;

    if (storeAccess && typeof storeAccess.getAccessibleStores === "function") {
      try {
        const stores = await withTimeout(
          storeAccess.getAccessibleStores(),
          15000,
          "Authorized branches could not be loaded."
        );
        if (bootstrapId !== page._categoryBranchBootstrapId || activePage !== page || !page.isConnected) return;
        populateBranchOptions(page.querySelector("[data-store-filter]"), stores);
        if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
      } catch (error) {
        if (bootstrapId !== page._categoryBranchBootstrapId) return;
        console.error("[REPORT] sales by category branch bootstrap failed", error);
        setBranchFilterStatus(page.querySelector("[data-store-filter]"), "Unable to load branches");
      }
    }

    if (bootstrapId !== page._categoryBranchBootstrapId || activePage !== page || !page.isConnected) return;
    page._categoryBranchBootstrapPending = false;
    load(page);
  }

  function requestLoad(page) {
    if (!page._categoryBranchBootstrapPending) load(page);
  }

  function render(page) {
    injectCategorySalesStyles();
    const defaultRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();

    page._categoryCurrentPage = 1;
    page._categoryRowsPerPage = 10;
    page._categorySalesRows = [];
    page._categoryFilteredRows = [];
    page._categorySearchQuery = "";
    page._categoryTopCount = 5;

    page.innerHTML = `
      <section class="report-page category-sales-live-page">
        <div class="report-toolbar category-sales-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("category-sales", { includeTimeFilter: true })}
          <label class="filter-control" for="category-sales-store-filter">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
            <select class="filter-select" id="category-sales-store-filter" data-store-filter data-page-managed-store-filter="true" data-keep-single-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true">
              <option value="">All Branches</option>
            </select>
          </label>
          <label class="filter-control" for="category-sales-cashier-filter">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
            <select class="filter-select" id="category-sales-cashier-filter" data-employee-filter aria-label="Cashier filter" data-menu-skip-selected="true">
              <option value="">All Cashiers</option>
            </select>
          </label>
        </div>

        <section class="top-categories-panel" aria-label="Top categories">
          <div class="top-categories-header">
            <div class="export-header top-categories-title-context">
              <h2 class="report-main-heading" data-top-categories-title>Top 5 Categories</h2>
              <div class="export-actions">
                <div class="top-categories-limit">
                  <span>Show:</span>
                  <select id="category-sales-top-count" aria-label="Number of top categories">
                    <option value="5" selected>Top 5</option>
                    <option value="10">Top 10</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
          <div class="top-categories-table-wrap">
            <table class="top-categories-table keep-table">
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Category</th>
                  <th scope="col">Net Sales</th>
                  <th scope="col">Share of Total Net Sales</th>
                </tr>
              </thead>
              <tbody data-top-categories-body>
                <tr class="empty-row"><td colspan="4">Loading top categories...</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="export-panel">
          <div class="export-header">
            <h2 class="report-table-heading report-main-heading">Sales by Category</h2>
            <div class="export-actions">
              <label class="search-field category-sales-search" for="category-sales-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="category-sales-search" type="search" data-category-search placeholder="Search category..." autocomplete="off">
              </label>
              <select class="export-select" data-export>
                <option value="">Export</option>
                <option value="excel">Excel</option>
                <option value="pdf">PDF</option>
              </select>
            </div>
          </div>

          <div class="table-wrap">
            <table class="report-table category-sales-table">
              <thead>
                <tr>${columns.map(c => `<th>${c[1]}</th>`).join("")}</tr>
              </thead>
              <tbody data-report-body>
                <tr class="empty-row">
                  <td colspan="11">Loading category sales...</td>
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
    populateHours(page);
    syncTimeFilterState(page, { resetAllDayRange: false });
    page.querySelector("[data-time-filter]").addEventListener("change", function () {
      syncTimeFilterState(page, { resetAllDayRange: true });
      page._categoryCurrentPage = 1;
      requestLoad(page);
    });
    ["[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      page.querySelector(selector).addEventListener("change", function () {
        page._categoryCurrentPage = 1;
        requestLoad(page);
      });
    });
    const storeFilter = page.querySelector("[data-store-filter]");
    storeFilter.addEventListener("change", function () {
      if (page._categoryBranchBootstrapPending) return;
      if (page._categoryLoadedAuthorizedBranchId &&
          page._categoryLoadedAuthorizedBranchId === storeFilter.value) return;
      page._categoryCurrentPage = 1;
      requestLoad(page);
    });
    page.querySelector("[data-employee-filter]").addEventListener("change", function () {
      page._categoryCurrentPage = 1;
      requestLoad(page);
    });
    storeFilter.closest(".filter-control").addEventListener("click", function (event) {
      const target = event.target;
      if (target === storeFilter) {
        showBranchLoadingState(storeFilter);
        refreshBranchOptions(page);
        return;
      }
      const button = target.closest && target.closest(".system-select-button");
      if (!button || button.closest(".filter-control") !== storeFilter.closest(".filter-control")) return;
      if (!storeFilter.closest(".filter-control").classList.contains("system-select-open")) {
        showBranchLoadingState(storeFilter);
        refreshBranchOptions(page);
      }
    }, true);
    page.querySelector("#category-sales-top-count").addEventListener("change", function (event) {
      page._categoryTopCount = Number(event.target.value);
      renderTopCategories(page);
    });
    registerCleanup(page, bindMobileTopCount(page));

    const dateRangePicker = window.SakamotoReportDateRangePicker.bind(page, {
      startDate: defaultRange[0],
      endDate: defaultRange[1],
      activePreset: "",
      onApply: function () {
        page._categoryCurrentPage = 1;
        requestLoad(page);
      }
    });
    if (dateRangePicker && typeof dateRangePicker.destroy === "function") {
      registerCleanup(page, dateRangePicker.destroy);
    }

    page.querySelector("[data-export]").addEventListener("change", function (event) {
      const rows = page._categoryFilteredRows || [];
      if (event.target.value === "excel") exportExcel(rows);
      if (event.target.value === "pdf") exportPdf(page, rows);
      event.target.value = "";
    });

    bootstrapBranchFilterAndLoad(page);
  }

  function injectCategorySalesStyles() {
    if (document.getElementById("category-sales-live-styles")) return;

    const style = document.createElement("style");
    style.id = "category-sales-live-styles";
    style.textContent = `
      .category-sales-live-page .top-categories-panel {
        width: 100% !important;
        min-width: 0 !important;
        overflow: hidden !important;
        border: 1px solid #dfe3e8 !important;
        border-radius: 10px !important;
        background: #fff !important;
        box-shadow: 0 1px 2px rgba(17, 24, 39, 0.05) !important;
      }

      .category-sales-live-page .top-categories-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 16px !important;
        min-height: 62px !important;
        padding: 10px 16px !important;
      }

      .category-sales-live-page .top-categories-header > .top-categories-title-context {
        display: contents !important;
      }

      .category-sales-live-page .top-categories-limit {
        display: inline-flex !important;
        align-items: center !important;
        gap: 10px !important;
        color: #20242a !important;
        font-weight: 600 !important;
        white-space: nowrap !important;
      }

      .category-sales-live-page .top-categories-limit select {
        min-height: 38px !important;
        padding: 0 30px 0 12px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 8px !important;
        background-color: #fff !important;
        color: #20242a !important;
        font: inherit !important;
      }

      .category-sales-live-page .top-categories-table-wrap {
        width: 100% !important;
        overflow-x: auto !important;
      }

      .category-sales-live-page .top-categories-table {
        width: 100% !important;
        min-width: 650px !important;
        border-collapse: collapse !important;
        table-layout: fixed !important;
      }

      @media (max-width: 1024px) {
        .category-sales-live-page .top-categories-table {
          min-width: 820px !important;
        }
      }

      .category-sales-live-page .top-categories-table th,
      .category-sales-live-page .top-categories-table td {
        padding: 11px 14px !important;
        border-top: 1px solid #e3e6ea !important;
        text-align: left !important;
        vertical-align: middle !important;
      }

      .category-sales-live-page .top-categories-table thead th {
        background: #fff1f3 !important;
        color: #d7193f !important;
        font-weight: 600 !important;
        white-space: nowrap !important;
      }

      .category-sales-live-page .top-categories-table th:first-child,
      .category-sales-live-page .top-categories-table td:first-child {
        width: 64px !important;
      }

      .category-sales-live-page .top-categories-table th:nth-child(2) {
        width: 26% !important;
      }

      .category-sales-live-page .top-categories-table th:nth-child(3),
      .category-sales-live-page .top-categories-table td:nth-child(3) {
        width: 150px !important;
        text-align: right !important;
      }

      .category-sales-live-page .top-categories-table td:nth-child(3) {
        font-weight: 700 !important;
        white-space: nowrap !important;
      }

      .owner-page.owner-page.owner-page .category-sales-live-page .top-categories-table tbody td,
      .manager-page.manager-page.manager-page .category-sales-live-page .top-categories-table tbody td {
        padding-top: 13px !important;
        padding-bottom: 13px !important;
        color: #222 !important;
        font-family: inherit !important;
        font-size: .875rem !important;
        font-weight: 400 !important;
        line-height: 1.45 !important;
        letter-spacing: normal !important;
      }

      .owner-page.owner-page.owner-page .category-sales-live-page .top-categories-table tbody td:nth-child(2),
      .owner-page.owner-page.owner-page .category-sales-live-page .top-categories-table tbody td:nth-child(3),
      .manager-page.manager-page.manager-page .category-sales-live-page .top-categories-table tbody td:nth-child(2),
      .manager-page.manager-page.manager-page .category-sales-live-page .top-categories-table tbody td:nth-child(3) {
        font-weight: 700 !important;
      }

      .owner-page.owner-page.owner-page .category-sales-live-page .top-categories-table tbody td .top-categories-rank,
      .manager-page.manager-page.manager-page .category-sales-live-page .top-categories-table tbody td .top-categories-rank {
        display: inline-grid !important;
        place-items: center !important;
        width: 22px !important;
        height: 22px !important;
        border-radius: 50% !important;
        background: #eef1f4 !important;
        color: #222 !important;
        font-family: inherit !important;
        font-size: .75rem !important;
        font-weight: 800 !important;
        line-height: 1.45 !important;
        letter-spacing: normal !important;
      }

      .category-sales-live-page .top-categories-share {
        display: flex !important;
        align-items: center !important;
        gap: 12px !important;
      }

      .category-sales-live-page .top-categories-progress {
        flex: 1 1 auto !important;
        height: 4px !important;
        min-width: 70px !important;
        overflow: hidden !important;
        border-radius: 99px !important;
        background: #f2dfe3 !important;
      }

      .category-sales-live-page .top-categories-progress-bar {
        height: 100% !important;
        border-radius: inherit !important;
      }

      .category-sales-live-page .top-categories-table tr.rank-tone-green .top-categories-progress-bar {
        background: #16a34a !important;
      }

      .category-sales-live-page .top-categories-table tr.rank-tone-light-green .top-categories-progress-bar {
        background: #84cc16 !important;
      }

      .category-sales-live-page .top-categories-table tr.rank-tone-amber .top-categories-progress-bar {
        background: #eab308 !important;
      }

      .category-sales-live-page .top-categories-table tr.rank-tone-orange .top-categories-progress-bar {
        background: #f97316 !important;
      }

      .category-sales-live-page .top-categories-table tr.rank-tone-red .top-categories-progress-bar {
        background: #dc2626 !important;
      }

      .owner-page.owner-page.owner-page .category-sales-live-page .top-categories-table tbody td .top-categories-percent,
      .manager-page.manager-page.manager-page .category-sales-live-page .top-categories-table tbody td .top-categories-percent {
        flex: 0 0 54px !important;
        color: #667085 !important;
        font-size: .8333em !important;
        font-weight: 400 !important;
        line-height: 1.45 !important;
        text-align: right !important;
        white-space: nowrap !important;
      }

      .category-sales-live-page .category-sales-toolbar {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        flex-wrap: wrap !important;
        gap: 10px !important;
        width: 100% !important;
        min-width: 0 !important;
        overflow: visible !important;
      }

      .category-sales-live-page .category-sales-period-filter {
        display: grid !important;
        gap: 5px !important;
        padding-bottom: 6px !important;
        border-bottom: 1px solid #edf0f3 !important;
      }

      .category-sales-live-page .category-sales-period-filter > label {
        color: #20242a !important;
        font-size: .76rem !important;
        font-weight: 700 !important;
      }

      .category-sales-live-page .category-sales-period-filter > .filter-select,
      .category-sales-live-page .category-sales-period-filter > .system-select-control {
        width: 100% !important;
        min-width: 0 !important;
      }

      .category-sales-live-page .category-sales-period-filter .custom-time-controls {
        display: none;
        align-items: center;
        gap: 6px;
      }

      .category-sales-live-page .category-sales-period-filter .custom-time-controls.visible {
        display: flex !important;
      }

      .category-sales-live-page .category-sales-period-filter .time-select {
        min-width: 0 !important;
        flex: 1 1 0 !important;
      }

      .owner-page .category-sales-live-page,
      .manager-page .category-sales-live-page,
      .category-sales-live-page .export-panel {
        width: 100% !important;
        max-width: none !important;
        min-width: 0 !important;
        margin: 0 !important;
      }

      .category-sales-live-page .export-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 16px !important;
        min-height: 62px !important;
        padding: 10px 16px !important;
      }

      .owner-page .category-sales-live-page .export-header,
      .manager-page .category-sales-live-page .export-header {
        background: #fff1f3 !important;
        color: #171717 !important;
      }

      .owner-page .category-sales-live-page .top-categories-title-context,
      .manager-page .category-sales-live-page .top-categories-title-context {
        background: transparent !important;
      }

      .category-sales-live-page .export-header h2 {
        flex: 0 0 auto !important;
        margin: 0 !important;
        text-transform: none !important;
        white-space: nowrap !important;
        color: #171717 !important;
      }

      .owner-page .category-sales-live-page .category-sales-table thead th,
      .manager-page .category-sales-live-page .category-sales-table thead th {
        background: #fff1f3 !important;
        color: #171717 !important;
      }

      .category-sales-live-page .export-actions {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-end !important;
        flex: 1 1 auto !important;
        gap: 10px !important;
        margin-left: auto !important;
        min-width: 0 !important;
        flex-wrap: wrap !important;
      }

      .category-sales-live-page .category-sales-search {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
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

      .category-sales-live-page .category-sales-search svg {
        width: 18px !important;
        height: 18px !important;
        flex: 0 0 18px !important;
        fill: none !important;
        stroke: currentColor !important;
        stroke-width: 2 !important;
        stroke-linecap: round !important;
        stroke-linejoin: round !important;
      }

      .category-sales-live-page .category-sales-search input {
        width: 100% !important;
        min-width: 0 !important;
        height: 36px !important;
        border: 0 !important;
        outline: 0 !important;
        background: transparent !important;
        color: #20242a !important;
        font: inherit !important;
      }

      .category-sales-live-page .export-select {
        flex: 0 0 auto !important;
      }

      @media (min-width: 641px) and (max-width: 768px) {
        .owner-page .category-sales-live-page .top-categories-header,
        .manager-page .category-sales-live-page .top-categories-header {
          padding-left: 0 !important;
        }

        .category-sales-live-page .top-categories-table th:first-child,
        .category-sales-live-page .top-categories-table td:first-child {
          padding-left: 16px !important;
        }
      }

      .category-sales-live-page .table-wrap {
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
      }

      .owner-page .category-sales-live-page .category-sales-table,
      .manager-page .category-sales-live-page .category-sales-table {
        width: 100% !important;
        min-width: 1180px !important;
        table-layout: auto !important;
      }

      @media (min-width: 1500px) {
        .owner-page .category-sales-live-page .category-sales-table,
        .manager-page .category-sales-live-page .category-sales-table {
          min-width: 100% !important;
        }
      }

      @media (max-width: 900px) {
        .category-sales-live-page .export-header {
          align-items: center !important;
          flex-wrap: nowrap !important;
        }

        .category-sales-live-page .export-actions {
          width: auto !important;
          flex: 1 1 auto !important;
          flex-wrap: nowrap !important;
        }

        .owner-page .category-sales-live-page .export-actions .category-sales-search,
        .manager-page .category-sales-live-page .export-actions .category-sales-search {
          flex: 0 1 300px !important;
          width: min(300px, 32vw) !important;
          min-width: 240px !important;
          max-width: 300px !important;
          height: 38px !important;
          min-height: 38px !important;
        }
      }

      .category-sales-live-page .report-date-range-picker,
      .category-sales-live-page .date-picker,
      .category-sales-live-page .date-control,
      .category-sales-live-page .category-sales-toolbar > .filter-control {
        position: relative !important;
        z-index: 13000 !important;
        overflow: visible !important;
      }

      .category-sales-live-page .category-sales-toolbar > .filter-control {
        width: fit-content !important;
        min-width: 144px !important;
        max-width: 100% !important;
        height: 42px !important;
        min-height: 42px !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 10px !important;
        box-sizing: border-box !important;
      }

      .category-sales-live-page .category-sales-toolbar .filter-select,
      .category-sales-live-page .category-sales-toolbar .system-select-button {
        min-width: 0 !important;
        max-width: 100% !important;
      }

      .category-sales-live-page .category-sales-toolbar .system-select-menu {
        z-index: 14001 !important;
        max-height: min(360px, calc(100vh - 150px)) !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
      }

      @media (min-width: 1024px) {
        .owner-page .category-sales-live-page .top-categories-limit select,
        .manager-page .category-sales-live-page .top-categories-limit select {
          width: 82px !important;
          min-width: 0 !important;
          max-width: 82px !important;
          padding: 0 24px 0 8px !important;
          -webkit-appearance: none !important;
          appearance: none !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 10px center !important;
          background-size: 10px 6px !important;
        }
      }

      @media (max-width: 640px) {
        .category-sales-live-page .top-categories-header {
          gap: 8px !important;
          min-height: 54px !important;
          padding: 9px 12px !important;
        }

        .category-sales-live-page .top-categories-limit {
          gap: 5px !important;
          font-size: 0.84rem !important;
          font-weight: 600 !important;
        }

        .category-sales-live-page .top-categories-limit span {
          font-weight: 700 !important;
        }

        .category-sales-live-page .top-categories-limit select {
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

        .category-sales-live-page .category-sales-mobile-limit-trigger[hidden],
        .category-sales-mobile-limit-menu[hidden] {
          display: none !important;
        }

        .category-sales-live-page .category-sales-mobile-limit-trigger {
          position: relative !important;
          display: inline-flex !important;
          flex: 0 0 56px !important;
          align-items: center !important;
          justify-content: flex-start !important;
          box-sizing: border-box !important;
          width: 56px !important;
          min-width: 56px !important;
          max-width: 56px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 17px 0 7px !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          box-shadow: none !important;
          color: #20242a !important;
          background-color: #ffffff !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 9px center !important;
          background-size: 8px 5px !important;
          font: inherit !important;
          font-size: 0.64rem !important;
          font-weight: 700 !important;
          line-height: 1.2 !important;
          text-align: left !important;
          white-space: nowrap !important;
          cursor: pointer !important;
        }

        .category-sales-mobile-limit-menu {
          position: fixed !important;
          z-index: 30000 !important;
          display: grid !important;
          box-sizing: border-box !important;
          width: 56px !important;
          min-width: 56px !important;
          max-width: calc(100vw - 16px) !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          box-shadow: 0 4px 12px rgba(17, 24, 39, 0.14) !important;
          color: #20242a !important;
          font: inherit !important;
        }

        .category-sales-mobile-limit-option {
          display: flex !important;
          align-items: center !important;
          box-sizing: border-box !important;
          min-width: 0 !important;
          min-height: 26px !important;
          padding: 0 8px !important;
          overflow: hidden !important;
          color: #20242a !important;
          background: #ffffff !important;
          font-size: 0.64rem !important;
          font-weight: 700 !important;
          line-height: 1.2 !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
          cursor: pointer !important;
        }

        .category-sales-mobile-limit-option[aria-selected="true"],
        .category-sales-mobile-limit-option:focus {
          outline: none !important;
          background: #f3f4f6 !important;
        }

        @media (max-width: 340px) {
          .category-sales-live-page .category-sales-mobile-limit-trigger,
          .category-sales-mobile-limit-option {
            font-size: 0.74rem !important;
          }
        }

        .category-sales-live-page .top-categories-table th,
        .category-sales-live-page .top-categories-table td {
          padding: 9px 6px !important;
        }

        .category-sales-live-page .top-categories-table {
          min-width: 820px !important;
          table-layout: fixed !important;
        }

        .category-sales-live-page .top-categories-table th:first-child,
        .category-sales-live-page .top-categories-table td:first-child {
          width: 52px !important;
        }

        .category-sales-live-page .top-categories-table th:first-child {
          white-space: nowrap !important;
        }

        .category-sales-live-page .top-categories-table th:nth-child(2) {
          width: 22% !important;
        }

        .category-sales-live-page .top-categories-table th:nth-child(3),
        .category-sales-live-page .top-categories-table td:nth-child(3) {
          width: 90px !important;
        }

        .category-sales-live-page .top-categories-table thead th {
          white-space: normal !important;
        }

        .category-sales-live-page .top-categories-share {
          gap: 6px !important;
        }

        .category-sales-live-page .top-categories-progress {
          min-width: 24px !important;
        }

        .category-sales-live-page .top-categories-percent {
          flex-basis: 42px !important;
          font-size: 0.78rem !important;
        }

        .category-sales-live-page .export-header {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) 62px !important;
          grid-template-areas:
            "title export"
            "search search" !important;
          align-items: center !important;
          gap: 10px 8px !important;
          width: 100% !important;
          min-height: 0 !important;
          padding: 12px !important;
        }

        .category-sales-live-page .export-panel > .export-header h2 {
          grid-area: title !important;
          min-width: 0 !important;
          font-size: 0.86rem !important;
          line-height: 1.2 !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }

        .category-sales-live-page .export-actions {
          display: contents !important;
        }

        .owner-page .category-sales-live-page .export-actions > .category-sales-search,
        .manager-page .category-sales-live-page .export-actions > .category-sales-search {
          grid-area: search !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }

        .category-sales-live-page .export-actions > .export-select,
        .category-sales-live-page .export-actions > .system-export-wrapper {
          grid-area: export !important;
          justify-self: end !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
        }

        .category-sales-live-page .export-select,
        .category-sales-live-page .system-export-wrapper .system-select-button {
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          font-size: 0.64rem !important;
          border-radius: 6px !important;
        }

        .category-sales-live-page .system-export-wrapper .system-select-button {
          padding: 0 17px 0 7px !important;
          background-position: right 9px center !important;
          background-size: 8px 5px !important;
        }

        .category-sales-live-page .system-export-wrapper .system-select-button::after {
          right: 9px !important;
          width: 5px !important;
          height: 5px !important;
        }

        .category-sales-live-page .category-sales-toolbar {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) !important;
          align-items: stretch !important;
          gap: 10px !important;
        }

        .category-sales-live-page .report-date-range-picker,
        .category-sales-live-page .date-picker,
        .category-sales-live-page .date-control,
        .category-sales-live-page .category-sales-toolbar > .filter-control,
        .category-sales-live-page .category-sales-toolbar > .filter-control.system-select-control {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }

        .category-sales-live-page .date-control,
        .category-sales-live-page .category-sales-toolbar > .filter-control {
          height: 42px !important;
          min-height: 42px !important;
          padding-left: 12px !important;
          padding-right: 12px !important;
        }

        .category-sales-live-page .date-control > span,
        .category-sales-live-page .category-sales-toolbar > .filter-control > span,
        .category-sales-live-page .category-sales-toolbar .system-select-button {
          width: 100% !important;
          min-width: 0 !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }

        .category-sales-live-page .category-sales-toolbar .system-select-button {
          justify-content: flex-start !important;
          height: 38px !important;
          min-height: 38px !important;
          padding: 0 !important;
        }

        .category-sales-live-page .category-sales-toolbar .system-select-button::after {
          margin-left: auto !important;
        }
      }

      @media (max-width: 640px) {
        .owner-page.owner-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper {
          box-sizing: border-box !important;
          flex: 0 0 62px !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
        }

        .owner-page.owner-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .export-actions > .system-export-wrapper > .system-select-button {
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
        }

        .owner-page.owner-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu,
        .manager-page.manager-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu {
          box-sizing: border-box !important;
          top: calc(100% + 4px) !important;
          left: -1px !important;
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
          padding: 2px 0 !important;
          border-radius: 6px !important;
        }

        .owner-page.owner-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu > .system-select-option,
        .manager-page.manager-page .report-page.category-sales-live-page .export-panel > .export-header:has(.export-actions) .system-export-wrapper > .system-select-menu > .system-select-option {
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

  function bindMobileTopCount(page) {
    const select = page.querySelector("#category-sales-top-count");
    const mobile = window.matchMedia("(max-width: 640px)");
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "category-sales-mobile-limit-trigger";
    trigger.id = "category-sales-mobile-limit-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-controls", "category-sales-mobile-limit-menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", select.getAttribute("aria-label"));
    const value = document.createElement("span");
    trigger.appendChild(value);
    select.insertAdjacentElement("afterend", trigger);

    const menu = document.createElement("div");
    menu.className = "category-sales-mobile-limit-menu";
    menu.id = "category-sales-mobile-limit-menu";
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
        optionButton.className = "category-sales-mobile-limit-option";
        optionButton.id = "category-sales-mobile-limit-option-" + index;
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
      if (!mobile.matches || open) return;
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
        select.classList.add("category-sales-mobile-limit-native");
        select.setAttribute("aria-hidden", "true");
        select.tabIndex = -1;
        trigger.hidden = false;
      } else {
        close(false);
        select.classList.remove("category-sales-mobile-limit-native");
        select.removeAttribute("aria-hidden");
        select.removeAttribute("tabindex");
        trigger.hidden = true;
      }
    }

    const handleTriggerClick = function (event) {
      event.preventDefault();
      if (open) close(false);
      else showMenu();
    };
    const handleTriggerKeydown = function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        showMenu(true);
      } else if (event.key === "Escape") {
        close(false);
      }
    };
    const handleDocumentPointerdown = function (event) {
      if (open && !menu.contains(event.target) && !trigger.contains(event.target)) close(false);
    };
    const handleResize = function () {
      if (open) close(false);
    };
    const handleScroll = function () {
      if (open) close(false);
    };
    trigger.addEventListener("click", handleTriggerClick);
    trigger.addEventListener("keydown", handleTriggerKeydown);
    select.addEventListener("change", sync);
    document.addEventListener("pointerdown", handleDocumentPointerdown);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);
    if (mobile.addEventListener) mobile.addEventListener("change", updateMode);
    else mobile.addListener(updateMode);
    updateMode();
    sync();

    return function () {
      close(false);
      menu.remove();
      trigger.removeEventListener("click", handleTriggerClick);
      trigger.removeEventListener("keydown", handleTriggerKeydown);
      select.removeEventListener("change", sync);
      document.removeEventListener("pointerdown", handleDocumentPointerdown);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
      if (mobile.removeEventListener) mobile.removeEventListener("change", updateMode);
      else mobile.removeListener(updateMode);
    };
  }

  function bindSearch(page) {
    const searchInput = page.querySelector("[data-category-search]");
    if (!searchInput) return;
    searchInput.addEventListener("input", function () {
      page._categorySearchQuery = searchInput.value.trim().toLowerCase();
      page._categoryCurrentPage = 1;
      applySearch(page);
      renderTable(page);
    });
  }

  function applySearch(page) {
    const query = String(page._categorySearchQuery || "").trim().toLowerCase();
    page._categoryFilteredRows = (page._categorySalesRows || []).filter(function (row) {
      return !query || String(row.category || "").toLowerCase().includes(query);
    });
  }

  function bindPagination(page) {
    const prevBtn = page.querySelector("[data-prev]");
    const nextBtn = page.querySelector("[data-next]");
    const pageInput = page.querySelector("[data-page-input]");
    const rowsSelect = page.querySelector("[data-rows-select]");

    prevBtn.addEventListener("click", function () {
      page._categoryCurrentPage--;
      renderTable(page);
    });

    nextBtn.addEventListener("click", function () {
      page._categoryCurrentPage++;
      renderTable(page);
    });

    pageInput.addEventListener("change", function () {
      page._categoryCurrentPage = Number(pageInput.value) || 1;
      renderTable(page);
    });

    rowsSelect.addEventListener("change", function () {
      page._categoryRowsPerPage = Number(rowsSelect.value);
      page._categoryCurrentPage = 1;
      renderTable(page);
    });
  }

  async function load(page) {
    const requestId = (page._categoryLoadId || 0) + 1;
    page._categoryLoadId = requestId;
    const body = page.querySelector("[data-report-body]");
    const topBody = page.querySelector("[data-top-categories-body]");
    if (!body || !topBody) {
      initializeReport();
      return;
    }
    body.innerHTML = `<tr class="empty-row"><td colspan="12">Loading category sales...</td></tr>`;
    topBody.innerHTML = `<tr class="empty-row"><td colspan="4">Loading top categories...</td></tr>`;

    try {
      syncTimeFilterState(page, { resetAllDayRange: false });
      const params = window.SakamotoReportFilters.fromPage(page);
      const result = await withTimeout(
        window.SakamotoApi.getSalesByCategoryReport(params),
        15000,
        "Sales by Category request timed out. Check the server/database connection and try again."
      );
      if (requestId !== page._categoryLoadId) return;
      if (!body.isConnected || !topBody.isConnected ||
          page.querySelector("[data-report-body]") !== body ||
          page.querySelector("[data-top-categories-body]") !== topBody) {
        initializeReport();
        return;
      }
      if (!result || !Array.isArray(result.rows)) {
        throw new Error("The server returned an invalid Sales by Category response.");
      }

      page._categorySalesRows = result.rows;
      const storeFilter = page.querySelector("[data-store-filter]");
      const storeFilterChanged = populateBranchOptions(storeFilter, result.filters && result.filters.stores);
      const cashierFilter = page.querySelector("[data-employee-filter]");
      const cashierFilterChanged = populateEmployeeOptions(cashierFilter, result.filters && result.filters.employees);
      if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
      const stores = result.filters && result.filters.stores;
      page._categoryLoadedAuthorizedBranchId = !params.storeId && Array.isArray(stores) && stores.length === 1
        ? String(stores[0].id)
        : "";
      const selectedOnlyAuthorizedBranch = !params.storeId && Array.isArray(stores) &&
        stores.length === 1 && storeFilter.value === String(stores[0].id);
      if (cashierFilterChanged || (storeFilterChanged && !selectedOnlyAuthorizedBranch)) {
        load(page);
        return;
      }
      renderTopCategories(page);
      applySearch(page);
      renderTable(page);
    } catch (error) {
      if (requestId !== page._categoryLoadId) return;
      console.error("[REPORT] sales by category load failed", error);
      showLoadError(page, error);
    }
  }

  function withTimeout(promise, timeoutMs, message) {
    let timer = null;
    const timeout = new Promise(function (_, reject) {
      timer = window.setTimeout(function () {
        reject(new Error(message));
      }, timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(function () {
      window.clearTimeout(timer);
    });
  }

  function showLoadError(page, error) {
    const message = escapeHtml(error && error.message || "Request failed.");
    const body = page.querySelector("[data-report-body]");
    const topBody = page.querySelector("[data-top-categories-body]");
    if (body) {
      body.innerHTML = `<tr class="empty-row"><td colspan="12"><strong>Unable to load Sales by Category</strong><span>${message}</span></td></tr>`;
    }
    if (topBody) {
      topBody.innerHTML = `<tr class="empty-row"><td colspan="4"><strong>Unable to load top categories</strong><span>${message}</span></td></tr>`;
    }
    if (!body && !topBody) {
      page.innerHTML = `<section class="report-page category-sales-live-page" aria-label="Sales by Category report"><h1>Sales by Category</h1><p role="alert"><strong>Unable to initialize Sales by Category.</strong> ${message}</p></section>`;
    }
  }

  async function refreshBranchOptions(page) {
    try {
      const storeAccess = window.SakamotoStoreAccess;
      let stores;
      if (storeAccess && typeof storeAccess.getAccessibleStores === "function") {
        stores = await storeAccess.getAccessibleStores(true);
      } else {
        const result = await window.SakamotoApi.getStores();
        stores = result.stores || [];
      }
      populateBranchOptions(page.querySelector("[data-store-filter]"), stores);
      if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
      page._categoryCurrentPage = 1;
      requestLoad(page);
    } catch (error) {
      console.error("[REPORT] sales by category branch filter failed", error);
      setBranchFilterStatus(page.querySelector("[data-store-filter]"), "Unable to load branches");
    }
  }

  function showBranchLoadingState(select) {
    if (!select || select.options.length > 1) return;
    setBranchFilterStatus(select, "Loading branches...");
  }

  function setBranchFilterStatus(select, message) {
    if (!select) return;
    const selected = select.value;
    select.innerHTML = '<option value="">All Branches</option>';
    const status = new Option(message, "__store_filter_status__", false, false);
    status.disabled = true;
    select.add(status);
    select.value = selected;
    if (window.SakamotoResizeFilterSelects) {
      window.SakamotoResizeFilterSelects(select.closest(".report-page"));
    }
  }

  function renderTopCategories(page) {
    const body = page.querySelector("[data-top-categories-body]");
    const title = page.querySelector("[data-top-categories-title]");
    if (!body || !title) {
      initializeReport();
      return;
    }
    const limit = page._categoryTopCount === 10 ? 10 : 5;
    const categories = new Map();

    (page._categorySalesRows || []).forEach(function (row) {
      const category = String(row.category || "Uncategorized");
      const netSales = Number(row.netSales);
      const current = categories.get(category) || { category, netSales: 0 };
      current.netSales += Number.isFinite(netSales) ? netSales : 0;
      categories.set(category, current);
    });

    const rankedCategories = Array.from(categories.values()).sort(function (a, b) {
      return b.netSales - a.netSales || a.category.localeCompare(b.category);
    });
    const totalNetSales = rankedCategories.reduce(function (total, row) {
      return total + row.netSales;
    }, 0);

    title.textContent = "Top " + limit + " Categories";
    if (!rankedCategories.length) {
      body.innerHTML = `<tr class="empty-row"><td colspan="4">No category sales found</td></tr>`;
      return;
    }

    body.innerHTML = rankedCategories.slice(0, limit).map(function (row, index) {
      const share = totalNetSales === 0 ? 0 : row.netSales / totalNetSales * 100;
      const rank = index + 1;
      const rankTone = rank <= 2 ? "green" :
        rank <= 4 ? "light-green" :
          rank <= 6 ? "amber" :
            rank <= 8 ? "orange" : "red";
      return `<tr class="rank-tone-${rankTone}">` +
        `<td><span class="top-categories-rank">${rank}</span></td>` +
        `<td>${escapeHtml(row.category)}</td>` +
        `<td>${formatMoney(row.netSales)}</td>` +
        `<td><div class="top-categories-share">` +
          `<div class="top-categories-progress" role="progressbar" aria-label="${escapeHtml(row.category)} share of total net sales" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}">` +
            `<div class="top-categories-progress-bar" style="width: ${share}%"></div>` +
          `</div>` +
          `<span class="top-categories-percent">${share.toFixed(1)}%</span>` +
        `</div></td>` +
        "</tr>";
    }).join("");
  }

  function getTotalPages(page) {
    return Math.max(1, Math.ceil(page._categoryFilteredRows.length / page._categoryRowsPerPage));
  }

  function populateBranchOptions(select, stores) {
    if (!select) return false;
    const selected = select.value;
    const rows = Array.isArray(stores) ? stores : [];
    const showAll = !window.SakamotoStoreAccess ||
      typeof window.SakamotoStoreAccess.canShowAllStoresOption !== "function" ||
      window.SakamotoStoreAccess.canShowAllStoresOption(rows);
    select.innerHTML = (showAll ? '<option value="">All Branches</option>' : "") + rows.map(function (store) {
      return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + "</option>";
    }).join("");
    if (!rows.length) {
      const emptyOption = document.createElement("option");
      emptyOption.value = "__no_stores__";
      emptyOption.textContent = "No branches available";
      emptyOption.disabled = true;
      select.appendChild(emptyOption);
    }
    if (Array.from(select.options).some(function (option) { return option.value === selected; })) {
      select.value = selected;
    } else if (!showAll && rows[0]) {
      select.value = String(rows[0].id);
    } else if (showAll) {
      select.value = "";
    }
    if (!rows.length && select.options[0]) {
      select.value = select.options[0].value;
    }
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(select.closest(".report-page"), rows);
    }
    return select.value !== selected;
  }

  function populateEmployeeOptions(select, employees) {
    if (!select) return false;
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
    const isCustom = page.querySelector("[data-time-filter]").value === "custom";
    const controls = page.querySelector("[data-time-controls]");
    controls.hidden = !isCustom;
    controls.toggleAttribute("hidden", !isCustom);
    controls.setAttribute("aria-hidden", String(!isCustom));
    controls.classList.toggle("visible", isCustom);
    controls.querySelectorAll("select").forEach(function (control) {
      control.disabled = !isCustom;
    });
    if (!isCustom && settings.resetAllDayRange !== false) {
      page.querySelector("[data-start-hour]").value = "0";
      page.querySelector("[data-end-hour]").value = "23";
    }
  }

  function renderTable(page) {
    const body = page.querySelector("[data-report-body]");
    const prevBtn = page.querySelector("[data-prev]");
    const nextBtn = page.querySelector("[data-next]");
    const pageInput = page.querySelector("[data-page-input]");
    const rowsSelect = page.querySelector("[data-rows-select]");
    if (!body || !prevBtn || !nextBtn || !pageInput || !rowsSelect) {
      initializeReport();
      return;
    }

    const totalPages = getTotalPages(page);
    page._categoryCurrentPage = Math.min(Math.max(1, page._categoryCurrentPage), totalPages);

    pageInput.value = page._categoryCurrentPage;

    const hasRows = page._categoryFilteredRows.length > 0;
    prevBtn.disabled = !hasRows || page._categoryCurrentPage <= 1;
    nextBtn.disabled = !hasRows || page._categoryCurrentPage >= totalPages;
    rowsSelect.disabled = !hasRows;

    if (!hasRows) {
      const emptyMessage = page._categorySearchQuery
        ? "No categories match your search"
        : "No category sales found";
      body.innerHTML = `<tr class="empty-row"><td colspan="12"><strong>${emptyMessage}</strong></td></tr>`;
      return;
    }

    const startIndex = (page._categoryCurrentPage - 1) * page._categoryRowsPerPage;
    const endIndex = Math.min(startIndex + page._categoryRowsPerPage, page._categoryFilteredRows.length);
    const visibleRows = page._categoryFilteredRows.slice(startIndex, endIndex);

    body.innerHTML = visibleRows.map(function (row) {
      return "<tr>" +
        `<td><strong>${escapeHtml(row.category)}</strong></td>` +
        `<td>${escapeHtml(valueForColumn(row, "type"))}</td>` +
        `<td>${formatQuantity(row.itemsSold)}</td>` +
        `<td>${formatMoney(row.grossSales)}</td>` +
        `<td>${formatQuantity(row.itemsRefunded)}</td>` +
        `<td>${formatMoney(row.refunds)}</td>` +
        `<td>${formatMoney(row.discounts)}</td>` +
        `<td><strong>${formatMoney(row.netSales)}</strong></td>` +
        `<td>${formatMoney(row.costOfGoods)}</td>` +
        `<td><strong>${formatMoney(row.grossProfit)}</strong></td>` +
        `<td>${formatPercent(row.margin)}</td>` +
        `<td>${formatMoney(row.taxes)}</td>` +
        "</tr>";
    }).join("");

  }

  function valueForColumn(row, key) {
    if (key === "type") return row.type || "Sale";
    return row[key];
  }

  function exportExcel(rows) {
    const html =
      "<table>" +
      "<tr>" + columns.map(c => `<th>${c[1]}</th>`).join("") + "</tr>" +
      rows.map(r =>
        "<tr>" + columns.map(c => `<td>${escapeHtml(valueForColumn(r, c[0]))}</td>`).join("") + "</tr>"
      ).join("") +
      "</table>";

    download("sales-by-category.xls", html, "application/vnd.ms-excel");
  }

  function exportPdf(page, rows) {
    const currencyColumns = new Set(["grossSales", "refunds", "discounts", "netSales", "costOfGoods", "grossProfit", "taxes"]);
    const pdfRows = rows.map(function (row) {
      return columns.map(function (column) {
        const value = valueForColumn(row, column[0]);
        if (currencyColumns.has(column[0])) return Number(value || 0).toFixed(2);
        if (column[0] === "itemsSold" || column[0] === "itemsRefunded") return formatQuantity(value);
        if (column[0] === "margin") return formatPercent(value);
        return String(value == null ? "" : value);
      });
    });
    if (!pdfRows.length) {
      window.SakamotoReportExportModal.showNoRecords(page, "sales by category");
      return;
    }
    const pageWidth = 1191;
    const pageHeight = 842;
    const margin = 30;
    const tableWidth = pageWidth - margin * 2;
    const weights = { category: 2.8, type: 0.8 };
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
        align: ["category", "type"].includes(column[0]) ? "left" : "right"
      };
    });
    const dateRange = page.querySelector("[data-date-label]").textContent.trim();
    const filters = ["[data-store-filter]", "[data-employee-filter]"].map(function (selector) {
      const select = page.querySelector(selector);
      const option = select && select.options[select.selectedIndex];
      return option && option.value ? option.textContent.trim() : "";
    }).filter(Boolean);
    const search = page.querySelector("[data-category-search]").value.trim();
    if (search) filters.push("Search: " + search);
    const metadata = [dateRange].concat(filters).filter(Boolean).join(" | ");
    const categoryColumnIndex = columns.findIndex(function (column) { return column[0] === "category"; });
    const rowLayouts = pdfRows.map(function (row) {
      const categoryLines = categoryPdfWrap(row[categoryColumnIndex], pdfColumns[categoryColumnIndex], 10);
      return {
        row: row,
        categoryLines: categoryLines,
        height: Math.max(18, categoryLines.length * 12 + 6)
      };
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
      categoryPdfText(commands, "Sales by Category", margin, pageHeight - 42, 18, "F2");
      categoryPdfCell(commands, metadata, { x: margin, width: tableWidth - 80, align: "left" }, pageHeight - 62, 10, "F1");
      categoryPdfText(commands, "Page " + (pageIndex + 1) + " of " + rowPages.length, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      categoryPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);
      columns.forEach(function (column, columnIndex) {
        categoryPdfCell(commands, column[1], pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
      });
      categoryPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      if (!pageRows.length) {
        categoryPdfText(commands, "No category sales found.", margin, pageHeight - 135, 10, "F1");
      } else {
        let usedHeight = 0;
        pageRows.forEach(function (layout) {
          const y = pageHeight - 132 - usedHeight;
          layout.row.forEach(function (value, columnIndex) {
            if (columnIndex === categoryColumnIndex) {
              layout.categoryLines.forEach(function (line, lineIndex) {
                categoryPdfText(commands, line, pdfColumns[columnIndex].x, y - lineIndex * 12, 10, "F1");
              });
            } else {
              categoryPdfCell(commands, value, pdfColumns[columnIndex], y, 10, "F1");
            }
          });
          usedHeight += layout.height;
        });
      }
      return commands.join("\n");
    });
    download("sales-by-category.pdf", categoryMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function categoryPdfWrap(value, column, size) {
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

  function categoryPdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value);
    const limit = Math.max(6, Math.floor(column.width / (size * 0.48)));
    const truncated = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(column.x, column.x + column.width - truncated.length * size * 0.48)
      : column.x;
    categoryPdfText(commands, truncated, x, y, size, font);
  }

  function categoryPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + categoryPdfEscape(value) + ") Tj ET");
  }

  function categoryPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function categoryPdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function categoryMinimalPdf(pageContents, width, height) {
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

  function formatQuantity(value) {
    return Number(value || 0).toLocaleString("en-PH");
  }

  function formatPercent(value) {
    return Number(value || 0).toLocaleString("en-PH") + "%";
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c];
    });
  }
})();
