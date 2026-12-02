(function () {
  window.SakamotoDiscountsReportLive = true;

  const columns = [
    ["discountName", "Discount Name"],
    ["restriction", "Restriction"],
    ["discountsApplied", "Discounts Applied"],
    ["amountDiscounted", "Amount Discounted"],
    ["approvedBy", "Approved / Applied By"]
  ];

  document.addEventListener("DOMContentLoaded", function () {
    if (!/\/reports\/discounts?(?:\.html)?$/i.test(window.location.pathname)) return;
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi || !window.SakamotoApi.getDiscountReport || !window.SakamotoReportDateRangePicker) return;
    render(page);
  });

  function render(page) {
    const defaultRange = defaultDateRange();
    const state = {
      rows: [],
      filteredRows: [],
      page: 1,
      pageSize: 10,
      search: "",
      topLimit: 5,
      loadId: 0,
      storeLoadId: 0
    };

    page.classList.add("manager-report-wide-page");
    page.innerHTML = `
      <section class="report-page discounts-live-page" aria-label="Discounts report">
        <div class="report-toolbar discounts-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("discounts")}
          <label class="filter-control compact-select" for="store-filter">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
            <select class="filter-select" id="store-filter" data-store-filter data-page-managed-store-filter="true" data-keep-single-store-filter="true" data-native-report-filter="true" aria-label="Branch" data-menu-skip-selected="true"><option value="">All Branches</option></select>
          </label>
          <div class="time-filter">
            <label class="filter-control compact-select" for="time-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"></path><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"></path></svg>
              <select class="filter-select" id="time-filter" data-time-filter data-native-report-filter="true" aria-label="Time filter" data-menu-skip-selected="true"><option value="allDay">All Day</option><option value="custom">Custom Period</option></select>
            </label>
            <div class="custom-time-controls" data-time-controls hidden aria-label="Custom time range">
              <select class="time-select" data-start-hour aria-label="Start time"></select>
              <span>to</span>
              <select class="time-select" data-end-hour aria-label="End time"></select>
            </div>
          </div>
        </div>

        <section class="discount-analytics" aria-label="Discount Approval Analytics" aria-live="polite">
          <div class="discount-kpis">
            <article class="discount-kpi">
              <span>Most Frequent Approver</span>
              <strong data-most-frequent-approver>—</strong>
              <small data-approver-total>0 approvals</small>
            </article>
            <article class="discount-kpi">
              <span>Most Frequent Requester</span>
              <strong data-most-frequent-requester>—</strong>
              <small data-requester-total>0 requests</small>
            </article>
            <article class="discount-kpi">
              <span>Approval Rate</span>
              <strong data-approval-rate>0%</strong>
              <small data-approval-total>0 of 0 requests approved</small>
            </article>
          </div>
          <section class="discount-approval-panel" aria-label="Discount Approval">
            <div class="discount-approval-heading">
              <h2 class="report-main-heading">Discount Approval</h2>
              <label class="discount-limit">Show:
                <select data-approval-limit aria-label="Number of discount approval rankings">
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                </select>
              </label>
            </div>
            <div class="discount-approval-grid">
              <article class="discount-ranking-card">
                <h3>Approval Count</h3>
                <ol class="discount-ranking" data-approver-ranking></ol>
              </article>
              <article class="discount-ranking-card">
                <h3>Request Count</h3>
                <ol class="discount-ranking" data-requester-ranking></ol>
              </article>
            </div>
          </section>
        </section>

        <section class="export-panel" aria-label="Discount report table">
          <div class="export-header">
            <h2 class="report-table-heading report-main-heading">Discounts</h2>
            <div class="export-actions">
              <label class="search-field discounts-search" for="discounts-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="discounts-search" data-search type="search" placeholder="Search discounts" autocomplete="off">
              </label>
              <select class="export-select" data-export aria-label="Export report"><option value="">Export</option><option value="excel">Excel</option><option value="pdf">PDF</option></select>
            </div>
          </div>
          <div class="table-wrap">
            <table class="report-table discounts-table">
              <thead><tr>${columns.map(column => "<th>" + column[1] + "</th>").join("")}</tr></thead>
              <tbody data-report-body><tr class="empty-row"><td colspan="5">Loading discounts...</td></tr></tbody>
            </table>
          </div>
          <div class="table-footer">
            <div class="pager">
              <button type="button" data-previous>Previous</button>
              <button type="button" data-next>Next</button>
              <span>Page:</span><input class="small-input" type="number" min="1" value="1" data-page aria-label="Current page">
            </div>
            <label class="table-settings">Rows per page: <select class="rows-select" data-page-size aria-label="Rows per page"><option>10</option><option>25</option><option>50</option><option>100</option></select></label>
          </div>
        </section>
      </section>`;

    injectStyles();
    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: defaultRange[0],
      endDate: defaultRange[1],
      activePreset: "",
      onApply: function () {
        state.page = 1;
        load(page, state);
      }
    });
    populateHours(page);
    bind(page, state);
    bindMobileApprovalLimitDropdown(page);
    refreshBranchOptions(page, state).then(function () {
      state.page = 1;
      load(page, state);
    });
    window.addEventListener("sakamoto:inventory-updated", function () {
      state.page = 1;
      load(page, state);
    });
    window.addEventListener("sakamoto:stores-changed", function () {
      refreshBranchOptions(page, state).then(function () {
        state.page = 1;
        load(page, state);
      });
    });
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt") {
        state.page = 1;
        load(page, state);
      } else if (event.key === "sakamotoStoresUpdatedAt") {
        refreshBranchOptions(page, state).then(function () {
          state.page = 1;
          load(page, state);
        });
      }
    });
    window.addEventListener("pageshow", function (event) {
      if (!event.persisted) return;
      refreshBranchOptions(page, state).then(function () {
        state.page = 1;
        load(page, state);
      });
    });
  }

  function bindMobileApprovalLimitDropdown(page) {
    const select = page.querySelector("[data-approval-limit]");
    const mobile = window.matchMedia("(max-width: 720px)");
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "discount-mobile-limit-trigger";
    trigger.id = "discount-mobile-limit";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-controls", trigger.id + "-menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", select.getAttribute("aria-label") || "Choose an option");
    const value = document.createElement("span");
    trigger.appendChild(value);
    select.insertAdjacentElement("afterend", trigger);

    const menu = document.createElement("div");
    menu.className = "discount-mobile-limit-menu";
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
        menuOption.className = "discount-mobile-limit-option";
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
        select.classList.add("discount-mobile-limit-native");
        select.setAttribute("aria-hidden", "true");
        select.tabIndex = -1;
        trigger.hidden = false;
      } else {
        close(false);
        select.classList.remove("discount-mobile-limit-native");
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

  function bind(page, state) {
    ["[data-store-filter]", "[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      const control = page.querySelector(selector);
      if (control) control.addEventListener("change", function () {
        state.page = 1;
        load(page, state);
      });
    });
    page.querySelector("[data-time-filter]").addEventListener("change", function (event) {
      syncTimeFilterState(page, { resetAllDayRange: true });
      state.page = 1;
      load(page, state);
    });
    page.querySelector("[data-approval-limit]").addEventListener("change", function (event) {
      state.topLimit = Number(event.target.value) === 10 ? 10 : 5;
      load(page, state);
    });
    page.querySelector("[data-search]").addEventListener("input", function (event) {
      state.search = event.target.value || "";
      state.page = 1;
      applySearch(state);
      renderTable(page, state);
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
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      if (event.target.value === "excel") exportExcel(state);
      if (event.target.value === "pdf") exportPdf(page, state);
      event.target.value = "";
    });
  }

  async function load(page, state) {
    const loadId = ++state.loadId;
    const body = page.querySelector("[data-report-body]");
    let filters = {};
    body.innerHTML = '<tr class="empty-row"><td colspan="5">Loading discounts...</td></tr>';
    renderAnalytics(page, null, "Loading discount approval analytics...");
    try {
      syncTimeFilterState(page, { resetAllDayRange: false });
      filters = Object.assign(window.SakamotoReportFilters.fromPage(page), {
        topLimit: state.topLimit
      });
      const result = await window.SakamotoApi.getDiscountReport(filters);
      if (loadId !== state.loadId) return;
      if (!result || !Array.isArray(result.rows)) throw new Error("Discount data is missing from the report response.");
      populateSelect(
        page.querySelector("[data-store-filter]"),
        "All Branches",
        result.filters && result.filters.stores
      );
      state.rows = result.rows;
      applySearch(state);
      state.page = 1;
      renderTable(page, state);
      renderAnalytics(page, result.approvalAnalytics, result.approvalAnalytics ? "" : "Discount approval analytics are unavailable.");
      refreshSelects(page);
      applyBranchAccessVisibility(page, result.filters && result.filters.stores);
    } catch (error) {
      if (loadId !== state.loadId) return;
      console.error("[DISCOUNTS REPORT] Unable to load filtered report", {
        filters: filters,
        error: error
      });
      state.rows = [];
      state.filteredRows = [];
      body.innerHTML = '<tr class="empty-row"><td colspan="5"><strong>Unable to load report</strong><span>' + escapeHtml(error.message || "Request failed.") + "</span></td></tr>";
      renderAnalytics(page, null, "Unable to load discount approval analytics.");
      updatePager(page, state);
    }
  }

  async function refreshBranchOptions(page, state) {
    const storeLoadId = ++state.storeLoadId;
    const select = page.querySelector("[data-store-filter]");
    const previousValue = select.value;
    try {
      const storeAccess = window.SakamotoStoreAccess;
      let stores;
      if (storeAccess && typeof storeAccess.refreshAccessibleStores === "function") {
        stores = await storeAccess.refreshAccessibleStores();
      } else if (storeAccess && typeof storeAccess.getAccessibleStores === "function") {
        stores = await storeAccess.getAccessibleStores(true);
      } else {
        stores = (await window.SakamotoApi.getStores()).stores || [];
      }
      if (storeLoadId !== state.storeLoadId) return false;
      populateSelect(select, "All Branches", stores);
      select.disabled = false;
      refreshSelects(page);
      applyBranchAccessVisibility(page, stores);
      return select.value !== previousValue;
    } catch (error) {
      if (storeLoadId !== state.storeLoadId) return false;
      console.error("[DISCOUNTS REPORT] Unable to refresh authorized branch options", error);
      select.innerHTML = '<option value="">Unable to load branches</option>';
      select.disabled = true;
      refreshSelects(page);
      return false;
    }
  }

  function renderAnalytics(page, analytics, errorMessage) {
    const mostFrequentApprover = analytics && analytics.mostFrequentApprover;
    const mostFrequentRequester = analytics && analytics.mostFrequentRequester;
    const rate = analytics ? Number(analytics.approvalRate || 0) : 0;
    page.querySelector("[data-most-frequent-approver]").textContent = mostFrequentApprover && mostFrequentApprover.name || "—";
    page.querySelector("[data-approver-total]").textContent = mostFrequentApprover
      ? formatCount(mostFrequentApprover.count) + " approvals"
      : (errorMessage || "0 approvals");
    page.querySelector("[data-most-frequent-requester]").textContent = mostFrequentRequester && mostFrequentRequester.name || "—";
    page.querySelector("[data-requester-total]").textContent = mostFrequentRequester
      ? formatCount(mostFrequentRequester.count) + " requests"
      : (errorMessage || "0 requests");
    page.querySelector("[data-approval-rate]").textContent = rate.toLocaleString("en-PH", { maximumFractionDigits: 1 }) + "%";
    page.querySelector("[data-approval-total]").textContent = analytics
      ? formatCount(analytics.approvedRequests) + " of " + formatCount(analytics.totalRequests) + " requests approved"
      : (errorMessage || "0 of 0 requests approved");
    renderRanking(page.querySelector("[data-approver-ranking]"), analytics && analytics.approvers, "No approval records for the selected filters.", errorMessage);
    renderRanking(page.querySelector("[data-requester-ranking]"), analytics && analytics.requesters, "No request records for the selected filters.", errorMessage);
  }

  function renderRanking(list, rows, emptyMessage, errorMessage) {
    if (!rows || !rows.length) {
      list.innerHTML = '<li class="discount-ranking-empty">' + escapeHtml(errorMessage || emptyMessage) + "</li>";
      return;
    }
    list.innerHTML = rows.map(function (row, index) {
      return '<li class="discount-ranking-row"><div class="discount-ranking-main">' +
        '<span class="discount-rank">' + (index + 1) + "</span>" +
        '<strong class="discount-ranking-name">' + escapeHtml(row.name || "—") + "</strong>" +
        "<b>" + formatCount(row.count) + "</b></div></li>";
    }).join("");
  }

  function applySearch(state) {
    const query = normalizeSearch(state.search);
    state.filteredRows = (state.rows || []).filter(function (row) {
      if (!query) return true;
      return [
        row.discountName || "Custom Discount",
        row.restriction || restrictionLabel(row),
        row.approvedBy || "Unknown cashier"
      ].some(function (value) {
        return normalizeSearch(value).includes(query);
      });
    });
  }

  function renderTable(page, state) {
    const body = page.querySelector("[data-report-body]");
    const rows = state.filteredRows || [];
    const pages = pageCount(state);
    state.page = Math.min(pages, Math.max(1, state.page || 1));
    const start = (state.page - 1) * state.pageSize;
    const visibleRows = rows.slice(start, start + state.pageSize);

    if (!visibleRows.length) {
      const title = state.search ? "No discounts match your search" : "No discounts found";
      body.innerHTML = '<tr class="empty-row"><td colspan="5"><strong>' + title + '</strong><span>No completed discounted sales match the selected filters.</span></td></tr>';
    } else {
      body.innerHTML = visibleRows.map(function (row) {
        return "<tr>" +
          '<td data-label="Discount Name"><strong>' + escapeHtml(row.discountName || "Custom Discount") + "</strong></td>" +
          '<td data-label="Restriction">' + escapeHtml(row.restriction || restrictionLabel(row)) + "</td>" +
          '<td data-label="Discounts Applied">' + formatCount(row.discountsApplied) + "</td>" +
          '<td data-label="Amount Discounted">' + formatMoney(row.amountDiscounted) + "</td>" +
          '<td data-label="Approved / Applied By">' + escapeHtml(row.approvedBy || "Unknown cashier") + "</td>" +
        "</tr>";
      }).join("");
    }
    updatePager(page, state);
  }

  function updatePager(page, state) {
    const pages = pageCount(state);
    page.querySelector("[data-page]").value = Math.min(pages, Math.max(1, state.page || 1));
    page.querySelector("[data-previous]").disabled = (state.page || 1) <= 1;
    page.querySelector("[data-next]").disabled = (state.page || 1) >= pages;
  }

  function populateSelect(select, label, rows) {
    if (!select) return false;
    const current = select.value;
    const options = rows || [];
    const showAllOption = label === "All Branches";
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

  function applyBranchAccessVisibility(page, stores) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, stores);
    }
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

  function defaultDateRange() {
    return window.SakamotoReportDateRangePicker.getDefaultDateRange();
  }

  function pageCount(state) {
    return Math.max(1, Math.ceil((state.filteredRows || []).length / state.pageSize));
  }

  function exportRows(state) {
    return [columns.map(column => column[1])].concat((state.filteredRows || []).map(function (row) {
      return [
        row.discountName || "Custom Discount",
        row.restriction || restrictionLabel(row),
        formatCount(row.discountsApplied),
        formatMoney(row.amountDiscounted),
        row.approvedBy || "Unknown cashier"
      ];
    }));
  }

  function exportExcel(state) {
    const html = "<table>" + exportRows(state).map(function (row, index) {
      const tag = index ? "td" : "th";
      return "<tr>" + row.map(value => "<" + tag + ">" + escapeHtml(value) + "</" + tag + ">").join("") + "</tr>";
    }).join("") + "</table>";
    download("discounts-report.xls", html, "application/vnd.ms-excel");
  }

  function exportPdf(page, state) {
    const data = exportRows(state);
    const headers = data[0] || [];
    const bodyRows = data.slice(1);
    if (!bodyRows.length) {
      window.SakamotoReportExportModal.showNoRecords(page, "discounts");
      return;
    }
    const pageWidth = 1191;
    const pageHeight = 842;
    const margin = 30;
    const tableWidth = pageWidth - margin * 2;
    const weights = { discountName: 2, restriction: 1.2, discountsApplied: 1, amountDiscounted: 1.3, approvedBy: 1.8 };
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
        padding: 8,
        align: column[0] === "discountsApplied" || column[0] === "amountDiscounted" ? "right" : "left"
      };
    });
    const dateRange = page.querySelector("[data-date-label]").textContent.trim();
    const storeFilter = page.querySelector("[data-store-filter]");
    const selectedStore = storeFilter && storeFilter.options[storeFilter.selectedIndex];
    const filters = selectedStore && selectedStore.value ? [selectedStore.textContent.trim()] : [];
    const search = page.querySelector("[data-search]").value.trim();
    if (search) filters.push("Search: " + search);
    const metadata = [dateRange].concat(filters).filter(Boolean).join(" | ");
    const textColumnIndexes = columns.map(function (column, index) {
      return column[0] === "discountsApplied" || column[0] === "amountDiscounted" ? -1 : index;
    }).filter(function (index) { return index >= 0; });
    const rowLayouts = bodyRows.map(function (row) {
      const wrapped = {};
      let lineCount = 1;
      textColumnIndexes.forEach(function (index) {
        wrapped[index] = discountPdfWrap(row[index], pdfColumns[index], 10);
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
      discountPdfText(commands, "Discounts", margin, pageHeight - 42, 18, "F2");
      discountPdfCell(commands, metadata, { x: margin, width: tableWidth - 80, align: "left" }, pageHeight - 62, 10, "F1");
      discountPdfText(commands, "Page " + (pageIndex + 1) + " of " + rowPages.length, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      discountPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);
      headers.forEach(function (header, columnIndex) {
        discountPdfCell(commands, header, pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
      });
      discountPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      if (!pageRows.length) {
        discountPdfText(commands, "No discounts found.", margin, pageHeight - 135, 10, "F1");
      } else {
        let usedHeight = 0;
        pageRows.forEach(function (layout) {
          const y = pageHeight - 132 - usedHeight;
          layout.row.forEach(function (value, columnIndex) {
            if (layout.wrapped[columnIndex]) {
              layout.wrapped[columnIndex].forEach(function (line, lineIndex) {
                discountPdfText(commands, line, pdfColumns[columnIndex].x + pdfColumns[columnIndex].padding, y - lineIndex * 12, 10, "F1");
              });
            } else {
              discountPdfCell(commands, value, pdfColumns[columnIndex], y, 10, "F1");
            }
          });
          usedHeight += layout.height;
        });
      }
      return commands.join("\n");
    });
    download("discounts-report.pdf", discountsMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function discountPdfWrap(value, column, size) {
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

  function discountPdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value);
    const padding = column.padding || 0;
    const contentX = column.x + padding;
    const contentWidth = Math.max(1, column.width - padding * 2);
    const limit = Math.max(1, Math.floor(contentWidth / (size * 0.48)));
    const truncated = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(contentX, contentX + contentWidth - truncated.length * size * 0.48)
      : contentX;
    discountPdfText(commands, truncated, x, y, size, font);
  }

  function discountPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + discountPdfEscape(value) + ") Tj ET");
  }

  function discountPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function discountPdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function discountsMinimalPdf(pageContents, width, height) {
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

  function refreshSelects(page) {
    if (typeof window.SakamotoResizeFilterSelects === "function") window.SakamotoResizeFilterSelects(page);
  }

  function formatMoney(value) {
    return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0));
  }

  function formatCount(value) {
    return Number(value || 0).toLocaleString("en-PH");
  }

  function restrictionLabel(row) {
    const restricted = Number(row && row.restrictedCount || 0);
    const open = Number(row && row.openAccessCount || 0);
    if (restricted > 0 && open > 0) return "Mixed";
    if (restricted > 0) return "Restricted";
    return "Open access";
  }

  function normalizeSearch(value) {
    return String(value == null ? "" : value).trim().toLowerCase();
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function injectStyles() {
    if (document.querySelector("#discounts-live-styles")) return;
    const style = document.createElement("style");
    style.id = "discounts-live-styles";
    style.textContent = `
      .owner-page.manager-report-wide-page,.manager-page.manager-report-wide-page{width:100%!important;max-width:none!important;margin:0!important}
      .discounts-live-page{display:grid;gap:16px;width:100%;min-width:0;max-width:none;margin:0}
      .discounts-live-page>*{width:100%;min-width:0;max-width:none}
      .discounts-toolbar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;width:100%;min-width:0;overflow:visible}
      .owner-page .discounts-live-page .discounts-toolbar.owner-profile-toolbar-host>.filter-control,
      .manager-page .discounts-live-page .discounts-toolbar.manager-profile-toolbar-host>.filter-control{margin-right:0!important}
      .owner-page .discounts-live-page .discounts-toolbar.owner-profile-toolbar-host>.time-filter,
      .manager-page .discounts-live-page .discounts-toolbar.manager-profile-toolbar-host>.time-filter{margin-right:0!important}
      .owner-page .discounts-live-page .discounts-toolbar.owner-profile-toolbar-host>.owner-notification-shell,
      .manager-page .discounts-live-page .discounts-toolbar.manager-profile-toolbar-host>.manager-notification-shell{margin-left:auto!important}
      .discounts-toolbar .compact-select{padding-left:0;padding-right:0}
      .discounts-toolbar .compact-select select{padding-left:12px;padding-right:34px}
      .discounts-toolbar .custom-time-controls{display:flex;align-items:center;gap:8px}
      .discounts-toolbar .custom-time-controls[hidden]{display:none!important}
      .discounts-toolbar .filter-control.system-select-open>.system-select-menu{z-index:14060!important}
      .discounts-toolbar:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]){
        visibility:hidden!important;opacity:0!important;pointer-events:none!important
      }
      @media(min-width:761px){
        .discounts-toolbar{position:relative!important}
        .discounts-toolbar .custom-time-controls:not([hidden]){
          position:absolute!important;left:0!important;top:calc(100% + 8px)!important;display:flex!important;align-items:center!important;gap:8px!important;
          width:max-content!important;min-width:286px!important;max-width:min(360px,calc(100vw - 48px))!important;padding:8px!important;
          border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;box-shadow:0 12px 28px rgba(17,24,39,.14)!important;
          z-index:14010!important;white-space:nowrap!important
        }
        .discounts-toolbar .custom-time-controls:not([hidden])::before{
          content:""!important;position:absolute!important;left:18px!important;top:-6px!important;width:10px!important;height:10px!important;
          background:#fff!important;border-left:1px solid #d8dde3!important;border-top:1px solid #d8dde3!important;transform:rotate(45deg)!important
        }
        .discounts-toolbar .custom-time-controls:not([hidden]) .time-select{width:112px!important;min-width:112px!important;max-width:112px!important}
      }
      .owner-page .discounts-live-page .export-panel,.manager-page .discounts-live-page .export-panel{width:100%!important;max-width:none!important;min-width:0!important;margin:0!important;overflow:visible!important}
      .owner-page .discounts-live-page .export-header,.manager-page .discounts-live-page .export-header{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important;min-height:68px!important;padding:14px 16px!important;flex-wrap:nowrap!important;border-bottom:1px solid #edf0f3!important}
      .owner-page .discounts-live-page .export-header h2,.manager-page .discounts-live-page .export-header h2{margin:0!important;margin-right:auto!important;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;font-size:.95rem!important;font-weight:700!important;letter-spacing:0!important;line-height:1.2!important;color:#111827!important;text-transform:none!important;white-space:nowrap!important}
      .discounts-live-page .export-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;gap:12px!important;margin-left:auto!important;min-width:0!important}
      .discounts-live-page .discounts-search{display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;flex:0 1 320px!important;width:320px!important;min-width:220px!important;max-width:420px!important;height:38px!important;min-height:38px!important;gap:9px!important;padding:0 12px!important;box-sizing:border-box!important}
      .discounts-live-page .discounts-search svg{width:18px!important;height:18px!important;flex:0 0 18px!important;fill:none!important;stroke:currentColor!important;stroke-width:2!important;stroke-linecap:round!important;stroke-linejoin:round!important}
      .discounts-live-page .discounts-search input{width:100%!important;min-width:0!important;height:36px!important;border:0!important;outline:0!important;background:transparent!important;color:#20242a!important;font:inherit!important}
      .owner-page .discounts-live-page .export-select,.manager-page .discounts-live-page .export-select{width:108px!important;min-width:108px!important;height:38px!important;border:1px solid #d8dde3!important;border-radius:6px!important;background:#fff!important;color:#20242a!important;font:inherit!important;font-size:.86rem!important;font-weight:750!important;padding:0 12px!important}
      .owner-page .discounts-live-page .table-wrap,.manager-page .discounts-live-page .table-wrap{width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:auto!important;max-height:520px!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important;padding-bottom:6px!important}
      .owner-page .discounts-live-page .discounts-table,.manager-page .discounts-live-page .discounts-table{display:table!important;width:max-content!important;max-width:none!important;min-width:860px!important;table-layout:auto!important;border-collapse:separate!important;border-spacing:0!important}
      @media(min-width:901px){
        .owner-page .discounts-live-page .discounts-table,.manager-page .discounts-live-page .discounts-table{width:100%!important;max-width:100%!important;min-width:860px!important;table-layout:fixed!important}
        .owner-page .discounts-live-page .discounts-table th,.owner-page .discounts-live-page .discounts-table td,.manager-page .discounts-live-page .discounts-table th,.manager-page .discounts-live-page .discounts-table td{min-width:0!important}
      }
      .discounts-table th,.discounts-table td{box-sizing:border-box!important;min-width:max-content!important;white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important;line-height:1.35!important;border-bottom:1px solid #edf0f3!important;padding:14px 16px!important;height:52px!important;vertical-align:middle!important}
      .discounts-table th{height:46px!important;background:#FFF1F3!important;color:#4b5563!important;font-size:.82rem!important;font-weight:700!important;box-shadow:inset 0 -1px 0 #d8dde3!important}
      .discounts-table td{color:#111827!important;font-size:.9rem!important;font-weight:600!important}
      .discounts-table th:first-child,.discounts-table td:first-child{width:22%;text-align:left!important}
      .discounts-table th:nth-child(2),.discounts-table td:nth-child(2){width:15%;text-align:left!important}
      .discounts-table th:nth-child(3),.discounts-table td:nth-child(3){width:14%;text-align:right!important}
      .discounts-table th:nth-child(4),.discounts-table td:nth-child(4){width:17%;text-align:right!important}
      .discounts-table th:nth-child(5),.discounts-table td:nth-child(5){width:32%;text-align:left!important;white-space:normal!important;word-break:normal!important;overflow-wrap:anywhere!important;vertical-align:middle!important}
      .discounts-live-page .empty-row td{padding:42px 18px!important;text-align:center!important;color:#667085}
      .discounts-live-page .empty-row strong{display:block;margin-bottom:6px;color:#20242a}
      .discounts-live-page .empty-row span{display:block;color:#667085;font-weight:700}
      .discounts-live-page .table-footer{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important}
      .discounts-live-page .pager,.discounts-live-page .table-settings{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .discounts-live-page .pager button,.discounts-live-page .small-input,.discounts-live-page .rows-select{height:32px;border:1px solid #d8dde3;border-radius:6px;background:#fff;padding:0 10px}
      .discounts-live-page .small-input{width:54px}
      @media(max-width:900px){
        .owner-page .discounts-live-page .export-header,.manager-page .discounts-live-page .export-header{align-items:flex-start!important;flex-wrap:wrap!important}
        .discounts-live-page .export-actions{width:100%!important;flex:1 1 100%!important;flex-wrap:wrap!important}
        .discounts-live-page .discounts-search{flex:1 1 260px!important;width:auto!important;max-width:none!important}
      }
      @media(min-width:761px) and (max-width:900px){
        .owner-page .discounts-live-page .export-header,.manager-page .discounts-live-page .export-header{align-items:center!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:10px!important;padding-left:12px!important;padding-right:12px!important}
        .owner-page .discounts-live-page .export-actions,.manager-page .discounts-live-page .export-actions{display:flex!important;width:auto!important;flex:1 1 auto!important;flex-wrap:nowrap!important;justify-content:flex-end!important;gap:10px!important;margin-left:auto!important}
        .owner-page .discounts-live-page .export-actions .discounts-search,.manager-page .discounts-live-page .export-actions .discounts-search{flex:0 1 300px!important;width:min(300px,32vw)!important;min-width:240px!important;max-width:300px!important;height:38px!important;min-height:38px!important}
        .owner-page .discounts-live-page .export-actions>.export-select,.owner-page .discounts-live-page .export-actions>.system-export-wrapper,.manager-page .discounts-live-page .export-actions>.export-select,.manager-page .discounts-live-page .export-actions>.system-export-wrapper{flex:0 0 auto!important;width:84px!important;min-width:84px!important;max-width:84px!important;overflow:visible!important}
        .owner-page .discounts-live-page .export-actions>.export-select,.owner-page .discounts-live-page .export-actions>.system-export-wrapper>.system-select-button,.manager-page .discounts-live-page .export-actions>.export-select,.manager-page .discounts-live-page .export-actions>.system-export-wrapper>.system-select-button{box-sizing:border-box!important;width:84px!important;min-width:84px!important;max-width:84px!important;padding-left:10px!important;padding-right:28px!important;overflow:visible!important}
        .owner-page .discounts-live-page .export-actions>.system-export-wrapper>.system-select-button::after,.manager-page .discounts-live-page .export-actions>.system-export-wrapper>.system-select-button::after{right:10px!important}
      }
      @media(max-width:760px){
        .owner-page .discounts-live-page .discounts-toolbar,.manager-page .discounts-live-page .discounts-toolbar{display:grid!important;grid-template-columns:1fr!important;align-items:stretch!important;gap:10px!important;width:100%!important;overflow:visible!important}
        .owner-page .discounts-live-page .discounts-toolbar .filter-control,.manager-page .discounts-live-page .discounts-toolbar .filter-control,.owner-page .discounts-live-page .discounts-toolbar .report-date-range-picker,.manager-page .discounts-live-page .discounts-toolbar .report-date-range-picker,.owner-page .discounts-live-page .discounts-toolbar .report-date-range-picker .date-control,.manager-page .discounts-live-page .discounts-toolbar .report-date-range-picker .date-control{width:100%!important;min-width:0!important;max-width:100%!important}
        .owner-page .discounts-live-page .discounts-toolbar .compact-select,.manager-page .discounts-live-page .discounts-toolbar .compact-select{justify-content:space-between!important;overflow:visible!important;position:relative!important;z-index:13000!important}
        .owner-page .discounts-live-page .discounts-toolbar .filter-control.system-select-open,.manager-page .discounts-live-page .discounts-toolbar .filter-control.system-select-open{z-index:14000!important}
        .owner-page .discounts-live-page .discounts-toolbar .filter-control>.system-select-menu,.manager-page .discounts-live-page .discounts-toolbar .filter-control>.system-select-menu{z-index:14001!important;max-height:min(360px,calc(100vh - 150px))!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain!important}
        .owner-page .discounts-live-page .custom-time-controls,.manager-page .discounts-live-page .custom-time-controls{width:100%!important;display:none;grid-template-columns:1fr auto 1fr!important;gap:6px!important;align-items:center!important}
        .owner-page .discounts-live-page .custom-time-controls:not([hidden]),.manager-page .discounts-live-page .custom-time-controls:not([hidden]){display:grid!important}
        .owner-page .discounts-live-page .custom-time-controls .time-select,.manager-page .discounts-live-page .custom-time-controls .time-select{height:38px!important;min-height:38px!important;padding-left:8px!important;padding-right:8px!important}
        .owner-page .discounts-live-page .custom-time-controls span,.manager-page .discounts-live-page .custom-time-controls span{font-size:.72rem!important;line-height:1!important}
        .owner-page .discounts-live-page .export-header,.manager-page .discounts-live-page .export-header{display:grid!important;grid-template-columns:minmax(0,1fr) 78px!important;grid-template-areas:"title export" "search search"!important;align-items:center!important;gap:8px!important;min-height:50px!important;padding:10px 12px!important;flex-direction:initial!important}
        .owner-page .discounts-live-page .export-header h2,.manager-page .discounts-live-page .export-header h2{grid-area:title!important;min-width:0!important;margin:0!important;font-size:.86rem!important;line-height:1.2!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
        .discounts-live-page .export-actions{display:contents!important}
        .discounts-live-page .discounts-search{grid-area:search!important;display:inline-flex!important;align-items:center!important;align-self:center!important;width:100%!important;min-width:0!important;max-width:100%!important;height:38px!important;min-height:38px!important;max-height:38px!important;margin:0!important;overflow:hidden!important}
        .discounts-live-page .discounts-search input{height:36px!important;min-height:0!important;font-size:.78rem!important}
        .owner-page .discounts-live-page .export-header .export-select,.manager-page .discounts-live-page .export-header .export-select,.owner-page .discounts-live-page .export-header .system-export-wrapper,.manager-page .discounts-live-page .export-header .system-export-wrapper{grid-area:export!important;justify-self:end!important;width:78px!important;min-width:78px!important;max-width:78px!important}
        .owner-page .discounts-live-page .export-select,.manager-page .discounts-live-page .export-select,.owner-page .discounts-live-page .system-export-wrapper .system-select-button,.manager-page .discounts-live-page .system-export-wrapper .system-select-button{width:78px!important;min-width:78px!important;max-width:78px!important;height:34px!important;min-height:34px!important;padding-left:10px!important;padding-right:22px!important;font-size:.74rem!important}
        .owner-page .discounts-live-page .system-export-wrapper .system-select-button::after,.manager-page .discounts-live-page .system-export-wrapper .system-select-button::after{right:10px!important;width:5px!important;height:5px!important;border-right:1.5px solid #20242a!important;border-bottom:1.5px solid #20242a!important}
        .owner-page .discounts-live-page .table-wrap,.manager-page .discounts-live-page .table-wrap{overflow-x:auto!important;overflow-y:auto!important;padding-bottom:6px!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important}
        .owner-page .discounts-live-page .discounts-table,.manager-page .discounts-live-page .discounts-table{display:table!important;width:max-content!important;max-width:none!important;min-width:920px!important;border-collapse:collapse!important;border-spacing:0!important;table-layout:auto!important}
        .owner-page .discounts-live-page .discounts-table thead,.manager-page .discounts-live-page .discounts-table thead{position:static!important;display:table-header-group!important;width:auto!important;height:auto!important;overflow:visible!important;clip:auto!important}
        .owner-page .discounts-live-page .discounts-table tbody,.manager-page .discounts-live-page .discounts-table tbody{display:table-row-group!important;gap:0!important}
        .owner-page .discounts-live-page .discounts-table tr,.manager-page .discounts-live-page .discounts-table tr,.owner-page .discounts-live-page .discounts-table tbody tr,.manager-page .discounts-live-page .discounts-table tbody tr{display:table-row!important;grid-template-columns:none!important;border:0!important;border-radius:0!important;background:transparent!important;overflow:visible!important}
        .owner-page .discounts-live-page .discounts-table th,.manager-page .discounts-live-page .discounts-table th,.owner-page .discounts-live-page .discounts-table td,.manager-page .discounts-live-page .discounts-table td,.owner-page .discounts-live-page .discounts-table tbody td,.manager-page .discounts-live-page .discounts-table tbody td{display:table-cell!important;gap:0!important;min-width:auto!important;padding:13px 14px!important;border:0!important;border-bottom:1px solid #edf0f3!important;white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important;vertical-align:middle!important}
        .owner-page .discounts-live-page .discounts-table th:first-child,.manager-page .discounts-live-page .discounts-table th:first-child,.owner-page .discounts-live-page .discounts-table td:first-child,.manager-page .discounts-live-page .discounts-table td:first-child{width:160px!important;min-width:160px!important}
        .owner-page .discounts-live-page .discounts-table th:nth-child(2),.manager-page .discounts-live-page .discounts-table th:nth-child(2),.owner-page .discounts-live-page .discounts-table td:nth-child(2),.manager-page .discounts-live-page .discounts-table td:nth-child(2){width:130px!important;min-width:130px!important}
        .owner-page .discounts-live-page .discounts-table th:nth-child(3),.manager-page .discounts-live-page .discounts-table th:nth-child(3),.owner-page .discounts-live-page .discounts-table td:nth-child(3),.manager-page .discounts-live-page .discounts-table td:nth-child(3){width:150px!important;min-width:150px!important}
        .owner-page .discounts-live-page .discounts-table th:nth-child(4),.manager-page .discounts-live-page .discounts-table th:nth-child(4),.owner-page .discounts-live-page .discounts-table td:nth-child(4),.manager-page .discounts-live-page .discounts-table td:nth-child(4){width:170px!important;min-width:170px!important}
        .owner-page .discounts-live-page .discounts-table th:nth-child(5),.manager-page .discounts-live-page .discounts-table th:nth-child(5),.owner-page .discounts-live-page .discounts-table td:nth-child(5),.manager-page .discounts-live-page .discounts-table td:nth-child(5){width:310px!important;min-width:310px!important;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;vertical-align:middle!important}
        .owner-page .discounts-live-page .discounts-table th:first-child,.manager-page .discounts-live-page .discounts-table th:first-child,.owner-page .discounts-live-page .discounts-table td:first-child,.manager-page .discounts-live-page .discounts-table td:first-child,.owner-page .discounts-live-page .discounts-table th:nth-child(2),.manager-page .discounts-live-page .discounts-table th:nth-child(2),.owner-page .discounts-live-page .discounts-table td:nth-child(2),.manager-page .discounts-live-page .discounts-table td:nth-child(2),.owner-page .discounts-live-page .discounts-table th:nth-child(5),.manager-page .discounts-live-page .discounts-table th:nth-child(5),.owner-page .discounts-live-page .discounts-table td:nth-child(5),.manager-page .discounts-live-page .discounts-table td:nth-child(5){text-align:left!important}
        .owner-page .discounts-live-page .discounts-table th:nth-child(3),.manager-page .discounts-live-page .discounts-table th:nth-child(3),.owner-page .discounts-live-page .discounts-table td:nth-child(3),.manager-page .discounts-live-page .discounts-table td:nth-child(3),.owner-page .discounts-live-page .discounts-table th:nth-child(4),.manager-page .discounts-live-page .discounts-table th:nth-child(4),.owner-page .discounts-live-page .discounts-table td:nth-child(4),.manager-page .discounts-live-page .discounts-table td:nth-child(4){text-align:right!important}
        .owner-page .discounts-live-page .discounts-table td::before,.manager-page .discounts-live-page .discounts-table td::before,.owner-page .discounts-live-page .discounts-table tbody td::before,.manager-page .discounts-live-page .discounts-table tbody td::before{content:none!important;display:none!important}
        .owner-page .discounts-live-page .table-footer,.manager-page .discounts-live-page .table-footer{align-items:flex-start!important;flex-direction:column!important}
      }
      @media(max-width:340px){
        .owner-page .discounts-live-page .export-header,.manager-page .discounts-live-page .export-header{grid-template-columns:minmax(0,1fr) 70px!important;gap:5px!important;padding-left:10px!important;padding-right:10px!important}
        .owner-page .discounts-live-page .export-header h2,.manager-page .discounts-live-page .export-header h2{font-size:.74rem!important}
        .owner-page .discounts-live-page .export-header>.export-select,.manager-page .discounts-live-page .export-header>.export-select,.owner-page .discounts-live-page .export-header>.system-export-wrapper,.manager-page .discounts-live-page .export-header>.system-export-wrapper,.owner-page .discounts-live-page .export-select,.manager-page .discounts-live-page .export-select,.owner-page .discounts-live-page .system-export-wrapper .system-select-button,.manager-page .discounts-live-page .system-export-wrapper .system-select-button{width:70px!important;min-width:70px!important;max-width:70px!important}
      }
    `;
    style.textContent += `
      .discount-analytics{display:grid;gap:10px;min-width:0}
      .discount-analytics-title{margin:0;color:#171717;font-size:.95rem;font-weight:750}
      .discount-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .discount-kpi,.discount-approval-panel{border:1px solid #dde1e6;border-radius:6px;background:#fff;box-shadow:0 1px 3px rgba(17,24,39,.06)}
      .discount-kpi{display:grid;align-content:center;gap:4px;min-width:0;min-height:68px;padding:10px 14px;border-left:4px solid #16a34a}
      .discount-kpi:nth-child(2){border-left-color:#dc2626}
      .discount-kpi:nth-child(3){border-left-color:#475569}
      .discount-kpi>span{overflow:hidden;color:#667085;font-size:.78rem;font-weight:800;line-height:1.2;text-overflow:ellipsis;white-space:nowrap}
      .discount-kpi>strong{overflow:hidden;color:#111827;font-size:1.1rem;font-weight:900;line-height:1.15;text-overflow:ellipsis;white-space:nowrap}
      .discount-kpi>small{overflow:hidden;color:#737b86;font-size:.72rem;font-weight:650;text-overflow:ellipsis;white-space:nowrap}
      .discount-approval-panel{overflow:hidden}
      .discount-approval-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;background:#fff1f3}
      .discount-limit{display:inline-flex;align-items:center;gap:5px;color:#626b77;font-size:.72rem;font-weight:700;white-space:nowrap}
      .discount-limit select{height:30px;padding:0 7px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#252a31;font:inherit;cursor:pointer}
      .discount-mobile-limit-trigger[hidden]{display:none!important}
      @media(max-width:720px){
        .manager-page .discounts-live-page .discount-mobile-limit-trigger{
          position:relative!important;display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:flex-start!important;
          box-sizing:border-box!important;width:88px!important;min-width:88px!important;max-width:88px!important;height:40px!important;min-height:40px!important;
          padding:0 28px 0 10px!important;border:1px solid #d8dde3!important;border-radius:6px!important;box-shadow:none!important;
          color:#20242a!important;background-color:#fff!important;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;background-position:right 18px center!important;background-size:10px 6px!important;
          font:inherit!important;font-size:.78rem!important;font-weight:700!important;line-height:1.2!important;text-align:left!important;white-space:nowrap!important;cursor:pointer!important
        }
        .manager-page .discounts-live-page .discount-mobile-limit-native{
          position:absolute!important;width:1px!important;height:1px!important;padding:0!important;overflow:hidden!important;
          clip:rect(0,0,0,0)!important;white-space:nowrap!important;clip-path:inset(50%)!important;pointer-events:none!important
        }
        .discount-mobile-limit-menu[hidden]{display:none!important}
        .discount-mobile-limit-menu{
          position:fixed!important;z-index:30000!important;display:grid!important;box-sizing:border-box!important;
          overflow-x:hidden!important;overflow-y:auto!important;border:1px solid #d8dde3!important;border-radius:6px!important;
          background:#fff!important;box-shadow:0 4px 12px rgba(17,24,39,.14)!important;color:#20242a!important;font:inherit!important
        }
        .discount-mobile-limit-option{
          display:flex!important;align-items:center!important;box-sizing:border-box!important;min-width:0!important;min-height:38px!important;
          padding:0 10px!important;overflow:hidden!important;color:#20242a!important;background:#fff!important;font-size:.78rem!important;
          font-weight:700!important;line-height:1.2!important;text-overflow:ellipsis!important;white-space:nowrap!important;cursor:pointer!important
        }
        .discount-mobile-limit-option[aria-selected="true"],
        .discount-mobile-limit-option:focus{outline:none!important;background:#f3f4f6!important}
      }
      @media(max-width:340px){
        .discount-mobile-limit-option{font-size:.74rem!important}
      }
      @media(min-width:320px) and (max-width:480px){
        .owner-page.owner-page .report-page.discounts-live-page .export-header:has(.export-actions),
        .manager-page.manager-page .report-page.discounts-live-page .export-header:has(.export-actions){
          grid-template-columns:minmax(0,1fr) 62px!important;
        }
        .owner-page.owner-page .discounts-live-page .discount-mobile-limit-trigger,
        .manager-page.manager-page .discounts-live-page .discount-mobile-limit-trigger{
          position:relative!important;
          display:inline-flex!important;
          box-sizing:border-box!important;
          flex:0 0 56px!important;
          align-items:center!important;
          justify-content:flex-start!important;
          width:56px!important;
          min-width:56px!important;
          max-width:56px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 17px 0 7px!important;
          border:1px solid #d8dde3!important;
          border-radius:6px!important;
          box-shadow:none!important;
          color:#20242a!important;
          background-color:#fff!important;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;
          background-position:right 9px center!important;
          background-size:8px 5px!important;
          font:inherit!important;
          font-size:.64rem!important;
          font-weight:700!important;
          line-height:1.2!important;
          text-align:left!important;
          white-space:nowrap!important;
          cursor:pointer!important;
        }
        .owner-page.owner-page .discounts-live-page .discount-mobile-limit-native,
        .manager-page.manager-page .discounts-live-page .discount-mobile-limit-native{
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
        .discount-mobile-limit-menu{
          box-sizing:border-box!important;
          width:56px!important;
          min-width:56px!important;
          max-width:calc(100vw - 16px)!important;
          padding:2px 0!important;
        }
        .discount-mobile-limit-option{
          min-height:26px!important;
          height:26px!important;
          padding:0 5px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .owner-page.owner-page .discounts-live-page .export-header .export-actions > .system-export-wrapper,
        .manager-page.manager-page .discounts-live-page .export-header .export-actions > .system-export-wrapper{
          box-sizing:border-box!important;
          padding:0!important;
          flex:0 0 62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
        }
        .owner-page.owner-page .report-page.discounts-live-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper,
        .manager-page.manager-page .report-page.discounts-live-page .export-header:has(.export-actions) .export-actions > .system-export-wrapper{
          flex-basis:62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          justify-self:end!important;
        }
        .owner-page.owner-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-button,
        .owner-page.owner-page .discounts-live-page .export-header .export-actions > .export-select,
        .manager-page.manager-page .discounts-live-page .export-header .export-actions > .export-select{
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
        .owner-page.owner-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-button,
        .manager-page.manager-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-button{
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;
          background-position:right 9px center!important;
          background-size:8px 5px!important;
        }
        .owner-page.owner-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-button::after,
        .manager-page.manager-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-button::after{
          content:none!important;
          display:none!important;
        }
        .owner-page.owner-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-menu,
        .manager-page.manager-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-menu{
          position:absolute!important;
          top:32px!important;
          left:0!important;
          right:auto!important;
          transform:none!important;
          box-sizing:border-box!important;
          width:62px!important;
          min-width:62px!important;
          max-width:calc(100vw - 16px)!important;
          padding:2px 0!important;
        }
        .owner-page.owner-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-menu > .system-select-option,
        .manager-page.manager-page .discounts-live-page .export-header .export-actions > .system-export-wrapper > .system-select-menu > .system-select-option{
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
      @media(min-width:1024px){
        .owner-page.owner-page .discounts-live-page .discount-limit select[data-approval-limit],
        .manager-page.manager-page .discounts-live-page .discount-limit select[data-approval-limit]{
          width:82px!important;min-width:82px!important;max-width:82px!important;box-sizing:border-box!important;
          padding:0 24px 0 8px!important;-webkit-appearance:none!important;appearance:none!important;
          background-color:#fff!important;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;background-position:right 10px center!important;background-size:10px 6px!important
        }
      }
      .discount-approval-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0}
      .discount-ranking-card{min-width:0;padding:14px 16px}
      .discount-ranking-card+.discount-ranking-card{border-left:1px solid #edf0f3}
      .discount-ranking-card h3{margin:0;color:#252a31;font-size:.84rem;font-weight:750}
      .discount-ranking{display:grid;gap:0;margin:8px 0 0;padding:0;list-style:none}
      .discount-ranking-row{min-width:0;padding:13px 0;border-bottom:1px solid #edf0f3}
      .discount-ranking-main{display:grid;grid-template-columns:24px minmax(0,1fr) auto;align-items:center;gap:9px}
      .discount-rank{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#eef1f4;color:#222;font-size:.75rem;font-weight:800;line-height:1.45}
      .discount-ranking-name,.discount-ranking-main>b{overflow:hidden;color:#222;font-size:.84rem;font-weight:700;line-height:1.45;text-overflow:ellipsis;white-space:nowrap}
      .discount-ranking-empty{padding:14px 0;color:#737b86;font-size:.78rem}
      @media(max-width:900px){.discount-approval-grid{grid-template-columns:minmax(0,1fr)}.discount-ranking-card+.discount-ranking-card{border-top:1px solid #edf0f3;border-left:0}}
      @media(max-width:760px){.discount-kpis{grid-template-columns:minmax(0,1fr);gap:8px}.discount-kpi{min-height:62px}.discount-approval-heading{align-items:center;justify-content:space-between;flex-direction:row;gap:8px}.discount-approval-heading h2{min-width:0;margin:0;white-space:nowrap}}
      .discounts-live-page .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .owner-page .discounts-live-page .export-header h2,
      .manager-page .discounts-live-page .export-header h2 { color: #171717 !important; }
      .discounts-live-page .discounts-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
    `;
    document.head.appendChild(style);
  }
})();
