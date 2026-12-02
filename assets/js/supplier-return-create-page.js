(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const workspace = document.querySelector(".owner-page, .manager-page");
    if (!workspace || !window.SakamotoApi) return;

    workspace.dataset.databaseConnected = "true";
    workspace.innerHTML = [
      '<section class="return-create-page" aria-label="Create return to seller">',
        '<section class="return-form-card" aria-label="Return details">',
          '<div class="return-section-heading"><h2>Return Details</h2></div>',
          '<div class="return-form-grid">',
            '<label>Return to<select required data-return-destination aria-label="Return destination">',
              '<option value="supplier">Return to Supplier / Seller</option>',
              '<option value="merchant">Return to Merchant / Local Grocery</option>',
            '</select></label>',
            '<label>Branch<select required data-return-store disabled><option value="">Loading branches...</option></select></label>',
            '<label><span data-counterparty-label>Supplier</span><select required data-return-counterparty disabled><option value="">Select a branch first</option></select></label>',
          '</div>',
        '</section>',
        '<section class="return-form-card" aria-label="Item selection">',
          '<div class="return-section-heading return-section-heading-row">',
            '<h2>Item Selection</h2>',
            '<button class="secondary-button" type="button" data-return-add-item disabled>Add Item</button>',
          '</div>',
          '<div class="return-table-wrap"><table class="return-items-table">',
            '<thead><tr><th>Item</th><th>Variant</th><th>Return condition</th><th>Batch / expiry and available quantity</th><th>On Hand (Total)</th><th>Quantity Adjustment</th><th>Item Cost</th><th>Total Value</th><th>On Hand After</th><th>Action</th></tr></thead>',
            '<tbody data-return-items><tr class="return-empty-row"><td colspan="10">Select a branch to load eligible purchase items.</td></tr></tbody>',
          '</table></div>',
        '</section>',
        '<section class="return-form-card" aria-label="Return summary">',
          '<div class="return-section-heading"><h2>Return Summary</h2></div>',
          '<div class="return-review-grid">',
              '<div><span>Total items</span><strong data-return-total-items>0</strong></div>',
              '<div><span>Total quantity</span><strong data-return-total-quantity>0</strong></div>',
              '<div><span>Selected branch</span><strong data-return-selected-store>No branch selected</strong></div>',
            '</div>',
            '<p class="return-create-message" data-return-message role="status"></p>',
          '</section>',
          '<div class="return-create-actions">',
            '<button type="button" class="primary-button" data-return-submit disabled>Create Return</button>',
          '</div>',
      '</section>'
    ].join("");

    addStyles();
    const destinationSelect = workspace.querySelector("[data-return-destination]");
    const storeSelect = workspace.querySelector("[data-return-store]");
    const counterpartySelect = workspace.querySelector("[data-return-counterparty]");
    const counterpartyLabel = workspace.querySelector("[data-counterparty-label]");
    const addItemButton = workspace.querySelector("[data-return-add-item]");
    const itemsBody = workspace.querySelector("[data-return-items]");
    const totalItems = workspace.querySelector("[data-return-total-items]");
    const totalQuantity = workspace.querySelector("[data-return-total-quantity]");
    const selectedBranch = workspace.querySelector("[data-return-selected-store]");
    const message = workspace.querySelector("[data-return-message]");
    const submitButton = workspace.querySelector("[data-return-submit]");
    let sources = [];
    let products = [];
    let registeredSuppliers = [];
    let activeReturnGroupId = "";
    let manualPurchases = [];
    let isSubmitting = false;
    let rowSequence = 0;

    storeSelect.addEventListener("change", function () {
      counterpartySelect.value = "";
      populateCounterpartyOptions();
      resetItemRows(storeSelect.value
        ? "Select a supplier or merchant to start this return."
        : "Select a branch to load eligible purchase items.");
      selectedBranch.textContent = storeSelect.selectedOptions[0] && storeSelect.value
        ? storeSelect.selectedOptions[0].textContent
        : "No branch selected";
      message.textContent = "";
      message.classList.remove("is-error");
      renderSummary();
      updateSubmitState();
    });
    destinationSelect.addEventListener("change", function () {
      counterpartySelect.value = "";
      populateCounterpartyOptions();
      resetItemRows(storeSelect.value
        ? "Select a supplier or merchant to start this return."
        : "Select a branch to load eligible purchase items.");
      renderSummary();
      updateSubmitState();
    });
    counterpartySelect.addEventListener("change", function () {
      resetItemRows(counterpartySelect.value
        ? "Add an item to start this return."
        : "Select a supplier or merchant to start this return.");
      addItemButton.disabled = !canAddItems();
      if (canAddItems()) addItemRow();
      renderSummary();
      updateSubmitState();
    });
    addItemButton.addEventListener("click", addItemRow);
    itemsBody.addEventListener("focusin", function (event) {
      if (event.target.matches("[data-return-item]")) showItemSuggestions(event.target);
    });
    itemsBody.addEventListener("mousedown", function (event) {
      if (event.target.closest("[data-return-item-suggestion]")) event.preventDefault();
    });
    itemsBody.addEventListener("click", function (event) {
      const option = event.target.closest("[data-return-item-suggestion]");
      if (!option) {
        if (event.target.matches("[data-return-item]")) showItemSuggestions(event.target);
        else hideItemSuggestions();
        return;
      }

      const row = option.closest(".return-item-row");
      const itemInput = row && row.querySelector("[data-return-item]");
      if (!row || !itemInput) return;
      row.dataset.productKey = option.dataset.productKey || "";
      row.dataset.variantId = "";
      itemInput.value = option.dataset.itemName || option.textContent.trim();
      populateVariantOptions(row);
      row.querySelector("[data-return-condition]").value = "";
      row.querySelector("[data-return-source]").value = "";
      hideItemSuggestions();
      refreshSourceOptions();
      updateSubmitState();
    });
    itemsBody.addEventListener("input", function (event) {
      if (!event.target.matches("[data-return-item]")) return;
      renderItemSuggestions(event.target);
    });
    itemsBody.addEventListener("keydown", function (event) {
      if (event.target.matches("[data-return-item]") && event.key === "ArrowDown") {
        const suggestions = event.target.closest(".return-item-picker").querySelector("[data-return-item-options]");
        const firstOption = suggestions.querySelector("[data-return-item-suggestion]");
        if (firstOption && !suggestions.hidden) {
          event.preventDefault();
          firstOption.focus();
        }
      } else if (event.key === "Escape") {
        const itemInput = event.target.closest(".return-item-picker")?.querySelector("[data-return-item]");
        hideItemSuggestions();
        if (itemInput && event.target !== itemInput) itemInput.focus();
      }
    });
    itemsBody.addEventListener("scroll", hideItemSuggestions, { passive: true });
    window.addEventListener("scroll", hideItemSuggestions, { passive: true });
    window.addEventListener("resize", hideItemSuggestions);
    document.addEventListener("click", function (event) {
      if (!event.target.closest(".return-item-picker")) hideItemSuggestions();
    });
    submitButton.addEventListener("click", createReturns);
    loadSources();

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];
      });
    }

    function sourceMatchesDestination(source) {
      if (destinationSelect.value === "merchant") return source.sourceType === "manual_purchase_batch";
      return source.sourceType === "purchase_order_batch" || source.sourceType === "purchase_order_missing";
    }

    function normalizePartyName(value) {
      return String(value || "").trim().toLocaleLowerCase();
    }

    function canAddItems() {
      return Boolean(storeSelect.value && counterpartySelect.value && !isSubmitting);
    }

    function sourceMatchesCounterparty(source) {
      return normalizePartyName(source.supplierName) === normalizePartyName(counterpartySelect.value);
    }

    function populateCounterpartyOptions() {
      const merchantMode = destinationSelect.value === "merchant";
      counterpartyLabel.textContent = merchantMode ? "Local Merchant / Grocery" : "Supplier";
      if (!storeSelect.value) {
        counterpartySelect.disabled = true;
        counterpartySelect.innerHTML = '<option value="">Select a branch first</option>';
        addItemButton.disabled = true;
        return;
      }

      const names = merchantMode
        ? manualPurchases.filter(function (purchase) {
          return String(purchase.storeId || purchase.store_id) === storeSelect.value;
        }).map(function (purchase) {
          return purchase.merchantName || purchase.merchant_name;
        }).concat(sources.filter(function (source) {
          return String(source.storeId) === storeSelect.value && source.sourceType === "manual_purchase_batch";
        }).map(function (source) { return source.supplierName; }))
        : registeredSuppliers.filter(function (supplier) {
          return supplier.isActive !== false && supplier.status !== "inactive";
        }).map(function (supplier) {
          return supplier.name;
        }).concat(sources.filter(function (source) {
          return String(source.storeId) === storeSelect.value &&
            (source.sourceType === "purchase_order_batch" || source.sourceType === "purchase_order_missing");
        }).map(function (source) { return source.supplierName; }));
      const uniqueNames = Array.from(new Map(names.filter(function (name) {
        return String(name || "").trim();
      }).map(function (name) {
        const label = String(name).trim();
        return [normalizePartyName(label), label];
      })).values()).sort(function (left, right) {
        return left.localeCompare(right);
      });
      counterpartySelect.disabled = false;
      counterpartySelect.innerHTML = '<option value="">Select ' +
        (merchantMode ? "a merchant / grocery" : "a supplier") + "</option>" +
        uniqueNames.map(function (name) {
          return '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + "</option>";
        }).join("");
      addItemButton.disabled = true;
    }

    function resetItemRows(emptyMessage) {
      hideItemSuggestions();
      itemsBody.innerHTML = '<tr class="return-empty-row"><td colspan="10">' + escapeHtml(emptyMessage) + "</td></tr>";
    }

    async function loadSources() {
      let branches;
      try {
        const result = await window.SakamotoApi.getStores();
        branches = (result.stores || []).filter(function (branch) {
          return Number(branch.id) > 0 && String(branch.name || "").trim();
        }).sort(function (left, right) {
          return String(left.name).localeCompare(String(right.name));
        });
        storeSelect.innerHTML = '<option value="">Select a branch</option>' +
          branches.map(function (branch) {
            return '<option value="' + escapeHtml(branch.id) + '">' + escapeHtml(branch.name) + "</option>";
          }).join("");
        storeSelect.disabled = branches.length === 0;
        if (!branches.length) {
          storeSelect.innerHTML = '<option value="">No accessible branches found</option>';
          setMessage("No accessible branches are available for creating a supplier return.", true);
          return;
        }
      } catch (error) {
        storeSelect.innerHTML = '<option value="">Unable to load branches</option>';
        storeSelect.disabled = true;
        addItemButton.disabled = true;
        setMessage(error.message || "Unable to load accessible branches.", true);
        return;
      }

      try {
        const results = await Promise.all([
          loadReturnData("inventory batches", function () { return window.SakamotoApi.getInventoryBatches(); }),
          loadReturnData("missing-item reports", function () { return window.SakamotoApi.getInventoryMissingAlerts(); }),
          loadReturnData("existing returns", function () { return window.SakamotoApi.getSupplierReturnClaims(); }),
          loadReturnData("products", function () { return window.SakamotoApi.getProducts(); }),
          loadReturnData("suppliers", function () { return window.SakamotoApi.getSuppliers(); }),
          loadReturnData("manual purchases", function () { return window.SakamotoApi.getManualPurchases(); })
        ]);
        products = (results[3].products || []).filter(function (product) {
          return product && product.id;
        });
        registeredSuppliers = results[4].suppliers || [];
        manualPurchases = results[5].manualPurchases || [];
        const claimedQuantities = new Map();
        (results[2].claims || []).forEach(function (claim) {
          const appliesToSource = claim.sourceType === "purchase_order_missing"
            ? claim.status !== "rejected"
            : claim.status === "pending";
          if (!appliesToSource) return;
          const key = claim.sourceType + ":" + String(claim.sourceId);
          claimedQuantities.set(key, (claimedQuantities.get(key) || 0) + Number(claim.quantity || 0));
        });
        (results[0].batches || []).forEach(function (batch) {
          if (!Number(batch.stock) || Number(batch.stock) <= 0 ||
              !["supplier_purchase_order", "manual_purchase"].includes(batch.sourceType)) return;
          const sourceType = batch.sourceType === "supplier_purchase_order" ? "purchase_order_batch" : "manual_purchase_batch";
          const sourceId = String(batch.batchId);
          const availableQuantity = Number(batch.stock) - (claimedQuantities.get(sourceType + ":" + sourceId) || 0);
          if (availableQuantity <= 0) return;
          sources.push({
            sourceType: sourceType,
            sourceId: sourceId,
            productId: String(batch.productId || ""),
            productKey: String(batch.productId || batch.productName || ""),
            variantId: batch.variantId == null ? "" : String(batch.variantId),
            variantName: String(batch.variantName || ""),
            itemName: batch.productName,
            stockUnit: batch.stockUnit || "pcs",
            quantity: availableQuantity,
            unitCost: Number(batch.unitCost ?? batch.unit_cost ?? 0),
            expirationDate: String(batch.expirationDate || "").slice(0, 10),
            stockCondition: String(batch.stockCondition || "").toLowerCase(),
            purchaseReference: batch.sourceReference || (batch.sourceType === "supplier_purchase_order" ? "Purchase Order" : "Manual Purchase"),
            supplierName: batch.sourceName || "",
            storeId: Number(batch.storeId),
            storeName: batch.storeName,
            sourceLabel: batch.sourceReference || (batch.sourceType === "supplier_purchase_order" ? "Purchase Order" : "Manual Purchase")
          });
        });
        (results[1].alerts || []).forEach(function (alert) {
          if (!Number(alert.quantity) || Number(alert.quantity) <= 0) return;
          const alertId = String(alert.id || "");
          const isLegacyItem = alertId.indexOf("missing:purchase-order-item:") === 0;
          const sourceType = "purchase_order_missing";
          const sourceId = (isLegacyItem ? "item:" : "report:") + alert.reportId;
          const availableQuantity = Number(alert.quantity) -
            (claimedQuantities.get(sourceType + ":" + sourceId) || 0);
          if (availableQuantity <= 0) return;
          sources.push({
            sourceType: sourceType,
            sourceId: sourceId,
            productId: String(alert.productId || ""),
            productKey: String(alert.productId || alert.productName || ""),
            variantId: alert.variantId == null ? "" : String(alert.variantId),
            variantName: String(alert.variantName || ""),
            issueType: "missing",
            itemName: alert.productName,
            stockUnit: alert.stockUnit || "pcs",
            quantity: availableQuantity,
            unitCost: Number(alert.unitCost ?? alert.unit_cost ?? 0),
            purchaseReference: alert.orderNumber,
            supplierName: alert.supplierName || "",
            storeId: Number(alert.storeId),
            storeName: alert.storeName,
            sourceLabel: alert.orderNumber || "Purchase Order"
          });
        });
        populateCounterpartyOptions();
      } catch (error) {
        addItemButton.disabled = true;
        setMessage(error.message || "Unable to load return purchase data.", true);
      }
    }

    function loadReturnData(label, load) {
      return load().catch(function (error) {
        throw new Error("Unable to load " + label + ": " +
          (error.message || "Please try again."));
      });
    }

    function sourceMatchesIssue(source, issueType) {
      if (issueType === "missing") return source.issueType === "missing";
      if (source.issueType === "missing") return false;
      if (issueType === "damaged") {
        return source.sourceType === "manual_purchase_batch" || source.stockCondition === "damaged";
      }
      if (issueType === "expired") {
        return source.expirationDate && source.expirationDate < localDateString() && source.stockCondition !== "damaged";
      }
      return false;
    }

    function sourceVariantKey(source) {
      return source.variantId || "none";
    }

    function selectedProductSources(row) {
      const productKey = row.dataset.productKey || "";
      return sources.filter(function (source) {
        return String(source.storeId) === storeSelect.value &&
          sourceMatchesDestination(source) &&
          sourceMatchesCounterparty(source) &&
          source.productKey === productKey &&
          sourceVariantKey(source) === row.dataset.variantId &&
          sourceMatchesIssue(source, row.querySelector("[data-return-condition]").value);
      });
    }

    function addItemRow() {
      if (!canAddItems()) return;
      const emptyRow = itemsBody.querySelector(".return-empty-row");
      if (emptyRow) emptyRow.remove();
      const optionsId = "return-item-options-" + (++rowSequence);
      const row = document.createElement("tr");
      row.className = "return-item-row";
      row.dataset.created = "false";
      row.dataset.productKey = "";
      row.dataset.variantId = "";
      row.innerHTML = [
        '<td data-label="Item"><div class="return-item-picker"><input class="return-table-control return-item-search" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="' +
          optionsId + '" aria-label="Search item name" placeholder="Search item name" autocomplete="off" data-return-item><div id="' +
          optionsId + '" class="return-item-suggestions" role="listbox" data-return-item-options hidden></div></div></td>',
        '<td data-label="Variant"><select class="return-table-control return-item-variant" aria-label="Product variant" data-return-variant hidden disabled><option value="">Select variant</option></select><span data-return-no-variant>Select item first</span></td>',
        '<td data-label="Return condition"><select class="return-table-control" data-return-condition aria-label="Return condition">',
          '<option value="">Select condition</option>',
          '<option value="damaged">Damaged</option>',
          '<option value="expired">Expired</option>',
          '<option value="missing">Missing</option>',
        '</select></td>',
        '<td data-label="Batch / expiry and available quantity"><select class="return-table-control" data-return-source aria-label="Batch, expiry and available quantity" disabled><option value="">Select item and condition first</option></select></td>',
        '<td data-label="On Hand (Total)" class="return-on-hand">—</td>',
        '<td data-label="Quantity Adjustment"><input class="return-table-control return-quantity" type="number" min="0.001" step="0.001" data-return-quantity aria-label="Quantity to return" disabled></td>',
        '<td data-label="Item Cost" class="return-item-cost">PHP 0.00</td>',
        '<td data-label="Total Value" class="return-total-value">PHP 0.00</td>',
        '<td data-label="On Hand After" class="return-on-hand-after">—</td>',
        '<td data-label="Action"><button class="secondary-button return-remove-item" type="button">Remove</button><span class="return-row-status" data-return-row-status></span></td>'
      ].join("");
      itemsBody.appendChild(row);
      populateItemOptions(row);
      row.querySelector("[data-return-item]").addEventListener("input", function () {
        const itemInput = row.querySelector("[data-return-item]");
        const matchedSource = eligibleProductOptions().find(function (source) {
          return sourceMatchesSearch(source, itemInput.value);
        });
        const nextProductKey = matchedSource ? matchedSource.productKey : "";
        if (row.dataset.productKey !== nextProductKey) {
          row.dataset.productKey = nextProductKey;
          row.dataset.variantId = "";
          row.querySelector("[data-return-condition]").value = "";
          row.querySelector("[data-return-source]").value = "";
          populateVariantOptions(row);
        }
        refreshSourceOptions();
        updateSubmitState();
      });
      row.querySelector("[data-return-variant]").addEventListener("change", function () {
        row.dataset.variantId = row.querySelector("[data-return-variant]").value;
        row.querySelector("[data-return-condition]").value = "";
        row.querySelector("[data-return-source]").value = "";
        refreshSourceOptions();
        updateSubmitState();
      });
      row.querySelector("[data-return-condition]").addEventListener("change", function () {
        row.querySelector("[data-return-source]").value = "";
        refreshSourceOptions();
        updateSubmitState();
      });
      row.querySelector("[data-return-source]").addEventListener("change", function () {
        const source = selectedSource(row);
        row.querySelector("[data-return-quantity]").value = source ? String(source.quantity) : "";
        updateQuantityLimit(row);
        refreshSourceOptions();
        updateSubmitState();
      });
      row.querySelector("[data-return-quantity]").addEventListener("input", function () {
        renderSummary();
        updateSubmitState();
      });
      row.querySelector(".return-remove-item").addEventListener("click", function () {
        if (row.dataset.created === "true" || isSubmitting) return;
        row.remove();
        if (!itemsBody.querySelector(".return-item-row")) resetItemRows("Add an item to start this " + destinationLabel().toLowerCase() + ".");
        refreshSourceOptions();
        renderSummary();
        updateSubmitState();
      });
      renderSummary();
      updateSubmitState();
    }

    function eligibleProductOptions() {
      const seen = new Set();
      return sources.filter(function (source) {
        if (String(source.storeId) !== storeSelect.value ||
            !sourceMatchesDestination(source) ||
            !sourceMatchesCounterparty(source) ||
            seen.has(source.productKey)) return false;
        seen.add(source.productKey);
        return true;
      }).sort(function (left, right) {
        return String(left.itemName).localeCompare(String(right.itemName));
      });
    }

    function populateVariantOptions(row) {
      const variantSelect = row.querySelector("[data-return-variant]");
      const noVariant = row.querySelector("[data-return-no-variant]");
      const productKey = row.dataset.productKey || "";
      const availableSources = sources.filter(function (source) {
        return String(source.storeId) === storeSelect.value &&
          sourceMatchesDestination(source) &&
          sourceMatchesCounterparty(source) &&
          source.productKey === productKey;
      });
      const variantsById = new Map();
      availableSources.forEach(function (source) {
        const variantId = sourceVariantKey(source);
        if (!variantsById.has(variantId)) {
          variantsById.set(variantId, variantId === "none"
            ? "Product only"
            : source.variantName || "Variant " + variantId);
        }
      });
      const variants = Array.from(variantsById.entries());
      const hasOnlyProductOption = variants.length === 1 && variants[0][0] === "none";
      const selectedVariantId = variants.length === 1 ? variants[0][0] : "";
      variantSelect.innerHTML = '<option value="">Select variant</option>' +
        variants.filter(function (variant) { return variant[0] !== "none"; }).map(function (variant) {
          return '<option value="' + escapeHtml(variant[0]) + '">' + escapeHtml(variant[1]) + "</option>";
        }).join("") + (variants.some(function (variant) { return variant[0] === "none"; })
          ? '<option value="none">Product only</option>'
          : "");
      variantSelect.hidden = hasOnlyProductOption || !variants.length;
      variantSelect.disabled = variantSelect.hidden || !productKey;
      variantSelect.value = selectedVariantId;
      row.dataset.variantId = selectedVariantId;
      noVariant.hidden = !variantSelect.hidden;
      noVariant.textContent = productKey ? "—" : "Select item first";
    }

    function renderItemSuggestions(input) {
      const row = input && input.closest(".return-item-row");
      const suggestions = row && row.querySelector("[data-return-item-options]");
      if (!suggestions) return;
      const query = input.value.trim().toLocaleLowerCase();
      const matches = eligibleProductOptions().filter(function (source) {
        const product = products.find(function (item) { return String(item.id) === source.productId; });
        const variant = product && (product.variants || []).find(function (entry) {
          return String(entry.id) === source.variantId;
        });
        return [source.itemName, source.variantName, variant && variant.barcode, product && product.barcode, product && product.productCode]
          .some(function (value) {
            return value && String(value).toLocaleLowerCase().includes(query);
          });
      }).slice(0, 8);
      suggestions.innerHTML = matches.map(function (source) {
        return '<button class="return-item-suggestion" type="button" role="option" data-return-item-suggestion data-product-key="' +
          escapeHtml(source.productKey) + '" data-item-name="' + escapeHtml(source.itemName) + '">' +
          escapeHtml(source.itemName) + "</button>";
      }).join("");
      suggestions.hidden = !matches.length || document.activeElement !== input;
      input.setAttribute("aria-expanded", String(!suggestions.hidden));
      if (!suggestions.hidden) positionItemSuggestions(input, suggestions);
    }

    function positionItemSuggestions(input, suggestions) {
      const rect = input.getBoundingClientRect();
      const maxHeight = Math.max(140, Math.min(220, window.innerHeight - rect.bottom - 12));
      suggestions.style.left = Math.round(rect.left) + "px";
      suggestions.style.top = Math.round(rect.bottom + 4) + "px";
      suggestions.style.width = Math.round(rect.width) + "px";
      suggestions.style.maxHeight = Math.round(maxHeight) + "px";
    }

    function showItemSuggestions(input) {
      hideItemSuggestions(input);
      renderItemSuggestions(input);
    }

    function hideItemSuggestions(exceptInput) {
      itemsBody.querySelectorAll("[data-return-item-options]").forEach(function (suggestions) {
        const input = suggestions.closest(".return-item-picker").querySelector("[data-return-item]");
        if (exceptInput && input === exceptInput) return;
        suggestions.hidden = true;
        input.setAttribute("aria-expanded", "false");
      });
    }

    function populateItemOptions(row) {
      const itemInput = row.querySelector("[data-return-item]");
      const options = eligibleProductOptions();
      if (row.dataset.productKey && !options.some(function (source) { return source.productKey === row.dataset.productKey; })) {
        row.dataset.productKey = "";
        row.dataset.variantId = "";
        itemInput.value = "";
      }
      populateVariantOptions(row);
    }

    function sourceMatchesSearch(source, value) {
      if (source.itemName === value) return true;
      const product = products.find(function (item) { return String(item.id) === source.productId; });
      return Boolean(product && [product.barcode, product.productCode].some(function (code) {
        return code && String(code) === value;
      }));
    }

    function populateSourceOptions(row) {
      const sourceSelect = row.querySelector("[data-return-source]");
      const previousSource = sourceSelect.value;
      const issueType = row.querySelector("[data-return-condition]").value;
      const options = selectedProductSources(row);
      const alreadySelected = new Set(Array.from(itemsBody.querySelectorAll(".return-item-row")).filter(function (otherRow) {
        return otherRow !== row;
      }).map(function (otherRow) {
        const source = selectedSource(otherRow);
        return source ? source.sourceType + ":" + source.sourceId : "";
      }));
      const availableOptions = options.filter(function (source) {
        return !alreadySelected.has(source.sourceType + ":" + source.sourceId);
      });
      let placeholder = "Select item and condition first";
      if (!row.dataset.productKey) placeholder = "Search for an item first";
      else if (!row.dataset.variantId) placeholder = "Select a variant first";
      else if (!issueType) placeholder = "Select a return condition first";
      else if (!options.length) placeholder = "No eligible purchase records for this item and condition";
      else if (!availableOptions.length) placeholder = "This purchase record is already selected in another row";
      sourceSelect.innerHTML = '<option value="">' + escapeHtml(placeholder) + "</option>" +
        availableOptions.map(function (source) {
          const conditionLabel = issueType === "missing"
            ? "Missing"
            : issueType === "expired"
              ? "Expired"
              : "Damaged";
          const variantLabel = source.variantName ? " — " + source.variantName : "";
          return '<option value="' + sources.indexOf(source) + '">' +
            escapeHtml(conditionLabel + variantLabel + " " + source.sourceLabel + " " +
              source.quantity + " " + source.stockUnit) +
            "</option>";
        }).join("");
      sourceSelect.disabled = !availableOptions.length;
      if (availableOptions.some(function (source) { return String(sources.indexOf(source)) === previousSource; })) {
        sourceSelect.value = previousSource;
      }
      sourceSelect.setAttribute("aria-label", issueType === "missing"
        ? "Missing purchase record and available quantity"
        : "Batch condition, expiry and available quantity");
      updateQuantityLimit(row);
    }

    function refreshSourceOptions() {
      itemsBody.querySelectorAll(".return-item-row").forEach(populateSourceOptions);
    }

    function selectedSource(row) {
      const sourceSelect = row.querySelector("[data-return-source]");
      if (!sourceSelect.value) return null;
      const sourceIndex = Number(sourceSelect.value);
      return Number.isInteger(sourceIndex) ? sources[sourceIndex] || null : null;
    }

    function updateQuantityLimit(row) {
      const source = selectedSource(row);
      const quantityInput = row.querySelector("[data-return-quantity]");
      quantityInput.disabled = !source || row.dataset.created === "true";
      quantityInput.max = source ? String(source.quantity) : "";
      quantityInput.placeholder = source ? "Up to " + source.quantity : "";
      if (!source) quantityInput.value = "";
      else if (Number(quantityInput.value) > source.quantity) quantityInput.value = String(source.quantity);
      updateRowMetrics(row, source);
      renderSummary();
    }

    function updateRowMetrics(row, source) {
      const onHandCell = row.querySelector(".return-on-hand");
      const onHandAfterCell = row.querySelector(".return-on-hand-after");
      const costCell = row.querySelector(".return-item-cost");
      const totalCell = row.querySelector(".return-total-value");
      const product = source && products.find(function (item) {
        return String(item.id) === source.productId;
      });
      const storeStock = product && (product.storeStocks || product.store_stocks || []).find(function (stock) {
        return String(stock.storeId || stock.store_id) === String(source.storeId);
      });
      const onHandValue = storeStock ? Number(storeStock.inStock ?? storeStock.in_stock ?? 0) : null;
      const quantity = Number(row.querySelector("[data-return-quantity]").value || 0);
      const onHandAfterValue = onHandValue === null ? null : onHandValue - quantity;
      const cost = source ? source.unitCost : 0;
      onHandCell.textContent = onHandValue === null ? "—" : String(onHandValue);
      onHandAfterCell.textContent = onHandAfterValue === null ? "—" : String(onHandAfterValue);
      costCell.textContent = formatMoney(cost);
      totalCell.textContent = formatMoney(cost * quantity);
    }

    function renderSummary() {
      const rows = Array.from(itemsBody.querySelectorAll(".return-item-row"));
      const populatedRows = rows.filter(function (row) {
        return Boolean(selectedSource(row));
      });
      const quantity = populatedRows.reduce(function (sum, row) {
        return sum + Number(row.querySelector("[data-return-quantity]").value || 0);
      }, 0);
      rows.forEach(function (row) {
        updateRowMetrics(row, selectedSource(row));
      });
      totalItems.textContent = String(populatedRows.length);
      totalQuantity.textContent = String(quantity);
    }

    function updateSubmitState() {
      if (isSubmitting) {
        submitButton.disabled = true;
        return;
      }
      const rows = Array.from(itemsBody.querySelectorAll(".return-item-row"));
      const pendingRows = rows.filter(function (row) {
        return row.dataset.created !== "true";
      });
      const valid = Boolean(storeSelect.value) && pendingRows.length > 0 && pendingRows.every(function (row) {
        const source = selectedSource(row);
        const quantity = Number(row.querySelector("[data-return-quantity]").value);
        return Boolean(source) && sourceMatchesDestination(source) && sourceMatchesCounterparty(source) &&
          Number.isFinite(quantity) && quantity > 0 && quantity <= source.quantity;
      });
      submitButton.disabled = !valid;
    }

    function localDateString() {
      const today = new Date();
      return today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" +
        String(today.getDate()).padStart(2, "0");
    }

    async function createReturns() {
      const rows = Array.from(itemsBody.querySelectorAll(".return-item-row"));
      const pendingRows = rows.filter(function (row) {
        return row.dataset.created !== "true";
      });
      if (!storeSelect.value || !pendingRows.length || !pendingRows.every(function (row) {
        const source = selectedSource(row);
        const quantity = Number(row.querySelector("[data-return-quantity]").value);
        return Boolean(source) && sourceMatchesDestination(source) && sourceMatchesCounterparty(source) &&
          Number.isFinite(quantity) && quantity > 0 && quantity <= source.quantity;
      })) {
        setMessage("Complete the item, return condition, batch, and valid quantity for every row.", true);
        return;
      }
      isSubmitting = true;
      setControlsDisabled(true);
      setMessage("Creating return claims...");
      const createdCount = rows.length - pendingRows.length;
      let created = createdCount;
      const createdClaimIds = [];
      for (const row of pendingRows) {
        const source = selectedSource(row);
        try {
          const result = await window.SakamotoApi.createSupplierReturnClaim({
            sourceType: source.sourceType,
            sourceId: source.sourceId,
            issueType: row.querySelector("[data-return-condition]").value,
            quantity: Number(row.querySelector("[data-return-quantity]").value),
            supplierName: source.supplierName,
            returnGroupId: activeReturnGroupId || null
          });
          activeReturnGroupId = result.returnGroupId || activeReturnGroupId || returnGroupIdFromResult(result);
          const createdClaimId = Number(result.id || result.claimId);
          if (Number.isSafeInteger(createdClaimId) && createdClaimId > 0) createdClaimIds.push(createdClaimId);
          row.dataset.created = "true";
          row.querySelectorAll("select,input,button").forEach(function (control) {
            control.disabled = true;
          });
          row.querySelector("[data-return-row-status]").textContent = "Created";
          created += 1;
        } catch (error) {
          isSubmitting = false;
          setControlsDisabled(false);
          row.querySelector("[data-return-row-status]").textContent = "Not created";
          const detail = error.message || "Unable to create supplier return claim.";
          setMessage(created
            ? created + " of " + rows.length + " claims were created. Fix the remaining row and submit again. " + detail
            : detail, true);
          updateSubmitState();
          return;
        }
      }
      try {
        const claimsResult = await window.SakamotoApi.getSupplierReturnClaims();
        const createdClaim = (claimsResult.claims || []).find(function (claim) {
          return createdClaimIds.includes(Number(claim.id)) ||
            (activeReturnGroupId && (
              String(claim.returnGroupId || "") === activeReturnGroupId ||
              Number(claim.id) === returnGroupClaimId(activeReturnGroupId)
            ));
        });
        if (createdClaim && createdClaim.returnGroupId) {
          activeReturnGroupId = createdClaim.returnGroupId;
        }
      } catch (error) {
        setMessage("The return was created, but its details could not be verified. Open it from Returns & Claims. " +
          (error.message || "Unable to load the return list."), true);
        return;
      }
      if (!activeReturnGroupId) {
        setMessage("The return was created, but its details link is unavailable. Open it from Returns & Claims.", true);
        return;
      }
      window.location.href = "return-details.html?id=" + encodeURIComponent(activeReturnGroupId);
    }

    function returnGroupIdFromResult(result) {
      if (!result) return "";
      const claimNumberMatch = String(result.claimNumber || "").match(/^RC-(\d+)$/);
      const id = Number(result.id || result.claimId || (claimNumberMatch && claimNumberMatch[1]));
      return Number.isSafeInteger(id) && id > 0
        ? "RET-" + String(id).padStart(8, "0")
        : "";
    }

    function returnGroupClaimId(returnGroupId) {
      const match = String(returnGroupId || "").match(/^RET-(\d+)$/i);
      return match ? Number(match[1]) : 0;
    }

    function setControlsDisabled(disabled) {
      storeSelect.disabled = disabled || Boolean(activeReturnGroupId);
      destinationSelect.disabled = disabled || Boolean(activeReturnGroupId);
      counterpartySelect.disabled = disabled || Boolean(activeReturnGroupId) || !storeSelect.value;
      addItemButton.disabled = disabled || !canAddItems();
      itemsBody.querySelectorAll(".return-item-row:not([data-created='true']) select, .return-item-row:not([data-created='true']) input, .return-item-row:not([data-created='true']) button")
        .forEach(function (control) { control.disabled = disabled; });
      submitButton.disabled = disabled;
      if (!disabled) refreshSourceOptions();
    }

    function setMessage(text, isError) {
      message.textContent = text;
      message.classList.toggle("is-error", Boolean(isError));
    }

    function formatMoney(value) {
      return "PHP " + Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function addStyles() {
      if (document.getElementById("supplier-return-create-styles")) return;
      const style = document.createElement("style");
      style.id = "supplier-return-create-styles";
      style.textContent = `
        body:has(.return-create-page) .owner-notification-shell,
        body:has(.return-create-page) .owner-user-card,
        body:has(.return-create-page) .manager-notification-shell,
        body:has(.return-create-page) .manager-user-card { display:none !important; }
        .return-create-page { width:100%; max-width:100%; min-width:0; margin-top:20px!important; display:grid; gap:12px; color:#20242a; font-family:Arial,Helvetica,sans-serif; }
        .return-form-card { min-width:0; padding:16px; display:grid; gap:14px; background:#fff; border:1px solid #d5d7db; border-radius:2px; }
        .return-section-heading { display:grid; gap:4px; padding-bottom:10px; border-bottom:1px solid #dedede; }
        .return-section-heading h2 { margin:0; color:#111827; font-size:14px; font-weight:750; }
        .return-section-heading-row { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
        .return-form-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; min-width:0; }
        .return-create-page label { display:grid; gap:6px; min-width:0; color:#344054; font-size:13px; font-weight:700; }
        .return-create-page input,.return-create-page select,.return-create-page textarea { box-sizing:border-box; width:100%; min-height:36px; padding:7px 10px; border:1px solid #c8c8c8; border-radius:2px; background:#fff; color:#20242a; font:inherit; font-weight:400; }
        .owner-page .return-create-page select,
        .manager-page .return-create-page select { -webkit-appearance:none!important; appearance:none!important; padding-right:34px!important; background-color:#fff!important; background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='m2 4 4 4 4-4' fill='none' stroke='%235f6874' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5'/%3E%3C/svg%3E")!important; background-position:right 12px center!important; background-repeat:no-repeat!important; background-size:12px 12px!important; }
        .return-create-page .return-item-search { min-height:34px; padding:6px 8px; font-family:Arial,Helvetica,sans-serif; font-size:.9rem!important; font-weight:400!important; }
        .return-create-page select { font-family:Arial,Helvetica,sans-serif!important; font-size:.9rem!important; font-weight:400!important; }
        .return-item-picker { position:relative; min-width:0; }
        .return-item-suggestions { position:fixed; z-index:20000; overflow-y:auto; border:1px solid #d8dde3; border-radius:6px; background:#fff; box-shadow:0 12px 26px rgba(17,24,39,.14); padding:4px 0; text-align:left; }
        .return-item-suggestions[hidden] { display:none!important; }
        .return-item-suggestion { width:100%; min-height:36px; border:0; background:#fff; color:#222; display:flex; align-items:center; padding:8px 12px; text-align:left; font:inherit; font-size:.9rem; font-weight:400; cursor:pointer; }
        .return-item-suggestion:hover,.return-item-suggestion:focus { background:#f3f5f7; outline:0; }
        .return-create-page textarea { min-height:72px; resize:vertical; }
        .return-create-page select:disabled { background:#f7f7f7; color:#20242a; opacity:1; }
        .return-table-wrap { width:100%; overflow-x:auto; }
        .return-items-table { width:100%; min-width:1600px; border-collapse:collapse; table-layout:auto; }
        .return-items-table th { padding:10px 12px; border-bottom:1px solid #e4d7da; background:#fff1f3; color:#c8102e; text-align:left; font-size:13px; font-weight:750; white-space:nowrap; }
        .return-items-table td { min-width:130px; padding:8px 10px; border-bottom:1px solid #e5e7eb; vertical-align:middle; }
        .return-items-table td:first-child { min-width:210px; }
        .return-items-table td:nth-child(2) { min-width:150px; }
        .return-items-table td:nth-child(4) { min-width:320px; }
        .return-items-table td:last-child { min-width:105px; white-space:nowrap; }
        .return-items-table .return-table-control { min-width:100%; min-height:36px; }
        .return-items-table [data-return-no-variant] { color:#667085; font-size:13px; }
        .return-items-table .return-quantity { min-width:120px; }
        .return-empty-row td { color:#667085; text-align:center; font-size:13px; }
        .return-row-status { display:block; margin-top:5px; color:#24633b; font-size:12px; }
        .return-review-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
        .return-review-grid div { min-width:0; display:grid; gap:6px; padding:12px; border:1px solid #e1e3e6; border-radius:3px; background:#fafafa; }
        .return-review-grid span { color:#667085; font-size:.78rem; font-weight:700; }
        .return-review-grid strong { overflow-wrap:anywhere; color:#111827; font-size:.95rem; font-weight:750; }
        .return-create-message { min-height:38px; box-sizing:border-box; display:flex; align-items:center; margin:0; padding:9px 12px; border:1px solid #edf0f3; border-radius:3px; background:#fafbfc; color:#24633b; font-size:13px; line-height:1.4; }
        .return-create-message:empty { display:none; }
        .return-create-message.is-error { border-color:#f2b8b5; background:#fff7f7; color:#b42318; }
        .return-create-actions { width:100%; display:flex; justify-content:flex-end; align-items:center; gap:10px; padding-top:2px; }
        .owner-page.owner-page.owner-page .return-create-page .return-create-actions [data-return-submit],
        .manager-page.manager-page.manager-page .return-create-page .return-create-actions [data-return-submit] { border-radius:2px!important; }
        .owner-page.owner-page.owner-page .return-create-page .return-create-actions [data-return-submit]::before,
        .manager-page.manager-page.manager-page .return-create-page .return-create-actions [data-return-submit]::before { content:none!important; display:none!important; }
        @media(max-width:980px) { .return-form-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
        @media(max-width:760px) { .return-form-card { padding:14px; }.return-form-grid,.return-review-grid { grid-template-columns:1fr; }.return-create-actions { align-items:stretch; flex-direction:column; }.return-create-actions>* { width:100%; text-align:center; } }
      `;
      document.head.appendChild(style);
    }
  });
})();
