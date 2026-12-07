(function () {
  function waitForWorkspace(callback) {
    const existing = document.querySelector(".owner-page, .manager-page");
    if (existing) {
      callback(existing);
      return;
    }
    const observer = new MutationObserver(function () {
      const page = document.querySelector(".owner-page, .manager-page");
      if (!page) return;
      observer.disconnect();
      callback(page);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.setTimeout(function () {
      observer.disconnect();
      const page = document.querySelector(".owner-page, .manager-page");
      if (page) callback(page);
    }, 1500);
  }

  function initTransferReceivingPage(page) {
    if (page.dataset.transferReceivingReady === "true") return;
    page.dataset.transferReceivingReady = "true";

    const transferId = new URLSearchParams(window.location.search).get("id");
    const currentUser = readCurrentUser();
    let activeOrder = null;
    let itemViews = [];
    let selectedItemKey = "";
    let busy = false;
    let masterCurrentPage = 1;
    let masterRowsPerPage = 10;
    let evidenceSequence = 0;
    let lastReceivingActionTrigger = null;
    const itemDrafts = new Map();
    const MAX_EVIDENCE_FILES = 3;
    const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
    const MAX_TOTAL_EVIDENCE_BYTES = 40 * 1024 * 1024;

    page.innerHTML = [
      '<section class="transfer-receiving-page" aria-label="Transfer receiving">',
        '<section class="transfer-receiving-shell" data-receiving-shell>',
          '<div class="transfer-receiving-loading">Loading transfer order...</div>',
        '</section>',
        '<div class="transfer-action-dialog" data-receiving-action-dialog hidden aria-hidden="true"></div>',
      '</section>'
    ].join("");

    const receivingActionDialog = page.querySelector("[data-receiving-action-dialog]");

    page.addEventListener("click", function (event) {
      const closeReceivingActionButton = event.target.closest("[data-close-receiving-action]");
      const itemButton = event.target.closest("[data-master-item]");
      const saveItemButton = event.target.closest("[data-save-item]");
      const saveReceiveButton = event.target.closest("[data-save-receive]");
      const dispatchButton = event.target.closest("[data-dispatch-transfer]");
      const cancelButton = event.target.closest("[data-cancel-transfer]");
      const rejectButton = event.target.closest("[data-reject-transfer]");
      const previousItemsButton = event.target.closest("[data-master-pagination-prev]");
      const nextItemsButton = event.target.closest("[data-master-pagination-next]");
      const removeEvidenceButton = event.target.closest("[data-remove-evidence]");
      if (closeReceivingActionButton || event.target === receivingActionDialog) {
        closeReceivingActionDialog();
        return;
      }
      if (removeEvidenceButton) {
        removeEvidencePhoto(removeEvidenceButton.dataset.evidenceId);
        return;
      }
      if (itemButton) selectItem(itemButton.dataset.itemKey);
      if (saveItemButton) saveSelectedItem();
      if (saveReceiveButton) saveReceivingInspection();
      if (dispatchButton) openDispatchTransferDialog();
      if (cancelButton) cancelTransfer();
      if (rejectButton) rejectTransfer();
      if (previousItemsButton && !previousItemsButton.disabled) showMasterPage(masterCurrentPage - 1);
      if (nextItemsButton && !nextItemsButton.disabled) showMasterPage(masterCurrentPage + 1);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !receivingActionDialog.hidden) closeReceivingActionDialog();
    });

    page.addEventListener("input", function (event) {
      if (event.target.matches("[data-receive-good], [data-receive-damaged], [data-receive-missing]")) {
        normalizeSelectedInputs(event.target);
        captureSelectedDraft(true);
      }
      if (event.target.matches("[data-issue-reason]")) captureSelectedDraft(true);
    });

    page.addEventListener("change", function (event) {
      if (event.target.matches("[data-master-pagination-page]")) {
        showMasterPage(event.target.value);
        return;
      }
      if (event.target.matches("[data-master-pagination-size]")) {
        masterRowsPerPage = Number(event.target.value || 10);
        showMasterPage(1);
        return;
      }
      if (!event.target.matches("[data-evidence]")) return;
      const draft = itemDrafts.get(selectedItemKey);
      if (!draft) return;
      const selectedFiles = Array.from(event.target.files || []);
      event.target.value = "";
      if (!selectedFiles.length) return;
      if (draft.evidenceFiles.length + selectedFiles.length > MAX_EVIDENCE_FILES) {
        showItemMessage("You can upload up to 3 photos per item.", false);
        return;
      }
      for (const file of selectedFiles) {
        const validationMessage = validateEvidenceFile(file);
        if (validationMessage) {
          showItemMessage(validationMessage, false);
          return;
        }
      }
      const incomingEvidenceBytes = selectedFiles.reduce(function (total, file) {
        return total + Number(file.size || 0);
      }, 0);
      if (getTotalEvidenceBytes() + incomingEvidenceBytes > MAX_TOTAL_EVIDENCE_BYTES) {
        showItemMessage("Transfer evidence photos have a 40 MB total limit. Remove photos or choose smaller images.", false);
        return;
      }
      selectedFiles.forEach(function (file) {
        evidenceSequence += 1;
        draft.evidenceFiles.push({
          id: "evidence-" + evidenceSequence,
          file,
          previewUrl: URL.createObjectURL(file)
        });
      });
      draft.dirty = true;
      draft.saved = false;
      hideItemMessage();
      renderEvidenceSelection(draft);
      refreshMasterDetailState();
    });

    if (!transferId) {
      renderError("No transfer order was selected.");
      return;
    }

    loadOrder();

    async function loadOrder(message, success) {
      try {
        const response = await window.SakamotoApi.getTransferOrder(transferId);
        activeOrder = response.transferOrder || response.data || response;
        renderPage(message, success);
      } catch (error) {
        renderError(error.message || "Unable to load this transfer order.");
      }
    }

    function renderPage(message, success) {
      const shell = page.querySelector("[data-receiving-shell]");
      itemViews = transferItems(activeOrder).map(itemView);
      masterCurrentPage = 1;
      initializeDrafts();
      const status = transferStatus(activeOrder);
      const canReceive = canReceiveOrder(activeOrder);
      const canCancel = canCancelTransferOrder(activeOrder);
      const canDispatch = canDispatchTransferOrder(activeOrder);
      const canReject = canRejectTransferOrder(activeOrder);
      const totalItems = Number(activeOrder.totalQuantity || activeOrder.total_quantity || itemViews.reduce(function (sum, item) {
        return sum + item.ordered;
      }, 0));

      shell.innerHTML = [
        '<div class="transfer-receiving-topbar">',
          '<a class="transfer-receiving-back" href="transfer-items.html">',
            '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"></path></svg>',
            '<span>Transfer Items</span>',
          '</a>',
        '</div>',
        '<div class="transfer-receiving-summary">',
          '<div class="transfer-receiving-heading">',
            '<div class="transfer-receiving-title">',
              '<small>TRANSFER RECEIVING</small>',
              '<h1>' + escapeHtml(activeOrder.orderNumber || activeOrder.order_number || activeOrder.reference || "Transfer Order") + '</h1>',
              '<div class="transfer-receiving-route">',
                '<strong>' + escapeHtml(activeOrder.sourceBranch || activeOrder.sourceStore || activeOrder.source_store_name || "Unknown source") + '</strong>',
                '<span>&rarr;</span>',
                '<strong>' + escapeHtml(activeOrder.destinationBranch || activeOrder.destinationStore || activeOrder.destination_store_name || "Unknown destination") + '</strong>',
              '</div>',
            '</div>',
            '<span class="transfer-receiving-status status-' + escapeHtml(statusClass(status)) + '">' + escapeHtml(activeOrder.statusLabel || activeOrder.status_label || statusLabel(status)) + '</span>',
          '</div>',
          '<div class="transfer-receiving-message' + (success ? ' success' : '') + '" data-page-message role="status"' + (message ? '' : ' hidden') + '>' + escapeHtml(message || "") + '</div>',
          '<section class="transfer-receiving-info" aria-label="Transfer information">',
            '<div class="transfer-receiving-card-heading"><h2>Transfer Information</h2></div>',
            '<div class="transfer-receiving-info-grid">',
              infoItem("Ordered By", activeOrder.createdBy || activeOrder.created_by || "System"),
              infoItem("Transfer Date", formatDate(activeOrder.transferDate || activeOrder.transfer_date || activeOrder.createdAt)),
              infoItem("Received By", activeOrder.receivedBy || activeOrder.received_by || "-"),
              infoItem("Received Date", formatDate(activeOrder.receivedDate || activeOrder.received_date) || "-"),
              infoItem("Total Items", totalItems),
              infoItem("Good", Number(activeOrder.receivedQuantity || activeOrder.received_quantity || 0)),
              infoItem("Damaged", Number(activeOrder.damagedQuantity || activeOrder.damaged_quantity || 0)),
              infoItem("Missing", Number(activeOrder.missingQuantity || activeOrder.missing_quantity || 0)),
            '</div>',
          '</section>',
        '</div>',
        '<section class="transfer-receiving-workspace" aria-label="Transfer receiving workspace">',
          '<section class="transfer-master-panel" aria-label="Transfer items">',
            '<div class="transfer-master-header">',
              '<div><h2>Transfer Items</h2><span>' + escapeHtml(itemViews.length) + ' item' + (itemViews.length === 1 ? '' : 's') + '</span></div>',
              '<div class="receiving-progress-copy"><strong>Receiving Progress</strong><span data-progress-label>0 of ' + escapeHtml(itemViews.length) + ' Items Received</span></div>',
              '<div class="receiving-progress-track" aria-hidden="true"><span data-progress-bar></span></div>',
            '</div>',
            itemViews.length
              ? '<div class="transfer-master-list" data-master-list></div>' + masterPaginationMarkup()
              : '<div class="transfer-receiving-empty">No transfer items were found.</div>',
          '</section>',
          '<section class="transfer-detail-panel" aria-label="Receiving inspection" data-detail-panel>',
            '<div class="transfer-receiving-empty">Select an item to begin receiving.</div>',
          '</section>',
        '</section>'
      ].join("");

      const receivingPage = page.querySelector(".transfer-receiving-page");
      const previousFooter = receivingPage.querySelector("[data-receiving-footer]");
      if (previousFooter) previousFooter.remove();
      shell.insertAdjacentHTML("beforeend", [
        '<footer class="transfer-receiving-footer" data-receiving-footer>',
          '<div class="transfer-receiving-footer-totals" aria-label="Receiving totals">',
            '<div class="transfer-receiving-total"><small>Total Good</small><strong data-total-good>0</strong></div>',
            '<div class="transfer-receiving-total damaged"><small>Total Damaged</small><strong data-total-damaged>0</strong></div>',
            '<div class="transfer-receiving-total missing"><small>Total Missing</small><strong data-total-missing>0</strong></div>',
            '<div class="transfer-receiving-total remaining"><small>Total Remaining</small><strong data-total-remaining>0</strong></div>',
          '</div>',
          '<div class="transfer-receiving-footer-actions" aria-label="Transfer order actions">',
            canCancel ? '<button class="transfer-receiving-action danger" type="button" data-cancel-transfer>Cancel Transfer</button>' : '',
            canDispatch ? '<button class="transfer-receiving-action primary" type="button" data-dispatch-transfer>Approve &amp; Dispatch</button>' : '',
            canReject ? '<button class="transfer-receiving-action danger" type="button" data-reject-transfer>Reject</button>' : '',
            canReceive
              ? '<button class="transfer-receiving-action primary" type="button" data-save-receive>Save Receive</button>'
              : (!canCancel && !canDispatch && !canReject
                ? '<button class="transfer-receiving-action" type="button" disabled>Receiving Closed</button>'
                : ''),
          '</div>',
        '</footer>'
      ].join(""));

      renderMasterPage();
      selectedItemKey = defaultSelectedItemKey();
      if (selectedItemKey) selectItem(selectedItemKey, false);
      refreshMasterDetailState();
    }

    function initializeDrafts() {
      revokeEvidencePreviews();
      itemDrafts.clear();
      itemViews.forEach(function (item) {
        itemDrafts.set(item.key, {
          good: item.remaining,
          damaged: 0,
          missing: 0,
          issueReason: "",
          evidenceFiles: [],
          saved: false,
          dirty: false
        });
      });
    }

    function renderMasterItem(item) {
      const status = itemDisplayStatus(item);
      const statusLabel = masterItemStatusLabel(status);
      return [
        '<button class="transfer-master-item" type="button" data-master-item data-item-key="' + escapeHtml(item.key) + '" aria-pressed="false">',
          '<span class="transfer-master-indicator status-' + escapeHtml(status.className) + '" aria-hidden="true"></span>',
          '<span class="transfer-master-identity">',
            '<strong>' + escapeHtml(item.itemName) + '</strong>',
            '<small class="transfer-master-meta">',
              '<span class="transfer-master-barcode-label">Barcode: </span>',
              '<span class="transfer-master-barcode">' + escapeHtml(item.barcode) + '</span>',
              item.category ? '<span class="transfer-master-meta-separator" aria-hidden="true"> &bull; </span><span class="transfer-master-category">' + escapeHtml(item.category) + '</span>' : '',
            '</small>',
            '<small class="transfer-master-expiration">Expires: ' + escapeHtml(item.expirationDate) + '</small>',
            '<small class="transfer-master-pricing">',
              '<span>Price: ' + escapeHtml(formatTransferMoney(item.price)) + '</span>',
              '<span>Cost: ' + escapeHtml(formatTransferMoney(item.cost)) + '</span>',
              '<span>Margin: ' + escapeHtml(formatTransferMoney(item.margin)) + '</span>',
            '</small>',
          '</span>',
          '<span class="transfer-master-quantities">',
            '<span><small>Sent</small><strong>' + escapeHtml(item.ordered) + escapeHtml(item.unit) + '</strong></span>',
            '<span><small>Remaining</small><strong data-item-remaining>' + escapeHtml(item.remaining) + escapeHtml(item.unit) + '</strong></span>',
          '</span>',
          '<span class="transfer-master-status status-' + escapeHtml(status.className) + '" data-item-status>' + escapeHtml(statusLabel) + '</span>',
        '</button>'
      ].join("");
    }

    function masterItemStatusLabel(status) {
      return status && status.className === "partial" ? "Partially Received" : status.label;
    }

    function masterPaginationMarkup() {
      return [
        '<div class="table-footer table-pagination transfer-master-pagination" data-master-pagination data-pagination="manual">',
          '<div class="pager table-pagination-pager">',
            '<button class="table-pagination-button previous-page" type="button" aria-label="Previous page" data-master-pagination-prev>Previous</button>',
            '<button class="table-pagination-button next-page" type="button" aria-label="Next page" data-master-pagination-next>Next</button>',
            '<span>Page:</span>',
            '<input class="small-input page-input" type="text" inputmode="numeric" value="1" aria-label="Current page" data-master-pagination-page>',
            '<span data-master-pagination-total>of 1</span>',
            '<label class="rows-control table-pagination-size">',
              '<span>Rows per page:</span>',
              '<select class="rows-select" aria-label="Rows per page" data-master-pagination-size>',
                '<option value="10">10</option>',
                '<option value="25">25</option>',
                '<option value="50">50</option>',
                '<option value="100">100</option>',
              '</select>',
            '</label>',
          '</div>',
        '</div>'
      ].join("");
    }

    function masterTotalPages() {
      return Math.max(1, Math.ceil(itemViews.length / masterRowsPerPage));
    }

    function masterPageItems() {
      const start = (masterCurrentPage - 1) * masterRowsPerPage;
      return itemViews.slice(start, start + masterRowsPerPage);
    }

    function renderMasterPage() {
      const list = page.querySelector("[data-master-list]");
      const pagination = page.querySelector("[data-master-pagination]");
      if (!list || !pagination) return;
      const totalPages = masterTotalPages();
      masterCurrentPage = Math.min(Math.max(Number(masterCurrentPage) || 1, 1), totalPages);
      list.innerHTML = masterPageItems().map(renderMasterItem).join("");

      const previousButton = pagination.querySelector("[data-master-pagination-prev]");
      const nextButton = pagination.querySelector("[data-master-pagination-next]");
      const pageInput = pagination.querySelector("[data-master-pagination-page]");
      const totalLabel = pagination.querySelector("[data-master-pagination-total]");
      const sizeSelect = pagination.querySelector("[data-master-pagination-size]");
      previousButton.disabled = masterCurrentPage <= 1;
      nextButton.disabled = masterCurrentPage >= totalPages;
      pageInput.value = String(masterCurrentPage);
      totalLabel.textContent = "of " + totalPages;
      sizeSelect.value = String(masterRowsPerPage);
    }

    function showMasterPage(pageNumber) {
      captureSelectedDraft(false);
      masterCurrentPage = Math.min(Math.max(Number(pageNumber) || 1, 1), masterTotalPages());
      renderMasterPage();
      const visibleItems = masterPageItems();
      if (!visibleItems.some(function (item) { return item.key === selectedItemKey; })) {
        selectedItemKey = visibleItems[0] ? visibleItems[0].key : "";
      }
      if (selectedItemKey) selectItem(selectedItemKey, false);
    }

    function ensureMasterItemPage(key) {
      const itemIndex = itemViews.findIndex(function (item) { return item.key === key; });
      if (itemIndex < 0) return;
      const itemPage = Math.floor(itemIndex / masterRowsPerPage) + 1;
      if (itemPage === masterCurrentPage) return;
      masterCurrentPage = itemPage;
      renderMasterPage();
    }

    function selectItem(key, captureCurrent) {
      if (!itemDrafts.has(key)) return;
      if (captureCurrent !== false) captureSelectedDraft(false);
      selectedItemKey = key;
      ensureMasterItemPage(key);
      page.querySelectorAll("[data-master-item]").forEach(function (button) {
        const selected = button.dataset.itemKey === key;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
      renderDetailPanel();
    }

    function renderDetailPanel() {
      const panel = page.querySelector("[data-detail-panel]");
      const item = selectedItem();
      const draft = item && itemDrafts.get(item.key);
      const canReceive = canReceiveOrder(activeOrder);
      if (!panel || !item || !draft) return;
      const accounted = draft.saved ? draft.good + draft.damaged + draft.missing : 0;
      const displayRemaining = Math.max(0, item.remaining - accounted);
      panel.innerHTML = [
        '<div class="transfer-detail-header">',
          '<div>',
            '<small>RECEIVING INSPECTION</small>',
            '<h2>' + escapeHtml(item.itemName) + '</h2>',
            '<span>Barcode: ' + escapeHtml(item.barcode) + '</span>',
          '</div>',
          '<span class="transfer-master-status status-' + escapeHtml(itemDisplayStatus(item).className) + '">' + escapeHtml(itemDisplayStatus(item).label) + '</span>',
        '</div>',
        '<div class="transfer-detail-pricing" aria-label="Item price, cost, and margin">',
          '<div><small>Price</small><strong>' + escapeHtml(formatTransferMoney(item.price)) + '</strong></div>',
          '<div><small>Cost</small><strong>' + escapeHtml(formatTransferMoney(item.cost)) + '</strong></div>',
          '<div><small>Margin</small><strong>' + escapeHtml(formatTransferMoney(item.margin)) + '</strong></div>',
          '<div><small>Expiration Date</small><strong>' + escapeHtml(item.expirationDate) + '</strong></div>',
        '</div>',
        '<div class="transfer-detail-metrics">',
          '<div><small>Sent Quantity</small><strong>' + escapeHtml(item.ordered) + escapeHtml(item.unit) + '</strong></div>',
          '<div><small>Remaining Quantity</small><strong data-detail-remaining>' + escapeHtml(displayRemaining) + escapeHtml(item.unit) + '</strong></div>',
        '</div>',
        canReceive && item.remaining > 0 ? [
          '<div class="transfer-item-message" data-item-message hidden></div>',
          '<div class="transfer-detail-form">',
            quantityField("Good Quantity", draft.good, item.remaining, "data-receive-good"),
            quantityField("Damaged Quantity", draft.damaged, item.remaining, "data-receive-damaged"),
            quantityField("Missing Quantity", draft.missing, item.remaining, "data-receive-missing"),
            '<label class="receiving-field reason"><span>Issue Reason <small>required for damaged or missing</small></span><textarea maxlength="500" placeholder="Describe the damage or discrepancy" data-issue-reason>' + escapeHtml(draft.issueReason) + '</textarea></label>',
            evidenceFieldMarkup(draft),
          '</div>',
          '<div class="transfer-detail-actions">',
            '<button class="transfer-receiving-action primary" type="button" data-save-item>' + (draft.saved ? 'Update Item' : 'Save Item') + '</button>',
          '</div>'
        ].join("") : '<div class="transfer-detail-readonly">This item has no remaining quantity or is available as view-only.</div>'
      ].join("");
    }

    function quantityField(label, value, max, attribute) {
      return '<label class="receiving-field"><span>' + escapeHtml(label) + '</span><input type="number" min="0" max="' +
        escapeHtml(max) + '" value="' + escapeHtml(value) + '" inputmode="numeric" ' + attribute + '></label>';
    }

    function evidenceFieldMarkup(draft) {
      return [
        '<div class="receiving-field evidence photo-evidence">',
          '<div class="photo-evidence-copy">',
            '<strong>Photo Evidence</strong>',
            '<span>Required only when damaged or missing items are reported.</span>',
            '<small>Accepted: JPG, JPEG, PNG, WEBP</small>',
            '<small>Maximum: 3 photos (5 MB each)</small>',
          '</div>',
          '<div class="photo-evidence-actions">',
            '<label class="photo-evidence-picker' + (draft.evidenceFiles.length >= MAX_EVIDENCE_FILES ? ' is-disabled' : '') + '">',
              '<span>Add photos</span>',
              '<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple data-evidence' +
                (draft.evidenceFiles.length >= MAX_EVIDENCE_FILES ? ' disabled' : '') + '>',
            '</label>',
            '<span class="photo-evidence-count" data-evidence-count>' + draft.evidenceFiles.length + ' of 3 photos selected</span>',
          '</div>',
          '<div class="photo-evidence-previews" data-evidence-preview-list>' + evidencePreviewMarkup(draft) + '</div>',
        '</div>'
      ].join("");
    }

    function evidencePreviewMarkup(draft) {
      if (!draft.evidenceFiles.length) {
        return '<small class="photo-evidence-empty">No photos selected</small>';
      }
      return draft.evidenceFiles.map(function (evidence) {
        return [
          '<figure class="photo-evidence-preview">',
            '<img src="' + escapeHtml(evidence.previewUrl) + '" alt="Preview of ' + escapeHtml(evidence.file.name) + '">',
            '<figcaption title="' + escapeHtml(evidence.file.name) + '">' + escapeHtml(evidence.file.name) + '</figcaption>',
            '<button type="button" aria-label="Remove ' + escapeHtml(evidence.file.name) + '" data-remove-evidence data-evidence-id="' +
              escapeHtml(evidence.id) + '">&times;</button>',
          '</figure>'
        ].join("");
      }).join("");
    }

    function renderEvidenceSelection(draft) {
      const previewList = page.querySelector("[data-evidence-preview-list]");
      const count = page.querySelector("[data-evidence-count]");
      const picker = page.querySelector(".photo-evidence-picker");
      const input = page.querySelector("[data-evidence]");
      const limitReached = draft.evidenceFiles.length >= MAX_EVIDENCE_FILES;
      if (previewList) previewList.innerHTML = evidencePreviewMarkup(draft);
      if (count) count.textContent = draft.evidenceFiles.length + " of 3 photos selected";
      if (picker) picker.classList.toggle("is-disabled", limitReached);
      if (input) {
        input.disabled = limitReached;
        input.value = "";
      }
    }

    function removeEvidencePhoto(evidenceId) {
      const draft = itemDrafts.get(selectedItemKey);
      if (!draft) return;
      const evidenceIndex = draft.evidenceFiles.findIndex(function (evidence) {
        return evidence.id === evidenceId;
      });
      if (evidenceIndex < 0) return;
      const removed = draft.evidenceFiles.splice(evidenceIndex, 1)[0];
      if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      draft.dirty = true;
      draft.saved = false;
      hideItemMessage();
      renderEvidenceSelection(draft);
      refreshMasterDetailState();
    }

    function revokeEvidencePreviews() {
      itemDrafts.forEach(function (draft) {
        (draft.evidenceFiles || []).forEach(function (evidence) {
          if (evidence.previewUrl) URL.revokeObjectURL(evidence.previewUrl);
        });
      });
    }

    function validateEvidenceFile(file) {
      const fileName = String(file && file.name || "");
      const fileType = String(file && file.type || "").toLowerCase();
      const supportedType = /^(?:image\/jpeg|image\/png|image\/webp)$/.test(fileType) ||
        (!fileType && /\.(?:jpe?g|png|webp)$/i.test(fileName));
      if (!supportedType) {
        return fileName
          ? fileName + " is not supported. Use JPG, JPEG, PNG, or WEBP."
          : "Photo evidence must use JPG, JPEG, PNG, or WEBP format.";
      }
      if (Number(file.size || 0) > MAX_EVIDENCE_BYTES) {
        return fileName + " is larger than 5 MB.";
      }
      return "";
    }

    function normalizeSelectedInputs(changedInput) {
      const item = selectedItem();
      if (!item) return;
      const goodInput = page.querySelector("[data-receive-good]");
      const damagedInput = page.querySelector("[data-receive-damaged]");
      const missingInput = page.querySelector("[data-receive-missing]");
      if (!goodInput || !damagedInput || !missingInput) return;
      let good = Math.min(item.remaining, nonnegativeWholeNumber(goodInput.value));
      let damaged = Math.min(item.remaining, nonnegativeWholeNumber(damagedInput.value));
      let missing = Math.min(item.remaining, nonnegativeWholeNumber(missingInput.value));
      if (changedInput === damagedInput) damaged = Math.min(damaged, Math.max(0, item.remaining - missing));
      if (changedInput === missingInput) missing = Math.min(missing, Math.max(0, item.remaining - damaged));
      good = Math.min(good, Math.max(0, item.remaining - damaged - missing));
      goodInput.value = String(good);
      damagedInput.value = String(damaged);
      missingInput.value = String(missing);
    }

    function captureSelectedDraft(markDirty) {
      const draft = itemDrafts.get(selectedItemKey);
      if (!draft) return;
      const goodInput = page.querySelector("[data-receive-good]");
      const damagedInput = page.querySelector("[data-receive-damaged]");
      const missingInput = page.querySelector("[data-receive-missing]");
      const reasonInput = page.querySelector("[data-issue-reason]");
      if (!goodInput || !damagedInput || !missingInput) return;
      draft.good = nonnegativeWholeNumber(goodInput.value);
      draft.damaged = nonnegativeWholeNumber(damagedInput.value);
      draft.missing = nonnegativeWholeNumber(missingInput.value);
      draft.issueReason = String(reasonInput && reasonInput.value || "").trim();
      if (markDirty) {
        draft.dirty = true;
        draft.saved = false;
        refreshMasterDetailState();
      }
    }

    function saveSelectedItem() {
      if (busy || !canReceiveOrder(activeOrder)) return;
      const item = selectedItem();
      const draft = item && itemDrafts.get(item.key);
      if (!item || !draft) return;
      captureSelectedDraft(false);
      const message = validateDraft(item, draft);
      if (message) {
        showItemMessage(message, false);
        return;
      }
      draft.saved = true;
      draft.dirty = false;
      setPageMessage(item.itemName + " saved for receiving.", true);
      refreshMasterDetailState();
      const next = nextPendingItem(item.key);
      if (next) selectItem(next.key, false);
      else renderDetailPanel();
    }

    function validateDraft(item, draft) {
      const total = draft.good + draft.damaged + draft.missing;
      const evidenceFiles = draft.evidenceFiles || [];
      if (total !== item.remaining) {
        return "Good, damaged, and missing quantities must equal the remaining quantity of " + item.remaining + ".";
      }
      if ((draft.damaged > 0 || draft.missing > 0) && !draft.issueReason) {
        return "Enter an issue reason for every damaged or missing item.";
      }
      if (evidenceFiles.length > MAX_EVIDENCE_FILES) {
        return "You can upload up to 3 photos per item.";
      }
      for (const evidence of evidenceFiles) {
        const validationMessage = validateEvidenceFile(evidence.file);
        if (validationMessage) return validationMessage;
      }
      if ((draft.damaged > 0 || draft.missing > 0) && evidenceFiles.length === 0) {
        return "Add at least one photo when damaged or missing quantities are reported.";
      }
      return "";
    }

    function nextPendingItem(currentKey) {
      const currentIndex = itemViews.findIndex(function (item) { return item.key === currentKey; });
      const ordered = itemViews.slice(currentIndex + 1).concat(itemViews.slice(0, currentIndex));
      return ordered.find(function (item) {
        const draft = itemDrafts.get(item.key);
        return item.remaining > 0 && draft && !draft.saved;
      });
    }

    function refreshMasterDetailState() {
      updateMasterItems();
      updateProgress();
      updateFooterTotals();
    }

    function updateMasterItems() {
      itemViews.forEach(function (item) {
        const button = page.querySelector('[data-master-item][data-item-key="' + cssEscape(item.key) + '"]');
        if (!button) return;
        const status = itemDisplayStatus(item);
        const remaining = itemDisplayRemaining(item);
        const remainingNode = button.querySelector("[data-item-remaining]");
        const statusNode = button.querySelector("[data-item-status]");
        const indicator = button.querySelector(".transfer-master-indicator");
        if (remainingNode) remainingNode.textContent = remaining + item.unit;
        if (statusNode) {
          statusNode.textContent = masterItemStatusLabel(status);
          statusNode.className = "transfer-master-status status-" + status.className;
        }
        if (indicator) indicator.className = "transfer-master-indicator status-" + status.className;
      });
    }

    function updateProgress() {
      const completed = itemViews.filter(function (item) {
        const draft = itemDrafts.get(item.key);
        return item.remaining <= 0 || Boolean(draft && draft.saved);
      }).length;
      const total = itemViews.length;
      const label = page.querySelector("[data-progress-label]");
      const bar = page.querySelector("[data-progress-bar]");
      if (label) label.textContent = completed + " of " + total + " Items Received";
      if (bar) bar.style.width = (total ? Math.round((completed / total) * 100) : 0) + "%";
    }

    function updateFooterTotals() {
      const totals = itemViews.reduce(function (summary, item) {
        const draft = itemDrafts.get(item.key);
        if (draft && draft.saved) {
          summary.good += draft.good;
          summary.damaged += draft.damaged;
          summary.missing += draft.missing;
          summary.remaining += Math.max(0, item.remaining - draft.good - draft.damaged - draft.missing);
        } else {
          summary.remaining += item.remaining;
        }
        return summary;
      }, {
        good: Number(activeOrder && (activeOrder.receivedQuantity || activeOrder.received_quantity || 0)),
        damaged: Number(activeOrder && (activeOrder.damagedQuantity || activeOrder.damaged_quantity || 0)),
        missing: Number(activeOrder && (activeOrder.missingQuantity || activeOrder.missing_quantity || 0)),
        remaining: 0
      });
      setText("[data-total-good]", totals.good);
      setText("[data-total-damaged]", totals.damaged);
      setText("[data-total-missing]", totals.missing);
      setText("[data-total-remaining]", totals.remaining);
      return totals;
    }

    function itemDisplayRemaining(item) {
      const draft = itemDrafts.get(item.key);
      if (!draft || !draft.saved) return item.remaining;
      return Math.max(0, item.remaining - draft.good - draft.damaged - draft.missing);
    }

    function itemDisplayStatus(item) {
      const draft = itemDrafts.get(item.key);
      if (draft && draft.saved) {
        if (draft.missing > 0) return { label: "Missing", className: "missing" };
        if (draft.damaged > 0) return { label: "Damaged", className: "damaged" };
        if (draft.good + draft.damaged + draft.missing < item.remaining) return { label: "Partial", className: "partial" };
        return { label: "Received", className: "received" };
      }
      if (item.remaining <= 0) {
        if (item.missing > 0) return { label: "Missing", className: "missing" };
        if (item.damaged > 0) return { label: "Damaged", className: "damaged" };
        return { label: "Received", className: "received" };
      }
      if (item.received > 0 || item.damaged > 0 || item.missing > 0) return { label: "Partial", className: "partial" };
      return { label: "Pending", className: "pending" };
    }

    async function collectStagedItems() {
      const items = [];
      for (const item of itemViews) {
        const draft = itemDrafts.get(item.key);
        if (!draft || !draft.saved) continue;
        const message = validateDraft(item, draft);
        if (message) throw new Error(message);
        const evidence = await Promise.all((draft.evidenceFiles || []).map(async function (entry) {
          return window.SakamotoApi.uploadTransferEvidence(entry.file, transferId);
        }));
        items.push({
          id: item.itemId,
          itemId: item.itemId,
          received: draft.good,
          goodQuantity: draft.good,
          damaged: draft.damaged,
          damagedQuantity: draft.damaged,
          missing: draft.missing,
          missingQuantity: draft.missing,
          issueReason: draft.issueReason,
          evidence
        });
      }
      return items;
    }

    async function saveReceivingInspection() {
      if (busy || !activeOrder || !canReceiveOrder(activeOrder)) return;
      const dirtyItem = itemViews.find(function (item) {
        const draft = itemDrafts.get(item.key);
        return draft && draft.dirty;
      });
      if (dirtyItem) {
        setPageMessage("Click Save Item for " + dirtyItem.itemName + " before saving the receiving batch.", false);
        return;
      }
      const incompleteItem = itemViews.find(function (item) {
        const draft = itemDrafts.get(item.key);
        return item.remaining > 0 && (!draft || !draft.saved);
      });
      if (incompleteItem) {
        setPageMessage("Complete and save the receiving inspection for " + incompleteItem.itemName + ".", false);
        return;
      }
      if (getTotalEvidenceBytes() > MAX_TOTAL_EVIDENCE_BYTES) {
        setPageMessage("Transfer evidence photos have a 40 MB total limit. Remove photos or choose smaller images.", false);
        return;
      }
      let items;
      try {
        items = await collectStagedItems();
      } catch (error) {
        setPageMessage(error.message || "Check the receiving inspection.", false);
        return;
      }
      if (!items.length) {
        setPageMessage("Save at least one item before using Save Receive.", false);
        return;
      }
      const totals = updateFooterTotals();
      openReceivingInspectionDialog(items, totals);
    }

    function getTotalEvidenceBytes() {
      let total = 0;
      itemDrafts.forEach(function (draft) {
        (draft.evidenceFiles || []).forEach(function (entry) {
          total += Number(entry.file && entry.file.size || 0);
        });
      });
      return total;
    }

    function openReceivingInspectionDialog(items, totals) {
      lastReceivingActionTrigger = document.activeElement;
      receivingActionDialog.hidden = false;
      receivingActionDialog.setAttribute("aria-hidden", "false");
      receivingActionDialog.innerHTML = [
        '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="receiving-inspection-summary-title">',
          '<div class="transfer-action-header">',
            '<h3 id="receiving-inspection-summary-title">Receiving Inspection Summary</h3>',
            '<button class="transfer-action-close" type="button" data-close-receiving-action aria-label="Close receiving inspection summary">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<div class="transfer-action-summary">',
              'Good Items: ' + escapeHtml(totals.good) + '<br>',
              'Damaged Items: ' + escapeHtml(totals.damaged) + '<br>',
              'Missing Items: ' + escapeHtml(totals.missing),
            '</div>',
            '<p>Are you sure you want to save this receiving inspection? This action will finalize the inspection results.</p>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="secondary-button" type="button" data-close-receiving-action>Cancel</button>',
            '<button class="primary-button transfer-action-saving-button" type="button" data-confirm-save-receive>',
              '<span class="transfer-action-spinner" data-receive-save-spinner hidden aria-hidden="true"></span>',
              '<span data-receive-save-label>Save Receive</span>',
            '</button>',
          '</div>',
        '</section>'
      ].join("");
      document.body.classList.add("transfer-receiving-dialog-lock");
      const confirmButton = receivingActionDialog.querySelector("[data-confirm-save-receive]");
      confirmButton.addEventListener("click", function () {
        submitReceivingInspection(confirmButton, items);
      });
      confirmButton.focus();
    }

    async function submitReceivingInspection(confirmButton, items) {
      if (busy) return;
      setBusy(true);
      setReceivingConfirmSaving(confirmButton, true);
      try {
        await window.SakamotoApi.receiveTransferOrder(transferId, { items });
        announceInventoryChange("transfer-received");
        setBusy(false);
        closeReceivingActionDialog(false);
        await loadOrder();
        openReceivingResultDialog(
          true,
          "Inspection Saved",
          Number(activeOrder.damagedQuantity || activeOrder.damaged_quantity || 0) +
            Number(activeOrder.missingQuantity || activeOrder.missing_quantity || 0) > 0
            ? "Receiving inspection saved. Issues are quarantined and pending owner resolution."
            : "Transfer items received successfully."
        );
      } catch (error) {
        setBusy(false);
        closeReceivingActionDialog(false);
        openReceivingResultDialog(
          false,
          "Unable to Save Inspection",
          error.message || "Unable to save the receiving inspection."
        );
      }
    }

    function setReceivingConfirmSaving(button, saving, savingLabel, idleLabel) {
      if (!button) return;
      button.disabled = saving;
      button.setAttribute("aria-busy", saving ? "true" : "false");
      const spinner = button.querySelector("[data-receive-save-spinner]");
      const label = button.querySelector("[data-receive-save-label]");
      if (spinner) spinner.hidden = !saving;
      if (label) label.textContent = saving ? (savingLabel || "Saving...") : (idleLabel || "Save Receive");
      receivingActionDialog.querySelectorAll("[data-close-receiving-action]").forEach(function (closeButton) {
        closeButton.disabled = saving;
      });
    }

    function openReceivingResultDialog(success, title, message) {
      receivingActionDialog.hidden = false;
      receivingActionDialog.setAttribute("aria-hidden", "false");
      receivingActionDialog.innerHTML = [
        '<section class="transfer-action-card' + (success ? ' transfer-action-success' : '') + '" role="dialog" aria-modal="true" aria-labelledby="receiving-result-title">',
          '<div class="transfer-action-header">',
            '<h3 id="receiving-result-title">' + escapeHtml(title) + '</h3>',
            '<button class="transfer-action-close" type="button" data-close-receiving-action aria-label="Close message">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            success
              ? '<p>' + escapeHtml(message) + '</p><div class="transfer-action-summary">' + escapeHtml(activeOrder.statusLabel || activeOrder.status_label || statusLabel(transferStatus(activeOrder))) + '</div>'
              : '<div class="transfer-action-alert" role="alert">' + escapeHtml(message) + '</div>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="primary-button" type="button" data-close-receiving-action>OK</button>',
          '</div>',
        '</section>'
      ].join("");
      document.body.classList.add("transfer-receiving-dialog-lock");
      const okButton = receivingActionDialog.querySelector("[data-close-receiving-action]");
      if (okButton) okButton.focus();
    }

    function closeReceivingActionDialog(restoreFocus) {
      if (busy) return;
      receivingActionDialog.hidden = true;
      receivingActionDialog.setAttribute("aria-hidden", "true");
      receivingActionDialog.innerHTML = "";
      document.body.classList.remove("transfer-receiving-dialog-lock");
      if (restoreFocus !== false && lastReceivingActionTrigger && typeof lastReceivingActionTrigger.focus === "function") {
        lastReceivingActionTrigger.focus();
      }
      if (restoreFocus !== false) lastReceivingActionTrigger = null;
    }

    function openTransferDecisionDialog(options) {
      lastReceivingActionTrigger = document.activeElement;
      receivingActionDialog.hidden = false;
      receivingActionDialog.setAttribute("aria-hidden", "false");
      receivingActionDialog.innerHTML = [
        '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="transfer-decision-title">',
          '<div class="transfer-action-header">',
            '<h3 id="transfer-decision-title">' + escapeHtml(options.title) + '</h3>',
            '<button class="transfer-action-close" type="button" data-close-receiving-action aria-label="Close confirmation">&times;</button>',
          '</div>',
          '<div class="transfer-action-body">',
            '<p>' + escapeHtml(options.message) + '</p>',
          '</div>',
          '<div class="transfer-action-footer">',
            '<button class="secondary-button" type="button" data-close-receiving-action>Cancel</button>',
            '<button class="' + escapeHtml(options.buttonClass || "primary-button") + ' transfer-action-saving-button" type="button" data-confirm-transfer-decision>',
              '<span class="transfer-action-spinner" data-receive-save-spinner hidden aria-hidden="true"></span>',
              '<span data-receive-save-label>' + escapeHtml(options.confirmLabel) + '</span>',
            '</button>',
          '</div>',
        '</section>'
      ].join("");
      document.body.classList.add("transfer-receiving-dialog-lock");
      const confirmButton = receivingActionDialog.querySelector("[data-confirm-transfer-decision]");
      confirmButton.addEventListener("click", function () {
        options.onConfirm(confirmButton);
      });
      confirmButton.focus();
    }

    function openDispatchTransferDialog() {
      if (busy || !canDispatchTransferOrder(activeOrder)) return;
      openTransferDecisionDialog({
        title: "Approve and Dispatch Transfer",
        message: "Approve and dispatch this transfer? Source branch stock will be deducted and the order will be marked In Transit.",
        confirmLabel: "Approve & Dispatch",
        onConfirm: dispatchTransfer
      });
    }

    async function dispatchTransfer(confirmButton) {
      if (busy || !canDispatchTransferOrder(activeOrder)) return;
      setBusy(true);
      setReceivingConfirmSaving(confirmButton, true, "Dispatching...", "Approve & Dispatch");
      try {
        await window.SakamotoApi.updateTransferOrderStatus(transferId, "approved");
        announceInventoryChange("transfer-dispatched");
        setBusy(false);
        closeReceivingActionDialog(false);
        await loadOrder();
        openReceivingResultDialog(true, "Transfer Dispatched", "The transfer was approved and dispatched successfully.");
      } catch (error) {
        setBusy(false);
        closeReceivingActionDialog(false);
        openReceivingResultDialog(false, "Unable to Dispatch Transfer", error.message || "Unable to approve and dispatch this transfer.");
      }
    }

    function cancelTransfer() {
      if (busy || !canCancelTransferOrder(activeOrder)) return;
      openTransferDecisionDialog({
        title: "Cancel Transfer",
        message: "Cancel this transfer? Any stock already deducted for dispatch will be restored to the source branch inventory.",
        confirmLabel: "Cancel Transfer",
        buttonClass: "transfer-reject-button transfer-cancel-button",
        onConfirm: submitCancelTransfer
      });
    }

    async function submitCancelTransfer(confirmButton) {
      if (busy || !canCancelTransferOrder(activeOrder)) return;
      setBusy(true);
      setReceivingConfirmSaving(confirmButton, true, "Cancelling...", "Cancel Transfer");
      try {
        await window.SakamotoApi.cancelTransferOrder(transferId);
        announceInventoryChange("transfer-cancelled");
        setBusy(false);
        closeReceivingActionDialog(false);
        await loadOrder();
        openReceivingResultDialog(true, "Transfer Cancelled", "The transfer was cancelled and source stock was restored when required.");
      } catch (error) {
        setBusy(false);
        closeReceivingActionDialog(false);
        openReceivingResultDialog(false, "Unable to Cancel Transfer", error.message || "Unable to cancel this transfer.");
      }
    }

    function rejectTransfer() {
      if (busy || !canRejectTransferOrder(activeOrder)) return;
      openTransferDecisionDialog({
        title: "Reject Transfer",
        message: "Reject this transfer for " + (activeOrder.destinationBranch || "the destination branch") + "? Undelivered stock will be restored to the source branch.",
        confirmLabel: "Reject Transfer",
        buttonClass: "transfer-reject-button",
        onConfirm: submitRejectTransfer
      });
    }

    async function submitRejectTransfer(confirmButton) {
      if (busy || !canRejectTransferOrder(activeOrder)) return;
      setBusy(true);
      setReceivingConfirmSaving(confirmButton, true, "Rejecting...", "Reject Transfer");
      try {
        await window.SakamotoApi.updateTransferOrderStatus(transferId, "rejected");
        announceInventoryChange("transfer-rejected");
        setBusy(false);
        closeReceivingActionDialog(false);
        await loadOrder();
        openReceivingResultDialog(true, "Transfer Rejected", "The transfer was rejected and undelivered stock was restored.");
      } catch (error) {
        setBusy(false);
        closeReceivingActionDialog(false);
        openReceivingResultDialog(false, "Unable to Reject Transfer", error.message || "Unable to reject this transfer.");
      }
    }

    function selectedItem() {
      return itemViews.find(function (item) { return item.key === selectedItemKey; }) || null;
    }

    function defaultSelectedItemKey() {
      const pending = itemViews.find(function (item) { return item.remaining > 0; });
      return pending ? pending.key : (itemViews[0] && itemViews[0].key || "");
    }

    function showItemMessage(message, success) {
      const node = page.querySelector("[data-item-message]");
      if (!node) return;
      node.textContent = message;
      node.className = "transfer-item-message" + (success ? " success" : "");
      node.hidden = false;
    }

    function hideItemMessage() {
      const node = page.querySelector("[data-item-message]");
      if (!node) return;
      node.textContent = "";
      node.hidden = true;
    }

    function setPageMessage(message, success) {
      const node = page.querySelector("[data-page-message]");
      if (!node) return;
      node.textContent = message || "";
      node.className = "transfer-receiving-message" + (success ? " success" : "");
      node.hidden = !message;
    }

    function setBusy(nextBusy, label) {
      busy = nextBusy;
      page.querySelectorAll("[data-save-item], [data-save-receive], [data-dispatch-transfer], [data-cancel-transfer], [data-reject-transfer]").forEach(function (button) {
        button.disabled = nextBusy;
        if (nextBusy && label) {
          if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent;
          button.textContent = label;
        } else if (button.dataset.originalLabel) {
          button.textContent = button.dataset.originalLabel;
          delete button.dataset.originalLabel;
        }
      });
    }

    function renderError(message) {
      const shell = page.querySelector("[data-receiving-shell]");
      shell.innerHTML = [
        '<div class="transfer-receiving-topbar">',
          '<a class="transfer-receiving-back" href="transfer-items.html">',
            '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"></path></svg>',
            '<span>Transfer Items</span>',
          '</a>',
        '</div>',
        '<div class="transfer-receiving-loading">' + escapeHtml(message) + '</div>'
      ].join("");
    }

    function itemView(item, index) {
      const ordered = Number(item.quantity || item.transferQuantity || item.transfer_quantity || 0);
      const received = Number(item.receivedQuantity || item.received_quantity || 0);
      const damaged = Number(item.damagedQuantity || item.damaged_quantity || 0);
      const missing = Number(item.missingQuantity || item.missing_quantity || 0);
      const remaining = Math.max(0, Number(item.remainingQuantity || item.remaining_quantity || (ordered - received - damaged - missing)));
      const itemId = item.id || item.transferItemId || item.transfer_item_id || "";
      const price = item.price ?? item.sellingPrice ?? item.selling_price ?? null;
      const cost = item.cost ?? item.effectiveCost ?? item.effective_cost ?? null;
      return {
        key: String(itemId || "item-" + index),
        itemId,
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
        remaining
      };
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

    function canReceiveOrder(order) {
      if (!order || !["approved", "partially_received"].includes(transferStatus(order)) || !hasRemainingQuantity(order)) return false;
      if (truthyValue(order.canReceive) || truthyValue(order.can_receive)) return true;
      const accessRole = String(order.accessRole || order.access_role || "").toLowerCase();
      if (accessRole === "receiving" || accessRole === "admin") return true;
      if (hasAllBranchAccess(currentUser)) return true;
      const destinationId = Number(order.destinationBranchId || order.destination_store_id || order.destinationBranchId || order.destination_branch_id);
      return destinationId > 0 && userBranchIds(currentUser).includes(destinationId);
    }

    function canCancelTransferOrder(order) {
      if (!order || !["draft", "pending_approval", "approved"].includes(transferStatus(order))) return false;
      if (Number(order.receivedQuantity || order.received_quantity || 0) > 0) return false;
      if (Number(order.damagedQuantity || order.damaged_quantity || 0) > 0) return false;
      if (Number(order.missingQuantity || order.missing_quantity || 0) > 0) return false;
      if (hasAllBranchAccess(currentUser)) return true;
      const stores = userBranchIds(currentUser);
      const sourceId = Number(order.sourceBranchId || order.source_store_id || order.sourceBranchId || order.source_branch_id);
      const destinationId = Number(order.destinationBranchId || order.destination_store_id || order.destinationBranchId || order.destination_branch_id);
      return stores.includes(sourceId) || stores.includes(destinationId);
    }

    function canDispatchTransferOrder(order) {
      if (!order || !["draft", "pending_approval"].includes(transferStatus(order))) return false;
      if (hasAllBranchAccess(currentUser)) return true;
      const accessRole = String(order.accessRole || order.access_role || "").toLowerCase();
      if (accessRole === "sending" || accessRole === "admin") return true;
      const sourceId = Number(order.sourceBranchId || order.source_store_id || order.sourceBranchId || order.source_branch_id);
      return sourceId > 0 && userBranchIds(currentUser).includes(sourceId);
    }

    function canRejectTransferOrder(order) {
      if (!order || transferStatus(order) !== "approved" || !canReceiveOrder(order)) return false;
      return Number(order.receivedQuantity || order.received_quantity || 0) === 0 &&
        Number(order.damagedQuantity || order.damaged_quantity || 0) === 0 &&
        Number(order.missingQuantity || order.missing_quantity || 0) === 0;
    }

    function hasRemainingQuantity(order) {
      return transferItems(order).some(function (item, index) { return itemView(item, index).remaining > 0; });
    }

    function isClosedTransfer(order) {
      return ["draft", "completed", "completed_with_issues", "resolved", "rejected", "cancelled"].includes(transferStatus(order));
    }

    function transferItems(order) {
      return order && (order.items || order.transferItems || order.lines || order.products) || [];
    }

    function transferStatus(order) {
      return normalizeStatus(order && (order.status || order.transferStatus || order.transfer_status || order.statusLabel || order.status_label));
    }

    function normalizeStatus(value) {
      return String(value || "pending_approval").trim().toLowerCase().replace(/[-\s]+/g, "_");
    }

    function statusLabel(value) {
      const status = normalizeStatus(value);
      const labels = {
        pending_approval: "Pending",
        approved: "In Transit",
        partially_received: "Partially Received",
        completed: "Completed",
        completed_with_issues: "Completed with Issues",
        resolved: "Issues Resolved",
        rejected: "Rejected",
        cancelled: "Cancelled",
        draft: "Draft"
      };
      return labels[status] || status.split("_").map(function (part) {
        return part ? part.charAt(0).toUpperCase() + part.slice(1) : "";
      }).join(" ");
    }

    function statusClass(value) {
      return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pending";
    }

    function infoItem(label, value) {
      return '<div class="transfer-receiving-info-item"><small>' + escapeHtml(label) + '</small><strong>' + escapeHtml(value || value === 0 ? value : "-") + '</strong></div>';
    }

    function formatDate(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
    }

    function setText(selector, value) {
      const node = page.querySelector(selector);
      if (node) node.textContent = String(value);
    }

    function nonnegativeWholeNumber(value) {
      const number = Math.floor(Number(value || 0));
      return Number.isFinite(number) ? Math.max(0, number) : 0;
    }

    function readCurrentUser() {
      try {
        return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
      } catch (error) {
        return {};
      }
    }

    function userBranchIds(user) {
      const values = []
        .concat(user && user.storeIds || [])
        .concat(user && user.branchIds || [])
        .concat(user && user.availableBranchIds || [])
        .concat(user && user.availableBranchIds || [])
        .concat(user && user.storeId || [])
        .concat(user && user.branchId || []);
      return Array.from(new Set(values.map(Number).filter(function (value) { return Number.isFinite(value) && value > 0; })));
    }

    function hasAllBranchAccess(user) {
      const role = String(user && user.role || "").toLowerCase();
      return role === "admin" ||
        [
          user && user.availableAllStores,
          user && user.available_all_branches,
          user && user.allBranchAccess,
          user && user.all_branch_access
        ].some(truthyValue);
    }

    function truthyValue(value) {
      return value === true || value === 1 || String(value || "").toLowerCase() === "true" || String(value || "") === "1";
    }

    function announceInventoryChange(type) {
      try {
        window.localStorage.setItem("sakamotoInventoryUpdatedAt", String(Date.now()));
      } catch (error) {}
      window.dispatchEvent(new CustomEvent("sakamoto:inventory-updated", { detail: { type, transferId } }));
    }

    function cssEscape(value) {
      if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
      return String(value).replace(/["\\]/g, "\\$&");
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
      waitForWorkspace(initTransferReceivingPage);
    });
  } else {
    waitForWorkspace(initTransferReceivingPage);
  }
})();
