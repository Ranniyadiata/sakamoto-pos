(function () {
  document.addEventListener("DOMContentLoaded", function () {
    if (!/\/reports\/inventory-reports\.html$/i.test(window.location.pathname)) return;

    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;
    if (!window.SakamotoReportDateRangePicker || !window.SakamotoStoreAccess) {
      throw new Error("Inventory Reports filters could not be initialized. Refresh the page and try again.");
    }

    page.innerHTML = `
      <section class="report-page inventory-reports-page" aria-label="Inventory Reports">
        <div class="report-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("inventory-reports")}
          <label class="filter-control" for="inventory-reports-store-filter">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
            <select class="filter-select" id="inventory-reports-store-filter" data-store-filter data-page-managed-store-filter="true" data-keep-single-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true">
              <option value="">Loading branches...</option>
            </select>
          </label>
        </div>
        <section class="inventory-reports-summary-grid" aria-label="Inventory summary">
          <article class="inventory-reports-summary-card">
            <span>Current Stock Value</span>
            <strong aria-label="Current stock value unavailable">—</strong>
            <small>Based on the recorded unit cost</small>
          </article>
          <article class="inventory-reports-summary-card inventory-loss">
            <span>Inventory Loss</span>
            <strong aria-label="Inventory loss unavailable">—</strong>
            <small>Total value of lost inventory</small>
          </article>
        </section>
        <section class="inventory-loss-charts" aria-label="Inventory loss charts">
          <article class="inventory-loss-chart-panel" aria-labelledby="inventory-loss-trend-title">
            <h2 id="inventory-loss-trend-title">Inventory Loss Trend</h2>
            <div class="inventory-loss-chart-empty" role="status">Chart will appear when inventory loss data is available.</div>
          </article>
          <article class="inventory-loss-chart-panel" aria-labelledby="inventory-loss-reason-title">
            <h2 id="inventory-loss-reason-title">Losses by Reason</h2>
            <div class="inventory-loss-chart-empty" role="status">Chart will appear when inventory loss data is available.</div>
          </article>
        </section>
      </section>`;

    injectSummaryCardStyles();
    window.SakamotoReportDateRangePicker.bind(page);
    loadStores(page);
  });

  function injectSummaryCardStyles() {
    if (document.getElementById("inventory-reports-summary-card-styles")) return;
    const style = document.createElement("style");
    style.id = "inventory-reports-summary-card-styles";
    style.textContent = `
      .inventory-reports-summary-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        min-width: 0;
      }
      .inventory-reports-summary-card {
        display: grid;
        align-content: center;
        gap: 4px;
        min-width: 0;
        min-height: 68px;
        padding: 10px 14px;
        border: 1px solid #dde1e6;
        border-left: 4px solid #16a34a;
        border-radius: 6px;
        background: #fff;
        box-shadow: 0 1px 3px rgba(17, 24, 39, .06);
      }
      .inventory-reports-summary-card.inventory-loss {
        border-left-color: #dc2626;
      }
      .inventory-reports-summary-card > span {
        overflow: hidden;
        color: #667085;
        font-size: .78rem;
        font-weight: 800;
        line-height: 1.2;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .inventory-reports-summary-card > strong {
        overflow: hidden;
        color: #111827;
        font-size: 1.1rem;
        font-weight: 900;
        line-height: 1.15;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .inventory-reports-summary-card > small {
        overflow: hidden;
        color: #737b86;
        font-size: .72rem;
        font-weight: 650;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .inventory-loss-charts {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
        min-width: 0;
      }
      .inventory-loss-chart-panel {
        display: grid;
        grid-template-rows: auto minmax(190px, 1fr);
        gap: 12px;
        min-width: 0;
        padding: 14px;
        border: 1px solid #dde1e6;
        border-radius: 6px;
        background: #fff;
        box-shadow: 0 1px 3px rgba(17, 24, 39, .06);
        font-family: inherit;
      }
      .inventory-loss-chart-panel > h2 {
        margin: 0;
        color: #20242a;
        font: inherit;
        font-size: .88rem;
        font-weight: 700;
      }
      .inventory-loss-chart-empty {
        display: grid;
        place-items: center;
        min-width: 0;
        min-height: 190px;
        padding: 16px;
        border: 1px dashed #e1e5ea;
        border-radius: 4px;
        color: #667085;
        font-size: .82rem;
        font-weight: 600;
        text-align: center;
      }
      @media (max-width: 640px) {
        .inventory-reports-summary-grid {
          grid-template-columns: minmax(0, 1fr);
        }
        .inventory-loss-charts {
          grid-template-columns: minmax(0, 1fr);
        }
      }
    `;
    document.head.appendChild(style);
  }

  async function loadStores(page) {
    const select = page.querySelector("[data-store-filter]");
    try {
      const stores = await window.SakamotoStoreAccess.getAccessibleStores();
      if (!page.isConnected || !select) return;

      const rows = Array.isArray(stores) ? stores : [];
      const showAll = window.SakamotoStoreAccess.canShowAllStoresOption(rows);
      select.innerHTML = (showAll ? '<option value="">All Branches</option>' : "") + rows.map(function (store) {
        const option = document.createElement("option");
        option.value = String(store.id);
        option.textContent = store.name || "Branch";
        return option.outerHTML;
      }).join("");
      if (!showAll && rows[0]) select.value = String(rows[0].id);

      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, rows);
      if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
    } catch (error) {
      if (!page.isConnected || !select) return;
      console.error("[REPORT] inventory reports branch loading failed", error);
      select.innerHTML = '<option value="">Unable to load branches</option>';
    }
  }
})();
