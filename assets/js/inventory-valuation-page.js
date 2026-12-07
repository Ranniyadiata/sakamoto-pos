(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || page.dataset.inventoryValuationReady === "true" || !window.SakamotoApi) return;
    page.dataset.inventoryValuationReady = "true";
    page.dataset.databaseConnected = "true";

    let products = [];
    let stockAdjustments = [];
    let inventoryHistory = [];
    let branches = [];
    let selectedBranchId = "";
    let renderToken = 0;
    let valuationBatchDataCache = null;
    let valuationBatchDataPromise = null;
    let valuationCurrentPage = 1;
    let valuationRowsPerPage = 10;

    // Details page pagination state (canonical pattern)
    let movementCurrentPage = 1;
    let movementRowsPerPage = 10;
    let movementFilteredRows = [];

    let adjustmentCurrentPage = 1;
    let adjustmentRowsPerPage = 10;
    let adjustmentFilteredRows = [];

    let batchCurrentPage = 1;
    let batchRowsPerPage = 10;
    let batchFilteredRows = [];
    let batchAlertMonths = 3;

    let batchUsageCurrentPage = 1;
    let batchUsageRowsPerPage = 10;
    let batchUsageFilteredRows = [];
    let batchUsageMovementRows = [];
    let batchTransferMovementRows = [];

    const isDetailsPage = window.location.pathname.toLowerCase().includes("inventory-valuation-details");
    if (isDetailsPage) {
      page.classList.add("inventory-valuation-details-view");
      document.body.classList.add("inventory-valuation-details-view");
    }

    page.innerHTML = isDetailsPage ? [
      '<section class="valuation-page" aria-label="Inventory valuation details">',
        '<section class="panel valuation-details-panel" data-valuation-details-page>',
          '<div class="empty-panel"><div><h2>Loading valuation details...</h2><p>Please wait while the item history is loaded.</p></div></div>',
        '</section>',
      '</section>'
    ].join("") : [
      '<section class="valuation-page" aria-label="Inventory valuation">',
        '<div class="history-filters valuation-filters po-filters-bar" data-valuation-store-filter-row hidden>',
          '<div class="filter-group po-filters" aria-label="Inventory valuation filters">',
            '<label class="filter-control valuation-store-filter" for="valuation-store" data-valuation-store-filter>',
              '<svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>',
              '<select id="valuation-store" aria-label="Branch filter" data-menu-skip-selected="true"></select>',
            '</label>',
          '</div>',
        '</div>',
        '<section class="panel" aria-label="Inventory valuation list">',
          '<div class="panel-header">',
            '<div class="valuation-title-group">',
              '<h2>Inventory Valuation</h2>',
              '<div class="table-count" data-valuation-count>0 items</div>',
            '</div>',
            '<div class="valuation-toolbar">',
              '<label class="search-field" for="valuation-search">',
                '<svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>',
                '<input id="valuation-search" type="search" placeholder="Search items">',
              '</label>',
            '</div>',
          '</div>',
          '<div class="table-wrap">',
            '<table class="valuation-table" data-dynamic-table>',
              '<thead><tr><th>Item</th><th>Barcode</th><th>Current Stock</th><th>Cost Price</th><th>Total Value</th><th>Last Updated</th></tr></thead>',
              '<tbody data-valuation-body><tr class="empty-row"><td colspan="6">Loading inventory valuation...</td></tr></tbody>',
            '</table>',
          '</div>',
          '<div class="table-footer" data-pagination="manual" data-valuation-pagination>',
            '<div class="pager">',
              '<button class="previous-page" type="button" aria-label="Previous page">Previous</button>',
              '<button class="next-page" type="button" aria-label="Next page">Next</button>',
              '<span>Page:</span>',
              '<input class="small-input page-input" type="text" inputmode="numeric" value="1" aria-label="Current page">',
              '<span data-page-total>of 1</span>',
            '</div>',
            '<div class="table-settings">',
              '<span>Rows per page:</span>',
              '<select class="rows-select" aria-label="Rows per page">',
                '<option value="10">10</option>',
                '<option value="25">25</option>',
                '<option value="50">50</option>',
                '<option value="100">100</option>',
              '</select>',
            '</div>',
          '</div>',
        '</section>',
      '</section>'
    ].join("");

    addStyles();
    const tbody = page.querySelector("[data-valuation-body]");
    const searchInput = page.querySelector("#valuation-search");
    const storeFilterRow = page.querySelector("[data-valuation-store-filter-row]");
    const storeFilterWrap = page.querySelector("[data-valuation-store-filter]");
    const storeFilter = page.querySelector("#valuation-store");
    const detailsPage = page.querySelector("[data-valuation-details-page]");
    const pagination = page.querySelector("[data-valuation-pagination]");
    const valuationCount = page.querySelector("[data-valuation-count]");
    const previousButton = pagination && pagination.querySelector(".previous-page");
    const nextButton = pagination && pagination.querySelector(".next-page");
    const pageInput = pagination && pagination.querySelector(".page-input");
    const pageTotal = pagination && pagination.querySelector("[data-page-total]");
    const rowsSelect = pagination && pagination.querySelector(".rows-select");
    const debouncedRenderRows = debounce(function () {
      valuationCurrentPage = 1;
      renderRows();
    }, 140);

    function syncTabletValuationHeader() {
      if (!window.matchMedia("(min-width: 761px) and (max-width: 960px)").matches || !searchInput) return;
      const panel = page.querySelector(".valuation-page > .panel");
      const header = panel && panel.querySelector(".panel-header");
      const titleGroup = page.querySelector(".valuation-title-group");
      const title = titleGroup && titleGroup.querySelector("h2");
      const toolbar = page.querySelector(".valuation-toolbar");
      const search = toolbar && toolbar.querySelector(".search-field");
      if (!header || !titleGroup || !title || !toolbar || !search) return;

      header.style.setProperty("display", "flex", "important");
      header.style.setProperty("flex-flow", "row nowrap", "important");
      header.style.setProperty("align-items", "center", "important");
      header.style.setProperty("justify-content", "flex-start", "important");
      header.style.setProperty("gap", "10px", "important");
      titleGroup.style.setProperty("display", "flex", "important");
      titleGroup.style.setProperty("flex-direction", "column", "important");
      titleGroup.style.setProperty("align-items", "flex-start", "important");
      titleGroup.style.setProperty("gap", "2px", "important");
      titleGroup.style.setProperty("flex", "0 0 auto", "important");
      title.style.setProperty("font-family", 'Inter, "Segoe UI", Roboto, -apple-system, BlinkMacSystemFont, Arial, Helvetica, sans-serif', "important");
      title.style.setProperty("font-size", "0.95rem", "important");
      title.style.setProperty("font-weight", "700", "important");
      title.style.setProperty("letter-spacing", "0", "important");
      title.style.setProperty("line-height", "1.2", "important");
      toolbar.style.setProperty("display", "flex", "important");
      toolbar.style.setProperty("flex-flow", "row nowrap", "important");
      toolbar.style.setProperty("justify-content", "flex-end", "important");
      toolbar.style.setProperty("flex", "1 1 auto", "important");
      toolbar.style.setProperty("width", "auto", "important");
      toolbar.style.setProperty("margin-left", "auto", "important");
      search.style.setProperty("flex", "0 0 320px", "important");
      search.style.setProperty("width", "320px", "important");
      search.style.setProperty("min-width", "320px", "important");
      search.style.setProperty("max-width", "320px", "important");
    }

    syncTabletValuationHeader();
    window.addEventListener("resize", syncTabletValuationHeader);
    [0, 100, 400].forEach(function (delay) {
      window.setTimeout(syncTabletValuationHeader, delay);
    });

    if (searchInput && tbody) {
      searchInput.addEventListener("input", debouncedRenderRows);
      if (storeFilter) {
        storeFilter.addEventListener("change", function () {
          selectedBranchId = storeFilter.value;
          valuationCurrentPage = 1;
          renderRows();
        });
      }
      tbody.addEventListener("click", function (event) {
        const row = event.target.closest("[data-product-id]");
        if (!row) return;
        navigateToDetails(row.dataset.productId);
      });
      tbody.addEventListener("keydown", function (event) {
        if (event.key !== "Enter" && event.key !== " ") return;
        const row = event.target.closest("[data-product-id]");
        if (!row) return;
        event.preventDefault();
        navigateToDetails(row.dataset.productId);
      });
    }
    bindValuationPagination();

    loadData();
    bindInventoryRefresh(loadData);

    async function loadData() {
      valuationBatchDataCache = null;
      valuationBatchDataPromise = null;
      batchUsageMovementRows = [];
      batchTransferMovementRows = [];
      try {
        const results = await Promise.all([
          withTimeout(window.SakamotoApi.getProducts(), 12000, "Unable to load products."),
          withTimeout(window.SakamotoApi.getStockAdjustments(), 12000, "").catch(function () { return { stockAdjustments: [] }; }),
          withTimeout(window.SakamotoApi.getInventoryHistory(), 12000, "").catch(function () { return { history: [] }; }),
          window.SakamotoApi.getStores ? withTimeout(window.SakamotoApi.getStores(), 12000, "").catch(function () { return { stores: [] }; }) : Promise.resolve({ stores: [] })
        ]);
        products = uniqueProducts(results[0].products || []);
        stockAdjustments = results[1].stockAdjustments || [];
        inventoryHistory = results[2].history || [];
        branches = uniqueStores(results[3].stores || []);
        selectedBranchId = initialBranchId();
        renderBranchFilter();
        if (isDetailsPage) {
          renderDetailsPage();
        } else {
          renderRows();
        }
      } catch (error) {
        if (isDetailsPage && detailsPage) {
          replaceWithHtml(detailsPage, errorPanel(error.message || "Unable to load inventory valuation details."));
        } else if (tbody) {
          renderEmptyRow(tbody, 6, error.message || "Unable to load inventory valuation.");
          valuationCurrentPage = 1;
          updateValuationPagination(0, 1);
        }
      }
    }

    function bindInventoryRefresh(refresh) {
      window.addEventListener("sakamoto:inventory-updated", function () {
        refresh();
      });
      window.addEventListener("storage", function (event) {
        if (event.key === "sakamotoInventoryUpdatedAt") refresh();
      });
    }

    function withTimeout(promise, timeoutMs, message) {
      let timeoutId;
      const timeout = new Promise(function (_, reject) {
        timeoutId = window.setTimeout(function () {
          reject(new Error(message || "Request timed out."));
        }, timeoutMs);
      });
      return Promise.race([promise, timeout]).finally(function () {
        window.clearTimeout(timeoutId);
      });
    }

    async function renderRows() {
      const token = ++renderToken;
      const query = searchInput.value.trim().toLowerCase();
      const visible = products.filter(function (product) {
        return productVisibleForBranch(product) &&
          (!query || [product.name, product.barcode, product.productCode, product.category].join(" ").toLowerCase().includes(query));
      });
      if (valuationCount) {
        valuationCount.textContent = visible.length + " item" + (visible.length === 1 ? "" : "s");
      }
      if (!visible.length) {
        valuationCurrentPage = 1;
        renderEmptyRow(tbody, 6, "No inventory items found.");
        updateValuationPagination(0, 1);
        return;
      }
      const totalPages = Math.max(1, Math.ceil(visible.length / valuationRowsPerPage));
      valuationCurrentPage = Math.min(Math.max(1, valuationCurrentPage), totalPages);
      const pageStart = (valuationCurrentPage - 1) * valuationRowsPerPage;
      const pageRows = visible.slice(pageStart, pageStart + valuationRowsPerPage);
      updateValuationPagination(visible.length, totalPages);
      const batchData = await loadValuationBatchData(token);
      if (token !== renderToken) return;
      tbody.replaceChildren();
      await appendRowsInChunks(tbody, pageRows, function (product) {
        return createValuationRow(product, batchData);
      }, token);
    }

    function bindValuationPagination() {
      if (!pagination || !previousButton || !nextButton || !pageInput || !rowsSelect) return;

      previousButton.addEventListener("click", function () {
        if (valuationCurrentPage <= 1) return;
        valuationCurrentPage -= 1;
        renderRows();
      });

      nextButton.addEventListener("click", function () {
        const totalPages = Number(pagination.dataset.totalPages || 1);
        if (valuationCurrentPage >= totalPages) return;
        valuationCurrentPage += 1;
        renderRows();
      });

      pageInput.addEventListener("change", function () {
        const totalPages = Number(pagination.dataset.totalPages || 1);
        const nextPage = Number(pageInput.value);
        valuationCurrentPage = Number.isFinite(nextPage) ? Math.min(Math.max(1, Math.trunc(nextPage)), totalPages) : 1;
        renderRows();
      });

      pageInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter") pageInput.blur();
      });

      rowsSelect.addEventListener("change", function () {
        const nextRows = Number(rowsSelect.value);
        valuationRowsPerPage = [10, 25, 50, 100].includes(nextRows) ? nextRows : 10;
        valuationCurrentPage = 1;
        renderRows();
      });
    }

    function updateValuationPagination(totalRows, totalPages) {
      if (!pagination || !previousButton || !nextButton || !pageInput || !pageTotal || !rowsSelect) return;
      const pageCount = Math.max(1, Number(totalPages) || 1);
      pagination.dataset.totalPages = String(pageCount);
      pageInput.value = String(valuationCurrentPage);
      pageTotal.textContent = "of " + pageCount;
      rowsSelect.value = String(valuationRowsPerPage);
      previousButton.disabled = valuationCurrentPage <= 1 || totalRows <= 0;
      nextButton.disabled = valuationCurrentPage >= pageCount || totalRows <= 0;
    }

    function createValuationRow(product, batchData) {
      const stock = stockForContext(product);
      const cost = costPrice(product);
      const batches = productBatchesForContext(product, batchData);
      const totalValue = window.SakamotoInventoryValuationMath.inventoryValue(
        batches,
        stock,
        cost,
        Boolean(batchData.error)
      );
      const row = document.createElement("tr");
      row.className = "valuation-row";
      row.dataset.productId = product.id;
      row.tabIndex = 0;
      row.setAttribute("aria-label", "Open valuation details for " + (product.name || "item"));
      appendCell(row, "Item", product.name || "-", true);
      appendCell(row, "Barcode", product.barcode || product.productCode || "-");
      appendCell(row, "Current Stock", formatStock(stock));
      appendCell(row, "Cost Price", formatPeso(cost));
      appendCell(row, "Total Value", totalValue === null ? "Unavailable" : formatPeso(totalValue));
      appendCell(row, "Last Updated", formatDate(product.updatedAt || product.createdAt));
      return row;
    }

    async function appendRowsInChunks(parent, rows, rowFactory, token) {
      const chunkSize = 150;
      for (let index = 0; index < rows.length; index += chunkSize) {
        if (token !== renderToken) return;
        const fragment = document.createDocumentFragment();
        rows.slice(index, index + chunkSize).forEach(function (rowData) {
          fragment.appendChild(rowFactory(rowData));
        });
        parent.appendChild(fragment);
        if (index + chunkSize < rows.length) await nextFrame();
      }
    }

    function appendCell(row, label, value, strong) {
      const cell = document.createElement("td");
      cell.dataset.label = label;
      if (strong) {
        const text = document.createElement("strong");
        text.textContent = value;
        cell.appendChild(text);
      } else {
        cell.textContent = value;
      }
      row.appendChild(cell);
      return cell;
    }

    function renderEmptyRow(parent, colspan, message) {
      const row = document.createElement("tr");
      row.className = "empty-row";
      const cell = document.createElement("td");
      cell.colSpan = colspan;
      cell.textContent = message;
      row.appendChild(cell);
      parent.replaceChildren(row);
    }

    function navigateToDetails(productId) {
      if (!productId) return;
      const storeQuery = selectedBranchId ? "&branch=" + encodeURIComponent(selectedBranchId) : "";
      window.location.href = "inventory-valuation-details.html?id=" + encodeURIComponent(productId) + storeQuery;
    }

    async function renderDetailsPage() {
      const token = ++renderToken;
      try {
      const productId = new URLSearchParams(window.location.search).get("id");
      const product = products.find(function (item) {
        return String(item.id) === String(productId);
      });
      if (!product) {
        replaceWithHtml(detailsPage, errorPanel("Inventory item was not found."));
        return;
      }
      const header = document.createElement("div");
      header.className = "valuation-details-header";
      const titleWrap = document.createElement("div");
      const title = document.createElement("h2");
      title.textContent = "Inventory Valuation Details";
      titleWrap.appendChild(title);

      const actions = document.createElement("div");
      actions.className = "valuation-details-actions";
      const detailsBranchFilter = createBranchFilter("valuation-details-store");
      const backButton = document.createElement("button");
      backButton.className = "secondary-button back-button";
      backButton.type = "button";
      backButton.textContent = "\u2190 Back";
      backButton.dataset.valuationBack = "true";
      actions.appendChild(backButton);
      if (detailsBranchFilter) actions.appendChild(detailsBranchFilter);
      header.append(titleWrap, actions);

      const body = document.createElement("div");
      body.className = "valuation-details-body";
      body.appendChild(await detailsMarkup(product, token));
      if (token !== renderToken) return;
      detailsPage.replaceChildren(header, body);
      const movementBody = detailsPage.querySelector("[data-stock-movement-body]");
      if (movementBody) renderMovementPage(movementBody, token);
      refreshFilterControls();

      backButton.addEventListener("click", function () {
        window.location.href = valuationListUrl();
      });
      if (detailsBranchFilter) {
        const select = detailsBranchFilter.querySelector("select");
        select.addEventListener("change", function () {
          selectedBranchId = select.value;
          const query = "?id=" + encodeURIComponent(product.id) + (selectedBranchId ? "&branch=" + encodeURIComponent(selectedBranchId) : "");
          window.history.replaceState(null, "", window.location.pathname + query);
          renderDetailsPage();
        });
      }
      } catch (error) {
        if (token !== renderToken) return;
        console.error("Unable to render inventory valuation details.", error);
        replaceWithHtml(detailsPage, errorPanel(error.message || "Unable to load inventory valuation details."));
      }
    }

    async function detailsMarkup(product, token) {
      const stock = stockForContext(product);
      const cost = costPrice(product);
      const events = await itemEvents(product, token);
      const chronologicalEvents = events.slice().sort(function (a, b) {
        return new Date(b.date || 0) - new Date(a.date || 0);
      });
      const batchData = await loadValuationBatchData(token);
      if (token !== renderToken) return document.createDocumentFragment();
      const fragment = document.createDocumentFragment();
      fragment.appendChild(summaryCards(product, events, stock, cost, batchData));
      fragment.appendChild(productInfoSection(product));
      fragment.appendChild(expiryBatchSection(product, batchData));
      fragment.appendChild(batchUsageSection(product, token));
      if (chronologicalEvents.length > 250) await nextFrame();
      if (token !== renderToken) return fragment;
      fragment.appendChild(await movementHistoryTable(chronologicalEvents, token));
      if (chronologicalEvents.length > 250) await nextFrame();
      if (token !== renderToken) return fragment;
      fragment.appendChild(await adjustmentHistoryTable(chronologicalEvents, token));
      return fragment;
    }

    function productInfoSection(product) {
      const section = detailSection("Product Information");
      const grid = document.createElement("div");
      grid.className = "valuation-detail-grid";
      grid.append(
        detail("Item Name", product.name),
        detail("Barcode", product.barcode || product.productCode || "-"),
        detail("Last Updated", formatDateOnly(product.updatedAt || product.createdAt)),
        detail("Branch", selectedBranchName())
      );
      section.appendChild(grid);
      return section;
    }

    async function loadValuationBatchData(token) {
      if (valuationBatchDataCache) return valuationBatchDataCache;
      if (!valuationBatchDataPromise) {
        valuationBatchDataPromise = (async function () {
          try {
            if (typeof window.SakamotoApi.getInventoryBatches !== "function") {
              throw new Error("Inventory batch data service is unavailable.");
            }
            const batchResult = await withTimeout(
              window.SakamotoApi.getInventoryBatches(),
              12000,
              "Unable to load inventory batches."
            );
            let alertMonths = 3;
            if (typeof window.SakamotoApi.getStoreConfiguration === "function") {
              try {
                const settingsResult = await withTimeout(
                  window.SakamotoApi.getStoreConfiguration("settings"),
                  12000,
                  "Unable to load expiry alert settings."
                );
                const configuredMonths = Number(settingsResult && settingsResult.settings && settingsResult.settings.nearExpiryAlertMonths);
                if (Number.isInteger(configuredMonths) && configuredMonths >= 3 && configuredMonths <= 6) {
                  alertMonths = configuredMonths;
                }
              } catch (error) {
                console.error("Unable to load expiry alert settings for valuation.", error);
              }
            }
            return {
              batches: Array.isArray(batchResult.batches) ? batchResult.batches : [],
              alertMonths,
              error: null
            };
          } catch (error) {
            console.error("Unable to load valuation batch data.", error);
            return { batches: [], alertMonths: 3, error };
          }
        })();
      }
      valuationBatchDataCache = await valuationBatchDataPromise;
      if (token !== renderToken) return { batches: [], alertMonths: 3, error: null };
      return valuationBatchDataCache;
    }

    function productBatchesForContext(product, batchData) {
      return (batchData.batches || []).filter(function (batch) {
        return Number(batch.productId || batch.product_id) === Number(product.id) &&
          (!selectedBranchId || String(batch.storeId || batch.store_id) === String(selectedBranchId));
      });
    }

    function batchExpirySummary(product, stock, batchData) {
      if (batchData.error) {
        return {
          stockNote: "Expiry status unavailable",
          status: { label: "Unknown", note: "Unable to verify batch expiry", className: "is-warning" }
        };
      }
      const today = localDateString(new Date());
      const cutoff = addMonthsClamped(today, batchData.alertMonths);
      const summary = window.SakamotoInventoryValuationMath.summarizeStock(
        productBatchesForContext(product, batchData),
        stock,
        today,
        cutoff
      );
      const expiredQuantity = summary.expiredQuantity;
      const damagedQuantity = summary.damagedQuantity;
      const nearExpiryQuantity = summary.nearExpiryQuantity;
      const sellableQuantity = summary.sellableQuantity;
      const stockNote = "Salable: " + formatStock(sellableQuantity) +
        " · Expired: " + formatStock(expiredQuantity) +
        " · Damaged: " + formatStock(damagedQuantity) +
        (nearExpiryQuantity > 0 ? " · Near expiry: " + formatStock(nearExpiryQuantity) : "");
      let status;
      if (stock <= 0) {
        status = stockStatus(stock);
      } else if (sellableQuantity <= 0 && expiredQuantity >= stock) {
        status = { label: "Expired", note: "All on-hand stock is expired", className: "is-negative" };
      } else if (sellableQuantity <= 0 && damagedQuantity >= stock) {
        status = { label: "Damaged", note: "All on-hand stock is damaged", className: "is-negative" };
      } else if (sellableQuantity <= 0) {
        status = { label: "Not for Sale", note: "All on-hand stock is expired or damaged", className: "is-negative" };
      } else if (expiredQuantity > 0 || damagedQuantity > 0) {
        status = { label: "Mixed Stock", note: "Salable and excluded batches remain", className: "is-warning" };
      } else if (nearExpiryQuantity > 0) {
        status = { label: "Near Expiry", note: "Some stock is within the expiry alert window", className: "is-warning" };
      } else {
        status = stockStatus(stock);
      }
      return { stockNote, status, expiredQuantity, damagedQuantity, sellableQuantity, nearExpiryQuantity };
    }

    function expiryBatchSection(product, batchData) {
      batchFilteredRows = [];
      const section = detailSection("Batch Expiry Details");
      section.classList.add("valuation-expiry-batches");
      if (batchData.error) {
        const message = batchData.error.status === 401
          ? "Your session has expired. Sign in again to view batch expiry details."
          : batchData.error.status === 404
            ? "The batch expiry API route is missing from the running backend. Restart the backend server, then reload this page."
            : "Unable to load batch expiry details: " + (batchData.error.message || "Unknown error.");
        section.appendChild(emptyMessage(message));
        return section;
      }
      const productBatches = productBatchesForContext(product, batchData);
      if (!productBatches.length) {
        section.appendChild(emptyMessage("No active stock batches are recorded for this item."));
        return section;
      }

      const today = localDateString(new Date());
      const nearExpiryCutoff = addMonthsClamped(today, batchData.alertMonths);
      const tableParts = createDataTableShell([
          "Received Date",
          "Branch",
          "Variant",
          "Source",
          "Reference",
          "Batch",
          "Qty. Remaining",
          "Unit Cost",
          "Batch Value",
          "Expiry Date",
          "Status"
        ]);
      batchFilteredRows = productBatches.slice();
      batchCurrentPage = 1;
      batchAlertMonths = batchData.alertMonths;
      const paginationWrap = createInnerPagination("batch");
      section.appendChild(tableParts.wrap);
      section.appendChild(paginationWrap.container);
      renderBatchExpiryPage(tableParts.tbody, renderToken);
      section.appendChild(emptyMessage("Checkout uses FEFO: the sellable batch with the nearest expiry is used first. If expiry dates match, the oldest received batch is used first."));
      section.appendChild(emptyMessage("Near-expiry window: " + batchData.alertMonths + " months. Expired and near-expiry batches should also appear in Inventory Alerts."));
      return section;
    }

    function renderBatchExpiryPage(tbody, token) {
      const totalPages = Math.max(1, Math.ceil(batchFilteredRows.length / batchRowsPerPage));
      batchCurrentPage = Math.min(Math.max(1, batchCurrentPage), totalPages);
      const startIndex = (batchCurrentPage - 1) * batchRowsPerPage;
      const visible = batchFilteredRows.slice(startIndex, startIndex + batchRowsPerPage);

      updateInnerPagination("batch", batchFilteredRows.length, totalPages);
      tbody.replaceChildren();

      const today = localDateString(new Date());
      const nearExpiryCutoff = addMonthsClamped(today, batchAlertMonths);
      appendMappedRowsInChunks(tbody, visible, function (batch) {
        const expiryDate = String(batch.expirationDate || batch.expiration_date || "").slice(0, 10);
        const quantity = Number(batch.stock || batch.quantityRemaining || batch.quantity_remaining || 0);
        const unitCost = Number(batch.unitCost || batch.unit_cost || 0);
        const damaged = String(batch.stockCondition || batch.stock_condition || "sellable").toLowerCase() === "damaged";
        const expired = Boolean(expiryDate) && expiryDate < today;
        const nearExpiry = Boolean(expiryDate) && !expired && expiryDate <= nearExpiryCutoff;
        const status = damaged
          ? { label: "Damaged", className: "is-negative" }
          : !expiryDate
          ? { label: "No Expiry Date", className: "is-neutral" }
          : expired
            ? { label: "Expired", className: "is-negative" }
            : nearExpiry
              ? { label: "Near Expiry", className: "is-warning" }
              : { label: "Salable", className: "is-positive" };
        return [
          formatDateOnly(batch.receivedAt || batch.received_at),
          batch.storeName || batch.store_name || "-",
          batch.variantName || batch.variant_name || "—",
          batch.sourceName || batchSourceLabel(batch.sourceType || batch.source_type),
          batch.sourceReference || batch.source_reference || "-",
          "#" + (batch.batchId || batch.batch_id),
          formatStock(quantity),
          formatPeso(unitCost),
          formatPeso(quantity * unitCost),
          expiryDate ? formatDateOnly(expiryDate) : "—",
          statusBadge(status.label, status.className)
        ];
      }, token);
    }

    function batchUsageSection(product, token) {
      batchUsageFilteredRows = [];
      const section = detailSection("Batch Sales History");
      section.classList.add("valuation-batch-usage");
      section.appendChild(emptyMessage("Loading batch sales history..."));
      loadBatchUsageData(product, token, section).catch(function (error) {
        if (token !== renderToken) return;
        console.error("Unable to render batch sales history.", error);
        const heading = section.querySelector("h3");
        section.replaceChildren(heading, emptyMessage("Unable to load batch sales history."));
      });
      return section;
    }

    async function loadBatchUsageData(product, token, section) {
      let result;
      let movements;
      try {
        if (typeof window.SakamotoApi.getInventoryBatchUsage !== "function") {
          throw new Error("Batch usage history service is unavailable.");
        }
        result = await withTimeout(
          window.SakamotoApi.getInventoryBatchUsage(product.id, selectedBranchId),
          12000,
          "Unable to load batch usage history."
        );
        movements = Array.isArray(result && result.movements) ? result.movements : [];
      } catch (error) {
        console.error("Unable to load batch usage history.", error);
        const message = error.status === 401
          ? "Your session has expired. Sign in again to view batch usage history."
          : "Unable to load batch usage history: " + (error.message || "Unknown error.");
        if (token === renderToken) {
          const heading = section.querySelector("h3");
          section.replaceChildren(heading, emptyMessage(message));
        }
        return;
      }
      if (token !== renderToken) return;
      batchUsageMovementRows = movements;
      batchTransferMovementRows = Array.isArray(result && result.transferMovements) ? result.transferMovements : [];
      const heading = section.querySelector("h3");
      section.replaceChildren(heading);
      if (!movements.length) {
        section.appendChild(emptyMessage("No sales or refunds have been linked to inventory batches for this item and branch."));
      } else {
        const tableParts = createDataTableShell([
          "Date",
          "Branch",
          "Variant",
          "Movement",
          "Receipt #",
          "Batch",
          "Batch Source",
          "Expiry Date",
          "Selling Price",
          "Qty.",
          "Unit Cost",
          "Total Cost"
        ]);
        batchUsageFilteredRows = movements;
        batchUsageCurrentPage = 1;
        const paginationWrap = createInnerPagination("batch-usage");
        section.appendChild(tableParts.wrap);
        section.appendChild(paginationWrap.container);
        renderBatchUsagePage(tableParts.tbody, token);
      }

      const movementBody = detailsPage && detailsPage.querySelector("[data-stock-movement-body]");
      if (movementBody) renderMovementPage(movementBody, token);
    }

    function renderBatchUsagePage(tbody, token) {
      const totalPages = Math.max(1, Math.ceil(batchUsageFilteredRows.length / batchUsageRowsPerPage));
      batchUsageCurrentPage = Math.min(Math.max(1, batchUsageCurrentPage), totalPages);
      const startIndex = (batchUsageCurrentPage - 1) * batchUsageRowsPerPage;
      const visible = batchUsageFilteredRows.slice(startIndex, startIndex + batchUsageRowsPerPage);

      updateInnerPagination("batch-usage", batchUsageFilteredRows.length, totalPages);
      tbody.replaceChildren();

      if (!visible.length) {
        const row = document.createElement("tr");
        row.className = "empty-row";
        const cell = document.createElement("td");
        cell.colSpan = 12;
        cell.textContent = "No batch usage history found for this item.";
        row.appendChild(cell);
        tbody.appendChild(row);
        return;
      }

      appendMappedRowsInChunks(tbody, visible, function (movement) {
        const isRefund = movement.movementType === "refund";
        const source = batchSourceLabel(movement.batchSourceType);
        const sourceReference = movement.batchSourceReference
          ? source + " (" + movement.batchSourceReference + ")"
          : source;
        return [
          formatDateOnly(movement.date),
          movement.storeName || "-",
          movement.variantName || "—",
          statusBadge(isRefund ? "Refund / Restock" : "Sale", isRefund ? "is-warning" : "is-positive"),
          movement.referenceNumber || "-",
          "#" + movement.batchId,
          sourceReference,
          movement.expirationDate ? formatDateOnly(movement.expirationDate) : "—",
          formatPeso(movement.sellingPrice),
          formatStock(movement.quantity),
          formatPeso(movement.unitCost),
          { text: formatPeso(movement.costImpact), className: isRefund ? "is-negative" : "is-positive" }
        ];
      }, token);
    }

    function batchSourceLabel(sourceType) {
      const labels = {
        supplier_purchase_order: "Supplier Purchase Order",
        manual_purchase: "Manual Purchase",
        transfer: "Stock Transfer",
        item_registration: "Item Registration",
        legacy: "Opening / Legacy Stock",
        stock_adjustment: "Stock Adjustment",
        inventory_count: "Inventory Count",
        supplier_replacement: "Supplier Replacement"
      };
      return labels[String(sourceType || "").toLowerCase()] || sourceType || "Inventory Batch";
    }

    function localDateString(date) {
      return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
      ].join("-");
    }

    function addMonthsClamped(dateString, months) {
      const parts = dateString.split("-").map(Number);
      const targetMonth = parts[1] - 1 + months;
      const targetYear = parts[0] + Math.floor(targetMonth / 12);
      const normalizedMonth = ((targetMonth % 12) + 12) % 12;
      const lastDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
      return localDateString(new Date(targetYear, normalizedMonth, Math.min(parts[2], lastDay)));
    }

    async function itemEvents(product, token) {
      const productId = String(product.id);
      const name = normalize(product.name);
      const rows = [];
      const adjustmentKeys = new Set();

      for (let index = 0; index < stockAdjustments.length; index += 1) {
        if (token !== renderToken) return [];
        const row = stockAdjustments[index];
        if (!eventMatchesBranch(row) ||
          (String(row.productId || row.product_id || "") !== productId && normalize(row.item) !== name)) {
          if (index > 0 && index % 500 === 0) await nextFrame();
          continue;
        }
        const before = stockNumber(row.stockBefore);
        const after = stockNumber(row.stockAfter);
        const expectedStock = nullableStock(row.expectedStock ?? row.expected_stock);
        const countedStock = nullableStock(row.countedStock ?? row.counted_stock);
        const cost = Number(row.cost || costPrice(product));
        const type = displayAdjustmentType(row.reason || "Manual Adjustment");
        const discrepancyQuantity = nullableStock(row.discrepancyQuantity ?? row.discrepancy_quantity);
        const costDifference = nullableStock(row.costDifference ?? row.cost_difference);
        const isInventoryCount = type === "Inventory Count";
        const event = {
          source: row.source || "stock_adjustment",
          productId: Number(row.productId || row.product_id || product.id),
          storeId: row.storeId || row.store_id || null,
          date: row.createdAt || row.dateTime,
          type,
          quantityChange: after - before,
          stockBefore: before,
          stockAfter: after,
          reason: isInventoryCount ? (row.discrepancyReason || row.discrepancy_reason || "Manual Correction") : (row.notes || row.reason || ""),
          discrepancyReason: isInventoryCount && discrepancyQuantity !== null
            ? inventoryCountExplanation(discrepancyQuantity, costDifference)
            : (row.discrepancyReason || row.discrepancy_reason || row.notes || ""),
          expectedStock: expectedStock === null ? before : expectedStock,
          countedStock: countedStock === null ? after : countedStock,
          discrepancyQuantity,
          cost,
          costDifference: costDifference === null ? (after - before) * cost : costDifference,
          performedBy: row.createdBy || row.employee || "System",
          reference: row.reference || ""
        };
        rows.push(event);
        adjustmentKeys.add(duplicateEventKey(event));
        if (index > 0 && index % 500 === 0) await nextFrame();
      }

      for (let index = 0; index < inventoryHistory.length; index += 1) {
        if (token !== renderToken) return [];
        const row = inventoryHistory[index];
        const matches = eventMatchesBranch(row) &&
          (String(row.productId || row.product_id || "") === productId || normalize(row.item) === name);
        if (!matches) {
          if (index > 0 && index % 500 === 0) await nextFrame();
          continue;
        }
        const adjustment = Number(row.adjustment || 0);
        const after = stockNumber(row.stockAfter);
        const before = after - adjustment;
        const cost = Number(row.cost ?? costPrice(product));
        const type = displayAdjustmentType(row.reason || "Inventory Movement");
        const event = {
          source: "inventory_history",
          productId: Number(row.productId || row.product_id || product.id),
          storeId: row.storeId || row.store_id || null,
          date: row.dateTime,
          type,
          quantityChange: adjustment,
          stockBefore: before,
          stockAfter: after,
          reason: row.notes || row.reason || "",
          discrepancyReason: row.notes || "",
          expectedStock: before,
          countedStock: after,
          discrepancyQuantity: adjustment,
          cost,
          costDifference: adjustment * cost,
          performedBy: row.employee || "System",
          reference: row.reference || ""
        };
        if (!adjustmentKeys.has(duplicateEventKey(event))) {
          rows.push(event);
          adjustmentKeys.add(duplicateEventKey(event));
        }
        if (index > 0 && index % 500 === 0) await nextFrame();
      }

      return dedupeEvents(rows).sort(function (a, b) {
        return new Date(b.date || 0) - new Date(a.date || 0);
      });
    }

    function summaryCards(product, events, stock, cost, batchData) {
      const expirySummary = batchExpirySummary(product, stock, batchData);
      const batches = productBatchesForContext(product, batchData);
      const totalValue = window.SakamotoInventoryValuationMath.inventoryValue(
        batches,
        stock,
        cost,
        Boolean(batchData.error)
      );
      const grid = document.createElement("section");
      grid.className = "valuation-summary-grid";
      grid.setAttribute("aria-label", "Inventory valuation summary");
      grid.append(
        summaryCard("On-Hand Stock", formatStock(stock), expirySummary.stockNote),
        summaryCard("Total Inventory Value", totalValue === null ? "Unavailable" : formatPeso(totalValue),
          totalValue === null ? "Unable to calculate batch value." : "Based on remaining inventory batch costs."),
        summaryCard("Cost Price", formatPeso(cost), "Per item cost"),
        summaryCard("Stock Status", expirySummary.status.label, expirySummary.status.note, expirySummary.status.className)
      );
      return grid;
    }

    function summaryCard(label, value, note, stateClass) {
      const card = document.createElement("article");
      card.className = "valuation-summary-card " + (stateClass || "");
      const labelEl = document.createElement("span");
      labelEl.textContent = label;
      const valueEl = document.createElement("strong");
      valueEl.textContent = value;
      const noteEl = document.createElement("small");
      noteEl.textContent = note || "";
      card.append(labelEl, valueEl, noteEl);
      return card;
    }

    async function movementHistoryTable(events, token) {
      movementFilteredRows = [];
      const section = detailSection("Stock Movement History");
      section.classList.add("valuation-history-section");
      if (!events.length) {
        section.appendChild(emptyMessage("No stock movement history found for this item."));
        return section;
      }
      const tableParts = createDataTableShell(["Date", "Movement", "Batch", "Batch Source", "Quantity", "User", "Status"]);
      tableParts.tbody.dataset.stockMovementBody = "true";
      section.appendChild(tableParts.wrap);

      movementFilteredRows = events.slice();
      movementCurrentPage = 1;
      const paginationWrap = createInnerPagination("movement");
      section.appendChild(paginationWrap.container);

      renderMovementPage(tableParts.tbody, token);

      return section;
    }

    async function adjustmentHistoryTable(events, token) {
      const adjustmentEvents = events.filter(function (event) {
        return stockNumber(event.quantityChange) !== 0 || event.reason || event.discrepancyReason;
      });
      adjustmentFilteredRows = [];
      const section = detailSection("Inventory Adjustments");
      section.classList.add("valuation-history-section");
      if (!adjustmentEvents.length) {
        section.appendChild(emptyMessage("No inventory adjustments found for this item."));
        return section;
      }
      const tableParts = createDataTableShell(["Date", "Reason", "Adjustment", "Remarks"]);
      section.appendChild(tableParts.wrap);

      adjustmentFilteredRows = adjustmentEvents.slice();
      adjustmentCurrentPage = 1;
      const paginationWrap = createInnerPagination("adjustment");
      section.appendChild(paginationWrap.container);

      renderAdjustmentPage(tableParts.tbody, token);

      return section;
    }

    function movementName(event) {
      const change = stockNumber(event.quantityChange);
      const type = normalize(event.type);
      if (type === "transfer out" || type === "transfer in") return event.type;
      if (type.includes("inventory count")) return "Inventory Count";
      if (change > 0) return "Stock In";
      if (change < 0) return "Stock Out";
      return event.type || "Inventory Movement";
    }

    function movementStatus(event) {
      const type = normalize(event.type);
      if (type.includes("inventory count")) return "Adjusted";
      const change = stockNumber(event.quantityChange);
      if (change > 0) return "Completed";
      if (change < 0) return "Released";
      return "Recorded";
    }

    function statusBadge(label, stateClass) {
      const badge = document.createElement("span");
      badge.className = "valuation-status-badge " + (stateClass || "is-neutral");
      badge.textContent = label;
      return badge;
    }

    function stockStatus(stock) {
      const quantity = stockNumber(stock);
      if (quantity <= 0) return { label: "Out of Stock", note: "No available quantity", className: "is-negative" };
      if (quantity <= 5) return { label: "Low", note: "Stock is below target level", className: "is-warning" };
      return { label: "Normal", note: "Stock level is healthy", className: "is-positive" };
    }

    function selectedBranchName() {
      if (!selectedBranchId) return branches.length > 1 ? "All Branches" : (branches[0] ? branches[0].name : "Default Branch");
      const store = branches.find(function (item) { return String(item.id) === String(selectedBranchId); });
      return store ? store.name : "Selected Branch";
    }

    function movementDirection(event) {
      const change = stockNumber(event.quantityChange);
      if (change > 0) return { className: "is-positive", label: "Stock increase" };
      if (change < 0) return { className: "is-negative", label: "Stock decrease" };
      return { className: "is-neutral", label: "No stock change" };
    }

    function movementBatchDetails(event) {
      const batchesById = new Map();
      const sourcesByKey = new Map();
      const batchData = valuationBatchDataCache && Array.isArray(valuationBatchDataCache.batches)
        ? valuationBatchDataCache.batches
        : [];
      const branchId = selectedBranchId ? String(selectedBranchId) : "";
      const productId = Number(event.productId || event.product_id || new URLSearchParams(window.location.search).get("id"));
      const eventReference = String(event.reference || "").trim();
      const eventType = normalize(event.type);
      const isSaleOrRefund = eventType.includes("sale") || eventType.includes("refund");

      function addBatch(batchId, sourceType, sourceReference) {
        const id = Number(batchId);
        if (!Number.isInteger(id) || id <= 0) return;
        const source = batchSourceLabel(sourceType);
        const reference = String(sourceReference || "").trim();
        batchesById.set(id, {
          batch: "#" + id,
          source: source + (reference ? " (" + reference + ")" : "")
        });
        const sourceKey = source + "\u0000" + reference;
        if (!sourcesByKey.has(sourceKey)) sourcesByKey.set(sourceKey, source + (reference ? " (" + reference + ")" : ""));
      }

      if (eventReference) {
        batchData.forEach(function (batch) {
          const sameProduct = !productId || Number(batch.productId || batch.product_id) === productId;
          const sameBranch = !branchId || String(batch.storeId || batch.store_id) === branchId;
          const sourceReference = String(batch.sourceReference || batch.source_reference || "").trim();
          if (sameProduct && sameBranch && sourceReference && sourceReference === eventReference) {
            addBatch(batch.batchId || batch.batch_id, batch.sourceType || batch.source_type, sourceReference);
          }
        });

        batchUsageMovementRows.forEach(function (movement) {
          const sameBranch = !branchId || String(movement.storeId || movement.store_id || "") === branchId;
          const sourceReference = String(movement.batchSourceReference || "").trim();
          const movementReference = String(movement.referenceNumber || "").trim();
          const matchesReference = isSaleOrRefund
            ? movementReference === eventReference
            : sourceReference === eventReference;
          if (sameBranch && matchesReference) {
            addBatch(movement.batchId, movement.batchSourceType, sourceReference);
          }
        });

        const transferDirection = eventType.includes("transfer out")
          ? "transfer_out"
          : eventType.includes("transfer in")
            ? "transfer_in"
            : "";
        if (transferDirection) {
          batchTransferMovementRows.forEach(function (movement) {
            const sameDirection = movement.movementType === transferDirection;
            const sameReference = String(movement.orderNumber || "").trim() === eventReference;
            const eventStoreId = event.storeId || event.store_id || branchId;
            const sameBranch = !eventStoreId || String(movement.storeId) === String(eventStoreId);
            const sameProduct = !productId || Number(movement.productId) === productId;
            if (sameDirection && sameReference && sameBranch && sameProduct) {
              addBatch(movement.batchId, movement.batchSourceType, movement.batchSourceReference);
            }
          });
        }
      }

      const details = Array.from(batchesById.values());
      return {
        batch: details.map(function (detail) { return detail.batch; }).join(", ") || String.fromCharCode(8212),
        source: Array.from(sourcesByKey.values()).join(", ") || String.fromCharCode(8212)
      };
    }

    function detail(label, value) {
      const item = document.createElement("div");
      const labelEl = document.createElement("span");
      labelEl.textContent = label;
      const valueEl = document.createElement("strong");
      valueEl.textContent = value ?? "-";
      item.append(labelEl, valueEl);
      return item;
    }

    function detailSection(title) {
      const section = document.createElement("section");
      section.className = "valuation-detail-section";
      const heading = document.createElement("h3");
      heading.textContent = title;
      section.appendChild(heading);
      return section;
    }

    function createDataTableShell(headers) {
      const wrap = document.createElement("div");
      wrap.className = "valuation-inner-wrap";
      const tableEl = document.createElement("table");
      tableEl.className = "valuation-inner-table keep-table";
      const thead = document.createElement("thead");
      const headerRow = document.createElement("tr");
      headers.forEach(function (header) {
        const th = document.createElement("th");
        th.textContent = header;
        headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);

      const tbodyEl = document.createElement("tbody");
      tableEl.append(thead, tbodyEl);
      wrap.appendChild(tableEl);
      return { wrap: wrap, tbody: tbodyEl };
    }

    async function appendMappedRowsInChunks(parent, rows, rowMapper, token) {
      const chunkSize = 150;
      for (let index = 0; index < rows.length; index += chunkSize) {
        if (token !== renderToken) return;
        const fragment = document.createDocumentFragment();
        rows.slice(index, index + chunkSize).forEach(function (row) {
          fragment.appendChild(createMappedRow(rowMapper(row)));
        });
        parent.appendChild(fragment);
        if (index + chunkSize < rows.length) await nextFrame();
      }
    }

    function renderMovementPage(tbody, token) {
      const totalPages = Math.max(1, Math.ceil(movementFilteredRows.length / movementRowsPerPage));
      movementCurrentPage = Math.min(Math.max(1, movementCurrentPage), totalPages);

      const startIndex = (movementCurrentPage - 1) * movementRowsPerPage;
      const visible = movementFilteredRows.slice(startIndex, startIndex + movementRowsPerPage);

      updateInnerPagination("movement", movementFilteredRows.length, totalPages);

      tbody.replaceChildren();

      if (!visible.length) {
        const row = document.createElement("tr");
        row.className = "empty-row";
        const cell = document.createElement("td");
        cell.colSpan = 7;
        cell.textContent = "No stock movement history found for this item.";
        row.appendChild(cell);
        tbody.appendChild(row);
        return;
      }

      appendMappedRowsInChunks(tbody, visible, function (event) {
        const direction = movementDirection(event);
        const batchDetails = movementBatchDetails(event);
        return [
          formatDateOnly(event.date),
          movementName(event),
          batchDetails.batch,
          batchDetails.source,
          { text: signed(event.quantityChange), className: direction.className },
          event.performedBy || "System",
          statusBadge(movementStatus(event), direction.className)
        ];
      }, token);
    }

    function renderAdjustmentPage(tbody, token) {
      const totalPages = Math.max(1, Math.ceil(adjustmentFilteredRows.length / adjustmentRowsPerPage));
      adjustmentCurrentPage = Math.min(Math.max(1, adjustmentCurrentPage), totalPages);

      const startIndex = (adjustmentCurrentPage - 1) * adjustmentRowsPerPage;
      const visible = adjustmentFilteredRows.slice(startIndex, startIndex + adjustmentRowsPerPage);

      updateInnerPagination("adjustment", adjustmentFilteredRows.length, totalPages);

      tbody.replaceChildren();

      if (!visible.length) {
        const row = document.createElement("tr");
        row.className = "empty-row";
        const cell = document.createElement("td");
        cell.colSpan = 4;
        cell.textContent = "No inventory adjustments found for this item.";
        row.appendChild(cell);
        tbody.appendChild(row);
        return;
      }

      appendMappedRowsInChunks(tbody, visible, function (event) {
        const direction = movementDirection(event);
        return [
          formatDateOnly(event.date),
          event.reason || event.type || "-",
          { text: signed(event.quantityChange), className: direction.className },
          event.discrepancyReason || event.reference || "No remarks"
        ];
      }, token);
    }

    function createInnerPagination(type) {
      const container = document.createElement("div");
      container.className = "table-footer";
      container.dataset.innerPagination = type;

      container.innerHTML =
        '<div class="pager">' +
          '<button class="previous-page" type="button">Previous</button>' +
          '<button class="next-page" type="button">Next</button>' +
          '<span>Page:</span>' +
          '<input class="small-input page-input" type="text" inputmode="numeric" value="1">' +
          '<span data-page-total>of 1</span>' +
        '</div>' +
        '<div class="table-settings">' +
          '<span>Rows per page:</span>' +
          '<select class="rows-select">' +
            '<option value="10">10</option>' +
            '<option value="25">25</option>' +
            '<option value="50">50</option>' +
            '<option value="100">100</option>' +
          '</select>' +
        '</div>';
      const previous = container.querySelector(".previous-page");
      const next = container.querySelector(".next-page");
      const pageInput = container.querySelector(".page-input");
      const totalSpan = container.querySelector("[data-page-total]");
      const rowsSelect = container.querySelector(".rows-select");

      previous.addEventListener("click", function () {
        if (type === "batch-usage") {
          if (batchUsageCurrentPage <= 1) return;
          batchUsageCurrentPage--;
          renderBatchUsagePage(container.previousSibling.querySelector("tbody"), renderToken);
        } else if (type === "movement") {
          if (movementCurrentPage <= 1) return;
          movementCurrentPage--;
          renderMovementPage(container.previousSibling.querySelector("tbody"), renderToken);
        } else {
          if (type === "adjustment") {
            if (adjustmentCurrentPage <= 1) return;
            adjustmentCurrentPage--;
            renderAdjustmentPage(container.previousSibling.querySelector("tbody"), renderToken);
          } else {
            if (batchCurrentPage <= 1) return;
            batchCurrentPage--;
            renderBatchExpiryPage(container.previousSibling.querySelector("tbody"), renderToken);
          }
        }
      });

      next.addEventListener("click", function () {
        const totalPages = Number(container.dataset.totalPages || 1);
        if (type === "batch-usage") {
          if (batchUsageCurrentPage >= totalPages) return;
          batchUsageCurrentPage++;
          renderBatchUsagePage(container.previousSibling.querySelector("tbody"), renderToken);
        } else if (type === "movement") {
          if (movementCurrentPage >= totalPages) return;
          movementCurrentPage++;
          renderMovementPage(container.previousSibling.querySelector("tbody"), renderToken);
        } else {
          if (type === "adjustment") {
            if (adjustmentCurrentPage >= totalPages) return;
            adjustmentCurrentPage++;
            renderAdjustmentPage(container.previousSibling.querySelector("tbody"), renderToken);
          } else {
            if (batchCurrentPage >= totalPages) return;
            batchCurrentPage++;
            renderBatchExpiryPage(container.previousSibling.querySelector("tbody"), renderToken);
          }
        }
      });

      pageInput.addEventListener("change", function () {
        const totalPages = Number(container.dataset.totalPages || 1);
        const value = Number(pageInput.value);
        const nextPage = Number.isFinite(value) ? Math.min(Math.max(1, Math.trunc(value)), totalPages) : 1;
        if (type === "batch-usage") {
          batchUsageCurrentPage = nextPage;
          renderBatchUsagePage(container.previousSibling.querySelector("tbody"), renderToken);
        } else if (type === "movement") {
          movementCurrentPage = nextPage;
          renderMovementPage(container.previousSibling.querySelector("tbody"), renderToken);
        } else {
          if (type === "adjustment") {
            adjustmentCurrentPage = nextPage;
            renderAdjustmentPage(container.previousSibling.querySelector("tbody"), renderToken);
          } else {
            batchCurrentPage = nextPage;
            renderBatchExpiryPage(container.previousSibling.querySelector("tbody"), renderToken);
          }
        }
      });

      rowsSelect.addEventListener("change", function () {
        const size = Number(rowsSelect.value);
        const valid = [10, 25, 50, 100].includes(size) ? size : 10;
        if (type === "batch-usage") {
          batchUsageRowsPerPage = valid;
          batchUsageCurrentPage = 1;
          renderBatchUsagePage(container.previousSibling.querySelector("tbody"), renderToken);
        } else if (type === "movement") {
          movementRowsPerPage = valid;
          movementCurrentPage = 1;
          renderMovementPage(container.previousSibling.querySelector("tbody"), renderToken);
        } else {
          if (type === "adjustment") {
            adjustmentRowsPerPage = valid;
            adjustmentCurrentPage = 1;
            renderAdjustmentPage(container.previousSibling.querySelector("tbody"), renderToken);
          } else {
            batchRowsPerPage = valid;
            batchCurrentPage = 1;
            renderBatchExpiryPage(container.previousSibling.querySelector("tbody"), renderToken);
          }
        }
      });

      return { container };
    }

    function updateInnerPagination(type, totalRows, totalPages) {
      const container = page.querySelector('[data-inner-pagination="' + type + '"]');
      if (!container) return;

      const pageInput = container.querySelector(".page-input");
      const totalSpan = container.querySelector("[data-page-total]");
      const rowsSelect = container.querySelector(".rows-select");
      const previous = container.querySelector(".previous-page");
      const next = container.querySelector(".next-page");

      const pageCount = Math.max(1, Number(totalPages) || 1);
      container.dataset.totalPages = String(pageCount);

      if (type === "batch-usage") {
        pageInput.value = String(batchUsageCurrentPage);
        rowsSelect.value = String(batchUsageRowsPerPage);
        previous.disabled = batchUsageCurrentPage <= 1 || totalRows <= 0;
        next.disabled = batchUsageCurrentPage >= pageCount || totalRows <= 0;
      } else if (type === "movement") {
        pageInput.value = String(movementCurrentPage);
        rowsSelect.value = String(movementRowsPerPage);
        previous.disabled = movementCurrentPage <= 1 || totalRows <= 0;
        next.disabled = movementCurrentPage >= pageCount || totalRows <= 0;
      } else if (type === "adjustment") {
        pageInput.value = String(adjustmentCurrentPage);
        rowsSelect.value = String(adjustmentRowsPerPage);
        previous.disabled = adjustmentCurrentPage <= 1 || totalRows <= 0;
        next.disabled = adjustmentCurrentPage >= pageCount || totalRows <= 0;
      } else {
        pageInput.value = String(batchCurrentPage);
        rowsSelect.value = String(batchRowsPerPage);
        previous.disabled = batchCurrentPage <= 1 || totalRows <= 0;
        next.disabled = batchCurrentPage >= pageCount || totalRows <= 0;
      }

      totalSpan.textContent = "of " + pageCount;
    }

    function createMappedRow(values) {
      const tr = document.createElement("tr");
      values.forEach(function (cellValue) {
        const td = document.createElement("td");
        if (cellValue && cellValue.nodeType) {
          td.appendChild(cellValue);
        } else if (cellValue && typeof cellValue === "object") {
          td.textContent = cellValue.text ?? "";
          if (cellValue.className) td.className = cellValue.className;
        } else {
          td.textContent = cellValue ?? "";
        }
        tr.appendChild(td);
      });
      return tr;
    }

    function emptyMessage(message) {
      const paragraph = document.createElement("p");
      paragraph.className = "valuation-empty";
      paragraph.textContent = message;
      return paragraph;
    }

    function replaceWithHtml(element, html) {
      const template = document.createElement("template");
      template.innerHTML = html;
      element.replaceChildren(template.content.cloneNode(true));
    }

    function errorPanel(message) {
      return '<div class="empty-panel"><div><h2>' + escapeHtml(message) + '</h2><p>Return to Inventory Valuation and select an item row.</p><a class="secondary-button back-button" href="' + escapeHtml(valuationListUrl()) + '">\u2190 Back</a></div></div>';
    }

    function renderBranchFilter() {
      if (!storeFilter || !storeFilterWrap) return;
      if (branches.length <= 1) {
        if (storeFilterRow) storeFilterRow.hidden = true;
        storeFilterWrap.hidden = true;
        storeFilter.replaceChildren();
        if (branches.length === 1) selectedBranchId = String(branches[0].id);
        return;
      }
      if (storeFilterRow) storeFilterRow.hidden = false;
      storeFilterWrap.hidden = false;
      storeFilter.replaceChildren(createOption("", "All Branches"));
      branches.forEach(function (store) {
        storeFilter.appendChild(createOption(store.id, store.name));
      });
      storeFilter.value = selectedBranchId;
      refreshFilterControls();
    }

    function refreshFilterControls() {
      if (window.SakamotoSystemSelects && typeof window.SakamotoSystemSelects.refresh === "function") {
        window.SakamotoSystemSelects.refresh(page);
      }
      if (typeof window.SakamotoResizeFilterSelects !== "function") return;
      window.setTimeout(function () {
        window.SakamotoResizeFilterSelects(page);
      }, 0);
    }

    function createBranchFilter(selectId) {
      if (branches.length <= 1) return null;
      const label = document.createElement("label");
      label.className = "filter-control valuation-store-filter";
      label.setAttribute("for", selectId);
      label.appendChild(createBranchIcon());
      const select = document.createElement("select");
      select.id = selectId;
      select.setAttribute("aria-label", "Branch filter");
      select.dataset.menuSkipSelected = "true";
      select.appendChild(createOption("", "All Branches"));
      branches.forEach(function (store) {
        select.appendChild(createOption(store.id, store.name));
      });
      select.value = selectedBranchId;
      label.appendChild(select);
      return label;
    }

    function createOption(value, text) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      return option;
    }

    function uniqueStores(values) {
      const seen = new Set();
      return (values || []).map(function (store) {
        return {
          id: store.id,
          name: String(store.name || "").trim()
        };
      }).filter(function (store) {
        const key = String(store.id || store.name.toLowerCase());
        if (!store.name || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    function createBranchIcon() {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      ["M4 10h16l-1-5H5l-1 5z", "M5 10v10h14V10"].forEach(function (d) {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d);
        svg.appendChild(path);
      });
      return svg;
    }

    function initialBranchId() {
      const queryBranchId = new URLSearchParams(window.location.search).get("store");
      if (queryBranchId && branches.some(function (store) { return String(store.id) === String(queryBranchId); })) return String(queryBranchId);
      return branches.length === 1 ? String(branches[0].id) : "";
    }

    function productVisibleForBranch(product) {
      if (!selectedBranchId) return true;
      return hasBranchInventory(product, selectedBranchId);
    }

    function hasBranchInventory(product, storeId) {
      const id = String(storeId || "");
      if (!id) return false;
      return (product.storeStocks || product.store_stocks || []).some(function (row) {
        return String(row.storeId || row.store_id) === id;
      });
    }

    function stockForContext(product) {
      if (!selectedBranchId) return stockNumber(product.inStock);
      const stock = (product.storeStocks || product.store_stocks || []).find(function (row) {
        return String(row.storeId || row.store_id) === String(selectedBranchId);
      });
      return stockNumber(stock ? (stock.inStock ?? stock.in_stock) : 0);
    }

    function eventMatchesBranch(row) {
      if (!selectedBranchId) return true;
      const ids = row.storeIds || row.store_ids || (row.storeId || row.store_id ? [row.storeId || row.store_id] : []);
      return ids.map(String).includes(String(selectedBranchId));
    }

    function valuationListPageName() {
      return window.location.pathname.toLowerCase().includes("/manager/") ? "Inventory-valuation.html" : "inventory-valuation.html";
    }

    function valuationListUrl() {
      return valuationListPageName() + (selectedBranchId ? "?branch=" + encodeURIComponent(selectedBranchId) : "");
    }

    function dedupeEvents(rows) {
      const seen = new Set();
      return rows.filter(function (row) {
        const key = eventKey(row);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    function eventKey(row) {
      return [
        row.reference || "",
        row.date || "",
        normalize(row.type),
        stockNumber(row.quantityChange),
        stockNumber(row.stockAfter)
      ].join("|");
    }

    function duplicateEventKey(row) {
      return [
        row.reference || "",
        normalize(row.type),
        stockNumber(row.quantityChange),
        stockNumber(row.stockAfter)
      ].join("|");
    }

    function uniqueProducts(rows) {
      const seen = new Set();
      return rows.filter(function (product) {
        if (!product || !product.id) return false;
        const key = String(product.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    function debounce(callback, delay) {
      let timeoutId;
      return function () {
        window.clearTimeout(timeoutId);
        timeoutId = window.setTimeout(callback, delay);
      };
    }

    function nextFrame() {
      return new Promise(function (resolve) {
        if (window.requestAnimationFrame) {
          window.requestAnimationFrame(function () { resolve(); });
        } else {
          window.setTimeout(resolve, 0);
        }
      });
    }

    function costPrice(product) {
      if (selectedBranchId) {
        const stock = (product.storeStocks || product.store_stocks || []).find(function (row) {
          return String(row.storeId || row.store_id) === String(selectedBranchId);
        });
        const branchCost = positiveCost(stock && (stock.defaultPurchaseCost ?? stock.default_purchase_cost));
        if (branchCost !== null) return branchCost;
        const branchEffectiveCost = positiveCost(stock && (stock.effectiveCost ?? stock.effective_cost));
        if (branchEffectiveCost !== null) return branchEffectiveCost;
        const latestBranchCost = positiveCost(stock && (stock.latestInventoryCost ?? stock.latest_inventory_cost));
        if (latestBranchCost !== null) return latestBranchCost;
      }
      return positiveCost(product.defaultPurchaseCost ?? product.default_purchase_cost) ??
        positiveCost(product.effectiveCost ?? product.effective_cost) ??
        positiveCost(product.cost) ??
        positiveCost(product.latestInventoryCost ?? product.latest_inventory_cost) ??
        0;
    }

    function positiveCost(value) {
      const number = Number(value);
      return Number.isFinite(number) && number > 0 ? number : null;
    }

    function stockNumber(value) {
      const number = Number(value || 0);
      return Number.isFinite(number) ? number : 0;
    }

    function nullableStock(value) {
      if (value === null || value === undefined || value === "") return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }

    function formatStock(value) {
      const number = stockNumber(value);
      return Number.isInteger(number) ? String(number) : number.toFixed(3).replace(/\.?0+$/, "");
    }

    function signed(value) {
      const number = stockNumber(value);
      return (number > 0 ? "+" : "") + formatStock(number);
    }

    function inventoryCountExplanation(discrepancyQuantity, costDifference) {
      const difference = stockNumber(discrepancyQuantity);
      const valueDifference = Number(costDifference || 0);
      if (difference < 0) {
        return formatStock(Math.abs(difference)) + " item" + (Math.abs(difference) === 1 ? "" : "s") +
          " deducted (" + formatPeso(Math.abs(valueDifference)) + " decrease)";
      }
      if (difference > 0) {
        return formatStock(difference) + " item" + (difference === 1 ? "" : "s") +
          " added (" + formatPeso(Math.abs(valueDifference)) + " increase)";
      }
      return "No item adjustment (PHP 0.00 change)";
    }

    function formatPeso(value) {
      const number = Number(value || 0);
      const sign = number < 0 ? "-" : "";
      return sign + "PHP " + Math.abs(number).toFixed(2);
    }

    function formatDate(value) {
      if (!value) return "-";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "-";
      return date.toLocaleString("en-US", { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    }

    function formatDateOnly(value) {
      if (!value) return "-";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "-";
      return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" });
    }

    function normalize(value) {
      return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    }

    function displayAdjustmentType(value) {
      const key = normalize(value);
      if (key === "receive items" || key === "received items" || key === "purchase order") return "Purchase Order";
      if (key === "transfer sent" || key === "transfer out") return "Transfer Out";
      if (key === "transfer received" || key === "transfer in") return "Transfer In";
      if (key === "expired item") return "Expired";
      if (key === "manual correction" || key === "stock adjustment" || key === "adjustment") return "Manual Adjustment";
      if (key === "inventory count") return "Inventory Count";
      return value || "Manual Adjustment";
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }

    function addStyles() {
      if (document.querySelector("#inventory-valuation-page-styles")) return;
      const style = document.createElement("style");
      style.id = "inventory-valuation-page-styles";
      style.textContent = [
        ".valuation-page{display:grid;gap:18px;width:100%;overflow:visible;}",
        ".valuation-filters{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:10px!important;width:100%;padding:0!important;overflow:visible!important;position:relative!important;z-index:13000!important;}",
        ".valuation-filters[hidden]{display:none!important;}",
        ".valuation-filters .filter-group{display:flex;align-items:center;justify-content:flex-start;gap:10px;min-width:0;overflow:visible!important;position:relative!important;z-index:13000!important;}",
        ".valuation-filters .valuation-store-filter{margin:0!important;overflow:visible!important;position:relative!important;z-index:13000!important;}",
        ".valuation-filters .valuation-store-filter.system-select-open{z-index:14000!important;}",
        ".valuation-page .system-select-menu{z-index:14001!important;max-height:min(360px,calc(100vh - 150px))!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain!important;}",
        ".valuation-page .panel,.valuation-page .table-wrap{position:relative!important;z-index:1!important;}",
        ".valuation-page .table-wrap{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:auto!important;padding-bottom:6px!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important;}",
        ".valuation-page .panel-header{box-sizing:border-box;display:flex!important;align-items:center!important;justify-content:space-between!important;flex-wrap:nowrap!important;gap:16px!important;width:100%;padding-left:18px!important;padding-right:18px!important;}",
        ".valuation-page .panel-header h2{flex:0 1 auto;margin:0;line-height:1.25;}",
        ".valuation-toolbar{display:flex;align-items:center;justify-content:flex-end;gap:10px;min-width:0;margin-left:auto;}",
        ".valuation-toolbar .search-field{margin-left:auto!important;}",
        ".owner-page .valuation-page,.manager-page .valuation-page{gap:18px!important;width:100%!important;max-width:100%!important;}",
        ".owner-page .valuation-page .po-filters-bar.owner-profile-toolbar-host,.manager-page .valuation-page .po-filters-bar.manager-profile-toolbar-host{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:flex-start!important;flex-wrap:nowrap!important;gap:12px!important;width:100%!important;padding-top:8px!important;overflow:visible!important;}",
        ".owner-page .valuation-page .po-filters-bar.owner-profile-toolbar-host>.filter-group,.manager-page .valuation-page .po-filters-bar.manager-profile-toolbar-host>.filter-group{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex-wrap:wrap!important;flex:1 1 auto!important;min-width:0!important;width:auto!important;margin-left:0!important;margin-right:0!important;}",
        ".owner-page .valuation-page .po-filters-bar.owner-profile-toolbar-host .filter-control,.manager-page .valuation-page .po-filters-bar.manager-profile-toolbar-host .filter-control{flex:0 0 auto!important;}",
        ".owner-page .valuation-page .po-filters-bar.owner-profile-toolbar-host>.owner-user-card,.manager-page .valuation-page .po-filters-bar.manager-profile-toolbar-host>.manager-user-card{flex:0 0 auto!important;margin-left:auto!important;margin-right:0!important;margin-bottom:0!important;align-self:center!important;}",
        ".owner-page .valuation-page .panel-header,.manager-page .valuation-page .panel-header{min-height:60px!important;padding:0 18px!important;}",
        ".owner-page .valuation-page .valuation-toolbar,.manager-page .valuation-page .valuation-toolbar{flex:1 1 auto!important;justify-content:flex-end!important;flex-wrap:nowrap!important;margin-left:auto!important;}",
        ".valuation-table{width:max-content!important;min-width:920px!important;max-width:none!important;border-collapse:collapse;table-layout:auto!important;}",
        ".valuation-table th,.valuation-table td{border-bottom:1px solid #e5e7eb;padding:12px;text-align:left;white-space:nowrap;}",
        ".valuation-table th{background:#f7f8fa;color:#4b5563;font-size:.82rem;font-weight:700;}",
        ".valuation-row{cursor:pointer;}",
        ".valuation-row:hover{background:#f9fafb;}",
        ".valuation-row:focus{outline:2px solid #2563eb;outline-offset:-2px;background:#f9fafb;}",
        ".valuation-details-panel{display:grid;gap:0;padding:0;overflow:hidden;background:transparent!important;border:0!important;box-shadow:none!important;}",
        ".valuation-details-header{display:grid;align-items:start;justify-content:start;gap:12px;padding:0 0 14px;border:0;}",
        ".valuation-details-header h2{margin:0;color:#111827;font-size:1.35rem;font-weight:800;line-height:1.2;}",
        ".valuation-details-actions{order:-1;display:flex;align-items:center;justify-content:flex-start;gap:14px;flex-wrap:nowrap;min-width:0;}",
        ".valuation-details-actions .back-button{min-height:38px;padding:0 14px;display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap;}",
        ".valuation-details-actions .valuation-store-filter{height:38px;min-height:38px;margin:0!important;}",
        ".valuation-details-actions .valuation-store-filter select{min-width:0;}",
        ".valuation-details-actions .valuation-store-filter .system-select-button{height:36px;min-height:36px;}",
        ".valuation-details-body{display:grid;gap:14px;padding:0;}",
        ".valuation-summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;}",
        ".valuation-summary-card{border:1px solid #e5e7eb;background:#fff;padding:16px;display:grid;gap:7px;border-radius:8px;box-shadow:0 8px 20px rgba(15,23,42,.06);min-height:100px;align-content:start;}",
        ".valuation-summary-card span{color:#6b7280;font-size:.76rem;font-weight:700;text-transform:uppercase;}",
        ".valuation-summary-card strong{color:#111827;font-size:1.34rem;font-weight:800;line-height:1.1;overflow-wrap:anywhere;}",
        ".valuation-summary-card small{color:#6b7280;font-size:.8rem;line-height:1.35;}",
        ".valuation-summary-card.is-positive strong{color:#15803d;}",
        ".valuation-summary-card.is-negative strong{color:#b91c1c;}",
        ".valuation-summary-card.is-warning strong{color:#92400e;}",
        ".valuation-detail-section{display:grid;gap:14px;background:#fff;border:1px solid #e5e7eb;border-radius:8px;box-shadow:0 8px 20px rgba(15,23,42,.05);padding:16px;}",
        ".valuation-history-section{min-width:0;}",
        ".valuation-history-section .valuation-inner-wrap{box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;}",
        ".valuation-detail-section h3{margin:0;color:#111827;font-size:1rem;font-weight:800;}",
        ".valuation-detail-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;}",
        ".valuation-detail-grid div{border:1px solid #eef0f3;background:#f9fafb;padding:12px;display:grid;gap:5px;border-radius:6px;min-width:0;}",
        ".valuation-detail-grid span{color:#6b7280;font-size:.78rem;font-weight:600;}",
        ".valuation-detail-grid strong{color:#111827;font-size:.92rem;font-weight:800;overflow-wrap:anywhere;}",
        ".valuation-inner-wrap{overflow-y:auto;overflow-x:auto;border:0;max-height:420px;position:relative;}",
        ".valuation-inner-table{width:100%;border-collapse:collapse;min-width:680px;}",
        ".valuation-inner-table th,.valuation-inner-table td{border-bottom:1px solid #e5e7eb;padding:12px;text-align:left;font-size:.86rem;vertical-align:middle;}",
        ".valuation-history-section .valuation-inner-table th:first-child,.valuation-history-section .valuation-inner-table td:first-child{min-width:110px;white-space:nowrap;}",
        ".valuation-inner-table th{background:#111827;color:#fff;font-size:.78rem;font-weight:800;position:sticky;top:0;z-index:2;}",
        ".valuation-inner-table tr:last-child td{border-bottom:0;}",
        ".valuation-expiry-batches .valuation-inner-table{min-width:1020px;}",
        ".valuation-batch-usage .valuation-inner-table{min-width:1280px;}",
        ".valuation-status-badge{display:inline-flex;align-items:center;justify-content:center;border-radius:999px;padding:4px 10px;font-size:.72rem;font-weight:800;white-space:nowrap;}",
        ".valuation-status-badge.is-positive{background:#dcfce7;color:#166534;}",
        ".valuation-status-badge.is-negative{background:#fee2e2;color:#991b1b;}",
        ".valuation-status-badge.is-neutral{background:#f3f4f6;color:#374151;}",
        ".valuation-status-badge.is-warning{background:#fef3c7;color:#92400e;}",
        ".valuation-empty{margin:0;color:#6b7280;font-size:.88rem;}",
        ".is-positive{color:#166534;}",
        ".is-negative{color:#991b1b;}",
        ".is-neutral{color:#374151;}",
        "@media(max-width:980px){.valuation-summary-grid,.valuation-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}",
        "@media(max-width:760px){.valuation-filters .filter-group,.valuation-filters .valuation-store-filter{width:100%!important;max-width:none!important}.valuation-filters .valuation-store-filter select{flex:1 1 auto!important;min-width:0!important}.valuation-page .panel-header{align-items:flex-start!important;flex-direction:column!important;flex-wrap:wrap!important;gap:12px!important;padding:10px 12px 12px!important;text-align:left!important}.valuation-page .panel-header h2{align-self:flex-start!important;justify-self:start!important;text-align:left!important;width:100%!important}.valuation-toolbar{align-items:stretch!important;flex:0 0 auto!important;flex-basis:auto!important;flex-direction:column!important;margin-left:0!important;min-height:0!important;width:100%!important}.valuation-toolbar .search-field{width:100%!important;max-width:none!important;min-width:0!important;flex:0 0 auto!important;margin-left:0!important}.valuation-toolbar .search-field input{width:100%!important;max-width:none!important;min-width:0!important;flex:1 1 auto!important}.owner-page .valuation-page .po-filters-bar.owner-profile-toolbar-host,.manager-page .valuation-page .po-filters-bar.manager-profile-toolbar-host{align-items:center!important;flex-direction:row!important;flex-wrap:wrap!important;gap:12px!important;width:100%!important}.owner-page .valuation-page .po-filters-bar.owner-profile-toolbar-host>.filter-group,.manager-page .valuation-page .po-filters-bar.manager-profile-toolbar-host>.filter-group{order:2!important;flex:1 0 100%!important;width:100%!important}.owner-page .valuation-page .po-filters-bar.owner-profile-toolbar-host>.owner-user-card,.manager-page .valuation-page .po-filters-bar.manager-profile-toolbar-host>.manager-user-card{order:1!important;align-self:center!important;margin-left:auto!important;margin-right:0!important}.valuation-details-header{align-items:stretch;justify-content:stretch}.valuation-details-actions{align-items:stretch;flex-direction:column;gap:10px}.valuation-details-actions .back-button,.valuation-details-actions .valuation-store-filter,.valuation-details-actions .valuation-store-filter select,.valuation-details-actions .valuation-store-filter .system-select-button{width:100%!important;max-width:none!important}.valuation-detail-grid,.valuation-summary-grid{grid-template-columns:1fr}.valuation-inner-table{min-width:620px}}",
        "@media(max-width:760px){.owner-page .valuation-page .table-wrap,.manager-page .valuation-page .table-wrap{display:block!important;max-height:none!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:visible!important;width:100%!important;-webkit-overflow-scrolling:touch!important}.owner-page .valuation-page .valuation-table,.manager-page .valuation-page .valuation-table{display:table!important;min-width:760px!important;width:max-content!important}.owner-page .valuation-page .valuation-table thead,.manager-page .valuation-page .valuation-table thead{display:table-header-group!important}.owner-page .valuation-page .valuation-table tbody,.manager-page .valuation-page .valuation-table tbody{display:table-row-group!important}.owner-page .valuation-page .valuation-table tr,.manager-page .valuation-page .valuation-table tr{display:table-row!important;padding:0!important}.owner-page .valuation-page .valuation-table th,.owner-page .valuation-page .valuation-table td,.manager-page .valuation-page .valuation-table th,.manager-page .valuation-page .valuation-table td{display:table-cell!important;text-align:left!important;vertical-align:middle!important;white-space:nowrap!important;width:auto!important}.owner-page .valuation-page .valuation-table td::before,.manager-page .valuation-page .valuation-table td::before{content:none!important;display:none!important}}",
        "@media(max-width:760px){.owner-page .valuation-page .panel-header,.manager-page .valuation-page .panel-header{padding:12px!important;}}",
        "@media(max-width:760px){.owner-page .valuation-page .search-field,.manager-page .valuation-page .search-field{height:38px!important;min-height:38px!important;max-height:38px!important;flex:0 0 auto!important}.owner-page .valuation-page .search-field input,.manager-page .valuation-page .search-field input{height:36px!important;min-height:0!important;max-height:36px!important;flex:1 1 auto!important}}",
        "@media(max-width:760px){.owner-page .valuation-page .valuation-filters:not([hidden]),.manager-page .valuation-page .valuation-filters:not([hidden]){display:flex!important;align-items:stretch!important;flex-direction:column!important;flex-wrap:nowrap!important;gap:10px!important;width:100%!important}.owner-page .valuation-page .valuation-filters>.filter-group,.manager-page .valuation-page .valuation-filters>.filter-group{display:flex!important;align-items:stretch!important;flex-direction:column!important;flex-wrap:nowrap!important;gap:10px!important;width:100%!important}.owner-page .valuation-page .valuation-store-filter,.manager-page .valuation-page .valuation-store-filter,.owner-page .valuation-page .valuation-store-filter select,.manager-page .valuation-page .valuation-store-filter select,.owner-page .valuation-page .valuation-store-filter .system-select-button,.manager-page .valuation-page .valuation-store-filter .system-select-button{max-width:none!important;min-width:0!important;width:100%!important}.owner-page .valuation-page .valuation-store-filter,.manager-page .valuation-page .valuation-store-filter{height:38px!important;min-height:38px!important}.owner-page .valuation-page .valuation-store-filter .system-select-button,.manager-page .valuation-page .valuation-store-filter .system-select-button{height:36px!important;min-height:36px!important;justify-content:flex-start!important}.owner-page .valuation-page .valuation-store-filter .system-select-label,.manager-page .valuation-page .valuation-store-filter .system-select-label{min-width:0!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important}}",
        "@media(min-width:1025px){.owner-page .valuation-page,.manager-page .valuation-page{grid-template-columns:minmax(0,1fr)!important;justify-content:stretch!important}.owner-page .valuation-page>.panel,.manager-page .valuation-page>.panel{box-sizing:border-box!important;justify-self:stretch!important;max-width:none!important;min-width:0!important;width:100%!important}.owner-page .valuation-page .table-wrap,.manager-page .valuation-page .table-wrap{box-sizing:border-box!important;max-width:none!important;min-width:0!important;width:100%!important}.owner-page .valuation-page .valuation-table,.manager-page .valuation-page .valuation-table{min-width:920px!important;table-layout:auto!important;width:100%!important}.owner-page.inventory-valuation-details-view .valuation-page>.valuation-details-panel,.manager-page.inventory-valuation-details-view .valuation-page>.valuation-details-panel{margin-top:24px!important}}"
      ].join("");
      document.head.appendChild(style);
    }
  });
})();
