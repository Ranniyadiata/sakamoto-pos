(function () {
  function create(options) {
    const config = options || {};
    const container = resolveElement(config.container);
    const tbody = resolveElement(config.tbody);
    if (!container || !tbody) {
      return null;
    }

    const state = {
      rows: [],
      currentPage: 1,
      rowsPerPage: Number(config.initialRowsPerPage || 10),
      emptyMessage: config.emptyMessage || "No records found"
    };
    const rowRenderer = typeof config.renderRow === "function" ? config.renderRow : null;
    const statusLabelRenderer = typeof config.statusLabel === "function" ? config.statusLabel : null;
    const itemListMarkup = config.markupVariant === "item-list";
    const optionsList = normalizeRowsPerPageOptions(config.rowsPerPageOptions);
    const colspan = Number(config.colspan || 1);
    const optionsMarkup = optionsList.map(function (value) {
      return '<option value="' + value + '">' + value + '</option>';
    }).join("");
    const rowsPerPageMarkup = itemListMarkup
      ? [
          '<div class="table-settings">',
            '<span>Rows per page:</span>',
            '<select class="rows-select" data-pagination-size aria-label="Rows per page">',
              optionsMarkup,
            '</select>',
          '</div>'
        ].join("")
      : [
          '<label class="rows-control table-pagination-size">',
            '<span>Rows per page:</span>',
            '<select class="rows-select" data-pagination-size aria-label="Rows per page">',
              optionsMarkup,
            '</select>',
          '</label>'
        ].join("");
    const pagerMarkup = itemListMarkup
      ? [
          '<div class="pager">',
            '<button class="previous-page" type="button" aria-label="Previous page" data-pagination-prev>Previous</button>',
            '<button class="next-page" type="button" aria-label="Next page" data-pagination-next>Next</button>',
            '<span>Page:</span>',
            '<input class="small-input" type="text" inputmode="numeric" value="1" aria-label="Current page" data-pagination-page>',
            '<span data-total-pages data-pagination-total>of 1</span>',
          '</div>'
        ].join("")
      : [
          '<div class="pager table-pagination-pager">',
            '<button class="table-pagination-button previous-page" type="button" aria-label="Previous page" data-pagination-prev>Previous</button>',
            '<button class="table-pagination-button next-page" type="button" aria-label="Next page" data-pagination-next>Next</button>',
            '<span>Page:</span>',
            '<input class="small-input page-input" type="text" inputmode="numeric" value="1" aria-label="Current page" data-pagination-page>',
            '<span data-pagination-total>of 1</span>',
              statusLabelRenderer ? rowsPerPageMarkup : "",
            '</div>'
        ].join("");

    container.classList.add("table-pagination", "table-footer");
    container.innerHTML = [
      statusLabelRenderer ? '<span class="table-pagination-status" data-pagination-status></span>' : "",
      pagerMarkup,
      statusLabelRenderer && !itemListMarkup ? "" : rowsPerPageMarkup
    ].join("");

    const statusLabel = container.querySelector("[data-pagination-status]");
    const previousButton = container.querySelector("[data-pagination-prev]");
    const nextButton = container.querySelector("[data-pagination-next]");
    const pageInput = container.querySelector("[data-pagination-page]");
    const totalLabel = container.querySelector("[data-pagination-total]");
    const sizeSelect = container.querySelector("[data-pagination-size]");
    sizeSelect.value = String(optionsList.includes(state.rowsPerPage) ? state.rowsPerPage : optionsList[0]);
    state.rowsPerPage = Number(sizeSelect.value);

    function previousPage() {
      if (state.currentPage <= 1) return;
      state.currentPage -= 1;
      render();
    }

    function nextPage() {
      const totalPages = getTotalPages();
      if (state.currentPage >= totalPages) return;
      state.currentPage += 1;
      render();
    }

    function setPage(page) {
      const totalPages = getTotalPages();
      state.currentPage = Math.min(Math.max(Number(page) || 1, 1), totalPages);
      render();
    }

    container.addEventListener("click", function (event) {
      const previousTarget = event.target.closest("[data-pagination-prev]");
      const nextTarget = event.target.closest("[data-pagination-next]");
      if (previousTarget && container.contains(previousTarget)) previousPage();
      if (nextTarget && container.contains(nextTarget)) nextPage();
    });

    sizeSelect.addEventListener("change", function () {
      state.rowsPerPage = Number(sizeSelect.value || 10);
      state.currentPage = 1;
      render();
    });

    pageInput.addEventListener("change", function () {
      setPage(pageInput.value);
    });

    function setRows(rows, renderOptions) {
      const nextOptions = renderOptions || {};
      state.rows = Array.isArray(rows) ? rows.slice() : [];
      if (nextOptions.emptyMessage) state.emptyMessage = nextOptions.emptyMessage;
      if (nextOptions.resetPage !== false) state.currentPage = 1;
      render();
    }

    function getTotalPages() {
      return Math.max(1, Math.ceil(state.rows.length / state.rowsPerPage));
    }

    function render() {
      const totalPages = getTotalPages();
      state.currentPage = Math.min(Math.max(state.currentPage, 1), totalPages);
      const start = (state.currentPage - 1) * state.rowsPerPage;
      const visibleRows = state.rows.slice(start, start + state.rowsPerPage);

      if (!visibleRows.length) {
        tbody.innerHTML = '<tr class="empty-row" data-pagination-empty><td colspan="' + colspan + '">' + escapeHtml(state.emptyMessage) + '</td></tr>';
      } else if (rowRenderer) {
        tbody.innerHTML = visibleRows.map(function (row, index) {
          return rowRenderer(row, start + index);
        }).join("");
      }

      pageInput.value = state.currentPage;
      totalLabel.textContent = "of " + totalPages;
      if (statusLabel) {
        statusLabel.textContent = statusLabelRenderer({
          currentPage: state.currentPage,
          rowsPerPage: state.rowsPerPage,
          totalPages: totalPages,
          totalRows: state.rows.length,
          start: state.rows.length ? start + 1 : 0,
          end: Math.min(start + state.rowsPerPage, state.rows.length)
        });
      }
      previousButton.disabled = !state.rows.length || state.currentPage <= 1;
      nextButton.disabled = !state.rows.length || state.currentPage >= totalPages;
      sizeSelect.disabled = !state.rows.length;

      if (typeof config.onPageRender === "function") {
        config.onPageRender({
          currentPage: state.currentPage,
          rowsPerPage: state.rowsPerPage,
          totalPages: totalPages,
          totalRows: state.rows.length,
          visibleRows: visibleRows
        });
      }
    }

    return {
      setRows: setRows,
      render: render,
      previousPage: previousPage,
      nextPage: nextPage,
      setPage: setPage,
      getState: function () {
        return {
          currentPage: state.currentPage,
          rowsPerPage: state.rowsPerPage,
          totalPages: getTotalPages(),
          totalRows: state.rows.length
        };
      }
    };
  }

  function normalizeRowsPerPageOptions(values) {
    const source = Array.isArray(values) && values.length ? values : [10, 25, 50, 100];
    return source.map(function (value) {
      return Number(value);
    }).filter(function (value, index, list) {
      return Number.isFinite(value) && value > 0 && list.indexOf(value) === index;
    });
  }

  function resolveElement(value) {
    if (!value) return null;
    if (typeof value === "string") return document.querySelector(value);
    return value;
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  window.SakamotoTablePagination = {
    create: create
  };
})();
