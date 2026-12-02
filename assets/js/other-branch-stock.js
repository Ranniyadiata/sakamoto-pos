(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;
    page.dataset.databaseConnected = "products";
    page.innerHTML = `
      <section class="items-page other-branch-stock-page" aria-label="Other Branch Stock">
        <div class="items-toolbar">
          <div class="toolbar-group">
            <label class="filter-control" for="other-branch-category">
              <svg viewBox="0 0 24 24"><path d="M20 7 12 3 4 7l8 4 8-4z"></path><path d="M4 7v10l8 4 8-4V7"></path></svg>
              <select class="filter-select" id="other-branch-category" data-preserve-branch-options>
                <option value="">All categories</option>
              </select>
            </label>
            <label class="filter-control" for="other-branch-status">
              <svg viewBox="0 0 24 24"><path d="M12 9v4"></path><path d="M12 17h.01"></path><path d="M10.3 3.9 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"></path></svg>
              <select class="filter-select" id="other-branch-status" data-preserve-branch-options>
                <option value="">All statuses</option>
                <option value="in-stock">In Stock</option>
                <option value="low-stock">Low Stock</option>
                <option value="out-stock">Out of Stock</option>
              </select>
            </label>
          </div>
        </div>

        <section class="table-panel" aria-label="Other branch item stock">
          <div class="table-header">
            <div class="table-title-group">
              <h1>Branch Stock</h1>
              <div class="table-count" data-item-count>Loading products...</div>
            </div>
            <div class="table-header-actions">
              <label class="search-field" for="other-branch-search">
                <svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="other-branch-search" type="search" placeholder="Search items">
              </label>
            </div>
          </div>
          <div class="table-wrap">
            <table class="items-table">
              <thead>
                <tr>
                  <th>Item Name</th>
                  <th>Salable Stock</th>
                  <th>Branch</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock Status</th>
                </tr>
              </thead>
              <tbody><tr class="empty-row"><td colspan="6"><strong>Loading products...</strong></td></tr></tbody>
            </table>
          </div>
          <div class="table-footer">
            <div class="pager">
              <button class="previous-page" type="button" aria-label="Previous page">Previous</button>
              <button class="next-page" type="button" aria-label="Next page">Next</button>
              <span>Page:</span>
              <input class="small-input" type="text" value="1" aria-label="Current page" inputmode="numeric">
              <span data-total-pages>of 1</span>
            </div>
            <label class="table-settings">
              <span>Rows per page:</span>
              <select class="rows-select" aria-label="Rows per page">
                <option>10</option><option>25</option><option>50</option><option>100</option>
              </select>
            </label>
          </div>
        </section>
      </section>
    `;

    const categorySelect = page.querySelector("#other-branch-category");
    const statusSelect = page.querySelector("#other-branch-status");
    const searchInput = page.querySelector("#other-branch-search");
    const rowsBody = page.querySelector(".items-table tbody");
    const countTarget = page.querySelector("[data-item-count]");
    const pageInput = page.querySelector(".small-input");
    const totalPagesLabel = page.querySelector("[data-total-pages]");
    const rowsSelect = page.querySelector(".rows-select");
    const previousButton = page.querySelector(".previous-page");
    const nextButton = page.querySelector(".next-page");
    categorySelect.value = "";
    statusSelect.value = "";
    searchInput.value = "";
    let products = [];
    let variantBatchValues = new Map();
    let currentPage = 1;
    let loadVersion = 0;

    categorySelect.addEventListener("change", applyFilters);
    statusSelect.addEventListener("change", applyFilters);
    searchInput.addEventListener("input", applyFilters);
    rowsSelect.addEventListener("change", function () {
      currentPage = 1;
      applyFilters();
    });
    pageInput.addEventListener("change", function () {
      const requestedPage = Number(pageInput.value);
      currentPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
      applyFilters();
    });
    previousButton.addEventListener("click", function () {
      currentPage = Math.max(1, currentPage - 1);
      applyFilters();
    });
    nextButton.addEventListener("click", function () {
      currentPage += 1;
      applyFilters();
    });

    loadBranchStock();

    async function loadBranchStock() {
      const requestVersion = ++loadVersion;
      rowsBody.innerHTML = '<tr class="empty-row"><td colspan="6"><strong>Loading products...</strong></td></tr>';
      try {
        const result = await window.SakamotoApi.getOtherBranchStock();
        if (requestVersion !== loadVersion) return;
        if (!result || !Array.isArray(result.branches) || !Array.isArray(result.products)) {
          throw new Error("The other-branch stock response was incomplete. Refresh and try again.");
        }
        products = result.products;
        if (!window.SakamotoProductListStock ||
            typeof window.SakamotoProductListStock.indexVariantBatchValues !== "function") {
          throw new Error("Variant inventory helpers could not be loaded. Refresh and try again.");
        }
        const variantBatches = products.reduce(function (allBatches, product) {
          return allBatches.concat(Array.isArray(product.variantBatches) ? product.variantBatches : []);
        }, []);
        variantBatchValues = window.SakamotoProductListStock.indexVariantBatchValues(variantBatches);
        populateCategories();
        currentPage = 1;
        applyFilters();
      } catch (error) {
        if (requestVersion !== loadVersion) return;
        products = [];
        if (error && error.status === 401) {
          clearExpiredSession();
          window.location.replace(new URL("../../auth/login.html", window.location.href).href);
          return;
        }
        showMessage(error.message || "Unable to load branch stock.");
      }
    }

    function clearExpiredSession() {
      ["localStorage", "sessionStorage"].forEach(function (storageName) {
        try {
          window[storageName].removeItem("sakamotoAuthToken");
          window[storageName].removeItem("sakamotoUser");
        } catch (error) {
          console.warn("[auth] expired session data could not be cleared.", error);
        }
      });
    }

    function populateCategories() {
      const selected = categorySelect.value;
      const categories = Array.from(new Set(products.map(function (product) {
        return String(product.category || "").trim();
      }).filter(Boolean))).sort(function (left, right) {
        return left.localeCompare(right);
      });
      categorySelect.replaceChildren(new Option("All categories", ""));
      categories.forEach(function (category) {
        categorySelect.add(new Option(category, category));
      });
      if (categories.includes(selected)) categorySelect.value = selected;
    }

    function applyFilters() {
      const search = searchInput.value.trim().toLowerCase();
      const category = categorySelect.value;
      const status = statusSelect.value;
      const filtered = products.filter(function (product) {
        const branches = Array.isArray(product.branches) ? product.branches : [];
        const matchesSearch = !search ||
          String(product.name || "").toLowerCase().includes(search) ||
          String(product.category || "").toLowerCase().includes(search) ||
          String(product.barcode || "").toLowerCase().includes(search) ||
          String(product.productCode || "").toLowerCase().includes(search) ||
          branches.some(function (branch) { return String(branch.storeName || "").toLowerCase().includes(search); });
        return matchesSearch &&
          (!category || String(product.category || "").trim() === category) &&
          (!status || productStatus(product) === status);
      });
      const pageSize = Number(rowsSelect.value) || 10;
      const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
      currentPage = Math.min(Math.max(1, currentPage), pageCount);
      pageInput.value = String(currentPage);
      totalPagesLabel.textContent = "of " + pageCount;
      previousButton.disabled = currentPage <= 1;
      nextButton.disabled = currentPage >= pageCount;
      countTarget.textContent = filtered.length + " item" + (filtered.length === 1 ? "" : "s");

      const visibleProducts = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
      if (!visibleProducts.length) {
        const emptyMessage = products.length
          ? "No items match the selected filters."
          : "No items are available in other branches.";
        rowsBody.innerHTML = '<tr class="empty-row"><td colspan="6"><strong>' + emptyMessage + "</strong></td></tr>";
        return;
      }
      rowsBody.replaceChildren();
      visibleProducts.forEach(function (product) {
        const row = document.createElement("tr");
        const branches = Array.isArray(product.branches) ? product.branches : [];
        const status = productStatus(product);
        row.className = status === "out-stock" ? "out-row" : status === "low-stock" ? "low-row" : "";
        row.dataset.productRow = "";
        row.dataset.productId = String(product.id);
        appendCell(row, renderItemName(product));
        appendCell(row, renderStockValues(branches, product.stockUnit), "Salable Stock");
        appendCell(row, renderBranchNames(branches), "Branch");
        appendCell(row, escapeHtml(product.category || "No category"), "Category");
        appendCell(row, renderPrices(product, branches), "Price");
        appendCell(row, renderStatuses(branches), "Stock Status");
        rowsBody.appendChild(row);
        if (productVariants(product).length) {
          rowsBody.insertAdjacentHTML("beforeend", renderVariantRows(product));
        }
      });
      rowsBody.querySelectorAll("[data-variant-toggle]").forEach(function (toggle) {
        toggle.addEventListener("click", toggleVariantRows);
      });
    }

    function appendCell(row, content, label) {
      const cell = document.createElement("td");
      if (label) cell.dataset.label = label;
      cell.innerHTML = content;
      row.appendChild(cell);
    }

    function renderItemName(product) {
      const variants = productVariants(product);
      const inactiveLabel = product.isAvailable ? "" : '<span class="branch-stock-inactive">Unavailable</span>';
      const variantCount = variants.length
        ? '<div class="item-variant-names"><div class="item-variant-name">' + variants.length +
          " " + (variants.length === 1 ? "Variant" : "Variants") + "</div></div>"
        : "";
      return '<div class="item-name"><div class="item-name-row' + (variants.length ? " has-variants" : "") +
        '"><strong>' + escapeHtml(product.name || "Unnamed item") + inactiveLabel + "</strong>" +
        (variants.length
          ? '<button type="button" class="variant-toggle" data-variant-toggle aria-expanded="false" aria-label="Expand variants for ' +
            escapeHtml(product.name || "Unnamed item") + '"></button>'
          : "") +
        "</div>" + variantCount + '<span>' +
        escapeHtml(product.barcode || product.productCode || "") + "</span></div>";
    }

    function renderStockValues(branches, unit) {
      return '<div class="stock-quantity-branch-list">' + branches.map(function (branch) {
        const quantity = Number(branch.sellableStock || 0);
        const status = branchStatus(branch);
        const quantityClass = status === "out-stock" ? "stock-quantity-out-stock" :
          status === "low-stock" ? "stock-quantity-low-stock" : "stock-quantity-in-stock";
        return '<div class="stock-quantity-branch-entry"><span class="stock-quantity ' + quantityClass + '">' +
          escapeHtml(formatQuantity(quantity) + " " + (unit || "pcs")) + "</span></div>";
      }).join("") + "</div>";
    }

    function renderBranchNames(branches) {
      return '<div class="item-store-branch-list">' + branches.map(function (branch) {
        return '<div class="item-store-branch-entry">' + escapeHtml(branch.storeName || "Branch") + "</div>";
      }).join("") + "</div>";
    }

    function renderPrices(product, branches) {
      if (productVariants(product).length) return renderBranchValues(branches, function () { return "Varies"; }, "branch-stock-price");
      return '<div class="item-branch-value-list branch-stock-price">' + branches.map(function (branch) {
        return '<div class="item-branch-value-entry">' + escapeHtml(formatMoney(branch.price)) + "</div>";
      }).join("") + "</div>";
    }

    function renderBranchValues(branches, renderValue, className) {
      return '<div class="item-branch-value-list ' + className + '">' + branches.map(function (branch) {
        return '<div class="item-branch-value-entry">' + renderValue(branch) + "</div>";
      }).join("") + "</div>";
    }

    function renderVariantRows(product) {
      return productVariants(product).map(function (variant) {
        return '<tr class="variant-detail-row" data-variant-parent-id="' + escapeHtml(product.id) + '" hidden>' +
          '<td data-label="Item Name"><div class="item-name variant-detail-name"><span class="item-variant-name">' +
          escapeHtml(variant.name) + "</span></div></td>" +
          '<td data-label="Salable Stock">' + renderVariantStock(product, variant) + "</td>" +
          '<td data-label="Branch">' + renderVariantBranchValues(variant, function (branch) {
            return escapeHtml(branch.storeName || "Branch");
          }, "item-store-branch-list", "item-store-branch-entry") + "</td>" +
          '<td data-label="Category">' + escapeHtml(product.category || "No category") + "</td>" +
          '<td data-label="Price">' + renderVariantBranchValues(variant, function (branch) {
            const storeStock = (Array.isArray(variant.storeStocks) ? variant.storeStocks : []).find(function (entry) {
              return Number(entry.storeId ?? entry.store_id) === Number(branch.storeId);
            });
            return escapeHtml(formatMoney(
              (storeStock && (storeStock.sellingPrice ?? storeStock.selling_price)) ??
                variant.price
            ));
          }, "item-branch-value-list branch-stock-price", "item-branch-value-entry") + "</td>" +
          '<td data-label="Stock Status">' + renderVariantStatuses(product, variant) + "</td>" +
          "</tr>";
      }).join("");
    }

    function renderVariantBranchValues(variant, renderValue, listClass, entryClass) {
      const branches = Array.isArray(variant.branches) ? variant.branches : [];
      return '<div class="' + listClass + '">' + branches.map(function (branch) {
        return '<div class="' + entryClass + '">' + renderValue(branch) + "</div>";
      }).join("") + "</div>";
    }

    function renderVariantStock(product, variant) {
      if (!product.trackStock) return "—";
      return renderVariantBranchValues(variant, function (branch) {
        const batch = variantBatchValue(product, variant, branch);
        const quantity = batch ? batch.sellableQuantity : Number(branch.sellableStock || 0);
        const status = window.SakamotoProductListStock.quantityStatus({
          inStock: quantity,
          lowStock: branch.lowStock || 0
        });
        return '<span class="stock-quantity stock-quantity-' + status + '">' +
          escapeHtml(formatQuantity(quantity) + " " + (product.stockUnit || "pcs")) + "</span>";
      }, "stock-quantity-branch-list", "stock-quantity-branch-entry");
    }

    function renderVariantStatuses(product, variant) {
      if (!product.trackStock) return '<span class="status-pill in-stock">Not tracked</span>';
      return renderVariantBranchValues(variant, function (branch) {
        const batch = variantBatchValue(product, variant, branch);
        const quantity = batch ? batch.sellableQuantity : Number(branch.sellableStock || 0);
        const inventoryStock = {
          sellableStock: quantity,
          expiredStock: batch ? batch.expiredQuantity : 0
        };
        const expired = window.SakamotoProductListStock.isExpired(product, undefined, inventoryStock);
        const status = expired
          ? "expired"
          : window.SakamotoProductListStock.quantityStatus({
            inStock: quantity,
            lowStock: branch.lowStock || 0
          });
        const labels = {
          "in-stock": "In Stock",
          "low-stock": "Low Stock",
          "out-stock": "Out of Stock",
          expired: "Expired - Not for Sale"
        };
        return '<span class="status-pill ' + status + '">' + labels[status] + "</span>";
      }, "stock-status-branch-list", "stock-status-branch-entry");
    }

    function variantBatchValue(product, variant, branch) {
      return window.SakamotoProductListStock.variantBatchValue(
        variantBatchValues,
        product.id,
        variant.id,
        branch.storeId
      );
    }

    function productVariants(product) {
      return product && product.hasVariants && Array.isArray(product.variants)
        ? product.variants.filter(function (variant) {
          return variant && String(variant.name || "").trim();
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
      toggle.setAttribute(
        "aria-label",
        (expanded ? "Collapse" : "Expand") + " variants for " +
          productRow.querySelector(".item-name strong").textContent.trim()
      );
      Array.from(rowsBody.querySelectorAll("[data-variant-parent-id]"))
        .filter(function (row) {
          return row.dataset.variantParentId === productRow.dataset.productId;
        })
        .forEach(function (row) {
          row.hidden = !expanded;
        });
    }

    function renderStatuses(branches) {
      return '<div class="stock-status-branch-list">' + branches.map(function (branch) {
        const status = branchStatus(branch);
        const label = status === "out-stock" ? "Out of Stock" :
          status === "low-stock" ? "Low Stock" : "In Stock";
        return '<div class="stock-status-branch-entry"><span class="status-pill ' + status + '">' +
          label + "</span></div>";
      }).join("") + "</div>";
    }

    function productStatus(product) {
      const branches = Array.isArray(product.branches) ? product.branches : [];
      if (!branches.some(function (branch) { return Number(branch.sellableStock || 0) > 0; })) return "out-stock";
      return branches.some(function (branch) { return branchStatus(branch) === "low-stock"; })
        ? "low-stock"
        : "in-stock";
    }

    function branchStatus(branch) {
      const quantity = Number(branch.sellableStock || 0);
      if (quantity <= 0) return "out-stock";
      if (Number(branch.lowStock || 0) > 0 && quantity <= Number(branch.lowStock)) return "low-stock";
      return "in-stock";
    }

    function showMessage(message) {
      products = [];
      countTarget.textContent = "0 items";
      rowsBody.innerHTML = "";
      const row = document.createElement("tr");
      row.className = "empty-row";
      const cell = document.createElement("td");
      cell.colSpan = 6;
      const strong = document.createElement("strong");
      strong.textContent = message;
      cell.appendChild(strong);
      row.appendChild(cell);
      rowsBody.appendChild(row);
    }

    function formatQuantity(value) {
      return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
    }

    function formatMoney(value) {
      if (value === null || value === undefined || value === "") return "—";
      return "₱" + Number(value).toFixed(2);
    }

    function escapeHtml(value) {
      return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#039;"
        }[character];
      });
    }
  });
})();
