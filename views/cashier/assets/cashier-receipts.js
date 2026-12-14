(function () {
  const DASH = "—";
  const DETAIL_COLSPAN = 8;
  const state = {
    allReceipts: [],
    receipts: [],
    selectedReceipt: null,
    authorization: null,
    refundDraft: null,
    refundProcessing: false,
    receiptConfigurations: {},
    securitySettings: {},
    securitySettingsReady: null,
    availableDateRange: null,
    showAvailableDateRange: true,
    searchTimer: null,
    loadSequence: 0,
    page: 1,
    pageSize: 10
  };

  const receiptList = document.querySelector("[data-receipts-list]");
  const receiptSearch = document.querySelector("[data-receipt-search]");
  const receiptSort = document.querySelector("[data-receipt-sort]");
  const receiptDateFrom = document.querySelector("[data-receipt-date-from]");
  const receiptDateTo = document.querySelector("[data-receipt-date-to]");
  const receiptDatePicker = document.querySelector("[data-receipt-date-picker]");
  const receiptDateToggle = document.querySelector("[data-receipt-date-toggle]");
  const receiptDateLabel = document.querySelector("[data-receipt-date-label]");
  const receiptDateApply = document.querySelector("[data-receipt-date-apply]");
  const receiptDateClear = document.querySelector("[data-receipt-date-clear]");
  const receiptQuickRangeButtons = Array.from(document.querySelectorAll("[data-receipt-range]"));
  const receiptMessage = document.querySelector("[data-receipt-message]");
  const receiptPagination = document.querySelector("[data-receipt-pagination]");
  const receiptPreviousPage = document.querySelector("[data-receipt-page-previous]");
  const receiptNextPage = document.querySelector("[data-receipt-page-next]");
  const receiptPageInput = document.querySelector("[data-receipt-page-input]");
  const receiptPageTotal = document.querySelector("[data-receipt-page-total]");
  const receiptPageSize = document.querySelector("[data-receipt-page-size]");

  if (!receiptList) return;

  if (receiptDateFrom && receiptDateTo && !receiptDateFrom.value && !receiptDateTo.value) {
    const defaultRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    receiptDateFrom.value = defaultRange[0];
    receiptDateTo.value = defaultRange[1];
    state.showAvailableDateRange = false;
    updateDateRangeLabel();
  }

  createReceiptModals();
  bindReceiptFilters();
  bindReceiptPagination();
  bindReceiptRows();
  bindReceiptModals();
  state.securitySettingsReady = loadBranchSecuritySettings();
  loadReceipts();

  function bindReceiptFilters() {
    if (receiptSearch) {
      receiptSearch.addEventListener("input", function () {
        window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(loadReceipts, 180);
      });
      receiptSearch.addEventListener("search", loadReceipts);
    }
    if (receiptSort) receiptSort.addEventListener("change", loadReceipts);
    if (receiptDateToggle && receiptDatePicker) {
      receiptDateToggle.addEventListener("click", function () {
        const isOpen = receiptDatePicker.classList.toggle("open");
        receiptDateToggle.setAttribute("aria-expanded", String(isOpen));
      });
    }
    receiptQuickRangeButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        const ranges = receiptDateRanges();
        const selectedRange = button.dataset.receiptRange || "all";
        const dates = ranges[selectedRange] || ranges.all;
        setReceiptDateRange(dates[0], dates[1], selectedRange, true);
        closeDatePicker();
      });
    });
    [receiptDateFrom, receiptDateTo].forEach(function (field) {
      if (field) {
        field.addEventListener("change", function () {
          state.showAvailableDateRange = false;
          setActiveReceiptRange("");
          updateDateRangeLabel();
        });
      }
    });
    if (receiptDateApply) {
      receiptDateApply.addEventListener("click", function () {
        closeDatePicker();
        state.showAvailableDateRange = false;
        setActiveReceiptRange("");
        updateDateRangeLabel();
        loadReceipts();
      });
    }
    if (receiptDateClear) {
      receiptDateClear.addEventListener("click", function () {
        if (receiptDateFrom) receiptDateFrom.value = "";
        if (receiptDateTo) receiptDateTo.value = "";
        closeDatePicker();
        state.showAvailableDateRange = false;
        setActiveReceiptRange("all");
        updateDateRangeLabel();
        loadReceipts();
      });
    }
    document.addEventListener("click", function (event) {
      if (receiptDatePicker && !receiptDatePicker.contains(event.target)) closeDatePicker();
    });
  }

  function bindReceiptRows() {
    receiptList.addEventListener("click", function (event) {
      const row = event.target.closest("[data-receipt-id]");
      if (!row) return;
      openReceiptDetails(row.dataset.receiptId);
    });
    receiptList.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      const row = event.target.closest("[data-receipt-id]");
      if (!row) return;
      event.preventDefault();
      openReceiptDetails(row.dataset.receiptId);
    });
  }

  function bindReceiptPagination() {
    if (!receiptPagination) return;
    if (receiptPreviousPage) {
      receiptPreviousPage.addEventListener("click", function () {
        if (state.page <= 1) return;
        state.page -= 1;
        renderReceiptRows();
      });
    }
    if (receiptNextPage) {
      receiptNextPage.addEventListener("click", function () {
        const totalPages = receiptPageCount();
        if (state.page >= totalPages) return;
        state.page += 1;
        renderReceiptRows();
      });
    }
    if (receiptPageInput) {
      receiptPageInput.addEventListener("change", applyReceiptPageInput);
      receiptPageInput.addEventListener("keydown", function (event) {
        if (event.key !== "Enter") return;
        event.preventDefault();
        applyReceiptPageInput();
      });
    }
    if (receiptPageSize) {
      receiptPageSize.addEventListener("change", function () {
        state.pageSize = Number(receiptPageSize.value) || 10;
        state.page = 1;
        renderReceiptRows();
      });
    }
  }

  function applyReceiptPageInput() {
    const totalPages = receiptPageCount();
    const requestedPage = Math.trunc(Number(receiptPageInput && receiptPageInput.value));
    state.page = Math.min(totalPages, Math.max(1, Number.isFinite(requestedPage) ? requestedPage : 1));
    renderReceiptRows();
  }

  function bindReceiptModals() {
    document.addEventListener("click", function (event) {
      const closeButton = event.target.closest("[data-receipt-modal-close]");
      if (closeButton) {
        const modal = closeButton.closest(".receipt-modal");
        if (modal === confirmModalElement() && state.refundProcessing) return;
        closeModal(modal);
        return;
      }
      if (event.target.matches("[data-receipt-modal-backdrop]")) {
        const modal = event.target.closest(".receipt-modal");
        if (modal === confirmModalElement() && state.refundProcessing) return;
        closeModal(modal);
      }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      closeDatePicker();
      const openModals = Array.from(document.querySelectorAll(".receipt-modal:not([hidden])"));
      const activeModal = openModals[openModals.length - 1];
      if (activeModal === confirmModalElement() && state.refundProcessing) return;
      if (activeModal) closeModal(activeModal);
    });

    const detailsModal = detailsModalElement();
    const authForm = document.querySelector("[data-refund-auth-form]");
    const configForm = document.querySelector("[data-refund-config-form]");
    const confirmForm = document.querySelector("[data-refund-confirm-form]");
    const partialItems = document.querySelector("[data-partial-refund-items]");

    if (detailsModal) {
      detailsModal.addEventListener("click", function (event) {
        if (event.target.closest("[data-reprint-receipt]")) reprintSelectedReceipt(event.target.closest("[data-reprint-receipt]"));
        if (event.target.closest("[data-start-refund]")) openRefundAuthorization();
      });
    }
    if (authForm) authForm.addEventListener("submit", submitRefundAuthorization);
    if (configForm) {
      configForm.addEventListener("change", function (event) {
        if (event.target.matches("[name='refundType']")) renderRefundConfiguration();
      });
      configForm.addEventListener("submit", openRefundConfirmation);
    }
    if (partialItems) {
      partialItems.addEventListener("input", function (event) {
        if (!event.target.matches("[data-refund-qty]")) return;
        clampRefundQuantity(event.target);
        refreshPartialRefundTotals();
      });
    }
    if (confirmForm) confirmForm.addEventListener("submit", processConfirmedRefund);
    const backButton = document.querySelector("[data-refund-confirm-back]");
    if (backButton) {
      backButton.addEventListener("click", function () {
        if (state.refundProcessing) return;
        closeModal(confirmModalElement());
        openModal(configModalElement());
      });
    }
  }

  async function loadReceipts() {
    if (!window.SakamotoApi || !window.SakamotoApi.getReceiptReport) {
      renderEmptyState("Unable to load receipts", "Receipt API is not available.");
      setMessage("Receipt API is not available.", "danger");
      return;
    }
    const requestId = ++state.loadSequence;
    setMessage("Loading receipts...", "muted");
    receiptList.innerHTML = loadingRow("Loading receipts");
    state.page = 1;
    updateReceiptPagination();
    try {
      const params = {
        search: receiptSearch ? receiptSearch.value.trim() : "",
        sort: receiptSort ? receiptSort.value : "newest",
        dateFrom: receiptDateFrom ? receiptDateFrom.value : "",
        dateTo: receiptDateTo ? receiptDateTo.value : "",
        startDate: receiptDateFrom ? receiptDateFrom.value : "",
        endDate: receiptDateTo ? receiptDateTo.value : ""
      };
      const result = await window.SakamotoApi.getReceiptReport(params);
      if (requestId !== state.loadSequence) return;
      state.allReceipts = Array.isArray(result.receipts) ? result.receipts : [];
      if (state.showAvailableDateRange && !params.dateFrom && !params.dateTo) {
        state.availableDateRange = availableReceiptDateRange(state.allReceipts);
      }
      updateDateRangeLabel();
      applyReceiptSearch();
      clearMessage();
    } catch (error) {
      if (requestId !== state.loadSequence) return;
      state.receipts = [];
      renderEmptyState("Unable to load receipts", error.message || "Request failed.");
      updateReceiptPagination();
      setMessage(error.message || "Unable to load receipts.", "danger");
    }

  }

  function renderReceiptRows() {
    if (!state.receipts.length) {
      const query = currentSearchQuery();
      renderEmptyState(
        query ? "No matching receipts" : "No receipts found",
        query ? "Try another receipt number, customer, transaction, payment, status, or branch." : "Completed sales from this cashier account will appear here."
      );
      updateReceiptPagination();
      return;
    }
    const totalPages = receiptPageCount();
    state.page = Math.min(totalPages, Math.max(1, state.page));
    const start = (state.page - 1) * state.pageSize;
    const visibleReceipts = state.receipts.slice(start, start + state.pageSize);
    receiptList.innerHTML = visibleReceipts.map(function (receipt) {
      const receiptId = receiptIdentifier(receipt);
      return '<tr class="receipt-clickable-row" tabindex="0" role="button" data-receipt-id="' + escapeHtml(receiptId) + '" aria-label="Open receipt ' + escapeHtml(receiptId) + '">' +
        '<td data-label="Receipt ID">' + receiptNumberCell(receipt) + '</td>' +
        '<td data-label="Date & Time">' + escapeHtml(formatDateTime(receipt.dateTime || receipt.date_time)) + '</td>' +
        '<td data-label="Customer Name">' + escapeHtml(customerName(receipt)) + '</td>' +
        '<td data-label="Payment">' + escapeHtml(paymentMethod(receipt)) + '</td>' +
        '<td data-label="Provider">' + escapeHtml(paymentProvider(receipt)) + '</td>' +
        '<td data-label="Transaction ID">' + escapeHtml(displayValue(receipt.transactionId || receipt.transaction_id || receipt.id)) + '</td>' +
        '<td data-label="Total Amount"><strong>' + escapeHtml(formatMoney(receipt.totalAmount || receipt.total_amount)) + '</strong></td>' +
        '<td data-label="Status">' + statusBadge(receipt.receiptStatus || receipt.receipt_status || receipt.status) + '</td>' +
      '</tr>';
    }).join("");
    updateReceiptPagination();
  }

  function receiptPageCount() {
    return Math.max(1, Math.ceil(state.receipts.length / state.pageSize));
  }

  function updateReceiptPagination() {
    if (!receiptPagination) return;
    const hasReceipts = state.receipts.length > 0;
    const totalPages = receiptPageCount();
    state.page = Math.min(totalPages, Math.max(1, state.page));
    if (receiptPreviousPage) receiptPreviousPage.disabled = !hasReceipts || state.page <= 1;
    if (receiptNextPage) receiptNextPage.disabled = !hasReceipts || state.page >= totalPages;
    if (receiptPageInput) {
      receiptPageInput.value = String(state.page);
      receiptPageInput.disabled = !hasReceipts;
    }
    if (receiptPageTotal) receiptPageTotal.textContent = "of " + totalPages;
    if (receiptPageSize) {
      receiptPageSize.value = String(state.pageSize);
      receiptPageSize.disabled = !hasReceipts;
    }
  }

  function applyReceiptSearch() {
    const query = currentSearchQuery();
    state.receipts = query ? state.allReceipts.filter(function (receipt) {
      return receiptMatchesSearch(receipt, query);
    }) : state.allReceipts.slice();
    state.page = 1;
    renderReceiptRows();
  }

  function currentSearchQuery() {
    return normalizeSearchText(receiptSearch ? receiptSearch.value : "");
  }

  function receiptMatchesSearch(receipt, query) {
    const terms = query.split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const searchable = normalizeSearchText([
      receiptNumber(receipt),
      receipt && (receipt.id || receipt.transactionId || receipt.transaction_id),
      receipt && (receipt.referenceNumber || receipt.reference_number),
      formatDateTime(receipt && (receipt.dateTime || receipt.date_time)),
      receipt && (receipt.dateTime || receipt.date_time),
      customerName(receipt),
      receipt && (receipt.customerId || receipt.customer_id),
      receipt && (receipt.customerCode || receipt.customer_code),
      receipt && (receipt.customerEmail || receipt.customer_email),
      receipt && (receipt.customerPhone || receipt.customer_phone),
      receipt && (receipt.branchName || receipt.branch_name || receipt.storeName || receipt.store_name),
      paymentMethod(receipt),
      paymentProvider(receipt),
      receipt && (receipt.referenceNumber || receipt.reference_number || receipt.paymentReference || receipt.payment_reference),
      receipt && (receipt.receiptStatus || receipt.receipt_status || receipt.status),
      formatMoney(receipt && (receipt.totalAmount || receipt.total_amount)),
      receipt && (receipt.totalAmount || receipt.total_amount)
    ].map(displayValue).join(" "));
    return terms.every(function (term) {
      return searchable.includes(term);
    });
  }

  async function openReceiptDetails(identifier) {
    const modal = detailsModalElement();
    const body = document.querySelector("[data-receipt-detail-body]");
    const error = document.querySelector("[data-receipt-detail-error]");
    if (!modal || !body) return;
    state.selectedReceipt = null;
    clearNodeMessage(error);
    body.innerHTML = '<div class="receipt-detail-loading">Loading receipt details...</div>';
    renderReceiptDetailActions(null);
    setDetailFooterDisabled(true);
    openModal(modal);
    try {
      const result = await window.SakamotoApi.getReceiptDetail(identifier);
      state.selectedReceipt = result.receipt || null;
      renderReceiptDetails(state.selectedReceipt);
    } catch (errorDetails) {
      body.innerHTML = '<div class="receipt-detail-loading">Unable to load receipt details.</div>';
      setNodeMessage(error, errorDetails.message || "Unable to load receipt details.");
    }
  }

  function renderReceiptDetails(receipt) {
    const body = document.querySelector("[data-receipt-detail-body]");
    const subtitle = document.querySelector("[data-receipt-detail-subtitle]");
    if (!body || !receipt) return;
    const paymentMethodLabel = paymentMethod(receipt);
    const paymentMethodKey = String(receipt.paymentMethodType || receipt.payment_method_type ||
      receipt.paymentType || receipt.payment_type || receipt.paymentMethod || receipt.payment_method || "")
      .trim().toLowerCase().replace(/[\s_-]+/g, "");
    const isWalletPayment = ["ewallet", "wallet", "digitalwallet"].includes(paymentMethodKey);
    const provider = receipt.walletProvider || receipt.wallet_provider ||
      receipt.paymentProvider || receipt.payment_provider || "";
    const providerKey = String(provider).trim().toLowerCase().replace(/[\s_-]+/g, "");
    const validProvider = !["", "n/a", "na", "none", "null", "-", "—", "–", "digitalwallet", "ewallet", "wallet", "cash"]
      .includes(providerKey) && providerKey !== paymentMethodLabel.toLowerCase().replace(/[\s_-]+/g, "");
    const temporaryOfflineReference = receipt.temporaryOfflineReference || receipt.temporary_offline_reference || "";
    if (subtitle) {
      subtitle.textContent = receiptDetailSubtitle(receipt);
      subtitle.style.whiteSpace = temporaryOfflineReference ? "pre-line" : "";
    }
    body.innerHTML =
      '<div class="receipt-detail-layout">' +
        '<section class="receipt-detail-section">' +
          '<h3>Receipt</h3>' +
          '<div class="receipt-detail-grid">' +
          optionalDetailField("Receipt Number", receiptNumber(receipt)) +
          optionalDetailField("Date & Time", formatDateTime(receipt.dateTime || receipt.date_time)) +
            optionalDetailField("Cashier Name", receipt.cashierName || receipt.cashier_name) +
            optionalDetailField("Branch Name", receipt.branchName || receipt.branch_name || receipt.storeName || receipt.store_name) +
            optionalDetailField("Customer Name", detailCustomerName(receipt)) +
            optionalDetailField("Payment Method", paymentMethodLabel) +
            (isWalletPayment && validProvider ? detailField("Payment Provider", provider) : "") +
            refundSummaryFields(receipt) +
          '</div>' +
        '</section>' +
        '<section class="receipt-detail-section">' +
          '<h3>Items</h3>' +
          receiptItemsTable(receipt.items || []) +
        '</section>' +
        refundHistoryMarkup(receipt) +
        reprintHistoryMarkup(receipt) +
      '</div>';
    renderReceiptDetailActions(receipt);
    setDetailFooterDisabled(false);
  }

  function receiptNumberCell(receipt) {
    const temporaryOfflineReference = receipt &&
      (receipt.temporaryOfflineReference || receipt.temporary_offline_reference || "");
    return '<strong>' + escapeHtml(displayValue(receiptNumber(receipt))) + '</strong>' +
      (temporaryOfflineReference
        ? '<span class="receipt-temporary-ref">Temporary Ref: ' + escapeHtml(temporaryOfflineReference) + '</span>'
        : "");
  }

  function receiptDetailSubtitle(receipt) {
    const temporaryOfflineReference = receipt &&
      (receipt.temporaryOfflineReference || receipt.temporary_offline_reference || "");
    return receiptNumber(receipt) + " · " + formatDateTime(receipt.dateTime || receipt.date_time) +
      (temporaryOfflineReference ? "\nTemporary Ref: " + temporaryOfflineReference : "");
  }

  function renderReceiptDetailActions(receipt) {
    const footer = document.querySelector("[data-receipt-detail-actions]");
    if (!footer) return;
    const refundable = receipt && hasRefundableItems(receipt);
    footer.innerHTML =
      '<button class="ghost-button" type="button" data-receipt-modal-close>Close</button>' +
      '<button class="primary-button" type="button" data-reprint-receipt' + (!receipt ? " disabled" : "") + '>Reprint Receipt</button>' +
      (refundable ? '<button class="danger-button" type="button" data-start-refund>Refund Transaction</button>' : '');
  }

  async function reprintSelectedReceipt(button) {
    let receipt = state.selectedReceipt;
    const error = document.querySelector("[data-receipt-detail-error]");
    if (!receipt) return;
    clearNodeMessage(error);
    if (!window.SakamotoReceiptRenderer) {
      setNodeMessage(error, "Receipt renderer is not available.");
      return;
    }
    setButtonBusy(button, true, "Preparing...");
    try {
      receipt = await refreshSelectedReceipt(receiptIdentifier(receipt));
      await window.SakamotoApi.logReceiptReprint(receiptIdentifier(receipt));
      const config = await receiptConfigurationFor(receipt);
      const printWindow = window.open("", "_blank", "width=420,height=720");
      if (!printWindow) throw new Error("Print window was blocked by the browser.");
      const html = window.SakamotoReceiptRenderer.generateReceiptHTML(receipt, {
        receiptConfiguration: config,
        title: receiptNumber(receipt) + " Reprint"
      });
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      await window.SakamotoReceiptRenderer.printReceiptWindowWhenReady(printWindow);
      const refreshed = await window.SakamotoApi.getReceiptDetail(receiptIdentifier(receipt));
      state.selectedReceipt = refreshed.receipt || receipt;
      renderReceiptDetails(state.selectedReceipt);
    } catch (errorDetails) {
      setNodeMessage(error, errorDetails.message || "Unable to reprint receipt.");
    } finally {
      setButtonBusy(button, false);
    }
  }

  async function openRefundAuthorization() {
    const receipt = state.selectedReceipt;
    const error = document.querySelector("[data-receipt-detail-error]");
    clearNodeMessage(error);
    if (!receipt || !hasRefundableItems(receipt)) {
      setNodeMessage(error, "This receipt has no remaining refundable items.");
      return;
    }
    state.authorization = null;
    state.refundDraft = null;
    await state.securitySettingsReady.catch(function () {});
    if (!refundAuthorizationRequired(receipt)) {
      state.authorization = refundAuthorizationNotRequired();
      openRefundConfiguration();
      return;
    }
    const form = document.querySelector("[data-refund-auth-form]");
    if (form) form.reset();
    clearNodeMessage(document.querySelector("[data-refund-auth-error]"));
    openModal(authModalElement());
  }

  async function submitRefundAuthorization(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const error = document.querySelector("[data-refund-auth-error]");
    const button = form.querySelector("[type='submit']");
    const username = form.querySelector("[data-refund-auth-username]").value.trim();
    const pin = form.querySelector("[data-refund-auth-pin]").value.trim();
    clearNodeMessage(error);
    if (!username) {
      setNodeMessage(error, "Please enter the Manager or Owner username, email, or name.");
      return;
    }
    if (!pin) {
      setNodeMessage(error, "Please enter the required authorization details.");
      return;
    }
    setButtonBusy(button, true, "Authorizing...");
    try {
      const result = await window.SakamotoApi.authorizeReceiptRefund(receiptIdentifier(state.selectedReceipt), { username, pin });
      state.authorization = result.authorization || null;
      closeModal(authModalElement());
      openRefundConfiguration();
    } catch (errorDetails) {
      setNodeMessage(error, errorDetails.message || "Authorization could not be completed due to a system error. Please try again.");
    } finally {
      setButtonBusy(button, false);
    }
  }

  function openRefundConfiguration() {
    const form = document.querySelector("[data-refund-config-form]");
    const subtitle = document.querySelector("[data-refund-config-subtitle]");
    if (form) form.reset();
    if (subtitle && state.authorization && state.authorization.notRequired) {
      subtitle.textContent = "Manager authorization is not required for this branch.";
    } else if (subtitle && state.authorization) {
      subtitle.textContent = "Authorized by " + state.authorization.approvedBy + " · expires in " + state.authorization.expiresInMinutes + " minutes";
    }
    clearNodeMessage(document.querySelector("[data-refund-config-error]"));
    renderRefundConfiguration();
    openModal(configModalElement());
  }

  function renderRefundConfiguration() {
    const receipt = state.selectedReceipt;
    const type = selectedRefundType();
    const partialArea = document.querySelector("[data-partial-refund-area]");
    const partialItems = document.querySelector("[data-partial-refund-items]");
    const continueButton = document.querySelector("[data-refund-config-submit]");
    if (!receipt || !partialArea || !partialItems) return;
    partialArea.hidden = type !== "partial";
    partialItems.innerHTML = partialRefundTable(receipt.items || []);
    refreshPartialRefundTotals();
    if (continueButton) continueButton.disabled = !type || (type === "partial" && selectedPartialRefundItems().length === 0);
  }

  function refreshPartialRefundTotals() {
    const type = selectedRefundType();
    const items = type === "partial" ? selectedPartialRefundItems() : type === "full" ? refundableItems(state.selectedReceipt) : [];
    const summary = refundEstimate(items);
    document.querySelectorAll("[data-refund-line-total]").forEach(function (cell) {
      const input = document.querySelector('[data-refund-qty="' + cssEscape(cell.dataset.itemId) + '"]');
      const item = findReceiptItem(cell.dataset.itemId);
      const amount = item ? Number(input && input.value || 0) * unitPrice(item) : 0;
      cell.textContent = formatMoney(amount);
    });
    const total = document.querySelector("[data-refund-preview-total]");
    if (total) total.textContent = formatMoney(summary.total);
    const continueButton = document.querySelector("[data-refund-config-submit]");
    if (continueButton) continueButton.disabled = !type || (type === "partial" && items.length === 0);
  }

  function openRefundConfirmation(event) {
    event.preventDefault();
    const error = document.querySelector("[data-refund-config-error]");
    const type = selectedRefundType();
    clearNodeMessage(error);
    if (!type) {
      setNodeMessage(error, "Select a refund type.");
      return;
    }
    const items = type === "partial" ? selectedPartialRefundItems() : refundableItems(state.selectedReceipt);
    if (!items.length) {
      setNodeMessage(error, "Select at least one refundable item.");
      return;
    }
    state.refundDraft = {
      type,
      items,
      summary: refundEstimate(items)
    };
    renderRefundConfirmation();
    closeModal(configModalElement());
    openModal(confirmModalElement());
  }

  function renderRefundConfirmation() {
    const receipt = state.selectedReceipt;
    const draft = state.refundDraft;
    const summary = document.querySelector("[data-refund-confirm-summary]");
    const reason = document.querySelector("[data-refund-reason]");
    clearNodeMessage(document.querySelector("[data-refund-confirm-error]"));
    if (reason) reason.value = "";
    if (!summary || !receipt || !draft) return;
    summary.innerHTML =
      '<div class="refund-confirm-grid">' +
        detailField("Receipt Number", receiptNumber(receipt)) +
        detailField("Refund Type", draft.type === "full" ? "Full Refund" : "Partial Refund") +
        detailField("Refund Amount", formatMoney(draft.summary.total)) +
      '</div>' +
      '<div class="refund-confirm-items">' +
        '<h3>Refunded Items</h3>' +
        '<div class="refund-confirm-table-wrap"><table class="keep-table"><thead><tr><th>Product</th><th>Qty</th><th>Unit Price</th><th>Amount</th></tr></thead><tbody>' +
          draft.items.map(function (item) {
            return '<tr><td>' + escapeHtml(itemName(item)) + '</td><td>' + escapeHtml(formatQuantity(item.refundQuantity)) + '</td><td>' + escapeHtml(formatMoney(unitPrice(item))) + '</td><td>' + escapeHtml(formatMoney(item.refundQuantity * unitPrice(item))) + '</td></tr>';
          }).join("") +
        '</tbody></table></div>' +
        (draft.summary.discount > 0 ? '<p class="refund-discount-note">Discount reversal: ' + escapeHtml(formatMoney(draft.summary.discount)) + '</p>' : '') +
      '</div>' +
      '<p class="refund-discount-note">This action updates the receipt, loyalty points, sales reports, and audit logs. Returned inventory items must be inspected in Inventory Alerts before they return to salable stock.</p>';
  }

  async function processConfirmedRefund(event) {
    event.preventDefault();
    if (state.refundProcessing) return;
    const receipt = state.selectedReceipt;
    const draft = state.refundDraft;
    const error = document.querySelector("[data-refund-confirm-error]");
    const button = event.currentTarget.querySelector("[type='submit']");
    const cancelButton = event.currentTarget.querySelector("[data-refund-confirm-back]");
    const reason = document.querySelector("[data-refund-reason]").value.trim();
    clearNodeMessage(error);
    if (!receipt || !draft || !state.authorization) {
      setNodeMessage(error, "Refund authorization is missing or expired.");
      return;
    }
    if (!reason) {
      setNodeMessage(error, "Refund reason is required.");
      return;
    }
    state.refundProcessing = true;
    setButtonBusy(button, true, "Processing...");
    if (cancelButton) cancelButton.disabled = true;
    let result;
    try {
      const payload = {
        authorizationId: state.authorization.id,
        refundType: draft.type,
        reason
      };
      if (draft.type === "partial") {
        payload.items = draft.items.map(function (item) {
          return { itemId: item.id, quantity: item.refundQuantity };
        });
      }
      result = await window.SakamotoApi.refundReceipt(receiptIdentifier(receipt), payload);
    } catch (errorDetails) {
      state.refundProcessing = false;
      setButtonBusy(button, false);
      if (cancelButton) cancelButton.disabled = false;
      const errorMessage = document.querySelector("[data-refund-error-message]");
      if (errorMessage) {
        errorMessage.textContent = errorDetails && errorDetails.message
          ? errorDetails.message
          : "The refund could not be processed. Check the receipt status before trying again.";
      }
      openModal(refundErrorModalElement());
      return;
    }

    state.refundProcessing = false;
    setButtonBusy(button, false);
    if (cancelButton) cancelButton.disabled = false;
    state.selectedReceipt = result.receipt || receipt;
    closeModal(confirmModalElement());
    closeModal(configModalElement());
    renderReceiptDetails(state.selectedReceipt);
    setMessage(result.message || "Refund processed.", "success");
    renderRefundSuccessDetails(receipt, draft);
    openModal(refundSuccessModalElement());
    try {
      state.selectedReceipt = await refreshSelectedReceipt(receiptIdentifier(state.selectedReceipt));
    } catch (refreshError) {
      setMessage(refreshError.message || "Refund processed, but receipt details could not be refreshed.", "danger");
    }
    renderReceiptDetails(state.selectedReceipt);
    await loadReceipts();
  }

  async function refreshSelectedReceipt(identifier) {
    const result = await window.SakamotoApi.getReceiptDetail(identifier);
    state.selectedReceipt = result.receipt || state.selectedReceipt;
    return state.selectedReceipt;
  }

  function createReceiptModals() {
    if (document.querySelector("[data-receipt-details-modal]")) return;
    document.body.insertAdjacentHTML("beforeend",
      '<div class="receipt-modal" data-receipt-details-modal hidden aria-hidden="true">' +
        '<div class="receipt-modal-backdrop" data-receipt-modal-backdrop></div>' +
        '<section class="receipt-modal-card receipt-detail-card" role="dialog" aria-modal="true" aria-labelledby="receipt-details-title">' +
          '<header class="receipt-modal-header">' +
            '<div><h2 id="receipt-details-title">Receipt Details</h2><p data-receipt-detail-subtitle></p></div>' +
          '</header>' +
          '<div class="receipt-modal-body" data-receipt-detail-body></div>' +
          '<p class="receipt-modal-error" data-receipt-detail-error hidden></p>' +
          '<footer class="receipt-modal-actions" data-receipt-detail-actions>' +
            '<button class="ghost-button" type="button" data-receipt-modal-close>Close</button>' +
            '<button class="primary-button" type="button" data-reprint-receipt disabled>Reprint Receipt</button>' +
          '</footer>' +
        '</section>' +
      '</div>' +
      '<div class="receipt-modal" data-refund-auth-modal hidden aria-hidden="true">' +
        '<div class="receipt-modal-backdrop" data-receipt-modal-backdrop></div>' +
        '<form class="receipt-modal-card receipt-small-modal" role="dialog" aria-modal="true" aria-labelledby="refund-auth-title" data-refund-auth-form>' +
          '<header class="receipt-modal-header">' +
            '<div><span>Authorization Required</span><h2 id="refund-auth-title">Refund Authorization</h2><p>Manager or Owner authorization PIN is required.</p></div>' +
          '</header>' +
          '<div class="receipt-form-grid">' +
            '<label><span>Manager/Owner Username, Email, or Name</span><input type="text" autocomplete="username" data-refund-auth-username required></label>' +
            '<label><span>Authorization PIN</span><input type="password" inputmode="numeric" maxlength="6" autocomplete="one-time-code" data-refund-auth-pin required></label>' +
          '</div>' +
          '<p class="receipt-modal-error" data-refund-auth-error hidden></p>' +
          '<footer class="receipt-modal-actions">' +
            '<button class="ghost-button" type="button" data-receipt-modal-close>Close</button>' +
            '<button class="primary-button" type="submit">Authorize Refund</button>' +
          '</footer>' +
        '</form>' +
      '</div>' +
      '<div class="receipt-modal" data-refund-config-modal hidden aria-hidden="true">' +
        '<div class="receipt-modal-backdrop" data-receipt-modal-backdrop></div>' +
        '<form class="receipt-modal-card receipt-refund-card" role="dialog" aria-modal="true" aria-labelledby="refund-config-title" data-refund-config-form>' +
          '<header class="receipt-modal-header">' +
            '<div><h2 id="refund-config-title">Select Refund Type</h2></div>' +
          '</header>' +
          '<div class="refund-type-grid" role="radiogroup" aria-label="Refund type">' +
            '<label class="refund-type-option"><input type="radio" name="refundType" value="full"> <span><strong>Full Refund</strong><small>Refund all remaining items from this receipt.</small></span></label>' +
            '<label class="refund-type-option"><input type="radio" name="refundType" value="partial"> <span><strong>Partial Refund</strong><small>Select items and quantities to refund.</small></span></label>' +
          '</div>' +
          '<section class="partial-refund-area" data-partial-refund-area hidden>' +
            '<div class="partial-refund-table" data-partial-refund-items></div>' +
          '</section>' +
          '<div class="refund-live-total"><p class="refund-auth-summary" data-refund-config-subtitle></p><div class="refund-total-amount"><span>Refund Total</span><strong data-refund-preview-total>₱0.00</strong></div></div>' +
          '<p class="receipt-modal-error" data-refund-config-error hidden></p>' +
          '<footer class="receipt-modal-actions">' +
            '<button class="ghost-button" type="button" data-receipt-modal-close>Close</button>' +
            '<button class="primary-button" type="submit" data-refund-config-submit disabled>Continue</button>' +
          '</footer>' +
        '</form>' +
      '</div>' +
      '<div class="receipt-modal" data-refund-confirm-modal hidden aria-hidden="true">' +
        '<div class="receipt-modal-backdrop" data-receipt-modal-backdrop></div>' +
        '<form class="receipt-modal-card receipt-refund-card" role="dialog" aria-modal="true" aria-labelledby="refund-confirm-title" data-refund-confirm-form>' +
          '<header class="receipt-modal-header">' +
            '<div><span>Refund Confirmation</span><h2 id="refund-confirm-title">Confirm Refund</h2><p>Are you sure you want to process this refund?</p></div>' +
          '</header>' +
          '<div class="receipt-modal-body refund-confirm-body">' +
            '<div data-refund-confirm-summary></div>' +
            '<label class="refund-reason-field"><span>Refund Reason</span><textarea rows="3" data-refund-reason required></textarea></label>' +
            '<p class="receipt-modal-error" data-refund-confirm-error hidden></p>' +
          '</div>' +
          '<footer class="receipt-modal-actions">' +
            '<button class="ghost-button" type="button" data-refund-confirm-back>Cancel</button>' +
            '<button class="danger-button" type="submit">Confirm Refund</button>' +
          '</footer>' +
        '</form>' +
      '</div>' +
      '<div class="receipt-modal" data-refund-success-modal hidden aria-hidden="true">' +
        '<div class="receipt-modal-backdrop" data-receipt-modal-backdrop></div>' +
        '<section class="receipt-modal-card receipt-small-modal" role="dialog" aria-modal="true" aria-labelledby="refund-success-title">' +
          '<header class="receipt-modal-header"><div><h2 id="refund-success-title">Refund Successful</h2><p>The refund has been successfully processed.</p></div></header>' +
          '<div class="receipt-modal-body" data-refund-success-details></div>' +
          '<footer class="receipt-modal-actions"><button class="primary-button" type="button" data-receipt-modal-close>OK</button></footer>' +
        '</section>' +
      '</div>' +
      '<div class="receipt-modal" data-refund-error-modal hidden aria-hidden="true">' +
        '<div class="receipt-modal-backdrop" data-receipt-modal-backdrop></div>' +
        '<section class="receipt-modal-card receipt-small-modal" role="dialog" aria-modal="true" aria-labelledby="refund-error-title">' +
          '<header class="receipt-modal-header"><div><h2 id="refund-error-title">Refund Failed</h2><p data-refund-error-message>The refund could not be processed. Check the receipt status before trying again.</p></div></header>' +
          '<footer class="receipt-modal-actions"><button class="primary-button" type="button" data-receipt-modal-close>OK</button></footer>' +
        '</section>' +
      '</div>');
  }

  function renderRefundSuccessDetails(receipt, draft) {
    const details = document.querySelector("[data-refund-success-details]");
    if (!details || !receipt || !draft) return;
    details.innerHTML = '<div class="refund-confirm-grid">' +
      detailField("Receipt Number", receiptNumber(receipt)) +
      detailField("Refund Amount", formatMoney(draft.summary.total)) +
    '</div>';
  }

  function refundSuccessModalElement() {
    return document.querySelector("[data-refund-success-modal]");
  }

  function refundErrorModalElement() {
    return document.querySelector("[data-refund-error-modal]");
  }

  function receiptItemsTable(items) {
    if (!items.length) return '<div class="receipt-detail-empty">No itemized products found.</div>';
    return '<div class="receipt-items-wrap"><table class="receipt-detail-table keep-table">' +
      '<thead><tr><th>Product Name</th><th>Purchased</th><th>Refunded</th><th>Remaining</th><th>Unit Price</th><th>Line Total</th></tr></thead>' +
      '<tbody>' + items.map(function (item) {
        const quantity = Number(item.quantity || 0);
        const returned = Number(item.returnedQuantity || item.returned_quantity || 0);
        const remaining = Math.max(0, quantity - returned);
        return '<tr>' +
          '<td>' + escapeHtml(itemName(item)) + '</td>' +
          '<td>' + escapeHtml(formatQuantity(quantity)) + '</td>' +
          '<td>' + escapeHtml(formatQuantity(returned)) + '</td>' +
          '<td>' + escapeHtml(formatQuantity(remaining)) + '</td>' +
          '<td>' + escapeHtml(formatMoney(unitPrice(item))) + '</td>' +
          '<td>' + escapeHtml(formatMoney(lineTotal(item))) + '</td>' +
        '</tr>';
      }).join("") + '</tbody></table></div>';
  }

  function partialRefundTable(items) {
    const rows = refundableItems({ items }).map(function (item) {
      const max = refundableQuantity(item);
      return '<tr>' +
        '<td>' + escapeHtml(itemName(item)) + '</td>' +
        '<td>' + escapeHtml(formatQuantity(item.quantity)) + '</td>' +
        '<td><input class="refund-qty-input" type="number" min="0" max="' + escapeHtml(max) + '" step="0.001" value="0" data-refund-qty="' + escapeHtml(item.id) + '"></td>' +
        '<td>' + escapeHtml(formatMoney(unitPrice(item))) + '</td>' +
        '<td data-refund-line-total data-item-id="' + escapeHtml(item.id) + '">₱0.00</td>' +
      '</tr>';
    });
    if (!rows.length) return '<div class="receipt-detail-empty">No remaining refundable items.</div>';
    return '<table class="receipt-detail-table refund-items-table keep-table">' +
      '<thead><tr><th>Product Name</th><th>Quantity Purchased</th><th>Quantity to Refund</th><th>Unit Price</th><th>Refund Amount</th></tr></thead>' +
      '<tbody>' + rows.join("") + '</tbody></table>';
  }

  function refundHistoryMarkup(receipt) {
    const rows = receipt.refunds || receipt.refundHistory || receipt.refund_history || [];
    if (!rows.length) return "";
    return '<section class="receipt-detail-section">' +
      '<h3>Refund Details</h3>' +
      '<div class="receipt-history-list">' +
        rows.map(function (row) {
          const refundedItems = row.items || row.refundedItems || row.refunded_items || [];
          const reference = row.refundReference || row.refund_reference || row.reference || DASH;
          const processedBy = refundPersonWithRole(
            row.processedBy || row.processed_by || row.requestedBy || row.requested_by || row.cashierName || row.cashier_name,
            row.processedRole || row.processed_role
          );
          const authorizedBy = refundPersonWithRole(
            row.authorizedBy || row.authorized_by,
            row.authorizedRole || row.authorized_role
          );
          return '<article class="cashier-refund-audit">' +
            '<header class="cashier-refund-audit-header"><h4>Refund #' + escapeHtml(reference) + '</h4><strong>' + escapeHtml(formatMoney(row.refundAmount || row.refund_amount)) + '</strong></header>' +
            '<dl class="cashier-refund-audit-summary">' +
              refundAuditRow("Status", refundTypeLabel(row.refundType || row.refund_type)) +
              refundAuditRow("Date", formatDateTime(row.createdAt || row.created_at)) +
            '</dl>' +
            refundedItemsMarkup(refundedItems, row) +
            refundLoyaltyImpactMarkup(row) +
            '<footer class="cashier-refund-audit-footer">' +
              refundAuditPerson("Processed By", processedBy) +
              refundAuditPerson("Authorized By", authorizedBy) +
            '</footer>' +
          '</article>';
        }).join("") +
      '</div>' +
    '</section>';
  }

  function refundedItemsMarkup(items, refund) {
    if (!items || !items.length) return '<div class="receipt-detail-empty compact">No refunded item details recorded.</div>';
    return '<section class="cashier-refund-audit-items"><h5>Refunded Items</h5><div class="receipt-items-wrap"><table class="receipt-detail-table refund-items-table cashier-refund-items-table keep-table">' +
      '<thead><tr><th>Product</th><th>Qty Refunded</th><th>Unit Price</th><th>Refund Amount</th><th>Reason</th></tr></thead>' +
      '<tbody>' + items.map(function (item) {
        const quantity = item.quantityRefunded || item.quantity_refunded || item.refundQuantity || item.refund_quantity || item.quantity || 0;
        const price = item.unitPrice || item.unit_price || 0;
        const amount = item.refundAmount || item.refund_amount || Number(quantity || 0) * Number(price || 0);
        const reason = item.reason || item.refundReason || item.refund_reason || refund.reason || refund.refundReason || refund.refund_reason || DASH;
        return '<tr>' +
          '<td>' + escapeHtml(item.productName || item.product_name || item.itemName || item.item_name || item.name || DASH) + '</td>' +
          '<td>' + escapeHtml(formatQuantity(quantity)) + '</td>' +
          '<td>' + escapeHtml(formatMoney(price)) + '</td>' +
          '<td>' + escapeHtml(formatMoney(amount)) + '</td>' +
          '<td>' + escapeHtml(reason) + '</td>' +
        '</tr>';
      }).join("") + '</tbody></table></div></section>';
  }

  function refundLoyaltyImpactMarkup(refund) {
    const impact = normalizeRefundLoyaltyImpact(refund.loyaltyAdjustments || refund.loyalty_adjustments || []);
    if (!impact.pointsReversed && !impact.pointsRestored) return "";
    return '<section class="cashier-refund-loyalty-impact"><h5>Loyalty Impact</h5><dl>' +
      refundAuditRow("Points Reversed", impact.pointsReversed ? "-" + formatRefundPoints(impact.pointsReversed) : "0") +
      (impact.balanceAfter !== null ? refundAuditRow("Current Balance", formatRefundPoints(impact.balanceAfter) + " points") : "") +
      (impact.pointsRestored ? refundAuditRow("Points Restored", "+" + formatRefundPoints(impact.pointsRestored)) : "") +
    '</dl></section>';
  }

  function normalizeRefundLoyaltyImpact(adjustments) {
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

  function refundAuditRow(label, value) {
    return '<div><dt>' + escapeHtml(label) + '</dt><dd>' + escapeHtml(value) + '</dd></div>';
  }

  function refundAuditPerson(label, value) {
    return '<div><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></div>';
  }

  function refundTypeLabel(value) {
    const type = String(value || "").trim().toLowerCase();
    return type === "full" || type === "full refund" ? "Full Refund" : "Partial Refund";
  }

  function formatRefundPoints(value) {
    return Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  }

  function refundSummaryFields(receipt) {
    const rows = receipt.refunds || receipt.refundHistory || receipt.refund_history || [];
    const latest = rows[rows.length - 1] || {};
    const refunded = Number(receipt.refundAmount || receipt.refund_amount || 0);
    if (!refunded && !rows.length) return "";
    return detailField("Refund Status", receipt.refundType || receipt.refund_type || receipt.receiptStatus || receipt.receipt_status || receipt.status) +
      detailField("Refund Reference", latest.refundReference || latest.refund_reference || latest.reference || DASH) +
      detailField("Refund Date/Time", formatDateTime(latest.createdAt || latest.created_at || receipt.refundedAt || receipt.refunded_at)) +
      detailField("Refund Reason", latest.reason || latest.refundReason || latest.refund_reason || receipt.refundReason || receipt.refund_reason || DASH);
  }

  function refundPersonWithRole(name, role) {
    const person = String(name || "").trim() || DASH;
    const label = String(role || "").trim().replace(/[_-]+/g, " ").replace(/\b\w/g, function (letter) { return letter.toUpperCase(); });
    return person + (label ? " (" + label + ")" : "");
  }

  function reprintHistoryMarkup(receipt) {
    const rows = receipt.reprints || [];
    if (!rows.length) return "";
    return '<section class="receipt-detail-section">' +
      '<h3>Reprints</h3>' +
      '<div class="receipt-history-list compact">' +
        rows.map(function (row) {
          return '<article><div><strong>' + escapeHtml(row.userName || row.user_name || DASH) + '</strong><span>' + escapeHtml(formatDateTime(row.createdAt || row.created_at)) + '</span></div><p>' + escapeHtml(row.storeName || row.store_name || DASH) + '</p></article>';
        }).join("") +
      '</div>' +
    '</section>';
  }

  function detailField(label, value) {
    return '<div class="receipt-detail-field"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(displayValue(value)) + '</strong></div>';
  }

  function optionalDetailField(label, value) {
    return hasDetailValue(value) ? detailField(label, value) : "";
  }

  function optionalDetailFieldHtml(label, html, value) {
    return hasDetailValue(value) ? detailFieldHtml(label, html) : "";
  }

  function detailFieldHtml(label, value) {
    return '<div class="receipt-detail-field"><span>' + escapeHtml(label) + '</span><strong>' + value + '</strong></div>';
  }

  function hasDetailValue(value) {
    if (value === null || value === undefined) return false;
    const normalized = String(value).trim().toLowerCase();
    return normalized !== "" && normalized !== "—" && normalized !== "–" &&
      normalized !== "-" && normalized !== "n/a" && normalized !== "na" &&
      normalized !== "none" && normalized !== "null";
  }

  function statusBadge(status) {
    const label = displayValue(status || "Completed");
    const normalized = label.toLowerCase();
    let className = "is-completed";
    if (normalized.includes("partial")) className = "is-partial";
    else if (normalized.includes("refund")) className = "is-refunded";
    else if (normalized.includes("void") || normalized.includes("cancel")) className = "is-voided";
    return '<span class="receipt-status-badge ' + className + '"><span class="receipt-status-dot"></span>' + escapeHtml(label) + '</span>';
  }

  function renderEmptyState(title, message) {
    receiptList.innerHTML = '<tr><td colspan="' + DETAIL_COLSPAN + '"><div class="held-empty-state">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-2-1-2 1-2-1-2 1-2-1-2 1V3z"></path><path d="M9 8h6"></path><path d="M9 12h6"></path><path d="M9 16h4"></path></svg>' +
      '<strong>' + escapeHtml(title) + '</strong>' +
      (message ? '<p>' + escapeHtml(message) + '</p>' : '') +
    '</div></td></tr>';
  }

  function loadingRow(label) {
    return '<tr><td colspan="' + DETAIL_COLSPAN + '"><div class="held-empty-state"><strong>' + escapeHtml(label) + '</strong></div></td></tr>';
  }

  function selectedRefundType() {
    const checked = document.querySelector("[name='refundType']:checked");
    return checked ? checked.value : "";
  }

  function selectedPartialRefundItems() {
    const receipt = state.selectedReceipt;
    if (!receipt || !Array.isArray(receipt.items)) return [];
    return receipt.items.map(function (item) {
      const input = document.querySelector('[data-refund-qty="' + cssEscape(item.id) + '"]');
      const quantity = stock(input ? input.value : 0);
      if (quantity <= 0) return null;
      return Object.assign({}, item, { refundQuantity: Math.min(quantity, refundableQuantity(item)) });
    }).filter(Boolean);
  }

  function refundableItems(receipt) {
    const source = receipt && Array.isArray(receipt.items) ? receipt.items : [];
    return source.map(function (item) {
      return Object.assign({}, item, { refundQuantity: refundableQuantity(item) });
    }).filter(function (item) {
      return item.refundQuantity > 0;
    });
  }

  function refundEstimate(items) {
    const receipt = state.selectedReceipt || {};
    const gross = money(items.reduce(function (sum, item) {
      return sum + Number(item.refundQuantity || 0) * unitPrice(item);
    }, 0));
    const subtotal = Number(receipt.subtotalAmount || receipt.subtotal_amount || receipt.grossSales || receipt.gross_sales || 0);
    const discount = subtotal > 0 ? money(Number(receipt.discountAmount || receipt.discount_amount || 0) * (gross / subtotal)) : 0;
    return {
      gross,
      discount,
      total: money(Math.max(0, gross - discount))
    };
  }

  function clampRefundQuantity(input) {
    const max = Number(input.max || 0);
    let value = stock(input.value);
    if (value < 0) value = 0;
    if (max >= 0 && value > max) value = max;
    input.value = value ? String(value) : "0";
  }

  function hasRefundableItems(receipt) {
    const status = String(receipt && (receipt.receiptStatus || receipt.receipt_status || receipt.status) || "").toLowerCase();
    if (status.includes("refunded") && !status.includes("partial")) return false;
    return refundableItems(receipt).length > 0;
  }

  function findReceiptItem(itemId) {
    const receipt = state.selectedReceipt || {};
    return (receipt.items || []).find(function (item) {
      return String(item.id) === String(itemId);
    });
  }

  async function receiptConfigurationFor(receipt) {
    const storeId = receipt && (receipt.storeId || receipt.store_id || receipt.branchId || receipt.branch_id) || "";
    const key = String(storeId || "default");
    if (!storeId) throw new Error("Receipt branch is unavailable; the current branch receipt settings cannot be loaded.");
    if (!window.SakamotoApi || !window.SakamotoApi.getStoreConfiguration) {
      throw new Error("Receipt configuration service is unavailable.");
    }
    const result = await window.SakamotoApi.getStoreConfiguration("tax-info");
    const settings = plainObject(result && result.settings);
    const receiptProfiles = plainObject(settings.receiptProfiles || settings.branchReceiptProfiles);
    const taxProfiles = plainObject(settings.storeProfiles || settings.branchProfiles);
    if (!receiptProfiles[key] || !taxProfiles[key]) {
      throw new Error("Current receipt settings for this branch are unavailable. Reload Receipt & Tax Settings and try again.");
    }
    state.receiptConfigurations[key] = settings;
    return state.receiptConfigurations[key];
  }

  async function loadBranchSecuritySettings() {
    try {
      const result = window.SakamotoApi && window.SakamotoApi.getSecuritySettingsForPOS
        ? await window.SakamotoApi.getSecuritySettingsForPOS()
        : { settings: {} };
      state.securitySettings = result.settings || {};
    } catch (error) {
      state.securitySettings = {};
    }
    return state.securitySettings;
  }

  function refundAuthorizationRequired(receipt) {
    return state.securitySettings.requireManagerOverrideRefunds !== false;
  }

  function refundAuthorizationNotRequired() {
    return {
      id: null,
      notRequired: true,
      approvedBy: "Not required",
      expiresInMinutes: ""
    };
  }

  function receiptBranchId(receipt) {
    return receipt && (receipt.storeId || receipt.store_id || receipt.branchId || receipt.branch_id) || "";
  }

  function plainObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function closeDatePicker() {
    if (!receiptDatePicker || !receiptDateToggle) return;
    receiptDatePicker.classList.remove("open");
    receiptDateToggle.setAttribute("aria-expanded", "false");
  }

  function setReceiptDateRange(from, to, activeRange, shouldLoad) {
    if (receiptDateFrom) receiptDateFrom.value = from || "";
    if (receiptDateTo) receiptDateTo.value = to || "";
    state.showAvailableDateRange = false;
    setActiveReceiptRange(activeRange);
    updateDateRangeLabel();
    if (shouldLoad) loadReceipts();
  }

  function setActiveReceiptRange(activeRange) {
    receiptQuickRangeButtons.forEach(function (button) {
      button.classList.toggle("active", Boolean(activeRange) && button.dataset.receiptRange === activeRange);
    });
  }

  function updateDateRangeLabel() {
    const from = receiptDateFrom ? receiptDateFrom.value : "";
    const to = receiptDateTo ? receiptDateTo.value : "";
    if (!receiptDateLabel) return;
    if (from && to) receiptDateLabel.textContent = formatShortDate(from) + " - " + formatShortDate(to);
    else if (from) receiptDateLabel.textContent = "From " + formatShortDate(from);
    else if (to) receiptDateLabel.textContent = "To " + formatShortDate(to);
    else if (state.showAvailableDateRange && state.availableDateRange) {
      receiptDateLabel.textContent = formatShortDate(state.availableDateRange[0]) + " - " +
        formatShortDate(state.availableDateRange[1]);
    } else receiptDateLabel.textContent = "All dates";
  }

  function availableReceiptDateRange(receipts) {
    const dates = (Array.isArray(receipts) ? receipts : []).map(function (receipt) {
      return receiptDateInputValue(receipt && (receipt.dateTime || receipt.date_time || receipt.createdAt || receipt.created_at));
    }).filter(Boolean).sort();
    return dates.length ? [dates[0], dates[dates.length - 1]] : null;
  }

  function receiptDateInputValue(value) {
    if (!value) return "";
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(date);
    return [
      parts.find(function (part) { return part.type === "year"; }).value,
      parts.find(function (part) { return part.type === "month"; }).value,
      parts.find(function (part) { return part.type === "day"; }).value
    ].join("-");
  }

  function receiptDateRanges() {
    return Object.assign(
      { all: ["", ""] },
      window.SakamotoReportDateRangePicker.getDateRanges()
    );
  }

  function setMessage(message, tone) {
    if (!receiptMessage) return;
    receiptMessage.textContent = message;
    receiptMessage.className = "held-list-message " + (tone || "muted");
    receiptMessage.hidden = false;
  }

  function clearMessage() {
    if (!receiptMessage) return;
    receiptMessage.textContent = "";
    receiptMessage.hidden = true;
  }

  function setNodeMessage(node, message) {
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
  }

  function clearNodeMessage(node) {
    if (!node) return;
    node.textContent = "";
    node.hidden = true;
  }

  function setDetailFooterDisabled(disabled) {
    document.querySelectorAll("[data-reprint-receipt], [data-start-refund]").forEach(function (button) {
      button.disabled = disabled;
    });
  }

  function setButtonBusy(button, busy, label) {
    if (!button) return;
    if (busy) {
      button.dataset.originalText = button.textContent;
      button.textContent = label || "Working...";
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalText || button.textContent;
      button.disabled = false;
      delete button.dataset.originalText;
    }
  }

  function openModal(modal) {
    if (!modal) return;

    document.querySelectorAll(".receipt-modal:not([hidden])").forEach(function (openReceiptModal) {
      if (openReceiptModal === modal) return;
      openReceiptModal.dataset.receiptModalActive = "false";
      if ("inert" in openReceiptModal) openReceiptModal.inert = true;
    });

    modal.dataset.receiptModalActive = "true";
    if ("inert" in modal) modal.inert = false;
    modal.removeAttribute("inert");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");

    window.requestAnimationFrame(function () {
      const focusTarget = modal.querySelector("input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])");
      if (focusTarget) focusTarget.focus({ preventScroll: true });
    });
  }

  function closeModal(modal) {
    if (!modal) return;

    const remainingModals = Array.from(document.querySelectorAll(".receipt-modal:not([hidden])"))
      .filter(function (openReceiptModal) { return openReceiptModal !== modal; });
    const nextModal = remainingModals[remainingModals.length - 1] || null;

    if (nextModal) {
      nextModal.dataset.receiptModalActive = "true";
      if ("inert" in nextModal) nextModal.inert = false;
      nextModal.removeAttribute("inert");
    }
    if (window.SakamotoModalFocusManager && typeof window.SakamotoModalFocusManager.beforeHide === "function") {
      window.SakamotoModalFocusManager.beforeHide(modal);
    }

    modal.dataset.receiptModalActive = "false";
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    if ("inert" in modal) modal.inert = true;
    if (!nextModal) document.body.classList.remove("modal-open");
  }

  function detailsModalElement() {
    return document.querySelector("[data-receipt-details-modal]");
  }

  function authModalElement() {
    return document.querySelector("[data-refund-auth-modal]");
  }

  function configModalElement() {
    return document.querySelector("[data-refund-config-modal]");
  }

  function confirmModalElement() {
    return document.querySelector("[data-refund-confirm-modal]");
  }

  function receiptIdentifier(receipt) {
    return receiptNumber(receipt) || String(receipt && receipt.id || "");
  }

  function receiptNumber(receipt) {
    return String(receipt && (receipt.receiptNumber || receipt.receipt_number || receipt.referenceNumber || receipt.reference_number) || "")
      .replace(/(?:&#x0*a0;|&#0*160;|&nbsp;|\u00a0)/gi, "")
      .trim();
  }

  function customerName(receipt) {
    const hasLoyalty = Boolean(receipt && (receipt.hasLoyaltyCustomer || receipt.has_loyalty_customer));
    const name = String(receipt && (receipt.customerName || receipt.customer_name) || "").trim();
    return hasLoyalty && name ? name : DASH;
  }

  function detailCustomerName(receipt) {
    return String(receipt && (receipt.customerName || receipt.customer_name) || "").trim();
  }

  function loyaltyStatus(receipt) {
    return receipt && (receipt.hasLoyaltyCustomer || receipt.has_loyalty_customer)
      ? displayValue(receipt.loyaltyMemberStatus || receipt.loyalty_member_status || "Member")
      : DASH;
  }

  function paymentProvider(receipt) {
    return displayValue(receipt && (receipt.paymentProvider || receipt.payment_provider || receipt.walletProvider || receipt.wallet_provider || receipt.paymentMethod || receipt.payment_method));
  }

  function paymentMethod(receipt) {
    return displayValue(receipt && (receipt.paymentMethodType || receipt.payment_method_type || receipt.paymentType || receipt.payment_type || receipt.paymentMethod || receipt.payment_method));
  }

  function paymentStatus(receipt) {
    const status = String(receipt && (receipt.paymentStatus || receipt.payment_status) || "").trim().toLowerCase();
    return status === "received" ? "Received" : status;
  }

  function itemName(item) {
    return displayValue(item && (item.name || item.itemName || item.item_name || item.productName || item.product_name));
  }

  function unitPrice(item) {
    return Number(item && (item.unitPrice || item.unit_price) || 0);
  }

  function lineTotal(item) {
    return Number(item && (item.lineTotal || item.line_total) || 0) || Number(item && item.quantity || 0) * unitPrice(item);
  }

  function refundableQuantity(item) {
    if (!item) return 0;
    const explicit = item.refundableQuantity ?? item.refundable_quantity;
    if (explicit !== undefined && explicit !== null) return stock(explicit);
    return stock(Number(item.quantity || 0) - Number(item.returnedQuantity || item.returned_quantity || 0));
  }

  function normalizeSearchText(value) {
    return String(value === null || value === undefined ? "" : value)
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function displayValue(value) {
    const text = String(value === null || value === undefined ? "" : value).trim();
    return text || DASH;
  }

  function formatDateTime(value) {
    if (!value) return DASH;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return displayValue(value);
    return date.toLocaleString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }).replace(",", "");
  }

  function formatShortDate(value) {
    const date = new Date(value + "T00:00:00");
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
  }

  function formatMoney(value) {
    const number = Number(value || 0);
    return "₱" + (Number.isFinite(number) ? number : 0).toFixed(2);
  }

  function formatQuantity(value) {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return "0";
    return Math.abs(number - Math.trunc(number)) < 0.001 ? String(Math.trunc(number)) : String(Math.round(number * 1000) / 1000);
  }

  function formatPoints(value) {
    const number = Number(value || 0);
    return String(Number.isFinite(number) ? Math.max(0, Math.round(number)) : 0) + " pts";
  }

  function money(value) {
    const number = Number(value || 0);
    return Number.isFinite(number) ? Math.round((number + Number.EPSILON) * 100) / 100 : 0;
  }

  function stock(value) {
    const number = Number(value || 0);
    return Number.isFinite(number) ? Math.max(0, Math.round(number * 1000) / 1000) : 0;
  }

  function cssEscape(value) {
    if (window.CSS && window.CSS.escape) return window.CSS.escape(String(value));
    return String(value).replace(/"/g, '\\"');
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char];
    });
  }
})();
