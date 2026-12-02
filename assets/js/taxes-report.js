(function () {
  window.SakamotoTaxesReportLive = true;

  const columns = [
    ["date", "Date"],
    ["branchName", "Branch"],
    ["taxName", "Tax Name"],
    ["taxRate", "Rate"],
    ["taxableSales", "Taxable Sales"],
    ["nonTaxableSales", "Non-taxable Sales"],
    ["taxAmount", "Tax Amount"],
    ["netSales", "Net Sales"],
    ["receiptCount", "Receipts"]
  ];

  document.addEventListener("DOMContentLoaded", function () {
    if (!/\/reports\/taxes?(?:\.html)?$/i.test(window.location.pathname)) return;
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi || !window.SakamotoApi.getTaxesReport || !window.SakamotoReportDateRangePicker) return;
    render(page);
  });

  function render(page) {
    const defaultRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
    const isManagerPage = /\/manager\//i.test(window.location.pathname);
    const state = {
      page: 1,
      pageSize: 10,
      totalPages: 1,
      requestId: 0,
      rows: [],
      summary: {}
    };

    page.classList.add("manager-report-wide-page");
    page.innerHTML = `
      <section class="report-page taxes-live-page${isManagerPage ? " taxes-manager-live-page" : ""}" aria-label="Taxes report">
        <div class="report-toolbar taxes-toolbar">
          ${window.SakamotoReportDateRangePicker.markup("taxes")}
          <div class="time-filter">
            <label class="filter-control compact-select" for="time-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"></path><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"></path></svg>
              <select class="filter-select" id="time-filter" data-time-filter data-native-report-filter="true" aria-label="Time filter" data-menu-skip-selected="true">
                <option value="allDay">All Day</option>
                <option value="custom">Custom Period</option>
              </select>
            </label>
            <div class="custom-time-controls" data-time-controls hidden aria-label="Custom time range">
              <select class="time-select" data-start-hour aria-label="Start time"></select>
              <span>to</span>
              <select class="time-select" data-end-hour aria-label="End time"></select>
            </div>
          </div>
          <label class="filter-control compact-select" for="store-filter">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
            <select class="filter-select" id="store-filter" data-store-filter data-page-managed-store-filter="true" data-native-report-filter="true" aria-label="Branch" data-menu-skip-selected="true"><option value="">All Branches</option></select>
          </label>
          <label class="filter-control compact-select" for="employee-filter">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>
            <select class="filter-select" id="employee-filter" data-employee-filter data-native-report-filter="true" aria-label="Employee" data-menu-skip-selected="true"><option value="">All employees</option></select>
          </label>
        </div>

        <section class="summary-grid taxes-summary-grid" aria-label="Tax summary">
          <article class="summary-card incoming"><span class="summary-label">Taxable Sales</span><strong class="summary-value" data-summary="taxableSales">PHP 0.00</strong></article>
          <article class="summary-card outgoing"><span class="summary-label">Non-taxable Sales</span><strong class="summary-value" data-summary="nonTaxableSales">PHP 0.00</strong></article>
          <article class="summary-card net"><span class="summary-label">Total Net Sales</span><strong class="summary-value" data-summary="totalNetSales">PHP 0.00</strong></article>
          <article class="summary-card incoming"><span class="summary-label">Tax Amount</span><strong class="summary-value" data-summary="taxAmount">PHP 0.00</strong></article>
        </section>

        <section class="export-panel" aria-label="Taxes report table">
          <div class="export-header">
            <h2 class="report-table-heading report-main-heading">Taxes</h2>
            <div class="export-actions">
              <label class="search-field taxes-search" for="taxes-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="taxes-search" data-search type="search" placeholder="Search taxes, branch, cashier..." autocomplete="off">
              </label>
              <select class="export-select" data-export aria-label="Export report"><option value="">Export</option><option value="excel">Excel</option><option value="pdf">PDF</option></select>
            </div>
          </div>
          <div class="table-wrap">
            <table class="report-table taxes-table">
              <thead><tr>${columns.map(column => "<th>" + column[1] + "</th>").join("")}</tr></thead>
              <tbody data-report-body><tr class="empty-row"><td colspan="${columns.length}">Loading taxes...</td></tr></tbody>
            </table>
          </div>
          <div class="table-footer">
            <div class="pager">
              <button type="button" data-previous>Previous</button>
              <button type="button" data-next>Next</button>
              <span>Page:</span><input class="small-input" type="number" min="1" value="1" data-page aria-label="Current page">
            </div>
            <label class="table-settings">Rows per page: <select class="rows-select" data-page-size aria-label="Rows per page"><option>10</option><option>25</option><option>50</option><option>100</option></select></label>
          </div>
        </section>
      </section>`;

    injectStyles();
    window.SakamotoReportDateRangePicker.bind(page, {
      startDate: defaultRange[0],
      endDate: defaultRange[1],
      activePreset: "",
      onApply: function () {
        state.page = 1;
        load(page, state);
      }
    });
    populateHours(page);
    bind(page, state);
    load(page, state);
  }

  function bind(page, state) {
    ["[data-store-filter]", "[data-employee-filter]", "[data-start-hour]", "[data-end-hour]"].forEach(function (selector) {
      page.querySelector(selector).addEventListener("change", function () {
        state.page = 1;
        load(page, state);
      });
    });
    page.querySelector("[data-time-filter]").addEventListener("change", function () {
      syncTimeFilterState(page, { resetAllDayRange: true });
      state.page = 1;
      load(page, state);
    });
    page.querySelector("[data-search]").addEventListener("input", debounce(function () {
      state.page = 1;
      load(page, state);
    }, 180));
    page.querySelector("[data-page-size]").addEventListener("change", function (event) {
      state.pageSize = Number(event.target.value || 10);
      state.page = 1;
      load(page, state);
    });
    page.querySelector("[data-previous]").addEventListener("click", function () {
      state.page = Math.max(1, state.page - 1);
      load(page, state);
    });
    page.querySelector("[data-next]").addEventListener("click", function () {
      state.page = Math.min(state.totalPages || 1, state.page + 1);
      load(page, state);
    });
    page.querySelector("[data-page]").addEventListener("change", function (event) {
      state.page = Math.min(state.totalPages || 1, Math.max(1, Number(event.target.value || 1)));
      load(page, state);
    });
    page.querySelector("[data-export]").addEventListener("change", function (event) {
      if (event.target.value === "excel") exportExcel(state);
      if (event.target.value === "pdf") exportPdf(page);
      event.target.value = "";
    });
  }

  async function load(page, state) {
    const requestId = ++state.requestId;
    const body = page.querySelector("[data-report-body]");
    body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '">Loading taxes...</td></tr>';
    try {
      syncTimeFilterState(page, { resetAllDayRange: false });
      const result = await window.SakamotoApi.getTaxesReport(Object.assign(
        window.SakamotoReportFilters.fromPage(page),
        {
          search: page.querySelector("[data-search]").value,
          page: state.page,
          pageSize: state.pageSize
        }
      ));
      if (requestId !== state.requestId) return;
      const storeChanged = populateSelect(page.querySelector("[data-store-filter]"), "All Branches", result.filters && result.filters.stores);
      const employeeChanged = populateSelect(page.querySelector("[data-employee-filter]"), "All employees", result.filters && result.filters.employees);
      if (storeChanged || employeeChanged) {
        state.page = 1;
        load(page, state);
        return;
      }
      state.rows = result.rows || [];
      state.summary = result.summary || {};
      const pagination = result.pagination || {};
      state.page = Number(pagination.page || state.page || 1);
      state.pageSize = Number(pagination.pageSize || state.pageSize || 10);
      state.totalPages = Math.max(1, Number(pagination.totalPages || 1));
      renderSummary(page, state.summary);
      renderTable(page, state);
      refreshSelects(page);
      applyBranchAccessVisibility(page, result.filters && result.filters.stores);
    } catch (error) {
      if (requestId !== state.requestId) return;
      state.rows = [];
      state.summary = {};
      renderSummary(page, state.summary);
      body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '"><strong>Unable to load report</strong><span>' + escapeHtml(error.message || "Request failed.") + "</span></td></tr>";
      updatePager(page, state);
    }
  }

  function renderSummary(page, summary) {
    ["taxableSales", "nonTaxableSales", "totalNetSales", "taxAmount"].forEach(function (key) {
      const target = page.querySelector('[data-summary="' + key + '"]');
      if (target) target.textContent = formatMoney(summary && summary[key]);
    });
  }

  function renderTable(page, state) {
    const body = page.querySelector("[data-report-body]");
    const rows = state.rows || [];
    if (!rows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="' + columns.length + '"><strong>No tax records found</strong><span>No completed sales match the selected filters.</span></td></tr>';
    } else {
      body.innerHTML = rows.map(function (row) {
        return "<tr>" +
          '<td data-label="Date">' + escapeHtml(formatDate(row.date)) + "</td>" +
          '<td data-label="Branch">' + escapeHtml(row.branchName || row.storeName || "Unassigned Branch") + "</td>" +
          '<td data-label="Tax Name">' + escapeHtml(row.taxName || "Non-VAT") + "</td>" +
          '<td data-label="Rate">' + escapeHtml(formatRate(row.taxRate)) + "</td>" +
          '<td data-label="Taxable Sales">' + formatMoney(row.taxableSales) + "</td>" +
          '<td data-label="Non-taxable Sales">' + formatMoney(row.nonTaxableSales) + "</td>" +
          '<td data-label="Tax Amount">' + formatMoney(row.taxAmount) + "</td>" +
          '<td data-label="Net Sales">' + formatMoney(row.netSales || row.totalNetSales) + "</td>" +
          '<td data-label="Receipts">' + formatCount(row.receiptCount || row.transactionCount) + "</td>" +
        "</tr>";
      }).join("");
    }
    updatePager(page, state);
  }

  function updatePager(page, state) {
    const pages = Math.max(1, Number(state.totalPages || 1));
    state.page = Math.min(pages, Math.max(1, Number(state.page || 1)));
    page.querySelector("[data-page]").value = state.page;
    page.querySelector("[data-previous]").disabled = state.page <= 1;
    page.querySelector("[data-next]").disabled = state.page >= pages;
    page.querySelector("[data-page-size]").value = String(state.pageSize || 10);
  }

  function populateSelect(select, label, rows) {
    if (!select) return false;
    const current = select.value;
    const options = rows || [];
    const showAllOption = label !== "All Branches" ||
      !window.SakamotoStoreAccess ||
      window.SakamotoStoreAccess.canShowAllStoresOption(options);
    select.innerHTML = (showAllOption ? '<option value="">' + label + "</option>" : "") + options.map(function (row) {
      return '<option value="' + row.id + '">' + escapeHtml(row.name) + "</option>";
    }).join("");
    if (Array.from(select.options).some(option => option.value === current)) {
      select.value = current;
    } else {
      select.value = !showAllOption && options[0] ? String(options[0].id) : "";
    }
    return select.value !== current;
  }

  function applyBranchAccessVisibility(page, stores) {
    if (window.SakamotoStoreAccess && typeof window.SakamotoStoreAccess.applySingleBranchFilterVisibility === "function") {
      window.SakamotoStoreAccess.applySingleBranchFilterVisibility(page, stores);
    }
  }

  function populateHours(page) {
    const options = Array.from({ length: 24 }, function (_, hour) {
      const label = new Date(2000, 0, 1, hour).toLocaleTimeString("en-US", { hour: "numeric" });
      return '<option value="' + hour + '">' + label + "</option>";
    }).join("");
    page.querySelector("[data-start-hour]").innerHTML = options;
    page.querySelector("[data-end-hour]").innerHTML = options;
    page.querySelector("[data-start-hour]").value = "0";
    page.querySelector("[data-end-hour]").value = "23";
  }

  function syncTimeFilterState(page, options) {
    const settings = options || {};
    const timeFilter = page.querySelector("[data-time-filter]");
    const controls = page.querySelector("[data-time-controls]");
    const group = timeFilter && timeFilter.closest(".time-filter");
    const isCustom = Boolean(timeFilter && timeFilter.value === "custom");
    if (controls) {
      controls.hidden = !isCustom;
      controls.toggleAttribute("hidden", !isCustom);
      controls.setAttribute("aria-hidden", String(!isCustom));
      controls.querySelectorAll("select, button").forEach(function (control) {
        control.disabled = !isCustom;
      });
    }
    if (group) group.classList.toggle("custom-selected", isCustom);
    if (!isCustom && settings.resetAllDayRange !== false) {
      page.querySelector("[data-start-hour]").value = "0";
      page.querySelector("[data-end-hour]").value = "23";
    }
    return isCustom;
  }

  function exportRows(state) {
    return [columns.map(column => column[1])].concat((state.rows || []).map(function (row) {
      return [
        formatDate(row.date),
        row.branchName || row.storeName || "Unassigned Branch",
        row.taxName || "Non-VAT",
        formatRate(row.taxRate),
        formatMoney(row.taxableSales),
        formatMoney(row.nonTaxableSales),
        formatMoney(row.taxAmount),
        formatMoney(row.netSales || row.totalNetSales),
        formatCount(row.receiptCount || row.transactionCount)
      ];
    }));
  }

  function exportExcel(state) {
    const html = "<table>" + exportRows(state).map(function (row, index) {
      const tag = index ? "td" : "th";
      return "<tr>" + row.map(value => "<" + tag + ">" + escapeHtml(value) + "</" + tag + ">").join("") + "</tr>";
    }).join("") + "</table>";
    download("taxes-report.xls", html, "application/vnd.ms-excel");
  }

  async function fetchAllTaxRows(page) {
    const filters = window.SakamotoReportFilters.fromPage(page);
    const search = page.querySelector("[data-search]").value;
    const firstPage = await window.SakamotoApi.getTaxesReport(Object.assign({}, filters, {
      search: search,
      page: 1,
      pageSize: 100
    }));
    const rows = (firstPage && firstPage.rows || []).slice();
    const totalPages = Math.max(1, Number(firstPage && firstPage.pagination && firstPage.pagination.totalPages || 1));
    for (let pageNumber = 2; pageNumber <= totalPages; pageNumber += 1) {
      const result = await window.SakamotoApi.getTaxesReport(Object.assign({}, filters, {
        search: search,
        page: pageNumber,
        pageSize: 100
      }));
      rows.push.apply(rows, result && result.rows || []);
    }
    return rows;
  }

  async function exportPdf(page) {
    try {
      const rows = await fetchAllTaxRows(page);
      if (!rows.length) {
        window.SakamotoReportExportModal.showNoRecords(page, "tax");
        return;
      }
      const data = exportRows({ rows: rows });
      const headers = data[0] || [];
      const bodyRows = data.slice(1);
      const pageWidth = 1191;
      const pageHeight = 842;
      const margin = 30;
      const tableWidth = pageWidth - margin * 2;
      const weights = { date: 1, branchName: 1.5, taxName: 1.2, taxRate: 0.7, taxableSales: 1.25, nonTaxableSales: 1.4, taxAmount: 1.2, netSales: 1.2, receiptCount: 0.8 };
      const weightTotal = columns.reduce(function (total, column) {
        return total + (weights[column[0]] || 1);
      }, 0);
      const pdfColumns = columns.map(function (column, index) {
        const previousWidth = columns.slice(0, index).reduce(function (total, previous) {
          return total + tableWidth * (weights[previous[0]] || 1) / weightTotal;
        }, 0);
        const weight = weights[column[0]] || 1;
        return {
          x: margin + previousWidth,
          width: index === columns.length - 1
            ? pageWidth - margin - (margin + previousWidth)
            : tableWidth * weight / weightTotal,
          align: ["taxRate", "taxableSales", "nonTaxableSales", "taxAmount", "netSales", "receiptCount"].includes(column[0]) ? "right" : "left"
        };
      });
      const dateLabel = page.querySelector("[data-date-label]");
      const metadataParts = [dateLabel && dateLabel.textContent.trim()];
      [["[data-store-filter]", "Branch"], ["[data-employee-filter]", "Employee"]].forEach(function (filter) {
        const select = page.querySelector(filter[0]);
        const selected = select && select.options[select.selectedIndex];
        if (selected && selected.value) metadataParts.push(filter[1] + ": " + selected.textContent.trim());
      });
      const search = page.querySelector("[data-search]").value.trim();
      if (search) metadataParts.push("Search: " + search);
      const metadata = metadataParts.filter(Boolean).join(" | ");
      const textColumnIndexes = columns.map(function (column, index) {
        return ["taxableSales", "nonTaxableSales", "taxAmount", "netSales", "receiptCount"].includes(column[0]) ? -1 : index;
      }).filter(function (index) { return index >= 0; });
      const rowLayouts = bodyRows.map(function (row) {
        const wrapped = {};
        let lineCount = 1;
        textColumnIndexes.forEach(function (index) {
          wrapped[index] = taxPdfWrap(row[index], pdfColumns[index], 10);
          lineCount = Math.max(lineCount, wrapped[index].length);
        });
        return { row: row, wrapped: wrapped, height: Math.max(18, lineCount * 12 + 6) };
      });
      const rowCapacity = pageHeight - 132 - margin;
      const rowPages = [];
      let currentRows = [];
      let currentHeight = 0;
      rowLayouts.forEach(function (layout) {
        if (currentRows.length && currentHeight + layout.height > rowCapacity) {
          rowPages.push(currentRows);
          currentRows = [];
          currentHeight = 0;
        }
        currentRows.push(layout);
        currentHeight += layout.height;
      });
      if (currentRows.length || !rowPages.length) rowPages.push(currentRows);

      const pages = rowPages.map(function (pageRows, pageIndex) {
        const commands = [];
        taxPdfText(commands, "Taxes", margin, pageHeight - 42, 18, "F2");
        taxPdfCell(commands, metadata, { x: margin, width: tableWidth - 80, align: "left" }, pageHeight - 62, 10, "F1");
        taxPdfText(commands, "Page " + (pageIndex + 1) + " of " + rowPages.length, pageWidth - margin - 70, pageHeight - 62, 9, "F1");
        taxPdfLine(commands, margin, pageHeight - 82, pageWidth - margin, pageHeight - 82, 1);
        headers.forEach(function (header, columnIndex) {
          taxPdfCell(commands, header, pdfColumns[columnIndex], pageHeight - 102, 10, "F2");
        });
        taxPdfLine(commands, margin, pageHeight - 112, pageWidth - margin, pageHeight - 112, 0.8);

        if (!pageRows.length) {
          taxPdfText(commands, "No tax records found.", margin, pageHeight - 135, 10, "F1");
        } else {
          let usedHeight = 0;
          pageRows.forEach(function (layout) {
            const y = pageHeight - 132 - usedHeight;
            layout.row.forEach(function (value, columnIndex) {
              if (layout.wrapped[columnIndex]) {
                layout.wrapped[columnIndex].forEach(function (line, lineIndex) {
                  taxPdfText(commands, line, pdfColumns[columnIndex].x, y - lineIndex * 12, 10, "F1");
                });
              } else {
                taxPdfCell(commands, value, pdfColumns[columnIndex], y, 10, "F1");
              }
            });
            usedHeight += layout.height;
          });
        }
        return commands.join("\n");
      });
      download("taxes-report.pdf", taxesMinimalPdf(pages, pageWidth, pageHeight), "application/pdf");
    } catch (error) {
      console.error("[taxes-report] PDF export failed", error);
      window.alert("Unable to export the taxes report: " + (error.message || "Request failed."));
    }
  }

  function taxPdfWrap(value, column, size) {
    const limit = Math.max(1, Math.floor(column.width / (size * 0.48)));
    const words = String(value == null ? "" : value).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    words.forEach(function (word) {
      while (word.length > limit) {
        if (line) {
          lines.push(line);
          line = "";
        }
        lines.push(word.slice(0, limit));
        word = word.slice(limit);
      }
      if (!word) return;
      const candidate = line ? line + " " + word : word;
      if (candidate.length > limit) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  function taxPdfCell(commands, value, column, y, size, font) {
    const text = String(value == null ? "" : value).replace(/₱/g, "PHP ");
    const limit = Math.max(1, Math.floor(column.width / (size * 0.48)));
    const displayed = text.length <= limit ? text : text.slice(0, Math.max(0, limit - 3)) + "...";
    const x = column.align === "right"
      ? Math.max(column.x, column.x + column.width - displayed.length * size * 0.48)
      : column.x;
    taxPdfText(commands, displayed, x, y, size, font);
  }

  function taxPdfText(commands, value, x, y, size, font) {
    commands.push("BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + taxPdfEscape(value) + ") Tj ET");
  }

  function taxPdfLine(commands, x1, y1, x2, y2, width) {
    commands.push(width + " w " + x1 + " " + y1 + " m " + x2 + " " + y2 + " l S");
  }

  function taxPdfEscape(value) {
    return String(value == null ? "" : value)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function taxesMinimalPdf(pageContents, width, height) {
    const objects = ["<< /Type /Catalog /Pages 2 0 R >>", null];
    const contentIds = [];
    const pageIds = [];
    pageContents.forEach(function (content) {
      const contentId = objects.length + 1;
      contentIds.push(contentId);
      objects.push("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
    });
    const regularFontId = objects.length + 1;
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const boldFontId = objects.length + 1;
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    contentIds.forEach(function (contentId) {
      const pageId = objects.length + 1;
      pageIds.push(pageId);
      objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Resources << /Font << /F1 " + regularFontId + " 0 R /F2 " + boldFontId + " 0 R >> >> /Contents " + contentId + " 0 R >>");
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

  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function debounce(callback, wait) {
    let timer = null;
    return function () {
      const args = arguments;
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        callback.apply(null, args);
      }, wait);
    };
  }

  function refreshSelects(page) {
    if (typeof window.SakamotoResizeFilterSelects === "function") window.SakamotoResizeFilterSelects(page);
  }

  function formatMoney(value) {
    return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0));
  }

  function formatRate(value) {
    return Number(value || 0).toLocaleString("en-PH", { maximumFractionDigits: 2 }) + "%";
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(String(value).slice(0, 10) + "T00:00:00");
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function formatCount(value) {
    return Number(value || 0).toLocaleString("en-PH");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function injectStyles() {
    if (document.querySelector("#taxes-live-styles")) return;
    const style = document.createElement("style");
    style.id = "taxes-live-styles";
    style.textContent = `
      .owner-page.manager-report-wide-page,.manager-page.manager-report-wide-page{width:100%!important;max-width:none!important;margin:0!important}
      .taxes-live-page{display:grid;gap:16px;width:100%;min-width:0;max-width:none;margin:0;overflow:visible}
      .taxes-live-page>*{width:100%;min-width:0;max-width:none}
      .taxes-toolbar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;width:100%;overflow:visible}
      .owner-page .taxes-live-page .taxes-toolbar.owner-profile-toolbar-host>.filter-control,
      .manager-page .taxes-live-page .taxes-toolbar.manager-profile-toolbar-host>.filter-control{margin-right:0!important}
      .owner-page .taxes-live-page .taxes-toolbar.owner-profile-toolbar-host>.time-filter,
      .manager-page .taxes-live-page .taxes-toolbar.manager-profile-toolbar-host>.time-filter{margin-right:0!important}
      .owner-page .taxes-live-page .taxes-toolbar.owner-profile-toolbar-host>.owner-notification-shell,
      .manager-page .taxes-live-page .taxes-toolbar.manager-profile-toolbar-host>.manager-notification-shell{margin-left:auto!important}
      .taxes-toolbar .compact-select{padding-left:0;padding-right:0}
      .taxes-toolbar .compact-select select{padding-left:12px;padding-right:34px}
      .taxes-toolbar .custom-time-controls{display:flex;align-items:center;gap:8px}
      .taxes-toolbar .custom-time-controls[hidden]{display:none!important}
      .taxes-toolbar .filter-control.system-select-open>.system-select-menu{z-index:14060!important}
      .taxes-toolbar:has(.filter-control.system-select-open) .custom-time-controls:not([hidden]){visibility:hidden!important;opacity:0!important;pointer-events:none!important}
      .taxes-live-page .summary-grid.taxes-summary-grid{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:10px!important}
      .taxes-live-page .summary-card{min-width:0!important;min-height:0!important;border:1px solid #dde1e6!important;border-radius:6px!important;background:#ffffff!important;display:grid!important;align-items:start!important;gap:7px!important;padding:14px 16px!important;box-shadow:0 1px 3px rgba(17,24,39,.06)!important}
      .taxes-live-page .summary-card.incoming{border-left:4px solid #16a34a!important}
      .taxes-live-page .summary-card.outgoing{border-left:4px solid #dc2626!important}
      .taxes-live-page .summary-card.net{border-left:4px solid #475569!important}
      .taxes-live-page .summary-label{color:#667085!important;font-size:.78rem!important;font-weight:800!important;line-height:1.2!important;margin:0!important;text-transform:none!important}
      .taxes-live-page .summary-value{color:#111827!important;font-size:1.1rem!important;font-weight:900!important;line-height:1.15!important;margin:0!important;overflow-wrap:anywhere!important}
      .taxes-live-page .export-header{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important;min-height:68px!important;padding:14px 16px!important;flex-wrap:nowrap!important;border-bottom:1px solid #edf0f3!important}
      .taxes-live-page .export-header h2{margin:0!important;margin-right:auto!important;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;font-size:.95rem!important;font-weight:700!important;letter-spacing:0!important;line-height:1.2!important;color:#111827!important;text-transform:none!important;white-space:nowrap!important}
      .taxes-live-page .export-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;gap:12px!important;margin-left:auto!important;min-width:0!important}
      .taxes-live-page .taxes-search{display:inline-flex!important;align-items:center!important;flex:0 1 320px!important;width:320px!important;min-width:220px!important;max-width:420px!important;height:38px!important;min-height:38px!important;gap:9px!important;padding:0 12px!important;box-sizing:border-box!important}
      .taxes-live-page .taxes-search svg{width:18px!important;height:18px!important;flex:0 0 18px!important;fill:none!important;stroke:currentColor!important;stroke-width:2!important;stroke-linecap:round!important;stroke-linejoin:round!important}
      .taxes-live-page .taxes-search input{width:100%!important;min-width:0!important;height:36px!important;border:0!important;outline:0!important;background:transparent!important;color:#20242a!important;font:inherit!important}
      .taxes-live-page .export-select{width:108px!important;min-width:108px!important;height:38px!important;border:1px solid #d8dde3!important;border-radius:6px!important;background:#fff!important;color:#20242a!important;font:inherit!important;font-size:.86rem!important;font-weight:750!important;padding:0 12px!important}
      .taxes-live-page .table-wrap{width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:auto!important;max-height:560px!important;padding-bottom:6px!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important}
      .taxes-live-page .taxes-table{display:table!important;width:100%!important;max-width:none!important;min-width:920px!important;table-layout:auto!important;border-collapse:separate!important;border-spacing:0!important}
      .taxes-table th,.taxes-table td{box-sizing:border-box!important;min-width:max-content!important;white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important;line-height:1.35!important;border-bottom:1px solid #edf0f3!important;padding:13px 12px!important;height:52px!important;vertical-align:middle!important}
      .taxes-table th{height:46px!important;background:#FFF1F3!important;color:#4b5563!important;font-size:.8rem!important;font-weight:700!important;box-shadow:inset 0 -1px 0 #d8dde3!important}
      .taxes-table td{color:#111827!important;font-size:.88rem!important;font-weight:600!important}
      .taxes-table th:nth-child(1),.taxes-table td:nth-child(1){width:10%;text-align:left!important}
      .taxes-table th:nth-child(2),.taxes-table td:nth-child(2){width:13%;text-align:left!important}
      .taxes-table th:nth-child(3),.taxes-table td:nth-child(3){width:10%;text-align:left!important}
      .taxes-table th:nth-child(4),.taxes-table td:nth-child(4){width:6%;text-align:right!important}
      .taxes-table th:nth-child(5),.taxes-table td:nth-child(5){width:13%;text-align:right!important}
      .taxes-table th:nth-child(6),.taxes-table td:nth-child(6){width:15%;text-align:right!important}
      .taxes-table th:nth-child(7),.taxes-table td:nth-child(7){width:12%;text-align:right!important}
      .taxes-table th:nth-child(8),.taxes-table td:nth-child(8){width:13%;text-align:right!important}
      .taxes-table th:nth-child(9),.taxes-table td:nth-child(9){width:8%;text-align:right!important;white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important}
      .taxes-live-page .empty-row td{padding:42px 18px!important;text-align:center!important;color:#667085}
      .taxes-live-page .empty-row strong{display:block;margin-bottom:6px;color:#20242a}
      .taxes-live-page .empty-row span{display:block;color:#667085;font-weight:700}
      .taxes-live-page .table-footer{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important}
      .taxes-live-page .pager,.taxes-live-page .table-settings{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .taxes-live-page .pager button,.taxes-live-page .small-input,.taxes-live-page .rows-select{height:32px;border:1px solid #d8dde3;border-radius:6px;background:#fff;padding:0 10px}
      .taxes-live-page .small-input{width:54px}
      @media(min-width:901px){
        .taxes-manager-live-page{gap:10px!important}
        .taxes-manager-live-page .taxes-toolbar{gap:10px!important}
        .taxes-manager-live-page .summary-grid.taxes-summary-grid{gap:8px!important}
        .taxes-manager-live-page .summary-card{padding:10px 14px!important;gap:4px!important;min-height:58px!important;align-content:center!important}
        .taxes-manager-live-page .summary-label{font-size:.72rem!important;line-height:1.15!important}
        .taxes-manager-live-page .summary-value{font-size:1rem!important;line-height:1.1!important}
        .taxes-manager-live-page .export-header{min-height:54px!important;padding:9px 14px!important}
        .taxes-manager-live-page .table-wrap{max-height:calc(100vh - 304px)!important}
        .taxes-manager-live-page .taxes-table th,.taxes-manager-live-page .taxes-table td{height:46px!important;padding-top:10px!important;padding-bottom:10px!important}
        .taxes-manager-live-page .table-footer{min-height:48px!important;padding-top:8px!important;padding-bottom:8px!important}
      }
      @media(min-width:761px){
        .taxes-toolbar{position:relative!important}
        .taxes-toolbar .custom-time-controls:not([hidden]){position:absolute!important;left:0!important;top:calc(100% + 8px)!important;display:flex!important;align-items:center!important;gap:8px!important;width:max-content!important;min-width:286px!important;max-width:min(360px,calc(100vw - 48px))!important;padding:8px!important;border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;box-shadow:0 12px 28px rgba(17,24,39,.14)!important;z-index:14010!important;white-space:nowrap!important}
        .taxes-toolbar .custom-time-controls:not([hidden])::before{content:""!important;position:absolute!important;left:18px!important;top:-6px!important;width:10px!important;height:10px!important;background:#fff!important;border-left:1px solid #d8dde3!important;border-top:1px solid #d8dde3!important;transform:rotate(45deg)!important}
        .taxes-toolbar .custom-time-controls:not([hidden]) .time-select{width:112px!important;min-width:112px!important;max-width:112px!important}
      }
      @media(min-width:761px) and (max-width:1100px){
        .taxes-live-page .summary-grid.taxes-summary-grid,.owner-page .taxes-live-page .summary-grid.taxes-summary-grid,.manager-page .taxes-live-page .summary-grid.taxes-summary-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px!important}
        .taxes-live-page .summary-card{padding:10px 12px!important;gap:4px!important;min-height:58px!important;align-content:center!important}
        .taxes-live-page .summary-label{font-size:.68rem!important;line-height:1.15!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
        .taxes-live-page .summary-value{font-size:.9rem!important;line-height:1.1!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
      }
      @media(max-width:900px){.taxes-live-page .export-header{align-items:flex-start!important;flex-wrap:wrap!important}.taxes-live-page .export-actions{width:100%!important;flex:1 1 100%!important;flex-wrap:wrap!important}.taxes-live-page .taxes-search{flex:1 1 260px!important;width:auto!important;max-width:none!important}}
      @media(min-width:761px) and (max-width:900px){
        .owner-page .taxes-live-page .export-header,.manager-page .taxes-live-page .export-header{align-items:center!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:10px!important;padding-left:12px!important;padding-right:12px!important}
        .owner-page .taxes-live-page .export-actions,.manager-page .taxes-live-page .export-actions{display:flex!important;width:auto!important;flex:1 1 auto!important;flex-wrap:nowrap!important;justify-content:flex-end!important;gap:10px!important;margin-left:auto!important}
        .owner-page .taxes-live-page .export-actions .taxes-search,.manager-page .taxes-live-page .export-actions .taxes-search{flex:0 1 300px!important;width:min(300px,32vw)!important;min-width:240px!important;max-width:300px!important;height:38px!important;min-height:38px!important}
        .owner-page .taxes-live-page .export-actions>.export-select,.owner-page .taxes-live-page .export-actions>.system-export-wrapper,.manager-page .taxes-live-page .export-actions>.export-select,.manager-page .taxes-live-page .export-actions>.system-export-wrapper{flex:0 0 auto!important;width:84px!important;min-width:84px!important;max-width:84px!important;overflow:visible!important}
        .owner-page .taxes-live-page .export-actions>.export-select,.owner-page .taxes-live-page .export-actions>.system-export-wrapper>.system-select-button,.manager-page .taxes-live-page .export-actions>.export-select,.manager-page .taxes-live-page .export-actions>.system-export-wrapper>.system-select-button{box-sizing:border-box!important;width:84px!important;min-width:84px!important;max-width:84px!important;padding-left:10px!important;padding-right:28px!important;overflow:visible!important}
        .owner-page .taxes-live-page .export-actions>.system-export-wrapper>.system-select-button::after,.manager-page .taxes-live-page .export-actions>.system-export-wrapper>.system-select-button::after{right:10px!important}
      }
      @media(max-width:760px){
        .taxes-toolbar{display:grid!important;grid-template-columns:1fr!important;align-items:stretch!important;gap:10px!important}
        .taxes-toolbar .filter-control,.taxes-toolbar .report-date-range-picker,.taxes-toolbar .report-date-range-picker .date-control{width:100%!important;min-width:0!important;max-width:100%!important}
        .taxes-toolbar .time-filter,.taxes-toolbar .filter-control.system-select-control,.taxes-toolbar .filter-control.system-select-control>.system-select-button{box-sizing:border-box!important;width:100%!important;min-width:0!important;max-width:100%!important}
        .taxes-live-page .summary-grid.taxes-summary-grid,.owner-page .taxes-live-page .summary-grid.taxes-summary-grid,.manager-page .taxes-live-page .summary-grid.taxes-summary-grid{grid-template-columns:1fr!important;gap:10px!important}
        .taxes-live-page .summary-card{min-height:0!important;padding:14px 16px!important;align-content:start!important;gap:7px!important}
        .taxes-live-page .summary-label{font-size:.78rem!important;line-height:1.2!important;overflow-wrap:normal!important}
        .taxes-live-page .summary-value{font-size:1.1rem!important;line-height:1.15!important;overflow-wrap:anywhere!important}
        .taxes-live-page .export-header{display:grid!important;grid-template-columns:minmax(0,1fr) 76px!important;grid-template-areas:"title export" "search search"!important;align-items:center!important;gap:8px!important;min-height:0!important;padding:10px 12px!important}
        .taxes-live-page .export-header h2{grid-area:title!important;min-width:0!important;margin:0!important;font-size:.86rem!important;line-height:1.2!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
        .taxes-live-page .export-actions{display:contents!important;width:auto!important;min-width:0!important;margin:0!important}
        .taxes-live-page .taxes-search{grid-area:search!important;display:inline-flex!important;align-items:center!important;align-self:center!important;justify-self:stretch!important;flex:0 0 38px!important;width:100%!important;min-width:0!important;max-width:100%!important;height:38px!important;min-height:38px!important;max-height:38px!important;margin:0!important;overflow:hidden!important}
        .taxes-live-page .taxes-search input{width:100%!important;min-width:0!important;height:36px!important;min-height:0!important;font-size:.78rem!important}
        .taxes-live-page .export-select,.taxes-live-page .system-export-wrapper,.taxes-live-page .system-export-wrapper .system-select-button{grid-area:export!important;justify-self:end!important;width:76px!important;min-width:76px!important;max-width:76px!important;height:34px!important;min-height:34px!important;font-size:.74rem!important;padding-left:9px!important;padding-right:22px!important}
        .taxes-live-page .system-export-wrapper .system-select-button::after{right:10px!important;width:5px!important;height:5px!important}
        .taxes-live-page .table-wrap{overflow-x:auto!important;overflow-y:auto!important;padding-bottom:6px!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important}
        .taxes-live-page .taxes-table{width:max-content!important;max-width:none!important;min-width:1180px!important;table-layout:auto!important;border-collapse:collapse!important}
        .taxes-live-page .taxes-table th,.taxes-live-page .taxes-table td{white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important;padding:13px 14px!important}
        .taxes-live-page .taxes-table th:nth-child(1),.taxes-live-page .taxes-table td:nth-child(1){width:120px!important;min-width:120px!important;text-align:left!important}
        .taxes-live-page .taxes-table th:nth-child(2),.taxes-live-page .taxes-table td:nth-child(2){width:150px!important;min-width:150px!important;text-align:left!important}
        .taxes-live-page .taxes-table th:nth-child(3),.taxes-live-page .taxes-table td:nth-child(3){width:130px!important;min-width:130px!important;text-align:left!important}
        .taxes-live-page .taxes-table th:nth-child(4),.taxes-live-page .taxes-table td:nth-child(4){width:86px!important;min-width:86px!important;text-align:right!important}
        .taxes-live-page .taxes-table th:nth-child(5),.taxes-live-page .taxes-table td:nth-child(5),.taxes-live-page .taxes-table th:nth-child(6),.taxes-live-page .taxes-table td:nth-child(6),.taxes-live-page .taxes-table th:nth-child(7),.taxes-live-page .taxes-table td:nth-child(7),.taxes-live-page .taxes-table th:nth-child(8),.taxes-live-page .taxes-table td:nth-child(8){width:145px!important;min-width:145px!important;text-align:right!important}
        .taxes-live-page .taxes-table th:nth-child(9),.taxes-live-page .taxes-table td:nth-child(9){width:90px!important;min-width:90px!important;text-align:right!important}
        .taxes-live-page .table-footer{align-items:flex-start!important;flex-direction:column!important}
      }
      @media(max-width:340px){
        .taxes-live-page .summary-grid.taxes-summary-grid,.owner-page .taxes-live-page .summary-grid.taxes-summary-grid,.manager-page .taxes-live-page .summary-grid.taxes-summary-grid{grid-template-columns:1fr!important;gap:8px!important}
        .taxes-live-page .summary-card{padding:12px 14px!important}
        .taxes-live-page .summary-label{font-size:.74rem!important}
        .taxes-live-page .summary-value{font-size:1rem!important}
        .taxes-live-page .export-header{grid-template-columns:minmax(0,1fr) 70px!important;padding-left:10px!important;padding-right:10px!important}
        .taxes-live-page .export-select,.taxes-live-page .system-export-wrapper,.taxes-live-page .system-export-wrapper .system-select-button{width:70px!important;min-width:70px!important;max-width:70px!important;font-size:.7rem!important}
      }
      @media(min-width:320px) and (max-width:480px){
        .owner-page.owner-page .taxes-live-page .export-header{
          grid-template-columns:minmax(0,1fr) 62px!important;
        }
        .manager-page.manager-page .taxes-live-page .export-header{
          grid-template-columns:minmax(0,1fr) 62px!important;
        }
        .owner-page.owner-page .taxes-live-page .export-header .export-actions>.system-export-wrapper,
        .manager-page.manager-page .taxes-live-page .export-header .export-actions>.system-export-wrapper{
          box-sizing:border-box!important;
          padding:0!important;
          flex:0 0 62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          justify-self:end!important;
        }
        .report-page.taxes-live-page.taxes-live-page .export-header:has(.export-actions) .export-actions>.system-export-wrapper{
          flex:0 0 62px!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
        }
        .owner-page.owner-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-button,
        .manager-page.manager-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-button,
        .owner-page.owner-page .taxes-live-page .export-header .export-actions>.export-select,
        .manager-page.manager-page .taxes-live-page .export-header .export-actions>.export-select{
          box-sizing:border-box!important;
          width:62px!important;
          min-width:62px!important;
          max-width:62px!important;
          height:28px!important;
          min-height:28px!important;
          max-height:28px!important;
          padding:0 17px 0 7px!important;
          border-radius:6px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
        .owner-page.owner-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-button,
        .manager-page.manager-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-button{
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='m1 1 4 4 4-4' fill='none' stroke='%2320242a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")!important;
          background-repeat:no-repeat!important;
          background-position:right 9px center!important;
          background-size:8px 5px!important;
        }
        .owner-page.owner-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-button::after,
        .manager-page.manager-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-button::after{
          content:none!important;
          display:none!important;
        }
        .owner-page.owner-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-menu,
        .manager-page.manager-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-menu{
          position:absolute!important;
          top:32px!important;
          left:0!important;
          right:auto!important;
          transform:none!important;
          box-sizing:border-box!important;
          width:62px!important;
          min-width:62px!important;
          max-width:calc(100vw - 16px)!important;
          padding:2px 0!important;
        }
        .owner-page.owner-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-menu>.system-select-option,
        .manager-page.manager-page .taxes-live-page .export-header .export-actions>.system-export-wrapper>.system-select-menu>.system-select-option{
          box-sizing:border-box!important;
          width:100%!important;
          min-height:26px!important;
          height:26px!important;
          max-height:26px!important;
          padding:0 5px!important;
          font-size:.64rem!important;
          line-height:1!important;
        }
      }
    `;
    style.textContent += `
      .taxes-live-page .export-header { background-color: #FFF1F3 !important; color: #171717 !important; }
      .taxes-live-page .export-header h2 { color: #171717 !important; }
      .taxes-live-page .taxes-table thead th { background-color: #FFF1F3 !important; color: #171717 !important; }
    `;
    document.head.appendChild(style);
  }
})();
