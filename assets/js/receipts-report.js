(function () {
  const columns = [
    ["receiptNumber", "Receipt Number"],
    ["dateTime", "Date and Time"],
    ["storeName", "Branch"],
    ["cashierName", "Employee"],
    ["transactionType", "Status"],
    ["paymentMethod", "Payment Method"],
    ["referenceNumber", "Reference Number"],
    ["discount", "Discount"],
    ["totalAmount", "Total Amount"]
  ];

  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".manager-page, .owner-page");
    if (!page || !/receipts/i.test(window.location.pathname)) return;
    const role = page.classList.contains("manager-page") ? "manager" : "owner";
    renderReceiptsReport(page, role);
  });

  function renderReceiptsReport(page, role) {
    const state = {
      receipts: [],
      filtered: [],
      selected: null,
      page: 1,
      rowsPerPage: 10,
      role,
      receiptConfiguration: {},
      requestId: 0
    };
    page.innerHTML = markup(role);
    injectReceiptsStyles();
    const defaultDateRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: defaultDateRange[0],
      endDate: defaultDateRange[1],
      activePreset: "",
      onApply: function () {
        state.page = 1;
        loadReceipts(page, state);
      }
    });
    populateHours(page);
    bindControls(page, state);
    refreshSharedSelects(page);
    loadReceiptConfiguration(state, false);
    loadReceipts(page, state);
    window.addEventListener("pageshow", function (event) {
      if (!event.persisted) return;
      state.page = 1;
      loadReceipts(page, state);
    });
  }

  function markup(role) {
    const allEmployeesLabel = role === "owner" ? "All Cashiers" : "All Employees";
    return `
      <section class="report-page receipts-live-page" aria-label="Receipts report">
        <div class="report-toolbar receipts-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("receipt")}
          <div class="filter-row receipts-filter-bar" aria-label="Receipt filters">
            <div class="time-filter receipts-time-group">
              <label class="filter-control receipts-filter-pill" for="receipt-time-filter">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"></path><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"></path></svg>
                <select class="filter-select" id="receipt-time-filter" data-time-filter aria-label="Time filter" data-menu-skip-selected="true"><option value="allDay">All Day</option><option value="custom">Custom Period</option></select>
              </label>
              <div class="custom-time-controls" data-time-controls hidden aria-label="Custom time range">
                <select class="time-select receipts-time-select" data-start-hour aria-label="Start time"></select>
                <span>to</span>
                <select class="time-select receipts-time-select" data-end-hour aria-label="End time"></select>
              </div>
            </div>
            <label class="filter-control receipts-filter-pill" for="store-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
              <select class="filter-select" id="store-filter" data-store-filter data-page-managed-store-filter="true" data-keep-single-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true"><option value="">All Branches</option></select>
            </label>
            <label class="filter-control receipts-filter-pill" for="employee-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
              <select class="filter-select" id="employee-filter" data-employee-filter aria-label="Employee filter" data-menu-skip-selected="true"><option value="">${allEmployeesLabel}</option></select>
            </label>
          </div>
        </div>
        <section class="summary-grid" aria-label="Receipt summary">
          <article class="summary-card net"><span class="summary-label">Total Receipts</span><strong class="summary-value" data-total-receipts>0</strong></article>
          <article class="summary-card incoming"><span class="summary-label">Total Sales Amount</span><strong class="summary-value" data-total-sales>₱0.00</strong></article>
          <article class="summary-card outgoing"><span class="summary-label">Total Refund Amount</span><strong class="summary-value" data-total-refunds>₱0.00</strong></article>
        </section>
        <section class="export-panel" aria-label="Exportable receipts table">
          <div class="export-header">
            <h2 class="report-table-heading report-main-heading">Receipts &amp; Refunds</h2>
            <div class="export-actions">
              <label class="search-field receipt-search-field" for="receipt-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="receipt-search" type="search" placeholder="Search receipt, cashier, customer...">
              </label>
              <select class="export-select receipt-export-select" data-export aria-label="Export receipts">
                <option value="">Export</option>
                <option value="pdf">PDF</option>
              </select>
              <div class="fields-wrapper">
                <button class="fields-button" type="button" aria-expanded="false" data-fields-button>
                  <span>Displayed Fields</span><span class="fields-chevron" aria-hidden="true"></span>
                </button>
                <div class="fields-panel" aria-label="Displayed fields">
                  <div class="fields-panel-title">Displayed fields</div>
                  ${columns.map(function (column, index) {
                    return '<label class="field-option' + (index === 0 ? " disabled" : "") + '">' +
                      '<input type="checkbox" data-column-toggle="' + column[0] + '" checked' + (index === 0 ? " disabled" : "") + '> ' +
                      column[1] +
                    '</label>';
                  }).join("")}
                </div>
              </div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="report-table receipts-table">
              <thead><tr>${columns.map(column => '<th data-column="' + column[0] + '">' + column[1] + '</th>').join("")}</tr></thead>
              <tbody data-receipts-body><tr class="empty-row"><td colspan="${columns.length}">Loading receipts...</td></tr></tbody>
            </table>
          </div>
          <div class="table-footer">
            <div class="pager"><button type="button" data-prev-page>Previous</button><button type="button" data-next-page>Next</button><span>Page:</span><input class="small-input" type="text" value="1" data-page-input aria-label="Current page"><span data-page-total>of 1</span></div>
            <div class="table-settings"><span>Rows per page:</span><select class="rows-select" aria-label="Rows per page"><option>10</option><option>25</option><option>50</option><option>100</option></select></div>
          </div>
        </section>
        <div class="confirm-modal-backdrop receipt-detail-modal" data-receipt-modal aria-hidden="true">
          <section class="confirm-modal receipt-detail-card" role="dialog" aria-modal="true" aria-labelledby="receipt-detail-title">
            <div class="receipt-detail-header">
              <div><h2 id="receipt-detail-title">Receipt Details</h2><p data-detail-subtitle></p></div>
              <button class="modal-close-button" type="button" data-close-receipt aria-label="Close">x</button>
            </div>
            <div class="receipt-detail-content" data-detail-content>
              <div class="detail-scroll-wrap"></div>
            </div>
            <div class="receipt-detail-actions">
              <button class="secondary-button" type="button" data-print-detail>Print Receipt</button>
            </div>
            <p class="receipt-detail-error" data-detail-error hidden></p>
          </section>
        </div>
      </section>`;
  }

  function bindControls(page, state) {
    page.querySelector("#receipt-search").addEventListener("input", function () {
      state.page = 1;
      applyClientFilter(page, state);
    });
    ["#store-filter", "#employee-filter", "[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      page.querySelector(selector).addEventListener("change", function () {
        state.page = 1;
        loadReceipts(page, state);
      });
    });
    page.querySelector("[data-time-filter]").addEventListener("change", function (event) {
      syncTimeFilterState(page, { resetAllDayRange: true });
      state.page = 1;
      loadReceipts(page, state);
    });
    page.querySelector(".rows-select").addEventListener("change", function (event) {
      state.rowsPerPage = Number(event.target.value || 10);
      state.page = 1;
      renderTable(page, state);
    });
    page.querySelector("[data-prev-page]").addEventListener("click", function () {
      state.page = Math.max(1, state.page - 1);
      renderTable(page, state);
    });
    page.querySelector("[data-next-page]").addEventListener("click", function () {
      const maxPage = Math.max(1, Math.ceil(state.filtered.length / state.rowsPerPage));
      state.page = Math.min(maxPage, state.page + 1);
      renderTable(page, state);
    });
    page.querySelector("[data-page-input]").addEventListener("change", function (event) {
      const maxPage = Math.max(1, Math.ceil(state.filtered.length / state.rowsPerPage));
      state.page = Math.min(maxPage, Math.max(1, Number(event.target.value) || 1));
      renderTable(page, state);
    });
    page.querySelector("[data-page-input]").addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.blur();
      }
    });
    const fieldsWrapper = page.querySelector(".fields-wrapper");
    const fieldsButton = page.querySelector("[data-fields-button]");
    fieldsButton.addEventListener("click", function () {
      const open = fieldsWrapper.classList.toggle("open");
      fieldsButton.setAttribute("aria-expanded", String(open));
    });
    page.querySelectorAll("[data-column-toggle]").forEach(function (toggle) {
      toggle.addEventListener("change", function () {
        applyVisibleColumns(page);
      });
    });
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      const format = event.target.value;
      event.target.value = "";
      if (!format) return;
      if (format === "pdf") exportPdf(page, state);
    });
    document.addEventListener("click", function (event) {
      if (fieldsWrapper.contains(event.target)) return;
      fieldsWrapper.classList.remove("open");
      fieldsButton.setAttribute("aria-expanded", "false");
    });
    page.querySelectorAll("[data-close-receipt]").forEach(function (button) {
      button.addEventListener("click", function () {
        closeDetail(page);
      });
    });
    page.querySelector("[data-receipt-modal]").addEventListener("click", function (event) {
      if (event.target === event.currentTarget) closeDetail(page);
    });
    page.querySelector("[data-print-detail]").addEventListener("click", function () {
      if (state.selected) printReceipt(state, state.selected);
    });
  }

  async function loadReceipts(page, state) {
    const body = page.querySelector("[data-receipts-body]");
    const requestParams = params(page);
    const requestId = ++state.requestId;
    body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '">Loading receipts...</td></tr>';
    try {
      const result = await window.SakamotoApi.getReceiptReport(requestParams);
      if (requestId !== state.requestId) return;
      if (populateFilters(page, result.filters || {})) {
        state.page = 1;
        loadReceipts(page, state);
        return;
      }
      state.receipts = result.receipts || [];
      updateSummary(page, result.summary || {});
      applyClientFilter(page, state);
    } catch (error) {
      if (requestId === state.requestId) {
        body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '"><strong>Unable to load receipts</strong>' + escapeHtml(error.message || "Request failed.") + '</td></tr>';
      }
    }
  }

  function applyClientFilter(page, state) {
    const query = normalizeSearch(page.querySelector("#receipt-search").value);
    state.filtered = state.receipts.filter(function (receipt) {
      if (!query) return true;
      return normalizeSearch([
        receipt.receiptNumber,
        receipt.temporaryOfflineReference,
        receipt.customerName,
        receipt.cashierName,
        receipt.employeeName,
        receipt.referenceNumber
      ].join(" ")).includes(query);
    });
    renderTable(page, state);
  }

  function normalizeSearch(value) {
    return String(value || "").trim().toLowerCase();
  }

  function renderTable(page, state) {
    const body = page.querySelector("[data-receipts-body]");
    const maxPage = Math.max(1, Math.ceil(state.filtered.length / state.rowsPerPage));
    state.page = Math.min(state.page, maxPage);
    const start = (state.page - 1) * state.rowsPerPage;
    const rows = state.filtered.slice(start, start + state.rowsPerPage);
    if (!rows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '"><strong>No receipts found</strong>No transactions match the selected filters.</td></tr>';
    } else {
      body.innerHTML = rows.map(function (receipt) {
        return '<tr class="receipt-row" data-receipt="' + escapeHtml(receipt.receiptNumber) + '" tabindex="0">' +
          columns.map(function (column) {
            const key = column[0];
            const cellClass = key === "dateTime" ? ' class="receipt-date-cell"' : "";
            return '<td' + cellClass + ' data-column="' + key + '" data-label="' + escapeHtml(column[1]) + '">' + receiptCellHtml(receipt, key) + '</td>';
          }).join("") +
        '</tr>';
      }).join("");
      body.querySelectorAll("[data-receipt]").forEach(function (row) {
        row.addEventListener("click", function () {
          openDetail(page, state, row.dataset.receipt);
        });
        row.addEventListener("keydown", function (event) {
          if (event.key === "Enter") openDetail(page, state, row.dataset.receipt);
        });
      });
    }
    applyVisibleColumns(page);
    page.querySelector("[data-page-input]").value = state.page;
    page.querySelector("[data-page-total]").textContent = "of " + maxPage;
    page.querySelector("[data-prev-page]").disabled = state.page <= 1;
    page.querySelector("[data-next-page]").disabled = state.page >= maxPage;
  }

  async function openDetail(page, state, receiptNumber) {
    const modal = page.querySelector("[data-receipt-modal]");
    const content = page.querySelector("[data-detail-content]");
    const error = page.querySelector("[data-detail-error]");
    error.hidden = true;
    content.innerHTML = '<div class="detail-scroll-wrap"><div class="detail-loading">Loading receipt...</div></div>';
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    try {
      const result = await window.SakamotoApi.getReceiptDetail(receiptNumber);
      state.selected = result.receipt;
      renderDetail(page, state.selected);
    } catch (err) {
      content.innerHTML = '<div class="detail-scroll-wrap"><div class="detail-loading">Unable to load receipt details.</div></div>';
      error.textContent = err.message || "Request failed.";
      error.hidden = false;
    }
  }

  function renderDetail(page, receipt) {
    const content = page.querySelector("[data-detail-content]");
    const temporaryOfflineReference = receipt.temporaryOfflineReference || receipt.temporary_offline_reference || "";
    const offlineDetails = temporaryOfflineReference
      ? detail("Transaction Type", "Offline Transaction")
      : "";
    const paymentMethodType = String(
      receipt.paymentMethodType || receipt.payment_method_type ||
      receipt.paymentType || receipt.payment_type || receipt.paymentMethod || receipt.payment_method || ""
    ).trim().toLowerCase().replace(/[\s_-]+/g, "");
    const isCashPayment = paymentMethodType === "cash";
    const isWalletPayment = ["ewallet", "wallet", "digitalwallet"].includes(paymentMethodType);
    const amountReceived = isCashPayment ? receipt.amountReceived : receipt.amountPaid;
    const refundAmount = receipt.refundAmount ?? receipt.refund_amount;
    const refundHistory = receipt.refunds || receipt.refundHistory || receipt.refund_history || [];
    const hasRefund = ["refunded", "partially refunded"].includes(
      String(receipt.receiptStatus || receipt.receipt_status || receipt.status || "").trim().toLowerCase()
    ) || Number(refundAmount || 0) > 0 || refundHistory.length > 0;
    const provider = receipt.walletProvider || receipt.wallet_provider ||
      receipt.paymentProvider || receipt.payment_provider || "";
    const providerValue = ["digitalwallet", "ewallet", "wallet"].includes(
      String(provider).trim().toLowerCase().replace(/[\s_-]+/g, "")
    ) ? "" : provider;
    function optionalDetail(label, value) {
      if (value === null || value === undefined || String(value).trim() === "" ||
          String(value).trim().toLowerCase() === "n/a") return "";
      return detail(label, value);
    }
    const subtitle = page.querySelector("[data-detail-subtitle]");
    subtitle.textContent = receipt.receiptNumber + " · " + formatDateTime(receipt.dateTime) +
      (temporaryOfflineReference ? "\nTemporary Ref: " + temporaryOfflineReference : "");
    subtitle.style.whiteSpace = temporaryOfflineReference ? "pre-line" : "";
    content.innerHTML =
      '<div class="detail-scroll-wrap">' +
      '<div class="detail-grid">' +
        optionalDetail("Branch", receipt.storeName) +
        optionalDetail("Employee", receipt.cashierName) +
        optionalDetail("Status", receipt.transactionType) +
        offlineDetails +
        optionalDetail("Payment Method", receipt.paymentMethodType || receipt.payment_method_type || receipt.paymentMethod || receipt.payment_method) +
        (isWalletPayment ? optionalDetail("Provider", providerValue) : "") +
        (isWalletPayment ? optionalDetail("Reference", receipt.referenceNumber || receipt.reference_number) : "") +
        optionalDetail("Amount Received", amountReceived === null || amountReceived === undefined ? amountReceived : formatMoney(amountReceived)) +
        (isCashPayment && receipt.changeAmount !== null && receipt.changeAmount !== undefined
          ? detail("Change Given", formatMoney(receipt.changeAmount))
          : isCashPayment && receipt.change_amount !== null && receipt.change_amount !== undefined
            ? detail("Change Given", formatMoney(receipt.change_amount))
            : "") +
        detail("Subtotal", formatMoney(receipt.grossSales)) +
        detail("Discount", discountDisplay(receipt)) +
        (hasRefund ? detail("Refund Status", refundStatusLabel(receipt)) : "") +
        (hasRefund ? detail("Refunded Amount", formatMoney(refundAmount)) : "") +
        detail("Total", formatMoney(receipt.totalAmount)) +
      '</div>' +
      '<section class="receipt-detail-section"><h3>Purchased Items</h3>' +
      '<div class="purchased-items-wrap">' +
      '<table class="detail-items keep-table"><thead><tr><th>Item</th><th>Qty Purchased</th><th>Qty Refunded</th><th>Qty Remaining</th><th>Unit Price</th><th>Line Total</th></tr></thead><tbody>' +
      (receipt.items || []).map(function (item) {
        const purchased = Number(item.quantity || 0);
        const refunded = Number(item.returnedQuantity ?? item.returned_quantity ?? 0);
        return '<tr data-detail-item="' + item.id + '">' +
          '<td>' + escapeHtml(item.name) + '</td>' +
          '<td>' + formatQuantity(purchased) + '</td>' +
          '<td>' + formatQuantity(refunded) + '</td>' +
          '<td>' + formatQuantity(Math.max(0, purchased - refunded)) + '</td>' +
          '<td>' + escapeHtml(formatMoney(item.unitPrice)) + '</td>' +
          '<td>' + escapeHtml(formatMoney(item.lineTotal)) + '</td>' +
        '</tr>';
      }).join("") + '</tbody></table></div></section>' +
      refundDetailsMarkup(receipt) +
      '</div>';
  }

  function refundDetailsMarkup(receipt) {
    const history = (receipt.refunds || receipt.refundHistory || receipt.refund_history || []).slice().sort(function (a, b) {
      return new Date(a.createdAt || a.created_at || 0).getTime() - new Date(b.createdAt || b.created_at || 0).getTime();
    });
    if (!history.length) return "";
    return '<section class="receipt-detail-section cashier-refund-details">' +
      '<h3>Refund Details</h3>' +
      '<div class="receipt-history-list">' + history.map(function (refund) {
        const type = refundTypeLabel(refund.refundType || refund.refund_type);
        const processedBy = personWithRole(
          refund.processedBy || refund.processed_by || refund.requestedBy || refund.requested_by || refund.cashierName || refund.cashier_name,
          refund.processedRole || refund.processed_role
        );
        const authorizedBy = personWithRole(
          refund.authorizedBy || refund.authorized_by,
          refund.authorizedRole || refund.authorized_role
        );
        const reference = refund.refundReference || refund.refund_reference || refund.reference || "N/A";
        const items = refund.items || refund.refundedItems || refund.refunded_items || [];
        const createdAt = formatDateTime(refund.createdAt || refund.created_at);
        return '<article>' +
          '<header class="refund-audit-header"><h4>Refund #' + escapeHtml(reference) + '</h4><strong>' + escapeHtml(formatMoney(refund.refundAmount || refund.refund_amount || 0)) + '</strong></header>' +
          '<dl class="refund-audit-summary">' +
            auditRow("Status", type) +
            auditRow("Date", createdAt) +
          '</dl>' +
          refundedItemsMarkup(items, refund) +
          loyaltyImpactMarkup(refund) +
          '<footer class="refund-audit-footer">' +
            auditPerson("Processed By", processedBy) +
            auditPerson("Authorized By", authorizedBy) +
          '</footer>' +
        '</article>';
      }).join("") + '</div>' +
    '</section>';
  }

  function refundedItemsMarkup(items, refund) {
    if (!items.length) return '<div class="receipt-detail-empty compact">No refunded item details recorded.</div>';
    return '<section class="refund-audit-items" aria-label="Refunded Items"><h5>Refunded Items</h5><div class="receipt-items-wrap"><table class="receipt-detail-table refund-items-table"><thead><tr><th>Product</th><th>Qty Refunded</th><th>Unit Price</th><th>Refund Amount</th><th>Reason</th></tr></thead><tbody>' +
      items.map(function (item) {
        const quantity = Number(item.quantityRefunded ?? item.quantity_refunded ?? item.refundQuantity ?? item.refund_quantity ?? item.quantity ?? 0);
        const price = Number(item.unitPrice ?? item.unit_price ?? 0);
        const amount = Number(item.refundAmount ?? item.refund_amount ?? quantity * price);
        const reason = item.reason || item.refundReason || item.refund_reason || refund.reason || refund.refundReason || refund.refund_reason || "N/A";
        return '<tr>' +
          '<td>' + escapeHtml(item.productName || item.product_name || item.itemName || item.item_name || item.name || "N/A") + '</td>' +
          '<td>' + escapeHtml(formatQuantity(quantity)) + '</td>' +
          '<td>' + escapeHtml(formatMoney(price)) + '</td>' +
          '<td>' + escapeHtml(formatMoney(amount)) + '</td>' +
          '<td>' + escapeHtml(reason) + '</td>' +
        '</tr>';
      }).join("") + '</tbody></table></div></section>';
  }

  function loyaltyImpactMarkup(refund) {
    const impact = normalizeLoyaltyImpact(refund.loyaltyAdjustments || refund.loyalty_adjustments || []);
    if (!impact.pointsReversed && !impact.pointsRestored) return "";
    return '<section class="refund-loyalty-impact">' +
      '<h5>Loyalty Impact</h5>' +
      '<dl>' +
        auditRow("Points Reversed", impact.pointsReversed ? "-" + formatPointsNumber(impact.pointsReversed) : "0") +
        (impact.balanceAfter !== null ? auditRow("Current Balance", formatPointsNumber(impact.balanceAfter) + " points") : "") +
        (impact.pointsRestored ? auditRow("Points Restored", "+" + formatPointsNumber(impact.pointsRestored)) : "") +
      '</dl>' +
      (impact.pointsRestored ? '<p>Reward points were restored because the redeemed reward item was refunded.</p>' : '') +
    '</section>';
  }

  function normalizeLoyaltyImpact(adjustments) {
    let pointsReversed = 0;
    let pointsRestored = 0;
    let balanceAfter = null;
    (Array.isArray(adjustments) ? adjustments : []).forEach(function (entry) {
      if (!entry || typeof entry !== "object") return;
      const earned = entry.earnedPointsAdjustment || entry.earned_points_adjustment || entry;
      pointsReversed += Number(earned.pointsReversed ?? earned.points_reversed ?? 0) || 0;
      if (earned.balanceAfter !== undefined || earned.balance_after !== undefined) {
        balanceAfter = Number(earned.balanceAfter ?? earned.balance_after);
      }
      const restorations = entry.rewardPointRestorations || entry.reward_point_restorations || [];
      (Array.isArray(restorations) ? restorations : []).forEach(function (restoration) {
        pointsRestored += Number(restoration.pointsRestored ?? restoration.points_restored ?? 0) || 0;
        if (restoration.balanceAfter !== undefined || restoration.balance_after !== undefined) {
          balanceAfter = Number(restoration.balanceAfter ?? restoration.balance_after);
        }
      });
      if (!restorations.length && (entry.pointsRestored !== undefined || entry.points_restored !== undefined)) {
        pointsRestored += Number(entry.pointsRestored ?? entry.points_restored ?? 0) || 0;
      }
    });
    return {
      pointsReversed: Math.max(0, pointsReversed),
      pointsRestored: Math.max(0, pointsRestored),
      balanceAfter: Number.isFinite(balanceAfter) ? balanceAfter : null
    };
  }

  function auditRow(label, value) {
    return '<div><dt>' + escapeHtml(label) + '</dt><dd>' + escapeHtml(value) + '</dd></div>';
  }

  function auditPerson(label, value) {
    return '<div><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></div>';
  }

  function formatPointsNumber(value) {
    return Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  }

  function refundStatusLabel(receipt) {
    const status = String(receipt.receiptStatus || receipt.receipt_status || receipt.status || "").toLowerCase();
    if (status === "refunded") return "Full Refund";
    if (status === "partially refunded") return "Partial Refund";
    return "No Refund";
  }

  function refundTypeLabel(value) {
    const type = String(value || "").trim().toLowerCase();
    return type === "full" || type === "full refund" ? "Full Refund" : "Partial Refund";
  }

  function personWithRole(name, role) {
    const person = String(name || "").trim();
    const roleLabel = String(role || "").trim().replace(/[_-]+/g, " ").replace(/\b\w/g, function (letter) { return letter.toUpperCase(); });
    if (!person) return "N/A";
    return person + (roleLabel ? " (" + roleLabel + ")" : "");
  }

  function closeDetail(page) {
    const modal = page.querySelector("[data-receipt-modal]");
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }

  function params(page) {
    syncTimeFilterState(page, { resetAllDayRange: false });
    return Object.assign(window.SakamotoReportFilters.fromPage(page), {
      search: page.querySelector("#receipt-search").value
    });
  }

  function populateFilters(page, filters) {
    const storeSelect = page.querySelector("#store-filter");
    const employeeSelect = page.querySelector("#employee-filter");
    const previousBranchId = storeSelect.value;
    const previousEmployeeId = employeeSelect.value;
    populateSelect(storeSelect, "All Branches", filters.stores || []);
    populateSelect(employeeSelect, page.classList.contains("owner-page") ? "All Cashiers" : "All Employees", filters.employees || []);
    applyBranchAccessVisibility(page, filters.stores || []);
    refreshSharedSelects(page);
    return storeSelect.value !== previousBranchId || employeeSelect.value !== previousEmployeeId;
  }

  function populateSelect(select, label, rows) {
    const options = rows || [];
    const current = select.value;
    const showAllOption = label !== "All Branches" ||
      !window.SakamotoStoreAccess ||
      window.SakamotoStoreAccess.canShowAllStoresOption(options);
    select.innerHTML = (showAllOption ? '<option value="">' + label + '</option>' : "") + options.map(function (row) {
      return '<option value="' + row.id + '">' + escapeHtml(row.name) + '</option>';
    }).join("");
    if (Array.from(select.options).some(option => option.value === current)) {
      select.value = current;
    } else {
      select.value = !showAllOption && options[0] ? String(options[0].id) : "";
    }
  }

  function applyBranchAccessVisibility(page, stores) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, stores);
    }
  }

  function refreshSharedSelects(page) {
    if (window.SakamotoResizeFilterSelects) {
      window.SakamotoResizeFilterSelects(page);
    }
  }

  function populateHours(page) {
    const labels = ["12 AM", "1 AM", "2 AM", "3 AM", "4 AM", "5 AM", "6 AM", "7 AM", "8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM", "4 PM", "5 PM", "6 PM", "7 PM", "8 PM", "9 PM", "10 PM", "11 PM"];
    ["[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      page.querySelector(selector).innerHTML = labels.map(function (label, hour) {
        return '<option value="' + hour + '">' + label + '</option>';
      }).join("");
    });
    page.querySelector("[data-start-hour]").value = "0";
    page.querySelector("[data-end-hour]").value = "23";
  }

  function syncTimeFilterState(page, options) {
    const settings = options || {};
    const timeFilter = page.querySelector("[data-time-filter]");
    const timeWrapper = timeFilter && timeFilter.closest(".time-filter");
    const timeControls = page.querySelector("[data-time-controls]");
    const startHour = page.querySelector("[data-start-hour]");
    const endHour = page.querySelector("[data-end-hour]");
    const isCustom = Boolean(timeFilter && timeFilter.value === "custom");

    if (timeControls) {
      timeControls.hidden = !isCustom;
      timeControls.toggleAttribute("hidden", !isCustom);
      timeControls.setAttribute("aria-hidden", String(!isCustom));
      timeControls.querySelectorAll("select, button").forEach(function (control) {
        control.disabled = !isCustom;
      });
    }

    if (timeWrapper) {
      timeWrapper.classList.toggle("custom-selected", isCustom);
      if (!isCustom) {
        timeWrapper.classList.remove("system-select-open");
        timeWrapper.querySelectorAll(".system-select-open").forEach(function (element) {
          element.classList.remove("system-select-open");
        });
        timeWrapper.querySelectorAll(".system-select-button[aria-expanded='true']").forEach(function (button) {
          button.setAttribute("aria-expanded", "false");
        });
      }
    }

    if (!isCustom && settings.resetAllDayRange !== false) {
      if (startHour) startHour.value = "0";
      if (endHour) endHour.value = "23";
    }

    return isCustom;
  }

  function updateSummary(page, summary) {
    page.querySelector("[data-total-receipts]").textContent = String(summary.totalReceipts || 0);
    page.querySelector("[data-total-sales]").textContent = formatMoney(summary.totalSalesAmount || 0);
    page.querySelector("[data-total-refunds]").textContent = formatMoney(summary.totalRefundAmount || 0);
  }

  function exportPdf(page, state) {
    const data = exportRows(page, state.filtered);
    const bodyRows = data.slice(1);
    if (!bodyRows.length) {
      window.SakamotoReportExportModal.showNoRecords(page, "receipts and refunds");
      return;
    }

    const pageWidth = 1191;
    const pageHeight = 842;
    const margin = 30;
    const tableWidth = pageWidth - margin * 2;
    const selected = selectedColumns(page);
    const weights = {
      receiptNumber: 1.5,
      dateTime: 1.3,
      storeName: 1.2,
      cashierName: 1.2,
      transactionType: 0.9,
      paymentMethod: 1.1,
      referenceNumber: 1.3,
      discount: 1.5,
      totalAmount: 1
    };
    const weightTotal = selected.reduce(function (total, column) {
      return total + (weights[column[0]] || 1);
    }, 0);
    let columnX = margin;
    const pdfColumns = selected.map(function (column, index) {
      const width = index === selected.length - 1
        ? pageWidth - margin - columnX
        : tableWidth * (weights[column[0]] || 1) / weightTotal;
      const pdfColumn = {
        x: columnX,
        width: width,
        align: column[0] === "discount" || column[0] === "totalAmount" ? "right" : "left"
      };
      columnX += width;
      return pdfColumn;
    });
    const rowCapacity = pageHeight - 132 - margin;
    const rowLayouts = bodyRows.map(function (row) {
      const wrapped = row.map(function (value, columnIndex) {
        return receiptPdfWrap(value, pdfColumns[columnIndex], 10);
      });
      const lineCount = wrapped.reduce(function (maximum, lines) {
        return Math.max(maximum, lines.length);
      }, 1);
      return { row: row, wrapped: wrapped, height: Math.max(18, lineCount * 12 + 6) };
    });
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
    if (currentRows.length) rowPages.push(currentRows);

    const dateRange = page.querySelector("[data-date-label]").textContent.trim();
    const search = page.querySelector("#receipt-search").value.trim();
    const metadata = [dateRange, search ? "Search: " + search : ""].filter(Boolean).join(" | ");
    const pages = rowPages.map(function (pageRows, pageIndex) {
      const commands = [];
      receiptPdfText(commands, "Receipts & Refunds", margin, pageHeight - 42, 18, "F2");
      receiptPdfCell(commands, metadata, { x: margin, width: tableWidth - 80, align: "left" }, pageHeight - 62, 9, "F1");
      receiptPdfText(commands, "Page " + (pageIndex + 1) + " of " + rowPages.length, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
      receiptPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);
      data[0].forEach(function (header, columnIndex) {
        receiptPdfCell(commands, header, pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
      });
      receiptPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

      let usedHeight = 0;
      pageRows.forEach(function (layout) {
        const y = pageHeight - 132 - usedHeight;
        layout.wrapped.forEach(function (lines, columnIndex) {
          lines.forEach(function (line, lineIndex) {
            const column = pdfColumns[columnIndex];
            const x = column.align === "right"
              ? Math.max(column.x, column.x + column.width - line.length * 10 * 0.48)
              : column.x;
            receiptPdfText(commands, line, x, y - lineIndex * 12, 10, "F1");
          });
        });
        usedHeight += layout.height;
        receiptPdfLine(commands, margin, pageHeight - 120 - usedHeight, pageWidth - margin, pageHeight - 120 - usedHeight, 0.35);
      });
      return commands.join("\n");
    });
    download("receipts-report.pdf", receiptsMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
  }

  function exportRows(page, receipts) {
    const selected = selectedColumns(page);
    return [selected.map(column => column[1])].concat(receipts.map(function (receipt) {
      return selected.map(function (column) {
        return receiptColumnText(receipt, column[0]);
      });
    }));
  }

  function selectedColumns(page) {
    const enabled = new Set(["receiptNumber"]);
    page.querySelectorAll("[data-column-toggle]:checked").forEach(function (toggle) {
      enabled.add(toggle.dataset.columnToggle);
    });
    return columns.filter(column => enabled.has(column[0]));
  }

  function applyVisibleColumns(page) {
    page.querySelectorAll("[data-column-toggle]").forEach(function (toggle) {
      page.querySelectorAll('[data-column="' + toggle.dataset.columnToggle + '"]').forEach(function (cell) {
        cell.hidden = !toggle.checked;
      });
    });
  }

  function receiptCellHtml(receipt, key) {
    if (key === "dateTime") return formatDateTimeCell(receipt.dateTime);
    if (key === "receiptNumber") {
      const receiptNumber = escapeHtml(receipt.receiptNumber || "N/A");
      const temporaryReference = receipt.temporaryOfflineReference || receipt.temporary_offline_reference || "";
      return receiptNumber + (temporaryReference
        ? '<span class="receipt-temporary-ref">Temporary Ref: ' + escapeHtml(temporaryReference) + '</span>'
        : "");
    }
    return escapeHtml(receiptColumnText(receipt, key));
  }

  function receiptColumnText(receipt, key) {
    if (key === "receiptNumber") return receipt.receiptNumber || "N/A";
    if (key === "dateTime") return formatDateTime(receipt.dateTime);
    if (key === "storeName") return receipt.storeName || "Unassigned Branch";
    if (key === "cashierName") return receipt.cashierName || "Unknown";
    if (key === "transactionType") return receipt.transactionType || "N/A";
    if (key === "paymentMethod") return receipt.paymentMethod || "N/A";
    if (key === "referenceNumber") return receipt.referenceNumber || "N/A";
    if (key === "discount") return discountDisplay(receipt);
    if (key === "totalAmount") return formatMoney(receipt.totalAmount);
    return "";
  }

  async function printReceipt(state, receipt) {
    const win = window.open("", "_blank", "width=420,height=640");
    if (!win) return;
    try {
      await loadReceiptConfiguration(state, true);
      win.document.write(printHtml(state, receipt));
      win.document.close();
      printReceiptWindowWhenReady(win);
    } catch (error) {
      win.document.open();
      win.document.write('<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;padding:20px"><h2>Receipt unavailable</h2><p>' + escapeHtml(error && error.message || "Unable to load the latest Receipt Setup.") + '</p></body></html>');
      win.document.close();
    }
  }

  function printHtml(state, receipt) {
    if (!window.SakamotoReceiptRenderer) throw new Error("Shared receipt renderer is not loaded.");
    const html = window.SakamotoReceiptRenderer.generateReceiptHTML(receipt, {
      receiptConfiguration: state.receiptConfiguration,
      title: receipt.receiptNumber
    });
    receiptReportPrintDebug("QR Code included in print payload", {
      hasQrSection: html.includes("receipt-loyalty-qr"),
      hasQrImage: html.includes("receipt-qr-image"),
      hasDataImage: html.includes("data:image/")
    });
    return html;
  }

  async function printReceiptWindowWhenReady(win) {
    return window.SakamotoReceiptRenderer.printReceiptWindowWhenReady(win, receiptReportPrintDebug);
  }

  async function loadReceiptConfiguration(state, force) {
    if (!force && state.receiptConfiguration && Object.keys(state.receiptConfiguration).length) return state.receiptConfiguration;
    try {
      const result = window.SakamotoApi && window.SakamotoApi.getStoreConfiguration
        ? await window.SakamotoApi.getStoreConfiguration("tax-info")
        : { settings: {} };
      state.receiptConfiguration = result.settings || {};
    } catch (error) {
      state.receiptConfiguration = {};
      if (force) throw new Error(error && error.message || "Unable to load the latest Receipt Setup.");
    }
    return state.receiptConfiguration;
  }

  function receiptReportPrintDebug(label, value) {
    try {
      console.info("[Receipt Report Print] " + label + ":", value);
    } catch (error) {}
  }

  function detail(label, value) {
    return '<div><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value || "N/A") + '</strong></div>';
  }

  function detailRow(label, value) {
    return '<div class="row"><span>' + escapeHtml(label) + '</span><span>' + escapeHtml(value || "N/A") + '</span></div>';
  }

  function discountDisplay(receipt) {
    const amount = Number(receipt && receipt.discountAmount || 0);
    const name = String(receipt && receipt.discountName || "").trim();
    if (!amount) return formatMoney(0);
    return formatMoney(amount) + (name ? " (" + name + ")" : "");
  }

  function receiptPdfWrap(value, column, size) {
    const limit = Math.max(1, Math.floor(column.width / (size * 0.48)));
    const words = receiptPdfSafe(value).split(/\s+/).filter(Boolean);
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

  function receiptPdfCell(commands, value, column, y, size, font) {
    const text = receiptPdfWrap(value, column, size)[0];
    const x = column.align === "right"
      ? Math.max(column.x, column.x + column.width - text.length * size * 0.48)
      : column.x;
    receiptPdfText(commands, text, x, y, size, font);
  }

  function receiptPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + receiptPdfEscape(value) + ") Tj ET");
  }

  function receiptPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function receiptPdfSafe(value) {
    return String(value == null ? "" : value)
      .replace(/₱/g, "PHP ")
      .replace(/[–—]/g, "-")
      .replace(/[^\x20-\x7E]/g, " ");
  }

  function receiptPdfEscape(value) {
    return receiptPdfSafe(value)
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function receiptsMinimalPdf(pageContents, width, height) {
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
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function formatMoney(value) {
    return "₱" + Number(value || 0).toFixed(2);
  }

  function formatQuantity(value) {
    const number = Number(value || 0);
    return Math.abs(number - Math.trunc(number)) < 0.001 ? String(Math.trunc(number)) : String(Math.round(number * 1000) / 1000);
  }

  function formatDateTime(value) {
    if (!value) return "N/A";
    return new Date(value).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
  }

  function formatDateTimeCell(value) {
    if (!value) return "N/A";
    const date = new Date(value);
    return '<span>' + escapeHtml(date.toLocaleDateString("en-PH", { dateStyle: "medium" })) + '</span><span>' + escapeHtml(date.toLocaleTimeString("en-PH", { timeStyle: "short" })) + '</span>';
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char];
    });
  }

  function injectReceiptsStyles() {
    if (document.querySelector("#receipts-live-styles")) return;
    const style = document.createElement("style");
    style.id = "receipts-live-styles";
    style.textContent = `
      .receipts-live-page .filter-control input,.receipts-live-page .filter-control select{border:0;background:transparent;font:inherit;font-weight:700;outline:0}
      .receipts-live-page .receipts-filter-bar{display:flex!important;align-items:center!important;gap:12px!important;flex-wrap:wrap!important;min-width:0!important;position:relative!important;z-index:6500!important}
      .receipts-live-page .receipts-filter-pill{display:inline-flex!important;align-items:center!important;gap:10px!important;min-height:42px!important;height:42px!important;width:fit-content!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;padding:0 13px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important;position:relative!important;z-index:13000!important;overflow:visible!important}
      .receipts-live-page .receipts-filter-pill>svg{flex:0 0 18px!important;width:18px!important;height:18px!important;color:#667085!important;stroke:currentColor!important;stroke-width:1.8!important;fill:none!important;display:block!important}
      .receipts-live-page .receipts-time-group{display:flex!important;align-items:center!important;gap:10px!important;flex-wrap:wrap!important;min-width:0!important;position:relative!important;z-index:13000!important}
      .receipts-live-page .custom-time-controls{display:flex;align-items:center;gap:8px;min-width:0}
      .receipts-live-page .custom-time-controls[hidden]{display:none!important}
      .receipts-live-page .receipts-time-select{height:42px!important;min-width:104px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important;font:inherit!important;font-size:.88rem!important;font-weight:700!important;padding:0 12px!important;outline:none!important}
      @media(min-width:761px){
        .owner-page .receipts-live-page .receipts-toolbar .receipts-time-group,
        .manager-page .receipts-live-page .receipts-toolbar .receipts-time-group{
          position:relative!important;
          flex:0 0 auto!important;
          width:auto!important;
          max-width:none!important;
          display:inline-flex!important;
          align-items:center!important;
          flex-wrap:nowrap!important;
          gap:8px!important;
          overflow:visible!important;
        }
        .owner-page .receipts-live-page .receipts-toolbar .custom-time-controls:not([hidden]),
        .manager-page .receipts-live-page .receipts-toolbar .custom-time-controls:not([hidden]){
          position:absolute!important;
          left:0!important;
          top:calc(100% + 8px)!important;
          display:flex!important;
          align-items:center!important;
          gap:8px!important;
          width:max-content!important;
          min-width:286px!important;
          max-width:min(360px,calc(100vw - 48px))!important;
          padding:8px!important;
          border:1px solid #d8dde3!important;
          border-radius:8px!important;
          background:#ffffff!important;
          box-shadow:0 12px 28px rgba(17,24,39,.14)!important;
          z-index:14010!important;
          white-space:nowrap!important;
        }
        .owner-page .receipts-live-page .receipts-toolbar .receipts-time-group:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]),
        .manager-page .receipts-live-page .receipts-toolbar .receipts-time-group:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]){
          visibility:hidden!important;
          opacity:0!important;
          pointer-events:none!important;
        }
        .owner-page .receipts-live-page .receipts-toolbar .custom-time-controls:not([hidden])::before,
        .manager-page .receipts-live-page .receipts-toolbar .custom-time-controls:not([hidden])::before{
          content:""!important;
          position:absolute!important;
          left:18px!important;
          top:-6px!important;
          width:10px!important;
          height:10px!important;
          background:#ffffff!important;
          border-left:1px solid #d8dde3!important;
          border-top:1px solid #d8dde3!important;
          transform:rotate(45deg)!important;
        }
        .owner-page .receipts-live-page .receipts-toolbar .custom-time-controls:not([hidden]) .receipts-time-select,
        .manager-page .receipts-live-page .receipts-toolbar .custom-time-controls:not([hidden]) .receipts-time-select{
          width:112px!important;
          min-width:112px!important;
          max-width:112px!important;
        }
      }
      .receipts-live-page .summary-grid{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:10px!important}
      .receipts-live-page .summary-card{min-width:0!important;min-height:0!important;border:1px solid #dde1e6!important;border-radius:6px!important;background:#ffffff!important;display:grid!important;align-items:start!important;gap:7px!important;padding:14px 16px!important;box-shadow:0 1px 3px rgba(17,24,39,.06)!important}
      .receipts-live-page .summary-card.incoming{border-left:4px solid #16a34a!important}
      .receipts-live-page .summary-card.outgoing{border-left:4px solid #dc2626!important}
      .receipts-live-page .summary-card.net{border-left:4px solid #475569!important}
      .receipts-live-page .summary-icon{display:none!important}
      .receipts-live-page .summary-label{color:#667085!important;font-size:.78rem!important;font-weight:800!important;line-height:1.2!important;margin:0!important;text-transform:none!important}
      .receipts-live-page .summary-value{color:#111827!important;font-size:1.1rem!important;font-weight:900!important;line-height:1.15!important;margin:0!important;overflow-wrap:anywhere!important}
      .owner-page .receipts-live-page .export-panel,.manager-page .receipts-live-page .export-panel{width:100%!important;max-width:none!important;min-width:0!important;margin:0!important;overflow:visible!important}
      .owner-page .receipts-live-page .export-header,.manager-page .receipts-live-page .export-header{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important;min-height:68px!important;padding:14px 16px!important;flex-wrap:nowrap!important;border-bottom:1px solid #edf0f3!important}
      .owner-page .receipts-live-page .export-header h2,.manager-page .receipts-live-page .export-header h2{flex:0 0 auto!important;margin:0!important;margin-right:auto!important;color:#111827!important;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;font-size:.95rem!important;font-weight:700!important;letter-spacing:0!important;line-height:1.2!important;text-transform:none!important;white-space:nowrap!important}
      .owner-page .receipts-live-page .export-actions,.manager-page .receipts-live-page .export-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;gap:12px!important;margin-left:auto!important;min-width:0!important;flex:1 1 auto!important;flex-wrap:nowrap!important}
      .receipts-live-page .table-wrap{overflow-x:auto!important;overflow-y:auto;max-width:100%;-webkit-overflow-scrolling:touch}
      .receipts-live-page .receipts-table{width:100%!important;min-width:1280px!important;table-layout:fixed!important;border-collapse:collapse}
      .receipts-live-page .receipts-table :is(th,td)[hidden]{display:none!important}
      .receipts-live-page .receipts-table th,.receipts-live-page .receipts-table td{box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;vertical-align:middle;white-space:normal!important;line-height:1.3}
      .receipts-live-page .receipts-table th{white-space:nowrap!important}
      .receipts-live-page .receipts-table th:nth-child(1),.receipts-live-page .receipts-table td:nth-child(1){width:190px;white-space:nowrap!important}
      .receipts-live-page .receipts-table th:nth-child(2),.receipts-live-page .receipts-table td:nth-child(2){width:140px;white-space:normal!important}
      .receipts-live-page .receipts-table th:nth-child(3),.receipts-live-page .receipts-table td:nth-child(3){width:150px;text-align:center}
      .receipts-live-page .receipts-table th:nth-child(4),.receipts-live-page .receipts-table td:nth-child(4){width:140px}
      .receipts-live-page .receipts-table th:nth-child(5),.receipts-live-page .receipts-table td:nth-child(5){width:110px}
      .receipts-live-page .receipts-table th:nth-child(6),.receipts-live-page .receipts-table td:nth-child(6){width:160px;text-align:center}
      .receipts-live-page .receipts-table th:nth-child(7),.receipts-live-page .receipts-table td:nth-child(7){width:150px}
      .receipts-live-page .receipts-table th:nth-child(8),.receipts-live-page .receipts-table td:nth-child(8){width:160px!important;padding-right:12px!important;padding-left:12px!important;text-align:center!important;white-space:nowrap!important}
      .receipts-live-page .receipts-table th:nth-child(9),.receipts-live-page .receipts-table td:nth-child(9){width:120px;text-align:center;white-space:nowrap!important}
      .receipts-live-page .receipt-date-cell span{display:block;white-space:nowrap}
      .receipts-live-page .receipt-search-field{display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;flex:0 1 320px!important;width:320px!important;min-width:220px!important;max-width:420px!important;height:38px!important;min-height:38px!important;gap:9px!important;padding:0 12px!important;box-sizing:border-box!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important;cursor:text!important}
      .receipts-live-page .receipt-search-field svg{width:18px!important;height:18px!important;color:#717680!important;flex:0 0 auto!important}
      .receipts-live-page .receipt-search-field input{width:100%!important;min-width:0!important;height:36px!important;border:0!important;outline:0!important;background:transparent!important;color:#20242a!important;font:inherit!important;font-size:.86rem!important;font-weight:700!important}
      .owner-page .receipts-live-page .export-actions>.receipt-export-select,.manager-page .receipts-live-page .export-actions>.receipt-export-select,.owner-page .receipts-live-page .export-actions>.system-export-wrapper:has(>.receipt-export-select),.manager-page .receipts-live-page .export-actions>.system-export-wrapper:has(>.receipt-export-select){box-sizing:border-box!important;flex:0 0 96px!important;width:96px!important;min-width:96px!important;max-width:96px!important;height:38px!important;min-height:38px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;font:inherit!important;font-size:.86rem!important;font-weight:800!important}
      .owner-page .receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button,.manager-page .receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button{box-sizing:border-box!important;width:96px!important;min-width:96px!important;max-width:96px!important;height:38px!important;min-height:38px!important}
      .receipts-live-page .fields-wrapper{position:relative}
      .receipts-live-page .fields-button{position:relative!important;min-width:154px!important;height:38px!important;display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;padding-left:12px!important;padding-right:38px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;font-size:.86rem!important;font-weight:800!important;line-height:1!important;letter-spacing:0!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important;white-space:nowrap!important}
      .receipts-live-page .fields-chevron{position:absolute;right:15px;top:50%;width:9px;height:9px;display:block;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:translateY(-65%) rotate(45deg);transition:transform 160ms ease}
      .receipts-live-page .fields-wrapper.open .fields-chevron{transform:translateY(-35%) rotate(225deg)}
      .receipts-live-page .fields-panel{position:absolute;right:0;top:calc(100% + 8px);z-index:15000;display:none;min-width:210px;max-height:min(320px,calc(100vh - 160px));overflow:auto;padding:10px;background:#fff;border:1px solid #dde1e6;border-radius:8px;box-shadow:0 18px 42px rgba(17,24,39,.16)}
      .receipts-live-page .fields-wrapper.open .fields-panel{display:grid;gap:6px}
      .receipts-live-page .fields-panel-title{color:#667085;font-size:.72rem;font-weight:800;text-transform:uppercase}
      .receipts-live-page .field-option{display:flex;align-items:center;gap:8px;min-height:34px;color:#20242a;font-size:.84rem;font-weight:750}
      .receipts-live-page .field-option.disabled{color:#667085}
      .receipt-row{cursor:pointer}.receipt-row:hover{background:#FFF1F3}
      .receipts-live-page .receipts-table td .receipt-temporary-ref{display:block!important;visibility:visible!important;overflow:visible!important;margin-top:3px;color:#667085;font-size:.3rem!important;font-weight:600;line-height:1.15;white-space:normal!important;text-overflow:clip!important}
      .receipt-detail-modal{position:fixed!important;inset:0!important;z-index:60000!important;display:grid!important;place-items:center!important;padding:24px!important;background:rgba(17,24,39,.42)!important;visibility:hidden;opacity:0;pointer-events:none;transition:opacity 120ms ease}
      .receipt-detail-modal.open{visibility:visible!important;opacity:1!important;pointer-events:auto!important}
      .receipt-detail-card{width:min(860px,100%)!important;max-height:calc(100vh - 48px)!important;overflow:auto!important;display:grid!important;gap:14px!important;background:#fff!important;border:1px solid #ccc!important;border-radius:2px!important;padding:18px!important;box-shadow:none!important;box-sizing:border-box!important}
      .receipt-detail-header,.receipt-detail-actions,.confirm-actions{display:flex;align-items:center;justify-content:space-between;gap:12px}
      .receipt-detail-header{flex-direction:row!important;flex-wrap:nowrap!important}
      .receipt-detail-header>div{flex:1 1 auto;min-width:0}
      .receipt-detail-header h2{margin:0;color:#111827;font-size:1rem;font-weight:750}.receipt-detail-header p{margin:4px 0 0;color:#475467;font-size:.9rem;font-weight:700;line-height:1.4}
      .modal-close-button,.receipt-detail-actions button{min-height:40px;border:1px solid #bbb!important;border-radius:2px!important;background:#f5f5f5!important;color:#222!important;display:inline-flex;align-items:center;justify-content:center;gap:9px;cursor:pointer;font:inherit;font-size:.88rem;font-weight:750;padding:0 14px}
      .receipt-detail-header .modal-close-button{flex:0 0 36px!important;width:36px!important;min-width:36px!important;max-width:36px!important;height:36px!important;min-height:36px!important;max-height:36px!important;padding:0!important}
      .receipt-detail-actions .primary-button{background:#333!important;border-color:#333!important;color:#fff!important}
      .detail-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0}
      .detail-grid div{border:1px solid #e5e7eb;border-radius:6px;padding:10px}.detail-grid span{display:block;color:#64748b;font-size:.75rem;font-weight:800}.detail-grid strong{display:block;margin-top:4px}
      .detail-items{width:100%;border-collapse:collapse;margin:12px 0}.detail-items th,.detail-items td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left}.detail-items th{color:#64748b;font-size:.78rem}
      .receipt-detail-section{display:grid;gap:10px;margin-top:16px}.receipt-detail-section+.receipt-detail-section{border-top:1px solid #ddd;padding-top:12px}.receipt-detail-section h3{margin:0;color:#222;font-size:.86rem;font-weight:700}.receipt-history-list{display:grid;gap:10px}.receipt-history-list article{display:grid;gap:12px;border:1px solid #d8dde3;border-radius:4px;background:#fff;padding:12px}.refund-audit-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.refund-audit-header h4{margin:0;color:#20242a;font-size:.9rem;font-weight:750;overflow-wrap:anywhere}.refund-audit-header>strong{color:#20242a;font-size:.95rem;white-space:nowrap}.refund-audit-summary,.refund-loyalty-impact dl{display:grid;gap:5px;margin:0}.refund-audit-summary>div,.refund-loyalty-impact dl>div{display:grid;grid-template-columns:74px minmax(0,1fr);gap:10px}.refund-audit-summary dt,.refund-loyalty-impact dt{color:#667085;font-size:.8rem;font-weight:600}.refund-audit-summary dd,.refund-loyalty-impact dd{margin:0;color:#20242a;font-size:.84rem;font-weight:500;overflow-wrap:anywhere}.refund-audit-items,.refund-loyalty-impact{display:grid;gap:7px}.refund-audit-items h5,.refund-loyalty-impact h5{margin:0;color:#20242a;font-size:.82rem;font-weight:750}.receipt-items-wrap{max-width:100%;overflow:auto}.receipt-detail-table{width:100%;border-collapse:collapse;table-layout:auto}.receipt-detail-table th,.receipt-detail-table td{border-bottom:1px solid #ddd;padding:9px 10px;text-align:left;vertical-align:middle;white-space:nowrap}.receipt-detail-table th{background:#f5f6f7;color:#222;font-size:.8rem;font-weight:700}.receipt-detail-table td{color:#222;font-size:.83rem;font-weight:400}.receipt-detail-table td:first-child{white-space:normal;overflow-wrap:anywhere}.refund-items-table{min-width:680px}.refund-loyalty-impact{padding-top:2px}.refund-loyalty-impact dl>div{grid-template-columns:112px minmax(0,1fr)}.refund-loyalty-impact p{margin:0;color:#667085;font-size:.78rem}.refund-audit-footer{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px;padding-top:2px}.refund-audit-footer>div{display:grid;grid-template-columns:112px minmax(0,1fr);gap:8px}.refund-audit-footer span{color:#667085;font-size:.78rem;font-weight:600}.refund-audit-footer strong{color:#20242a;font-size:.8rem;font-weight:600;overflow-wrap:anywhere}.receipt-detail-empty{min-height:80px;display:grid;place-items:center;color:#555;font-size:.84rem;text-align:center}.receipt-detail-empty.compact{min-height:48px}
      .refund-audit-summary{grid-template-columns:minmax(0,1fr) auto;align-items:start;width:100%}.refund-audit-summary>div{grid-template-columns:auto auto;justify-content:start;gap:6px}.refund-audit-summary>div:nth-child(2){justify-self:end}.refund-loyalty-impact dl{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;width:100%}.refund-loyalty-impact dl>div:nth-child(2),.refund-audit-footer>div:nth-child(2){justify-self:end;width:min(100%,300px);grid-template-columns:112px minmax(0,1fr)}.refund-loyalty-impact dl>div:nth-child(n+3){grid-column:1/-1}.refund-audit-footer{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
      .receipt-detail-error{color:#b91c1c;font-weight:800}
      @media(min-width:761px) and (max-width:980px){
        .owner-page .receipts-live-page.receipts-live-page .receipts-toolbar,
        .manager-page .receipts-live-page.receipts-live-page .receipts-toolbar{
          display:flex!important;
          align-items:center!important;
          justify-content:flex-start!important;
          flex-wrap:wrap!important;
          gap:10px!important;
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
          overflow:visible!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-toolbar>.report-date-range-picker,
        .manager-page .receipts-live-page.receipts-live-page .receipts-toolbar>.report-date-range-picker,
        .owner-page .receipts-live-page.receipts-live-page .receipts-toolbar>.date-picker,
        .manager-page .receipts-live-page.receipts-live-page .receipts-toolbar>.date-picker{
          flex:0 0 auto!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .report-date-range-picker .date-control,
        .manager-page .receipts-live-page.receipts-live-page .report-date-range-picker .date-control,
        .owner-page .receipts-live-page.receipts-live-page .date-control,
        .manager-page .receipts-live-page.receipts-live-page .date-control{
          width:auto!important;
          min-width:0!important;
          max-width:none!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar,
        .manager-page .receipts-live-page.receipts-live-page .receipts-filter-bar{
          display:flex!important;
          align-items:center!important;
          justify-content:flex-start!important;
          flex-wrap:wrap!important;
          gap:10px!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-time-group,
        .manager-page .receipts-live-page.receipts-live-page .receipts-time-group,
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-pill,
        .manager-page .receipts-live-page.receipts-live-page .receipts-filter-pill{
          flex:0 0 auto!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
      }
      @media(min-width:768px) and (max-width:991px){
        .owner-page .receipts-live-page.receipts-live-page .receipts-toolbar{
          display:flex!important;
          align-items:center!important;
          justify-content:flex-start!important;
          flex-wrap:wrap!important;
          gap:10px!important;
          width:100%!important;
          min-width:0!important;
          max-width:100%!important;
          overflow:visible!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-toolbar>.report-date-range-picker,
        .owner-page .receipts-live-page.receipts-live-page .receipts-toolbar>.date-picker{
          flex:0 1 auto!important;
          order:1!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar{
          display:contents!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar>.receipts-time-group{
          order:2!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar>.receipts-filter-pill{
          order:3!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar>.receipts-filter-pill:has([data-employee-filter]){
          order:4!important;
        }
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar>.receipts-time-group,
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar>.receipts-filter-pill,
        .owner-page .receipts-live-page.receipts-live-page .receipts-filter-bar>.receipts-time-group>.receipts-filter-pill{
          flex:0 1 auto!important;
          width:auto!important;
          min-width:0!important;
          max-width:100%!important;
        }
      }
      @media(max-width:980px){
        .owner-page .receipts-live-page .export-header,.manager-page .receipts-live-page .export-header{align-items:flex-start!important;flex-wrap:wrap!important}
        .owner-page .receipts-live-page .export-actions,.manager-page .receipts-live-page .export-actions{width:100%!important;flex:1 1 100%!important;flex-wrap:wrap!important}
        .receipts-live-page .receipt-search-field{flex:0 1 320px!important;width:320px!important;min-width:220px!important;max-width:420px!important}
      }
      @media(min-width:761px) and (max-width:900px){
        .owner-page .receipts-live-page .export-header,.manager-page .receipts-live-page .export-header{align-items:center!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:10px!important;padding-left:12px!important;padding-right:12px!important}
        .owner-page .receipts-live-page .export-actions,.manager-page .receipts-live-page .export-actions{display:flex!important;width:auto!important;flex:1 1 auto!important;flex-wrap:nowrap!important;justify-content:flex-end!important;gap:10px!important;margin-left:auto!important}
        .owner-page .receipts-live-page .export-actions .receipt-search-field,.manager-page .receipts-live-page .export-actions .receipt-search-field{flex:0 1 300px!important;width:min(300px,32vw)!important;min-width:240px!important;max-width:300px!important;height:38px!important;min-height:38px!important}
        .owner-page .receipts-live-page .export-actions>.receipt-export-select,.owner-page .receipts-live-page .export-actions>.system-export-wrapper:has(>.receipt-export-select),.manager-page .receipts-live-page .export-actions>.receipt-export-select,.manager-page .receipts-live-page .export-actions>.system-export-wrapper:has(>.receipt-export-select){flex-basis:84px!important;width:84px!important;min-width:84px!important;max-width:84px!important}
        .owner-page .receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button,.manager-page .receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button{width:84px!important;min-width:84px!important;max-width:84px!important}
        .owner-page .receipts-live-page .fields-wrapper,.owner-page .receipts-live-page .fields-button,.manager-page .receipts-live-page .fields-wrapper,.manager-page .receipts-live-page .fields-button{width:154px!important;min-width:154px!important;max-width:154px!important}
      }
      @media(max-width:760px){
        .receipts-live-page .summary-grid{grid-template-columns:1fr!important}
        .receipt-detail-header{align-items:center!important;flex-direction:row!important}.receipt-detail-actions{align-items:stretch;flex-direction:column}.receipt-detail-actions button{width:100%}.receipt-detail-header .modal-close-button{width:36px!important;min-width:36px!important;max-width:36px!important}.refund-audit-footer{grid-template-columns:repeat(2,minmax(0,1fr))}.refund-audit-header{align-items:flex-start}.refund-audit-summary>div{grid-template-columns:auto auto}
        .owner-page .receipt-detail-modal,.manager-page .receipt-detail-modal{box-sizing:border-box!important;display:flex!important;align-items:center!important;justify-content:center!important;place-items:center!important;max-height:100dvh!important;overflow:hidden!important;padding-block:max(2svh,env(safe-area-inset-top)) max(2svh,env(safe-area-inset-bottom))!important;padding-inline:max(2svw,env(safe-area-inset-left)) max(2svw,env(safe-area-inset-right))!important}
        .owner-page .receipt-detail-card,.manager-page .receipt-detail-card{box-sizing:border-box!important;width:min(100%,52rem)!important;max-height:100%!important;height:auto!important;min-height:0!important;border-radius:8px!important;margin:0!important;display:flex!important;flex-direction:column!important;overflow:hidden!important;background:#fff!important}
        .owner-page .receipt-detail-header,.manager-page .receipt-detail-header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex:0 0 auto!important;flex-direction:row!important;position:relative!important;top:auto!important;z-index:10!important;background:#fff!important;border-bottom:1px solid #e5e7eb!important;margin:-18px -18px 14px!important;padding:18px 18px 14px!important}
        .owner-page .receipt-detail-actions,.manager-page .receipt-detail-actions{position:sticky!important;bottom:0!important;z-index:10!important;background:#fff!important;border-top:1px solid #e5e7eb!important;margin:-18px -18px -18px!important;padding:14px 18px 18px!important;justify-content:center!important;text-align:center!important}
        .owner-page .receipt-detail-content,.manager-page .receipt-detail-content{flex:1 1 auto!important;min-height:0!important;max-width:100%!important;overflow-y:auto!important;overflow-x:hidden!important;-webkit-overflow-scrolling:touch!important;padding:0 18px!important}
        .owner-page .detail-scroll-wrap,.manager-page .detail-scroll-wrap{width:100%!important;min-height:100%!important;overflow:visible!important;padding-bottom:8px!important;box-sizing:border-box!important}
        .owner-page .detail-grid,.manager-page .detail-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:.625rem!important;width:100%!important;min-width:0!important;max-width:100%!important;margin:1rem 0!important}
        .owner-page .detail-grid div,.manager-page .detail-grid div{min-width:0!important;box-sizing:border-box!important;overflow-wrap:break-word!important}
        .owner-page .detail-grid span,.manager-page .detail-grid span{white-space:normal!important;line-height:1.25!important}
        .owner-page .detail-grid strong,.manager-page .detail-grid strong{white-space:normal!important;overflow-wrap:anywhere!important;line-height:1.3!important}
        .owner-page .purchased-items-wrap,.manager-page .purchased-items-wrap{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:visible!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-x:contain!important;scroll-behavior:smooth!important;scrollbar-width:thin!important;margin:0!important;padding:0 0 8px!important;box-sizing:border-box!important}
        .owner-page .purchased-items-wrap::-webkit-scrollbar,.manager-page .purchased-items-wrap::-webkit-scrollbar{height:12px!important}
        .owner-page .purchased-items-wrap::-webkit-scrollbar-track,.manager-page .purchased-items-wrap::-webkit-scrollbar-track{background:#edf0f3!important;border-radius:999px!important}
        .owner-page .purchased-items-wrap::-webkit-scrollbar-thumb,.manager-page .purchased-items-wrap::-webkit-scrollbar-thumb{background:#aeb6bf!important;border:3px solid #edf0f3!important;border-radius:999px!important}
        .owner-page .purchased-items-wrap .detail-items,.manager-page .purchased-items-wrap .detail-items{display:table!important;width:max-content!important;min-width:100%!important;max-width:none!important;border-collapse:collapse!important;border-spacing:0!important;table-layout:auto!important;margin:0!important}
        .owner-page .purchased-items-wrap .detail-items thead,.manager-page .purchased-items-wrap .detail-items thead{display:table-header-group!important}
        .owner-page .purchased-items-wrap .detail-items tbody,.manager-page .purchased-items-wrap .detail-items tbody{display:table-row-group!important}
        .owner-page .purchased-items-wrap .detail-items tr,.manager-page .purchased-items-wrap .detail-items tr{display:table-row!important;width:auto!important;min-width:0!important}
        .owner-page .purchased-items-wrap .detail-items th,.owner-page .purchased-items-wrap .detail-items td,.manager-page .purchased-items-wrap .detail-items th,.manager-page .purchased-items-wrap .detail-items td{display:table-cell!important;width:auto!important;min-width:0!important;padding:10px!important;border-bottom:1px solid #e5e7eb!important;white-space:nowrap!important;text-align:left!important;vertical-align:middle!important}
        .owner-page .purchased-items-wrap .detail-items th,.manager-page .purchased-items-wrap .detail-items th{background:#f5f6f7!important;color:#222!important;font-size:.78rem!important;font-weight:700!important}
        .owner-page .purchased-items-wrap .detail-items td,.manager-page .purchased-items-wrap .detail-items td{color:#222!important;font-size:.83rem!important;font-weight:400!important}
        .owner-page .purchased-items-wrap .detail-items td::before,.manager-page .purchased-items-wrap .detail-items td::before{content:none!important;display:none!important}
        .owner-page .receipt-detail-table,.manager-page .receipt-detail-table,.owner-page .refund-items-table,.manager-page .refund-items-table{display:table!important;width:max-content!important;min-width:980px!important;border-collapse:collapse!important;border-spacing:0!important;table-layout:auto!important;margin:12px 0!important}
        .owner-page .receipt-detail-table th,.owner-page .receipt-detail-table td,.manager-page .receipt-detail-table th,.manager-page .receipt-detail-table td,.owner-page .refund-items-table th,.owner-page .refund-items-table td,.manager-page .refund-items-table th,.manager-page .refund-items-table td{display:table-cell!important;padding:9px 10px!important;border-bottom:1px solid #ddd!important;white-space:nowrap!important;text-align:left!important;vertical-align:middle!important}
        .owner-page .receipt-detail-table th,.manager-page .receipt-detail-table th,.owner-page .refund-items-table th,.manager-page .refund-items-table th{background:#f5f6f7!important;color:#222!important;font-size:.8rem!important;font-weight:700!important}
        .owner-page .receipt-detail-table td,.manager-page .receipt-detail-table td,.owner-page .refund-items-table td,.manager-page .refund-items-table td{color:#222!important;font-size:.83rem!important;font-weight:400!important}
        .receipt-detail-section{display:block!important;margin-top:16px!important}.receipt-detail-section+.receipt-detail-section{border-top:1px solid #ddd!important;padding-top:12px!important}.receipt-detail-section h3{margin:0!important;color:#222!important;font-size:.86rem!important;font-weight:700!important;white-space:nowrap!important}
        .receipt-history-list{display:block!important}.receipt-history-list article{display:block!important;border:1px solid #d8dde3!important;border-radius:4px!important;background:#fff!important;padding:12px!important;margin-bottom:10px!important}
        .refund-audit-header{display:flex!important;align-items:flex-start!important;justify-content:space-between!important;gap:16px!important;flex-wrap:nowrap!important}.refund-audit-header h4{margin:0!important;color:#20242a!important;font-size:.9rem!important;font-weight:750!important;overflow-wrap:anywhere!important;white-space:nowrap!important}.refund-audit-header>strong{color:#20242a!important;font-size:.95rem!important;white-space:nowrap!important}
        .refund-audit-summary,.refund-loyalty-impact dl{display:table!important;width:max-content!important;min-width:480px!important;border-collapse:collapse!important;border-spacing:0!important;gap:0!important;margin:0!important}
        .refund-audit-summary>div,.refund-loyalty-impact dl>div{display:table-row!important}
        .refund-audit-summary dt,.refund-loyalty-impact dt,.refund-audit-summary dd,.refund-loyalty-impact dd{display:table-cell!important;padding:5px 10px!important;vertical-align:middle!important;white-space:nowrap!important}
        .refund-audit-summary dt,.refund-loyalty-impact dt{color:#667085!important;font-size:.8rem!important;font-weight:600!important}
        .refund-audit-summary dd,.refund-loyalty-impact dd{margin:0!important;color:#20242a!important;font-size:.84rem!important;font-weight:500!important;overflow-wrap:normal!important;white-space:nowrap!important}
        .refund-audit-items,.refund-loyalty-impact{display:block!important;gap:7px!important}
        .refund-audit-items h5,.refund-loyalty-impact h5{margin:0!important;color:#20242a!important;font-size:.82rem!important;font-weight:750!important;white-space:nowrap!important}
        .receipt-items-wrap{width:100%!important;overflow-x:auto!important;-webkit-overflow-scrolling:touch!important}
        .refund-loyalty-impact dl>div{display:table-row!important}
        .refund-loyalty-impact p{margin:0!important;color:#667085!important;font-size:.78rem!important;white-space:nowrap!important}
        .refund-audit-footer{display:table!important;width:max-content!important;min-width:480px!important;border-collapse:collapse!important;border-spacing:0!important;gap:18px!important}
        .refund-audit-footer>div{display:table-row!important}
        .refund-audit-footer>div>span,.refund-audit-footer>div>strong{display:table-cell!important;padding:5px 10px!important;vertical-align:middle!important;white-space:nowrap!important}
        .owner-page .receipts-live-page .receipts-toolbar,.manager-page .receipts-live-page .receipts-toolbar{display:grid!important;grid-template-columns:1fr!important;align-items:stretch!important;gap:10px!important;width:100%!important;overflow:visible!important}
        .owner-page .receipts-live-page .receipts-toolbar>.report-date-range-picker,.owner-page .receipts-live-page .report-date-range-picker,.owner-page .receipts-live-page .report-date-range-picker .date-control,.owner-page .receipts-live-page .receipts-toolbar>.date-picker,.owner-page .receipts-live-page .date-picker,.owner-page .receipts-live-page .date-control,.manager-page .receipts-live-page .receipts-toolbar>.report-date-range-picker,.manager-page .receipts-live-page .report-date-range-picker,.manager-page .receipts-live-page .report-date-range-picker .date-control,.manager-page .receipts-live-page .receipts-toolbar>.date-picker,.manager-page .receipts-live-page .date-picker,.manager-page .receipts-live-page .date-control{width:100%!important;min-width:0!important;max-width:100%!important}
        .owner-page .receipts-live-page .report-date-range-picker .date-actions,.owner-page .receipts-live-page .date-picker .date-actions,.manager-page .receipts-live-page .report-date-range-picker .date-actions,.manager-page .receipts-live-page .date-picker .date-actions{display:flex!important;flex-direction:row!important;justify-content:stretch!important;gap:7px!important;width:100%!important}
        .owner-page .receipts-live-page .report-date-range-picker .date-actions button,.owner-page .receipts-live-page .date-picker .date-actions button,.manager-page .receipts-live-page .report-date-range-picker .date-actions button,.manager-page .receipts-live-page .date-picker .date-actions button{flex:1 1 0!important;width:auto!important;min-width:0!important}
        .owner-page .receipts-live-page .receipts-filter-bar,.manager-page .receipts-live-page .receipts-filter-bar{display:grid!important;grid-template-columns:1fr!important;gap:10px!important;width:100%!important;visibility:visible!important;opacity:1!important}
        .owner-page .receipts-live-page .receipts-filter-pill,.manager-page .receipts-live-page .receipts-filter-pill{width:100%!important;min-height:44px!important;height:44px!important;justify-content:space-between!important;visibility:visible!important;opacity:1!important}
        .owner-page .receipts-live-page .receipts-filter-pill.system-select-control,.manager-page .receipts-live-page .receipts-filter-pill.system-select-control,.owner-page .receipts-live-page .receipts-filter-pill.system-select-control>.system-select-button,.manager-page .receipts-live-page .receipts-filter-pill.system-select-control>.system-select-button{box-sizing:border-box!important;width:100%!important;min-width:0!important;max-width:100%!important}
        .owner-page .receipts-live-page .receipts-time-group,.manager-page .receipts-live-page .receipts-time-group{display:flex!important;flex-wrap:wrap!important;width:100%!important;visibility:visible!important;opacity:1!important}
        .owner-page .receipts-live-page .custom-time-controls,.manager-page .receipts-live-page .custom-time-controls{width:100%;display:none;grid-template-columns:1fr 1fr;gap:10px}
        .owner-page .receipts-live-page .custom-time-controls:not([hidden]),.manager-page .receipts-live-page .custom-time-controls:not([hidden]){display:grid!important}
        .owner-page .receipts-live-page .receipts-time-group:has(.custom-time-controls:not([hidden])),.manager-page .receipts-live-page .receipts-time-group:has(.custom-time-controls:not([hidden])){display:grid!important;grid-template-columns:minmax(136px,1fr) minmax(142px,1.08fr)!important;align-items:center!important;gap:6px!important;width:100%!important;max-width:none!important}
        .owner-page .receipts-live-page .receipts-time-group:has(.custom-time-controls:not([hidden])) .receipts-filter-pill,.manager-page .receipts-live-page .receipts-time-group:has(.custom-time-controls:not([hidden])) .receipts-filter-pill{width:auto!important;min-width:0!important;max-width:none!important;padding-left:8px!important;padding-right:8px!important;gap:6px!important}
        .owner-page .receipts-live-page .receipts-time-group .custom-time-controls:not([hidden]),.manager-page .receipts-live-page .receipts-time-group .custom-time-controls:not([hidden]){display:flex!important;align-items:center!important;gap:5px!important;width:auto!important;min-width:0!important;max-width:none!important}
        .owner-page .receipts-live-page .receipts-time-group .custom-time-controls:not([hidden]) span,.manager-page .receipts-live-page .receipts-time-group .custom-time-controls:not([hidden]) span{flex:0 0 auto!important;font-size:.72rem!important;line-height:1!important}
        .owner-page .receipts-live-page .receipts-time-group .custom-time-controls:not([hidden]) .receipts-time-select,.manager-page .receipts-live-page .receipts-time-group .custom-time-controls:not([hidden]) .receipts-time-select{flex:1 1 0!important;width:auto!important;min-width:58px!important;max-width:none!important;height:38px!important;min-height:38px!important;padding-left:8px!important;padding-right:20px!important;font-size:.78rem!important}
        .owner-page .report-page.receipts-live-page .export-header:has(.export-actions),.manager-page .report-page.receipts-live-page .export-header:has(.export-actions){display:grid!important;grid-template-columns:minmax(0,1fr) 116px!important;grid-template-areas:"title title" "search search" "export fields"!important;align-items:center!important;justify-content:stretch!important;gap:8px!important;min-height:0!important;padding:10px 12px!important}
        .owner-page .receipts-live-page .export-header h2,.manager-page .receipts-live-page .export-header h2{grid-area:title!important;min-width:0!important;margin:0!important;font-size:.86rem!important;line-height:1.2!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
        .owner-page .receipts-live-page .export-actions,.manager-page .receipts-live-page .export-actions{display:contents!important;width:auto!important;min-width:0!important;margin:0!important}
        .owner-page .report-page.receipts-live-page .export-header:has(.export-actions) .export-actions>.receipt-export-select,.owner-page .report-page.receipts-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper:has(>.receipt-export-select),.manager-page .report-page.receipts-live-page .export-header:has(.export-actions) .export-actions>.receipt-export-select,.manager-page .report-page.receipts-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper:has(>.receipt-export-select){grid-area:export!important;justify-self:start!important;width:78px!important;min-width:78px!important;max-width:78px!important;height:34px!important;min-height:34px!important;padding:0 22px 0 9px!important;font-size:.72rem!important}
        .owner-page .report-page.receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button,.manager-page .report-page.receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button{width:78px!important;min-width:78px!important;max-width:78px!important;height:34px!important;min-height:34px!important;padding-left:9px!important;padding-right:22px!important;font-size:.72rem!important}
        .owner-page .report-page.receipts-live-page .export-header:has(.export-actions) .fields-wrapper,.manager-page .report-page.receipts-live-page .export-header:has(.export-actions) .fields-wrapper{grid-area:fields!important;justify-self:end!important;width:116px!important;min-width:116px!important;max-width:116px!important}
        .owner-page .receipts-live-page .fields-button,.manager-page .receipts-live-page .fields-button{width:116px!important;min-width:116px!important;max-width:116px!important;height:34px!important;min-height:34px!important;justify-content:flex-start!important;padding-left:9px!important;padding-right:24px!important;font-size:.72rem!important;letter-spacing:0!important;white-space:nowrap!important}
        .owner-page .receipts-live-page .fields-chevron,.manager-page .receipts-live-page .fields-chevron{right:9px!important;width:5px!important;height:5px!important;border-right-width:1.5px!important;border-bottom-width:1.5px!important}
        .owner-page .receipts-live-page .fields-panel,.manager-page .receipts-live-page .fields-panel{right:0!important;max-width:min(250px,calc(100vw - 48px))!important}
        .owner-page .receipts-live-page .receipt-search-field,.manager-page .receipts-live-page .receipt-search-field{grid-area:search!important;display:inline-flex!important;align-items:center!important;align-self:center!important;justify-self:stretch!important;flex:0 0 38px!important;width:100%!important;min-width:0!important;max-width:100%!important;height:38px!important;min-height:38px!important;max-height:38px!important;margin:0!important;overflow:hidden!important}
        .owner-page .receipts-live-page .receipt-search-field input,.manager-page .receipts-live-page .receipt-search-field input{width:100%!important;min-width:0!important;height:36px!important;min-height:0!important;font-size:.78rem!important}
        .owner-page .receipts-live-page .table-wrap,.manager-page .receipts-live-page .table-wrap{overflow-x:auto!important;overflow-y:auto!important;padding-bottom:6px!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important}
        .owner-page .receipts-live-page .receipts-table,.manager-page .receipts-live-page .receipts-table{display:table!important;width:max-content!important;min-width:1180px!important;border-collapse:collapse!important;border-spacing:0!important;table-layout:auto!important}
        .owner-page .receipts-live-page .receipts-table thead,.manager-page .receipts-live-page .receipts-table thead{position:static!important;display:table-header-group!important;width:auto!important;height:auto!important;overflow:visible!important;clip:auto!important}
        .owner-page .receipts-live-page .receipts-table tbody,.manager-page .receipts-live-page .receipts-table tbody{display:table-row-group!important;gap:0!important}
        .owner-page .receipts-live-page .receipts-table tr,.owner-page .receipts-live-page .receipts-table tbody tr,.manager-page .receipts-live-page .receipts-table tr,.manager-page .receipts-live-page .receipts-table tbody tr{display:table-row!important;grid-template-columns:none!important;border:0!important;border-radius:0!important;background:transparent!important;overflow:visible!important}
        .owner-page .receipts-live-page .receipts-table th,.owner-page .receipts-live-page .receipts-table td,.owner-page .receipts-live-page .receipts-table tbody td,.manager-page .receipts-live-page .receipts-table th,.manager-page .receipts-live-page .receipts-table td,.manager-page .receipts-live-page .receipts-table tbody td{display:table-cell!important;gap:0!important;min-width:auto!important;padding:14px 16px!important;border:0!important;border-bottom:1px solid #edf0f3!important;white-space:nowrap!important;text-align:left!important;overflow-wrap:normal!important}
        .owner-page .receipts-live-page .receipts-table th:last-child,.owner-page .receipts-live-page .receipts-table td:last-child,.manager-page .receipts-live-page .receipts-table th:last-child,.manager-page .receipts-live-page .receipts-table td:last-child{text-align:right!important}
        .owner-page .receipts-live-page .receipts-table :is(th,td)[hidden],.manager-page .receipts-live-page .receipts-table :is(th,td)[hidden]{display:none!important}
        .owner-page .receipts-live-page .receipts-table td::before,.owner-page .receipts-live-page .receipts-table tbody td::before,.manager-page .receipts-live-page .receipts-table td::before,.manager-page .receipts-live-page .receipts-table tbody td::before{content:none!important;display:none!important}
      }
      @media(max-width:340px){
        .owner-page .report-page.receipts-live-page .export-header:has(.export-actions),.manager-page .report-page.receipts-live-page .export-header:has(.export-actions){grid-template-columns:minmax(0,1fr) 104px!important;gap:8px!important;padding-left:10px!important;padding-right:10px!important}
        .owner-page .receipts-live-page .export-header h2,.manager-page .receipts-live-page .export-header h2{font-size:.74rem!important}
        .owner-page .receipts-live-page .receipt-export-select,.owner-page .receipts-live-page .export-actions>.system-export-wrapper:has(>.receipt-export-select),.manager-page .receipts-live-page .receipt-export-select,.manager-page .receipts-live-page .export-actions>.system-export-wrapper:has(>.receipt-export-select){width:62px!important;min-width:62px!important;max-width:62px!important;padding-left:7px!important;padding-right:16px!important}
        .owner-page .receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button,.manager-page .receipts-live-page .system-export-wrapper:has(>.receipt-export-select)>.system-select-button{width:62px!important;min-width:62px!important;max-width:62px!important;padding-left:7px!important;padding-right:16px!important;font-size:.64rem!important}
        .owner-page .receipts-live-page .fields-wrapper,.owner-page .receipts-live-page .fields-button,.manager-page .receipts-live-page .fields-wrapper,.manager-page .receipts-live-page .fields-button{width:104px!important;min-width:104px!important;max-width:104px!important}
        .owner-page .receipts-live-page .fields-button,.manager-page .receipts-live-page .fields-button{padding-left:8px!important;padding-right:22px!important;font-size:.68rem!important}
      }
    `;
    style.textContent += `
      .receipts-live-page .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .owner-page .receipts-live-page .export-header h2,
      .manager-page .receipts-live-page .export-header h2 { color: #171717 !important; }
      .receipts-live-page .receipts-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
      @media (min-width: 320px) and (max-width: 480px) {
        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .receipt-export-select,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .receipt-export-select,
        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .system-export-wrapper:has(> .receipt-export-select),
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .system-export-wrapper:has(> .receipt-export-select) {
          box-sizing: border-box !important;
          grid-area: export !important;
          justify-self: end !important;
          width: 78px !important;
          min-width: 78px !important;
          max-width: 78px !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .system-export-wrapper:has(> .receipt-export-select) > .system-select-button,
        .manager-page.manager-page .report-page.receipts-live-page .system-export-wrapper:has(> .receipt-export-select) > .system-select-button {
          box-sizing: border-box !important;
          width: 78px !important;
          min-width: 78px !important;
          max-width: 78px !important;
          height: 28px !important;
          min-height: 28px !important;
          padding: 0 18px 0 7px !important;
          font-size: 0.64rem !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .receipt-export-select {
          height: 28px !important;
          min-height: 28px !important;
          padding: 0 18px 0 7px !important;
          font-size: 0.64rem !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper {
          box-sizing: border-box !important;
          width: 116px !important;
          min-width: 116px !important;
          max-width: 116px !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button {
          box-sizing: border-box !important;
          display: inline-flex !important;
          justify-content: flex-start !important;
          width: 116px !important;
          min-width: 116px !important;
          max-width: 116px !important;
          height: 28px !important;
          min-height: 28px !important;
          max-height: 28px !important;
          padding: 0 18px 0 7px !important;
          border-radius: 6px !important;
          font-family: Arial, Helvetica, sans-serif !important;
          font-size: 0.64rem !important;
          line-height: 1 !important;
          white-space: nowrap !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button > span:first-child,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button > span:first-child {
          font-family: Arial, Helvetica, sans-serif !important;
          font-size: 10.24px !important;
          font-weight: 750 !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button > .fields-chevron,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button > .fields-chevron {
          right: 9px !important;
          top: 50% !important;
          width: 5px !important;
          height: 5px !important;
          border-right-width: 1px !important;
          border-bottom-width: 1px !important;
          transform: translateY(-78%) rotate(45deg) !important;
          transition: none !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-button > .fields-chevron,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-button > .fields-chevron {
          transform: translateY(-78%) rotate(45deg) !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel {
          box-sizing: border-box !important;
          top: calc(100% + 8px) !important;
          right: 0 !important;
          left: auto !important;
          width: min(190px, calc(100vw - 24px)) !important;
          min-width: 0 !important;
          max-width: min(190px, calc(100vw - 24px)) !important;
          max-height: min(220px, calc(100vh - 24px)) !important;
          padding: 10px !important;
          gap: 6px !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          border: 1px solid #d8dde3 !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          box-shadow: 0 8px 24px rgba(17, 24, 39, 0.16) !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .fields-panel-title,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .fields-panel-title {
          min-width: 0 !important;
          margin: 0 0 2px !important;
          color: #20242a !important;
          font-size: 0.84rem !important;
          font-weight: 500 !important;
          line-height: 1.25 !important;
          text-transform: none !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option {
          box-sizing: border-box !important;
          display: flex !important;
          align-items: center !important;
          gap: 10px !important;
          width: 100% !important;
          min-width: 0 !important;
          min-height: 32px !important;
          margin: 0 !important;
          padding: 5px 8px !important;
          border-radius: 4px !important;
          background: #ffffff !important;
          color: #20242a !important;
          font-size: 0.86rem !important;
          font-weight: 700 !important;
          line-height: 1.25 !important;
          white-space: normal !important;
        }

        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option > input,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper.open > .fields-panel > .field-option > input {
          flex: 0 0 16px !important;
          width: 17px !important;
          height: 17px !important;
          accent-color: #20242a !important;
          margin: 0 !important;
        }
      }

      @media (max-width: 340px) {
        .owner-page.owner-page .report-page.receipts-live-page .export-header,
        .manager-page.manager-page .report-page.receipts-live-page .export-header {
          grid-template-columns: minmax(0, 1fr) 104px !important;
        }
        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .receipt-export-select,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .receipt-export-select,
        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .system-export-wrapper:has(> .receipt-export-select),
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) > .export-actions > .system-export-wrapper:has(> .receipt-export-select),
        .owner-page.owner-page .report-page.receipts-live-page .system-export-wrapper:has(> .receipt-export-select) > .system-select-button,
        .manager-page.manager-page .report-page.receipts-live-page .system-export-wrapper:has(> .receipt-export-select) > .system-select-button {
          width: 62px !important;
          min-width: 62px !important;
          max-width: 62px !important;
        }
        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper,
        .owner-page.owner-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button,
        .manager-page.manager-page .report-page.receipts-live-page .export-panel > .export-header:has(.export-actions) .fields-wrapper > .fields-button {
          width: 104px !important;
          min-width: 104px !important;
          max-width: 104px !important;
        }
      }
    `;
    document.head.appendChild(style);
  }
})();
