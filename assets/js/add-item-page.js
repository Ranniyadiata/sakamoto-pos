(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    const isManager = page.classList.contains("manager-page");
    const currentPath = window.location.pathname.toLowerCase();
    const isBarcodeCreationPage = currentPath.endsWith("/barcode-creation.html");
    const isProductEntryPage = currentPath.endsWith("/add-items/add-items.html");
    const usesAddItemsInventoryLayout = isProductEntryPage || isBarcodeCreationPage;
    if (isBarcodeCreationPage) page.dataset.branchSellingPriceLayout = "true";
    const showProductExpirationDate = (!isProductEntryPage && !isBarcodeCreationPage) ||
      new URLSearchParams(window.location.search).get("mode") === "edit";
    const itemListHref = isManager ? "../Item-list.html" : "../item-list.html";

    addAddItemPageStyles();
    page.innerHTML = [
      '<section class="item-form-page" aria-label="Add item form">',
        '<div class="page-topbar">',
          '<div class="page-title">',
            '<h1>Add Item</h1>',
            '<span></span>',
          '</div>',
        '</div>',

        '<section class="form-card scan-card" aria-label="Barcode">',
          '<div class="section-heading">',
            '<h2>Barcode</h2>',
          '</div>',
          '<div class="form-grid two-column barcode-grid">',
            '<div class="field barcode-field">',
              '<label for="barcode">Barcode</label>',
              '<input id="barcode" type="text" autocomplete="off" autofocus>',
            '</div>',
            '<div class="field">',
              '<label for="product-code">Barcode</label>',
              '<input id="product-code" type="text" autocomplete="off" required>',
            '</div>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Basic Item Details">',
          '<div class="section-heading">',
            '<h2>Basic Item Details</h2>',
          '</div>',
          '<div class="form-grid two-column">',
            '<div class="field wide">',
              '<label for="item-name">Item name</label>',
              '<input class="item-name-input" id="item-name" type="text" autocomplete="off" required>',
            '</div>',
            '<div class="field">',
              '<label for="category">Category</label>',
              '<div class="category-combobox" data-category-combobox>',
                '<div class="category-combobox-field">',
                  '<input class="category-combobox-input" type="text" autocomplete="off" placeholder="Search or select category..." aria-label="Search or select category" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" data-category-toggle data-category-search>',
                  '<span class="category-combobox-caret" aria-hidden="true">&#9662;</span>',
                '</div>',
                '<div class="category-combobox-panel" data-category-panel hidden>',
                  '<div class="category-options-scroll">',
                    '<div class="category-options" role="listbox" data-category-options></div>',
                  '</div>',
                  '<div class="category-add-wrap">',
                    '<button class="category-add-option" type="button" data-category-add-option>+ Add New Category</button>',
                  '</div>',
                '</div>',
                '<select id="category" required hidden aria-hidden="true" tabindex="-1"><option>No category</option></select>',
              '</div>',
            '</div>',
            '<div class="field description-field">',
              '<label for="description">Description</label>',
              '<textarea id="description" rows="3"></textarea>',
            '</div>',
            ...(showProductExpirationDate ? [
              '<div class="field expiration-date-field">',
                '<label for="expiration-date">Expiration Date</label>',
                '<input id="expiration-date" type="date" required>',
              '</div>'
            ] : []),
            '<label class="check-row full">',
              '<input type="checkbox" checked data-item-availability>',
              '<span>The item is available for sale</span>',
            '</label>',
            '<div class="sold-by-row full">',
              '<span class="field-label">Sold by</span>',
              '<div class="radio-group">',
                '<label class="radio-row"><input type="radio" name="sold-by" checked> Each</label>',
                '<label class="radio-row"><input type="radio" name="sold-by"> Weight/Volume</label>',
              '</div>',
            '</div>',
          '</div>',
        '</section>',

        ...(isProductEntryPage || isBarcodeCreationPage ? [
          '<section class="form-card product-variants-card" aria-label="Product Variants" data-product-variants>',
            '<div class="section-heading">',
              '<h2>Product Variants</h2>',
            '</div>',
            '<label class="variant-toggle-row">',
              '<span class="variant-toggle-copy">',
                '<strong>This product has variants</strong>',
                '<small>Enable this only if the same product comes in different options, such as colors, sizes, or flavors. The item availability checkbox above controls all variants in registered branches. Add opening stock batches separately; stock totals are calculated automatically.</small>',
              '</span>',
              '<span class="switch">',
                '<input type="checkbox" data-variants-enabled aria-label="This product has variants" aria-controls="variants-panel" aria-expanded="false">',
                '<span class="slider"></span>',
              '</span>',
            '</label>',
            '<div class="variants-panel" id="variants-panel" data-variants-panel hidden>',
              '<div class="variants-heading">',
                '<div>',
                  '<h3>Variant options</h3>',
                  '<p data-variant-stock-hint>Each variant has a unique internal record. Opening stock and purchase costs are recorded through Branch Inventory batches.</p>',
                '</div>',
                '<span class="variant-count" data-variant-count>0 variants</span>',
              '</div>',
              '<div class="variant-entry-grid">',
                '<div class="field">',
                  '<label for="variant-name">Variant name <span aria-hidden="true">*</span></label>',
                  '<input id="variant-name" type="text" autocomplete="off" placeholder="e.g. Blue" data-variant-name>',
                '</div>',
                '<div class="field">',
                  '<label for="variant-price">Selling price (₱) <span aria-hidden="true">*</span></label>',
                  '<input id="variant-price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" data-variant-price>',
                '</div>',
                '<div class="variant-entry-actions">',
                  '<button class="primary-button variant-add-button" type="button" data-variant-add><span aria-hidden="true">+</span> Add variant</button>',
                  '<button class="secondary-button variant-cancel-button" type="button" data-variant-cancel hidden>Cancel edit</button>',
                '</div>',
              '</div>',
              '<p class="variant-feedback" data-variant-feedback role="status" aria-live="polite"></p>',
              '<div class="variants-table-wrap">',
                '<table class="variants-table">',
                  '<thead data-variant-head></thead>',
                  '<tbody data-variant-rows>',
                    '<tr class="variants-empty-row"><td colspan="3">No variants added yet.</td></tr>',
                  '</tbody>',
                '</table>',
              '</div>',
            '</div>',
          '</section>'
        ] : []),

        ...(!isProductEntryPage ? [
          ...(isBarcodeCreationPage ? [] : [
            '<section class="form-card" aria-label="Pricing">',
              '<div class="section-heading">',
                '<h2>Pricing</h2>',
              '</div>',
              '<div class="form-grid three-column" id="pricing-grid">',
                '<div class="field" id="base-selling-price-field" data-base-selling-price>',
                  '<label for="price">Selling Price</label>',
                  '<input id="price" type="number" min="0" step="0.01" inputmode="decimal" required>',
                '</div>',
                '<div class="field">',
                  '<label for="cost">Supplier Cost</label>',
                  '<input id="cost" type="number" min="0" step="0.01" inputmode="decimal">',
                '</div>',
                '<div class="field">',
                  '<label for="primary-supplier">Primary supplier</label>',
                  '<select id="primary-supplier"><option>No supplier</option></select>',
                '</div>',
              '</div>',
            '</section>'
          ])
        ] : []),

        '<section class="form-card" aria-label="Inventory">',
          '<div class="section-heading">',
            '<h2>Inventory / Stock Management</h2>',
          '</div>',
          '<div class="dynamic-panel stock-panel open">',
            '<div class="dynamic-panel-inner">',
              '<div class="form-grid ' + (isBarcodeCreationPage ? "two-column" : (isProductEntryPage ? "two-column" : "four-column")) + '">',
                '<div class="field">',
                  '<label for="in-stock">In stock</label>',
                  '<div class="quantity-unit-control">',
                    '<input id="in-stock" class="stock-quantity-input" type="number" min="0" step="1" required>',
                    '<select class="stock-unit-select" aria-label="In stock unit">' + stockUnitOptions() + '</select>',
                  '</div>',
                '</div>',
                ...(!isProductEntryPage ? [
                  '<div class="field">',
                    '<label for="low-stock">Low stock</label>',
                    '<div class="quantity-unit-control">',
                      '<input id="low-stock" class="stock-quantity-input" type="number" min="0" step="1" required>',
                      '<select class="stock-unit-select" aria-label="Low stock unit">' + stockUnitOptions() + '</select>',
                    '</div>',
                  '</div>'
                ] : []),
                '<div class="field">',
                  '<label for="optimal-stock">Optimal stock</label>',
                  '<div class="quantity-unit-control">',
                    '<input id="optimal-stock" class="stock-quantity-input" type="number" min="0" step="1" required>',
                    '<select class="stock-unit-select" aria-label="Optimal stock unit">' + stockUnitOptions() + '</select>',
                  '</div>',
                '</div>',
                ...(!usesAddItemsInventoryLayout ? [
                  '<div class="field">',
                    '<label for="default-purchase-cost">Manual Purchase Cost</label>',
                    '<input id="default-purchase-cost" type="number" min="0" step="0.01" inputmode="decimal">',
                  '</div>'
                ] : []),
              '</div>',
            '</div>',
          '</div>',
        '</section>',
        '<div class="form-actions topbar-actions">',
          '<button class="secondary-button discard-draft-button" type="button" hidden>Discard Draft</button>',
          '<button class="secondary-button back-button" type="button">Cancel</button>',
          '<button class="primary-button" type="button" data-save-item>Save Item</button>',
        '</div>',
      '</section>'
    ].join("");

    bindProductVariants(page);
    page.querySelector(".back-button").addEventListener("click", function () {
      window.location.href = itemListHref;
    });
  });

  function bindProductVariants(page) {
    const card = page.querySelector("[data-product-variants]");
    if (!card) return;

    const toggle = card.querySelector("[data-variants-enabled]");
    const itemAvailabilityInput = page.querySelector("[data-item-availability]");
    const panel = card.querySelector("[data-variants-panel]");
    const nameInput = card.querySelector("[data-variant-name]");
    const priceInput = card.querySelector("[data-variant-price]");
    const addButton = card.querySelector("[data-variant-add]");
    const cancelButton = card.querySelector("[data-variant-cancel]");
    const countLabel = card.querySelector("[data-variant-count]");
    const baseSellingPriceField = page.querySelector("[data-base-selling-price]");
    const baseSellingPriceInput = page.querySelector("#price");
    const pricingGrid = page.querySelector("#pricing-grid");
    const feedback = card.querySelector("[data-variant-feedback]");
    const tableHead = card.querySelector("[data-variant-head]");
    const tableBody = card.querySelector("[data-variant-rows]");
    const entryGrid = card.querySelector(".variant-entry-grid");
    const variants = [];
    let recordedStoreStocks = [];
    let baseSellingPriceBeforeVariants = baseSellingPriceInput ? baseSellingPriceInput.value : "";
    let editingVariantId = null;
    let nextVariantId = 1;

    if (itemAvailabilityInput) {
      itemAvailabilityInput.addEventListener("change", function () {
        page.querySelectorAll("[data-variant-store-availability]").forEach(function (checkbox) {
          checkbox.checked = itemAvailabilityInput.checked;
        });
        page.dispatchEvent(new Event("productvariantschange", { bubbles: true }));
      });
    }

    toggle.addEventListener("change", function () {
      if (!toggle.checked && page.querySelector("[data-variant-batch-group] [data-initial-batch-row]")) {
        toggle.checked = true;
        showFeedback("Resolve these variant batch entries before disabling variants. The entries have been kept.");
        return;
      }
      panel.hidden = !toggle.checked;
      toggle.setAttribute("aria-expanded", String(toggle.checked));
      page.dataset.productVariantsEnabled = String(toggle.checked);
      if (pricingGrid) pricingGrid.classList.toggle("variants-enabled", toggle.checked);
      if (baseSellingPriceField) baseSellingPriceField.hidden = toggle.checked;
      if (baseSellingPriceInput) {
        baseSellingPriceInput.required = !toggle.checked;
        if (toggle.checked) {
          baseSellingPriceBeforeVariants = baseSellingPriceInput.value;
          syncBaseSellingPriceFromVariants();
        } else {
          baseSellingPriceInput.value = baseSellingPriceBeforeVariants;
        }
      }
      renderVariants();
    });

    cancelButton.addEventListener("click", resetEntry);

    addButton.addEventListener("click", function () {
      const name = nameInput.value.trim();
      const price = Number(priceInput.value);
      if (!name) {
        showFeedback("Enter a variant name.");
        nameInput.focus();
        return;
      }
      if (priceInput.value.trim() === "" || !Number.isFinite(price) || price < 0) {
        showFeedback("Enter a valid selling price.");
        priceInput.focus();
        return;
      }
      if (variants.some(function (variant) {
        return variant.id !== editingVariantId && variant.name.toLowerCase() === name.toLowerCase();
      })) {
        showFeedback("A variant with this name already exists.");
        nameInput.focus();
        return;
      }

      if (editingVariantId !== null) {
        const editingVariant = variants.find(function (variant) {
          return variant.id === editingVariantId;
        });
        if (editingVariant) {
          editingVariant.name = name;
          editingVariant.price = price;
        }
      } else {
        variants.push({
          id: nextVariantId++,
          databaseId: null,
          name: name,
          barcode: "",
          price: price,
          stocks: {},
        });
      }
      resetEntry();
      renderVariants();
    });

    tableBody.addEventListener("click", function (event) {
      const action = event.target.closest("[data-variant-action]");
      if (!action) return;
      const variantId = Number(action.dataset.variantId);
      const variantIndex = variants.findIndex(function (entry) { return entry.id === variantId; });
      if (variantIndex < 0) return;

      if (action.dataset.variantAction === "edit") {
        const variant = variants[variantIndex];
        editingVariantId = variant.id;
        nameInput.value = variant.name;
        priceInput.value = variant.price.toFixed(2);
        addButton.innerHTML = '<span aria-hidden="true">+</span> Save changes';
        cancelButton.hidden = false;
        showFeedback("");
        nameInput.focus();
        return;
      }

      if (action.dataset.variantAction === "delete") {
        const batchList = page.querySelector(
          '[data-initial-batch-list][data-variant-key="' + variantId + '"]'
        );
        if (batchList && batchList.querySelector("[data-initial-batch-row]")) {
          showFeedback("Remove this variant's opening stock batches before deleting it.");
          return;
        }
        variants.splice(variantIndex, 1);
        if (editingVariantId === variantId) resetEntry();
        renderVariants();
      }
    });

    tableBody.addEventListener("change", function (event) {
      const branchPriceInput = event.target.closest("[data-variant-store-price]");
      if (branchPriceInput) {
        const priceVariant = variants.find(function (entry) {
          return entry.id === Number(branchPriceInput.dataset.variantId);
        });
        if (priceVariant) {
          priceVariant.storePrices[String(branchPriceInput.dataset.storeId)] = branchPriceInput.value;
        }
      }
    });

    tableBody.addEventListener("input", function (event) {
      const branchPriceInput = event.target.closest("[data-variant-store-price]");
      if (!branchPriceInput) return;
      const variant = variants.find(function (entry) {
        return entry.id === Number(branchPriceInput.dataset.variantId);
      });
      if (variant) variant.storePrices[String(branchPriceInput.dataset.storeId)] = branchPriceInput.value;
    });

    page.addEventListener("productbrancheschange", renderVariants);

    function showFeedback(message) {
      feedback.textContent = message;
      feedback.hidden = !message;
    }

    function resetEntry() {
      editingVariantId = null;
      nameInput.value = "";
      priceInput.value = "";
      addButton.innerHTML = '<span aria-hidden="true">+</span> Add variant';
      cancelButton.hidden = true;
      showFeedback("");
    }

    function selectedStores() {
      const storeList = page.querySelector("[data-store-selection-card] [data-store-list]");
      if (!storeList) return [];
      const conversionStores = page.dataset.addItemEditMode === "true" &&
        (page.dataset.variantConversionMode === "true" || page.dataset.hasSavedVariants === "true") &&
        typeof page.getVariantConversionStores === "function"
        ? page.getVariantConversionStores()
        : [];
      const recordedStoreIds = new Set(conversionStores.map(function (store) {
        return String(store.id);
      }));
      return Array.from(storeList.querySelectorAll("[data-store-row]")).map(function (row) {
        const checkbox = row.querySelector("[data-store-option]");
        if (!checkbox || (!checkbox.checked && !recordedStoreIds.has(String(checkbox.value)))) return null;
        return {
          id: String(checkbox.value),
          name: String(checkbox.dataset.storeName || "").trim()
        };
      }).filter(function (store) {
        return store && store.id && store.name;
      });
    }

    function renderVariants() {
      syncBaseSellingPriceFromVariants();
      syncVariantStockControls();
      const definitionsReadOnly = page.dataset.variantDefinitionsReadOnly === "true";
      if (entryGrid) entryGrid.hidden = definitionsReadOnly;
      toggle.disabled = definitionsReadOnly;
      const editStockEntry = page.dataset.addItemEditMode === "true" &&
        page.dataset.variantConversionMode === "true" &&
        toggle.checked;
      const stockHint = card.querySelector("[data-variant-stock-hint]");
      if (stockHint) {
        stockHint.textContent = definitionsReadOnly
          ? "These variants belong to the existing product. The item availability setting controls all variants in every registered branch. Set selling prices for each selected branch; stock and batches are not copied."
          : editStockEntry
            ? "Enter each variant's actual stock as batches in Branch Inventory, separately for every branch."
            : "Each variant has a unique internal record. The item availability setting controls all variants in every registered branch. Opening stock and purchase costs are recorded separately in Branch Inventory.";
      }
      const stores = selectedStores();
      const columns = ["Variant name", definitionsReadOnly ? "Default price" : "Selling price"];
      stores.forEach(function (store) {
        if (definitionsReadOnly) columns.push("Selling price · " + store.name);
        columns.push("Available · " + store.name);
      });
      if (!definitionsReadOnly) columns.push("Actions");
      const headerRow = document.createElement("tr");
      columns.forEach(function (label) {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.textContent = label;
        headerRow.appendChild(cell);
      });
      tableHead.replaceChildren(headerRow);
      countLabel.textContent = variants.length + (variants.length === 1 ? " variant" : " variants");
      tableBody.replaceChildren();

      if (!variants.length) {
        const emptyRow = document.createElement("tr");
        emptyRow.className = "variants-empty-row";
        const emptyCell = document.createElement("td");
        emptyCell.colSpan = columns.length;
        emptyCell.textContent = "No variants added yet.";
        emptyRow.appendChild(emptyCell);
        tableBody.appendChild(emptyRow);
        page.dispatchEvent(new Event("productvariantschange", { bubbles: true }));
        return;
      }

      variants.forEach(function (variant) {
        const row = document.createElement("tr");
        appendCell(row, variant.name);
        appendCell(row, "₱" + variant.price.toFixed(2));
        stores.forEach(function (store) {
          if (definitionsReadOnly) {
            const priceCell = document.createElement("td");
            const branchPriceInput = document.createElement("input");
            branchPriceInput.type = "number";
            branchPriceInput.min = "0";
            branchPriceInput.step = "0.01";
            branchPriceInput.inputMode = "decimal";
            branchPriceInput.required = true;
            branchPriceInput.className = "variant-branch-price-input";
            branchPriceInput.dataset.variantStorePrice = "";
            branchPriceInput.dataset.variantId = String(variant.id);
            branchPriceInput.dataset.storeId = String(store.id);
            branchPriceInput.dataset.storeName = store.name;
            branchPriceInput.dataset.variantLabel = variant.name;
            branchPriceInput.setAttribute("aria-label", "Selling price for " + variant.name + " in " + store.name);
            const storePrice = variant.storePrices[String(store.id)];
            branchPriceInput.value = storePrice === undefined || storePrice === null || storePrice === ""
              ? variant.price.toFixed(2)
              : String(storePrice);
            priceCell.appendChild(branchPriceInput);
            row.appendChild(priceCell);
          }
          const cell = document.createElement("td");
          cell.className = "variant-availability-cell";
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.dataset.variantStoreAvailability = "";
          checkbox.dataset.variantId = String(variant.id);
          checkbox.dataset.storeId = String(store.id);
          checkbox.checked = Boolean(itemAvailabilityInput && itemAvailabilityInput.checked);
          checkbox.disabled = true;
          checkbox.setAttribute("aria-label", variant.name + " available in " + store.name);
          cell.appendChild(checkbox);
          row.appendChild(cell);
        });
        if (!definitionsReadOnly) {
          const actionsCell = document.createElement("td");
          const actions = document.createElement("div");
          actions.className = "variant-row-actions";
          const editButton = document.createElement("button");
          editButton.type = "button";
          editButton.className = "variant-edit-button";
          editButton.dataset.variantAction = "edit";
          editButton.dataset.variantId = String(variant.id);
          editButton.textContent = "Edit";
          const deleteButton = document.createElement("button");
          deleteButton.type = "button";
          deleteButton.className = "variant-delete-button";
          deleteButton.dataset.variantAction = "delete";
          deleteButton.dataset.variantId = String(variant.id);
          deleteButton.setAttribute("aria-label", "Delete " + variant.name);
          deleteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M5 7l1 14h12l1-14"></path><path d="M9 7V4h6v3"></path></svg>';
          actions.append(editButton, deleteButton);
          actionsCell.appendChild(actions);
          row.appendChild(actionsCell);
        }
        tableBody.appendChild(row);
      });
      page.dispatchEvent(new Event("productvariantschange", { bubbles: true }));
    }

    function syncVariantStockControls() {
      const readOnly = toggle.checked || page.dataset.addItemEditMode === "true";
      page.querySelectorAll("#in-stock").forEach(function (input) {
        input.readOnly = readOnly;
      });
    }

    page.getProductVariants = function () {
      if (!toggle.checked) return [];
      const stores = selectedStores();
      const itemAvailable = Boolean(itemAvailabilityInput && itemAvailabilityInput.checked);
      return variants.map(function (variant) {
        const stocks = {};
        const storeAvailability = [];
        stores.forEach(function (store) {
          const batchQuantity = getVariantBatchQuantity(variant.id, store.id);
          stocks[store.id] = String(batchQuantity === null
            ? Number(variant.stocks[store.id] || 0)
            : batchQuantity);
          const storeStock = {
            storeId: Number(store.id),
            inStock: Number(stocks[store.id] || 0),
            isAvailable: itemAvailable
          };
          if (page.dataset.variantDefinitionsReadOnly === "true") {
            const priceInput = Array.from(tableBody.querySelectorAll("[data-variant-store-price]")).find(function (input) {
              return Number(input.dataset.variantId) === Number(variant.id) &&
                Number(input.dataset.storeId) === Number(store.id);
            });
            const rawSellingPrice = priceInput
              ? priceInput.value
              : variant.storePrices[String(store.id)];
            storeStock.sellingPrice = rawSellingPrice === undefined || rawSellingPrice === null || rawSellingPrice === ""
              ? variant.price
              : Number(rawSellingPrice);
          }
          storeAvailability.push(storeStock);
        });
        return {
          id: variant.databaseId,
          clientKey: variant.id,
          name: variant.name,
          barcode: variant.barcode,
          price: variant.price,
          stocks: stocks,
          storeStocks: storeAvailability
        };
      });
    };

    page.getVariantConversionSummary = function () {
      const stores = selectedStores();
      return stores.map(function (store) {
        const recorded = recordedStoreStocks.find(function (stock) {
          return Number(stock.storeId ?? stock.store_id) === Number(store.id);
        });
        const existingStock = Number(recorded && (recorded.inStock ?? recorded.in_stock) || 0);
        const variantsStock = variants.map(function (variant) {
          const batchQuantity = getVariantBatchQuantity(variant.id, store.id);
          return {
            name: variant.name,
            stock: batchQuantity === null
              ? Number(variant.stocks[store.id] || 0)
              : batchQuantity
          };
        });
        const actualStock = variantsStock.reduce(function (total, variant) {
          return total + variant.stock;
        }, 0);
        return {
          storeId: Number(store.id),
          storeName: store.name,
          existingStock,
          variants: variantsStock,
          actualStock,
          difference: Number((actualStock - existingStock).toFixed(3))
        };
      });
    };

    function getVariantBatchQuantity(variantId, storeId) {
      const pageDataset = page.dataset || {};
      if (pageDataset.addItemEditMode === "true" && pageDataset.variantConversionMode !== "true") {
        return null;
      }
      const panel = Array.from(page.querySelectorAll("[data-branch-inventory-panel]")).find(function (entry) {
        return Number(entry.dataset.storeId) === Number(storeId);
      });
      const group = panel && Array.from(panel.querySelectorAll("[data-variant-batch-group]")).find(function (entry) {
        return String(entry.dataset.variantKey) === String(variantId);
      });
      if (!group) return null;
      const newBatchTotal = Array.from(group.querySelectorAll("[data-initial-batch-row]")).reduce(function (total, row) {
        const quantity = Number(row.querySelector('[data-initial-batch-field="quantity"]')?.value || 0);
        return total + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0);
      }, 0);
      return newBatchTotal;
    }

    page.setProductVariants = function (productVariants, enabled, storeStocks, conversionMode, options) {
      const settings = options && typeof options === "object" ? options : {};
      page.dataset.variantDefinitionsReadOnly = String(Boolean(settings.readOnly));
      if (Array.isArray(storeStocks)) recordedStoreStocks = storeStocks.slice();
      if (conversionMode !== undefined) page.dataset.variantConversionMode = String(Boolean(conversionMode));
      page.getVariantConversionStores = function () {
        return recordedStoreStocks.map(function (stock) {
          const storeId = Number(stock.storeId ?? stock.store_id);
          const row = Array.from(page.querySelectorAll("[data-store-row]")).find(function (entry) {
            return Number(entry.querySelector("[data-store-option]")?.value) === storeId;
          });
          const checkbox = row && row.querySelector("[data-store-option]");
          return {
            id: storeId,
            name: String(stock.storeName || stock.store_name || checkbox && checkbox.dataset.storeName || "").trim()
          };
        }).filter(function (store) {
          return Number.isInteger(store.id) && store.id > 0;
        });
      };
      variants.splice(0, variants.length);
      (Array.isArray(productVariants) ? productVariants : []).forEach(function (variant) {
        const id = Number(variant && variant.id);
        const stocks = {};
        const storePrices = {};
        if (variant && variant.stocks && typeof variant.stocks === "object") {
          Object.keys(variant.stocks).forEach(function (storeId) {
            stocks[String(storeId)] = String(variant.stocks[storeId] ?? 0);
          });
        }
        (Array.isArray(variant && variant.storeStocks) ? variant.storeStocks : []).forEach(function (stock) {
          const storeId = String(stock.storeId ?? stock.store_id ?? "");
          if (storeId) stocks[storeId] = String(stock.inStock ?? stock.in_stock ?? 0);
          const sellingPrice = stock.sellingPrice ?? stock.selling_price;
          if (storeId && sellingPrice !== undefined && sellingPrice !== null) {
            storePrices[storeId] = String(sellingPrice);
          }
        });
        variants.push({
          id: Number.isInteger(id) && id > 0 ? id : nextVariantId++,
          databaseId: Number.isInteger(id) && id > 0 ? id : null,
          name: String(variant && (variant.name || variant.variantName) || ""),
          barcode: String(variant && variant.barcode || ""),
          price: Number(variant && (variant.price ?? variant.sellingPrice) || 0),
          stocks: stocks,
          storePrices: storePrices
        });
        nextVariantId = Math.max(nextVariantId, variants[variants.length - 1].id + 1);
      });
      toggle.checked = Boolean(enabled) || variants.length > 0;
      toggle.disabled = Boolean(settings.readOnly);
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
      renderVariants();
    };

    function syncBaseSellingPriceFromVariants() {
      page.dataset.productVariantCount = String(variants.length);
      if (!toggle.checked || !baseSellingPriceInput) return;
      baseSellingPriceInput.value = variants.length ? String(variants[0].price) : "";
    }

    function appendCell(row, text) {
      const cell = document.createElement("td");
      cell.textContent = text;
      row.appendChild(cell);
    }

    renderVariants();
  }

  function bindToggle(page, toggleSelector, panelSelector) {
    const toggle = page.querySelector(toggleSelector);
    const panel = page.querySelector(panelSelector);
    if (!toggle || !panel) return;
    toggle.addEventListener("change", function () {
      panel.classList.toggle("open", toggle.checked);
    });
  }

  function stockUnitOptions() {
    return '<option value="g">g</option><option value="kg" selected>kg</option><option value="mL">mL</option><option value="L">L</option>';
  }

  function addAddItemPageStyles() {
    if (document.querySelector("#add-item-page-styles")) return;
    const style = document.createElement("style");
    style.id = "add-item-page-styles";
    style.textContent = `
      .item-form-page {
        width: min(1120px, 100%);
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

      .topbar-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 10px;
        flex-wrap: wrap;
        flex: 0 0 auto;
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

      .section-heading h2,
      .form-card h2 {
        margin: 0;
        color: #20242a;
        font-size: 1rem;
        font-weight: 750;
        letter-spacing: 0;
      }

      .section-heading p,
      .readonly-note {
        margin: 0;
        color: #667085;
        font-size: 0.84rem;
        font-weight: 550;
        line-height: 1.45;
      }

      .form-grid {
        display: grid;
        gap: 16px;
        align-items: start;
      }

      .two-column {
        grid-template-columns: minmax(0, 1fr) minmax(240px, 0.48fr);
      }

      .three-column {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }

      .four-column {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }

      .field {
        min-width: 0;
        display: grid;
        gap: 7px;
      }

      .field.full {
        grid-column: 1 / -1;
      }

      .field.wide {
        min-width: 0;
      }

      .expiration-date-field {
        align-self: start;
      }

      .field label,
      .field-label {
        color: #475467;
        font-size: 0.78rem;
        font-weight: 750;
      }

      .required-marker {
        color: #a11313;
        display: inline-flex;
        margin-left: 3px;
        font-weight: 800;
        line-height: 1;
        vertical-align: baseline;
      }

      .field input,
      .field textarea,
      .field select {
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

      .field textarea {
        min-height: 88px;
        resize: vertical;
        line-height: 1.45;
      }

      .field input:focus,
      .field textarea:focus,
      .field select:focus {
        border-color: #20242a;
        box-shadow: 0 0 0 2px rgba(32, 36, 42, 0.08);
      }

      .field input.field-error,
      .field textarea.field-error,
      .field select.field-error {
        border-color: #a11313 !important;
        box-shadow: 0 0 0 2px rgba(161, 19, 19, 0.08) !important;
      }

      .required-warning {
        color: #a11313;
        font-size: 0.76rem;
        font-weight: 600;
        line-height: 1.35;
      }

      .quantity-unit-control {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 8px;
        align-items: center;
      }

      .quantity-unit-control .stock-unit-select {
        width: 72px;
        min-width: 72px;
      }

      .category-combobox {
        position: relative;
        min-width: 0;
      }

      .category-combobox-field {
        position: relative;
        min-width: 0;
      }

      .category-combobox-input {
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
        padding: 8px 34px 8px 10px;
        min-width: 0;
      }

      .category-combobox-input:focus,
      .category-combobox.is-open .category-combobox-input {
        border-color: #20242a;
        box-shadow: 0 0 0 2px rgba(32, 36, 42, 0.08);
      }

      .category-combobox-input.field-error {
        border-color: #a11313 !important;
        box-shadow: 0 0 0 2px rgba(161, 19, 19, 0.08) !important;
      }

      .category-combobox-caret {
        position: absolute;
        right: 11px;
        top: 50%;
        transform: translateY(-50%);
        color: #667085;
        font-size: 0.8rem;
        pointer-events: none;
      }

      .category-combobox-panel {
        position: absolute;
        top: calc(100% + 4px);
        left: 0;
        right: 0;
        z-index: 40;
        background: #ffffff;
        border: 1px solid #d8dde3;
        border-radius: 5px;
        box-shadow: 0 8px 20px rgba(17, 24, 39, 0.12);
        display: grid;
        grid-template-rows: minmax(0, 1fr) auto;
        overflow: hidden;
        max-height: 280px;
        opacity: 1;
        transform: translateY(0);
        transition: opacity 0.14s ease, transform 0.14s ease;
      }

      .category-combobox-panel[hidden] {
        display: none;
      }

      .category-options-scroll {
        min-height: 0;
        max-height: 220px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scroll-behavior: smooth;
        padding: 4px;
      }

      .category-options {
        display: grid;
        gap: 2px;
      }

      .category-option,
      .category-add-option {
        width: 100%;
        min-height: 36px;
        border: 0;
        border-radius: 5px;
        background: transparent;
        color: #20242a;
        font: inherit;
        font-size: 0.9rem;
        font-weight: 400;
        padding: 7px 8px;
        text-align: left;
        cursor: pointer;
      }

      .category-option:hover,
      .category-option:focus,
      .category-option.is-selected,
      .category-add-option:hover,
      .category-add-option:focus {
        background: #f5f5f5;
        outline: 0;
      }

      .category-add-wrap {
        position: sticky;
        bottom: 0;
        z-index: 1;
        background: #ffffff;
        border-top: 1px solid #edf0f3;
        padding: 4px;
      }

      .category-add-option {
        border-radius: 5px;
        color: #111827;
        font-weight: 600;
      }

      .category-empty-option {
        color: #667085;
        padding: 10px;
        font-size: 0.84rem;
        font-weight: 600;
      }

      .quantity-unit-control.units-hidden {
        grid-template-columns: minmax(0, 1fr);
      }

      .quantity-unit-control.units-hidden .stock-unit-select {
        display: none;
      }

      .item-name-input {
        font-size: 1rem !important;
        font-weight: 700 !important;
      }

      .hint {
        color: #667085;
        font-size: 0.76rem;
        font-weight: 600;
        line-height: 1.35;
      }

      .check-row,
      .radio-row,
      .toggle-row {
        display: flex;
        align-items: center;
        gap: 10px;
        color: #20242a;
        font-size: 0.9rem;
        font-weight: 700;
        line-height: 1.35;
      }

      .check-row input,
      .radio-row input {
        width: 17px;
        height: 17px;
        accent-color: #20242a;
        flex: 0 0 auto;
      }

      .radio-group,
      .sold-by-row {
        display: flex;
        align-items: center;
        gap: 16px;
        flex-wrap: wrap;
        min-width: 0;
      }

      .toggle-row {
        min-height: 38px;
        justify-content: space-between;
        padding: 2px 0;
        min-width: 0;
      }

      .dynamic-panel {
        display: grid;
        grid-template-rows: 0fr;
        opacity: 0;
        overflow: hidden;
        transition: grid-template-rows 0.2s ease, opacity 0.18s ease;
      }

      .dynamic-panel.open {
        grid-template-rows: 1fr;
        opacity: 1;
      }

      .dynamic-panel-inner {
        min-height: 0;
        overflow: hidden;
        display: grid;
        gap: 14px;
      }

      .subsection {
        border: 1px solid #edf0f3;
        border-radius: 6px;
        background: #fafbfc;
        padding: 16px;
        display: grid;
        gap: 16px;
      }

      .component-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(100px, 0.28fr) minmax(130px, 0.34fr);
        gap: 12px;
        align-items: start;
      }

      .switch {
        position: relative;
        width: 42px;
        height: 24px;
        flex: 0 0 auto;
      }

      .switch input {
        opacity: 0;
        width: 0;
        height: 0;
      }

      .slider {
        position: absolute;
        inset: 0;
        border-radius: 999px;
        background: #c9cdd3;
        cursor: pointer;
        transition: background 0.18s ease;
      }

      .slider::before {
        content: "";
        position: absolute;
        width: 18px;
        height: 18px;
        left: 3px;
        top: 3px;
        border-radius: 999px;
        background: #ffffff;
        transition: transform 0.18s ease;
      }

      .switch input:checked + .slider {
        background: #20242a;
      }

      .switch input:checked + .slider::before {
        transform: translateX(18px);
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

      .form-card.inventory-readonly {
        background: #fbfcfd;
      }

      .form-card.inventory-readonly input:disabled,
      .form-card.inventory-readonly select:disabled,
      .form-card.inventory-readonly textarea:disabled {
        background: #f3f5f7;
        color: #667085;
        cursor: not-allowed;
      }

      .form-card.inventory-readonly .slider {
        cursor: not-allowed;
        opacity: 0.72;
      }

      svg {
        width: 18px;
        height: 18px;
        stroke: currentColor;
        fill: none;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
        flex: 0 0 auto;
      }

      @media (min-width: 1280px) {
        .item-form-page {
          width: min(1180px, 100%);
        }

        .form-card {
          padding: 22px;
        }
      }

      @media (max-width: 1180px) {
        .item-form-page {
          width: 100%;
        }

        .two-column {
          grid-template-columns: minmax(0, 1fr) minmax(220px, 0.52fr);
        }
      }

      @media (max-width: 980px) {
        .page-topbar {
          align-items: stretch;
        }

        .topbar-actions {
          justify-content: flex-start;
        }

        .three-column,
        .four-column {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .two-column {
          grid-template-columns: 1fr;
        }
      }

      @media (max-width: 760px) {
        .item-form-page {
          width: 100%;
        }

        .page-topbar,
        .topbar-actions {
          align-items: stretch;
          flex-direction: column;
        }

        .secondary-button,
        .primary-button,
        .topbar-actions {
          width: 100%;
        }

        .two-column,
        .three-column,
        .four-column,
        .component-row {
          grid-template-columns: 1fr;
        }

        .form-card {
          padding: 16px;
        }

        .section-heading {
          padding-bottom: 10px;
        }

        .field input,
        .field textarea,
        .field select {
          min-height: 42px;
          font-size: 0.92rem;
        }

        .sold-by-row {
          align-items: flex-start;
          flex-direction: column;
          gap: 10px;
        }
      }

      @media (max-width: 480px) {
        .item-form-page {
          gap: 12px;
        }

        .page-title h1 {
          font-size: 1.1rem;
        }

        .page-title span {
          font-size: 0.84rem;
        }

        .form-card {
          border-radius: 6px;
          padding: 14px;
          gap: 14px;
        }

        .section-heading h2,
        .form-card h2 {
          font-size: 0.95rem;
        }

        .radio-group {
          width: 100%;
          align-items: flex-start;
          flex-direction: column;
          gap: 9px;
        }

        .check-row,
        .radio-row,
        .toggle-row {
          font-size: 0.86rem;
        }

        .topbar-actions {
          gap: 8px;
        }

        .secondary-button,
        .primary-button {
          min-height: 42px;
        }
      }

      @media (max-width: 360px) {
        .form-card {
          padding: 12px;
        }

        .field label,
        .field-label,
        .hint {
          overflow-wrap: anywhere;
        }
      }

      .owner-page .item-form-page,
      .manager-page .item-form-page {
        width: min(980px, 100%) !important;
        gap: 12px !important;
        font-family: Arial, Helvetica, sans-serif !important;
      }

      .owner-page .item-form-page .page-topbar,
      .manager-page .item-form-page .page-topbar {
        min-height: 0 !important;
        align-items: center !important;
        padding: 0 0 4px !important;
      }

      .owner-page .item-form-page .page-title h1,
      .manager-page .item-form-page .page-title h1 {
        font-size: 1.2rem !important;
        font-weight: 700 !important;
      }

      .owner-page .item-form-page .form-card,
      .manager-page .item-form-page .form-card {
        border: 1px solid #cccccc !important;
        border-radius: 2px !important;
        padding: 14px !important;
        gap: 12px !important;
        box-shadow: none !important;
        background: #ffffff !important;
      }

      .owner-page .item-form-page .section-heading,
      .manager-page .item-form-page .section-heading {
        padding-bottom: 6px !important;
        border-bottom: 1px solid #dddddd !important;
      }

      .owner-page .item-form-page .section-heading h2,
      .manager-page .item-form-page .section-heading h2,
      .owner-page .item-form-page .form-card h2,
      .manager-page .item-form-page .form-card h2 {
        font-size: 0.95rem !important;
        font-weight: 700 !important;
        color: #222222 !important;
      }

      .owner-page .item-form-page .form-grid,
      .manager-page .item-form-page .form-grid {
        gap: 10px !important;
      }

      .owner-page .item-form-page .two-column,
      .manager-page .item-form-page .two-column {
        grid-template-columns: 1fr 1fr !important;
      }

      .owner-page .item-form-page .three-column,
      .manager-page .item-form-page .three-column {
        grid-template-columns: repeat(3, 1fr) !important;
      }

      .owner-page .item-form-page .four-column,
      .manager-page .item-form-page .four-column {
        grid-template-columns: repeat(4, 1fr) !important;
      }

      .owner-page .item-form-page .field,
      .manager-page .item-form-page .field {
        gap: 5px !important;
      }

      .owner-page .item-form-page .field label,
      .manager-page .item-form-page .field label,
      .owner-page .item-form-page .field-label,
      .manager-page .item-form-page .field-label {
        color: #333333 !important;
        font-size: 0.82rem !important;
        font-weight: 600 !important;
      }

      .owner-page .item-form-page .field input,
      .owner-page .item-form-page .field select,
      .owner-page .item-form-page .field textarea,
      .owner-page .item-form-page .category-combobox-input,
      .manager-page .item-form-page .field input,
      .manager-page .item-form-page .field select,
      .manager-page .item-form-page .field textarea,
      .manager-page .item-form-page .category-combobox-input {
        min-height: 34px !important;
        border: 1px solid #bdbdbd !important;
        border-radius: 2px !important;
        padding: 6px 8px !important;
        color: #222222 !important;
        font-size: 0.9rem !important;
        font-weight: 400 !important;
        background: #ffffff !important;
        box-shadow: none !important;
      }

      .owner-page .item-form-page .category-combobox-input,
      .manager-page .item-form-page .category-combobox-input {
        padding-right: 30px !important;
      }

      .owner-page .item-form-page .field textarea,
      .manager-page .item-form-page .field textarea {
        min-height: 70px !important;
      }

      .owner-page .item-form-page .field input:focus,
      .owner-page .item-form-page .field select:focus,
      .owner-page .item-form-page .field textarea:focus,
      .owner-page .item-form-page .category-combobox-input:focus,
      .owner-page .item-form-page .category-combobox.is-open .category-combobox-input,
      .manager-page .item-form-page .field input:focus,
      .manager-page .item-form-page .field select:focus,
      .manager-page .item-form-page .field textarea:focus,
      .manager-page .item-form-page .category-combobox-input:focus,
      .manager-page .item-form-page .category-combobox.is-open .category-combobox-input {
        border-color: #555555 !important;
        outline: 1px solid #555555 !important;
        box-shadow: none !important;
      }

      .owner-page .item-form-page .category-combobox-panel,
      .manager-page .item-form-page .category-combobox-panel {
        border: 1px solid #bdbdbd !important;
        border-radius: 2px !important;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12) !important;
      }

      .owner-page .item-form-page .category-option,
      .owner-page .item-form-page .category-add-option,
      .manager-page .item-form-page .category-option,
      .manager-page .item-form-page .category-add-option {
        border-radius: 2px !important;
        color: #222222 !important;
        font-size: 0.9rem !important;
        font-weight: 400 !important;
        min-height: 34px !important;
        padding: 6px 8px !important;
      }

      .owner-page .item-form-page .category-add-option,
      .manager-page .item-form-page .category-add-option {
        font-weight: 600 !important;
      }

      .owner-page .item-form-page .item-name-input,
      .manager-page .item-form-page .item-name-input {
        font-size: 0.95rem !important;
        font-weight: 400 !important;
      }

      .owner-page .item-form-page .primary-button,
      .owner-page .item-form-page .secondary-button,
      .manager-page .item-form-page .primary-button,
      .manager-page .item-form-page .secondary-button {
        min-height: 34px !important;
        border-radius: 2px !important;
        padding: 0 12px !important;
        font-size: 0.86rem !important;
        font-weight: 600 !important;
        box-shadow: none !important;
        transition: none !important;
      }

      .owner-page .item-form-page .primary-button,
      .manager-page .item-form-page .primary-button {
        background: #333333 !important;
        border-color: #333333 !important;
        color: #ffffff !important;
      }

      .owner-page .item-form-page .secondary-button,
      .manager-page .item-form-page .secondary-button {
        background: #f5f5f5 !important;
        border-color: #bbbbbb !important;
        color: #222222 !important;
      }

      .owner-page .item-form-page .primary-button:hover,
      .manager-page .item-form-page .primary-button:hover {
        background: #222222 !important;
      }

      .owner-page .item-form-page .secondary-button:hover,
      .manager-page .item-form-page .secondary-button:hover {
        background: #eeeeee !important;
      }

      .owner-page .item-form-page .check-row,
      .owner-page .item-form-page .radio-row,
      .owner-page .item-form-page .toggle-row,
      .manager-page .item-form-page .check-row,
      .manager-page .item-form-page .radio-row,
      .manager-page .item-form-page .toggle-row {
        font-size: 0.88rem !important;
        font-weight: 400 !important;
        color: #222222 !important;
      }

      .owner-page .item-form-page .subsection,
      .manager-page .item-form-page .subsection {
        border: 1px solid #dddddd !important;
        border-radius: 2px !important;
        background: #fafafa !important;
        padding: 10px !important;
      }

      .owner-page .item-form-page .switch,
      .manager-page .item-form-page .switch {
        width: 38px !important;
        height: 20px !important;
      }

      .owner-page .item-form-page .slider,
      .manager-page .item-form-page .slider {
        border-radius: 10px !important;
        background: #bbbbbb !important;
        transition: none !important;
      }

      .owner-page .item-form-page .slider::before,
      .manager-page .item-form-page .slider::before {
        width: 16px !important;
        height: 16px !important;
        left: 2px !important;
        top: 2px !important;
        transition: none !important;
      }

      .owner-page .item-form-page .switch input:checked + .slider,
      .manager-page .item-form-page .switch input:checked + .slider {
        background: #333333 !important;
      }

      .owner-page .item-form-page .switch input:checked + .slider::before,
      .manager-page .item-form-page .switch input:checked + .slider::before {
        transform: translateX(18px) !important;
      }

      .owner-page .item-form-page .hint,
      .manager-page .item-form-page .hint {
        font-size: 0.78rem !important;
        font-weight: 400 !important;
      }

      @media (min-width: 1200px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          width: min(1020px, 100%) !important;
        }

        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        }
      }

      @media (max-width: 1199px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          width: 100% !important;
        }

        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
      }

      @media (max-width: 900px) {
        .owner-page .item-form-page .page-topbar,
        .manager-page .item-form-page .page-topbar {
          align-items: flex-start !important;
        }

        .owner-page .item-form-page .three-column,
        .manager-page .item-form-page .three-column {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
      }

      @media (max-width: 720px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          gap: 10px !important;
        }

        .owner-page .item-form-page .page-topbar,
        .manager-page .item-form-page .page-topbar,
        .owner-page .item-form-page .topbar-actions,
        .manager-page .item-form-page .topbar-actions {
          align-items: stretch !important;
          flex-direction: column !important;
          width: 100% !important;
        }

        .owner-page .item-form-page .primary-button,
        .owner-page .item-form-page .secondary-button,
        .manager-page .item-form-page .primary-button,
        .manager-page .item-form-page .secondary-button {
          width: 100% !important;
          min-height: 38px !important;
        }

        .owner-page .item-form-page .two-column,
        .owner-page .item-form-page .three-column,
        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .two-column,
        .manager-page .item-form-page .three-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: 1fr !important;
        }

        .owner-page .item-form-page .radio-group,
        .owner-page .item-form-page .sold-by-row,
        .manager-page .item-form-page .radio-group,
        .manager-page .item-form-page .sold-by-row {
          align-items: flex-start !important;
          flex-direction: column !important;
          gap: 8px !important;
        }
      }

      @media (max-width: 480px) {
        .owner-page,
        .manager-page {
          padding-left: 10px !important;
          padding-right: 10px !important;
        }

        .owner-page .item-form-page .form-card,
        .manager-page .item-form-page .form-card {
          padding: 10px !important;
        }

        .owner-page .item-form-page .page-title h1,
        .manager-page .item-form-page .page-title h1 {
          font-size: 1.08rem !important;
        }

        .owner-page .item-form-page .section-heading h2,
        .manager-page .item-form-page .section-heading h2,
        .owner-page .item-form-page .form-card h2,
        .manager-page .item-form-page .form-card h2 {
          font-size: 0.9rem !important;
        }

        .owner-page .item-form-page .field input,
        .owner-page .item-form-page .field select,
        .owner-page .item-form-page .field textarea,
        .owner-page .item-form-page .category-combobox-input,
        .manager-page .item-form-page .field input,
        .manager-page .item-form-page .field select,
        .manager-page .item-form-page .field textarea,
        .manager-page .item-form-page .category-combobox-input {
          font-size: 0.88rem !important;
          min-height: 38px !important;
        }
      }

      .owner-page .item-form-page,
      .manager-page .item-form-page {
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        gap: clamp(12px, 1.2vw, 20px) !important;
      }

      .owner-page .item-form-page .page-topbar,
      .manager-page .item-form-page .page-topbar {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 12px !important;
        min-width: 0 !important;
      }

      .owner-page .item-form-page .topbar-actions,
      .manager-page .item-form-page .topbar-actions {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 10px !important;
        flex-wrap: wrap !important;
      }

      .owner-page .item-form-page .form-actions,
      .manager-page .item-form-page .form-actions {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 10px !important;
        flex-wrap: wrap !important;
        width: 100% !important;
        padding-top: 2px !important;
      }

      .owner-page .item-form-page .form-card,
      .manager-page .item-form-page .form-card {
        padding: clamp(14px, 1.4vw, 24px) !important;
        border-radius: 6px !important;
      }

      .owner-page .item-form-page .two-column,
      .manager-page .item-form-page .two-column {
        grid-template-columns: minmax(0, 1.25fr) minmax(220px, 0.75fr) !important;
      }

      .owner-page .item-form-page .three-column,
      .manager-page .item-form-page .three-column {
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
      }

      .owner-page .item-form-page .four-column,
      .manager-page .item-form-page .four-column {
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      }

      .owner-page .item-form-page :where(input, select, textarea),
      .manager-page .item-form-page :where(input, select, textarea) {
        width: 100% !important;
        max-width: 100% !important;
      }

      .owner-page .item-form-page .quantity-unit-control,
      .manager-page .item-form-page .quantity-unit-control {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) auto !important;
        gap: 8px !important;
        align-items: center !important;
        min-width: 0 !important;
      }

      .owner-page .item-form-page .quantity-unit-control.units-hidden,
      .manager-page .item-form-page .quantity-unit-control.units-hidden {
        grid-template-columns: minmax(0, 1fr) !important;
      }

      .owner-page .item-form-page .quantity-unit-control .stock-unit-select,
      .manager-page .item-form-page .quantity-unit-control .stock-unit-select {
        width: 72px !important;
        min-width: 72px !important;
        max-width: 72px !important;
        padding-right: 8px !important;
      }

      .owner-page .item-form-page .quantity-unit-control.units-hidden .stock-unit-select,
      .manager-page .item-form-page .quantity-unit-control.units-hidden .stock-unit-select {
        display: none !important;
      }

      @media (min-width: 1600px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          max-width: 1480px !important;
        }

        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: repeat(4, minmax(180px, 1fr)) !important;
        }
      }

      @media (min-width: 1200px) and (max-width: 1599px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          max-width: 1240px !important;
        }
      }

      @media (min-width: 901px) and (max-width: 1199px) {
        .owner-page .item-form-page .two-column,
        .manager-page .item-form-page .two-column,
        .owner-page .item-form-page .three-column,
        .manager-page .item-form-page .three-column,
        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
      }

      @media (min-width: 641px) and (max-width: 900px) {
        .owner-page .item-form-page .two-column,
        .manager-page .item-form-page .two-column,
        .owner-page .item-form-page .three-column,
        .manager-page .item-form-page .three-column,
        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }

        .owner-page .item-form-page .page-topbar,
        .manager-page .item-form-page .page-topbar {
          align-items: stretch !important;
        }
      }

      @media (max-width: 640px) {
        .owner-page .item-form-page .page-topbar,
        .manager-page .item-form-page .page-topbar,
        .owner-page .item-form-page .topbar-actions,
        .manager-page .item-form-page .topbar-actions {
          flex-direction: column !important;
          align-items: stretch !important;
          width: 100% !important;
        }

        .owner-page .item-form-page .two-column,
        .manager-page .item-form-page .two-column,
        .owner-page .item-form-page .three-column,
        .manager-page .item-form-page .three-column,
        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: minmax(0, 1fr) !important;
        }

        .owner-page .item-form-page .form-card,
        .manager-page .item-form-page .form-card {
          padding: 12px !important;
        }
      }

      .owner-page .item-form-page,
      .manager-page .item-form-page {
        width: 100% !important;
        max-width: min(100%, 1360px) !important;
        margin-top: 24px !important;
        margin-inline: auto !important;
        box-sizing: border-box !important;
      }

      .owner-page .item-form-page *,
      .manager-page .item-form-page * {
        box-sizing: border-box !important;
      }

      .owner-page .item-form-page .form-grid,
      .manager-page .item-form-page .form-grid {
        min-width: 0 !important;
      }

      .owner-page .item-form-page .stock-panel,
      .manager-page .item-form-page .stock-panel {
        display: block !important;
        opacity: 1 !important;
        overflow: visible !important;
      }

      .owner-page .item-form-page .stock-panel .dynamic-panel-inner,
      .manager-page .item-form-page .stock-panel .dynamic-panel-inner {
        display: block !important;
        overflow: visible !important;
      }

      .owner-page .item-form-page .field,
      .manager-page .item-form-page .field {
        min-width: 0 !important;
      }

      .owner-page .item-form-page .field label,
      .manager-page .item-form-page .field label,
      .owner-page .item-form-page .field-label,
      .manager-page .item-form-page .field-label {
        font-weight: 500 !important;
      }

      .owner-page .item-form-page .primary-button,
      .owner-page .item-form-page .secondary-button,
      .manager-page .item-form-page .primary-button,
      .manager-page .item-form-page .secondary-button {
        font-weight: 500 !important;
      }

      .owner-page .item-form-page .check-row.full,
      .manager-page .item-form-page .check-row.full {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 10px !important;
        min-height: 24px !important;
        width: fit-content !important;
        max-width: 100% !important;
      }

      .owner-page .item-form-page .sold-by-row.full,
      .manager-page .item-form-page .sold-by-row.full {
        display: flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 16px !important;
        min-height: 28px !important;
        width: fit-content !important;
        max-width: 100% !important;
      }

      .owner-page .item-form-page .sold-by-row .field-label,
      .manager-page .item-form-page .sold-by-row .field-label {
        flex: 0 0 auto !important;
        white-space: nowrap !important;
      }

      .owner-page .item-form-page .radio-group,
      .manager-page .item-form-page .radio-group {
        display: flex !important;
        align-items: center !important;
        gap: 18px !important;
        flex-wrap: wrap !important;
        min-width: 0 !important;
      }

      .owner-page .item-form-page .radio-row,
      .manager-page .item-form-page .radio-row {
        display: inline-flex !important;
        align-items: center !important;
        gap: 8px !important;
        white-space: nowrap !important;
        width: auto !important;
      }

      .owner-page .item-form-page .check-row input[type="checkbox"],
      .owner-page .item-form-page .radio-row input[type="radio"],
      .manager-page .item-form-page .check-row input[type="checkbox"],
      .manager-page .item-form-page .radio-row input[type="radio"] {
        width: 16px !important;
        min-width: 16px !important;
        max-width: 16px !important;
        height: 16px !important;
        min-height: 16px !important;
        flex: 0 0 16px !important;
        margin: 0 !important;
        padding: 0 !important;
      }

      .owner-page .item-form-page .switch input,
      .manager-page .item-form-page .switch input {
        width: 0 !important;
        min-width: 0 !important;
        max-width: 0 !important;
        height: 0 !important;
        min-height: 0 !important;
      }

      @media (min-width: 1600px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          max-width: min(100%, 1500px) !important;
        }

        .owner-page .item-form-page .form-card,
        .manager-page .item-form-page .form-card {
          padding: 22px !important;
        }
      }

      @media (min-width: 1200px) and (max-width: 1599px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          max-width: min(100%, 1240px) !important;
        }

        .owner-page .item-form-page .two-column,
        .manager-page .item-form-page .two-column {
          grid-template-columns: minmax(0, 1.2fr) minmax(250px, 0.8fr) !important;
        }
      }

      @media (min-width: 768px) and (max-width: 1199px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          max-width: 100% !important;
        }

        .owner-page .item-form-page .two-column,
        .owner-page .item-form-page .three-column,
        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .two-column,
        .manager-page .item-form-page .three-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }

        .owner-page .item-form-page .field.full,
        .owner-page .item-form-page .check-row.full,
        .owner-page .item-form-page .sold-by-row.full,
        .manager-page .item-form-page .field.full,
        .manager-page .item-form-page .check-row.full,
        .manager-page .item-form-page .sold-by-row.full {
          grid-column: 1 / -1 !important;
        }
      }

      @media (max-width: 767px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          gap: 12px !important;
          margin-top: 18px !important;
        }

        .owner-page .item-form-page .page-topbar,
        .manager-page .item-form-page .page-topbar,
        .owner-page .item-form-page .topbar-actions,
        .manager-page .item-form-page .topbar-actions {
          flex-direction: column !important;
          align-items: stretch !important;
          justify-content: flex-start !important;
          width: 100% !important;
        }

        .owner-page .item-form-page .form-actions,
        .manager-page .item-form-page .form-actions {
          align-items: stretch !important;
        }

        .owner-page .item-form-page .sold-by-row.full,
        .manager-page .item-form-page .sold-by-row.full,
        .owner-page .item-form-page .radio-group,
        .manager-page .item-form-page .radio-group {
          align-items: flex-start !important;
          flex-direction: column !important;
          gap: 8px !important;
          width: 100% !important;
        }

        .owner-page .item-form-page .two-column,
        .owner-page .item-form-page .three-column,
        .owner-page .item-form-page .four-column,
        .manager-page .item-form-page .two-column,
        .manager-page .item-form-page .three-column,
        .manager-page .item-form-page .four-column {
          grid-template-columns: minmax(0, 1fr) !important;
        }

        .owner-page .item-form-page .form-card,
        .manager-page .item-form-page .form-card {
          padding: 14px !important;
        }

        .owner-page .item-form-page .primary-button,
        .owner-page .item-form-page .secondary-button,
        .manager-page .item-form-page .primary-button,
        .manager-page .item-form-page .secondary-button {
          width: 100% !important;
          min-height: 40px !important;
        }
      }

      @media (max-width: 420px) {
        .owner-page .item-form-page,
        .manager-page .item-form-page {
          gap: 10px !important;
          margin-top: 14px !important;
        }

        .owner-page .item-form-page .form-card,
        .manager-page .item-form-page .form-card {
          padding: 12px !important;
        }

        .owner-page .item-form-page .field input,
        .owner-page .item-form-page .field select,
        .owner-page .item-form-page .field textarea,
        .owner-page .item-form-page .category-combobox-input,
        .manager-page .item-form-page .field input,
        .manager-page .item-form-page .field select,
        .manager-page .item-form-page .field textarea,
        .manager-page .item-form-page .category-combobox-input {
          font-size: 0.88rem !important;
          min-height: 40px !important;
        }
      }

      .owner-page .item-form-page .variant-toggle-row,
      .manager-page .item-form-page .variant-toggle-row {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 16px !important;
        min-height: 58px !important;
        border: 1px solid #e1e5eb !important;
        border-radius: 6px !important;
        padding: 10px 12px !important;
        cursor: pointer !important;
      }

      .owner-page .item-form-page .variant-toggle-copy,
      .manager-page .item-form-page .variant-toggle-copy {
        display: grid !important;
        gap: 5px !important;
        min-width: 0 !important;
      }

      .owner-page .item-form-page .variant-toggle-copy strong,
      .manager-page .item-form-page .variant-toggle-copy strong {
        color: #20242a !important;
        font-size: 0.82rem !important;
        font-weight: 700 !important;
      }

      .owner-page .item-form-page .variant-toggle-copy small,
      .manager-page .item-form-page .variant-toggle-copy small {
        color: #758196 !important;
        font-size: 0.74rem !important;
        line-height: 1.35 !important;
      }

      .owner-page .item-form-page .variant-toggle-row .switch input:checked + .slider,
      .manager-page .item-form-page .variant-toggle-row .switch input:checked + .slider {
        background: #d64261 !important;
      }

      .owner-page .item-form-page .variants-panel[hidden],
      .manager-page .item-form-page .variants-panel[hidden] {
        display: none !important;
      }

      .owner-page .item-form-page .variants-panel,
      .manager-page .item-form-page .variants-panel {
        display: grid !important;
        gap: 12px !important;
        min-width: 0 !important;
        border: 1px solid #e1e5eb !important;
        border-radius: 6px !important;
        background: #fcfcfd !important;
        padding: 12px !important;
      }

      .owner-page .item-form-page .variants-heading,
      .manager-page .item-form-page .variants-heading {
        display: flex !important;
        align-items: flex-start !important;
        justify-content: space-between !important;
        gap: 12px !important;
      }

      .owner-page .item-form-page .variants-heading h3,
      .manager-page .item-form-page .variants-heading h3 {
        margin: 0 !important;
        color: #20242a !important;
        font-size: 0.84rem !important;
        font-weight: 700 !important;
      }

      .owner-page .item-form-page .variants-heading p,
      .manager-page .item-form-page .variants-heading p {
        margin: 4px 0 0 !important;
        color: #758196 !important;
        font-size: 0.73rem !important;
        line-height: 1.4 !important;
      }

      .owner-page .item-form-page .variant-count,
      .manager-page .item-form-page .variant-count {
        flex: 0 0 auto !important;
        border-radius: 999px !important;
        background: #f0f2f5 !important;
        color: #667085 !important;
        font-size: 0.7rem !important;
        padding: 5px 9px !important;
      }

      .owner-page .item-form-page .variant-entry-grid,
      .manager-page .item-form-page .variant-entry-grid {
        display: grid !important;
        grid-template-columns: minmax(160px, 1fr) minmax(160px, 1fr) auto !important;
        align-items: start !important;
        gap: 10px !important;
      }

      .owner-page .item-form-page .variant-entry-grid .field,
      .manager-page .item-form-page .variant-entry-grid .field {
        gap: 5px !important;
      }

      .owner-page .item-form-page .variant-entry-grid .field label span,
      .manager-page .item-form-page .variant-entry-grid .field label span {
        color: #c53750 !important;
      }

      .owner-page .item-form-page .variant-add-button,
      .manager-page .item-form-page .variant-add-button {
        width: auto !important;
        min-width: 110px !important;
        white-space: nowrap !important;
      }

      .owner-page .item-form-page .variant-entry-actions,
      .manager-page .item-form-page .variant-entry-actions {
        display: flex !important;
        align-items: center !important;
        gap: 6px !important;
        padding-top: 21px !important;
      }

      .owner-page .item-form-page .variant-cancel-button,
      .manager-page .item-form-page .variant-cancel-button {
        width: auto !important;
        white-space: nowrap !important;
      }

      .owner-page .item-form-page .variant-feedback,
      .manager-page .item-form-page .variant-feedback {
        margin: -4px 0 0 !important;
        color: #b42338 !important;
        font-size: 0.76rem !important;
      }

      .owner-page .item-form-page .variant-feedback[hidden],
      .manager-page .item-form-page .variant-feedback[hidden] {
        display: none !important;
      }

      .owner-page .item-form-page .variants-table-wrap,
      .manager-page .item-form-page .variants-table-wrap {
        width: 100% !important;
        min-width: 0 !important;
        overflow-x: auto !important;
      }

      .owner-page .item-form-page .variants-table,
      .manager-page .item-form-page .variants-table {
        width: max-content !important;
        min-width: 100% !important;
        border-collapse: collapse !important;
        color: #344054 !important;
        font-size: 0.74rem !important;
      }

      .owner-page .item-form-page .variants-table th,
      .owner-page .item-form-page .variants-table td,
      .manager-page .item-form-page .variants-table th,
      .manager-page .item-form-page .variants-table td {
        border-bottom: 1px solid #e8ebf0 !important;
        padding: 8px 10px !important;
        text-align: left !important;
        white-space: nowrap !important;
      }

      .owner-page .item-form-page .variant-branch-price-input,
      .manager-page .item-form-page .variant-branch-price-input {
        width: 110px !important;
        min-height: 34px !important;
        padding: 6px 8px !important;
        border: 1px solid #d0d5dd !important;
        border-radius: 6px !important;
        background: #fff !important;
        color: #344054 !important;
        font: inherit !important;
      }

      #variants-panel .variants-table th {
        background: #f6f7f9 !important;
        color: #667085 !important;
        font-weight: 500 !important;
      }

      #base-selling-price-field[hidden] {
        display: none !important;
      }

      #pricing-grid.variants-enabled {
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
      }

      @media (max-width: 1199px) {
        #pricing-grid.variants-enabled {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
      }

      @media (max-width: 720px) {
        #pricing-grid.variants-enabled {
          grid-template-columns: minmax(0, 1fr) !important;
        }
      }

      .owner-page .item-form-page .variants-empty-row td,
      .manager-page .item-form-page .variants-empty-row td {
        color: #758196 !important;
        text-align: center !important;
      }

      .owner-page .item-form-page .variant-row-actions,
      .manager-page .item-form-page .variant-row-actions {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
      }

      .owner-page .item-form-page .variant-edit-button,
      .manager-page .item-form-page .variant-edit-button {
        border: 0 !important;
        background: transparent !important;
        color: #d64261 !important;
        cursor: pointer !important;
        font: inherit !important;
        font-size: 0.74rem !important;
        padding: 4px !important;
      }

      .owner-page .item-form-page .variant-delete-button,
      .manager-page .item-form-page .variant-delete-button {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        width: 26px !important;
        min-height: 28px !important;
        border: 0 !important;
        background: transparent !important;
        color: #7d8798 !important;
        cursor: pointer !important;
        padding: 4px !important;
      }

      .owner-page .item-form-page .variant-delete-button svg,
      .manager-page .item-form-page .variant-delete-button svg {
        width: 15px !important;
        height: 15px !important;
      }

      @media (max-width: 720px) {
        .owner-page .item-form-page .variant-entry-grid,
        .manager-page .item-form-page .variant-entry-grid {
          grid-template-columns: minmax(0, 1fr) !important;
        }

        .owner-page .item-form-page .variant-add-button,
        .manager-page .item-form-page .variant-add-button,
        .owner-page .item-form-page .variant-cancel-button,
        .manager-page .item-form-page .variant-cancel-button {
          width: 100% !important;
        }

        .owner-page .item-form-page .variant-entry-actions,
        .manager-page .item-form-page .variant-entry-actions {
          align-items: stretch !important;
          flex-direction: column !important;
          padding-top: 0 !important;
        }
      }
    `;
    document.head.appendChild(style);
  }
})();
