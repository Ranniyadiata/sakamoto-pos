(function () {
  const ADJUSTMENT_TYPES = [
    "Receive Items",
    "Found Stock",
    "Damage",
    "Expired",
    "Donation / Give Away",
    "Inventory Disposition",
    "Loss",
    "Return to Supplier",
    "Receiving Correction",
    "Manual Correction",
    "System Correction",
    "Transfer In",
    "Transfer Out"
  ];
  const ADJUSTMENT_TYPE_SET = new Set(ADJUSTMENT_TYPES);

  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    addStockAdjustmentsListStyles();
    page.dataset.databaseConnected = "true";
    let rows = [];
    let employees = [];
    let currentPage = 1;
    let currentModalAdjustment = null;

    page.innerHTML = [
      '<section class="adjust-page" aria-label="Stock adjustments">',
        '<div class="page-toolbar"><div class="page-title"><h1>Stock Adjustments</h1></div></div>',
        '<div class="history-filters po-filters-bar">',
          '<div class="filter-group po-filters adjust-header-filters" aria-label="Stock adjustment filters">',
            '<div class="date-range">',
              '<div class="date-picker">',
                '<button class="date-range-button" type="button" aria-label="Open date range filter" aria-expanded="false">',
                  '<svg viewBox="0 0 24 24"><path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M3 10h18"></path><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z"></path></svg>',
                  '<span data-date-label>All dates</span>',
                '</button>',
                '<div class="date-popover" aria-label="Select date range">',
                  '<div class="date-grid">',
                    '<div class="input-field">',
                      '<label for="adjust-start-date">Start date</label>',
                      '<input id="adjust-start-date" type="date" aria-label="Stock adjustment start date">',
                    '</div>',
                    '<div class="input-field">',
                      '<label for="adjust-end-date">End date</label>',
                      '<input id="adjust-end-date" type="date" aria-label="Stock adjustment end date">',
                    '</div>',
                  '</div>',
                  '<div class="date-actions">',
                    '<button class="cancel-date" type="button">Cancel</button>',
                    '<button class="apply-date" type="button">Apply</button>',
                  '</div>',
                '</div>',
              '</div>',
            '</div>',
            '<label class="filter-control" for="reason-filter"><svg viewBox="0 0 24 24"><path d="M4 7h16"></path><path d="M7 12h10"></path><path d="M10 17h4"></path></svg><select class="filter-select" id="reason-filter" aria-label="Filter stock adjustments by reason" data-menu-skip-selected="true"><option value="">Adjustment Type</option></select></label>',
            '<label class="filter-control" for="store-filter"><svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg><select class="filter-select" id="store-filter" aria-label="Filter stock adjustments by branch" data-menu-skip-selected="true"><option>All Branch</option></select></label>',
            '<label class="filter-control" for="created-by-filter"><svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg><select class="filter-select" id="created-by-filter" aria-label="Filter stock adjustments by creator" data-menu-skip-selected="true"><option value="">Created By</option></select></label>',
          '</div>',
        '</div>',
        '<section class="adjust-analytics" aria-label="Inventory movement analytics">',
          '<article class="adjust-analytics-card incoming"><span>Inventory Added</span><strong data-inventory-added>PHP 0.00</strong></article>',
          '<article class="adjust-analytics-card outgoing"><span>Inventory Removed</span><strong data-inventory-removed>PHP 0.00</strong></article>',
          '<article class="adjust-analytics-card net"><span>Net Inventory Change</span><strong data-inventory-net>PHP 0.00</strong></article>',
        '</section>',
        '<section class="panel" aria-label="Stock adjustments table">',
          '<div class="panel-header">',
            '<div class="adjust-title-group">',
              '<h2>Adjustments</h2>',
              '<div class="table-count" data-adjustment-count>0 adjustments</div>',
            '</div>',
            '<div class="filter-row">',
              '<button class="primary-button system-add-button add-adjust-button" type="button">Add Stock Adjustment</button>',
              '<label class="search-field" for="adjust-search"><input id="adjust-search" type="search" placeholder="Search adjustments"></label>',
            '</div>',
          '</div>',
          '<div class="table-wrap keep-table-wrap">',
            '<table class="adjust-table keep-table" data-dynamic-table>',
              '<thead>',
                '<tr>',
                  '<th>Stock Adjustment Number</th>',
                  '<th>Date Created</th>',
                  '<th>Date Completed</th>',
                  '<th>Branch</th>',
                  '<th>Notes</th>',
                '</tr>',
              '</thead>',
              '<tbody data-adjustment-rows><tr class="empty-row"><td colspan="5">Loading stock adjustments...</td></tr></tbody>',
            '</table>',
          '</div>',
          '<div class="table-footer" data-pagination="manual">',
            '<div class="pager">',
              '<button class="previous-page-button" type="button" aria-label="Previous page">Previous</button>',
              '<button class="next-page-button" type="button" aria-label="Next page">Next</button>',
              '<span>Page:</span>',
              '<input class="small-input page-input" type="text" value="1" aria-label="Current page">',
              '<span data-page-total>of 1</span>',
            '</div>',
            '<div class="rows-control">',
              '<span>Rows per page:</span>',
              '<select class="rows-select" aria-label="Rows per page"><option>10</option><option>25</option><option>50</option><option>100</option></select>',
            '</div>',
          '</div>',
        '</section>',
      '</section>',
      '<div class="adjustment-modal" aria-hidden="true">',
        '<div class="adjustment-modal-backdrop" data-close-adjustment-modal></div>',
        '<section class="adjustment-modal-card" role="dialog" aria-modal="true" aria-label="Stock adjustment details">',
          '<div class="modal-details-topbar">',
            '<button class="modal-back-button" type="button" data-close-adjustment-modal><span aria-hidden="true">&lsaquo;</span> All stock adjustments</button>',
            '<div class="modal-more-wrap">',
              '<button class="modal-more-button" type="button" aria-expanded="false">MORE <span aria-hidden="true">&#9662;</span></button>',
              '<div class="modal-more-menu" aria-label="More stock adjustment actions">',
                '<button type="button" data-modal-action="pdf">Save as PDF</button>',
                '<button type="button" data-modal-action="csv">Save as CSV</button>',
                '<button type="button" data-modal-action="labels">Print labels</button>',
              '</div>',
            '</div>',
          '</div>',
          '<div class="modal-details-main">',
            '<h1 data-modal-adjustment-number>Loading...</h1>',
            '<div class="modal-details-info">',
              '<div class="modal-info-stack">',
                modalDetailLine("Date", "data-modal-adjustment-date"),
                modalDetailLine("Reason", "data-modal-adjustment-reason"),
                modalDetailLine("Adjusted by", "data-modal-adjusted-by"),
              '</div>',
              '<div class="modal-info-stack">',
                modalDetailLine("Branch", "data-modal-store-name"),
              '</div>',
            '</div>',
          '</div>',
          '<div class="modal-items-section">',
            '<div class="modal-table-wrap">',
              '<table class="modal-details-table">',
                '<thead>',
                  '<tr>',
                    '<th>Item</th>',
                    '<th data-modal-quantity-heading>Add stock</th>',
                    '<th>Item Cost</th>',
                    '<th>Total Value</th>',
                  '</tr>',
                '</thead>',
                '<tbody data-modal-items-body><tr class="empty-row"><td colspan="3">Loading item details...</td></tr></tbody>',
              '</table>',
            '</div>',
          '</div>',
        '</section>',
      '</div>'
    ].join("");

    const tableBody = page.querySelector("[data-adjustment-rows]");
    const adjustPage = page.querySelector(".adjust-page");
    const filtersHost = page.querySelector(".adjust-page > .history-filters");
    const filtersGroup = page.querySelector(".adjust-header-filters");
    const analyticsPanel = page.querySelector(".adjust-analytics");
    const adjustmentsPanel = page.querySelector(".adjust-page > .panel");
    const adjustmentCount = page.querySelector("[data-adjustment-count]");
    const searchInput = page.querySelector("#adjust-search");
    const reasonFilter = page.querySelector("#reason-filter");
    const storeFilter = page.querySelector("#store-filter");
    const createdByFilter = page.querySelector("#created-by-filter");
    const datePicker = page.querySelector(".date-picker");
    const dateRangeButton = page.querySelector(".date-range-button");
    const dateLabel = page.querySelector("[data-date-label]");
    const startDateInput = page.querySelector("#adjust-start-date");
    const endDateInput = page.querySelector("#adjust-end-date");
    const defaultDateRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    startDateInput.value = defaultDateRange[0];
    endDateInput.value = defaultDateRange[1];
    updateDateLabel();
    const rowsSelect = page.querySelector(".rows-select");
    const pageInput = page.querySelector(".page-input");
    const pageTotal = page.querySelector("[data-page-total]");
    const previousPageButton = page.querySelector(".previous-page-button");
    const nextPageButton = page.querySelector(".next-page-button");
    const inventoryAdded = page.querySelector("[data-inventory-added]");
    const inventoryRemoved = page.querySelector("[data-inventory-removed]");
    const inventoryNet = page.querySelector("[data-inventory-net]");
    const adjustmentModal = page.querySelector(".adjustment-modal");
    const modalItemsBody = page.querySelector("[data-modal-items-body]");
    const modalMoreWrap = page.querySelector(".modal-more-wrap");
    const modalMoreButton = page.querySelector(".modal-more-button");

    function syncTabletAdjustmentFlow() {
      const isTablet = window.matchMedia("(min-width: 761px) and (max-width: 960px)").matches;
      const isMobile = window.matchMedia("(max-width: 760px)").matches;
      const isManagerPage = page.classList.contains("manager-page");
      [adjustPage, filtersHost, filtersGroup, analyticsPanel, adjustmentsPanel].forEach(function (element) {
        if (!element) return;
        if (!isTablet) {
          ["height", "min-height", "max-height", "margin-top", "margin-bottom", "align-self", "flex", "flex-basis"].forEach(function (property) {
            element.style.removeProperty(property);
          });
          return;
        }
        element.style.setProperty("height", "auto", "important");
        element.style.setProperty("min-height", "0", "important");
        element.style.setProperty("max-height", "none", "important");
        element.style.setProperty("margin-top", "0", "important");
        element.style.setProperty("margin-bottom", "0", "important");
        element.style.setProperty("align-self", "stretch", "important");
        element.style.setProperty("flex", "0 0 auto", "important");
        element.style.setProperty("flex-basis", "auto", "important");
      });

      if (isTablet) {
        adjustPage.style.setProperty("display", "flex", "important");
        adjustPage.style.setProperty("flex-direction", "column", "important");
        adjustPage.style.setProperty("justify-content", "flex-start", "important");
        adjustPage.style.setProperty("align-items", "stretch", "important");
        adjustPage.style.setProperty("gap", "14px", "important");
        filtersGroup.style.setProperty("display", "flex", "important");
        filtersGroup.style.setProperty("flex-flow", "row wrap", "important");
        filtersGroup.style.setProperty("align-items", "center", "important");
        filtersGroup.style.setProperty("justify-content", "flex-start", "important");
        filtersGroup.style.setProperty("gap", "8px", "important");
        filtersGroup.style.setProperty("width", "100%", "important");
      } else {
        ["display", "flex-direction", "justify-content", "align-items", "gap"].forEach(function (property) {
          adjustPage.style.removeProperty(property);
        });
        ["display", "flex-flow", "align-items", "justify-content", "gap", "width"].forEach(function (property) {
          filtersGroup.style.removeProperty(property);
        });
      }

      const sizing = [reasonFilter, storeFilter, createdByFilter];
      sizing.forEach(function (setting) {
        const control = setting && setting.closest(".filter-control");
        if (!control) return;
        const button = control.querySelector(".system-select-button");
        const menu = control.querySelector(".system-select-menu");
        if (!isTablet && !isMobile) {
          ["flex", "width", "min-width", "max-width"].forEach(function (property) {
            control.style.removeProperty(property);
          });
          if (button) {
            ["width", "min-width", "max-width", "overflow", "white-space", "padding-right", "justify-content"].forEach(function (property) {
              button.style.removeProperty(property);
            });
          }
          if (menu) {
            ["width", "min-width", "max-width"].forEach(function (property) {
              menu.style.removeProperty(property);
            });
          }
          return;
        }
        if (isMobile) {
          control.style.setProperty("flex", "0 0 auto", "important");
          control.style.setProperty("width", "100%", "important");
          control.style.setProperty("min-width", "0", "important");
          control.style.setProperty("max-width", "100%", "important");
          if (button) {
            button.style.setProperty("width", "100%", "important");
            button.style.setProperty("min-width", "0", "important");
            button.style.setProperty("max-width", "100%", "important");
            button.style.setProperty("overflow", "hidden", "important");
            button.style.setProperty("white-space", "nowrap", "important");
            button.style.setProperty("padding-right", "28px", "important");
            button.style.setProperty("justify-content", "flex-start", "important");
          }
          if (menu) {
            menu.style.setProperty("width", "calc(100% + 2px)", "important");
            menu.style.setProperty("min-width", "calc(100% + 2px)", "important");
            menu.style.setProperty("max-width", "calc(100% + 2px)", "important");
          }
          return;
        }
        control.style.setProperty("flex", "0 0 auto", "important");
        control.style.setProperty("width", "fit-content", "important");
        control.style.setProperty("min-width", "max-content", "important");
        control.style.setProperty("max-width", "100%", "important");
        if (button) {
          button.style.setProperty("width", "max-content", "important");
          button.style.setProperty("min-width", "0", "important");
          button.style.setProperty("max-width", "100%", "important");
          button.style.setProperty("overflow", "visible", "important");
          button.style.setProperty("white-space", "nowrap", "important");
          button.style.setProperty("padding-right", "24px", "important");
          button.style.setProperty("justify-content", "flex-start", "important");
        }
        if (menu) {
          menu.style.setProperty("width", "max-content", "important");
          menu.style.setProperty("min-width", "100%", "important");
          menu.style.setProperty("max-width", "min(320px, calc(100vw - 32px))", "important");
        }
      });

      if (isTablet || isMobile) {
        const dateRange = page.querySelector(".adjust-header-filters .date-range");
        const dateButton = page.querySelector(".adjust-header-filters .date-range-button");
        [dateRange, datePicker, dateButton].forEach(function (element) {
          if (!element) return;
          if (isMobile) {
            element.style.setProperty("flex", "0 0 auto", "important");
            element.style.setProperty("width", "100%", "important");
            element.style.setProperty("min-width", "0", "important");
            element.style.setProperty("max-width", "100%", "important");
            return;
          }
          element.style.setProperty("flex", isManagerPage ? "0 1 auto" : "0 0 250px", "important");
          element.style.setProperty("width", isManagerPage ? "fit-content" : "250px", "important");
          element.style.setProperty("min-width", isManagerPage ? "min(188px, 100%)" : "250px", "important");
          element.style.setProperty("max-width", isManagerPage ? "100%" : "250px", "important");
        });
        const search = page.querySelector(".adjust-page .search-field");
        if (search) {
          if (isMobile) {
            search.style.setProperty("flex", "0 0 auto", "important");
            search.style.setProperty("width", "100%", "important");
            search.style.setProperty("min-width", "0", "important");
            search.style.setProperty("max-width", "none", "important");
          } else {
            search.style.setProperty("flex", isManagerPage ? "1 1 220px" : "0 0 320px", "important");
            search.style.setProperty("width", isManagerPage ? "auto" : "320px", "important");
            search.style.setProperty("min-width", isManagerPage ? "min(220px, 100%)" : "320px", "important");
            search.style.setProperty("max-width", "320px", "important");
          }
        }
      } else {
        const dateRange = page.querySelector(".adjust-header-filters .date-range");
        const dateButton = page.querySelector(".adjust-header-filters .date-range-button");
        [dateRange, datePicker, dateButton].forEach(function (element) {
          if (!element) return;
          ["flex", "width", "min-width", "max-width"].forEach(function (property) {
            element.style.removeProperty(property);
          });
        });
        const search = page.querySelector(".adjust-page .search-field");
        if (search) {
          ["flex", "width", "min-width", "max-width"].forEach(function (property) {
            search.style.removeProperty(property);
          });
        }
      }
    }

    syncTabletAdjustmentFlow();
    window.addEventListener("resize", syncTabletAdjustmentFlow);
    [0, 100, 400].forEach(function (delay) {
      window.setTimeout(syncTabletAdjustmentFlow, delay);
    });
    const adjustmentToolbarObserver = new MutationObserver(syncTabletAdjustmentFlow);
    adjustmentToolbarObserver.observe(filtersHost, { childList: true, subtree: true });

    page.querySelector(".add-adjust-button").addEventListener("click", function () {
      window.location.href = "add-stock-adjustment.html";
    });
    searchInput.addEventListener("input", resetAndRender);
    reasonFilter.addEventListener("change", resetAndRender);
    storeFilter.addEventListener("change", resetAndRender);
    createdByFilter.addEventListener("change", resetAndRender);
    filtersGroup.addEventListener("click", function (event) {
      if (datePicker.contains(event.target)) return;
      if (event.target.closest(".system-select-button, .filter-control.system-select-control")) closeDatePicker();
    }, true);
    dateRangeButton.addEventListener("click", function () {
      document.querySelectorAll(".system-select-open").forEach(function (container) {
        container.classList.remove("system-select-open");
        const button = container.querySelector(":scope > .system-select-button");
        if (button) button.setAttribute("aria-expanded", "false");
      });
      const isOpen = datePicker.classList.toggle("open");
      dateRangeButton.setAttribute("aria-expanded", String(isOpen));
    });
    page.querySelector(".cancel-date").addEventListener("click", closeDatePicker);
    page.querySelector(".apply-date").addEventListener("click", function () {
      currentPage = 1;
      updateDateLabel();
      closeDatePicker();
      renderRows();
    });
    document.addEventListener("click", function (event) {
      if (!datePicker.contains(event.target)) closeDatePicker();
    });
    rowsSelect.addEventListener("change", resetAndRender);
    previousPageButton.addEventListener("click", function () {
      currentPage = Math.max(1, currentPage - 1);
      renderRows();
    });
    nextPageButton.addEventListener("click", function () {
      currentPage += 1;
      renderRows();
    });
    pageInput.addEventListener("change", function () {
      currentPage = Math.max(1, Number.parseInt(pageInput.value, 10) || 1);
      renderRows();
    });
    page.querySelectorAll("[data-close-adjustment-modal]").forEach(function (button) {
      button.addEventListener("click", closeDetailsModal);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeDetailsModal();
    });
    modalMoreButton.addEventListener("click", function () {
      const isOpen = modalMoreWrap.classList.toggle("open");
      modalMoreButton.setAttribute("aria-expanded", String(isOpen));
    });
    page.querySelectorAll("[data-modal-action]").forEach(function (button) {
      button.addEventListener("click", function () {
        handleModalAction(button.dataset.modalAction);
      });
    });
    document.addEventListener("click", function (event) {
      if (!modalMoreWrap.contains(event.target)) closeModalMoreMenu();
    });

    loadAdjustments();
    bindInventoryRefresh(loadAdjustments);

    async function loadAdjustments() {
      page.dataset.databaseConnected = "true";
      try {
        const results = await Promise.all([
          window.SakamotoApi.getStockAdjustments(),
          window.SakamotoApi.getEmployees ? window.SakamotoApi.getEmployees().catch(function () { return { employees: [] }; }) : Promise.resolve({ employees: [] })
        ]);
        rows = (results[0].stockAdjustments || results[0].data || results[0].rows || [])
          .filter(function (row) { return !isInventoryCountReference(row.reference); });
        employees = results[1].employees || [];
        populateFilters();
        renderRows();
      } catch (error) {
        tableBody.innerHTML = '<tr class="empty-row"><td colspan="5">' + escapeHtml(error.message || "Unable to load stock adjustments.") + '</td></tr>';
      }
    }

    function bindInventoryRefresh(refresh) {
      window.addEventListener("sakamoto:inventory-updated", function () {
        refresh();
      });
      window.addEventListener("storage", function (event) {
        if (event.key === "sakamotoInventoryUpdatedAt") refresh();
      });
    }

    function populateFilters() {
      const reasons = ADJUSTMENT_TYPES.filter(function (reason) {
        return ADJUSTMENT_TYPE_SET.has(reason);
      });
      const stores = uniqueSorted(rows.map(function (row) { return row.store; }));
      const creators = uniqueSortedLabels(rows.map(function (row) {
        return row.createdBy || "System";
      }));
      reasonFilter.innerHTML = '<option value="">Adjustment Type</option>' + reasons.map(function (reason) {
        return '<option value="' + escapeHtml(reason) + '">' + escapeHtml(reason) + '</option>';
      }).join("");
      storeFilter.innerHTML = (stores.length >= 2 ? '<option>All Branches</option>' : "") + stores.map(function (store) {
        return '<option>' + escapeHtml(store) + '</option>';
      }).join("");
      createdByFilter.innerHTML = '<option value="">Created By</option>' + creators.map(function (creator) {
        return '<option value="' + escapeHtml(normalizeLabel(creator)) + '">' + escapeHtml(creator) + '</option>';
      }).join("");
      refreshFilterControls();
    }

    function refreshFilterControls() {
      if (typeof window.SakamotoResizeFilterSelects !== "function") return;
      window.setTimeout(function () {
        window.SakamotoResizeFilterSelects(page);
        syncTabletAdjustmentFlow();
      }, 0);
    }

    function isHiddenBranchFilter(select) {
      if (!select) return false;
      const wrappers = ".filter-control, .system-select-control, .system-select-wrapper";
      return select.hidden ||
        select.dataset.singleBranchHidden === "true" ||
        Boolean(select.closest("[data-single-branch-hidden='true']")) ||
        Boolean(select.closest(wrappers) && select.closest(wrappers).dataset.singleBranchHidden === "true");
    }

    function resetAndRender() {
      currentPage = 1;
      renderRows();
    }

    function renderRows() {
      const query = searchInput.value.trim().toLowerCase();
      const reason = reasonFilter.value;
      const store = isHiddenBranchFilter(storeFilter) ? "All Branch" : storeFilter.value;
      const allBranchesSelected = !store || normalizeLabel(store) === "all branch" || normalizeLabel(store) === "all branches";
      const creator = createdByFilter.value;
      const startDate = startDateInput.value;
      const endDate = endDateInput.value;
      const filteredItems = rows.filter(function (row) {
        const rowDate = window.SakamotoReportDateRangePicker.toInputDate(row.dateTime || row.createdAt);
        const matchesSearch = !query || [
          row.store,
          row.reason,
          row.createdBy,
          row.reference,
          manualAdjustmentNote(row)
        ].join(" ").toLowerCase().includes(query);
        const matchesReason = !reason || row.reason === reason;
        const matchesBranch = allBranchesSelected || normalizeLabel(row.store) === normalizeLabel(store);
        const matchesCreator = !creator || normalizeLabel(row.createdBy || "System") === creator;
        const matchesStart = !startDate || (rowDate && rowDate >= startDate);
        const matchesEnd = !endDate || (rowDate && rowDate <= endDate);
        return matchesSearch && matchesReason && matchesBranch && matchesCreator && matchesStart && matchesEnd;
      });
      const filteredRows = groupStockAdjustmentRows(filteredItems);
      adjustmentCount.textContent = filteredRows.length + " adjustment" + (filteredRows.length === 1 ? "" : "s");
      renderAnalytics(filteredItems);
      const rowsPerPage = Number(rowsSelect.value || 10);
      const totalPages = Math.max(1, Math.ceil(filteredRows.length / rowsPerPage));
      currentPage = Math.min(Math.max(1, currentPage), totalPages);
      const pageStart = (currentPage - 1) * rowsPerPage;
      const visibleRows = filteredRows.slice(pageStart, pageStart + rowsPerPage);

      pageInput.value = String(currentPage);
      pageTotal.textContent = "of " + totalPages;
      previousPageButton.disabled = !filteredRows.length || currentPage <= 1;
      nextPageButton.disabled = !filteredRows.length || currentPage >= totalPages;
      rowsSelect.disabled = !filteredRows.length;

      if (!visibleRows.length) {
        tableBody.innerHTML = '<tr class="empty-row"><td colspan="5">No stock adjustments found.</td></tr>';
        return;
      }

      tableBody.innerHTML = visibleRows.map(function (row) {
        return [
          '<tr class="clickable-adjustment-row" tabindex="0" data-id="' + escapeHtml(row.id) + '" aria-label="Open stock adjustment ' + escapeHtml(row.stockAdjustmentNumber) + '">',
            '<td data-label="Stock Adjustment Number">' + escapeHtml(row.stockAdjustmentNumber) + '</td>',
            '<td data-label="Date Created">' + escapeHtml(formatDateOnly(row.dateCreated) || "-") + '</td>',
            '<td data-label="Date Completed">' + escapeHtml(formatDateOnly(row.dateCompleted) || "-") + '</td>',
            '<td data-label="Branch">' + escapeHtml(row.store) + '</td>',
            '<td data-label="Notes">' + escapeHtml(row.notes || "-") + '</td>',
          '</tr>'
        ].join("");
      }).join("");

      tableBody.querySelectorAll(".clickable-adjustment-row").forEach(function (row) {
        row.addEventListener("click", function () {
          openDetails(row.dataset.id);
        });
        row.addEventListener("keydown", function (event) {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          openDetails(row.dataset.id);
        });
      });

    }

    function groupStockAdjustmentRows(sourceRows) {
      const groups = new Map();
      sourceRows.forEach(function (row) {
        const reference = String(row.reference || "").trim();
        if (isInventoryCountReference(reference)) return;
        const key = reference ? "reference:" + reference : String(row.source || "stock-adjustment") + ":" + row.id;
        const rowDate = row.dateTime || row.createdAt || "";
        let group = groups.get(key);
        if (!group) {
          group = {
            id: row.id,
            reference,
            stockAdjustmentNumber: reference || String(row.id),
            dateCreated: rowDate,
            dateCompleted: row.completedAt || (row.status === "In Progress" ? "" : rowDate),
            storeNames: [],
            statuses: [],
            notes: []
          };
          groups.set(key, group);
        }
        if (rowDate && (!group.dateCreated || new Date(rowDate) < new Date(group.dateCreated))) {
          group.dateCreated = rowDate;
        }
        const completedAt = row.completedAt || (row.status === "In Progress" ? "" : rowDate);
        if (completedAt && (!group.dateCompleted || new Date(completedAt) > new Date(group.dateCompleted))) {
          group.dateCompleted = completedAt;
        }
        if (row.store && !group.storeNames.includes(row.store)) group.storeNames.push(row.store);
        if (row.status && !group.statuses.includes(row.status)) group.statuses.push(row.status);
        const adjustmentNotes = manualAdjustmentNote(row);
        if (adjustmentNotes && !group.notes.includes(adjustmentNotes)) group.notes.push(adjustmentNotes);
      });

      return Array.from(groups.values()).map(function (group) {
        const status = group.statuses.includes("In Progress") ? "In Progress" : "Completed";
        return {
          id: group.id,
          stockAdjustmentNumber: group.stockAdjustmentNumber,
          dateCreated: group.dateCreated,
          dateCompleted: status === "In Progress" ? "" : (group.dateCompleted || group.dateCreated),
          store: group.storeNames.join(", ") || "All branches",
          status,
          notes: group.notes[0] || ""
        };
      });
    }

    function adjustmentNoteOnly(notes) {
      const value = String(notes || "").trim();
      const generatedSuffixPatterns = [
        / \| Return condition: [^|\n]*; batch ID: [^|\n]*$/,
        / \| Automatically reclassified salable batches by earliest expiration date: [\s\S]*$/,
        / \| Inventory batch ID: [^|\n]*; expiration date: [^|\n]*$/
      ];
      const generatedOnlyPatterns = [
        /^Return condition: [^|\n]*; batch ID: [^|\n]*$/,
        /^Automatically reclassified salable batches by earliest expiration date: [\s\S]*$/,
        /^Inventory batch ID: [^|\n]*; expiration date: [^|\n]*$/
      ];
      const generatedSuffix = generatedSuffixPatterns.map(function (pattern) { return value.match(pattern); })
        .filter(Boolean)
        .sort(function (left, right) { return left.index - right.index; })[0];
      if (generatedSuffix) return value.slice(0, generatedSuffix.index).trim();
      return generatedOnlyPatterns.some(function (pattern) { return pattern.test(value); }) ? "" : value;
    }

    function manualAdjustmentNote(row) {
      if (!row || row.source !== "stock_adjustments" || !/^SA-/i.test(String(row.reference || "").trim())) return "";
      return adjustmentNoteOnly(row.notes);
    }

    function isInventoryCountReference(reference) {
      return /^IC\d+$/i.test(String(reference || "").trim());
    }

    function openDetails(id) {
      if (!id) return;
      window.location.href = "stock-adjustment-details.html?id=" + encodeURIComponent(id);
    }

    function openDetailsModal() {
      closeDatePicker();
      document.querySelectorAll(".system-select-open").forEach(function (container) {
        container.classList.remove("system-select-open");
        const button = container.querySelector(":scope > .system-select-button");
        if (button) button.setAttribute("aria-expanded", "false");
      });
      adjustmentModal.classList.add("open");
      adjustmentModal.setAttribute("aria-hidden", "false");
      document.body.classList.add("adjustment-modal-open");
    }

    function closeDetailsModal() {
      if (!adjustmentModal.classList.contains("open")) return;
      adjustmentModal.classList.remove("open");
      adjustmentModal.setAttribute("aria-hidden", "true");
      document.body.classList.remove("adjustment-modal-open");
      closeModalMoreMenu();
      currentModalAdjustment = null;
    }

    function showDetailsLoading() {
      page.querySelector("[data-modal-adjustment-number]").textContent = "Loading...";
      page.querySelector("[data-modal-adjustment-date]").textContent = "Loading...";
      page.querySelector("[data-modal-adjustment-reason]").textContent = "Loading...";
      page.querySelector("[data-modal-adjusted-by]").textContent = "Loading...";
      page.querySelector("[data-modal-store-name]").textContent = "Loading...";
      page.querySelector("[data-modal-quantity-heading]").textContent = "Add stock";
        modalItemsBody.innerHTML = '<tr class="empty-row"><td colspan="4">Loading item details...</td></tr>';
      currentModalAdjustment = null;
    }

    function renderDetailsModal(adjustment) {
      currentModalAdjustment = adjustment;
      const quantityLabel = quantityAdjustmentLabel(adjustment.reason);
      page.querySelector("[data-modal-adjustment-number]").textContent = adjustment.stockAdjustmentNumber || adjustment.reference || "";
      page.querySelector("[data-modal-adjustment-date]").textContent = formatDateOnly(adjustment.dateTime || adjustment.createdAt);
      page.querySelector("[data-modal-adjustment-reason]").textContent = adjustment.reason || "";
      page.querySelector("[data-modal-adjusted-by]").textContent = adjustment.adjustedBy || adjustment.createdBy || "System";
      page.querySelector("[data-modal-store-name]").textContent = adjustment.store || "";
      page.querySelector("[data-modal-quantity-heading]").textContent = quantityLabel;

      const items = Array.isArray(adjustment.items) ? adjustment.items : [];
      if (!items.length) {
        modalItemsBody.innerHTML = '<tr class="empty-row"><td colspan="4">No items found for this stock adjustment.</td></tr>';
        return;
      }

      modalItemsBody.innerHTML = items.map(function (item) {
        const skuBarcode = [item.sku, item.barcode].filter(Boolean).join(" / ") || "No barcode";
        const direction = movementDirection(item, adjustment.reason);
        return [
          '<tr>',
            '<td data-label="Item"><strong>' + escapeHtml(item.item) + '</strong><span>' + escapeHtml(skuBarcode) + '</span></td>',
            '<td data-label="' + escapeHtml(quantityLabel) + '">' + escapeHtml(formatNumber(item.quantityAdjustment)) + '</td>',
            '<td data-label="Item Cost">' + escapeHtml(formatMoney(itemCost(item))) + '</td>',
            '<td data-label="Total Value" class="' + direction.valueClass + '">' + escapeHtml(formatMoney(displayTotalValue(item))) + '</td>',
          '</tr>'
        ].join("");
      }).join("");
    }

    function showDetailsError(message) {
      page.querySelector("[data-modal-adjustment-number]").textContent = "Unable to load";
      modalItemsBody.innerHTML = '<tr class="empty-row"><td colspan="4">' + escapeHtml(message) + '</td></tr>';
      currentModalAdjustment = null;
    }

    function closeModalMoreMenu() {
      modalMoreWrap.classList.remove("open");
      modalMoreButton.setAttribute("aria-expanded", "false");
    }

    function handleModalAction(action) {
      closeModalMoreMenu();
      if (!currentModalAdjustment) return;
      if (action === "csv") {
        downloadAdjustmentCsv(currentModalAdjustment);
        return;
      }
      window.print();
    }

    function downloadAdjustmentCsv(adjustment) {
      const items = Array.isArray(adjustment.items) ? adjustment.items : [];
      const csvRows = [["Item", "Barcode", "Barcode", "Quantity", "Item Cost", "Total Value"]].concat(items.map(function (item) {
        return [
          item.item || "",
          item.sku || "",
          item.barcode || "",
          formatNumber(item.quantityAdjustment),
          formatMoney(itemCost(item)),
          formatMoney(displayTotalValue(item))
        ];
      }));
      const csv = csvRows.map(function (row) {
        return row.map(function (cell) {
          return '"' + String(cell).replace(/"/g, '""') + '"';
        }).join(",");
      }).join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = (adjustment.stockAdjustmentNumber || adjustment.reference || "stock-adjustment") + ".csv";
      document.body.appendChild(link);
      link.click();
      URL.revokeObjectURL(link.href);
      link.remove();
    }

    function modalDetailLine(label, attr) {
      return '<p class="modal-info-line"><strong>' + label + ':</strong> <span ' + attr + '>Loading...</span></p>';
    }

    function quantityAdjustmentLabel(reason) {
      if (reason === "Receive Items") return "Add stock";
      if (reason === "Inventory Count") return "Counted stock";
      if (reason === "Damage" || reason === "Expired" || reason === "Expired Item" || reason === "Donation / Give Away" || reason === "Inventory Disposition" || reason === "Return" || reason === "Return to Supplier") return "Remove stock";
      if (reason === "Receiving Correction") return "Add stock";
      return "Quantity adjustment";
    }

    function itemCost(row) {
      return Number(row && (row.itemCost ?? row.item_cost ?? row.cost) || 0);
    }

    function totalValue(row) {
      if (!row) return 0;
      const existingRaw = row.valueImpact ?? row.value_impact ?? row.totalValue ?? row.total_value;
      if (existingRaw !== undefined && existingRaw !== null && existingRaw !== "") {
        const existing = Number(existingRaw);
        if (Number.isFinite(existing)) return existing;
      }
      return (Number(row.quantityAdjustment ?? row.quantity_adjustment ?? row.adjustment ?? 0) || 0) * itemCost(row);
    }

    function displayTotalValue(row) {
      return Math.abs(totalValue(row));
    }

    function renderAnalytics(sourceRows) {
      const totals = (sourceRows || []).reduce(function (summary, row) {
        const value = displayTotalValue(row);
        const direction = movementDirection(row);
        if (direction.type === "incoming") summary.added += value;
        if (direction.type === "outgoing") summary.removed += value;
        return summary;
      }, { added: 0, removed: 0 });
      const net = totals.added - totals.removed;
      if (inventoryAdded) inventoryAdded.textContent = formatMoney(totals.added);
      if (inventoryRemoved) inventoryRemoved.textContent = formatMoney(totals.removed);
      if (inventoryNet) {
        inventoryNet.textContent = formatMoney(net);
        inventoryNet.classList.toggle("positive-value", net > 0);
        inventoryNet.classList.toggle("negative-value", net < 0);
      }
    }

    function movementDirection(row, fallbackReason) {
      const quantity = Number(row && (row.quantityAdjustment ?? row.quantity_adjustment ?? row.adjustment) || 0);
      const value = totalValue(row);
      const magnitude = quantity !== 0 ? quantity : value;
      if (magnitude > 0) return { type: "incoming", pillClass: "reason-incoming", valueClass: "positive-value" };
      if (magnitude < 0) return { type: "outgoing", pillClass: "reason-outgoing", valueClass: "negative-value" };
      return { type: "neutral", pillClass: "reason-default", valueClass: "" };
    }

    function formatDateOnly(value) {
      if (!value) return "";
      return window.SakamotoReportDateRangePicker.formatDate(value);
    }

    function uniqueSorted(values) {
      return Array.from(new Set((values || []).map(function (value) {
        return String(value || "").trim();
      }).filter(Boolean))).sort(function (a, b) {
        return a.localeCompare(b);
      });
    }

    function uniqueSortedLabels(values) {
      const labels = new Map();
      (values || []).forEach(function (value) {
        const label = String(value || "").trim();
        const key = normalizeLabel(label);
        if (label && !labels.has(key)) labels.set(key, label);
      });
      return Array.from(labels.values()).sort(function (a, b) {
        return a.localeCompare(b);
      });
    }

    function closeDatePicker() {
      datePicker.classList.remove("open");
      dateRangeButton.setAttribute("aria-expanded", "false");
    }

    function updateDateLabel() {
      if (!startDateInput.value && !endDateInput.value) {
        dateLabel.textContent = "All dates";
        return;
      }
      const start = formatDate(startDateInput.value);
      const end = formatDate(endDateInput.value);
      dateLabel.textContent = start + " - " + end;
    }

    function formatDate(value) {
      if (!value) return "";
      return window.SakamotoReportDateRangePicker.formatDate(value);
    }

    function normalizeLabel(value) {
      return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    }

    function reasonClass(row) {
      const direction = movementDirection(row);
      if (direction.type !== "neutral") return direction.pillClass;
      const value = String(row && row.reason || "").toLowerCase();
      if (value === "receive items") return "reason-receive";
      if (value === "inventory count") return "reason-count";
      if (value === "loss") return "reason-loss";
      if (value === "damage") return "reason-damage";
      if (value === "expired" || value === "expired item") return "reason-expired";
      if (value === "manual correction") return "reason-manual";
      if (value === "return" || value === "return to supplier") return "reason-return";
      if (value === "receiving correction") return "reason-receive";
      if (value === "system correction") return "reason-system";
      return "reason-default";
    }

    function formatDateTime(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleString("en-PH", {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
    }

    function formatNumber(value) {
      return String(Number(value || 0));
    }

    function formatMoney(value) {
      const number = Number(value || 0);
      return "PHP " + Math.abs(number).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function escapeHtml(value) {
      return String(value || "").replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];
      });
    }
  });

  function addStockAdjustmentsListStyles() {
    if (document.querySelector("#stock-adjustments-list-styles")) return;
    const style = document.createElement("style");
    style.id = "stock-adjustments-list-styles";
    style.textContent = `
      .adjust-page { display: grid; gap: 18px; max-width: 1120px; min-width: 0; overflow: visible; }
      .page-toolbar, .panel-header, .table-footer, .filter-row, .adjust-header-filters, .history-filters, .filter-group, .date-range, .po-filters, .pager, .rows-control { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      .page-toolbar, .panel-header, .table-footer { justify-content: space-between; }
      .adjust-header-filters { margin-left: auto; justify-content: flex-end; }
      .history-filters { justify-content: flex-start; }
      .filter-group { min-width: 0; }
      .adjust-page .filter-group { flex-wrap: nowrap; flex: 1 1 720px; width: auto; }
      .date-picker { position: relative; }
      .po-filters { justify-content: flex-start; min-width: 0; }
      .page-title h1 { margin: 0; color: #111827; font-size: 1.35rem; font-weight: 900; }
      .primary-button, .secondary-button, .filter-control, .search-field {
        min-height: 40px; border: 1px solid #d8dde3; border-radius: 6px; background: #fff; color: #20242a;
        display: inline-flex; align-items: center; justify-content: center; gap: 9px; cursor: pointer;
        font: inherit; font-size: .88rem; font-weight: 900; padding: 0 12px;
      }
      .primary-button { background: #20242a; border-color: #20242a; color: #fff; }
      .secondary-button { min-height: 34px; }
      .filter-control:hover, .secondary-button:hover { background: #f3f5f7; }
      .search-field { cursor: text; min-width: 240px; justify-content: flex-start; padding: 0 12px; }
      .search-field input { width: 220px; border: 0; outline: 0; background: transparent; color: #111827; font: inherit; font-size: .92rem; font-weight: 700; }
      .filter-control { padding: 0 10px; }
      .filter-control select { border: 0; outline: 0; background: transparent; color: #20242a; font: inherit; font-size: .88rem; font-weight: 900; }
      .filter-control input { border: 0; outline: 0; background: transparent; color: #20242a; font: inherit; font-size: .88rem; font-weight: 900; min-width: 0; width: 160px; }
      .owner-page .adjust-page .history-filters,
      .manager-page .adjust-page .history-filters,
      .owner-page .adjust-page .po-filters-bar,
      .manager-page .adjust-page .po-filters-bar,
      .owner-page .adjust-page .filter-group,
      .manager-page .adjust-page .filter-group,
      .owner-page .adjust-page .adjust-header-filters,
      .manager-page .adjust-page .adjust-header-filters,
      .owner-page .adjust-page .po-filters,
      .manager-page .adjust-page .po-filters,
      .owner-page .adjust-page .date-range,
      .manager-page .adjust-page .date-range,
      .owner-page .adjust-page .date-picker,
      .manager-page .adjust-page .date-picker {
        overflow: visible !important;
      }
      .owner-page .adjust-page .history-filters,
      .manager-page .adjust-page .history-filters,
      .owner-page .adjust-page .po-filters-bar,
      .manager-page .adjust-page .po-filters-bar,
      .owner-page .adjust-page .filter-group,
      .manager-page .adjust-page .filter-group,
      .owner-page .adjust-page .adjust-header-filters,
      .manager-page .adjust-page .adjust-header-filters,
      .owner-page .adjust-page .po-filters,
      .manager-page .adjust-page .po-filters,
      .owner-page .adjust-page .date-range,
      .manager-page .adjust-page .date-range,
      .owner-page .adjust-page .date-picker,
      .manager-page .adjust-page .date-picker {
        position: relative !important;
        z-index: 13000 !important;
      }
      .owner-page .adjust-page .adjust-analytics,
      .manager-page .adjust-page .adjust-analytics,
      .owner-page .adjust-page .panel,
      .manager-page .adjust-page .panel,
      .owner-page .adjust-page .table-wrap,
      .manager-page .adjust-page .table-wrap {
        position: relative !important;
        z-index: 1 !important;
      }
      .owner-page .adjust-page .filter-control.system-select-control,
      .manager-page .adjust-page .filter-control.system-select-control {
        position: relative !important;
        overflow: visible !important;
        z-index: 13000 !important;
      }
      .owner-page .adjust-page .filter-control.system-select-control.system-select-open,
      .manager-page .adjust-page .filter-control.system-select-control.system-select-open,
      .owner-page .adjust-page .date-picker.open,
      .manager-page .adjust-page .date-picker.open {
        z-index: 14000 !important;
      }
      .owner-page .adjust-page .adjust-header-filters .filter-control.system-select-control,
      .manager-page .adjust-page .adjust-header-filters .filter-control.system-select-control {
        flex: 0 0 auto !important;
        width: fit-content !important;
        min-width: max-content !important;
        max-width: 100% !important;
      }
      .owner-page .adjust-page .adjust-header-filters .filter-control.system-select-control > .system-select-button,
      .manager-page .adjust-page .adjust-header-filters .filter-control.system-select-control > .system-select-button {
        box-sizing: border-box !important;
        justify-content: flex-start !important;
        max-width: 100% !important;
        min-width: 0 !important;
        overflow: visible !important;
        padding-right: 24px !important;
        white-space: nowrap !important;
        width: max-content !important;
      }
      .owner-page .adjust-page .adjust-header-filters .filter-control.system-select-control > .system-select-button::after,
      .manager-page .adjust-page .adjust-header-filters .filter-control.system-select-control > .system-select-button::after {
        right: 8px !important;
      }
      .owner-page .adjust-page .system-select-menu,
      .manager-page .adjust-page .system-select-menu {
        z-index: 14001 !important;
        max-height: min(360px, calc(100vh - 150px)) !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        overscroll-behavior: contain !important;
      }
      .date-range-button { min-height: 38px; min-width: 240px; border: 1px solid #d8dde3; border-radius: 6px; background: #ffffff; color: #20242a; display: inline-flex; align-items: center; justify-content: flex-start; gap: 9px; cursor: pointer; font: inherit; font-size: 0.88rem; font-weight: 700; padding: 0 12px; }
      .date-popover { position: absolute; top: calc(100% + 8px); left: 0; width: min(420px, calc(100vw - 48px)); background: #ffffff; border: 1px solid #dde1e6; border-radius: 8px; box-shadow: 0 12px 30px rgba(17,24,39,.14); display: none; gap: 14px; padding: 16px; z-index: 14001; max-height: min(360px, calc(100vh - 150px)); overflow-y: auto; overflow-x: hidden; }
      .date-picker.open .date-popover { display: grid; }
      .date-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .input-field { display: grid; gap: 7px; }
      .input-field label { color: #5f6874; font-size: 0.78rem; font-weight: 800; }
      .input-field input { width: 100%; min-height: 38px; border: 1px solid #d8dde3; border-radius: 6px; color: #111827; font: inherit; padding: 0 10px; }
      .date-actions { display: flex; justify-content: flex-end; gap: 10px; }
      .date-actions button { min-height: 36px; border: 1px solid #d8dde3; border-radius: 6px; background: #ffffff; color: #20242a; cursor: pointer; font: inherit; font-size: 0.86rem; font-weight: 800; padding: 0 12px; }
      .date-actions .apply-date { background: #20242a; border-color: #20242a; color: #ffffff; }
      .panel { background: #fff; border: 1px solid #dde1e6; border-radius: 6px; box-shadow: 0 1px 3px rgba(17,24,39,.08); min-width: 0; overflow: visible; display: grid; gap: 0; }
      .panel-header { min-height: 58px; border-bottom: 1px solid #dde1e6; padding: 0 18px; }
      .panel-header h2 { margin: 0; color: #111827; font-size: 1rem; font-weight: 900; }
      .table-wrap { width: 100%; max-width: 100%; overflow-x: auto; overflow-y: auto; max-height: 560px; scroll-behavior: smooth; scrollbar-width: thin; -webkit-overflow-scrolling: touch; padding-bottom: 6px; }
      .table-wrap::-webkit-scrollbar { height: 12px; }
      .table-wrap::-webkit-scrollbar-track { background: #edf0f3; border-radius: 999px; }
      .table-wrap::-webkit-scrollbar-thumb { background: #aeb6bf; border: 3px solid #edf0f3; border-radius: 999px; }
      .adjust-table { width: 100%; min-width: 940px; border-collapse: collapse; }
      .adjust-table th, .adjust-table td { border-bottom: 1px solid #edf0f3; padding: 12px; white-space: nowrap; text-align: left; }
      .adjust-table th { position: sticky; top: 0; z-index: 2; background: #FFF1F3; color: #4b5563; font-size: .8rem; font-weight: 800; }
      .adjust-table th:nth-child(n+2) { text-align: center; }
      .adjust-table td { color: #111827; font-size: .88rem; font-weight: 700; }
      .adjust-table td:nth-child(n+2) { text-align: center; }
      .adjust-table .status-pill { display: inline-flex; align-items: center; min-height: 22px; border: 1px solid transparent; border-radius: 2px; padding: 0 7px; font-size: .76rem; font-weight: 600; }
      .adjust-table .status-completed { background: #e8f5ee; border-color: #b9dfc8; color: #21643d; }
      .adjust-table .status-progress { background: #fff3cd; border-color: #e5c564; color: #7a4d00; }
      .clickable-adjustment-row { cursor: pointer; }
      .clickable-adjustment-row:hover td,
      .clickable-adjustment-row:focus td { background: #FFF1F3; }
      .clickable-adjustment-row:focus { outline: 2px solid rgba(32, 36, 42, 0.18); outline-offset: -2px; }
      body.adjustment-modal-open { overflow: hidden; }
      .adjustment-modal {
        position: fixed;
        inset: 0;
        z-index: 15000;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 24px;
      }
      .adjustment-modal.open {
        display: flex;
      }
      .adjustment-modal-backdrop {
        position: absolute;
        inset: 0;
        background: rgba(17, 24, 39, 0.42);
      }
      .adjustment-modal-card {
        position: relative;
        z-index: 1;
        width: min(760px, calc(100vw - 48px));
        max-height: min(86vh, 760px);
        background: #ffffff;
        border: 1px solid #d9dde3;
        border-radius: 6px;
        box-shadow: 0 22px 54px rgba(17, 24, 39, 0.24);
        overflow: visible;
      }
      .modal-details-topbar {
        min-height: 58px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        border-bottom: 1px solid #e2e5e9;
        padding: 0 24px;
      }
      .modal-back-button,
      .modal-more-button {
        min-height: 38px;
        border: 0;
        background: transparent;
        color: #111827;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 9px;
        font: inherit;
        font-size: .9rem;
        font-weight: 800;
        padding: 0 2px;
      }
      .modal-back-button span {
        color: #6b7280;
        font-size: 1.45rem;
        font-weight: 400;
        line-height: 1;
      }
      .modal-more-button span {
        color: #737b86;
        font-size: .82rem;
      }
      .modal-more-wrap {
        position: relative;
        display: inline-flex;
      }
      .modal-more-menu {
        position: absolute;
        top: calc(100% + 8px);
        right: 0;
        z-index: 2;
        width: 150px;
        display: none;
        background: #ffffff;
        border: 1px solid #d9dde3;
        box-shadow: 0 8px 20px rgba(17, 24, 39, 0.18);
        padding: 0;
      }
      .modal-more-wrap.open .modal-more-menu {
        display: grid;
      }
      .modal-more-menu button {
        width: 100%;
        min-height: 42px;
        border: 0;
        background: #ffffff;
        color: #20242a;
        cursor: pointer;
        font: inherit;
        font-size: .88rem;
        font-weight: 500;
        padding: 0 14px;
        text-align: left;
        white-space: nowrap;
      }
      .modal-more-menu button:hover {
        background: #eeeeee;
      }
      .modal-details-main {
        display: grid;
        gap: 24px;
        padding: 26px 24px 28px;
      }
      .modal-details-main h1 {
        margin: 0;
        color: #111827;
        font-size: 1.8rem;
        font-weight: 500;
        letter-spacing: 0;
        overflow-wrap: anywhere;
      }
      .modal-details-info {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 36px;
      }
      .modal-info-stack {
        display: grid;
        gap: 2px;
        align-content: start;
      }
      .modal-info-line {
        margin: 0;
        color: #111827;
        font-size: .9rem;
        line-height: 1.45;
      }
      .modal-info-line strong {
        font-weight: 800;
      }
      .modal-info-line span {
        font-weight: 400;
        overflow-wrap: anywhere;
      }
      .modal-items-section {
        border-top: 1px solid #e2e5e9;
      }
      .modal-items-section h2 {
        margin: 0;
        padding: 18px 24px 22px;
        color: #111827;
        font-size: 1.25rem;
        font-weight: 500;
      }
      .modal-table-wrap {
        width: 100%;
        max-width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
      .modal-details-table {
        width: 100%;
        min-width: 620px;
        border-collapse: collapse;
      }
      .modal-details-table th,
      .modal-details-table td {
        border-bottom: 1px solid #e2e5e9;
        padding: 10px 24px;
        color: #111827;
        text-align: left;
        vertical-align: middle;
      }
      .modal-details-table th {
        background: #ffffff;
        color: #4b5563;
        font-size: .86rem;
        font-weight: 400;
        height: 54px;
      }
      .modal-details-table td {
        font-size: .9rem;
        font-weight: 400;
        height: 56px;
      }
      .modal-details-table td strong {
        display: block;
        font-size: .92rem;
        font-weight: 400;
      }
      .modal-details-table td span {
        display: block;
        margin-top: 2px;
        color: #667085;
        font-size: .78rem;
      }
      .modal-details-table th:nth-child(2),
      .modal-details-table td:nth-child(2),
      .modal-details-table th:nth-child(3),
      .modal-details-table td:nth-child(3) {
        text-align: right;
      }
      @media (max-width: 760px) {
        .adjustment-modal {
          align-items: flex-start;
          padding: 12px;
          overflow-y: auto;
        }
        .adjustment-modal-card {
          max-height: none;
          width: calc(100vw - 24px);
        }
        .modal-details-topbar {
          min-height: 52px;
          padding: 0 14px;
        }
        .modal-back-button,
        .modal-more-button {
          font-size: .82rem;
        }
        .modal-back-button {
          min-width: 0;
          max-width: calc(100vw - 132px);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .modal-more-wrap {
          flex: 0 0 auto;
          position: relative;
        }
        .modal-more-menu {
          right: 0;
          left: auto;
          width: min(160px, calc(100vw - 44px));
          max-width: calc(100vw - 44px);
          transform: translateX(0);
          z-index: 30;
        }
        .modal-more-menu button {
          min-width: 0;
          padding: 0 12px;
          overflow: visible;
          text-overflow: clip;
          white-space: nowrap;
        }
        .modal-details-main {
          gap: 18px;
          padding: 20px 16px 22px;
        }
        .modal-details-main h1 {
          font-size: 1.42rem;
        }
        .modal-details-info {
          grid-template-columns: 1fr;
          gap: 12px;
        }
        .modal-items-section h2 {
          padding: 15px 16px;
          font-size: 1.12rem;
        }
        .modal-table-wrap {
          overflow-x: visible;
        }
        .modal-details-table,
        .modal-details-table thead,
        .modal-details-table tbody,
        .modal-details-table tr,
        .modal-details-table td {
          display: block;
          width: 100%;
          min-width: 0;
        }
        .modal-details-table {
          min-width: 0;
        }
        .modal-details-table thead {
          display: none;
        }
        .modal-details-table tr {
          padding: 8px 0;
          border-bottom: 1px solid #e2e5e9;
        }
        .modal-details-table td {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          height: auto;
          border-bottom: 0;
          padding: 7px 16px;
          white-space: normal;
          text-align: right !important;
          overflow-wrap: anywhere;
        }
        .modal-details-table td::before {
          content: attr(data-label);
          flex: 0 0 42%;
          color: #667085;
          font-weight: 700;
          text-align: left;
        }
        .modal-details-table td strong,
        .modal-details-table td span {
          text-align: right;
        }
        .modal-details-table .empty-row td {
          display: block;
          text-align: center !important;
        }
        .modal-details-table .empty-row td::before {
          content: none;
        }
      }
      @media (max-width: 380px) {
        .adjustment-modal {
          padding: 8px;
        }
        .modal-details-topbar {
          padding: 0 10px;
        }
        .modal-details-main {
          padding: 18px 12px 20px;
        }
        .modal-details-main h1 {
          font-size: 1.26rem;
        }
        .modal-info-line,
        .modal-details-table td {
          font-size: .82rem;
        }
        .modal-details-table td {
          display: grid;
          grid-template-columns: 1fr;
          text-align: left !important;
        }
        .modal-details-table td strong,
        .modal-details-table td span {
          text-align: left;
        }
      }
      .adjust-analytics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
      .adjust-analytics-card { min-width: 0; border: 1px solid #dde1e6; border-radius: 6px; background: #ffffff; display: grid; gap: 7px; padding: 14px 16px; box-shadow: 0 1px 3px rgba(17,24,39,.06); }
      .adjust-analytics-card span { color: #667085; font-size: .78rem; font-weight: 800; }
      .adjust-analytics-card strong { color: #111827; font-size: 1.1rem; font-weight: 900; line-height: 1.15; overflow-wrap: anywhere; }
      .adjust-analytics-card.incoming { border-left: 4px solid #16a34a; }
      .adjust-analytics-card.outgoing { border-left: 4px solid #dc2626; }
      .adjust-analytics-card.net { border-left: 4px solid #475569; }
      .reason-pill { display: inline-flex; min-height: 26px; align-items: center; border: 1px solid transparent; border-radius: 999px; padding: 0 10px; font-size: .78rem; font-weight: 900; }
      .reason-pill.reason-incoming { background: #e8f5ee; border-color: #b9dfc8; color: #21643d; }
      .reason-pill.reason-outgoing { background: #fff0f0; border-color: #f4b9b9; color: #a4262c; }
      .reason-pill.reason-receive { background: #e8f5ee; border-color: #b9dfc8; color: #21643d; }
      .reason-pill.reason-count { background: #eaf2ff; border-color: #bed6ff; color: #255f9f; }
      .reason-pill.reason-loss { background: #fff0f0; border-color: #f4b9b9; color: #a4262c; }
      .reason-pill.reason-damage { background: #fff4e5; border-color: #f5cf9b; color: #925c10; }
      .reason-pill.reason-expired { background: #fff8dc; border-color: #dbc76a; color: #6f5a00; }
      .reason-pill.reason-manual { background: #eef2f6; border-color: #d8dde3; color: #475569; }
      .reason-pill.reason-return { background: #f3eefe; border-color: #d3c2f4; color: #6840a0; }
      .reason-pill.reason-system { background: #e9f5f8; border-color: #b7dce5; color: #245b66; }
      .reason-pill.reason-default { background: #eef2f6; border-color: #d8dde3; color: #475569; }
      .negative-value { color: #9f1d1d !important; font-weight: 700 !important; }
      .positive-value { color: #166534 !important; font-weight: 700 !important; }
      .owner-page .adjust-table td.positive-value,
      .manager-page .adjust-table td.positive-value { color: #166534 !important; font-weight: 700 !important; }
      .owner-page .adjust-table td.negative-value,
      .manager-page .adjust-table td.negative-value { color: #9f1d1d !important; font-weight: 700 !important; }
      .table-footer { min-height: 60px; padding: 12px 18px; color: #20242a; font-size: .88rem; font-weight: 800; border-top: 1px solid #edf0f3; }
      .pager button, .rows-select, .small-input { height: 34px; border: 1px solid #d8dde3; border-radius: 6px; background: #fff; color: #20242a; font: inherit; padding: 0 10px; }
      .small-input { width: 46px; text-align: center; }
      .empty-row td { color: #667085; text-align: center !important; }
      @media (max-width: 760px) {
        .page-toolbar, .panel-header, .table-footer { align-items: stretch; flex-direction: column; }
        .filter-row, .search-field, .search-field input, .filter-control, .filter-control select, .filter-control input, .date-range, .date-picker, .date-range-button, .primary-button { width: 100%; }
        .adjust-analytics { grid-template-columns: 1fr; }
        .date-grid { grid-template-columns: 1fr; }
      }
      .owner-page .adjust-page,
      .manager-page .adjust-page {
        width: 100% !important;
        max-width: 100% !important;
        gap: 12px !important;
        font-family: Arial, Helvetica, sans-serif !important;
      }

      .owner-page .page-toolbar,
      .manager-page .page-toolbar,
      .owner-page .adjust-header-filters,
      .manager-page .adjust-header-filters,
      .owner-page .history-filters,
      .manager-page .history-filters,
      .owner-page .filter-group,
      .manager-page .filter-group,
      .owner-page .date-range,
      .manager-page .date-range,
      .owner-page .panel-header,
      .manager-page .panel-header,
      .owner-page .table-footer,
      .manager-page .table-footer,
      .owner-page .filter-row,
      .manager-page .filter-row,
      .owner-page .pager,
      .manager-page .pager,
      .owner-page .rows-control,
      .manager-page .rows-control {
        gap: 8px !important;
      }

      .owner-page .adjust-page .page-toolbar,
      .manager-page .adjust-page .page-toolbar {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        flex-direction: row !important;
        flex-wrap: wrap !important;
        width: 100% !important;
      }

      .owner-page .adjust-header-filters,
      .manager-page .adjust-header-filters {
        display: flex !important;
        align-items: center !important;
        flex-direction: row !important;
        flex-wrap: wrap !important;
        flex: 1 1 760px !important;
        margin-left: 0 !important;
        margin-right: auto !important;
        justify-content: flex-start !important;
      }

      .owner-page .adjust-page .filter-group,
      .manager-page .adjust-page .filter-group {
        flex-wrap: nowrap !important;
        flex: 1 1 720px !important;
        width: auto !important;
      }

      .owner-page .adjust-page .po-filters,
      .manager-page .adjust-page .po-filters {
        gap: 10px !important;
      }

      .owner-page .adjust-header-filters .filter-control,
      .manager-page .adjust-header-filters .filter-control {
        flex: 0 1 190px !important;
        width: auto !important;
        min-width: 170px !important;
      }

      .owner-page .adjust-page .add-adjust-button,
      .manager-page .adjust-page .add-adjust-button {
        flex: 0 0 auto !important;
        order: 2 !important;
        margin-left: auto !important;
      }

      .owner-page .adjust-page .adjust-header-filters,
      .manager-page .adjust-page .adjust-header-filters {
        order: 1 !important;
      }

      .owner-page .page-title h1,
      .manager-page .page-title h1 {
        color: #222222 !important;
        font-size: 1.15rem !important;
        font-weight: 700 !important;
      }

      .owner-page .primary-button,
      .manager-page .primary-button,
      .owner-page .secondary-button,
      .manager-page .secondary-button,
      .owner-page .filter-control,
      .manager-page .filter-control,
      .owner-page .date-range-button,
      .manager-page .date-range-button {
        min-height: 34px !important;
        border-radius: 2px !important;
        box-shadow: none !important;
        padding: 0 10px !important;
        font-size: 0.86rem !important;
        font-weight: 600 !important;
        transition: none !important;
      }

      .owner-page .search-field,
      .manager-page .search-field {
        min-width: 260px !important;
        width: auto !important;
        max-width: 100% !important;
        min-height: 38px !important;
        height: 38px !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 9px !important;
        padding: 0 12px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        background: #ffffff !important;
        color: #20242a !important;
        box-shadow: none !important;
        cursor: text !important;
        flex: 1 1 260px !important;
        margin-left: 0 !important;
      }

      .owner-page .primary-button,
      .manager-page .primary-button {
        background: #333333 !important;
        border-color: #333333 !important;
        color: #ffffff !important;
      }

      .owner-page .secondary-button,
      .manager-page .secondary-button {
        background: #f5f5f5 !important;
        border: 1px solid #bbbbbb !important;
        color: #222222 !important;
      }

      .owner-page .filter-control,
      .manager-page .filter-control {
        min-width: 140px !important;
        flex: 0 1 170px !important;
        min-height: 38px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        background: #ffffff !important;
        color: #20242a !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 9px !important;
        font: inherit !important;
        font-size: 0.88rem !important;
        font-weight: 700 !important;
        padding: 0 12px !important;
        box-shadow: none !important;
      }

      .owner-page .adjust-page .date-range-button,
      .manager-page .adjust-page .date-range-button {
        min-height: 38px !important;
        height: 38px !important;
        min-width: 240px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        background: #ffffff !important;
        color: #20242a !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 9px !important;
        padding: 0 12px !important;
        font: inherit !important;
        font-size: 0.88rem !important;
        font-weight: 700 !important;
        box-shadow: none !important;
      }

      .owner-page .filter-control:hover,
      .manager-page .filter-control:hover {
        border-color: #c9d0d8 !important;
        background: #ffffff !important;
      }

      .owner-page .filter-control svg,
      .manager-page .filter-control svg,
      .owner-page .date-range-button svg,
      .manager-page .date-range-button svg {
        width: 18px !important;
        height: 18px !important;
        stroke: currentColor !important;
        fill: none !important;
        stroke-width: 2 !important;
        stroke-linecap: round !important;
        stroke-linejoin: round !important;
        color: #667085 !important;
        flex: 0 0 auto !important;
      }

      .owner-page .filter-row,
      .manager-page .filter-row {
        justify-content: flex-end !important;
        flex: 1 1 auto !important;
      }

      .owner-page .panel-header .filter-row,
      .manager-page .panel-header .filter-row {
        align-items: center !important;
        justify-content: flex-end !important;
        flex-wrap: wrap !important;
        margin-left: auto !important;
      }

      .owner-page .panel-header .add-adjust-button,
      .manager-page .panel-header .add-adjust-button {
        order: 0 !important;
        margin-left: 0 !important;
      }

      .owner-page .panel-header .search-field,
      .manager-page .panel-header .search-field {
        order: 1 !important;
        margin-left: 0 !important;
        flex: 0 1 260px !important;
      }

      .owner-page .filter-control select,
      .manager-page .filter-control select,
      .owner-page .filter-control input,
      .manager-page .filter-control input {
        font-size: 0.88rem !important;
        font-weight: 700 !important;
        color: #20242a !important;
        cursor: pointer !important;
        border: 0 !important;
        outline: 0 !important;
        background: transparent !important;
        min-width: 0 !important;
        width: 100% !important;
      }

      .owner-page .filter-control input::placeholder,
      .manager-page .filter-control input::placeholder {
        color: #20242a !important;
        opacity: 1 !important;
      }

      .owner-page .adjust-page .filter-control > select,
      .manager-page .adjust-page .filter-control > select,
      .owner-page .adjust-page .filter-control > input,
      .manager-page .adjust-page .filter-control > input {
        border: 0 !important;
        border-radius: 0 !important;
        outline: 0 !important;
        box-shadow: none !important;
        background: transparent !important;
        background-color: transparent !important;
      }


      .owner-page .search-field:not(:has(svg))::before,
      .manager-page .search-field:not(:has(svg))::before {
        content: "" !important;
        width: 18px !important;
        height: 18px !important;
        flex: 0 0 18px !important;
        background: #667085 !important;
        -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3Cpath d='M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z'/%3E%3C/svg%3E") center / contain no-repeat !important;
        mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3Cpath d='M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z'/%3E%3C/svg%3E") center / contain no-repeat !important;
      }

      .owner-page .search-field input,
      .manager-page .search-field input {
        width: 200px !important;
        min-width: 0 !important;
        height: 36px !important;
        min-height: 0 !important;
        padding: 0 !important;
        border: 0 !important;
        border-radius: 0 !important;
        outline: 0 !important;
        background: transparent !important;
        color: #111827 !important;
        font: inherit !important;
        font-size: 0.88rem !important;
        font-weight: 600 !important;
        line-height: 1.2 !important;
        box-shadow: none !important;
      }

      .owner-page .panel,
      .manager-page .panel {
        border: 1px solid #cccccc !important;
        border-radius: 2px !important;
        box-shadow: none !important;
        background: #ffffff !important;
      }

      .owner-page .panel-header,
      .manager-page .panel-header {
        min-height: 0 !important;
        padding: 10px 12px !important;
        border-bottom: 1px solid #dddddd !important;
      }

      .owner-page .panel-header h2,
      .manager-page .panel-header h2 {
        color: #222222 !important;
        font-size: 0.98rem !important;
        font-weight: 700 !important;
      }

      .owner-page .table-wrap,
      .manager-page .table-wrap {
        max-height: 560px !important;
        padding-bottom: 0 !important;
        scrollbar-width: auto !important;
      }

      .owner-page .adjust-table,
      .manager-page .adjust-table {
        min-width: 940px !important;
      }

      .owner-page .adjust-table th,
      .owner-page .adjust-table td,
      .manager-page .adjust-table th,
      .manager-page .adjust-table td {
        padding: 10px 12px !important;
        border-bottom: 1px solid #dddddd !important;
        font-size: 0.86rem !important;
        font-weight: 400 !important;
        color: #222222 !important;
      }

      .owner-page .adjust-table th,
      .manager-page .adjust-table th {
        padding: 14px 18px !important;
        background: #FFF1F3 !important;
        color: #4b5563 !important;
        font-size: 0.8rem !important;
        font-weight: 800 !important;
        text-align: left !important;
      }
      .owner-page .adjust-table td:nth-child(n+2),
      .manager-page .adjust-table td:nth-child(n+2) {
        text-align: center !important;
      }

      .owner-page.owner-page.owner-page.owner-page .adjust-page table.adjust-table thead th,
      .manager-page.manager-page.manager-page.manager-page .adjust-page table.adjust-table thead th {
        padding: 13px 18px !important;
        background-color: #fff1f2 !important;
        color: #be123c !important;
        font-size: 0.86rem !important;
        font-weight: 700 !important;
        text-align: left !important;
      }

      .owner-page.owner-page.owner-page.owner-page .adjust-page table.adjust-table thead th:nth-child(n+2),
      .manager-page.manager-page.manager-page.manager-page .adjust-page table.adjust-table thead th:nth-child(n+2) {
        text-align: center !important;
      }

      .owner-page .clickable-adjustment-row:hover td,
      .owner-page .clickable-adjustment-row:focus td,
      .manager-page .clickable-adjustment-row:hover td,
      .manager-page .clickable-adjustment-row:focus td {
        background: #f3f3f3 !important;
      }

      .owner-page .reason-pill,
      .manager-page .reason-pill {
        min-height: 22px !important;
        border-radius: 2px !important;
        padding: 0 7px !important;
        font-size: 0.76rem !important;
        font-weight: 600 !important;
      }

      .owner-page .table-footer,
      .manager-page .table-footer {
        min-height: 0 !important;
        padding: 10px 12px !important;
        font-size: 0.84rem !important;
        font-weight: 400 !important;
        border-top: 0 !important;
      }

      .owner-page .pager,
      .owner-page .rows-control,
      .manager-page .pager,
      .manager-page .rows-control {
        font-weight: 400 !important;
      }

      .owner-page .pager button,
      .manager-page .pager button,
      .owner-page .rows-select,
      .manager-page .rows-select,
      .owner-page .small-input,
      .manager-page .small-input {
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        box-shadow: none !important;
      }

      .owner-page .adjust-page .rows-select,
      .manager-page .adjust-page .rows-select {
        min-height: 38px !important;
        height: 38px !important;
        background: #ffffff !important;
        color: #20242a !important;
        font: inherit !important;
        font-size: 0.88rem !important;
        font-weight: 700 !important;
        padding: 0 12px !important;
        cursor: pointer !important;
      }

      .owner-page .adjust-page .add-adjust-button,
      .manager-page .adjust-page .add-adjust-button {
        min-height: 32px !important;
        height: 32px !important;
        padding: 0 10px !important;
        border-radius: 6px !important;
        font: inherit !important;
        font-size: 0.78rem !important;
        font-weight: 400 !important;
        line-height: 1 !important;
        letter-spacing: 0 !important;
        white-space: nowrap !important;
      }

      .owner-page .panel-header .filter-row,
      .manager-page .panel-header .filter-row {
        gap: 10px !important;
      }

      @media (max-width: 1180px) {
        .owner-page .adjust-table,
        .manager-page .adjust-table {
          min-width: 940px !important;
        }
      }

      @media (max-width: 900px) {
        .owner-page .history-filters,
        .manager-page .history-filters {
          align-items: flex-start !important;
          flex-direction: column !important;
        }

        .owner-page .adjust-page .filter-group,
        .manager-page .adjust-page .filter-group {
          width: 100% !important;
        }

        .owner-page .adjust-page .page-toolbar,
        .manager-page .adjust-page .page-toolbar {
          align-items: stretch !important;
          flex-direction: row !important;
        }

        .owner-page .adjust-header-filters,
        .manager-page .adjust-header-filters {
          flex: 0 0 auto !important;
          margin-left: 0 !important;
          margin-right: auto !important;
          justify-content: flex-start !important;
        }

        .owner-page .panel-header,
        .manager-page .panel-header {
          align-items: center !important;
          flex-direction: row !important;
        }

        .owner-page .filter-row,
        .manager-page .filter-row {
          justify-content: flex-start !important;
        }

        .owner-page .search-field,
        .manager-page .search-field {
          width: auto !important;
          margin-left: 0 !important;
        }

        .owner-page .filter-control,
        .manager-page .filter-control {
          flex: 1 1 220px !important;
        }
      }

      @media (max-width: 640px) {
        .owner-page,
        .manager-page {
          padding-left: 10px !important;
          padding-right: 10px !important;
        }

        .owner-page .filter-row,
        .manager-page .filter-row,
        .owner-page .history-filters,
        .manager-page .history-filters,
        .owner-page .adjust-header-filters,
        .manager-page .adjust-header-filters,
        .owner-page .table-footer,
        .manager-page .table-footer {
          align-items: stretch !important;
          flex-direction: column !important;
        }

        .owner-page .adjust-page .page-toolbar,
        .manager-page .adjust-page .page-toolbar {
          flex-direction: column !important;
        }

        .owner-page .adjust-header-filters,
        .manager-page .adjust-header-filters {
          width: 100% !important;
          margin-left: 0 !important;
          margin-right: 0 !important;
          justify-content: stretch !important;
          flex-wrap: wrap !important;
        }

        .owner-page .adjust-page .filter-group,
        .manager-page .adjust-page .filter-group {
          flex-wrap: wrap !important;
          flex: 0 0 auto !important;
          flex-basis: auto !important;
          min-height: 0 !important;
        }

        .owner-page .adjust-header-filters,
        .owner-page .adjust-page .po-filters,
        .manager-page .adjust-header-filters,
        .manager-page .adjust-page .po-filters {
          flex: 0 0 auto !important;
          flex-basis: auto !important;
          min-height: 0 !important;
        }

        .owner-page .adjust-page .add-adjust-button,
        .manager-page .adjust-page .add-adjust-button {
          margin-left: 0 !important;
        }

        .owner-page .adjust-header-filters .filter-control,
        .manager-page .adjust-header-filters .filter-control {
          flex: 1 1 100% !important;
          width: 100% !important;
          min-width: 0 !important;
        }

        .owner-page .panel-header,
        .manager-page .panel-header {
          align-items: stretch !important;
          flex-direction: column !important;
          gap: 12px !important;
          padding-bottom: 12px !important;
        }

        .owner-page .adjust-page .search-field,
        .manager-page .adjust-page .search-field {
          height: 38px !important;
          min-height: 38px !important;
          flex: 0 0 auto !important;
        }

        .owner-page .adjust-page .search-field input,
        .manager-page .adjust-page .search-field input {
          height: 36px !important;
          min-height: 0 !important;
          flex: 1 1 auto !important;
        }

        .owner-page .primary-button,
        .manager-page .primary-button,
        .owner-page .secondary-button,
        .manager-page .secondary-button,
        .owner-page .filter-control,
        .manager-page .filter-control,
        .owner-page .filter-control select,
        .manager-page .filter-control select,
        .owner-page .filter-control input,
        .manager-page .filter-control input,
        .owner-page .date-range,
        .manager-page .date-range,
        .owner-page .date-picker,
        .manager-page .date-picker,
        .owner-page .date-range-button,
        .manager-page .date-range-button,
        .owner-page .search-field,
        .manager-page .search-field,
        .owner-page .search-field input,
        .manager-page .search-field input {
          width: 100% !important;
        }

        .owner-page .adjust-page .date-grid,
        .manager-page .adjust-page .date-grid {
          display: grid !important;
          grid-template-columns: 1fr !important;
        }

        .owner-page .table-wrap,
        .manager-page .table-wrap {
          overflow: visible !important;
          max-height: none !important;
        }

        .owner-page .keep-table-wrap,
        .manager-page .keep-table-wrap {
          overflow-x: auto !important;
          overflow-y: visible !important;
          max-height: 560px !important;
          -webkit-overflow-scrolling: touch !important;
        }

        .owner-page .adjust-table,
        .owner-page .adjust-table thead,
        .owner-page .adjust-table tbody,
        .owner-page .adjust-table tr,
        .owner-page .adjust-table td,
        .manager-page .adjust-table,
        .manager-page .adjust-table thead,
        .manager-page .adjust-table tbody,
        .manager-page .adjust-table tr,
        .manager-page .adjust-table td {
          display: block !important;
          width: 100% !important;
          min-width: 0 !important;
        }

        .owner-page .adjust-table thead,
        .manager-page .adjust-table thead {
          display: none !important;
        }

        .owner-page .adjust-table tr,
        .manager-page .adjust-table tr {
          border-bottom: 1px solid #cccccc !important;
          padding: 8px 0 !important;
        }

        .owner-page .adjust-table td,
        .manager-page .adjust-table td {
          display: flex !important;
          align-items: flex-start !important;
          justify-content: space-between !important;
          gap: 12px !important;
          padding: 7px 10px !important;
          white-space: normal !important;
          text-align: right !important;
        }

        .owner-page .adjust-table td::before,
        .manager-page .adjust-table td::before {
          content: attr(data-label);
          flex: 0 0 42%;
          color: #555555;
          font-weight: 600;
          text-align: left;
        }

        .owner-page .adjust-table .empty-row td,
        .manager-page .adjust-table .empty-row td {
          display: block !important;
          text-align: center !important;
        }

        .owner-page .adjust-table .empty-row td::before,
        .manager-page .adjust-table .empty-row td::before {
          content: "" !important;
          display: none !important;
        }

        .owner-page .adjust-table.keep-table,
        .owner-page .adjust-table.keep-table thead,
        .owner-page .adjust-table.keep-table tbody,
        .owner-page .adjust-table.keep-table tr,
        .owner-page .adjust-table.keep-table td,
        .manager-page .adjust-table.keep-table,
        .manager-page .adjust-table.keep-table thead,
        .manager-page .adjust-table.keep-table tbody,
        .manager-page .adjust-table.keep-table tr,
        .manager-page .adjust-table.keep-table td {
          width: auto !important;
          min-width: 0 !important;
        }

        .owner-page .adjust-table.keep-table,
        .manager-page .adjust-table.keep-table {
          display: table !important;
          min-width: 940px !important;
        }

        .owner-page .adjust-table.keep-table thead,
        .manager-page .adjust-table.keep-table thead {
          display: table-header-group !important;
        }

        .owner-page .adjust-table.keep-table tbody,
        .manager-page .adjust-table.keep-table tbody {
          display: table-row-group !important;
        }

        .owner-page .adjust-table.keep-table tr,
        .manager-page .adjust-table.keep-table tr {
          display: table-row !important;
          padding: 0 !important;
          border-bottom: 0 !important;
        }

        .owner-page .adjust-table.keep-table td,
        .manager-page .adjust-table.keep-table td {
          display: table-cell !important;
          white-space: nowrap !important;
          text-align: left !important;
          border-bottom: 1px solid #dddddd !important;
        }

        .owner-page .adjust-table.keep-table td::before,
        .manager-page .adjust-table.keep-table td::before {
          content: none !important;
          display: none !important;
        }
      }

      /* Responsive pass shared by owner and manager stock adjustments. */
      .owner-page .adjust-page,
      .manager-page .adjust-page,
      .owner-page .adjust-page *,
      .manager-page .adjust-page * {
        box-sizing: border-box !important;
      }

      .owner-page .adjust-page,
      .manager-page .adjust-page {
        overflow: visible !important;
      }

      .owner-page .adjust-page .history-filters,
      .manager-page .adjust-page .history-filters,
      .owner-page .adjust-page .panel,
      .manager-page .adjust-page .panel {
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
      }

      .owner-page .adjust-page .filter-group,
      .manager-page .adjust-page .filter-group,
      .owner-page .adjust-page .adjust-header-filters,
      .manager-page .adjust-page .adjust-header-filters,
      .owner-page .adjust-page .filter-row,
      .manager-page .adjust-page .filter-row,
      .owner-page .adjust-page .panel-header,
      .manager-page .adjust-page .panel-header,
      .owner-page .adjust-page .table-footer,
      .manager-page .adjust-page .table-footer {
        min-width: 0 !important;
        max-width: 100% !important;
      }

      .owner-page .adjust-page .table-wrap,
      .manager-page .adjust-page .table-wrap {
        width: 100% !important;
        max-width: 100% !important;
        overflow-x: auto !important;
        overflow-y: auto !important;
      }

      @media (max-width: 1100px) {
        .owner-page .adjust-page .filter-group,
        .manager-page .adjust-page .filter-group,
        .owner-page .adjust-page .adjust-header-filters,
        .manager-page .adjust-page .adjust-header-filters {
          flex-wrap: wrap !important;
        }

        .owner-page .adjust-page .filter-control,
        .manager-page .adjust-page .filter-control {
          flex: 1 1 180px !important;
          min-width: 170px !important;
          max-width: 100% !important;
        }
      }

      @media (max-width: 900px) {
        .owner-page .adjust-page .filter-group,
        .manager-page .adjust-page .filter-group,
        .owner-page .adjust-page .adjust-header-filters {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          width: 100% !important;
        }

        .manager-page .adjust-page .adjust-header-filters {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .date-range,
        .manager-page .adjust-page .date-range,
        .owner-page .adjust-page .date-picker,
        .manager-page .adjust-page .date-picker,
        .owner-page .adjust-page .filter-control,
        .manager-page .adjust-page .filter-control {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }

        .owner-page .adjust-page .date-range-button,
        .manager-page .adjust-page .date-range-button,
        .owner-page .adjust-page .filter-control select,
        .manager-page .adjust-page .filter-control select {
          width: 100% !important;
        }
      }

      @media (max-width: 760px) {
        .owner-page .adjust-page,
        .manager-page .adjust-page {
          gap: 10px !important;
        }

        .owner-page .adjust-page .history-filters,
        .manager-page .adjust-page .history-filters,
        .owner-page .adjust-page .filter-group,
        .manager-page .adjust-page .filter-group,
        .owner-page .adjust-page .adjust-header-filters,
        .manager-page .adjust-page .adjust-header-filters,
        .owner-page .adjust-page .panel-header,
        .manager-page .adjust-page .panel-header,
        .owner-page .adjust-page .filter-row,
        .manager-page .adjust-page .filter-row,
        .owner-page .adjust-page .table-footer,
        .manager-page .adjust-page .table-footer,
        .owner-page .adjust-page .pager,
        .manager-page .adjust-page .pager,
        .owner-page .adjust-page .rows-control,
        .manager-page .adjust-page .rows-control {
          align-items: stretch !important;
          flex-direction: column !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .filter-control,
        .manager-page .adjust-page .filter-control,
        .owner-page .adjust-page .filter-control select,
        .manager-page .adjust-page .filter-control select,
        .owner-page .adjust-page .date-range,
        .manager-page .adjust-page .date-range,
        .owner-page .adjust-page .date-picker,
        .manager-page .adjust-page .date-picker,
        .owner-page .adjust-page .date-range-button,
        .manager-page .adjust-page .date-range-button,
        .owner-page .adjust-page .primary-button,
        .manager-page .adjust-page .primary-button,
        .owner-page .adjust-page .secondary-button,
        .manager-page .adjust-page .secondary-button,
        .owner-page .adjust-page .search-field,
        .manager-page .adjust-page .search-field,
        .owner-page .adjust-page .search-field input,
        .manager-page .adjust-page .search-field input {
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
        }

        .owner-page .adjust-page .date-popover,
        .manager-page .adjust-page .date-popover {
          left: 0 !important;
          right: 0 !important;
          width: min(100%, calc(100vw - 32px)) !important;
        }

        .owner-page .adjust-page .table-wrap,
        .manager-page .adjust-page .table-wrap {
          overflow-x: auto !important;
          overflow-y: visible !important;
          max-height: none !important;
          padding-bottom: 4px !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table,
        .manager-page .adjust-page .adjust-table.keep-table {
          min-width: 900px !important;
        }
      }

      @media (max-width: 640px) {
        .owner-page .adjust-page .filter-group,
        .manager-page .adjust-page .filter-group,
        .owner-page .adjust-page .adjust-header-filters,
        .manager-page .adjust-page .adjust-header-filters {
          display: flex !important;
          flex-direction: column !important;
        }

        .owner-page .adjust-page .panel,
        .manager-page .adjust-page .panel {
          border-left: 1px solid #cccccc !important;
          border-right: 1px solid #cccccc !important;
        }

        .owner-page .adjust-page .table-wrap,
        .manager-page .adjust-page .table-wrap {
          border-top: 0 !important;
          -webkit-overflow-scrolling: touch !important;
        }

        .owner-page .adjust-page .date-popover,
        .manager-page .adjust-page .date-popover {
          position: absolute !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }
      }

      @media (max-width: 480px) {
        .owner-page .adjust-page .panel-header,
        .manager-page .adjust-page .panel-header,
        .owner-page .adjust-page .table-footer {
          padding: 10px !important;
        }

        .manager-page .adjust-page .table-footer {
          padding: 10px !important;
        }

        .owner-page .adjust-page .pager,
        .manager-page .adjust-page .pager {
          gap: 6px !important;
        }

        .owner-page .adjust-page .small-input,
        .manager-page .adjust-page .small-input {
          width: 100% !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table,
        .manager-page .adjust-page .adjust-table.keep-table {
          min-width: 840px !important;
        }
      }

      @media (max-width: 360px) {
        .owner-page .adjust-page,
        .manager-page .adjust-page {
          gap: 8px !important;
        }

        .owner-page .adjust-page .panel-header,
        .manager-page .adjust-page .panel-header,
        .owner-page .adjust-page .table-footer,
        .manager-page .adjust-page .table-footer {
          padding: 8px !important;
        }

        .owner-page .adjust-page .filter-control,
        .manager-page .adjust-page .filter-control,
        .owner-page .adjust-page .date-range-button,
        .manager-page .adjust-page .date-range-button,
        .owner-page .adjust-page .primary-button,
        .manager-page .adjust-page .primary-button,
        .owner-page .adjust-page .secondary-button,
        .manager-page .adjust-page .secondary-button,
        .owner-page .adjust-page .search-field,
        .manager-page .adjust-page .search-field {
          min-height: 36px !important;
          font-size: 0.82rem !important;
          padding-left: 10px !important;
          padding-right: 10px !important;
        }
      }

      @media (max-width: 760px) {
        .owner-page .adjust-page .history-filters,
        .manager-page .adjust-page .history-filters,
        .owner-page .adjust-page .filter-group,
        .manager-page .adjust-page .filter-group,
        .owner-page .adjust-page .adjust-header-filters,
        .manager-page .adjust-page .adjust-header-filters,
        .owner-page .adjust-page .po-filters,
        .manager-page .adjust-page .po-filters {
          display: flex !important;
          flex-direction: column !important;
          align-items: stretch !important;
          flex: 0 0 auto !important;
          flex-basis: auto !important;
          min-height: 0 !important;
          gap: 10px !important;
        }

        .owner-page .adjust-page .filter-control,
        .manager-page .adjust-page .filter-control,
        .owner-page .adjust-page .date-range,
        .manager-page .adjust-page .date-range,
        .owner-page .adjust-page .date-picker,
        .manager-page .adjust-page .date-picker,
        .owner-page .adjust-page .date-range-button,
        .manager-page .adjust-page .date-range-button {
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          height: 38px !important;
          min-height: 38px !important;
          flex: 0 0 auto !important;
          flex-basis: auto !important;
        }

        .owner-page .adjust-page .filter-control select,
        .manager-page .adjust-page .filter-control select,
        .owner-page .adjust-page .filter-control input,
        .manager-page .adjust-page .filter-control input {
          height: 36px !important;
          min-height: 0 !important;
        }
      }

      .owner-page .adjust-page .table-footer,
      .manager-page .adjust-page .table-footer {
        min-height: 48px !important;
        padding: 8px 16px !important;
        gap: 10px 14px !important;
        font-size: 0.82rem !important;
      }

      .owner-page .adjust-page .pager,
      .manager-page .adjust-page .pager,
      .owner-page .adjust-page .rows-control,
      .manager-page .adjust-page .rows-control {
        min-height: 32px !important;
        gap: 8px !important;
      }

      .owner-page .adjust-page .pager button,
      .manager-page .adjust-page .pager button {
        min-width: 60px !important;
        height: 28px !important;
        min-height: 28px !important;
        padding: 0 8px !important;
        font-size: 0.76rem !important;
      }

      .owner-page .adjust-page .small-input,
      .manager-page .adjust-page .small-input {
        width: 50px !important;
        min-width: 50px !important;
        height: 32px !important;
        min-height: 32px !important;
        flex-basis: 50px !important;
        padding: 0 8px !important;
        text-align: center !important;
      }

      .owner-page .adjust-page .rows-select,
      .manager-page .adjust-page .rows-select {
        width: 56px !important;
        min-width: 56px !important;
        max-width: 56px !important;
        height: 32px !important;
        min-height: 32px !important;
        flex-basis: 56px !important;
        padding: 0 18px 0 8px !important;
        appearance: none !important;
        background-image: linear-gradient(45deg, transparent 50%, #1f2933 50%), linear-gradient(135deg, #1f2933 50%, transparent 50%) !important;
        background-position: calc(100% - 13px) 13px, calc(100% - 8px) 13px !important;
        background-size: 5px 5px, 5px 5px !important;
        background-repeat: no-repeat !important;
      }

      .owner-page .adjust-page,
      .manager-page .adjust-page {
        gap: 18px !important;
      }

      .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host,
      .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host {
        display: flex !important;
        flex-direction: row !important;
        align-items: center !important;
        justify-content: flex-start !important;
        flex-wrap: nowrap !important;
        gap: 12px !important;
        width: 100% !important;
        padding-top: 8px !important;
        overflow: visible !important;
      }

      .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host > .filter-group,
      .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host > .filter-group {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        flex-wrap: wrap !important;
        flex: 1 1 auto !important;
        min-width: 0 !important;
        width: auto !important;
        order: 1 !important;
        margin-left: 0 !important;
        margin-right: 0 !important;
      }

      .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host .date-range,
      .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host .date-picker,
      .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host .filter-control,
      .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host .date-range,
      .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host .date-picker,
      .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host .filter-control {
        flex: 0 0 auto !important;
      }

      .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host > .owner-user-card,
      .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host > .manager-user-card {
        flex: 0 0 auto !important;
        order: 2 !important;
        margin-left: 0 !important;
        margin-right: 0 !important;
        margin-bottom: 0 !important;
        align-self: center !important;
      }

      .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host > .owner-notification-shell,
      .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host > .manager-notification-shell {
        flex: 0 0 auto !important;
        order: 2 !important;
        margin-left: auto !important;
        margin-right: 0 !important;
        margin-bottom: 0 !important;
        align-self: center !important;
      }

      .owner-page .adjust-page .panel-header,
      .manager-page .adjust-page .panel-header {
        display: flex !important;
        flex-direction: row !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 12px !important;
        min-height: 60px !important;
        padding: 0 18px !important;
      }

      .owner-page .adjust-page .panel-header .filter-row,
      .manager-page .adjust-page .panel-header .filter-row {
        display: flex !important;
        flex-direction: row !important;
        align-items: center !important;
        justify-content: flex-end !important;
        flex-wrap: nowrap !important;
        gap: 10px !important;
        margin-left: auto !important;
      }

      @media (max-width: 760px) {
        .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host,
        .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host,
        .owner-page .adjust-page .panel-header,
        .manager-page .adjust-page .panel-header,
        .owner-page .adjust-page .panel-header .filter-row,
        .manager-page .adjust-page .panel-header .filter-row {
          align-items: stretch !important;
          flex-direction: column !important;
          flex-wrap: nowrap !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host > .owner-user-card,
        .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host > .manager-user-card {
          align-self: flex-end !important;
          margin-left: 0 !important;
        }

        .owner-page .adjust-page .po-filters-bar.owner-profile-toolbar-host > .owner-notification-shell,
        .manager-page .adjust-page .po-filters-bar.manager-profile-toolbar-host > .manager-notification-shell {
          align-self: flex-end !important;
          margin-left: 0 !important;
        }
      }

      /* Mobile stock adjustment list should match the compact purchase-order table layout. */
      @media (max-width: 760px) {
        .owner-page .adjust-page .panel-header,
        .manager-page .adjust-page .panel-header {
          align-items: flex-start !important;
          flex-direction: column !important;
          gap: 12px !important;
          min-height: 0 !important;
          padding: 10px 12px 12px !important;
          text-align: left !important;
        }

        .owner-page .adjust-page .panel-header h2,
        .manager-page .adjust-page .panel-header h2 {
          align-self: flex-start !important;
          justify-self: start !important;
          text-align: left !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .panel-header .filter-row,
        .manager-page .adjust-page .panel-header .filter-row {
          align-items: stretch !important;
          flex: 0 0 auto !important;
          flex-basis: auto !important;
          flex-direction: column !important;
          justify-content: flex-start !important;
          margin-left: 0 !important;
          min-height: 0 !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .add-adjust-button,
        .owner-page .adjust-page .search-field,
        .owner-page .adjust-page .search-field input,
        .manager-page .adjust-page .add-adjust-button,
        .manager-page .adjust-page .search-field,
        .manager-page .adjust-page .search-field input {
          max-width: none !important;
          min-width: 0 !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .panel-header .search-field,
        .manager-page .adjust-page .panel-header .search-field {
          order: 1 !important;
        }

        .owner-page .adjust-page .panel-header .add-adjust-button,
        .manager-page .adjust-page .panel-header .add-adjust-button {
          order: 2 !important;
        }

        .owner-page .adjust-page .table-footer,
        .manager-page .adjust-page .table-footer {
          align-items: stretch !important;
          display: grid !important;
          gap: 10px !important;
          grid-template-columns: minmax(0, 1fr) !important;
          padding: 10px 12px !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .pager,
        .manager-page .adjust-page .pager,
        .owner-page .adjust-page .rows-control,
        .manager-page .adjust-page .rows-control {
          align-items: center !important;
          display: flex !important;
          flex-direction: row !important;
          flex-wrap: wrap !important;
          gap: 8px 10px !important;
          justify-content: flex-start !important;
          min-height: 0 !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .pager button,
        .manager-page .adjust-page .pager button {
          flex: 1 1 calc(50% - 6px) !important;
          max-width: none !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .adjust-page .pager span,
        .manager-page .adjust-page .pager span {
          flex: 0 0 auto !important;
          width: auto !important;
        }

        .owner-page .adjust-page .small-input,
        .manager-page .adjust-page .small-input {
          flex: 0 0 50px !important;
          max-width: 50px !important;
          min-width: 50px !important;
          width: 50px !important;
        }

        .owner-page .adjust-page .rows-select,
        .manager-page .adjust-page .rows-select {
          flex: 0 0 56px !important;
          max-width: 56px !important;
          min-width: 56px !important;
          width: 56px !important;
        }

        .owner-page .adjust-page .table-wrap,
        .manager-page .adjust-page .table-wrap,
        .owner-page .adjust-page .keep-table-wrap,
        .manager-page .adjust-page .keep-table-wrap {
          max-height: none !important;
          overflow-x: auto !important;
          overflow-y: visible !important;
          -webkit-overflow-scrolling: touch !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table,
        .manager-page .adjust-page .adjust-table.keep-table {
          display: table !important;
          min-width: 920px !important;
          width: 100% !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table thead,
        .manager-page .adjust-page .adjust-table.keep-table thead {
          display: table-header-group !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table tbody,
        .manager-page .adjust-page .adjust-table.keep-table tbody {
          display: table-row-group !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table tr,
        .manager-page .adjust-page .adjust-table.keep-table tr {
          display: table-row !important;
          padding: 0 !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table th,
        .owner-page .adjust-page .adjust-table.keep-table td,
        .manager-page .adjust-page .adjust-table.keep-table th,
        .manager-page .adjust-page .adjust-table.keep-table td {
          display: table-cell !important;
          text-align: left !important;
          vertical-align: middle !important;
          white-space: nowrap !important;
          width: auto !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table td:nth-child(n+2),
        .manager-page .adjust-page .adjust-table.keep-table td:nth-child(n+2) {
          text-align: center !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table th:nth-child(n+2),
        .manager-page .adjust-page .adjust-table.keep-table th:nth-child(n+2) {
          text-align: center !important;
        }

        .owner-page .adjust-page .adjust-table.keep-table td::before,
        .manager-page .adjust-page .adjust-table.keep-table td::before {
          content: none !important;
          display: none !important;
        }
      }

      .owner-page .adjust-page .adjust-title-group,
      .manager-page .adjust-page .adjust-title-group {
        flex: 0 0 auto !important;
        min-width: max-content !important;
      }

      .owner-page .adjust-page .adjust-title-group h2,
      .manager-page .adjust-page .adjust-title-group h2 {
        margin: 0 !important;
        font-family: Inter, "Segoe UI", Roboto, -apple-system, BlinkMacSystemFont, Arial, Helvetica, sans-serif !important;
        font-size: 0.95rem !important;
        font-weight: 700 !important;
        letter-spacing: 0 !important;
        line-height: 1.2 !important;
        white-space: nowrap !important;
      }

      .owner-page .adjust-page .adjust-title-group .table-count,
      .manager-page .adjust-page .adjust-title-group .table-count {
        margin-top: 2px !important;
        font-size: 0.75rem !important;
        line-height: 1.2 !important;
      }

      @media (min-width: 761px) and (max-width: 960px) {
        .owner-page .adjust-page,
        .manager-page .adjust-page {
          display: flex !important;
          flex-direction: column !important;
          align-items: stretch !important;
          align-content: flex-start !important;
          justify-content: flex-start !important;
          align-self: flex-start !important;
          min-height: 0 !important;
          max-height: none !important;
          height: auto !important;
          width: 100% !important;
          margin: 0 !important;
          gap: 14px !important;
        }

        .owner-page .adjust-page > :where(.history-filters, .adjust-analytics, .panel),
        .manager-page .adjust-page > :where(.history-filters, .adjust-analytics, .panel) {
          align-self: stretch !important;
          flex: 0 0 auto !important;
          flex-basis: auto !important;
          min-height: 0 !important;
          max-height: none !important;
          height: auto !important;
          width: 100% !important;
          margin-top: 0 !important;
          margin-bottom: 0 !important;
        }

        .owner-page .adjust-page .adjust-header-filters,
        .manager-page .adjust-page .adjust-header-filters {
          display: flex !important;
          flex-flow: row nowrap !important;
          align-items: center !important;
          justify-content: flex-start !important;
          flex: 0 0 auto !important;
          flex-basis: auto !important;
          min-height: 0 !important;
          height: auto !important;
          width: 100% !important;
          gap: 8px !important;
          margin: 0 !important;
        }

        .owner-page .adjust-page > .panel > .panel-header,
        .manager-page .adjust-page > .panel > .panel-header {
          display: flex !important;
          flex-flow: row nowrap !important;
          align-items: center !important;
          justify-content: flex-start !important;
          gap: 10px !important;
          min-height: 58px !important;
          padding: 10px 12px !important;
        }

        .owner-page .adjust-page .panel-header .filter-row,
        .manager-page .adjust-page .panel-header .filter-row {
          display: flex !important;
          flex-flow: row nowrap !important;
          align-items: center !important;
          justify-content: flex-end !important;
          flex: 1 1 auto !important;
          min-width: 0 !important;
          width: auto !important;
          gap: 8px !important;
          margin-left: auto !important;
        }

        .owner-page .adjust-page .add-adjust-button,
        .manager-page .adjust-page .add-adjust-button {
          flex: 0 0 auto !important;
          width: auto !important;
          min-width: max-content !important;
          height: 34px !important;
          min-height: 34px !important;
          margin: 0 !important;
          padding: 0 12px !important;
          font-size: 0.8125rem !important;
        }

        .owner-page .adjust-page .search-field,
        .manager-page .adjust-page .search-field {
          flex: 0 0 320px !important;
          width: 320px !important;
          min-width: 320px !important;
          max-width: 320px !important;
          height: 38px !important;
          margin: 0 !important;
        }

        .manager-page .adjust-page .adjust-header-filters {
          flex-flow: row wrap !important;
        }

        .manager-page .adjust-page > .panel > .panel-header,
        .manager-page .adjust-page .panel-header .filter-row {
          flex-flow: row wrap !important;
        }

      }

      @media (max-width: 760px) {
        .owner-page .adjust-page .adjust-header-filters .date-range,
        .owner-page .adjust-page .adjust-header-filters .date-picker,
        .owner-page .adjust-page .adjust-header-filters .date-range-button,
        .owner-page .adjust-page .adjust-header-filters .filter-control,
        .owner-page .adjust-page .adjust-header-filters .filter-control.system-select-control,
        .manager-page .adjust-page .adjust-header-filters .date-range,
        .manager-page .adjust-page .adjust-header-filters .date-picker,
        .manager-page .adjust-page .adjust-header-filters .date-range-button,
        .manager-page .adjust-page .adjust-header-filters .filter-control,
        .manager-page .adjust-page .adjust-header-filters .filter-control.system-select-control {
          box-sizing: border-box !important;
          flex: 0 0 auto !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }

        .owner-page .adjust-page .adjust-header-filters .filter-control.system-select-control > .system-select-button,
        .manager-page .adjust-page .adjust-header-filters .filter-control.system-select-control > .system-select-button {
          box-sizing: border-box !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }
      }

      @media (max-width: 760px) {
        .owner-page .adjust-page .adjust-header-filters .date-range:has(.date-picker.open),
        .manager-page .adjust-page .adjust-header-filters .date-range:has(.date-picker.open) {
          position: relative !important;
          z-index: 16000 !important;
        }

        .owner-page .adjust-page .adjust-header-filters .date-picker.open,
        .manager-page .adjust-page .adjust-header-filters .date-picker.open {
          z-index: 16000 !important;
        }

        .owner-page .adjust-page .adjust-header-filters .report-date-range-picker .date-popover,
        .manager-page .adjust-page .adjust-header-filters .report-date-range-picker .date-popover {
          box-sizing: border-box !important;
          display: none !important;
          left: 0 !important;
          width: min(460px, calc(100vw - 24px)) !important;
          min-width: 0 !important;
          max-width: none !important;
          grid-template-columns: 1fr !important;
          border: 1px solid #dde1e6 !important;
          border-radius: 10px !important;
          box-shadow: 0 18px 42px rgba(17, 24, 39, 0.16) !important;
          padding: 0 !important;
          z-index: 16001 !important;
        }

        .owner-page .adjust-page .adjust-header-filters .report-date-range-picker.open .date-popover,
        .manager-page .adjust-page .adjust-header-filters .report-date-range-picker.open .date-popover {
          display: grid !important;
        }

        .owner-page .adjust-page .adjust-header-filters .report-date-range-picker .quick-ranges,
        .manager-page .adjust-page .adjust-header-filters .report-date-range-picker .quick-ranges {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          border-right: 0 !important;
          border-bottom: 1px solid #edf0f3 !important;
        }
      }

      @media (max-width: 440px) {
        .owner-page .adjust-page .adjust-header-filters .report-date-range-picker .date-popover,
        .manager-page .adjust-page .adjust-header-filters .report-date-range-picker .date-popover {
          left: 50% !important;
          transform: translateX(-50%) !important;
          width: calc(100vw - 20px) !important;
        }
      }

    `;
    document.head.appendChild(style);
  }
})();
