(function () {
  const rows = document.querySelector("[data-branch-stock-rows]");
  const search = document.querySelector("#branch-stock-search");
  const categoryFilter = document.querySelector("#branch-stock-category");
  const statusFilter = document.querySelector("#branch-stock-status");
  const count = document.querySelector("[data-item-count]");
  const message = document.querySelector("[data-branch-stock-message]");
  const pageInput = document.querySelector("[data-page-input]");
  const totalPagesLabel = document.querySelector("[data-total-pages]");
  const previousButton = document.querySelector("[data-previous-page]");
  const nextButton = document.querySelector("[data-next-page]");
  const rowsPerPageSelect = document.querySelector("[data-rows-per-page]");
  let products = [];
  let currentPage = 1;

  search.addEventListener("input", resetAndRender);
  categoryFilter.addEventListener("change", resetAndRender);
  statusFilter.addEventListener("change", resetAndRender);
  rowsPerPageSelect.addEventListener("change", resetAndRender);
  previousButton.addEventListener("click", function () {
    currentPage = Math.max(1, currentPage - 1);
    render();
  });
  nextButton.addEventListener("click", function () {
    currentPage += 1;
    render();
  });
  pageInput.addEventListener("change", function () {
    const requestedPage = Number.parseInt(pageInput.value, 10);
    if (!Number.isInteger(requestedPage)) {
      pageInput.value = String(currentPage);
      return;
    }
    currentPage = requestedPage;
    render();
  });

  load();

  async function load() {
    try {
      const result = await window.SakamotoApi.getCashierBranchStock();
      if (!result || !Array.isArray(result.branches) || !Array.isArray(result.products)) {
        throw new Error("The branch stock response was incomplete. Refresh the page and try again.");
      }
      products = result.products;
      populateCategories();
      if (!result.branches.length) {
        showMessage("No active branches are available to display.", false);
      }
      render();
    } catch (error) {
      console.error("[cashier-branch-stock] Unable to load branch stock.", error);
      count.textContent = "Products unavailable";
      rows.innerHTML = emptyRow(error.message || "Unable to load branch stock. Refresh the page and try again.");
      showMessage(error.message || "Unable to load branch stock. Refresh the page and try again.", true);
    }
  }

  function populateCategories() {
    const categories = Array.from(new Set(products.map(function (product) {
      return product.category || "No category";
    }))).sort(function (left, right) {
      return left.localeCompare(right);
    });
    categoryFilter.innerHTML = '<option value="">All categories</option>' + categories.map(function (category) {
      return '<option value="' + escapeHtml(category) + '">' + escapeHtml(category) + '</option>';
    }).join("");
  }

  function resetAndRender() {
    currentPage = 1;
    render();
  }

  function render() {
    const visibleProducts = getFilteredProducts();
    const pageSize = Math.max(1, Number(rowsPerPageSelect.value) || 10);
    const totalPages = Math.max(1, Math.ceil(visibleProducts.length / pageSize));
    currentPage = Math.min(Math.max(1, currentPage), totalPages);
    const start = (currentPage - 1) * pageSize;
    const pageProducts = visibleProducts.slice(start, start + pageSize);

    count.textContent = visibleProducts.length + (visibleProducts.length === 1 ? " item" : " items");
    pageInput.value = String(currentPage);
    totalPagesLabel.textContent = "of " + totalPages;
    previousButton.disabled = currentPage <= 1;
    nextButton.disabled = currentPage >= totalPages;

    if (!pageProducts.length) {
      rows.innerHTML = emptyRow("No products found.");
      return;
    }
    rows.innerHTML = pageProducts.map(function (product) {
      return renderProductRow(product) + renderVariantRows(product);
    }).join("");
    rows.querySelectorAll("[data-variant-toggle]").forEach(function (toggle) {
      toggle.addEventListener("click", toggleVariantRows);
    });
  }

  function getFilteredProducts() {
    const query = search.value.trim().toLowerCase();
    const category = categoryFilter.value;
    const status = statusFilter.value;
    return products.filter(function (product) {
      const branchRows = Array.isArray(product.branches) ? product.branches : [];
      const searchable = [
        product.name,
        product.barcode,
        product.productCode,
        product.category,
        branchRows.map(function (branch) { return branch.storeName; }).join(" ")
      ].join(" ").toLowerCase();
      return (!category || (product.category || "No category") === category) &&
        (!query || searchable.includes(query)) &&
        (!status || productStatus(product) === status);
    });
  }

  function renderProductRow(product) {
    const branches = Array.isArray(product.branches) ? product.branches : [];
    const status = productStatus(product);
    const variants = productVariants(product);
    const variantCountMarkup = variants.length
      ? '<div class="item-variant-names"><div class="item-variant-name">' + variants.length +
        " " + (variants.length === 1 ? "Variant" : "Variants") + "</div></div>"
      : "";
    const hasAvailableVariant = variants.some(function (variant) {
      return variant.branches.length > 0;
    });
    const inactiveLabel = product.isAvailable || hasAvailableVariant
      ? ""
      : '<span class="branch-stock-inactive">Unavailable</span>';

    return '<tr data-product-row data-product-id="' + escapeHtml(product.id) + '" class="' + (status === "out-stock" ? "out-row" : status === "low-stock" ? "low-row" : "") + '">' +
      '<td data-label="Item Name"><div class="item-name"><div class="item-name-row' + (variants.length ? " has-variants" : "") + '"><strong>' + escapeHtml(product.name || "Unnamed item") + inactiveLabel + '</strong>' +
      (variants.length ? '<button type="button" class="variant-toggle" data-variant-toggle aria-expanded="false" aria-label="Expand variants for ' + escapeHtml(product.name || "Unnamed item") + '"></button>' : "") +
      '</div>' + variantCountMarkup + '<span>' +
      escapeHtml(product.barcode || product.productCode || "") + '</span></div></td>' +
      '<td data-label="Salable Stock">' + renderStockValues(branches, product.stockUnit) + '</td>' +
      '<td data-label="Branch">' + renderBranchNames(branches) + '</td>' +
      '<td data-label="Category">' + escapeHtml(product.category || "No category") + '</td>' +
      '<td data-label="Price">' + (variants.length ? renderVariantPrices(product) : renderPrices(branches)) + '</td>' +
      '<td data-label="Stock Status">' + renderStatuses(branches) + '</td>' +
      '</tr>';
  }

  function renderVariantPrices(product) {
    const branches = Array.isArray(product.branches) ? product.branches : [];
    const variants = productVariants(product);
    return '<div class="item-branch-value-list branch-stock-price">' + branches.map(function (branch) {
      const prices = [];
      if (branch.price !== null && branch.price !== undefined) prices.push(Number(branch.price));
      variants.forEach(function (variant) {
        const variantBranches = Array.isArray(variant.branches) ? variant.branches : [];
        const variantBranch = variantBranches.find(function (entry) {
          return Number(entry.storeId) === Number(branch.storeId);
        });
        if (variantBranch && variantBranch.price !== null && variantBranch.price !== undefined) {
          prices.push(Number(variantBranch.price));
        } else if (variant.price !== null && variant.price !== undefined) {
          prices.push(Number(variant.price));
        }
      });
      const uniquePrices = prices.filter(function (price, index) {
        return Number.isFinite(price) && prices.indexOf(price) === index;
      });
      const price = uniquePrices.length === 1 ? formatMoney(uniquePrices[0]) : "Varies";
      return '<div class="item-branch-value-entry">' + escapeHtml(price) + '</div>';
    }).join("") + '</div>';
  }

  function renderVariantRows(product) {
    const variants = productVariants(product);
    return variants.map(function (variant) {
      const variantBranches = Array.isArray(variant.branches) ? variant.branches : [];
      return '<tr class="variant-detail-row" data-variant-parent-id="' + escapeHtml(product.id) + '" hidden>' +
        '<td data-label="Item Name"><div class="item-name variant-detail-name"><span class="item-variant-name">' +
        escapeHtml(variant.name) + '</span></div></td>' +
        '<td data-label="Salable Stock">' + renderVariantStockValues(variantBranches, product.stockUnit) + '</td>' +
        '<td data-label="Branch">' + renderBranchNames(variantBranches) + '</td>' +
        '<td data-label="Category">' + escapeHtml(product.category || "No category") + '</td>' +
        '<td data-label="Price">' + renderVariantPricesByBranch(variant) + '</td>' +
        '<td data-label="Stock Status">' + renderVariantStatuses(variantBranches) + '</td>' +
        '</tr>';
    }).join("");
  }

  function renderVariantStockValues(branches, unit) {
    return '<div class="stock-quantity-branch-list">' + branches.map(function (branch) {
      const quantity = Number(branch.sellableStock || 0);
      const status = branchStatus(branch);
      const quantityClass = status === "out-stock" ? "stock-quantity-out-stock" :
        status === "low-stock" ? "stock-quantity-low-stock" : "stock-quantity-in-stock";
      return '<div class="stock-quantity-branch-entry"><span class="stock-quantity ' + quantityClass + '">' +
        escapeHtml(formatQuantity(quantity) + " " + (unit || "pcs")) + '</span></div>';
    }).join("") + '</div>';
  }

  function renderVariantPricesByBranch(variant) {
    const branches = Array.isArray(variant.branches) ? variant.branches : [];
    return '<div class="item-branch-value-list branch-stock-price">' + branches.map(function () {
      const price = variant.price === null || variant.price === undefined ? "—" : formatMoney(variant.price);
      return '<div class="item-branch-value-entry">' + escapeHtml(price) + '</div>';
    }).join("") + '</div>';
  }

  function renderVariantStatuses(branches) {
    return '<div class="stock-status-branch-list">' + branches.map(function (branch) {
      const status = branchStatus(branch);
      const label = status === "out-stock" ? "Out of Stock" :
        status === "low-stock" ? "Low Stock" : "In Stock";
      return '<div class="stock-status-branch-entry"><span class="status-pill ' + status + '">' +
        label + '</span></div>';
    }).join("") + '</div>';
  }

  function productVariants(product) {
    return product && product.hasVariants && Array.isArray(product.variants)
      ? product.variants.filter(function (variant) {
        return variant && String(variant.name || "").trim() &&
          Array.isArray(variant.branches) && variant.branches.length > 0;
      })
      : [];
  }

  function toggleVariantRows(event) {
    event.stopPropagation();
    const toggle = event.currentTarget;
    const productRow = toggle.closest("[data-product-row]");
    if (!productRow) return;
    const expanded = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label",
      (expanded ? "Collapse" : "Expand") + " variants for " +
      productRow.querySelector(".item-name strong").textContent.trim());
    rows.querySelectorAll("[data-variant-parent-id]").forEach(function (row) {
      if (row.dataset.variantParentId === productRow.dataset.productId) {
        row.hidden = !expanded;
      }
    });
  }

  function renderStockValues(branches, unit) {
    return '<div class="stock-quantity-branch-list">' + branches.map(function (branch) {
      const quantity = Number(branch.sellableStock || 0);
      const quantityClass = quantity <= 0 ? "stock-quantity-out-stock" :
        Number(branch.lowStock || 0) > 0 && quantity <= Number(branch.lowStock) ?
          "stock-quantity-low-stock" : "stock-quantity-in-stock";
      return '<div class="stock-quantity-branch-entry"><span class="stock-quantity ' + quantityClass + '">' +
        escapeHtml(formatQuantity(quantity) + " " + (unit || "pcs")) + '</span></div>';
    }).join("") + '</div>';
  }

  function renderBranchNames(branches) {
    return '<div class="item-store-branch-list">' + branches.map(function (branch) {
      return '<div class="item-store-branch-entry">' + escapeHtml(branch.storeName || "Branch") + '</div>';
    }).join("") + '</div>';
  }

  function renderPrices(branches) {
    return '<div class="item-branch-value-list branch-stock-price">' + branches.map(function (branch) {
      const price = branch.price === null || branch.price === undefined ? "—" : formatMoney(branch.price);
      return '<div class="item-branch-value-entry">' + escapeHtml(price) + '</div>';
    }).join("") + '</div>';
  }

  function renderStatuses(branches) {
    return '<div class="stock-status-branch-list">' + branches.map(function (branch) {
      const status = branchStatus(branch);
      const label = status === "out-stock" ? "Out of Stock" :
        status === "low-stock" ? "Low Stock" : "In Stock";
      return '<div class="stock-status-branch-entry"><span class="status-pill ' + status + '">' +
        label + '</span></div>';
    }).join("") + '</div>';
  }

  function productStatus(product) {
    const branches = Array.isArray(product.branches) ? product.branches : [];
    if (!branches.some(function (branch) { return Number(branch.sellableStock || 0) > 0; })) return "out-stock";
    return branches.some(function (branch) {
      return branchStatus(branch) === "low-stock";
    }) ? "low-stock" : "in-stock";
  }

  function branchStatus(branch) {
    const quantity = Number(branch.sellableStock || 0);
    if (quantity <= 0) return "out-stock";
    if (Number(branch.lowStock || 0) > 0 && quantity <= Number(branch.lowStock)) return "low-stock";
    return "in-stock";
  }

  function emptyRow(text) {
    return '<tr class="empty-row"><td colspan="6"><strong>' + escapeHtml(text) + '</strong></td></tr>';
  }

  function showMessage(text, isError) {
    message.textContent = text;
    message.classList.toggle("error", Boolean(isError));
    message.hidden = false;
  }

  function formatQuantity(value) {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(Number(value || 0));
  }

  function formatMoney(value) {
    return "\u20B1" + Number(value).toFixed(2);
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char];
    });
  }
})();
