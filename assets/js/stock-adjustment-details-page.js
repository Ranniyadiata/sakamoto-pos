(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    addStockAdjustmentDetailsStyles();
    page.dataset.databaseConnected = "true";
    page.innerHTML = [
      '<section class="details-page" aria-label="Stock adjustment details">',
        '<section class="details-card">',
          '<div class="details-topbar">',
            '<a class="back-link" href="stock-adjustments.html">',
              '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"></path></svg>',
              'All Stock Adjustments',
            '</a>',
            '<div class="details-actions">',
              '<div class="more-wrapper">',
                '<button class="more-button" type="button" aria-expanded="false">',
                  'More <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"></path></svg>',
                '</button>',
                '<div class="more-menu" aria-label="More stock adjustment actions">',
                  '<button class="print-button" type="button">PDF</button>',
                '</div>',
              '</div>',
            '</div>',
          '</div>',
          '<div class="summary-section">',
            '<div class="summary-title">',
              '<h1 data-adjustment-number>Loading...</h1>',
              '<span data-adjustment-status>Stock adjustment</span>',
            '</div>',
            '<div class="detail-grid">',
              '<div class="detail-block">',
                '<div class="detail-line"><strong>Date Created:</strong> <span data-adjustment-date>Loading...</span></div>',
                '<div class="detail-line"><strong>Created By:</strong> <span data-adjusted-by>Loading...</span></div>',
              '</div>',
              '<div class="detail-block">',
                '<div class="detail-line"><strong>Branch Name:</strong> <span data-store-name>Loading...</span></div>',
                '<div class="detail-line"><strong>Branch Address:</strong> <span data-store-address>Loading...</span></div>',
              '</div>',
            '</div>',
            '<div class="notes-block"><strong>Notes:</strong><span data-adjustment-notes>Loading...</span></div>',
          '</div>',
          '<section class="items-section" aria-label="Stock adjustment items">',
            '<div class="items-header">',
              '<div class="items-title-group">',
                '<h2>Items</h2>',
                '<span class="table-count" data-items-count>0 items</span>',
              '</div>',
            '</div>',
            '<div class="table-wrap keep-table-wrap inventory-adjustment-items-scroll">',
              '<table class="items-table keep-table">',
                '<thead><tr>',
                  '<th>Item</th>',
                  '<th>Previous Stock</th>',
                  '<th>Current Stock</th>',
                  '<th>Quantity Adjustment</th>',
                  '<th>Stock Value Change</th>',
                  '<th>Reason Details</th>',
                '</tr></thead>',
                '<tbody data-items-body></tbody>',
              '</table>',
            '</div>',
            '<section class="stock-change-summary" aria-label="Stock Change Summary">',
              '<table class="stock-change-summary-table keep-table">',
                '<thead><tr><th scope="col">Summary</th><th scope="col">Result</th></tr></thead>',
                '<tbody>',
                  '<tr><th scope="row">Total Stock Added</th><td data-stock-added>Loading...</td></tr>',
                  '<tr><th scope="row">Total Stock Removed</th><td data-stock-removed>Loading...</td></tr>',
                  '<tr class="net-stock-change-row"><th scope="row">Net Stock Change</th><td data-net-stock-change>Loading...</td></tr>',
                  '<tr><th scope="row">Net Stock Value Change</th><td data-net-stock-value-change>Loading...</td></tr>',
                '</tbody>',
              '</table>',
            '</section>',
            '<div class="table-pagination table-footer inventory-adjustment-pagination" data-items-pagination>',
              '<div class="pager">',
                '<button class="previous-page" type="button" aria-label="Previous page" data-items-prev>Previous</button>',
                '<button class="next-page" type="button" aria-label="Next page" data-items-next>Next</button>',
                '<span>Page:</span>',
                '<input class="small-input" type="text" inputmode="numeric" value="1" aria-label="Current page" data-items-page>',
                '<span data-items-total>of 1</span>',
              '</div>',
              '<div class="table-settings">',
                '<span>Rows per page:</span>',
                '<select class="rows-select" aria-label="Rows per page" data-items-size>',
                  '<option value="10">10</option>',
                  '<option value="25">25</option>',
                  '<option value="50">50</option>',
                  '<option value="100">100</option>',
                '</select>',
              '</div>',
            '</div>',
          '</section>',
          '<p class="count-page-error" data-page-error role="alert" hidden></p>',
        '</section>',
        '<div class="stock-change-calculation" data-stock-calculation aria-label="Stock change calculation"></div>',
      '</section>'
    ].join("");

    const itemsBody = page.querySelector("[data-items-body]");
    const moreWrapper = page.querySelector(".more-wrapper");
    const moreButton = page.querySelector(".more-button");
    const printButton = page.querySelector(".print-button");
    const previousItemsPageButton = page.querySelector("[data-items-prev]");
    const nextItemsPageButton = page.querySelector("[data-items-next]");
    const itemsPageInput = page.querySelector("[data-items-page]");
    const itemsTotalLabel = page.querySelector("[data-items-total]");
    const itemsPageSizeSelect = page.querySelector("[data-items-size]");
    if (!previousItemsPageButton || !nextItemsPageButton || !itemsPageInput || !itemsTotalLabel || !itemsPageSizeSelect) {
      throw new Error("The stock adjustment pagination controls could not be initialized.");
    }

    let currentAdjustment = null;
    let adjustmentItems = [];
    let currentItemsPage = 1;
    let itemsPerPage = 10;
    setItemsRows([], "Loading stock adjustment...");
    setSummaryValues("Loading...");
    loadDetails();

    page.querySelector(".back-link").addEventListener("click", function (event) {
      event.preventDefault();
      window.location.href = "stock-adjustments.html";
    });
    moreButton.addEventListener("click", function () {
      const isOpen = moreWrapper.classList.toggle("open");
      moreButton.setAttribute("aria-expanded", String(isOpen));
    });
    printButton.addEventListener("click", function () {
      moreWrapper.classList.remove("open");
      moreButton.setAttribute("aria-expanded", "false");
      exportPdf();
    });
    previousItemsPageButton.addEventListener("click", function () {
      if (currentItemsPage <= 1) return;
      currentItemsPage -= 1;
      renderItemsPage();
    });
    nextItemsPageButton.addEventListener("click", function () {
      const totalPages = getItemsTotalPages();
      if (currentItemsPage >= totalPages) return;
      currentItemsPage += 1;
      renderItemsPage();
    });
    itemsPageInput.addEventListener("change", function () {
      const requestedPage = Math.floor(Number(itemsPageInput.value) || 1);
      currentItemsPage = Math.min(Math.max(requestedPage, 1), getItemsTotalPages());
      renderItemsPage();
    });
    itemsPageSizeSelect.addEventListener("change", function () {
      itemsPerPage = Number(itemsPageSizeSelect.value) || 10;
      currentItemsPage = 1;
      renderItemsPage();
    });
    document.addEventListener("click", function (event) {
      if (!moreWrapper.contains(event.target)) {
        moreWrapper.classList.remove("open");
        moreButton.setAttribute("aria-expanded", "false");
      }
    });

    async function loadDetails() {
      const id = selectedStockAdjustmentId();
      if (!id) {
        renderError("No stock adjustment was selected. Go back to Stock Adjustments and open a row.");
        return;
      }

      try {
        const result = await window.SakamotoApi.getStockAdjustment(id);
        const adjustment = result && result.stockAdjustment;
        if (!adjustment) {
          renderError("Stock adjustment was not found.");
          return;
        }
        renderDetails(adjustment);
      } catch (error) {
        renderError(error.message || "Unable to load stock adjustment details.");
      }
    }

    function selectedStockAdjustmentId() {
      const params = new URLSearchParams(window.location.search || "");
      const id = params.get("id") || params.get("adjustment");
      if (id) return id;
      const bareId = String(window.location.search || "").replace(/^\?/, "").trim();
      return bareId && !bareId.includes("=") ? bareId : "";
    }

    function renderDetails(adjustment) {
      currentAdjustment = adjustment;
      const items = Array.isArray(adjustment.items) ? adjustment.items : [];
      page.querySelector("[data-adjustment-number]").textContent =
        adjustment.stockAdjustmentNumber || adjustment.reference || "";
      page.querySelector("[data-adjustment-status]").textContent = "Completed";
      page.querySelector("[data-adjustment-date]").textContent = formatDateTime(adjustment.dateTime || adjustment.createdAt);
      page.querySelector("[data-adjusted-by]").textContent = adjustment.adjustedBy || adjustment.createdBy || "System";
      page.querySelector("[data-store-name]").textContent = adjustment.store || "-";
      page.querySelector("[data-store-address]").textContent = adjustment.storeAddress || "-";
      page.querySelector("[data-adjustment-notes]").textContent = adjustment.notes || "-";
      page.querySelector("[data-items-count]").textContent =
        items.length + (items.length === 1 ? " item" : " items");
      setItemsRows(items, "No items were added to this stock adjustment.");
      renderStockChangeSummary(items);
      page.querySelector(".items-section").hidden = false;
      page.querySelector("[data-page-error]").hidden = true;
      printButton.disabled = false;
    }

    function setItemsRows(items, emptyMessage) {
      adjustmentItems = Array.isArray(items) ? items.slice() : [];
      currentItemsPage = 1;
      renderItemsPage(emptyMessage);
    }

    function getItemsTotalPages() {
      return Math.max(1, Math.ceil(adjustmentItems.length / itemsPerPage));
    }

    function renderItemsPage(emptyMessage) {
      const totalPages = getItemsTotalPages();
      currentItemsPage = Math.min(Math.max(currentItemsPage, 1), totalPages);
      const start = (currentItemsPage - 1) * itemsPerPage;
      const visibleItems = adjustmentItems.slice(start, start + itemsPerPage);
      itemsBody.innerHTML = visibleItems.length
        ? visibleItems.map(renderAdjustmentItemRow).join("")
        : '<tr class="empty-row"><td colspan="6">' + escapeHtml(emptyMessage || "No items were added to this stock adjustment.") + '</td></tr>';
      itemsPageInput.value = String(currentItemsPage);
      itemsTotalLabel.textContent = "of " + totalPages;
      previousItemsPageButton.disabled = !adjustmentItems.length || currentItemsPage <= 1;
      nextItemsPageButton.disabled = !adjustmentItems.length || currentItemsPage >= totalPages;
      itemsPageSizeSelect.disabled = !adjustmentItems.length;
    }

    function renderAdjustmentItemRow(item) {
      const stockChange = getStockChange(item);
      const valueChange = stockChange * getItemCost(item);
      const changeClass = stockChange > 0 ? "difference-positive" : stockChange < 0 ? "difference-negative" : "";
      const skuBarcode = [item.sku, item.barcode].filter(Boolean).join(" / ") || "No barcode";
      const notes = String(item.notes || "").trim();
      const reason = item.reason || "-";
      const reasonDetails = [
        '<div class="reason-breakdown">',
          '<div class="reason-breakdown-entry">',
            '<strong>' + escapeHtml(reason) + '</strong>',
            notes ? '<small>' + escapeHtml(notes) + '</small>' : '',
          '</div>',
        '</div>'
      ].join("");
      return [
        '<tr>',
          '<td><div class="item-name"><strong>' + escapeHtml(item.item || "Unknown item") + '</strong><span>' + escapeHtml(skuBarcode) + '</span></div></td>',
          '<td>' + escapeHtml(formatStockLevel(item.stockBefore)) + '</td>',
          '<td>' + escapeHtml(formatStockLevel(item.stockAfter)) + '</td>',
          '<td class="' + changeClass + '">' + escapeHtml(formatVariance(stockChange)) + '</td>',
          '<td class="' + changeClass + '">' + escapeHtml(formatMoney(valueChange)) + '</td>',
          '<td>' + reasonDetails + '</td>',
        '</tr>'
      ].join("");
    }

    function renderStockChangeSummary(items) {
      const summary = items.reduce(function (result, item) {
        const change = getStockChange(item);
        result.stockAdded += Math.max(change, 0);
        result.stockRemoved += Math.max(-change, 0);
        result.netStockChange += change;
        result.netStockValueChange += change * getItemCost(item);
        return result;
      }, { stockAdded: 0, stockRemoved: 0, netStockChange: 0, netStockValueChange: 0 });

      page.querySelector("[data-stock-added]").textContent = formatNumber(summary.stockAdded) + " pcs";
      page.querySelector("[data-stock-removed]").textContent = formatNumber(summary.stockRemoved) + " pcs";
      page.querySelector("[data-net-stock-change]").textContent = formatVariance(summary.netStockChange);
      page.querySelector("[data-net-stock-value-change]").textContent = formatMoney(summary.netStockValueChange);
      renderStockCalculation(summary, items);
    }

    function renderStockCalculation(summary, items) {
      const calculation = page.querySelector("[data-stock-calculation]");
      if (!calculation) throw new Error("Stock Change calculation container is missing.");
      const valueLines = items.map(function (item) {
        const previousStock = item.stockBefore ?? item.stock_before;
        const currentStock = item.stockAfter ?? item.stock_after;
        return "<li><strong>" + escapeHtml(item.item || "Unknown item") + ":</strong> (Current Stock " +
          formatStockLevel(currentStock) + " − Previous Stock " + formatStockLevel(previousStock) + ") pcs × " +
          formatMoney(getItemCost(item)) + " cost = " +
          formatMoney(getStockChange(item) * getItemCost(item)) + "</li>";
      }).join("");
      calculation.innerHTML =
        "<h3>How the totals are calculated</h3>" +
        "<p><strong>Net Stock Change:</strong> " + formatNumber(summary.stockAdded) + " pcs added − " +
        formatNumber(summary.stockRemoved) + " pcs removed = " + formatVariance(summary.netStockChange) + ".</p>" +
        "<p><strong>Net Stock Value Change:</strong> add each item's (Current Stock − Previous Stock) × unit cost.</p>" +
        (valueLines
          ? "<ul class=\"stock-value-calculation-list\">" + valueLines + "</ul>" +
            "<p><strong>Total value change: " + formatMoney(summary.netStockValueChange) + ".</strong></p>"
          : "<p>There are no stock adjustment items to include in the value calculation yet.</p>");
    }

    function renderError(message) {
      page.querySelector("[data-adjustment-number]").textContent = "Unable to load";
      page.querySelector("[data-adjustment-status]").textContent = "Error";
      page.querySelector(".items-section").hidden = true;
      page.querySelector("[data-page-error]").textContent = message;
      page.querySelector("[data-page-error]").hidden = false;
    }

    function setSummaryValues(value) {
      page.querySelector("[data-stock-added]").textContent = value;
      page.querySelector("[data-stock-removed]").textContent = value;
      page.querySelector("[data-net-stock-change]").textContent = value;
      page.querySelector("[data-net-stock-value-change]").textContent = value;
    }

    function getStockChange(item) {
      const before = item && (item.stockBefore ?? item.stock_before);
      const after = item && (item.stockAfter ?? item.stock_after);
      if (before !== null && before !== undefined && after !== null && after !== undefined) {
        const change = Number(after) - Number(before);
        if (Number.isFinite(change)) return change;
      }
      return Number(item && (item.quantityAdjustment ?? item.quantity_adjustment ?? item.adjustment) || 0);
    }

    function getItemCost(item) {
      return Number(item && (item.itemCost ?? item.item_cost ?? item.cost) || 0);
    }

    function formatDateTime(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleString("en-PH", {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
    }

    function formatNumber(value) {
      const number = Number(value || 0);
      return (Number.isFinite(number) ? number : 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
    }

    function formatStockLevel(value) {
      return value === null || value === undefined ? "-" : formatNumber(value);
    }

    function formatVariance(value) {
      const number = Number(value || 0);
      return (number > 0 ? "+" : "") + formatNumber(number) + " pcs";
    }

    function formatMoney(value) {
      const number = Number(value || 0);
      const safeValue = Number.isFinite(number) ? number : 0;
      const prefix = safeValue < 0 ? "-PHP " : "PHP ";
      return prefix + Math.abs(safeValue).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function exportPdf() {
      if (!currentAdjustment) return;

      const pageWidth = 792;
      const pageHeight = 612;
      const margin = 36;
      const bottomMargin = 42;
      const fontSize = 8;
      const columns = [
        { label: "Item", x: margin, width: 190 },
        { label: "Previous Stock", x: 226, width: 65, align: "right" },
        { label: "Current Stock", x: 291, width: 65, align: "right" },
        { label: "Quantity Adjustment", x: 356, width: 90, align: "right" },
        { label: "Stock Value Change", x: 446, width: 95, align: "right" },
        { label: "Reason Details", x: 541, width: 215 }
      ];
      const rows = adjustmentItems.map(function (item) {
        const itemCode = [item.sku, item.barcode].filter(Boolean).join(" / ");
        const itemLabel = [item.item || "Unknown item", itemCode].filter(Boolean).join(" | ");
        const details = [item.reason || "-", String(item.notes || "").trim()].filter(Boolean).join(" - ");
        const change = getStockChange(item);
        const cells = [
          itemLabel,
          formatStockLevel(item.stockBefore),
          formatStockLevel(item.stockAfter),
          formatVariance(change),
          formatMoney(change * getItemCost(item)),
          details || "-"
        ];
        const lineCounts = cells.map(function (value, index) {
          return wrapPdfText(value, columns[index].width, fontSize, 3).length;
        });
        return { cells, height: Math.max(26, Math.max.apply(Math, lineCounts) * 10 + 8) };
      });

      const contentTop = pageHeight - 42 - 130;
      const availableHeight = contentTop - bottomMargin;
      const pagesOfRows = [];
      let pageRows = [];
      let usedHeight = 0;
      rows.forEach(function (row) {
        if (pageRows.length && usedHeight + row.height > availableHeight) {
          pagesOfRows.push(pageRows);
          pageRows = [];
          usedHeight = 0;
        }
        pageRows.push(row);
        usedHeight += row.height;
      });
      if (pageRows.length || !pagesOfRows.length) pagesOfRows.push(pageRows);

      const totalPages = pagesOfRows.length;
      const reference = currentAdjustment.stockAdjustmentNumber || currentAdjustment.reference || String(currentAdjustment.id || "");
      const createdAt = formatDateTime(currentAdjustment.dateTime || currentAdjustment.createdAt) || "-";
      const branch = currentAdjustment.store || "All branches";
      const createdBy = currentAdjustment.adjustedBy || currentAdjustment.createdBy || "System";
      const notes = String(currentAdjustment.notes || "-").trim() || "-";
      const pdfPages = pagesOfRows.map(function (pageRowsForDocument, pageIndex) {
        const commands = [];
        const yTop = pageHeight - 42;
        pdfText(commands, "Stock Adjustment " + reference, margin, yTop, 18, "F2");
        pdfRightText(commands, "Page " + (pageIndex + 1) + " of " + totalPages, pageWidth - margin, yTop, 9, "F1");
        pdfText(commands, "Status: Completed", margin, yTop - 24, 10, "F1");
        pdfText(commands, "Branch: " + branch, margin, yTop - 40, 10, "F1");
        pdfText(commands, "Date Created: " + createdAt, 420, yTop - 24, 10, "F1");
        pdfText(commands, "Created By: " + createdBy, 420, yTop - 40, 10, "F1");
        pdfText(commands, "Notes: " + notes, margin, yTop - 58, 9, "F1");
        pdfLine(commands, margin, yTop - 76, pageWidth - margin, yTop - 76, 1);

        columns.forEach(function (column) {
          pdfCell(commands, column.label, column, yTop - 96, 7.5, "F2");
        });
        pdfLine(commands, margin, yTop - 106, pageWidth - margin, yTop - 106, 0.8);

        let rowTop = yTop - 118;
        if (!pageRowsForDocument.length) {
          pdfText(commands, "No items were recorded for this stock adjustment.", margin, rowTop - 8, 10, "F1");
        }
        pageRowsForDocument.forEach(function (row) {
          row.cells.forEach(function (value, index) {
            pdfCellLines(commands, value, columns[index], rowTop, fontSize, "F1", 3);
          });
          rowTop -= row.height;
          pdfLine(commands, margin, rowTop, pageWidth - margin, rowTop, 0.35);
        });
        return commands;
      });

      const safeReference = String(reference || "stock-adjustment").replace(/[^a-z0-9._-]+/gi, "-");
      downloadPdfFile(safeReference + ".pdf", buildPdfDocument(pdfPages, pageWidth, pageHeight));
    }

    function pdfCell(commands, value, column, y, size, font) {
      pdfCellLines(commands, value, column, y, size, font, 1);
    }

    function pdfCellLines(commands, value, column, topY, size, font, maximumLines) {
      const lines = wrapPdfText(value, column.width, size, maximumLines);
      lines.forEach(function (line, index) {
        const y = topY - 9 - (index * 10);
        if (column.align === "right") {
          pdfRightText(commands, line, column.x + column.width, y, size, font);
        } else {
          pdfText(commands, line, column.x, y, size, font);
        }
      });
    }

    function wrapPdfText(value, width, size, maximumLines) {
      const text = pdfAscii(value).trim();
      if (!text) return [""];
      const limit = Math.max(6, Math.floor(width / (size * 0.52)));
      const words = text.split(/\s+/);
      const lines = [];
      let line = "";
      words.forEach(function (word) {
        while (word.length > limit) {
          if (line) {
            lines.push(line);
            line = "";
          }
          lines.push(word.slice(0, limit - 1) + "-");
          word = word.slice(limit - 1);
        }
        const candidate = line ? line + " " + word : word;
        if (candidate.length > limit && line) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      });
      if (line) lines.push(line);
      if (lines.length > maximumLines) {
        const clipped = lines.slice(0, maximumLines);
        clipped[maximumLines - 1] = clipped[maximumLines - 1].replace(/\s+$/, "").slice(0, limit - 3) + "...";
        return clipped;
      }
      return lines;
    }

    function pdfAscii(value) {
      return String(value ?? "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[\u2010-\u2015\u2212]/g, "-")
        .replace(/\u00d7/g, "x")
        .replace(/\u20b1/g, "PHP ")
        .replace(/[^\x20-\x7e]/g, " ");
    }

    function pdfText(commands, value, x, y, size, font) {
      commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + pdfEscape(value) + ") Tj ET");
    }

    function pdfRightText(commands, value, rightX, y, size, font) {
      const text = pdfAscii(value);
      pdfText(commands, text, Math.max(36, rightX - (text.length * size * 0.52)), y, size, font);
    }

    function pdfLine(commands, x1, y1, x2, y2, width) {
      commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
    }

    function pdfEscape(value) {
      return pdfAscii(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/\r?\n/g, " ");
    }

    function buildPdfDocument(pages, width, height) {
      const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [" + pages.map(function (_page, index) { return (3 + index * 2) + " 0 R"; }).join(" ") + "] /Count " + pages.length + " >>"
      ];
      pages.forEach(function (commands, index) {
        const pageObject = 3 + index * 2;
        const contentObject = pageObject + 1;
        const stream = commands.join("\n");
        objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> /F2 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> >> >> /Contents " + contentObject + " 0 R >>");
        objects.push("<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream");
      });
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

    function downloadPdfFile(filename, content) {
      const url = URL.createObjectURL(new Blob([content], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];
      });
    }
  });

  function addStockAdjustmentDetailsStyles() {
    if (document.querySelector("#stock-adjustment-details-styles")) return;
    const style = document.createElement("style");
    style.id = "stock-adjustment-details-styles";
    style.textContent = `
      .owner-layout > .owner-main > .owner-page:has(.details-page),
      .manager-layout > .manager-main > .manager-page:has(.details-page) {
        padding-top: 24px !important;
      }
      .details-page {
        display: grid;
        gap: 16px;
        width: 100%;
        max-width: 100%;
        min-width: 0;
      }
      .details-card {
        min-width: 0;
        overflow: hidden;
        background: #fff;
        border: 1px solid #dde1e6;
        border-radius: 8px;
        box-shadow: 0 1px 3px rgba(17, 24, 39, .08);
      }
      .details-topbar,
      .details-actions,
      .items-header {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .details-topbar,
      .items-header {
        justify-content: space-between;
      }
      .details-topbar {
        min-height: 58px;
        border-bottom: 1px solid #e6e9ee;
        padding: 10px 20px;
      }
      .back-link,
      .more-button {
        min-height: 36px;
        border: 1px solid transparent;
        border-radius: 6px;
        background: transparent;
        color: #20242a;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        font: inherit;
        font-size: .88rem;
        font-weight: 800;
        padding: 0 9px;
        text-decoration: none;
      }
      .back-link:hover,
      .more-button:hover {
        background: #f3f5f7;
      }
      .back-link svg,
      .more-button svg {
        width: 18px;
        height: 18px;
        stroke: currentColor;
        fill: none;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .details-actions {
        justify-content: flex-end;
      }
      .summary-section {
        display: grid;
        gap: 22px;
        padding: 22px 20px;
      }
      .summary-title {
        display: grid;
        gap: 4px;
      }
      .summary-title h1 {
        margin: 0;
        color: #111827;
        font-size: 1.7rem;
        font-weight: 700;
        letter-spacing: 0;
        overflow-wrap: anywhere;
      }
      .summary-title span {
        color: #111827;
        font-size: .92rem;
        font-weight: 600;
      }
      .detail-grid {
        display: grid;
        grid-template-columns: minmax(260px, 340px) minmax(420px, 1fr);
        gap: 54px;
        max-width: 100%;
      }
      .detail-block {
        display: grid;
        gap: 6px;
      }
      .detail-line {
        display: flex;
        align-items: flex-start;
        gap: 4px;
        color: #111827;
        font-size: .9rem;
        font-weight: 600;
        line-height: 1.45;
      }
      .detail-line strong,
      .notes-block strong {
        flex: 0 0 auto;
        color: #111827;
        font-weight: 800;
      }
      .detail-line span {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .notes-block {
        display: grid;
        gap: 6px;
        max-width: 620px;
        color: #111827;
        font-size: .9rem;
        font-weight: 600;
        line-height: 1.45;
      }
      .count-page-error {
        margin: 0 20px 20px;
        padding: 12px 14px;
        border: 1px solid #e6a0a8;
        border-radius: 6px;
        background: #fff1f3;
        color: #8a1025;
        font-size: .9rem;
        font-weight: 600;
      }
      .items-section {
        border-top: 1px solid #e6e9ee;
        min-width: 0;
      }
      .items-header {
        min-height: 58px;
        padding: 10px 20px;
      }
      .items-header h2 {
        margin: 0;
        color: #111827;
        font-size: 1.05rem;
        font-weight: 800;
      }
      .items-title-group {
        display: grid;
        gap: 5px;
        min-width: 0;
      }
      .items-header .table-count {
        color: #717680;
        font-size: .82rem;
        font-weight: 600;
      }
      .table-wrap {
        width: 100%;
        max-width: 100%;
        overflow-x: auto;
        overflow-y: auto;
        scrollbar-width: thin;
        -webkit-overflow-scrolling: touch;
        padding-bottom: 6px;
      }
      .inventory-adjustment-items-scroll {
        max-height: 440px;
        scrollbar-gutter: stable;
      }
      .owner-page .details-page table.items-table.keep-table,
      .manager-page .details-page table.items-table.keep-table {
        width: 100% !important;
        min-width: 1200px !important;
        max-width: none !important;
        table-layout: fixed !important;
        border-collapse: collapse !important;
      }
      .details-page table.items-table.keep-table th:nth-child(1),
      .details-page table.items-table.keep-table td:nth-child(1) { width: 22% !important; }
      .details-page table.items-table.keep-table th:nth-child(2),
      .details-page table.items-table.keep-table td:nth-child(2) { width: 12% !important; }
      .details-page table.items-table.keep-table th:nth-child(3),
      .details-page table.items-table.keep-table td:nth-child(3) { width: 12% !important; }
      .details-page table.items-table.keep-table th:nth-child(4),
      .details-page table.items-table.keep-table td:nth-child(4) { width: 18% !important; }
      .details-page table.items-table.keep-table th:nth-child(5),
      .details-page table.items-table.keep-table td:nth-child(5) { width: 18% !important; }
      .details-page table.items-table.keep-table th:nth-child(6),
      .details-page table.items-table.keep-table td:nth-child(6) { width: 18% !important; }
      .items-table th,
      .items-table td {
        border-bottom: 1px solid #edf0f3;
        padding: 14px 20px;
        text-align: left;
        vertical-align: middle;
        white-space: nowrap;
      }
      .items-table th {
        background: #fff1f3;
        color: #4b5563;
        font-size: .8rem;
        font-weight: 800;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .items-table td {
        color: #111827;
        font-size: .9rem;
        font-weight: 600;
      }
      .items-table th:nth-child(n+2),
      .items-table td:nth-child(n+2) {
        text-align: right;
      }
      .owner-page .details-page .items-table th:nth-child(n+2):nth-child(-n+5),
      .owner-page .details-page .items-table td:nth-child(n+2):nth-child(-n+5),
      .manager-page .details-page .items-table th:nth-child(n+2):nth-child(-n+5),
      .manager-page .details-page .items-table td:nth-child(n+2):nth-child(-n+5) {
        text-align: center !important;
      }
      .items-table td:last-child {
        text-align: left !important;
        white-space: normal;
      }
      .items-table th:last-child {
        text-align: center !important;
      }
      .item-name {
        display: grid;
        gap: 2px;
      }
      .item-name span {
        color: #667085;
        font-size: .78rem;
        font-weight: 600;
      }
      .reason-breakdown {
        display: grid;
        width: 100%;
        min-width: 0;
        text-align: left;
        white-space: normal;
      }
      .reason-breakdown-entry {
        display: grid;
        gap: 4px 12px;
        padding: 6px 8px 6px 0;
        text-align: left;
      }
      .reason-breakdown-entry strong,
      .reason-breakdown-entry small {
        overflow-wrap: anywhere;
      }
      .reason-breakdown-entry small {
        color: #667085;
        font-weight: 500;
      }
      .difference-positive { color: #16794c !important; }
      .difference-negative { color: #b42318 !important; }
      .empty-row td {
        padding: 44px 20px;
        color: #667085;
        text-align: center !important;
      }
      .stock-change-summary {
        display: grid;
        gap: 10px;
        padding: 14px 0 20px;
        border-top: 1px solid #e6e9ee;
        overflow-y: hidden;
        scrollbar-gutter: stable;
        scrollbar-width: thin;
      }
      .stock-change-summary-table {
        width: 100%;
        border: 1px solid #e6e9ee;
        border-collapse: collapse;
      }
      .stock-change-summary-table th,
      .stock-change-summary-table td {
        padding: 11px 14px;
        border: 1px solid #E5E7EB !important;
      }
      .stock-change-summary-table th:first-child,
      .stock-change-summary-table td:first-child {
        border-right: 0 !important;
      }
      .stock-change-summary-table th:last-child,
      .stock-change-summary-table td:last-child {
        border-left: 0 !important;
      }
      .stock-change-summary-table thead th {
        background: #fff1f3;
        color: #e11d48;
        font-size: .8rem;
        font-weight: 800;
        text-align: left;
      }
      .stock-change-summary-table thead th:last-child,
      .stock-change-summary-table tbody td {
        text-align: right;
      }
      .stock-change-summary-table tbody th {
        background: #FFFFFF !important;
        color: #111827;
        font-size: .9rem;
        font-weight: 600;
        text-align: left;
      }
      .stock-change-summary-table tbody td {
        background: #FFFFFF !important;
        color: #111827;
        font-size: .9rem;
        font-weight: 600;
        white-space: nowrap;
      }
      .stock-change-summary-table .net-stock-change-row th,
      .stock-change-summary-table .net-stock-change-row td {
        background: #FFFFFF !important;
        border-top: 2px solid #f1c4cc !important;
        font-weight: 800;
      }
      .stock-change-calculation {
        display: grid;
        gap: 8px;
        margin: 0;
        padding: 14px 16px;
        border: 1px solid #f5d6a5;
        border-radius: 8px;
        background: #fff8eb;
        color: #694b1c;
        font-size: .88rem;
        line-height: 1.5;
      }
      .stock-change-calculation h3,
      .stock-change-calculation p { margin: 0; }
      .stock-change-calculation h3,
      .stock-change-calculation strong { color: #50370f; }
      .stock-value-calculation-list {
        display: grid;
        gap: 4px;
        margin: 0;
        padding-left: 20px;
      }
      .owner-page .details-page .inventory-adjustment-pagination,
      .manager-page .details-page .inventory-adjustment-pagination {
        min-height: 60px !important;
        padding: 12px 18px !important;
        border-top: 1px solid #edf0f3 !important;
        background: #FFFFFF !important;
        color: #20242a !important;
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 14px 18px !important;
        flex-wrap: wrap !important;
        font-size: .88rem !important;
        font-weight: 700 !important;
      }
      .owner-page .details-page .inventory-adjustment-pagination :where(.pager, .table-settings),
      .manager-page .details-page .inventory-adjustment-pagination :where(.pager, .table-settings) {
        min-height: 32px;
        display: flex;
        align-items: center;
        gap: 8px;
        color: #20242a;
        font-size: .88rem;
        font-weight: 700;
        flex-wrap: wrap;
      }
      .owner-page .details-page .inventory-adjustment-pagination .pager button,
      .manager-page .details-page .inventory-adjustment-pagination .pager button {
        min-width: 88px !important;
        height: 38px !important;
        min-height: 38px !important;
        padding: 0 14px !important;
        border: 1px solid #d6dbe1 !important;
        border-radius: 6px !important;
        background: #FFFFFF !important;
        color: #1f2933 !important;
        font: inherit !important;
        font-size: .88rem !important;
        font-weight: 700 !important;
        line-height: 1 !important;
        cursor: pointer !important;
      }
      .owner-page .details-page .inventory-adjustment-pagination :where(.small-input, .rows-select),
      .manager-page .details-page .inventory-adjustment-pagination :where(.small-input, .rows-select) {
        height: 38px !important;
        min-height: 38px !important;
        padding: 0 8px !important;
        border: 1px solid #d8dde3 !important;
        border-radius: 6px !important;
        background: #FFFFFF !important;
        color: #20242a !important;
        font: inherit !important;
        font-size: .88rem !important;
        font-weight: 700 !important;
      }
      .owner-page .details-page .inventory-adjustment-pagination .small-input,
      .manager-page .details-page .inventory-adjustment-pagination .small-input {
        width: 58px !important;
        min-width: 58px !important;
        flex: 0 0 58px !important;
        font-size: .86rem !important;
        text-align: center !important;
      }
      .owner-page .details-page .inventory-adjustment-pagination .rows-select,
      .manager-page .details-page .inventory-adjustment-pagination .rows-select {
        width: 92px !important;
        min-width: 92px !important;
        max-width: 92px !important;
        flex: 0 0 92px !important;
        padding: 0 34px 0 14px !important;
      }
      .more-wrapper { position: relative; }
      .more-menu {
        position: absolute;
        top: calc(100% + 8px);
        right: 0;
        z-index: 10;
        display: none;
        width: 170px;
        padding: 8px;
        border: 1px solid #dde1e6;
        border-radius: 8px;
        background: #fff;
        box-shadow: 0 12px 30px rgba(17, 24, 39, .14);
      }
      .more-wrapper.open .more-menu { display: grid; }
      .more-menu button {
        padding: 10px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: #20242a;
        cursor: pointer;
        font: inherit;
        font-size: .88rem;
        font-weight: 700;
        text-align: left;
      }
      .more-menu button:hover { background: #f3f5f7; }
      .inventory-adjustment-pagination {
        min-height: 60px;
        padding: 12px 18px;
        border-top: 1px solid #edf0f3;
        background: #fff;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px 18px;
        flex-wrap: wrap;
        font-size: .88rem;
        font-weight: 700;
      }
      @media (max-width: 1024px) {
        .detail-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; }
      }
      @media (max-width: 760px) {
        .details-topbar,
        .details-actions,
        .items-header {
          align-items: stretch;
          flex-direction: column;
        }
        .details-actions { align-items: flex-end; }
        .detail-grid { grid-template-columns: 1fr; gap: 14px; }
        .table-wrap { overflow-x: auto; }
        .inventory-adjustment-pagination { justify-content: center; }
      }
      @media print {
        .owner-layout > .owner-main > .owner-page:has(.details-page),
        .manager-layout > .manager-main > .manager-page:has(.details-page) {
          padding: 0 !important;
        }
        .details-topbar,
        .inventory-adjustment-pagination {
          display: none !important;
        }
        .details-card { border: 0; box-shadow: none; }
        .inventory-adjustment-items-scroll { max-height: none; overflow: visible; }
      }
    `;
    document.head.appendChild(style);
  }
})();
