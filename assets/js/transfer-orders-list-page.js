(function () {
  const STATUS_OPTIONS = [
    { value: "draft", label: "Draft", aliases: ["draft"] },
    { value: "pending_approval", label: "Pending", aliases: ["pending_approval", "pending approval", "pending"] },
    { value: "approved", label: "In Transit", aliases: ["approved", "in_transit", "in transit"] },
    { value: "partially_received", label: "Partially Received", aliases: ["partially_received", "partially received", "partial_received", "partial received", "partially_recieved", "partially recieved", "partial"] },
    { value: "completed", label: "Completed", aliases: ["completed", "created"] },
    { value: "completed_with_issues", label: "Completed with Issues", aliases: ["completed_with_issues", "completed with issues"] },
    { value: "resolved", label: "Issues Resolved", aliases: ["resolved", "issues resolved"] },
    { value: "rejected", label: "Rejected", aliases: ["rejected"] },
    { value: "cancelled", label: "Cancelled", aliases: ["cancelled", "canceled"] }
  ];

  function waitForTransferPage(callback) {
    if (document.querySelector(".owner-page, .manager-page")) {
      callback();
      return;
    }
    const layout = document.querySelector("[data-manager-layout], [data-owner-layout]");
    if (layout && !layout.querySelector(".owner-page, .manager-page")) {
      const isManager = Boolean(document.querySelector("[data-manager-layout]"));
      layout.innerHTML = '<main class="' + (isManager ? "manager" : "owner") + '-main"><section class="' + (isManager ? "manager-page owner-page" : "owner-page") + '" aria-label="Page content"></section></main>';
      callback();
      return;
    }
    const observer = new MutationObserver(function () {
      if (!document.querySelector(".owner-page, .manager-page")) return;
      observer.disconnect();
      callback();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.setTimeout(function () {
      observer.disconnect();
      callback();
    }, 1200);
  }

  function initTransferOrdersPage() {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;
    if (page.dataset.transferOrdersReady === "true") return;
    page.dataset.transferOrdersReady = "true";
    page.dataset.transferPaginationVersion = "pagination-actions-6";
    page.dataset.databaseConnected = "true";

    let currentUser = readCurrentUser();
    let transferOrders = [];
    let stores = [];

    page.innerHTML = [
      '<section class="transfer-orders-page" aria-label="Transfer orders">',
        '<div class="page-toolbar"><div class="page-title"><h1>Transfer Items</h1></div></div>',
        '<div class="transfer-topbar history-filters po-filters-bar">',
          '<div class="transfer-filters filter-group po-filters" aria-label="Transfer order filters">',
            '<div class="date-range">',
              '<div class="date-picker">',
                '<button class="date-range-button" type="button" aria-label="Open date range filter" aria-expanded="false">',
                  '<svg viewBox="0 0 24 24"><path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M3 10h18"></path><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z"></path></svg>',
                  '<span data-date-label>All dates</span>',
                '</button>',
                '<div class="date-popover" aria-label="Select date range">',
                  '<div class="date-grid">',
                    '<div class="input-field">',
                      '<label for="transfer-start-date">Start date</label>',
                      '<input id="transfer-start-date" type="date" aria-label="Transfer order start date">',
                    '</div>',
                    '<div class="input-field">',
                      '<label for="transfer-end-date">End date</label>',
                      '<input id="transfer-end-date" type="date" aria-label="Transfer order end date">',
                    '</div>',
                  '</div>',
                  '<div class="date-actions">',
                    '<button class="cancel-date" type="button">Cancel</button>',
                    '<button class="apply-date" type="button">Apply</button>',
                  '</div>',
                '</div>',
              '</div>',
            '</div>',
            filterSelectMarkup("transfer-status-filter", "Filter transfer orders by status", '<path d="M4 7h16"></path><path d="M7 12h10"></path><path d="M10 17h4"></path>'),
            filterSelectMarkup("transfer-source-filter", "Filter transfer orders by source branch", '<path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path>'),
            filterSelectMarkup("transfer-destination-filter", "Filter transfer orders by destination branch", '<path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path>'),
            filterSelectMarkup("transfer-created-by-filter", "Filter transfer orders by creator", '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path>'),
          '</div>',
        '</div>',
        '<section class="panel" aria-label="Transfer orders table">',
          '<div class="panel-header">',
            '<div class="transfer-title-group">',
              '<h2>Transfer Orders</h2>',
              '<div class="table-count" data-transfer-count>0 transfer orders</div>',
            '</div>',
            '<div class="transfer-toolbar-actions" aria-label="Transfer order actions">',
              '<label class="search-field" for="transfer-search">',
                '<svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>',
                '<input id="transfer-search" type="search" placeholder="Search transfer orders">',
              '</label>',
            '</div>',
          '</div>',
          '<div class="table-wrap">',
            '<table class="transfer-table" data-dynamic-table>',
              '<thead><tr><th>Order No.</th><th>Date</th><th>Source Branch</th><th>Destination Branch</th><th>Total Qty</th><th>Status</th><th>Created By</th></tr></thead>',
              '<tbody data-transfer-orders><tr class="empty-row"><td colspan="7">Loading transfer orders...</td></tr></tbody>',
            '</table>',
          '</div>',
          '<div class="table-pagination" data-transfer-pagination></div>',
        '</section>',
        '<div class="transfer-details-backdrop" data-transfer-details-backdrop hidden aria-hidden="true">',
          '<section class="transfer-details-modal" data-transfer-details-modal role="dialog" aria-modal="true" aria-labelledby="transfer-details-title" tabindex="-1">',
            '<header class="transfer-details-header">',
              '<div>',
                '<span class="transfer-details-eyebrow">TRANSFER ITEM DETAILS</span>',
                '<h2 id="transfer-details-title">Transfer Order</h2>',
              '</div>',
              '<button class="transfer-details-close" type="button" aria-label="Close transfer order details">&times;</button>',
            '</header>',
            '<div class="transfer-details-body" data-transfer-details-body></div>',
          '</section>',
          '<div class="transfer-action-dialog" data-transfer-action-dialog hidden aria-hidden="true"></div>',
        '</div>',
      '</section>'
    ].join("");

    const tbody = page.querySelector("[data-transfer-orders]");
    const transferPage = page.querySelector(".transfer-orders-page");
    const transferTopbar = page.querySelector(".transfer-topbar");
    const transferFilters = page.querySelector(".transfer-filters");
    const transferPanel = page.querySelector(".transfer-orders-page > .panel");
    const transferCount = page.querySelector("[data-transfer-count]");
    const paginationHost = page.querySelector("[data-transfer-pagination]");
    const searchInput = page.querySelector("#transfer-search");
    const statusFilter = page.querySelector("#transfer-status-filter");
    const sourceBranchFilter = page.querySelector("#transfer-source-filter");
    const destinationBranchFilter = page.querySelector("#transfer-destination-filter");
    const createdByFilter = page.querySelector("#transfer-created-by-filter");
    const transferToolbarActions = page.querySelector(".transfer-toolbar-actions");
    const transferSearchField = transferToolbarActions.querySelector(".search-field");
    let addTransferButton = null;
    const datePicker = page.querySelector(".date-picker");
    const dateRangeButton = page.querySelector(".date-range-button");
    const dateLabel = page.querySelector("[data-date-label]");
    const startDateInput = page.querySelector("#transfer-start-date");
    const endDateInput = page.querySelector("#transfer-end-date");
    const defaultDateRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    startDateInput.value = defaultDateRange[0];
    endDateInput.value = defaultDateRange[1];
    updateDateLabel();
    const detailsBackdrop = page.querySelector("[data-transfer-details-backdrop]");
    const detailsModal = page.querySelector("[data-transfer-details-modal]");
    const detailsBody = page.querySelector("[data-transfer-details-body]");
    const detailsTitle = page.querySelector("#transfer-details-title");
    const detailsClose = page.querySelector(".transfer-details-close");
    const actionDialog = page.querySelector("[data-transfer-action-dialog]");
    let activeDetailsId = "";
    let activeDetailsOrder = null;
    let lastRowOpenKey = "";
    let lastRowOpenAt = 0;
    let transferPageRows = [];
    let transferPageSignature = "";
    let transferPageEmptyMessage = "No records found";
    let transferCurrentPage = 1;
    let transferRowsPerPage = 10;

    function applyOwnerTabletToolbarSizing() {
      const isTablet = window.matchMedia("(min-width: 761px) and (max-width: 960px)").matches;

      if (transferFilters) {
        if (!isTablet) {
          ["display", "flex", "flex-flow", "gap", "width", "min-width", "max-width", "order", "overflow", "align-items", "justify-content"].forEach(function (property) {
            transferFilters.style.removeProperty(property);
          });
        } else {
          transferFilters.style.setProperty("display", "flex", "important");
          transferFilters.style.setProperty("flex", "1 0 100%", "important");
          transferFilters.style.setProperty("flex-flow", "row wrap", "important");
          transferFilters.style.setProperty("gap", "10px", "important");
          transferFilters.style.setProperty("width", "100%", "important");
          transferFilters.style.setProperty("min-width", "0", "important");
          transferFilters.style.setProperty("max-width", "100%", "important");
          transferFilters.style.setProperty("order", "2", "important");
          transferFilters.style.setProperty("overflow", "visible", "important");
          transferFilters.style.setProperty("align-items", "center", "important");
          transferFilters.style.setProperty("justify-content", "flex-start", "important");
        }
      }

      [statusFilter, sourceBranchFilter, destinationBranchFilter, createdByFilter].forEach(function (select) {
        const control = select && select.closest(".filter-control");
        const button = control && control.querySelector(".system-select-button");
        if (control) {
          ["flex", "width", "min-width", "max-width"].forEach(function (property) {
            control.style.removeProperty(property);
          });
          if (isTablet) {
            control.style.setProperty("flex", "0 0 auto", "important");
            control.style.setProperty("width", "fit-content", "important");
            control.style.setProperty("min-width", "max-content", "important");
            control.style.setProperty("max-width", "100%", "important");
          }
        }
        if (button) {
          ["width", "min-width", "max-width", "padding-right", "font-size", "overflow", "text-overflow", "white-space"].forEach(function (property) {
            button.style.removeProperty(property);
          });
          if (isTablet) {
            button.style.setProperty("width", "max-content", "important");
            button.style.setProperty("min-width", "0", "important");
            button.style.setProperty("max-width", "100%", "important");
            button.style.setProperty("padding-right", "24px", "important");
            button.style.setProperty("font-size", "0.88rem", "important");
            button.style.setProperty("overflow", "visible", "important");
            button.style.setProperty("text-overflow", "clip", "important");
            button.style.setProperty("white-space", "nowrap", "important");
          }
        }
      });

      const search = page.querySelector(".transfer-toolbar-actions .search-field");
      if (search) {
        if (!isTablet) {
          ["flex", "width", "min-width", "max-width"].forEach(function (property) {
            search.style.removeProperty(property);
          });
        } else {
          search.style.setProperty("flex", "0 0 320px", "important");
          search.style.setProperty("width", "320px", "important");
          search.style.setProperty("min-width", "320px", "important");
          search.style.setProperty("max-width", "320px", "important");
        }
      }
      if (!isTablet && window.SakamotoResizeFilterSelects) {
        window.setTimeout(function () {
          window.SakamotoResizeFilterSelects(page);
        }, 0);
      }
    }

    function syncTabletFlow() {
      const isTablet = window.matchMedia("(min-width: 761px) and (max-width: 960px)").matches;
      [transferPage, transferTopbar, transferFilters, transferPanel].forEach(function (element) {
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
        element.style.setProperty("align-self", "flex-start", "important");
        element.style.setProperty("flex", "0 0 auto", "important");
        element.style.setProperty("flex-basis", "auto", "important");
      });
      if (isTablet) {
        transferPage.style.setProperty("display", "flex", "important");
        transferPage.style.setProperty("flex-direction", "column", "important");
        transferPage.style.setProperty("justify-content", "flex-start", "important");
        transferPage.style.setProperty("align-items", "stretch", "important");
        transferPage.style.setProperty("gap", "14px", "important");
        transferPage.style.setProperty("width", "100%", "important");
        transferTopbar.style.setProperty("width", "100%", "important");
        transferPanel.style.setProperty("width", "100%", "important");
      } else {
        ["display", "flex-direction", "justify-content", "align-items", "gap", "width"].forEach(function (property) {
          transferPage.style.removeProperty(property);
        });
        transferTopbar.style.removeProperty("width");
        transferPanel.style.removeProperty("width");
      }
      applyOwnerTabletToolbarSizing();
    }

    syncTabletFlow();
    window.addEventListener("resize", syncTabletFlow);
    [0, 100, 400].forEach(function (delay) {
      window.setTimeout(applyOwnerTabletToolbarSizing, delay);
    });
    const toolbarSizingObserver = new MutationObserver(applyOwnerTabletToolbarSizing);
    toolbarSizingObserver.observe(transferTopbar, { childList: true, subtree: true });

    [statusFilter, sourceBranchFilter, destinationBranchFilter, createdByFilter].forEach(function (control) {
      control.addEventListener("change", renderTransferOrders);
    });
    dateRangeButton.addEventListener("click", function () {
      const isOpen = datePicker.classList.toggle("open");
      dateRangeButton.setAttribute("aria-expanded", String(isOpen));
    });

    page.querySelector(".cancel-date").addEventListener("click", closeDatePicker);
    page.querySelector(".apply-date").addEventListener("click", function () {
      updateDateLabel();
      closeDatePicker();
      renderTransferOrders();
    });

    document.addEventListener("click", function (event) {
      if (!datePicker.contains(event.target)) closeDatePicker();
    });

    searchInput.addEventListener("input", renderTransferOrders);
    tbody.addEventListener("pointerdown", function (event) {
      if (event.button !== 0) return;
      openTransferFromRowEvent(event, true);
    });
    tbody.addEventListener("click", function (event) {
      openTransferFromRowEvent(event, false);
    });
    tbody.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      openTransferFromRowEvent(event, false);
    });

    function openTransferFromRowEvent(event, isPointerStart) {
      const row = event.target.closest("[data-transfer-key]");
      if (!row || !tbody.contains(row)) return;
      if (event.target.closest("input, button, label, select, textarea")) return;
      const orderKey = row.dataset.transferKey;
      if (!orderKey) return;
      const now = Date.now();
      if (lastRowOpenKey === orderKey && now - lastRowOpenAt < 500) return;
      const order = findTransferOrder(orderKey);
      if (!order) return;
      if (!isPointerStart) event.preventDefault();
      lastRowOpenKey = orderKey;
      lastRowOpenAt = now;
      openTransferReceivingPage(order);
    }

    function openTransferReceivingPage(order) {
      const id = order && (order.id || order.transfer_id);
      if (!id) return;
      window.location.href = "transfer-receiving.html?id=" + encodeURIComponent(id);
    }

    detailsClose.addEventListener("click", closeTransferDetails);
    detailsBackdrop.addEventListener("click", function (event) {
      if (event.target === detailsBackdrop) closeTransferDetails();
    });
    actionDialog.addEventListener("click", function (event) {
      if (event.target === actionDialog || event.target.closest("[data-close-transfer-action]")) {
        closeTransferActionDialog();
      }
    });
    detailsBody.addEventListener("input", function (event) {
      if (!event.target.matches("[data-transfer-receive-input], [data-transfer-damaged-input], [data-transfer-missing-input]")) return;
      const max = Number(event.target.max || 0);
      const value = Math.max(0, Math.floor(Number(event.target.value || 0)));
      event.target.value = String(Math.min(value, max));
      const row = event.target.closest("[data-transfer-inspection-row]");
      if (!row) return;
      const remaining = Number(row.dataset.remaining || 0);
      const goodInput = row.querySelector("[data-transfer-receive-input]");
      const damaged = nonnegativeWholeNumber(row.querySelector("[data-transfer-damaged-input]")?.value);
      const missing = nonnegativeWholeNumber(row.querySelector("[data-transfer-missing-input]")?.value);
      if (goodInput) {
        const allowedGood = Math.max(0, remaining - damaged - missing);
        goodInput.value = String(Math.min(nonnegativeWholeNumber(goodInput.value), allowedGood));
      }
    });
    detailsBody.addEventListener("click", function (event) {
      const accordionTrigger = event.target.closest("[data-transfer-accordion-trigger]");
      const receiveButton = event.target.closest("[data-receive-transfer]");
      const rejectButton = event.target.closest("[data-reject-transfer]");
      const cancelButton = event.target.closest("[data-cancel-transfer]");
      const resolveButton = event.target.closest("[data-resolve-transfer-exception]");
      if (accordionTrigger) {
        const accordion = accordionTrigger.closest("[data-transfer-desktop-accordion]");
        const card = accordionTrigger.closest(".transfer-accordion-card");
        const panel = card && card.querySelector("[data-transfer-accordion-panel]");
        const wasExpanded = accordionTrigger.getAttribute("aria-expanded") === "true";
        if (!accordion || !card || !panel) return;
        accordion.querySelectorAll("[data-transfer-accordion-trigger]").forEach(function (button) {
          button.setAttribute("aria-expanded", "false");
          const otherCard = button.closest(".transfer-accordion-card");
          const otherPanel = otherCard && otherCard.querySelector("[data-transfer-accordion-panel]");
          if (otherCard) otherCard.classList.remove("is-expanded");
          if (otherPanel) otherPanel.hidden = true;
        });
        if (!wasExpanded) {
          accordionTrigger.setAttribute("aria-expanded", "true");
          card.classList.add("is-expanded");
          panel.hidden = false;
        }
        return;
      }
      if (receiveButton) receiveActiveTransfer(receiveButton);
      if (rejectButton) openRejectTransferDialog(rejectButton);
      if (cancelButton) openCancelTransferDialog(cancelButton);
      if (resolveButton) openResolveExceptionDialog(resolveButton);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || detailsBackdrop.hidden) return;
      if (!actionDialog.hidden) closeTransferActionDialog();
      else closeTransferDetails();
    });

    hydrateCurrentUserFromSession().finally(loadTransferOrders);
    window.addEventListener("sakamoto:inventory-updated", loadTransferOrders);
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt") loadTransferOrders();
    });

    async function loadTransferOrders() {
      try {
        const results = await Promise.all([
          window.SakamotoApi.getTransferOrders(),
          window.SakamotoApi.getStores ? window.SakamotoApi.getStores().catch(function () { return { stores: [] }; }) : Promise.resolve({ stores: [] })
        ]);
        syncTransferOrderCreationAccess(results[1].stores || []);
        transferOrders = assignTransferOrderKeys(visibleTransferOrders(results[0].transferOrders || results[0].data || []));
        stores = filterAllowedStores(uniqueStores((results[1].stores || []).concat(storesFromTransferOrders(transferOrders))));
        populateFilters();
        renderTransferOrders();
      } catch (error) {
        renderTransferRows([], error.message || "Unable to load transfer orders.");
      }
    }

    function renderTransferOrders() {
      const query = searchInput.value.trim().toLowerCase();
      const selectedStatus = statusFilter.value;
      const selectedSource = isHiddenBranchFilter(sourceBranchFilter) ? "" : sourceBranchFilter.value;
      const selectedDestination = isHiddenBranchFilter(destinationBranchFilter) ? "" : destinationBranchFilter.value;
      const selectedCreator = createdByFilter.value;
      const startDate = startDateInput.value;
      const endDate = endDateInput.value;

      const rows = transferOrders.filter(function (row) {
        const rowStatus = normalizeStatus(row.status);
        const rowDate = window.SakamotoReportDateRangePicker.toInputDate(row.transferDate || row.createdAt);
        const searchable = [
          row.orderNumber || row.order_number || row.reference || row.id || row.transfer_id,
          row.referenceRequestNumber || row.reference_request_number,
          formatDate(row.transferDate || row.createdAt),
          row.sourceBranch,
          row.destinationBranch,
          row.totalQuantity,
          row.statusLabel || statusLabel(row.status),
          row.createdBy
        ].join(" ").toLowerCase();

        const matchesStatus = !selectedStatus || rowStatus === selectedStatus;
        const matchesSource = !selectedSource || String(row.sourceBranchId || row.sourceBranchId || row.source_branch_id || "") === selectedSource || normalizeLabel(row.sourceBranch) === selectedSource;
        const matchesDestination = !selectedDestination || String(row.destinationBranchId || row.destinationBranchId || row.destination_branch_id || "") === selectedDestination || normalizeLabel(row.destinationBranch) === selectedDestination;
        const matchesCreator = !selectedCreator || normalizeLabel(row.createdBy || "System") === selectedCreator;
        const matchesStart = !startDate || (rowDate && rowDate >= startDate);
        const matchesEnd = !endDate || (rowDate && rowDate <= endDate);
        const matchesSearch = !query || searchable.includes(query);
        return matchesStatus && matchesSource && matchesDestination && matchesCreator && matchesStart && matchesEnd && matchesSearch;
      });

      renderTransferRows(rows, transferOrders.length ? "No matching transfer orders." : emptyTransferMessage());
    }

    function renderTransferRows(rows, emptyMessage) {
      const nextRows = Array.isArray(rows) ? rows.slice() : [];
      if (transferCount) {
        transferCount.textContent = nextRows.length + " transfer order" + (nextRows.length === 1 ? "" : "s");
      }
      const nextSignature = nextRows.map(transferOrderKey).join("|");
      if (nextSignature !== transferPageSignature) {
        transferCurrentPage = 1;
        transferPageSignature = nextSignature;
      }
      transferPageRows = nextRows;
      transferPageEmptyMessage = emptyMessage || "No records found";
      renderTransferPage();
    }

    function ensureTransferPaginationControls() {
      if (!paginationHost || paginationHost.dataset.transferPaginationBound === "true") return;
      paginationHost.dataset.transferPaginationBound = "true";
      paginationHost.dataset.transferPaginationVersion = "pagination-actions-6";
      paginationHost.classList.add("table-footer", "table-pagination");
      paginationHost.innerHTML = [
        '<div class="pager table-pagination-pager">',
          '<button class="table-pagination-button previous-page" type="button" aria-label="Previous page" data-transfer-prev onclick="window.SakamotoTransferPagination&&window.SakamotoTransferPagination.previous()">Previous</button>',
          '<button class="table-pagination-button next-page" type="button" aria-label="Next page" data-transfer-next onclick="window.SakamotoTransferPagination&&window.SakamotoTransferPagination.next()">Next</button>',
          '<span>Page:</span>',
          '<input class="small-input" type="text" value="1" aria-label="Current page" data-transfer-page>',
          '<span data-transfer-total>of 1</span>',
        '</div>',
        '<label class="table-settings table-pagination-size">',
          '<span>Rows per page:</span>',
          '<span class="transfer-order-rows-select">',
            '<select class="rows-select" aria-label="Rows per page" data-transfer-page-size>',
              '<option value="10">10</option>',
              '<option value="25">25</option>',
              '<option value="50">50</option>',
              '<option value="100">100</option>',
            '</select>',
            '<svg class="transfer-order-pagination-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"></path></svg>',
          '</span>',
        '</label>'
      ].join("");
      disableNativePaginationChevron(paginationHost.querySelector("[data-transfer-page-size]"));
      paginationHost.addEventListener("click", function (event) {
        const previousButton = event.target.closest("[data-transfer-prev], [data-pagination-prev]");
        const nextButton = event.target.closest("[data-transfer-next], [data-pagination-next]");
        if (previousButton && paginationHost.contains(previousButton) && !previousButton.disabled) {
          event.preventDefault();
          event.stopImmediatePropagation();
          transferCurrentPage = Math.max(1, transferCurrentPage - 1);
          renderTransferPage();
        }
        if (nextButton && paginationHost.contains(nextButton) && !nextButton.disabled) {
          event.preventDefault();
          event.stopImmediatePropagation();
          transferCurrentPage = Math.min(transferTotalPages(), transferCurrentPage + 1);
          renderTransferPage();
        }
      }, true);
      paginationHost.addEventListener("change", function (event) {
        const pageInput = event.target.closest("[data-transfer-page]");
        const pageSizeSelect = event.target.closest("[data-transfer-page-size]");
        if (pageInput && paginationHost.contains(pageInput)) {
          transferCurrentPage = Math.min(Math.max(Number(pageInput.value) || 1, 1), transferTotalPages());
          renderTransferPage();
        }
        if (pageSizeSelect && paginationHost.contains(pageSizeSelect)) {
          transferRowsPerPage = Number(pageSizeSelect.value) || 10;
          transferCurrentPage = 1;
          renderTransferPage();
        }
      });
    }

    function disableNativePaginationChevron(select) {
      if (!select) return;
      select.style.setProperty("appearance", "none", "important");
      select.style.setProperty("-webkit-appearance", "none", "important");
      select.style.setProperty("-moz-appearance", "none", "important");
      select.style.setProperty("background-image", "none", "important");
    }

    function transferTotalPages() {
      return Math.max(1, Math.ceil(transferPageRows.length / transferRowsPerPage));
    }

    function renderTransferPage() {
      ensureTransferPaginationControls();
      const totalPages = transferTotalPages();
      transferCurrentPage = Math.min(Math.max(transferCurrentPage, 1), totalPages);
      const start = (transferCurrentPage - 1) * transferRowsPerPage;
      const visibleRows = transferPageRows.slice(start, start + transferRowsPerPage);

      tbody.innerHTML = visibleRows.length
        ? visibleRows.map(renderTransferRow).join("")
        : '<tr class="empty-row"><td colspan="7">' + escapeHtml(transferPageEmptyMessage) + '</td></tr>';

      if (!paginationHost) return;
      const previousButton = paginationHost.querySelector("[data-transfer-prev], [data-pagination-prev]");
      const nextButton = paginationHost.querySelector("[data-transfer-next], [data-pagination-next]");
      const pageInput = paginationHost.querySelector("[data-transfer-page]");
      const totalLabel = paginationHost.querySelector("[data-transfer-total]");
      const pageSizeSelect = paginationHost.querySelector("[data-transfer-page-size]");
      if (previousButton) previousButton.disabled = !transferPageRows.length || transferCurrentPage <= 1;
      if (nextButton) nextButton.disabled = !transferPageRows.length || transferCurrentPage >= totalPages;
      if (pageInput) pageInput.value = String(transferCurrentPage);
      if (totalLabel) totalLabel.textContent = "of " + totalPages;
      if (pageSizeSelect) {
        pageSizeSelect.value = String(transferRowsPerPage);
        pageSizeSelect.disabled = !transferPageRows.length;
      }
      window.SakamotoTransferPagination = {
        next: function () {
          transferCurrentPage = Math.min(transferTotalPages(), transferCurrentPage + 1);
          renderTransferPage();
        },
        previous: function () {
          transferCurrentPage = Math.max(1, transferCurrentPage - 1);
          renderTransferPage();
        },
        setPage: function (pageNumber) {
          transferCurrentPage = Math.min(Math.max(Number(pageNumber) || 1, 1), transferTotalPages());
          renderTransferPage();
        },
        state: function () {
          return {
            currentPage: transferCurrentPage,
            rowsPerPage: transferRowsPerPage,
            totalPages: transferTotalPages(),
            totalRows: transferPageRows.length
          };
        }
      };
    }

    function renderTransferRow(row) {
      const id = transferOrderKey(row);
      const label = row.orderNumber || row.order_number || row.reference || row.id || row.transfer_id || "Transfer Order";
      const rowStatusClass = statusClass(normalizeStatus(row.status || "pending_approval"));
      return [
        '<tr class="transfer-row" data-transfer-key="' + escapeHtml(id) + '" tabindex="0" aria-label="Open details for transfer order ' + escapeHtml(label) + '">',
          '<td data-label="Order No.">' + escapeHtml(label) + '</td>',
          '<td data-label="Date">' + escapeHtml(formatDate(row.transferDate || row.createdAt)) + '</td>',
          '<td data-label="Source Branch">' + escapeHtml(row.sourceBranch) + '</td>',
          '<td data-label="Destination Branch">' + escapeHtml(row.destinationBranch) + '</td>',
          '<td data-label="Total Qty">' + escapeHtml(row.totalQuantity) + '</td>',
          '<td data-label="Status"><span class="status-pill status-' + escapeHtml(rowStatusClass) + '">' + escapeHtml(row.statusLabel || statusLabel(row.status)) + '</span></td>',
          '<td data-label="Created By">' + escapeHtml(row.createdBy || "System") + '</td>',
        '</tr>'
      ].join("");
    }

    async function openTransferDetails(order) {
      activeDetailsId = transferOrderKey(order);
      activeDetailsOrder = order;
      closeTransferDropdowns();
      detailsTitle.textContent = order.orderNumber || order.reference || "Transfer Order";
      detailsBackdrop.hidden = false;
      detailsBackdrop.setAttribute("aria-hidden", "false");
      document.body.classList.add("transfer-details-lock");
      detailsBody.innerHTML = '<div class="transfer-detail-loading">Loading transfer order details...</div>';
      window.requestAnimationFrame(function () {
        detailsBackdrop.classList.add("is-open");
        detailsModal.focus();
      });
      try {
        detailsBody.innerHTML = renderTransferDetails(order, true);
      } catch (error) {
        detailsBody.innerHTML = '<div class="transfer-detail-alert">Unable to render transfer details: ' + escapeHtml(error.message || "Unknown error") + '</div>';
      }

      try {
        const requestedDetailsId = activeDetailsId;
        const details = await loadTransferDetails(order);
        if (activeDetailsId !== requestedDetailsId) return;
        const mergedDetails = Object.assign({}, order, details, { __transferUiKey: requestedDetailsId });
        activeDetailsOrder = mergedDetails;
        detailsTitle.textContent = details.orderNumber || details.reference || "Transfer Order";
        detailsBody.innerHTML = renderTransferDetails(mergedDetails, false);
      } catch (error) {
        if (!activeDetailsId) return;
        detailsBody.innerHTML = renderTransferDetails(order, false, error.message || "Unable to load transfer details.");
      }
    }

    async function loadTransferDetails(order) {
      const id = order.id || order.transfer_id;
      if (window.SakamotoApi.getTransferOrder && id) {
        const result = await window.SakamotoApi.getTransferOrder(id);
        return result.transferOrder || result.data || order;
      }
      return order;
    }

    function closeTransferDetails() {
      closeTransferActionDialog();
      activeDetailsId = "";
      activeDetailsOrder = null;
      detailsBackdrop.classList.remove("is-open");
      detailsBackdrop.setAttribute("aria-hidden", "true");
      document.body.classList.remove("transfer-details-lock");
      window.setTimeout(function () {
        if (!detailsBackdrop.classList.contains("is-open")) detailsBackdrop.hidden = true;
      }, 180);
    }

    function closeTransferDropdowns() {
      closeDatePicker();
      page.querySelectorAll(".system-select-open").forEach(function (control) {
        control.classList.remove("system-select-open");
        const button = control.querySelector(".system-select-button");
        if (button) button.setAttribute("aria-expanded", "false");
      });
      page.querySelectorAll("select, input, button").forEach(function (control) {
        if (control !== detailsModal && typeof control.blur === "function") control.blur();
      });
    }

    function renderTransferDetails(order, isLoading, errorMessage) {
      const items = transferItems(order);
      const status = transferStatus(order);
      const receiveState = transferReceiveState(order);
      const canReceive = receiveState.editable && canReceiveOrder(order) && !isLoading;
      const canCancel = canCancelTransferOrder(order) && !isLoading;
      const receivedQuantity = Number(order.receivedQuantity || 0);
      const damagedQuantity = Number(order.damagedQuantity || order.damaged_quantity || 0);
      const missingQuantity = Number(order.missingQuantity || order.missing_quantity || 0);
      const canReject = canReceive && damagedQuantity + missingQuantity === 0;
      const permissionMessage = canReceive
        ? "This transfer is assigned to your branch."
        : transferPermissionMessage(order);
      return [
        errorMessage ? '<div class="transfer-detail-alert">' + escapeHtml(errorMessage) + '</div>' : '',
        isLoading ? '<div class="transfer-detail-loading">Loading full transfer details...</div>' : '',
        '<section class="transfer-route-row" aria-label="Transfer route and status">',
          '<div class="transfer-route-title">' + escapeHtml(order.sourceBranch || "Unknown source") + '<span>&rarr;</span>' + escapeHtml(order.destinationBranch || "Unknown destination") + '</div>',
          '<div class="transfer-route-summary">',
            canCancel ? '<button class="transfer-reject-button transfer-cancel-button" type="button" data-cancel-transfer>Cancel Transfer</button>' : '',
            canReject ? '<button class="transfer-reject-button" type="button" data-reject-transfer>Reject</button>' : '',
            canReceive ? '<button class="primary-button transfer-receive-button" type="button" data-receive-transfer>Save Receive</button>' : '',
          '</div>',
        '</section>',
        '<section class="transfer-op-section" aria-label="Transfer information">',
          '<div class="transfer-detail-section-title">',
            '<h3>Transfer Information</h3>',
            '<span class="status-pill status-' + escapeHtml(statusClass(status)) + '">' + escapeHtml(order.statusLabel || statusLabel(status)) + '</span>',
          '</div>',
          '<div class="transfer-op-meta">',
            infoBox("Ordered By", order.createdBy || "System"),
            infoBox("Transfer Date", formatDate(order.transferDate || order.createdAt) || "Not set"),
            infoBox("Received By", order.receivedBy || order.received_by || "-"),
            infoBox("Received Date", formatDate(order.receivedDate || order.received_date) || "-"),
            infoBox("Good", receivedQuantity),
            infoBox("Damaged / Quarantine", damagedQuantity),
            infoBox("Missing", missingQuantity),
          '</div>',
        '</section>',
        '<section class="transfer-detail-items transfer-op-section" aria-label="Transfer items">',
          '<div class="transfer-detail-section-title"><h3>Transfer Items</h3></div>',
          renderItemsTable(items, canReceive),
        '</section>',
        renderReceivingInspections(order),
        '<p class="transfer-op-permission">' + escapeHtml(permissionMessage) + '</p>',
        order.referenceRequestNumber || order.reference_request_number ? '<section class="transfer-op-notes"><strong>Reference request:</strong> ' + escapeHtml(order.referenceRequestNumber || order.reference_request_number) + '</section>' : '',
        status === "rejected" && (order.rejectionReason || order.rejection_reason) ? '<section class="transfer-op-notes"><strong>Rejection reason:</strong> ' + escapeHtml(order.rejectionReason || order.rejection_reason) + '</section>' : '',
        order.notes ? '<section class="transfer-op-notes"><strong>Notes:</strong> ' + escapeHtml(order.notes) + '</section>' : ''
      ].join("");
    }

    function detailCard(label, value) {
      return '<article class="transfer-detail-card"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></article>';
    }

    function detailRow(label, value) {
      return '<div class="transfer-op-row"><span>' + escapeHtml(label) + ':</span><strong>' + escapeHtml(value) + '</strong></div>';
    }

    function infoBox(label, value) {
      return '<div class="transfer-info-box"><small>' + escapeHtml(label) + '</small><strong>' + escapeHtml(value) + '</strong></div>';
    }

    function transferItemView(item, index) {
      const ordered = Number(item.quantity || item.transferQuantity || item.transfer_quantity || 0);
      const received = Number(item.receivedQuantity || item.received_quantity || 0);
      const damaged = Number(item.damagedQuantity || item.damaged_quantity || 0);
      const missing = Number(item.missingQuantity || item.missing_quantity || 0);
      const remaining = Math.max(0, Number(item.remainingQuantity || item.remaining_quantity || (ordered - received - damaged - missing)));
      const price = item.price ?? item.sellingPrice ?? item.selling_price ?? null;
      const cost = item.cost ?? item.effectiveCost ?? item.effective_cost ?? null;
      return {
        item,
        index,
        itemId: item.id || item.transferItemId || item.transfer_item_id || "",
        itemName: (item.itemName || item.productName || item.name || "Unnamed item") +
          (item.variantName ? " — " + item.variantName : ""),
        barcode: item.barcode || "-",
        category: item.category || "",
        expirationDate: formatTransferDate(item.expirationDate ?? item.expiration_date),
        unit: item.stockUnit ? " " + item.stockUnit : "",
        price,
        cost,
        margin: price === null || cost === null
          ? null
          : (Math.round(Number(price) * 100) - Math.round(Number(cost) * 100)) / 100,
        ordered,
        received,
        damaged,
        missing,
        remaining,
        lineStatus: remaining > 0 ? "Pending" : (damaged + missing > 0 ? "Issue recorded" : "Completed")
      };
    }

    function renderInspectionFields(view) {
      const disabled = view.remaining > 0 ? "" : " disabled";
      return [
        '<div class="transfer-inspection-fields">',
          '<label><span>Good Qty</span><input class="transfer-receive-input" type="number" min="0" max="' + escapeHtml(view.remaining) + '" value="' + escapeHtml(view.remaining) + '" inputmode="numeric" data-transfer-receive-input aria-label="Good quantity for ' + escapeHtml(view.itemName) + '"' + disabled + '></label>',
          '<label><span>Damaged Qty</span><input class="transfer-receive-input transfer-damaged-input" type="number" min="0" max="' + escapeHtml(view.remaining) + '" value="0" inputmode="numeric" data-transfer-damaged-input aria-label="Damaged quantity for ' + escapeHtml(view.itemName) + '"' + disabled + '></label>',
          '<label><span>Missing Qty</span><input class="transfer-receive-input transfer-missing-input" type="number" min="0" max="' + escapeHtml(view.remaining) + '" value="0" inputmode="numeric" data-transfer-missing-input aria-label="Missing quantity for ' + escapeHtml(view.itemName) + '"' + disabled + '></label>',
          '<label class="transfer-inspection-reason-field"><span>Issue Reason <small>required for damaged or missing</small></span><textarea class="transfer-issue-reason-input" maxlength="500" placeholder="Describe the damage or discrepancy" data-transfer-issue-reason aria-label="Issue reason for ' + escapeHtml(view.itemName) + '"' + disabled + '></textarea></label>',
          '<label class="transfer-inspection-evidence-field"><span>Evidence <small>optional, max 5 MB</small></span><input class="transfer-evidence-input" type="file" accept="image/jpeg,image/png,image/webp" data-transfer-evidence aria-label="Evidence photo for ' + escapeHtml(view.itemName) + '"' + disabled + '></label>',
        '</div>'
      ].join("");
    }

    function renderItemsTable(items, canReceive) {
      if (!items.length) return '<div class="transfer-detail-empty">No item details available for this transfer order.</div>';
      const itemViews = items.map(transferItemView);
      return [
        '<div class="transfer-desktop-accordion" data-transfer-desktop-accordion>',
          itemViews.map(function (view) {
            const expanded = view.index === 0;
            const panelId = "transfer-item-panel-" + view.index;
            return [
              '<article class="transfer-accordion-card' + (expanded ? ' is-expanded' : '') + '"' + (canReceive ? ' data-transfer-inspection-row data-item-id="' + escapeHtml(view.itemId) + '" data-remaining="' + escapeHtml(view.remaining) + '"' : '') + '>',
                '<button class="transfer-accordion-trigger" type="button" data-transfer-accordion-trigger aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-controls="' + panelId + '">',
                  '<span class="transfer-accordion-chevron" aria-hidden="true">&rsaquo;</span>',
                  '<span class="transfer-accordion-identity">',
                    '<strong>' + escapeHtml(view.itemName) + '</strong>',
                    '<small>Barcode: ' + escapeHtml(view.barcode) + (view.category ? ' &middot; ' + escapeHtml(view.category) : '') + ' &middot; Expires: ' + escapeHtml(view.expirationDate) + '</small>',
                  '</span>',
                  '<span class="transfer-accordion-metric"><small>Sent</small><strong>' + escapeHtml(view.ordered) + escapeHtml(view.unit) + '</strong></span>',
                  '<span class="transfer-accordion-metric transfer-accordion-remaining"><small>Remaining</small><strong>' + escapeHtml(view.remaining) + escapeHtml(view.unit) + '</strong></span>',
                  '<span class="transfer-accordion-metric"><small>Price</small><strong>' + escapeHtml(formatTransferMoney(view.price)) + '</strong></span>',
                  '<span class="transfer-accordion-metric"><small>Cost</small><strong>' + escapeHtml(formatTransferMoney(view.cost)) + '</strong></span>',
                  '<span class="transfer-accordion-metric"><small>Margin</small><strong>' + escapeHtml(formatTransferMoney(view.margin)) + '</strong></span>',
                  '<span class="transfer-accordion-status">' + escapeHtml(view.lineStatus) + '</span>',
                '</button>',
                '<div class="transfer-accordion-panel" id="' + panelId + '" data-transfer-accordion-panel' + (expanded ? '' : ' hidden') + '>',
                  canReceive ? [
                    '<div class="transfer-accordion-inspection-heading">',
                      '<div><strong>Receiving Inspection</strong><span>Record the condition of this item.</span></div>',
                      '<small>Only good quantities enter salable inventory.</small>',
                    '</div>',
                    renderInspectionFields(view)
                  ].join("") : '<p class="transfer-accordion-view-only">Receiving inspection is unavailable for this transfer item.</p>',
                '</div>',
              '</article>'
            ].join("");
          }).join(""),
        '</div>',
        '<div class="transfer-items-classic-layout" data-transfer-classic-layout>',
          '<div class="transfer-items-table-wrap">',
            '<table class="transfer-items-detail-table">',
              '<thead><tr><th>Item</th><th>Barcode</th><th>Sent</th><th>Good</th><th>Damaged</th><th>Missing</th><th>Remaining</th><th>Expiration Date</th><th>Price</th><th>Cost</th><th>Margin</th><th>Status</th></tr></thead>',
              '<tbody>',
                itemViews.map(function (view) {
                  return [
                    '<tr class="transfer-item-summary-row">',
                      '<td><strong>' + escapeHtml(view.itemName) + '</strong>' + (view.category ? '<span>' + escapeHtml(view.category) + '</span>' : '') + '</td>',
                      '<td>' + escapeHtml(view.barcode) + '</td>',
                      '<td>' + escapeHtml(view.ordered) + escapeHtml(view.unit) + '</td>',
                      '<td class="' + (view.received >= view.ordered && view.ordered > 0 ? 'received-qty' : '') + '">' + escapeHtml(view.received) + escapeHtml(view.unit) + '</td>',
                      '<td class="' + (view.damaged > 0 ? 'damaged-qty' : '') + '">' + escapeHtml(view.damaged) + escapeHtml(view.unit) + '</td>',
                      '<td class="' + (view.missing > 0 ? 'missing-qty' : '') + '">' + escapeHtml(view.missing) + escapeHtml(view.unit) + '</td>',
                      '<td class="' + (view.remaining > 0 && canReceive ? 'remaining-qty' : '') + '">' + escapeHtml(view.remaining) + escapeHtml(view.unit) + '</td>',
                      '<td>' + escapeHtml(view.expirationDate) + '</td>',
                      '<td>' + escapeHtml(formatTransferMoney(view.price)) + '</td>',
                      '<td>' + escapeHtml(formatTransferMoney(view.cost)) + '</td>',
                      '<td>' + escapeHtml(formatTransferMoney(view.margin)) + '</td>',
                      '<td>' + escapeHtml(view.lineStatus) + '</td>',
                    '</tr>'
                  ].join("");
                }).join(""),
              '</tbody>',
            '</table>',
          '</div>',
          canReceive ? [
            '<section class="transfer-receiving-panel" aria-label="Receiving inspection">',
              '<div class="transfer-receiving-panel-heading">',
                '<div><strong>Receiving Inspection</strong><span>Record the condition of every item received.</span></div>',
                '<small>Only good quantities enter salable inventory.</small>',
              '</div>',
              '<div class="transfer-receiving-cards">',
                itemViews.map(function (view) {
                  return [
                    '<article class="transfer-receiving-card" data-transfer-inspection-row data-item-id="' + escapeHtml(view.itemId) + '" data-remaining="' + escapeHtml(view.remaining) + '">',
                      '<div class="transfer-receiving-item"><strong>' + escapeHtml(view.itemName) + '</strong><span>' + escapeHtml(view.remaining) + ' remaining</span></div>',
                      renderInspectionFields(view),
                    '</article>'
                  ].join("");
                }).join(""),
              '</div>',
            '</section>'
          ].join("") : '',
        '</div>'
      ].join("");
    }

    function formatTransferMoney(value) {
      if (value === null || value === undefined || value === "") return "-";
      return "PHP " + Number(value).toFixed(2);
    }

    function formatTransferDate(value) {
      if (!value) return "-";
      const dateText = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);
      if (!match) return "-";
      const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return "-";
      return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
    }

    function renderReceivingInspections(order) {
      const inspections = Array.isArray(order.inspections) ? order.inspections : [];
      if (!inspections.length) return "";
      const issueRows = inspections.filter(function (inspection) {
        return Number(inspection.damagedQuantity || 0) > 0 || Number(inspection.missingQuantity || 0) > 0;
      });
      if (!issueRows.length) {
        return [
          '<section class="transfer-op-section transfer-inspection-history" aria-label="Receiving inspection history">',
            '<div class="transfer-detail-section-title"><h3>Receiving Inspection History</h3></div>',
            '<p class="transfer-inspection-empty">No damaged or missing items were reported.</p>',
          '</section>'
        ].join("");
      }
      const canResolve = truthyValue(order.canResolveIssues || order.can_resolve_issues);
      return [
        '<section class="transfer-op-section transfer-inspection-history" aria-label="Receiving issues and quarantine">',
          '<div class="transfer-detail-section-title">',
            '<h3>Receiving Issues &amp; Quarantine</h3>',
            '<span class="transfer-issue-count">' + escapeHtml(issueRows.length) + ' issue' + (issueRows.length === 1 ? '' : 's') + '</span>',
          '</div>',
          '<div class="transfer-issue-list">',
            issueRows.map(function (inspection) {
              const resolution = String(inspection.resolutionStatus || inspection.resolution_status || "pending");
              const pending = resolution === "pending";
              const damaged = Number(inspection.damagedQuantity || inspection.damaged_quantity || 0);
              const missing = Number(inspection.missingQuantity || inspection.missing_quantity || 0);
              const evidencePath = inspection.evidencePath || inspection.evidence_path || "";
              return [
                '<article class="transfer-issue-card">',
                  '<div class="transfer-issue-card-header">',
                    '<div><strong>' + escapeHtml(inspection.itemName || inspection.item_name || "Transfer item") + '</strong>',
                    '<span>Inspected by ' + escapeHtml(inspection.inspectedBy || inspection.inspected_by || "System") + ' · ' + escapeHtml(formatDate(inspection.inspectedAt || inspection.inspected_at)) + '</span></div>',
                    '<span class="status-pill status-' + escapeHtml(pending ? "completed_with_issues" : "resolved") + '">' + escapeHtml(inspection.resolutionLabel || resolutionLabel(resolution)) + '</span>',
                  '</div>',
                  '<div class="transfer-issue-quantities">',
                    damaged > 0 ? '<span><b>' + escapeHtml(damaged) + '</b> damaged / quarantined</span>' : '',
                    missing > 0 ? '<span><b>' + escapeHtml(missing) + '</b> missing</span>' : '',
                  '</div>',
                  '<p><strong>Reason:</strong> ' + escapeHtml(inspection.issueReason || inspection.issue_reason || "-") + '</p>',
                  evidencePath ? '<a class="transfer-evidence-link" href="' + escapeHtml(evidencePath) + '" target="_blank" rel="noopener">View evidence photo</a>' : '',
                  !pending && (inspection.resolutionNotes || inspection.resolution_notes)
                    ? '<p><strong>Resolution:</strong> ' + escapeHtml(inspection.resolutionNotes || inspection.resolution_notes) + '</p>'
                    : '',
                  pending && canResolve
                    ? '<button class="primary-button transfer-resolve-button" type="button" data-resolve-transfer-exception data-exception-id="' + escapeHtml(inspection.id) + '">Resolve Issue</button>'
                    : '',
                '</article>'
              ].join("");
            }).join(""),
          '</div>',
        '</section>'
      ].join("");
    }

    function resolutionLabel(value) {
      const labels = {
        not_required: "No issue",
        pending: "Pending owner resolution",
        write_off: "Written off",
        return_to_source: "Return to source",
        courier_claim: "Courier/driver claim",
        charge_responsible: "Charge responsible party",
        reclassify_usable: "Historically reclassified as usable"
      };
      return labels[String(value || "")] || statusLabel(value);
    }

    function transferPermissionMessage(order) {
      const role = String(order.accessRole || order.access_role || "").toLowerCase();
      const receiveState = transferReceiveState(order);
      if (canReceiveOrder(order) && receiveState.editable) return "This transfer is assigned to your branch.";
      if (role === "sending" && !isClosedTransfer(order)) {
        return "View only - your branch is the source branch.";
      }
      if (isClosedTransfer(order)) return "This transfer is already closed.";
      if (receiveState.status === "completed") return "This transfer has been fully received.";
      if (receiveState.status === "rejected") return "This transfer was rejected.";
      return "View only - receiving is only available to the destination branch.";
    }

    function transferItems(order) {
      return order.items || order.transferItems || order.lines || order.products || [];
    }

    async function receiveActiveTransfer(button) {
      const transferId = activeDetailsOrder && (activeDetailsOrder.id || activeDetailsOrder.transfer_id);
      if (!transferId) return;
      if (!canReceiveOrder(activeDetailsOrder) || !transferReceiveState(activeDetailsOrder).editable) {
        detailsBody.insertAdjacentHTML("afterbegin", '<div class="transfer-detail-alert">This transfer is not open for receiving.</div>');
        return;
      }
      let items;
      try {
        items = await collectReceiveItems();
      } catch (error) {
        detailsBody.insertAdjacentHTML("afterbegin", '<div class="transfer-detail-alert">' + escapeHtml(error.message || "Check the inspection details.") + '</div>');
        return;
      }
      if (!items.length) {
        detailsBody.insertAdjacentHTML("afterbegin", '<div class="transfer-detail-alert">Enter at least one good, damaged, or missing quantity.</div>');
        return;
      }
      openReceiveConfirmDialog(button, transferId, items);
    }

    async function collectReceiveItems() {
      const desktopLayout = window.matchMedia && window.matchMedia("(min-width: 961px)").matches;
      const activeLayout = detailsBody.querySelector(desktopLayout ? "[data-transfer-desktop-accordion]" : "[data-transfer-classic-layout]");
      const rows = Array.from((activeLayout || detailsBody).querySelectorAll("[data-transfer-inspection-row]"));
      const items = [];
      for (const row of rows) {
        const goodInput = row.querySelector("[data-transfer-receive-input]");
        const damagedInput = row.querySelector("[data-transfer-damaged-input]");
        const missingInput = row.querySelector("[data-transfer-missing-input]");
        if (!goodInput || !damagedInput || !missingInput) continue;
        const remaining = Number(row.dataset.remaining || 0);
        const received = nonnegativeWholeNumber(goodInput.value);
        const damaged = nonnegativeWholeNumber(damagedInput.value);
        const missing = nonnegativeWholeNumber(missingInput.value);
        const issueReason = String(row.querySelector("[data-transfer-issue-reason]")?.value || "").trim();
        const evidenceInput = row.querySelector("[data-transfer-evidence]");
        const evidenceFile = evidenceInput && evidenceInput.files && evidenceInput.files[0];
        goodInput.value = String(received);
        damagedInput.value = String(damaged);
        missingInput.value = String(missing);
        if (received + damaged + missing !== remaining) {
          throw new Error("Good, damaged, and missing quantities must equal the remaining sent quantity.");
        }
        if ((damaged > 0 || missing > 0) && !issueReason) {
          throw new Error("Enter an issue reason for every damaged or missing item.");
        }
        if (evidenceFile && evidenceFile.size > 5 * 1024 * 1024) {
          throw new Error("Evidence images must be 5 MB or smaller.");
        }
        if (evidenceFile && !/^image\/(?:jpeg|png|webp)$/i.test(String(evidenceFile.type || ""))) {
          throw new Error("Evidence must be a JPG, PNG, or WEBP image.");
        }
        if ((damaged > 0 || missing > 0) && !evidenceFile) {
          throw new Error("Add an evidence photo for every damaged or missing item.");
        }
        const evidenceData = evidenceFile ? await fileToDataUrl(evidenceFile) : "";
        if (received <= 0 && damaged <= 0 && missing <= 0) continue;
        items.push({
          id: row.dataset.itemId,
          itemId: row.dataset.itemId,
          received,
          goodQuantity: received,
          damaged,
          damagedQuantity: damaged,
          missing,
          missingQuantity: missing,
          issueReason,
          evidenceData,
          evidenceName: evidenceFile ? evidenceFile.name : ""
        });
      }
      return items;
    }

    function nonnegativeWholeNumber(value) {
      const number = Math.floor(Number(value || 0));
      return Number.isFinite(number) ? Math.max(0, number) : 0;
    }

    function fileToDataUrl(file) {
      return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result || "")); };
        reader.onerror = function () { reject(new Error("Unable to read the evidence image.")); };
        reader.readAsDataURL(file);
      });
    }

    function openReceiveConfirmDialog(button, transferId, items) {
      const totalReceived = items.reduce(function (sum, item) {
        return sum + Number(item.received || 0);
      }, 0);
      const totalDamaged = items.reduce(function (sum, item) {
        return sum + Number(item.damaged || 0);
      }, 0);
      const totalMissing = items.reduce(function (sum, item) {
        return sum + Number(item.missing || 0);
      }, 0);
      actionDialog.hidden = false;
      actionDialog.setAttribute("aria-hidden", "false");
      actionDialog.innerHTML = [
        '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="receive-confirm-title">',
          '<div class="transfer-action-header">',
            '<h3 id="receive-confirm-title">Receive Items</h3>',
            '<button class="transfer-action-close" type="button" data-close-transfer-action aria-label="Cancel receive">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<p>Confirm the receiving inspection. Only good units will be added to salable inventory.</p>',
            '<div class="transfer-action-summary">Good: ' + escapeHtml(totalReceived) + '<br>Damaged / quarantine: ' + escapeHtml(totalDamaged) + '<br>Missing: ' + escapeHtml(totalMissing) + '</div>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="secondary-button" type="button" data-close-transfer-action>Cancel</button>',
            '<button class="primary-button" type="button" data-confirm-transfer-receive>Confirm Receive</button>',
          '</div>',
        '</section>'
      ].join("");
      const confirmButton = actionDialog.querySelector("[data-confirm-transfer-receive]");
      confirmButton.addEventListener("click", function () {
        submitReceiveTransfer(button, confirmButton, transferId, items);
      });
      confirmButton.focus();
    }

    function closeTransferActionDialog() {
      actionDialog.hidden = true;
      actionDialog.setAttribute("aria-hidden", "true");
      actionDialog.innerHTML = "";
    }

    function openResolveExceptionDialog(button) {
      const exceptionId = Number(button.dataset.exceptionId || 0);
      const inspections = Array.isArray(activeDetailsOrder?.inspections) ? activeDetailsOrder.inspections : [];
      const issue = inspections.find(function (inspection) {
        return Number(inspection.id) === exceptionId;
      });
      if (!issue || String(issue.resolutionStatus || issue.resolution_status || "") !== "pending") return;
      actionDialog.hidden = false;
      actionDialog.setAttribute("aria-hidden", "false");
      actionDialog.innerHTML = [
        '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="resolve-transfer-title">',
          '<div class="transfer-action-header">',
            '<h3 id="resolve-transfer-title">Resolve Receiving Issue</h3>',
            '<button class="transfer-action-close" type="button" data-close-transfer-action aria-label="Cancel resolution">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<p><strong>' + escapeHtml(issue.itemName || issue.item_name || "Transfer item") + '</strong></p>',
            '<label class="transfer-resolution-field"><span>Resolution</span>',
              '<select data-transfer-resolution>',
                '<option value="">Select resolution</option>',
                '<option value="write_off">Write off</option>',
                '<option value="return_to_source">Return to source</option>',
                '<option value="courier_claim">Courier/driver claim</option>',
                '<option value="charge_responsible">Charge responsible party</option>',
              '</select>',
            '</label>',
            '<label class="transfer-resolution-field"><span>Resolution notes</span>',
              '<textarea maxlength="1000" placeholder="Explain the decision and next action" data-transfer-resolution-notes></textarea>',
            '</label>',
            '<div class="transfer-action-message" data-transfer-resolution-message hidden></div>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="secondary-button" type="button" data-close-transfer-action>Cancel</button>',
            '<button class="primary-button" type="button" data-confirm-transfer-resolution>Confirm Resolution</button>',
          '</div>',
        '</section>'
      ].join("");
      const confirmButton = actionDialog.querySelector("[data-confirm-transfer-resolution]");
      confirmButton.addEventListener("click", function () {
        submitTransferResolution(exceptionId, confirmButton);
      });
      const select = actionDialog.querySelector("[data-transfer-resolution]");
      if (select) select.focus();
    }

    async function submitTransferResolution(exceptionId, confirmButton) {
      const transferId = transferOrderId(activeDetailsOrder);
      const resolution = String(actionDialog.querySelector("[data-transfer-resolution]")?.value || "");
      const notes = String(actionDialog.querySelector("[data-transfer-resolution-notes]")?.value || "").trim();
      const message = actionDialog.querySelector("[data-transfer-resolution-message]");
      if (!resolution || !notes) {
        if (message) {
          message.textContent = "Select a resolution and enter resolution notes.";
          message.hidden = false;
        }
        return;
      }
      confirmButton.disabled = true;
      confirmButton.textContent = "Resolving...";
      try {
        await window.SakamotoApi.resolveTransferException(transferId, exceptionId, { resolution, notes });
        let refreshed = await loadTransferDetails(activeDetailsOrder);
        refreshed = Object.assign({}, activeDetailsOrder, refreshed, { __transferUiKey: transferOrderKey(activeDetailsOrder) });
        activeDetailsOrder = refreshed;
        transferOrders = transferOrders.map(function (order) {
          return transferOrderKey(order) === transferOrderKey(refreshed) ? Object.assign({}, order, refreshed) : order;
        });
        closeTransferActionDialog();
        detailsBody.innerHTML = renderTransferDetails(refreshed, false);
        announceInventoryChange("transfer-issue-resolved", refreshed);
        await loadTransferOrders();
      } catch (error) {
        if (message) {
          message.textContent = error.message || "Unable to resolve this transfer issue.";
          message.hidden = false;
        }
        confirmButton.disabled = false;
        confirmButton.textContent = "Confirm Resolution";
      }
    }

    function openCancelTransferDialog(button) {
      const transferId = activeDetailsOrder && (activeDetailsOrder.id || activeDetailsOrder.transfer_id);
      if (!transferId || !canCancelTransferOrder(activeDetailsOrder)) {
        detailsBody.insertAdjacentHTML("afterbegin", '<div class="transfer-detail-alert">This transfer cannot be cancelled from its current status.</div>');
        return;
      }
      actionDialog.hidden = false;
      actionDialog.setAttribute("aria-hidden", "false");
      actionDialog.innerHTML = [
        '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="cancel-transfer-title">',
          '<div class="transfer-action-header">',
            '<h3 id="cancel-transfer-title">Cancel Transfer</h3>',
            '<button class="transfer-action-close" type="button" data-close-transfer-action aria-label="Close cancel transfer">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<p>Cancel this transfer?</p>',
            '<p>The transferred stock will be restored to the source branch inventory.</p>',
            '<p>This action will update inventory history and cannot be undone.</p>',
            '<div class="transfer-action-alert" data-cancel-transfer-message hidden></div>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="secondary-button" type="button" data-close-transfer-action>Cancel</button>',
            '<button class="transfer-reject-button transfer-cancel-button" type="button" data-confirm-transfer-cancel>Cancel Transfer</button>',
          '</div>',
        '</section>'
      ].join("");
      const confirmButton = actionDialog.querySelector("[data-confirm-transfer-cancel]");
      confirmButton.addEventListener("click", function () {
        submitCancelTransfer(button, confirmButton, transferId);
      });
      confirmButton.focus();
    }

    async function submitCancelTransfer(button, confirmButton, transferId) {
      const message = actionDialog.querySelector("[data-cancel-transfer-message]");
      button.disabled = true;
      button.textContent = "Cancelling...";
      confirmButton.disabled = true;
      confirmButton.textContent = "Cancelling...";
      if (message) message.hidden = true;
      try {
        const response = await window.SakamotoApi.cancelTransferOrder(transferId);
        const cancelled = Object.assign({}, activeDetailsOrder, response.transferOrder || {}, {
          status: "cancelled",
          statusLabel: "Cancelled",
          __transferUiKey: transferOrderKey(activeDetailsOrder)
        });
        activeDetailsOrder = cancelled;
        transferOrders = transferOrders.map(function (order) {
          return transferOrderKey(order) === transferOrderKey(cancelled) ? Object.assign({}, order, cancelled) : order;
        });
        closeTransferActionDialog();
        detailsBody.innerHTML = renderTransferDetails(cancelled, false);
        announceInventoryChange("transfer-cancelled", cancelled);
        await loadTransferOrders();
      } catch (error) {
        if (message) {
          message.textContent = error.message || "Unable to cancel transfer.";
          message.hidden = false;
        } else {
          detailsBody.insertAdjacentHTML("afterbegin", '<div class="transfer-detail-alert">' + escapeHtml(error.message || "Unable to cancel transfer.") + '</div>');
          closeTransferActionDialog();
        }
        button.disabled = false;
        button.textContent = "Cancel Transfer";
        confirmButton.disabled = false;
        confirmButton.textContent = "Cancel Transfer";
      }
    }

    async function submitReceiveTransfer(button, confirmButton, transferId, items) {
      button.disabled = true;
      button.textContent = "Receiving...";
      confirmButton.disabled = true;
      confirmButton.textContent = "Receiving...";
      try {
        const receiveResponse = await window.SakamotoApi.receiveTransferOrder(transferId, { items });
        let refreshed = await loadTransferDetails(activeDetailsOrder);
        const autoRegisteredItems = Number(receiveResponse?.transferOrder?.autoRegisteredItems || receiveResponse?.autoRegisteredItems || 0);
        refreshed = Object.assign({}, activeDetailsOrder, refreshed, { __transferUiKey: transferOrderKey(activeDetailsOrder) });
        if (autoRegisteredItems > 0) refreshed.autoRegisteredItems = autoRegisteredItems;
        activeDetailsOrder = refreshed;
        transferOrders = transferOrders.map(function (order) {
          return transferOrderKey(order) === transferOrderKey(refreshed) ? Object.assign({}, order, refreshed) : order;
        });
        detailsBody.innerHTML = renderTransferDetails(refreshed, false);
        announceInventoryChange("transfer-received", refreshed);
        await loadTransferOrders();
        openReceiveSuccessDialog(refreshed);
      } catch (error) {
        closeTransferActionDialog();
        detailsBody.insertAdjacentHTML("afterbegin", '<div class="transfer-detail-alert">' + escapeHtml(error.message || "Unable to receive transfer.") + '</div>');
        button.disabled = false;
        button.textContent = "Save Receive";
      }
    }

    function openReceiveSuccessDialog(order) {
      actionDialog.hidden = false;
      actionDialog.setAttribute("aria-hidden", "false");
      actionDialog.innerHTML = [
        '<section class="transfer-action-card transfer-action-success" role="dialog" aria-modal="true" aria-labelledby="receive-success-title">',
          '<div class="transfer-action-header">',
            '<h3 id="receive-success-title">Inspection Saved</h3>',
            '<button class="transfer-action-close" type="button" data-close-transfer-action aria-label="Close success message">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<p>' + (Number(order.damagedQuantity || order.damaged_quantity || 0) + Number(order.missingQuantity || order.missing_quantity || 0) > 0
              ? 'Receiving inspection saved. Issues are quarantined and pending owner resolution.'
              : 'Transfer items received successfully.') + '</p>',
            Number(order.autoRegisteredItems || 0) > 0 ? '<p>Item automatically added to your branch inventory.</p>' : '',
            '<div class="transfer-action-summary">' + escapeHtml(order.statusLabel || statusLabel(order.status)) + '</div>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="primary-button" type="button" data-close-transfer-action>OK</button>',
          '</div>',
        '</section>'
      ].join("");
      const okButton = actionDialog.querySelector("[data-close-transfer-action]");
      if (okButton) okButton.focus();
    }

    function openRejectTransferDialog(button) {
      const transferId = activeDetailsOrder && (activeDetailsOrder.id || activeDetailsOrder.transfer_id);
      if (!transferId) return;
      if (!canReceiveOrder(activeDetailsOrder) || !transferReceiveState(activeDetailsOrder).editable) {
        detailsBody.insertAdjacentHTML("afterbegin", '<div class="transfer-detail-alert">This transfer cannot be rejected from its current status.</div>');
        return;
      }
      const destination = activeDetailsOrder.destinationBranch || activeDetailsOrder.destination_store_name || "the destination branch";
      actionDialog.hidden = false;
      actionDialog.setAttribute("aria-hidden", "false");
      actionDialog.innerHTML = [
        '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="reject-transfer-title">',
          '<div class="transfer-action-header">',
            '<h3 id="reject-transfer-title">Reject Transfer</h3>',
            '<button class="transfer-action-close" type="button" data-close-transfer-action aria-label="Close reject transfer">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<p>Reject this transfer for ' + escapeHtml(destination) + '?</p>',
            '<p>Undelivered stock will be restored to the source branch.</p>',
            '<div class="transfer-action-alert" data-reject-transfer-message hidden></div>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="secondary-button" type="button" data-close-transfer-action>Cancel</button>',
            '<button class="transfer-reject-button" type="button" data-confirm-transfer-reject>Reject Transfer</button>',
          '</div>',
        '</section>'
      ].join("");
      const confirmButton = actionDialog.querySelector("[data-confirm-transfer-reject]");
      confirmButton.addEventListener("click", function () {
        rejectActiveTransfer(button, confirmButton);
      });
      confirmButton.focus();
    }

    async function rejectActiveTransfer(button, confirmButton) {
      const transferId = activeDetailsOrder && (activeDetailsOrder.id || activeDetailsOrder.transfer_id);
      if (!transferId) return;
      button.disabled = true;
      button.textContent = "Rejecting...";
      confirmButton.disabled = true;
      confirmButton.textContent = "Rejecting...";
      try {
        await window.SakamotoApi.updateTransferOrderStatus(transferId, "rejected");
        let refreshed = await loadTransferDetails(activeDetailsOrder);
        refreshed = Object.assign({}, activeDetailsOrder, refreshed, { __transferUiKey: transferOrderKey(activeDetailsOrder) });
        activeDetailsOrder = refreshed;
        transferOrders = transferOrders.map(function (order) {
          return transferOrderKey(order) === transferOrderKey(refreshed) ? Object.assign({}, order, refreshed) : order;
        });
        closeTransferActionDialog();
        detailsBody.innerHTML = renderTransferDetails(refreshed, false);
        announceInventoryChange("transfer-rejected", refreshed);
        await loadTransferOrders();
      } catch (error) {
        const message = actionDialog.querySelector("[data-reject-transfer-message]");
        if (message) {
          message.textContent = error.message || "Unable to reject transfer.";
          message.hidden = false;
        }
        button.disabled = false;
        button.textContent = "Reject";
        confirmButton.disabled = false;
        confirmButton.textContent = "Reject Transfer";
      }
    }

    function findTransferOrder(id) {
      return transferOrders.find(function (order) {
        return transferOrderKey(order) === String(id || "");
      });
    }

    function transferOrderKey(order) {
      return String(order.__transferUiKey || order.id || order.transfer_id || order.orderNumber || order.order_number || order.reference || "");
    }

    function transferOrderId(order) {
      const id = Number(order && (order.id || order.transfer_id) || 0);
      return Number.isInteger(id) && id > 0 ? id : "";
    }

    function assignTransferOrderKeys(rows) {
      return (rows || []).map(function (order, index) {
        if (order.__transferUiKey) return order;
        const key = order.id || order.transfer_id || order.orderNumber || order.order_number || order.reference || ("transfer-index-" + index);
        return Object.assign({}, order, { __transferUiKey: String(key) });
      });
    }

    function announceInventoryChange(type, order) {
      const detail = {
        type,
        transferId: order && (order.id || order.transfer_id),
        orderNumber: order && (order.orderNumber || order.order_number || order.reference),
        status: order && (order.status || order.transferStatus || order.transfer_status),
        updatedAt: new Date().toISOString()
      };
      window.dispatchEvent(new CustomEvent("sakamoto:inventory-updated", { detail }));
      try {
        window.localStorage.setItem("sakamotoInventoryUpdatedAt", detail.updatedAt);
      } catch (error) {}
    }

    function populateFilters() {
      const selectedStatus = statusFilter.value;
      const selectedSource = sourceBranchFilter.value;
      const selectedDestination = destinationBranchFilter.value;
      const selectedCreator = createdByFilter.value;

      const dataStatuses = uniqueSortedLabels(transferOrders.map(function (row) {
        return normalizeStatus(row.status);
      }), ["All Status"]).filter(Boolean);
      const extraStatuses = dataStatuses.filter(function (status) {
        return !STATUS_OPTIONS.some(function (option) { return option.value === status; });
      });
      statusFilter.innerHTML = '<option value="">All Status</option>' +
        uniqueStatusOptions(STATUS_OPTIONS).map(function (option) {
          return '<option value="' + escapeHtml(option.value) + '">' + escapeHtml(option.label) + '</option>';
        }).join("") +
        extraStatuses.map(function (status) {
          return '<option value="' + escapeHtml(status) + '">' + escapeHtml(statusLabel(status)) + '</option>';
        }).join("");

      const storeOptions = stores.map(function (store) {
        return '<option value="' + escapeHtml(store.value) + '">' + escapeHtml(store.label) + '</option>';
      }).join("");
      sourceBranchFilter.innerHTML = '<option value="">Source Branch</option>' + storeOptions;
      destinationBranchFilter.innerHTML = '<option value="">Destination Branch</option>' + storeOptions;

      createdByFilter.innerHTML = '<option value="">Created By</option>' + uniqueSortedLabels(transferOrders.map(function (row) {
        return row.createdBy || "System";
      }), ["Created By"]).map(function (creator) {
        return '<option value="' + escapeHtml(normalizeLabel(creator)) + '">' + escapeHtml(creator) + '</option>';
      }).join("");

      restoreSelectValue(statusFilter, selectedStatus);
      restoreSelectValue(sourceBranchFilter, selectedSource);
      restoreSelectValue(destinationBranchFilter, selectedDestination);
      restoreSelectValue(createdByFilter, selectedCreator);
      refreshFilterControls();
    }

    function refreshFilterControls() {
      window.setTimeout(function () {
        if (typeof window.SakamotoResizeFilterSelects === "function") {
          window.SakamotoResizeFilterSelects(page);
        }
      }, 0);
    }

    function filterSelectMarkup(id, ariaLabel, iconPaths) {
      return [
        '<label class="filter-control" for="' + id + '">',
          '<svg viewBox="0 0 24 24">' + iconPaths + '</svg>',
      '<select class="filter-select" id="' + id + '" aria-label="' + ariaLabel + '"></select>',
        '</label>'
      ].join("");
    }

    function storesFromTransferOrders(rows) {
      return (rows || []).reduce(function (list, row) {
        if (row.sourceBranch || row.sourceBranchId) list.push({ id: row.sourceBranchId, name: row.sourceBranch });
        if (row.destinationBranch || row.destinationBranchId) list.push({ id: row.destinationBranchId, name: row.destinationBranch });
        return list;
      }, []);
    }

    function uniqueStores(values) {
      const seen = new Set();
      return (values || []).map(function (store) {
        const id = String(store.id || "");
        const name = String(store.name || "").trim();
        const value = id || normalizeLabel(name);
        return name ? { value, label: name } : null;
      }).filter(function (store) {
        const key = normalizeLabel(store && store.label);
        if (!store || !key || key === "all branches" || key === "all branch" || key === "source branch" || key === "destination branch" || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort(function (a, b) {
        return a.label.localeCompare(b.label);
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

    function statusClass(value) {
      return String(value || "created").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "created";
    }

    function normalizeStatus(value) {
      const normalized = String(value || "pending_approval").trim().toLowerCase().replace(/[-\s]+/g, "_");
      const option = STATUS_OPTIONS.find(function (item) {
        return item.aliases.includes(normalized) || item.value === normalized;
      });
      return option ? option.value : normalized;
    }

    function statusLabel(value) {
      const status = normalizeStatus(value);
      if (status === "created") return "Completed";
      if (status === "pending_approval") return "Pending";
      if (status === "approved") return "In Transit";
      if (status === "partially_received") return "Partially Received";
      if (status === "completed_with_issues") return "Completed with Issues";
      if (status === "resolved") return "Issues Resolved";
      return status.split("_").map(function (part) {
        return part ? part.charAt(0).toUpperCase() + part.slice(1) : "";
      }).join(" ") || "Pending Approval";
    }

    function canReceiveOrder(order) {
      if (!order || !["approved", "partially_received"].includes(transferStatus(order))) return false;
      const accessRole = String(order.accessRole || order.access_role || "").toLowerCase();
      if (hasAllBranchAccess(currentUser)) return true;
      if (truthyValue(order.canReceive) || truthyValue(order.can_receive)) return true;
      if (accessRole === "receiving" || accessRole === "admin") return true;

      const storeIds = userBranchIds(currentUser);
      const destinationId = Number(order.destinationBranchId || order.destination_store_id || order.destinationBranchId || order.destination_branch_id);
      if (destinationId && storeIds.includes(destinationId)) return true;

      const destinationName = normalizeLabel(order.destinationBranch || order.destination_store || order.destinationBranchName || order.destination_store_name);
      const sourceName = normalizeLabel(order.sourceBranch || order.source_store || order.sourceBranchName || order.source_store_name);
      const userBranchNames = userBranchNames(currentUser);
      if (destinationName && userBranchNames.includes(destinationName)) return true;
      if (accessRole === "sending") return false;
      if (sourceName && userBranchNames.includes(sourceName)) return false;
      return false;
    }

    function canCancelTransferOrder(order) {
      if (!order) return false;
      const status = transferStatus(order);
      if (!["draft", "pending_approval", "approved"].includes(status)) return false;
      if (Number(order.receivedQuantity || order.received_quantity || 0) > 0) return false;
      if (Number(order.damagedQuantity || order.damaged_quantity || 0) > 0) return false;
      if (Number(order.missingQuantity || order.missing_quantity || 0) > 0) return false;
      if (hasAllBranchAccess(currentUser)) return true;
      const storeIds = userBranchIds(currentUser);
      if (!storeIds.length) return false;
      const sourceId = Number(order.sourceBranchId || order.source_store_id || order.sourceBranchId || order.source_branch_id);
      const destinationId = Number(order.destinationBranchId || order.destination_store_id || order.destinationBranchId || order.destination_branch_id);
      return storeIds.includes(sourceId) || storeIds.includes(destinationId);
    }

    function isClosedTransfer(order) {
      return ["draft", "completed", "completed_with_issues", "resolved", "rejected", "cancelled"].includes(transferStatus(order));
    }

    function isReceivableStatus(order) {
      return ["approved", "partially_received"].includes(transferStatus(order));
    }

    function transferReceiveState(order) {
      const status = transferStatus(order);
      const remaining = hasRemainingQuantity(order);
      return {
        status,
        remaining,
        editable: (status === "approved" || status === "partially_received") && remaining,
        readonly: status === "completed" || status === "completed_with_issues" || status === "resolved" || status === "rejected" || status === "cancelled" || status === "draft" || !remaining
      };
    }

    function transferStatus(order) {
      if (!order) return "pending_approval";
      return normalizeStatus(order.status || order.transferStatus || order.transfer_status || order.statusLabel || order.status_label);
    }

    function hasRemainingQuantity(order) {
      const items = transferItems(order);
      if (items.length) {
        return items.some(function (item) {
          const ordered = Number(item.quantity || item.transferQuantity || item.transfer_quantity || 0);
          const received = Number(item.receivedQuantity || item.received_quantity || 0);
          const damaged = Number(item.damagedQuantity || item.damaged_quantity || 0);
          const missing = Number(item.missingQuantity || item.missing_quantity || 0);
          return Math.max(0, Number(item.remainingQuantity || item.remaining_quantity || (ordered - received - damaged - missing))) > 0;
        });
      }
      const total = Number(order && (order.totalQuantity || order.total_quantity || 0));
      const received = Number(order && (order.receivedQuantity || order.received_quantity || 0));
      const damaged = Number(order && (order.damagedQuantity || order.damaged_quantity || 0));
      const missing = Number(order && (order.missingQuantity || order.missing_quantity || 0));
      return total <= 0 || received + damaged + missing < total;
    }

    function userBranchIds(user) {
      const rawIds = user.accessibleBranches || user.accessible_branches || user.storeIds || user.store_ids || user.branchIds || user.branch_ids || [];
      const ids = Array.isArray(rawIds) ? rawIds.slice() : String(rawIds || "").split(",");
      const singleBranchId = user.branchId || user.branch_id || user.storeId || user.store_id;
      if (singleBranchId) ids.push(singleBranchId);
      return Array.from(new Set(ids.map(Number).filter(Boolean)));
    }

    function userBranchNames(user) {
      const rawNames = user.accessibleBranchNames || user.accessible_branch_names || user.storeNames || user.store_names || user.branchNames || user.branch_names || [];
      const names = Array.isArray(rawNames) ? rawNames.slice() : String(rawNames || "").split(",");
      [
        user.branchName,
        user.branch_name,
        user.storeName,
        user.store_name,
        user.assignedBranch,
        user.assigned_branch
      ].forEach(function (name) {
        if (name) names.push(name);
      });
      return Array.from(new Set(names.map(normalizeLabel).filter(Boolean)));
    }

    function truthyValue(value) {
      return value === true || value === 1 || String(value).toLowerCase() === "true" || String(value) === "1";
    }

    function visibleTransferOrders(rows) {
      return rows || [];
    }

    function emptyTransferMessage() {
      const role = String(currentUser.role || "").toLowerCase();
      if (role !== "manager") return "No transfer orders found.";
      const stores = userBranchIds(currentUser);
      if (!stores.length && !hasAllBranchAccess(currentUser)) {
        return "No transfer orders found. This manager session has no branch assigned; log out and log back in after branch access is assigned.";
      }
      return "No transfer orders found for this manager branch.";
    }

    function filterAllowedStores(rows) {
      if (hasAllBranchAccess(currentUser)) return rows || [];
      const storeIds = userBranchIds(currentUser);
      if (!storeIds.length) return [];
      return (rows || []).filter(function (store) {
        return storeIds.includes(Number(store.id));
      });
    }

    function syncTransferOrderCreationAccess(accessibleStores) {
      const branchIds = new Set((accessibleStores || []).map(function (store) {
        return Number(store && store.id);
      }).filter(function (id) {
        return Number.isInteger(id) && id > 0;
      }));
      if (branchIds.size < 2) {
        if (addTransferButton) addTransferButton.remove();
        addTransferButton = null;
        return;
      }
      if (addTransferButton) return;

      addTransferButton = document.createElement("button");
      addTransferButton.className = "primary-button system-add-button add-transfer-button";
      addTransferButton.type = "button";
      addTransferButton.textContent = "Add Transfer Order";
      addTransferButton.addEventListener("click", function () {
        window.location.href = "add-transfer-order.html";
      });
      transferToolbarActions.insertBefore(addTransferButton, transferSearchField);
    }

    function isHiddenBranchFilter(select) {
      return Boolean(select && (
        select.hidden ||
        select.dataset.singleBranchHidden === "true" ||
        select.closest("[data-single-branch-hidden='true']") ||
        select.closest(".filter-control, .system-select-control, .system-select-wrapper") &&
          select.closest(".filter-control, .system-select-control, .system-select-wrapper").dataset.singleBranchHidden === "true"
      ));
    }

    function readCurrentUser() {
      try {
        return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
      } catch (error) {
        return {};
      }
    }

    async function hydrateCurrentUserFromSession() {
      try {
        const response = await fetch("/api/auth/session-status", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" }
        });
        const status = await response.json().catch(function () { return {}; });
        if (!response.ok || !status.authenticated || !status.user) return;
        currentUser = Object.assign({}, currentUser, status.user);
        persistCurrentUser(currentUser);
      } catch (error) {}
    }

    function persistCurrentUser(user) {
      const value = JSON.stringify(user || {});
      ["localStorage", "sessionStorage"].forEach(function (storageName) {
        try {
          const storage = window[storageName];
          if (!storage || (!storage.getItem("sakamotoAuthToken") && !storage.getItem("sakamotoUser"))) return;
          storage.setItem("sakamotoUser", value);
        } catch (error) {}
      });
    }

    function hasAllBranchAccess(user) {
      const role = String(user && user.role || "").toLowerCase();
      if (role === "admin") return true;
      return [
        user && user.availableAllStores,
        user && user.available_all_branches,
        user && user.allBranchAccess,
        user && user.all_branch_access
      ].some(truthyValue);
    }

    function uniqueSorted(values) {
      return uniqueSortedLabels(values);
    }

    function uniqueSortedLabels(values, reservedLabels) {
      const seen = new Set((reservedLabels || []).map(normalizeLabel));
      return (values || []).map(function (value) {
        return String(value || "").trim();
      }).filter(function (value) {
        const key = normalizeLabel(value);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort(function (a, b) {
        return a.localeCompare(b);
      });
    }

    function uniqueStatusOptions(options) {
      const seen = new Set([""]);
      return (options || []).filter(function (option) {
        const value = String(option.value || "").trim();
        if (!value || seen.has(value)) return false;
        seen.add(value);
        return true;
      });
    }

    function restoreSelectValue(select, value) {
      if (Array.from(select.options).some(function (option) { return option.value === value; })) {
        select.value = value;
      }
    }

    function normalizeLabel(value) {
      return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      waitForTransferPage(initTransferOrdersPage);
    });
  } else {
    waitForTransferPage(initTransferOrdersPage);
  }
})();
