(function () {
  "use strict";

  function startReceivingPage() {
    const workspace = document.querySelector(".owner-page, .manager-page");
    const template = document.getElementById("receiving-page-template");
    if (!workspace || !template) return false;

    workspace.classList.add("receiving-workflow-page");
    workspace.innerHTML = "";
    workspace.appendChild(template.content.cloneNode(true));
    const page = workspace.querySelector("[data-receiving-page]");
    if (!page) {
      console.error("Purchase order receiving page template is missing its root element.");
      return true;
    }

    initializeReceivingPage(page, workspace);
    return true;
  }

  function bootReceivingPage() {
    if (startReceivingPage()) return;

    const observer = new MutationObserver(function () {
      if (startReceivingPage()) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.setTimeout(function () {
      observer.disconnect();
      if (!document.querySelector("[data-receiving-page]")) {
        console.error("Purchase order receiving page could not find the role workspace.");
      }
    }, 10000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootReceivingPage, { once: true });
  } else {
    bootReceivingPage();
  }

  function initializeReceivingPage(page, workspace) {
    const orderId = new URLSearchParams(window.location.search).get("id");
    const message = page.querySelector("[data-receiving-message]");
    const submitButton = page.querySelector("[data-submit-receipt]");
    const itemContainer = page.querySelector("[data-receiving-items]");
    const modal = page.querySelector("[data-receiving-modal]");
    let itemRowsBody = null;
    let receivingItems = [];
    let order = null;
    let activeItem = null;
    let savingBatchDraft = false;
    const batchDrafts = new Map();
    const sellingPriceDrafts = new Map();

    page.addEventListener("click", function (event) {
      const receiveItemButton = event.target.closest("[data-toggle-item-receiving]");
      if (receiveItemButton) {
        requestItemReceiving(Number(receiveItemButton.closest("[data-item-card]").dataset.itemId), false);
        return;
      }

      const addButton = event.target.closest("[data-add-batch]");
      if (addButton) {
        addBatchRow();
        return;
      }

      const removeButton = event.target.closest("[data-remove-batch]");
      if (removeButton) {
        removeButton.closest("[data-batch-row]").remove();
        if (!modal.querySelector("[data-batch-row]")) addBatchRow();
        updateModalTotals();
        return;
      }

      const markAllButton = event.target.closest("[data-mark-remaining]");
      if (markAllButton) {
        const rows = Array.from(modal.querySelectorAll("[data-batch-row]"));
        const firstRow = rows[0];
        const alreadyEntered = rows.slice(1).reduce(function (sum, row) {
          return sum + Number(row.querySelector("[data-batch-quantity]").value || 0);
        }, 0);
        firstRow.querySelector("[data-batch-quantity]").value =
          String(Math.max(0, (activeItem.resolveMissingFollowUp ? activeItem.missingQuantity : activeItem.remaining) - alreadyEntered));
        updateModalTotals();
        return;
      }

      if (event.target.closest("[data-cancel-batch-edit]") || event.target === modal) {
        if (savingBatchDraft) return;
        closeReceivingModal();
        return;
      }

      if (event.target.closest("[data-save-batch-draft]")) {
        saveBatchDraft();
      }
    });

    page.addEventListener("input", function (event) {
      if (event.target.matches("[data-batch-quantity], [data-batch-cost], [data-selling-price]")) {
        if (event.target.matches("[data-selling-price]")) {
          modal.querySelectorAll("[data-selling-price]").forEach(function (input) {
            if (input !== event.target) input.value = event.target.value;
          });
        }
        updateModalTotals();
        setMessage("");
      }
    });
    page.addEventListener("change", function (event) {
      if (event.target.matches("[data-batch-condition]")) {
        updateBatchRowCondition(event.target.closest("[data-batch-row]"));
        updateModalTotals();
        setModalMessage("");
      }
    });

    if (!orderId) {
      renderError("Purchase order id is missing.");
      return;
    }

    loadOrder();

    async function loadOrder() {
      try {
        const [result, draftResult] = await Promise.all([
          window.SakamotoApi.getPurchaseOrder(orderId),
          window.SakamotoApi.getPurchaseOrderReceiptDraft(orderId)
        ]);
        order = result.purchaseOrder;
        const productsResult = await window.SakamotoApi.getProducts({ storeId: order.storeId });
        const branchProducts = new Map((productsResult.products || []).map(function (product) {
          const branchStock = (product.storeStocks || []).find(function (stock) {
            return Number(stock.storeId || stock.store_id) === Number(order.storeId);
          });
          const rawPrice = branchStock && branchStock.price !== null && branchStock.price !== undefined
            ? branchStock.price
            : product.price;
          return [Number(product.id), rawPrice === null || rawPrice === undefined || rawPrice === ""
            ? null
            : Number(rawPrice)];
        }));
        order.items = (order.items || []).map(function (item) {
          const branchPrice = branchProducts.get(Number(item.productId));
          return item.variantId || branchPrice === undefined
            ? item
            : Object.assign({}, item, { sellingPrice: branchPrice });
        });
        renderOrder();
        (draftResult.items || []).forEach(function (itemDraft) {
          const itemId = Number(itemDraft.itemId);
          if (itemDraft.sellingPrice !== null && itemDraft.sellingPrice !== undefined) {
            sellingPriceDrafts.set(itemId, Number(itemDraft.sellingPrice));
          }
          const batches = (itemDraft.batches || []).map(function (batch) {
            return {
              quantity: Number(batch.quantity),
              expirationDate: batch.expirationDate || "",
              unitCost: Number(batch.unitCost),
              stockCondition: batch.stockCondition || "sellable"
            };
          });
          if (batches.length) {
            batchDrafts.set(itemId, batches);
            updateItemDraftSummary(itemId);
          }
        });
        updateReceiptSummary();
      } catch (error) {
        renderError(error.message || "Unable to load purchase order.");
      }
    }

    function updateItemDraftSummary(itemId) {
      if (batchDrafts.has(itemId) && itemRowsBody) renderItemRows();
    }

    function renderItemRows() {
      itemRowsBody.innerHTML = receivingItems.map(renderItem).join("") ||
        '<tr><td colspan="10" class="receiving-empty">No items are recorded on this purchase order.</td></tr>';
    }

    function updateReceiptSummary() {
      const itemCount = batchDrafts.size;
      submitButton.disabled = itemCount === 0 || order?.status === "cancelled";
      page.querySelector("[data-receipt-item-count]").textContent = itemCount
        ? itemCount + (itemCount === 1 ? " item with receipt details" : " items with receipt details")
        : "";
    }

    function setModalMessage(value) {
      modal.querySelector("[data-modal-message]").textContent = value || "";
    }

    function requestItemReceiving(itemId, resolveMissingFollowUp) {
      if (order && order.status === "cancelled") {
        setMessage("This purchase order was cancelled. No further receiving is allowed.");
        return;
      }
      const existingBatches = batchDrafts.get(itemId) || [];
      if (existingBatches.some(function (batch) {
        return Boolean(batch.resolveMissing) !== resolveMissingFollowUp;
      })) {
        setMessage("Submit the existing receipt draft before switching between a regular receipt and a missing-item follow-up.");
        return;
      }
      setMessage("");
      openReceivingModal(itemId, resolveMissingFollowUp);
    }

    function renderOrder() {
      receivingItems = (order.items || []).map(function (item) {
        const ordered = Number(item.quantity || 0);
        const received = Number(item.receivedQuantity || 0);
        const missingReported = Number(item.missingQuantity || 0);
        const remaining = Math.max(0, ordered - received - missingReported);
        return Object.assign({}, item, {
          ordered,
          received,
          remaining,
          missingReported,
          damagedReported: Number(item.damagedQuantity || 0),
          expiredReported: Number(item.expiredQuantity || 0),
          productLinked: Number(item.productId) > 0
        });
      });

      page.querySelector("[data-order-number]").textContent = order.orderNumber || "Purchase order";
      page.querySelector("[data-order-supplier]").textContent = order.supplierName || "Supplier not specified";
      page.querySelector("[data-order-store]").textContent = order.storeName || "Branch not specified";
      page.querySelector("[data-order-date]").textContent = formatDate(order.orderDate);
      page.querySelector("[data-expected-date]").textContent = formatDate(order.expectedDeliveryDate);
      page.querySelector("[data-order-status]").textContent = formatStatus(order.status);
      if (order.status === "cancelled") {
        setMessage("This purchase order was cancelled. Previously received stock remains unchanged.");
      }
      if (!itemRowsBody) {
        itemContainer.innerHTML =
          '<div class="receiving-items-table-wrap" data-receiving-items-wrap>' +
            '<table class="receiving-items-table">' +
              '<colgroup>' +
                '<col style="width:300px"><col style="width:100px"><col style="width:100px">' +
                '<col style="width:180px"><col style="width:180px"><col style="width:170px">' +
                '<col style="width:140px"><col style="width:170px"><col style="width:190px"><col style="width:170px">' +
              '</colgroup>' +
              '<thead><tr>' +
                '<th>Item Name</th><th>Ordered</th><th>Received</th><th>Missing reported</th><th>Damaged received</th><th>Expired received</th><th>Remaining</th><th>PO Unit Cost</th><th>Actual Unit Cost</th><th>Action</th>' +
              '</tr></thead>' +
              '<tbody data-receiving-item-rows></tbody>' +
            '</table>' +
          '</div>';
        itemRowsBody = itemContainer.querySelector("[data-receiving-item-rows]");
      }
      renderItemRows();
      submitButton.disabled = true;
      page.querySelector("[data-receipt-item-count]").textContent = "";
      page.querySelector("[data-receiving-loading]").hidden = true;
      page.querySelector("[data-receiving-content]").hidden = false;
    }

    function renderItem(item) {
      const batches = batchDrafts.get(Number(item.id)) || [];
      const receivedDraft = batches.reduce(function (sum, batch) {
        return sum + (batch.stockCondition === "missing" ? 0 : batch.quantity);
      }, 0);
      const missingDraft = batches.reduce(function (sum, batch) {
        return sum + (batch.stockCondition === "missing" ? batch.quantity : 0);
      }, 0);
      const followUpDraft = batches.some(function (batch) {
        return batch.resolveMissing;
      });
      return `
        <tr class="receiving-item-row" data-item-card data-item-id="${Number(item.id)}"
          data-remaining="${item.remaining}"
          data-product-linked="${item.productLinked ? "true" : "false"}"
          data-po-cost="${Number(item.purchaseCost || 0)}">
            <td><div class="receiving-item-name">
              <strong>${escapeHtml(item.itemName || "Item")}${item.variantName ? " — " + escapeHtml(item.variantName) : ""}</strong>
              <span>${escapeHtml(item.productCode || item.barcode || "-")}</span>
            </div></td>
            <td>${item.ordered}</td>
            <td>${item.received}</td>
            <td>${item.missingReported}</td>
            <td>${item.damagedReported}</td>
            <td>${item.expiredReported}</td>
            <td data-remaining-label>${item.remaining}</td>
            <td>${formatPeso(item.purchaseCost)}</td>
            <td>${item.actualUnitCost === null || item.actualUnitCost === undefined ? "-" : formatPeso(item.actualUnitCost)}</td>
            <td>
              <div class="receiving-action-cell">
                <span data-item-draft-summary>${[
                  followUpDraft ? receivedDraft + " pcs follow-up in draft" : receivedDraft ? receivedDraft + " pcs in draft" : "",
                  missingDraft ? missingDraft + " missing in draft" : ""
                ].filter(Boolean).join(" · ")}</span>
                ${order.status === "cancelled"
                  ? '<span class="receiving-complete-label">Purchase order cancelled</span>'
                  : item.remaining > 0
                  ? '<button class="receiving-item-action" type="button" data-toggle-item-receiving>' +
                    (receivedDraft || missingDraft ? "Edit receipt" : "Receive") + '</button>'
                  : '<span class="receiving-complete-label">Ordered quantity accounted for</span>'}
              </div>
              ${!item.productLinked && (item.remaining > 0 || item.missingReported > 0)
                ? '<span class="receiving-item-link-warning">Link the product before receiving Salable, Damaged, or Expired quantities.</span>'
                : ""}
            </td>
        </tr>
      `;
    }

    function renderBatchRow(poCost, batch, sellingPrice) {
      return `
        <tr data-batch-row>
          <td><input type="number" min="0" step="1" value="${batch ? Number(batch.quantity) : 0}" inputmode="numeric" data-batch-quantity aria-label="Batch quantity"></td>
          <td><select data-batch-condition aria-label="Item condition">
            <option value="sellable"${!batch || batch.stockCondition === "sellable" ? " selected" : ""}>Salable</option>
            <option value="damaged"${batch && batch.stockCondition === "damaged" ? " selected" : ""}>Damaged</option>
            <option value="expired"${batch && batch.stockCondition === "expired" ? " selected" : ""}>Expired</option>
            <option value="missing"${batch && batch.stockCondition === "missing" ? " selected" : ""}>Missing</option>
          </select></td>
          <td><input type="date" value="${batch ? escapeHtml(batch.expirationDate || "") : ""}" data-batch-expiry aria-label="Batch expiry date"></td>
          <td><input type="number" min="0" step="0.01" value="${sellingPrice === null || sellingPrice === undefined ? "" : escapeHtml(sellingPrice)}" inputmode="decimal" data-selling-price aria-label="Selling price for this branch"></td>
          <td><input type="number" min="0" step="0.01" value="${batch ? Number(batch.unitCost).toFixed(2) : Number(poCost || 0).toFixed(2)}" inputmode="decimal" data-batch-cost aria-label="Actual unit cost, including for missing items"></td>
          <td data-cost-difference>${formatPeso(0)}</td>
          <td><button class="batch-remove-button" type="button" data-remove-batch aria-label="Remove batch">Remove</button></td>
        </tr>`;
    }

    function openReceivingModal(itemId, resolveMissingFollowUp) {
      activeItem = (order.items || []).find(function (item) {
        return Number(item.id) === itemId;
      });
      if (!activeItem) return;
      const ordered = Number(activeItem.quantity || 0);
      const received = Number(activeItem.receivedQuantity || 0);
      activeItem = Object.assign({}, activeItem, {
        ordered,
        received,
        resolveMissingFollowUp: Boolean(resolveMissingFollowUp),
        missingQuantity: Number(activeItem.missingQuantity || 0),
        remaining: Math.max(0, ordered - received - Number(activeItem.missingQuantity || 0))
      });
      if (activeItem.resolveMissingFollowUp ? !activeItem.missingQuantity : !activeItem.remaining) return;

      page.querySelector("[data-modal-item-name]").textContent = activeItem.itemName || "Item";
      page.querySelector("[data-modal-item-barcode]").textContent = activeItem.productCode || activeItem.barcode || "-";
      page.querySelector("[data-modal-ordered]").textContent = String(activeItem.ordered);
      page.querySelector("[data-modal-received]").textContent = String(activeItem.received);
      page.querySelector("[data-modal-item-remaining]").textContent = String(
        activeItem.resolveMissingFollowUp ? activeItem.missingQuantity : activeItem.remaining
      );
      page.querySelector("[data-modal-po-cost]").textContent = formatPeso(activeItem.purchaseCost);
      const savedSellingPrice = sellingPriceDrafts.get(itemId);
      const currentSellingPrice = savedSellingPrice !== undefined
        ? savedSellingPrice
        : activeItem.sellingPrice;
      activeItem.sellingPrice = currentSellingPrice === null || currentSellingPrice === undefined
        ? ""
        : Number(currentSellingPrice).toFixed(2);
      const itemNote = page.querySelector("[data-modal-item-note]");
      itemNote.textContent = activeItem.resolveMissingFollowUp
        ? "This delivery will reduce the missing count and preserve its report history."
        : "";
      itemNote.hidden = !activeItem.resolveMissingFollowUp;
      modal.querySelector("[data-modal-expiry-label]").textContent = "Expiry date";
      page.querySelector("[data-batch-rows]").innerHTML = "";
      const existingBatches = (batchDrafts.get(itemId) || []).filter(function (batch) {
        return Boolean(batch.resolveMissing) === activeItem.resolveMissingFollowUp;
      });
      (existingBatches.length ? existingBatches : [null]).forEach(function (batch) {
        addBatchRow(batch);
      });
      modal.querySelectorAll("[data-batch-row]").forEach(updateBatchRowCondition);
      updateModalTotals();
      modal.hidden = false;
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      document.body.classList.add("receiving-modal-open");
      const firstInput = modal.querySelector("[data-batch-quantity]");
      if (firstInput) firstInput.focus();
    }

    function closeReceivingModal() {
      modal.classList.remove("open");
      modal.hidden = true;
      modal.setAttribute("aria-hidden", "true");
      document.body.classList.remove("receiving-modal-open");
      activeItem = null;
    }

    function addBatchRow(batch) {
      const poCost = Number(activeItem.purchaseCost || 0);
      const currentPriceInput = modal.querySelector("[data-selling-price]");
      const sellingPrice = currentPriceInput ? currentPriceInput.value : activeItem.sellingPrice;
      modal.querySelector("[data-batch-rows]").insertAdjacentHTML(
        "beforeend",
        renderBatchRow(poCost, batch, sellingPrice)
      );
      updateBatchRowCondition(modal.querySelector("[data-batch-rows] [data-batch-row]:last-child"));
    }

    function updateBatchRowCondition(row) {
      if (!row) return;
      const conditionSelect = row.querySelector("[data-batch-condition]");
      const missingOption = conditionSelect.querySelector('option[value="missing"]');
      missingOption.disabled = activeItem.resolveMissingFollowUp;
      if (activeItem.resolveMissingFollowUp && conditionSelect.value === "missing") {
        conditionSelect.value = "sellable";
      }
      const condition = conditionSelect.value;
      const missing = condition === "missing";
      const expired = condition === "expired";
      const expiryInput = row.querySelector("[data-batch-expiry]");
      expiryInput.required = expired;
      expiryInput.max = expired ? previousDateString() : "";
      if (missing) expiryInput.value = "";
      expiryInput.disabled = missing;
      row.querySelector("[data-batch-cost]").disabled = false;
      row.querySelector("[data-cost-difference]").textContent = "—";
    }

    function updateModalTotals() {
      if (!activeItem) return;
      const rows = Array.from(modal.querySelectorAll("[data-batch-row]"));
      const totals = rows.reduce(function (sum, row) {
        const quantity = Number(row.querySelector("[data-batch-quantity]").value || 0);
        const unitCost = Number(row.querySelector("[data-batch-cost]").value || 0);
        const condition = row.querySelector("[data-batch-condition]").value;
        const difference = unitCost - Number(activeItem.purchaseCost || 0);
        row.querySelector("[data-cost-difference]").textContent =
          (difference > 0 ? "+" : "") + formatPeso(difference);
        if (!Number.isSafeInteger(quantity) || quantity <= 0) return sum;
        if (condition === "missing") {
          sum.missingQuantity += quantity;
          sum.missingValue += quantity * unitCost;
        } else {
          sum.receivedQuantity += quantity;
        }
        return sum;
      }, { receivedQuantity: 0, missingQuantity: 0, missingValue: 0 });
      const total = totals.receivedQuantity;
      const missingTotal = totals.missingQuantity;
      const missingValue = Math.round(totals.missingValue * 100) / 100;
      modal.querySelector("[data-missing-value]").textContent = formatPeso(missingValue);
      const enteredTotal = total + missingTotal;
      const allowedQuantity = activeItem.resolveMissingFollowUp ? activeItem.missingQuantity : activeItem.remaining;
      const overage = Math.max(0, enteredTotal - allowedQuantity);
      const overLimit = overage > 0;
      modal.querySelector("[data-receiving-total]").textContent = String(total);
      modal.querySelector("[data-missing-total]").textContent = String(missingTotal);
      modal.querySelector("[data-modal-remaining]").textContent =
        String(Math.max(0, allowedQuantity - enteredTotal)) +
        (overLimit ? " (over by " + overage + ")" : "");
      modal.querySelector(".receiving-modal").classList.toggle("receiving-over-limit", overLimit);
      const remainingButton = modal.querySelector("[data-mark-remaining]");
      remainingButton.disabled = overLimit;
      const saveButton = modal.querySelector("[data-save-batch-draft]");
      saveButton.disabled = savingBatchDraft || overLimit;
      const message = modal.querySelector("[data-modal-message]");
      if (overLimit) {
        message.textContent = "Quantity exceeds remaining by " + overage + ". Please adjust.";
      } else if (message.textContent.indexOf("Quantity exceeds remaining by ") === 0) {
        message.textContent = "";
      }
    }

    submitButton.addEventListener("click", submitReceipt);

    async function saveBatchDraft() {
      if (!activeItem) return;
      const batches = [];
      let receivedTotal = 0;
      let missingTotal = 0;
      for (const row of modal.querySelectorAll("[data-batch-row]")) {
        const quantityInput = row.querySelector("[data-batch-quantity]");
        const costInput = row.querySelector("[data-batch-cost]");
        const expiryInput = row.querySelector("[data-batch-expiry]");
        const conditionSelect = row.querySelector("[data-batch-condition]");
        const rawQuantity = quantityInput.value.trim();
        const quantity = rawQuantity ? Number(rawQuantity) : 0;
        if (!Number.isSafeInteger(quantity) || quantity < 0) {
          setModalMessage("Enter a whole number of at least 0 for each batch quantity.");
          quantityInput.focus();
          return;
        }
        if (quantity === 0) continue;
        const stockCondition = conditionSelect.value;
        if (activeItem.resolveMissingFollowUp && stockCondition === "missing") {
          setModalMessage("A follow-up delivery must be recorded as physically received.");
          conditionSelect.focus();
          return;
        }
        if (stockCondition !== "missing" && !Number(activeItem.productId)) {
          setModalMessage("Link " + (activeItem.itemName || "this PO item") + " to a product before receiving Salable, Damaged, or Expired quantities.");
          conditionSelect.focus();
          return;
        }
        if (stockCondition === "expired" && (!expiryInput.value || expiryInput.value >= todayDateString())) {
          setModalMessage("Enter an expiry date before today for expired items.");
          expiryInput.focus();
          return;
        }
        const unitCost = Number(costInput.value);
        if (!costInput.value.trim() || !Number.isFinite(unitCost) || unitCost < 0) {
          setModalMessage("Enter a valid non-negative actual unit cost for each received batch.");
          costInput.focus();
          return;
        }
        if (stockCondition === "missing") {
          missingTotal += quantity;
        } else {
          receivedTotal += quantity;
        }
        batches.push({
          quantity,
          expirationDate: stockCondition === "missing" ? "" : expiryInput.value,
          unitCost: Math.round(unitCost * 100) / 100,
          stockCondition,
          resolveMissing: activeItem.resolveMissingFollowUp
        });
      }
      const sellingPriceInput = modal.querySelector("[data-batch-row] [data-selling-price]");
      if (!sellingPriceInput) {
        setModalMessage("Enter a valid non-negative selling price for this branch.");
        return;
      }
      const sellingPrice = Number(sellingPriceInput.value);
      if (!sellingPriceInput.value.trim() || !Number.isFinite(sellingPrice) || sellingPrice < 0) {
        setModalMessage("Enter a valid non-negative selling price for this branch.");
        sellingPriceInput.focus();
        return;
      }
      if (!batches.length) {
        setModalMessage("Enter at least one batch quantity.");
        return;
      }
      const accountedTotal = receivedTotal + missingTotal;
      if (!Number.isSafeInteger(accountedTotal)) {
        setModalMessage("The combined received and missing quantity is too large.");
        return;
      }
      const allowedQuantity = activeItem.resolveMissingFollowUp ? activeItem.missingQuantity : activeItem.remaining;
      if (accountedTotal > allowedQuantity) {
        const overage = accountedTotal - allowedQuantity;
        setModalMessage("Quantity exceeds remaining by " + overage + ". Please adjust.");
        modal.querySelector("[data-batch-quantity]").focus();
        return;
      }

      const itemId = Number(activeItem.id);
      const saveButton = modal.querySelector("[data-save-batch-draft]");
      savingBatchDraft = true;
      saveButton.disabled = true;
      setModalMessage("Saving batch draft...");
      try {
        await window.SakamotoApi.savePurchaseOrderReceiptDraft(
          order.id || orderId,
          itemId,
          batches,
          Math.round(sellingPrice * 100) / 100
        );
        batchDrafts.set(itemId, batches);
        sellingPriceDrafts.set(itemId, Math.round(sellingPrice * 100) / 100);
        updateItemDraftSummary(itemId);
        updateReceiptSummary();
        setModalMessage("");
        closeReceivingModal();
      } catch (error) {
        setModalMessage(error.message || "Unable to save batch draft.");
      } finally {
        savingBatchDraft = false;
        updateModalTotals();
      }
    }

    async function submitReceipt() {
      const items = Array.from(batchDrafts, function ([itemId, batches]) {
        const item = {
          itemId: Number(itemId),
          sellingPrice: sellingPriceDrafts.get(Number(itemId)),
          batches: batches.map(function (batch) {
            return {
              quantity: Number(batch.quantity),
              expirationDate: batch.expirationDate || "",
              unitCost: Number(batch.unitCost),
              stockCondition: batch.stockCondition || "sellable"
            };
          })
        };
        if (item.batches.length === 1) {
          item.received = item.batches[0].quantity;
          item.expirationDate = item.batches[0].expirationDate;
          item.unitCost = item.batches[0].unitCost;
        }
        return item;
      });

      if (!items.length) {
        setMessage("Choose Receive for an item and save its receipt details first.");
        return;
      }
      const invalidItem = items.find(function (item) {
        return !Number.isSafeInteger(item.itemId) || item.itemId <= 0 ||
          !item.batches.length || item.batches.some(function (batch) {
            return !Number.isSafeInteger(batch.quantity) || batch.quantity <= 0 ||
              !Number.isFinite(batch.unitCost) || batch.unitCost < 0;
          });
      });
      if (invalidItem) {
        setMessage("Each selected item must have at least one batch with a whole-number quantity greater than 0.");
        return;
      }

      submitButton.disabled = true;
      setMessage("");
      try {
        await window.SakamotoApi.receivePurchaseOrder(order.id || orderId, { useSavedDraft: true });
        window.location.href = "purchase-order-details.html?id=" + encodeURIComponent(order.id || orderId);
      } catch (error) {
        setMessage(error.message || "Unable to receive items.");
        submitButton.disabled = false;
      }
    }

    function renderError(errorMessage) {
      page.querySelector("[data-receiving-loading]").innerHTML =
        '<h1>Unable to load receiving page</h1><p>' + escapeHtml(errorMessage) + "</p>";
      page.querySelector("[data-receiving-loading]").hidden = false;
      page.querySelector("[data-receiving-content]").hidden = true;
    }

    function setMessage(value) {
      message.textContent = value || "";
    }

    function todayDateString() {
      const today = new Date();
      return [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
      ].join("-");
    }

    function previousDateString() {
      const previousDay = new Date();
      previousDay.setDate(previousDay.getDate() - 1);
      return [
        previousDay.getFullYear(),
        String(previousDay.getMonth() + 1).padStart(2, "0"),
        String(previousDay.getDate()).padStart(2, "0")
      ].join("-");
    }

    function formatPeso(value) {
      return "PHP " + Number(value || 0).toFixed(2);
    }

    function formatDate(value) {
      if (!value) return "Not set";
      const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (match) {
        return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
          .toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      }
      const date = new Date(value);
      return Number.isNaN(date.getTime())
        ? "Not set"
        : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    }

    function formatStatus(value) {
      const status = String(value || "created").replace(/_/g, " ").trim();
      return status.replace(/\b\w/g, function (character) { return character.toUpperCase(); });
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
})();
