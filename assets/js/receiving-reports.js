(function () {
  const columns = [
    ["transferNumber", "Transfer Number"],
    ["transferDate", "Transfer Date"],
    ["fromBranch", "From Branch"],
    ["toBranch", "To Branch"],
    ["receivedBy", "Received By"],
    ["status", "Status"]
  ];

  function start() {
    if (!/\/owner\/reports\/receiving-reports(?:\.html)?$/i.test(window.location.pathname)) return;
    waitForWorkspace(0);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  function waitForWorkspace(attempt) {
    const page = document.querySelector(".owner-page");
    if (page && window.SakamotoApi && window.SakamotoApi.getReceivingReports && window.SakamotoReportDateRangePicker) {
      render(page);
      return;
    }
    if (attempt >= 50) return;
    window.setTimeout(function () { waitForWorkspace(attempt + 1); }, 50);
  }

  function render(page) {
    const state = {
      rows: [],
      page: 1,
      pageSize: 10,
      total: 0,
      totalPages: 1,
      sortBy: "transferDate",
      sortDir: "desc",
      loadSequence: 0,
      searchTimer: null
    };
    page.innerHTML = markup();
    const range = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: range[0],
      endDate: range[1],
      activePreset: "",
      onApply: function () {
        state.page = 1;
        load(page, state);
      }
    });
    bind(page, state);
    refreshBranchOptions(page);
    load(page, state);
  }

  function markup() {
    return `
      <section class="report-page receiving-reports-page" aria-label="Receiving Reports">
        <div class="report-toolbar receiving-reports-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("receiving-reports")}
          <label class="filter-control receiving-reports-filter" for="receiving-branch-filter">
            ${storeIcon()}
            <select class="filter-select" id="receiving-branch-filter" data-branch-filter data-page-managed-store-filter="true" data-native-report-filter="true" data-menu-skip-selected="true" aria-label="Branch">
              <option value="">All Branches</option>
            </select>
          </label>
          <label class="filter-control receiving-reports-filter" for="receiving-receiver-filter">
            ${personIcon()}
            <select class="filter-select" id="receiving-receiver-filter" data-received-by data-native-report-filter="true" data-menu-skip-selected="true" aria-label="Received By">
              <option value="">All Receivers</option>
            </select>
          </label>
          <label class="filter-control receiving-reports-filter" for="receiving-status-filter">
            ${statusIcon()}
            <select class="filter-select" id="receiving-status-filter" data-status data-native-report-filter="true" data-menu-skip-selected="true" aria-label="Status">
              <option value="">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="partial">Partial</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
        </div>

        <section class="export-panel receiving-reports-panel" aria-label="Receiving report table">
          <div class="export-header receiving-reports-header">
            <h2 class="report-table-heading report-main-heading">Receiving Reports</h2>
            <div class="export-actions receiving-reports-actions">
              <label class="search-field receiving-reports-search">
                ${searchIcon()}
                <input type="search" data-search placeholder="Search receiving records" aria-label="Search receiving records">
              </label>
              <select class="export-select receiving-report-export" data-export aria-label="Export report">
                <option value="">Export</option>
                <option value="pdf">PDF</option>
              </select>
            </div>
          </div>
          <div class="table-wrap receiving-reports-table-wrap">
            <table class="report-table receiving-reports-table" data-dynamic-table="true">
              <thead>
                <tr>
                  <th class="receiving-report-selection-cell">
                    <input class="select-all" type="checkbox" data-select-all aria-label="Select all receiving reports">
                  </th>
                  ${columns.map(function (column) {
                  return '<th><button class="receiving-report-sort" type="button" data-sort="' + column[0] + '">' +
                    '<span>' + column[1] + '</span></button></th>';
                }).join("")}</tr>
              </thead>
              <tbody data-report-body>
                <tr class="receiving-reports-empty"><td colspan="7"><strong>Loading receiving reports...</strong></td></tr>
              </tbody>
            </table>
          </div>
          <div class="table-footer receiving-reports-footer">
            <div class="pager receiving-reports-pager">
              <button type="button" data-previous>Previous</button>
              <button type="button" data-next>Next</button>
              <span>Page:</span>
              <input class="small-input" type="number" min="1" value="1" data-page aria-label="Current page">
              <span data-page-total>of 1</span>
            </div>
            <label class="table-settings receiving-reports-page-size">
              <span>Rows per page:</span>
              <select class="rows-select" data-page-size aria-label="Rows per page">
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </label>
          </div>
        </section>
        <div class="receiving-reports-feedback" data-report-feedback role="status" aria-live="polite" hidden></div>
      </section>`;
  }

  function bind(page, state) {
    ["[data-branch-filter]", "[data-received-by]", "[data-status]"].forEach(function (selector) {
      page.querySelector(selector).addEventListener("change", function () {
        state.page = 1;
        load(page, state);
      });
    });
    page.querySelector("[data-search]").addEventListener("input", function () {
      debounceLoad(page, state);
    });
    page.querySelector("[data-page-size]").addEventListener("change", function (event) {
      state.pageSize = Number(event.target.value || 10);
      state.page = 1;
      load(page, state);
    });
    page.querySelector("[data-previous]").addEventListener("click", function () {
      state.page = Math.max(1, state.page - 1);
      load(page, state);
    });
    page.querySelector("[data-next]").addEventListener("click", function () {
      state.page = Math.min(state.totalPages, state.page + 1);
      load(page, state);
    });
    page.querySelector("[data-page]").addEventListener("change", function (event) {
      state.page = Math.min(state.totalPages, Math.max(1, Number(event.target.value || 1)));
      load(page, state);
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
        load(page, state);
      });
    });
    page.querySelector("[data-select-all]").addEventListener("change", function (event) {
      page.querySelectorAll("[data-report-check]").forEach(function (checkbox) {
        checkbox.checked = event.currentTarget.checked;
      });
      updateSelectionState(page);
    });
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      const format = event.target.value;
      event.target.value = "";
      if (format === "pdf") exportSelectedReports(page, state);
    });
    window.addEventListener("sakamoto:inventory-updated", function () {
      state.page = 1;
      load(page, state);
    });
    window.addEventListener("sakamoto:stores-changed", function () {
      state.page = 1;
      refreshBranchOptions(page);
      load(page, state);
    });
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt" || event.key === "sakamotoStoresUpdatedAt") {
        state.page = 1;
        if (event.key === "sakamotoStoresUpdatedAt") refreshBranchOptions(page);
        load(page, state);
      }
    });
  }

  function debounceLoad(page, state) {
    window.clearTimeout(state.searchTimer);
    state.searchTimer = window.setTimeout(function () {
      state.page = 1;
      load(page, state);
    }, 250);
  }

  async function load(page, state) {
    const loadSequence = ++state.loadSequence;
    const body = page.querySelector("[data-report-body]");
    body.innerHTML = '<tr class="receiving-reports-empty"><td colspan="7"><strong>Loading receiving reports...</strong></td></tr>';
    updateSelectionState(page);
    try {
      const result = await window.SakamotoApi.getReceivingReports({
        startDate: value(page, "[data-start-date]"),
        endDate: value(page, "[data-end-date]"),
        branchId: value(page, "[data-branch-filter]"),
        receivedBy: value(page, "[data-received-by]"),
        status: value(page, "[data-status]"),
        search: value(page, "[data-search]"),
        sortBy: state.sortBy,
        sortDir: state.sortDir,
        page: state.page,
        pageSize: state.pageSize
      });
      if (loadSequence !== state.loadSequence) return;
      state.rows = result.rows || [];
      state.total = Number(result.pagination?.total || 0);
      state.totalPages = Math.max(1, Number(result.pagination?.totalPages || 1));
      state.page = Math.min(state.totalPages, Math.max(1, Number(result.pagination?.page || state.page)));
      populateFilters(page, result.filters || {});
      renderTable(page, state);
      refreshSelects(page);
    } catch (error) {
      if (loadSequence !== state.loadSequence) return;
      state.rows = [];
      state.total = 0;
      state.totalPages = 1;
      state.page = 1;
      body.innerHTML = '<tr class="receiving-reports-empty"><td colspan="7"><strong>Unable to load receiving reports</strong><span>' +
        escapeHtml(error.message || "Request failed.") + "</span></td></tr>";
      updatePager(page, state);
      updateSelectionState(page);
    }
  }

  function renderTable(page, state) {
    const body = page.querySelector("[data-report-body]");
    if (!state.rows.length) {
      body.innerHTML = '<tr class="receiving-reports-empty"><td colspan="7"><strong>No receiving records found</strong><span>No completed, partial, or rejected transfers match the selected filters.</span></td></tr>';
    } else {
      body.innerHTML = state.rows.map(function (row, index) {
        return '<tr class="receiving-report-row" data-row-index="' + index + '" tabindex="0" aria-label="View receiving report ' +
          escapeHtml(row.transferNumber) + '">' +
          '<td class="receiving-report-selection-cell"><input type="checkbox" data-report-check="' +
          escapeHtml(row.id || row.transferNumber) + '" aria-label="Select receiving report ' +
          escapeHtml(row.transferNumber) + '"></td>' +
          "<td>" + escapeHtml(row.transferNumber) + "</td>" +
          "<td>" + escapeHtml(formatDate(row.transferDate)) + "</td>" +
          "<td>" + escapeHtml(row.fromBranch || "Not recorded") + "</td>" +
          "<td>" + escapeHtml(row.toBranch || "Not recorded") + "</td>" +
          "<td>" + escapeHtml(row.receivedBy || "Not received") + "</td>" +
          '<td><span class="receiving-report-status ' + statusClass(row.status) + '">' + escapeHtml(row.status) + "</span></td>" +
          "</tr>";
      }).join("");
      body.querySelectorAll("[data-row-index]").forEach(function (rowElement) {
        rowElement.addEventListener("click", function (event) {
          if (event.target.closest("input, button, a, label")) return;
          openDetailPage(state.rows[Number(rowElement.dataset.rowIndex)]);
        });
        rowElement.addEventListener("keydown", function (event) {
          if (event.key !== "Enter" && event.key !== " ") return;
          if (event.target.closest("input, button, a, label")) return;
          event.preventDefault();
          openDetailPage(state.rows[Number(rowElement.dataset.rowIndex)]);
        });
      });
      body.querySelectorAll("[data-report-check]").forEach(function (checkbox) {
        checkbox.addEventListener("change", function () {
          updateSelectionState(page);
        });
      });
    }
    updatePager(page, state);
    updateSelectionState(page);
  }

  function updateSelectionState(page) {
    const checkboxes = Array.from(page.querySelectorAll("[data-report-check]"));
    const selectedCount = checkboxes.filter(function (checkbox) {
      const selected = checkbox.checked;
      const row = checkbox.closest(".receiving-report-row");
      if (row) {
        row.classList.toggle("is-selected", selected);
        row.setAttribute("aria-selected", String(selected));
      }
      return selected;
    }).length;
    const selectAll = page.querySelector("[data-select-all]");
    const exportSelect = page.querySelector("[data-export]");

    selectAll.disabled = checkboxes.length === 0;
    selectAll.checked = checkboxes.length > 0 && selectedCount === checkboxes.length;
    selectAll.indeterminate = selectedCount > 0 && selectedCount < checkboxes.length;
    exportSelect.disabled = selectedCount === 0 && checkboxes.length > 0;
  }

  function updatePager(page, state) {
    page.querySelector("[data-page]").value = state.page;
    page.querySelector("[data-page-total]").textContent = "of " + state.totalPages;
    page.querySelector("[data-previous]").disabled = state.page <= 1;
    page.querySelector("[data-next]").disabled = state.page >= state.totalPages;
    page.querySelector("[data-page-size]").value = String(state.pageSize);
  }

  function populateFilters(page, filters) {
    populateSelect(page.querySelector("[data-received-by]"), "All Receivers", filters.receivers, "name");
  }

  async function refreshBranchOptions(page) {
    const select = page.querySelector("[data-branch-filter]");
    const storeAccess = window.SakamotoStoreAccess;
    try {
      const stores = storeAccess && typeof storeAccess.getAccessibleStores === "function"
        ? await storeAccess.getAccessibleStores(true)
        : (await window.SakamotoApi.getStores()).stores || [];
      populateSelect(select, "All Branches", stores, "id");
      refreshSelects(page);
      applyBranchFilterVisibility(page, stores);
    } catch (error) {
      console.error("[RECEIVING REPORT] Unable to load authorized branch options", error);
      const current = select.value;
      select.innerHTML = '<option value="">Unable to load branches</option>';
      select.value = current;
      refreshSelects(page);
    }
  }

  function populateSelect(select, allLabel, rows, valueKey) {
    const current = select.value;
    const options = rows || [];
    select.innerHTML = '<option value="">' + allLabel + "</option>" + options.map(function (row) {
      return '<option value="' + escapeHtml(row[valueKey]) + '">' + escapeHtml(row.name) + "</option>";
    }).join("");
    if (Array.from(select.options).some(function (option) { return option.value === current; })) select.value = current;
  }

  function applyBranchFilterVisibility(page, branches) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, branches);
    }
  }

  function openDetailPage(row) {
    if (!row) return;
    const identifier = row.id || row.transferNumber;
    window.location.href = "receiving-report-details.html?id=" + encodeURIComponent(identifier);
  }

  async function exportSelectedReports(page, state) {
    const selectedIdentifiers = Array.from(page.querySelectorAll("[data-report-check]:checked")).map(function (checkbox) {
      return checkbox.dataset.reportCheck;
    }).filter(Boolean);
    if (!selectedIdentifiers.length) {
      if (!state.total) {
        window.SakamotoReportExportModal.showNoRecords(page, "receiving");
        return;
      }
      showReportFeedback(page, "Please select at least one receiving report.", true);
      return;
    }

    const exportSelect = page.querySelector("[data-export]");
    exportSelect.disabled = true;
    showReportFeedback(page, "Generating receiving report PDF...", false);
    try {
      await window.SakamotoApi.downloadReceivingReportsPdf(selectedIdentifiers);
      showReportFeedback(page, "", false);
    } catch (error) {
      showReportFeedback(page, error.message || "Unable to export the selected receiving reports.", true);
    } finally {
      updateSelectionState(page);
    }
  }

  function showReportFeedback(page, message, isError) {
    const feedback = page.querySelector("[data-report-feedback]");
    if (!feedback) return;
    feedback.textContent = message || "";
    feedback.className = "receiving-reports-feedback" + (isError ? " error" : " success");
    feedback.hidden = !message;
  }

  function value(root, selector) {
    const element = root.querySelector(selector);
    return element ? String(element.value || "").trim() : "";
  }

  function refreshSelects(page) {
    if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
  }

  function statusClass(status) {
    const value = String(status || "").toLowerCase();
    return value === "partial" ? "partial" : value === "rejected" ? "rejected" : "completed";
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("en-PH", { year: "numeric", month: "short", day: "2-digit" }).format(date);
  }

  function storeIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>';
  }

  function personIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>';
  }

  function statusIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l5 5L20 6"></path></svg>';
  }

  function searchIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>';
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      }[character];
    });
  }
})();
