(function () {
  document.addEventListener("DOMContentLoaded", function () {
    initializeWhenReady();
  });

  function initializeWhenReady() {
    const page = document.querySelector(".owner-page");
    if (!page) {
      const observer = new MutationObserver(function () {
        const current = document.querySelector(".owner-page");
        if (!current) return;
        observer.disconnect();
        render(current);
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      window.setTimeout(function () { observer.disconnect(); }, 5000);
      return;
    }
    render(page);
  }

  function render(page) {
    page.innerHTML = [
      '<section class="report-page payment-type-report" aria-label="Sales by payment type report">',
      ' <header class="report-heading"><h1>Sales by Payment Type</h1><p>Compare completed sales by payment category.</p></header>',
      ' <form class="report-toolbar" data-report-filters>',
      '  <label class="filter-control">Start date <input name="startDate" type="date"></label>',
      '  <label class="filter-control">End date <input name="endDate" type="date"></label>',
      '  <label class="filter-control">Branch <select name="storeId"><option value="">All accessible branches</option></select></label>',
      '  <button class="primary-button" type="submit">Apply filters</button>',
      ' </form>',
      ' <p class="report-status" data-report-status role="status" aria-live="polite"></p>',
      ' <section class="report-summary-grid" data-report-summary aria-label="Report totals"></section>',
      ' <section class="table-panel"><div class="table-scroll"><table><thead><tr>',
      '  <th>Payment Type</th><th>Transactions</th><th>Items Sold</th><th>Items Refunded</th>',
      '  <th>Gross Sales</th><th>Discounts</th><th>Refunds</th><th>Net Sales</th><th>Taxes</th>',
      ' </tr></thead><tbody data-report-rows><tr><td colspan="9">Loading report...</td></tr></tbody></table></div></section>',
      '</section>'
    ].join("");
    const form = page.querySelector("[data-report-filters]");
    const rows = page.querySelector("[data-report-rows]");
    const status = page.querySelector("[data-report-status]");
    const today = localDateString(new Date());
    form.elements.startDate.value = today;
    form.elements.endDate.value = today;
    loadStores(form.elements.storeId);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      loadReport();
    });
    loadReport();

    async function loadStores(select) {
      try {
        const result = await window.SakamotoApi.getStores();
        const stores = Array.isArray(result) ? result : result.stores || [];
        stores.forEach(function (store) {
          const option = document.createElement("option");
          option.value = String(store.id || store.storeId || "");
          option.textContent = String(store.name || store.storeName || "Branch");
          select.appendChild(option);
        });
      } catch (_error) {
        status.textContent = "Branch filters are unavailable. Showing your accessible branches.";
      }
    }

    async function loadReport() {
      rows.innerHTML = '<tr><td colspan="9">Loading report...</td></tr>';
      status.textContent = "";
      try {
        const result = await window.SakamotoApi.getSalesByPaymentTypeReport({
          startDate: form.elements.startDate.value,
          endDate: form.elements.endDate.value,
          storeId: form.elements.storeId.value
        });
        const reportRows = Array.isArray(result.rows) ? result.rows : [];
        rows.innerHTML = reportRows.length ? reportRows.map(rowMarkup).join("") : '<tr><td colspan="9">No sales found for these filters.</td></tr>';
        renderSummary(page.querySelector("[data-report-summary]"), result.summary || {});
      } catch (error) {
        rows.innerHTML = '<tr><td colspan="9">Unable to load this report.</td></tr>';
        status.textContent = error.message || "Unable to load this report.";
      }
    }
  }

  function rowMarkup(row) {
    return "<tr>" + [
      cell(row.paymentType), cell(number(row.transactions)), cell(number(row.itemsSold)), cell(number(row.itemsRefunded)),
      moneyCell(row.grossSales), moneyCell(row.discounts), moneyCell(row.refunds), moneyCell(row.netSales), moneyCell(row.taxes)
    ].join("") + "</tr>";
  }

  function renderSummary(target, summary) {
    const items = [
      ["Transactions", number(summary.transactions)], ["Gross Sales", formatMoney(summary.grossSales)],
      ["Discounts", formatMoney(summary.discounts)], ["Refunds", formatMoney(summary.refunds)],
      ["Net Sales", formatMoney(summary.netSales)], ["Taxes", formatMoney(summary.taxes)]
    ];
    target.innerHTML = items.map(function (item) {
      return '<article class="summary-card"><span>' + escapeHtml(item[0]) + '</span><strong>' + escapeHtml(item[1]) + '</strong></article>';
    }).join("");
  }

  function cell(value) { return "<td>" + escapeHtml(value) + "</td>"; }
  function moneyCell(value) { return "<td>" + escapeHtml(formatMoney(value)) + "</td>"; }
  function formatMoney(value) {
    return "₱" + Number(value || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function number(value) { return Number(value || 0).toLocaleString("en-PH"); }
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character];
    });
  }
  function localDateString(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }
})();
