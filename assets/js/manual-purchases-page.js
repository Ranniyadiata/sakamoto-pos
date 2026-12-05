(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || page.dataset.manualPurchasesReady === "true") return;
    page.dataset.manualPurchasesReady = "true";

    const isAddPage = /\/manual-purchases\.html$/i.test(window.location.pathname);
    const purchaseListId = new URLSearchParams(window.location.search).get("listId");
    const isLinkedPurchaseRecord = isAddPage && Boolean(purchaseListId);
    if (isLinkedPurchaseRecord) document.documentElement.classList.add("manual-purchase-record-mode");
    let products = [];
    let stores = [];
    let purchases = [];
    let searchQuery = "";
    let selectedBranchId = "";
    let startDate = "";
    let endDate = "";
    let currentPage = 1;
    let linkedPurchaseUnavailable = false;

    page.innerHTML = [
      '<section class="manual-purchases-page' + (isAddPage ? ' manual-purchase-add-mode' : '') +
        (purchaseListId ? ' manual-purchase-record-mode' : '') + '">',
        '<div class="page-toolbar"><div class="page-title"><h1>' + (isAddPage ? (purchaseListId ? 'Record Purchase' : 'Add Stock') : 'Manual Purchases') + '</h1></div>' +
        (isAddPage && !purchaseListId ? '<a class="secondary-button manual-purchase-back" href="manual-purchase-history.html">Back to Manual Purchases</a>' : '') + '</div>',
        (isLinkedPurchaseRecord ? '' :
          '<div class="history-filters manual-purchase-filters-bar">' +
            '<div class="filter-group manual-purchase-filters" aria-label="Manual purchase filters">' +
              window.SakamotoReportDateRangePicker.markup("manual-purchases-date") +
              '<label class="filter-control" for="manual-purchase-store-filter">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>' +
                '<select class="filter-select" id="manual-purchase-store-filter" aria-label="Filter manual purchases by branch"><option value="">All Branches</option></select>' +
              '</label>' +
            '</div>' +
          '</div>'),
        '<form class="manual-purchase-form"' + (isAddPage ? '' : ' hidden') + '>',
          '<section class="form-card">',
            '<div class="section-heading"><h2>Purchase Details</h2></div>',
            (purchaseListId ? '<p class="manual-purchase-price-note" data-linked-list-note>Items and planned quantities are prefilled. Record the purchased quantity and actual unit cost using each item’s action. Multiple batch expiry dates are not saved with the purchase yet.</p>' : ''),
            '<div class="manual-purchase-fields">',
              (isLinkedPurchaseRecord
                ? '<label class="manual-purchase-store-display">Branch<span data-linked-store-name>Loading branch...</span><input name="storeId" type="hidden" required></label>'
                : '<label>Branch<select name="storeId" required><option value="">Select a branch</option></select></label>'),
              '<label>Purchase Date<input name="purchaseDate" type="date" required></label>',
              '<label>Grocery / Merchant<input name="merchantName" type="text" maxlength="180" required placeholder="e.g. Local grocery"></label>',
              '<label>Receipt / Reference<input name="receiptReference" type="text" maxlength="120" placeholder="Optional"></label>',
            '</div>',
            (isLinkedPurchaseRecord ? '' : '<label class="manual-purchase-notes">Notes<textarea name="notes" rows="2" maxlength="2000" placeholder="Optional notes"></textarea></label>'),
          '</section>',
          '<section class="form-card">',
            '<div class="section-heading section-heading-row"><h2>Purchased Items</h2>' + (isLinkedPurchaseRecord ? '' : '<button class="secondary-button" type="button" data-add-purchase-item>Add Item</button>') + '</div>',
            '<div class="table-wrap"><table class="manual-purchase-items"><thead><tr><th>' + (isLinkedPurchaseRecord ? 'Item Name' : 'Item') + '</th>' + (isLinkedPurchaseRecord ? '<th>Qty Remaining</th><th>Qty Purchased</th><th>Selling Price (POS)</th><th>Item Cost</th><th>Amount</th><th>Action</th>' : '<th>Quantity</th><th>Item Cost</th><th>Selling Price (POS)</th><th>Batch Expiry</th><th>Line Total</th><th>Action</th>') + '</tr></thead><tbody data-purchase-items></table></div>',
            (isLinkedPurchaseRecord
              ? '<div class="manual-purchase-record-save-row"><span class="manual-purchase-receipt-details-count" data-receipt-item-count aria-live="polite"></span><button class="primary-button" type="submit" data-save-purchase>Save Purchase</button></div>'
              : '<p class="manual-purchase-price-note">Selling Price updates the POS price for this branch across its existing stock. Item Cost stays recorded separately for each batch.</p>'),
          '</section>',
          '<div class="manual-purchase-feedback" role="status" aria-live="polite" data-purchase-feedback></div>',
          (isLinkedPurchaseRecord ? '' : '<div class="manual-purchase-actions"><button class="secondary-button" type="button" data-reset-purchase>Clear</button><button class="primary-button" type="submit" data-save-purchase>Save Purchase & Add Stock</button></div>'),
        '</form>',
        (isLinkedPurchaseRecord
          ? '<div class="manual-purchase-batch-modal" data-batch-modal hidden aria-hidden="true"><section class="manual-purchase-batch-dialog" role="dialog" aria-modal="true" aria-labelledby="manual-purchase-batch-title"><header class="manual-purchase-batch-header"><div class="manual-purchase-batch-item-heading"><h2 id="manual-purchase-batch-title" data-batch-item-name>Purchase details</h2><p>Barcode: <span data-batch-item-barcode>—</span></p></div><button class="manual-purchase-batch-close" type="button" data-close-batch-modal aria-label="Close purchase details">&times;</button><div class="manual-purchase-batch-stats"><div><span>Qty Purchase</span><strong data-batch-planned-quantity>0</strong></div><div><span>Qty Purchased</span><strong data-batch-purchased-quantity>0</strong></div><div><span>Remaining</span><strong data-batch-remaining-quantity>0</strong></div><div><span>Planned unit cost</span><strong data-batch-planned-cost>PHP 0.00</strong></div></div></header><div class="manual-purchase-batch-body"><div class="manual-purchase-batch-table-wrap"><table class="manual-purchase-batch-table"><thead><tr><th>Qty Purchased</th><th>Item Condition</th><th>Expiry Date</th><th>POS Selling Price (PHP)</th><th>Actual Unit Cost (PHP)</th><th>Difference vs. Plan</th><th>Action</th></tr></thead><tbody data-batch-draft-rows></table></div><div class="manual-purchase-batch-footer-summary"><button class="manual-purchase-batch-link" type="button" data-fill-remaining>Fill remaining quantity</button><span>Total purchased: <strong data-batch-draft-total>0</strong> · Weighted actual unit cost: <strong data-batch-weighted-cost>PHP 0.00</strong></span></div><p class="manual-purchase-batch-note">The recorded purchase uses the weighted average unit cost. Expiry dates for individual batches are screen-only drafts and are not saved yet.</p><div class="manual-purchase-batch-message" data-batch-draft-message role="status" aria-live="polite"></div></div><footer class="manual-purchase-batch-footer"><button class="secondary-button" type="button" data-add-batch-row>+ Add batch</button><button class="secondary-button" type="button" data-cancel-batch-modal>Cancel</button><button class="primary-button" type="button" data-save-batch-draft>Save batches</button></footer></section></div>'
          : ''),
        '<section class="panel manual-purchase-history-panel" aria-label="Manual purchase history">',
          '<div class="panel-header">',
            '<div class="po-title-group manual-purchase-title-group"><h2>All Manual Purchases</h2><span class="table-count" data-purchase-count>0 entries</span></div>',
            '<div class="table-header-actions" aria-label="Manual purchase actions">',
              '<a class="primary-button system-add-button add-stock-button" href="manual-purchase-create-list.html">Add Stock</a>',
              '<label class="search-field" id="manual-purchase-search-field" for="manual-purchase-search">',
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>',
                '<input id="manual-purchase-search" type="search" placeholder="Search manual purchases" autocomplete="off">',
              '</label>',
            '</div>',
          '</div>',
          '<div class="table-wrap"><table class="manual-purchase-history"><thead><tr><th>Purchase No.</th><th>Date</th><th>Branch</th><th>Grocery / Merchant</th><th>Receipt</th><th>Total</th><th>Recorded By</th><th>Status</th></tr></thead><tbody data-purchase-history><tr><td colspan="8">Loading purchases...</td></tr></tbody></table></div>',
          '<div class="table-footer"><div class="pager"><button class="previous-page" type="button" aria-label="Previous page" disabled>Previous</button><button class="next-page" type="button" aria-label="Next page" disabled>Next</button><span>Page:</span><input class="small-input page-input" type="text" inputmode="numeric" value="1" aria-label="Current page"><span data-total-pages>of 1</span></div><div class="rows-control"><span>Rows per page:</span><select class="rows-select" aria-label="Rows per page"><option selected>10</option><option>25</option><option>50</option><option>100</option></select></div></div>',
        '</section>',
      '</section>'
    ].join("");

    const form = page.querySelector(".manual-purchase-form");
    const itemBody = page.querySelector("[data-purchase-items]");
    const historyBody = page.querySelector("[data-purchase-history]");
    const feedback = page.querySelector("[data-purchase-feedback]");
    const saveButton = page.querySelector("[data-save-purchase]");
    const searchInput = page.querySelector("#manual-purchase-search");
    const storeFilter = page.querySelector("#manual-purchase-store-filter");
    const batchModal = page.querySelector("[data-batch-modal]");
    const batchDraftRows = batchModal && batchModal.querySelector("[data-batch-draft-rows]");
    if (batchModal) {
      const batchDraftTotal = batchModal.querySelector("[data-batch-draft-total]");
      const batchDraftSummary = batchDraftTotal.parentElement;
      batchDraftSummary.textContent = "Total purchased: ";
      batchDraftSummary.appendChild(batchDraftTotal);
      const batchNote = batchModal.querySelector(".manual-purchase-batch-note");
      batchNote.textContent =
        "Choose Salable, Damaged, or Expired for each quantity. Expired items require a past expiry date. Batch quantities, conditions, and expiry dates are saved with the purchase. The new price remains a draft until the purchase is saved.";
      const batchNotice = document.createElement("p");
      batchNotice.className = batchNote.className;
      const batchNoticeHeading = document.createElement("strong");
      batchNoticeHeading.textContent = "Batch Notice:";
      batchNotice.append(
        batchNoticeHeading,
        document.createTextNode(" Items with the same product and expiration date will share one batch. Different expiration dates require separate batches with individually recorded quantities.")
      );
      batchNote.after(batchNotice);
    }

    function itemIdentityKey(productId, variantId) {
      return String(productId) + "::" + (variantId === null || variantId === undefined ? "product" : String(variantId));
    }
    let activeBatchItemRow = null;
    let batchModalReturnFocus = null;
    const dateRange = isLinkedPurchaseRecord ? null : window.SakamotoReportDateRangePicker.bind(page.querySelector(".manual-purchase-filters"), {
      onApply: function (range) {
        startDate = range.startDate;
        endDate = range.endDate;
        currentPage = 1;
        renderHistory();
      }
    });
    if (dateRange) {
      startDate = dateRange.startInput.value;
      endDate = dateRange.endInput.value;
    }
    const productOptions = function (selectedId) {
      return '<option value="">Select item</option>' + products.map(function (product) {
        const id = Number(product.id || product.productId || product.product_id);
        const name = product.name || product.productName || product.itemName || "Unnamed product";
        const selected = id === Number(selectedId) ? " selected" : "";
        return '<option value="' + id + '"' + selected + '>' + escapeHtml(name) + '</option>';
      }).join("");
    };
    function productVariants(product) {
      return product && Array.isArray(product.variants) ? product.variants : [];
    }

    function variantForProduct(product, variantId) {
      return productVariants(product).find(function (variant) {
        return Number(variant.id) === Number(variantId);
      }) || null;
    }

    addStyles();
    form.elements.purchaseDate.value = new Date().toISOString().slice(0, 10);
    searchInput.addEventListener("input", function () {
      searchQuery = searchInput.value;
      currentPage = 1;
      renderHistory();
    });
    if (storeFilter) {
      storeFilter.addEventListener("change", function () {
        selectedBranchId = storeFilter.value;
        currentPage = 1;
        renderHistory();
      });
    }
    page.querySelector(".previous-page").addEventListener("click", function () {
      currentPage = Math.max(1, currentPage - 1);
      renderHistory();
    });
    page.querySelector(".next-page").addEventListener("click", function () {
      currentPage += 1;
      renderHistory();
    });
    page.querySelector(".page-input").addEventListener("change", function (event) {
      currentPage = Number.parseInt(event.target.value, 10) || 1;
      renderHistory();
    });
    page.querySelector(".rows-select").addEventListener("change", function () {
      currentPage = 1;
      renderHistory();
    });
    form.elements.storeId.addEventListener("change", refreshItemPriceSuggestions);
    const addPurchaseItemButton = page.querySelector("[data-add-purchase-item]");
    if (addPurchaseItemButton) addPurchaseItemButton.addEventListener("click", addItemRow);
    const resetPurchaseButton = page.querySelector("[data-reset-purchase]");
    if (resetPurchaseButton) resetPurchaseButton.addEventListener("click", resetForm);
    if (batchModal) {
      page.querySelector("[data-add-batch-row]").addEventListener("click", function () {
        addBatchDraftRow();
        updateBatchDraftTotal();
      });
      page.querySelector("[data-fill-remaining]").addEventListener("click", fillRemainingBatchQuantity);
      page.querySelector("[data-close-batch-modal]").addEventListener("click", closeBatchModal);
      page.querySelector("[data-cancel-batch-modal]").addEventListener("click", closeBatchModal);
      page.querySelector("[data-save-batch-draft]").addEventListener("click", function () {
        saveBatchDraft();
      });
      batchDraftRows.addEventListener("input", function (event) {
        if (event.target.matches('[name="modalSellingPrice"]')) {
          batchDraftRows.querySelectorAll('[name="modalSellingPrice"]').forEach(function (input) {
            if (input !== event.target) input.value = event.target.value;
          });
        }
        if (event.target.matches('[name="batchUnitCost"]')) {
          event.target.dataset.userEdited = "true";
          syncBatchUnitCostDefaults(event.target);
        }
        updateBatchDraftTotal();
        updateBatchCostDifferences();
      });
      batchDraftRows.addEventListener("change", function (event) {
        const condition = event.target.closest('[name="batchStockCondition"]');
        if (!condition) return;
        const expiryInput = condition.closest("tr").querySelector('[name="batchExpirationDate"]');
        const isExpired = condition.value === "expired";
        expiryInput.required = isExpired;
        expiryInput.max = isExpired ? previousDateString() : "";
        if (!isExpired) expiryInput.setCustomValidity("");
      });
      batchDraftRows.addEventListener("click", function (event) {
        const removeButton = event.target.closest("[data-remove-batch-row]");
        if (!removeButton) return;
        removeButton.closest("tr").remove();
        if (!batchDraftRows.rows.length) addBatchDraftRow();
        updateBatchDraftTotal();
      });
      batchModal.addEventListener("click", function (event) {
        if (event.target === batchModal) closeBatchModal();
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !batchModal.hidden) closeBatchModal();
      });
    }
    itemBody.addEventListener("input", function (event) {
      const input = event.target;
      if (input.matches('[name="unitCost"], [name="sellingPrice"]')) input.dataset.userEdited = "true";
      updateTotals();
    });
    itemBody.addEventListener("change", updateTotals);
    itemBody.addEventListener("change", function (event) {
      const productSelect = event.target.closest(".manual-purchase-product");
      if (!productSelect) return;
      const product = products.find(function (entry) {
        return Number(entry.id || entry.productId || entry.product_id) === Number(productSelect.value);
      });
      const row = productSelect.closest("tr");
      const variantSelect = row.querySelector('[name="variantId"]');
      if (variantSelect) {
        variantSelect.innerHTML = variantOptions(product, "");
        variantSelect.hidden = !productVariants(product).length;
        variantSelect.required = Boolean(productVariants(product).length);
      }
      updateProductRowSuggestions(row, product, true);
    });
    itemBody.addEventListener("change", function (event) {
      const variantSelect = event.target.closest('[name="variantId"]');
      if (!variantSelect) return;
      const row = variantSelect.closest("tr");
      const product = selectedRowProduct(row);
      updateProductRowSuggestions(row, product, true);
    });

    function selectedRowProduct(row) {
      const productId = Number(row.querySelector('[name="productId"]').value);
      return products.find(function (entry) {
        return Number(entry.id || entry.productId || entry.product_id) === productId;
      }) || null;
    }

    function variantOptions(product, selectedVariantId) {
      const variants = productVariants(product);
      if (!variants.length) return '<option value="">Product only</option>';
      return '<option value="">Select variant</option>' + variants.map(function (variant) {
        const selected = Number(variant.id) === Number(selectedVariantId) ? " selected" : "";
        return '<option value="' + escapeHtml(variant.id) + '"' + selected + '>' +
          escapeHtml(variant.name || variant.variantName || "Variant") + '</option>';
      }).join("");
    }

    function updateProductRowSuggestions(row, product, resetValues) {
      const expiryInput = row.querySelector('[name="expirationDate"]');
      if (expiryInput) {
        expiryInput.required = Boolean(product && (product.expirationDate || product.expiration_date));
      }
      applyItemPriceSuggestions(row, product, resetValues);
      updateTotals();
    }
    itemBody.addEventListener("click", function (event) {
      const batchButton = event.target.closest("[data-edit-batches]");
      if (batchButton && isLinkedPurchaseRecord) {
        openBatchModal(batchButton.closest("tr"), batchButton);
        return;
      }
      const removeButton = event.target.closest("[data-remove-item]");
      if (!removeButton) return;
      if (isLinkedPurchaseRecord) return;
      removeButton.closest("tr").remove();
      if (!itemBody.children.length) addItemRow();
      updateTotals();
    });
    form.addEventListener("submit", savePurchase);

    function addItemRow(listItem) {
      Array.from(itemBody.rows).forEach(function (row) {
        if (!row.querySelector('[name="productId"]')) row.remove();
      });
      const product = listItem && products.find(function (entry) {
        return Number(entry.id || entry.productId || entry.product_id) === Number(listItem.productId);
      });
      const variant = listItem && variantForProduct(product, listItem.variantId);
      const productName = (product && (product.name || product.productName || product.itemName) || listItem && listItem.productName || "Unnamed product") +
        (listItem && listItem.variantName ? " · " + listItem.variantName : variant ? " · " + (variant.name || variant.variantName) : "");
      const productBarcode = variant && variant.barcode || product && (product.barcode || product.productCode || product.product_code) || "";
      const row = document.createElement("tr");
      row.innerHTML = [
        isLinkedPurchaseRecord
          ? '<td><div class="manual-purchase-item-name"><strong>' + escapeHtml(productName) + '</strong>' + (productBarcode ? '<span>' + escapeHtml(productBarcode) + '</span>' : '') + '</div><input name="productId" type="hidden" value="' + escapeHtml(listItem.productId) + '"><input name="variantId" type="hidden" value="' + escapeHtml(listItem.variantId || "") + '"></td><td class="manual-purchase-ordered-quantity">' + escapeHtml(listItem.remainingQuantity === undefined ? listItem.plannedQuantity : listItem.remainingQuantity) + '</td>'
          : '<td><select class="manual-purchase-product" name="productId" required>' + productOptions("") + '</select><select name="variantId" aria-label="Product variant" hidden>' + variantOptions(null, "") + '</select></td>',
        isLinkedPurchaseRecord
          ? '<td class="manual-purchase-purchased-quantity"><span data-purchased-quantity>—</span><input name="quantity" type="hidden" value=""></td>'
          : '<td><input name="quantity" type="number" min="0.001" step="any" required aria-label="Quantity"></td>',
        isLinkedPurchaseRecord
          ? '<td class="manual-purchase-default-selling-price">' + formatSuggestedSellingPrice(product, form.elements.storeId.value, variant) + '</td>'
          : '',
        isLinkedPurchaseRecord
          ? '<td class="manual-purchase-item-cost"><span data-unit-cost-display>—</span><input name="unitCost" type="hidden" value=""></td>'
          : '<td><div class="manual-purchase-cost-field"><input name="unitCost" type="number" min="0" step="0.01" required aria-label="Item cost (suggested from registration; editable)"><small data-cost-suggestion>Select an item for a cost suggestion.</small></div></td><td><div class="manual-purchase-cost-field"><input name="sellingPrice" type="number" min="0" step="0.01" required aria-label="Selling price for this branch in POS"><small data-selling-price-suggestion>Select an item for a price suggestion.</small></div></td><td><input name="expirationDate" type="date" aria-label="Batch expiry date"></td>',
        '<td data-line-total>₱0.00</td>',
        (isLinkedPurchaseRecord
          ? '<td class="manual-purchase-batch-cell"><button class="manual-purchase-batch-action" type="button" data-edit-batches' + (Number(listItem.remainingQuantity === undefined ? listItem.plannedQuantity : listItem.remainingQuantity) <= 0 ? ' disabled' : '') + '>' + (Number(listItem.remainingQuantity === undefined ? listItem.plannedQuantity : listItem.remainingQuantity) <= 0 ? 'Plan quantity met' : 'Receive') + '</button><small class="manual-purchase-batch-summary" data-batch-summary></small><input name="sellingPrice" type="hidden" value=""><input name="expirationDate" type="hidden" value=""><small data-cost-suggestion hidden></small><small data-selling-price-suggestion hidden></small></td>'
          : '<td><button class="secondary-button" type="button" data-remove-item aria-label="Remove item">Remove</button></td>')
      ].join("");
      itemBody.appendChild(row);
      if (isLinkedPurchaseRecord) {
        row.querySelector('[name="variantId"]').value = listItem.variantId || "";
        row.dataset.plannedUnitCost = String(Number(listItem && listItem.unitCost || 0));
        row.dataset.batchDraft = JSON.stringify({ batches: [], unitCost: "" });
        row.dataset.hasReceiptDetails = "false";
        updateBatchAction(row, []);
      }
    }

    function updateReceiptDetailsCount() {
      if (!isLinkedPurchaseRecord) return;
      const count = Array.from(itemBody.rows).filter(function (row) {
        return row.dataset.hasReceiptDetails === "true";
      }).length;
      const countLabel = page.querySelector("[data-receipt-item-count]");
      countLabel.textContent = count
        ? count + (count === 1 ? " item with receipt details" : " items with receipt details")
        : "";
    }

    function openBatchModal(row, trigger) {
      activeBatchItemRow = row;
      batchModalReturnFocus = trigger;
      const itemName = row.querySelector(".manual-purchase-item-name strong").textContent;
      batchModal.querySelector("[data-batch-item-name]").textContent = itemName;
      batchModal.querySelector("[data-batch-item-barcode]").textContent =
        row.querySelector(".manual-purchase-item-name span")?.textContent || "—";
      const plannedQuantity = Number(row.cells[1].textContent || 0);
      const plannedUnitCost = Number(row.dataset.plannedUnitCost || 0);
      batchModal.querySelector("[data-batch-planned-quantity]").textContent = formatQuantity(plannedQuantity);
      batchModal.querySelector("[data-batch-planned-cost]").textContent = formatPeso(plannedUnitCost);
      batchDraftRows.innerHTML = "";
      let batches = [];
      try {
        const draft = JSON.parse(row.dataset.batchDraft || "{}");
        batches = Array.isArray(draft) ? draft : draft.batches;
        if (draft && !Array.isArray(draft) && draft.unitCost !== "" && draft.unitCost !== undefined &&
          Array.isArray(batches) && batches.length && !batches.some(function (batch) { return batch.unitCost !== undefined; })) {
          batches = batches.map(function (batch) { return Object.assign({}, batch, { unitCost: draft.unitCost }); });
        }
      } catch (error) {
        console.error("[manual-purchase] Unable to read batch draft.", error);
        setFeedback("Unable to open the batch details for this item.", true);
        return;
      }
      if (!Array.isArray(batches) || !batches.length) batches = [{ quantity: "", expirationDate: "" }];
      batches.forEach(addBatchDraftRow);
      batchModal.querySelector("[data-batch-draft-message]").textContent = "";
      updateBatchCostDifferences();
      updateBatchDraftTotal();
      batchModal.hidden = false;
      batchModal.setAttribute("aria-hidden", "false");
      batchModal.classList.add("open");
      const firstInput = batchDraftRows.querySelector('[name="batchQuantity"]');
      if (firstInput) firstInput.focus();
    }

    function closeBatchModal() {
      if (!batchModal || batchModal.hidden) return;
      batchModal.hidden = true;
      batchModal.setAttribute("aria-hidden", "true");
      batchModal.classList.remove("open");
      activeBatchItemRow = null;
      if (batchModalReturnFocus) batchModalReturnFocus.focus();
      batchModalReturnFocus = null;
    }

    function addBatchDraftRow(batch) {
      const draft = batch || { quantity: "", expirationDate: "", unitCost: "", stockCondition: "sellable" };
      const firstUnitCostInput = batchDraftRows.querySelector('[name="batchUnitCost"]');
      const firstUnitCost = firstUnitCostInput ? firstUnitCostInput.value : "";
      const hasDraftUnitCost = draft.unitCost !== "" && draft.unitCost !== null && draft.unitCost !== undefined;
      const unitCost = hasDraftUnitCost ? draft.unitCost : firstUnitCost;
      const hasUnitCostOverride = Boolean(batch && firstUnitCostInput && hasDraftUnitCost &&
        (firstUnitCost === "" || Number(draft.unitCost) !== Number(firstUnitCost)));
      const row = document.createElement("tr");
      row.innerHTML = '<td><input name="batchQuantity" type="number" min="0.001" step="any" required aria-label="Qty purchased" value="' +
        escapeHtml(draft.quantity) + '"></td><td><select name="batchStockCondition" aria-label="Item condition"><option value="sellable"' +
        (draft.stockCondition === "sellable" || !draft.stockCondition ? " selected" : "") + '>Salable</option><option value="damaged"' +
        (draft.stockCondition === "damaged" ? " selected" : "") + '>Damaged</option><option value="expired"' +
        (draft.stockCondition === "expired" ? " selected" : "") + '>Expired</option></select></td><td><input name="batchExpirationDate" type="date" aria-label="Batch expiry date" value="' +
        escapeHtml(draft.expirationDate) + '"></td><td><input name="modalSellingPrice" type="number" min="0" max="99999999.99" step="0.01" required aria-label="POS selling price" value="' +
        escapeHtml(batchDraftRows.querySelector('[name="modalSellingPrice"]')?.value || activeBatchItemRow.querySelector('[name="sellingPrice"]').value) + '"></td><td><input name="batchUnitCost" type="number" min="0" step="0.01" required aria-label="Actual unit cost (PHP)" value="' +
        escapeHtml(unitCost) + '"></td><td data-batch-cost-difference>PHP 0.00</td><td><button class="manual-purchase-batch-remove" type="button" data-remove-batch-row aria-label="Remove batch">Remove</button></td>';
      batchDraftRows.appendChild(row);
      if (hasUnitCostOverride) row.querySelector('[name="batchUnitCost"]').dataset.userEdited = "true";
      if (draft.stockCondition === "expired") {
        const expiryInput = row.querySelector('[name="batchExpirationDate"]');
        expiryInput.required = true;
        expiryInput.max = previousDateString();
      }
    }

    function syncBatchUnitCostDefaults(sourceInput) {
      const firstRow = batchDraftRows.rows[0];
      if (!firstRow || sourceInput.closest("tr") !== firstRow) return;
      Array.from(batchDraftRows.rows).slice(1).forEach(function (row) {
        const input = row.querySelector('[name="batchUnitCost"]');
        if (input.dataset.userEdited !== "true") input.value = sourceInput.value;
      });
    }

    function updateBatchDraftTotal() {
      if (!batchDraftRows) return;
      const totals = Array.from(batchDraftRows.rows).reduce(function (result, row) {
        const quantity = Number(row.querySelector('[name="batchQuantity"]').value);
        if (Number.isFinite(quantity) && quantity > 0) {
          result.quantity += quantity;
        }
        return result;
      }, { quantity: 0 });
      batchModal.querySelector("[data-batch-draft-total]").textContent = formatQuantity(totals.quantity);
      const plannedQuantity = Number(batchModal.querySelector("[data-batch-planned-quantity]").textContent.replace(/,/g, "") || 0);
      batchModal.querySelector("[data-batch-purchased-quantity]").textContent = formatQuantity(totals.quantity);
      batchModal.querySelector("[data-batch-remaining-quantity]").textContent = formatQuantity(plannedQuantity - totals.quantity);
    }

    async function saveBatchDraft() {
      const batches = Array.from(batchDraftRows.rows).map(function (row) {
        return {
          quantity: Number(row.querySelector('[name="batchQuantity"]').value),
          expirationDate: row.querySelector('[name="batchExpirationDate"]').value,
          unitCost: row.querySelector('[name="batchUnitCost"]').value === "" ? NaN : Number(row.querySelector('[name="batchUnitCost"]').value),
          stockCondition: row.querySelector('[name="batchStockCondition"]').value
        };
      });
      if (!batches.length || batches.some(function (batch) {
        return !Number.isFinite(batch.quantity) || batch.quantity <= 0 ||
          !Number.isFinite(batch.unitCost) || batch.unitCost < 0 ||
          (batch.stockCondition === "expired" && (!batch.expirationDate || batch.expirationDate >= todayDateString()));
      })) {
        batchModal.querySelector("[data-batch-draft-message]").textContent = "Enter a valid quantity and actual unit cost for every batch. Expired items need an expiry date before today.";
        return;
      }
      const sellingPriceInput = batchDraftRows.querySelector('[name="modalSellingPrice"]');
      const sellingPrice = Number(sellingPriceInput.value);
      if (sellingPriceInput.value === "" || !Number.isFinite(sellingPrice) || sellingPrice < 0 || sellingPrice > 99999999.99) {
        batchModal.querySelector("[data-batch-draft-message]").textContent = "Enter a valid POS selling price for this item.";
        sellingPriceInput.focus();
        return;
      }
      const total = batches.reduce(function (sum, batch) { return sum + batch.quantity; }, 0);
      const totalAmount = batches.reduce(function (sum, batch) { return sum + batch.quantity * batch.unitCost; }, 0);
      const weightedUnitCost = totalAmount / total;
      const activeRow = activeBatchItemRow;
      const saveButton = batchModal.querySelector("[data-save-batch-draft]");
      saveButton.disabled = true;
      batchModal.querySelector("[data-batch-draft-message]").textContent = "Saving batches...";
      try {
        const savedDraft = await window.SakamotoApi.saveManualPurchaseReceiptDraft(
          purchaseListId,
          Number(activeRow.querySelector('[name="productId"]').value),
          Number(activeRow.querySelector('[name="variantId"]').value) || null,
          batches,
          sellingPrice
        );
        activeRow.dataset.batchDraft = JSON.stringify({
          batches: savedDraft.batches,
          unitCost: weightedUnitCost
        });
        activeRow.dataset.hasReceiptDetails = savedDraft.batches.length ? "true" : "false";
        updateReceiptDetailsCount();
        updateBatchAction(activeRow, savedDraft.batches);
        activeRow.querySelector('[name="quantity"]').value = String(total);
        activeRow.querySelector("[data-purchased-quantity]").textContent = formatQuantity(total);
        activeRow.querySelector('[name="unitCost"]').value = weightedUnitCost.toFixed(2);
        activeRow.querySelector("[data-unit-cost-display]").textContent = formatPeso(weightedUnitCost);
        activeRow.querySelector('[name="sellingPrice"]').value = sellingPrice.toFixed(2);
        activeRow.querySelector(".manual-purchase-default-selling-price").textContent = formatPeso(sellingPrice);
        updateTotals();
        closeBatchModal();
      } catch (error) {
        console.error("[manual-purchase] Unable to save receipt batch draft.", error);
        batchModal.querySelector("[data-batch-draft-message]").textContent =
          error && error.message || "Unable to save batch draft. Please try again.";
      } finally {
        saveButton.disabled = false;
      }
    }

    function updateBatchCostDifferences() {
      if (!batchDraftRows || !activeBatchItemRow) return;
      const plannedUnitCost = Number(activeBatchItemRow.dataset.plannedUnitCost || 0);
      Array.from(batchDraftRows.rows).forEach(function (row) {
        const input = row.querySelector('[name="batchUnitCost"]');
        const actualUnitCost = input.value === "" ? null : Number(input.value);
        row.querySelector("[data-batch-cost-difference]").textContent =
          actualUnitCost === null || !Number.isFinite(actualUnitCost)
            ? "—"
            : formatPeso(actualUnitCost - plannedUnitCost);
      });
    }

    function fillRemainingBatchQuantity() {
      const plannedQuantity = Number(batchModal.querySelector("[data-batch-planned-quantity]").textContent.replace(/,/g, "") || 0);
      const enteredQuantity = Array.from(batchDraftRows.querySelectorAll('[name="batchQuantity"]')).reduce(function (sum, input) {
        return sum + Math.max(0, Number(input.value || 0));
      }, 0);
      const remaining = plannedQuantity - enteredQuantity;
      if (remaining <= 0) {
        batchModal.querySelector("[data-batch-draft-message]").textContent = "There is no remaining planned quantity.";
        return;
      }
      const lastRow = batchDraftRows.lastElementChild;
      lastRow.querySelector('[name="batchQuantity"]').value = String(remaining);
      updateBatchDraftTotal();
    }

    function updateBatchAction(row, batches) {
      const action = row.querySelector("[data-edit-batches]");
      const summary = row.querySelector("[data-batch-summary]");
      const total = batches.reduce(function (sum, batch) { return sum + batch.quantity; }, 0);
      if (summary) summary.textContent = total > 0 ? formatQuantity(total) + " pcs in draft" : "";
      if (action && total > 0) action.textContent = "Edit receipt";
      else if (action && !action.disabled) action.textContent = "Receive";
    }

    function formatQuantity(value) {
      return Number(value || 0).toLocaleString("en-PH", { maximumFractionDigits: 3 });
    }

    function todayDateString() {
      const today = new Date();
      return [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
    }

    function previousDateString() {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      return [yesterday.getFullYear(), String(yesterday.getMonth() + 1).padStart(2, "0"), String(yesterday.getDate()).padStart(2, "0")].join("-");
    }

    function formatSuggestedSellingPrice(product, storeId, variant) {
      const price = itemSellingPriceSuggestion(product, storeId, variant);
      return price === null ? "—" : formatPeso(price);
    }

    function refreshItemPriceSuggestions() {
      purchaseItemRows().forEach(function (row) {
        const productSelect = row.querySelector(".manual-purchase-product");
        const product = products.find(function (entry) {
          return Number(entry.id || entry.productId || entry.product_id) === Number(productSelect.value);
        });
        applyItemPriceSuggestions(row, product, false);
      });
      updateTotals();
    }

    function purchaseItemRows() {
      return Array.from(itemBody.rows).filter(function (row) {
        return row.querySelector('[name="productId"]') && row.querySelector('[name="unitCost"]');
      });
    }

    function applyItemPriceSuggestions(row, product, resetValues) {
      const costInput = row.querySelector('[name="unitCost"]');
      const sellingPriceInput = row.querySelector('[name="sellingPrice"]');
      const costSuggestion = itemCostSuggestion(product, form.elements.storeId.value);
      const selectedVariant = variantForProduct(product, row.querySelector('[name="variantId"]')?.value);
      const sellingPriceSuggestion = itemSellingPriceSuggestion(product, form.elements.storeId.value, selectedVariant);

      if (purchaseListId && costInput.dataset.userEdited !== "true") {
        costInput.value = "";
      } else if (resetValues || costInput.dataset.userEdited !== "true") {
        costInput.value = costSuggestion === null ? "" : costSuggestion.toFixed(2);
        costInput.dataset.userEdited = "false";
      }
      if (resetValues || sellingPriceInput.dataset.userEdited !== "true") {
        sellingPriceInput.value = sellingPriceSuggestion === null ? "" : sellingPriceSuggestion.toFixed(2);
        sellingPriceInput.dataset.userEdited = "false";
      }

      row.querySelector("[data-cost-suggestion]").textContent = purchaseListId
        ? (costSuggestion === null
          ? (product ? "Enter the actual unit cost paid." : "Select an item and enter its actual unit cost.")
          : "Reference only: " + formatPeso(costSuggestion) + ". Enter the actual unit cost paid.")
        : costSuggestion === null
          ? (product ? "No registered cost; enter the actual item cost." : "Select an item for a cost suggestion.")
          : "Suggested: " + formatPeso(costSuggestion) + " (editable)";
      row.querySelector("[data-selling-price-suggestion]").textContent = sellingPriceSuggestion === null
        ? (product ? "No registered selling price; enter the POS price." : "Select an item for a price suggestion.")
        : "Current branch price: " + formatPeso(sellingPriceSuggestion) + " (editable)";
    }

    function updateTotals() {
      purchaseItemRows().forEach(function (row) {
        const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
        const unitCost = Number(row.querySelector('[name="unitCost"]').value || 0);
        const lineTotal = quantity > 0 && unitCost >= 0 ? quantity * unitCost : 0;
        row.querySelector("[data-line-total]").textContent = formatPeso(lineTotal);
      });
    }

    function setFeedback(message, isError) {
      feedback.textContent = message || "";
      feedback.classList.toggle("is-error", Boolean(isError));
    }

    function resetForm() {
      if (isLinkedPurchaseRecord) {
        const storeId = form.elements.storeId.value;
        form.reset();
        form.elements.storeId.value = storeId;
        form.elements.purchaseDate.value = new Date().toISOString().slice(0, 10);
        purchaseItemRows().forEach(function (row) {
          const batchDraft = [];
          row.dataset.batchDraft = JSON.stringify({ batches: batchDraft, unitCost: "" });
          row.querySelector('[name="quantity"]').value = "";
          row.querySelector("[data-purchased-quantity]").textContent = "—";
          row.querySelector('[name="expirationDate"]').value = "";
          row.querySelector('[name="unitCost"]').value = "";
          row.querySelector("[data-unit-cost-display]").textContent = "—";
          row.querySelector('[name="unitCost"]').dataset.userEdited = "false";
          row.querySelector('[name="sellingPrice"]').dataset.userEdited = "false";
          const productId = Number(row.querySelector('[name="productId"]').value);
          const product = products.find(function (entry) {
            return Number(entry.id || entry.productId || entry.product_id) === productId;
          });
          applyItemPriceSuggestions(row, product, true);
        });
        updateTotals();
        setFeedback("");
        return;
      }
      form.reset();
      form.elements.purchaseDate.value = new Date().toISOString().slice(0, 10);
      itemBody.innerHTML = "";
      addItemRow();
      updateTotals();
      setFeedback("");
    }

    async function savePurchase(event) {
      event.preventDefault();
      const items = purchaseItemRows().map(function (row) {
        const item = {
          productId: Number(row.querySelector('[name="productId"]').value),
          variantId: Number(row.querySelector('[name="variantId"]').value) || null,
          quantity: Number(row.querySelector('[name="quantity"]').value),
          unitCost: Number(row.querySelector('[name="unitCost"]').value),
          sellingPrice: Number(row.querySelector('[name="sellingPrice"]').value),
          expirationDate: row.querySelector('[name="expirationDate"]').value || null
        };
        if (isLinkedPurchaseRecord) {
          const draft = JSON.parse(row.dataset.batchDraft || "{}");
          item.batches = Array.isArray(draft.batches) ? draft.batches : [];
        }
        return item;
      }).filter(function (item) {
        return !isLinkedPurchaseRecord || item.quantity > 0;
      });
      if (!items.length || items.some(function (item) {
        return !Number.isInteger(item.productId) || item.productId <= 0 ||
          (item.variantId !== null && (!Number.isInteger(item.variantId) || item.variantId <= 0)) ||
          !Number.isFinite(item.quantity) || item.quantity <= 0 ||
          !Number.isFinite(item.unitCost) || item.unitCost < 0 ||
          !Number.isFinite(item.sellingPrice) || item.sellingPrice < 0;
      })) {
        setFeedback("Choose a valid item and enter a quantity, item cost, and selling price for each line.", true);
        return;
      }

      saveButton.disabled = true;
      setFeedback("Saving purchase and updating stock, batches, and POS prices...");
      try {
        const purchaseData = {
          storeId: Number(form.elements.storeId.value),
          purchaseDate: form.elements.purchaseDate.value,
          merchantName: form.elements.merchantName.value.trim(),
          receiptReference: form.elements.receiptReference.value.trim(),
          notes: form.elements.notes ? form.elements.notes.value.trim() : "",
          items
        };
        if (purchaseListId) purchaseData.purchaseListId = Number(purchaseListId);
        const result = await window.SakamotoApi.saveManualPurchase(purchaseData);
        if (purchaseListId) {
          window.location.href = "manual-purchase-list-details.html?id=" + encodeURIComponent(purchaseListId);
          return;
        }
        setFeedback((result.purchaseNumber || "Purchase") + " saved. Stock, expiry batches, and branch POS prices were updated.");
        if (!isAddPage) await loadPurchases();
        resetForm();
        form.hidden = !isAddPage;
        setFeedback((result.purchaseNumber || "Purchase") + " saved. Stock, expiry batches, and branch POS prices were updated.");
      } catch (error) {
        console.error("[manual-purchase] Unable to save purchase.", error);
        if (isLinkedPurchaseRecord && error && error.status === 409) {
          linkedPurchaseUnavailable = true;
          form.querySelectorAll("input, select, textarea, button").forEach(function (control) {
            control.disabled = true;
          });
          feedback.textContent = "This purchase list is already complete or unavailable. This save did not add stock or change the price. ";
          feedback.classList.add("is-error");
          const detailsLink = document.createElement("a");
          detailsLink.href = "manual-purchase-list-details.html?id=" + encodeURIComponent(purchaseListId);
          detailsLink.textContent = "View purchase list details";
          feedback.appendChild(detailsLink);
          return;
        }
        setFeedback(error && error.message || "Unable to save the purchase.", true);
      } finally {
        saveButton.disabled = linkedPurchaseUnavailable;
      }
    }

    async function loadPurchases() {
      const results = await Promise.all([
        window.SakamotoApi.getManualPurchases(),
        window.SakamotoApi.getManualPurchaseLists(),
        window.SakamotoApi.getSupplierReturnClaims()
      ]);
      purchases = applyCompletedReturns(
        combineHistoryEntries(results[0].manualPurchases, results[1].manualPurchaseLists),
        results[2].claims
      );
      renderHistory();
    }

    function applyCompletedReturns(history, claims) {
      const resolvedByPurchase = new Map();
      (Array.isArray(claims) ? claims : []).forEach(function (claim) {
        if (claim.sourceType !== "manual_purchase_batch" || !claim.responseCompletedAt) return;
        const quantity = Number(claim.quantity || 0);
        const resolved = claim.status === "refunded"
          ? Number(claim.refundAmount || 0) + 0.005 >= Math.round(quantity * Number(claim.unitCost || 0) * 100) / 100
          : claim.status === "replaced"
            ? Number(claim.replacementQuantity || 0) + 0.0001 >= quantity
            : false;
        if (!resolved || quantity <= 0 ||
            !["damaged", "expired"].includes(String(claim.issueType || "").toLowerCase())) return;
        const key = [
          Number(claim.storeId),
          String(claim.purchaseReference || "").trim().toLowerCase(),
          String(claim.issueType).toLowerCase()
        ].join(":");
        resolvedByPurchase.set(key, (resolvedByPurchase.get(key) || 0) + quantity);
      });

      return history.map(function (purchase) {
        if (purchase.status !== "completed") return purchase;
        const purchaseKey = String(purchase.purchaseNumber || "").trim().toLowerCase();
        const storeId = Number(purchase.storeId);
        const resolvedDamage = resolvedByPurchase.get([storeId, purchaseKey, "damaged"].join(":")) || 0;
        const resolvedExpiry = resolvedByPurchase.get([storeId, purchaseKey, "expired"].join(":")) || 0;
        return Object.assign({}, purchase, {
          damagedQuantity: Math.max(0, Number(purchase.damagedQuantity || 0) - resolvedDamage),
          expiredQuantity: Math.max(0, Number(purchase.expiredQuantity || 0) - resolvedExpiry)
        });
      });
    }

    function combineHistoryEntries(manualPurchases, purchaseLists) {
      const completedPurchases = Array.isArray(manualPurchases) ? manualPurchases : [];
      const lists = Array.isArray(purchaseLists) ? purchaseLists : [];
      const groupedLists = new Map();
      const standaloneLists = [];
      lists.forEach(function (list) {
        if (list.groupId) {
          if (!groupedLists.has(Number(list.groupId))) groupedLists.set(Number(list.groupId), []);
          groupedLists.get(Number(list.groupId)).push(list);
        } else {
          standaloneLists.push(list);
        }
      });
      const plannedLists = standaloneLists.map(function (list) {
        const items = (list.items || []).map(function (item) {
          return {
            productName: item.productName,
            variantName: item.variantName,
            quantity: item.plannedQuantity,
            unitCost: item.unitCost,
            sellingPrice: null,
            expirationDate: null
          };
        });
        return {
          id: list.id,
          listId: list.id,
          purchaseNumber: list.listNumber,
          purchaseDate: list.createdAt,
          createdAt: list.createdAt,
          storeId: list.storeId,
          storeName: list.storeName,
          merchantName: "Purchase List (" + String(list.status || "planned") + ")",
          status: list.status || "planned",
          receiptReference: null,
          subtotal: items.reduce(function (total, item) {
            return total + Number(item.quantity || 0) * Number(item.unitCost || 0);
          }, 0),
          createdBy: list.createdBy,
          items: items
        };
      });
      groupedLists.forEach(function (branchLists, groupId) {
        const firstList = branchLists[0];
        const items = branchLists.flatMap(function (list) {
          return (list.items || []).map(function (item) {
            return {
              productName: item.productName,
              variantName: item.variantName,
              quantity: item.plannedQuantity,
              unitCost: item.unitCost,
              branchName: list.storeName,
              sellingPrice: null,
              expirationDate: null
            };
          });
        });
        plannedLists.push({
          id: groupId,
          groupId: groupId,
          purchaseNumber: firstList.groupNumber,
          purchaseDate: firstList.createdAt,
          createdAt: firstList.createdAt,
          storeIds: branchLists.map(function (list) { return Number(list.storeId); }),
          storeName: branchLists.map(function (list) { return list.storeName; }).join(", "),
          merchantName: "Grouped Purchase Plan (" + branchLists.length + " branches)",
          status: groupedPlanStatus(branchLists),
          receiptReference: null,
          subtotal: items.reduce(function (total, item) {
            return total + Number(item.quantity || 0) * Number(item.unitCost || 0);
          }, 0),
          createdBy: firstList.createdBy,
          items: items
        });
      });
      return completedPurchases.concat(plannedLists).sort(function (left, right) {
        const leftDate = window.SakamotoReportDateRangePicker.toInputDate(left.purchaseDate || left.createdAt);
        const rightDate = window.SakamotoReportDateRangePicker.toInputDate(right.purchaseDate || right.createdAt);
        return rightDate.localeCompare(leftDate);
      });
    }

    function renderHistory() {
      const query = searchQuery.trim().toLowerCase();
      const filteredPurchases = purchases.filter(function (purchase) {
        const purchaseBranchId = Number(purchase.storeId || purchase.store_id || 0);
        const purchaseDate = window.SakamotoReportDateRangePicker.toInputDate(purchase.purchaseDate || purchase.purchase_date || purchase.createdAt);
        const searchable = [
          purchase.purchaseNumber,
          purchase.purchaseDate,
          formatDate(purchase.purchaseDate),
          purchase.storeName,
          purchase.merchantName,
          purchase.status,
          purchase.damagedQuantity,
          purchase.expiredQuantity,
          "return review",
          purchase.receiptReference,
          purchase.subtotal,
          purchase.createdBy,
          (purchase.items || []).map(function (item) {
            return [
              item.productName, item.variantName, item.quantity, item.unitCost, item.sellingPrice,
              item.expirationDate, formatDate(item.expirationDate)
            ].join(" ");
          }).join(" ")
        ].join(" ").toLowerCase();
        const matchesBranch = !selectedBranchId ||
          (Array.isArray(purchase.storeIds)
            ? purchase.storeIds.some(function (storeId) { return String(storeId) === selectedBranchId; })
            : String(purchaseBranchId) === selectedBranchId);
        const matchesStart = !startDate || (purchaseDate && purchaseDate >= startDate);
        const matchesEnd = !endDate || (purchaseDate && purchaseDate <= endDate);
        const matchesSearch = !query || searchable.includes(query);
        return matchesBranch && matchesStart && matchesEnd && matchesSearch;
      });
      page.querySelector("[data-purchase-count]").textContent =
        filteredPurchases.length + " entr" + (filteredPurchases.length === 1 ? "y" : "ies");
      const rowsPerPage = Number(page.querySelector(".rows-select").value || 10);
      const totalPages = Math.max(1, Math.ceil(filteredPurchases.length / rowsPerPage));
      currentPage = Math.min(Math.max(1, currentPage), totalPages);
      const visiblePurchases = filteredPurchases.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);
      page.querySelector(".previous-page").disabled = !filteredPurchases.length || currentPage <= 1;
      page.querySelector(".next-page").disabled = !filteredPurchases.length || currentPage >= totalPages;
      page.querySelector(".page-input").value = String(currentPage);
      page.querySelector("[data-total-pages]").textContent = "of " + totalPages;
      if (!filteredPurchases.length) {
        historyBody.innerHTML = purchases.length
        ? '<tr><td colspan="8">No matching manual purchases.</td></tr>'
        : '<tr><td colspan="8">No manual purchases recorded yet.</td></tr>';
        return;
      }
      historyBody.innerHTML = visiblePurchases.map(function (purchase) {
        const listDetailsHref = purchase.groupId
          ? "manual-purchase-list-details.html?groupId=" + encodeURIComponent(purchase.groupId)
          : purchase.listId
            ? "manual-purchase-list-details.html?id=" + encodeURIComponent(purchase.listId)
            : "";
        const rowLink = listDetailsHref
          ? ' data-list-href="' + listDetailsHref + '" tabindex="0" role="link" aria-label="Open purchase list ' + escapeHtml(purchase.purchaseNumber) + '"'
          : "";
        return "<tr" + rowLink + ">" +
        "<td>" + (listDetailsHref
          ? '<a href="' + listDetailsHref + '">' + escapeHtml(purchase.purchaseNumber) + "</a>"
            : escapeHtml(purchase.purchaseNumber)) + "</td>" +
          "<td>" + escapeHtml(formatDate(purchase.purchaseDate)) + "</td>" +
          "<td>" + escapeHtml(purchase.storeName) + "</td>" +
          "<td>" + escapeHtml(purchase.merchantName) + "</td>" +
          "<td>" + escapeHtml(purchase.receiptReference || "—") + "</td>" +
          "<td>" + formatPeso(purchase.subtotal) + "</td>" +
          "<td>" + escapeHtml(purchase.createdBy || "—") + "</td>" +
          '<td>' + renderPurchaseStatus(purchase) + "</td>" +
          "</tr>";
      }).join("");
      historyBody.querySelectorAll("tr[data-list-href]").forEach(function (row) {
        row.addEventListener("click", function (event) {
          if (event.target.closest("a, button, input, select, textarea")) return;
          window.location.href = row.dataset.listHref;
        });
        row.addEventListener("keydown", function (event) {
          if (event.key !== "Enter" && event.key !== " ") return;
          if (event.target !== row) return;
          event.preventDefault();
          window.location.href = row.dataset.listHref;
        });
      });
    }

    function groupedPlanStatus(branchLists) {
      const statuses = Array.from(new Set(branchLists.map(function (list) {
        return String(list.status || "planned");
      })));
      return statuses.length === 1 ? statuses[0] : "mixed";
    }

    function formatPurchaseStatus(status) {
      const labels = {
        completed: "Complete",
        planned: "Planned",
        partially_purchased: "Partially Purchased",
        purchased: "Complete",
        mixed: "Mixed"
      };
      return labels[String(status || "completed")] || "Complete";
    }

    function renderPurchaseStatus(purchase) {
      const damagedQuantity = Number(purchase.damagedQuantity || 0);
      const expiredQuantity = Number(purchase.expiredQuantity || 0);
      const returnReasons = [];
      if (damagedQuantity > 0) returnReasons.push("Damage: " + formatQuantity(damagedQuantity));
      if (expiredQuantity > 0) returnReasons.push("Expired: " + formatQuantity(expiredQuantity));
      if (!returnReasons.length) {
        return '<span class="manual-purchase-status manual-purchase-status-' +
          escapeHtml(statusClass(purchase.status)) + '">' +
          escapeHtml(formatPurchaseStatus(purchase.status)) + "</span>";
      }
      return '<span class="manual-purchase-status manual-purchase-status-return-review" title="Check whether these items need to be returned to the grocery">Return Review</span>' +
        '<small class="manual-purchase-return-reasons">' + escapeHtml(returnReasons.join(" · ")) + "</small>";
    }

    function statusClass(status) {
      return String(status || "completed").replace(/[^a-z0-9_-]/gi, "-");
    }

    async function loadInitialData() {
      try {
        const results = await Promise.all([
          window.SakamotoApi.getProducts(),
          window.SakamotoApi.getStores(),
          isAddPage ? Promise.resolve({ manualPurchases: [] }) : window.SakamotoApi.getManualPurchases(),
          isAddPage ? Promise.resolve({ manualPurchaseLists: [] }) : window.SakamotoApi.getManualPurchaseLists(),
          purchaseListId ? window.SakamotoApi.getManualPurchaseList(purchaseListId) : Promise.resolve(null),
          isAddPage ? Promise.resolve({ claims: [] }) : window.SakamotoApi.getSupplierReturnClaims(),
          purchaseListId ? window.SakamotoApi.getManualPurchaseReceiptDraft(purchaseListId) : Promise.resolve({ items: [] })
        ]);
        products = Array.isArray(results[0].products) ? results[0].products : [];
        stores = Array.isArray(results[1].stores) ? results[1].stores : [];
        purchases = applyCompletedReturns(
          combineHistoryEntries(results[2].manualPurchases, results[3].manualPurchaseLists),
          results[5].claims
        );
        const storeSelect = form.elements.storeId;
        if (!purchaseListId) {
          storeSelect.innerHTML = '<option value="">Select a branch</option>' + stores.map(function (store) {
            const id = Number(store.id || store.storeId || store.store_id);
            const name = store.name || store.storeName || store.store_name || "Branch";
            return '<option value="' + id + '">' + escapeHtml(name) + '</option>';
          }).join("");
        }
        if (storeFilter) {
          storeFilter.innerHTML = '<option value="">All Branches</option>' + stores.map(function (store) {
            const id = Number(store.id || store.storeId || store.store_id);
            const name = store.name || store.storeName || store.store_name || "Branch";
            return '<option value="' + id + '">' + escapeHtml(name) + '</option>';
          }).join("");
        }
        if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
        if (purchaseListId) {
          const list = results[4] && results[4].manualPurchaseList;
          const hasRemainingQuantity = list && Array.isArray(list.items) &&
            list.items.some(function (item) { return Number(item.remainingQuantity || 0) > 0; });
          const canRecordPurchase = list &&
            ["planned", "partially_purchased", "purchased"].includes(list.status) &&
            (list.status !== "purchased" || hasRemainingQuantity);
          if (!canRecordPurchase) {
            throw new Error("This purchase list is not available for recording.");
          }
          form.elements.storeId.value = String(list.storeId);
          const linkedBranch = stores.find(function (store) {
            return Number(store.id || store.storeId || store.store_id) === Number(list.storeId);
          });
          form.querySelector("[data-linked-store-name]").textContent =
            list.storeName || linkedBranch && (linkedBranch.name || linkedBranch.storeName || linkedBranch.store_name) || "Selected branch";
          form.querySelector("[data-linked-list-note]").textContent =
            "Recording " + list.listNumber + ". Batch details are saved as drafts; stock and POS prices update only after you save the purchase.";
          const draftsByItem = new Map((results[6].items || []).map(function (draft) {
            return [itemIdentityKey(draft.productId, draft.variantId), draft];
          }));
          list.items.forEach(function (item) {
            if (Number(item.remainingQuantity || 0) <= 0) return;
            addItemRow(item);
            const row = itemBody.lastElementChild;
            const product = products.find(function (entry) {
              return Number(entry.id || entry.productId || entry.product_id) === Number(item.productId);
            });
            applyItemPriceSuggestions(row, product, true);
            row.querySelector('[name="unitCost"]').value = "";
            row.querySelector('[name="unitCost"]').dataset.userEdited = "false";
            const draft = draftsByItem.get(itemIdentityKey(item.productId, item.variantId));
            if (draft && Array.isArray(draft.batches) && draft.batches.length) {
              const quantity = draft.batches.reduce(function (sum, batch) {
                return sum + Number(batch.quantity || 0);
              }, 0);
              const amount = draft.batches.reduce(function (sum, batch) {
                return sum + Number(batch.quantity || 0) * Number(batch.unitCost || 0);
              }, 0);
              const weightedUnitCost = quantity > 0 ? amount / quantity : 0;
              row.dataset.batchDraft = JSON.stringify({ batches: draft.batches, unitCost: weightedUnitCost });
              row.dataset.hasReceiptDetails = "true";
              row.querySelector('[name="quantity"]').value = String(quantity);
              row.querySelector("[data-purchased-quantity]").textContent = formatQuantity(quantity);
              row.querySelector('[name="unitCost"]').value = weightedUnitCost.toFixed(2);
              row.querySelector("[data-unit-cost-display]").textContent = formatPeso(weightedUnitCost);
              row.querySelector('[name="sellingPrice"]').value = Number(draft.sellingPrice).toFixed(2);
              row.querySelector(".manual-purchase-default-selling-price").textContent = formatPeso(draft.sellingPrice);
              updateBatchAction(row, draft.batches);
            }
          });
          updateReceiptDetailsCount();
        } else {
          addItemRow();
        }
        updateTotals();
        renderHistory();
      } catch (error) {
        const errorMessage = error && error.message || "Unable to load manual purchase data.";
        if (isLinkedPurchaseRecord) {
          itemBody.innerHTML = '<tr><td colspan="7">' + escapeHtml(errorMessage) + '</td></tr>';
          saveButton.disabled = true;
        } else {
          historyBody.innerHTML = '<tr><td colspan="8">' + escapeHtml(errorMessage) + '</td></tr>';
        }
        setFeedback(errorMessage, true);
      }
    }

    function escapeHtml(value) {
      return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }

    function formatPeso(value) {
      return "₱" + Number(value || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function itemCostSuggestion(product, storeId) {
      if (!product) return null;
      const branchStock = productBranchStock(product, storeId);
      const registeredCost = (branchStock && (branchStock.defaultPurchaseCost ?? branchStock.default_purchase_cost)) ??
        product.defaultPurchaseCost ?? product.default_purchase_cost ??
        product.cost ?? product.supplierCost ?? product.supplier_cost;
      if (registeredCost === null || registeredCost === undefined || registeredCost === "") return null;
      const cost = Number(registeredCost);
      return Number.isFinite(cost) && cost >= 0 ? cost : null;
    }

    function itemSellingPriceSuggestion(product, storeId, variant) {
      if (!product) return null;
      if (variant && variant.price !== null && variant.price !== undefined && variant.price !== "") {
        const variantPrice = Number(variant.price);
        if (Number.isFinite(variantPrice) && variantPrice >= 0) return variantPrice;
      }
      const branchStock = productBranchStock(product, storeId);
      const registeredPrice = (branchStock && (branchStock.price ?? branchStock.sellingPrice ?? branchStock.selling_price)) ??
        product.sellingPrice ?? product.selling_price ?? product.price ?? product.productPrice ?? product.product_price;
      if (registeredPrice === null || registeredPrice === undefined || registeredPrice === "") return null;
      const price = Number(registeredPrice);
      return Number.isFinite(price) && price >= 0 ? price : null;
    }

    function productBranchStock(product, storeId) {
      if (!product || !storeId) return null;
      return (product.storeStocks || product.store_stocks || []).find(function (stock) {
        return String(stock.storeId || stock.store_id) === String(storeId);
      }) || null;
    }

    function formatDate(value) {
      if (!value) return "—";
      const date = new Date(String(value).slice(0, 10) + "T00:00:00");
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("en-PH");
    }

    function addStyles() {
      if (document.getElementById("manual-purchases-page-styles")) return;
      const style = document.createElement("style");
      style.id = "manual-purchases-page-styles";
      style.textContent = [
        ".manual-purchases-page{display:grid;gap:16px;min-width:0}",
        ".owner-page .manual-purchases-page>.manual-purchase-filters-bar.owner-profile-toolbar-host,.manager-page .manual-purchases-page>.manual-purchase-filters-bar.manager-profile-toolbar-host{padding-top:8px!important}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-filters{display:none!important}",
        ".manual-purchases-page.manual-purchase-record-mode>.manual-purchase-filters-bar{display:none!important}",
        "html.manual-purchase-record-mode :is(.owner-notification-shell,.owner-user-card,.manager-notification-shell,.manager-user-card){display:none!important}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-history-panel{display:none!important}",
        ".manual-purchases-page.manual-purchase-add-mode{max-width:1040px;margin-top:24px}",
        ".owner-page .manual-purchases-page.manual-purchase-record-mode,.manager-page .manual-purchases-page.manual-purchase-record-mode{margin-top:24px!important}",
        ".manual-purchases-page.manual-purchase-add-mode .page-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}",
        ".manual-purchases-page.manual-purchase-add-mode .page-title h1{margin:0;color:#222;font-size:1.15rem;font-weight:700}",
        ".manual-purchases-page .manual-purchase-back{margin-left:auto;text-decoration:none}",
        ".manual-purchases-page .add-stock-button{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-form{display:grid;gap:16px;min-width:0}",
        ".manual-purchases-page.manual-purchase-add-mode .form-card{display:grid;gap:18px;min-width:0;padding:16px;background:#fff;border:1px solid #d8dde3;border-radius:4px;box-shadow:none}",
        ".manual-purchases-page.manual-purchase-add-mode .section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}",
        ".manual-purchases-page.manual-purchase-add-mode .section-heading h2{margin:0;color:#222;font-size:1.15rem;font-weight:700}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-fields label,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-notes{display:grid;gap:7px;color:#444;font-size:.82rem;font-weight:600}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-store-display{display:grid;gap:7px;color:#444;font-size:.82rem;font-weight:600}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-store-display [data-linked-store-name]{min-height:38px;display:flex;align-items:center;padding:0 11px;border:1px solid #d8dde3;border-radius:6px;background:#f8fafc;color:#20242a;font-size:.9rem;font-weight:600}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-fields input,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-fields select,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-notes textarea,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-items input,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-items select{width:100%;min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#222;font:inherit;font-size:.9rem;font-weight:600;outline:0;padding:0 11px}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-notes{margin:0}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-notes textarea{min-height:90px;padding:10px 11px;resize:vertical;font-weight:500}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-fields input:focus,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-fields select:focus,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-notes textarea:focus,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-items input:focus,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-items select:focus{border-color:#20242a;box-shadow:0 0 0 3px rgba(32,36,42,.08)}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-items{width:100%;min-width:780px;border-collapse:collapse}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-items{min-width:980px}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-items th,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-items td{border-bottom:1px solid #edf0f3;padding:13px 14px;text-align:left;vertical-align:middle;white-space:nowrap}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-items th{background:#fff1f2;color:#be123c;font-size:.86rem;font-weight:700}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-items td{color:#222;font-size:.86rem;font-weight:400}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-items{min-width:820px}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-items th:nth-child(n+2),.manual-purchases-page.manual-purchase-record-mode .manual-purchase-items td:nth-child(n+2){text-align:center}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-item-name{display:grid;gap:4px;min-width:190px;white-space:normal}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-item-name strong{color:#111827;font-weight:500}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-item-name span{color:#687280;font-size:.82rem;font-weight:500}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-ordered-quantity{font-weight:600!important}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-purchased-quantity{text-align:center!important}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-default-selling-price{font-variant-numeric:tabular-nums;font-weight:600!important}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-batch-cell{display:grid;gap:4px;justify-items:start;white-space:normal}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-batch-summary{color:#687280;font-size:.72rem}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-batch-cell small{color:#687280;font-size:.72rem}",
        ".manual-purchase-batch-action,.manual-purchase-batch-remove,.manual-purchase-batch-close{min-height:34px;padding:0 10px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;cursor:pointer;font:inherit;font-size:.8rem;font-weight:700;white-space:nowrap}",
        ".manual-purchase-batch-modal[hidden]{display:none!important}",
        ".manual-purchase-batch-modal{position:fixed;inset:0;z-index:70040;display:flex;align-items:center;justify-content:center;overflow:auto;padding:16px;background:rgba(15,23,42,.46);backdrop-filter:blur(3px)}",
        ".manual-purchase-batch-dialog{display:flex;flex-direction:column;width:min(820px,calc(100vw - 32px));max-width:100%;max-height:calc(100dvh - 32px);overflow:hidden;border:1px solid #dde1e6;border-radius:4px;background:#fff;box-shadow:0 12px 36px rgba(17,24,39,.2)}",
        ".manual-purchase-batch-header,.manual-purchase-batch-footer{display:flex;align-items:center;gap:12px;padding:14px 18px}",
        ".manual-purchase-batch-header{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px 16px;border-bottom:1px solid #e5e7eb}",
        ".manual-purchase-batch-header h2{margin:0;color:#111827;font-size:1rem;font-weight:800}",
        ".manual-purchase-batch-header p{margin:5px 0 0;color:#687280;font-size:.84rem;font-weight:600}",
        ".manual-purchase-batch-close{width:36px;padding:0;font-size:1.2rem}",
        ".manual-purchase-batch-stats{grid-column:1/-1;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding-top:10px;border-top:1px solid #e5e7eb}",
        ".manual-purchase-batch-stats>div{display:grid;gap:5px;padding:0 10px;border-left:1px solid #e5e7eb;text-align:center;color:#4b5563;font-size:.82rem}",
        ".manual-purchase-batch-stats>div:first-child{border-left:0}",
        ".manual-purchase-batch-stats strong{color:#111827;font-size:.9rem;font-weight:800;overflow-wrap:anywhere}",
        ".manual-purchase-batch-body{display:grid;gap:8px;min-width:0;min-height:0;overflow:auto;padding:12px 18px}",
        ".manual-purchase-batch-table-wrap{width:100%;min-width:0;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}",
        ".manual-purchase-batch-table{width:100%;min-width:980px;border-collapse:collapse}",
        ".manual-purchase-batch-table th,.manual-purchase-batch-table td{padding:10px 12px;border-bottom:1px solid #edf0f3;text-align:left;vertical-align:middle}",
        ".manual-purchase-batch-table th{background:#fff1f3;color:#be123c;font-size:.82rem;font-weight:800;white-space:nowrap}",
        ".manual-purchase-batch-table td{color:#111827;font-size:.86rem}",
        ".manual-purchase-batch-table input,.manual-purchase-batch-table select{width:100%;min-width:120px;min-height:38px;padding:0 10px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#111827;font:inherit;font-weight:600}",
        ".manual-purchase-modal-selling-price{display:grid;gap:6px;max-width:320px;color:#374151;font-size:.84rem;font-weight:800}",
        ".manual-purchase-modal-selling-price input{width:100%;min-height:40px;padding:0 10px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#111827;font:inherit;font-weight:600}",
        ".manual-purchase-modal-selling-price small{color:#687280;font-size:.76rem;font-weight:500;line-height:1.4}",
        ".manual-purchase-batch-footer-summary{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 18px;padding:8px 4px;color:#4b5563;font-size:.82rem}",
        ".manual-purchase-batch-footer-summary strong{color:#111827;font-weight:800}",
        ".manual-purchase-batch-link{border:0;background:transparent;color:#9f1239;cursor:pointer;font:inherit;font-weight:800}",
        ".manual-purchase-batch-note{margin:0;color:#687280;font-size:.8rem;line-height:1.45}",
        ".manual-purchase-batch-message{min-height:18px;color:#b42318;font-size:.82rem;font-weight:700}",
        ".manual-purchase-batch-footer{justify-content:flex-end;flex-wrap:wrap;border-top:1px solid #e5e7eb;background:#fafafa}",
        ".manual-purchase-batch-footer button{min-height:40px;padding:0 14px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;cursor:pointer;font:inherit;font-size:.84rem;font-weight:800}",
        ".manual-purchase-batch-footer [data-add-batch-row]{margin-right:auto;background:#20242a;border-color:#20242a;color:#fff}",
        ".manual-purchase-batch-footer [data-save-batch-draft]{background:#20242a;border-color:#20242a;color:#fff}",
        "@media(max-width:640px){.manual-purchase-batch-modal{align-items:center;padding:12px}.manual-purchase-batch-dialog{width:100%;max-height:calc(100dvh - 24px)}.manual-purchase-batch-header,.manual-purchase-batch-body{padding:12px}.manual-purchase-batch-stats{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:10px}.manual-purchase-batch-stats>div:nth-child(3){border-left:0}.manual-purchase-batch-footer{padding:12px}.manual-purchase-batch-footer button{min-height:38px;padding:0 10px}.manual-purchase-batch-footer-summary{align-items:flex-start;flex-direction:column}}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-cost-field{display:grid;gap:4px;min-width:120px}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-cost-field small{color:#6b7280;font-size:.68rem;line-height:1.3;white-space:normal}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-price-note{margin:0;color:#6b7280;font-size:.78rem;line-height:1.45}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-record-save-row{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:16px;margin-top:12px}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-receipt-details-count{grid-column:2;color:#4b5563;font-size:.84rem;font-weight:700;text-align:center}",
        ".manual-purchases-page.manual-purchase-record-mode .manual-purchase-record-save-row [data-save-purchase]{grid-column:3;justify-self:end;min-height:38px;padding:0 13px;border:1px solid #20242a;border-radius:6px;background:#20242a;color:#fff;cursor:pointer;font:inherit;font-size:.88rem;font-weight:800;white-space:nowrap}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-items td[data-line-total]{font-variant-numeric:tabular-nums}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-feedback{color:#267348;font-size:.84rem;font-weight:700}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-feedback.is-error{color:#b42318}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-actions button,.manual-purchases-page.manual-purchase-add-mode .section-heading .secondary-button,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-back{min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:inline-flex;align-items:center;justify-content:center;gap:8px;font:inherit;font-size:.88rem;font-weight:800;padding:0 13px}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-actions [data-save-purchase]{background:#20242a;border-color:#20242a;color:#fff}",
        ".manual-purchases-page.manual-purchase-add-mode .manual-purchase-back{text-decoration:none}",
        "@media(max-width:760px){.manual-purchases-page.manual-purchase-add-mode{margin-top:14px}.owner-page .manual-purchases-page.manual-purchase-record-mode,.manager-page .manual-purchases-page.manual-purchase-record-mode{margin-top:16px!important}.manual-purchases-page.manual-purchase-add-mode .page-toolbar,.manual-purchases-page.manual-purchase-add-mode .section-heading,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-actions{align-items:stretch;flex-direction:column}.manual-purchases-page.manual-purchase-record-mode .manual-purchase-record-save-row{grid-template-columns:1fr;gap:10px}.manual-purchases-page.manual-purchase-record-mode .manual-purchase-receipt-details-count,.manual-purchases-page.manual-purchase-record-mode .manual-purchase-record-save-row [data-save-purchase]{grid-column:1;justify-self:stretch}.manual-purchases-page.manual-purchase-record-mode .manual-purchase-record-save-row [data-save-purchase]{width:100%}.manual-purchases-page.manual-purchase-add-mode .manual-purchase-fields{grid-template-columns:1fr}.manual-purchases-page.manual-purchase-add-mode .manual-purchase-actions button,.manual-purchases-page.manual-purchase-add-mode .manual-purchase-back,.manual-purchases-page.manual-purchase-add-mode .section-heading .secondary-button{width:100%}}",
        ".manual-purchase-intro{margin:0;color:#606b78}",
        ".manual-purchases-page .manual-purchase-filters-bar{display:flex;align-items:center;justify-content:flex-start;min-width:0;position:relative;z-index:20}",
        ".manual-purchases-page .manual-purchase-filters-bar:has(.report-date-range-picker.open){z-index:7001!important}",
        ".manual-purchases-page .manual-purchase-filters{display:flex;align-items:center;justify-content:flex-start;gap:10px;flex-wrap:wrap;min-width:0}",
        ".manual-purchases-page .manual-purchase-filters .date-range{position:relative}",
        ".manual-purchases-page .manual-purchase-filters .date-control{min-width:240px;min-height:38px;justify-content:flex-start}",
        ".manual-purchases-page .manual-purchase-filters .filter-control{min-width:150px;min-height:38px;display:inline-flex;align-items:center;gap:9px;padding:0 12px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font-size:.88rem;font-weight:700}",
        ".manual-purchases-page .manual-purchase-filters .filter-control svg{width:16px;height:16px;flex:0 0 16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}",
        ".manual-purchases-page .manual-purchase-filters .filter-control select{min-width:0;max-width:240px;border:0;outline:0;background:transparent;color:inherit;font:inherit;cursor:pointer}",
        ".manual-purchases-page .manual-purchase-history-panel{background:#fff;border:1px solid #ccc;border-radius:6px;box-shadow:0 1px 3px rgba(17,24,39,.08);min-width:0;overflow:hidden}",
        ".manual-purchases-page .manual-purchase-history-panel .panel-header{display:flex;min-height:58px!important;align-items:center!important;justify-content:space-between;gap:12px!important;flex-wrap:wrap;padding:10px 12px!important;border-bottom:1px solid #dde1e6;background:#fff!important}",
        ".manual-purchases-page .manual-purchase-title-group{display:block;flex:0 0 auto;min-width:max-content}",
        ".manual-purchases-page .manual-purchase-title-group h2{margin:0!important;color:#111827;font-size:.95rem!important;font-weight:700!important;letter-spacing:0;line-height:1.2!important;white-space:nowrap}",
        ".manual-purchases-page .manual-purchase-title-group .table-count{display:block;margin-top:2px;font-size:.75rem;line-height:1.2}",
        ".manual-purchases-page .table-header-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px!important;flex-wrap:wrap;flex:1 1 460px;margin-left:auto;min-width:0}",
        ".manual-purchases-page .add-stock-button{width:auto!important;min-width:0!important;max-width:none!important;min-height:38px!important;height:38px!important;padding:0 12px!important;border-radius:6px!important;white-space:nowrap}",
        "#manual-purchase-search-field{width:320px!important;min-width:220px!important;max-width:320px!important;min-height:38px!important;height:38px!important;max-height:38px!important;flex:0 1 320px!important;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:flex-start;gap:9px;padding:0 12px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a}",
        ".manual-purchases-page .search-field svg{width:16px;height:16px;flex:0 0 16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
        ".manual-purchases-page .search-field input{width:220px;min-width:0;border:0;outline:0;background:transparent;color:#20242a;font:inherit;font-size:.88rem;font-weight:600}",
        ".manual-purchase-form[hidden]{display:none!important}",
        ".manual-purchase-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}",
        ".manual-purchase-fields label,.manual-purchase-notes{display:grid;gap:6px;font-weight:600}",
        ".manual-purchase-fields input,.manual-purchase-fields select,.manual-purchase-notes textarea,.manual-purchase-items input,.manual-purchase-items select{width:100%;min-height:40px;padding:8px 10px;border:1px solid #ccd3dc;border-radius:6px;font:inherit}",
        ".manual-purchase-notes{margin-top:14px}",
        ".manual-purchase-items{min-width:760px}",
        ".manual-purchase-items th,.manual-purchase-items td{padding:9px;text-align:left;vertical-align:middle}",
        ".manual-purchase-feedback{min-height:22px;color:#245a31}",
        ".manual-purchase-feedback.is-error{color:#a32222}",
        ".manual-purchase-actions{display:flex;justify-content:flex-end;gap:10px}",
        ".manual-purchases-page .manual-purchase-history{width:100%;min-width:980px;border-collapse:collapse}",
        ".manual-purchases-page .manual-purchase-history th,.manual-purchases-page .manual-purchase-history td{padding:10px 12px;text-align:left;white-space:nowrap}",
        ".manual-purchases-page .manual-purchase-history th{color:#4b5563;background:#fff1f2;font-size:.82rem;font-weight:900}",
        ".manual-purchases-page .manual-purchase-history td{color:#111827;font-size:.9rem;font-weight:700;vertical-align:top}",
        ".manual-purchases-page .manual-purchase-status{display:inline-flex;align-items:center;min-height:22px;box-sizing:border-box;border:1px solid transparent;border-radius:2px;padding:0 7px;background:#eef2f6;color:#475467;font-family:Arial,Helvetica,sans-serif;font-size:.76rem;font-weight:600}",
        ".owner-page.owner-page.owner-page .manual-purchases-page .manual-purchase-status,.manager-page.manager-page.manager-page .manual-purchases-page .manual-purchase-status{min-height:22px!important;box-sizing:border-box!important;border:1px solid transparent!important;border-radius:2px!important;padding:0 7px!important;font-family:Arial,Helvetica,sans-serif!important;font-size:.76rem!important;font-weight:600!important}",
        ".manual-purchases-page .manual-purchase-status-completed,.manual-purchases-page .manual-purchase-status-purchased{background:#e8f5ed;color:#267348}",
        ".manual-purchases-page .manual-purchase-status-partially_purchased{background:#fff2cc;color:#8a4b08}",
        ".manual-purchases-page .manual-purchase-status-return-review{background:#fff0e6;color:#b54708}",
        ".manual-purchases-page .manual-purchase-return-reasons{display:block;margin-top:4px;color:#7a2e0e;font-size:.72rem;font-weight:700;white-space:normal}",
        ".manual-purchases-page .manual-purchase-status-planned{background:#eaf2ff;color:#175cd3}",
        ".manual-purchases-page .manual-purchase-history th:nth-child(n+2),.manual-purchases-page .manual-purchase-history td:nth-child(n+2){text-align:center}",
        ".manual-purchases-page .manual-purchase-history tr[data-list-href]{cursor:pointer}",
        ".manual-purchases-page .manual-purchase-history tr[data-list-href]:focus{outline:2px solid #20242a;outline-offset:-2px}",
        ".manual-purchases-page .manual-purchase-history-panel .table-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 18px;border-top:1px solid #dde1e6}",
        ".manual-purchases-page .manual-purchase-history-panel .pager,.manual-purchases-page .manual-purchase-history-panel .rows-control{display:flex;align-items:center;gap:10px;flex-wrap:wrap}",
        ".manual-purchases-page .manual-purchase-history-panel .pager button,.manual-purchases-page .manual-purchase-history-panel .small-input,.manual-purchases-page .manual-purchase-history-panel .rows-select{height:38px;min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font:inherit;padding:0 12px}",
        ".manual-purchases-page .manual-purchase-history-panel .pager button{cursor:pointer}",
        ".manual-purchases-page .manual-purchase-history-panel .pager button:disabled{color:#aab1bb;cursor:not-allowed}",
        ".manual-purchases-page .manual-purchase-history-panel .small-input{width:58px;text-align:center}",
        ".manual-purchases-page .manual-purchase-history-panel .rows-select{min-width:90px}",
        "@media(max-width:960px){.manual-purchases-page .manual-purchase-filters-bar{align-items:flex-start;flex-direction:column;width:100%}.manual-purchases-page .manual-purchase-filters{width:100%;align-items:center;gap:12px}.manual-purchases-page .manual-purchase-filters .filter-control{max-width:100%}}",
        "@media(max-width:900px){.manual-purchases-page .manual-purchase-history-panel .panel-header{align-items:flex-start!important;gap:12px!important;padding-bottom:12px!important;text-align:left}.manual-purchases-page .manual-purchase-title-group{width:100%;text-align:left}.manual-purchases-page .table-header-actions{flex:0 0 auto;flex-basis:auto;min-height:0}}",
        "@media(max-width:700px){.manual-purchases-page .table-header-actions{width:100%;align-items:stretch;flex-direction:column}.manual-purchases-page .table-header-actions .add-stock-button{width:100%!important}#manual-purchase-search-field{width:100%!important;min-width:0!important;max-width:100%!important;min-height:38px!important;height:38px!important;max-height:38px!important;flex:0 0 38px!important}.manual-purchases-page .search-field input{width:100%}.manual-purchases-page .manual-purchase-history-panel .table-footer{align-items:flex-start;flex-direction:column}.manual-purchases-page .manual-purchase-history-panel .rows-control{width:100%;justify-content:space-between}.manual-purchase-fields{grid-template-columns:1fr}.manual-purchase-actions button{flex:1}}"
      ].join("");
      document.head.appendChild(style);
    }

    loadInitialData();
  });
})();
