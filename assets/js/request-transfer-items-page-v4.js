(function () {

  function waitForRequestTransferPage(callback) {
    const stablePage = document.querySelector(".owner-layout .owner-page, .manager-layout .manager-page");
    if (stablePage) {
      callback(stablePage);
      return;
    }

    const observer = new MutationObserver(function () {
      const page = document.querySelector(".owner-layout .owner-page, .manager-layout .manager-page");
      if (!page) return;
      observer.disconnect();
      callback(page);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.setTimeout(function () {
      observer.disconnect();
      const page = document.querySelector(".owner-page, .manager-page");
      if (page) callback(page);
    }, 1200);
  }

  function initRequestTransferItemsPage(page) {
    page = page || document.querySelector(".owner-layout .owner-page, .manager-layout .manager-page, .owner-page, .manager-page");
    if (!page || page.dataset.requestTransferReady === "true") return;
    page.dataset.requestTransferReady = "true";

    const currentUser = readCurrentUser();
    let requestingBranch = "";
    let requestingBranchResolved = false;
    let requestingBranchId = currentBranchId(currentUser);
    let sourceBranches = [];
    let loadedSourceBranchId = 0;
    let branchRefreshRequest = 0;
    const branchChoices = [];
    const requestNo = "RTI-" + compactDate(new Date()) + "-0001";
    let availableProducts = [];
    let selectedItems = [];
    let productLoadRequest = 0;
    let availableProductsPage = 1;
    let availableProductsPageSize = 10;

    page.innerHTML = [
      '<section class="transfer-order-page request-transfer-page" aria-label="Request Transfer Items">',
        '<div class="page-topbar">',
          '<div class="page-title">',
            '<h1>Request Transfer Items</h1>',
            '<span></span>',
          '</div>',
        '</div>',
        '<div class="request-transfer-toast" data-request-toast role="alert" aria-live="assertive" hidden></div>',

        '<section class="form-card" aria-label="Request Information">',
          '<div class="section-heading"><h2>Request Information</h2></div>',
          '<div class="form-grid two-column" data-request-info-grid>',
            fieldMarkup("request-no", "Request No.", requestNo, true),
            fieldMarkup("request-date", "Request Date", formatDate(new Date()), true),
            fieldMarkup("requested-by", "Requested By", currentUserName(currentUser), true),
            requestBranchFieldsMarkup(branchChoices),
          '</div>',
        '</section>',

        '<div class="request-products-placeholder" data-branch-product-prompt>Please select a branch to view available products.</div>',
        '<section class="form-card" aria-label="Available Products" data-available-products-section hidden>',
          '<div class="section-heading"><h2>Available Products</h2></div>',
          '<div class="form-grid request-product-toolbar">',
            '<div class="field">',
              '<label for="product-search">Search Product</label>',
              '<input id="product-search" type="search" autocomplete="off" placeholder="Search product or scan barcode" aria-label="Search product by name or barcode">',
            '</div>',
            '<div class="field">',
              '<label for="category-filter">Category Filter</label>',
              '<select id="category-filter"><option value="">All Categories</option></select>',
            '</div>',
            '<div class="field">',
              '<label for="brand-filter">Brand Filter</label>',
              '<select id="brand-filter"><option value="">All Brands</option></select>',
            '</div>',
          '</div>',
          '<div class="table-wrap">',
            '<table class="items-table request-products-table">',
              '<thead>',
                '<tr>',
                  '<th>Product</th>',
                  '<th>Category</th>',
                  '<th>Available Stock</th>',
                  '<th>Stock Status</th>',
                  '<th>Request Quantity</th>',
                  '<th>Action</th>',
                '</tr>',
              '</thead>',
              '<tbody data-available-products></tbody>',
            '</table>',
          '</div>',
          '<div class="table-footer table-pagination" data-available-products-pagination data-pagination="manual">',
            '<div class="pager table-pagination-pager">',
              '<button class="table-pagination-button previous-page" type="button" aria-label="Previous page" data-available-products-prev>Previous</button>',
              '<button class="table-pagination-button next-page" type="button" aria-label="Next page" data-available-products-next>Next</button>',
              '<span>Page:</span>',
              '<input class="small-input" type="text" value="1" aria-label="Current page" data-available-products-page>',
              '<span data-available-products-total>of 1</span>',
            '</div>',
            '<label class="table-settings table-pagination-size">',
              '<span>Rows per page:</span>',
              '<select class="rows-select" aria-label="Rows per page" data-available-products-page-size>',
                '<option value="10">10</option>',
                '<option value="25">25</option>',
                '<option value="50">50</option>',
                '<option value="100">100</option>',
              '</select>',
            '</label>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Selected Items">',
          '<div class="section-heading"><h2>Selected Items</h2></div>',
          '<div class="table-wrap">',
            '<table class="items-table request-selected-table">',
              '<thead>',
                '<tr>',
                  '<th>Product</th>',
                  '<th>Requested Quantity</th>',
                  '<th>Remove</th>',
                '</tr>',
              '</thead>',
              '<tbody data-selected-items>',
                '<tr class="empty-row"><td colspan="3">No selected items yet.</td></tr>',
              '</tbody>',
            '</table>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Request Summary">',
          '<div class="section-heading"><h2>Request Summary</h2></div>',
          '<div class="review-grid">',
            '<div><span>Total Items</span><strong data-total-items>0</strong></div>',
            '<div><span>Total Quantity</span><strong data-total-quantity>0</strong></div>',
            '<div><span>Request Route</span><strong data-request-route>No request branch selected</strong></div>',
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Reason for Request">',
          '<div class="section-heading"><h2>Reason for Request</h2></div>',
          '<div class="field">',
            '<label for="request-reason">Reason for Request</label>',
            '<textarea id="request-reason" rows="3" placeholder="Explain why these items are being requested."></textarea>',
          '</div>',
          '<div class="message-line" data-message>Complete the request information, then add available products.</div>',
        '</section>',

        '<div class="form-actions">',
          '<button class="secondary-button cancel-button" type="button">Cancel</button>',
          '<button class="secondary-button save-draft-button" type="button">Save Draft</button>',
          '<button class="primary-button submit-request-button" type="button">Submit Request</button>',
        '</div>',
      '</section>'
    ].join("");

    const productSearch = page.querySelector("#product-search");
    const categoryFilter = page.querySelector("#category-filter");
    const brandFilter = page.querySelector("#brand-filter");
    const requestFromBranch = page.querySelector("[data-request-from-branch]");
    let requestingBranchInput = page.querySelector("#requesting-branch");
    const availableProductsSection = page.querySelector("[data-available-products-section]");
    const branchProductPrompt = page.querySelector("[data-branch-product-prompt]");
    const productsBody = page.querySelector("[data-available-products]");
    const productsPreviousPage = page.querySelector("[data-available-products-prev]");
    const productsNextPage = page.querySelector("[data-available-products-next]");
    const productsPageInput = page.querySelector("[data-available-products-page]");
    const productsTotalPages = page.querySelector("[data-available-products-total]");
    const productsPageSize = page.querySelector("[data-available-products-page-size]");
    const selectedBody = page.querySelector("[data-selected-items]");
    const totalItems = page.querySelector("[data-total-items]");
    const totalQuantity = page.querySelector("[data-total-quantity]");
    const requestRoute = page.querySelector("[data-request-route]");
    const messageLine = page.querySelector("[data-message]");

    updateProductFilters();

    productSearch.addEventListener("input", resetAvailableProductsPage);
    productSearch.addEventListener("keydown", function (event) {
      if (event.key !== "Enter") return;
      event.preventDefault();
      const scannedValue = normalizeProductSearch(productSearch.value);
      if (!scannedValue) return;
      const exactMatch = availableProducts.find(function (product) {
        return normalizeProductSearch(product.barcode) === scannedValue || normalizeProductSearch(product.productCode) === scannedValue;
      });
      if (exactMatch) productSearch.value = exactMatch.barcode || exactMatch.productCode || productSearch.value;
      resetAvailableProductsPage();
    });
    categoryFilter.addEventListener("change", resetAvailableProductsPage);
    brandFilter.addEventListener("change", resetAvailableProductsPage);
    requestFromBranch.addEventListener("change", handleRequestBranchChange);
    productsPreviousPage.addEventListener("click", function () {
      if (availableProductsPage <= 1) return;
      availableProductsPage -= 1;
      renderAvailableProducts();
    });
    productsNextPage.addEventListener("click", function () {
      if (availableProductsPage >= availableProductsTotalPages()) return;
      availableProductsPage += 1;
      renderAvailableProducts();
    });
    productsPageInput.addEventListener("change", function () {
      availableProductsPage = Math.min(Math.max(Number(productsPageInput.value) || 1, 1), availableProductsTotalPages());
      renderAvailableProducts();
    });
    productsPageSize.addEventListener("change", function () {
      availableProductsPageSize = Number(productsPageSize.value) || 10;
      resetAvailableProductsPage();
    });

    productsBody.addEventListener("click", function (event) {
      const button = event.target.closest("[data-add-product]");
      if (!button) return;
      const row = button.closest("tr");
      const product = availableProducts.find(function (item) {
        return item.id === button.dataset.addProduct;
      }) || null;
      if (!product || !row) return;
      const quantityInput = row.querySelector("[data-request-quantity]");
      const quantity = Number(quantityInput.value);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        showRequestToast("Enter a quantity greater than zero for " + product.product + ".");
        quantityInput.focus();
        return;
      }
      const existing = selectedItems.find(function (item) {
        return item.id === product.id;
      });
      const totalRequested = (existing ? existing.quantity : 0) + quantity;
      if (totalRequested > product.availableStock) {
        showRequestToast(product.product + " has only " + product.availableStock + " available. Reduce the requested quantity and try again.");
        quantityInput.focus();
        return;
      }
      if (existing) existing.quantity = totalRequested;
      else selectedItems.push(Object.assign({}, product, { quantity: quantity }));
      quantityInput.value = "1";
      hideRequestToast();
      setMessage(product.product + " added to selected items.");
      renderSelectedItems();
      renderSummary();
    });

    selectedBody.addEventListener("click", function (event) {
      const button = event.target.closest("[data-remove-product]");
      if (!button) return;
      selectedItems = selectedItems.filter(function (item) {
        return item.id !== button.dataset.removeProduct;
      });
      setMessage("Selected item removed.");
      renderSelectedItems();
      renderSummary();
    });

    page.querySelector(".cancel-button").addEventListener("click", function () {
      window.location.href = "transfer-requests.html";
    });
    page.querySelector(".save-draft-button").addEventListener("click", function () {
      setMessage("Draft saved on this screen only. Backend saving is not connected yet.");
    });
    page.querySelector(".submit-request-button").addEventListener("click", async function (event) {
      const button = event.currentTarget;
      const sourceBranchId = selectedRequestSourceBranchId(requestFromBranch, sourceBranches, selectedItems, loadedSourceBranchId);
      if (!requestingBranchResolved) return setMessage("Unable to verify the current requesting branch. Refresh branch data and try again.", true);
      if (!sourceBranchId) return setMessage("Select a branch where the items will be requested from.", true);
      if (!requestingBranchId) return setMessage("The current requesting branch could not be identified.", true);
      if (!selectedItems.length) return setMessage("Add at least one item to the transfer request.", true);
      button.disabled = true;
      setMessage("Submitting transfer request...");
      try {
        const result = await window.SakamotoApi.saveTransferRequest({
          sourceStoreId: sourceBranchId,
          requestingStoreId: requestingBranchId,
          reason: page.querySelector("#request-reason").value.trim(),
          items: selectedItems.map(function (item) {
            return { productId: item.productId, variantId: item.variantId, quantity: item.quantity };
          })
        });
        setMessage(result.message || "Transfer request submitted successfully.");
        window.location.href = "transfer-requests.html";
      } catch (error) {
        setMessage(error.message || "Unable to submit the transfer request.", true);
        button.disabled = false;
      }
    });

    hideAvailableProducts();
    renderSelectedItems();
    renderSummary();
    ensureBranchSelector();
    refreshRequestBranches();
    window.addEventListener("sakamoto:stores-changed", refreshRequestBranches);
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoStoresUpdatedAt") refreshRequestBranches();
    });

    function refreshRequestBranches() {
      const requestId = ++branchRefreshRequest;
      loadCurrentRequestBranchName(currentUser, function (name, error, branchId, branches) {
        if (requestId !== branchRefreshRequest) return;
        if (error) {
          requestingBranch = "";
          requestingBranchResolved = false;
          requestingBranchId = 0;
          const errorMessage = requestBranchErrorMessage(error);
          setRequestingBranchMessage(errorMessage);
          setDestinationBranchMessage(errorMessage);
          setMessage(errorMessage, true);
          renderSummary();
          return;
        }
        requestingBranch = name;
        requestingBranchId = Number(branchId || 0);
        requestingBranchResolved = requestingBranchId > 0;
        if (requestingBranchResolved) {
          setRequestingBranchValue(name);
        } else {
          showRequestingBranchSelector(branches || []);
          setDestinationBranchMessage("Select your requesting branch first.");
          setMessage("Select the branch you are requesting from.");
        }
        renderSummary();
        if (requestingBranchResolved) {
          loadRequestSourceBranches(
            requestFromBranch,
            requestingBranchId,
            function () { return requestId === branchRefreshRequest; },
            function (message, isError) { setMessage(message, isError); },
            function (branches) { sourceBranches = branches; }
          );
        }
      }, function () { return requestId === branchRefreshRequest; });
    }

    function setRequestingBranchMessage(message) {
      if (requestingBranchInput.tagName === "SELECT") {
        requestingBranchInput.innerHTML = "";
        const option = document.createElement("option");
        option.value = "";
        option.textContent = message;
        requestingBranchInput.appendChild(option);
        requestingBranchInput.disabled = true;
        return;
      }
      requestingBranchInput.value = message;
    }

    function setDestinationBranchMessage(message) {
      requestFromBranch.innerHTML = "";
      const option = document.createElement("option");
      option.value = "";
      option.textContent = message;
      requestFromBranch.appendChild(option);
      requestFromBranch.disabled = true;
    }

    function setRequestingBranchValue(name) {
      if (requestingBranchInput.tagName === "SELECT") {
        const field = requestingBranchInput.closest(".field");
        const input = document.createElement("input");
        input.id = "requesting-branch";
        input.type = "text";
        input.readOnly = true;
        input.value = name;
        requestingBranchInput.replaceWith(input);
        requestingBranchInput = input;
        if (field) field.setAttribute("data-requesting-branch", "");
        return;
      }
      requestingBranchInput.value = name;
    }

    function showRequestingBranchSelector(branches) {
      const available = uniqueBranchOptions(branches);
      const field = requestingBranchInput.closest(".field");
      if (!field) return;
      let select;
      if (requestingBranchInput.tagName === "SELECT") {
        select = requestingBranchInput;
      } else {
        select = document.createElement("select");
        select.id = "requesting-branch";
        requestingBranchInput.replaceWith(select);
        requestingBranchInput = select;
      }
      select.innerHTML = '<option value="">Select requesting branch</option>' + branchOptions(available);
      select.disabled = !available.length;
      field.setAttribute("data-requesting-branch", "");
      if (select.dataset.requestingBranchBound === "true") return;
      select.dataset.requestingBranchBound = "true";
      select.addEventListener("change", function () {
        const option = select.options[select.selectedIndex];
        requestingBranchId = optionBranchId(option, available);
        requestingBranch = requestingBranchId ? String(option.textContent || "").trim() : "";
        requestingBranchResolved = requestingBranchId > 0 && Boolean(requestingBranch);
        requestFromBranch.value = "";
        handleRequestBranchChange();
        renderSummary();
        if (requestingBranchResolved) {
          const requestId = ++branchRefreshRequest;
          loadRequestSourceBranches(
            requestFromBranch,
            requestingBranchId,
            function () { return requestId === branchRefreshRequest; },
            function (message, isError) { setMessage(message, isError); },
            function (branches) { sourceBranches = branches; }
          );
        }
      });
    }

    function renderAvailableProducts() {
      const query = productSearch.value.trim().toLowerCase();
      const category = categoryFilter.value;
      const brand = brandFilter.value;
      const rows = availableProducts.filter(function (product) {
        const searchable = [product.product, product.category, product.brand, product.barcode, product.productCode].join(" ").toLowerCase();
        return (!query || searchable.includes(query)) &&
          (!category || product.category === category) &&
          (!brand || product.brand === brand);
      });
      const totalPages = Math.max(1, Math.ceil(rows.length / availableProductsPageSize));
      availableProductsPage = Math.min(Math.max(availableProductsPage, 1), totalPages);
      const start = (availableProductsPage - 1) * availableProductsPageSize;
      const visibleRows = rows.slice(start, start + availableProductsPageSize);
      productsBody.innerHTML = visibleRows.length ? visibleRows.map(function (product) {
        return [
          '<tr>',
            '<td data-label="Product">' + escapeHtml(product.product) + '</td>',
            '<td data-label="Category">' + escapeHtml(product.category) + '</td>',
            '<td data-label="Available Stock">' + escapeHtml(product.availableStock) + '</td>',
            '<td data-label="Stock Status"><span class="request-stock-status ' + escapeHtml(product.stockStatusClass) + '">' + escapeHtml(product.stockStatus) + '</span></td>',
            '<td data-label="Request Quantity"><input class="table-control request-quantity-input" type="number" min="1" max="' + escapeHtml(product.availableStock) + '" value="1" data-request-quantity></td>',
            '<td data-label="Action"><button class="secondary-button request-add-button" type="button" data-add-product="' + escapeHtml(product.id) + '">Add</button></td>',
          '</tr>'
        ].join("");
      }).join("") : '<tr class="empty-row"><td colspan="6">No available products found in this branch.</td></tr>';
      renderAvailableProductsPagination(rows.length, totalPages);
    }

    function resetAvailableProductsPage() {
      availableProductsPage = 1;
      renderAvailableProducts();
    }

    function filteredAvailableProductsCount() {
      const query = productSearch.value.trim().toLowerCase();
      return availableProducts.filter(function (product) {
        const searchable = [product.product, product.category, product.brand, product.barcode, product.productCode].join(" ").toLowerCase();
        return (!query || searchable.includes(query)) &&
          (!categoryFilter.value || product.category === categoryFilter.value) &&
          (!brandFilter.value || product.brand === brandFilter.value);
      }).length;
    }

    function availableProductsTotalPages() {
      return Math.max(1, Math.ceil(filteredAvailableProductsCount() / availableProductsPageSize));
    }

    function renderAvailableProductsPagination(rowCount, totalPages) {
      productsPageInput.value = String(availableProductsPage);
      productsTotalPages.textContent = "of " + totalPages;
      productsPreviousPage.disabled = !rowCount || availableProductsPage <= 1;
      productsNextPage.disabled = !rowCount || availableProductsPage >= totalPages;
      productsPageSize.value = String(availableProductsPageSize);
      productsPageSize.disabled = !rowCount;
    }

    async function handleRequestBranchChange() {
      const requestId = ++productLoadRequest;
      loadedSourceBranchId = 0;
      availableProductsPage = 1;
      availableProducts = [];
      selectedItems = [];
      productSearch.value = "";
      updateProductFilters();
      productsBody.innerHTML = "";
      renderSelectedItems();
      renderSummary();

      if (!requestingBranchResolved) {
        hideAvailableProducts();
        setMessage("Select the requesting branch first.");
        return;
      }

      if (!requestFromBranch.value) {
        hideAvailableProducts();
        setMessage("Please select a branch to view available products.");
        return;
      }

      branchProductPrompt.hidden = true;
      availableProductsSection.hidden = false;
      productsBody.innerHTML = '<tr class="empty-row"><td colspan="6">Loading available products...</td></tr>';
      setMessage("Loading available products from " + selectedRequestSourceBranchName() + "...");
      const selectedOption = requestFromBranch.options[requestFromBranch.selectedIndex];
      const branchId = optionBranchId(selectedOption, sourceBranches);
      if (!branchId) {
        productsBody.innerHTML = '<tr class="empty-row"><td colspan="6">Unable to identify the selected branch.</td></tr>';
        return;
      }

      loadedSourceBranchId = branchId;
      try {
        const payload = await window.SakamotoApi.getTransferRequestSourceProducts(branchId);
        if (requestId !== productLoadRequest || !requestFromBranch.value) return;
        availableProducts = (Array.isArray(payload && payload.products) ? payload.products : []).reduce(function (items, product) {
          if (product && product.hasVariants) {
            (Array.isArray(product.variants) ? product.variants : []).forEach(function (variant) {
              const requestableVariant = requestProduct(product, branchId, variant);
              if (requestableVariant) items.push(requestableVariant);
            });
            return items;
          }
          const requestableProduct = requestProduct(product, branchId);
          if (requestableProduct) items.push(requestableProduct);
          return items;
        }, []);
        updateProductFilters();
        renderAvailableProducts();
        const sourceBranchName = selectedRequestSourceBranchName();
        setMessage(availableProducts.length ? "Available products loaded from " + sourceBranchName + "." : "No available products were found in " + sourceBranchName + ".");
      } catch (error) {
        if (requestId !== productLoadRequest) return;
        availableProducts = [];
        updateProductFilters();
        productsBody.innerHTML = '<tr class="empty-row"><td colspan="6">Unable to load products for this branch.</td></tr>';
        setMessage(error.message || "Unable to load products for the selected branch.", true);
      }
    }

    function hideAvailableProducts() {
      availableProductsSection.hidden = true;
      branchProductPrompt.hidden = false;
      productsBody.innerHTML = "";
      renderAvailableProductsPagination(0, 1);
    }

    function updateProductFilters() {
      categoryFilter.innerHTML = '<option value="">All Categories</option>' + optionList(uniqueValues(availableProducts, "category"));
      brandFilter.innerHTML = '<option value="">All Brands</option>' + optionList(uniqueValues(availableProducts, "brand"));
    }

    function renderSelectedItems() {
      selectedBody.innerHTML = selectedItems.length ? selectedItems.map(function (item) {
        return [
          '<tr>',
            '<td data-label="Product">' + escapeHtml(item.product) + '</td>',
            '<td data-label="Requested Quantity">' + escapeHtml(item.quantity) + '</td>',
            '<td data-label="Remove"><button class="secondary-button request-remove-button" type="button" data-remove-product="' + escapeHtml(item.id) + '">Remove</button></td>',
          '</tr>'
        ].join("");
      }).join("") : '<tr class="empty-row"><td colspan="3">No selected items yet.</td></tr>';
    }

    function renderSummary() {
      const quantity = selectedItems.reduce(function (sum, item) {
        return sum + Number(item.quantity || 0);
      }, 0);
      totalItems.textContent = String(selectedItems.length);
      totalQuantity.textContent = String(quantity);
      const sourceBranchName = selectedRequestSourceBranchName();
      requestRoute.textContent = requestFromBranch.value ? requestingBranch + " from " + sourceBranchName : "No request branch selected";
    }

    function setMessage(message, isError) {
      messageLine.textContent = message;
      messageLine.classList.toggle("error", Boolean(isError));
    }

    function showRequestToast(message) {
      const toast = page.querySelector("[data-request-toast]");
      if (!toast) return;
      toast.textContent = message;
      toast.hidden = false;
      window.clearTimeout(toast._timer);
      toast._timer = window.setTimeout(function () {
        toast.hidden = true;
      }, 4000);
    }

    function hideRequestToast() {
      const toast = page.querySelector("[data-request-toast]");
      if (!toast) return;
      window.clearTimeout(toast._timer);
      toast.hidden = true;
    }

    function ensureBranchSelector() {
      const requestInfoGrid = page.querySelector("[data-request-info-grid]") || page.querySelector(".form-card[aria-label='Request Information'] .form-grid");
      if (!requestInfoGrid || page.querySelector("[data-request-from-branch]")) return;
      requestInfoGrid.insertAdjacentHTML("beforeend", requestBranchFieldsMarkup(branchChoices));
      const restoredBranch = page.querySelector("[data-request-from-branch]");
      if (restoredBranch) restoredBranch.addEventListener("change", handleRequestBranchChange);
    }

    function selectedRequestSourceBranchName() {
      const option = requestFromBranch.options[requestFromBranch.selectedIndex];
      return String(option && option.textContent || "").trim();
    }
  }

  function requestBranchFieldsMarkup(branches) {
    return [
      '<div class="request-branch-row">',
        fieldMarkup("requesting-branch", "Requesting Branch", "Loading current branch...", true),
        requestFromBranchMarkup(branches),
      '</div>'
    ].join("");
  }

  function fieldMarkup(id, label, value, readonly) {
    return [
      '<div class="field">',
        '<label for="' + escapeHtml(id) + '">' + escapeHtml(label) + '</label>',
        '<input id="' + escapeHtml(id) + '" type="text" value="' + escapeHtml(value) + '"' + (readonly ? " readonly" : "") + '>',
      '</div>'
    ].join("");
  }

  function requestFromBranchMarkup(branches) {
    const hasBranches = Array.isArray(branches) && branches.length > 0;
    const placeholder = hasBranches ? "Select branch where to request" : "Loading available branches...";
    return [
      '<div class="field request-from-branch-field" data-request-from-branch-field' + (!hasBranches ? ' hidden aria-hidden="true"' : "") + '>',
        '<label for="request-from-branch">Where to Request Branch</label>',
        '<select id="request-from-branch" data-request-from-branch data-preserve-branch-options="true"' + (!hasBranches ? " disabled" : "") + '>',
          '<option value="">' + escapeHtml(placeholder) + '</option>',
          branchOptions(branches),
        '</select>',
      '</div>'
    ].join("");
  }

  function branchOptions(branches) {
    return branches.map(function (branch) {
      const name = branchName(branch);
      const id = branch && typeof branch === "object" ? Number(branch.id || branch.storeId || branch.store_id || 0) : 0;
      const value = id > 0 ? id : name;
      return '<option value="' + escapeHtml(value) + '"' + (id > 0 ? ' data-branch-id="' + escapeHtml(id) + '"' : "") + '>' + escapeHtml(name) + '</option>';
    }).join("");
  }

  async function loadCurrentRequestBranchName(user, onCurrentBranch, isCurrentRequest) {
    const currentBranchId = Number(user && (
      user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id
    ) || 0);
    try {
      if (!window.SakamotoApi || !window.SakamotoApi.getStores) throw new Error("Unable to load current branch data.");
      const payload = await window.SakamotoApi.getStores();
      if (isCurrentRequest && !isCurrentRequest()) return;
      const stores = Array.isArray(payload && payload.stores) ? payload.stores : [];
      const branches = uniqueBranchOptions(stores.filter(function (store) {
        return store && store.isActive !== false && store.is_active !== false && Number(store.is_active) !== 0;
      }));
      const currentBranch = currentBranchId && branches.find(function (store) {
        return Number(store && (store.id || store.storeId || store.store_id)) === currentBranchId;
      });
      if (currentBranch && branchName(currentBranch)) {
        if (typeof onCurrentBranch === "function") onCurrentBranch(branchName(currentBranch), null, currentBranchId, branches);
        return;
      }
      if (!branches.length) throw new Error("No active branches are available to this account.");
      if (branches.length === 1) {
        const branch = branches[0];
        const id = Number(branch.id || branch.storeId || branch.store_id || 0);
        if (!id) throw new Error("Unable to identify the current requesting branch.");
        if (typeof onCurrentBranch === "function") onCurrentBranch(branchName(branch), null, id, branches);
        return;
      }
      if (typeof onCurrentBranch === "function") onCurrentBranch("", null, 0, branches);
    } catch (error) {
      if (isCurrentRequest && !isCurrentRequest()) return;
      if (typeof onCurrentBranch === "function") onCurrentBranch("", error);
      console.error("Unable to refresh transfer request branch data.", error);
    }
  }

  async function loadRequestSourceBranches(select, requestingBranchId, isCurrentRequest, onStatus, onBranches) {
    if (!select) return;
    const currentRequestingBranchId = Number(requestingBranchId || 0);
    if (isCurrentRequest && !isCurrentRequest()) return;
    if (typeof onBranches === "function") onBranches([]);
    if (!currentRequestingBranchId) {
      setDestinationBranchMessage("Select your requesting branch first.");
      return;
    }
    select.disabled = true;
    select.innerHTML = '<option value="">Loading available branches...</option>';
    restoreRequestBranchVisibility(select);
    try {
      if (!window.SakamotoApi || !window.SakamotoApi.getTransferRequestSourceBranches) {
        throw new Error("Unable to load source branches.");
      }
      const payload = await window.SakamotoApi.getTransferRequestSourceBranches();
      if (isCurrentRequest && !isCurrentRequest()) return;
      const branches = uniqueBranchOptions((Array.isArray(payload && payload.branches) ? payload.branches : []).filter(function (branch) {
        return Number(branch.id || branch.storeId || branch.store_id) !== currentRequestingBranchId;
      }));
      if (typeof onBranches === "function") onBranches(branches);
      if (!branches.length) {
        populateRequestBranchSelect(select, []);
        if (typeof onStatus === "function") onStatus("No other active branches are available to request from.", true);
        return;
      }
      populateRequestBranchSelect(select, branches);
    } catch (error) {
      if (isCurrentRequest && !isCurrentRequest()) return;
      if (typeof onBranches === "function") onBranches([]);
      setDestinationBranchMessage(requestBranchErrorMessage(error));
      if (typeof onStatus === "function") onStatus(requestBranchErrorMessage(error), true);
      console.error("Unable to load transfer request source branches.", error);
    }
  }

  function requestBranchErrorMessage(error) {
    if (Number(error && error.status) === 401) return "Your session has expired. Sign in again to load branch data.";
    return error && error.message || "Unable to load branch data. Refresh and try again.";
  }

  function optionBranchId(option, branches) {
    const optionValueId = Number(option && option.value || 0);
    if (optionValueId > 0) return optionValueId;
    const optionId = Number(option && option.dataset && option.dataset.branchId || 0);
    if (optionId > 0) return optionId;
    const optionName = String(option && option.textContent || "").trim().toLocaleLowerCase();
    const branch = (branches || []).find(function (entry) {
      return branchName(entry).toLocaleLowerCase() === optionName;
    });
    return Number(branch && (branch.id || branch.storeId || branch.store_id) || 0);
  }

  function selectedItemsSourceBranchId(items) {
    const branchIds = (items || []).map(function (item) {
      return Number(item && item.sourceBranchId || 0);
    });
    if (!branchIds.length || branchIds.some(function (id) {
      return !Number.isInteger(id) || id <= 0;
    })) return 0;
    return new Set(branchIds).size === 1 ? branchIds[0] : 0;
  }

  function selectedRequestSourceBranchId(select, branches, items, loadedBranchId) {
    const option = select && select.options && select.options[select.selectedIndex];
    if (!option || !String(option.value || "").trim()) return 0;
    return optionBranchId(option, branches) ||
      selectedItemsSourceBranchId(items) ||
      Number(loadedBranchId || 0);
  }

  function branchOptionValue(branch) {
    const id = Number(branch && (branch.id || branch.storeId || branch.store_id) || 0);
    return id > 0 ? String(id) : branchName(branch);
  }

  function populateRequestBranchSelect(select, branches) {
    restoreRequestBranchVisibility(select);
    const previousOption = select.options[select.selectedIndex];
    const previousBranchId = Number(previousOption && (previousOption.dataset.branchId || previousOption.value) || 0);
    const available = Array.isArray(branches) ? branches : [];
    const placeholder = available.length ? "Select branch where to request" : "No other source branches available";
    select.innerHTML = '<option value="">' + escapeHtml(placeholder) + '</option>' + branchOptions(available);
    select.disabled = !available.length;
    const retainedBranch = available.find(function (branch) {
      return Number(branch.id || branch.storeId || branch.store_id) === previousBranchId;
    });
    if (retainedBranch) select.value = branchOptionValue(retainedBranch);
    else select.dispatchEvent(new Event("change"));
  }

  function restoreRequestBranchVisibility(select) {
    if (!select) return;
    const elements = [select, select.closest("[data-request-from-branch-field]")].filter(Boolean);
    elements.forEach(function (element) {
      element.hidden = false;
      element.removeAttribute("aria-hidden");
      element.removeAttribute("data-single-branch-hidden");
      element.style.removeProperty("display");
      element.style.removeProperty("visibility");
    });
  }

  function uniqueBranchNames(branches) {
    const seen = new Set();
    return (branches || []).map(function (branch) {
      return String(branch || "").trim();
    }).filter(function (branch) {
      const key = branch.toLocaleLowerCase();
      if (!branch || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function uniqueBranchOptions(branches) {
    const seen = new Set();
    return (branches || []).filter(function (branch) {
      const name = branchName(branch);
      const key = name.toLocaleLowerCase();
      if (!name || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function branchName(branch) {
    if (branch && typeof branch === "object") {
      return String(branch.name || branch.branchName || branch.branch_name || branch.storeName || branch.store_name || "").trim();
    }
    return String(branch || "").trim();
  }

  function optionList(values) {
    return values.map(function (value) {
      return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + '</option>';
    }).join("");
  }

  function uniqueValues(items, key) {
    return Array.from(new Set(items.map(function (item) {
      return item[key];
    }).filter(Boolean))).sort();
  }

  function requestProduct(product, branchId, variant) {
    if (!product) return null;
    const targetBranchId = Number(branchId || 0);
    if (!Number.isInteger(targetBranchId) || targetBranchId <= 0) return null;
    if (!variant && !product.hasVariants && product.isAvailable === false) return null;
    const stocks = variant
      ? (Array.isArray(variant.storeStocks) ? variant.storeStocks : [])
      : (Array.isArray(product.storeStocks) ? product.storeStocks : []);
    const stock = stocks.find(function (entry) {
      return Number(entry.storeId ?? entry.store_id) === targetBranchId;
    });
    // Strict branch-specific filtering: the product MUST have an inventory
    // record for the selected "Where to Request Branch". Never fall back to
    // global product stock — a missing branch record means 0 availability
    // in the selected branch and the product must be hidden.
    if (!stock) return null;
    if (variant && stock.isAvailable !== true) return null;
    const availableStock = Number(stock.inStock ?? stock.in_stock ?? 0);
    if (!Number.isFinite(availableStock) || availableStock <= 0) return null;
    const lowStock = Number(stock.lowStock ?? stock.low_stock ?? 0);
    const optimalStock = Number(stock.optimalStock ?? stock.optimal_stock ?? 0);
    let stockStatus = "Available";
    let stockStatusClass = "in-stock";
    if (lowStock > 0 && availableStock <= lowStock) {
      stockStatus = "Low Stock";
      stockStatusClass = "low-stock";
    }
    else if (optimalStock > 0 && availableStock >= optimalStock) stockStatus = "Optimal Stock";
    return {
      id: variant ? String(product.id) + ":variant:" + String(variant.id) : String(product.id),
      productId: String(product.id),
      variantId: variant ? String(variant.id) : null,
      sourceBranchId: targetBranchId,
      product: (product.name || product.product || "Unnamed Product") + (variant ? " - " + (variant.name || "Variant") : ""),
      category: product.category || "Uncategorized",
      brand: product.brand || product.offBrand || product.off_brand || "",
      barcode: String(variant && variant.barcode || product.barcode || "").trim(),
      productCode: String(product.productCode || product.product_code || "").trim(),
      availableStock,
      stockStatus,
      stockStatusClass
    };
  }

  function normalizeProductSearch(value) {
    return String(value || "").trim().toLocaleLowerCase();
  }

  function currentBranchId(user) {
    const value = Number(user && (user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id) || 0);
    return Number.isInteger(value) && value > 0 ? value : 0;
  }

  function compactDate(date) {
    return date.getFullYear() + String(date.getMonth() + 1).padStart(2, "0") + String(date.getDate()).padStart(2, "0");
  }

  function formatDate(date) {
    return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" });
  }

  function currentUserName(user) {
    return user && (user.fullName || user.full_name || user.name || user.username) || "Current User";
  }

  function readCurrentUser() {
    try {
      return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
    } catch (error) {
      return {};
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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      bootRequestTransferPage();
    });
  } else {
    bootRequestTransferPage();
  }

  function bootRequestTransferPage() {
    waitForRequestTransferPage(initRequestTransferItemsPage);
    [80, 180, 420, 900, 1500, 2500, 4000].forEach(function (delay) {
      window.setTimeout(ensureRequestTransferPage, delay);
    });
    if (!window.__sakamotoRequestTransferObserver) {
      window.__sakamotoRequestTransferObserver = new MutationObserver(ensureRequestTransferPage);
      window.__sakamotoRequestTransferObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  function ensureRequestTransferPage() {
    if (!/request-transfer-items(?:-v[23])?\.html(?:$|[?#])/i.test(window.location.pathname + window.location.search)) return;
    const page = document.querySelector(".owner-layout .owner-page, .manager-layout .manager-page, .owner-page, .manager-page");
    if (!page || page.dataset.requestTransferReady === "true") return;
    initRequestTransferItemsPage(page);
  }
})();
