(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    addInventoryCountFormStyles();

    const activeNumber = new URLSearchParams(window.location.search).get("count") || "";
    let branches = [];
    let products = [];
    let selectedItems = [];
    let isSaving = false;
    const liveRefreshIntervalMs = 10000;

    page.innerHTML = [
      '<section class="count-form-page" aria-label="Inventory count setup">',
        '<div class="page-toolbar">',
          '<div class="page-title"><h1>' + (activeNumber ? "Edit Inventory Count" : "Add Inventory Count") + '</h1></div>',
        '</div>',
        '<section class="form-card" aria-label="Inventory count details">',
          '<div class="form-grid">',
            '<div class="field store-field" data-store-field>',
              '<label for="branch">Branch</label>',
              '<select id="branch"><option value="">Loading branches...</option></select>',
              '<div class="auto-branch-context" data-auto-branch-context hidden></div>',
            '</div>',
            '<div class="field full">',
              '<label for="notes">Notes</label>',
              '<textarea id="notes" maxlength="500" placeholder="Add notes for this count"></textarea>',
              '<div class="note-meta"><span data-note-count>0</span> / 500</div>',
            '</div>',
            '<div class="field full">',
              '<span class="field-label">Count Type</span>',
              '<div class="type-options">',
                '<label class="type-option"><input type="radio" name="countType" value="Partial" checked> Partial</label>',
                '<label class="type-option"><input type="radio" name="countType" value="Full"> Full</label>',
              '</div>',
            '</div>',
          '</div>',
        '</section>',
        '<section class="form-card" aria-label="Inventory count items">',
          '<div class="section-header">',
            '<h2>Items</h2>',
            '<div class="section-actions">',
              '<button class="secondary-button group-add-button add-category-button" type="button">Add by Category</button>',
              '<button class="secondary-button group-add-button add-supplier-button" type="button">Add by Supplier</button>',
            '</div>',
          '</div>',
          '<div class="table-wrap keep-table-wrap">',
            '<table class="items-table keep-table">',
              '<thead>',
                '<tr>',
                  '<th>Item Name</th>',
                  '<th>Barcode</th>',
                  '<th>Current Stock</th>',
                  '<th></th>',
                '</tr>',
              '</thead>',
              '<tbody data-items-body></tbody>',
            '</table>',
          '</div>',
          '<div class="message-line" data-message>Select a branch first.</div>',
        '</section>',
        '<div class="form-actions">',
          '<button class="secondary-button cancel-button" type="button">Cancel</button>',
          '<button class="primary-button save-button" type="button">Save Draft</button>',
        '</div>',
        '<div class="count-modal-backdrop" data-group-modal hidden>',
          '<div class="count-modal" role="dialog" aria-modal="true" aria-labelledby="group-modal-title">',
            '<div class="count-modal-header">',
              '<h2 id="group-modal-title">Add by Category</h2>',
              '<button class="secondary-button modal-close-button" type="button" aria-label="Close">Close</button>',
            '</div>',
            '<div class="field">',
              '<label for="group-picker">Select</label>',
              '<select id="group-picker"></select>',
            '</div>',
            '<div class="count-modal-meta" data-group-meta></div>',
            '<div class="count-modal-actions">',
              '<button class="secondary-button modal-cancel-button" type="button">Cancel</button>',
              '<button class="primary-button modal-add-button" type="button">Add Items</button>',
            '</div>',
          '</div>',
        '</div>',
      '</section>'
    ].join("");

    const storeSelect = page.querySelector("#branch");
    const storeField = page.querySelector("[data-store-field]");
    const autoBranchContext = page.querySelector("[data-auto-branch-context]");
    const notesInput = page.querySelector("#notes");
    const noteCount = page.querySelector("[data-note-count]");
    const itemsBody = page.querySelector("[data-items-body]");
    const messageLine = page.querySelector("[data-message]");
    const groupModal = page.querySelector("[data-group-modal]");
    const groupModalTitle = page.querySelector("#group-modal-title");
    const groupPicker = page.querySelector("#group-picker");
    const groupMeta = page.querySelector("[data-group-meta]");
    let activeGroupPicker = null;
    let activeItemSuggestion = null;

    notesInput.addEventListener("input", function () {
      noteCount.textContent = notesInput.value.length;
    });

    storeSelect.addEventListener("change", function () {
      selectedItems = [];
      closeItemSuggestions();
      if (selectedCountType() === "Full") addProducts(availableProductsForBranch());
      renderItems();
      setMessage(storeSelect.value ? "Add items for this inventory count setup." : "Select a branch first.");
    });

    page.querySelectorAll('input[name="countType"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        selectedItems = [];
        closeItemSuggestions();
        if (selectedCountType() === "Full") addProducts(availableProductsForBranch());
        renderItems();
      });
    });

    page.querySelector(".add-category-button").addEventListener("click", function () {
      openGroupModal("category", "category");
    });

    page.querySelector(".add-supplier-button").addEventListener("click", function () {
      openGroupModal("primarySupplier", "supplier");
    });

    page.querySelector(".modal-close-button").addEventListener("click", closeGroupModal);
    page.querySelector(".modal-cancel-button").addEventListener("click", closeGroupModal);
    page.querySelector(".modal-add-button").addEventListener("click", addItemsFromModal);
    groupPicker.addEventListener("change", updateGroupMeta);
    groupModal.addEventListener("click", function (event) {
      if (event.target === groupModal) closeGroupModal();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !groupModal.hidden) closeGroupModal();
      if (event.key === "Escape") closeItemSuggestions();
    });
    document.addEventListener("click", function (event) {
      if (event.target.closest(".count-item-suggestions") || event.target.closest(".search-item-input")) return;
      closeItemSuggestions();
    });

    page.querySelector(".cancel-button").addEventListener("click", function () {
      window.location.href = activeNumber ? detailsHref(activeNumber) : listHref();
    });

    page.querySelector(".save-button").addEventListener("click", saveDraft);

    loadData();
    renderItems();
    window.setInterval(refreshAvailableProducts, liveRefreshIntervalMs);
    window.addEventListener("focus", refreshAvailableProducts);
    window.addEventListener("sakamoto:inventory-updated", refreshAvailableProducts);
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt") refreshAvailableProducts();
    });

    async function loadData() {
      try {
        const requests = [
          window.SakamotoApi.getStores(),
          window.SakamotoApi.getProducts()
        ];
        if (activeNumber) requests.push(window.SakamotoApi.getInventoryCount(activeNumber));
        const results = await Promise.all(requests);
        branches = results[0].stores || [];
        products = (results[1].products || []).filter(Boolean);
        renderBranchOptions();
        if (activeNumber) applyExistingCount(results[2].inventoryCount);
        applyBranchAccessContext();
        renderItems();
      } catch (error) {
        storeSelect.innerHTML = '<option value="">Unable to load branches</option>';
        setMessage(error.message || "Unable to load inventory records.", true);
      }
    }

    async function refreshAvailableProducts() {
      if (isSaving || document.hidden || !storeSelect.value) return;
      try {
        const result = await window.SakamotoApi.getProducts();
        products = (result.products || products).filter(Boolean);
        selectedItems.forEach(function (item) {
          const product = products.find(function (candidate) {
            return String(candidate.id) === String(item.productId);
          });
          if (!product) return;
          const entry = availableProductsForBranch().find(function (candidate) {
            return String(candidate.productId) === String(item.productId) &&
              String(candidate.variantId || "") === String(item.variantId || "");
          });
          if (entry) item.expectedStock = stockForBranch(entry, storeSelect.value);
          item.unitCost = unitCostForBranch(product, storeSelect.value);
        });
        renderItems();
      } catch (error) {}
    }

    function applyExistingCount(count) {
      if (!count) return;
      storeSelect.value = String(count.storeId || "");
      notesInput.value = count.notes || "";
      noteCount.textContent = notesInput.value.length;
      page.querySelectorAll('input[name="countType"]').forEach(function (radio) {
        radio.checked = radio.value === (count.type || "Partial");
      });
      selectedItems = (count.items || []).map(function (item) {
        return normalizeSelectedItem(item);
      });
      setMessage("Update the setup, then save the draft.");
    }

    function renderBranchOptions() {
      if (!branches.length) {
        storeSelect.innerHTML = '<option value="">No branches available</option>';
        return;
      }
      storeSelect.innerHTML = '<option value="">Select branch</option>' + branches.map(function (store) {
        return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + '</option>';
      }).join("");
    }

    function applyBranchAccessContext() {
      const singleBranch = branches.length === 1 ? branches[0] : null;
      storeField.classList.toggle("single-branch-mode", Boolean(singleBranch));

      if (!singleBranch) {
        storeSelect.hidden = false;
        storeSelect.disabled = false;
        autoBranchContext.hidden = true;
        if (!storeSelect.value) setMessage(branches.length ? "Select a branch first." : "No branches are assigned to this account.", !branches.length);
        return;
      }

      storeSelect.value = String(singleBranch.id);
      storeSelect.hidden = true;
      storeSelect.disabled = true;
      autoBranchContext.hidden = false;
      autoBranchContext.innerHTML = [
        '<span>Assigned branch</span>',
        '<strong>' + escapeHtml(singleBranch.name) + '</strong>'
      ].join("");
      setMessage(activeNumber ? "Update the setup, then save the draft." : "Using your assigned branch. Add items for this inventory count setup.");
    }

    function renderItems() {
      closeItemSuggestions();
      if (!storeSelect.value) {
        itemsBody.innerHTML = '<tr class="empty-row"><td colspan="4">Select a branch before adding items.</td></tr>';
        return;
      }

      const searchRow = [
        '<tr>',
          '<td class="count-item-selection-cell" colspan="2">',
            '<input class="table-input search-item-input" type="text" autocomplete="off" placeholder="Search item or scan barcode" aria-label="Search item or scan barcode" ' + (selectedCountType() === "Full" ? "disabled" : "") + '>',
          '</td>',
          '<td>-</td><td></td>',
        '</tr>'
      ].join("");

      const rows = selectedItems.map(function (item, index) {
        return [
          '<tr data-index="' + index + '">',
            '<td><div class="item-name"><strong>' + escapeHtml(item.name) + '</strong><span>' + escapeHtml(item.category || "No category") + '</span></div></td>',
            '<td>' + escapeHtml(item.sku || "-") + '</td>',
            '<td>' + formatNumber(item.expectedStock) + '</td>',
            '<td><button class="secondary-button remove-item-button" type="button">Remove</button></td>',
          '</tr>'
        ].join("");
      }).join("");

      itemsBody.innerHTML = rows + (selectedCountType() === "Partial" ? searchRow : "");

      const searchInput = itemsBody.querySelector(".search-item-input");
      if (searchInput) {
        searchInput.addEventListener("input", function () {
          renderItemSuggestions(searchInput);
        });
        searchInput.addEventListener("focus", function () {
          renderItemSuggestions(searchInput);
        });
        searchInput.addEventListener("change", addSearchItem);
        searchInput.addEventListener("keydown", function (event) {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            moveItemSuggestion(event.key === "ArrowDown" ? 1 : -1);
            return;
          }
          if (event.key === "Escape") {
            closeItemSuggestions();
            return;
          }
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (chooseActiveItemSuggestion()) return;
          addSearchItem();
        });
        function addSearchItem() {
          const query = normalizeSearch(searchInput.value);
          const availableProducts = availableProductsForBranch();
          const item = availableProducts.find(function (product) {
            return matchesSearch(product, query);
          });
          if (item) {
            addProducts([item]);
            setMessage("");
            searchInput.value = "";
            closeItemSuggestions();
          } else if (query && availableProducts.some(function (product) {
            return matchesSuggestionSearch(product, query);
          })) {
            setMessage("Select a matching item from the suggestions.");
          } else if (query) {
            setMessage("No item found for that name or barcode.", true);
          }
        }
      }

      itemsBody.querySelectorAll("tr[data-index]").forEach(function (row) {
        const index = Number(row.dataset.index);
        row.querySelector(".remove-item-button").addEventListener("click", function () {
          selectedItems.splice(index, 1);
          renderItems();
        });
      });
    }

    function renderItemSuggestions(input) {
      if (!input || input.disabled) return closeItemSuggestions();
      const query = normalizeSearch(input.value);
      const selectedIds = selectedProductIds();
      const candidates = availableProductsForBranch().filter(function (product) {
        return !selectedIds.has(inventoryItemKey(productId(product), product.variantId)) &&
          matchesSuggestionSearch(product, query);
      }).sort(function (left, right) {
        const leftName = normalizeSearch(left.name || left.itemName || left.item_name);
        const rightName = normalizeSearch(right.name || right.itemName || right.item_name);
        return leftName.localeCompare(rightName) ||
          normalizeSearch(productBarcode(left)).localeCompare(normalizeSearch(productBarcode(right)));
      });

      if (!candidates.length) {
        closeItemSuggestions();
        return;
      }

      if (!activeItemSuggestion) {
        const panel = document.createElement("div");
        panel.className = "count-item-suggestions";
        document.body.appendChild(panel);
        activeItemSuggestion = { panel: panel, input: input, products: [], index: 0 };
      }

      activeItemSuggestion.input = input;
      activeItemSuggestion.products = candidates;
      activeItemSuggestion.index = 0;
      activeItemSuggestion.panel.innerHTML = candidates.map(function (product, index) {
        return [
          '<button class="count-item-option' + (index === 0 ? " is-active" : "") + '" type="button" data-product-id="' + escapeHtml(productId(product)) + '">',
            '<span class="count-item-option-name">' + escapeHtml(product.name || product.itemName || product.item_name || "Unnamed item") + '</span>',
            '<span class="count-item-option-barcode">' + escapeHtml(productBarcode(product) || "No barcode") + '</span>',
          '</button>'
        ].join("");
      }).join("");

      activeItemSuggestion.panel.querySelectorAll(".count-item-option").forEach(function (button, index) {
        button.addEventListener("mousedown", function (event) {
          event.preventDefault();
          selectSuggestedItem(index);
        });
      });
      positionItemSuggestions(input);
    }

    function closeItemSuggestions() {
      if (!activeItemSuggestion) return;
      activeItemSuggestion.panel.remove();
      activeItemSuggestion = null;
    }

    function moveItemSuggestion(step) {
      if (!activeItemSuggestion || !activeItemSuggestion.products.length) return;
      const total = activeItemSuggestion.products.length;
      activeItemSuggestion.index = (activeItemSuggestion.index + step + total) % total;
      activeItemSuggestion.panel.querySelectorAll(".count-item-option").forEach(function (button, index) {
        button.classList.toggle("is-active", index === activeItemSuggestion.index);
      });
    }

    function chooseActiveItemSuggestion() {
      if (!activeItemSuggestion || !activeItemSuggestion.products.length) return false;
      selectSuggestedItem(activeItemSuggestion.index);
      return true;
    }

    function selectSuggestedItem(index) {
      if (!activeItemSuggestion) return;
      const product = activeItemSuggestion.products[index];
      const input = activeItemSuggestion.input;
      if (!product) return;
      addProducts([product]);
      setMessage("");
      if (input) input.value = "";
      closeItemSuggestions();
    }

    function positionItemSuggestions(input) {
      if (!activeItemSuggestion || !input) return;
      const rect = input.getBoundingClientRect();
      activeItemSuggestion.panel.style.left = rect.left + "px";
      activeItemSuggestion.panel.style.top = (rect.bottom + 6) + "px";
      activeItemSuggestion.panel.style.width = rect.width + "px";
    }

    function matchesSuggestionSearch(item, query) {
      if (!query) return true;
      return [
        item.name,
        item.itemName,
        item.item_name,
        item.barcode,
        item.variantBarcode,
        item.variant_barcode,
        item.sku,
        item.productCode,
        item.product_code
      ].some(function (value) {
        return normalizeSearch(value).includes(query);
      });
    }

    function selectedProductIds() {
      return new Set(selectedItems.map(function (item) {
        return inventoryItemKey(item.productId, item.variantId);
      }));
    }

    function productId(product) {
      return product.productId || product.product_id || product.id || "";
    }

    function productBarcode(product) {
      return product.barcode || product.variantBarcode || product.variant_barcode ||
        product.sku || product.productCode || product.product_code || "";
    }

    function addProducts(nextProducts) {
      const seen = new Set(selectedItems.map(function (item) {
        return inventoryItemKey(item.productId, item.variantId);
      }));
      nextProducts.forEach(function (product) {
        const key = inventoryItemKey(product.productId || product.id, product.variantId);
        if (seen.has(key)) return;
        seen.add(key);
        selectedItems.push(normalizeSelectedItem(product));
      });
      renderItems();
    }

    function normalizeSelectedItem(item) {
      const expected = Number(item.expectedStock ?? stockForBranch(item, storeSelect.value) ?? item.inStock ?? item.in_stock ?? 0) || 0;
      return {
        productId: item.productId || item.product_id || item.id,
        variantId: item.variantId || item.variant_id || null,
        name: item.name || item.itemName || item.item_name || "",
        sku: item.sku || item.barcode || item.variantBarcode || item.variant_barcode ||
          item.productCode || item.product_code || "",
        category: item.category || "",
        primarySupplier: item.primarySupplier || item.primary_supplier || "No supplier",
        expectedStock: expected,
        counted: Number(item.counted ?? item.countedStock ?? item.counted_stock ?? 0) || 0,
        reason: item.reason || "",
        unitCost: Number(item.unitCost ?? unitCostForBranch(item, storeSelect.value)) || 0
      };
    }

    function openGroupModal(field, label) {
      if (!storeSelect.value) return setMessage("Select a branch before adding by " + label + ".", true);
      const values = uniqueSorted(availableProductsForBranch().map(function (item) {
        return item[field] || (field === "primarySupplier" ? "No supplier" : "No category");
      }));
      if (!values.length) return setMessage("No " + label + " records are available for the selected branch.", true);
      activeGroupPicker = { field: field, label: label };
      groupModalTitle.textContent = "Add by " + capitalize(label);
      groupPicker.innerHTML = values.map(function (value) {
        return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + '</option>';
      }).join("");
      groupModal.hidden = false;
      updateGroupMeta();
      groupPicker.focus();
    }

    function closeGroupModal() {
      groupModal.hidden = true;
      activeGroupPicker = null;
    }

    function updateGroupMeta() {
      if (!activeGroupPicker) return;
      const count = matchingGroupProducts().length;
      groupMeta.textContent = count + " item" + (count === 1 ? "" : "s") + " will be added.";
    }

    function addItemsFromModal() {
      if (!activeGroupPicker) return;
      addProducts(matchingGroupProducts());
      closeGroupModal();
    }

    function matchingGroupProducts() {
      if (!activeGroupPicker) return [];
      const normalized = groupPicker.value.trim().toLowerCase();
      return availableProductsForBranch().filter(function (item) {
        const itemValue = item[activeGroupPicker.field] || (activeGroupPicker.field === "primarySupplier" ? "No supplier" : "No category");
        return String(itemValue).toLowerCase() === normalized;
      });
    }

    async function saveDraft() {
      const payload = buildPayload();
      if (!payload) return;
      setSaving(true);
      try {
        const result = activeNumber
          ? await window.SakamotoApi.updateInventoryCount(activeNumber, payload)
          : await window.SakamotoApi.saveInventoryCount(payload);
        window.location.href = detailsHref(result.inventoryCount.number);
      } catch (error) {
        setMessage(error.message || "Unable to save inventory count.", true);
      } finally {
        setSaving(false);
      }
    }

    function buildPayload() {
      const storeId = Number(storeSelect.value || 0);
      if (!storeId) return setMessage("Select a branch before saving.", true), null;
      if (!selectedItems.length) return setMessage("Add at least one item.", true), null;
      return {
        storeId: storeId,
        type: selectedCountType(),
        notes: notesInput.value.trim(),
        items: selectedItems
      };
    }

    function availableProductsForBranch() {
      const storeId = Number(storeSelect.value || 0);
      if (!storeId) return [];
      return products.reduce(function (items, product) {
        const variants = Array.isArray(product.variants) ? product.variants : [];
        if (product.hasVariants && variants.length) {
          variants.forEach(function (variant) {
            const branchStock = (Array.isArray(variant.storeStocks) ? variant.storeStocks : []).find(function (entry) {
              return Number(entry.storeId || entry.store_id) === storeId;
            });
            if (!branchStock || !isVariantAvailableInBranch(branchStock)) return;
            const stock = countableStockForBranch(branchStock);
            const variantBarcode = variant.barcode || variant.variantBarcode || variant.variant_barcode ||
              product.barcode || product.productCode || product.product_code || "";
            items.push(Object.assign({}, product, {
              productId: product.id,
              variantId: variant.id,
              variantName: variant.name,
              name: product.name + " - " + variant.name,
              barcode: variantBarcode,
              sku: variantBarcode,
              variantBarcode: variantBarcode,
              expectedStock: Number(stock || 0)
            }));
          });
        } else if (hasBranchInventory(product, storeId) && stockForBranch(product, storeId) > 0) {
          items.push(Object.assign({}, product, {
            productId: product.id,
            variantId: null,
            expectedStock: stockForBranch(product, storeId)
          }));
        }
        return items;
      }, []);
    }

    function isVariantAvailableInBranch(stock) {
      return countableStockForBranch(stock) > 0;
    }

    function countableStockForBranch(stock) {
      const sellable = stock.sellableStock ?? stock.sellable_stock;
      return Number(sellable ?? stock.inStock ?? stock.in_stock ?? 0);
    }

    function hasBranchInventory(product, storeId) {
      const id = Number(storeId || 0);
      if (!id) return false;
      const stocks = Array.isArray(product.storeStocks) ? product.storeStocks : [];
      return stocks.some(function (entry) {
        return Number(entry.storeId || entry.store_id) === id;
      });
    }

    function matchesSearch(item, query) {
      const name = normalizeSearch(item.name);
      const barcode = normalizeSearch(productBarcode(item));
      const productCode = normalizeSearch(item.productCode || item.product_code);
      return Boolean(query) && (name === query || barcode === query || productCode === query);
    }

    function normalizeSearch(value) {
      return String(value || "").trim().toLowerCase();
    }

    function stockForBranch(product, storeId) {
      if (product.variantId) return Number(product.expectedStock || 0);
      const stocks = Array.isArray(product.storeStocks) ? product.storeStocks : [];
      const stock = stocks.find(function (entry) {
        return String(entry.storeId || entry.store_id) === String(storeId || "");
      });
      if (stock) return countableStockForBranch(stock);
      return 0;
    }

    function unitCostForBranch(product, storeId) {
      const stocks = Array.isArray(product.storeStocks) ? product.storeStocks : [];
      const stock = stocks.find(function (entry) {
        return String(entry.storeId || entry.store_id) === String(storeId || "");
      });
      return positiveCost(stock && (stock.defaultPurchaseCost ?? stock.default_purchase_cost)) ??
        positiveCost(stock && (stock.effectiveCost ?? stock.effective_cost)) ??
        positiveCost(stock && (stock.latestInventoryCost ?? stock.latest_inventory_cost)) ??
        positiveCost(product.defaultPurchaseCost ?? product.default_purchase_cost) ??
        positiveCost(product.effectiveCost ?? product.effective_cost) ??
        positiveCost(product.cost) ??
        0;
    }

    function inventoryItemKey(productIdValue, variantIdValue) {
      return String(productIdValue || "") + ":" + String(variantIdValue || 0);
    }

    function positiveCost(value) {
      const number = Number(value);
      return Number.isFinite(number) && number > 0 ? number : null;
    }

    function selectedCountType() {
      return page.querySelector('input[name="countType"]:checked').value;
    }

    function setSaving(saving) {
      isSaving = saving;
      page.querySelector(".save-button").disabled = saving;
    }

    function setMessage(message, isError) {
      messageLine.textContent = message;
      messageLine.classList.toggle("error", Boolean(isError));
    }

    function detailsHref(number) {
      return "inventory-count-details.html?count=" + encodeURIComponent(number);
    }

    function listHref() {
      return window.location.pathname.toLowerCase().includes("/manager/")
        ? "Inventory-counts.html"
        : "inventory-counts.html";
    }

    function capitalize(value) {
      const text = String(value || "");
      return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
    }

    function uniqueSorted(values) {
      return Array.from(new Set(values.filter(Boolean))).sort(function (a, b) {
        return String(a).localeCompare(String(b));
      });
    }

    function formatNumber(value) {
      return Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 3 });
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }
  });

  function addInventoryCountFormStyles() {
    if (document.querySelector("#inventory-count-form-styles")) return;
    const style = document.createElement("style");
    style.id = "inventory-count-form-styles";
    style.textContent = [
      ".items-table { min-width: 780px; }",
      ".items-table th:nth-child(3), .items-table td:nth-child(3), .items-table th:last-child, .items-table td:last-child { text-align: right; }",
      ".count-item-selection-cell { position: relative; }",
      ".count-item-suggestions { position: fixed; z-index: 50000; max-height: 300px; overflow-y: auto; border: 1px solid #d8dde3; border-radius: 5px; background: #ffffff; box-shadow: 0 8px 18px rgba(17,24,39,.12); padding: 4px; }",
      ".count-item-option { width: 100%; border: 0; border-radius: 4px; background: #ffffff; color: #111827; cursor: pointer; display: grid; gap: 3px; padding: 9px 10px; text-align: left; }",
      ".count-item-option:hover, .count-item-option.is-active { background: #f5f6f8; }",
      ".count-item-option-name { color: #111827; font-size: .9rem; font-weight: 750; line-height: 1.25; }",
      ".count-item-option-barcode { color: #667085; font-size: .76rem; font-weight: 600; line-height: 1.2; }",
      ".message-line { color: #40556f; font-size: .84rem; font-weight: 700; }",
      ".message-line.error { color: #b42318; }",
      ".store-field.single-branch-mode label { color: #667085; }",
      ".auto-branch-context { display: grid; gap: 4px; min-height: 42px; padding: 10px 12px; border: 1px solid #d0d5dd; border-radius: 8px; background: #FFF1F3; color: #344054; }",
      ".auto-branch-context span { color: #667085; font-size: .76rem; font-weight: 800; letter-spacing: .02em; text-transform: uppercase; }",
      ".auto-branch-context strong { color: #101828; font-size: .95rem; font-weight: 800; }",
      ".empty-row td { padding: 34px 14px; color: #667085; text-align: center !important; }",
      ".group-add-button { background: #ffffff; border-color: #cfd6df; color: #20242a; box-shadow: 0 1px 1px rgba(17,24,39,.04); }",
      ".group-add-button:hover { background: #FFF1F3; border-color: #b8c2cc; }",
      ".count-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: rgba(17,24,39,.32); padding: 20px; }",
      ".count-modal-backdrop[hidden] { display: none; }",
      ".count-modal { width: min(440px, 100%); display: grid; gap: 16px; background: #fff; border: 1px solid #dde1e6; border-radius: 8px; box-shadow: 0 18px 50px rgba(17,24,39,.2); padding: 18px; }",
      ".count-modal-header, .count-modal-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }",
      ".count-modal-header h2 { margin: 0; color: #111827; font-size: 1rem; font-weight: 800; }",
      ".count-modal-meta { color: #667085; font-size: .84rem; font-weight: 700; }",
      ".count-modal-actions { justify-content: flex-end; }"
    ].join("");
    document.head.appendChild(style);
  }
})();
