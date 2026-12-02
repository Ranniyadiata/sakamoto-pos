(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;
    page.dataset.databaseConnected = "true";

    let customers = [];
    let currentPage = 1;
    let selectedCustomer = null;
    let selectedActivities = [];
    let activeDetailTab = "earned";
    const isManagerPage = page.classList.contains("manager-page");
    const customerPageLabel = isManagerPage ? "Customers" : "Customer list";
    const customerPageTitle = isManagerPage ? "" : '<div class="page-title"><h1>Customer List</h1></div>';

    page.innerHTML = [
      '<section class="customers-page" aria-label="' + customerPageLabel + '">',
      '  <div class="page-toolbar">' + customerPageTitle + "</div>",
      '  <section class="table-panel" aria-label="Customer points table">',
      '    <div class="table-header">',
      '      <div class="table-title-group"><h2>Loyalty Customers</h2><span class="table-count" data-customer-count hidden></span></div>',
      '      <div class="table-header-actions" aria-label="Customer filters">',
      '        <label class="search-field"><input type="search" placeholder="Search customer" data-search-customer></label>',
      '      </div>',
      '    </div>',
      '    <div class="table-wrap">',
      '      <table class="customers-table">',
      '        <thead><tr><th>Customer Name</th><th>Phone Number</th><th>Customer ID</th><th class="points">Total Points</th><th class="points">Redeemed Points</th><th class="points">Available Points</th><th>Date Registered</th></tr></thead>',
      '        <tbody data-customer-rows></tbody>',
      '      </table>',
      '    </div>',
      '    <div class="table-footer">',
      '      <div class="pager"><button type="button" data-prev-page>Previous</button><button type="button" data-next-page>Next</button><span>Page:</span><input class="small-input" type="text" value="1" data-page-number aria-label="Current page"><span data-page-total>of 1</span></div>',
      '      <label class="table-settings"><span>Rows per page:</span><select class="rows-select" data-rows-per-page aria-label="Rows per page"><option value="10">10</option><option value="25">25</option><option value="50">50</option><option value="100">100</option></select></label>',
      '    </div>',
      '  </section>',
      '  <div class="customer-detail-backdrop hidden" data-customer-detail aria-hidden="true">',
      '    <section class="customer-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="customer-detail-title">',
      '      <div class="customer-detail-header">',
      '        <div class="customer-detail-title"><h2 id="customer-detail-title" data-detail-title>Customer Details</h2><span data-detail-subtitle></span></div>',
      '        <button class="secondary-button modal-close" type="button" data-close-details aria-label="Close customer details">&times;</button>',
      '      </div>',
      '      <div class="customer-detail-body" data-detail-body></div>',
      '    </section>',
      '  </div>',
      '</section>'
    ].join("");

    const rowsTarget = page.querySelector("[data-customer-rows]");
    const countTarget = page.querySelector("[data-customer-count]");
    const searchInput = page.querySelector("[data-search-customer]");
    const rowsPerPage = page.querySelector("[data-rows-per-page]");
    const pageNumber = page.querySelector("[data-page-number]");
    const pageTotal = page.querySelector("[data-page-total]");
    const prevPageButton = page.querySelector("[data-prev-page]");
    const nextPageButton = page.querySelector("[data-next-page]");
    const detailModal = page.querySelector("[data-customer-detail]");
    const detailTitle = page.querySelector("[data-detail-title]");
    const detailSubtitle = page.querySelector("[data-detail-subtitle]");
    const detailBody = page.querySelector("[data-detail-body]");

    function syncOwnerTabletCustomerHeader() {
      if (isManagerPage || !window.matchMedia("(min-width: 761px) and (max-width: 960px)").matches) return;
      const header = page.querySelector(".customers-page .table-header");
      const titleGroup = page.querySelector(".customers-page .table-title-group");
      const title = titleGroup && titleGroup.querySelector("h2");
      const actions = page.querySelector(".customers-page .table-header-actions");
      const search = actions && actions.querySelector(".search-field");
      if (!header || !titleGroup || !title || !actions || !search) return;

      countTarget.hidden = false;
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
      titleGroup.style.setProperty("min-width", "150px", "important");
      title.style.setProperty("font-family", 'Inter, "Segoe UI", Roboto, -apple-system, BlinkMacSystemFont, Arial, Helvetica, sans-serif', "important");
      title.style.setProperty("font-size", "0.95rem", "important");
      title.style.setProperty("font-weight", "700", "important");
      title.style.setProperty("letter-spacing", "0", "important");
      title.style.setProperty("line-height", "1.2", "important");
      actions.style.setProperty("display", "flex", "important");
      actions.style.setProperty("flex-flow", "row nowrap", "important");
      actions.style.setProperty("justify-content", "flex-end", "important");
      actions.style.setProperty("flex", "1 1 auto", "important");
      actions.style.setProperty("width", "auto", "important");
      actions.style.setProperty("margin-left", "auto", "important");
      search.style.setProperty("flex", "0 0 320px", "important");
      search.style.setProperty("width", "320px", "important");
      search.style.setProperty("min-width", "320px", "important");
      search.style.setProperty("max-width", "320px", "important");
    }

    syncOwnerTabletCustomerHeader();
    window.addEventListener("resize", syncOwnerTabletCustomerHeader);
    [0, 100, 400].forEach(function (delay) {
      window.setTimeout(syncOwnerTabletCustomerHeader, delay);
    });

    searchInput.addEventListener("input", function () {
      currentPage = 1;
      renderRows();
    });
    rowsPerPage.addEventListener("change", function () {
      currentPage = 1;
      renderRows();
    });
    prevPageButton.addEventListener("click", function () {
      if (currentPage > 1) {
        currentPage -= 1;
        renderRows();
      }
    });
    nextPageButton.addEventListener("click", function () {
      const totalPages = pageCustomers().totalPages;
      if (currentPage < totalPages) {
        currentPage += 1;
        renderRows();
      }
    });
    pageNumber.addEventListener("change", function () {
      const totalPages = pageCustomers().totalPages;
      currentPage = Math.min(totalPages, Math.max(1, Number(pageNumber.value) || 1));
      renderRows();
    });
    pageNumber.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        pageNumber.blur();
      }
    });
    rowsTarget.addEventListener("click", function (event) {
      const row = event.target.closest("[data-customer-row]");
      if (!row) return;
      const customer = customers.find(function (item) {
        return item.id === Number(row.dataset.customerRow);
      });
      if (customer) openDetails(customer);
    });
    rowsTarget.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      const row = event.target.closest("[data-customer-row]");
      if (!row) return;
      event.preventDefault();
      const customer = customers.find(function (item) {
        return item.id === Number(row.dataset.customerRow);
      });
      if (customer) openDetails(customer);
    });
    page.querySelector("[data-close-details]").addEventListener("click", closeDetails);
    detailModal.addEventListener("click", function (event) {
      if (event.target === detailModal) closeDetails();
    });
    detailBody.addEventListener("click", function (event) {
      const tab = event.target.closest("[data-detail-tab]");
      if (!tab) return;
      activeDetailTab = tab.dataset.detailTab;
      updateDetailTabs();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !detailModal.classList.contains("hidden")) closeDetails();
    });

    loadCustomers();

    async function loadCustomers(options) {
      const settings = options || {};
      if (!settings.silent) {
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="7">Loading loyalty customers...</td></tr>';
        countTarget.textContent = "Loading...";
      }
      try {
        const result = await window.SakamotoApi.getLoyaltyActivityReport();
        customers = (result.customers || []).map(mapCustomer);
        if (settings.resetPage !== false) currentPage = 1;
        renderRows();
      } catch (error) {
        customers = [];
        countTarget.textContent = "0 customers";
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="7">' + escapeHtml(error.message || "Unable to load loyalty customers.") + "</td></tr>";
      }
    }

    function mapCustomer(customer) {
      return {
        id: Number(customer.id || customer.loyaltyAccountId || customer.loyalty_account_id || 0),
        userId: Number(customer.userId || customer.user_id || 0),
        name: customer.name || customer.fullName || customer.full_name || "Customer",
        email: customer.email || "",
        phone: customer.phone || customer.mobile || "",
        code: customer.code || customer.customerCode || customer.customer_code || customer.customerId || customer.customer_id || "",
        totalPoints: Number(customer.totalPoints ?? customer.total_points ?? 0),
        redeemedPoints: Number(customer.redeemedPoints ?? customer.redeemed_points ?? 0),
        availablePoints: Number(customer.availablePoints ?? customer.available_points ?? customer.pointsBalance ?? customer.points_balance ?? 0),
        registered: customer.registered || formatDate(customer.createdAt || customer.created_at),
        createdAt: customer.createdAt || customer.created_at || ""
      };
    }

    function filteredCustomers() {
      const query = searchInput.value.trim().toLowerCase();
      if (!query) return customers.slice();
      return customers.filter(function (customer) {
        return [customer.name, customer.phone, customer.code, customer.email, customer.registered].join(" ").toLowerCase().includes(query);
      });
    }

    function pageCustomers() {
      const visible = filteredCustomers();
      const perPage = Number(rowsPerPage.value);
      const totalPages = Math.max(1, Math.ceil(visible.length / perPage));
      if (currentPage > totalPages) currentPage = totalPages;
      const start = (currentPage - 1) * perPage;
      return {
        visible,
        totalPages,
        rows: visible.slice(start, start + perPage),
        start
      };
    }

    function renderRows() {
      const data = pageCustomers();
      countTarget.textContent = data.visible.length + " customer" + (data.visible.length === 1 ? "" : "s");
      pageNumber.value = currentPage;
      pageTotal.textContent = "of " + data.totalPages;
      prevPageButton.disabled = currentPage <= 1;
      nextPageButton.disabled = currentPage >= data.totalPages;

      if (!data.visible.length) {
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="7">No customers found.</td></tr>';
        return;
      }

      rowsTarget.innerHTML = data.rows.map(function (customer) {
        return [
          '<tr class="customer-row" data-customer-row="' + customer.id + '" tabindex="0" role="button" aria-label="View details for ' + escapeHtml(customer.name) + '">',
          '<td class="customer-name"><strong>' + escapeHtml(customer.name) + '</strong><span>Rewards member</span></td>',
          "<td>" + escapeHtml(customer.phone || "Not provided") + "</td>",
          '<td><div class="code-cell"><span class="customer-code">' + escapeHtml(customer.code) + "</span></div></td>",
          '<td class="points">' + formatNumber(customer.totalPoints) + "</td>",
          '<td class="points">' + formatNumber(customer.redeemedPoints) + "</td>",
          '<td class="points available-points">' + formatNumber(customer.availablePoints) + "</td>",
          "<td>" + escapeHtml(customer.registered) + "</td>",
          "</tr>"
        ].join("");
      }).join("");
    }

    async function openDetails(customer) {
      selectedCustomer = Object.assign({}, customer);
      selectedActivities = [];
      activeDetailTab = "earned";
      detailTitle.textContent = selectedCustomer.name;
      detailSubtitle.textContent = "Customer ID: " + selectedCustomer.code;
      detailModal.classList.remove("hidden");
      detailModal.setAttribute("aria-hidden", "false");
      renderDetails(true);

      try {
        const results = await Promise.all([
          window.SakamotoApi.getLoyaltyHistory({ customerAccountId: selectedCustomer.id }),
          window.SakamotoApi.lookupLoyaltyCustomer({ code: selectedCustomer.code })
        ]);
        selectedActivities = results[0].activities || results[0].activity || [];
        selectedCustomer = mergeLookupCustomer(selectedCustomer, results[1].customer || {});
        renderDetails(false);
      } catch (error) {
        renderDetails(false, error.message || "Unable to load complete customer details.");
      }
    }

    function renderDetails(loading, errorMessage) {
      if (!selectedCustomer) return;
      detailTitle.textContent = selectedCustomer.name;
      detailSubtitle.textContent = "Customer ID: " + selectedCustomer.code;
      detailBody.innerHTML = [
        '<section class="customer-profile-section" aria-label="Customer details and loyalty summary">',
        '    <div class="customer-info-grid">',
        infoItem("Phone Number", selectedCustomer.phone || "Not provided"),
        infoItem("Email", selectedCustomer.email || "Not provided"),
        infoItem("Customer ID", selectedCustomer.code),
        infoItem("Date Registered", selectedCustomer.registered || "Not available"),
        "    </div>",
        '    <div class="loyalty-summary-heading"><h3>Loyalty Summary</h3></div>',
        '    <div class="customer-points-grid">',
        pointStat("Total Points", selectedCustomer.totalPoints),
        pointStat("Available Points", selectedCustomer.availablePoints, "available-points"),
        pointStat("Redeemed Points", selectedCustomer.redeemedPoints),
        "    </div>",
        "</section>",
        '<section class="customer-history-section" aria-label="Customer loyalty history">',
        '  <div class="section-heading"><h3>Loyalty Activity</h3></div>',
        '  <div class="detail-tabs" role="tablist">',
        detailTab("earned", "Earned History"),
        detailTab("redemption", "Redemption History"),
        "  </div>",
        '  <div class="detail-pane" data-detail-pane="earned"' + (activeDetailTab === "earned" ? "" : " hidden") + ">" + earnedHistoryMarkup(loading) + "</div>",
        '  <div class="detail-pane" data-detail-pane="redemption"' + (activeDetailTab === "redemption" ? "" : " hidden") + ">" + redemptionHistoryMarkup(loading) + "</div>",
        errorMessage ? '<p class="form-message">' + escapeHtml(errorMessage) + "</p>" : "",
        "</section>"
      ].join("");
      updateDetailTabs();
    }

    function earnedHistoryMarkup(loading) {
      if (loading) return '<p class="empty-detail">Loading earned history...</p>';
      const rows = selectedActivities.filter(function (entry) {
        return ["earned", "bonus"].includes(String(entry.action || "").toLowerCase());
      });
      if (!rows.length) return '<p class="empty-detail">No earned point activity recorded.</p>';
      return [
        '<div class="history-summary">' + rows.length + " earned transaction" + (rows.length === 1 ? "" : "s") + "</div>",
        '<div class="detail-table-wrap"><table class="detail-table earned-history-table"><colgroup><col class="history-date-column"><col class="history-points-column"><col class="history-reference-column"><col class="history-balance-column"></colgroup><thead><tr><th>Date</th><th class="numeric-column">Points Earned</th><th>Reference</th><th class="numeric-column">Balance After</th></tr></thead><tbody>',
        rows.map(function (entry) {
          return "<tr><td>" + escapeHtml(formatDateTime(entry.createdAt || entry.created_at)) + '</td><td class="credit numeric-column">+' + formatNumber(Math.abs(Number(entry.pointsDelta ?? entry.points_delta ?? 0))) + "</td><td>" + escapeHtml(entry.referenceId || entry.reference_id || "") + '</td><td class="points numeric-column">' + formatNumber(entry.balanceAfter ?? entry.balance_after ?? 0) + "</td></tr>";
        }).join(""),
        "</tbody></table></div>"
      ].join("");
    }

    function redemptionHistoryMarkup(loading) {
      if (loading) return '<p class="empty-detail">Loading redemption history...</p>';
      const rows = selectedActivities.filter(function (entry) {
        return String(entry.action || "").toLowerCase() === "redeemed";
      });
      if (!rows.length) return '<p class="empty-detail">No redemption activity recorded.</p>';
      return [
        '<div class="history-summary">' + rows.length + " redemption" + (rows.length === 1 ? "" : "s") + "</div>",
        '<div class="detail-table-wrap"><table class="detail-table redemption-history-table"><colgroup><col class="history-date-column"><col class="history-reward-column"><col class="history-points-column"><col class="history-balance-column"></colgroup><thead><tr><th>Date</th><th>Reward</th><th class="numeric-column">Points Used</th><th class="numeric-column">Balance After</th></tr></thead><tbody>',
        rows.map(function (entry) {
          return "<tr><td>" + escapeHtml(formatDateTime(entry.createdAt || entry.created_at)) + "</td><td><strong>" + escapeHtml(entry.redeemedItem || entry.redeemed_item || entry.note || "Redeemed Item") + "</strong><span>" + escapeHtml(entry.referenceId || entry.reference_id || "") + '</span></td><td class="debit numeric-column">-' + formatNumber(Math.abs(Number(entry.pointsDelta ?? entry.points_delta ?? 0))) + '</td><td class="points numeric-column">' + formatNumber(entry.balanceAfter ?? entry.balance_after ?? 0) + "</td></tr>";
        }).join(""),
        "</tbody></table></div>"
      ].join("");
    }

    function detailTab(value, label) {
      return '<button class="detail-tab' + (activeDetailTab === value ? " active" : "") + '" type="button" role="tab" aria-selected="' + (activeDetailTab === value ? "true" : "false") + '" data-detail-tab="' + value + '">' + escapeHtml(label) + "</button>";
    }

    function updateDetailTabs() {
      detailBody.querySelectorAll("[data-detail-tab]").forEach(function (tab) {
        const active = tab.dataset.detailTab === activeDetailTab;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      detailBody.querySelectorAll("[data-detail-pane]").forEach(function (pane) {
        pane.hidden = pane.dataset.detailPane !== activeDetailTab;
      });
    }

    function mergeLookupCustomer(customer, lookup) {
      return Object.assign({}, customer, {
        name: lookup.fullName || lookup.full_name || customer.name,
        email: lookup.email || customer.email,
        phone: lookup.mobile || lookup.phone || customer.phone,
        availablePoints: Number(lookup.pointsBalance ?? lookup.points_balance ?? customer.availablePoints)
      });
    }

    function closeDetails() {
      detailModal.classList.add("hidden");
      detailModal.setAttribute("aria-hidden", "true");
      selectedCustomer = null;
      selectedActivities = [];
    }

    function infoItem(label, value) {
      return '<div class="info-item"><span class="detail-label">' + escapeHtml(label) + "</span><strong>" + escapeHtml(value) + "</strong></div>";
    }

    function pointStat(label, value, className) {
      return '<div class="point-stat"><span class="detail-label">' + escapeHtml(label) + '</span><strong class="' + escapeHtml(className || "") + '">' + formatNumber(value) + "</strong></div>";
    }

    function setFormMessage(target, text, success) {
      if (!target) return;
      target.textContent = text || "";
      target.classList.toggle("success", Boolean(success));
      target.hidden = !text;
    }

    function formatNumber(value) {
      return new Intl.NumberFormat("en-US").format(Number(value || 0));
    }

    function formatSigned(value) {
      const number = Number(value || 0);
      return (number > 0 ? "+" : "") + formatNumber(number);
    }

    function formatDate(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" });
    }

    function formatDateTime(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
    }

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }
  });
})();
