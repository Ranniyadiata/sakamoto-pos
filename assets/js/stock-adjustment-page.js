(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    addStockAdjustmentStyles();

    const listHref = "stock-adjustments.html";
    let products = [];
    let branches = [];
    let inventoryBatches = [];
    let inventoryBatchesError = "";
    let inventoryBatchesLoading = false;
    let inventoryBatchesRequest = 0;
    let activeSuggestion = null;
    let activeSuggestionIndex = -1;

    page.innerHTML = [
      '<section class="stock-adjustment-page" aria-label="Add stock adjustment">',
        '<div class="page-topbar">',
          '<div class="page-title">',
            '<h1>Add Stock Adjustment</h1>',
            '<span></span>',
          '</div>',
        '</div>',

        '<section class="form-card" aria-label="Stock Adjustment Details">',
          '<div class="section-heading"><h2>Stock Adjustment Details</h2></div>',
          '<div class="form-grid branch-selection-grid">',
            '<div class="field">',
              '<label for="store-search">Branch (select one)</label>',
              '<div class="branch-picker" data-branch-picker>',
                '<button class="branch-picker-toggle" type="button" data-branch-toggle>Select a branch</button>',
                '<div class="branch-picker-menu" data-branch-menu hidden>',
                  '<input id="store-search" class="branch-search" type="search" placeholder="Search branch" autocomplete="off">',
                  '<div class="branch-options" data-branch-options><span class="branch-empty">Loading branches...</span></div>',
                '</div>',
              '</div>',
            '</div>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Item Selection">',
          '<div class="section-heading section-heading-row">',
            '<h2>Item Selection</h2>',
            '<button class="secondary-button add-item-button" type="button">Add Item</button>',
          '</div>',
          '<datalist id="stock-adjustment-item-options"></datalist>',
          '<div class="table-wrap">',
            '<table class="items-table">',
              '<thead>',
                '<tr>',
                  '<th>Item</th>',
                  '<th>Reason</th>',
                  '<th class="adjustment-expiry-header" hidden>Exp Date</th>',
                  '<th class="return-condition-header" hidden>Return condition</th>',
                  '<th class="return-batch-header" hidden>Batch / expiry and available quantity</th>',
                  '<th>Salable Stock</th>',
                  '<th class="quantity-adjustment-header">Quantity Adjustment</th>',
                  '<th>Item Cost</th>',
                  '<th>Total Value</th>',
                  '<th>Current Salable Stock</th>',
                  '<th>Action</th>',
                '</tr>',
              '</thead>',
              '<tbody data-items-body>',
                '<tr class="empty-row"><td colspan="11">Loading items...</td></tr>',
              '</tbody>',
            '</table>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Quantity Adjustment">',
          '<div class="section-heading"><h2>Quantity Adjustment</h2></div>',
          '<div class="review-grid">',
            '<div><span>Total items</span><strong data-total-items>0</strong></div>',
            '<div><span>Total quantity</span><strong data-total-adjustment>0</strong></div>',
            '<div><span>Selected branch</span><strong data-selected-store>No branch selected</strong></div>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Adjustment Notes">',
          '<div class="section-heading"><h2>Adjustment Notes</h2></div>',
          '<div class="field">',
            '<label for="notes">Notes</label>',
            '<textarea id="notes" rows="3" placeholder="Add notes for this adjustment"></textarea>',
          '</div>',
          '<div class="message-line" data-message>Choose a branch, add items, and select a reason for each item.</div>',
          '<p class="stock-adjustment-batch-notice"><strong>Batch Notice:</strong> Items with the same product and expiration date will share one batch. Different expiration dates require separate batches with individually recorded quantities.</p>',
        '</section>',
        '<div class="form-actions">',
          '<button class="secondary-button cancel-button" type="button">Cancel</button>',
          '<button class="primary-button save-adjustment-button" type="button" data-default-label="Save Adjustment">Save Adjustment</button>',
        '</div>',
      '</section>'
    ].join("");

    const branchPicker = page.querySelector("[data-branch-picker]");
    const branchToggle = page.querySelector("[data-branch-toggle]");
    const branchMenu = page.querySelector("[data-branch-menu]");
    const branchSearch = page.querySelector("#store-search");
    const branchOptions = page.querySelector("[data-branch-options]");
    const itemsBody = page.querySelector("[data-items-body]");
    const itemOptions = page.querySelector("#stock-adjustment-item-options");
    const totalItems = page.querySelector("[data-total-items]");
    const totalAdjustment = page.querySelector("[data-total-adjustment]");
    const selectedBranch = page.querySelector("[data-selected-store]");
    const messageLine = page.querySelector("[data-message]");

    page.querySelectorAll(".cancel-button").forEach(function (button) {
      button.addEventListener("click", function () {
        window.location.href = listHref;
      });
    });

    page.querySelector(".add-item-button").addEventListener("click", function () {
      addItemRow();
    });

    page.querySelectorAll(".save-adjustment-button").forEach(function (button) {
      button.addEventListener("click", saveAdjustment);
    });

    branchToggle.addEventListener("click", function () {
      branchMenu.hidden = !branchMenu.hidden;
      if (!branchMenu.hidden) branchSearch.focus();
    });
    branchSearch.addEventListener("input", renderBranchOptions);
    document.addEventListener("click", function (event) {
      if (!branchPicker.contains(event.target)) branchMenu.hidden = true;
      if (event.target.closest(".transfer-item-suggestions") || event.target.closest(".item-search")) return;
      closeItemSuggestions();
    });
    loadData();
    window.addEventListener("sakamoto:inventory-updated", refreshProductBaselines);
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt") refreshProductBaselines();
    });

    async function loadData() {
      setMessage("Loading products and branches...");
      try {
        const results = await Promise.all([
          window.SakamotoApi.getProducts(),
          window.SakamotoApi.getStores()
        ]);
        products = (results[0].products || []).filter(function (product) {
          return product && product.id && product.isAvailable !== false;
        });
        branches = uniqueStoresById(results[1].stores || []);
        if (branches.length === 1) branches[0].selected = true;
        try {
          const batchResult = await window.SakamotoApi.getInventoryBatches();
          inventoryBatches = (batchResult.batches || []).filter(function (batch) {
            return batch && Number(batch.batchId) > 0 && Number(batch.stock) > 0;
          });
        } catch (error) {
          inventoryBatches = [];
        }
        mergeInventoryBatchesIntoProducts();
        renderStores();
        renderInitialItems();
        renderReview();
        if (!products.length || !branches.length) {
          setMessage("No database records available yet. Add products and branches first.");
        } else {
          setMessage("Choose one branch, add items, and select a reason for each item.");
        }
      } catch (error) {
        products = [];
        branches = [];
        branchOptions.innerHTML = '<span class="branch-empty">Unable to load branches</span>';
        updateStoreToggle();
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="11">Unable to load items from the database.</td></tr>';
        setMessage(error.message || "Unable to load products and branches.", true);
      }
    }

    async function refreshProductBaselines() {
      try {
        const result = await window.SakamotoApi.getProducts();
        products = (result.products || []).filter(function (product) {
          return product && product.id && product.isAvailable !== false;
        });
        try {
          const batchResult = await window.SakamotoApi.getInventoryBatches();
          inventoryBatches = (batchResult.batches || []).filter(function (batch) {
            return batch && Number(batch.batchId) > 0 && Number(batch.stock) > 0;
          });
        } catch (error) {
          inventoryBatches = [];
        }
        mergeInventoryBatchesIntoProducts();
        renderItemOptions();
        adjustmentRows().forEach(syncRowFromProduct);
        renderReview();
      } catch (error) {}
    }

    function mergeInventoryBatchesIntoProducts() {
      const apiStoreStockKeys = new Set();
      const apiVariantStockKeys = new Set();
      const mergedStoreStockKeys = new Set();
      const mergedVariantStockKeys = new Set();

      products.forEach(function (product) {
        (Array.isArray(product.storeStocks) ? product.storeStocks : []).forEach(function (stock) {
          apiStoreStockKeys.add(Number(product.id) + ":" + Number(stock.storeId || stock.store_id));
        });
        (Array.isArray(product.variants) ? product.variants : []).forEach(function (variant) {
          (Array.isArray(variant.storeStocks) ? variant.storeStocks : []).forEach(function (stock) {
            apiVariantStockKeys.add(
              Number(product.id) + ":" + Number(variant.id) + ":" + Number(stock.storeId || stock.store_id)
            );
          });
        });
      });

      inventoryBatches.forEach(function (batch) {
        const productId = Number(batch.productId || 0);
        const storeId = Number(batch.storeId || 0);
        if (!productId || !storeId) return;

        let product = products.find(function (item) {
          return Number(item.id) === productId;
        });
        const batchStock = Number(batch.stock || 0);
        const batchName = batch.productName || batch.itemName || "Unnamed item";
        const variantId = batch.variantId === null || batch.variantId === undefined
          ? null
          : Number(batch.variantId);

        if (!product) {
          product = {
            id: productId,
            name: batchName,
            barcode: "",
            productCode: "",
            isAvailable: true,
            hasVariants: Boolean(variantId),
            variants: [],
            storeIds: [storeId],
            storeStocks: [],
            defaultPurchaseCost: Number(batch.unitCost || 0),
            cost: Number(batch.unitCost || 0)
          };
          products.push(product);
        } else {
          if (!Array.isArray(product.storeIds)) product.storeIds = [];
          if (!product.storeIds.some(function (id) { return Number(id) === storeId; })) {
            product.storeIds.push(storeId);
          }
          if (!Array.isArray(product.storeStocks)) product.storeStocks = [];
          let storeStock = product.storeStocks.find(function (stock) {
            return Number(stock.storeId || stock.store_id) === storeId;
          });
          if (!storeStock) {
            storeStock = {
              storeId: storeId,
              inStock: 0,
              sellableStock: 0,
              expiredStock: 0,
              damagedStock: 0,
              defaultPurchaseCost: Number(batch.unitCost || 0)
            };
            product.storeStocks.push(storeStock);
          }
          const storeStockKey = productId + ":" + storeId;
          if (!apiStoreStockKeys.has(storeStockKey)) {
            if (mergedStoreStockKeys.has(storeStockKey)) {
              storeStock.inStock = Number(storeStock.inStock || 0) + batchStock;
              if (batch.stockCondition === "damaged") {
                storeStock.damagedStock = Number(storeStock.damagedStock || 0) + batchStock;
              } else if (batch.stockCondition === "expired") {
                storeStock.expiredStock = Number(storeStock.expiredStock || 0) + batchStock;
              } else {
                storeStock.sellableStock = Number(storeStock.sellableStock || 0) + batchStock;
              }
            } else {
              storeStock.inStock = batchStock;
              storeStock.sellableStock = batch.stockCondition === "sellable" ? batchStock : 0;
              storeStock.expiredStock = batch.stockCondition === "expired" ? batchStock : 0;
              storeStock.damagedStock = batch.stockCondition === "damaged" ? batchStock : 0;
              mergedStoreStockKeys.add(storeStockKey);
            }
          }
        }

        if (variantId) {
          if (!Array.isArray(product.variants)) product.variants = [];
          let variant = product.variants.find(function (item) {
            return Number(item.id) === variantId;
          });
          if (!variant) {
            variant = {
              id: variantId,
              name: batch.variantName || "Variant",
              barcode: "",
              stocks: {},
              storeStocks: []
            };
            product.variants.push(variant);
            product.hasVariants = true;
          }
          variant.stocks = Object.assign({}, variant.stocks || {});
          variant.stocks[String(storeId)] = Number(variant.stocks[String(storeId)] || 0) + batchStock;
          if (!Array.isArray(variant.storeStocks)) variant.storeStocks = [];
          let variantStoreStock = variant.storeStocks.find(function (stock) {
            return Number(stock.storeId || stock.store_id) === storeId;
          });
          if (!variantStoreStock) {
            variantStoreStock = {
              storeId: storeId,
              inStock: 0,
              isAvailable: true
            };
            variant.storeStocks.push(variantStoreStock);
          }
          const variantStoreStockKey = productId + ":" + variantId + ":" + storeId;
          if (!apiVariantStockKeys.has(variantStoreStockKey)) {
            if (mergedVariantStockKeys.has(variantStoreStockKey)) {
              variant.stocks[String(storeId)] =
                Number(variant.stocks[String(storeId)] || 0) + batchStock;
              variantStoreStock.inStock = Number(variantStoreStock.inStock || 0) + batchStock;
            } else {
              variant.stocks[String(storeId)] = batchStock;
              variantStoreStock.inStock = batchStock;
              mergedVariantStockKeys.add(variantStoreStockKey);
            }
          }
          if (variantStoreStock.isAvailable === undefined) variantStoreStock.isAvailable = true;
        }
      });
    }

    function renderStores() {
      const hasSingleBranch = branches.length === 1;
      branchPicker.classList.toggle("single-branch", hasSingleBranch);
      branchToggle.disabled = hasSingleBranch;
      if (hasSingleBranch) branchMenu.hidden = true;
      renderBranchOptions();
      updateStoreToggle();
    }

    function renderBranchOptions() {
      if (!branches.length) {
        branchOptions.innerHTML = '<span class="branch-empty">No branches available</span>';
        return;
      }
      const query = branchSearch.value.trim().toLowerCase();
      const visibleStores = branches.filter(function (store) {
        return !query || String(store.name || "").toLowerCase().includes(query);
      });
      if (!visibleStores.length) {
        branchOptions.innerHTML = '<span class="branch-empty">No matching branches</span>';
        return;
      }
      branchOptions.innerHTML = visibleStores.map(function (store) {
        return [
          '<label class="branch-option">',
            '<input type="radio" name="adjustment-branch" value="' + escapeHtml(store.id) + '"' + (store.selected ? " checked" : "") + '>',
            '<span>' + escapeHtml(store.name) + '</span>',
          '</label>'
        ].join("");
      }).join("");
      branchOptions.querySelectorAll('input[type="radio"]').forEach(function (radio) {
        radio.addEventListener("change", function () {
          branches.forEach(function (store) {
            store.selected = radio.checked && String(store.id) === String(radio.value);
          });
          updateStoreToggle();
          branchMenu.hidden = true;
          closeItemSuggestions();
          renderItemOptions();
          if (adjustmentRows().some(function (row) { return rowReason(row) === "Return to Supplier"; })) loadReturnBatches();
          if (itemsBody.querySelector(".empty-row")) {
            renderInitialItems();
          } else {
            adjustmentRows().forEach(function (row) {
              syncRowFromProduct(row);
              renderReturnBatchFields(row);
            });
          }
          renderReview();
        });
      });
    }

    function renderInitialItems() {
      if (!products.length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="11">No items available. Add products before creating a stock adjustment.</td></tr>';
        return;
      }
      renderItemOptions();
      itemsBody.innerHTML = "";
      addItemRow();
    }

    function addItemRow() {
      if (!products.length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="11">No items available. Add products before creating a stock adjustment.</td></tr>';
        renderReview();
        return;
      }
      if (!selectedBranchRecords().length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="11">Select a branch to load items.</td></tr>';
        setMessage("Select a branch before adding items.", true);
        renderReview();
        return;
      }
      if (!productsForSelectedStores().length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="11">No items available in the selected branch.</td></tr>';
        renderReview();
        return;
      }

      const emptyRow = itemsBody.querySelector(".empty-row");
      if (emptyRow) emptyRow.remove();

      const row = document.createElement("tr");
      row.dataset.productId = "";
      row.dataset.variantId = "";
      row.innerHTML = [
        '<td data-label="Item" class="item-selection-cell">',
          '<input class="table-control item-search" type="text" autocomplete="off" placeholder="Search item name or scan barcode" aria-label="Search item name or scan barcode">',
          '<div class="stock-breakdown" hidden></div>',
        '</td>',
        '<td data-label="Reason" class="item-reason-cell">',
          '<select class="table-control item-reason" aria-label="Adjustment reason">',
            '<option value="">Select reason</option>',
            '<option value="Damage">Damage</option>',
            '<option value="Expired">Expired</option>',
            '<option value="Receiving Correction">Receiving Correction</option>',
            '<option value="Manual Correction">Manual Correction</option>',
          '</select>',
        '</td>',
        '<td data-label="Exp Date" class="adjustment-expiry-cell" hidden>',
          '<div class="adjustment-expiry-field" hidden>',
            '<input class="table-control adjustment-expiry-date" type="date" aria-label="Expiration date">',
            '<label class="adjustment-no-expiry-label">',
              '<input class="adjustment-no-expiry" type="checkbox"> No expiry',
            '</label>',
            '<small class="adjustment-expiry-status" aria-live="polite" hidden></small>',
          '</div>',
        '</td>',
        '<td data-label="Return condition" class="return-condition-cell">',
          '<select class="table-control return-condition" aria-label="Return condition">',
            '<option value="">Select condition</option>',
            '<option value="Expired">Expired</option>',
            '<option value="Damaged">Damaged</option>',
          '</select>',
        '</td>',
        '<td data-label="Batch / expiry and available quantity" class="return-batch-cell">',
          '<select class="table-control return-batch" aria-label="Return batch">',
            '<option value="">Select a return condition first</option>',
          '</select>',
        '</td>',
        '<td data-label="Salable Stock" class="in-stock-cell">0</td>',
        '<td data-label="Quantity Adjustment" class="quantity-adjustment-cell"><input class="table-control adjustment-input" type="number" step="1" value="0" aria-label="Quantity adjustment"></td>',
        '<td data-label="Item Cost"><span class="system-item-cost" data-item-cost>PHP 0.00</span></td>',
        '<td data-label="Total Value" class="total-value-cell">PHP 0.00</td>',
        '<td data-label="Current Salable Stock" class="stock-after-cell">0</td>',
        '<td data-label="Action"><button class="secondary-button remove-item-button" type="button">Remove</button></td>'
      ].join("");

      row.querySelector(".item-search").addEventListener("input", function () {
        selectProductFromSearch(row, false);
        renderItemSuggestions(row);
        renderReview();
      });
      row.querySelector(".item-search").addEventListener("focus", function () {
        renderItemSuggestions(row);
      });
      row.querySelector(".item-search").addEventListener("change", function () {
        selectProductFromSearch(row, true);
        syncRowFromProduct(row);
        renderReview();
      });
      row.querySelector(".item-search").addEventListener("keydown", function (event) {
        handleItemSearchKeydown(event, row);
      });
      row.querySelector(".adjustment-input").addEventListener("input", function () {
        renderAdjustmentExpirationFields(row);
        updateRowStockAfter(row);
        renderReview();
      });
      row.querySelector(".item-reason").addEventListener("change", function () {
        handleRowReasonChange(row);
      });
      row.querySelector(".adjustment-no-expiry").addEventListener("change", function (event) {
        const dateInput = row.querySelector(".adjustment-expiry-date");
        dateInput.disabled = event.target.checked;
        if (event.target.checked) dateInput.value = "";
        renderAdjustmentExpirationFields(row);
        renderReview();
      });
      row.querySelector(".adjustment-expiry-date").addEventListener("change", function () {
        renderAdjustmentExpirationFields(row);
        renderReview();
      });
      row.querySelector(".return-condition").addEventListener("change", function () {
        row.dataset.batchId = "";
        row.querySelector(".return-batch").value = "";
        row.querySelector(".adjustment-input").value = "0";
        row.querySelector(".adjustment-input").removeAttribute("max");
        renderReturnBatchFields(row);
        renderReview();
      });
      row.querySelector(".return-batch").addEventListener("change", function (event) {
        row.dataset.batchId = event.target.value;
        const batch = selectedReturnBatch(row);
        const quantityInput = row.querySelector(".adjustment-input");
        quantityInput.max = batch ? String(batch.stock) : "";
        quantityInput.value = batch ? String(batch.stock) : "0";
        updateRowStockAfter(row);
        renderReview();
      });
      row.querySelector(".remove-item-button").addEventListener("click", function () {
        row.remove();
        const remainingRows = adjustmentRows();
        if (remainingRows.length) remainingRows.forEach(renderQuantityInputMode);
        else page.querySelector(".quantity-adjustment-header").textContent = "Quantity Adjustment";
        renderReturnColumns();
        if (!itemsBody.querySelector("tr")) {
          itemsBody.innerHTML = '<tr class="empty-row"><td colspan="11">No items added yet.</td></tr>';
        }
        renderReview();
      });

      itemsBody.appendChild(row);
      renderQuantityInputMode(row);
      renderReturnColumns();
      renderReturnBatchFields(row);
      renderAdjustmentExpirationFields(row);
      syncRowFromProduct(row);
      renderReview();
    }

    function handleRowReasonChange(row) {
      row.dataset.batchId = "";
      row.querySelector(".return-batch").value = "";
      const quantityInput = row.querySelector(".adjustment-input");
      quantityInput.removeAttribute("max");
      quantityInput.value = rowReason(row) === "Manual Correction"
        ? String(Number(row.dataset.salableStock || 0))
        : "0";
      renderQuantityInputMode(row);
      renderReturnColumns();
      renderReturnBatchFields(row);
      renderAdjustmentExpirationFields(row);
      updateRowStockAfter(row);
      renderReview();
    }

    function rowReason(row) {
      return row.querySelector(".item-reason").value;
    }

    function renderQuantityInputMode(row) {
      const manualCorrection = rowReason(row) === "Manual Correction";
      const quantityCell = row.querySelector(".quantity-adjustment-cell");
      const quantityInput = row.querySelector(".adjustment-input");
      quantityCell.dataset.label = manualCorrection ? "Actual Salable Count" : "Quantity Adjustment";
      quantityInput.setAttribute("aria-label", manualCorrection ? "Actual salable stock count" : "Quantity adjustment");
      quantityInput.placeholder = manualCorrection ? "Actual count" : "";
      quantityInput.title = manualCorrection
        ? "Enter the actual salable stock count; the adjustment is calculated automatically."
        : "";
      if (manualCorrection) quantityInput.min = "0";
      else quantityInput.removeAttribute("min");

      const quantityHeader = page.querySelector(".quantity-adjustment-header");
      const hasManualCorrection = adjustmentRows().some(function (itemRow) {
        return rowReason(itemRow) === "Manual Correction";
      });
      quantityHeader.textContent = hasManualCorrection ? "Qty. / Actual Count" : "Quantity Adjustment";
    }

    function movementForRow(row) {
      const quantity = Number(row.querySelector(".adjustment-input").value || 0);
      return movementForReason(rowReason(row), quantity, Number(row.dataset.salableStock || 0));
    }

    function syncRowFromProduct(row) {
      const product = selectedProduct(row);
      if (!product && row.dataset.productId) {
        row.dataset.productId = "";
        row.dataset.variantId = "";
        const input = row.querySelector(".item-search");
        if (input) input.value = "";
      }
      const stock = product ? getStockBreakdown(product) : { total: 0, salable: 0 };
      row.querySelector(".in-stock-cell").textContent = String(stock.salable);
      row.dataset.totalStock = String(stock.total);
      row.dataset.salableStock = String(stock.salable);
      if (rowReason(row) === "Manual Correction") {
        row.querySelector(".adjustment-input").value = String(stock.salable);
      }
      renderStockBreakdown(row, product);
      setRowItemCost(row, product ? displayCost(product) : 0);
      renderReturnBatchFields(row);
      renderAdjustmentExpirationFields(row);
      updateRowStockAfter(row);
    }

    function renderStockBreakdown(row, product) {
      const breakdown = row.querySelector(".stock-breakdown");
      if (!breakdown) return;
      breakdown.hidden = !product;
      if (!product) {
        breakdown.textContent = "";
        return;
      }
      const stock = getStockBreakdown(product);
      breakdown.textContent = "Total: " + stock.total + " · Expired: " + stock.expired + " · Damaged: " + stock.damaged;
    }

    function getStockBreakdown(product) {
      const selectedIds = new Set(selectedBranchRecords().map(function (store) {
        return String(store.id);
      }));
      if (product.variantId) {
        const batches = inventoryBatches.filter(function (batch) {
          return Number(batch.productId) === Number(product.id) &&
            String(batch.variantId || "") === String(product.variantId) &&
            selectedIds.has(String(batch.storeId));
        });
        if (batches.length) {
          return batches.reduce(function (stock, batch) {
            const quantity = Number(batch.stock || 0);
            const condition = String(batch.stockCondition || batch.stock_condition || "sellable").toLowerCase();
            stock.total += quantity;
            if (condition === "damaged") stock.damaged += quantity;
            else if (condition === "expired" || isExpiredBatch(batch)) stock.expired += quantity;
            else stock.salable += quantity;
            return stock;
          }, { total: 0, salable: 0, expired: 0, damaged: 0 });
        }
      }

      const storeStocks = product.variantId
        ? (Array.isArray(product.variantStoreStocks) ? product.variantStoreStocks : [])
        : (Array.isArray(product.storeStocks) ? product.storeStocks : []);
      return storeStocks.reduce(function (summary, entry) {
        if (!selectedIds.has(String(entry.storeId || entry.store_id))) return summary;
        const expired = Number(entry.expiredStock ?? entry.expired_stock ?? 0);
        const damaged = Number(entry.damagedStock ?? entry.damaged_stock ?? 0);
        const storedTotal = entry.inStock ?? entry.in_stock;
        const salableValue = entry.sellableStock ?? entry.sellable_stock;
        const salable = salableValue === null || salableValue === undefined
          ? Math.max(0, Number(storedTotal ?? 0) - expired - damaged)
          : Number(salableValue);
        const total = storedTotal === null || storedTotal === undefined
          ? salable + expired + damaged
          : Number(storedTotal);
        summary.total += total;
        summary.salable += salable;
        summary.expired += expired;
        summary.damaged += damaged;
        return summary;
      }, { total: 0, salable: 0, expired: 0, damaged: 0 });
    }

    function renderAdjustmentExpirationFields(row) {
      const field = row.querySelector(".adjustment-expiry-field");
      const reason = rowReason(row);
      const movement = movementForRow(row);
      const visible = movement > 0 &&
        (reason === "Receiving Correction" || reason === "Manual Correction");
      const dateInput = row.querySelector(".adjustment-expiry-date");
      const noExpiry = row.querySelector(".adjustment-no-expiry");
      const status = row.querySelector(".adjustment-expiry-status");
      if ((reason !== "Receiving Correction" && reason !== "Manual Correction") || movement <= 0) {
        noExpiry.checked = false;
        dateInput.value = "";
      }
      field.hidden = !visible;
      dateInput.disabled = noExpiry.checked;
      dateInput.required = visible && !noExpiry.checked;
      const dateIsPast = dateInput.value && isExpirationDateInPast(dateInput.value);
      status.hidden = !visible || !dateIsPast;
      status.textContent = dateIsPast
        ? "This batch will be recorded as expired and excluded from salable stock."
        : "";
    }

    async function loadReturnBatches() {
      const requestId = ++inventoryBatchesRequest;
      inventoryBatchesError = "";
      inventoryBatchesLoading = true;
      inventoryBatches = [];
      adjustmentRows().forEach(renderReturnBatchFields);
      try {
        const result = await window.SakamotoApi.getInventoryBatches();
        if (requestId !== inventoryBatchesRequest) return;
        inventoryBatchesLoading = false;
        inventoryBatches = (result.batches || []).filter(function (batch) {
          return batch && Number(batch.batchId) > 0 && Number(batch.stock) > 0;
        });
        adjustmentRows().forEach(renderReturnBatchFields);
        renderReview();
      } catch (error) {
        if (requestId !== inventoryBatchesRequest) return;
        inventoryBatchesLoading = false;
        inventoryBatchesError = error.message || "Unable to load inventory batches.";
        adjustmentRows().forEach(renderReturnBatchFields);
        renderReview();
      }
    }

    function renderReturnBatchFields(row) {
      const reason = rowReason(row);
      const isReturn = reason === "Return to Supplier";
      const conditionSelect = row.querySelector(".return-condition");
      const batchSelect = row.querySelector(".return-batch");
      conditionSelect.hidden = !isReturn;
      batchSelect.hidden = !isReturn;
      if (!isReturn) {
        row.dataset.batchId = "";
        batchSelect.value = "";
        row.querySelector(".adjustment-input").removeAttribute("max");
        return;
      }

      const condition = conditionSelect.value;
      const selectedStores = selectedBranchRecords();
      const product = selectedProduct(row);
      const previousBatchId = row.dataset.batchId || batchSelect.value;
      const matchingBatches = inventoryBatches.filter(function (batch) {
        if (!product || selectedStores.length !== 1) return false;
        if (Number(batch.productId) !== Number(product.id) || Number(batch.storeId) !== Number(selectedStores[0].id)) return false;
        if (String(batch.variantId || "") !== String(product.variantId || "")) return false;
        const stockCondition = String(batch.stockCondition || batch.stock_condition || "sellable").toLowerCase();
        if (condition === "Expired") return isExpiredBatch(batch) && stockCondition !== "damaged";
        if (condition === "Damaged") return stockCondition === "damaged";
        return false;
      });
      let placeholder = "Select a batch";
      if (inventoryBatchesLoading) placeholder = "Loading inventory batches...";
      else if (!condition) placeholder = "Select a return condition first";
      else if (!selectedStores.length) placeholder = "Select one branch";
      else if (selectedStores.length > 1) placeholder = "Return to Supplier requires one branch";
      else if (!product) placeholder = "Select an item first";
      else if (!matchingBatches.length) {
        placeholder = condition === "Expired"
          ? "No expired batches available for this item"
          : "No damaged batches available for this item";
      }
      const batchHeader = page.querySelector(".return-batch-header");
      batchHeader.textContent = "Batch / expiry and available quantity";
      batchSelect.innerHTML = '<option value="">' + escapeHtml(placeholder) + '</option>' + matchingBatches.map(function (batch) {
        const batchCondition = String(batch.stockCondition || batch.stock_condition || "sellable").toLowerCase();
        const expiry = batch.expirationDate
          ? "Expiry date " + batch.expirationDate
          : "No expiry date";
        const conditionLabel = batchCondition === "damaged"
          ? "Damaged"
          : isExpiredBatch(batch)
            ? "Expired"
            : "Salable";
        const source = batch.sourceName || batch.sourceReference || batch.sourceType || "Inventory";
        return '<option value="' + escapeHtml(batch.batchId) + '">' +
          escapeHtml(conditionLabel + " · " + expiry + " · Items " + batch.stock + " · " + source) + '</option>';
      }).join("");

      if (matchingBatches.some(function (batch) { return String(batch.batchId) === String(previousBatchId); })) {
        batchSelect.value = String(previousBatchId);
        row.dataset.batchId = String(previousBatchId);
      } else {
        batchSelect.value = "";
        row.dataset.batchId = "";
        const quantityInput = row.querySelector(".adjustment-input");
        quantityInput.removeAttribute("max");
        quantityInput.value = "0";
      }
      const selectedBatch = selectedReturnBatch(row);
      if (selectedBatch) row.querySelector(".adjustment-input").max = String(selectedBatch.stock);
    }

    function renderReturnColumns() {
      const rows = adjustmentRows();
      const hasReason = function (reason) {
        return rows.some(function (row) { return rowReason(row) === reason; });
      };
      const isReturn = hasReason("Return to Supplier");
      const batchMode = isReturn;
      const expiryMode = hasReason("Receiving Correction") || hasReason("Manual Correction");
      page.querySelector(".adjustment-expiry-header").hidden = !expiryMode;
      rows.forEach(function (row) {
        row.querySelector(".adjustment-expiry-cell").hidden = !expiryMode;
        row.querySelector(".return-condition-cell").hidden = !isReturn;
        row.querySelector(".return-batch-cell").hidden = !batchMode;
      });
      page.querySelector(".return-condition-header").hidden = !isReturn;
      page.querySelector(".return-batch-header").hidden = !batchMode;
      page.querySelector(".items-table").classList.toggle("supplier-return-mode", isReturn);
      page.querySelector(".items-table").classList.toggle("expiration-adjustment-mode", expiryMode);
      page.querySelector(".items-table").classList.toggle("batch-adjustment-mode", batchMode);
    }

    function selectedReturnBatch(row) {
      return inventoryBatches.find(function (batch) {
        return String(batch.batchId) === String(row.dataset.batchId || row.querySelector(".return-batch").value);
      }) || null;
    }

    function isExpiredBatch(batch) {
      return Boolean(batch && isExpirationDateInPast(batch.expirationDate));
    }

    function isExpirationDateInPast(expirationDate) {
      if (!expirationDate) return false;
      const today = new Date();
      const todayLocal = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
      ].join("-");
      return String(expirationDate).slice(0, 10) < todayLocal;
    }

    function updateRowStockAfter(row) {
      const salableStock = Number(row.dataset.salableStock || 0);
      const reason = rowReason(row);
      const quantity = Number(row.querySelector(".adjustment-input").value || 0);
      const stockAfter = calculateSalableStockAfter(salableStock, quantity, reason, row);
      const stockAfterCell = row.querySelector(".stock-after-cell");
      stockAfterCell.textContent = String(stockAfter);
      stockAfterCell.classList.toggle("cell-error", stockAfter < 0);
      const totalValueCell = row.querySelector(".total-value-cell");
      if (totalValueCell) {
        const valueImpact = movementForRow(row) * rowItemCost(row);
        totalValueCell.textContent = formatMoney(Math.abs(valueImpact));
        totalValueCell.classList.toggle("positive-value", valueImpact > 0);
        totalValueCell.classList.toggle("negative-value", valueImpact < 0);
      }
    }

    function renderReview() {
      const rows = adjustmentRows();
      rows.forEach(updateRowStockAfter);
      const chosenRows = rows.filter(function (row) {
        return selectedProduct(row);
      });
      const total = rows.reduce(function (sum, row) {
        return sum + movementForRow(row);
      }, 0);
      const selectedStores = selectedBranchRecords();
      totalItems.textContent = String(chosenRows.length);
      totalAdjustment.textContent = String(total);
      selectedBranch.textContent = selectedStores.length ? selectedStores.map(function (store) { return store.name; }).join(", ") : "No branch selected";
      const validationMessage = firstValidationMessage(false);
      if (validationMessage) setMessage(validationMessage, true);
      else if (products.length && branches.length) {
        if (rows.some(function (row) { return rowReason(row) === "Return to Supplier"; })) {
          setMessage("Select the return condition and batch, then enter the quantity to return.");
        } else if (rows.some(function (row) { return rowReason(row) === "Expired"; })) {
          setMessage("Enter the quantity to reclassify as expired; batches are allocated by earliest expiration date.");
        } else if (rows.some(function (row) { return rowReason(row) === "Manual Correction"; })) {
          setMessage("For Manual Correction, enter the actual salable stock count; the system calculates the adjustment.");
        } else {
          setMessage("Choose one branch, select an item, then enter the stock change.");
        }
      }
    }

    async function saveAdjustment() {
      const selectedStores = selectedBranchRecords();
      if (!selectedStores.length) return setMessage("Select a branch before saving.", true);
      if (selectedStores.length !== 1) return setMessage("Select exactly one branch for each stock adjustment.", true);

      const items = adjustmentRows().map(function (row) {
        const product = selectedProduct(row);
        if (!product) return null;
        const reason = rowReason(row);
        const quantity = Number(row.querySelector(".adjustment-input").value || 0);
        const movement = movementForRow(row);
        const inStock = Number(row.dataset.totalStock || 0);
        const stockAfter = calculateStockAfter(inStock, quantity, reason, Number(row.dataset.salableStock || 0));
        const branchExactStock = selectedStores.length === 1;
        const batch = reason === "Return to Supplier" ? selectedReturnBatch(row) : null;
        const positiveCorrection = movement > 0 &&
          (reason === "Receiving Correction" || reason === "Manual Correction");
        return {
          reason: reason,
          productId: product.id,
          product_id: product.id,
          item_id: product.id,
          variantId: product.variantId || null,
          variant_id: product.variantId || null,
          itemName: product.name,
          stockBefore: branchExactStock ? inStock : null,
          stock_before: branchExactStock ? inStock : null,
          salableStockBefore: branchExactStock ? Number(row.dataset.salableStock || 0) : null,
          salable_stock_before: branchExactStock ? Number(row.dataset.salableStock || 0) : null,
          adjustment: movement,
          quantityAdjustment: movement,
          quantity_adjustment: movement,
          batchId: batch ? batch.batchId : null,
          expirationDate: positiveCorrection ? row.querySelector(".adjustment-expiry-date").value || null : null,
          noExpiryDate: positiveCorrection ? row.querySelector(".adjustment-no-expiry").checked : false,
          returnCondition: reason === "Return to Supplier" ? row.querySelector(".return-condition").value : null,
          stockAfter: branchExactStock ? stockAfter : null,
          stock_after: branchExactStock ? stockAfter : null
        };
      }).filter(function (item) {
        return item && item.adjustment !== 0;
      });

      if (!items.length) return setMessage("Change at least one item's stock before saving.", true);
      const validationMessage = firstValidationMessage(true);
      if (validationMessage) return setMessage(validationMessage, true);

      setSaving(true);
      setMessage("Saving stock adjustment...");
      try {
        const result = await window.SakamotoApi.saveStockAdjustment({
          storeIds: selectedStores.map(function (store) { return store.id; }),
          store_ids: selectedStores.map(function (store) { return store.id; }),
          branch_ids: selectedStores.map(function (store) { return store.id; }),
          storeNames: selectedStores.map(function (store) { return store.name; }),
          store_names: selectedStores.map(function (store) { return store.name; }),
          notes: page.querySelector("#notes").value,
          createdAt: new Date().toISOString(),
          createdBy: currentUserName(),
          created_by: currentUserName(),
          items
        });
        setMessage((result && result.reference ? result.reference + " saved. " : "") + "Inventory stock and history were updated.");
        window.setTimeout(function () {
          window.location.href = listHref;
        }, 700);
      } catch (error) {
        setMessage(error.message || "Unable to save stock adjustment.", true);
      } finally {
        setSaving(false);
      }
    }

    function adjustmentRows() {
      return Array.from(itemsBody.querySelectorAll("tr")).filter(function (row) {
        return !row.classList.contains("empty-row");
      });
    }

    function calculateStockAfter(inStock, quantity, reason, salableStock) {
      if (reason === "Expired") return inStock;
      return inStock + movementForReason(reason, quantity, salableStock);
    }

    function calculateSalableStockAfter(salableStock, quantity, reason, row) {
      const movement = movementForReason(reason, quantity, salableStock);
      if (reason === "Return to Supplier") return salableStock;
      const positiveCorrection = movement > 0 &&
        (reason === "Receiving Correction" || reason === "Manual Correction");
      const expirationDate = row && row.querySelector(".adjustment-expiry-date").value;
      if (positiveCorrection && expirationDate && isExpirationDateInPast(expirationDate)) {
        return salableStock;
      }
      return salableStock + movement;
    }

    function movementForReason(reason, quantity, salableStock) {
      const amount = Number(quantity || 0);
      if (!reason || !Number.isFinite(amount)) return 0;
      if (reason === "Manual Correction") return amount - Number(salableStock || 0);
      if (isAutoDeductReason(reason)) {
        if (amount === 0) return 0;
        return -Math.abs(amount);
      }
      return amount;
    }

    function isAutoDeductReason(reason) {
      return reason === "Damage" || reason === "Expired" || reason === "Return to Supplier";
    }

    function firstValidationMessage(requireReady) {
      const selectedStores = selectedBranchRecords();
      const rows = adjustmentRows();
      const chosenRows = rows.filter(function (row) {
        return selectedProduct(row);
      });
      if (!chosenRows.length) return requireReady ? "Select at least one item before saving." : "";
      const reasons = chosenRows.map(rowReason);
      if (reasons.some(function (reason) { return !reason; })) {
        return "Select a reason for each item.";
      }
      if (reasons.includes("Return to Supplier") && selectedStores.length !== 1) {
        return "Return to Supplier requires exactly one branch.";
      }
      if (reasons.includes("Expired") && selectedStores.length !== 1) {
        return "Expired adjustments require exactly one branch.";
      }
      if (reasons.includes("Return to Supplier") && inventoryBatchesLoading) return "Loading inventory batches...";
      if (reasons.includes("Return to Supplier") && inventoryBatchesError) return inventoryBatchesError;
      const quantitiesByBatch = new Map();
      for (const row of rows) {
        const product = selectedProduct(row);
        if (!product) continue;
        const reason = rowReason(row);
        const itemName = product.name || "selected item";
        const inStock = Number(row.dataset.totalStock || 0);
        const quantityInput = row.querySelector(".adjustment-input");
        const quantity = Number(quantityInput.value || 0);
        const salableStock = Number(row.dataset.salableStock || 0);
        const stockAfter = calculateStockAfter(inStock, quantity, reason, salableStock);
        const movement = movementForRow(row);
        if (reason === "Return to Supplier") {
          const condition = row.querySelector(".return-condition").value;
          const batch = selectedReturnBatch(row);
          if (condition !== "Expired" && condition !== "Damaged") {
            return "Select whether " + itemName + " is expired or damaged.";
          }
          if (!batch) return "Select the batch being returned for " + itemName + ".";
          if (condition === "Expired" && !isExpiredBatch(batch)) {
            return "Select an expired batch for " + itemName + ".";
          }
          const batchQuantity = (quantitiesByBatch.get(String(batch.batchId)) || 0) + Math.abs(quantity);
          quantitiesByBatch.set(String(batch.batchId), batchQuantity);
          if (batchQuantity > Number(batch.stock)) {
            return "Return quantity exceeds the selected batch's available quantity for " + itemName + ".";
          }
        }
        if (!Number.isFinite(quantity)) return "Enter a valid quantity for " + itemName + ".";
        if (reason === "Manual Correction") {
          if (quantityInput.value.trim() === "") return "Enter the actual salable count for " + itemName + ".";
          if (quantity < 0) return "Actual salable count cannot be negative for " + itemName + ".";
        } else if (quantity === 0) {
          return "Enter a non-zero quantity adjustment for " + itemName + ".";
        }
        if ((reason === "Receiving Correction" || reason === "Manual Correction") && movement < 0 &&
            Math.abs(movement) > Number(row.dataset.salableStock || 0)) {
          return "Adjustment quantity is higher than salable stock for " + itemName + ".";
        }
        if (reason === "Expired" && Math.abs(movement) > Number(row.dataset.salableStock || 0)) {
          return "Expired quantity is higher than salable stock for " + itemName + ".";
        }
        if ((reason === "Receiving Correction" || reason === "Manual Correction") && movement > 0) {
          const expirationDate = row.querySelector(".adjustment-expiry-date").value;
          const noExpiryDate = row.querySelector(".adjustment-no-expiry").checked;
          if (!expirationDate && !noExpiryDate) {
            return "Enter an expiration date or select No expiry for " + itemName + ".";
          }
        }
        if (stockAfter < 0) {
          return "Stock After cannot be negative for " + itemName + ".";
        }
      }
      return "";
    }

    function findProduct(id, variantId) {
      return productsForSelectedStores().find(function (product) {
        return String(product.id) === String(id) &&
          String(product.variantId || "") === String(variantId || "");
      });
    }

    function selectedProduct(row) {
      const product = findProduct(row.dataset.productId, row.dataset.variantId);
      if (!product || !isProductAvailableForSelectedStores(product)) return null;
      return product;
    }

    function renderItemOptions() {
      if (!itemOptions) return;
      itemOptions.innerHTML = productsForSelectedStores().map(function (product) {
        const name = '<option value="' + escapeHtml(product.name) + '"></option>';
        const barcode = product.barcode ? '<option value="' + escapeHtml(product.barcode) + '">' + escapeHtml(product.name) + '</option>' : "";
        const productCode = product.productCode ? '<option value="' + escapeHtml(product.productCode) + '">' + escapeHtml(product.name) + '</option>' : "";
        return name + barcode + productCode;
      }).join("");
    }

    function renderItemSuggestions(row) {
      const input = row.querySelector(".item-search");
      if (!input || !selectedBranchRecords().length) return closeItemSuggestions();
      const query = normalizeSearch(input.value);
      const matches = productsForSelectedStores().filter(function (product) {
        if (!query) return true;
        return normalizeSearch(product.name).includes(query) ||
          normalizeSearch(product.barcode).includes(query) ||
          normalizeSearch(product.productCode).includes(query);
      }).slice(0, 8);
      if (!matches.length) return closeItemSuggestions();

      if (!activeSuggestion) {
        activeSuggestion = document.createElement("div");
        activeSuggestion.className = "transfer-item-suggestions";
        activeSuggestion.setAttribute("role", "listbox");
        document.body.appendChild(activeSuggestion);
      }
      activeSuggestionIndex = -1;
      activeSuggestion.innerHTML = matches.map(function (product, index) {
        return [
          '<button class="transfer-item-option" type="button" role="option" data-product-id="' + escapeHtml(product.id) + '" data-variant-id="' + escapeHtml(product.variantId || "") + '" data-index="' + escapeHtml(index) + '">',
            '<span class="transfer-item-option-name">' + escapeHtml(product.name || "Unnamed item") + '</span>',
            '<span class="transfer-item-option-barcode">' + escapeHtml(product.barcode || product.productCode || "No barcode") + '</span>',
          '</button>'
        ].join("");
      }).join("");
      activeSuggestion.querySelectorAll(".transfer-item-option").forEach(function (button) {
        button.addEventListener("mousedown", function (event) {
          event.preventDefault();
        });
        button.addEventListener("click", function () {
          const product = findProduct(button.dataset.productId, button.dataset.variantId);
          if (product) selectProduct(row, product);
        });
      });
      positionItemSuggestions(input);
    }

    function positionItemSuggestions(input) {
      if (!activeSuggestion || !input) return;
      const rect = input.getBoundingClientRect();
      activeSuggestion.style.left = rect.left + "px";
      activeSuggestion.style.top = (rect.bottom + 8) + "px";
      activeSuggestion.style.width = rect.width + "px";
    }

    function closeItemSuggestions() {
      if (activeSuggestion) activeSuggestion.remove();
      activeSuggestion = null;
      activeSuggestionIndex = -1;
    }

    function selectProduct(row, product) {
      row.dataset.productId = String(product.id);
      row.dataset.variantId = product.variantId ? String(product.variantId) : "";
      row.querySelector(".item-search").value = product.name || "";
      syncRowFromProduct(row);
      closeItemSuggestions();
      renderReview();
    }

    function handleItemSearchKeydown(event, row) {
      if (event.key === "Escape") {
        closeItemSuggestions();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (!activeSuggestion) renderItemSuggestions(row);
        const options = activeSuggestion ? Array.from(activeSuggestion.querySelectorAll(".transfer-item-option")) : [];
        if (!options.length) return;
        event.preventDefault();
        activeSuggestionIndex = event.key === "ArrowDown"
          ? Math.min(activeSuggestionIndex + 1, options.length - 1)
          : Math.max(activeSuggestionIndex - 1, 0);
        options.forEach(function (option, index) {
          option.classList.toggle("is-active", index === activeSuggestionIndex);
        });
        options[activeSuggestionIndex].scrollIntoView({ block: "nearest" });
        return;
      }
      if (event.key !== "Enter") return;
      event.preventDefault();
      const activeOption = activeSuggestion && activeSuggestion.querySelector(".transfer-item-option.is-active");
      if (activeOption) {
        const product = findProduct(activeOption.dataset.productId, activeOption.dataset.variantId);
        if (product) return selectProduct(row, product);
      }
      selectProductFromSearch(row, true);
      closeItemSuggestions();
      renderReview();
    }

    function selectProductFromSearch(row, normalizeValue) {
      const input = row.querySelector(".item-search");
      const product = findProductBySearch(input.value);
      row.dataset.productId = product ? String(product.id) : "";
      row.dataset.variantId = product && product.variantId ? String(product.variantId) : "";
      if (product && normalizeValue) input.value = product.name;
      syncRowFromProduct(row);
      return product;
    }

    function findProductBySearch(value) {
      const query = normalizeSearch(value);
      if (!query) return null;
      return productsForSelectedStores().find(function (product) {
        return normalizeSearch(product.name) === query ||
          normalizeSearch(product.barcode) === query ||
          normalizeSearch(product.productCode) === query;
      }) || null;
    }

    function productsForSelectedStores() {
      const selectedStores = selectedBranchRecords();
      if (!selectedStores.length) return [];
      const selectedIds = selectedStores.map(function (store) {
        return Number(store.id);
      }).filter(Boolean);
      return products.reduce(function (items, product) {
        const variants = Array.isArray(product.variants) ? product.variants : [];
        if (product.hasVariants && variants.length) {
          variants.forEach(function (variant) {
            const entry = Object.assign({}, product, {
              variantId: variant.id,
              variantName: variant.name,
              variantStocks: variant.stocks || {},
              variantStoreStocks: variant.storeStocks || [],
              name: product.name + " - " + variant.name,
              barcode: variant.barcode || "",
              productCode: ""
            });
            if (selectedIds.every(function (storeId) { return productAvailableInBranch(entry, storeId); })) items.push(entry);
          });
        } else if (selectedIds.some(function (storeId) { return productAvailableInBranch(product, storeId); })) {
          items.push(product);
        }
        return items;
      }, []);
    }

    function isProductAvailableForSelectedStores(product) {
      return productsForSelectedStores().some(function (item) {
        return String(item.id) === String(product.id) &&
          String(item.variantId || "") === String(product.variantId || "");
      });
    }

    function productAvailableInBranch(product, storeId) {
      if (product && product.variantId) {
        const variantStocks = Array.isArray(product.variantStoreStocks) ? product.variantStoreStocks : [];
        const branchStock = variantStocks.find(function (stock) {
          return Number(stock.storeId || stock.store_id) === Number(storeId);
        });
        return Boolean(branchStock) && branchStock.isAvailable !== false &&
          branchStock.isAvailable !== 0 && branchStock.isAvailable !== "0" &&
          String(branchStock.isAvailable).toLowerCase() !== "false";
      }
      const stocks = Array.isArray(product && product.storeStocks) ? product.storeStocks : [];
      if (stocks.some(function (entry) {
        return Number(entry.storeId || entry.store_id) === Number(storeId);
      })) return true;
      if ((product.storeIds || product.store_ids || []).some(function (id) {
        return Number(id) === Number(storeId);
      })) return true;
      const availableAllStores = product && (
        product.availableAllStores === true || product.availableAllStores === 1 ||
        product.availableAllStores === "1" || String(product.availableAllStores).toLowerCase() === "true"
      );
      return Boolean(availableAllStores);
    }

    function normalizeSearch(value) {
      return String(value || "").trim().toLowerCase();
    }

    function displayCost(product) {
      const selectedStores = selectedBranchRecords();
      let latestBranchCost = null;
      if (selectedStores.length === 1) {
        const storeId = String(selectedStores[0].id);
        const stocks = Array.isArray(product.storeStocks) ? product.storeStocks : [];
        const stock = stocks.find(function (entry) {
          return String(entry.storeId || entry.store_id) === storeId;
        });
        const branchCost = positiveCost(stock && (stock.defaultPurchaseCost ?? stock.default_purchase_cost));
        if (branchCost !== null) return branchCost;
        latestBranchCost = positiveCost(stock && (stock.latestInventoryCost ?? stock.latest_inventory_cost));
      }
      return positiveCost(product.defaultPurchaseCost ?? product.default_purchase_cost) ??
        positiveCost(product.cost) ??
        latestBranchCost ??
        positiveCost(product.latestInventoryCost ?? product.latest_inventory_cost) ??
        positiveCost(product.effectiveCost ?? product.effective_cost) ??
        0;
    }

    function setRowItemCost(row, cost) {
      const safeCost = positiveCost(cost) ?? 0;
      row.dataset.itemCost = String(safeCost);
      const costDisplay = row.querySelector("[data-item-cost]");
      if (costDisplay) costDisplay.textContent = formatMoney(safeCost);
    }

    function rowItemCost(row) {
      return Number(row && row.dataset.itemCost || 0) || 0;
    }

    function positiveCost(value) {
      const number = Number(value);
      return Number.isFinite(number) && number > 0 ? number : null;
    }

    function setSaving(isSaving) {
      page.querySelectorAll(".save-adjustment-button").forEach(function (button) {
        button.disabled = isSaving;
        button.textContent = isSaving ? "Saving..." : button.dataset.defaultLabel || "Save Adjustment";
      });
    }

    function setMessage(message, isError) {
      messageLine.textContent = message;
      messageLine.classList.toggle("error", Boolean(isError));
    }

    function formatMoney(value) {
      const number = Number(value || 0);
      return "PHP " + Math.abs(Number.isFinite(number) ? number : 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function uniqueStoresById(items) {
      const seen = new Set();
      return (items || []).filter(function (store) {
        const id = Number(store.id || 0);
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    }

    function selectedBranchRecords() {
      return branches.filter(function (store) {
        return store.selected;
      });
    }

    function updateStoreToggle() {
      const selectedStores = selectedBranchRecords();
      if (!selectedStores.length) {
        branchToggle.textContent = branches.length ? "Select a branch" : "No branches available";
        return;
      }
      branchToggle.textContent = selectedStores[0].name;
    }

    function currentUserName() {
      try {
        const user = JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null");
        return user && (user.fullName || user.full_name || user.username) || "";
      } catch (error) {
        return "";
      }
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

  function addStockAdjustmentStyles() {
    if (document.querySelector("#stock-adjustment-page-styles")) return;
    const style = document.createElement("style");
    style.id = "stock-adjustment-page-styles";
    style.textContent = `
      .stock-adjustment-page {
        width: 100%;
        display: grid;
        gap: 16px;
        min-width: 0;
      }

      .page-topbar {
        min-height: 48px;
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
        flex-wrap: wrap;
      }

      .page-title {
        display: grid;
        gap: 4px;
        min-width: 0;
      }

      .page-title h1 {
        margin: 0;
        color: #111827;
        font-size: 1.25rem;
        font-weight: 750;
        letter-spacing: 0;
      }

      .page-title span {
        color: #5f6874;
        font-size: 0.9rem;
        font-weight: 600;
        line-height: 1.4;
      }

      .topbar-actions,
      .bottom-actions,
      .form-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 10px;
        flex-wrap: wrap;
      }

      .form-actions {
        width: 100%;
        padding-top: 2px;
      }

      .form-card {
        background: #ffffff;
        border: 1px solid #dde1e6;
        border-radius: 7px;
        box-shadow: none;
        padding: 20px;
        display: grid;
        gap: 18px;
        min-width: 0;
      }

      .section-heading {
        display: grid;
        gap: 4px;
        padding-bottom: 12px;
        border-bottom: 1px solid #edf0f3;
      }

      .section-heading-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }

      .branch-selection-grid {
        grid-template-columns: minmax(240px, 480px);
      }

      .section-heading h2 {
        margin: 0;
        color: #20242a;
        font-size: 1rem;
        font-weight: 750;
        letter-spacing: 0;
      }

      .form-grid {
        display: grid;
        gap: 16px;
        align-items: start;
      }

      .two-column {
        grid-template-columns: minmax(0, 1fr) minmax(240px, 0.48fr);
      }

      .field {
        min-width: 0;
        display: grid;
        gap: 7px;
      }

      .field label {
        color: #475467;
        font-size: 0.78rem;
        font-weight: 750;
      }

      .field input,
      .field textarea,
      .field select,
      .table-control,
      .branch-picker-toggle,
      .branch-search {
        width: 100%;
        min-height: 40px;
        border: 1px solid #d8dde3;
        border-radius: 5px;
        background: #ffffff;
        color: #111827;
        font: inherit;
        font-size: 0.92rem;
        font-weight: 600;
        outline: 0;
        padding: 8px 10px;
        min-width: 0;
      }

      .branch-picker {
        position: relative;
        min-width: 0;
      }

      .branch-picker-toggle {
        cursor: pointer;
        text-align: left;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .branch-picker.single-branch .branch-picker-toggle {
        cursor: default;
      }

      .branch-picker.single-branch .branch-picker-toggle::after {
        display: none;
      }

      .branch-picker-toggle::after {
        content: "";
        width: 7px;
        height: 7px;
        border-right: 2px solid #667085;
        border-bottom: 2px solid #667085;
        transform: rotate(45deg);
        margin-left: 10px;
      }

      .branch-picker-menu {
        position: absolute;
        z-index: 20;
        top: calc(100% + 6px);
        left: 0;
        right: 0;
        border: 1px solid #d8dde3;
        border-radius: 6px;
        background: #ffffff;
        box-shadow: 0 8px 18px rgba(16, 24, 40, 0.12);
        padding: 10px;
        display: grid;
        gap: 8px;
      }

      .branch-options {
        max-height: 190px;
        overflow-y: auto;
        display: grid;
        gap: 4px;
      }

      .branch-option {
        min-height: 34px;
        display: flex;
        align-items: center;
        gap: 9px;
        color: #20242a;
        font-size: 0.9rem;
        font-weight: 650;
        padding: 6px 8px;
        border-radius: 5px;
        cursor: pointer;
      }

      .branch-option:hover {
        background: #FFF1F3;
      }

      .branch-option input {
        width: 15px;
        height: 15px;
        min-height: 0;
        padding: 0;
        accent-color: #20242a;
      }

      .branch-empty {
        color: #667085;
        font-size: 0.88rem;
        font-weight: 650;
        padding: 8px;
      }

      .field textarea {
        min-height: 88px;
        resize: vertical;
        line-height: 1.45;
      }

      .field input:focus,
      .field textarea:focus,
      .field select:focus,
      .table-control:focus {
        border-color: #20242a;
        box-shadow: 0 0 0 2px rgba(32, 36, 42, 0.08);
      }

      .secondary-button,
      .primary-button {
        min-height: 40px;
        border: 1px solid #d8dde3;
        border-radius: 5px;
        background: #ffffff;
        color: #20242a;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        font: inherit;
        font-size: 0.88rem;
        font-weight: 750;
        padding: 0 14px;
      }

      .primary-button {
        background: #20242a;
        border-color: #20242a;
        color: #ffffff;
      }

      .secondary-button:hover {
        background: #FFF1F3;
      }

      .primary-button:hover {
        background: #111827;
      }

      .primary-button:disabled {
        opacity: 0.7;
        cursor: wait;
      }

      .secondary-button:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      .table-wrap {
        width: 100%;
        max-width: 100%;
        overflow-x: auto;
        padding-bottom: 6px;
        scrollbar-width: thin;
      }

      .items-table {
        width: max-content;
        min-width: 1200px;
        table-layout: fixed;
        border-collapse: collapse;
      }

      .items-table.expiration-adjustment-mode {
        width: max-content;
        min-width: 1385px;
        table-layout: fixed;
      }

      .items-table.batch-adjustment-mode {
        min-width: 1535px;
      }

      .items-table.expiration-adjustment-mode.batch-adjustment-mode {
        min-width: 1720px;
      }

      .items-table th,
      .items-table td {
        box-sizing: border-box;
      }

      .items-table th:nth-child(1),
      .items-table td:nth-child(1) {
        width: 250px;
        min-width: 250px;
        max-width: 250px;
      }

      .items-table th:nth-child(2),
      .items-table td:nth-child(2) {
        width: 190px;
        min-width: 190px;
        max-width: 190px;
      }

      .items-table th:nth-child(3),
      .items-table td:nth-child(3) {
        width: 185px;
        min-width: 185px;
        max-width: 185px;
      }

      .items-table th:nth-child(4),
      .items-table td:nth-child(4) {
        width: 170px;
        min-width: 170px;
        max-width: 170px;
      }

      .items-table th:nth-child(5),
      .items-table td:nth-child(5) {
        width: 330px;
        min-width: 330px;
        max-width: 330px;
      }

      .items-table th:nth-child(6),
      .items-table td:nth-child(6) {
        width: 120px;
        min-width: 120px;
        max-width: 120px;
      }

      .items-table th:nth-child(7),
      .items-table td:nth-child(7) {
        width: 155px;
        min-width: 155px;
        max-width: 155px;
      }

      .items-table th:nth-child(8),
      .items-table td:nth-child(8) {
        width: 110px;
        min-width: 110px;
        max-width: 110px;
      }

      .items-table th:nth-child(9),
      .items-table td:nth-child(9) {
        width: 120px;
        min-width: 120px;
        max-width: 120px;
      }

      .items-table th:nth-child(10),
      .items-table td:nth-child(10) {
        width: 160px;
        min-width: 160px;
        max-width: 160px;
      }

      .items-table th:nth-child(11),
      .items-table td:nth-child(11) {
        width: 95px;
        min-width: 95px;
        max-width: 95px;
      }

      .items-table th,
      .items-table td {
        border-bottom: 1px solid #edf0f3;
        padding: 12px;
        text-align: left;
        vertical-align: top;
      }

      .items-table th {
        color: #4b5563;
        background: #ffffff;
        font-size: 0.8rem;
        font-weight: 750;
        white-space: nowrap;
        overflow-wrap: normal;
        word-break: normal;
      }

      .items-table td {
        color: #111827;
        font-size: 0.9rem;
        font-weight: 650;
      }

      .items-table .return-condition-cell select,
      .items-table .return-batch-cell select {
        width: 100%;
        min-width: 150px;
      }

      .items-table .return-batch-cell select {
        min-width: 300px;
      }

      .items-table .return-batch-header {
        min-width: 300px;
        text-align: left !important;
        white-space: nowrap;
      }

      .items-table .return-batch-cell {
        padding-left: 48px;
        text-align: left !important;
      }

      .items-table .return-batch-header {
        padding-left: 48px;
      }

      .items-table .return-condition-header,
      .items-table .return-condition-cell {
        padding-left: 36px;
        text-align: left !important;
      }

      .items-table .table-control {
        box-sizing: border-box;
        height: 36px;
        min-height: 36px;
      }

      .items-table .item-reason-cell select {
        width: 100%;
        min-width: 0;
      }

      .items-table th:nth-child(2),
      .items-table td.item-reason-cell {
        text-align: center;
      }

      .items-table .adjustment-input {
        width: 110px;
        max-width: 100%;
        text-align: center;
      }

      .items-table .in-stock-cell,
      .items-table .total-value-cell,
      .items-table .stock-after-cell,
      .items-table td[data-label="Item Cost"] {
        line-height: 36px;
        white-space: nowrap;
      }

      .items-table td.in-stock-cell,
      .items-table td.stock-after-cell {
        text-align: center !important;
      }

      .items-table .adjustment-expiry-header,
      .items-table .adjustment-expiry-cell {
        min-width: 165px;
        text-align: left !important;
      }

      .items-table th:nth-child(n+2):not(:last-child),
      .items-table td:nth-child(n+2):not(:last-child):not(.item-reason-cell) {
        text-align: right;
      }

      .items-table th:nth-child(2),
      .items-table td.item-reason-cell {
        text-align: center !important;
      }

      .items-table .secondary-button {
        height: 36px;
        min-height: 34px;
      }

      .item-selection-cell {
        position: relative;
      }

      .item-selection-cell .stock-breakdown {
        margin-top: 5px;
        color: #555555;
        font-size: 0.78rem;
        font-weight: 500;
      }

      .item-selection-cell .stock-breakdown[hidden] {
        display: none;
      }

      .adjustment-expiry-cell .adjustment-expiry-field {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }

      .adjustment-expiry-cell .adjustment-no-expiry-label {
        display: flex;
        align-items: center;
        gap: 6px;
        color: #333333;
        font-size: 0.78rem;
        font-weight: 600;
      }

      .adjustment-expiry-cell .adjustment-expiry-date {
        width: 160px;
        min-width: 160px;
      }

      .adjustment-expiry-cell .adjustment-no-expiry {
        width: 15px;
        height: 15px;
        min-height: 0;
        padding: 0;
        accent-color: #20242a;
      }

      .adjustment-expiry-cell .adjustment-expiry-status {
        flex-basis: 100%;
        color: #b42318;
        font-size: 0.76rem;
        font-weight: 600;
      }

      .adjustment-expiry-cell .adjustment-expiry-field[hidden] {
        display: none;
      }

      .transfer-item-suggestions {
        position: fixed;
        z-index: 50000;
        max-height: 300px;
        overflow-y: auto;
        border: 1px solid #d8dde3;
        border-radius: 5px;
        background: #ffffff;
        box-shadow: 0 8px 18px rgba(17, 24, 39, 0.12);
        padding: 4px;
      }

      .transfer-item-option {
        width: 100%;
        border: 0;
        border-radius: 4px;
        background: #ffffff;
        color: #111827;
        cursor: pointer;
        display: grid;
        gap: 3px;
        padding: 9px 10px;
        text-align: left;
      }

      .transfer-item-option:hover,
      .transfer-item-option.is-active {
        background: #f5f6f8;
      }

      .transfer-item-option-name {
        color: #111827;
        font-size: 0.9rem;
        font-weight: 750;
        line-height: 1.25;
      }

      .transfer-item-option-barcode {
        color: #667085;
        font-size: 0.76rem;
        font-weight: 600;
        line-height: 1.2;
      }

      .empty-row td {
        color: #667085;
        font-weight: 650;
        text-align: center !important;
      }

      .review-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
      }

      .review-grid div {
        border: 1px solid #edf0f3;
        border-radius: 6px;
        background: #fafbfc;
        padding: 14px;
        display: grid;
        gap: 6px;
        min-width: 0;
      }

      .review-grid span {
        color: #667085;
        font-size: 0.78rem;
        font-weight: 700;
      }

      .review-grid strong {
        color: #111827;
        font-size: 1rem;
        font-weight: 750;
        overflow-wrap: anywhere;
      }

      .message-line {
        min-height: 38px;
        border: 1px solid #edf0f3;
        border-radius: 6px;
        background: #fafbfc;
        color: #475467;
        display: flex;
        align-items: center;
        padding: 10px 12px;
        font-size: 0.88rem;
        font-weight: 650;
        line-height: 1.4;
      }

      .message-line.error {
        border-color: #f2b8b5;
        background: #fff7f7;
        color: #9f1d1d;
      }

      .stock-adjustment-batch-notice {
        margin: 0;
        color: #694c0b;
        font-size: 0.8rem;
        line-height: 1.45;
      }

      .cell-error {
        color: #9f1d1d !important;
        font-weight: 800 !important;
      }

      .system-item-cost {
        color: #111827;
        display: inline-flex;
        align-items: center;
        justify-content: flex-end;
        min-height: 34px;
        width: 100%;
        font-size: 0.9rem;
        font-weight: 750;
        white-space: nowrap;
      }

      .positive-value {
        color: #166534 !important;
        font-weight: 750 !important;
      }

      .negative-value {
        color: #9f1d1d !important;
        font-weight: 750 !important;
      }

      @media (max-width: 980px) {
        .stock-adjustment-page {
          width: 100%;
        }

        .page-topbar {
          align-items: stretch;
        }

        .topbar-actions {
          justify-content: flex-start;
        }

        .two-column,
        .review-grid {
          grid-template-columns: 1fr;
        }
      }

      @media (max-width: 760px) {
        .page-topbar,
        .topbar-actions,
        .bottom-actions,
        .form-actions {
          align-items: stretch;
          flex-direction: column;
        }

        .secondary-button,
        .primary-button,
        .topbar-actions,
        .bottom-actions,
        .form-actions {
          width: 100%;
        }

        .form-card {
          padding: 16px;
        }

      }
      .owner-page .stock-adjustment-page,
      .manager-page .stock-adjustment-page {
        width: 100% !important;
        max-width: 100% !important;
        margin-top: 24px !important;
        gap: 12px !important;
        font-family: Arial, Helvetica, sans-serif !important;
      }

      .owner-page .page-topbar,
      .manager-page .page-topbar {
        min-height: 0 !important;
        align-items: center !important;
        padding-bottom: 4px !important;
      }

      .owner-page .page-title h1,
      .manager-page .page-title h1 {
        color: #222222 !important;
        font-size: 1.15rem !important;
        font-weight: 700 !important;
      }

      .owner-page .form-card,
      .manager-page .form-card {
        border: 1px solid #cccccc !important;
        border-radius: 2px !important;
        box-shadow: none !important;
        background: #ffffff !important;
        padding: 14px !important;
        gap: 12px !important;
      }

      .owner-page .section-heading,
      .manager-page .section-heading {
        padding-bottom: 6px !important;
        border-bottom: 1px solid #dddddd !important;
      }

      .owner-page .section-heading h2,
      .manager-page .section-heading h2 {
        color: #222222 !important;
        font-size: 0.95rem !important;
        font-weight: 700 !important;
      }

      .owner-page .form-grid,
      .manager-page .form-grid {
        gap: 10px !important;
      }

      .owner-page .two-column,
      .manager-page .two-column {
        grid-template-columns: 1fr 1fr !important;
      }

      .owner-page .field,
      .manager-page .field {
        gap: 5px !important;
      }

      .owner-page .field label,
      .manager-page .field label {
        color: #333333 !important;
        font-size: 0.82rem !important;
        font-weight: 600 !important;
      }

      .owner-page .field input,
      .owner-page .field textarea,
      .owner-page .field select,
      .owner-page .table-control,
      .owner-page .branch-picker-toggle,
      .owner-page .branch-search,
      .manager-page .field input,
      .manager-page .field textarea,
      .manager-page .field select,
      .manager-page .table-control,
      .manager-page .branch-picker-toggle,
      .manager-page .branch-search {
        min-height: 34px !important;
        border: 1px solid #bbbbbb !important;
        border-radius: 2px !important;
        box-shadow: none !important;
        padding: 6px 8px !important;
        color: #222222 !important;
        font-size: 0.9rem !important;
        font-weight: 400 !important;
        background: #ffffff !important;
      }

      .owner-page .field textarea,
      .manager-page .field textarea {
        min-height: 70px !important;
      }

      .owner-page .field input:focus,
      .owner-page .field textarea:focus,
      .owner-page .field select:focus,
      .owner-page .table-control:focus,
      .owner-page .branch-search:focus,
      .manager-page .field input:focus,
      .manager-page .field textarea:focus,
      .manager-page .field select:focus,
      .manager-page .table-control:focus,
      .manager-page .branch-search:focus {
        border-color: #555555 !important;
        outline: 1px solid #555555 !important;
        box-shadow: none !important;
      }

      .owner-page .items-table .table-control,
      .manager-page .items-table .table-control {
        box-sizing: border-box !important;
        height: 36px !important;
        min-height: 36px !important;
      }

      .owner-page .items-table .item-reason-cell select,
      .manager-page .items-table .item-reason-cell select {
        display: block !important;
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
        margin: 0 auto !important;
        text-align: center !important;
      }

      .owner-page .items-table .return-condition-cell select,
      .owner-page .items-table .return-batch-cell select,
      .manager-page .items-table .return-condition-cell select,
      .manager-page .items-table .return-batch-cell select {
        appearance: none !important;
        -webkit-appearance: none !important;
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='m2 4 4 4 4-4' fill='none' stroke='%23222222' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") !important;
        background-repeat: no-repeat !important;
        background-position: right 12px center !important;
        background-size: 12px 12px !important;
        padding-right: 32px !important;
      }

      .owner-page .items-table .adjustment-input,
      .manager-page .items-table .adjustment-input {
        width: 110px !important;
        max-width: 110px !important;
        text-align: center !important;
      }

      .owner-page .items-table .return-batch-cell select,
      .manager-page .items-table .return-batch-cell select {
        min-width: 300px !important;
      }

      .owner-page .items-table .return-batch-header,
      .manager-page .items-table .return-batch-header {
        min-width: 300px !important;
        text-align: left !important;
      }

      .owner-page .items-table .return-batch-cell,
      .manager-page .items-table .return-batch-cell {
        padding-left: 48px !important;
        text-align: left !important;
      }

      .owner-page .items-table .return-batch-header,
      .manager-page .items-table .return-batch-header {
        padding-left: 48px !important;
      }

      .owner-page .items-table .return-condition-header,
      .manager-page .items-table .return-condition-header,
      .owner-page .items-table .return-condition-cell,
      .manager-page .items-table .return-condition-cell {
        padding-left: 36px !important;
        text-align: left !important;
      }

      .owner-page .items-table th,
      .owner-page .items-table td,
      .manager-page .items-table th,
      .manager-page .items-table td {
        vertical-align: top !important;
      }

      .owner-page .items-table .in-stock-cell,
      .owner-page .items-table .total-value-cell,
      .owner-page .items-table .stock-after-cell,
      .owner-page .items-table td[data-label="Item Cost"],
      .manager-page .items-table .in-stock-cell,
      .manager-page .items-table .total-value-cell,
      .manager-page .items-table .stock-after-cell,
      .manager-page .items-table td[data-label="Item Cost"] {
        line-height: 36px !important;
        white-space: nowrap !important;
      }

      .owner-page .items-table td.in-stock-cell,
      .owner-page .items-table td.stock-after-cell,
      .manager-page .items-table td.in-stock-cell,
      .manager-page .items-table td.stock-after-cell {
        text-align: center !important;
      }

      .owner-page .items-table .secondary-button,
      .manager-page .items-table .secondary-button {
        height: 36px !important;
        min-height: 36px !important;
      }

      .owner-page .primary-button,
      .owner-page .secondary-button,
      .manager-page .primary-button,
      .manager-page .secondary-button {
        min-height: 34px !important;
        border-radius: 2px !important;
        box-shadow: none !important;
        padding: 0 12px !important;
        font-size: 0.86rem !important;
        font-weight: 600 !important;
        transition: none !important;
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

      .owner-page .branch-picker-menu,
      .manager-page .branch-picker-menu {
        border: 1px solid #cccccc !important;
        border-radius: 2px !important;
        box-shadow: none !important;
        padding: 8px !important;
        background: #ffffff !important;
      }

      .owner-page .branch-option,
      .manager-page .branch-option {
        min-height: 32px !important;
        border-radius: 2px !important;
        color: #222222 !important;
        font-size: 0.86rem !important;
        font-weight: 400 !important;
        padding: 6px 8px !important;
      }

      .owner-page .branch-option:hover,
      .manager-page .branch-option:hover {
        background: #eeeeee !important;
      }

      .owner-page .table-wrap,
      .manager-page .table-wrap {
        padding-bottom: 0 !important;
        scrollbar-width: auto !important;
      }

      .owner-page .items-table,
      .manager-page .items-table {
        min-width: 1200px !important;
      }

      .owner-page .items-table.supplier-return-mode,
      .manager-page .items-table.supplier-return-mode {
        width: max-content !important;
        min-width: 1645px !important;
        table-layout: fixed !important;
      }

      .owner-page .items-table.supplier-return-mode th,
      .manager-page .items-table.supplier-return-mode th {
        white-space: nowrap !important;
        overflow-wrap: normal !important;
        word-break: normal !important;
      }

      .owner-page .items-table.supplier-return-mode th:first-child,
      .owner-page .items-table.supplier-return-mode td:first-child,
      .manager-page .items-table.supplier-return-mode th:first-child,
      .manager-page .items-table.supplier-return-mode td:first-child {
        width: 220px !important;
        min-width: 220px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(3),
      .owner-page .items-table.supplier-return-mode td:nth-child(3),
      .manager-page .items-table.supplier-return-mode th:nth-child(3),
      .manager-page .items-table.supplier-return-mode td:nth-child(3) {
        width: 220px !important;
        min-width: 220px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(4),
      .owner-page .items-table.supplier-return-mode td:nth-child(4),
      .manager-page .items-table.supplier-return-mode th:nth-child(4),
      .manager-page .items-table.supplier-return-mode td:nth-child(4) {
        width: 390px !important;
        min-width: 390px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(5),
      .owner-page .items-table.supplier-return-mode td:nth-child(5),
      .manager-page .items-table.supplier-return-mode th:nth-child(5),
      .manager-page .items-table.supplier-return-mode td:nth-child(5) {
        width: 130px !important;
        min-width: 130px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(6),
      .owner-page .items-table.supplier-return-mode td:nth-child(6),
      .manager-page .items-table.supplier-return-mode th:nth-child(6),
      .manager-page .items-table.supplier-return-mode td:nth-child(6) {
        width: 160px !important;
        min-width: 160px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(7),
      .owner-page .items-table.supplier-return-mode td:nth-child(7),
      .manager-page .items-table.supplier-return-mode th:nth-child(7),
      .manager-page .items-table.supplier-return-mode td:nth-child(7) {
        width: 130px !important;
        min-width: 130px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(8),
      .owner-page .items-table.supplier-return-mode td:nth-child(8),
      .manager-page .items-table.supplier-return-mode th:nth-child(8),
      .manager-page .items-table.supplier-return-mode td:nth-child(8) {
        width: 130px !important;
        min-width: 130px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(9),
      .owner-page .items-table.supplier-return-mode td:nth-child(9),
      .manager-page .items-table.supplier-return-mode th:nth-child(9),
      .manager-page .items-table.supplier-return-mode td:nth-child(9) {
        width: 150px !important;
        min-width: 150px !important;
      }

      .owner-page .items-table.supplier-return-mode th:nth-child(10),
      .owner-page .items-table.supplier-return-mode td:nth-child(10),
      .manager-page .items-table.supplier-return-mode th:nth-child(10),
      .manager-page .items-table.supplier-return-mode td:nth-child(10) {
        width: 115px !important;
        min-width: 115px !important;
      }

      .owner-page .items-table th,
      .owner-page .items-table td,
      .manager-page .items-table th,
      .manager-page .items-table td {
        padding: 10px 12px !important;
        border-bottom: 1px solid #dddddd !important;
        color: #222222 !important;
        font-size: 0.86rem !important;
        font-weight: 400 !important;
      }

      .owner-page .items-table th,
      .manager-page .items-table th {
        background: #eeeeee !important;
        font-weight: 700 !important;
        white-space: nowrap !important;
        overflow-wrap: normal !important;
        word-break: normal !important;
      }

      .owner-page .transfer-item-suggestions,
      .manager-page .transfer-item-suggestions {
        border: 1px solid #d1d5db !important;
        border-radius: 2px !important;
        background: #ffffff !important;
        box-shadow: 0 6px 14px rgba(0, 0, 0, 0.14) !important;
        padding: 4px !important;
      }

      .owner-page .transfer-item-option,
      .manager-page .transfer-item-option {
        border-radius: 2px !important;
        padding: 9px 10px !important;
        font-family: Arial, Helvetica, sans-serif !important;
      }

      .owner-page .transfer-item-option-name,
      .manager-page .transfer-item-option-name {
        color: #222222 !important;
        font-size: 0.88rem !important;
        font-weight: 600 !important;
      }

      .owner-page .transfer-item-option-barcode,
      .manager-page .transfer-item-option-barcode {
        color: #667085 !important;
        font-size: 0.78rem !important;
        font-weight: 400 !important;
      }

      .owner-page .system-item-cost,
      .manager-page .system-item-cost {
        color: #222222 !important;
        font-size: 0.86rem !important;
        font-weight: 600 !important;
      }

      .owner-page .review-grid,
      .manager-page .review-grid {
        gap: 10px !important;
      }

      .owner-page .review-grid div,
      .manager-page .review-grid div {
        border: 1px solid #dddddd !important;
        border-radius: 2px !important;
        background: #fafafa !important;
        padding: 10px !important;
      }

      .owner-page .review-grid span,
      .manager-page .review-grid span {
        color: #555555 !important;
        font-size: 0.8rem !important;
        font-weight: 400 !important;
      }

      .owner-page .review-grid strong,
      .manager-page .review-grid strong {
        color: #222222 !important;
        font-size: 0.95rem !important;
        font-weight: 600 !important;
      }

      .owner-page .message-line,
      .manager-page .message-line {
        min-height: 34px !important;
        border: 1px solid #dddddd !important;
        border-radius: 2px !important;
        background: #fafafa !important;
        color: #333333 !important;
        padding: 8px 10px !important;
        font-size: 0.84rem !important;
        font-weight: 400 !important;
      }

      .owner-page .message-line.error,
      .manager-page .message-line.error {
        border-color: #cc9999 !important;
        background: #fff7f7 !important;
        color: #9b1c1c !important;
      }

      .owner-page .stock-adjustment-page .form-actions,
      .manager-page .stock-adjustment-page .form-actions {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 10px !important;
        flex-direction: row !important;
        flex-wrap: wrap !important;
        width: 100% !important;
        padding-top: 2px !important;
      }

      @media (max-width: 1199px) {
        .owner-page .stock-adjustment-page,
        .manager-page .stock-adjustment-page {
          width: 100% !important;
        }
      }

      @media (max-width: 900px) {
        .owner-page .page-topbar,
        .manager-page .page-topbar {
          align-items: flex-start !important;
        }

        .owner-page .two-column,
        .manager-page .two-column,
        .owner-page .review-grid,
        .manager-page .review-grid {
          grid-template-columns: 1fr !important;
        }
      }

      @media (max-width: 640px) {
        .owner-page,
        .manager-page {
          padding-left: 10px !important;
          padding-right: 10px !important;
        }

        .owner-page .stock-adjustment-page,
        .manager-page .stock-adjustment-page {
          margin-top: 14px !important;
        }

        .owner-page .page-topbar,
        .manager-page .page-topbar,
        .owner-page .topbar-actions,
        .manager-page .topbar-actions,
        .owner-page .form-actions,
        .manager-page .form-actions,
        .owner-page .stock-adjustment-page .form-actions,
        .manager-page .stock-adjustment-page .form-actions,
        .owner-page .section-heading-row,
        .manager-page .section-heading-row {
          align-items: stretch !important;
          flex-direction: column !important;
          width: 100% !important;
        }

        .owner-page .primary-button,
        .owner-page .secondary-button,
        .manager-page .primary-button,
        .manager-page .secondary-button {
          width: 100% !important;
          min-height: 38px !important;
        }

        .owner-page .form-card,
        .manager-page .form-card {
          padding: 10px !important;
        }

        .owner-page .branch-picker-menu,
        .manager-page .branch-picker-menu {
          position: static !important;
          margin-top: 7px !important;
        }

        .owner-page .table-wrap,
        .manager-page .table-wrap {
          overflow-x: auto !important;
          overflow-y: hidden !important;
        }

        .owner-page .items-table,
        .manager-page .items-table {
          display: table !important;
          width: max-content !important;
          min-width: 1580px !important;
        }

        .owner-page .items-table thead,
        .manager-page .items-table thead {
          display: table-header-group !important;
        }

        .owner-page .items-table tr,
        .manager-page .items-table tr {
          display: table-row !important;
        }

        .owner-page .items-table td,
        .manager-page .items-table td {
          display: table-cell !important;
          width: auto !important;
          min-width: 110px !important;
          padding: 10px !important;
          white-space: nowrap !important;
          text-align: left !important;
        }

        .owner-page .items-table .adjustment-expiry-header,
        .owner-page .items-table .adjustment-expiry-cell,
        .manager-page .items-table .adjustment-expiry-header,
        .manager-page .items-table .adjustment-expiry-cell {
          min-width: 165px !important;
          text-align: left !important;
        }

        .owner-page .items-table .adjustment-expiry-field,
        .manager-page .items-table .adjustment-expiry-field,
        .owner-page .items-table .adjustment-expiry-status,
        .manager-page .items-table .adjustment-expiry-status {
          white-space: normal !important;
        }

        .owner-page .items-table [hidden],
        .manager-page .items-table [hidden] {
          display: none !important;
        }

        .owner-page .items-table td::before,
        .manager-page .items-table td::before {
          content: none !important;
        }

        .owner-page .items-table .empty-row td,
        .manager-page .items-table .empty-row td {
          display: table-cell !important;
          text-align: center !important;
        }

        .owner-page .items-table .empty-row td::before,
        .manager-page .items-table .empty-row td::before {
          content: "" !important;
          display: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }
})();
