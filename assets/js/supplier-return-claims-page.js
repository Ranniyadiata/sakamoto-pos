(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;

    page.dataset.databaseConnected = "true";
    page.innerHTML = [
      '<section class="claims-page" aria-label="Supplier returns and claims">',
        '<div class="page-toolbar"><div class="page-title"><h1>Returns &amp; Claims</h1></div></div>',
        '<div class="history-filters claims-filters-bar"><div class="filter-group claims-filters" aria-label="Return and claim filters">',
          window.SakamotoReportDateRangePicker.markup("claims", { emptyLabel: "Calendar" }),
          '<label class="filter-control" for="claims-status-filter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"></path><path d="M7 12h10"></path><path d="M10 17h4"></path></svg><select class="filter-select" id="claims-status-filter" data-status-filter aria-label="Filter returns by status"><option value="">All Status</option><option value="pending">Pending</option><option value="in_progress">In Progress</option><option value="returned">Returned / credit pending</option><option value="refunded">Refunded / credited</option><option value="replaced">Replaced</option><option value="rejected">Rejected</option><option value="completed">Completed</option></select></label>',
          '<label class="filter-control" for="claims-store-filter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg><select class="filter-select" id="claims-store-filter" data-claims-store-filter aria-label="Filter claims by branch"><option value="">All Branches</option></select></label>',
        '</div></div>',
        '<section class="claims-summary" aria-label="Supplier claim summary">',
          '<article class="pending"><span>Pending returns</span><strong data-claims-pending>0</strong></article>',
          '<article class="returned"><span>Returned / supplier outcome pending</span><strong data-claims-returned>0</strong></article>',
          '<article class="refunded"><span>Confirmed credits</span><strong data-claims-refunded>PHP 0.00</strong></article>',
        '</section>',
        '<section class="claims-card" aria-label="Supplier return and claim records">',
          '<div class="claims-list-heading"><div><h2>Return Records</h2><span data-claims-count>0 returns</span><span class="claims-message" data-claim-message role="status"></span></div>',
            '<div class="table-header-actions claims-list-filters" aria-label="Return and claim actions">' +
              '<button class="primary-button system-add-button add-claim-button" type="button">Create Return</button>' +
              '<label class="search-field" for="claims-search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg><input id="claims-search" type="search" data-claim-search placeholder="Search claims" aria-label="Search supplier claims"></label>' +
            '</div>',
          '</div>',
          '<div class="claims-table-wrap"><table class="claims-table"><thead><tr><th>Return</th><th>PO Number</th><th>Supplier</th><th>Total Qty</th><th>Branch</th><th>Credit (PHP)</th><th>Status</th></tr></thead><tbody data-claims-rows><tr><td colspan="7">Loading returns...</td></tr></tbody></table></div>',
          '<div class="table-footer claims-pagination" aria-label="Return records pagination">' +
            '<div class="pager">' +
              '<button class="previous-page" type="button" aria-label="Previous page" data-claims-prev disabled>Previous</button>' +
              '<button class="next-page" type="button" aria-label="Next page" data-claims-next disabled>Next</button>' +
              '<span>Page:</span>' +
              '<input class="small-input" type="text" inputmode="numeric" value="1" aria-label="Current page" data-claims-page disabled>' +
              '<span data-claims-total>of 1</span>' +
            '</div>' +
            '<div class="table-settings"><span>Rows per page:</span>' +
              '<select class="rows-select" aria-label="Rows per page" data-claims-page-size disabled>' +
                '<option>10</option><option>25</option><option>50</option><option>100</option>' +
              '</select>' +
            '</div>' +
          '</div>',
        '</section>',
      '</section>'
    ].join("");

    addStyles();
    const rowsHost = page.querySelector("[data-claims-rows]");
    const message = page.querySelector("[data-claim-message]");
    const statusFilter = page.querySelector("[data-status-filter]");
    const storeFilter = page.querySelector("[data-claims-store-filter]");
    const previousPageButton = page.querySelector("[data-claims-prev]");
    const nextPageButton = page.querySelector("[data-claims-next]");
    const pageInput = page.querySelector("[data-claims-page]");
    const totalPagesLabel = page.querySelector("[data-claims-total]");
    const rowsPerPageSelect = page.querySelector("[data-claims-page-size]");
    const dateRange = window.SakamotoReportDateRangePicker.bind(page, {
      emptyLabel: "Calendar",
      onApply: renderClaims
    });
    let claims = [];
    let currentPage = 1;

    statusFilter.addEventListener("change", renderClaims);
    storeFilter.addEventListener("change", renderClaims);
    page.querySelector("[data-claim-search]").addEventListener("input", renderClaims);
    previousPageButton.addEventListener("click", function () {
      if (currentPage <= 1) return;
      currentPage -= 1;
      renderClaims(false);
    });
    nextPageButton.addEventListener("click", function () {
      currentPage += 1;
      renderClaims(false);
    });
    pageInput.addEventListener("change", function () {
      currentPage = Number(pageInput.value) || 1;
      renderClaims(false);
    });
    rowsPerPageSelect.addEventListener("change", function () {
      currentPage = 1;
      renderClaims(false);
    });
    page.querySelector(".add-claim-button").addEventListener("click", function () {
      window.location.href = "create-return.html";
    });
    rowsHost.addEventListener("click", function (event) {
      const row = event.target.closest("[data-return-details]");
      if (!row) return;
      window.location.href = "return-details.html?id=" + encodeURIComponent(row.dataset.returnDetails);
    });
    rowsHost.addEventListener("keydown", function (event) {
      const row = event.target.closest("[data-return-details]");
      if (!row || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      window.location.href = "return-details.html?id=" + encodeURIComponent(row.dataset.returnDetails);
    });
    load();

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];
      });
    }

    function money(value) {
      return Number(value || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    async function load() {
      rowsHost.innerHTML = '<tr><td colspan="7">Loading returns...</td></tr>';
      try {
        const result = await window.SakamotoApi.getSupplierReturnClaims();
        claims = result.claims || [];
      } catch (error) {
        rowsHost.innerHTML = '<tr><td colspan="7">' + escapeHtml(error.message || "Unable to load supplier returns.") + "</td></tr>";
        message.textContent = error.message || "Unable to load return and claim data.";
        message.classList.add("is-error");
        return;
      }

      try {
        const result = await window.SakamotoApi.getStores();
        populateBranchFilter(result.stores || []);
        message.textContent = "";
        message.classList.remove("is-error");
      } catch (error) {
        storeFilter.innerHTML = '<option value="">All Branches</option><option value="" disabled>Unable to load branches</option>';
        storeFilter.disabled = true;
        message.textContent = error.message || "Unable to load stores for filtering.";
        message.classList.add("is-error");
      }
      renderClaims();
    }

    function populateBranchFilter(branches) {
        const selectedBranch = storeFilter.value;
        const storeOptions = branches.filter(function (branch) {
          return Number(branch.id) > 0 && String(branch.name || "").trim();
        }).sort(function (left, right) {
          return String(left.name).localeCompare(String(right.name));
        });
        storeFilter.disabled = false;
        storeFilter.innerHTML = '<option value="">All Branches</option>' + storeOptions.map(function (branch) {
          return '<option value="' + escapeHtml(branch.id) + '">' + escapeHtml(branch.name) + "</option>";
        }).join("");
        if (storeOptions.some(function (branch) { return String(branch.id) === selectedBranch; })) {
          storeFilter.value = selectedBranch;
        }
    }

    function statusLabel(status) {
      return {
        pending: "Pending",
        returned: "Returned / Credit Pending",
        refunded: "Refunded / Credited",
        replaced: "Replaced",
        rejected: "Rejected",
        in_progress: "In Progress",
        ready_to_complete: "Ready to Complete",
        completed: "Completed"
      }[status] || status;
    }

    function issueLabel(issueType) {
      return {
        damaged: "Damaged",
        expired: "Expired",
        near_expired: "Near Expired",
        missing: "Missing"
      }[issueType] || issueType;
    }

    function returnGroupingKey(claim) {
      if (claim.returnGroupId) return String(claim.returnGroupId);
      const claimId = Number(claim.id);
      return Number.isSafeInteger(claimId) && claimId > 0
        ? "RET-" + String(claimId).padStart(8, "0")
        : String(claim.claimNumber || "");
    }

    function claimSequence(claim) {
      const match = String(claim.claimNumber || "").match(/(\d+)$/);
      return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
    }

    function renderClaims(resetPage) {
      if (resetPage !== false) currentPage = 1;
      const selectedStatus = statusFilter.value;
      const selectedBranch = storeFilter.value;
      const startDate = dateRange.startInput.value;
      const endDate = dateRange.endInput.value;
      const query = page.querySelector("[data-claim-search]").value.trim().toLowerCase();
      const groups = new Map();
      claims.forEach(function (claim) {
        const groupingKey = returnGroupingKey(claim);
        if (!groups.has(groupingKey)) groups.set(groupingKey, { id: "", claims: [] });
        const group = groups.get(groupingKey);
        group.claims.push(claim);
        if (!group.idClaim || claimSequence(claim) < claimSequence(group.idClaim)) {
          group.idClaim = claim;
          group.id = returnGroupingKey(claim);
        }
      });
      const allGroups = Array.from(groups.values()).map(function (group) {
        group.status = window.SakamotoSupplierReturnStatus.groupStatus(group.claims);
        group.createdAt = group.claims.reduce(function (oldest, claim) {
          return !oldest || String(claim.createdAt) < String(oldest) ? claim.createdAt : oldest;
        }, "");
        group.refundAmount = group.claims.reduce(function (sum, claim) {
          return sum + (claim.status === "refunded" ? Number(claim.refundAmount || 0) : 0);
        }, 0);
        group.outstandingRefund = window.SakamotoSupplierReturnStatus.outstandingRefund(group.claims);
        group.quantity = group.claims.reduce(function (sum, claim) { return sum + Number(claim.quantity || 0); }, 0);
        return group;
      });
      const dateBranchGroups = allGroups.filter(function (group) {
        return group.claims.some(function (claim) {
          const claimDate = window.SakamotoReportDateRangePicker.toInputDate(claim.createdAt);
          const matchesBranch = !selectedBranch || String(claim.storeId) === selectedBranch;
          const matchesStart = !startDate || (claimDate && claimDate >= startDate);
          const matchesEnd = !endDate || (claimDate && claimDate <= endDate);
          return matchesBranch && matchesStart && matchesEnd;
        });
      });
      const visible = dateBranchGroups.filter(function (group) {
        if (selectedStatus === "in_progress" && group.status !== "in_progress") return false;
        if (selectedStatus === "completed" && group.status !== "completed") return false;
        if (selectedStatus && !["in_progress", "completed"].includes(selectedStatus) &&
            !group.claims.some(function (claim) { return claim.status === selectedStatus; })) return false;
        const haystack = [group.id].concat(group.claims.flatMap(function (claim) {
          return [claim.claimNumber, claim.purchaseReference, claim.supplierName, claim.itemName, claim.storeName, issueLabel(claim.issueType)];
        })).join(" ").toLowerCase();
        return !query || haystack.includes(query);
      });
      page.querySelector("[data-claims-count]").textContent = visible.length + (visible.length === 1 ? " return" : " returns");
      page.querySelector("[data-claims-pending]").textContent = dateBranchGroups.filter(function (group) { return group.status === "pending"; }).length;
      page.querySelector("[data-claims-returned]").textContent = dateBranchGroups.filter(function (group) {
        return group.claims.some(function (claim) {
          return claim.status === "returned" && Number(claim.replacementQuantity || 0) <= 0.0001;
        });
      }).length;
      const creditTotal = dateBranchGroups.reduce(function (sum, group) {
        return sum + group.refundAmount;
      }, 0);
      page.querySelector("[data-claims-refunded]").textContent = "PHP " + money(creditTotal);
      const rowsPerPage = Number(rowsPerPageSelect.value) || 10;
      const totalPages = Math.max(1, Math.ceil(visible.length / rowsPerPage));
      currentPage = Math.min(Math.max(currentPage, 1), totalPages);
      pageInput.value = String(currentPage);
      totalPagesLabel.textContent = "of " + totalPages;
      previousPageButton.disabled = !visible.length || currentPage <= 1;
      nextPageButton.disabled = !visible.length || currentPage >= totalPages;
      pageInput.disabled = !visible.length;
      rowsPerPageSelect.disabled = !visible.length;
      if (!visible.length) {
        rowsHost.innerHTML = '<tr><td colspan="7">No return or claim records found.</td></tr>';
        return;
      }
      const startIndex = (currentPage - 1) * rowsPerPage;
      const pageGroups = visible.slice(startIndex, startIndex + rowsPerPage);
      rowsHost.innerHTML = pageGroups.map(function (group) {
        const first = group.claims[0];
        const references = Array.from(new Set(group.claims.map(function (claim) { return claim.purchaseReference; }).filter(Boolean)).values()).join(", ");
        const unit = group.claims.every(function (claim) { return claim.stockUnit === first.stockUnit; }) ? first.stockUnit : "items";
        return '<tr class="return-record-row" tabindex="0" role="link" aria-label="Open return ' + escapeHtml(group.id) +
          '" data-return-details="' + escapeHtml(group.id) + '">' +
          "<td><strong>" + escapeHtml(group.id) + "</strong><small>" + escapeHtml(String(group.createdAt || "").slice(0, 10)) + " · " + group.claims.length + (group.claims.length === 1 ? " item" : " items") + "</small></td>" +
          "<td>" + escapeHtml(references || "—") + "</td>" +
          "<td>" + escapeHtml(first.supplierName || "—") + "</td>" +
          "<td>" + escapeHtml(group.quantity) + " " + escapeHtml(unit) + "</td>" +
          "<td>" + escapeHtml(first.storeName) + "</td>" +
          "<td>" + (group.refundAmount > 0 ? "PHP " + money(group.refundAmount) +
            (group.outstandingRefund > 0 ? '<small>PHP ' + money(group.outstandingRefund) + ' outstanding</small>' : "") : "—") + "</td>" +
          "<td><span class=\"claim-status status-" + escapeHtml(group.status) + "\">" + escapeHtml(statusLabel(group.status)) + "</span></td>" +
        "</tr>";
      }).join("");
    }

    function addStyles() {
      if (document.getElementById("supplier-return-claims-styles")) return;
      const style = document.createElement("style");
      style.id = "supplier-return-claims-styles";
      style.textContent = `
        .claims-page { display:grid; gap:16px; min-width:0; max-width:100%; overflow-x:hidden; color:#20242a; }
        .claims-page .page-toolbar { display:flex; align-items:center; justify-content:space-between; }
        .claims-page h1 { margin:0; font-size:24px; }
        .claims-filters-bar { display:flex !important; align-items:center !important; gap:10px !important; flex-wrap:wrap !important; justify-content:flex-start !important; width:100% !important; margin:0 !important; }
        .claims-filters { display:flex !important; align-items:center !important; gap:10px !important; min-width:0 !important; flex:1 1 720px !important; width:100% !important; flex-wrap:nowrap !important; justify-content:flex-start !important; margin:0 !important; }
        .claims-filters .date-picker { position:relative; flex:0 0 auto !important; width:auto !important; }
        .claims-filters .date-control,.claims-filters .filter-control { box-sizing:border-box; display:inline-flex; align-items:center; justify-content:center; gap:9px; min-height:38px; border:1px solid #d8dde3; border-radius:6px; background:#fff; color:#20242a; font:inherit; font-size:.88rem; font-weight:700; padding:0 12px; }
        .claims-filters .date-control { min-width:240px; justify-content:flex-start; cursor:pointer; }
        .claims-filters .date-control>span { display:flex; align-items:center; gap:9px; }
        .claims-filters .date-control svg,.claims-filters .filter-control svg { width:18px; height:18px; flex:0 0 18px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
        .claims-filters .filter-control { flex:0 0 auto !important; width:auto !important; min-width:0 !important; max-width:none !important; }
        .claims-filters .filter-select { width:auto; min-width:0; flex:1 1 auto; border:0; outline:0; background:transparent; color:inherit; font:inherit; font-weight:700; padding-right:18px; }
        @media(min-width:1025px) {
          .owner-page.owner-page .claims-page > .history-filters.claims-filters-bar.owner-profile-toolbar-host,
          .manager-page.manager-page .claims-page > .history-filters.claims-filters-bar.manager-profile-toolbar-host {
            box-sizing:border-box !important;
            min-height:50px !important;
            padding-top:8px !important;
          }
        }
        .claims-summary { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
        .claims-summary article,.claims-card { border:1px solid #d5d7db; border-radius:4px; background:#fff; }
        .claims-summary article { display:grid; gap:7px; min-width:0; border:1px solid #dde1e6; border-left:4px solid #d97706; border-radius:6px; background:#fff; padding:14px 16px; box-shadow:0 1px 3px rgba(17,24,39,.06); }
        .claims-summary article.returned { border-left-color:#2563eb; }
        .claims-summary article.refunded { border-left-color:#16a34a; }
        .claims-summary span,.claims-list-heading>div>span { color:#667085; font-size:13px; }
        .claims-summary span { font-size:.78rem; font-weight:800; }
        .claims-summary strong { color:#111827; font-size:1.1rem; font-weight:900; line-height:1.15; }
        .claims-list-heading { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:14px 16px; border-bottom:1px solid #d5d7db; }
        .claims-card h2,.claims-list-heading h2 { margin:0; font-size:17px; }
        .claims-list-heading>div:first-child { display:grid; gap:4px; }
        .claims-message { color:#24633b; font-size:13px; }
        .claims-update-button { min-height:38px; padding:8px 14px; border:0; border-radius:4px; background:#20242a; color:#fff; font-weight:600; cursor:pointer; }
        .claims-page button:disabled { opacity:.55; cursor:wait; }
        .claims-list-filters { display:flex; align-items:center; justify-content:flex-end; gap:10px; min-width:0; margin-left:auto; }
        .claims-list-filters .add-claim-button { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:38px; white-space:nowrap; }
        .claims-list-filters .search-field { display:flex; align-items:center; gap:9px; box-sizing:border-box; width:320px; min-width:220px; height:38px; padding:0 12px; border:1px solid #d8dde3; border-radius:6px; background:#fff; color:#667085; }
        .claims-list-filters .search-field svg { width:18px; height:18px; flex:0 0 18px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
        .claims-list-filters .search-field input { width:100%; min-width:0; height:100%; padding:0; border:0; outline:0; background:transparent; color:#20242a; font:inherit; }
        .claims-list-filters .search-field input::placeholder { color:#667085; }
        .claims-actions input,.claims-actions select { min-width:0; height:38px; padding:7px 10px; border:1px solid #b9bdc4; border-radius:3px; background:#fff; color:#20242a; font:inherit; }
        .claims-table-wrap { width:100%; overflow:auto; }
        .claims-table { width:100%; min-width:1050px; border-collapse:collapse; text-align:left; }
        .claims-table th { padding:11px 12px; background:#fff1f3; color:#c8102e; font-size:13px; white-space:nowrap; }
        .claims-table td { padding:11px 12px; border-top:1px solid #e1e3e6; vertical-align:middle; font-size:13px; }
        .owner-page .claims-pagination,.manager-page .claims-pagination { min-height:0!important; display:flex!important; align-items:center!important; justify-content:space-between!important; gap:10px!important; padding:10px 12px!important; border-top:0!important; background:#fff!important; flex-wrap:wrap!important; }
        .owner-page .claims-pagination .pager,.owner-page .claims-pagination .table-settings,.manager-page .claims-pagination .pager,.manager-page .claims-pagination .table-settings { min-height:32px!important; display:flex!important; align-items:center!important; gap:8px!important; color:#20242a!important; font-size:.84rem!important; font-weight:400!important; flex-wrap:wrap!important; }
        .owner-page .claims-pagination .pager button,.manager-page .claims-pagination .pager button { min-width:60px!important; height:38px!important; min-height:38px!important; border:1px solid #d8dde3!important; border-radius:6px!important; background:#fff!important; color:#20242a!important; padding:0 8px!important; font:inherit!important; font-size:.76rem!important; font-weight:700!important; cursor:pointer!important; }
        .owner-page .claims-pagination .pager button:disabled,.manager-page .claims-pagination .pager button:disabled { opacity:.55!important; cursor:not-allowed!important; }
        .owner-page .claims-pagination .small-input,.owner-page .claims-pagination .rows-select,.manager-page .claims-pagination .small-input,.manager-page .claims-pagination .rows-select { height:38px!important; min-height:38px!important; box-sizing:border-box!important; border:1px solid #d8dde3!important; border-radius:6px!important; background:#fff!important; color:#20242a!important; padding:0 9px!important; font:inherit!important; font-size:.86rem!important; font-weight:700!important; }
        .owner-page .claims-pagination .small-input,.manager-page .claims-pagination .small-input { width:50px!important; min-width:50px!important; text-align:center!important; }
        .owner-page .claims-pagination .rows-select,.manager-page .claims-pagination .rows-select { width:56px!important; min-width:56px!important; max-width:56px!important; }
        .claims-table .return-record-row { cursor:pointer; }.claims-table .return-record-row:hover,.claims-table .return-record-row:focus { background:#e5e7eb; outline:none; }
        .claims-table small { display:block; margin-top:4px; color:#68707a; }
        .claim-status { display:inline-flex; align-items:center; min-height:26px; box-sizing:border-box; border:1px solid #d1d5db; border-radius:4px; padding:0 10px; background:#f3f4f6; color:#374151; font-family:Arial,Helvetica,sans-serif; font-size:.76rem; font-weight:600; text-transform:capitalize; white-space:nowrap; }
        .owner-page.owner-page.owner-page .claims-page .claim-status,.manager-page.manager-page.manager-page .claims-page .claim-status { min-height:22px!important; box-sizing:border-box!important; border-width:1px!important; border-radius:2px!important; padding:0 7px!important; font-family:Arial,Helvetica,sans-serif!important; font-size:.76rem!important; font-weight:600!important; }
        .status-pending { border-color:#FDBA74; background:#FFEDD5; color:#C2410C; }
        .status-returned { border-color:#93C5FD; background:#DBEAFE; color:#1D4ED8; }
        .status-refunded,.status-replaced { border-color:#86EFAC; background:#DCFCE7; color:#15803D; }
        .status-completed { border-color:#86EFAC; background:#DCFCE7; color:#15803D; }
        .status-rejected { border-color:#FCA5A5; background:#FEE2E2; color:#B91C1C; }
        .status-in_progress { border-color:#C4B5FD; background:#EDE9FE; color:#6D28D9; }
        .status-ready_to_complete { border-color:#B8D4F5; background:#EAF3FF; color:#174F8A; }
        .claims-actions { min-width:235px; }.claims-actions select,.claims-actions input { display:block; width:100%; margin:0 0 6px; }
        .claims-update-button { min-height:32px; width:100%; padding:6px 10px; }
        .claims-terminal { color:#79808a; }
        @media(max-width:850px) { .claims-list-heading { align-items:flex-start; flex-direction:column; }.claims-list-filters { width:100%; margin-left:0; }.claims-list-filters .search-field { flex:1 1 220px; width:auto; } }
        @media(max-width:520px) { .claims-list-filters { align-items:stretch; flex-direction:column; }.claims-list-filters .add-claim-button,.claims-list-filters .search-field { width:100%; } }
        @media(max-width:760px) { .claims-summary { grid-template-columns:1fr; } }
        @media(max-width:760px) { .claims-filters { width:100% !important; flex-wrap:wrap !important; }.claims-filters .date-picker,.claims-filters .date-control,.claims-filters .filter-control { width:100% !important; max-width:100% !important; }.claims-filters .filter-control { flex:1 1 100% !important; } }
      `;
      document.head.appendChild(style);
    }
  });
})();
