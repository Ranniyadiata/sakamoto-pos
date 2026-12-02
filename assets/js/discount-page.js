(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;

    let discounts = [];
    let stores = [];
    let selectedDiscounts = new Set();
    let editingDiscount = null;
    let discountCurrentPage = 1;
    let discountRowsPerPage = 10;
    let discountPageIds = [];

    addStyles();
    page.innerHTML = `
      <section class="discount-page po-page" aria-label="Discounts">
        <div class="page-toolbar discount-filters-bar">
          <div class="page-title" aria-hidden="true"></div>
        </div>

        <section class="panel table-panel" aria-label="Discount table">
          <div class="panel-header table-header">
            <div class="table-title-group">
              <h2>Discount List</h2>
              <div class="table-count" data-discount-count>0 discounts</div>
            </div>
            <div class="table-header-actions discount-actions">
              <button class="primary-button system-add-button add-po-button add-discount-button" type="button">
                <svg viewBox="0 0 24 24"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>
                Add Discount
              </button>
              <label class="search-field" for="discount-search">
                <svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="discount-search" type="search" placeholder="Search discounts">
              </label>
              <button class="danger-button delete-selected-discounts-button" type="button" hidden>Delete</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="discount-table">
              <thead>
                <tr>
                  <th><input class="select-all" type="checkbox" aria-label="Select all discounts"></th>
                  <th>Discount Name</th>
                  <th>Value</th>
                  <th>Branches</th>
                  <th>Restricted Access</th>
                </tr>
              </thead>
              <tbody><tr class="empty-row"><td colspan="5"><strong>Loading discounts...</strong></td></tr></tbody>
            </table>
          </div>
          <div class="table-footer" data-pagination="manual" data-discount-pagination>
            <div class="pager">
              <button class="previous-page" type="button" aria-label="Previous page">Previous</button>
              <button class="next-page" type="button" aria-label="Next page">Next</button>
              <span>Page:</span>
              <input class="small-input page-input" type="text" inputmode="numeric" value="1" aria-label="Current page">
              <span data-page-total>of 1</span>
            </div>
            <div class="table-settings">
              <span>Rows per page:</span>
              <select class="rows-select" aria-label="Rows per page">
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </div>
          </div>
        </section>

        <div class="modal-overlay" data-discount-modal hidden aria-hidden="true">
          <section class="discount-modal" role="dialog" aria-modal="true" aria-label="Discount form">
            <div class="modal-header modal-details-topbar">
              <button class="modal-back-button cancel-discount-button" type="button"><span aria-hidden="true">&lsaquo;</span> All discounts</button>
              <button class="modal-save-button save-discount-button" type="button">Save Discount</button>
            </div>

            <div class="modal-details-main">
              <div class="discount-title">
                <h2>Add Discount</h2>
                <span>Set value, access, and branch availability.</span>
              </div>

              <div class="modal-form">
              <section class="modal-section">
                <h3>Discount Details</h3>
                <div class="field">
                  <label for="discount-name">Discount Name</label>
                  <input id="discount-name" type="text" autocomplete="off">
                </div>
                <div class="field">
                  <span class="field-label">Discount Type</span>
                  <div class="segmented-control" role="radiogroup" aria-label="Discount Type">
                    <label class="segment-option active" data-discount-type-option role="radio" aria-checked="true" tabindex="0">
                      <input type="radio" name="discount-type" value="percentage" checked>
                      <span>Percentage</span>
                    </label>
                    <label class="segment-option" data-discount-type-option role="radio" aria-checked="false" tabindex="0">
                      <input type="radio" name="discount-type" value="amount">
                      <span>Fixed Amount</span>
                    </label>
                  </div>
                </div>
                <div class="field">
                  <label for="discount-value">Value</label>
                  <input id="discount-value" type="number" min="0" max="100" step="0.01">
                </div>
              </section>

              <section class="modal-section modal-section-wide">
                <h3>Branch Selection</h3>
                <div class="store-dropdown" data-store-dropdown>
                  <button class="store-dropdown-button" type="button" data-store-dropdown-button aria-expanded="false">
                    <span data-store-summary>All Branches</span>
                    <span aria-hidden="true">&#9662;</span>
                  </button>
                  <div class="store-dropdown-panel" data-store-dropdown-panel>
                    <input class="store-search-input" type="search" data-store-search placeholder="Search branch" aria-label="Search branch">
                    <div class="store-selection-list" data-store-list>
                      <label class="store-option store-all-option">
                        <input type="checkbox" data-all-stores checked>
                        <span>All Branches</span>
                      </label>
                    </div>
                  </div>
                </div>
              </section>

              <section class="modal-section">
                <div class="toggle-row">
                  <span>Restricted Access</span>
                  <label class="switch">
                    <input id="restricted-access" type="checkbox">
                    <span class="slider"></span>
                  </label>
                </div>
              </section>
              <div class="form-message" data-discount-message role="status" aria-live="polite"></div>
              </div>
            </div>
          </section>
        </div>
      </section>`;

    const modal = page.querySelector("[data-discount-modal]");
    const tableBody = page.querySelector(".discount-table tbody");
    const countTarget = page.querySelector("[data-discount-count]");
    const searchInput = page.querySelector("#discount-search");
    const selectAll = page.querySelector(".select-all");
    const deleteButton = page.querySelector(".delete-selected-discounts-button");
    const pagination = page.querySelector("[data-discount-pagination]");
    const previousButton = pagination && pagination.querySelector(".previous-page");
    const nextButton = pagination && pagination.querySelector(".next-page");
    const pageInput = pagination && pagination.querySelector(".page-input");
    const pageTotal = pagination && pagination.querySelector("[data-page-total]");
    const rowsSelect = pagination && pagination.querySelector(".rows-select");
    const nameInput = page.querySelector("#discount-name");
    const valueInput = page.querySelector("#discount-value");
    const typeOptions = Array.from(page.querySelectorAll("[data-discount-type-option]"));
    const typeInputs = Array.from(page.querySelectorAll('input[name="discount-type"]'));
    const restrictedInput = page.querySelector("#restricted-access");
    const allStoresInput = page.querySelector("[data-all-stores]");
    const storeList = page.querySelector("[data-store-list]");
    const storeDropdown = page.querySelector("[data-store-dropdown]");
    const storeDropdownButton = page.querySelector("[data-store-dropdown-button]");
    const storeSearch = page.querySelector("[data-store-search]");
    const storeSummary = page.querySelector("[data-store-summary]");
    const saveButton = page.querySelector(".save-discount-button");
    const message = page.querySelector("[data-discount-message]");
    page.querySelectorAll(".add-discount-button").forEach((button) => {
      button.addEventListener("click", () => openModal(null));
    });
    page.querySelector(".cancel-discount-button").addEventListener("click", closeModal);
    saveButton.addEventListener("click", saveDiscount);
    deleteButton.addEventListener("click", deleteSelectedDiscounts);
    searchInput.addEventListener("input", () => {
      discountCurrentPage = 1;
      renderDiscounts();
    });
    selectAll.addEventListener("change", toggleVisibleSelection);
    bindDiscountPagination();
    allStoresInput.addEventListener("change", syncBranchSelectionState);
    storeDropdownButton.addEventListener("click", toggleBranchDropdown);
    storeSearch.addEventListener("input", filterBranchOptions);
    document.addEventListener("click", closeBranchDropdownOnOutsideClick);
    typeOptions.forEach((option) => {
      option.addEventListener("click", (event) => {
        event.preventDefault();
        const input = option.querySelector('input[name="discount-type"]');
        if (input) setDiscountType(input.value, true);
      });
      option.addEventListener("keydown", (event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        const input = option.querySelector('input[name="discount-type"]');
        if (input) setDiscountType(input.value, true);
      });
    });
    typeInputs.forEach((input) => input.addEventListener("change", () => setDiscountType(input.value, true)));
    modal.addEventListener("click", (event) => { if (event.target === modal) closeModal(); });
    loadData();

    async function loadData() {
      try {
        const result = await Promise.all([window.SakamotoApi.getDiscounts(), window.SakamotoApi.getStores()]);
        discounts = (result[0].discounts || []).map(normalizeDiscountRow);
        stores = uniqueStoresById(result[1].stores || []);
        renderBranchOptions();
        renderDiscounts();
      } catch (error) {
        tableBody.innerHTML = '<tr class="empty-row"><td colspan="5"><strong>' + escapeHtml(error.message) + '</strong></td></tr>';
        discountCurrentPage = 1;
        updateDiscountPagination(0, 1);
      }
    }

    function renderBranchOptions() {
      storeList.innerHTML = storeAllOptionMarkup() + (branches.length
        ? branches.map((branch) => '<label class="store-option" data-store-row><input type="checkbox" value="' + escapeHtml(branch.id) + '" data-store-option data-store-name="' + escapeHtml(branch.name) + '"><span>' + escapeHtml(branch.name) + '</span></label>').join("")
        : '<span class="store-empty">No branches added yet.</span>');
      storeList.querySelector("[data-all-stores]").addEventListener("change", syncBranchSelectionState);
      storeList.querySelectorAll("[data-store-option]").forEach((checkbox) => {
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) storeList.querySelector("[data-all-stores]").checked = false;
          syncBranchSelectionState();
        });
      });
      syncBranchSelectionState();
    }

    function openModal(discount) {
      editingDiscount = discount || null;
      hideMessage();
      page.querySelector(".discount-title h2").textContent = editingDiscount ? "Edit Discount" : "Add Discount";
      saveButton.textContent = editingDiscount ? "Save Changes" : "Save Discount";
      nameInput.value = editingDiscount ? editingDiscount.name : "";
      valueInput.value = editingDiscount ? editingDiscount.value : "";
      restrictedInput.checked = editingDiscount ? Boolean(editingDiscount.restrictedAccess) : false;
      setDiscountType(editingDiscount ? editingDiscount.discountType : "percentage", false);
      const selectedIds = new Set(discountBranchIds(editingDiscount).map(String));
      currentAllStoresInput().checked = !editingDiscount || isAllStoresDiscount(editingDiscount) || !selectedIds.size;
      storeList.querySelectorAll("[data-store-option]").forEach((checkbox) => {
        checkbox.checked = selectedIds.has(String(checkbox.value));
      });
      syncBranchSelectionState();
      modal.hidden = false;
      modal.setAttribute("aria-hidden", "false");
      modal.classList.add("open");
      const mobileModal = window.matchMedia && window.matchMedia("(max-width: 640px)").matches;
      try {
        nameInput.focus({ preventScroll: mobileModal });
      } catch (error) {
        nameInput.focus();
      }
      if (mobileModal) {
        const modalBody = modal.querySelector(".modal-details-main");
        if (modalBody) {
          modalBody.scrollTop = 0;
          window.setTimeout(function () {
            modalBody.scrollTop = 0;
          }, 0);
        }
      }
    }

    function closeModal() {
      if (window.SakamotoModalFocusManager && typeof window.SakamotoModalFocusManager.beforeHide === "function") {
        window.SakamotoModalFocusManager.beforeHide(modal);
      }
      modal.classList.remove("open");
      modal.hidden = true;
      modal.setAttribute("aria-hidden", "true");
      editingDiscount = null;
    }

    function readForm() {
      const availableAllStores = currentAllStoresInput().checked;
      return {
        name: nameInput.value.trim(),
        discountType: selectedDiscountType(),
        value: Number(valueInput.value || 0),
        restrictedAccess: restrictedInput.checked,
        availableAllStores,
        storeIds: availableAllStores ? [] : Array.from(storeList.querySelectorAll("[data-store-option]:checked")).map((item) => Number(item.value)).filter(Boolean)
      };
    }

    async function saveDiscount() {
      const discount = readForm();
      if (!discount.name) return showMessage("Discount name is required.", true);
      if (discount.value <= 0) return showMessage("Discount value must be greater than 0.", true);
      if (discount.discountType === "percentage" && discount.value > 100) return showMessage("Percentage discount cannot be more than 100%.", true);
      if (!discount.availableAllStores && !discount.storeIds.length) return showMessage("Select at least one branch, or choose available in all branches.", true);

      saveButton.disabled = true;
      saveButton.textContent = "Saving...";
      try {
        if (editingDiscount) await window.SakamotoApi.updateDiscount(editingDiscount.id, discount);
        else await window.SakamotoApi.saveDiscount(discount);
        await loadData();
        showMessage(editingDiscount ? "Discount updated successfully." : "Discount saved successfully.");
      } catch (error) {
        showMessage(error.message, true);
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = editingDiscount ? "Save Changes" : "Save Discount";
      }
    }

    function renderDiscounts() {
      const visible = visibleDiscounts();
      countTarget.textContent = visible.length + " discount" + (visible.length === 1 ? "" : "s");
      const visibleIds = new Set(visible.map((discount) => Number(discount.id)));
      selectedDiscounts = new Set(Array.from(selectedDiscounts).filter((id) => visibleIds.has(Number(id))));
      const totalPages = Math.max(1, Math.ceil(visible.length / discountRowsPerPage));
      discountCurrentPage = Math.min(Math.max(1, discountCurrentPage), totalPages);
      const pageStart = (discountCurrentPage - 1) * discountRowsPerPage;
      const pageRows = visible.slice(pageStart, pageStart + discountRowsPerPage);
      discountPageIds = pageRows.map((discount) => Number(discount.id));
      updateDiscountPagination(visible.length, totalPages);

      if (!discounts.length) {
        discountPageIds = [];
        discountCurrentPage = 1;
        updateDiscountPagination(0, 1);
        tableBody.innerHTML = '<tr class="empty-row"><td colspan="5"><strong>No records yet</strong></td></tr>';
        return updateSelection();
      }
      if (!visible.length) {
        discountPageIds = [];
        discountCurrentPage = 1;
        updateDiscountPagination(0, 1);
        tableBody.innerHTML = '<tr class="empty-row"><td colspan="5"><strong>No matching discounts</strong></td></tr>';
        return updateSelection();
      }
      tableBody.innerHTML = pageRows.map((discount) => {
        const checked = selectedDiscounts.has(Number(discount.id)) ? " checked" : "";
        return '<tr class="' + (checked ? "selected" : "") + '" data-discount-id="' + discount.id + '" tabindex="0">' +
          '<td data-label=""><input class="discount-check" type="checkbox" data-discount-id="' + discount.id + '"' + checked + '></td>' +
          '<td data-label="Discount Name">' + escapeHtml(discount.name) + '</td>' +
          '<td data-label="Value">' + formatDiscountValue(discount) + '</td>' +
          '<td data-label="Branches">' + escapeHtml(branchSummary(discount)) + '</td>' +
          '<td data-label="Restricted Access"><span class="access-pill ' + (discount.restrictedAccess ? "restricted" : "") + '">' + (discount.restrictedAccess ? "Restricted" : "Open") + '</span></td>' +
        "</tr>";
      }).join("");
      tableBody.querySelectorAll(".discount-check").forEach((checkbox) => {
        checkbox.addEventListener("change", () => {
          const id = Number(checkbox.dataset.discountId);
          if (checkbox.checked) selectedDiscounts.add(id);
          else selectedDiscounts.delete(id);
          checkbox.closest("tr").classList.toggle("selected", checkbox.checked);
          updateSelection();
        });
      });
      tableBody.querySelectorAll("tr[data-discount-id]").forEach((row) => {
        row.addEventListener("click", (event) => {
          if (event.target.closest("input, button, a, label")) return;
          openModal(findDiscount(row.dataset.discountId));
        });
      });
      updateSelection();
    }

    function bindDiscountPagination() {
      if (!pagination || !previousButton || !nextButton || !pageInput || !rowsSelect) return;

      previousButton.addEventListener("click", () => {
        if (discountCurrentPage <= 1) return;
        discountCurrentPage -= 1;
        renderDiscounts();
      });

      nextButton.addEventListener("click", () => {
        const totalPages = Number(pagination.dataset.totalPages || 1);
        if (discountCurrentPage >= totalPages) return;
        discountCurrentPage += 1;
        renderDiscounts();
      });

      pageInput.addEventListener("change", () => {
        const totalPages = Number(pagination.dataset.totalPages || 1);
        const nextPage = Number(pageInput.value);
        discountCurrentPage = Number.isFinite(nextPage) ? Math.min(Math.max(1, Math.trunc(nextPage)), totalPages) : 1;
        renderDiscounts();
      });

      pageInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") pageInput.blur();
      });

      rowsSelect.addEventListener("change", () => {
        const nextRows = Number(rowsSelect.value);
        discountRowsPerPage = [10, 25, 50, 100].includes(nextRows) ? nextRows : 10;
        discountCurrentPage = 1;
        renderDiscounts();
      });
    }

    function updateDiscountPagination(totalRows, totalPages) {
      if (!pagination || !previousButton || !nextButton || !pageInput || !pageTotal || !rowsSelect) return;
      const pageCount = Math.max(1, Number(totalPages) || 1);
      pagination.dataset.totalPages = String(pageCount);
      pageInput.value = String(discountCurrentPage);
      pageTotal.textContent = "of " + pageCount;
      rowsSelect.value = String(discountRowsPerPage);
      previousButton.disabled = discountCurrentPage <= 1 || totalRows <= 0;
      nextButton.disabled = discountCurrentPage >= pageCount || totalRows <= 0;
      rowsSelect.disabled = totalRows <= 0;
    }

    function syncBranchSelectionState() {
      const allStores = currentAllStoresInput();
      storeList.classList.toggle("disabled", allStores.checked);
      storeList.querySelectorAll("[data-store-option]").forEach((checkbox) => {
        checkbox.disabled = allStores.checked;
        if (allStores.checked) checkbox.checked = false;
      });
      updateStoreSummary();
    }

    function currentAllStoresInput() {
      return storeList.querySelector("[data-all-stores]") || allStoresInput;
    }

    function storeAllOptionMarkup() {
      return '<label class="store-option store-all-option"><input type="checkbox" data-all-stores checked><span>All Branches</span></label>';
    }

    function updateStoreSummary() {
      const allStores = currentAllStoresInput();
      if (!storeSummary || !allStores) return;
      if (allStores.checked) {
        storeSummary.textContent = "All Branches";
        return;
      }
      const selected = Array.from(storeList.querySelectorAll("[data-store-option]:checked")).map((checkbox) => checkbox.dataset.storeName || checkbox.closest(".store-option")?.textContent.trim() || "").filter(Boolean);
      storeSummary.textContent = selected.length ? selected.join(", ") : "Select branches";
    }

    function toggleBranchDropdown() {
      const isOpen = storeDropdown.classList.toggle("open");
      storeDropdownButton.setAttribute("aria-expanded", String(isOpen));
      if (isOpen) storeSearch.focus();
    }

    function closeBranchDropdownOnOutsideClick(event) {
      if (!storeDropdown.classList.contains("open") || storeDropdown.contains(event.target)) return;
      storeDropdown.classList.remove("open");
      storeDropdownButton.setAttribute("aria-expanded", "false");
    }

    function filterBranchOptions() {
      const query = storeSearch.value.trim().toLowerCase();
      storeList.querySelectorAll("[data-store-row]").forEach((row) => {
        row.hidden = query && !row.textContent.toLowerCase().includes(query);
      });
    }

    function visibleDiscounts() {
      const query = searchInput.value.trim().toLowerCase();
      return discounts.filter((discount) => !query || [discount.name, formatDiscountValue(discount), branchSummary(discount)].join(" ").toLowerCase().includes(query));
    }

    function toggleVisibleSelection() {
      discountPageIds.forEach((id) => selectAll.checked ? selectedDiscounts.add(Number(id)) : selectedDiscounts.delete(Number(id)));
      renderDiscounts();
    }

    async function deleteSelectedDiscounts() {
      const selected = discounts.filter((discount) => selectedDiscounts.has(Number(discount.id)));
      if (!selected.length || !window.confirm(selected.length === 1 ? "Delete the selected discount?" : "Delete the selected discounts?")) return;
      await Promise.all(selected.map((discount) => window.SakamotoApi.deleteDiscount(discount.id)));
      selectedDiscounts = new Set();
      await loadData();
    }

    function updateSelection() {
      const selectedVisible = discountPageIds.filter((id) => selectedDiscounts.has(Number(id))).length;
      deleteButton.hidden = selectedDiscounts.size === 0;
      deleteButton.textContent = selectedDiscounts.size > 1 ? "Delete (" + selectedDiscounts.size + ")" : "Delete";
      selectAll.disabled = discountPageIds.length === 0;
      selectAll.checked = discountPageIds.length > 0 && selectedVisible === discountPageIds.length;
      selectAll.indeterminate = selectedVisible > 0 && selectedVisible < discountPageIds.length;
    }

    function updateValueMode(clearValue) {
      const selectedType = selectedDiscountType();
      valueInput.min = "0";
      valueInput.step = "0.01";
      valueInput.inputMode = "decimal";
      valueInput.setAttribute("aria-label", selectedType === "percentage" ? "Percentage discount value" : "Fixed amount discount value");
      if (selectedType === "percentage") valueInput.max = "100";
      else valueInput.removeAttribute("max");
      if (clearValue !== false) valueInput.value = "";
    }

    function setDiscountType(type, clearValue) {
      const selectedType = type === "amount" ? "amount" : "percentage";
      const changed = selectedDiscountType() !== selectedType;
      typeInputs.forEach((input) => {
        input.checked = input.value === selectedType;
      });
      syncDiscountTypeState();
      updateValueMode(Boolean(clearValue && changed));
    }

    function selectedDiscountType() {
      return typeInputs.find((input) => input.checked)?.value || "percentage";
    }

    function syncDiscountTypeState() {
      const selectedType = selectedDiscountType();
      typeOptions.forEach((option) => {
        const input = option.querySelector('input[name="discount-type"]');
        const active = Boolean(input && input.value === selectedType);
        option.classList.toggle("active", active);
        option.setAttribute("aria-checked", String(active));
        option.tabIndex = 0;
      });
    }

    function findDiscount(id) {
      return discounts.find((discount) => Number(discount.id) === Number(id));
    }

    function branchSummary(discount) {
      if (isAllStoresDiscount(discount)) return "All Branches";
      const ids = discountBranchIds(discount);
      const names = discountBranchNames(discount);
      const seen = new Set();
      const uniqueNames = [];
      ids.forEach((id, index) => {
        const storeId = Number(id);
        if (!Number.isInteger(storeId) || storeId <= 0 || seen.has(storeId)) return;
        seen.add(storeId);
        const name = String(names[index] || "").trim();
        if (name) uniqueNames.push(name);
      });
      if (!uniqueNames.length && names.length) {
        const seenNames = new Set();
        names.forEach((name) => {
          const cleanName = String(name || "").trim();
          const key = cleanName.toLowerCase();
          if (!cleanName || seenNames.has(key)) return;
          seenNames.add(key);
          uniqueNames.push(cleanName);
        });
      }
      if (!uniqueNames.length && discount.storeName && discount.storeName !== "All Branches") {
        const seenBranchNames = new Set();
        String(discount.storeName).split(",").forEach((name) => {
          const cleanName = name.trim();
          const key = cleanName.toLowerCase();
          if (!cleanName || seenBranchNames.has(key)) return;
          seenBranchNames.add(key);
          uniqueNames.push(cleanName);
        });
      }
      return uniqueNames.length ? uniqueNames.join(", ") : "No branches selected";
    }

    function formatDiscountValue(discount) {
      return discount.discountType === "percentage" ? Number(discount.value).toFixed(2).replace(/\.00$/, "") + "%" : "PHP " + Number(discount.value).toFixed(2);
    }

    function normalizeDiscountRow(discount) {
      const storeIds = discountBranchIds(discount);
      const storeNames = discountBranchNames(discount);
      return Object.assign({}, discount, {
        discountType: discount.discountType || discount.discount_type || "percentage",
        restrictedAccess: Boolean(discount.restrictedAccess ?? discount.restricted_access),
        availableAllStores: isAllStoresDiscount(discount),
        storeIds,
        storeNames,
        branches: discountBranches(discount, storeIds, storeNames)
      });
    }

    function isAllStoresDiscount(discount) {
      if (!discount) return true;
      const value = discount.availableAllStores ?? discount.available_all_stores ?? discount.appliesToAllStores ?? discount.applies_to_all_stores;
      return value === true || value === 1 || value === "1" || String(value).toLowerCase() === "true";
    }

    function discountBranchIds(discount) {
      if (!discount) return [];
      const branchIds = Array.isArray(discount.branches) ? discount.branches.map((branch) => branch && branch.id) : [];
      const rawIds = discount.storeIds ?? discount.store_ids ?? branchIds;
      const values = Array.isArray(rawIds) ? rawIds : String(rawIds || "").split(",");
      return Array.from(new Set(values.map(Number).filter((id) => Number.isInteger(id) && id > 0)));
    }

    function discountBranchNames(discount) {
      if (!discount) return [];
      const branchNames = Array.isArray(discount.branches) ? discount.branches.map((branch) => branch && branch.name) : [];
      const rawNames = discount.storeNames ?? discount.store_names ?? branchNames;
      const values = Array.isArray(rawNames) ? rawNames : String(rawNames || "").split("||");
      const seenNames = new Set();
      return values.reduce((items, name) => {
        const cleanName = String(name || "").trim();
        const key = cleanName.toLowerCase();
        if (!cleanName || seenNames.has(key)) return items;
        seenNames.add(key);
        items.push(cleanName);
        return items;
      }, []);
    }

    function discountBranches(discount, storeIds, storeNames) {
      if (Array.isArray(discount?.branches) && discount.branches.length) {
        const seen = new Set();
        return discount.branches.reduce((items, branch) => {
          const id = Number(branch && branch.id);
          const name = String(branch && branch.name || "").trim();
          if (!Number.isInteger(id) || id <= 0 || !name || seen.has(id)) return items;
          seen.add(id);
          items.push({ id, name });
          return items;
        }, []);
      }
      return storeIds.map((id, index) => ({ id, name: storeNames[index] || "" })).filter((branch) => branch.name);
    }

    function uniqueStoresById(items) {
      const seen = new Set();
      return items.reduce((acc, store) => {
        const id = Number(store && store.id);
        const name = String(store && store.name || "").trim();
        if (!Number.isInteger(id) || id <= 0 || !name || seen.has(id)) return acc;
        seen.add(id);
        acc.push({ id, name });
        return acc;
      }, []);
    }

    function showMessage(text, error) {
      message.textContent = text;
      message.classList.toggle("error", Boolean(error));
      message.classList.add("open");
    }

    function hideMessage() {
      message.classList.remove("open", "error");
      message.textContent = "";
    }
  });

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  }

  function addStyles() {
    if (document.querySelector("#discount-page-styles")) return;
    const style = document.createElement("style");
    style.id = "discount-page-styles";
    style.textContent = `
      .discount-page{display:grid;gap:18px;max-width:100%;min-width:0}
      .page-toolbar,.panel-header,.discount-actions,.modal-header,.modal-actions,.discount-header,.toggle-row{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
      .page-toolbar,.panel-header,.modal-header,.toggle-row{justify-content:space-between}
      .page-title h1{margin:0;color:#111827;font-size:1.28rem;font-weight:800}
      .search-field{min-height:42px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:flex;align-items:center;gap:10px;min-width:260px;padding:0 13px;box-sizing:border-box;flex-wrap:nowrap}
      .search-field input{width:210px;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-weight:700;line-height:1.2}
      .primary-button,.secondary-button,.danger-button{min-height:40px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:inline-flex;align-items:center;justify-content:center;gap:9px;cursor:pointer;font:inherit;font-size:.88rem;font-weight:750;padding:0 14px}
      .primary-button{background:#20242a;border-color:#20242a;color:#fff}.danger-button{border-color:#f3c6c6;color:#b42318}
      .panel,.discount-modal{background:#fff;border:1px solid #dde1e6;border-radius:6px;box-shadow:0 1px 3px rgba(17,24,39,.08);min-width:0;max-width:100%;box-sizing:border-box}
      .panel-header{min-height:58px;border-bottom:1px solid #dde1e6;padding:0 18px}.panel-header h2{margin:0;font-size:1rem}
      .table-wrap{width:100%;overflow:auto;max-height:540px}.discount-table{width:100%;min-width:880px;border-collapse:collapse}
      .discount-table th,.discount-table td{border-bottom:1px solid #edf0f3;padding:15px 18px;white-space:nowrap;text-align:left}
      .discount-table th{position:sticky;top:0;background:#fff;color:#4b5563;font-size:.82rem;font-weight:800}.discount-table td{font-size:.92rem;font-weight:650;cursor:pointer}
      .discount-table th:first-child,.discount-table td:first-child{width:44px;text-align:center}.discount-table th:nth-child(3),.discount-table td:nth-child(3){text-align:right}
      .access-pill{display:inline-flex;min-height:26px;align-items:center;border-radius:999px;padding:0 10px;font-size:.78rem;font-weight:800;background:#eef2f6;color:#475569}.access-pill.restricted{background:#fff7db;color:#8a5b00}
      .modal-overlay{position:fixed;inset:0;z-index:100;display:none;align-items:center;justify-content:center;background:rgba(17,24,39,.38);padding:20px}.modal-overlay.open{display:flex}
      .discount-modal{width:min(680px,100%);max-height:min(760px,calc(100vh - 40px));overflow:auto;padding:18px;display:grid;gap:16px}
      .discount-icon{width:40px;height:40px;border-radius:6px;border:1px solid #dde1e6;display:grid;place-items:center;flex:0 0 auto}.discount-title h2{margin:0;font-size:1.05rem}.discount-title span{display:block;margin-top:4px;color:#667085;font-size:.82rem;font-weight:650}
      .modal-form,.modal-section{display:grid;gap:14px}.modal-section{border:1px solid #edf0f3;border-radius:6px;padding:14px}.modal-section h3{margin:0;font-size:.92rem;color:#20242a}
      .field{display:grid;gap:7px}.field label,.field-label{color:#5f6874;font-size:.78rem;font-weight:800}.field input{width:100%;min-height:40px;border:1px solid #d8dde3;border-radius:6px;font:inherit;font-weight:650;padding:0 12px}
      .segmented-control{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;padding:4px;border:1px solid #d8dde3;border-radius:6px;background:#f7f8fa}.segment-option{position:relative;min-height:34px;border-radius:4px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:.88rem;font-weight:800;color:#303846}.segment-option input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}.segment-option span{position:relative;z-index:1;pointer-events:none}.segment-option.active{background:#20242a;color:#fff}.segment-option:focus-visible{outline:2px solid #7da7d9;outline-offset:2px}
      .check-row{display:flex;align-items:center;gap:10px;font-weight:750}.store-dropdown{position:relative;min-width:0}.store-dropdown-button{width:100%;min-height:40px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;font:inherit;font-size:.88rem;font-weight:750;padding:8px 11px;text-align:left}.store-dropdown-button span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.store-dropdown-panel{position:absolute;top:calc(100% + 6px);left:0;right:0;z-index:140;display:none;border:1px solid #d8dde3;border-radius:6px;background:#fff;box-shadow:0 8px 18px rgba(17,24,39,.12);padding:10px}.store-dropdown.open .store-dropdown-panel{display:grid;gap:9px}.store-search-input{width:100%;min-height:38px;border:1px solid #d8dde3;border-radius:5px;padding:0 10px;font:inherit}.store-selection-list{display:grid;gap:7px;max-height:220px;overflow:auto}.store-option{min-height:36px;display:flex;align-items:center;gap:10px;border:0;border-radius:4px;padding:7px 8px;font-size:.88rem;font-weight:700}.store-option:hover{background:#f6f8fa}.store-all-option{border-bottom:1px solid #edf0f3;border-radius:0}.store-empty{color:#667085;font-size:.86rem;font-weight:650}
      .form-message{min-height:38px;border:1px solid #bbf7d0;border-radius:6px;background:#f0fdf4;color:#166534;display:none;align-items:center;padding:9px 12px;font-size:.88rem;font-weight:750}.form-message.open{display:flex}.form-message.error{border-color:#fecaca;background:#fef2f2;color:#991b1b}
      .switch{position:relative;width:42px;height:24px;flex:0 0 auto}.switch input{opacity:0;width:0;height:0}.slider{position:absolute;inset:0;border-radius:999px;background:#c9cdd3;cursor:pointer}.slider:before{content:"";position:absolute;width:18px;height:18px;left:3px;top:3px;border-radius:999px;background:#fff;transition:.18s}.switch input:checked+.slider{background:#20242a}.switch input:checked+.slider:before{transform:translateX(18px)}
      svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      @media(max-width:760px){.page-toolbar,.panel-header,.modal-header,.modal-actions{align-items:stretch;flex-direction:column}.search-field,.search-field input,.primary-button,.secondary-button,.danger-button{width:100%}.discount-modal{padding:16px}.store-dropdown-panel{position:static;margin-top:7px}}
      .owner-page .discount-page,
      .manager-page .discount-page{gap:18px!important;font-family:Arial,Helvetica,sans-serif!important}
      .owner-page .page-toolbar,
      .manager-page .page-toolbar,
      .owner-page .panel-header,
      .manager-page .panel-header,
      .owner-page .discount-actions,
      .manager-page .discount-actions,
      .owner-page .modal-header,
      .manager-page .modal-header,
      .owner-page .modal-actions,
      .manager-page .modal-actions,
      .owner-page .discount-header,
      .manager-page .discount-header,
      .owner-page .toggle-row,
      .manager-page .toggle-row{gap:8px!important}
      .owner-page .page-title h1,
      .manager-page .page-title h1{color:#222!important;font-size:1.15rem!important;font-weight:700!important}
      .owner-page .search-field,
      .manager-page .search-field,
      .owner-page .primary-button,
      .manager-page .primary-button,
      .owner-page .secondary-button,
      .manager-page .secondary-button,
      .owner-page .danger-button,
      .manager-page .danger-button{min-height:34px!important;border-radius:2px!important;box-shadow:none!important;padding:0 10px!important;font-size:.86rem!important;font-weight:600!important;transition:none!important}
      .owner-page .search-field,
      .manager-page .search-field{min-width:260px!important;width:auto!important;max-width:100%!important;min-height:38px!important;height:38px!important;display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;gap:9px!important;padding:0 12px!important;border:1px solid #d8dde3!important;border-radius:6px!important;background:#fff!important;color:#20242a!important;box-shadow:none!important;cursor:text!important;flex:0 1 260px!important;margin:0!important}
      .owner-page .search-field:hover,
      .manager-page .search-field:hover{border-color:#c9d0d8!important;background:#fff!important}
      .owner-page .search-field:focus-within,
      .manager-page .search-field:focus-within{border-color:#555!important;outline:2px solid #ddd!important;outline-offset:2px!important;background:#fff!important}
      .owner-page .search-field svg,
      .manager-page .search-field svg{width:18px!important;height:18px!important;flex:0 0 18px!important;color:#667085!important;stroke:currentColor!important}
      .owner-page .search-field input,
      .manager-page .search-field input{width:200px!important;min-width:0!important;height:36px!important;min-height:0!important;padding:0!important;border:0!important;border-radius:0!important;outline:0!important;background:transparent!important;color:#111827!important;font:inherit!important;font-size:.88rem!important;font-weight:600!important;line-height:1.2!important;box-shadow:none!important}
      .owner-page .secondary-button,
      .manager-page .secondary-button{border:1px solid #bbb!important;background:#f5f5f5!important;color:#222!important}
      .owner-page .primary-button,
      .manager-page .primary-button{border-color:#333!important;background:#333!important;color:#fff!important}
      .owner-page .danger-button,
      .manager-page .danger-button{border-color:#9b1c1c!important;background:#fff!important;color:#9b1c1c!important}
      .owner-page .panel,
      .manager-page .panel,
      .owner-page .discount-modal,
      .manager-page .discount-modal,
      .owner-page .modal-section,
      .manager-page .modal-section,
      .owner-page .store-dropdown-panel,
      .manager-page .store-dropdown-panel{border:1px solid #ccc!important;border-radius:2px!important;box-shadow:none!important;background:#fff!important}
      .owner-page .panel-header,
      .manager-page .panel-header{min-height:0!important;padding:10px 12px!important;border-bottom:1px solid #ddd!important}
      .owner-page .panel-header h2,
      .manager-page .panel-header h2,
      .owner-page .discount-title h2,
      .manager-page .discount-title h2,
      .owner-page .modal-section h3,
      .manager-page .modal-section h3{color:#222!important;font-size:.98rem!important;font-weight:700!important}
      .owner-page .discount-page .table-title-group,
      .manager-page .discount-page .table-title-group{display:grid!important;gap:4px!important;min-width:max-content!important;flex:0 0 auto!important}
      .owner-page .discount-page .table-title-group h2,
      .manager-page .discount-page .table-title-group h2{margin:0!important;color:#111827!important;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;font-size:.95rem!important;font-weight:700!important;letter-spacing:0!important;line-height:1.2!important;white-space:nowrap!important}
      .owner-page .discount-page .table-count,
      .manager-page .discount-page .table-count{color:#717680!important;font-size:.82rem!important;font-weight:600!important;line-height:1.2!important}
      .owner-page .discount-title span,
      .manager-page .discount-title span{color:#555!important;font-size:.82rem!important;font-weight:400!important}
      .owner-page .table-wrap,
      .manager-page .table-wrap{max-height:540px!important;padding-bottom:0!important;scrollbar-width:auto!important}
      .owner-page .discount-table,
      .manager-page .discount-table{min-width:760px!important}
      .owner-page .discount-table th,
      .owner-page .discount-table td,
      .manager-page .discount-table th,
      .manager-page .discount-table td{padding:10px 12px!important;border-bottom:1px solid #ddd!important;font-size:.86rem!important;font-weight:400!important;color:#222!important}
      .owner-page .discount-table th,
      .manager-page .discount-table th{background:#eee!important;font-weight:700!important}
      .owner-page .discount-table tr.selected,
      .manager-page .discount-table tr.selected{background:#f3f3f3!important}
      .owner-page .access-pill,
      .manager-page .access-pill{min-height:22px!important;border-radius:2px!important;padding:0 7px!important;font-size:.76rem!important;font-weight:600!important}
      .owner-page .modal-overlay,
      .manager-page .modal-overlay{background:rgba(0,0,0,.25)!important}
      .owner-page .discount-modal,
      .manager-page .discount-modal{width:min(680px,100%)!important;padding:14px!important;gap:12px!important}
      .owner-page .modal-form,
      .manager-page .modal-form,
      .owner-page .modal-section,
      .manager-page .modal-section{gap:10px!important}
      .owner-page .modal-section,
      .manager-page .modal-section{padding:10px!important}
      .owner-page .discount-icon,
      .manager-page .discount-icon{width:34px!important;height:34px!important;border-radius:2px!important;border-color:#ccc!important}
      .owner-page .field,
      .manager-page .field{gap:5px!important}
      .owner-page .field label,
      .manager-page .field label,
      .owner-page .field-label,
      .manager-page .field-label{color:#333!important;font-size:.82rem!important;font-weight:600!important}
      .owner-page .field input,
      .manager-page .field input,
      .owner-page .store-dropdown-button,
      .manager-page .store-dropdown-button,
      .owner-page .store-search-input,
      .manager-page .store-search-input{min-height:34px!important;border:1px solid #bbb!important;border-radius:2px!important;box-shadow:none!important;padding:6px 8px!important;font-size:.9rem!important;font-weight:400!important;color:#222!important;background:#fff!important}
      .owner-page .field input:focus,
      .manager-page .field input:focus,
      .owner-page .store-search-input:focus,
      .manager-page .store-search-input:focus{border-color:#555!important;outline:1px solid #555!important;box-shadow:none!important}
      .owner-page .segmented-control,
      .manager-page .segmented-control{border:1px solid #bbb!important;border-radius:2px!important;background:#fff!important;padding:3px!important}
      .owner-page .segment-option,
      .manager-page .segment-option{border-radius:2px!important;font-weight:600!important}
      .owner-page .segment-option.active,
      .manager-page .segment-option.active{background:#333!important;color:#fff!important}
      .owner-page .store-dropdown-panel,
      .manager-page .store-dropdown-panel{padding:8px!important}
      .owner-page .store-option,
      .manager-page .store-option{min-height:34px!important;border-radius:2px!important;font-size:.86rem!important;font-weight:400!important;padding:6px 8px!important}
      .owner-page .form-message,
      .manager-page .form-message{min-height:34px!important;border-radius:2px!important;padding:8px 10px!important;font-size:.84rem!important;font-weight:400!important}
      .owner-page .switch,
      .manager-page .switch{width:38px!important;height:20px!important}
      .owner-page .slider,
      .manager-page .slider{border-radius:10px!important;background:#bbb!important;transition:none!important}
      .owner-page .slider:before,
      .manager-page .slider:before{width:16px!important;height:16px!important;left:2px!important;top:2px!important;transition:none!important}
      .owner-page .switch input:checked+.slider,
      .manager-page .switch input:checked+.slider{background:#333!important}
      .owner-page .switch input:checked+.slider:before,
      .manager-page .switch input:checked+.slider:before{transform:translateX(18px)!important}
      @media(max-width:900px){
        .owner-page .page-toolbar,
        .manager-page .page-toolbar{align-items:stretch!important;flex-direction:column!important}
        .owner-page .discount-actions,
        .manager-page .discount-actions{width:100%!important;justify-content:flex-start!important}
        .owner-page .search-field,
        .manager-page .search-field{width:100%!important;min-width:0!important;flex:0 0 auto!important}
        .owner-page .search-field input,
        .manager-page .search-field input{width:100%!important;min-width:0!important;flex:1 1 auto!important}
      }
      @media(min-width:901px){
        .owner-page .discount-page .table-wrap,
        .manager-page .discount-page .table-wrap{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:auto!important}
        .owner-page .discount-page .discount-table,
        .manager-page .discount-page .discount-table{width:100%!important;min-width:100%!important;max-width:none!important;table-layout:auto!important}
      }
      @media(min-width:761px) and (max-width:900px){
        .owner-page .discount-page>.page-toolbar>.add-discount-button,
        .manager-page .discount-page>.page-toolbar>.add-discount-button{display:none!important}
        .owner-page .discount-page .panel-header,
        .manager-page .discount-page .panel-header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:10px!important;padding:8px 12px!important}
        .owner-page .discount-page .discount-actions,
        .manager-page .discount-page .discount-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;flex:1 1 auto!important;flex-wrap:nowrap!important;gap:10px!important;width:auto!important;min-width:0!important;margin-left:auto!important}
        .owner-page .discount-page .discount-actions .add-discount-button,
        .manager-page .discount-page .discount-actions .add-discount-button{display:inline-flex!important;order:1!important;flex:0 0 auto!important;width:auto!important;height:32px!important;min-height:32px!important;max-height:32px!important;padding:0 10px!important;margin:0!important;font-size:.78rem!important;font-weight:400!important;white-space:nowrap!important}
        .owner-page .discount-page .discount-actions .search-field,
        .manager-page .discount-page .discount-actions .search-field{order:2!important;flex:0 1 300px!important;width:min(300px,32vw)!important;min-width:240px!important;max-width:300px!important;height:38px!important;min-height:38px!important;margin:0!important}
        .owner-page .discount-page .discount-actions .delete-selected-discounts-button,
        .manager-page .discount-page .discount-actions .delete-selected-discounts-button{order:3!important;flex:0 0 auto!important}
      }
      .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host,
      .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:12px!important;width:100%!important;padding-top:8px!important}
      .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host>.page-title,
      .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host>.page-title{flex:1 1 auto!important;min-width:0!important}
      .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host>.add-discount-button,
      .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host>.add-discount-button{flex:0 0 auto!important;width:auto!important;white-space:nowrap!important}
      @media(min-width:1025px){
        .owner-page .discount-page .add-discount-button,
        .manager-page .discount-page .add-discount-button{font-weight:400!important}
      }
      .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host>.owner-user-card,
      .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host>.manager-user-card{flex:0 0 auto!important;margin-left:auto!important;margin-right:0!important;margin-bottom:0!important}
      @media(max-width:640px){
        .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host,
        .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host{flex-wrap:wrap!important}
        .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host>.page-title,
        .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host>.page-title{flex:1 1 calc(100% - 58px)!important}
        .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host>.add-discount-button,
        .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host>.add-discount-button{order:3!important;width:100%!important}
        .owner-page .discount-page>.page-toolbar.owner-profile-toolbar-host>.owner-user-card,
        .manager-page .discount-page>.page-toolbar.manager-profile-toolbar-host>.manager-user-card{order:2!important;margin-left:auto!important}
      }
      @media(min-width:1440px){
        .owner-page .discount-page,
        .manager-page .discount-page{width:100%!important}
        .owner-page .discount-table,
        .manager-page .discount-table{min-width:980px!important}
        .owner-page .table-wrap,
        .manager-page .table-wrap{max-height:calc(100vh - 250px)!important}
      }
      @media(max-width:640px){
        .owner-page,
        .manager-page{padding-left:10px!important;padding-right:10px!important}
        .owner-page .panel-header,
        .manager-page .panel-header,
        .owner-page .discount-actions,
        .manager-page .discount-actions,
        .owner-page .modal-header,
        .manager-page .modal-header,
        .owner-page .modal-actions,
        .manager-page .modal-actions{align-items:stretch!important;flex-direction:column!important}
        .owner-page .primary-button,
        .manager-page .primary-button,
        .owner-page .secondary-button,
        .manager-page .secondary-button,
        .owner-page .danger-button,
        .manager-page .danger-button{width:100%!important}
        .owner-page .search-field,
        .manager-page .search-field{height:38px!important;min-height:38px!important;flex:0 0 auto!important}
        .owner-page .search-field input,
        .manager-page .search-field input{height:36px!important;min-height:0!important}
        .owner-page .discount-page .panel-header,
        .manager-page .discount-page .panel-header{gap:12px!important;padding-bottom:12px!important}
        .owner-page .discount-page .table-wrap,
        .manager-page .discount-page .table-wrap{margin-top:10px!important}
        .owner-page .table-wrap,
        .manager-page .table-wrap{overflow:visible!important;max-height:none!important}
        .owner-page .discount-table,
        .owner-page .discount-table thead,
        .owner-page .discount-table tbody,
        .owner-page .discount-table tr,
        .owner-page .discount-table td,
        .manager-page .discount-table,
        .manager-page .discount-table thead,
        .manager-page .discount-table tbody,
        .manager-page .discount-table tr,
        .manager-page .discount-table td{display:block!important;width:100%!important;min-width:0!important}
        .owner-page .discount-table thead,
        .manager-page .discount-table thead{display:none!important}
        .owner-page .discount-table tr,
        .manager-page .discount-table tr{border-bottom:1px solid #ccc!important;padding:8px 0!important}
        .owner-page .discount-table td,
        .manager-page .discount-table td{display:flex!important;align-items:flex-start!important;justify-content:space-between!important;gap:12px!important;padding:7px 10px!important;white-space:normal!important;text-align:right!important}
        .owner-page .discount-table td:before,
        .manager-page .discount-table td:before{content:attr(data-label);flex:0 0 38%;color:#555;font-weight:600;text-align:left}
        .owner-page .discount-table td:first-child,
        .manager-page .discount-table td:first-child{justify-content:flex-start!important;text-align:left!important}
        .owner-page .discount-table td:first-child:before,
        .manager-page .discount-table td:first-child:before,
        .owner-page .empty-row td:before,
        .manager-page .empty-row td:before{content:""!important;display:none!important}
        .owner-page .modal-overlay,
        .manager-page .modal-overlay{align-items:flex-start!important;padding:12px!important}
        .owner-page .discount-modal,
        .manager-page .discount-modal{width:100%!important;max-height:calc(100vh - 24px)!important}
        .owner-page .discount-header,
        .manager-page .discount-header{align-items:flex-start!important}
        .owner-page .segmented-control,
        .manager-page .segmented-control{grid-template-columns:1fr!important}
        .owner-page .store-dropdown-panel,
        .manager-page .store-dropdown-panel{position:static!important;margin-top:7px!important}
      }
      @media(max-width:480px){
        .owner-page .discount-table td,
        .manager-page .discount-table td{flex-direction:column!important;align-items:stretch!important;text-align:left!important}
        .owner-page .discount-table td:before,
        .manager-page .discount-table td:before{flex:0 0 auto!important}
      }
      @media(max-width:640px){
        .owner-page .discount-page,
        .manager-page .discount-page{gap:14px!important}
        .owner-page .discount-page>.page-toolbar>.add-discount-button,
        .manager-page .discount-page>.page-toolbar>.add-discount-button{display:none!important}
        .owner-page .discount-page .panel-header,
        .manager-page .discount-page .panel-header{align-items:stretch!important;flex-direction:column!important;gap:12px!important;padding:12px!important;background:#FFF1F3!important;border-bottom:1px solid #dde1e6!important}
        .owner-page .discount-page .table-title-group,
        .manager-page .discount-page .table-title-group{align-items:start!important;justify-items:start!important;text-align:left!important;width:100%!important;min-width:0!important}
        .owner-page .discount-page .panel-header h2,
        .manager-page .discount-page .panel-header h2{margin:0!important;color:#111827!important;font-size:1rem!important;font-weight:800!important;letter-spacing:0!important;text-align:left!important}
        .owner-page .discount-page .table-count,
        .manager-page .discount-page .table-count{text-align:left!important}
        .owner-page .discount-page .discount-actions,
        .manager-page .discount-page .discount-actions{width:100%!important;margin-left:0!important;display:flex!important;align-items:stretch!important;justify-content:flex-start!important;flex-direction:column!important;gap:10px!important;flex-wrap:wrap!important}
        .owner-page .discount-page .discount-actions .search-field,
        .manager-page .discount-page .discount-actions .search-field{width:100%!important;min-width:0!important;max-width:none!important;flex:1 1 100%!important;order:1!important}
        .owner-page .discount-page .discount-actions .add-discount-button,
        .manager-page .discount-page .discount-actions .add-discount-button{display:inline-flex!important;width:100%!important;order:2!important}
        .owner-page .discount-page .discount-actions .delete-selected-discounts-button,
        .manager-page .discount-page .discount-actions .delete-selected-discounts-button{width:100%!important;order:3!important}
        .owner-page .discount-page .table-wrap,
        .manager-page .discount-page .table-wrap{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:auto!important;max-height:560px!important;margin-top:0!important;padding-bottom:6px!important;scrollbar-width:thin!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-x:contain!important}
        .owner-page .discount-page .discount-table,
        .manager-page .discount-page .discount-table{display:table!important;width:max-content!important;min-width:760px!important;border-collapse:collapse!important;table-layout:auto!important}
        .owner-page .discount-page .discount-table thead,
        .manager-page .discount-page .discount-table thead{display:table-header-group!important}
        .owner-page .discount-page .discount-table tbody,
        .manager-page .discount-page .discount-table tbody{display:table-row-group!important}
        .owner-page .discount-page .discount-table tr,
        .manager-page .discount-page .discount-table tr{display:table-row!important;border-bottom:0!important;padding:0!important}
        .owner-page .discount-page .discount-table th,
        .owner-page .discount-page .discount-table td,
        .manager-page .discount-page .discount-table th,
        .manager-page .discount-page .discount-table td{display:table-cell!important;width:auto!important;min-width:0!important;vertical-align:middle!important;padding:10px 12px!important;border-bottom:1px solid #ddd!important;white-space:nowrap!important;text-align:left!important;font-size:.86rem!important;color:#222!important}
        .owner-page .discount-page .discount-table th,
        .manager-page .discount-page .discount-table th{position:sticky!important;top:0!important;z-index:2!important;background:#FFF1F3!important;color:#4b5563!important;font-weight:800!important}
        .owner-page .discount-page .discount-table td,
        .manager-page .discount-page .discount-table td{font-weight:400!important}
        .owner-page .discount-page .discount-table td:before,
        .manager-page .discount-page .discount-table td:before{content:none!important;display:none!important}
        .owner-page .discount-page .discount-table th:first-child,
        .owner-page .discount-page .discount-table td:first-child,
        .manager-page .discount-page .discount-table th:first-child,
        .manager-page .discount-page .discount-table td:first-child{width:52px!important;text-align:center!important}
        .owner-page .discount-page .discount-table th:nth-child(3),
        .owner-page .discount-page .discount-table td:nth-child(3),
        .owner-page .discount-page .discount-table th:nth-child(n+4),
        .owner-page .discount-page .discount-table td:nth-child(n+4),
        .manager-page .discount-page .discount-table th:nth-child(3),
        .manager-page .discount-page .discount-table td:nth-child(3),
        .manager-page .discount-page .discount-table th:nth-child(n+4),
        .manager-page .discount-page .discount-table td:nth-child(n+4){text-align:center!important}
        .owner-page .discount-page .empty-row td,
        .manager-page .discount-page .empty-row td{text-align:left!important}
        .owner-page .discount-page .table-footer,
        .manager-page .discount-page .table-footer{align-items:stretch!important;flex-direction:column!important;gap:10px 14px!important}
        .owner-page .discount-page :where(.pager,.table-settings),
        .manager-page .discount-page :where(.pager,.table-settings){width:100%!important;justify-content:flex-start!important}
      }
      .owner-page .discount-page .add-discount-button,
      .manager-page .discount-page .add-discount-button{font-weight:400!important}
      .owner-page .discount-page .panel-header .table-title-group{
        align-items:start!important;
        justify-items:start!important;
        margin-left:0!important;
        margin-right:auto!important;
        min-width:0!important;
        text-align:left!important;
        width:100%!important;
      }
      .owner-page .discount-page .panel-header .table-title-group h2,
      .owner-page .discount-page .panel-header .table-count{
        text-align:left!important;
        width:100%!important;
      }
      .owner-page .modal-overlay,
      .manager-page .modal-overlay{
        z-index:15000!important;
        align-items:center!important;
        justify-content:center!important;
        background:rgba(17,24,39,.42)!important;
        padding:24px!important;
      }
      .owner-page .discount-modal,
      .manager-page .discount-modal{
        position:relative!important;
        width:min(760px,calc(100vw - 48px))!important;
        max-height:min(86vh,760px)!important;
        padding:0!important;
        gap:0!important;
        overflow:visible!important;
        border:1px solid #d9dde3!important;
        border-radius:6px!important;
        box-shadow:0 22px 54px rgba(17,24,39,.24)!important;
        background:#fff!important;
      }
      .owner-page .discount-modal .modal-details-topbar,
      .manager-page .discount-modal .modal-details-topbar{
        min-height:58px!important;
        display:flex!important;
        flex-direction:row!important;
        align-items:center!important;
        justify-content:space-between!important;
        gap:16px!important;
        padding:0 24px!important;
        border-bottom:1px solid #e2e5e9!important;
      }
      .owner-page .discount-modal .modal-back-button,
      .owner-page .discount-modal .modal-save-button,
      .manager-page .discount-modal .modal-back-button,
      .manager-page .discount-modal .modal-save-button{
        min-height:38px!important;
        border:0!important;
        background:transparent!important;
        color:#111827!important;
        cursor:pointer!important;
        display:inline-flex!important;
        align-items:center!important;
        justify-content:center!important;
        gap:9px!important;
        width:auto!important;
        font:inherit!important;
        font-size:.9rem!important;
        font-weight:800!important;
        padding:0 2px!important;
        white-space:nowrap!important;
      }
      .owner-page .discount-modal .modal-back-button span,
      .manager-page .discount-modal .modal-back-button span{
        color:#6b7280!important;
        font-size:1.45rem!important;
        font-weight:400!important;
        line-height:1!important;
      }
      .owner-page .discount-modal .modal-save-button,
      .manager-page .discount-modal .modal-save-button{
        letter-spacing:0!important;
        text-transform:uppercase!important;
      }
      .owner-page .discount-modal .modal-save-button:disabled,
      .manager-page .discount-modal .modal-save-button:disabled{
        color:#9ca3af!important;
        cursor:not-allowed!important;
      }
      .owner-page .discount-modal .modal-details-main,
      .manager-page .discount-modal .modal-details-main{
        display:grid!important;
        gap:24px!important;
        max-height:calc(min(86vh,760px) - 59px)!important;
        overflow:auto!important;
        padding:26px 24px 28px!important;
      }
      .owner-page .discount-modal .discount-title h2,
      .manager-page .discount-modal .discount-title h2{
        margin:0!important;
        color:#111827!important;
        font-size:1.8rem!important;
        font-weight:500!important;
        letter-spacing:0!important;
        overflow-wrap:anywhere!important;
      }
      .owner-page .discount-modal .discount-title span,
      .manager-page .discount-modal .discount-title span{
        display:block!important;
        margin-top:8px!important;
        color:#667085!important;
        font-size:.9rem!important;
        font-weight:400!important;
      }
      .owner-page .discount-modal .modal-form,
      .manager-page .discount-modal .modal-form{
        display:grid!important;
        grid-template-columns:1fr!important;
        gap:18px!important;
        padding:0!important;
      }
      .owner-page .discount-modal .modal-section,
      .manager-page .discount-modal .modal-section{
        display:grid!important;
        gap:12px!important;
        align-content:start!important;
        padding:0!important;
        border:0!important;
        border-radius:0!important;
        box-shadow:none!important;
      }
      .owner-page .discount-modal .modal-section-wide,
      .owner-page .discount-modal .form-message,
      .manager-page .discount-modal .modal-section-wide,
      .manager-page .discount-modal .form-message{
        grid-column:1 / -1!important;
      }
      .owner-page .discount-modal .modal-section:has([data-store-dropdown][hidden]),
      .owner-page .discount-modal .modal-section:has([data-store-dropdown][aria-hidden="true"]),
      .manager-page .discount-modal .modal-section:has([data-store-dropdown][hidden]),
      .manager-page .discount-modal .modal-section:has([data-store-dropdown][aria-hidden="true"]){
        display:none!important;
      }
      .owner-page .discount-modal .modal-section h3,
      .manager-page .discount-modal .modal-section h3{
        margin:0!important;
        color:#111827!important;
        font-size:.9rem!important;
        font-weight:800!important;
      }
      .owner-page .discount-modal .field,
      .manager-page .discount-modal .field{
        gap:7px!important;
      }
      .owner-page .discount-modal .field label,
      .owner-page .discount-modal .field-label,
      .manager-page .discount-modal .field label,
      .manager-page .discount-modal .field-label{
        color:#4b5563!important;
        font-size:.86rem!important;
        font-weight:400!important;
      }
      .owner-page .discount-modal .field input,
      .owner-page .discount-modal .store-dropdown-button,
      .owner-page .discount-modal .store-search-input,
      .manager-page .discount-modal .field input,
      .manager-page .discount-modal .store-dropdown-button,
      .manager-page .discount-modal .store-search-input{
        min-height:42px!important;
        border:1px solid #d9dde3!important;
        border-radius:4px!important;
        color:#111827!important;
        font-size:.9rem!important;
        font-weight:400!important;
        padding:8px 12px!important;
      }
      .owner-page .discount-modal .segmented-control,
      .manager-page .discount-modal .segmented-control{
        border:1px solid #d9dde3!important;
        border-radius:4px!important;
        background:#fff!important;
        padding:3px!important;
      }
      .owner-page .discount-modal .segment-option,
      .manager-page .discount-modal .segment-option{
        min-height:36px!important;
        border-radius:3px!important;
        font-size:.88rem!important;
        font-weight:700!important;
      }
      .owner-page .discount-modal .segment-option.active,
      .manager-page .discount-modal .segment-option.active{
        background:#20242a!important;
        color:#fff!important;
      }
      .owner-page .discount-modal .store-dropdown-panel,
      .manager-page .discount-modal .store-dropdown-panel{
        top:calc(100% + 8px)!important;
        z-index:2!important;
        border:1px solid #d9dde3!important;
        border-radius:0!important;
        box-shadow:0 8px 20px rgba(17,24,39,.18)!important;
        padding:0!important;
      }
      .owner-page .discount-modal .store-search-input,
      .manager-page .discount-modal .store-search-input{
        width:calc(100% - 24px)!important;
        margin:12px!important;
      }
      .owner-page .discount-modal .store-selection-list,
      .manager-page .discount-modal .store-selection-list{
        gap:0!important;
        max-height:220px!important;
      }
      .owner-page .discount-modal .store-option,
      .manager-page .discount-modal .store-option{
        min-height:42px!important;
        border-top:1px solid #e2e5e9!important;
        border-radius:0!important;
        padding:0 14px!important;
        color:#20242a!important;
        font-size:.88rem!important;
        font-weight:400!important;
      }
      .owner-page .discount-modal .store-option:hover,
      .manager-page .discount-modal .store-option:hover{
        background:#eeeeee!important;
      }
      .owner-page .discount-modal .toggle-row,
      .manager-page .discount-modal .toggle-row{
        min-height:54px!important;
        border-top:1px solid #e2e5e9!important;
        border-bottom:1px solid #e2e5e9!important;
        justify-content:space-between!important;
        gap:16px!important;
        color:#111827!important;
        font-size:.9rem!important;
        font-weight:400!important;
      }
      @media(max-width:760px){
        .owner-page .modal-overlay,
        .manager-page .modal-overlay{
          align-items:flex-start!important;
          padding:12px!important;
          overflow-y:auto!important;
        }
        .owner-page .discount-modal,
        .manager-page .discount-modal{
          width:calc(100vw - 24px)!important;
          max-height:none!important;
        }
        .owner-page .discount-modal .modal-details-topbar,
        .manager-page .discount-modal .modal-details-topbar{
          min-height:52px!important;
          padding:0 14px!important;
        }
        .owner-page .discount-modal .modal-back-button,
        .owner-page .discount-modal .modal-save-button,
        .manager-page .discount-modal .modal-back-button,
        .manager-page .discount-modal .modal-save-button{
          font-size:.82rem!important;
        }
        .owner-page .discount-modal .modal-details-main,
        .manager-page .discount-modal .modal-details-main{
          max-height:none!important;
          gap:18px!important;
          overflow:visible!important;
          padding:20px 16px 22px!important;
        }
        .owner-page .discount-modal .discount-title h2,
        .manager-page .discount-modal .discount-title h2{
          font-size:1.42rem!important;
        }
        .owner-page .discount-modal .modal-form,
        .manager-page .discount-modal .modal-form{
          grid-template-columns:1fr!important;
          gap:16px!important;
          padding:0!important;
        }
        .owner-page .discount-modal .store-dropdown-panel,
        .manager-page .discount-modal .store-dropdown-panel{
          position:static!important;
          margin-top:8px!important;
        }
      }
      @media(max-width:640px){
        .owner-page .modal-overlay,
        .manager-page .modal-overlay{
          inset:70px 0 0!important;
          align-items:center!important;
          justify-content:center!important;
          padding:12px 18px 20px!important;
          overflow-y:auto!important;
          overflow-x:hidden!important;
        }
        .owner-page .discount-modal,
        .manager-page .discount-modal{
          width:min(100%,360px)!important;
          height:auto!important;
          max-height:calc(100vh - 112px)!important;
          display:grid!important;
          grid-template-rows:auto minmax(0,1fr)!important;
          overflow:hidden!important;
          border-radius:8px!important;
        }
        @supports (height:100dvh){
          .owner-page .discount-modal,
          .manager-page .discount-modal{
            max-height:calc(100dvh - 112px)!important;
          }
        }
        .owner-page .discount-modal .modal-details-topbar,
        .manager-page .discount-modal .modal-details-topbar{
          position:sticky!important;
          top:0!important;
          z-index:5!important;
          min-height:42px!important;
          flex-direction:row!important;
          flex-wrap:nowrap!important;
          align-items:center!important;
          gap:8px!important;
          padding:0 9px!important;
          background:#fff!important;
          border-bottom:1px solid #e5e7eb!important;
        }
        .owner-page .discount-modal .modal-back-button,
        .owner-page .discount-modal .modal-save-button,
        .manager-page .discount-modal .modal-back-button,
        .manager-page .discount-modal .modal-save-button{
          min-height:36px!important;
          max-width:50%!important;
          font-size:.74rem!important;
          padding:0 2px!important;
          overflow:hidden!important;
          text-overflow:ellipsis!important;
        }
        .owner-page .discount-modal .modal-save-button,
        .manager-page .discount-modal .modal-save-button{
          margin-left:auto!important;
        }
        .owner-page .discount-modal .modal-details-main,
        .manager-page .discount-modal .modal-details-main{
          min-height:0!important;
          max-height:calc(100vh - 154px)!important;
          overflow-y:auto!important;
          overflow-x:hidden!important;
          -webkit-overflow-scrolling:touch!important;
          overscroll-behavior:contain!important;
          align-content:start!important;
          gap:9px!important;
          padding:10px 12px 12px!important;
        }
        @supports (height:100dvh){
          .owner-page .discount-modal .modal-details-main,
          .manager-page .discount-modal .modal-details-main{
            max-height:calc(100dvh - 154px)!important;
          }
        }
        .owner-page .discount-modal .discount-title,
        .manager-page .discount-modal .discount-title{
          display:grid!important;
          gap:4px!important;
          margin:0!important;
          padding:0!important;
          height:auto!important;
          min-height:auto!important;
          overflow:visible!important;
        }
        .owner-page .discount-modal .discount-title h2,
        .manager-page .discount-modal .discount-title h2{
          font-size:1.08rem!important;
          line-height:1.2!important;
        }
        .owner-page .discount-modal .discount-title span,
        .manager-page .discount-modal .discount-title span{
          margin-top:0!important;
          font-size:.8rem!important;
          line-height:1.3!important;
        }
        .owner-page .discount-modal .modal-form,
        .manager-page .discount-modal .modal-form{
          gap:9px!important;
        }
        .owner-page .discount-modal .modal-section,
        .manager-page .discount-modal .modal-section{
          gap:7px!important;
        }
        .owner-page .discount-modal .field,
        .manager-page .discount-modal .field{
          gap:5px!important;
        }
        .owner-page .discount-modal .field input,
        .owner-page .discount-modal .store-dropdown-button,
        .owner-page .discount-modal .store-search-input,
        .manager-page .discount-modal .field input,
        .manager-page .discount-modal .store-dropdown-button,
        .manager-page .discount-modal .store-search-input{
          min-height:37px!important;
          font-size:.86rem!important;
        }
        .owner-page .discount-modal .segmented-control,
        .manager-page .discount-modal .segmented-control{
          grid-template-columns:1fr!important;
        }
        .owner-page .discount-modal .segment-option,
        .manager-page .discount-modal .segment-option{
          min-height:31px!important;
          font-size:.82rem!important;
        }
        .owner-page .discount-modal .store-selection-list,
        .manager-page .discount-modal .store-selection-list{
          max-height:180px!important;
        }
        .owner-page .discount-modal .toggle-row,
        .manager-page .discount-modal .toggle-row{
          min-height:44px!important;
          gap:10px!important;
        }
      }
      .owner-page .discount-page,
      .manager-page .discount-page{display:grid!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow:visible!important}
      .owner-page .discount-page>.table-panel,
      .manager-page .discount-page>.table-panel{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important}
      @media(min-width:1025px){
        .owner-page .discount-page .table-header-actions .add-discount-button.primary-button,
        .manager-page .discount-page .table-header-actions .add-discount-button.primary-button{font-weight:400!important}
        .owner-page .discount-page .panel-header.table-header,
        .manager-page .discount-page .panel-header.table-header{
          display:flex!important;
          align-items:center!important;
          justify-content:space-between!important;
          flex-direction:row!important;
          flex-wrap:nowrap!important;
          gap:16px!important;
          min-height:78px!important;
          padding:10px 12px!important;
        }
        .owner-page .discount-page .panel-header.table-header>.table-title-group,
        .manager-page .discount-page .panel-header.table-header>.table-title-group{
          align-self:center!important;
          flex:0 0 auto!important;
          min-width:max-content!important;
        }
        .owner-page .discount-page .panel-header.table-header>.discount-actions,
        .manager-page .discount-page .panel-header.table-header>.discount-actions{
          align-self:center!important;
          display:flex!important;
          align-items:center!important;
          justify-content:flex-end!important;
          flex:1 1 auto!important;
          flex-direction:row!important;
          flex-wrap:nowrap!important;
          gap:10px!important;
          margin-left:auto!important;
          min-width:0!important;
          width:auto!important;
        }
        .owner-page .discount-page .panel-header.table-header>.discount-actions .add-discount-button,
        .manager-page .discount-page .panel-header.table-header>.discount-actions .add-discount-button{
          flex:0 0 auto!important;
          height:32px!important;
          min-height:32px!important;
          margin:0!important;
          white-space:nowrap!important;
          width:auto!important;
        }
        .owner-page .discount-page .panel-header.table-header>.discount-actions .search-field,
        .manager-page .discount-page .panel-header.table-header>.discount-actions .search-field{
          flex:0 1 300px!important;
          height:38px!important;
          min-height:38px!important;
          margin:0!important;
          max-width:300px!important;
          min-width:240px!important;
          width:300px!important;
        }
        .owner-page .discount-page .panel-header.table-header>.discount-actions .search-field input,
        .manager-page .discount-page .panel-header.table-header>.discount-actions .search-field input{
          flex:1 1 auto!important;
          min-width:0!important;
          width:100%!important;
        }
      }
    `;
    document.head.appendChild(style);
  }
})();
