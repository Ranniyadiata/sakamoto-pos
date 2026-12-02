(function () {
  const STATUS_OPTIONS = [
    ["", "All Status"],
    ["pending", "Pending"],
    ["approved", "Approved"],
    ["rejected", "Rejected"],
    ["in_transit", "In Transit"],
    ["partially_completed", "Partially Completed"],
    ["completed", "Completed"],
    ["cancelled", "Cancelled"]
  ];

  function waitForPage(callback) {
    const page = document.querySelector(".owner-page, .manager-page");
    if (page) return callback(page);
    const observer = new MutationObserver(function () {
      const nextPage = document.querySelector(".owner-page, .manager-page");
      if (!nextPage) return;
      observer.disconnect();
      callback(nextPage);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function init(page) {
    if (!page || page.dataset.transferRequestsReady === "true") return;
    page.dataset.transferRequestsReady = "true";
    page.dataset.databaseConnected = "true";
    let requests = [];

    page.innerHTML = [
      '<section class="transfer-orders-page transfer-requests-page" aria-label="Transfer requests">',
        '<div class="transfer-topbar history-filters po-filters-bar">',
          '<div class="transfer-filters filter-group po-filters" aria-label="Transfer request filters">',
            '<div class="date-range">',
              '<div class="date-picker">',
                '<button class="date-range-button" type="button" aria-label="Open date range filter" aria-expanded="false">',
                  '<svg viewBox="0 0 24 24"><path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M3 10h18"></path><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z"></path></svg>',
                  '<span data-date-label>All dates</span>',
                '</button>',
                '<div class="date-popover transfer-request-date-popover" aria-label="Select date range">',
                  '<div class="quick-ranges" aria-label="Quick date ranges">',
                    '<button class="quick-range" type="button" data-request-range="today">Today</button>',
                    '<button class="quick-range" type="button" data-request-range="yesterday">Yesterday</button>',
                    '<button class="quick-range" type="button" data-request-range="thisWeek">This Week</button>',
                    '<button class="quick-range" type="button" data-request-range="lastWeek">Last Week</button>',
                    '<button class="quick-range" type="button" data-request-range="thisMonth">This Month</button>',
                    '<button class="quick-range" type="button" data-request-range="lastMonth">Last Month</button>',
                    '<button class="quick-range" type="button" data-request-range="last7">Last 7 Days</button>',
                    '<button class="quick-range" type="button" data-request-range="last30">Last 30 Days</button>',
                  '</div>',
                  '<div class="manual-range">',
                    '<div class="manual-grid">',
                      '<div class="input-field"><label for="request-start-date">Start date</label><input id="request-start-date" type="date" aria-label="Transfer request start date"></div>',
                      '<div class="input-field"><label for="request-end-date">End date</label><input id="request-end-date" type="date" aria-label="Transfer request end date"></div>',
                    '</div>',
                    '<p class="filter-error" data-request-date-error role="alert"></p>',
                    '<div class="date-actions"><button class="cancel-date" type="button">Cancel</button><button class="apply-date" type="button">Apply</button></div>',
                  '</div>',
                '</div>',
              '</div>',
            '</div>',
            filterSelectMarkup("transfer-request-status-filter", "Filter transfer requests by status", '<path d="M4 7h16"></path><path d="M7 12h10"></path><path d="M10 17h4"></path>'),
            filterSelectMarkup("transfer-request-created-by-filter", "Filter transfer requests by creator", '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path>'),
          '</div>',
        '</div>',
        '<section class="panel" aria-label="Transfer requests table">',
          '<div class="panel-header">',
            '<div class="transfer-title-group"><h2>Transfer Requests</h2><div class="table-count" data-request-count>0 transfer requests</div></div>',
            '<div class="transfer-toolbar-actions" aria-label="Transfer request actions">',
              '<button class="primary-button system-add-button request-transfer-button" type="button">Request Transfer Items</button>',
              '<label class="search-field" for="transfer-request-search">',
                '<svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>',
                '<input id="transfer-request-search" type="search" placeholder="Search transfer requests">',
              '</label>',
            '</div>',
          '</div>',
          '<div class="table-wrap">',
            '<table class="transfer-table" data-dynamic-table>',
              '<thead><tr><th>Request No.</th><th>Date</th><th>Source Branch</th><th>Destination Branch</th><th>Total Qty</th><th>Status</th><th>Created By</th></tr></thead>',
              '<tbody data-transfer-requests><tr class="empty-row"><td colspan="7">Loading transfer requests...</td></tr></tbody>',
            '</table>',
          '</div>',
          '<div class="table-pagination transfer-request-pagination" data-transfer-request-pagination></div>',
        '</section>',
        '<div class="transfer-details-backdrop" data-transfer-details-backdrop hidden aria-hidden="true">',
          '<section class="transfer-details-modal" data-transfer-details-modal role="dialog" aria-modal="true" aria-labelledby="transfer-request-details-title" tabindex="-1">',
            '<header class="transfer-details-header">',
              '<div>',
                '<span class="transfer-details-eyebrow">TRANSFER REQUEST DETAILS</span>',
                '<h2 id="transfer-request-details-title">Transfer Request</h2>',
              '</div>',
              '<button class="transfer-details-close" type="button" aria-label="Close transfer request details">&times;</button>',
            '</header>',
            '<div class="transfer-details-body" data-transfer-details-body></div>',
            '<footer class="transfer-action-footer" data-transfer-request-footer></footer>',
          '</section>',
          '<div class="transfer-action-dialog" data-transfer-request-action-dialog hidden aria-hidden="true"></div>',
        '</div>',
      '</section>'
    ].join("");

    const tbody = page.querySelector("[data-transfer-requests]");
    const count = page.querySelector("[data-request-count]");
    const paginationHost = page.querySelector("[data-transfer-request-pagination]");
    const searchInput = page.querySelector("#transfer-request-search");
    const statusFilter = page.querySelector("#transfer-request-status-filter");
    const creatorFilter = page.querySelector("#transfer-request-created-by-filter");
    const datePicker = page.querySelector(".date-picker");
    const dateButton = page.querySelector(".date-range-button");
    const dateLabel = page.querySelector("[data-date-label]");
    const startDate = page.querySelector("#request-start-date");
    const endDate = page.querySelector("#request-end-date");
    const dateError = page.querySelector("[data-request-date-error]");
    const quickRangeButtons = Array.from(page.querySelectorAll("[data-request-range]"));
    const detailsBackdrop = page.querySelector("[data-transfer-details-backdrop]");
    const detailsModal = page.querySelector("[data-transfer-details-modal]");
    const detailsBody = page.querySelector("[data-transfer-details-body]");
    const detailsTitle = page.querySelector("#transfer-request-details-title");
    const detailsClose = page.querySelector(".transfer-details-close");
    const detailsFooter = page.querySelector("[data-transfer-request-footer]");
    const actionDialog = page.querySelector("[data-transfer-request-action-dialog]");
    let activeDetailsId = "";
    let activeDetailsRequest = null;
    let lastRowOpenKey = "";
    let lastRowOpenAt = 0;
    let appliedStartDate = "";
    let appliedEndDate = "";
    let appliedDatePreset = "";
    const requestPagination = window.SakamotoTablePagination && typeof window.SakamotoTablePagination.create === "function"
      ? window.SakamotoTablePagination.create({
          container: paginationHost,
          tbody: tbody,
          colspan: 7,
          initialRowsPerPage: 10,
          rowsPerPageOptions: [10, 25, 50, 100],
          emptyMessage: "No transfer requests found.",
          renderRow: requestRow
        })
      : null;
    if (requestPagination) installRequestPaginationChevron();

    function installRequestPaginationChevron() {
      const select = paginationHost && paginationHost.querySelector(".rows-select");
      if (!select || select.closest(".transfer-request-rows-select")) return;
      const wrapper = document.createElement("span");
      wrapper.className = "transfer-request-rows-select";
      select.parentNode.insertBefore(wrapper, select);
      wrapper.appendChild(select);
      wrapper.insertAdjacentHTML("beforeend", '<svg class="transfer-request-pagination-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"></path></svg>');
      select.style.setProperty("appearance", "none", "important");
      select.style.setProperty("-webkit-appearance", "none", "important");
      select.style.setProperty("-moz-appearance", "none", "important");
      select.style.setProperty("background-image", "none", "important");
    }

    statusFilter.innerHTML = STATUS_OPTIONS.map(function (option) {
      return '<option value="' + escapeHtml(option[0]) + '">' + escapeHtml(option[1]) + '</option>';
    }).join("");
    creatorFilter.innerHTML = '<option value="">Created By</option>';

    statusFilter.addEventListener("change", render);
    creatorFilter.addEventListener("change", render);
    searchInput.addEventListener("input", render);
    page.querySelector(".request-transfer-button").addEventListener("click", function () {
      window.location.href = "request-transfer-items-v3.html";
    });
    tbody.addEventListener("pointerdown", function (event) {
      if (event.button !== 0) return;
      openRequestFromRowEvent(event, true);
    });
    tbody.addEventListener("click", function (event) {
      openRequestFromRowEvent(event, false);
    });
    tbody.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      openRequestFromRowEvent(event, false);
    });
    detailsClose.addEventListener("click", closeRequestDetails);
    detailsBackdrop.addEventListener("click", function (event) {
      if (event.target === detailsBackdrop) closeRequestDetails();
    });
    detailsFooter.addEventListener("click", function (event) {
      if (event.target.closest("[data-close-request-details]")) {
        closeRequestDetails();
        return;
      }
      const actionButton = event.target.closest("[data-request-next-status]");
      if (actionButton) openRequestActionDialog(actionButton.dataset.requestNextStatus);
    });
    actionDialog.addEventListener("click", function (event) {
      if (event.target === actionDialog || event.target.closest("[data-close-transfer-action]")) {
        closeRequestActionDialog();
        return;
      }
      const confirmButton = event.target.closest("[data-confirm-request-status]");
      if (confirmButton) confirmRequestStatus(confirmButton, confirmButton.dataset.confirmRequestStatus);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      if (datePicker.classList.contains("open")) {
        setDateDraft(appliedStartDate, appliedEndDate, appliedDatePreset);
        closeDatePicker();
        return;
      }
      if (detailsBackdrop.hidden) return;
      if (!actionDialog.hidden) closeRequestActionDialog();
      else closeRequestDetails();
    });
    dateButton.addEventListener("click", function () {
      const open = datePicker.classList.toggle("open");
      dateButton.setAttribute("aria-expanded", String(open));
      if (open) setDateDraft(appliedStartDate, appliedEndDate, appliedDatePreset);
    });
    quickRangeButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        const range = getDateRanges()[button.dataset.requestRange];
        if (!range) return;
        applyDateRange(range[0], range[1], button.dataset.requestRange);
      });
    });
    [startDate, endDate].forEach(function (input) {
      input.addEventListener("input", function () {
        dateError.textContent = "";
        setActiveDatePreset("");
      });
    });
    page.querySelector(".cancel-date").addEventListener("click", function () {
      setDateDraft(appliedStartDate, appliedEndDate, appliedDatePreset);
      closeDatePicker();
    });
    page.querySelector(".apply-date").addEventListener("click", function () {
      if (!startDate.value || !endDate.value || startDate.value > endDate.value) {
        dateError.textContent = "Choose a valid start and end date.";
        return;
      }
      applyDateRange(startDate.value, endDate.value, "");
    });
    document.addEventListener("click", function (event) {
      if (!datePicker.contains(event.target)) closeDatePicker();
    });

    const initialRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    applyDateRangeValues(initialRange[0], initialRange[1], "");
    load();

    async function load() {
      try {
        const result = window.SakamotoApi && typeof window.SakamotoApi.getTransferRequests === "function"
          ? await window.SakamotoApi.getTransferRequests()
          : { transferOrders: [] };
        requests = Array.isArray(result.transferRequests || result.data) ? result.transferRequests || result.data : [];
        populateCreators();
        render();
      } catch (error) {
        requests = [];
        render(error.message || "Unable to load transfer requests.");
      }
    }

    function openRequestFromRowEvent(event, isPointerStart) {
      const row = event.target.closest("[data-request-key]");
      if (!row || !tbody.contains(row)) return;
      if (event.target.closest("input, button, label, select, textarea")) return;
      const requestKey = row.dataset.requestKey;
      if (!requestKey) return;
      const now = Date.now();
      if (lastRowOpenKey === requestKey && now - lastRowOpenAt < 500) return;
      const request = findRequest(requestKey);
      if (!request) return;
      if (!isPointerStart) event.preventDefault();
      lastRowOpenKey = requestKey;
      lastRowOpenAt = now;
      openRequestDetails(request);
    }

    async function openRequestDetails(request) {
      const requestKey = transferRequestKey(request);
      activeDetailsId = requestKey;
      activeDetailsRequest = request;
      closeRequestDropdowns();
      detailsTitle.textContent = requestNumber(request);
      detailsBackdrop.hidden = false;
      detailsBackdrop.setAttribute("aria-hidden", "false");
      document.body.classList.add("transfer-details-lock");
      detailsBody.innerHTML = renderRequestDetails(request, true);
      renderRequestFooter(request, true);
      window.requestAnimationFrame(function () {
        detailsBackdrop.classList.add("is-open");
        detailsModal.focus();
      });

      try {
        if (!window.SakamotoApi || typeof window.SakamotoApi.getTransferRequest !== "function") {
          throw new Error("Full transfer request details are unavailable.");
        }
        const result = await window.SakamotoApi.getTransferRequest(request.id);
        if (activeDetailsId !== requestKey) return;
        const details = result && (result.transferRequest || result.data) || request;
        const mergedDetails = Object.assign({}, request, details, { __transferRequestUiKey: requestKey });
        activeDetailsRequest = mergedDetails;
        detailsTitle.textContent = requestNumber(mergedDetails);
        detailsBody.innerHTML = renderRequestDetails(mergedDetails, false);
        renderRequestFooter(mergedDetails, false);
      } catch (error) {
        if (activeDetailsId !== requestKey) return;
        detailsBody.innerHTML = renderRequestDetails(request, false, error.message || "Unable to load transfer request details.");
        renderRequestFooter(request, false);
      }
    }

    function closeRequestDetails() {
      closeRequestActionDialog();
      activeDetailsId = "";
      activeDetailsRequest = null;
      detailsBackdrop.classList.remove("is-open");
      detailsBackdrop.setAttribute("aria-hidden", "true");
      document.body.classList.remove("transfer-details-lock");
      window.setTimeout(function () {
        if (!detailsBackdrop.classList.contains("is-open")) detailsBackdrop.hidden = true;
      }, 180);
    }

    function renderRequestFooter(request, isLoading) {
      const status = normalizeStatus(request && request.status);
      const canReview = canReviewRequest(request) && !isLoading;
      const buttons = [];

      if (canReview && status === "pending") {
        buttons.push(actionButton("Reject Request", "rejected", "transfer-reject-button"));
        buttons.push(actionButton("Approve Request", "approved", "primary-button"));
      }

      if (canReview && canCancelRequest(request) && !["completed", "rejected", "cancelled"].includes(status)) {
        buttons.unshift(actionButton("Cancel Request", "cancelled", "transfer-reject-button"));
      }

      buttons.push('<button class="secondary-button" type="button" data-close-request-details>Close</button>');
      detailsFooter.innerHTML = buttons.join("");
    }

    function actionButton(label, nextStatus, className) {
      return '<button class="' + className + '" type="button" data-request-next-status="' + escapeHtml(nextStatus) + '">' + escapeHtml(label) + '</button>';
    }

    function canReviewRequest(request) {
      return Boolean(request && (request.canUpdateStatus === true || request.can_update_status === true));
    }

    function canCancelRequest(request) {
      return Boolean(request && (request.canCancel === true || request.can_cancel === true));
    }

    function openRequestActionDialog(nextStatus) {
      if (!activeDetailsRequest || !canReviewRequest(activeDetailsRequest)) return;
      const status = normalizeStatus(nextStatus);
      const action = requestStatusAction(status);
      if (!action || !allowedNextStatuses(activeDetailsRequest).includes(status)) return;
      const requiresReason = status === "rejected";
      actionDialog.hidden = false;
      actionDialog.setAttribute("aria-hidden", "false");
      actionDialog.innerHTML = [
        '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="request-status-confirm-title">',
          '<div class="transfer-action-header">',
            '<h3 id="request-status-confirm-title">' + escapeHtml(action.label) + '</h3>',
            '<button class="transfer-action-close" type="button" data-close-transfer-action aria-label="Close confirmation">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<p>' + escapeHtml(action.message) + '</p>',
            '<div class="transfer-action-summary">' + escapeHtml(statusLabel(activeDetailsRequest.status)) + ' &rarr; ' + escapeHtml(statusLabel(status)) + '</div>',
            requiresReason ? [
              '<label class="field transfer-rejection-field" for="transfer-request-rejection-reason">',
                '<span>Rejection reason</span>',
                '<textarea id="transfer-request-rejection-reason" rows="4" maxlength="500" data-request-status-note placeholder="Enter the reason for rejecting this request" required></textarea>',
              '</label>'
            ].join("") : '',
            '<div data-request-action-alert></div>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="secondary-button" type="button" data-close-transfer-action>Cancel</button>',
            '<button class="' + (status === "rejected" || status === "cancelled" ? "transfer-reject-button" : "primary-button") + '" type="button" data-confirm-request-status="' + escapeHtml(status) + '">Confirm</button>',
          '</div>',
        '</section>'
      ].join("");
      const note = actionDialog.querySelector("[data-request-status-note]");
      const confirm = actionDialog.querySelector("[data-confirm-request-status]");
      window.setTimeout(function () {
        if (note) note.focus();
        else if (confirm) confirm.focus();
      }, 0);
    }

    function closeRequestActionDialog() {
      actionDialog.hidden = true;
      actionDialog.setAttribute("aria-hidden", "true");
      actionDialog.innerHTML = "";
    }

    async function confirmRequestStatus(button, nextStatus) {
      if (!activeDetailsRequest || !canReviewRequest(activeDetailsRequest)) return;
      const status = normalizeStatus(nextStatus);
      if (!allowedNextStatuses(activeDetailsRequest).includes(status)) {
        showRequestActionAlert("This status change is not available.");
        return;
      }
      const noteInput = actionDialog.querySelector("[data-request-status-note]");
      const note = noteInput ? noteInput.value.trim() : "";
      if (status === "rejected" && !note) {
        showRequestActionAlert("Enter a rejection reason before confirming.");
        noteInput.focus();
        return;
      }

      button.disabled = true;
      const originalText = button.textContent;
      button.textContent = "Saving...";
      try {
        if (!window.SakamotoApi || typeof window.SakamotoApi.updateTransferRequestStatus !== "function") {
          throw new Error("Transfer request review is unavailable.");
        }
        const result = await window.SakamotoApi.updateTransferRequestStatus(activeDetailsRequest.id, status, { note });
        const updatedRequest = result && (result.transferRequest || result.data);
        if (!updatedRequest) throw new Error("The updated transfer request was not returned.");
        activeDetailsRequest = Object.assign({}, activeDetailsRequest, updatedRequest, {
          __transferRequestUiKey: activeDetailsId
        });
        requests = requests.map(function (request) {
          return transferRequestKey(request) === activeDetailsId ? Object.assign({}, request, updatedRequest) : request;
        });
        detailsTitle.textContent = requestNumber(activeDetailsRequest);
        detailsBody.innerHTML = renderRequestDetails(activeDetailsRequest, false);
        renderRequestFooter(activeDetailsRequest, false);
        closeRequestActionDialog();
        render();
        if (result.transferOrder) announceTransferOrderCreated(result.transferOrder);
      } catch (error) {
        button.disabled = false;
        button.textContent = originalText;
        showRequestActionAlert(error.message || "Unable to update this transfer request.");
      }
    }

    function showRequestActionAlert(message) {
      const host = actionDialog.querySelector("[data-request-action-alert]");
      if (host) host.innerHTML = '<div class="transfer-action-alert">' + escapeHtml(message) + '</div>';
    }

    function allowedNextStatuses(request) {
      if (!canReviewRequest(request)) return [];
      const status = normalizeStatus(request.status);
      const allowed = {
        pending: ["approved", "rejected"]
      }[status] || [];
      if (canCancelRequest(request) && !["completed", "rejected", "cancelled"].includes(status)) {
        return ["cancelled"].concat(allowed);
      }
      return allowed;
    }

    function requestStatusAction(status) {
      return {
        approved: {
          label: "Approve Request",
          message: "Approve this transfer request?"
        },
        rejected: {
          label: "Reject Request",
          message: "Reject this transfer request? A rejection reason is required."
        },
        cancelled: {
          label: "Cancel Request",
          message: "Cancel this transfer request?"
        }
      }[status];
    }

    function announceTransferOrderCreated(order) {
      const detail = {
        type: "transfer-order-created",
        transferId: order && order.id,
        orderNumber: order && (order.orderNumber || order.order_number),
        requestId: activeDetailsRequest && activeDetailsRequest.id,
        updatedAt: new Date().toISOString()
      };
      window.dispatchEvent(new CustomEvent("sakamoto:inventory-updated", { detail }));
      try {
        window.localStorage.setItem("sakamotoInventoryUpdatedAt", detail.updatedAt);
      } catch (error) {}
    }

    function closeRequestDropdowns() {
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

    function renderRequestDetails(request, isLoading, errorMessage) {
      const items = requestItems(request);
      const status = normalizeStatus(request.status);
      const itemCount = Number(request.itemCount || request.item_count || items.length || 0);
      const totalQuantity = Number(request.totalQuantity || request.total_quantity || items.reduce(function (sum, item) {
        return sum + Number(item.requestedQuantity || item.requested_quantity || item.quantity || 0);
      }, 0));
      const generatedOrder = request.generatedTransferOrderNumber || request.generated_transfer_order_number || request.generatedTransferOrderId || request.generated_transfer_order_id;
      return [
        errorMessage ? '<div class="transfer-detail-alert">' + escapeHtml(errorMessage) + '</div>' : '',
        isLoading ? '<div class="transfer-detail-loading">Loading full transfer request details...</div>' : '',
        '<section class="transfer-route-row" aria-label="Transfer request route">',
          '<div class="transfer-route-title">' + escapeHtml(sourceBranch(request)) + '<span>&rarr;</span>' + escapeHtml(destinationBranch(request)) + '</div>',
        '</section>',
        '<section class="transfer-op-section" aria-label="Transfer request information">',
          '<div class="transfer-detail-section-title">',
            '<h3>Request Information</h3>',
            '<span class="status-pill status-' + escapeHtml(status.replace(/_/g, "-")) + '">' + escapeHtml(request.statusLabel || request.status_label || statusLabel(status)) + '</span>',
          '</div>',
          '<div class="transfer-op-meta">',
            infoBox("Requested By", request.createdBy || request.created_by || "System"),
            infoBox("Request Date", formatDate(request.requestDate || request.request_date || request.createdAt || request.created_at) || "Not set"),
            infoBox("Items Requested", itemCount),
            infoBox("Total Quantity", totalQuantity),
          '</div>',
        '</section>',
        '<section class="transfer-detail-items transfer-op-section" aria-label="Requested items">',
          '<div class="transfer-detail-section-title"><h3>Requested Items</h3></div>',
          renderRequestItems(items),
        '</section>',
        '<section class="transfer-op-notes"><strong>Reason:</strong> ' + escapeHtml(request.reason || "No reason provided.") + '</section>',
        request.rejectionReason || request.rejection_reason ? '<section class="transfer-op-notes"><strong>Rejection reason:</strong> ' + escapeHtml(request.rejectionReason || request.rejection_reason) + '</section>' : '',
        request.statusRemarks || request.status_remarks ? '<section class="transfer-op-notes"><strong>Status remarks:</strong> ' + escapeHtml(request.statusRemarks || request.status_remarks) + '</section>' : '',
        generatedOrder ? '<section class="transfer-op-notes"><strong>Generated transfer order:</strong> ' + escapeHtml(generatedOrder) + '</section>' : ''
      ].join("");
    }

    function renderRequestItems(items) {
      if (!items.length) return '<div class="transfer-detail-empty">No item details available for this transfer request.</div>';
      return [
        '<div class="transfer-items-table-wrap">',
          '<table class="transfer-items-detail-table">',
            '<thead><tr><th>Item</th><th>Product ID</th><th>Requested Qty</th><th>Source Stock</th></tr></thead>',
            '<tbody>',
              items.map(function (item) {
                return [
                  '<tr>',
                    '<td><strong>' + escapeHtml((item.productName || item.product_name || item.itemName || item.name || "Unnamed item") + (item.variantName || item.variant_name ? " - " + (item.variantName || item.variant_name) : "")) + '</strong></td>',
                    '<td>' + escapeHtml(item.productId || item.product_id || "-") + '</td>',
                    '<td>' + escapeHtml(item.requestedQuantity || item.requested_quantity || item.quantity || 0) + '</td>',
                    '<td>' + escapeHtml(item.sourceStock || item.source_stock || 0) + '</td>',
                  '</tr>'
                ].join("");
              }).join(""),
            '</tbody>',
          '</table>',
        '</div>'
      ].join("");
    }

    function infoBox(label, value) {
      return '<div class="transfer-info-box"><small>' + escapeHtml(label) + '</small><strong>' + escapeHtml(value) + '</strong></div>';
    }

    function requestItems(request) {
      return request.items || request.transferRequestItems || request.transfer_request_items || request.lines || [];
    }

    function requestNumber(request) {
      return request.requestNumber || request.request_number || request.reference || request.id || "Transfer Request";
    }

    function sourceBranch(request) {
      return request.sourceBranch || request.sourceStore || request.source_store_name || request.source_store || "Unknown source";
    }

    function destinationBranch(request) {
      return request.requestingBranch || request.requestingStore || request.requesting_store_name || request.destinationBranch || request.destinationStore || request.destination_store_name || "Unknown destination";
    }

    function findRequest(key) {
      return requests.find(function (request) {
        return transferRequestKey(request) === String(key || "");
      });
    }

    function transferRequestKey(request) {
      return String(request.__transferRequestUiKey || request.id || request.requestNumber || request.request_number || request.reference || "");
    }

    function populateCreators() {
      const selected = creatorFilter.value;
      const creators = unique(requests.map(function (request) { return request.createdBy || request.created_by || "System"; }));
      creatorFilter.innerHTML = '<option value="">Created By</option>' + creators.map(function (creator) {
        return '<option value="' + escapeHtml(normalize(creator)) + '">' + escapeHtml(creator) + '</option>';
      }).join("");
      if (Array.from(creatorFilter.options).some(function (option) { return option.value === selected; })) creatorFilter.value = selected;
      if (typeof window.SakamotoResizeFilterSelects === "function") window.SakamotoResizeFilterSelects(page);
    }

    function render(errorMessage) {
      const from = parseDate(appliedStartDate);
      const through = parseDate(appliedEndDate);
      const query = normalize(searchInput.value);
      const filtered = requests.filter(function (request) {
        const date = parseDate(request.requestDate || request.request_date || request.createdAt || request.created_at);
        const searchableValues = [
          request.requestNumber || request.request_number || request.reference || request.id,
          request.generatedTransferOrderNumber || request.generated_transfer_order_number,
          request.sourceBranch || request.source_store_name,
          request.requestingBranch || request.requesting_store_name || request.destinationBranch,
          request.createdBy || request.created_by || "System",
          statusLabel(normalizeStatus(request.status)),
          formatDate(request.requestDate || request.request_date || request.createdAt || request.created_at)
        ];
        return (!statusFilter.value || normalizeStatus(request.status) === statusFilter.value) &&
          (!creatorFilter.value || normalize(request.createdBy || request.created_by || "System") === creatorFilter.value) &&
          (!from || date && date >= from) &&
          (!through || date && date <= through) &&
          (!query || searchableValues.some(function (value) { return normalize(value).includes(query); }));
      });
      count.textContent = filtered.length + " transfer request" + (filtered.length === 1 ? "" : "s");
      const emptyMessage = errorMessage || (requests.length ? "No matching transfer requests." : "No transfer requests found.");
      if (requestPagination) {
        requestPagination.setRows(filtered, { emptyMessage: emptyMessage });
      } else {
        tbody.innerHTML = filtered.length ? filtered.map(requestRow).join("") : '<tr class="empty-row"><td colspan="7">' + escapeHtml(emptyMessage) + '</td></tr>';
      }
    }

    function requestRow(request) {
      const number = requestNumber(request);
      const date = request.requestDate || request.request_date || request.createdAt || request.created_at;
      const rawStatus = normalizeStatus(request.status);
      const statusControl = '<span class="status-pill status-' + escapeHtml(rawStatus.replace(/_/g, "-")) + '">' + escapeHtml(statusLabel(rawStatus)) + '</span>';
      return '<tr class="transfer-row" data-request-key="' + escapeHtml(transferRequestKey(request)) + '" tabindex="0" aria-label="Open details for transfer request ' + escapeHtml(number) + '">' +
        '<td data-label="Request No.">' + escapeHtml(number) + '</td>' +
        '<td data-label="Date">' + escapeHtml(formatDate(date)) + '</td>' +
        '<td data-label="Source Branch">' + escapeHtml(sourceBranch(request)) + '</td>' +
        '<td data-label="Destination Branch">' + escapeHtml(destinationBranch(request)) + '</td>' +
        '<td data-label="Total Qty">' + escapeHtml(request.totalQuantity || request.total_quantity || 0) + '</td>' +
        '<td data-label="Status">' + statusControl + '</td>' +
        '<td data-label="Created By">' + escapeHtml(request.createdBy || request.created_by || "System") + '</td>' +
      '</tr>';
    }

    function closeDatePicker() {
      datePicker.classList.remove("open");
      dateButton.setAttribute("aria-expanded", "false");
    }

    function applyDateRange(start, end, preset) {
      appliedStartDate = start;
      appliedEndDate = end;
      appliedDatePreset = preset || "";
      setDateDraft(appliedStartDate, appliedEndDate, appliedDatePreset);
      updateDateLabel();
      closeDatePicker();
      render();
    }

    function setDateDraft(start, end, preset) {
      startDate.value = start || "";
      endDate.value = end || "";
      dateError.textContent = "";
      setActiveDatePreset(preset || "");
    }

    function setActiveDatePreset(preset) {
      quickRangeButtons.forEach(function (button) {
        button.classList.toggle("active", button.dataset.requestRange === preset);
      });
    }

    function applyDateRangeValues(start, end, preset) {
      appliedStartDate = start;
      appliedEndDate = end;
      appliedDatePreset = preset || "";
      setDateDraft(appliedStartDate, appliedEndDate, appliedDatePreset);
      updateDateLabel();
    }

    function updateDateLabel() {
      dateLabel.textContent = appliedStartDate && appliedEndDate
        ? formatDate(appliedStartDate) + " - " + formatDate(appliedEndDate)
        : "All dates";
    }
  }

  function filterSelectMarkup(id, ariaLabel, iconPaths) {
    return '<label class="filter-control" for="' + id + '"><svg viewBox="0 0 24 24">' + iconPaths + '</svg><select class="filter-select" id="' + id + '" aria-label="' + ariaLabel + '"></select></label>';
  }

  function normalizeStatus(value) {
    const status = String(value || "pending").trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (status === "pending_approval") return "pending";
    if (status === "partially_received" || status === "partial" || status === "partially_complete") return "partially_completed";
    if (status === "created") return "completed";
    return status;
  }

  function statusLabel(value) {
    const option = STATUS_OPTIONS.find(function (item) { return item[0] === value; });
    return option ? option[1] : String(value || "Pending").replace(/_/g, " ").replace(/\b\w/g, function (letter) { return letter.toUpperCase(); });
  }

  function parseDate(value) {
    if (!value) return null;
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    const date = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    date.setHours(0, 0, 0, 0);
    return date;
  }

  function getDateRanges() {
    return window.SakamotoReportDateRangePicker.getDateRanges();
  }

  function formatDate(value) {
    if (!value) return "";
    const date = parseDate(value);
    return date ? date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" }) : String(value);
  }

  function unique(values) {
    return Array.from(new Set(values.map(function (value) { return String(value || "").trim(); }).filter(Boolean))).sort(function (left, right) { return left.localeCompare(right); });
  }

  function normalize(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { waitForPage(init); });
  else waitForPage(init);
})();
