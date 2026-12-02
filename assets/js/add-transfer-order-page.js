(function () {
  function waitForTransferFormPage(callback) {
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

  function initAddTransferOrderPage() {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;
    if (page.dataset.addTransferOrderReady === "true") return;
    page.dataset.addTransferOrderReady = "true";

    const listHref = "transfer-items.html";
    const pageMode = new URLSearchParams(window.location.search).get("mode");
    const isRequestMode = String(pageMode || "").toLowerCase() === "request";
    if (isRequestMode) {
      window.location.replace("request-transfer-items-v3.html");
      return;
    }
    page.hidden = true;
    page.style.setProperty("display", "none", "important");
    const formTitle = isRequestMode ? "Request Transfer Items" : "Add Transfer Items";
    const readyMessage = isRequestMode ? "Ready to request transfer items." : "Ready to transfer items.";
    const initialMessage = isRequestMode ? "Choose source and destination branches, then add items to request." : "Choose source and destination branches, then add items.";
    const currentUser = readCurrentUser();
    const allowedBranchIds = permittedBranchIds();
    const hasSpecificBranchAccess = !hasAllBranchAccess(currentUser) && allowedBranchIds.length > 0;
    const userBranchIds = allowedBranchIds;
    let branchWorkflow = {
      sourceFixed: false,
      destinationFixed: false,
      sourceBranchId: "",
      destinationBranchId: ""
    };
    let products = [];
    let branches = [];
    let destinationStores = [];
    let activeSuggestion = null;
    let activeSuggestionIndex = -1;

    page.innerHTML = [
      '<section class="transfer-order-page" aria-label="' + escapeHtml(formTitle) + '">',
        '<div class="page-topbar">',
          '<div class="page-title">',
            '<h1>' + escapeHtml(formTitle) + '</h1>',
            '<span></span>',
          '</div>',
        '</div>',

        '<section class="form-card" aria-label="Transfer Details">',
          '<div class="section-heading"><h2>Transfer Details</h2></div>',
          '<div class="form-grid two-column">',
            '<div class="field branch-field" data-source-branch-field>',
              '<label for="source-store">Source Branch</label>',
              '<select id="source-store"><option value="">Loading branches...</option></select>',
              '<div class="branch-fixed-value" data-source-branch-fixed hidden></div>',
            '</div>',
            '<div class="field branch-field" data-destination-branch-field>',
              '<label for="destination-store">Destination Branch</label>',
              '<select id="destination-store"><option value="">Loading branches...</option></select>',
              '<div class="branch-fixed-value" data-destination-branch-fixed hidden></div>',
            '</div>',
            '<div class="field">',
              '<label for="transfer-date">Transfer Date</label>',
              '<input id="transfer-date" type="date">',
            '</div>',
            '<div class="field">',
              '<label for="created-by">Created By</label>',
              '<input id="created-by" type="text" readonly>',
            '</div>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Transfer Items">',
          '<div class="section-heading section-heading-row">',
            '<h2>Transfer Items</h2>',
            '<button class="secondary-button add-item-button" type="button">Add Item</button>',
          '</div>',
          '<datalist id="transfer-item-options"></datalist>',
          '<div class="table-wrap">',
            '<table class="items-table">',
              '<thead>',
                '<tr>',
                  '<th>Item</th>',
                  '<th>Source Stock</th>',
                  '<th>Destination Stock</th>',
                  '<th>Quantity</th>',
                  '<th>Action</th>',
                '</tr>',
              '</thead>',
              '<tbody data-items-body>',
                '<tr class="empty-row"><td colspan="5">Loading items...</td></tr>',
              '</tbody>',
            '</table>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Transfer Summary">',
          '<div class="section-heading"><h2>Transfer Summary</h2></div>',
          '<div class="review-grid">',
            '<div><span>Total items</span><strong data-total-items>0</strong></div>',
            '<div><span>Total quantity</span><strong data-total-quantity>0</strong></div>',
            '<div><span>Transfer route</span><strong data-transfer-route>No branches selected</strong></div>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Transfer Notes">',
          '<div class="section-heading"><h2>Notes</h2></div>',
          '<div class="field">',
            '<label for="notes">Notes</label>',
            '<textarea id="notes" rows="3" placeholder="Add transfer notes"></textarea>',
          '</div>',
          '<div class="message-line" data-message>' + escapeHtml(initialMessage) + '</div>',
        '</section>',
        '<div class="form-actions">',
          '<button class="secondary-button cancel-button" type="button">Cancel</button>',
          '<button class="secondary-button discard-draft-button" type="button" hidden>Discard Draft</button>',
          '<button class="primary-button save-transfer-button" type="button" data-default-label="' + (isRequestMode ? "Request" : "Create") + '">' + (isRequestMode ? "Request" : "Create") + '</button>',
        '</div>',
      '</section>'
    ].join("");

    const sourceBranch = page.querySelector("#source-store");
    const destinationBranch = page.querySelector("#destination-store");
    const sourceBranchField = page.querySelector("[data-source-branch-field]");
    const destinationBranchField = page.querySelector("[data-destination-branch-field]");
    const sourceBranchFixed = page.querySelector("[data-source-branch-fixed]");
    const destinationBranchFixed = page.querySelector("[data-destination-branch-fixed]");
    const transferDate = page.querySelector("#transfer-date");
    const createdBy = page.querySelector("#created-by");
    const itemsBody = page.querySelector("[data-items-body]");
    const itemOptions = page.querySelector("#transfer-item-options");
    const totalItems = page.querySelector("[data-total-items]");
    const totalQuantity = page.querySelector("[data-total-quantity]");
    const transferRoute = page.querySelector("[data-transfer-route]");
    const messageLine = page.querySelector("[data-message]");
    const discardDraftButton = page.querySelector(".discard-draft-button");
    const draftStorageKey = getDraftStorageKey(page);
    let draftRestoreDone = false;
    let draftSaveTimer = null;
    let suppressDraftSave = false;

    transferDate.value = new Date().toISOString().slice(0, 10);
    createdBy.value = currentUserName() || "System";

    page.querySelector(".cancel-button").addEventListener("click", function () {
      window.location.href = listHref;
    });
    page.querySelector(".add-item-button").addEventListener("click", addItemRow);
    page.querySelector(".save-transfer-button").addEventListener("click", function () {
      saveTransferOrder("pending_approval");
    });
    if (discardDraftButton) discardDraftButton.addEventListener("click", discardDraft);
    bindDraftAutosave();
    sourceBranch.addEventListener("change", function () {
      closeItemSuggestions();
      renderInitialItems();
      renderReview();
    });
    destinationBranch.addEventListener("change", function () {
      syncVisibleStockCells();
      renderReview();
    });

    verifyTransferOrderCreationAccess().then(function (canCreateTransferOrder) {
      if (!canCreateTransferOrder) {
        window.location.replace("transfer-items.html");
        return;
      }
      page.hidden = false;
      page.style.removeProperty("display");
      loadData();
    }).catch(function () {
      page.hidden = false;
      page.style.removeProperty("display");
      loadData();
    });
    window.addEventListener("sakamoto:inventory-updated", refreshStockBaselines);
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt") refreshStockBaselines();
    });

    async function loadData() {
      setMessage("Loading products and branches...");
      try {
        const results = await Promise.all([
          window.SakamotoApi.getProducts(),
          window.SakamotoApi.getStores(),
          window.SakamotoApi.getTransferDestinationStores ? window.SakamotoApi.getTransferDestinationStores() : window.SakamotoApi.getStores()
        ]);
        products = (results[0].products || []).filter(function (product) {
          return product && product.id && product.isAvailable !== false;
        });
        branches = filterAllowedStores(uniqueStoresById(results[1].stores || []));
        destinationStores = uniqueStoresById(results[2].stores || results[1].stores || []);
        branchWorkflow = getBranchWorkflow();
        renderStores();
        renderInitialItems();
        renderReview();
        if (!products.length || !branches.length) {
          setMessage("No database records available yet. Add products and branches first.", true);
        } else {
          setMessage(initialMessage);
        }
        setupDraftRestore();
      } catch (error) {
        products = [];
        branches = [];
        sourceBranch.innerHTML = '<option value="">Unable to load branches</option>';
        destinationBranch.innerHTML = '<option value="">Unable to load branches</option>';
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">Unable to load items from the database.</td></tr>';
        setMessage(error.message || "Unable to load products and branches.", true);
        draftRestoreDone = true;
        updateDiscardDraftVisibility();
      }
    }

    async function refreshStockBaselines() {
      try {
        const result = await window.SakamotoApi.getProducts();
        products = (result.products || []).filter(function (product) {
          return product && product.id && product.isAvailable !== false;
        });
        renderItemOptions();
        syncVisibleStockCells();
        renderReview();
      } catch (error) {}
    }

    function renderStores() {
      const sourceStores = sourceBranchOptionsData();
      const options = sourceStores.length
        ? '<option value="">Select branch</option>' + sourceStores.map(function (store) {
          return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + '</option>';
        }).join("")
        : '<option value="">No branches available</option>';
      sourceBranch.innerHTML = options;
      destinationBranch.innerHTML = destinationBranchOptions();
      applyBranchWorkflow();
    }

    function destinationBranchOptions() {
      const sourceId = Number(sourceBranch.value || 0);
      const options = destinationStores.filter(function (store) {
        return Number(store.id) !== sourceId;
      });
      return options.length
        ? '<option value="">Select branch</option>' + options.map(function (store) {
          return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + '</option>';
        }).join("")
        : '<option value="">No destination branches available</option>';
    }

    function sourceBranchOptionsData() {
      const singleBranchId = singleSourceBranchId();
      if (singleBranchId) {
        return branches.filter(function (store) {
          return Number(store.id) === Number(singleBranchId);
        });
      }
      if (hasSpecificBranchAccess) {
        return branches.filter(function (store) {
          return allowedBranchIds.includes(Number(store.id));
        });
      }
      return branches;
    }

    function getBranchWorkflow() {
      const allBranches = destinationStores.length ? destinationStores : branches;
      const sourceId = singleSourceBranchId();
      const destinationId = sourceId && allBranches.length === 2
        ? String((allBranches.find(function (store) {
          return Number(store.id) !== Number(sourceId);
        }) || {}).id || "")
        : "";
      return {
        sourceFixed: Boolean(sourceId),
        destinationFixed: Boolean(destinationId),
        sourceBranchId: sourceId,
        destinationBranchId: destinationId
      };
    }

    function singleSourceBranchId() {
      if (hasAllBranchAccess(currentUser)) return "";
      if (userBranchIds.length === 1) return String(userBranchIds[0]);
      if (branches.length === 1) return String(branches[0].id);
      return "";
    }

    function applyBranchWorkflow() {
      if (branchWorkflow.sourceFixed) {
        sourceBranch.value = branchWorkflow.sourceBranchId;
      }
      if (branchWorkflow.destinationFixed) {
        destinationBranch.value = branchWorkflow.destinationBranchId;
      }

      const sourceFixedBranch = findBranch(branchWorkflow.sourceBranchId);
      const destinationFixedBranch = findBranch(branchWorkflow.destinationBranchId);
      syncFixedBranchControl({
        field: sourceBranchField,
        select: sourceBranch,
        fixedNode: sourceBranchFixed,
        fixed: branchWorkflow.sourceFixed,
        label: sourceFixedBranch ? sourceFixedBranch.name : selectedOptionText(sourceBranch)
      });
      syncFixedBranchControl({
        field: destinationBranchField,
        select: destinationBranch,
        fixedNode: destinationBranchFixed,
        fixed: branchWorkflow.destinationFixed,
        label: destinationFixedBranch ? destinationFixedBranch.name : selectedOptionText(destinationBranch)
      });
    }

    function syncFixedBranchControl(options) {
      options.select.hidden = Boolean(options.fixed);
      options.select.disabled = Boolean(options.fixed);
      options.fixedNode.hidden = !options.fixed;
      options.fixedNode.textContent = options.label || "No branch available";
      options.field.classList.toggle("branch-field-fixed", Boolean(options.fixed));
    }

    function refreshDestinationStores() {
      const selectedDestination = destinationBranch.value;
      destinationBranch.innerHTML = destinationBranchOptions();
      if (Array.from(destinationBranch.options).some(function (option) {
        return option.value === selectedDestination;
      })) {
        destinationBranch.value = selectedDestination;
      }
      applyBranchWorkflow();
    }

    function renderInitialItems() {
      renderItemOptions();
      if (!products.length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">No items available. Add products before creating a transfer.</td></tr>';
        return;
      }
      if (!sourceBranch.value) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">Select a source branch to load items.</td></tr>';
        return;
      }
      if (!productsForSourceBranch().length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">No items available in this branch.</td></tr>';
        return;
      }
      itemsBody.innerHTML = "";
      addItemRow();
    }

    function addItemRow() {
      if (!products.length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">No items available. Add products before creating a transfer.</td></tr>';
        renderReview();
        return;
      }
      if (!sourceBranch.value) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">Select a source branch to load items.</td></tr>';
        setMessage("Select a source branch before adding items.", true);
        renderReview();
        return;
      }

      const availableProducts = productsForSourceBranch();
      if (!availableProducts.length) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">No items available in this branch.</td></tr>';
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
          '<select class="table-control variant-select" aria-label="Product variant" hidden><option value="">Select variant</option></select>',
        '</td>',
        '<td data-label="Source Stock" class="source-stock-cell">0</td>',
        '<td data-label="Destination Stock" class="destination-stock-cell">0</td>',
        '<td data-label="Quantity"><input class="table-control quantity-input" type="number" min="1" step="1" aria-label="Quantity to transfer"></td>',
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
        renderReview();
      });
      row.querySelector(".item-search").addEventListener("keydown", function (event) {
        handleItemSearchKeydown(event, row);
      });
      row.querySelector(".quantity-input").addEventListener("input", renderReview);
      row.querySelector(".variant-select").addEventListener("change", function () {
        row.dataset.variantId = this.value;
        syncRowFromProduct(row);
        renderReview();
        scheduleDraftSave();
      });
      row.querySelector(".remove-item-button").addEventListener("click", function () {
        row.remove();
        if (!itemsBody.querySelector("tr")) {
          itemsBody.innerHTML = '<tr class="empty-row"><td colspan="5">No items added yet.</td></tr>';
        }
        renderReview();
        scheduleDraftSave();
      });

      itemsBody.appendChild(row);
      syncRowFromProduct(row);
      renderReview();
      scheduleDraftSave();
      return row;
    }

    document.addEventListener("click", function (event) {
      if (event.target.closest(".transfer-item-suggestions") || event.target.closest(".item-search")) return;
      closeItemSuggestions();
    });

    function syncRowFromProduct(row) {
      const product = selectedProduct(row);
      const variantSelect = row.querySelector(".variant-select");
      const previousVariantId = row.dataset.variantId;
      const variants = product && Array.isArray(product.variants) ? product.variants : [];
      if (variants.length) {
        variantSelect.hidden = false;
        variantSelect.innerHTML = '<option value="">Select variant</option>' + variants.map(function (variant) {
          return '<option value="' + escapeHtml(variant.id) + '">' + escapeHtml(variant.name) + '</option>';
        }).join("");
        const validPrevious = variants.some(function (variant) { return String(variant.id) === String(previousVariantId); });
        variantSelect.value = validPrevious ? String(previousVariantId) : "";
        row.dataset.variantId = variantSelect.value;
      } else {
        variantSelect.hidden = true;
        variantSelect.innerHTML = '<option value="">Select variant</option>';
        row.dataset.variantId = "";
      }
      const variant = variants.find(function (item) { return String(item.id) === String(row.dataset.variantId); });
      row.querySelector(".source-stock-cell").textContent = product && (!variants.length || variant)
        ? String(stockForBranch(product, sourceBranch.value, true, variant)) : "-";
      row.querySelector(".destination-stock-cell").textContent = product && (!variants.length || variant)
        ? String(stockForBranch(product, destinationBranch.value, false, variant)) : "-";
    }

    function syncVisibleStockCells() {
      transferRows().forEach(syncRowFromProduct);
    }

    function stockForBranch(product, storeId, sourceFallback, variant) {
      const id = Number(storeId || 0);
      if (variant) {
        const stocks = variant.stocks || {};
        return Number(stocks[String(id)] ?? stocks[id] ?? 0);
      }
      const storeStocks = Array.isArray(product && product.storeStocks) ? product.storeStocks : [];
      const stock = storeStocks.find(function (entry) {
        return Number(entry.storeId || entry.store_id) === id;
      });
      if (stock) return Number(stock.inStock ?? stock.in_stock ?? 0);
      if (sourceFallback && !storeStocks.length) return 0;
      return 0;
    }

    function renderItemOptions() {
      itemOptions.innerHTML = productsForSourceBranch().map(function (product) {
        const name = '<option value="' + escapeHtml(product.name) + '"></option>';
        const barcode = product.barcode ? '<option value="' + escapeHtml(product.barcode) + '">' + escapeHtml(product.name) + '</option>' : "";
        const productCode = product.productCode ? '<option value="' + escapeHtml(product.productCode) + '">' + escapeHtml(product.name) + '</option>' : "";
        return name + barcode + productCode;
      }).join("");
    }

    function renderItemSuggestions(row) {
      const input = row.querySelector(".item-search");
      if (!input || !sourceBranch.value) return closeItemSuggestions();
      const query = normalizeSearch(input.value);
      const matches = productsForSourceBranch().filter(function (product) {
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
          '<button class="transfer-item-option" type="button" role="option" data-product-id="' + escapeHtml(product.id) + '" data-index="' + escapeHtml(index) + '">',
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
          const product = findProduct(button.dataset.productId);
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
      row.dataset.variantId = "";
      row.querySelector(".item-search").value = product.name || "";
      syncRowFromProduct(row);
      closeItemSuggestions();
      renderReview();
      scheduleDraftSave();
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
        const product = findProduct(activeOption.dataset.productId);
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
      if (product && normalizeValue) input.value = product.name;
      syncRowFromProduct(row);
      return product;
    }

    function renderReview() {
      const rows = transferRows();
      const chosenRows = rows.filter(function (row) {
        return selectedProduct(row);
      });
      const total = rows.reduce(function (sum, row) {
        return sum + Number(row.querySelector(".quantity-input").value || 0);
      }, 0);
      totalItems.textContent = String(chosenRows.length);
      totalQuantity.textContent = String(total);
      transferRoute.textContent = routeText();
      refreshDestinationStores();
      const validationMessage = firstValidationMessage();
      if (validationMessage) setMessage(validationMessage, true);
      else if (products.length && branches.length) setMessage(readyMessage);
    }

    async function saveTransferOrder(status) {
      const validationMessage = firstValidationMessage(true);
      if (validationMessage) return setMessage(validationMessage, true);

      const items = transferRows().map(function (row) {
        const product = selectedProduct(row);
        if (!product) return null;
        return {
          productId: product.id,
          product_id: product.id,
          item_id: product.id,
          variantId: Number(row.dataset.variantId || 0) || null,
          quantity: Number(row.querySelector(".quantity-input").value || 0)
        };
      }).filter(Boolean);

      setSaving(true, status);
      setMessage(status === "draft" ? "Saving transfer draft..." : (isRequestMode ? "Saving transfer request..." : "Creating transfer and deducting source stock..."));
      try {
        const result = await window.SakamotoApi.saveTransferOrder({
          sourceBranchId: sourceBranch.value,
          source_store_id: sourceBranch.value,
          destinationBranchId: destinationBranch.value,
          destination_store_id: destinationBranch.value,
          transferDate: transferDate.value,
          transfer_date: transferDate.value,
          notes: page.querySelector("#notes").value,
          status: status,
          createdBy: currentUserName(),
          created_by: currentUserName(),
          items
        });
        const order = result.transferOrder || {};
        clearDraft();
        suppressDraftSave = true;
        draftRestoreDone = false;
        announceInventoryChange(status === "draft" ? "transfer-draft-created" : "transfer-created", order);
        setMessage((order.orderNumber ? order.orderNumber + " saved. " : "") + (status === "draft" ? "Transfer draft was saved." : (isRequestMode ? "Transfer request was saved." : "Transfer order was created.")));
        window.setTimeout(function () {
          window.location.href = listHref;
        }, 700);
      } catch (error) {
        setMessage(error.message || "Unable to save transfer items.", true);
      } finally {
        setSaving(false, status);
      }
    }

    function firstValidationMessage(requireItems) {
      if (!sourceBranch.value) return "Select a source branch.";
      if (!destinationBranch.value) return "Select a destination branch.";
      if (sourceBranch.value === destinationBranch.value) return "Source and destination branches must be different.";
      if (hasSpecificBranchAccess && !allowedBranchIds.includes(Number(sourceBranch.value))) return "Source branch is locked to your assigned branch.";
      const rows = transferRows();
      const chosenRows = rows.filter(function (row) {
        return row.querySelector(".item-search").value.trim();
      });
      if (requireItems && !chosenRows.length) return "Add at least one item to transfer.";
      for (const row of chosenRows) {
        const product = selectedProduct(row);
        const quantity = Number(row.querySelector(".quantity-input").value || 0);
        const inStock = Number(row.querySelector(".source-stock-cell").textContent || 0);
        if (!product) return "Select an item from the search result or scan an exact barcode.";
        if (Array.isArray(product.variants) && product.variants.length && !row.dataset.variantId) {
          return "Select a variant for " + product.name + ".";
        }
        if (!Number.isFinite(quantity) || quantity <= 0) return "Quantity must be greater than zero for " + product.name + ".";
        if (quantity > inStock) return "Transfer quantity is higher than current stock for " + product.name + ".";
      }
      return "";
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

    function transferRows() {
      return Array.from(itemsBody.querySelectorAll("tr")).filter(function (row) {
        return !row.classList.contains("empty-row");
      });
    }

    function routeText() {
      const source = selectedOptionText(sourceBranch);
      const destination = selectedOptionText(destinationBranch);
      if (!source || !destination) return "No branches selected";
      return source + " to " + destination;
    }

    function selectedOptionText(select) {
      const option = select.selectedOptions && select.selectedOptions[0];
      return option && option.value ? option.textContent.trim() : "";
    }

    function findBranch(storeId) {
      const id = Number(storeId || 0);
      return (destinationStores.length ? destinationStores : stores).find(function (store) {
        return Number(store.id) === id;
      }) || null;
    }

    function selectedProduct(row) {
      const product = findProduct(row.dataset.productId);
      if (product) return product;
      return findProductBySearch(row.querySelector(".item-search").value);
    }

    function findProduct(id) {
      const availableProducts = sourceBranch.value ? productsForSourceBranch() : products;
      return availableProducts.find(function (product) {
        return String(product.id) === String(id);
      });
    }

    function findProductBySearch(value) {
      const query = normalizeSearch(value);
      if (!query) return null;
      return productsForSourceBranch().find(function (product) {
        return normalizeSearch(product.name) === query ||
          normalizeSearch(product.barcode) === query ||
          normalizeSearch(product.productCode) === query;
      }) || null;
    }

    function normalizeSearch(value) {
      return String(value || "").trim().toLowerCase();
    }

    function productsForSourceBranch() {
      const storeId = Number(sourceBranch.value || 0);
      if (!storeId) return [];
      return products.filter(function (product) {
        return productAvailableInBranch(product, storeId);
      });
    }

    function productAvailableInBranch(product, storeId) {
      if (!product) return false;
      if (product.isAvailable === false || product.is_available === false) return false;
      return hasBranchStock(product, storeId);
    }

    function productBranchIds(product) {
      const ids = product.storeIds || product.store_ids || product.storeId || product.store_id || [];
      if (Array.isArray(ids)) return ids;
      return String(ids || "").split(",").map(function (id) {
        return id.trim();
      }).filter(Boolean);
    }

    function hasBranchStock(product, storeId) {
      const id = Number(storeId || 0);
      if (!id) return false;
      const storeStocks = Array.isArray(product && product.storeStocks) ? product.storeStocks : [];
      return storeStocks.some(function (entry) {
        return Number(entry.storeId || entry.store_id) === id;
      });
    }

    function setSaving(isSaving, status) {
      const button = page.querySelector(".save-transfer-button");
      page.querySelectorAll(".save-transfer-button").forEach(function (item) {
        item.disabled = isSaving;
      });
      if (button) button.textContent = isSaving ? "Saving..." : button.dataset.defaultLabel;
    }

    function setMessage(message, isError) {
      messageLine.textContent = message;
      messageLine.classList.toggle("error", Boolean(isError));
    }

    function setupDraftRestore() {
      const draft = readDraft();
      if (!draft) {
        draftRestoreDone = true;
        updateDiscardDraftVisibility();
        return;
      }

      suppressDraftSave = true;
      try {
        restoreDraft(draft);
        draftRestoreDone = true;
        updateDiscardDraftVisibility();
        setMessage("Draft restored successfully.");
      } finally {
        suppressDraftSave = false;
      }
    }

    function bindDraftAutosave() {
      page.addEventListener("input", scheduleDraftSave);
      page.addEventListener("change", scheduleDraftSave);
      window.addEventListener("beforeunload", saveDraft);
    }

    function scheduleDraftSave() {
      if (suppressDraftSave) return;
      if (draftSaveTimer) window.clearTimeout(draftSaveTimer);
      draftSaveTimer = window.setTimeout(saveDraft, 300);
    }

    function saveDraft() {
      if (suppressDraftSave || !draftRestoreDone) return;
      const draft = collectDraft();
      if (!draftHasContent(draft)) {
        clearDraft();
        return;
      }

      try {
        window.localStorage.setItem(draftStorageKey, JSON.stringify(draft));
        updateDiscardDraftVisibility();
      } catch (error) {
        setMessage("Unable to save draft in this browser.", true);
      }
    }

    function readDraft() {
      try {
        const raw = window.localStorage.getItem(draftStorageKey);
        if (!raw) return null;
        const draft = JSON.parse(raw);
        if (!draft || draft.version !== 1 || draft.page !== "add-transfer-order") return null;
        return draft;
      } catch (error) {
        try {
          window.localStorage.removeItem(draftStorageKey);
        } catch (removeError) {}
        return null;
      }
    }

    function clearDraft() {
      if (draftSaveTimer) {
        window.clearTimeout(draftSaveTimer);
        draftSaveTimer = null;
      }
      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch (error) {}
      updateDiscardDraftVisibility();
    }

    function discardDraft() {
      suppressDraftSave = true;
      clearDraft();
      resetTransferForm();
      setMessage("Draft discarded.");
      if (discardDraftButton) discardDraftButton.hidden = true;
      suppressDraftSave = false;
    }

    function resetTransferForm() {
      closeItemSuggestions();
      sourceBranch.value = "";
      destinationBranch.innerHTML = destinationBranchOptions();
      destinationBranch.value = "";
      applyBranchWorkflow();
      transferDate.value = new Date().toISOString().slice(0, 10);
      page.querySelector("#notes").value = "";
      renderInitialItems();
      syncVisibleStockCells();
      renderReview();
    }

    function updateDiscardDraftVisibility() {
      if (!discardDraftButton) return;
      try {
        discardDraftButton.hidden = !window.localStorage.getItem(draftStorageKey);
      } catch (error) {
        discardDraftButton.hidden = true;
      }
    }

    function collectDraft() {
      return {
        version: 1,
        page: "add-transfer-order",
        savedAt: Date.now(),
        values: {
          sourceBranchId: sourceBranch.value,
          destinationBranchId: destinationBranch.value,
          transferDate: transferDate.value,
          notes: page.querySelector("#notes").value,
          items: transferRows().map(function (row) {
            const product = selectedProduct(row);
            return {
              productId: product ? product.id : Number(row.dataset.productId || 0) || "",
              variantId: row.dataset.variantId || "",
              search: row.querySelector(".item-search").value,
              quantity: row.querySelector(".quantity-input").value
            };
          })
        }
      };
    }

    function draftHasContent(draft) {
      const values = draft && draft.values || {};
      if (String(values.notes || "").trim()) return true;
      if (String(values.transferDate || "") && values.transferDate !== new Date().toISOString().slice(0, 10)) return true;
      if (values.sourceBranchId && values.sourceBranchId !== branchWorkflow.sourceBranchId) return true;
      if (values.destinationBranchId && values.destinationBranchId !== branchWorkflow.destinationBranchId) return true;
      return Array.isArray(values.items) && values.items.some(function (item) {
        return String(item.productId || "").trim() ||
          String(item.search || "").trim() ||
          String(item.quantity || "").trim();
      });
    }

    function restoreDraft(draft) {
      const values = draft.values || {};
      setSelectIfOptionExists(sourceBranch, values.sourceBranchId);
      refreshDestinationStores();
      setSelectIfOptionExists(destinationBranch, values.destinationBranchId);
      if (values.transferDate) transferDate.value = values.transferDate;
      page.querySelector("#notes").value = values.notes || "";
      renderItemOptions();
      restoreDraftItems(values.items);
      syncVisibleStockCells();
      renderReview();
    }

    function restoreDraftItems(items) {
      const draftItems = Array.isArray(items) ? items : [];
      if (!draftItems.length) return;
      itemsBody.innerHTML = "";
      draftItems.forEach(function (item) {
        const row = addItemRow();
        if (!row) return;
        const product = findProduct(item.productId);
        row.dataset.productId = product ? String(product.id) : "";
        row.querySelector(".item-search").value = product ? product.name : String(item.search || "");
        if (product && item.variantId) row.dataset.variantId = String(item.variantId);
        syncRowFromProduct(row);
        row.querySelector(".quantity-input").value = item.quantity || "";
        if (!product) selectProductFromSearch(row, true);
        syncRowFromProduct(row);
      });
    }

    function setSelectIfOptionExists(select, selectedValue) {
      if (!select || !selectedValue) return;
      const hasOption = Array.from(select.options).some(function (option) {
        return String(option.value) === String(selectedValue);
      });
      if (hasOption) select.value = String(selectedValue);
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

    function filterAllowedStores(items) {
      if (!hasSpecificBranchAccess) return items || [];
      return (items || []).filter(function (store) {
        return allowedBranchIds.includes(Number(store.id));
      });
    }

    async function verifyTransferOrderCreationAccess() {
      const result = await window.SakamotoApi.getStores();
      const branchIds = new Set((result.stores || []).map(function (store) {
        return Number(store && store.id);
      }).filter(function (id) {
        return Number.isInteger(id) && id > 0;
      }));
      return branchIds.size > 1;
    }

    function currentUserName() {
      const user = readCurrentUser();
      return user && (user.fullName || user.full_name || user.username) || "";
    }

    function readCurrentUser() {
      try {
        return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
      } catch (error) {
        return {};
      }
    }

    function hasAllBranchAccess(user) {
      const role = String(user && user.role || "").toLowerCase();
      return role === "admin" || [
        user && user.availableAllStores,
        user && user.available_all_branches,
        user && user.allBranchAccess,
        user && user.all_branch_access
      ].some(truthyValue);
    }

    function permittedBranchIds() {
      const rawIds = currentUser.accessibleBranches || currentUser.accessible_branches || currentUser.storeIds || currentUser.store_ids || currentUser.branchIds || currentUser.branch_ids || [];
      const ids = Array.isArray(rawIds) ? rawIds.slice() : String(rawIds || "").split(",");
      const singleBranchId = currentUser.branchId || currentUser.branch_id || currentUser.storeId || currentUser.store_id;
      if (singleBranchId) ids.push(singleBranchId);
      return Array.from(new Set(ids.map(Number).filter(Boolean)));
    }

    function truthyValue(value) {
      return value === true || value === 1 || String(value || "").toLowerCase() === "true" || String(value || "") === "1";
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

    function getDraftStorageKey(page) {
      const role = page.classList.contains("manager-page") ? "manager" : "owner";
      return "sakamoto:add-transfer-order-draft:" + role + ":new";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      waitForTransferFormPage(initAddTransferOrderPage);
    });
  } else {
    waitForTransferFormPage(initAddTransferOrderPage);
  }
})();
