(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;
    injectStyles();

    let stores = [];
    let selectedCustomer = null;

    page.innerHTML = [
      '<section class="point-adjustment-page" aria-label="Point adjustment">',
      '  <div class="page-toolbar"><div class="page-title"><h1>Point Adjustment</h1></div></div>',
      '  <section class="adjustment-grid">',
      '    <form class="form-panel" data-adjustment-form>',
      '      <div class="panel-header"><h2>Point Adjustment</h2></div>',
      '      <div class="form-grid">',
      '        <label class="field full"><span>Customer Search</span><div class="inline-field"><input name="customerSearch" type="search" placeholder="Name, email, phone, or customer code"><button class="secondary-button" type="button" data-search-customer>Search</button></div></label>',
      '        <div class="search-results full" data-customer-results hidden></div>',
      '        <label class="field full"><span>Customer QR Scan</span><div class="inline-field"><input name="customerQr" type="search" placeholder="Scan or paste customer QR"><button class="secondary-button" type="button" data-scan-customer>Lookup</button></div></label>',
      '        <label class="field"><span>Current Points</span><input name="currentPoints" readonly value="0"></label>',
      '        <label class="field"><span>Branch</span><select name="storeId" required><option value="">Select Branch</option></select></label>',
      '        <label class="field"><span>Adjustment Type</span><select name="adjustmentType" required><option value="add">Add Points</option><option value="deduct">Deduct Points</option></select></label>',
      '        <label class="field"><span>Points</span><input name="points" type="number" min="1" step="1" required></label>',
      '        <label class="field full"><span>Reason</span><input name="reason" required placeholder="Service recovery, correction, campaign bonus"></label>',
      '        <label class="field full"><span>Notes</span><textarea name="notes" required></textarea></label>',
      '      </div>',
      '      <div class="selected-customer" data-selected-customer hidden></div>',
      '      <div class="form-actions">',
      '        <span class="form-message" data-adjustment-message hidden></span>',
      '        <button class="secondary-button" type="button" data-cancel-adjustment>Cancel</button>',
      '        <button class="primary-button" type="submit">Save Adjustment</button>',
      '      </div>',
      '    </form>',
      '  </section>',
      '  <section class="table-panel">',
      '    <div class="table-header"><div><h2>Adjustment Audit Log</h2><span class="table-count" data-audit-count></span></div><div class="toolbar-actions"><label class="search-field"><input type="search" data-audit-search placeholder="Search audit log"></label><button class="secondary-button" type="button" data-refresh-audit>Refresh</button></div></div>',
      '    <div class="table-wrap">',
      '      <table class="audit-table">',
      '        <thead><tr><th>Customer</th><th>Previous Points</th><th>New Points</th><th>Adjustment Amount</th><th>Adjustment Type</th><th>Reason</th><th>Notes</th><th>User</th><th>Role</th><th>Branch</th><th>Date</th><th>Time</th></tr></thead>',
      '        <tbody data-audit-rows><tr class="empty-row"><td colspan="12">Loading audit log...</td></tr></tbody>',
      '      </table>',
      '    </div>',
      '  </section>',
      '</section>'
    ].join("");

    const form = page.querySelector("[data-adjustment-form]");
    const message = page.querySelector("[data-adjustment-message]");
    const selectedCustomerTarget = page.querySelector("[data-selected-customer]");
    const resultsTarget = page.querySelector("[data-customer-results]");
    const auditRows = page.querySelector("[data-audit-rows]");
    const auditCount = page.querySelector("[data-audit-count]");
    const auditSearch = page.querySelector("[data-audit-search]");

    page.querySelector("[data-search-customer]").addEventListener("click", searchCustomers);
    page.querySelector("[data-scan-customer]").addEventListener("click", lookupScannedCustomer);
    page.querySelector("[data-cancel-adjustment]").addEventListener("click", resetForm);
    page.querySelector("[data-refresh-audit]").addEventListener("click", loadAudit);
    auditSearch.addEventListener("input", loadAudit);
    resultsTarget.addEventListener("click", function (event) {
      const button = event.target.closest("[data-select-customer]");
      if (!button) return;
      selectCustomer(JSON.parse(button.dataset.selectCustomer));
    });
    form.addEventListener("submit", saveAdjustment);
    form.elements.customerSearch.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        searchCustomers();
      }
    });
    form.elements.customerQr.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        lookupScannedCustomer();
      }
    });

    loadStores();
    loadAudit();

    async function loadStores() {
      try {
        const result = await window.SakamotoApi.getStores();
        stores = uniqueStores(result.stores || []);
        form.elements.storeId.innerHTML = '<option value="">Select Branch</option>' + stores.map(function (store) {
          return '<option value="' + escapeHtml(store.id) + '">' + escapeHtml(store.name) + '</option>';
        }).join("");
        if (stores.length === 1) form.elements.storeId.value = String(stores[0].id);
      } catch (error) {
        form.elements.storeId.innerHTML = '<option value="">Branches unavailable</option>';
      }
    }

    async function searchCustomers() {
      clearMessage();
      const search = form.elements.customerSearch.value.trim();
      if (!search) return showMessage("Enter a customer search term.");
      resultsTarget.hidden = false;
      resultsTarget.innerHTML = '<span>Searching customers...</span>';
      try {
        const result = await window.SakamotoApi.getLoyaltyCustomers({ search: search, limit: 8 });
        const customers = result.customers || [];
        resultsTarget.innerHTML = customers.length ? customers.map(customerOption).join("") : '<span>No matching customers found.</span>';
      } catch (error) {
        resultsTarget.innerHTML = '<span>' + escapeHtml(error.message || "Unable to search customers.") + '</span>';
      }
    }

    async function lookupScannedCustomer() {
      clearMessage();
      const code = form.elements.customerQr.value.trim();
      if (!code) return showMessage("Scan or enter a customer QR code.");
      try {
        const result = await window.SakamotoApi.lookupLoyaltyCustomer({ code: code });
        selectCustomer(result.customer);
      } catch (error) {
        showMessage(error.message || "Customer was not found.");
      }
    }

    function customerOption(customer) {
      const payload = escapeHtml(JSON.stringify(customer));
      const name = customer.fullName || customer.full_name || customer.name || "Customer";
      const code = customer.customerCode || customer.customer_code || customer.customerId || customer.customer_id || "";
      const points = customer.pointsBalance ?? customer.points_balance ?? 0;
      return '<button class="customer-result" type="button" data-select-customer="' + payload + '"><strong>' + escapeHtml(name) + '</strong><span>' + escapeHtml(code) + ' - ' + escapeHtml(formatNumber(points)) + ' pts</span></button>';
    }

    function selectCustomer(customer) {
      selectedCustomer = normalizeCustomer(customer);
      form.elements.currentPoints.value = formatNumber(selectedCustomer.pointsBalance);
      selectedCustomerTarget.hidden = false;
      selectedCustomerTarget.innerHTML = '<strong>' + escapeHtml(selectedCustomer.name) + '</strong><span>' + escapeHtml(selectedCustomer.code) + ' - ' + escapeHtml(formatNumber(selectedCustomer.pointsBalance)) + ' pts</span>';
      resultsTarget.hidden = true;
      resultsTarget.innerHTML = "";
      clearMessage();
    }

    async function saveAdjustment(event) {
      event.preventDefault();
      clearMessage();
      if (!selectedCustomer) return showMessage("Select a customer before saving an adjustment.");
      const payload = {
        customerCode: selectedCustomer.code,
        storeId: form.elements.storeId.value,
        adjustmentType: form.elements.adjustmentType.value,
        points: Math.floor(Number(form.elements.points.value || 0)),
        reason: form.elements.reason.value.trim(),
        notes: form.elements.notes.value.trim()
      };
      if (!payload.storeId) return showMessage("Select a branch.");
      if (payload.points <= 0) return showMessage("Points must be greater than zero.");
      if (!payload.reason) return showMessage("Reason is required.");
      if (!payload.notes) return showMessage("Notes are required.");
      try {
        await window.SakamotoApi.adjustLoyaltyPoints(payload);
        showMessage("Adjustment saved.", "success");
        resetForm(false);
        await loadAudit();
      } catch (error) {
        showMessage(error.message || "Unable to save adjustment.");
      }
    }

    function resetForm(clearNotice) {
      const branch = form.elements.storeId.value;
      form.reset();
      if (Array.from(form.elements.storeId.options).some(function (option) { return option.value === branch; })) form.elements.storeId.value = branch;
      selectedCustomer = null;
      form.elements.currentPoints.value = "0";
      selectedCustomerTarget.hidden = true;
      selectedCustomerTarget.innerHTML = "";
      resultsTarget.hidden = true;
      resultsTarget.innerHTML = "";
      if (clearNotice !== false) clearMessage();
    }

    async function loadAudit() {
      auditRows.innerHTML = '<tr class="empty-row"><td colspan="12">Loading audit log...</td></tr>';
      try {
        const result = await window.SakamotoApi.getLoyaltyAdjustmentAudit({ search: auditSearch.value.trim(), limit: 100 });
        const rows = result.adjustments || [];
        auditCount.textContent = rows.length + " record" + (rows.length === 1 ? "" : "s");
        auditRows.innerHTML = rows.length ? rows.map(auditRow).join("") : '<tr class="empty-row"><td colspan="12">No adjustment records yet.</td></tr>';
      } catch (error) {
        auditCount.textContent = "0 records";
        auditRows.innerHTML = '<tr class="empty-row"><td colspan="12">' + escapeHtml(error.message || "Unable to load audit log.") + '</td></tr>';
      }
    }

    function auditRow(row) {
      const delta = Number(row.adjustmentDelta ?? row.adjustment_delta ?? 0);
      return [
        '<tr>',
        '<td><strong>' + escapeHtml(row.customerName || row.customer_name || row.customer || "") + '</strong><span>' + escapeHtml(row.customerCode || row.customer_code || "") + '</span></td>',
        '<td>' + escapeHtml(formatNumber(row.previousPoints ?? row.previous_points ?? 0)) + '</td>',
        '<td>' + escapeHtml(formatNumber(row.newPoints ?? row.new_points ?? 0)) + '</td>',
        '<td class="' + (delta < 0 ? "debit" : "credit") + '">' + escapeHtml(formatSigned(delta)) + '</td>',
        '<td>' + escapeHtml(formatType(row.adjustmentType || row.adjustment_type)) + '</td>',
        '<td>' + escapeHtml(row.reason || "") + '</td>',
        '<td>' + escapeHtml(row.notes || "") + '</td>',
        '<td>' + escapeHtml(row.userName || row.user_name || "") + '</td>',
        '<td>' + escapeHtml(row.role || "") + '</td>',
        '<td>' + escapeHtml(row.branchName || row.branch_name || row.storeName || row.store_name || "") + '</td>',
        '<td>' + escapeHtml(formatDate(row.createdAt || row.created_at)) + '</td>',
        '<td>' + escapeHtml(formatTime(row.createdAt || row.created_at)) + '</td>',
        '</tr>'
      ].join("");
    }

    function normalizeCustomer(customer) {
      const source = customer || {};
      return {
        code: source.customerCode || source.customer_code || source.customerId || source.customer_id || "",
        name: source.fullName || source.full_name || source.name || "Customer",
        pointsBalance: Number(source.pointsBalance ?? source.points_balance ?? 0)
      };
    }

    function uniqueStores(items) {
      const seen = new Set();
      return items.map(function (store) {
        return { id: Number(store.id), name: String(store.name || "").trim() };
      }).filter(function (store) {
        if (!store.id || !store.name || seen.has(store.id)) return false;
        seen.add(store.id);
        return true;
      });
    }

    function showMessage(text, type) {
      message.textContent = text || "";
      message.className = "form-message" + (type === "success" ? " success" : "");
      message.hidden = !text;
    }

    function clearMessage() {
      showMessage("");
    }

    function formatNumber(value) {
      return new Intl.NumberFormat("en-US").format(Number(value || 0));
    }

    function formatSigned(value) {
      const number = Number(value || 0);
      return (number > 0 ? "+" : "") + formatNumber(number);
    }

    function formatType(value) {
      return String(value || "").toLowerCase() === "deduct" ? "Deduct Points" : "Add Points";
    }

    function formatDate(value) {
      const date = new Date(value);
      if (!value || Number.isNaN(date.getTime())) return "";
      return date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" });
    }

    function formatTime(value) {
      const date = new Date(value);
      if (!value || Number.isNaN(date.getTime())) return "";
      return date.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" });
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }
  });

  function injectStyles() {
    if (document.querySelector("#point-adjustment-page-styles")) return;
    const style = document.createElement("style");
    style.id = "point-adjustment-page-styles";
    style.textContent = [
      '.point-adjustment-page{display:grid;gap:16px;min-width:0;max-width:100%}',
      '.point-adjustment-page .page-toolbar,.point-adjustment-page .toolbar-actions,.point-adjustment-page .table-header,.point-adjustment-page .form-actions,.point-adjustment-page .inline-field{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.point-adjustment-page .page-toolbar,.point-adjustment-page .table-header{justify-content:space-between}.point-adjustment-page h1,.point-adjustment-page h2{margin:0;color:#111827;letter-spacing:0}.point-adjustment-page h1{font-size:1.22rem;font-weight:800}.point-adjustment-page h2{font-size:.98rem;font-weight:800}',
      '.point-adjustment-page .adjustment-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}',
      '.point-adjustment-page .form-panel,.point-adjustment-page .table-panel{min-width:0;overflow:hidden;background:#fff;border:1px solid #d9dee5;border-radius:8px;box-shadow:0 1px 2px rgba(16,24,40,.06)}',
      '.point-adjustment-page .panel-header,.point-adjustment-page .table-header{min-height:58px;border-bottom:1px solid #edf0f3;padding:12px 18px}',
      '.point-adjustment-page .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;padding:18px}.point-adjustment-page .field{display:grid;gap:7px;color:#20242a;font-size:.86rem;font-weight:750}.point-adjustment-page .field.full,.point-adjustment-page .search-results.full{grid-column:1/-1}',
      '.point-adjustment-page .field input,.point-adjustment-page .field select,.point-adjustment-page .field textarea,.point-adjustment-page .search-field{min-height:40px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font:inherit;font-weight:650;padding:0 12px;outline:none}.point-adjustment-page .field textarea{min-height:92px;padding:10px 12px;resize:vertical}',
      '.point-adjustment-page .inline-field{flex-wrap:nowrap}.point-adjustment-page .inline-field input{flex:1 1 auto;min-width:0}.point-adjustment-page .inline-field .secondary-button{flex:0 0 auto}',
      '.point-adjustment-page .primary-button,.point-adjustment-page .secondary-button{min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:inline-flex;align-items:center;justify-content:center;font:inherit;font-size:.88rem;font-weight:750;padding:0 12px;cursor:pointer}.point-adjustment-page .primary-button{background:#20242a;border-color:#20242a;color:#fff}',
      '.point-adjustment-page .form-actions{border-top:1px solid #edf0f3;padding:12px 18px;justify-content:flex-end}.point-adjustment-page .form-message{color:#b42318;font-size:.86rem;font-weight:750}.point-adjustment-page .form-message.success{color:#166534}',
      '.point-adjustment-page .selected-customer{margin:0 18px 18px;border:1px solid #bbf7d0;border-radius:6px;background:#ecfdf3;color:#166534;padding:12px;display:grid;gap:3px;font-weight:750}.point-adjustment-page .selected-customer span{font-size:.84rem}',
      '.point-adjustment-page .search-results{display:grid;gap:8px;padding:0 18px 4px}.point-adjustment-page .customer-result{width:100%;border:1px solid #edf0f3;border-radius:6px;background:#fbfcfd;color:#20242a;cursor:pointer;display:grid;gap:3px;padding:10px 12px;text-align:left;font:inherit}.point-adjustment-page .customer-result strong{font-weight:800}.point-adjustment-page .customer-result span{color:#667085;font-size:.84rem;font-weight:650}',
      '.point-adjustment-page .search-field{justify-content:flex-start;padding:0 12px}.point-adjustment-page .search-field input{width:260px;border:0;outline:0;background:transparent;font:inherit}',
      '.point-adjustment-page .table-count{color:#667085;font-size:.86rem;font-weight:650}.point-adjustment-page .table-wrap{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}.point-adjustment-page .audit-table{width:100%;min-width:1480px;border-collapse:collapse}',
      '.point-adjustment-page th,.point-adjustment-page td{border-bottom:1px solid #edf0f3;padding:14px 18px;text-align:left;vertical-align:middle;white-space:nowrap}.point-adjustment-page th{background:#FFF1F3;color:#475467;font-size:.78rem;font-weight:800}.point-adjustment-page td{color:#111827;font-size:.9rem;font-weight:650}',
      '.point-adjustment-page td strong{display:block}.point-adjustment-page td span{display:block;color:#667085;font-size:.8rem;margin-top:2px}.point-adjustment-page .credit{color:#166534}.point-adjustment-page .debit{color:#b42318}.point-adjustment-page .empty-row td{text-align:center;color:#667085;padding:34px 18px}',
      '@media(max-width:900px){.point-adjustment-page .form-grid{grid-template-columns:1fr}.point-adjustment-page .toolbar-actions,.point-adjustment-page .search-field,.point-adjustment-page .search-field input{width:100%}.point-adjustment-page .inline-field{flex-wrap:wrap}.point-adjustment-page .inline-field .secondary-button{width:100%}.point-adjustment-page .form-actions{align-items:stretch}.point-adjustment-page .form-actions>*{width:100%}}'
    ].join("");
    document.head.appendChild(style);
  }
})();
