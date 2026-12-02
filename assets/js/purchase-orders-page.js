(function () {
  const STATUS_OPTIONS = [
    { value: "draft", label: "Draft", aliases: ["draft"] },
    { value: "pending", label: "Pending", aliases: ["pending", "created"] },
    { value: "approved", label: "Approved", aliases: ["approved"] },
    { value: "partially_received", label: "Partially Received", aliases: ["partially_received", "partial", "partially received"] },
    { value: "received", label: "Received", aliases: ["received"] },
    { value: "completed_missing", label: "Completed (Missing Reported)", aliases: ["completed_missing", "completed missing reported"] },
    { value: "completed_refunded", label: "Completed (Refunded)", aliases: ["completed_refunded", "completed refunded"] },
    { value: "completed_resolved", label: "Completed (Resolved)", aliases: ["completed_resolved", "completed resolved"] },
    { value: "cancelled", label: "Cancelled", aliases: ["cancelled", "canceled"] }
  ];

  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || page.dataset.purchaseOrdersPageReady === "true") return;
    page.dataset.purchaseOrdersPageReady = "true";

    let allPurchaseOrders = [];
    let suppliers = [];
    let stores = [];
    let currentPage = 1;
    let searchQuery = "";
    const currentUser = readCurrentUser();

    page.innerHTML = `
      <section class="po-page" aria-label="Purchase orders">
        <div class="page-toolbar">
          <div class="page-title">
            <h1>Purchase Orders</h1>
          </div>
        </div>
        <div class="history-filters po-filters-bar">
          <div class="filter-group po-filters" aria-label="Purchase order filters">
            <div class="date-range">
              <div class="date-picker">
                <button class="date-range-button" type="button" aria-label="Open date range filter" aria-expanded="false">
                  <svg viewBox="0 0 24 24"><path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M3 10h18"></path><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z"></path></svg>
                  <span data-date-label>All dates</span>
                </button>
                <div class="date-popover" aria-label="Select date range">
                  <div class="date-grid">
                    <div class="input-field">
                      <label for="po-start-date">Start date</label>
                      <input id="po-start-date" type="date" aria-label="Purchase order start date">
                    </div>
                    <div class="input-field">
                      <label for="po-end-date">End date</label>
                      <input id="po-end-date" type="date" aria-label="Purchase order end date">
                    </div>
                  </div>
                  <div class="date-actions">
                    <button class="cancel-date" type="button">Cancel</button>
                    <button class="apply-date" type="button">Apply</button>
                  </div>
                </div>
              </div>
            </div>
            <label class="filter-control" for="po-store-filter">
              <svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
              <select class="filter-select" id="po-store-filter" aria-label="Filter purchase orders by branch"></select>
            </label>
            <label class="filter-control" for="po-status-filter">
              <svg viewBox="0 0 24 24"><path d="M4 7h16"></path><path d="M7 12h10"></path><path d="M10 17h4"></path></svg>
              <select class="filter-select" id="po-status-filter" aria-label="Filter purchase orders by status"></select>
            </label>
            <label class="filter-control" for="po-supplier-filter">
              <svg viewBox="0 0 24 24"><path d="M20 7 12 3 4 7l8 4 8-4z"></path><path d="M4 7v10l8 4 8-4V7"></path></svg>
              <select class="filter-select" id="po-supplier-filter" aria-label="Filter purchase orders by supplier"></select>
            </label>
          </div>
        </div>

        <div data-po-content></div>
      </section>
    `;

    const poPage = page.querySelector(".po-page");
    const content = page.querySelector("[data-po-content]");
    const filtersBar = page.querySelector(".po-filters-bar");
    const filterGroup = page.querySelector(".po-filters");
    const dateRange = page.querySelector(".date-range");
    const filterControls = Array.from(page.querySelectorAll(".po-filters > .filter-control"));
    const statusFilter = page.querySelector("#po-status-filter");
    const supplierFilter = page.querySelector("#po-supplier-filter");
    const storeFilter = page.querySelector("#po-store-filter");
    const datePicker = page.querySelector(".date-picker");
    const dateRangeButton = page.querySelector(".date-range-button");
    const dateLabel = page.querySelector("[data-date-label]");
    const startDateInput = page.querySelector("#po-start-date");
    const endDateInput = page.querySelector("#po-end-date");
    const defaultDateRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    startDateInput.value = defaultDateRange[0];
    endDateInput.value = defaultDateRange[1];
    updateDateLabel();

    function syncTabletFlow() {
      const isTablet = window.matchMedia("(min-width: 761px) and (max-width: 960px)").matches;
      [poPage, filtersBar, filterGroup, content].forEach(function (element) {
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
        poPage.style.setProperty("display", "flex", "important");
        poPage.style.setProperty("flex-direction", "column", "important");
        poPage.style.setProperty("justify-content", "flex-start", "important");
        poPage.style.setProperty("align-items", "stretch", "important");
        poPage.style.setProperty("gap", "14px", "important");
        filtersBar.style.setProperty("width", "100%", "important");
        content.style.setProperty("width", "100%", "important");

        filtersBar.style.setProperty("display", "flex", "important");
        filtersBar.style.setProperty("flex-flow", "row wrap", "important");
        filtersBar.style.setProperty("align-items", "flex-start", "important");
        filtersBar.style.setProperty("gap", "12px", "important");

        filterGroup.style.setProperty("display", "flex", "important");
        filterGroup.style.setProperty("flex-flow", "row wrap", "important");
        filterGroup.style.setProperty("align-items", "center", "important");
        filterGroup.style.setProperty("justify-content", "flex-start", "important");
        filterGroup.style.setProperty("gap", "12px", "important");
        filterGroup.style.setProperty("flex", "0 0 100%", "important");
        filterGroup.style.setProperty("width", "100%", "important");
        filterGroup.style.setProperty("min-width", "0", "important");
        filterGroup.style.setProperty("max-width", "100%", "important");

        dateRange.style.setProperty("flex", "0 0 auto", "important");
        dateRange.style.setProperty("width", "auto", "important");
        dateRange.style.setProperty("min-width", "0", "important");
        dateRange.style.setProperty("max-width", "100%", "important");
        dateRangeButton.style.setProperty("flex", "0 0 auto", "important");
        dateRangeButton.style.setProperty("box-sizing", "border-box", "important");
        dateRangeButton.style.setProperty("width", "max-content", "important");
        dateRangeButton.style.setProperty("min-width", "240px", "important");
        dateRangeButton.style.setProperty("max-width", "min(300px, 100%)", "important");
        dateRangeButton.style.setProperty("gap", "8px", "important");
        dateRangeButton.style.setProperty("padding-left", "10px", "important");
        dateRangeButton.style.setProperty("padding-right", "10px", "important");

        filterControls.forEach(function (control) {
          control.style.setProperty("flex", "0 0 auto", "important");
          control.style.setProperty("box-sizing", "border-box", "important");
          control.style.setProperty("width", "fit-content", "important");
          control.style.setProperty("min-width", "112px", "important");
          control.style.setProperty("max-width", "min(240px, 100%)", "important");
          control.style.setProperty("gap", "8px", "important");
          control.style.setProperty("padding-left", "10px", "important");
          control.style.setProperty("padding-right", "10px", "important");
          const select = control.querySelector("select");
          if (select) {
            select.style.setProperty("width", "auto", "important");
            select.style.setProperty("min-width", "0", "important");
            select.style.setProperty("max-width", "190px", "important");
          }
        });
      } else {
        ["display", "flex-direction", "justify-content", "align-items", "gap"].forEach(function (property) {
          poPage.style.removeProperty(property);
        });
        filtersBar.style.removeProperty("width");
        content.style.removeProperty("width");
        ["display", "flex-flow", "align-items", "gap"].forEach(function (property) {
          filtersBar.style.removeProperty(property);
        });
        ["display", "flex-flow", "align-items", "justify-content", "gap", "flex", "width", "min-width", "max-width"].forEach(function (property) {
          filterGroup.style.removeProperty(property);
        });
        ["flex", "width", "min-width", "max-width"].forEach(function (property) {
          dateRange.style.removeProperty(property);
        });
        ["flex", "box-sizing", "width", "min-width", "max-width", "gap", "padding-left", "padding-right"].forEach(function (property) {
          dateRangeButton.style.removeProperty(property);
        });
        filterControls.forEach(function (control) {
          ["flex", "box-sizing", "width", "min-width", "max-width", "gap", "padding-left", "padding-right"].forEach(function (property) {
            control.style.removeProperty(property);
          });
          const select = control.querySelector("select");
          if (select) ["width", "min-width", "max-width"].forEach(function (property) { select.style.removeProperty(property); });
        });
        resizeFilterControls();
      }
    }

    syncTabletFlow();
    window.addEventListener("resize", syncTabletFlow);

    [statusFilter, supplierFilter, storeFilter].forEach(function (control) {
      control.addEventListener("change", function () {
        currentPage = 1;
        renderTable();
        resizeFilterControls();
      });
    });

    dateRangeButton.addEventListener("click", function () {
      const isOpen = datePicker.classList.toggle("open");
      dateRangeButton.setAttribute("aria-expanded", String(isOpen));
    });

    page.querySelector(".cancel-date").addEventListener("click", closeDatePicker);
    page.querySelector(".apply-date").addEventListener("click", function () {
      currentPage = 1;
      updateDateLabel();
      closeDatePicker();
      renderTable();
    });

    document.addEventListener("click", function (event) {
      if (!datePicker.contains(event.target)) closeDatePicker();
    });

    loadPageData();

    async function loadPageData() {
      content.innerHTML = `
        <section class="empty-panel" aria-label="Loading purchase orders">
          <div class="empty-content">
            <h2>Loading purchase orders...</h2>
            <p>Please wait while purchase orders are loaded.</p>
          </div>
        </section>
      `;

      try {
        const results = await Promise.all([
          window.SakamotoApi.getPurchaseOrders(),
          window.SakamotoApi.getSuppliers().catch(function () { return { suppliers: [] }; }),
          window.SakamotoApi.getStores().catch(function () { return { stores: [] }; })
        ]);
        allPurchaseOrders = filterAllowedPurchaseOrders(results[0].purchaseOrders || []).filter(function (order) {
          return statusOptionFor(order.status);
        });
        suppliers = results[1].suppliers || [];
        stores = filterAllowedStores(results[2].stores || []);
        populateFilters();
        renderTable();
      } catch (error) {
        content.innerHTML = `
          <section class="empty-panel" aria-label="Purchase order loading error">
            <div class="empty-content">
              <h2>Unable to load purchase orders.</h2>
              <p>${escapeHtml(error.message)}</p>
              <button class="primary-button retry-button" type="button">Try Again</button>
            </div>
          </section>
        `;
        content.querySelector(".retry-button").addEventListener("click", loadPageData);
      }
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

    function populateFilters() {
      const selectedStatus = statusFilter.value;
      const selectedSupplier = supplierFilter.value;
      const selectedBranch = storeFilter.value;

      const statusOptions = uniqueStatusOptions(STATUS_OPTIONS);
      statusFilter.innerHTML = '<option value="">All Status</option>' + statusOptions.map(function (option) {
        return '<option value="' + escapeHtml(option.value) + '">' + escapeHtml(option.label) + '</option>';
      }).join("");

      const supplierNames = uniqueSortedLabels(suppliers.map(function (supplier) {
        return supplier.name;
      }).concat(allPurchaseOrders.map(function (order) {
        return order.supplierName;
      })), ["All Suppliers"]);
      supplierFilter.innerHTML = '<option value="">All Suppliers</option>' + supplierNames.map(function (supplier) {
        return '<option value="' + escapeHtml(normalizeLabel(supplier)) + '">' + escapeHtml(supplier) + '</option>';
      }).join("");

      const storeRecords = uniqueStores(stores);
      const fallbackBranchNames = uniqueSortedLabels(allPurchaseOrders.map(function (order) {
        return order.storeName;
      }), ["All Branches"]);
      const storeOptions = storeRecords.length
        ? storeRecords.map(function (store) { return { value: String(store.id), label: store.name, name: store.name }; })
        : fallbackBranchNames.map(function (store) { return { value: normalizeLabel(store), label: store, name: store }; });

      storeFilter.innerHTML = (canShowAllStoresOption(storeOptions) ? '<option value="">All Branches</option>' : "") + storeOptions.map(function (store) {
        return '<option value="' + escapeHtml(store.value) + '" data-store-name="' + escapeHtml(store.name) + '">' + escapeHtml(store.label) + '</option>';
      }).join("");
      if (!canShowAllStoresOption(storeOptions) && storeOptions[0]) {
        storeFilter.value = String(storeOptions[0].value);
      }
      restoreSelectValue(statusFilter, selectedStatus);
      restoreSelectValue(supplierFilter, selectedSupplier);
      if (Array.from(storeFilter.options).some(function (option) { return option.value === selectedBranch; })) {
        storeFilter.value = selectedBranch;
      }
      resizeFilterControls();
    }

    function resizeFilterControls() {
      window.setTimeout(function () {
        if (window.SakamotoResizeFilterSelects) {
          window.SakamotoResizeFilterSelects(page);
        }
        if (window.matchMedia("(min-width: 761px) and (max-width: 960px)").matches) {
          syncTabletFlow();
        }
      }, 0);
    }

    function renderTable() {
      const filteredOrders = filteredPurchaseOrders();
      const rowsPerPage = Number(page.querySelector(".rows-select")?.value || 10);
      const totalPages = Math.max(1, Math.ceil(filteredOrders.length / rowsPerPage));
      currentPage = Math.min(Math.max(1, currentPage), totalPages);
      const visibleOrders = filteredOrders.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

      content.innerHTML = `
        <section class="panel" aria-label="Purchase order list">
          <div class="panel-header">
            <div class="po-title-group">
              <h2>All Purchase Orders</h2>
              <div class="table-count">${filteredOrders.length} purchase order${filteredOrders.length === 1 ? "" : "s"}</div>
            </div>
            <div class="table-header-actions" aria-label="Purchase order actions">
              <button class="primary-button system-add-button add-po-button" type="button">Add Purchase Order</button>
              <label class="search-field" for="purchase-order-search">
                <svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="purchase-order-search" type="search" placeholder="Search purchase orders" value="${escapeHtml(searchQuery)}">
              </label>
            </div>
          </div>
          <div class="table-wrap keep-table-wrap">
            <table class="po-table keep-table">
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Created By</th>
                  <th>Role</th>
                  <th>Supplier</th>
                  <th>Branch</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Order Date</th>
                  <th>Expected Delivery</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${visibleOrders.length ? visibleOrders.map(function (order) {
                  const statusInfo = purchaseOrderStatusInfo(order);
                  return `
                    <tr class="po-row" data-order-id="${escapeHtml(order.id)}" tabindex="0" aria-label="View ${escapeHtml(order.orderNumber)}">
                      <td data-label="PO Number">${escapeHtml(order.orderNumber)}</td>
                      <td data-label="Created By">${escapeHtml(creatorName(order))}</td>
                      <td data-label="Role">${escapeHtml(creatorRole(order) || "-")}</td>
                      <td data-label="Supplier">${escapeHtml(order.supplierName || "-")}</td>
                      <td data-label="Branch">${escapeHtml(order.storeName || "-")}</td>
                      <td data-label="Items">${escapeHtml(order.itemCount)}</td>
                      <td data-label="Total">${formatPeso(order.totalAmount)}</td>
                      <td data-label="Order Date">${formatDate(order.orderDate)}</td>
                      <td data-label="Expected Delivery">${formatDate(expectedDeliveryDateFor(order))}</td>
                      <td data-label="Status">
                        <div class="po-status-cell">
                          <span class="status-pill ${escapeHtml(statusInfo.value)}">${escapeHtml(statusInfo.badgeLabel)}</span>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join("") : '<tr class="empty-row"><td colspan="10">No matching purchase orders.</td></tr>'}
              </tbody>
            </table>
          </div>
          <div class="table-footer">
            <div class="pager">
              <button class="previous-page" type="button" aria-label="Previous page"${!filteredOrders.length || currentPage <= 1 ? " disabled" : ""}>Previous</button>
              <button class="next-page" type="button" aria-label="Next page"${!filteredOrders.length || currentPage >= totalPages ? " disabled" : ""}>Next</button>
              <span>Page:</span>
              <input class="small-input page-input" type="text" inputmode="numeric" value="${currentPage}" aria-label="Current page">
              <span data-total-pages>of ${totalPages}</span>
            </div>
            <div class="rows-control">
              <span>Rows per page:</span>
              <select class="rows-select" aria-label="Rows per page"${!filteredOrders.length ? " disabled" : ""}>
                <option${rowsPerPage === 10 ? " selected" : ""}>10</option>
                <option${rowsPerPage === 25 ? " selected" : ""}>25</option>
                <option${rowsPerPage === 50 ? " selected" : ""}>50</option>
                <option${rowsPerPage === 100 ? " selected" : ""}>100</option>
              </select>
            </div>
          </div>
        </section>
      `;

      content.querySelector(".previous-page").addEventListener("click", function () {
        currentPage = Math.max(1, currentPage - 1);
        renderTable();
      });
      content.querySelector(".next-page").addEventListener("click", function () {
        currentPage = Math.min(totalPages, currentPage + 1);
        renderTable();
      });
      content.querySelector(".page-input").addEventListener("change", function (event) {
        currentPage = Number.parseInt(event.target.value, 10) || 1;
        renderTable();
      });
      content.querySelector(".rows-select").addEventListener("change", function () {
        currentPage = 1;
        renderTable();
      });
      content.querySelector(".add-po-button").addEventListener("click", function () {
        window.location.href = "add-purchase-order.html";
      });
      const renderedSearchInput = content.querySelector("#purchase-order-search");
      if (renderedSearchInput) {
        renderedSearchInput.addEventListener("input", function () {
          searchQuery = renderedSearchInput.value;
          currentPage = 1;
          renderTable();
          const refreshedSearchInput = content.querySelector("#purchase-order-search");
          if (refreshedSearchInput) {
            refreshedSearchInput.focus();
            refreshedSearchInput.setSelectionRange(refreshedSearchInput.value.length, refreshedSearchInput.value.length);
          }
        });
      }
      content.querySelectorAll(".po-row").forEach(function (row) {
        row.addEventListener("click", function () {
          window.location.href = "purchase-order-details.html?id=" + encodeURIComponent(row.dataset.orderId);
        });
        row.addEventListener("keydown", function (event) {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          window.location.href = "purchase-order-details.html?id=" + encodeURIComponent(row.dataset.orderId);
        });
      });
    }

    function filteredPurchaseOrders() {
      const selectedStatus = statusFilter.value;
      const selectedSupplier = supplierFilter.value;
      const selectedBranch = storeFilter.value;
      const selectedBranchName = selectedBranch ? storeFilter.selectedOptions[0]?.dataset.storeName || "" : "";
      const startDate = startDateInput.value;
      const endDate = endDateInput.value;
      const query = searchQuery.trim().toLowerCase();

      return allPurchaseOrders.filter(function (order) {
        const statusOption = statusOptionFor(order.status);
        const statusInfo = purchaseOrderStatusInfo(order);
        const orderDate = window.SakamotoReportDateRangePicker.toInputDate(order.orderDate || order.createdAt);
        const searchable = [
          order.orderNumber,
          creatorName(order),
          creatorRole(order),
          order.supplierName,
          statusInfo.label,
          statusInfo.badgeLabel,
          "received " + statusInfo.received + " of " + statusInfo.total,
          order.storeName,
          order.itemCount,
          formatPeso(order.totalAmount),
          formatDate(order.orderDate),
          formatDate(expectedDeliveryDateFor(order))
        ].join(" ").toLowerCase();

        const matchesStatus = !selectedStatus || statusInfo.value === selectedStatus;
        const matchesSupplier = !selectedSupplier || normalizeLabel(order.supplierName) === selectedSupplier;
        const matchesBranch = !selectedBranch ||
          String(order.storeId || "") === selectedBranch ||
          normalizeLabel(order.storeName) === normalizeLabel(selectedBranchName || selectedBranch);
        const matchesStart = !startDate || (orderDate && orderDate >= startDate);
        const matchesEnd = !endDate || (orderDate && orderDate <= endDate);
        const matchesSearch = !query || searchable.includes(query);

        return matchesStatus && matchesSupplier && matchesBranch && matchesStart && matchesEnd && matchesSearch;
      });
    }

    function statusOptionFor(status) {
      const normalized = normalizeLabel(status).replace(/-/g, "_");
      return STATUS_OPTIONS.find(function (option) {
        return option.aliases.includes(normalized);
      }) || null;
    }

    function purchaseOrderStatusInfo(order) {
      const total = Math.max(0, Number(order.totalQuantity ?? order.quantity ?? 0));
      const received = Math.max(0, Number(order.receivedQuantity ?? order.totalReceived ?? 0));
      if (order.status === "cancelled") {
        return {
          value: "cancelled",
          label: "Cancelled",
          badgeLabel: "Cancelled",
          received,
          total
        };
      }
      if (order.status === "draft") {
        return {
          value: "draft",
          label: "Draft",
          badgeLabel: "Draft",
          received,
          total
        };
      }
      if (order.status === "completed_refunded") {
        return {
          value: "completed_refunded",
          label: "Completed (Refunded)",
          badgeLabel: "Completed (Refunded)",
          received,
          total
        };
      }
      if (order.status === "completed_missing") {
        return {
          value: "completed_missing",
          label: "Completed (Missing Reported)",
          badgeLabel: "Completed (Missing Reported)",
          received,
          total
        };
      }
      if (order.status === "completed_resolved") {
        return {
          value: "completed_resolved",
          label: "Completed (Resolved)",
          badgeLabel: "Completed (Resolved)",
          received,
          total
        };
      }
      if (total > 0 && received >= total) {
        return {
          value: "received",
          label: "Received",
          badgeLabel: "Received",
          received,
          total
        };
      }
      if (received > 0) {
        return {
          value: "partially_received",
          label: "Partially Received",
          badgeLabel: "Partially Received (" + received + "/" + total + ")",
          received,
          total
        };
      }
      return {
        value: "pending",
        label: "Pending",
        badgeLabel: "Pending",
        received,
        total
      };
    }

    function creatorName(order) {
      return String(order && (order.createdBy?.name || order.createdByName || order.creator?.name) || "").trim() || "Unknown";
    }

    function creatorRole(order) {
      return String(order && (order.createdBy?.role || order.createdByRole || order.creator?.role) || "").trim();
    }

    function uniqueStores(values) {
      const seen = new Set();
      return (values || []).map(function (store) {
        return {
          id: store.id,
          name: String(store.name || "").trim()
        };
      }).filter(function (store) {
        const name = String(store.name || "").trim();
        const key = normalizeLabel(name);
        if (!name || key === "all branches" || key === "all branch" || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort(function (a, b) {
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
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

    function filterAllowedPurchaseOrders(orders) {
      if (!isBranchRestrictedUser()) return orders || [];
      const allowed = userBranchIds();
      if (!allowed.length) return [];
      return (orders || []).filter(function (order) {
        return allowed.includes(Number(order.storeId || order.store_id));
      });
    }

    function filterAllowedStores(rows) {
      if (!isBranchRestrictedUser()) return rows || [];
      const allowed = userBranchIds();
      if (!allowed.length) return [];
      return (rows || []).filter(function (store) {
        return allowed.includes(Number(store.id));
      });
    }

    function isBranchRestrictedUser() {
      const role = String(currentUser.role || "").toLowerCase();
      return role !== "admin" && ![
        currentUser.availableAllStores,
        currentUser.available_all_branches,
        currentUser.allBranchAccess,
        currentUser.all_branch_access
      ].some(truthyValue);
    }

    function canShowAllStoresOption(storeOptions) {
      return (storeOptions || []).length >= 2;
    }

    function userBranchIds() {
      const ids = []
        .concat(currentUser.assignedBranches || [])
        .concat(currentUser.assigned_branches || [])
        .concat(currentUser.assignedBranchIds || [])
        .concat(currentUser.assigned_store_ids || [])
        .concat(currentUser.accessibleBranches || [])
        .concat(currentUser.accessible_branches || [])
        .concat(currentUser.storeIds || [])
        .concat(currentUser.store_ids || [])
        .concat(currentUser.branchIds || [])
        .concat(currentUser.branch_ids || [])
        .concat([currentUser.activeBranchId, currentUser.active_branch_id, currentUser.branchId, currentUser.branch_id, currentUser.storeId, currentUser.store_id]);
      return Array.from(new Set(ids.reduce(function (values, entry) {
        const id = entry && typeof entry === "object"
          ? entry.id || entry.storeId || entry.store_id || entry.branchId || entry.branch_id
          : entry;
        return values.concat(Array.isArray(id) ? id : String(id || "").split(","));
      }, []).map(Number).filter(function (id) {
        return Number.isInteger(id) && id > 0;
      })));
    }

    function truthyValue(value) {
      return value === true || value === 1 ||
        String(value || "").toLowerCase() === "true" || String(value || "") === "1";
    }

    function readCurrentUser() {
      try {
        return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
      } catch (error) {
        return {};
      }
    }

    function normalizeLabel(value) {
      return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    }

    function formatPeso(value) {
      return "PHP " + Number(value || 0).toFixed(2);
    }

    function formatDate(value) {
      if (!value) return "-";
      return window.SakamotoReportDateRangePicker.formatDate(value) || "-";
    }

    function expectedDeliveryDateFor(order) {
      if (order.expectedDeliveryDate) return order.expectedDeliveryDate;
      if (["received", "completed_missing", "completed_refunded", "completed_resolved"].includes(order.status)) {
        return order.completedAt || null;
      }
      return null;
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
  });
})();
