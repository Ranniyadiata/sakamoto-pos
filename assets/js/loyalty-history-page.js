(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;
    injectStyles();

    let activities = [];
    let stores = [];

    page.innerHTML = [
      '<section class="loyalty-history-page" aria-label="Loyalty history">',
      '  <div class="page-toolbar">',
      '    <div class="page-title"><h1>Loyalty History</h1></div>',
      '    <div class="toolbar-actions">',
      '      <label class="search-field"><input type="search" data-history-search placeholder="Search customer, branch, user, reference"></label>',
      '      <label class="filter-control"><input type="date" data-history-start aria-label="Start date"></label>',
      '      <label class="filter-control"><input type="date" data-history-end aria-label="End date"></label>',
      '      <label class="filter-control"><select data-history-branch><option value="">All Branches</option></select></label>',
      '      <label class="filter-control"><select data-history-action><option value="">All Activity</option><option value="earned">Earned</option><option value="redeemed">Redeemed</option><option value="adjusted">Manual Adjustment</option></select></label>',
      '      <select class="export-select" data-history-export aria-label="Export loyalty history"><option value="">Export</option><option value="csv">CSV</option><option value="excel">Excel</option><option value="pdf">PDF</option></select>',
      '    </div>',
      '  </div>',
      '  <section class="table-panel">',
      '    <div class="table-header"><div><h2>Point Activity</h2><span class="table-count" data-history-count></span></div><button class="secondary-button" type="button" data-history-refresh>Refresh</button></div>',
      '    <div class="table-wrap">',
      '      <table class="history-table">',
      '        <thead><tr><th>Date</th><th>Customer</th><th>Earned Points</th><th>Redeemed Points</th><th>Manual Adjustment</th><th>Branch</th><th>User</th><th>Transaction Reference</th></tr></thead>',
      '        <tbody data-history-rows><tr class="empty-row"><td colspan="8">Loading loyalty history...</td></tr></tbody>',
      '      </table>',
      '    </div>',
      '  </section>',
      '</section>'
    ].join("");

    const rowsTarget = page.querySelector("[data-history-rows]");
    const countTarget = page.querySelector("[data-history-count]");
    const searchInput = page.querySelector("[data-history-search]");
    const startInput = page.querySelector("[data-history-start]");
    const endInput = page.querySelector("[data-history-end]");
    const branchSelect = page.querySelector("[data-history-branch]");
    const actionSelect = page.querySelector("[data-history-action]");
    const exportSelect = page.querySelector("[data-history-export]");

    searchInput.addEventListener("input", renderRows);
    branchSelect.addEventListener("change", loadHistory);
    actionSelect.addEventListener("change", loadHistory);
    startInput.addEventListener("change", loadHistory);
    endInput.addEventListener("change", loadHistory);
    page.querySelector("[data-history-refresh]").addEventListener("click", loadHistory);
    exportSelect.addEventListener("change", exportHistory);

    loadHistory();

    async function loadHistory() {
      rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="8">Loading loyalty history...</td></tr>';
      try {
        const result = await window.SakamotoApi.getLoyaltyHistory({
          startDate: startInput.value,
          endDate: endInput.value,
          storeId: branchSelect.value,
          action: actionSelect.value,
          limit: 500
        });
        activities = result.activities || result.activity || [];
        stores = result.filters && result.filters.stores || stores;
        populateBranches();
        renderRows();
      } catch (error) {
        activities = [];
        countTarget.textContent = "0 records";
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="8">' + escapeHtml(error.message || "Unable to load loyalty history.") + '</td></tr>';
      }
    }

    function populateBranches() {
      const selected = branchSelect.value;
      branchSelect.innerHTML = '<option value="">All Branches</option>' + branches.map(function (store) {
        return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + '</option>';
      }).join("");
      if (Array.from(branchSelect.options).some(function (option) { return option.value === selected; })) branchSelect.value = selected;
    }

    function filteredActivities() {
      const query = searchInput.value.trim().toLowerCase();
      if (!query) return activities.slice();
      return activities.filter(function (entry) {
        return [
          entry.customerName, entry.customer_name, entry.customerId, entry.customer_id,
          entry.branchName, entry.branch_name, entry.storeName, entry.store_name,
          entry.userName, entry.user_name, entry.referenceId, entry.reference_id, entry.note
        ].join(" ").toLowerCase().includes(query);
      });
    }

    function renderRows() {
      const rows = filteredActivities();
      countTarget.textContent = rows.length + " record" + (rows.length === 1 ? "" : "s");
      rowsTarget.innerHTML = rows.length ? rows.map(rowMarkup).join("") : '<tr class="empty-row"><td colspan="8">No loyalty activity found.</td></tr>';
    }

    function rowMarkup(entry) {
      const earned = Number(entry.earnedPoints ?? entry.earned_points ?? 0);
      const redeemed = Number(entry.redeemedPoints ?? entry.redeemed_points ?? 0);
      const manual = Number(entry.manualAdjustment ?? entry.manual_adjustment ?? 0);
      return [
        '<tr>',
        '<td>' + escapeHtml(formatDateTime(entry.createdAt || entry.created_at)) + '</td>',
        '<td><strong>' + escapeHtml(entry.customerName || entry.customer_name || "Customer") + '</strong><span>' + escapeHtml(entry.customerId || entry.customer_id || "") + '</span></td>',
        '<td class="points credit">' + (earned ? escapeHtml(formatNumber(earned)) : "0") + '</td>',
        '<td class="points debit">' + (redeemed ? escapeHtml(formatNumber(redeemed)) : "0") + '</td>',
        '<td class="points ' + (manual < 0 ? "debit" : manual > 0 ? "credit" : "") + '">' + escapeHtml(formatSigned(manual)) + '</td>',
        '<td>' + escapeHtml(entry.branchName || entry.branch_name || entry.storeName || entry.store_name || "Unassigned Branch") + '</td>',
        '<td>' + escapeHtml(entry.userName || entry.user_name || "") + '</td>',
        '<td>' + escapeHtml(entry.referenceId || entry.reference_id || "") + '</td>',
        '</tr>'
      ].join("");
    }

    function exportHistory() {
      const value = exportSelect.value;
      if (!value) return;
      const table = page.querySelector(".history-table");
      const headers = Array.from(table.querySelectorAll("thead th")).map(function (cell) { return cell.textContent.trim(); });
      const rows = Array.from(table.querySelectorAll("tbody tr")).filter(function (row) {
        return !row.classList.contains("empty-row");
      }).map(function (row) {
        return Array.from(row.children).map(function (cell) { return cell.textContent.trim(); });
      });
      if (value === "csv") downloadFile("loyalty-history.csv", csv(headers, rows), "text/csv;charset=utf-8");
      if (value === "excel") downloadFile("loyalty-history.xls", htmlTable(headers, rows), "application/vnd.ms-excel");
      if (value === "pdf") window.print();
      exportSelect.value = "";
    }

    function csv(headers, rows) {
      return [headers].concat(rows).map(function (row) {
        return row.map(function (value) { return '"' + String(value).replace(/"/g, '""') + '"'; }).join(",");
      }).join("\n");
    }

    function htmlTable(headers, rows) {
      return "<table><thead><tr>" + headers.map(function (value) { return "<th>" + escapeHtml(value) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (row) { return "<tr>" + row.map(function (value) { return "<td>" + escapeHtml(value) + "</td>"; }).join("") + "</tr>"; }).join("") +
        "</tbody></table>";
    }

    function downloadFile(filename, content, type) {
      const blob = new Blob([content], { type: type });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }

    function formatDateTime(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
    }

    function formatNumber(value) {
      return new Intl.NumberFormat("en-US").format(Number(value || 0));
    }

    function formatSigned(value) {
      const number = Number(value || 0);
      if (!number) return "0";
      return (number > 0 ? "+" : "") + formatNumber(number);
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }
  });

  function injectStyles() {
    if (document.querySelector("#loyalty-history-page-styles")) return;
    const style = document.createElement("style");
    style.id = "loyalty-history-page-styles";
    style.textContent = [
      '.loyalty-history-page{display:grid;gap:16px;min-width:0;max-width:100%}',
      '.loyalty-history-page .page-toolbar,.loyalty-history-page .toolbar-actions,.loyalty-history-page .table-header{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.loyalty-history-page .page-toolbar,.loyalty-history-page .table-header{justify-content:space-between}',
      '.loyalty-history-page .page-title h1,.loyalty-history-page h2{margin:0;color:#111827;letter-spacing:0}.loyalty-history-page .page-title h1{font-size:1.22rem;font-weight:800}.loyalty-history-page h2{font-size:.98rem;font-weight:800}',
      '.loyalty-history-page .search-field,.loyalty-history-page .filter-control,.loyalty-history-page .export-select,.loyalty-history-page .secondary-button{min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:inline-flex;align-items:center;justify-content:center;font:inherit;font-size:.88rem;font-weight:700;padding:0 12px}',
      '.loyalty-history-page .secondary-button,.loyalty-history-page .export-select{cursor:pointer}.loyalty-history-page .search-field{justify-content:flex-start;min-width:min(360px,100%)}',
      '.loyalty-history-page input,.loyalty-history-page select{border:0;outline:0;background:transparent;color:#111827;font:inherit;font-weight:650}',
      '.loyalty-history-page .table-panel{min-width:0;overflow:hidden;background:#fff;border:1px solid #d9dee5;border-radius:8px;box-shadow:0 1px 2px rgba(16,24,40,.06)}',
      '.loyalty-history-page .table-header{min-height:58px;border-bottom:1px solid #edf0f3;padding:12px 18px}.loyalty-history-page .table-count{color:#667085;font-size:.86rem;font-weight:650}',
      '.loyalty-history-page .table-wrap{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}.loyalty-history-page .history-table{width:100%;min-width:1120px;border-collapse:collapse}',
      '.loyalty-history-page th,.loyalty-history-page td{border-bottom:1px solid #edf0f3;padding:14px 18px;text-align:left;vertical-align:middle;white-space:nowrap}.loyalty-history-page th{background:#FFF1F3;color:#475467;font-size:.78rem;font-weight:800}.loyalty-history-page td{color:#111827;font-size:.9rem;font-weight:650}',
      '.loyalty-history-page td strong{display:block}.loyalty-history-page td span{display:block;color:#667085;font-size:.8rem;margin-top:2px}.loyalty-history-page .points{text-align:right;font-variant-numeric:tabular-nums}.loyalty-history-page .credit{color:#166534}.loyalty-history-page .debit{color:#b42318}',
      '.loyalty-history-page .empty-row td{text-align:center;color:#667085;padding:34px 18px}',
      '@media(max-width:900px){.loyalty-history-page .toolbar-actions,.loyalty-history-page .search-field,.loyalty-history-page .filter-control,.loyalty-history-page .export-select,.loyalty-history-page .secondary-button{width:100%}}'
    ].join("");
    document.head.appendChild(style);
  }
})();
