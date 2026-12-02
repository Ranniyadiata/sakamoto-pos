(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const params = new URLSearchParams(window.location.search);
    if (!/\/manual-purchase-create-list\.html$/i.test(window.location.pathname)) return;
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;

    page.dataset.databaseConnected = "true";
    page.innerHTML = [
      '<section class="manual-list-picker items-page" aria-label="Create manual purchase list">',
        '<div class="page-toolbar"><div class="page-title"><h1>Create Purchase List</h1><p>Select a branch or choose All Branches to plan purchases across branches.</p></div></div>',
        '<div class="list-picker-controls">',
          '<label class="picker-single-branch" for="picker-store-display">Branch<div class="picker-dropdown"><input id="picker-store-display" class="picker-dropdown-input" type="text" autocomplete="off" placeholder="Loading branches..." readonly aria-haspopup="listbox" aria-expanded="false" aria-controls="picker-store-options"><select class="picker-source-select" data-picker-store required aria-hidden="true" tabindex="-1" hidden><option value="">Loading branches...</option></select><div id="picker-store-options" class="picker-dropdown-options" data-picker-store-options role="listbox" hidden></div></div></label>',
          '<label for="picker-status-display">Items to show<div class="picker-dropdown"><input id="picker-status-display" class="picker-dropdown-input" type="text" autocomplete="off" readonly aria-haspopup="listbox" aria-expanded="false" aria-controls="picker-status-options"><select class="picker-source-select" data-picker-status aria-hidden="true" tabindex="-1" hidden><option value="suggested">Low Stock and Below Optimal</option><option value="low">Low Stock</option><option value="below">Below Optimal</option><option value="all">All Items</option></select><div id="picker-status-options" class="picker-dropdown-options" data-picker-status-options role="listbox" hidden></div></div></label>',
          '<div class="picker-branch-selection" data-branch-selection hidden><strong>Branches included</strong><div data-branch-options></div><small>Choose which branches to include in this grouped plan.</small></div>',
        '</div>',
        '<section class="table-panel">',
          '<div class="table-header"><div class="table-title-group"><h2>Item Suggestions</h2><span class="table-count" data-picker-count>0 items</span></div><button class="secondary-button picker-add-item" type="button" data-picker-add-item disabled>Add Item</button></div>',
          '<div class="table-wrap"><table class="items-table"><thead><tr data-picker-headings>',
            '<th>Item Name</th><th>Current Stock</th><th>Qty to Buy</th><th>Suggested Unit Cost (₱)</th><th>Action</th>',
          '</tr></thead><tbody data-picker-rows><tr><td colspan="5">Choose a branch to load items.</td></tr></tbody></table></div>',
          '<div class="list-picker-footer"><p class="list-picker-message" data-picker-message role="status"></p><button class="primary-button" type="button" data-picker-save disabled>Save</button></div>',
        '</section>',
        '<div class="purchase-list-add-item-backdrop" data-add-item-modal hidden>',
          '<section class="purchase-list-add-item-modal" role="dialog" aria-modal="true" aria-labelledby="purchase-list-add-item-title">',
            '<h2 id="purchase-list-add-item-title">Add Item</h2>',
            '<label for="purchase-list-add-item-select">Choose an item<select data-add-item-select><option value="">Select an item</option></select></label>',
            '<div class="purchase-list-confirm-actions"><button class="secondary-button" type="button" data-cancel-add-item>Cancel</button><button class="primary-button" type="button" data-confirm-add-item disabled>Add Item</button></div>',
          '</section>',
        '</div>',
        '<div class="purchase-list-confirm-backdrop" data-save-confirmation hidden>',
          '<section class="purchase-list-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="purchase-list-confirm-title" aria-describedby="purchase-list-confirm-description">',
            '<h2 id="purchase-list-confirm-title">Confirm Save</h2>',
            '<p id="purchase-list-confirm-description" data-confirm-description>Are you sure you want to save this purchase list with all the displayed items?</p>',
            '<ul class="purchase-list-missing-items" data-missing-quantity-list hidden></ul>',
            '<div class="purchase-list-confirm-actions">',
              '<button class="secondary-button" type="button" data-cancel-save>Cancel</button>',
              '<button class="primary-button" type="button" data-confirm-save>OK</button>',
            '</div>',
          '</section>',
        '</div>',
      '</section>'
    ].join("");

    addStyles();
    const storeSelect = page.querySelector("[data-picker-store]");
    const statusSelect = page.querySelector("[data-picker-status]");
    const branchSelection = page.querySelector("[data-branch-selection]");
    const branchOptions = page.querySelector("[data-branch-options]");
    const storePicker = createDropdownPicker(storeSelect, page.querySelector("#picker-store-display"), page.querySelector("[data-picker-store-options]"));
    const statusPicker = createDropdownPicker(statusSelect, page.querySelector("#picker-status-display"), page.querySelector("[data-picker-status-options]"));
    const rowsBody = page.querySelector("[data-picker-rows]");
    const countLabel = page.querySelector("[data-picker-count]");
    const addItemButton = page.querySelector("[data-picker-add-item]");
    const addItemModal = page.querySelector("[data-add-item-modal]");
    const addItemSelect = page.querySelector("[data-add-item-select]");
    const cancelAddItemButton = page.querySelector("[data-cancel-add-item]");
    const confirmAddItemButton = page.querySelector("[data-confirm-add-item]");
    const saveButton = page.querySelector("[data-picker-save]");
    const confirmationModal = page.querySelector("[data-save-confirmation]");
    const confirmationDescription = page.querySelector("[data-confirm-description]");
    const missingQuantityList = page.querySelector("[data-missing-quantity-list]");
    const cancelSaveButton = page.querySelector("[data-cancel-save]");
    const confirmSaveButton = page.querySelector("[data-confirm-save]");
    const message = page.querySelector("[data-picker-message]");
    const editListId = params.get("editListId");
    let products = [];
    let branches = [];
    let purchaseList = null;
    let isSaving = false;
    let itemDrafts = new Map();
    const removedProductIds = new Set();
    const addedProductIds = new Set();
    let confirmationMode = "save";

    storeSelect.addEventListener("change", function () {
      removedProductIds.clear();
      if (storeSelect.value === "all") {
        branchOptions.querySelectorAll("[data-branch-id]").forEach(function (input) {
          input.checked = true;
        });
      }
      syncPlanningScope();
      renderRows();
    });
    statusSelect.addEventListener("change", renderRows);
    branchOptions.addEventListener("change", renderRows);
    rowsBody.addEventListener("input", function (event) {
      if (event.target.matches("[data-planned-quantity], [data-planned-cost]")) renderSelectionSummary();
    });
    rowsBody.addEventListener("change", function (event) {
      if (event.target.matches("[data-planned-quantity], [data-planned-cost]")) renderSelectionSummary();
    });
    rowsBody.addEventListener("click", function (event) {
      const removeButton = event.target.closest("[data-remove-product]");
      if (!removeButton) return;
      const identity = removeButton.dataset.removeProduct;
      removedProductIds.add(identity);
      addedProductIds.delete(identity);
      renderRows();
      itemDrafts.forEach(function (value, key) {
        if (key.endsWith("::" + identity)) itemDrafts.delete(key);
      });
    });
    addItemButton.addEventListener("click", openAddItemModal);
    addItemSelect.addEventListener("change", function () {
      confirmAddItemButton.disabled = !addItemSelect.value;
    });
    cancelAddItemButton.addEventListener("click", closeAddItemModal);
    confirmAddItemButton.addEventListener("click", addSelectedItem);
    addItemModal.addEventListener("click", function (event) {
      if (event.target === addItemModal) closeAddItemModal();
    });
    saveButton.addEventListener("click", openSaveConfirmation);
    cancelSaveButton.addEventListener("click", closeSaveConfirmation);
    confirmSaveButton.addEventListener("click", function () {
      if (confirmationMode === "missing-quantity") {
        closeSaveConfirmation();
        return;
      }
      saveList();
    });
    confirmationModal.addEventListener("click", function (event) {
      if (event.target === confirmationModal) closeSaveConfirmation();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !addItemModal.hidden) closeAddItemModal();
      if (event.key === "Escape" && !confirmationModal.hidden) closeSaveConfirmation();
    });
    load();

    async function load() {
      try {
        const results = await Promise.all([
          window.SakamotoApi.getProducts(),
          window.SakamotoApi.getStores(),
          editListId ? window.SakamotoApi.getManualPurchaseList(editListId) : Promise.resolve(null)
        ]);
        products = (results[0].products || []).filter(function (product) {
          return product && product.id && product.trackStock !== false;
        });
        branches = (results[1].stores || []).filter(function (store) {
          return Number(store.id) > 0 && String(store.name || "").trim();
        });
        purchaseList = results[2] && results[2].manualPurchaseList || null;
        branchOptions.innerHTML = branches.map(function (store) {
          return '<label><input type="checkbox" data-branch-id="' + escapeHtml(store.id) + '" checked>' +
            '<span>' + escapeHtml(store.name) + "</span></label>";
        }).join("");
        storeSelect.innerHTML = '<option value="">Select a branch</option>' +
          (!purchaseList && branches.length > 1 ? '<option value="all">All Branches</option>' : "") +
          branches.map(function (store) {
          return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + "</option>";
        }).join("");
        storePicker.update();
        if (purchaseList) {
          if (purchaseList.status !== "planned") throw new Error("Only planned purchase lists can be edited.");
          storeSelect.value = String(purchaseList.storeId);
          storePicker.update();
          page.querySelector("h1").textContent = "Edit Purchase List " + purchaseList.listNumber;
          saveButton.textContent = "Save Changes";
        }
        syncPlanningScope();
        renderRows();
      } catch (error) {
        rowsBody.innerHTML = '<tr><td colspan="5">' + escapeHtml(error.message || "Unable to load item suggestions.") + "</td></tr>";
        setMessage(error.message || "Unable to load item suggestions.", true);
      }
    }

    function productStockAtBranch(product, storeId, variant) {
      if (variant) {
        const variantStocks = variant.stocks || {};
        const variantBranchStock = (variant.storeStocks || []).find(function (entry) {
          return String(entry.storeId || entry.store_id) === String(storeId);
        });
        const registeredStock = variantBranchStock ||
          Object.prototype.hasOwnProperty.call(variantStocks, String(storeId));
        if (!registeredStock || variantBranchStock && variantBranchStock.isAvailable === false) return null;
        const productStocks = Array.isArray(product.storeStocks) ? product.storeStocks :
          Array.isArray(product.store_stocks) ? product.store_stocks : [];
        const productBranchStock = productStocks.find(function (entry) {
          return String(entry.storeId || entry.store_id) === String(storeId);
        });
        const currentStock = variantBranchStock
          ? variantBranchStock.sellableStock ?? variantBranchStock.sellable_stock ??
            variantBranchStock.inStock ?? variantBranchStock.in_stock
          : variantStocks[String(storeId)];
        return {
          inStock: Number(currentStock || 0),
          lowStock: Number(productBranchStock
            ? productBranchStock.lowStock ?? productBranchStock.low_stock ?? product.lowStock ?? product.low_stock ?? 0
            : product.lowStock ?? product.low_stock ?? 0),
          optimalStock: Number(productBranchStock
            ? productBranchStock.optimalStock ?? productBranchStock.optimal_stock ?? product.optimalStock ?? product.optimal_stock ?? 0
            : product.optimalStock ?? product.optimal_stock ?? 0)
        };
      }
      if (product.isAvailable === false) return null;
      const stocks = Array.isArray(product.storeStocks) ? product.storeStocks :
        Array.isArray(product.store_stocks) ? product.store_stocks : [];
      const stock = stocks.find(function (entry) {
        return String(entry.storeId || entry.store_id) === String(storeId);
      });
      const registeredStores = (product.storeIds || product.store_ids || []).map(String);
      const isRegistered = Boolean(stock) || registeredStores.includes(String(storeId)) || product.availableAllStores === true;
      if (!isRegistered) return null;
      return {
        inStock: Number(stock && (stock.sellableStock ?? stock.sellable_stock ?? stock.inStock ?? stock.in_stock) || 0),
        lowStock: Number(stock ? (stock.lowStock ?? stock.low_stock ?? product.lowStock ?? product.low_stock ?? 0) :
          (product.lowStock ?? product.low_stock ?? 0)),
        optimalStock: Number(stock ? (stock.optimalStock ?? stock.optimal_stock ?? product.optimalStock ?? product.optimal_stock ?? 0) :
          (product.optimalStock ?? product.optimal_stock ?? 0))
      };
    }

    function statusFor(stock) {
      if (stock.inStock <= stock.lowStock) return "low";
      if (stock.optimalStock > 0 && stock.inStock < stock.optimalStock) return "below";
      return "optimal";
    }

    function syncPlanningScope() {
      const grouped = isGroupedPlan();
      page.querySelector(".manual-list-picker").dataset.groupedPlan = grouped ? "true" : "false";
      branchSelection.hidden = !grouped;
    }

    function isGroupedPlan() {
      return !purchaseList && storeSelect.value === "all";
    }

    function selectedBranches() {
      if (isGroupedPlan()) {
        const selectedIds = new Set(Array.from(branchOptions.querySelectorAll("[data-branch-id]:checked"))
          .map(function (input) { return input.dataset.branchId; }));
        return branches.filter(function (store) { return selectedIds.has(String(store.id)); });
      }
      const store = branches.find(function (entry) { return String(entry.id) === storeSelect.value; });
      return store ? [store] : [];
    }

    function itemIdentity(productId, variantId) {
      return String(productId) + "::" + (variantId === null || variantId === undefined ? "product" : String(variantId));
    }

    function itemDisplayName(product, variant) {
      const name = product && (product.name || product.productName || "Unnamed product") || "Unnamed product";
      return name + (variant && variant.name ? " · " + variant.name : "");
    }

    function draftKey(storeId, productId, variantId) {
      return String(storeId) + "::" + itemIdentity(productId, variantId);
    }

    function suggestedUnitCost(product, storeId, variant) {
      const stocks = Array.isArray(product.storeStocks) ? product.storeStocks :
        Array.isArray(product.store_stocks) ? product.store_stocks : [];
      const branchStock = stocks.find(function (stock) {
        return String(stock.storeId || stock.store_id) === String(storeId);
      });
      const value = (branchStock && (branchStock.defaultPurchaseCost ?? branchStock.default_purchase_cost)) ??
        product.defaultPurchaseCost ?? product.default_purchase_cost ??
        product.cost ?? product.supplierCost ?? product.supplier_cost;
      if (value === null || value === undefined || value === "") return null;
      const cost = Number(value);
      return Number.isFinite(cost) && cost >= 0 ? cost : null;
    }

    function formatPeso(value) {
      return "₱" + Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function createDropdownPicker(select, input, optionsList) {
      let activeIndex = -1;

      function update() {
        const selectedOption = select.options[select.selectedIndex];
        input.value = selectedOption ? selectedOption.textContent.trim() : "";
        optionsList.innerHTML = Array.from(select.options).filter(function (option) {
          return Boolean(option.value);
        }).map(function (option, index) {
          const optionId = input.id + "-option-" + index;
          const selected = option.value === select.value;
          return '<button id="' + optionId + '" class="picker-dropdown-option" type="button" tabindex="-1" role="option" aria-selected="' +
            selected + '" data-picker-option="' + escapeHtml(option.value) + '">' +
            escapeHtml(option.textContent.trim()) + "</button>";
        }).join("");
        if (select.disabled || optionsList.childElementCount === 0) hide();
      }

      function setActive(index) {
        const options = Array.from(optionsList.querySelectorAll("[data-picker-option]"));
        if (!options.length) return;
        activeIndex = (index + options.length) % options.length;
        options.forEach(function (option, optionIndex) {
          option.classList.toggle("is-active", optionIndex === activeIndex);
        });
        input.setAttribute("aria-activedescendant", options[activeIndex].id);
        options[activeIndex].scrollIntoView({ block: "nearest" });
      }

      function show() {
        if (select.disabled || !optionsList.childElementCount) return;
        update();
        optionsList.hidden = false;
        input.setAttribute("aria-expanded", "true");
        const selectedIndex = Array.from(optionsList.children).findIndex(function (option) {
          return option.getAttribute("aria-selected") === "true";
        });
        setActive(selectedIndex >= 0 ? selectedIndex : 0);
      }

      function hide() {
        optionsList.hidden = true;
        input.setAttribute("aria-expanded", "false");
        input.removeAttribute("aria-activedescendant");
        optionsList.querySelectorAll(".is-active").forEach(function (option) {
          option.classList.remove("is-active");
        });
        activeIndex = -1;
      }

      input.addEventListener("click", show);
      input.addEventListener("keydown", function (event) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          if (optionsList.hidden) show();
          else setActive(activeIndex + (event.key === "ArrowDown" ? 1 : -1));
        } else if ((event.key === "Enter" || event.key === " ") && optionsList.hidden) {
          event.preventDefault();
          show();
        } else if (event.key === "Enter" && !optionsList.hidden && activeIndex >= 0) {
          event.preventDefault();
          optionsList.children[activeIndex].click();
        } else if (event.key === "Escape") {
          hide();
        }
      });
      optionsList.addEventListener("click", function (event) {
        const option = event.target.closest("[data-picker-option]");
        if (!option) return;
        select.value = option.dataset.pickerOption;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        update();
        hide();
        input.focus();
      });
      select.addEventListener("change", update);
      document.addEventListener("click", function (event) {
        if (event.target !== input && !optionsList.contains(event.target)) hide();
      });

      update();
      return { update: update };
    }

    function renderRows() {
      const grouped = isGroupedPlan();
      const branches = selectedBranches();
      addItemButton.disabled = !branches.length;
      const columnCount = grouped ? 6 : 5;
      page.querySelector("[data-picker-headings]").innerHTML = grouped
        ? "<th>Item Name</th><th>Salable Stock</th><th>Branch</th><th>Qty to Buy</th><th>Suggested Unit Cost (₱)</th><th>Action</th>"
        : "<th>Item Name</th><th>Current Stock</th><th>Qty to Buy</th><th>Suggested Unit Cost (₱)</th><th>Action</th>";
      if (!branches.length) {
        rowsBody.innerHTML = '<tr><td colspan="' + columnCount + '">' +
          (grouped ? "Select at least one branch to load items." : "Choose a branch to load items.") +
          "</td></tr>";
        countLabel.textContent = "0 items";
        renderSelectionSummary();
        return;
      }
      const filter = statusSelect.value;
      const existing = new Map(itemDrafts);
      Array.from(rowsBody.querySelectorAll("[data-picker-row]")).forEach(function (row) {
        existing.set(draftKey(row.dataset.storeId, row.dataset.productId, row.dataset.variantId || null), {
          quantity: row.querySelector("[data-planned-quantity]").value,
          unitCost: plannedCostInput(row).value
        });
      });
      if (purchaseList) {
        purchaseList.items.forEach(function (item) {
          const key = draftKey(purchaseList.storeId, item.productId, item.variantId);
          if (!existing.has(key)) {
            existing.set(key, {
              quantity: String(item.plannedQuantity),
              unitCost: item.unitCost === null || item.unitCost === undefined ? "" : Number(item.unitCost).toFixed(2)
            });
          }
        });
      }
      itemDrafts = existing;
      const visibleProducts = products.reduce(function (entries, product) {
        let variants = Array.isArray(product.variants) && product.variants.length ? product.variants : [null];
        if (purchaseList && purchaseList.items.some(function (item) {
          return Number(item.productId) === Number(product.id) && item.variantId === null;
        }) && variants.length && variants[0] !== null) {
          variants = variants.concat([null]);
        }
        branches.forEach(function (branch) {
          variants.forEach(function (variant) {
            const identity = itemIdentity(product.id, variant && variant.id);
            if (removedProductIds.has(identity)) return;
            const stock = productStockAtBranch(product, branch.id, variant);
            if (!stock) return;
            const status = statusFor(stock);
            const manuallyAdded = addedProductIds.has(identity);
            if (!grouped && filter === "low" && status !== "low" && !manuallyAdded) return;
            if (!grouped && filter === "below" && status !== "below" && !manuallyAdded) return;
            if (!grouped && filter === "suggested" && status === "optimal" && !manuallyAdded) return;
            entries.push({ product, variant, identity, branch, stock, status });
          });
        });
        return entries;
      }, []).sort(function (left, right) {
        const statusOrder = { low: 0, below: 1, optimal: 2 };
        return statusOrder[left.status] - statusOrder[right.status] ||
          String(left.product.name + (left.variant ? " " + left.variant.name : ""))
            .localeCompare(String(right.product.name + (right.variant ? " " + right.variant.name : ""))) ||
          String(left.branch.name).localeCompare(String(right.branch.name));
      });
      const groupedProducts = new Map();
      if (grouped) {
        visibleProducts.forEach(function (entry) {
          if (!groupedProducts.has(entry.identity)) {
            groupedProducts.set(entry.identity, {
              product: entry.product,
              variant: entry.variant,
              identity: entry.identity,
              entries: []
            });
          }
          groupedProducts.get(entry.identity).entries.push(entry);
        });
        const statusMatches = function (entry) {
          return filter === "all" || addedProductIds.has(entry.identity) ||
            (filter === "low" && entry.status === "low") ||
            (filter === "below" && entry.status === "below") ||
            (filter === "suggested" && entry.status !== "optimal");
        };
        Array.from(groupedProducts.entries()).forEach(function (entry) {
          if (!entry[1].entries.some(statusMatches)) groupedProducts.delete(entry[0]);
        });
      }
      countLabel.textContent = grouped
        ? groupedProducts.size + " items across branches"
        : visibleProducts.length + " items";
      if (!(grouped ? groupedProducts.size : visibleProducts.length)) {
        rowsBody.innerHTML = '<tr><td colspan="' + columnCount + '">No items match the selected branches and filter.</td></tr>';
        renderSelectionSummary();
        return;
      }
      if (grouped) {
        rowsBody.innerHTML = Array.from(groupedProducts.values()).map(function (productEntry) {
          const product = productEntry.product;
          const variant = productEntry.variant;
          const productId = String(product.id);
          const variantId = variant ? String(variant.id) : "";
          const identity = productEntry.identity;
          const entries = productEntry.entries.sort(function (left, right) {
            return branches.indexOf(left.branch) - branches.indexOf(right.branch);
          });
          const statusLabels = Array.from(new Set(entries.map(function (entry) {
            return entry.status === "low" ? "Low Stock" : entry.status === "below" ? "Below Optimal" : "Optimal";
          })));
          const costSuggestions = entries.map(function (entry) {
            return suggestedUnitCost(product, entry.branch.id, variant);
          });
          const knownCostSuggestions = costSuggestions.filter(function (cost) {
            return cost !== null;
          }).map(function (cost) {
            return cost.toFixed(2);
          });
          const uniqueCostSuggestions = Array.from(new Set(knownCostSuggestions));
          const savedCosts = entries.map(function (entry) {
            const saved = existing.get(draftKey(String(entry.branch.id), productId, variantId || null));
            return saved && saved.unitCost !== undefined ? String(saved.unitCost) : null;
          }).filter(function (cost) {
            return cost !== null;
          });
          const uniqueSavedCosts = Array.from(new Set(savedCosts));
          const sharedCost = uniqueSavedCosts.length === 1
            ? uniqueSavedCosts[0]
            : uniqueSavedCosts.length > 1 || costSuggestions.some(function (cost) { return cost === null; }) ||
              uniqueCostSuggestions.length !== 1 ? "" : uniqueCostSuggestions[0];
          const costHelp = uniqueSavedCosts.length > 1
            ? "Enter one unit cost shared by all branches."
            : uniqueCostSuggestions.length > 1
              ? "Branch suggestions vary; enter one shared cost."
              : uniqueCostSuggestions.length === 1 && costSuggestions.every(function (cost) { return cost !== null; })
                ? "Suggested: " + escapeHtml(formatPeso(Number(uniqueCostSuggestions[0]))) + " (shared across branches)"
                : "Enter one unit cost shared by all branches.";
          const branchCells = entries.map(function (entry) {
            const storeId = String(entry.branch.id);
            const saved = existing.get(draftKey(storeId, productId, variantId || null));
            const quantity = saved ? saved.quantity : "";
            const branchLabel = escapeHtml(entry.branch.name);
            return {
              name: '<div class="picker-branch-line">' + branchLabel + "</div>",
              stock: '<div class="picker-branch-line">' + escapeHtml(entry.stock.inStock) + "</div>",
              quantity: '<div class="picker-branch-line" data-picker-row data-product-id="' + escapeHtml(productId) +
                '" data-variant-id="' + escapeHtml(variantId) + '" data-store-id="' + escapeHtml(storeId) + '"><input data-planned-quantity type="number" min="0.001" step="0.001" value="' +
                escapeHtml(quantity) + '" aria-label="Quantity to buy for ' + escapeHtml(itemDisplayName(product, variant)) + " at " + branchLabel + '"></div>'
            };
          });
          return "<tr><td><strong data-picker-item-name>" + escapeHtml(itemDisplayName(product, variant)) +
            '</strong><small class="picker-stock-status">' + escapeHtml(statusLabels.join(" / ")) + "</small></td>" +
            "<td>" + branchCells.map(function (cell) { return cell.stock; }).join("") + "</td>" +
            "<td>" + branchCells.map(function (cell) { return cell.name; }).join("") + "</td>" +
            "<td>" + branchCells.map(function (cell) { return cell.quantity; }).join("") + "</td>" +
            '<td><div class="picker-shared-cost"><input data-planned-cost type="number" min="0" max="99999999.99" step="0.01" required value="' +
            escapeHtml(sharedCost) + '" aria-label="Suggested unit cost for ' + escapeHtml(product.name) +
            ', shared across all branches"><small>' + costHelp + "</small></div></td>" +
            '<td><button class="secondary-button picker-remove-item" type="button" data-remove-product="' +
              escapeHtml(identity) + '" aria-label="Remove ' + escapeHtml(itemDisplayName(product, variant)) + '">Remove</button></td></tr>';
        }).join("");
        renderSelectionSummary();
        return;
      }
      rowsBody.innerHTML = visibleProducts.map(function (entry) {
        const product = entry.product;
        const variant = entry.variant;
        const branch = entry.branch;
        const stock = entry.stock;
        const id = String(product.id);
        const variantId = variant ? String(variant.id) : "";
        const storeId = String(branch.id);
        const saved = existing.get(draftKey(storeId, id, variantId || null));
        const quantity = saved ? saved.quantity : "";
        const costSuggestion = suggestedUnitCost(product, storeId, variant);
        const unitCost = saved && saved.unitCost !== undefined
          ? saved.unitCost
          : costSuggestion === null ? "" : costSuggestion.toFixed(2);
        const statusLabel = entry.status === "low" ? "Low Stock" : entry.status === "below" ? "Below Optimal" : "Optimal";
        return '<tr data-picker-row data-product-id="' + escapeHtml(id) + '" data-variant-id="' + escapeHtml(variantId) + '" data-store-id="' + escapeHtml(storeId) + '" data-stock-status="' + entry.status + '">' +
          '<td><strong data-picker-item-name>' + escapeHtml(itemDisplayName(product, variant)) + '</strong><small class="picker-stock-status">' + statusLabel + '</small></td>' +
          (grouped ? "<td>" + escapeHtml(branch.name) + "</td>" : "") +
          '<td>' + escapeHtml(stock.inStock) + '</td>' +
          '<td><input data-planned-quantity type="number" min="0.001" step="0.001" ' +
          'value="' + escapeHtml(quantity) + '" aria-label="Quantity to buy for ' + escapeHtml(product.name) + " at " + escapeHtml(branch.name) + '">' +
          '</td>' +
          '<td><input data-planned-cost type="number" min="0" max="99999999.99" step="0.01" required ' +
          'value="' + escapeHtml(unitCost) + '" aria-label="Suggested unit cost for ' + escapeHtml(itemDisplayName(product, variant)) + " at " + escapeHtml(branch.name) + ', editable">' +
          '<small>' + (costSuggestion === null
            ? "No registered cost; enter the expected cost."
            : "Suggested: " + escapeHtml(formatPeso(costSuggestion)) + " (editable)") + '</small></td>' +
          '<td><button class="secondary-button picker-remove-item" type="button" data-remove-product="' +
          escapeHtml(entry.identity) + '" aria-label="Remove ' + escapeHtml(itemDisplayName(product, variant)) + '">Remove</button></td></tr>';
      }).join("");
      renderSelectionSummary();
    }

    function openAddItemModal() {
      const branches = selectedBranches();
      if (!branches.length) return;
      const displayedItems = new Set(Array.from(rowsBody.querySelectorAll("[data-picker-row]"))
        .map(function (row) { return itemIdentity(row.dataset.productId, row.dataset.variantId || null); }));
      const availableItems = products.reduce(function (items, product) {
        const variants = Array.isArray(product.variants) && product.variants.length ? product.variants : [null];
        variants.forEach(function (variant) {
          const identity = itemIdentity(product.id, variant && variant.id);
          if (!displayedItems.has(identity) && branches.some(function (branch) {
            return productStockAtBranch(product, branch.id, variant) !== null;
          })) {
            items.push({ product, variant, identity });
          }
        });
        return items;
      }, []).sort(function (left, right) {
        return itemDisplayName(left.product, left.variant).localeCompare(itemDisplayName(right.product, right.variant));
      });
      if (!availableItems.length) {
        setMessage("All available items for the selected branch or branches are already listed.", false);
        return;
      }
      addItemSelect.innerHTML = '<option value="">Select an item</option>' + availableItems.map(function (item) {
        return '<option value="' + escapeHtml(item.identity) + '">' +
          escapeHtml(itemDisplayName(item.product, item.variant)) + "</option>";
      }).join("");
      confirmAddItemButton.disabled = true;
      addItemModal.hidden = false;
      addItemSelect.focus();
    }

    function closeAddItemModal() {
      addItemModal.hidden = true;
      addItemButton.focus();
    }

    function addSelectedItem() {
      const identity = addItemSelect.value;
      if (!identity) return;
      addedProductIds.add(identity);
      removedProductIds.delete(identity);
      addItemModal.hidden = true;
      renderRows();
      const row = Array.from(rowsBody.querySelectorAll("[data-picker-row]")).find(function (entry) {
        return itemIdentity(entry.dataset.productId, entry.dataset.variantId || null) === identity;
      });
      const quantityInput = row && row.querySelector("[data-planned-quantity]");
      if (quantityInput) {
        quantityInput.focus();
        quantityInput.scrollIntoView({ block: "nearest" });
      }
      setMessage("Item added. Enter its quantity to buy and unit cost.", false);
    }

    function renderSelectionSummary() {
      const rows = Array.from(rowsBody.querySelectorAll("[data-picker-row]"));
      saveButton.disabled = isSaving || !selectedBranches().length || !rows.length;
    }

    function openSaveConfirmation() {
      if (saveButton.disabled) return;
      const missingQuantities = getRowsMissingQuantity();
      confirmationMode = missingQuantities.length ? "missing-quantity" : "save";
      missingQuantityList.replaceChildren();
      if (missingQuantities.length) {
        confirmationDescription.textContent = isGroupedPlan()
          ? "Add a Qty to Buy for each of these items in at least one branch:"
          : "Add a Qty to Buy for each of these items before saving:";
        missingQuantities.forEach(function (name) {
          const item = document.createElement("li");
          item.textContent = name;
          missingQuantityList.appendChild(item);
        });
        missingQuantityList.hidden = false;
        cancelSaveButton.hidden = true;
        confirmSaveButton.textContent = "OK";
      } else {
        confirmationDescription.textContent = isGroupedPlan()
          ? "Are you sure you want to save this grouped purchase plan for the selected branches?"
          : "Are you sure you want to save this purchase list with all the displayed items?";
        missingQuantityList.hidden = true;
        cancelSaveButton.hidden = false;
        confirmSaveButton.textContent = "OK";
      }
      confirmationModal.hidden = false;
      (missingQuantities.length ? confirmSaveButton : cancelSaveButton).focus();
    }

    function closeSaveConfirmation() {
      if (isSaving) return;
      confirmationModal.hidden = true;
      cancelSaveButton.hidden = false;
      missingQuantityList.hidden = true;
      saveButton.focus();
    }

    function getRowsMissingQuantity() {
      const rows = Array.from(rowsBody.querySelectorAll("[data-picker-row]"));
      if (isGroupedPlan()) {
        const quantitiesByItem = new Map();
        rows.forEach(function (row) {
          const identity = itemIdentity(row.dataset.productId, row.dataset.variantId || null);
          if (!quantitiesByItem.has(identity)) quantitiesByItem.set(identity, { quantity: 0, name: "" });
          const entry = quantitiesByItem.get(identity);
          const input = row.querySelector("[data-planned-quantity]");
          const quantity = Number(input.value);
          if (input.value.trim() && Number.isFinite(quantity) && quantity > 0) entry.quantity += quantity;
          const name = row.closest("tr").querySelector("[data-picker-item-name]");
          if (name) entry.name = name.textContent.trim();
        });
        return Array.from(quantitiesByItem.values()).filter(function (entry) {
          return entry.quantity <= 0;
        }).map(function (entry) { return entry.name || "Unnamed item"; });
      }
      return rows.filter(function (row) {
        const quantityInput = row.querySelector("[data-planned-quantity]");
        const quantity = Number(quantityInput.value);
        return !quantityInput.value.trim() || !Number.isFinite(quantity) || quantity <= 0;
      }).map(function (row) {
        const name = row.querySelector("[data-picker-item-name]");
        return name ? name.textContent.trim() : "Unnamed item";
      });
    }

    async function saveList() {
      const rows = Array.from(rowsBody.querySelectorAll("[data-picker-row]"));
      confirmationModal.hidden = true;
      const missingQuantities = getRowsMissingQuantity();
      if (missingQuantities.length) {
        openSaveConfirmation();
        return;
      }
      const grouped = isGroupedPlan();
      const allocationsByBranch = new Map();
      let hasInvalidRow = false;
      rows.forEach(function (row) {
        const quantityInput = row.querySelector("[data-planned-quantity]");
        const quantity = Number(quantityInput.value);
        const costInput = plannedCostInput(row);
        const unitCost = costInput.value.trim() === "" ? null : Number(costInput.value);
        if (grouped && !quantityInput.value.trim()) return;
        if (!Number.isInteger(Number(row.dataset.productId)) || !Number.isFinite(quantity) || quantity <= 0 ||
          !Number.isFinite(unitCost) || unitCost < 0 || unitCost > 99999999.99) {
          hasInvalidRow = true;
          return;
        }
        const storeId = Number(row.dataset.storeId);
        if (!allocationsByBranch.has(storeId)) allocationsByBranch.set(storeId, []);
        allocationsByBranch.get(storeId).push({
          productId: Number(row.dataset.productId),
          variantId: Number(row.dataset.variantId) || null,
          plannedQuantity: quantity,
          unitCost: unitCost
        });
      });
      const allocations = Array.from(allocationsByBranch.entries()).map(function (entry) {
        return { storeId: entry[0], items: entry[1] };
      });
      if (!allocations.length || hasInvalidRow || (!grouped && allocations.length !== 1)) {
        setMessage("Add valid quantities and planned unit costs for the branch allocations you want to save.", true);
        return;
      }
      if (grouped && allocations.length < 2) {
        setMessage("A grouped purchase plan needs quantities assigned to at least two selected branches.", true);
        return;
      }
      isSaving = true;
      confirmationModal.hidden = true;
      saveButton.disabled = true;
      saveButton.textContent = "Saving...";
      try {
        if (purchaseList) {
          const result = await window.SakamotoApi.updateManualPurchaseList(purchaseList.id, {
            items: allocations[0].items,
            notes: purchaseList.notes
          });
          window.location.href = "manual-purchase-list-details.html?id=" +
            encodeURIComponent(result.manualPurchaseList.id);
        } else if (grouped) {
          const result = await window.SakamotoApi.createGroupedManualPurchaseList({ allocations: allocations });
          window.location.href = "manual-purchase-list-details.html?groupId=" +
            encodeURIComponent(result.manualPurchaseListGroup.id);
        } else {
          const result = await window.SakamotoApi.createManualPurchaseList(allocations[0]);
          window.location.href = "manual-purchase-list-details.html?id=" +
            encodeURIComponent(result.manualPurchaseList.id);
        }
      } catch (error) {
        isSaving = false;
        saveButton.textContent = purchaseList ? "Save Changes" : "Save";
        renderSelectionSummary();
        setMessage(error.message || "Unable to save the purchase list.", true);
      }
    }

    function setMessage(text, isError) {
      message.textContent = text;
      message.classList.toggle("is-error", Boolean(isError));
    }

    function plannedCostInput(row) {
      const costs = Array.from(row.closest("tr").querySelectorAll("[data-planned-cost]"));
      if (costs.length <= 1) return costs[0] || row.querySelector("[data-planned-cost]");
      const storeId = row.dataset.storeId;
      return costs.find(function (input) {
        return input.dataset.storeId === storeId;
      });
    }

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }

    function addStyles() {
      const style = document.createElement("style");
      style.textContent = `
        .manual-list-picker{display:grid;gap:16px;min-width:0}.owner-page.owner-page .manual-list-picker,.manager-page.manager-page .manual-list-picker{margin-top:20px!important}.owner-page .manual-list-picker,.manager-page .manual-list-picker{font-family:Arial,Helvetica,sans-serif}.owner-page.owner-page .manual-list-picker .page-title h1,.manager-page.manager-page .manual-list-picker .page-title h1{color:#222!important;font-size:1.15rem!important;font-weight:700!important}.owner-page.owner-page .manual-list-picker .table-header h2,.manager-page.manager-page .manual-list-picker .table-header h2{color:#222!important;font-size:.95rem!important;font-weight:700!important}.manual-list-picker .page-toolbar{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.manual-list-picker .page-title p{margin:5px 0 0;color:#667085}
        .list-picker-controls{position:relative;z-index:200;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding:24px 20px;background:#fff;border:1px solid #d5d7db}.list-picker-controls:has(.picker-dropdown-input[aria-expanded="true"]){z-index:11000!important}
        .picker-branch-selection[hidden]{display:none!important}.picker-branch-selection{grid-column:1/-1;display:grid;gap:8px;color:#333;font-size:.82rem}.picker-branch-selection>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}.picker-branch-selection label{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid #d5d7db;background:#fff;font-weight:400}.picker-branch-selection input{width:16px;height:16px;accent-color:#20242a}.picker-branch-selection small{color:#667085;font-weight:400}
        .list-picker-controls>label{display:grid;gap:7px;color:#333;font-size:.82rem;font-weight:600}.picker-dropdown{position:relative;min-width:0}.picker-dropdown::after{position:absolute;top:50%;right:12px;width:12px;height:12px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='m2 4 4 4 4-4' fill='none' stroke='%235f6874' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5'/%3E%3C/svg%3E");background-position:center;background-repeat:no-repeat;background-size:12px 12px;content:"";pointer-events:none;transform:translateY(-50%)}.picker-source-select[hidden]{display:none!important}.list-picker-controls .picker-dropdown-input{box-sizing:border-box;width:100%;min-height:40px;padding:6px 30px 6px 8px;border:1px solid #bbbbbb;border-radius:2px;background:#fff;color:#222;font-family:inherit;font-size:.9rem;font-weight:400;cursor:pointer}.list-picker-controls .picker-dropdown-input:focus{outline:2px solid rgba(32,36,42,.2);outline-offset:1px}.picker-dropdown-options{position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:80;max-height:220px;overflow-y:auto;border:1px solid #bbbbbb;border-radius:2px;background:#fff;box-shadow:0 10px 24px rgba(0,0,0,.16);padding:4px 0}.picker-dropdown-options[hidden]{display:none!important}.picker-dropdown-option{display:flex;align-items:center;width:100%;min-height:36px;border:0;background:#fff;color:#222;padding:8px 12px;text-align:left;font:inherit;font-size:.9rem;font-weight:400;cursor:pointer}.picker-dropdown-option:hover,.picker-dropdown-option:focus,.picker-dropdown-option.is-active,.picker-dropdown-option[aria-selected=true]{background:#f3f5f7;outline:0}
        .manual-list-picker .table-panel{overflow:visible;background:#fff;border:1px solid #d5d7db}.manual-list-picker .table-header{padding:10px 14px}.manual-list-picker .table-header .table-title-group{gap:4px}.manual-list-picker .table-header h2{margin:0}        .manual-list-picker .items-table{width:100%;border-collapse:collapse}.manual-list-picker .items-table th{padding:9px 12px;background:#fff1f3;color:#c8102e;text-align:left;white-space:nowrap;font-size:.86rem;font-weight:700}                .manual-list-picker .items-table td{padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:middle;color:#222;font-size:.86rem;font-weight:400}.manual-list-picker .items-table th:nth-child(2),.manual-list-picker .items-table td:nth-child(2){text-align:center}.manual-list-picker .items-table td:nth-child(4) [data-planned-cost]{margin-top:12px}.manual-list-picker .items-table td small{display:block;margin-top:3px;color:#667085;font-size:12px}.manual-list-picker[data-grouped-plan=true] .items-table th:nth-child(n+2),.manual-list-picker[data-grouped-plan=true] .items-table td:nth-child(n+2){text-align:center}.manual-list-picker[data-grouped-plan=true] .picker-branch-line{display:flex;min-height:64px;align-items:center;justify-content:center;border-bottom:1px solid #eef0f2}.manual-list-picker[data-grouped-plan=true] .picker-branch-line:last-child{border-bottom:0}.manual-list-picker[data-grouped-plan=true] .picker-shared-cost{display:flex;min-height:100%;flex-direction:column;align-items:center;justify-content:center;gap:6px}.manual-list-picker[data-grouped-plan=true] .picker-shared-cost small{white-space:normal}.manual-list-picker[data-grouped-plan=true] .picker-shared-cost [data-planned-cost]{margin:0}.manual-list-picker[data-grouped-plan=true] .picker-branch-line input[type=number]{width:120px;max-width:100%;padding:7px;border:1px solid #cfd4dc;border-radius:4px}.manual-list-picker[data-grouped-plan=true] .picker-branch-line small{white-space:nowrap}
        .manual-list-picker .table-header{display:flex;align-items:center;justify-content:space-between;gap:12px}.picker-add-item{min-height:34px;padding:0 12px;white-space:nowrap}
        .manual-list-picker .items-table input[type=number]{width:120px;max-width:100%;padding:7px;border:1px solid #cfd4dc;border-radius:4px}.manual-list-picker .picker-remove-item{min-height:34px;padding:0 10px;border:1px solid #cfd4dc;border-radius:4px;background:#fff;color:#344054;font:inherit;font-size:.82rem;cursor:pointer}.manual-list-picker .picker-remove-item:hover{border-color:#b4233b;color:#b4233b}.picker-stock-status{color:#8a4b08!important;font-weight:700}
        .list-picker-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:58px;padding:10px 16px;border-top:1px solid #e5e7eb;background:#fff;font-size:.9rem;font-weight:400}.list-picker-footer button{margin-left:auto}.list-picker-message{min-height:0;margin:0;color:#24633b}.list-picker-message:empty{display:none}.list-picker-message.is-error{color:#b42318}
        .purchase-list-add-item-backdrop{position:fixed;inset:0;z-index:15000;display:grid;place-items:center;padding:20px;background:rgba(17,24,39,.45)}.purchase-list-add-item-backdrop[hidden]{display:none!important}.purchase-list-add-item-modal{box-sizing:border-box;width:min(440px,100%);padding:24px;border:1px solid #d5d7db;border-radius:6px;background:#fff;box-shadow:0 18px 50px rgba(17,24,39,.24);font-family:Arial,Helvetica,sans-serif}.purchase-list-add-item-modal h2{margin:0 0 18px;color:#222;font-size:1.05rem}.purchase-list-add-item-modal label{display:grid;gap:8px;margin-bottom:22px;color:#444;font-size:.88rem;font-weight:600}.purchase-list-add-item-modal select{min-height:40px;padding:7px 10px;border:1px solid #cfd4dc;border-radius:4px;background:#fff;color:#222;font:inherit;font-weight:400}.purchase-list-add-item-modal .purchase-list-confirm-actions{margin-top:8px}
        .purchase-list-confirm-backdrop{position:fixed;inset:0;z-index:15000;display:grid;place-items:center;padding:20px;background:rgba(17,24,39,.45)}.purchase-list-confirm-backdrop[hidden]{display:none!important}.purchase-list-confirm-modal{box-sizing:border-box;width:min(440px,100%);max-height:min(80vh,560px);overflow-y:auto;padding:24px;border:1px solid #d5d7db;border-radius:6px;background:#fff;box-shadow:0 18px 50px rgba(17,24,39,.24);font-family:Arial,Helvetica,sans-serif}.purchase-list-confirm-modal h2{margin:0;color:#222;font-size:1.05rem;font-weight:700}.purchase-list-confirm-modal p{margin:12px 0 22px;color:#444;font-size:.9rem;line-height:1.5}.purchase-list-missing-items{max-height:240px;overflow-y:auto;margin:-10px 0 20px;padding-left:22px;color:#222;font-size:.9rem;line-height:1.6}.purchase-list-missing-items[hidden]{display:none!important}.purchase-list-confirm-actions{display:flex;justify-content:flex-end;gap:10px}.purchase-list-confirm-actions button{min-height:36px;padding:0 14px;border:1px solid #bbb;border-radius:2px;font:inherit;font-size:.88rem;font-weight:600;cursor:pointer}.purchase-list-confirm-actions .secondary-button{background:#f5f5f5;color:#222}.purchase-list-confirm-actions .primary-button{background:#20242a;border-color:#20242a;color:#fff}
        @media(max-width:760px){.list-picker-controls{grid-template-columns:1fr}.manual-list-picker .page-toolbar{flex-direction:column}.manual-list-picker .page-toolbar>a{width:100%;text-align:center}.list-picker-footer{align-items:stretch;flex-direction:column}.list-picker-footer button{width:100%}}
      `;
      document.head.appendChild(style);
    }
  });
})();
