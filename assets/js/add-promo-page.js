(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    addStyles();
    page.innerHTML = `
      <section class="item-form-page promo-form-page" aria-label="Add promo form">
        <div class="page-topbar">
          <div class="page-title">
            <h1>Add Promo</h1>
            <span>Set up a special offer for selected products.</span>
          </div>
        </div>

        <section class="form-card" aria-label="Promo details">
          <div class="section-heading">
            <h2>Promo Details</h2>
          </div>
          <div class="form-grid two-column">
            <div class="field">
              <label for="promo-name">Promo name</label>
              <input id="promo-name" type="text" placeholder="e.g. Snack Break Deal">
            </div>
            <div class="field">
              <label for="promo-type">Promo type</label>
              <select id="promo-type">
                <option value="single">Single Item</option>
                <option value="bundle">Bundle</option>
                <option value="mix">Mix &amp; Match</option>
                <option value="buy-get">Buy X, Get Y</option>
              </select>
            </div>
            <div class="field full">
              <label for="promo-branch">Branch for this promo</label>
              <select id="promo-branch" required>
                <option value="">Loading branches...</option>
              </select>
              <span class="promo-helper">Each promo is set up for one branch. Create a separate promo for another branch so its items, stock, and batches stay accurate.</span>
            </div>
          </div>
        </section>

        <section class="form-card" aria-label="Products and offer">
          <div class="section-heading">
            <h2>Products &amp; Offer</h2>
            <p data-offer-description>Select the item and offer details for this promotion.</p>
            <p class="promo-branch-status" data-branch-status role="status">Select a branch to load its available products.</p>
          </div>

          <div class="promo-condition-block promo-stock-scope" data-stock-scope>
            <div class="field">
              <label>Eligible stock types</label>
              <div class="stock-condition-options" role="group" aria-label="Eligible stock types">
                <label class="stock-check"><input type="checkbox" class="stock-condition-option" value="regular" checked> Regular stock</label>
                <label class="stock-check"><input type="checkbox" class="stock-condition-option" value="near-expiry"> Near-expiry batch</label>
                <label class="stock-check"><input type="checkbox" class="stock-condition-option" value="packaging-damage"> Packaging damage (contents safe)</label>
              </div>
            </div>
            <div class="form-grid two-column promo-batch-fields" data-batch-fields hidden>
              <div class="field">
                <label for="batch-number">Batch / lot</label>
                <select id="batch-number" disabled><option value="">Select an item first</option></select>
              </div>
              <div class="field">
                <label for="batch-expiry">Expiry date</label>
                <input id="batch-expiry" type="date" disabled>
              </div>
              <div class="field">
                <label for="promo-quantity">Promo quantity</label>
                <input id="promo-quantity" type="number" min="1" step="1" placeholder="Quantity from selected stock">
              </div>
              <p class="promo-helper full" data-condition-helper>Choose the specific stock batch. Items past their expiry date must not be included.</p>
            </div>
          </div>

          <div class="promo-type-fields" data-promo-fields="single">
            <div class="form-grid promo-price-grid">
              <div class="field">
                <label for="single-product">Promo item</label>
                <select id="single-product" data-branch-product disabled><option value="">Select a branch first</option></select>
              </div>
              <div class="field">
                <label for="single-offer">Offer</label>
                <select id="single-offer">
                  <option value="percentage">Percentage discount</option>
                  <option value="fixed">Fixed promo price</option>
                </select>
              </div>
              <div class="field">
                <label for="selling-price">Current selling price</label>
                <input id="selling-price" type="text" value="Select an item" readonly>
              </div>
              <div class="field">
                <label for="single-value" data-offer-value-label>Discount percentage</label>
                <div class="promo-value-control">
                  <input id="single-value" type="number" min="0" max="100" step="0.01" placeholder="Enter discount">
                  <span data-offer-suffix>%</span>
                </div>
              </div>
              <div class="field">
                <label for="promo-price-preview">Promo selling price</label>
                <input id="promo-price-preview" type="text" value="—" readonly>
                <span class="promo-helper" data-promo-savings></span>
              </div>
            </div>
          </div>

          <div class="promo-type-fields" data-promo-fields="bundle" hidden>
            <div class="promo-product-row">
              <div class="field">
                <label for="bundle-product-one">Bundle item 1</label>
                <select id="bundle-product-one" data-branch-product disabled><option value="">Select a branch first</option></select>
              </div>
              <div class="field">
                <label for="bundle-quantity-one">Quantity</label>
                <input id="bundle-quantity-one" type="number" min="1" step="1" value="1">
              </div>
            </div>
            <div class="promo-product-row">
              <div class="field">
                <label for="bundle-product-two">Bundle item 2</label>
                <select id="bundle-product-two" data-branch-product disabled><option value="">Select a branch first</option></select>
              </div>
              <div class="field">
                <label for="bundle-quantity-two">Quantity</label>
                <input id="bundle-quantity-two" type="number" min="1" step="1" value="1">
              </div>
            </div>
            <div class="promo-inline-fields">
              <div class="field">
                <label for="bundle-price">Bundle price</label>
                <input id="bundle-price" type="number" min="0" step="0.01" placeholder="Enter set price">
              </div>
            </div>
          </div>

          <div class="promo-type-fields" data-promo-fields="mix" hidden>
            <div class="field">
              <label for="mix-products">Eligible products</label>
              <select id="mix-products" data-branch-product multiple size="4" disabled aria-label="Eligible products">
                <option value="" disabled>Select a branch first</option>
              </select>
              <span class="promo-helper">Choose the products customers can combine in this offer.</span>
            </div>
            <div class="form-grid two-column">
              <div class="field">
                <label for="mix-quantity">Required quantity</label>
                <input id="mix-quantity" type="number" min="2" step="1" placeholder="e.g. 3">
              </div>
              <div class="field">
                <label for="mix-price">Set price</label>
                <input id="mix-price" type="number" min="0" step="0.01" placeholder="Enter set price">
              </div>
            </div>
          </div>

          <div class="promo-type-fields" data-promo-fields="buy-get" hidden>
            <div class="form-grid two-column">
              <div class="field">
                <label for="buy-quantity">Customer buys</label>
                <input id="buy-quantity" type="number" min="1" step="1" placeholder="Quantity">
              </div>
              <div class="field">
                <label for="buy-product">Qualifying item</label>
                <select id="buy-product" data-branch-product disabled><option value="">Select a branch first</option></select>
              </div>
              <div class="field">
                <label for="get-quantity">Customer gets</label>
                <input id="get-quantity" type="number" min="1" step="1" placeholder="Quantity">
              </div>
              <div class="field">
                <label for="get-product">Reward item</label>
                <select id="get-product" data-branch-product disabled><option value="">Select a branch first</option></select>
              </div>
              <div class="field full">
                <label for="get-offer">Reward offer</label>
                <select id="get-offer">
                  <option>Free item</option>
                  <option>Discounted item</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        <section class="form-card" aria-label="Promo schedule">
          <div class="section-heading">
            <h2>Schedule</h2>
          </div>
          <div class="form-grid three-column">
            <div class="field">
              <label for="promo-start">Start date</label>
              <input id="promo-start" type="date">
            </div>
            <div class="field">
              <label for="promo-end">End date</label>
              <input id="promo-end" type="date">
            </div>
          </div>
        </section>

        <div class="form-actions topbar-actions promo-form-actions">
          <button class="secondary-button promo-back-button" type="button">Cancel</button>
          <button class="secondary-button" type="button" disabled>Save as Draft</button>
          <button class="primary-button" type="button" disabled>Save Promo</button>
        </div>
      </section>`;

    const productListPath = page.classList.contains("manager-page") ? "../Item-list.html" : "../item-list.html";
    page.querySelectorAll(".promo-back-button").forEach(function (button) {
      button.addEventListener("click", function () {
        window.location.href = productListPath;
      });
    });

    const typeInput = page.querySelector("#promo-type");
    const fields = Array.from(page.querySelectorAll("[data-promo-fields]"));
    const description = page.querySelector("[data-offer-description]");
    const branchInput = page.querySelector("#promo-branch");
    const branchStatus = page.querySelector("[data-branch-status]");
    const conditionInputs = Array.from(page.querySelectorAll(".stock-condition-option"));
    const singleProductInput = page.querySelector("#single-product");
    const batchInput = page.querySelector("#batch-number");
    const batchFields = page.querySelector("[data-batch-fields]");
    const conditionHelper = page.querySelector("[data-condition-helper]");
    const offerInput = page.querySelector("#single-offer");
    const offerValueInput = page.querySelector("#single-value");
    const offerValueLabel = page.querySelector("[data-offer-value-label]");
    const offerSuffix = page.querySelector("[data-offer-suffix]");
    const sellingPriceInput = page.querySelector("#selling-price");
    const promoPricePreview = page.querySelector("#promo-price-preview");
    const promoSavings = page.querySelector("[data-promo-savings]");
    const productInputs = Array.from(page.querySelectorAll("[data-branch-product]"));
    let branchProducts = [];
    let inventoryBatches = [];
    let batchesLoaded = false;
    let productLoadSequence = 0;
    let batchLoadSequence = 0;

    loadBranches();

    function updateTypeFields() {
      const selectedType = typeInput.value;
      fields.forEach(function (section) {
        section.hidden = section.dataset.promoFields !== selectedType;
      });
      const descriptions = {
        single: "Select the item and offer details for this promotion.",
        bundle: "Choose the products and quantities included in the bundle.",
        mix: "Set the eligible products and the quantity required for the deal.",
        "buy-get": "Choose the qualifying purchase and the item offered to the customer."
      };
      description.textContent = descriptions[selectedType];
    }

    function selectedStockConditions() {
      return conditionInputs.filter(function (input) {
        return input.checked;
      }).map(function (input) {
        return input.value;
      });
    }

    function updateConditionFields() {
      const selectedConditions = selectedStockConditions();
      const showBatch = selectedConditions.some(function (condition) {
        return condition === "near-expiry" || condition === "packaging-damage";
      });
      batchFields.hidden = !showBatch;
      if (!selectedConditions.length) {
        conditionHelper.textContent = "Select at least one stock type to keep this promo valid.";
        resetBatchOptions("Select an item first");
        return;
      }
      if (selectedConditions.includes("near-expiry") && selectedConditions.includes("packaging-damage")) {
        conditionHelper.textContent = "Choose the specific stock batch for near-expiry or damaged stock. Expired items must not be included.";
      } else if (selectedConditions.includes("near-expiry")) {
        conditionHelper.textContent = "Choose the specific stock batch. Items past their expiry date must not be included.";
      } else {
        conditionHelper.textContent = "Only use stock with safe, intact contents. Clearly disclose packaging damage to customers.";
      }
      if (showBatch) loadBatches();
      else resetBatchOptions("Select an item first");
    }

    typeInput.addEventListener("change", updateTypeFields);
    conditionInputs.forEach(function (input) {
      input.addEventListener("change", updateConditionFields);
    });
    branchInput.addEventListener("change", loadBranchProducts);
    singleProductInput.addEventListener("change", updateBatchOptions);
    batchInput.addEventListener("change", showBatchDetails);
    singleProductInput.addEventListener("change", updatePricePreview);
    offerInput.addEventListener("change", updateOfferInput);
    offerValueInput.addEventListener("input", updatePricePreview);
    updateTypeFields();
    updateConditionFields();

    async function loadBranches() {
      try {
        const result = await window.SakamotoApi.getStores();
        const stores = uniqueById(result && result.stores || []);
        branchInput.innerHTML = '<option value="">Select a branch</option>' + stores.map(function (store) {
          return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + '</option>';
        }).join("");
        branchInput.disabled = stores.length === 0;
        if (!stores.length) setBranchStatus("No branches are available to this account.", true);
      } catch (error) {
        branchInput.innerHTML = '<option value="">Branches unavailable</option>';
        branchInput.disabled = true;
        setBranchStatus("Unable to load branches: " + error.message, true);
      }
    }

    async function loadBranchProducts() {
      const storeId = Number(branchInput.value);
      productLoadSequence += 1;
      const requestSequence = productLoadSequence;
      batchLoadSequence += 1;
      branchProducts = [];
      inventoryBatches = [];
      batchesLoaded = false;
      productInputs.forEach(function (input) {
        setProductOptions(input, [], storeId ? "Loading branch products..." : "Select a branch first");
      });
      resetBatchOptions("Select an item first");
      resetPricePreview();
      page.querySelector("#batch-expiry").value = "";
      page.querySelector("#promo-quantity").value = "";

      if (!storeId) {
        setBranchStatus("Select a branch to load its available products.", false);
        return;
      }
      setBranchStatus("Loading products for the selected branch...", false);
      try {
        const result = await window.SakamotoApi.getProducts({
          scope: "request-transfer-source",
          storeId: storeId
        });
        if (requestSequence !== productLoadSequence) return;
        branchProducts = (result && result.products || []).filter(function (product) {
          return product && Number(product.id) > 0;
        });
        productInputs.forEach(function (input) {
          setProductOptions(input, branchProducts, "No in-stock products in this branch");
        });
        updatePricePreview();
        const branchName = branchInput.selectedOptions[0] && branchInput.selectedOptions[0].textContent;
        setBranchStatus(branchProducts.length
          ? branchProducts.length + " in-stock products available in " + branchName + "."
          : "No in-stock products are available in this branch.", !branchProducts.length);
      } catch (error) {
        if (requestSequence !== productLoadSequence) return;
        productInputs.forEach(function (input) {
          setProductOptions(input, [], "Unable to load branch products");
        });
        setBranchStatus("Unable to load products for this branch: " + error.message, true);
      }
    }

    async function loadBatches() {
      const storeId = Number(branchInput.value);
      const productId = Number(singleProductInput.value);
      if (!storeId || !productId) {
        resetBatchOptions(storeId ? "Select an item first" : "Select a branch first");
        return;
      }
      batchLoadSequence += 1;
      const requestSequence = batchLoadSequence;
      batchInput.disabled = true;
      batchInput.innerHTML = '<option value="">Loading batches...</option>';
      try {
        const result = await window.SakamotoApi.getInventoryBatches();
        if (requestSequence !== batchLoadSequence ||
            storeId !== Number(branchInput.value) ||
            productId !== Number(singleProductInput.value)) return;
        inventoryBatches = (result && result.batches || []).filter(function (batch) {
          return Number(batch.storeId || batch.store_id) === storeId &&
            Number(batch.stock || batch.quantityRemaining || batch.quantity_remaining || 0) > 0;
        });
        batchesLoaded = true;
        updateBatchOptions();
      } catch (error) {
        if (requestSequence !== batchLoadSequence) return;
        batchInput.innerHTML = '<option value="">Unable to load batches</option>';
        batchInput.disabled = true;
        setBranchStatus("Unable to load inventory batches: " + error.message, true);
      }
    }

    function updateBatchOptions() {
      const storeId = Number(branchInput.value);
      const productId = Number(singleProductInput.value);
      const selectedConditions = selectedStockConditions();
      const batchConditions = selectedConditions.filter(function (condition) {
        return condition === "near-expiry" || condition === "packaging-damage";
      });
      if (!batchConditions.length) {
        resetBatchOptions("Select an item first");
        return;
      }
      if (!storeId || !productId) {
        resetBatchOptions(storeId ? "Select an item first" : "Select a branch first");
        return;
      }
      if (!batchesLoaded) {
        loadBatches();
        return;
      }
      const currentDate = new Date();
      const today = [
        currentDate.getFullYear(),
        String(currentDate.getMonth() + 1).padStart(2, "0"),
        String(currentDate.getDate()).padStart(2, "0")
      ].join("-");
      const matching = inventoryBatches.filter(function (batch) {
        if (Number(batch.productId || batch.product_id) !== productId) return false;
        const stockCondition = String(batch.stockCondition || batch.stock_condition || "sellable").toLowerCase();
        const expiryDate = String(batch.expirationDate || batch.expiration_date || "").slice(0, 10);
        const nearExpiryMatch = batchConditions.includes("near-expiry") && stockCondition === "sellable" && expiryDate && expiryDate >= today;
        const damagedMatch = batchConditions.includes("packaging-damage") && stockCondition === "damaged";
        return nearExpiryMatch || damagedMatch;
      });
      batchInput.innerHTML = '<option value="">Select a batch</option>' + matching.map(function (batch) {
        const batchId = batch.batchId || batch.batch_id;
        const expiry = String(batch.expirationDate || batch.expiration_date || "").slice(0, 10);
        const quantity = Number(batch.stock || batch.quantityRemaining || batch.quantity_remaining || 0);
        const label = (condition === "near-expiry" ? "Expires " + expiry : "Packaging damaged") +
          " · " + quantity + " in stock";
        return '<option value="' + escapeHtml(batchId) + '" data-expiry="' + escapeHtml(expiry) +
          '" data-quantity="' + escapeHtml(quantity) + '">' + escapeHtml(label) + '</option>';
      }).join("");
      batchInput.disabled = matching.length === 0;
      page.querySelector("#batch-expiry").value = "";
      page.querySelector("#promo-quantity").value = "";
      if (!matching.length) {
        batchInput.innerHTML = '<option value="">No matching stock batches in this branch</option>';
      }
    }

    function showBatchDetails() {
      const selected = batchInput.selectedOptions[0];
      page.querySelector("#batch-expiry").value = selected && selected.dataset.expiry || "";
      page.querySelector("#promo-quantity").max = selected && selected.dataset.quantity || "";
      page.querySelector("#promo-quantity").placeholder = selected && selected.dataset.quantity
        ? "Up to " + selected.dataset.quantity
        : "Quantity from selected stock";
    }

    function resetBatchOptions(label) {
      batchInput.innerHTML = '<option value="">' + escapeHtml(label) + '</option>';
      batchInput.disabled = true;
      page.querySelector("#batch-expiry").value = "";
      page.querySelector("#promo-quantity").value = "";
      page.querySelector("#promo-quantity").removeAttribute("max");
    }

    function setProductOptions(select, products, emptyLabel) {
      const previous = select.value;
      select.innerHTML = '<option value="">' + escapeHtml(emptyLabel || "Select an item") + '</option>' +
        products.map(function (product) {
          const id = Number(product.id);
          const name = product.name || product.itemName || ("Item " + id);
          const stock = stockForBranch(product, Number(branchInput.value));
          return '<option value="' + escapeHtml(id) + '">' + escapeHtml(name) +
            (stock === null ? "" : " · " + escapeHtml(stock) + " in stock") + '</option>';
        }).join("");
      select.disabled = products.length === 0;
      if (products.some(function (product) { return String(product.id) === previous; })) select.value = previous;
    }

    function stockForBranch(product, storeId) {
      const stocks = Array.isArray(product.storeStocks) ? product.storeStocks : [];
      const stock = stocks.find(function (entry) {
        return Number(entry.storeId || entry.store_id) === storeId;
      });
      if (!stock) return null;
      return Number(stock.sellableStock ?? stock.inStock ?? stock.in_stock ?? 0);
    }

    function updateOfferInput() {
      const isPercentage = offerInput.value === "percentage";
      offerValueLabel.textContent = isPercentage ? "Discount percentage" : "Promo price";
      offerSuffix.textContent = isPercentage ? "%" : "PHP";
      offerValueInput.max = isPercentage ? "100" : "";
      offerValueInput.placeholder = isPercentage ? "Enter discount" : "Enter promo price";
      updatePricePreview();
    }

    function updatePricePreview() {
      const product = branchProducts.find(function (item) {
        return Number(item.id) === Number(singleProductInput.value);
      });
      const price = product ? sellingPriceForBranch(product, Number(branchInput.value)) : null;
      if (!Number.isFinite(price) || price < 0) {
        sellingPriceInput.value = product ? "Price unavailable" : "Select an item";
        promoPricePreview.value = "—";
        promoSavings.textContent = "";
        return;
      }

      sellingPriceInput.value = formatPrice(price);
      const enteredValue = Number(offerValueInput.value);
      if (!offerValueInput.value || !Number.isFinite(enteredValue) || enteredValue < 0) {
        promoPricePreview.value = "—";
        promoSavings.textContent = "";
        return;
      }

      const isPercentage = offerInput.value === "percentage";
      if (isPercentage && enteredValue > 100) {
        promoPricePreview.value = "—";
        promoSavings.textContent = "Discount cannot be more than 100%.";
        return;
      }
      const promoPrice = isPercentage
        ? price * (1 - enteredValue / 100)
        : enteredValue;
      if (!isPercentage && promoPrice > price) {
        promoPricePreview.value = "—";
        promoSavings.textContent = "Promo price should not exceed the current selling price.";
        return;
      }
      promoPricePreview.value = formatPrice(promoPrice);
      promoSavings.textContent = "Customer saves " + formatPrice(price - promoPrice) + " per item.";
    }

    function sellingPriceForBranch(product, storeId) {
      const stock = (Array.isArray(product.storeStocks) ? product.storeStocks : []).find(function (entry) {
        return Number(entry.storeId || entry.store_id) === storeId;
      });
      const rawValue = stock && stock.price !== undefined && stock.price !== null
        ? stock.price
        : product.price;
      if (rawValue === null || rawValue === undefined || rawValue === "") return null;
      const value = Number(rawValue);
      return Number.isFinite(value) ? value : null;
    }

    function formatPrice(value) {
      return "PHP " + Number(value).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function resetPricePreview() {
      sellingPriceInput.value = "Select an item";
      promoPricePreview.value = "—";
      offerValueInput.value = "";
      promoSavings.textContent = "";
    }

    function setBranchStatus(message, isError) {
      branchStatus.textContent = message;
      branchStatus.classList.toggle("is-error", Boolean(isError));
    }

    function uniqueById(items) {
      const seen = new Set();
      return items.filter(function (item) {
        const id = Number(item && item.id);
        if (!Number.isInteger(id) || id <= 0 || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    }
  });

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function addStyles() {
    if (document.querySelector("#add-promo-page-styles")) return;
    const style = document.createElement("style");
    style.id = "add-promo-page-styles";
    style.textContent = `
      .owner-page .promo-form-page,.manager-page .promo-form-page{width:min(980px,100%);display:grid;gap:12px;min-width:0;font-family:Arial,Helvetica,sans-serif}
      .promo-form-page .page-topbar{min-height:0;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:0 0 4px}
      .promo-form-page .page-title{display:grid;gap:4px}
      .promo-form-page .page-title h1{margin:0;color:#222;font-size:1.2rem;font-weight:700}
      .promo-form-page .page-title span{color:#5f6874;font-size:.86rem}
      .promo-form-page .form-card{display:grid;gap:12px;min-width:0;padding:14px;border:1px solid #ccc;border-radius:2px;background:#fff;box-shadow:none}
      .promo-form-page .section-heading{display:grid;gap:4px;padding-bottom:6px;border-bottom:1px solid #ddd}
      .promo-form-page .section-heading h2{margin:0;color:#222;font-size:.95rem;font-weight:700}
      .promo-form-page .section-heading p{margin:0;color:#666;font-size:.8rem}
      .promo-form-page .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start}
      .promo-form-page .promo-price-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
      .promo-form-page .three-column{grid-template-columns:repeat(3,minmax(0,1fr))}
      .promo-form-page .field{display:grid;gap:5px;min-width:0}
      .promo-form-page .field.full,.promo-form-page .full{grid-column:1/-1}
      .promo-form-page .field label{color:#333;font-size:.82rem;font-weight:600}
      .promo-form-page .field input,.promo-form-page .field select{width:100%;min-width:0;min-height:34px;padding:6px 8px;border:1px solid #bdbdbd;border-radius:2px;background:#fff;color:#222;font:inherit;font-size:.9rem;box-sizing:border-box}
      .promo-form-page .field select[multiple]{min-height:100px;padding:6px}
      .promo-form-page .promo-value-control{position:relative;display:flex;align-items:center}
      .promo-form-page .promo-value-control input{padding-right:54px}
      .promo-form-page .promo-value-control span{position:absolute;right:9px;color:#666;font-size:.8rem;pointer-events:none}
      .promo-form-page .field input[readonly]{background:#f5f5f5;color:#333}
      .promo-form-page .field input:focus,.promo-form-page .field select:focus{border-color:#555;outline:1px solid #555}
      .promo-form-page .promo-branch-status{margin:0;color:#526174;font-size:.8rem}
      .promo-form-page .promo-branch-status.is-error{color:#a11313}
      .promo-form-page .secondary-button,.promo-form-page .primary-button{min-height:36px;border:1px solid #d8dde3;border-radius:4px;padding:0 12px;font:inherit;font-size:.86rem;font-weight:600;cursor:pointer}
      .promo-form-page .secondary-button{background:#fff;color:#222}
      .promo-form-page .primary-button{border-color:#20242a;background:#20242a;color:#fff}
      .promo-form-page button:disabled{cursor:not-allowed;opacity:.55}
      .promo-form-page .form-actions{display:flex;justify-content:flex-end;align-items:center;gap:9px;flex-wrap:wrap}
      .promo-type-fields{display:grid;gap:12px}
      .promo-form-page .promo-type-fields[hidden],.promo-form-page .promo-batch-fields[hidden]{display:none!important}
      .promo-condition-block{display:grid;gap:10px;padding:12px;border:1px solid #ddd;background:#fafafa}
      .stock-condition-options{display:flex;flex-wrap:wrap;gap:12px 16px;padding-top:4px}
      .stock-check{display:inline-flex;align-items:center;gap:8px;color:#222;font-size:.88rem;cursor:pointer}
      .stock-check input{accent-color:#222}
      .promo-batch-fields{padding-top:2px}
      .promo-helper{color:#666;font-size:.78rem;line-height:1.4}
      .promo-product-row{display:grid;grid-template-columns:minmax(0,1fr) 150px;gap:10px}
      .promo-inline-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
      @media(max-width:700px){.promo-form-page .three-column,.promo-form-page .promo-price-grid{grid-template-columns:1fr}.promo-product-row{grid-template-columns:minmax(0,1fr) 100px}.promo-form-page .page-topbar{align-items:flex-start}.promo-form-page .form-actions>*{flex:1 1 100%}}
    `;
    document.head.appendChild(style);
  }
})();
