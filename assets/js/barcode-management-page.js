(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    injectStyles();
    page.classList.add("barcode-workspace-host");

    page.innerHTML = `
      <section class="barcode-page po-page" aria-label="Barcode Generator">
        <div class="page-toolbar barcode-filters-bar">
          <div class="filter-group barcode-filters" aria-label="Barcode filters">
            <label class="filter-control" for="barcode-store-filter" data-store-filter-control hidden>
              <svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
              <select class="filter-select" id="barcode-store-filter" data-menu-skip-selected="true">
                <option>All Branches</option>
              </select>
            </label>
            <label class="filter-control" for="barcode-category-filter">
              <svg viewBox="0 0 24 24"><path d="M20 7 12 3 4 7l8 4 8-4z"></path><path d="M4 7v10l8 4 8-4V7"></path></svg>
              <select class="filter-select" id="barcode-category-filter" data-menu-skip-selected="true">
                <option>All Categories</option>
              </select>
            </label>
            <select class="export-select" aria-label="Export barcode report">
              <option value="" selected hidden>Export</option>
              <option value="csv">CSV</option>
              <option value="pdf">PDF</option>
            </select>
          </div>
        </div>

        <section class="panel table-panel" aria-label="Barcode table">
          <div class="panel-header table-header">
            <div class="table-title-group">
              <h1>Barcode Generation</h1>
              <div class="table-count" data-barcode-count>0 barcodes</div>
            </div>
            <div class="table-header-actions">
              <button class="primary-button system-add-button add-po-button add-discount-button" type="button" data-bulk-generate>
                <svg viewBox="0 0 24 24"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>
                Generate Barcode
              </button>
              <label class="search-field" for="barcode-search">
                <svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="barcode-search" type="search" placeholder="Search Product">
              </label>
              <button class="danger-button delete-selected-button" type="button" data-delete-selected-barcodes hidden>Delete</button>
            </div>
          </div>

          <div class="table-wrap">
            <table class="barcode-table keep-table">
              <thead>
                <tr>
                  <th><input type="checkbox" data-select-all-barcodes aria-label="Select all barcode records"></th>
                  <th>Product Name</th>
                  <th>Barcode Number</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Barcode Source</th>
                  <th>Date Generated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody data-barcode-rows>
                <tr class="empty-row"><td colspan="8"><strong>Loading generated barcodes...</strong></td></tr>
              </tbody>
            </table>
          </div>

          <div class="table-footer">
            <div class="pager">
              <button class="previous-page" type="button" aria-label="Previous page">Previous</button>
              <button class="next-page" type="button" aria-label="Next page">Next</button>
              <span>Page:</span>
              <input class="small-input" type="text" value="1" aria-label="Current page">
              <span data-total-pages>of 1</span>
            </div>
            <div class="table-settings">
              <span>Rows per page:</span>
              <select class="rows-select" aria-label="Rows per page">
                <option>10</option>
                <option>25</option>
                <option>50</option>
                <option>100</option>
              </select>
            </div>
          </div>
        </section>

        <div class="confirm-modal-backdrop" data-regenerate-modal aria-hidden="true" hidden>
          <section class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="regenerate-title">
            <h2 id="regenerate-title">Generate Barcode</h2>
            <p data-generate-message>Generate a unique barcode for this product?</p>
            <div class="confirm-actions">
              <button class="secondary-button" type="button" data-cancel-regenerate>Cancel</button>
              <button class="primary-button" type="button" data-confirm-regenerate>Generate Barcode</button>
            </div>
          </section>
        </div>

        <div class="confirm-modal-backdrop" data-selection-warning-modal aria-hidden="true" hidden>
          <section class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="selection-warning-title">
            <h2 id="selection-warning-title">No Products Selected</h2>
            <p>Please select at least one product before generating barcodes.</p>
            <div class="confirm-actions">
              <button class="primary-button" type="button" data-close-selection-warning>OK</button>
            </div>
          </section>
        </div>

        <div class="confirm-modal-backdrop" data-label-print-modal aria-hidden="true" hidden>
          <section class="confirm-modal label-print-modal" role="dialog" aria-modal="true" aria-labelledby="label-print-title">
            <h2 id="label-print-title">Print Barcode Labels</h2>
            <div class="label-print-summary" data-label-print-summary></div>
            <label class="label-print-field" for="label-print-quantity">
              <span>Quantity Per Product:</span>
              <input id="label-print-quantity" type="number" min="1" max="500" step="1" value="1" data-label-print-quantity>
            </label>
            <div class="confirm-actions">
              <button class="primary-button" type="button" data-generate-label-pdf>Generate PDF</button>
              <button class="secondary-button" type="button" data-cancel-label-print>Cancel</button>
            </div>
          </section>
        </div>

        <div class="confirm-modal-backdrop" data-delete-barcode-modal aria-hidden="true" hidden>
          <section class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-barcode-title">
            <h2 id="delete-barcode-title">Delete Barcode</h2>
            <p data-delete-barcode-message>Are you sure you want to delete the selected barcode record(s)?</p>
            <p>This action cannot be undone.</p>
            <div class="confirm-actions">
              <button class="danger-button confirm-delete-button" type="button" data-confirm-delete-barcodes>Delete</button>
              <button class="secondary-button" type="button" data-cancel-delete-barcodes>Cancel</button>
            </div>
          </section>
        </div>
      </section>
    `;

    const rowsTarget = page.querySelector("[data-barcode-rows]");
    const selectAllCheckbox = page.querySelector("[data-select-all-barcodes]");
    const storeFilterControl = page.querySelector("[data-store-filter-control]");
    const storeFilter = page.querySelector("#barcode-store-filter");
    const categoryFilter = page.querySelector("#barcode-category-filter");
    const exportSelect = page.querySelector(".export-select");
    const searchInput = page.querySelector("#barcode-search");
    const countTarget = page.querySelector("[data-barcode-count]");
    const bulkGenerateButton = page.querySelector("[data-bulk-generate]");
    const prevButton = page.querySelector(".previous-page");
    const nextButton = page.querySelector(".next-page");
    const pageInput = page.querySelector(".small-input");
    const totalPagesLabel = page.querySelector("[data-total-pages]");
    const rowsSelect = page.querySelector(".rows-select");
    const regenerateModal = page.querySelector("[data-regenerate-modal]");
    const selectionWarningModal = page.querySelector("[data-selection-warning-modal]");
    const labelPrintModal = page.querySelector("[data-label-print-modal]");
    const labelPrintSummary = page.querySelector("[data-label-print-summary]");
    const labelQuantityInput = page.querySelector("[data-label-print-quantity]");
    const generateLabelPdfButton = page.querySelector("[data-generate-label-pdf]");
    const deleteSelectedButton = page.querySelector("[data-delete-selected-barcodes]");
    const deleteBarcodeModal = page.querySelector("[data-delete-barcode-modal]");
    const deleteBarcodeMessage = page.querySelector("[data-delete-barcode-message]");
    const confirmDeleteBarcodesButton = page.querySelector("[data-confirm-delete-barcodes]");
    const generateMessage = page.querySelector("[data-generate-message]");
    const confirmRegenerate = page.querySelector("[data-confirm-regenerate]");
    let products = [];
    let stores = [];
    let selectedIds = [];
    let currentPage = 1;
    let activeProduct = null;
    let pendingGenerateIds = [];
    let pendingLabelProducts = [];
    let pendingDeleteIds = [];

    const mobileBarcodeLayout = window.matchMedia("(max-width: 760px)");
    const barcodeFilters = page.querySelector(".barcode-filters");
    const barcodeTableHeader = page.querySelector(".table-header");
    const barcodeHeaderActions = page.querySelector(".table-header-actions");

    function syncMobileBarcodeExport() {
      const exportControl = exportSelect.closest(".system-export-wrapper") || exportSelect;
      const destination = mobileBarcodeLayout.matches ? barcodeTableHeader : barcodeFilters;
      if (!destination) return;

      if (exportControl.parentElement !== destination) {
        if (mobileBarcodeLayout.matches) {
          destination.insertBefore(exportControl, barcodeHeaderActions);
        } else {
          destination.appendChild(exportControl);
        }
      }

      syncDesktopExportSpacing(exportControl);
    }

    function syncDesktopExportSpacing(exportControl) {
      const isDesktopToolbar = window.matchMedia("(min-width: 761px)").matches;
      const wrapper = exportControl && exportControl.classList && exportControl.classList.contains("system-export-wrapper")
        ? exportControl
        : exportSelect.closest(".system-export-wrapper");
      const button = wrapper && wrapper.querySelector(":scope > .system-select-button");
      [wrapper, button].forEach(function (element) {
        if (!element) return;
        if (!isDesktopToolbar) {
          element.style.removeProperty("width");
          element.style.removeProperty("min-width");
          element.style.removeProperty("max-width");
          element.style.removeProperty("flex-basis");
          element.style.removeProperty("padding-left");
          element.style.removeProperty("padding-right");
          return;
        }
        element.style.setProperty("width", "92px", "important");
        element.style.setProperty("min-width", "92px", "important");
        element.style.setProperty("max-width", "92px", "important");
        if (element === wrapper) {
          element.style.setProperty("flex-basis", "92px", "important");
        } else {
          element.style.setProperty("padding-left", "14px", "important");
          element.style.setProperty("padding-right", "30px", "important");
        }
      });
    }

    syncMobileBarcodeExport();
    if (typeof mobileBarcodeLayout.addEventListener === "function") {
      mobileBarcodeLayout.addEventListener("change", syncMobileBarcodeExport);
    } else {
      mobileBarcodeLayout.addListener(syncMobileBarcodeExport);
    }

    const barcodeExportObserver = new MutationObserver(syncMobileBarcodeExport);
    barcodeExportObserver.observe(page, { childList: true, subtree: true });

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }

    function formatMoney(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) return "-";
      return "₱" + number.toFixed(2);
    }

    function exportPrice(value) {
      const number = Number(value);
      return Number.isFinite(number) ? number.toFixed(2) : "";
    }

    function displayPrice(product) {
      const storeId = selectedBranchId();
      if (storeId) {
        const stocks = product.storeStocks || product.store_stocks || [];
        const stock = stocks.find(function (entry) {
          return Number(entry && (entry.storeId || entry.store_id)) === Number(storeId);
        });
        const branchPrice = stock && (stock.price ?? stock.sellingPrice ?? stock.selling_price);
        if (branchPrice !== null && branchPrice !== undefined && branchPrice !== "") return Number(branchPrice);
        return null;
      }
      const value = product && (product.price ?? product.productPrice ?? product.product_price);
      return value === null || value === undefined || value === "" ? null : Number(value);
    }

    function formatDate(value) {
      if (!value) return "-";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "-";
      return date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" });
    }

    function formatExpirationDate(value) {
      const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) return "N/A";
      const year = Number(match[1]);
      const month = Number(match[2]) - 1;
      const day = Number(match[3]);
      const date = new Date(year, month, day);
      if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return "N/A";
      return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
    }

    function barcodeValue(product) {
      return String(product.barcode || "").trim();
    }

    function recordId(product) {
      return Number(product.id);
    }

    function barcodeSourceValue(product) {
      return String(product.barcodeSource || product.barcode_source || "").trim();
    }

    function barcodeSourceLabel(product) {
      return barcodeSourceValue(product) === "system_generated" ? "System Generated" : "Manufacturer";
    }

    function isSystemGeneratedBarcode(product) {
      return barcodeValue(product) && barcodeSourceValue(product) === "system_generated";
    }

    function productBranchIds(product) {
      const ids = []
        .concat(product.storeIds || product.store_ids || [])
        .concat((product.storeStocks || product.store_stocks || []).map(function (stock) {
          return stock && (stock.storeId || stock.store_id);
        }));
      return Array.from(new Set(ids.map(Number).filter(function (id) {
        return Number.isInteger(id) && id > 0;
      })));
    }

    function selectedBranchId() {
      if (!storeFilter || storeFilterControl.hidden) return 0;
      const value = Number(storeFilter.value || 0);
      return Number.isInteger(value) && value > 0 ? value : 0;
    }

    function productMatchesBranch(product, storeId) {
      if (!storeId) return true;
      return productBranchIds(product).includes(storeId);
    }

    function filteredProducts() {
      const category = categoryFilter.value;
      const storeId = selectedBranchId();
      const query = searchInput.value.trim().toLowerCase();
      return products.filter(function (product) {
        const productCategory = product.category || "No category";
        const searchable = [
          product.name,
          barcodeValue(product),
          productCategory,
          product.storeName || product.store || (product.storeNames || []).join(" "),
          exportPrice(displayPrice(product)),
          barcodeSourceLabel(product),
          formatDate(product.barcodeGeneratedAt || product.barcode_generated_at)
        ].join(" ").toLowerCase();
        const matchesBranch = productMatchesBranch(product, storeId);
        const matchesCategory = category === "All Categories" || productCategory === category;
        return matchesBranch && matchesCategory && (!query || searchable.includes(query));
      });
    }

    function pageData() {
      const visible = filteredProducts();
      const perPage = Number(rowsSelect.value || 10);
      const totalPages = Math.max(1, Math.ceil(visible.length / perPage));
      if (currentPage > totalPages) currentPage = totalPages;
      const start = (currentPage - 1) * perPage;
      return {
        visible,
        totalPages,
        start,
        rows: visible.slice(start, start + perPage)
      };
    }

    function exportRows() {
      return filteredProducts().map(function (product) {
        return [
          product.name || "",
          barcodeValue(product),
          product.category || "No category",
          exportPrice(displayPrice(product)),
          formatExpirationDate(product.expirationDate || product.expiration_date),
          barcodeSourceLabel(product),
          formatDate(product.barcodeGeneratedAt || product.barcode_generated_at)
        ];
      });
    }

    function runExport(value) {
      if (value === "csv") {
        exportCsv();
      } else if (value === "pdf") {
        exportPdf();
      }
    }

    function exportCsv() {
      const headers = ["Product Name", "Barcode Number", "Category", "Price", "Expiration Date", "Barcode Source", "Date Generated"];
      const lines = [headers].concat(exportRows()).map(function (row) {
        return row.map(csvCell).join(",");
      });
      downloadFile("barcode-generation-report.csv", lines.join("\n"), "text/csv;charset=utf-8");
    }

    function csvCell(value) {
      return '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"';
    }

    function exportPdf() {
      openLabelPrintModal();
    }

    function openLabelPrintModal(labelProducts) {
      pendingLabelProducts = Array.isArray(labelProducts) && labelProducts.length ? labelProducts : selectedBarcodeProducts();
      if (!pendingLabelProducts.length) {
        window.alert("No generated barcodes found for the selected filters.");
        return;
      }
      labelQuantityInput.value = "1";
      labelPrintSummary.innerHTML = '<p><strong>Selected Products:</strong> ' + pendingLabelProducts.length + '</p>';
      labelPrintModal.classList.add("open");
      labelPrintModal.hidden = false;
      labelPrintModal.setAttribute("aria-hidden", "false");
      labelQuantityInput.focus({ preventScroll: true });
      labelQuantityInput.select();
    }

    function closeLabelPrintModal() {
      labelPrintModal.classList.remove("open");
      labelPrintModal.hidden = true;
      labelPrintModal.setAttribute("aria-hidden", "true");
      pendingLabelProducts = [];
    }

    function generateLabelPdfFromModal() {
      const quantity = Math.max(1, Math.min(500, Number(labelQuantityInput.value || 1) || 1));
      ensureJsBarcode(function (error) {
        if (error) {
          window.alert(error.message || "Unable to load barcode renderer.");
          return;
        }
        exportBarcodeLabelsPdf(pendingLabelProducts, {
          quantity: quantity
        });
        closeLabelPrintModal();
      });
    }

    function exportBarcodeLabelsPdf(sourceProducts, options) {
      const requestedQuantity = Math.max(1, Number(options && options.quantity || 1));
      const labelProducts = [];
      const productsForLabels = (sourceProducts || []).filter(Boolean);
      productsForLabels.forEach(function (product) {
        for (let index = 0; index < requestedQuantity; index += 1) {
          labelProducts.push(product);
        }
      });
      try {
        const labelCanvases = labelProducts.map(function (product) {
          const canvas = document.createElement("canvas");
          window.SakamotoBarcodeImageRenderer.render(canvas, barcodeImageDetails(product));
          return canvas;
        });
        downloadFile("barcode-labels.pdf", window.SakamotoBarcodeImageRenderer.createPdf(labelCanvases), "application/pdf");
      } catch (renderError) {
        window.alert(renderError.message || "Unable to render barcode labels.");
      }
    }

    function barcodeImageDetails(product) {
      const storeNames = product.storeNames || product.store_names || [];
      return {
        barcode: barcodeValue(product),
        storeName: product.storeName || product.store || storeNames.join(", ") || "Sakamoto Convenience Store",
        productName: product.name || "Product",
        price: displayPrice(product),
        expirationDate: product.expirationDate || product.expiration_date
      };
    }

    function selectedBarcodeProducts() {
      if (!selectedIds.length) return filteredProducts();
      return products.filter(function (product) {
        return selectedIds.includes(recordId(product));
      });
    }

    function drawBarcodeImage(commands, barcode, x, y, maxWidth, height) {
      const encoding = barcodeEncoding(barcode);
      if (!encoding.length) return;
      const moduleWidth = Math.min(1.05, maxWidth / encoding.length);
      const barcodeWidth = encoding.length * moduleWidth;
      let cursorX = x + Math.max(0, (maxWidth - barcodeWidth) / 2);
      let runStart = null;
      for (let index = 0; index <= encoding.length; index += 1) {
        const isBar = encoding[index] === "1";
        if (isBar && runStart === null) {
          runStart = index;
        } else if (!isBar && runStart !== null) {
          const runWidth = (index - runStart) * moduleWidth;
          pdfFillRect(commands, cursorX + runStart * moduleWidth, y, runWidth, height);
          runStart = null;
        }
      }
    }

    function barcodeEncoding(barcode) {
      try {
        const target = {};
        const barcodeConfig = barcodeRenderConfig(barcode);
        window.JsBarcode(target, barcode, {
          format: barcodeConfig.format,
          displayValue: false,
          margin: 0
        });
        return (target.encodings || []).map(function (encoding) {
          return encoding && encoding.data || "";
        }).join("");
      } catch (error) {
        return "";
      }
    }

    function renderFilters() {
      const selected = categoryFilter.value || "All Categories";
      const categories = Array.from(new Set(products.map(function (product) {
        return product.category || "No category";
      }))).sort();
      categoryFilter.innerHTML = '<option>All Categories</option>' + categories.map(function (category) {
        return "<option>" + escapeHtml(category) + "</option>";
      }).join("");
      categoryFilter.value = Array.from(categoryFilter.options).some(function (option) {
        return option.value === selected;
      }) ? selected : "All Categories";
      refreshFilterControls();
    }

    function renderBranchFilter() {
      if (!storeFilter || !storeFilterControl) return;
      const uniqueStores = branches.filter(function (branch) {
        return Number.isInteger(Number(branch.id)) && String(branch.name || "").trim();
      });
      if (uniqueStores.length <= 1) {
        storeFilterControl.hidden = true;
        storeFilter.value = "0";
        refreshFilterControls();
        return;
      }

      const selected = storeFilter.value || "0";
      const allLabel = page.classList.contains("manager-page") ? "All Accessible Branches" : "All Branches";
      storeFilter.innerHTML = '<option value="0">' + escapeHtml(allLabel) + '</option>' + uniqueStores.map(function (branch) {
        return '<option value="' + escapeHtml(branch.id) + '">' + escapeHtml(branch.name) + '</option>';
      }).join("");
      storeFilter.value = Array.from(storeFilter.options).some(function (option) {
        return option.value === selected;
      }) ? selected : "0";
      storeFilterControl.hidden = false;
      refreshFilterControls();
    }

    function refreshFilterControls() {
      window.setTimeout(function () {
        if (window.SakamotoResizeFilterSelects) {
          window.SakamotoResizeFilterSelects(page);
        }
      }, 0);
    }

    function renderRows() {
      const data = pageData();
      selectedIds = selectedIds.filter(function (id) {
        return data.visible.some(function (product) { return recordId(product) === id; });
      });

      if (!data.visible.length) {
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="8"><div class="empty-state"><strong>No generated barcodes found.</strong><span>Products created through Barcode Creation will appear here.</span></div></td></tr>';
        if (countTarget) countTarget.textContent = "0 barcodes";
        pageInput.value = "1";
        totalPagesLabel.textContent = "of 1";
        prevButton.disabled = true;
        nextButton.disabled = true;
        updateSelectAllState(data.visible);
        return;
      }

      rowsTarget.innerHTML = data.rows.map(function (product) {
        const barcode = barcodeValue(product);
        const generatedAt = product.barcodeGeneratedAt || product.barcode_generated_at;
        const checked = selectedIds.includes(recordId(product)) ? " checked" : "";
        return `
          <tr data-product-id="${escapeHtml(product.id)}">
            <td><input type="checkbox" data-select-barcode="${escapeHtml(product.id)}" aria-label="Select ${escapeHtml(product.name)}"${checked}></td>
            <td class="product-cell"><strong>${escapeHtml(product.name)}</strong></td>
            <td class="barcode-number-cell">${escapeHtml(barcode || "-")}</td>
            <td>${escapeHtml(product.category || "No category")}</td>
            <td>${formatMoney(displayPrice(product))}</td>
            <td><span class="status-badge generated">${escapeHtml(barcodeSourceLabel(product))}</span></td>
            <td>${escapeHtml(formatDate(generatedAt))}</td>
            <td>
              <div class="row-actions">
                <button class="text-button" type="button" data-download-barcode="${escapeHtml(product.id)}">Download Image</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");

      if (countTarget) countTarget.textContent = data.visible.length + " barcode" + (data.visible.length === 1 ? "" : "s");
      pageInput.value = currentPage;
      totalPagesLabel.textContent = "of " + data.totalPages;
      prevButton.disabled = currentPage <= 1;
      nextButton.disabled = currentPage >= data.totalPages;
      updateSelectAllState(data.visible);
    }

    function updateSelectAllState(visibleProducts) {
      if (!selectAllCheckbox) return;
      const visibleIds = visibleProducts.map(recordId);
      const selectedVisibleCount = visibleIds.filter(function (id) { return selectedIds.includes(id); }).length;
      selectAllCheckbox.disabled = !visibleIds.length;
      selectAllCheckbox.checked = Boolean(visibleIds.length && selectedVisibleCount === visibleIds.length);
      selectAllCheckbox.indeterminate = Boolean(selectedVisibleCount && selectedVisibleCount < visibleIds.length);
      updateDeleteSelectedButton();
    }

    function setAllVisibleSelected(checked) {
      const visibleIds = filteredProducts().map(recordId);
      if (checked) {
        selectedIds = Array.from(new Set(selectedIds.concat(visibleIds)));
      } else {
        selectedIds = selectedIds.filter(function (id) { return !visibleIds.includes(id); });
      }
      renderRows();
    }

    function findProduct(id) {
      return products.find(function (product) { return Number(product.id) === Number(id); });
    }

    function updateDeleteSelectedButton() {
      if (!deleteSelectedButton) return;
      deleteSelectedButton.hidden = selectedIds.length === 0;
      deleteSelectedButton.textContent = selectedIds.length > 1 ? "Delete (" + selectedIds.length + ")" : "Delete";
    }

    function openDeleteBarcodeModal() {
      const storeId = selectedBranchId();
      if (!storeId) {
        window.alert("Select a specific branch before deleting barcode records. Branch-level delete prevents removing this product from other branches.");
        return;
      }
      pendingDeleteIds = selectedIds.filter(function (id) {
        return filteredProducts().some(function (product) {
          return recordId(product) === id;
        });
      });
      if (!pendingDeleteIds.length) return;
      deleteBarcodeMessage.textContent = pendingDeleteIds.length === 1
        ? "Are you sure you want to delete the selected barcode record?"
        : "Are you sure you want to delete the selected barcode records?";
      deleteBarcodeModal.classList.add("open");
      deleteBarcodeModal.hidden = false;
      deleteBarcodeModal.setAttribute("aria-hidden", "false");
      confirmDeleteBarcodesButton.focus({ preventScroll: true });
    }

    function closeDeleteBarcodeModal() {
      deleteBarcodeModal.classList.remove("open");
      deleteBarcodeModal.hidden = true;
      deleteBarcodeModal.setAttribute("aria-hidden", "true");
      pendingDeleteIds = [];
    }

    async function deleteSelectedBarcodeRecords() {
      if (!pendingDeleteIds.length) return;
      deleteSelectedButton.disabled = true;
      deleteSelectedButton.textContent = "Deleting...";
      confirmDeleteBarcodesButton.disabled = true;
      confirmDeleteBarcodesButton.textContent = "Deleting...";
      try {
        const deleteIds = pendingDeleteIds.slice();
        const storeId = selectedBranchId();
        if (!storeId) throw new Error("Select a specific branch before deleting barcode records.");
        await Promise.all(deleteIds.map(function (productId) {
          const product = findProduct(productId);
          if (!product) return Promise.resolve();
          return window.SakamotoApi.deleteProduct(productId, { storeId: storeId });
        }));
        products = products.map(function (product) {
          if (!deleteIds.includes(recordId(product))) return product;
          const nextBranchIds = productBranchIds(product).filter(function (id) {
            return Number(id) !== Number(storeId);
          });
          if (!nextBranchIds.length) return null;
          return Object.assign({}, product, {
            storeIds: nextBranchIds,
            store_ids: nextBranchIds,
            storeStocks: (product.storeStocks || product.store_stocks || []).filter(function (stock) {
              return Number(stock && (stock.storeId || stock.store_id)) !== Number(storeId);
            })
          });
        }).filter(function (product) {
          return product;
        });
        selectedIds = selectedIds.filter(function (id) {
          return !deleteIds.includes(id);
        });
        closeDeleteBarcodeModal();
        renderFilters();
        renderRows();
      } catch (error) {
        window.alert(error.message || "Unable to delete barcode records.");
      } finally {
        deleteSelectedButton.disabled = false;
        confirmDeleteBarcodesButton.disabled = false;
        confirmDeleteBarcodesButton.textContent = "Delete";
        updateDeleteSelectedButton();
      }
    }

    function downloadBarcodeImage(product) {
      if (!product) return;
      const barcode = barcodeValue(product);
      if (!barcode) return;
      ensureJsBarcode(function (error) {
        if (error) {
          window.alert(error.message || "Unable to load barcode renderer.");
          return;
        }
        try {
          const canvas = document.createElement("canvas");
          window.SakamotoBarcodeImageRenderer.render(canvas, barcodeImageDetails(product));
          downloadCanvasPng(canvas, barcodeImageFilename(product));
        } catch (renderError) {
          window.alert(renderError.message || "Unable to render barcode image.");
        }
      });
    }

    function barcodeImageFilename(product) {
      const base = String(product.name || barcodeValue(product) || "barcode")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      return (base || "barcode") + "-" + barcodeValue(product) + ".png";
    }

    function downloadCanvasPng(canvas, filename) {
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }

    function pdfCell(commands, value, column, y, size, font) {
      const textValue = truncatePdfText(value, Math.max(6, Math.floor(column.width / (size * 0.48))));
      if (column.align === "right") {
        pdfRightText(commands, textValue, column.x + column.width, y, size, font);
        return;
      }
      pdfText(commands, textValue, column.x, y, size, font);
    }

    function pdfText(commands, value, x, y, size, font) {
      commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + pdfEscape(value) + ") Tj ET");
    }

    function pdfRightText(commands, value, rightX, y, size, font) {
      const textValue = String(value || "");
      const estimatedWidth = textValue.length * size * 0.48;
      pdfText(commands, textValue, Math.max(36, rightX - estimatedWidth), y, size, font);
    }

    function pdfCenteredText(commands, value, centerX, y, size, font) {
      const textValue = String(value || "");
      const estimatedWidth = textValue.length * size * 0.48;
      pdfText(commands, textValue, centerX - estimatedWidth / 2, y, size, font);
    }

    function pdfLine(commands, x1, y1, x2, y2, width) {
      commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
    }

    function pdfRect(commands, x, y, width, height, lineWidth, fill) {
      commands.push((lineWidth || 0.5) + " w " + roundPdf(x) + " " + roundPdf(y) + " " + roundPdf(width) + " " + roundPdf(height) + " re " + (fill ? "f" : "S"));
    }

    function pdfFillRect(commands, x, y, width, height) {
      commands.push(roundPdf(x) + " " + roundPdf(y) + " " + roundPdf(width) + " " + roundPdf(height) + " re f");
    }

    function roundPdf(value) {
      return Math.round(Number(value) * 100) / 100;
    }

    function truncatePdfText(value, limit) {
      const textValue = String(value === undefined || value === null ? "" : value);
      if (textValue.length <= limit) return textValue;
      return textValue.slice(0, Math.max(0, limit - 3)) + "...";
    }

    function pdfEscape(value) {
      return String(value === undefined || value === null ? "" : value)
        .replace(/[^\x20-\x7E]/g, " ")
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
    }

    function minimalPdf(pageContents, options) {
      const width = options.width;
      const height = options.height;
      const objects = ["<< /Type /Catalog /Pages 2 0 R >>", null];
      const contentIds = [];
      const pageIds = [];
      pageContents.forEach(function (content) {
        const contentId = objects.length + 1;
        contentIds.push(contentId);
        objects.push("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
      });
      const fontRegularId = objects.length + 1;
      objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>");
      const fontBoldId = objects.length + 1;
      objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>");
      contentIds.forEach(function (contentId) {
        const pageId = objects.length + 1;
        pageIds.push(pageId);
        objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Resources << /Font << /F1 " + fontRegularId + " 0 R /F2 " + fontBoldId + " 0 R >> >> /Contents " + contentId + " 0 R >>");
      });
      objects[1] = "<< /Type /Pages /Kids [" + pageIds.map(function (id) { return id + " 0 R"; }).join(" ") + "] /Count " + pageIds.length + " >>";
      let pdf = "%PDF-1.4\n";
      const offsets = [];
      objects.forEach(function (object, index) {
        offsets.push(pdf.length);
        pdf += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
      });
      const xrefOffset = pdf.length;
      pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
      offsets.forEach(function (offset) {
        pdf += String(offset).padStart(10, "0") + " 00000 n \n";
      });
      pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
      return pdf;
    }

    function downloadFile(filename, content, type) {
      const blob = new Blob([content], { type: type });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }

    function ensureJsBarcode(callback) {
      if (window.JsBarcode) {
        callback();
        return;
      }
      const existing = document.querySelector("script[data-jsbarcode-library]");
      if (existing) {
        existing.addEventListener("load", function () { callback(); }, { once: true });
        existing.addEventListener("error", function () { callback(new Error("Barcode library failed to load.")); }, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = window.location.origin + "/assets/vendor/jsbarcode/JsBarcode.all.min.js";
      script.defer = true;
      script.dataset.jsbarcodeLibrary = "true";
      script.addEventListener("load", function () { callback(); }, { once: true });
      script.addEventListener("error", function () { callback(new Error("Barcode library failed to load.")); }, { once: true });
      document.head.appendChild(script);
    }

    function openGenerate(product, ids) {
      activeProduct = product;
      pendingGenerateIds = ids || (product ? [product.id] : []);
      generateMessage.textContent = pendingGenerateIds.length > 1
        ? "Generate unique barcodes for " + pendingGenerateIds.length + " selected products?"
        : "Generate a unique barcode for this product?";
      regenerateModal.classList.add("open");
      regenerateModal.hidden = false;
      regenerateModal.setAttribute("aria-hidden", "false");
    }

    function closeRegenerate() {
      pendingGenerateIds = [];
      regenerateModal.classList.remove("open");
      regenerateModal.hidden = true;
      regenerateModal.setAttribute("aria-hidden", "true");
    }

    function openSelectionWarning() {
      selectionWarningModal.classList.add("open");
      selectionWarningModal.hidden = false;
      selectionWarningModal.setAttribute("aria-hidden", "false");
    }

    function closeSelectionWarning() {
      selectionWarningModal.classList.remove("open");
      selectionWarningModal.hidden = true;
      selectionWarningModal.setAttribute("aria-hidden", "true");
    }

    async function generateBarcodes() {
      const ids = pendingGenerateIds.slice();
      if (!ids.length) return;
      confirmRegenerate.disabled = true;
      confirmRegenerate.textContent = ids.length > 1 ? "Generating..." : "Generating...";
      try {
        for (const id of ids) {
          const product = findProduct(id);
          if (!product) continue;
          if (barcodeValue(product)) continue;
          const payload = Object.assign({}, product, {
            barcode: "",
            autoGenerateBarcode: true,
            barcodeSource: "system_generated",
            barcodeGeneratedAt: ""
          });
          const result = await window.SakamotoApi.updateProduct(product.id, payload);
          const nextBarcode = result && result.barcode;
          if (!nextBarcode) throw new Error("Barcode was not returned after saving.");
          console.log("[Barcode Generator] Barcode saved", { productId: product.id, barcode: nextBarcode });
          console.log("[Barcode Generator] Product updated", { productId: product.id });
          console.log("[Barcode Generator] Barcode status updated", { productId: product.id, status: "Generated" });
          product.barcode = nextBarcode;
          product.barcodeSource = "system_generated";
          product.barcodeGeneratedAt = result.barcodeGeneratedAt || new Date().toISOString();
        }
        selectedIds = selectedIds.filter(function (id) {
          return !ids.includes(id);
        });
        closeRegenerate();
        renderFilters();
        renderRows();
      } catch (error) {
        window.alert(error.message || "Unable to generate barcode.");
      } finally {
        confirmRegenerate.disabled = false;
        confirmRegenerate.textContent = "Generate Barcode";
      }
    }

    async function loadData() {
      rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="8"><strong>Loading generated barcodes...</strong></td></tr>';
      try {
        const [result, storesResult] = await Promise.all([
          window.SakamotoApi.getProducts(),
          window.SakamotoApi.getStores ? window.SakamotoApi.getStores() : Promise.resolve({ branches: [] })
        ]);
        branches = (storesResult.stores || []).map(function (branch) {
          return { id: Number(branch.id), name: String(branch.name || "").trim() };
        }).filter(function (branch) {
          return Number.isInteger(branch.id) && branch.id > 0 && branch.name;
        });
        products = (result.products || [])
          .filter(function (product) {
            return isSystemGeneratedBarcode(product);
          })
          .map(function (product) {
            return Object.assign({}, product, { category: product.category || "No category" });
          });
        renderBranchFilter();
        renderFilters();
        renderRows();
      } catch (error) {
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="8"><strong>' + escapeHtml(error.message || "Unable to load barcode records.") + '</strong></td></tr>';
      }
    }

    [storeFilter, categoryFilter, searchInput, rowsSelect].forEach(function (control) {
      if (!control) return;
      control.addEventListener("input", function () {
        currentPage = 1;
        renderRows();
      });
      control.addEventListener("change", function () {
        currentPage = 1;
        renderRows();
      });
    });
    exportSelect.addEventListener("change", function () {
      runExport(exportSelect.value);
      exportSelect.value = "";
    });

    prevButton.addEventListener("click", function () {
      if (currentPage > 1) {
        currentPage -= 1;
        renderRows();
      }
    });
    nextButton.addEventListener("click", function () {
      const total = pageData().totalPages;
      if (currentPage < total) {
        currentPage += 1;
        renderRows();
      }
    });
    pageInput.addEventListener("change", function () {
      const next = Number(pageInput.value);
      const total = pageData().totalPages;
      currentPage = Number.isInteger(next) ? Math.min(Math.max(next, 1), total) : 1;
      renderRows();
    });
    rowsTarget.addEventListener("click", function (event) {
      const download = event.target.closest("[data-download-barcode]");
      if (download) {
        downloadBarcodeImage(findProduct(download.dataset.downloadBarcode));
      }
    });
    rowsTarget.addEventListener("change", function (event) {
      const checkbox = event.target.closest("[data-select-barcode]");
      if (!checkbox) return;
      const id = Number(checkbox.dataset.selectBarcode);
      if (!Number.isInteger(id)) return;
      if (checkbox.checked) {
        if (!selectedIds.includes(id)) selectedIds.push(id);
      } else {
        selectedIds = selectedIds.filter(function (selectedId) { return selectedId !== id; });
      }
      updateSelectAllState(filteredProducts());
    });
    selectAllCheckbox.addEventListener("change", function () {
      setAllVisibleSelected(selectAllCheckbox.checked);
    });
    bulkGenerateButton.addEventListener("click", function () {
      window.location.href = page.classList.contains("manager-page") ? "barcode-creation.html" : "barcode-creation.html";
    });
    page.querySelector("[data-cancel-regenerate]").addEventListener("click", closeRegenerate);
    page.querySelector("[data-close-selection-warning]").addEventListener("click", closeSelectionWarning);
    page.querySelector("[data-cancel-label-print]").addEventListener("click", closeLabelPrintModal);
    page.querySelector("[data-cancel-delete-barcodes]").addEventListener("click", closeDeleteBarcodeModal);
    generateLabelPdfButton.addEventListener("click", generateLabelPdfFromModal);
    deleteSelectedButton.addEventListener("click", openDeleteBarcodeModal);
    confirmDeleteBarcodesButton.addEventListener("click", deleteSelectedBarcodeRecords);
    confirmRegenerate.addEventListener("click", generateBarcodes);
    regenerateModal.addEventListener("click", function (event) {
      if (event.target === regenerateModal) closeRegenerate();
    });
    selectionWarningModal.addEventListener("click", function (event) {
      if (event.target === selectionWarningModal) closeSelectionWarning();
    });
    labelPrintModal.addEventListener("click", function (event) {
      if (event.target === labelPrintModal) closeLabelPrintModal();
    });
    deleteBarcodeModal.addEventListener("click", function (event) {
      if (event.target === deleteBarcodeModal) closeDeleteBarcodeModal();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeRegenerate();
        closeSelectionWarning();
        closeLabelPrintModal();
        closeDeleteBarcodeModal();
      }
    });

    loadData();
  });

  function injectStyles() {
    if (document.getElementById("barcode-management-styles")) return;
    const style = document.createElement("style");
    style.id = "barcode-management-styles";
    style.textContent = `
      .barcode-page{display:grid;gap:18px;max-width:100%;min-width:0;overflow-x:hidden}
      .history-filters,.page-toolbar,.filter-group,.barcode-filters,.panel-header,.table-header-actions,.table-footer,.pager,.table-settings,.confirm-actions{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
      .history-filters,.page-toolbar,.panel-header,.table-footer{justify-content:space-between}
      .filter-group{flex:1 1 auto}
      .barcode-filters{gap:10px}
      .filter-control,.export-select{min-height:42px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:inline-flex;align-items:center;gap:10px;padding:0 13px;font:inherit;font-size:.9rem;font-weight:700;box-shadow:0 1px 2px rgba(17,24,39,.04)}
      .filter-select{border:0;background:transparent;color:#20242a;font:inherit;font-weight:800;outline:none;cursor:pointer}
      .search-field{min-height:42px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:flex;align-items:center;gap:10px;min-width:260px;padding:0 13px;box-sizing:border-box;flex-wrap:nowrap}
      .search-field input{width:210px;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-weight:700;line-height:1.2}
      .primary-button,.secondary-button,.danger-button{min-height:40px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:inline-flex;align-items:center;justify-content:center;gap:9px;cursor:pointer;font:inherit;font-size:.88rem;font-weight:750;padding:0 14px}
      .primary-button{background:#20242a;border-color:#20242a;color:#fff}.danger-button{border-color:#9b1c1c;color:#9b1c1c}
      svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;color:currentColor;flex:0 0 auto}
      .search-field svg{color:#717680}
      .panel,.table-panel,.confirm-modal{background:#fff;border:1px solid #dde1e6;border-radius:6px;box-shadow:0 1px 3px rgba(17,24,39,.08);min-width:0;max-width:100%;box-sizing:border-box}
      .panel-header{min-height:58px;border-bottom:1px solid #dde1e6;padding:0 18px}
      .panel-header h2{margin:0;color:#111827;font-size:1rem;font-weight:700}
      .table-header-actions{justify-content:flex-end;flex:1 1 460px;margin-left:auto;min-width:0}
      .table-wrap{width:100%;overflow:auto;max-height:540px}
      .barcode-table{width:100%;min-width:1080px;border-collapse:collapse}.barcode-table th,.barcode-table td{border-bottom:1px solid #edf0f3;padding:15px 18px;white-space:nowrap;text-align:left}.barcode-table th{position:sticky;top:0;z-index:2;background:#fff;color:#4b5563;font-size:.82rem;font-weight:800}.barcode-table td{color:#111827;font-size:.92rem;font-weight:650}.barcode-table input[type=checkbox]{width:17px;height:17px;accent-color:#20242a}
      .product-cell strong{font-weight:400}.row-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.text-button{border:0;background:transparent;color:#20242a;font:inherit;font-size:.86rem;font-weight:800;cursor:pointer;padding:0}.text-button:hover{text-decoration:underline}
      .status-badge{display:inline-flex;align-items:center;min-height:24px;border-radius:999px;background:#fef3c7;color:#92400e;padding:0 10px;font-size:.78rem;font-weight:800}
      .status-badge.generated{background:#dcfce7;color:#166534}.barcode-number-cell{font-family:Consolas,Monaco,monospace;font-weight:400}.muted-action{color:#98a2b3;font-weight:700}
      .table-footer{min-height:60px;padding:12px 18px;color:#20242a;font-size:.88rem;font-weight:800}.pager,.table-settings{gap:10px}.pager button,.rows-select,.small-input{height:34px;border:1px solid #d8dde3;border-radius:7px;background:#fff;color:#20242a;font:inherit;padding:0 10px}.pager button:disabled{opacity:.55}.small-input{width:46px;text-align:center}.empty-row td{color:#6b7280;text-align:center;white-space:normal}
      .empty-state{display:grid;gap:6px;justify-items:center;padding:12px 10px;color:#667085;text-align:center}.empty-state strong{color:#111827;font-size:.92rem;font-weight:750}.empty-state span{font-size:.86rem;font-weight:600}
      .confirm-modal-backdrop{position:fixed;inset:0;z-index:15000;display:grid;place-items:center;padding:24px;background:rgba(17,24,39,.42);visibility:hidden;opacity:0;pointer-events:none;transition:opacity 120ms ease}.confirm-modal-backdrop.open{visibility:visible;opacity:1;pointer-events:auto}
      .confirm-modal{width:min(460px,100%);max-height:calc(100vh - 48px);overflow:auto;display:grid;gap:14px;padding:18px}.confirm-modal h2{margin:0;color:#111827;font-size:1rem;font-weight:750}.confirm-modal p{margin:0;color:#475467;font-size:.9rem;line-height:1.5}.confirm-actions{justify-content:flex-end}
      .label-print-modal{width:min(420px,100%)}
      .label-print-summary{display:grid;gap:10px;color:#222;font-size:.9rem}
      .label-print-details{display:grid;gap:10px;margin:0}
      .label-print-details div{display:grid;gap:4px}
      .label-print-details dt{color:#444;font-size:.84rem;font-weight:700}
      .label-print-details dd{margin:0;color:#111;font-size:.96rem;font-weight:700;overflow-wrap:anywhere}
      .label-print-field{display:grid;gap:6px;color:#222;font-size:.88rem;font-weight:700}
      .label-print-field input{height:36px;border:1px solid #bbb;border-radius:2px;background:#fff;color:#111;font:inherit;font-weight:700;padding:0 10px}
      .owner-page .barcode-page,
      .manager-page .barcode-page{gap:18px!important;font-family:Arial,Helvetica,sans-serif!important}
      .owner-page .barcode-page :is(.history-filters,.page-toolbar),
      .manager-page .barcode-page :is(.history-filters,.page-toolbar),
      .owner-page .barcode-page .filter-group,
      .manager-page .barcode-page .filter-group,
      .owner-page .barcode-page .panel-header,
      .manager-page .barcode-page .panel-header,
      .owner-page .barcode-page .table-header-actions,
      .manager-page .barcode-page .table-header-actions,
      .owner-page .barcode-page .table-footer,
      .manager-page .barcode-page .table-footer,
      .owner-page .barcode-page .pager,
      .manager-page .barcode-page .pager,
      .owner-page .barcode-page .table-settings,
      .manager-page .barcode-page .table-settings,
      .owner-page .barcode-page .confirm-actions,
      .manager-page .barcode-page .confirm-actions{display:flex!important;align-items:center!important;gap:8px!important;flex-wrap:wrap!important}
      .owner-page .barcode-page .filter-group,
      .manager-page .barcode-page .filter-group{flex-wrap:nowrap!important;flex:1 1 720px!important;width:auto!important}
      .owner-page .barcode-page .barcode-filters,
      .manager-page .barcode-page .barcode-filters,
      .owner-page .barcode-page .table-header-actions,
      .manager-page .barcode-page .table-header-actions{gap:10px!important}
      .owner-page .barcode-page .table-header-actions,
      .manager-page .barcode-page .table-header-actions{justify-content:flex-end!important;flex:1 1 460px!important;margin-left:auto!important;min-width:0!important}
      .owner-page .barcode-page .panel,
      .manager-page .barcode-page .panel,
      .owner-page .barcode-page .confirm-modal,
      .manager-page .barcode-page .confirm-modal{border:1px solid #ccc!important;border-radius:2px!important;box-shadow:none!important;background:#fff!important}
      .owner-page .barcode-page .panel-header,
      .manager-page .barcode-page .panel-header{justify-content:space-between!important;min-height:58px!important;align-items:center!important;gap:12px!important;padding:10px 12px!important;border-bottom:1px solid #ddd!important}
      .owner-page .barcode-page .panel-header h2,
      .manager-page .barcode-page .panel-header h2{color:#222!important;font-size:.98rem!important;font-weight:700!important}
      .owner-page .barcode-page .filter-control,
      .owner-page .barcode-page .export-select,
      .owner-page .barcode-page .rows-select,
      .manager-page .barcode-page .filter-control,
      .manager-page .barcode-page .export-select,
      .manager-page .barcode-page .rows-select{min-height:38px!important;height:38px!important;border:1px solid #d8dde3!important;border-radius:6px!important;background:#fff!important;color:#20242a!important;font:inherit!important;font-size:.88rem!important;font-weight:700!important;padding:0 12px!important;box-shadow:none!important}
      .owner-page .barcode-page .filter-control,
      .manager-page .barcode-page .filter-control{display:inline-flex!important;align-items:center!important;gap:9px!important;flex:0 0 auto!important;width:auto!important;min-width:0!important;max-width:none!important}
      .owner-page .barcode-page .filter-control select,
      .manager-page .barcode-page .filter-control select{flex:1 1 auto!important;min-width:0!important;width:auto!important;height:36px!important;border:0!important;outline:0!important;background:transparent!important;color:#20242a!important;font:inherit!important;font-size:.88rem!important;font-weight:700!important;padding-right:18px!important;box-shadow:none!important}
      .owner-page .barcode-page .table-wrap,
      .manager-page .barcode-page .table-wrap{max-height:540px!important;padding-bottom:0!important;scrollbar-width:auto!important}
      .owner-page .barcode-page .barcode-table,
      .manager-page .barcode-page .barcode-table{min-width:1080px!important}
      .owner-page .barcode-page .barcode-table th,
      .owner-page .barcode-page .barcode-table td,
      .manager-page .barcode-page .barcode-table th,
      .manager-page .barcode-page .barcode-table td{padding:10px 12px!important;border-bottom:1px solid #ddd!important;font-size:.86rem!important;font-weight:400!important;color:#222!important}
      .owner-page .barcode-page .barcode-table th,
      .manager-page .barcode-page .barcode-table th{background:#eee!important;font-weight:700!important}
      .owner-page .barcode-page .primary-button,
      .manager-page .barcode-page .primary-button,
      .owner-page .barcode-page .secondary-button,
      .manager-page .barcode-page .secondary-button,
      .owner-page .barcode-page .danger-button,
      .manager-page .barcode-page .danger-button{min-height:34px!important;border-radius:2px!important;box-shadow:none!important;padding:0 10px!important;font-size:.86rem!important;font-weight:600!important;transition:none!important}
      .owner-page .barcode-page .add-po-button,
      .owner-page .barcode-page .add-po-button.system-add-button,
      .manager-page .barcode-page .add-po-button,
      .manager-page .barcode-page .add-po-button.system-add-button{min-height:32px!important;height:32px!important;margin:0!important;padding:0 10px!important;gap:8px!important;border-radius:6px!important;font:inherit!important;font-size:.78rem!important;font-weight:400!important;line-height:1!important;letter-spacing:0!important;white-space:nowrap!important}
      .owner-page .barcode-page .add-po-button:hover,
      .manager-page .barcode-page .add-po-button:hover{background:#111827!important;border-color:#111827!important;color:#fff!important}
      .owner-page .barcode-page .primary-button,
      .manager-page .barcode-page .primary-button{border-color:#333!important;background:#333!important;color:#fff!important}
      .owner-page .barcode-page .secondary-button,
      .manager-page .barcode-page .secondary-button{border:1px solid #bbb!important;background:#f5f5f5!important;color:#222!important}
      .owner-page .barcode-page .danger-button,
      .manager-page .barcode-page .danger-button{border-color:#9b1c1c!important;background:#fff!important;color:#9b1c1c!important}
      .owner-page .barcode-page .search-field,
      .manager-page .barcode-page .search-field{min-height:38px!important;height:38px!important;margin:0!important;flex:1 1 260px!important;max-width:320px!important;min-width:220px!important;display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;gap:9px!important;padding:0 12px!important;border:1px solid #d8dde3!important;border-radius:6px!important;background:#fff!important;color:#20242a!important;box-shadow:none!important;cursor:text!important}
      .owner-page .barcode-page .search-field:hover,
      .manager-page .barcode-page .search-field:hover{border-color:#c9d0d8!important;background:#fff!important}
      .owner-page .barcode-page .search-field:focus-within,
      .manager-page .barcode-page .search-field:focus-within{border-color:#555!important;outline:2px solid #ddd!important;outline-offset:2px!important;background:#fff!important}
      .owner-page .barcode-page .search-field svg,
      .manager-page .barcode-page .search-field svg{width:18px!important;height:18px!important;flex:0 0 18px!important;color:#667085!important;stroke:currentColor!important}
      .owner-page .barcode-page .search-field input,
      .manager-page .barcode-page .search-field input{width:100%!important;min-width:0!important;height:36px!important;min-height:0!important;padding:0!important;border:0!important;border-radius:0!important;outline:0!important;background:transparent!important;color:#111827!important;font:inherit!important;font-size:.88rem!important;font-weight:600!important;line-height:1.2!important;box-shadow:none!important}
      .owner-page .barcode-page .table-footer,
      .manager-page .barcode-page .table-footer{min-height:0!important;padding:10px 12px!important;font-size:.84rem!important;font-weight:400!important}
      .owner-page .barcode-page .pager button,
      .manager-page .barcode-page .pager button,
      .owner-page .barcode-page .rows-select,
      .manager-page .barcode-page .rows-select,
      .owner-page .barcode-page .small-input,
      .manager-page .barcode-page .small-input{border:1px solid #bbb!important;border-radius:2px!important;box-shadow:none!important}
      @media (max-width:960px){.owner-page .barcode-page .history-filters,.manager-page .barcode-page .history-filters{align-items:flex-start!important;flex-direction:column!important}.owner-page .barcode-page .filter-group,.owner-page .barcode-page .table-header-actions,.manager-page .barcode-page .filter-group,.manager-page .barcode-page .table-header-actions{width:100%!important}}
      @media (max-width:900px){.owner-page .barcode-page .table-header-actions,.manager-page .barcode-page .table-header-actions{width:100%!important;justify-content:flex-start!important}.owner-page .barcode-page .search-field,.manager-page .barcode-page .search-field{width:100%!important;min-width:0!important;flex:0 0 auto!important}.owner-page .barcode-page .search-field input,.manager-page .barcode-page .search-field input{width:100%!important;min-width:0!important;flex:1 1 auto!important}}
      @media (min-width:1440px){.owner-page .barcode-page,.manager-page .barcode-page{width:100%!important}.owner-page .barcode-page .barcode-table,.manager-page .barcode-page .barcode-table{min-width:1120px!important}.owner-page .barcode-page .table-wrap,.manager-page .barcode-page .table-wrap{max-height:calc(100vh - 250px)!important}}
      @media (max-width:760px){.history-filters,.panel-header,.table-header-actions,.table-footer,.confirm-actions{align-items:stretch;flex-direction:column}.filter-group,.search-field,.search-field input,.primary-button,.secondary-button,.danger-button{width:100%}.barcode-table{min-width:980px}}
      .owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host,
      .manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex-direction:row!important;flex-wrap:wrap!important;gap:12px!important;width:100%!important;padding-top:8px!important}
      .owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host>.filter-group,
      .manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host>.filter-group{flex:1 1 auto!important;min-width:0!important;width:auto!important}
      .owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host>.owner-user-card,
      .manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host>.manager-user-card{align-self:center!important;flex:0 0 auto!important;margin-left:auto!important;margin-right:0!important;margin-bottom:0!important}
      @media (min-width:961px){
        .owner-page.owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host,
        .manager-page.manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host{align-items:center!important;display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;justify-content:flex-start!important;width:100%!important}
        .owner-page.owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host>.filter-group,
        .manager-page.manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host>.filter-group{flex:1 1 auto!important;min-width:0!important;order:0!important;width:auto!important}
        .owner-page.owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host>.owner-notification-shell,
        .manager-page.manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host>.manager-notification-shell{align-self:center!important;flex:0 0 auto!important;margin-left:auto!important;margin-right:0!important;order:1!important}
        .owner-page.owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host>.owner-user-card,
        .manager-page.manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host>.manager-user-card{align-self:center!important;flex:0 0 auto!important;margin-left:0!important;margin-right:0!important;order:2!important}
      }
      .owner-page .barcode-page .filter-control.system-select-control,
      .manager-page .barcode-page .filter-control.system-select-control{position:relative!important;overflow:visible!important;display:inline-flex!important;align-items:center!important;min-height:38px!important;height:38px!important}
      .owner-page .barcode-page .filter-control.system-select-control>.system-select-button,
      .manager-page .barcode-page .filter-control.system-select-control>.system-select-button{height:36px!important;min-height:36px!important;max-width:100%!important;overflow:hidden!important;text-overflow:ellipsis!important}
      @media (min-width:761px){
        .owner-page .barcode-page .barcode-filters>.system-export-wrapper,
        .manager-page .barcode-page .barcode-filters>.system-export-wrapper{width:92px!important;min-width:92px!important;max-width:92px!important;flex:0 0 92px!important}
        .owner-page .barcode-page .barcode-filters>.system-export-wrapper>.system-select-button,
        .manager-page .barcode-page .barcode-filters>.system-export-wrapper>.system-select-button{box-sizing:border-box!important;width:92px!important;min-width:92px!important;max-width:92px!important;padding:0 30px 0 14px!important;justify-content:flex-start!important}
        .owner-page .barcode-page .barcode-filters>.system-export-wrapper>.system-select-button::after,
        .manager-page .barcode-page .barcode-filters>.system-export-wrapper>.system-select-button::after{right:11px!important}
      }
      .owner-page .barcode-page .filter-control.system-select-control>.system-select-menu,
      .manager-page .barcode-page .filter-control.system-select-control>.system-select-menu{top:calc(100% + 4px)!important;left:-1px!important;width:calc(100% + 2px)!important;min-width:calc(100% + 2px)!important;max-width:calc(100% + 2px)!important;max-height:min(320px,calc(100vh - 160px))!important;overflow-x:hidden!important;overflow-y:auto!important}
      @media (max-width:960px){.owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host,.manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host{align-items:center!important;flex-direction:row!important}.owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host>.filter-group,.manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host>.filter-group{order:2!important;flex:1 0 100%!important;width:100%!important}.owner-page .barcode-page .barcode-filters-bar.owner-profile-toolbar-host>.owner-user-card,.manager-page .barcode-page .barcode-filters-bar.manager-profile-toolbar-host>.manager-user-card{order:1!important;margin-left:auto!important}}
      .owner-page .barcode-page,
      .manager-page .barcode-page{display:grid!important;gap:14px!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow:visible!important}
      .owner-page .barcode-page .table-panel,
      .manager-page .barcode-page .table-panel{width:100%!important;max-width:100%!important;min-width:0!important;border:1px solid #dde1e6!important;border-radius:4px!important;background:#fff!important;box-shadow:0 2px 8px rgba(17,24,39,.05)!important;overflow:hidden!important}
      .owner-page .barcode-page .table-header,
      .manager-page .barcode-page .table-header{min-height:58px!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important;padding:8px 16px!important;border-bottom:1px solid #dde1e6!important;background:#FFF1F3!important;flex-wrap:nowrap!important}
      .owner-page .barcode-page .table-title-group,
      .manager-page .barcode-page .table-title-group{display:grid!important;gap:4px!important;min-width:0!important;flex:0 1 auto!important}
      .owner-page .barcode-page .table-header h1,
      .manager-page .barcode-page .table-header h1{margin:0!important;color:#111827!important;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;font-size:.95rem!important;font-weight:700!important;letter-spacing:0!important;line-height:1.2!important}
      .owner-page .barcode-page .table-count,
      .manager-page .barcode-page .table-count{color:#717680!important;font-size:.82rem!important;font-weight:600!important}
      .owner-page .barcode-page .table-header-actions,
      .manager-page .barcode-page .table-header-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;gap:10px!important;min-width:0!important;flex:0 1 auto!important;margin-left:auto!important;flex-wrap:nowrap!important}
      .owner-page .barcode-page .table-header-actions .search-field,
      .manager-page .barcode-page .table-header-actions .search-field{width:min(300px,32vw)!important;min-width:240px!important;max-width:300px!important;flex:0 1 300px!important;margin:0!important}
      .owner-page .barcode-page .table-header-actions .add-po-button,
      .owner-page .barcode-page .table-header-actions .delete-selected-button,
      .manager-page .barcode-page .table-header-actions .add-po-button,
      .manager-page .barcode-page .table-header-actions .delete-selected-button{flex:0 0 auto!important;margin:0!important}
      .owner-page .barcode-page .table-wrap,
      .manager-page .barcode-page .table-wrap{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;max-height:560px!important;padding-bottom:6px!important;overflow-x:auto!important;overflow-y:auto!important;scrollbar-width:thin!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-x:contain!important}
      .owner-page .barcode-page .barcode-table,
      .manager-page .barcode-page .barcode-table{display:table!important;width:max-content!important;min-width:1080px!important;border-collapse:collapse!important;table-layout:auto!important}
      .owner-page .barcode-page .barcode-table thead,
      .manager-page .barcode-page .barcode-table thead{display:table-header-group!important}
      .owner-page .barcode-page .barcode-table tbody,
      .manager-page .barcode-page .barcode-table tbody{display:table-row-group!important}
      .owner-page .barcode-page .barcode-table tr,
      .manager-page .barcode-page .barcode-table tr{display:table-row!important;border:0!important;padding:0!important;box-shadow:none!important}
      .owner-page .barcode-page .barcode-table th,
      .owner-page .barcode-page .barcode-table td,
      .manager-page .barcode-page .barcode-table th,
      .manager-page .barcode-page .barcode-table td{display:table-cell!important;min-height:0!important;border-bottom:1px solid #edf0f3!important;padding:11px 12px!important;color:#111827!important;font-size:.92rem!important;font-weight:400!important;line-height:1.35!important;text-align:left!important;white-space:nowrap!important;vertical-align:middle!important}
      .owner-page .barcode-page .barcode-table th,
      .manager-page .barcode-page .barcode-table th{position:sticky!important;top:0!important;z-index:100!important;padding:8px 12px!important;background:#FFF1F3!important;color:#4b5563!important;font-size:.82rem!important;font-weight:800!important}
      .owner-page .barcode-page .barcode-table td::before,
      .manager-page .barcode-page .barcode-table td::before{content:none!important;display:none!important}
      .owner-page .barcode-page .barcode-table th:first-child,
      .owner-page .barcode-page .barcode-table td:first-child,
      .manager-page .barcode-page .barcode-table th:first-child,
      .manager-page .barcode-page .barcode-table td:first-child{width:52px!important;text-align:center!important}
      .owner-page .barcode-page .barcode-table th:nth-child(n+5),
      .owner-page .barcode-page .barcode-table td:nth-child(n+5),
      .manager-page .barcode-page .barcode-table th:nth-child(n+5),
      .manager-page .barcode-page .barcode-table td:nth-child(n+5){text-align:center!important}
      .owner-page .barcode-page .table-footer,
      .manager-page .barcode-page .table-footer{min-height:55px!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px 14px!important;padding:8px 16px!important;border-top:0!important;background:#fff!important;flex-wrap:wrap!important}
      .owner-page .barcode-page :where(.pager,.table-settings),
      .manager-page .barcode-page :where(.pager,.table-settings){min-height:32px!important;display:flex!important;align-items:center!important;gap:8px!important;color:#20242a!important;font-size:.88rem!important;font-weight:700!important;flex-wrap:wrap!important}
      @media (min-width:761px){
        .owner-page .barcode-page .table-wrap,
        .manager-page .barcode-page .table-wrap{overflow-x:auto!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important}
        .owner-page .barcode-page .barcode-table,
        .manager-page .barcode-page .barcode-table{width:max-content!important;max-width:none!important;min-width:980px!important;table-layout:auto!important}
        .owner-page .barcode-page .barcode-table th,
        .owner-page .barcode-page .barcode-table td,
        .manager-page .barcode-page .barcode-table th,
        .manager-page .barcode-page .barcode-table td{overflow:hidden!important;text-overflow:ellipsis!important}
        .owner-page .barcode-page .barcode-table th:first-child,
        .owner-page .barcode-page .barcode-table td:first-child,
        .manager-page .barcode-page .barcode-table th:first-child,
        .manager-page .barcode-page .barcode-table td:first-child{width:48px!important}
        .owner-page .barcode-page .barcode-table th:nth-child(2),
        .owner-page .barcode-page .barcode-table td:nth-child(2),
        .manager-page .barcode-page .barcode-table th:nth-child(2),
        .manager-page .barcode-page .barcode-table td:nth-child(2){width:22%!important}
        .owner-page .barcode-page .barcode-table th:nth-child(3),
        .owner-page .barcode-page .barcode-table td:nth-child(3),
        .manager-page .barcode-page .barcode-table th:nth-child(3),
        .manager-page .barcode-page .barcode-table td:nth-child(3){width:17%!important}
        .owner-page .barcode-page .barcode-table th:nth-child(4),
        .owner-page .barcode-page .barcode-table td:nth-child(4),
        .manager-page .barcode-page .barcode-table th:nth-child(4),
        .manager-page .barcode-page .barcode-table td:nth-child(4){width:13%!important}
        .owner-page .barcode-page .barcode-table th:nth-child(5),
        .owner-page .barcode-page .barcode-table td:nth-child(5),
        .manager-page .barcode-page .barcode-table th:nth-child(5),
        .manager-page .barcode-page .barcode-table td:nth-child(5){width:9%!important}
        .owner-page .barcode-page .barcode-table th:nth-child(6),
        .owner-page .barcode-page .barcode-table td:nth-child(6),
        .manager-page .barcode-page .barcode-table th:nth-child(6),
        .manager-page .barcode-page .barcode-table td:nth-child(6){width:14%!important}
        .owner-page .barcode-page .barcode-table th:nth-child(7),
        .owner-page .barcode-page .barcode-table td:nth-child(7),
        .manager-page .barcode-page .barcode-table th:nth-child(7),
        .manager-page .barcode-page .barcode-table td:nth-child(7){width:12%!important}
        .owner-page .barcode-page .barcode-table th:nth-child(8),
        .owner-page .barcode-page .barcode-table td:nth-child(8),
        .manager-page .barcode-page .barcode-table th:nth-child(8),
        .manager-page .barcode-page .barcode-table td:nth-child(8){width:118px!important}
        .owner-page .barcode-page .row-actions,
        .manager-page .barcode-page .row-actions{justify-content:center!important;flex-wrap:nowrap!important}
        .owner-page .barcode-page .text-button,
        .manager-page .barcode-page .text-button{white-space:nowrap!important}
      }
      @media (min-width:901px){
        .owner-page .barcode-page .barcode-table,
        .manager-page .barcode-page .barcode-table{width:100%!important;max-width:100%!important;min-width:1080px!important;table-layout:fixed!important}
      }
      @media (max-width:760px){
        .owner-page .barcode-page,
        .manager-page .barcode-page{display:flex!important;flex-direction:column!important;gap:12px!important;align-items:stretch!important;justify-content:flex-start!important}
        .owner-page .barcode-page .barcode-filters-bar,
        .manager-page .barcode-page .barcode-filters-bar{display:flex!important;align-items:stretch!important;justify-content:flex-start!important;flex:0 0 auto!important;min-height:0!important;height:auto!important;margin:0!important;padding:0!important;gap:0!important}
        .owner-page .barcode-page .barcode-filters,
        .manager-page .barcode-page .barcode-filters{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;align-items:stretch!important;justify-content:stretch!important;gap:8px!important;width:100%!important;max-width:calc(100vw - 28px)!important;min-width:0!important;flex:0 0 auto!important;margin:0!important;overflow:visible!important}
        .owner-page .barcode-page .barcode-filters > *,
        .manager-page .barcode-page .barcode-filters > *,
        .owner-page .barcode-page .barcode-filters .filter-control,
        .manager-page .barcode-page .barcode-filters .filter-control,
        .owner-page .barcode-page .barcode-filters .system-select-control,
        .manager-page .barcode-page .barcode-filters .system-select-control,
        .owner-page .barcode-page .barcode-filters .system-export-wrapper,
        .manager-page .barcode-page .barcode-filters .system-export-wrapper,
        .owner-page .barcode-page .barcode-filters .export-select,
        .manager-page .barcode-page .barcode-filters .export-select{width:100%!important;min-width:0!important;max-width:calc(100vw - 28px)!important;box-sizing:border-box!important;flex:0 0 auto!important;margin:0!important}
        .owner-page .barcode-page .barcode-filters > .filter-control,
        .manager-page .barcode-page .barcode-filters > .filter-control,
        .owner-page .barcode-page .barcode-filters > .system-export-wrapper,
        .manager-page .barcode-page .barcode-filters > .system-export-wrapper{position:relative!important}
        .owner-page .barcode-page .barcode-filters > .filter-control::before,
        .owner-page .barcode-page .barcode-filters > .filter-control::after,
        .manager-page .barcode-page .barcode-filters > .filter-control::before,
        .manager-page .barcode-page .barcode-filters > .filter-control::after,
        .owner-page .barcode-page .barcode-filters > .system-export-wrapper::before,
        .owner-page .barcode-page .barcode-filters > .system-export-wrapper::after,
        .manager-page .barcode-page .barcode-filters > .system-export-wrapper::before,
        .manager-page .barcode-page .barcode-filters > .system-export-wrapper::after{content:none!important;display:none!important}
        .owner-page .barcode-page .barcode-filters .system-select-button,
        .manager-page .barcode-page .barcode-filters .system-select-button{width:100%!important;min-width:0!important;justify-content:space-between!important;text-align:left!important}
        .owner-page .barcode-page .barcode-filters .filter-select,
        .manager-page .barcode-page .barcode-filters .filter-select,
        .owner-page .barcode-page .barcode-filters .export-select,
        .manager-page .barcode-page .barcode-filters .export-select{padding-right:38px!important;background-image:linear-gradient(45deg,transparent 50%,#20242a 50%),linear-gradient(135deg,#20242a 50%,transparent 50%)!important;background-position:calc(100% - 20px) 16px,calc(100% - 14px) 16px!important;background-size:6px 6px,6px 6px!important;background-repeat:no-repeat!important;appearance:none!important;-webkit-appearance:none!important}
        .owner-page .barcode-page .barcode-filters .system-select-control>.system-select-button,
        .manager-page .barcode-page .barcode-filters .system-select-control>.system-select-button,
        .owner-page .barcode-page .barcode-filters .system-export-wrapper>.system-select-button,
        .manager-page .barcode-page .barcode-filters .system-export-wrapper>.system-select-button{padding-right:38px!important;background-image:none!important;appearance:none!important;-webkit-appearance:none!important}
        .owner-page .barcode-page .barcode-filters .system-select-native,
        .manager-page .barcode-page .barcode-filters .system-select-native{background-image:none!important}
        .owner-page .barcode-page .barcode-filters .system-export-wrapper .system-select-button::after,
        .manager-page .barcode-page .barcode-filters .system-export-wrapper .system-select-button::after{right:16px!important}
        .owner-page .barcode-page .barcode-filters .system-select-menu,
        .manager-page .barcode-page .barcode-filters .system-select-menu{width:calc(100% + 2px)!important;min-width:calc(100% + 2px)!important;max-width:calc(100% + 2px)!important}
        .owner-page .barcode-page .table-header,
        .manager-page .barcode-page .table-header{display:grid!important;grid-template-columns:minmax(0,1fr) 88px!important;grid-template-areas:"title export" "actions actions"!important;align-items:center!important;gap:10px 8px!important;padding:12px!important}
        .owner-page .barcode-page .table-title-group,
        .manager-page .barcode-page .table-title-group{grid-area:title!important;align-self:center!important;width:100%!important;max-width:100%!important;min-width:0!important;justify-items:start!important;text-align:left!important}
        .owner-page .barcode-page .table-title-group h1,
        .manager-page .barcode-page .table-title-group h1,
        .owner-page .barcode-page .table-title-group .table-count,
        .manager-page .barcode-page .table-title-group .table-count{text-align:left!important}
        .owner-page .barcode-page .table-header > .export-select,
        .owner-page .barcode-page .table-header > .system-export-wrapper,
        .manager-page .barcode-page .table-header > .export-select,
        .manager-page .barcode-page .table-header > .system-export-wrapper{grid-area:export!important;justify-self:end!important;align-self:center!important;width:88px!important;min-width:88px!important;max-width:88px!important;margin:0!important}
        .owner-page .barcode-page .table-header > .export-select,
        .owner-page .barcode-page .table-header > .system-export-wrapper > .system-select-button,
        .manager-page .barcode-page .table-header > .export-select,
        .manager-page .barcode-page .table-header > .system-export-wrapper > .system-select-button{box-sizing:border-box!important;width:88px!important;min-width:88px!important;max-width:88px!important;height:34px!important;min-height:34px!important;padding:0 24px 0 10px!important;font-size:.74rem!important}
        .owner-page .barcode-page .table-header > .system-export-wrapper > .system-select-button::after,
        .manager-page .barcode-page .table-header > .system-export-wrapper > .system-select-button::after{right:10px!important;width:6px!important;height:6px!important}
        .owner-page .barcode-page .table-header-actions,
        .manager-page .barcode-page .table-header-actions{grid-area:actions!important;display:flex!important;align-items:stretch!important;flex-direction:column!important;width:100%!important;margin-left:0!important;gap:10px!important;flex-wrap:nowrap!important}
        .owner-page .barcode-page .table-header-actions .search-field,
        .manager-page .barcode-page .table-header-actions .search-field{width:100%!important;min-width:0!important;max-width:none!important;flex:0 0 auto!important;order:1!important}
        .owner-page .barcode-page .table-header-actions .add-po-button,
        .manager-page .barcode-page .table-header-actions .add-po-button{width:100%!important;order:2!important}
        .owner-page .barcode-page .table-header-actions .delete-selected-button,
        .manager-page .barcode-page .table-header-actions .delete-selected-button{width:100%!important;order:3!important}
        .owner-page .barcode-page .table-wrap,
        .manager-page .barcode-page .table-wrap{overflow-x:auto!important;overflow-y:auto!important;max-height:560px!important}
        .owner-page .barcode-page .table-footer,
        .manager-page .barcode-page .table-footer,
        .owner-page .barcode-page .confirm-actions,
        .manager-page .barcode-page .confirm-actions{align-items:stretch!important;flex-direction:column!important}
        .owner-page .barcode-page :where(.pager,.table-settings),
        .manager-page .barcode-page :where(.pager,.table-settings){width:100%!important;justify-content:flex-start!important}
      }
      @media (max-width:520px){
        .owner-page .barcode-page .barcode-filters,
        .manager-page .barcode-page .barcode-filters{grid-template-columns:1fr!important;width:calc(100vw - 28px)!important;max-width:calc(100vw - 28px)!important}
        .owner-page .barcode-page .barcode-filters > *,
        .manager-page .barcode-page .barcode-filters > *,
        .owner-page .barcode-page .barcode-filters .filter-control,
        .manager-page .barcode-page .barcode-filters .filter-control,
        .owner-page .barcode-page .barcode-filters .system-select-control,
        .manager-page .barcode-page .barcode-filters .system-select-control,
        .owner-page .barcode-page .barcode-filters .system-export-wrapper,
        .manager-page .barcode-page .barcode-filters .system-export-wrapper,
        .owner-page .barcode-page .barcode-filters .export-select,
        .manager-page .barcode-page .barcode-filters .export-select{width:calc(100vw - 28px)!important;max-width:calc(100vw - 28px)!important}
      }
      @media (max-width:480px){
        .owner-page .barcode-page .table-header > .system-export-wrapper,
        .manager-page .barcode-page .table-header > .system-export-wrapper,
        .owner-page .barcode-page .table-header > select.export-select,
        .manager-page .barcode-page .table-header > select.export-select{box-sizing:border-box!important;flex:0 0 62px!important;width:62px!important;min-width:62px!important;max-width:62px!important}
        .owner-page .barcode-page .table-header > .system-export-wrapper > .system-select-button,
        .manager-page .barcode-page .table-header > .system-export-wrapper > .system-select-button,
        .owner-page .barcode-page .table-header > select.export-select,
        .manager-page .barcode-page .table-header > select.export-select{box-sizing:border-box!important;width:62px!important;min-width:62px!important;max-width:62px!important;height:28px!important;min-height:28px!important;padding:0 20px 0 8px!important;font-size:.64rem!important}
        .owner-page .barcode-page .table-header > .system-export-wrapper > .system-select-button::after,
        .manager-page .barcode-page .table-header > .system-export-wrapper > .system-select-button::after{right:8px!important;width:5px!important;height:5px!important}
        .owner-page .barcode-page .table-header > .system-export-wrapper > .system-select-menu,
        .manager-page .barcode-page .table-header > .system-export-wrapper > .system-select-menu{box-sizing:border-box!important;width:64px!important;min-width:64px!important;max-width:64px!important}
        .owner-page .barcode-page .table-header > .system-export-wrapper .system-select-option,
        .manager-page .barcode-page .table-header > .system-export-wrapper .system-select-option{box-sizing:border-box!important;min-height:26px!important;padding:5px 8px!important;font-size:.64rem!important}
      }
      @media (min-width:761px) and (max-width:900px){
        .owner-page.barcode-workspace-host,
        .manager-page.barcode-workspace-host{
          display:block!important;
          min-height:0!important;
          height:auto!important;
          padding-top:14px!important
        }
        .owner-page .barcode-page,
        .manager-page .barcode-page{
          display:flex!important;
          flex-direction:column!important;
          align-items:stretch!important;
          justify-content:flex-start!important;
          min-height:0!important;
          height:auto!important;
          gap:14px!important
        }
        .owner-page .barcode-page>.barcode-filters-bar,
        .manager-page .barcode-page>.barcode-filters-bar{
          display:flex!important;
          min-height:0!important;
          height:auto!important;
          align-self:stretch!important;
          flex:0 0 auto!important;
          padding-top:0!important;
          padding-bottom:0!important;
          margin:0!important
        }
        .owner-page .barcode-page>.barcode-filters-bar>.filter-group,
        .manager-page .barcode-page>.barcode-filters-bar>.filter-group{
          flex:0 0 auto!important;
          min-height:0!important;
          height:auto!important;
          margin:0!important
        }
        .owner-page .barcode-page>.table-panel,
        .manager-page .barcode-page>.table-panel{
          align-self:stretch!important;
          flex:0 0 auto!important;
          width:100%!important;
          margin:0!important
        }
        .owner-page .barcode-page .table-header,
        .manager-page .barcode-page .table-header{
          flex-direction:row!important;
          align-items:center!important;
          flex-wrap:nowrap!important
        }
        .owner-page .barcode-page .table-title-group,
        .manager-page .barcode-page .table-title-group{
          flex:0 0 auto!important;
          width:auto!important;
          min-width:max-content!important
        }
        .owner-page .barcode-page .table-title-group h1,
        .manager-page .barcode-page .table-title-group h1{
          white-space:nowrap!important;
          overflow-wrap:normal!important
        }
        .owner-page .barcode-page .table-header-actions,
        .manager-page .barcode-page .table-header-actions{
          width:auto!important;
          flex:1 1 auto!important;
          flex-wrap:nowrap!important;
          justify-content:flex-end!important;
          margin-left:auto!important
        }
        .owner-page .barcode-page .table-header-actions .search-field,
        .manager-page .barcode-page .table-header-actions .search-field{
          width:auto!important;
          min-width:0!important;
          max-width:300px!important;
          flex:1 1 220px!important
        }
        .owner-page .barcode-page .table-header-actions .add-po-button,
        .manager-page .barcode-page .table-header-actions .add-po-button{
          width:auto!important;
          flex:0 0 auto!important
        }
      }
      @media (min-width:761px){
        .owner-page .barcode-page .barcode-filters > select.export-select,
        .manager-page .barcode-page .barcode-filters > select.export-select,
        .owner-page .barcode-page .barcode-filters > .system-export-wrapper,
        .manager-page .barcode-page .barcode-filters > .system-export-wrapper{
          box-sizing:border-box!important;
          flex:0 0 92px!important;
          width:92px!important;
          min-width:92px!important;
          max-width:92px!important
        }
        .owner-page .barcode-page .barcode-filters > .system-export-wrapper > .system-select-button,
        .manager-page .barcode-page .barcode-filters > .system-export-wrapper > .system-select-button{
          box-sizing:border-box!important;
          justify-content:flex-start!important;
          padding-left:14px!important;
          padding-right:30px!important;
          width:92px!important;
          min-width:92px!important;
          max-width:92px!important
        }
        .owner-page .barcode-page .barcode-filters > .system-export-wrapper > .system-select-button::after,
        .manager-page .barcode-page .barcode-filters > .system-export-wrapper > .system-select-button::after{
          right:11px!important
        }
      }
    `;
    document.head.appendChild(style);
  }
})();
