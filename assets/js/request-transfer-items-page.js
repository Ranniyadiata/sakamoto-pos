(function () {
  const AVAILABLE_PRODUCTS = [
    { id: "P-1001", product: "Mineral Water 500ml", category: "Beverages", brand: "Summit", availableStock: 86, stockStatus: "Optimal Stock" },
    { id: "P-1002", product: "Iced Tea Lemon 1L", category: "Beverages", brand: "C2", availableStock: 42, stockStatus: "Optimal Stock" },
    { id: "P-1003", product: "Corned Beef 150g", category: "Canned Goods", brand: "Argentina", availableStock: 58, stockStatus: "Optimal Stock" },
    { id: "P-1004", product: "Instant Noodles Beef", category: "Noodles", brand: "Lucky Me", availableStock: 120, stockStatus: "Optimal Stock" },
    { id: "P-1005", product: "Laundry Powder 70g", category: "Household", brand: "Ariel", availableStock: 64, stockStatus: "Optimal Stock" }
  ];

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
    const requestingBranch = currentBranchName(currentUser);
    const branchChoices = [];
    const requestNo = "RTI-" + compactDate(new Date()) + "-0001";
    let selectedItems = [];

    page.innerHTML = [
      '<section class="transfer-order-page request-transfer-page" aria-label="Request Transfer Items">',
        '<div class="page-topbar">',
          '<div class="page-title">',
            '<h1>Request Transfer Items</h1>',
            '<span></span>',
          '</div>',
        '</div>',

        '<section class="form-card" aria-label="Request Information">',
          '<div class="section-heading"><h2>Request Information</h2></div>',
          '<div class="form-grid two-column" data-request-info-grid>',
            fieldMarkup("request-no", "Request No.", requestNo, true),
            fieldMarkup("request-date", "Request Date", formatDate(new Date()), true),
            fieldMarkup("requested-by", "Requested By", currentUserName(currentUser), true),
            fieldMarkup("request-status", "Request Status", "Pending", true),
            fieldMarkup("requesting-branch", "Requesting Branch", requestingBranch, true),
            requestFromBranchMarkup(branchChoices),
          '</div>',
        '</section>',

        '<section class="form-card" aria-label="Available Products">',
          '<div class="section-heading"><h2>Available Products</h2></div>',
          '<div class="form-grid request-product-toolbar">',
            '<div class="field">',
              '<label for="product-search">Search Product</label>',
              '<input id="product-search" type="search" placeholder="Search Product">',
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
    const productsBody = page.querySelector("[data-available-products]");
    const selectedBody = page.querySelector("[data-selected-items]");
    const totalItems = page.querySelector("[data-total-items]");
    const totalQuantity = page.querySelector("[data-total-quantity]");
    const requestRoute = page.querySelector("[data-request-route]");
    const messageLine = page.querySelector("[data-message]");

    categoryFilter.innerHTML = '<option value="">All Categories</option>' + optionList(uniqueValues(AVAILABLE_PRODUCTS, "category"));
    brandFilter.innerHTML = '<option value="">All Brands</option>' + optionList(uniqueValues(AVAILABLE_PRODUCTS, "brand"));

    productSearch.addEventListener("input", renderAvailableProducts);
    categoryFilter.addEventListener("change", renderAvailableProducts);
    brandFilter.addEventListener("change", renderAvailableProducts);
    requestFromBranch.addEventListener("change", renderSummary);

    productsBody.addEventListener("click", function (event) {
      const button = event.target.closest("[data-add-product]");
      if (!button) return;
      const row = button.closest("tr");
      const product = findProduct(button.dataset.addProduct);
      if (!product || !row) return;
      const quantityInput = row.querySelector("[data-request-quantity]");
      const quantity = Math.max(1, Math.min(Number(quantityInput.value || 1), product.availableStock));
      const existing = selectedItems.find(function (item) {
        return item.id === product.id;
      });
      if (existing) existing.quantity = Math.min(existing.quantity + quantity, product.availableStock);
      else selectedItems.push(Object.assign({}, product, { quantity: quantity }));
      quantityInput.value = "1";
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
    page.querySelector(".submit-request-button").addEventListener("click", function () {
      setMessage("Request is ready to submit. Backend submission is not connected yet.");
    });

    loadAuthorizedRequestBranches(requestFromBranch, currentUser, requestingBranch);
    renderAvailableProducts();
    renderSelectedItems();
    renderSummary();
    ensureBranchSelector();

    function renderAvailableProducts() {
      const query = productSearch.value.trim().toLowerCase();
      const category = categoryFilter.value;
      const brand = brandFilter.value;
      const rows = AVAILABLE_PRODUCTS.filter(function (product) {
        const searchable = [product.product, product.category, product.brand].join(" ").toLowerCase();
        return (!query || searchable.includes(query)) &&
          (!category || product.category === category) &&
          (!brand || product.brand === brand) &&
          product.stockStatus === "Optimal Stock";
      });
      productsBody.innerHTML = rows.length ? rows.map(function (product) {
        return [
          '<tr>',
            '<td data-label="Product">' + escapeHtml(product.product) + '</td>',
            '<td data-label="Category">' + escapeHtml(product.category) + '</td>',
            '<td data-label="Available Stock">' + escapeHtml(product.availableStock) + '</td>',
            '<td data-label="Stock Status"><span class="request-stock-status">' + escapeHtml(product.stockStatus) + '</span></td>',
            '<td data-label="Request Quantity"><input class="table-control request-quantity-input" type="number" min="1" max="' + escapeHtml(product.availableStock) + '" value="1" data-request-quantity></td>',
            '<td data-label="Action"><button class="secondary-button request-add-button" type="button" data-add-product="' + escapeHtml(product.id) + '">Add</button></td>',
          '</tr>'
        ].join("");
      }).join("") : '<tr class="empty-row"><td colspan="6">No optimal-stock products found.</td></tr>';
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
      requestRoute.textContent = requestFromBranch.value ? requestingBranch + " from " + requestFromBranch.value : "No request branch selected";
    }

    function setMessage(message) {
      messageLine.textContent = message;
      messageLine.classList.remove("error");
    }

    async function loadAuthorizedRequestBranches(select, user, requestingBranchName) {
      if (!select) return;
      select.disabled = true;
      select.innerHTML = '<option value="">Loading authorized branches...</option>';
      const currentBranchId = Number(user && (
        user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id
      ) || 0);
      try {
        const token = window.localStorage.getItem("sakamotoAuthToken") || window.sessionStorage.getItem("sakamotoAuthToken");
        const response = await window.fetch("/api/shared/stores?scope=transfer-destination", {
          cache: "no-store",
          headers: Object.assign({ Accept: "application/json" }, token ? { Authorization: "Bearer " + token } : {})
        });
        if (!response.ok) throw new Error("Unable to load authorized destination branches.");
        const payload = await response.json();
        const stores = (Array.isArray(payload && payload.stores) ? payload.stores : []).filter(function (store) {
          if (!store || store.isActive === false || store.is_active === false || Number(store.is_active) === 0) return false;
          return true;
        });
        if (stores.length <= 1) {
          hideRequestBranchSelector(select);
          setMessage("No other authorized branch is available for this transfer request.");
          return;
        }
        const names = uniqueBranchNames(stores.filter(function (store) {
          if (currentBranchId && Number(store.id) === currentBranchId) return false;
          return !sameBranchName(store.name, requestingBranchName);
        }).map(function (store) {
          return store.name;
        }));
        if (!names.length) {
          hideRequestBranchSelector(select);
          setMessage("No other authorized branch is available for this transfer request.");
          return;
        }
        const previousValue = select.value;
        select.innerHTML = '<option value="">' +
          escapeHtml(names.length ? "Select branch where to request" : "No permitted request branch available") +
          '</option>' + branchOptions(names);
        select.disabled = !names.length;
        showRequestBranchSelector(select);
        if (names.includes(previousValue)) select.value = previousValue;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      } catch (error) {
        select.innerHTML = '<option value="">Unable to load authorized branches</option>';
        select.disabled = true;
        hideRequestBranchSelector(select);
        setMessage(error.message || "Unable to load authorized destination branches.");
        console.error("[TRANSFER REQUEST] Unable to load authorized destination branches", error);
      }
    }

    function uniqueBranchNames(names) {
      const seen = new Set();
      return (names || []).map(function (name) {
        return String(name || "").trim();
      }).filter(function (name) {
        const key = name.toLowerCase();
        if (!name || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    function sameBranchName(left, right) {
      return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
    }

    function hideRequestBranchSelector(select) {
      const field = select && select.closest("[data-request-from-branch-field]");
      if (!field) return;
      field.hidden = true;
      field.setAttribute("aria-hidden", "true");
    }

    function showRequestBranchSelector(select) {
      const field = select && select.closest("[data-request-from-branch-field]");
      if (!field) return;
      field.hidden = false;
      field.removeAttribute("aria-hidden");
    }

    function ensureBranchSelector() {
      const requestInfoGrid = page.querySelector("[data-request-info-grid]") || page.querySelector(".form-card[aria-label='Request Information'] .form-grid");
      if (!requestInfoGrid || page.querySelector("[data-request-from-branch]")) return;
      requestInfoGrid.insertAdjacentHTML("beforeend", requestFromBranchMarkup(branchChoices));
      const restoredBranch = page.querySelector("[data-request-from-branch]");
      if (restoredBranch) restoredBranch.addEventListener("change", renderSummary);
    }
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
    return [
      '<div class="field request-from-branch-field" data-request-from-branch-field' + (!hasBranches ? ' hidden aria-hidden="true"' : "") + '>',
        '<label for="request-from-branch">Where to Request Branch</label>',
        '<select id="request-from-branch" data-request-from-branch' + (!hasBranches ? " disabled" : "") + '>',
          '<option value="">' + (hasBranches ? "Select branch where to request" : "Loading authorized branches...") + '</option>',
          branchOptions(branches),
        '</select>',
      '</div>'
    ].join("");
  }

  function branchOptions(branches) {
    return branches.map(function (branch) {
      return '<option value="' + escapeHtml(branch) + '">' + escapeHtml(branch) + '</option>';
    }).join("");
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

  function findProduct(productId) {
    return AVAILABLE_PRODUCTS.find(function (product) {
      return product.id === productId;
    }) || null;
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

  function currentBranchName(user) {
    return user && (user.branchName || user.branch_name || user.storeName || user.store_name || user.assignedBranchName || user.assigned_branch_name) || "Current Branch";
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
    if (!/request-transfer-items\.html(?:$|[?#])/i.test(window.location.pathname + window.location.search)) return;
    const page = document.querySelector(".owner-layout .owner-page, .manager-layout .manager-page, .owner-page, .manager-page");
    if (!page || page.dataset.requestTransferReady === "true") return;
    initRequestTransferItemsPage(page);
  }
})();
