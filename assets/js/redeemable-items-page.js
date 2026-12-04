(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;
    injectStyles();

    const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
    const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
    const PLACEHOLDER_IMAGE = "../../../assets/images/reward-placeholder.svg";
    const ASSET_BASE = resolveAssetBase();

    let redeemItems = [];
    let products = [];
    let editingItemId = null;
    let selectedImageFile = null;
    let selectedImageDataUrl = "";
    let currentImageUrl = "";
    let productSearchTimer = null;
    let productSearchSeq = 0;
    let productSearchPage = 1;
    let productSearchTotalPages = 1;
    let selectedProduct = null;

    let _currentPage = 1;
    let _rowsPerPage = 10;
    let _filteredRows = [];

    page.innerHTML = [
      '<section class="redeemable-page" aria-label="Loyalty rewards management">',
      '  <div class="page-toolbar">',
      '    <div class="toolbar-actions redeemable-filter-actions">',
      '      <label class="filter-control" for="redeemable-status-filter"><select id="redeemable-status-filter"><option value="">All Status</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></label>',
      '    </div>',
      '  </div>',
      '  <section class="table-panel">',
      '    <div class="table-header"><div><h2>Loyalty Rewards</h2><span class="table-count" data-redeemable-count></span></div><div class="table-header-actions redeemable-table-actions"><button class="primary-button" type="button" data-open-redeemable-modal>Add Redeemable Item</button><label class="search-field" for="redeemable-search"><input id="redeemable-search" type="search" placeholder="Search rewards"></label></div></div>',
      '    <div class="table-wrap">',
      '      <table class="redeemable-table">',
      '        <thead><tr><th>Reward</th><th>Required Points</th><th>Status</th><th>Actions</th></tr></thead>',
      '        <tbody data-redeemable-rows><tr class="empty-row"><td colspan="4">Loading loyalty rewards...</td></tr></tbody>',
      '      </table>',
      '    </div>',
      '  </section>',
      '  <div class="redeemable-modal-backdrop hidden" data-redeemable-modal aria-hidden="true">',
      '    <section class="redeemable-modal" role="dialog" aria-modal="true" aria-labelledby="redeemable-modal-title">',
      '      <form data-redeemable-form>',
      '        <div class="modal-header">',
      '          <h2 id="redeemable-modal-title" data-modal-title>Add Redeemable Item</h2>',
      '          <button class="secondary-button modal-close" type="button" data-close-redeemable-modal aria-label="Close">x</button>',
      '        </div>',
      '        <div class="modal-body">',
      '          <div class="form-section">',
      '            <label class="field full inventory-field"><span>Inventory Item *</span><div class="inventory-combobox" data-inventory-combobox><input class="inventory-search-input" type="search" data-product-search placeholder="Search product name or barcode" autocomplete="off" aria-label="Search inventory item"><input name="linkedProductId" type="hidden" required><div class="inventory-results" data-product-results hidden></div></div><small>This links the reward to real stock during checkout.</small></label>',
      '            <label class="field full"><span>Reward Display Name *</span><input name="name" type="text" required maxlength="150" placeholder="Name shown on customer dashboard" autocomplete="off"></label>',
      '            <label class="field full"><span>Required Points *</span><input name="requiredPoints" type="number" min="1" step="1" required placeholder="100"></label>',
      '          </div>',
      '          <div class="form-section image-section">',
      '            <div class="field full upload-field">',
      '              <span>Reward Image</span>',
      '              <div class="upload-control">',
      '                <label class="upload-button" for="redeemable-reward-image">Upload Image</label>',
      '                <input id="redeemable-reward-image" name="rewardImage" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp">',
      '                <span class="upload-file-name" data-reward-image-name>No file selected</span>',
      '                <button class="text-button" type="button" data-clear-reward-image hidden>Remove</button>',
      '              </div>',
      '              <small>Required for new rewards. JPG, JPEG, PNG, or WEBP up to 5 MB.</small>',
      '            </div>',
      '            <div class="reward-image-preview" data-reward-image-preview></div>',
      '          </div>',
      '          <div class="form-section status-section">',
      '            <div class="status-toggle-row">',
      '              <span>Status</span>',
      '              <div class="status-toggle-control" aria-label="Reward status">',
      '                <span>Disabled</span>',
      '                <label class="switch">',
      '                  <input name="isAvailable" type="checkbox" checked>',
      '                  <span class="slider"></span>',
      '                </label>',
      '                <span>Enabled</span>',
      '              </div>',
      '            </div>',
      '          </div>',
      '        </div>',
      '        <div class="modal-actions">',
      '          <span class="form-message" data-redeemable-message hidden></span>',
      '          <button class="secondary-button" type="button" data-close-redeemable-modal>Cancel</button>',
      '          <button class="primary-button" type="submit" data-save-redeemable>Save Reward</button>',
      '        </div>',
      '      </form>',
      '    </section>',
      '  </div>',
      '  <div class="redeemable-modal-backdrop hidden" data-delete-redeemable-modal aria-hidden="true">',
      '    <section class="redeemable-modal redeemable-delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-redeemable-title" aria-describedby="delete-redeemable-description">',
      '      <div class="modal-header"><h2 id="delete-redeemable-title">Delete loyalty reward?</h2></div>',
      '      <div class="delete-redeemable-body"><p id="delete-redeemable-description" data-delete-redeemable-description></p><p class="delete-redeemable-error" data-delete-redeemable-error role="alert" hidden></p></div>',
      '      <div class="modal-actions"><button class="secondary-button" type="button" data-cancel-delete-redeemable>Cancel</button><button class="primary-button delete-confirm-button" type="button" data-confirm-delete-redeemable>Delete reward</button></div>',
      '    </section>',
      '  </div>',
      '</section>'
    ].join("");

    alignDesktopProfileToolbar();
    [0, 80, 240, 800].forEach(function (delay) {
      window.setTimeout(alignDesktopProfileToolbar, delay);
    });

    const rowsTarget = page.querySelector("[data-redeemable-rows]");
    const countTarget = page.querySelector("[data-redeemable-count]");
    const searchInput = page.querySelector("#redeemable-search");
    const statusFilter = page.querySelector("#redeemable-status-filter");
    const modal = page.querySelector("[data-redeemable-modal]");
    const deleteModal = page.querySelector("[data-delete-redeemable-modal]");
    const deleteDescription = page.querySelector("[data-delete-redeemable-description]");
    const deleteError = page.querySelector("[data-delete-redeemable-error]");
    const cancelDeleteButton = page.querySelector("[data-cancel-delete-redeemable]");
    const confirmDeleteButton = page.querySelector("[data-confirm-delete-redeemable]");
    const form = page.querySelector("[data-redeemable-form]");
    const message = page.querySelector("[data-redeemable-message]");
    const productSelect = form.elements.linkedProductId;
    const productSearchInput = page.querySelector("[data-product-search]");
    const productResults = page.querySelector("[data-product-results]");
    const productCombo = page.querySelector("[data-inventory-combobox]");
    const productInput = form.elements.name;
    const imageInput = form.elements.rewardImage;
    const imagePreview = page.querySelector("[data-reward-image-preview]");
    const imageName = page.querySelector("[data-reward-image-name]");
    const clearImageButton = page.querySelector("[data-clear-reward-image]");
    const saveButton = page.querySelector("[data-save-redeemable]");
    let pendingDeleteId = null;
    let deleteTrigger = null;

    page.querySelector("[data-open-redeemable-modal]").addEventListener("click", function () {
      openModal();
    });
    page.querySelectorAll("[data-close-redeemable-modal]").forEach(function (button) {
      button.addEventListener("click", closeModal);
    });
    modal.addEventListener("click", function (event) {
      if (event.target === modal) closeModal();
    });
    cancelDeleteButton.addEventListener("click", function () {
      closeDeleteModal(true);
    });
    confirmDeleteButton.addEventListener("click", confirmDelete);
    deleteModal.addEventListener("click", function (event) {
      if (event.target !== deleteModal) return;
      if (confirmDeleteButton.disabled) {
        event.stopPropagation();
        return;
      }
      closeDeleteModal(true);
    });
    deleteModal.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDeleteModal(true);
      }
    });
    form.addEventListener("submit", saveItem);
    searchInput.addEventListener("input", function () {
      _currentPage = 1;
      renderRows();
    });
    statusFilter.addEventListener("change", function () {
      _currentPage = 1;
      renderRows();
    });
    rowsTarget.addEventListener("click", handleTableAction);
    imageInput.addEventListener("change", handleImageSelection);
    clearImageButton.addEventListener("click", clearRewardImage);
    productSearchInput.addEventListener("input", function () {
      const currentValue = productSearchInput.value.trim();
      if (selectedProduct && currentValue === productLabel(selectedProduct)) {
        showSelectedProductOption();
        return;
      }
      selectedProduct = null;
      productSelect.value = "";
      window.clearTimeout(productSearchTimer);
      productSearchTimer = window.setTimeout(function () {
        loadProductOptions({ search: currentValue, page: 1, append: false });
      }, 350);
    });
    productSearchInput.addEventListener("focus", function () {
      openProductPicker();
    });
    productSearchInput.addEventListener("click", function () {
      openProductPicker();
    });
    productResults.addEventListener("mousedown", function (event) {
      event.preventDefault();
    });
    productResults.addEventListener("click", handleProductResultsClick);
    document.addEventListener("click", function (event) {
      if (productCombo.contains(event.target)) return;
      productResults.hidden = true;
    });

    loadData();

    async function loadData() {
      rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="4">Loading loyalty rewards...</td></tr>';
      try {
        const result = await window.SakamotoApi.getRedeemItems();
        redeemItems = result.redeemItems || [];
        renderRows();
        refreshFilterControls();
      } catch (error) {
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="4">' + escapeHtml(error.message || "Unable to load loyalty rewards.") + '</td></tr>';
      }
    }

    function getTotalPages() {
      return Math.max(1, Math.ceil(_filteredRows.length / _rowsPerPage));
    }

    function renderRows() {
      const query = searchInput.value.trim().toLowerCase();
      const status = statusFilter.value;

      _filteredRows = redeemItems.filter(function (item) {
        const enabled = item.isAvailable !== false && item.is_available !== false;
        const text = [item.name, item.itemName, item.rewardName].join(" ").toLowerCase();
        return (!query || text.includes(query)) &&
          (!status || (status === "enabled" ? enabled : !enabled));
      });

      countTarget.textContent = _filteredRows.length + " reward" + (_filteredRows.length === 1 ? "" : "s");

      const totalPages = getTotalPages();
      _currentPage = Math.min(Math.max(1, _currentPage), totalPages);

      if (!_filteredRows.length) {
        rowsTarget.innerHTML = emptyStateMarkup();
        updatePagination();
        return;
      }

      const startIndex = (_currentPage - 1) * _rowsPerPage;
      const endIndex = startIndex + _rowsPerPage;
      const visible = _filteredRows.slice(startIndex, endIndex);

      rowsTarget.innerHTML = visible.map(rowMarkup).join("");

      updatePagination();
    }

    function updatePagination() {
      const tableWrap = page.querySelector(".table-wrap");
      let footer = page.querySelector(".table-footer[data-redeemable-pagination]");

      if (!_filteredRows.length) {
        if (footer) footer.style.display = "none";
        return;
      }

      if (!footer) {
        footer = document.createElement("div");
        footer.className = "table-footer table-pagination";
        footer.setAttribute("data-redeemable-pagination", "true");
        footer.innerHTML = `
          <div class="pager table-pagination-pager">
            <button type="button" class="previous-page table-pagination-button" aria-label="Previous page">Previous</button>
            <button type="button" class="next-page table-pagination-button" aria-label="Next page">Next</button>
            <span>Page:</span>
            <input type="text" inputmode="numeric" min="1" class="small-input page-input" value="1" aria-label="Current page">
            <span data-page-total>of 1</span>
          </div>
          <div class="table-settings table-pagination-size">
            <span>Rows per page:</span>
            <select class="rows-select" aria-label="Rows per page">
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>
        `;
        tableWrap.insertAdjacentElement("afterend", footer);

        const prevBtn = footer.querySelector(".previous-page");
        const nextBtn = footer.querySelector(".next-page");
        const pageInput = footer.querySelector(".page-input");
        const rowsSelect = footer.querySelector(".rows-select");

        rowsSelect.value = String(_rowsPerPage);

        rowsSelect.addEventListener("change", function () {
          _rowsPerPage = Number(rowsSelect.value) || 10;
          _currentPage = 1;
          renderRows();
        });

        prevBtn.addEventListener("click", function () {
          if (_currentPage > 1) {
            _currentPage--;
            renderRows();
          }
        });

        nextBtn.addEventListener("click", function () {
          if (_currentPage < getTotalPages()) {
            _currentPage++;
            renderRows();
          }
        });

        pageInput.addEventListener("change", function () {
          const totalPages = getTotalPages();
          const requested = Number(pageInput.value) || 1;
          _currentPage = Math.min(Math.max(1, requested), totalPages);
          renderRows();
        });
      }

      const totalPages = getTotalPages();
      _currentPage = Math.min(Math.max(1, _currentPage), totalPages);

      footer.style.display = "";

      footer.dataset.totalPages = String(totalPages);
      footer.querySelector(".page-input").value = String(_currentPage);
      footer.querySelector("[data-page-total]").textContent = "of " + totalPages;

      footer.querySelector(".previous-page").disabled = _currentPage <= 1;
      footer.querySelector(".next-page").disabled = _currentPage >= totalPages;
    }

    function rowMarkup(item) {
      const enabled = item.isAvailable !== false && item.is_available !== false;
      const id = Number(item.id || 0);
      const name = item.name || item.itemName || "Unnamed reward";
      const imageUrl = item.imageUrl || item.image_url || "";
      return [
        '<tr>',
        '<td><div class="reward-cell">' + rewardThumbMarkup(imageUrl) + '<strong>' + escapeHtml(name) + '</strong></div></td>',
        '<td><span class="points-value">' + escapeHtml(formatNumber(item.requiredPoints || item.required_points || 0)) + ' Points</span></td>',
        '<td><span class="status-pill ' + (enabled ? "active" : "inactive") + '">' + (enabled ? "Enabled" : "Disabled") + '</span></td>',
        '<td><div class="row-actions">',
        '<button class="text-button" type="button" data-edit-redeemable="' + id + '">Edit</button>',
        '<button class="text-button danger" type="button" data-delete-redeemable="' + id + '">Delete</button>',
        '</div></td>',
        '</tr>'
      ].join("");
    }

    function rewardThumbMarkup(imageUrl) {
      if (imageUrl) return '<img class="redeemable-thumb" src="' + escapeHtml(displayImageUrl(imageUrl)) + '" alt="">';
      return '<img class="redeemable-thumb empty" src="' + escapeHtml(PLACEHOLDER_IMAGE) + '" alt="">';
    }

    function emptyStateMarkup() {
      return [
        '<tr class="empty-row">',
        '<td colspan="4">',
        '<div class="empty-state">',
        '<img class="empty-icon" src="' + escapeHtml(PLACEHOLDER_IMAGE) + '" alt="">',
        '<strong>No loyalty rewards available yet.</strong>',
        '<span>Create your first reward by clicking the "Add Redeemable Item" button.</span>',
        '</div>',
        '</td>',
        '</tr>'
      ].join("");
    }

    function openModal(item) {
      editingItemId = item ? Number(item.id) : null;
      page.querySelector("[data-modal-title]").textContent = editingItemId ? "Edit Redeemable Item" : "Add Redeemable Item";
      message.hidden = true;
      message.textContent = "";
      form.reset();
      selectedImageFile = null;
      selectedImageDataUrl = "";
      currentImageUrl = "";
      form.elements.isAvailable.checked = true;
      productSelect.value = "";
      selectedProduct = null;
      productSearchInput.value = "";
      productResults.hidden = true;
      setImagePreview("", "No file selected");
      if (item) {
        selectLinkedRewardProduct(item);
        productInput.value = item.name || item.itemName || "";
        form.elements.requiredPoints.value = item.requiredPoints || item.required_points || "";
        form.elements.isAvailable.checked = item.isAvailable !== false && item.is_available !== false;
        currentImageUrl = item.imageUrl || item.image_url || "";
        setImagePreview(currentImageUrl, currentImageUrl ? "Current reward image" : "No file selected");
      }
      modal.classList.remove("hidden");
      modal.setAttribute("aria-hidden", "false");
      productResults.hidden = true;
      window.setTimeout(function () {
        const closeButton = modal.querySelector("[data-close-redeemable-modal]");
        if (closeButton) closeButton.focus({ preventScroll: true });
      }, 0);
    }

    function closeModal() {
      editingItemId = null;
      if (window.SakamotoModalFocusManager && typeof window.SakamotoModalFocusManager.beforeHide === "function") {
        window.SakamotoModalFocusManager.beforeHide(modal);
      }
      modal.classList.add("hidden");
      modal.setAttribute("aria-hidden", "true");
      form.reset();
      selectedImageFile = null;
      selectedImageDataUrl = "";
      currentImageUrl = "";
      selectedProduct = null;
      productSearchInput.value = "";
      productResults.hidden = true;
      setImagePreview("", "No file selected");
      message.hidden = true;
      message.textContent = "";
      saveButton.disabled = false;
      saveButton.textContent = "Save Reward";
    }

    async function saveItem(event) {
      event.preventDefault();
      const payload = redeemablePayload();
      if (!payload.name) return showMessage("Reward display name is required.");
      if (!payload.productId && (!editingItemId || payload.isAvailable)) {
        return showMessage("Select an inventory item for this reward.");
      }
      if (payload.requiredPoints <= 0) return showMessage("Required points must be greater than zero.");
      if (!editingItemId && !selectedImageDataUrl && !currentImageUrl) return showMessage("Reward image is required for new rewards.");

      saveButton.disabled = true;
      saveButton.textContent = "Saving...";
      try {
        if (selectedImageDataUrl) {
          const upload = await window.SakamotoApi.uploadRedeemItemImageFile(
            selectedImageFile,
            { imageData: selectedImageDataUrl, fileName: selectedImageFile && selectedImageFile.name }
          );
          payload.imageUrl = upload.imageUrl || upload.image_url || upload.path || "";
          currentImageUrl = payload.imageUrl;
          selectedImageFile = null;
          selectedImageDataUrl = "";
        }
        if (editingItemId) await window.SakamotoApi.updateRedeemItem(editingItemId, payload);
        else await window.SakamotoApi.saveRedeemItem(payload);
        closeModal();
        await loadData();
      } catch (error) {
        showMessage(error.message || "Unable to save reward.");
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save Reward";
      }
    }

    function redeemablePayload() {
      return {
        name: String(productInput.value || "").trim(),
        productId: Number(productSelect.value || 0),
        imageUrl: currentImageUrl || null,
        requiredPoints: Math.floor(Number(form.elements.requiredPoints.value || 0)),
        stockLimit: 0,
        storeId: null,
        isAvailable: form.elements.isAvailable.checked
      };
    }

    function selectLinkedRewardProduct(item) {
      const productId = Number(item && (item.productId || item.product_id || item.linkedProductId || item.linked_product_id) || 0);
      const product = productId ? {
        id: productId,
        name: item.linkedProductName || item.linked_product_name || item.productName || item.product_name || item.name || item.itemName || "Linked inventory item",
        barcode: item.barcode || item.productBarcode || item.product_barcode || "",
        productCode: item.itemCode || item.item_code || item.productCode || item.product_code || "",
        inStock: item.inStock || item.in_stock || null
      } : null;
      selectedProduct = product;
      productSelect.value = product ? String(product.id) : "";
      productSearchInput.value = product ? productLabel(product) : "";
    }

    function openProductPicker() {
      if (selectedProduct && productSearchInput.value.trim() === productLabel(selectedProduct)) {
        showSelectedProductOption();
        return;
      }
      loadProductOptions({ search: productSearchInput.value.trim(), page: 1, append: false });
    }

    function showSelectedProductOption() {
      products = [selectedProduct];
      productSearchPage = 1;
      productSearchTotalPages = 1;
      renderProductResults();
    }

    async function loadProductOptions(options) {
      const settings = options || {};
      const requestSeq = ++productSearchSeq;
      const append = Boolean(settings.append);
      const pageNumber = Math.max(1, Number(settings.page || 1));
      if (!append) {
        products = [];
        productResults.innerHTML = '<div class="inventory-option muted">Searching inventory...</div>';
        productResults.hidden = false;
      }
      try {
        const result = await window.SakamotoApi.getEligibleRedeemProducts({
          search: settings.search || "",
          page: pageNumber,
          pageSize: 20,
          excludeRedeemItemId: editingItemId || 0
        });
        if (requestSeq !== productSearchSeq) return;
        const nextProducts = result.products || result.eligibleProducts || result.eligible_products || [];
        products = append ? products.concat(nextProducts) : nextProducts;
        productSearchPage = Number(result.pagination && result.pagination.page || pageNumber);
        productSearchTotalPages = Number(result.pagination && result.pagination.totalPages || 1);
        renderProductResults();
      } catch (error) {
        if (requestSeq !== productSearchSeq) return;
        productResults.innerHTML = '<div class="inventory-option muted">' + escapeHtml(error.message || "Unable to load inventory items.") + '</div>';
        productResults.hidden = false;
      }
    }

    function renderProductResults() {
      if (!products.length) {
        productResults.innerHTML = '<div class="inventory-option muted">No eligible inventory items found.</div>';
        productResults.hidden = false;
        return;
      }
      productResults.innerHTML = products.map(function (product) {
        return '<button class="inventory-option" type="button" data-product-id="' + Number(product.id || 0) + '">' + escapeHtml(productLabel(product)) + '</button>';
      }).join("") + (productSearchPage < productSearchTotalPages
        ? '<button class="inventory-option load-more" type="button" data-load-more-products>Load more results</button>'
        : "");
      productResults.hidden = false;
    }

    function handleProductResultsClick(event) {
      const loadMore = event.target.closest("[data-load-more-products]");
      if (loadMore) {
        loadProductOptions({ search: productSearchInput.value.trim(), page: productSearchPage + 1, append: true });
        return;
      }
      const option = event.target.closest("[data-product-id]");
      if (!option) return;
      const product = products.find(function (entry) {
        return Number(entry.id) === Number(option.dataset.productId);
      });
      if (!product) return;
      selectedProduct = product;
      productSelect.value = String(product.id);
      productSearchInput.value = productLabel(product);
      productResults.hidden = true;
    }

    function productLabel(product) {
      const name = product.name || "Unnamed item";
      const code = product.barcode || product.productCode || product.product_code || "";
      const stock = product.inStock ?? product.in_stock;
      const stockText = stock === undefined || stock === null ? "" : " - Stock: " + formatNumber(stock);
      return name + (code ? " (" + code + ")" : "") + stockText;
    }

    async function handleTableAction(event) {
      const editButton = event.target.closest("[data-edit-redeemable]");
      const deleteButton = event.target.closest("[data-delete-redeemable]");
      if (editButton) {
        const item = redeemItems.find(function (entry) { return Number(entry.id) === Number(editButton.dataset.editRedeemable); });
        if (item) openModal(item);
        return;
      }
      if (deleteButton) {
        openDeleteModal(deleteButton);
      }
    }

    function openDeleteModal(button) {
      const item = redeemItems.find(function (entry) {
        return Number(entry.id) === Number(button.dataset.deleteRedeemable);
      });
      if (!item) return;
      pendingDeleteId = Number(item.id);
      deleteTrigger = button;
      deleteDescription.textContent = 'Delete "' + (item.name || item.itemName || "Unnamed reward") + '"? This action cannot be undone.';
      deleteError.hidden = true;
      deleteError.textContent = "";
      confirmDeleteButton.disabled = false;
      cancelDeleteButton.disabled = false;
      confirmDeleteButton.textContent = "Delete reward";
      deleteModal.classList.remove("hidden");
      deleteModal.setAttribute("aria-hidden", "false");
      window.setTimeout(function () {
        cancelDeleteButton.focus({ preventScroll: true });
      }, 0);
    }

    function closeDeleteModal(restoreFocus, force) {
      if (confirmDeleteButton.disabled && !force) return;
      if (window.SakamotoModalFocusManager && typeof window.SakamotoModalFocusManager.beforeHide === "function") {
        window.SakamotoModalFocusManager.beforeHide(deleteModal);
      }
      deleteModal.classList.add("hidden");
      deleteModal.setAttribute("aria-hidden", "true");
      pendingDeleteId = null;
      const trigger = deleteTrigger;
      deleteTrigger = null;
      if (restoreFocus && trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
    }

    async function confirmDelete() {
      if (pendingDeleteId === null || confirmDeleteButton.disabled) return;
      confirmDeleteButton.disabled = true;
      cancelDeleteButton.disabled = true;
      confirmDeleteButton.textContent = "Deleting...";
      deleteError.hidden = true;
      deleteError.textContent = "";
      try {
        await window.SakamotoApi.deleteRedeemItem(pendingDeleteId);
        closeDeleteModal(false, true);
        await loadData();
      } catch (error) {
        deleteError.textContent = error.message || "Unable to delete reward.";
        deleteError.hidden = false;
        confirmDeleteButton.disabled = false;
        cancelDeleteButton.disabled = false;
        confirmDeleteButton.textContent = "Delete reward";
        confirmDeleteButton.focus({ preventScroll: true });
      }
    }

    function handleImageSelection() {
      const file = imageInput.files && imageInput.files[0];
      if (!file) return;
      if (!isAllowedImage(file)) {
        imageInput.value = "";
        selectedImageFile = null;
        selectedImageDataUrl = "";
        return showMessage("Upload a JPG, JPEG, PNG, or WEBP image.");
      }
      if (file.size > MAX_IMAGE_SIZE) {
        imageInput.value = "";
        selectedImageFile = null;
        selectedImageDataUrl = "";
        return showMessage("Reward image must be 5 MB or smaller.");
      }
      message.hidden = true;
      message.textContent = "";
      selectedImageFile = file;
      const reader = new FileReader();
      reader.onload = function () {
        selectedImageDataUrl = dataUrlWithMime(String(reader.result || ""), file);
        currentImageUrl = "";
        setImagePreview(selectedImageDataUrl, file.name);
      };
      reader.onerror = function () {
        selectedImageFile = null;
        selectedImageDataUrl = "";
        showMessage("Unable to read the selected image.");
      };
      reader.readAsDataURL(file);
    }

    function clearRewardImage() {
      selectedImageFile = null;
      selectedImageDataUrl = "";
      currentImageUrl = "";
      imageInput.value = "";
      setImagePreview("", "No file selected");
    }

    function setImagePreview(src, label) {
      const imageSrc = String(src || "").trim();
      imageName.textContent = label || "No file selected";
      clearImageButton.hidden = !imageSrc;
      if (imageSrc) {
        imagePreview.classList.add("has-image");
        imagePreview.innerHTML = '<img src="' + escapeHtml(displayImageUrl(imageSrc)) + '" alt="">';
        return;
      }
      imagePreview.classList.remove("has-image");
      imagePreview.innerHTML = '<div class="preview-placeholder"><svg class="placeholder-icon" viewBox="0 0 512 512" fill="currentColor" width="40" height="40" aria-hidden="true"><path d="M448 80c8.8 0 16 7.2 16 16V415.8l-5-6.5-136-176c-4.5-5.9-11.6-9.3-19-9.3s-14.4 3.4-19 9.3L202 340.7l-30.5-42.7C167 291.7 159.8 288 152 288s-15 3.7-19.5 10.1l-80 112L48 416.3l0-.3V96c0-8.8 7.2-16 16-16H448zM64 32C28.7 32 0 60.7 0 96V416c0 35.3 28.7 64 64 64H448c35.3 0 64-28.7 64-64V96c0-35.3-28.7-64-64-64H64zm80 192a48 48 0 1 0 0-96 48 48 0 1 0 0 96z"/></svg><strong>No image uploaded</strong></div>';
    }

    function isAllowedImage(file) {
      const type = String(file.type || "").toLowerCase();
      return IMAGE_TYPES.includes(type) || /\.(jpe?g|png|webp)$/i.test(file.name || "");
    }

    function dataUrlWithMime(dataUrl, file) {
      if (!/^data:[^;]*;base64,/i.test(dataUrl)) return dataUrl;
      const type = String(file.type || mimeFromFilename(file.name) || "").toLowerCase();
      if (!type) return dataUrl;
      return dataUrl.replace(/^data:[^;]*;base64,/i, "data:" + type + ";base64,");
    }

    function mimeFromFilename(name) {
      const lower = String(name || "").toLowerCase();
      if (lower.endsWith(".png")) return "image/png";
      if (lower.endsWith(".webp")) return "image/webp";
      if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
      return "";
    }

    function displayImageUrl(value) {
      const url = String(value || "").trim();
      if (!url || /^data:/i.test(url) || /^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
      return ASSET_BASE && url.charAt(0) === "/" ? ASSET_BASE + url : url;
    }

    function resolveAssetBase() {
      if (window.location.protocol === "file:") return "";
      const hostname = String(window.location.hostname || "");
      const port = String(window.location.port || "");
      const apachePort = !port || port === "80" || port === "8080";
      if (apachePort && /\/capstone\//i.test(window.location.pathname)) {
        const host = backendHost(hostname);
        return host ? window.location.protocol + "//" + host + ":3000" : "";
      }
      return "";
    }

    function backendHost(hostname) {
      return hostname.includes(":") && hostname.charAt(0) !== "[" ? "[" + hostname + "]" : hostname;
    }

    function refreshFilterControls() {
      if (typeof window.SakamotoResizeFilterSelects === "function") {
        window.SakamotoResizeFilterSelects(page);
      }
    }

    function showMessage(text) {
      message.textContent = text;
      message.hidden = false;
    }

    function formatNumber(value) {
      return new Intl.NumberFormat("en-US").format(Number(value || 0));
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }

    function usesOwnerDesktopProfileToolbar() {
      const layout = document.querySelector("[data-owner-layout][data-profile-toolbar-desktop-device='true'], [data-manager-layout][data-profile-toolbar-desktop-device='true']");
      if (!layout) return false;
      const physicalViewportWidth = Math.round(
        ((window.screen && window.screen.width) || window.innerWidth) * (window.devicePixelRatio || 1)
      );
      return Number(navigator.maxTouchPoints || 0) === 0 &&
        physicalViewportWidth >= 1280 &&
        window.innerWidth >= 900;
    }

    function alignDesktopProfileToolbar() {
      if (!usesOwnerDesktopProfileToolbar()) return;
      const toolbar = page.querySelector(".redeemable-page > .page-toolbar");
      const actions = toolbar && toolbar.querySelector(".toolbar-actions");
      const isManager = Boolean(document.querySelector("[data-manager-layout]"));
      const notification = document.querySelector(isManager ? ".manager-notification-shell" : ".owner-notification-shell");
      const profile = document.querySelector(isManager ? ".manager-user-card" : ".owner-user-card");
      if (!toolbar || !actions || !notification || !profile) return;
      if (notification.parentElement !== toolbar) toolbar.appendChild(notification);
      if (profile.parentElement !== toolbar) toolbar.appendChild(profile);
      if (notification.nextElementSibling !== profile) toolbar.insertBefore(notification, profile);
      toolbar.classList.add(isManager ? "manager-profile-toolbar-host" : "owner-profile-toolbar-host");
      toolbar.querySelectorAll(":scope > .owner-profile-toolbar-break, :scope > .manager-profile-toolbar-break, :scope > .tablet-profile-row-break").forEach(function (element) {
        element.remove();
      });
      toolbar.style.setProperty("display", "flex", "important");
      toolbar.style.setProperty("align-items", "center", "important");
      toolbar.style.setProperty("flex-flow", "row nowrap", "important");
      actions.style.setProperty("order", "0", "important");
      actions.style.setProperty("flex", "1 1 auto", "important");
      actions.style.setProperty("width", "auto", "important");
      notification.style.setProperty("order", "0", "important");
      notification.style.setProperty("margin-left", "auto", "important");
      profile.style.setProperty("order", "0", "important");
    }
  });

  function injectStyles() {
    if (document.querySelector("#redeemable-items-page-styles")) return;
    const style = document.createElement("style");
    style.id = "redeemable-items-page-styles";
    style.textContent = [
      '.redeemable-page{display:grid;gap:12px;min-width:0;max-width:100%}',
      '.redeemable-page .page-toolbar,.redeemable-page .toolbar-actions,.redeemable-page .table-header,.redeemable-page .row-actions,.redeemable-page .modal-actions,.redeemable-page .upload-control,.redeemable-page .status-toggle-control{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.redeemable-page .page-toolbar,.redeemable-page .table-header{justify-content:space-between}',
      '.redeemable-page .page-title h1,.redeemable-page h2{margin:0;color:#111827;letter-spacing:0}',
      '.redeemable-page .page-title h1{font-size:1.22rem;font-weight:800}',
      '.redeemable-page h2{font-size:.98rem;font-weight:800}',
      '.redeemable-page .search-field,.redeemable-page .filter-control,.redeemable-page .primary-button,.redeemable-page .secondary-button,.redeemable-page .upload-button{min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;display:inline-flex;align-items:center;justify-content:center;gap:8px;font:inherit;font-size:.88rem;font-weight:750;padding:0 12px}',
      '.redeemable-page .primary-button{background:#20242a;border-color:#20242a;color:#fff;cursor:pointer}',
      '.redeemable-page .primary-button:disabled{opacity:.65;cursor:not-allowed}',
      '.redeemable-page .secondary-button,.redeemable-page .upload-button{cursor:pointer}',
      '.redeemable-page .search-field{justify-content:flex-start;min-width:min(320px,100%)}',
      '.redeemable-page .search-field input,.redeemable-page .filter-control select{width:100%;border:0;outline:0;background:transparent;color:#111827;font:inherit;font-weight:650}',
      '.redeemable-page .table-panel,.redeemable-page .redeemable-modal{min-width:0;overflow:hidden;background:#fff;border:1px solid #d9dee5;border-radius:8px;box-shadow:0 1px 2px rgba(16,24,40,.06)}',
      '.redeemable-page .table-header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex-wrap:nowrap!important;gap:12px!important;min-height:58px;border-bottom:1px solid #edf0f3;padding:12px 18px}',
      '.redeemable-page .table-header>div:first-child{display:grid;gap:3px;flex:1 1 auto!important;min-width:0!important}',
      '.redeemable-page .redeemable-table-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;gap:10px!important;margin-left:auto!important;flex:1 1 460px!important;min-width:0!important;width:auto!important}',
      '.redeemable-page .redeemable-table-actions .primary-button{flex:0 0 auto!important;white-space:nowrap!important}',
      '@media(min-width:1025px){.owner-page .redeemable-page .redeemable-table-actions .primary-button,.manager-page .redeemable-page .redeemable-table-actions .primary-button{font-weight:400!important}}',
      '.redeemable-page .redeemable-table-actions .search-field{flex:0 1 320px!important;width:320px!important;min-width:240px!important;max-width:38vw!important}',
      '.redeemable-page .table-count,.redeemable-page .form-message{color:#667085;font-size:.86rem;font-weight:650}',
      '.redeemable-page .form-message{color:#b42318;margin-right:auto}',
      '.redeemable-page .table-wrap{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}',
      '.redeemable-page .table-footer[data-redeemable-pagination]{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #edf0f3;padding:12px 18px;background:#fff}',
      '.redeemable-page .table-footer[data-redeemable-pagination] .pager,.redeemable-page .table-footer[data-redeemable-pagination] .table-settings{display:flex;align-items:center;gap:10px;flex-wrap:nowrap;margin:0;white-space:nowrap}',
      '.redeemable-page .table-footer[data-redeemable-pagination] .previous-page,.redeemable-page .table-footer[data-redeemable-pagination] .next-page{min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#111827;font:inherit;font-size:.88rem;font-weight:750;padding:0 14px;cursor:pointer}',
      '.redeemable-page .table-footer[data-redeemable-pagination] button:disabled{color:#98a2b3;background:#FFF1F3;cursor:not-allowed}',
      '.redeemable-page .table-footer[data-redeemable-pagination] .small-input{width:58px;min-width:58px;min-height:38px;border:1px solid #d8dde3;border-radius:6px;text-align:center;font:inherit;font-weight:650}',
      '.redeemable-page .table-footer[data-redeemable-pagination] .rows-select{width:92px;min-width:92px;min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;font:inherit;font-weight:650;padding:0 10px}',
      '.redeemable-page .redeemable-table{width:100%;min-width:680px;border-collapse:collapse}',
      '.redeemable-page th,.redeemable-page td{border-bottom:1px solid #edf0f3;padding:14px 18px;text-align:left;vertical-align:middle;white-space:nowrap}',
      '.redeemable-page th{background:#FFF1F3;color:#475467;font-size:.78rem;font-weight:800}',
      '.redeemable-page td{color:#111827;font-size:.9rem;font-weight:650}',
      '.redeemable-page .reward-cell{display:flex;align-items:center;gap:10px;min-width:220px}.redeemable-page .reward-cell strong{min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.redeemable-page .redeemable-thumb{width:42px;height:42px;border:1px solid #e5e7eb;border-radius:8px;background:#FFF1F3;object-fit:cover;flex:0 0 42px}.redeemable-page .redeemable-thumb.empty{background:#fff;object-fit:contain;padding:6px}',
      '.redeemable-page .points-value{font-weight:800;color:#20242a}',
      '.redeemable-page .status-pill{display:inline-flex;align-items:center;min-height:24px;border-radius:999px;padding:0 10px;font-size:.78rem;font-weight:850}.redeemable-page .status-pill.active{background:#dcfce7;color:#166534}.redeemable-page .status-pill.inactive{background:#fee2e2;color:#991b1b}',
      '.redeemable-page .text-button{border:0;background:transparent;color:#20242a;cursor:pointer;font:inherit;font-size:.86rem;font-weight:800;padding:0}.redeemable-page .text-button:hover{text-decoration:underline}.redeemable-page .text-button.danger{color:#b42318}',
      '.redeemable-page .empty-row td{text-align:center;color:#667085;padding:34px 18px}.redeemable-page .empty-state{display:grid;gap:7px;justify-items:center;white-space:normal}.redeemable-page .empty-state strong{color:#111827;font-size:.96rem}.redeemable-page .empty-state span{color:#667085;font-size:.88rem;font-weight:650}.redeemable-page .empty-icon{width:46px;height:46px;border-radius:10px;background:#fff;border:1px solid #e5e7eb;object-fit:contain;padding:6px;box-shadow:0 6px 14px rgba(16,24,40,.08)}',
      '.redeemable-modal-backdrop{position:fixed;inset:0;z-index:60000;display:grid;place-items:center;background:rgba(17,24,39,.42);padding:24px}.redeemable-modal-backdrop.hidden{display:none}',
      '.redeemable-page .redeemable-modal{width:min(560px,100%);max-height:calc(100vh - 48px);overflow:auto}',
      '.redeemable-page .redeemable-delete-modal{width:min(420px,100%);overflow:hidden}',
      '.redeemable-page .delete-redeemable-body{display:grid;gap:8px;padding:18px;background:#fff}',
      '.redeemable-page .delete-redeemable-body p{margin:0;color:#475467;font-size:.92rem;line-height:1.5}',
      '.redeemable-page .delete-redeemable-body .delete-redeemable-error{color:#b42318;font-weight:700}',
      '.redeemable-page .delete-confirm-button{background:#b42318;border-color:#b42318}',
      '.redeemable-page .delete-confirm-button:hover{background:#912018;border-color:#912018}',
      '.redeemable-page .modal-header{min-height:58px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid #edf0f3;padding:12px 18px}',
      '.redeemable-page .modal-close{width:36px;min-width:36px;height:36px;min-height:36px;padding:0}',
      '.redeemable-page .modal-body{display:grid;gap:14px;padding:18px;background:#fbfcfd}',
      '.redeemable-page .form-section{display:grid;gap:14px;border:1px solid #edf0f3;border-radius:8px;background:#fff;padding:14px}',
      '.redeemable-page .field{display:grid;gap:7px;color:#20242a;font-size:.86rem;font-weight:750}.redeemable-page .field.full{grid-column:1/-1}',
      '.redeemable-page .field input,.redeemable-page .field select{width:100%;min-height:40px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font:inherit;font-weight:650;padding:0 12px;outline:none}',
      '.redeemable-page .inventory-combobox{position:relative;width:100%}.redeemable-page .inventory-search-input{padding-right:34px!important}.redeemable-page .inventory-results{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:30;max-height:240px;overflow:auto;border:1px solid #d8dde3;border-radius:6px;background:#fff;box-shadow:0 14px 34px rgba(17,24,39,.14);padding:6px}.redeemable-page .inventory-option{width:100%;min-height:36px;border:0;border-radius:4px;background:#fff;color:#20242a;display:block;text-align:left;font:inherit;font-size:.84rem;font-weight:650;padding:8px 10px;cursor:pointer}.redeemable-page .inventory-option:hover,.redeemable-page .inventory-option:focus{background:#f3f5f7;outline:0}.redeemable-page .inventory-option.muted{color:#667085;cursor:default}.redeemable-page .inventory-option.muted:hover{background:#fff}.redeemable-page .inventory-option.load-more{text-align:center;color:#111827;font-weight:800;border-top:1px solid #edf0f3;margin-top:4px}',
      '.redeemable-page .field small{color:#667085;font-size:.78rem;font-weight:650;line-height:1.4}',
      '.redeemable-page .upload-control{align-items:center}.redeemable-page .upload-control input{position:absolute;inline-size:1px;block-size:1px;opacity:0;pointer-events:none}.redeemable-page .upload-file-name{color:#667085;font-size:.82rem;font-weight:650;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.redeemable-page .reward-image-preview{min-height:176px;border:1px dashed #cfd6df;border-radius:8px;background:#FFF1F3;display:grid;place-items:center;overflow:hidden}.redeemable-page .reward-image-preview.has-image{border-style:solid;background:#fff}.redeemable-page .reward-image-preview img{width:100%;height:100%;max-height:240px;object-fit:cover;display:block}.redeemable-page .preview-placeholder{display:grid;gap:8px;justify-items:center;color:#667085}.redeemable-page .preview-placeholder img{width:62px;height:62px;object-fit:contain;filter:drop-shadow(0 6px 10px rgba(16,24,40,.14))}.redeemable-page .preview-placeholder strong{color:#475467;font-size:.88rem}',
      '.redeemable-page .status-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:16px;color:#20242a;font-size:.9rem;font-weight:800}.redeemable-page .status-toggle-control{color:#667085;font-size:.84rem;font-weight:800}',
      '.redeemable-page .switch{position:relative;width:42px;height:24px;flex:0 0 auto}.redeemable-page .switch input{opacity:0;width:0;height:0}.redeemable-page .slider{position:absolute;inset:0;border-radius:999px;background:#c9cdd3;cursor:pointer;transition:.2s ease}.redeemable-page .slider::before{content:"";position:absolute;width:18px;height:18px;left:3px;top:3px;border-radius:999px;background:#fff;box-shadow:0 1px 3px rgba(17,24,39,.24);transition:.2s ease}.redeemable-page .switch input:checked+.slider{background:#20242a}.redeemable-page .switch input:checked+.slider::before{transform:translateX(18px)}',
      '.redeemable-page .modal-actions{border-top:1px solid #edf0f3;padding:12px 18px;justify-content:flex-end;background:#fff}',
      '.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:12px!important;width:100%!important;padding-top:8px!important}',
      '.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.toolbar-actions,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.toolbar-actions{flex:1 1 auto!important;min-width:0!important;justify-content:flex-start!important}',
      '.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-user-card,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.manager-user-card{flex:0 0 auto!important;margin-left:auto!important;margin-right:0!important;margin-bottom:0!important}',
      'html.sakamoto-owner-desktop-profile-toolbar .owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host{align-items:center!important;display:flex!important;flex-flow:row nowrap!important;justify-content:flex-start!important;width:100%!important}',
      'html.sakamoto-owner-desktop-profile-toolbar .owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.toolbar-actions{align-items:center!important;display:flex!important;flex:1 1 auto!important;flex-wrap:nowrap!important;justify-content:flex-start!important;min-width:0!important;order:0!important;width:auto!important}',
      'html.sakamoto-owner-desktop-profile-toolbar .owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-notification-shell{flex:0 0 auto!important;margin-left:auto!important;order:0!important}',
      'html.sakamoto-owner-desktop-profile-toolbar .owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-user-card{flex:0 0 auto!important;margin-left:0!important;order:0!important}',
      'html.sakamoto-owner-desktop-profile-toolbar .owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host::after{content:none!important;display:none!important}',
      '@media(min-width:761px) and (max-width:1366px) and (orientation:landscape){.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host{align-items:flex-start!important;display:flex!important;flex-flow:row wrap!important;column-gap:12px!important;row-gap:12px!important;width:100%!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-notification-shell,.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-user-card,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.manager-notification-shell,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.manager-user-card{order:1!important;flex:0 0 auto!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-notification-shell,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.manager-notification-shell{margin-left:auto!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-notification-shell+.owner-user-card,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.manager-notification-shell+.manager-user-card{margin-left:0!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host::after,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host::after{content:\"\"!important;display:block!important;flex:0 0 100%!important;height:0!important;order:1!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.toolbar-actions,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.toolbar-actions{order:2!important;flex:1 0 100%!important;width:100%!important;min-width:0!important;display:flex!important;align-items:center!important;justify-content:flex-start!important;flex-wrap:wrap!important;gap:8px!important}.owner-page .redeemable-page .redeemable-filter-actions>.filter-control,.manager-page .redeemable-page .redeemable-filter-actions>.filter-control{flex:0 0 auto!important;width:fit-content!important;min-width:0!important;max-width:100%!important}}',
      '@media(max-width:960px){.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host{flex-wrap:wrap!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.toolbar-actions,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.toolbar-actions{flex:1 1 calc(100% - 58px)!important;min-width:0!important;justify-content:flex-start!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.owner-user-card,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.manager-user-card{margin-left:auto!important}}',
      '@media(max-width:800px){.redeemable-page .toolbar-actions,.redeemable-page .search-field,.redeemable-page .filter-control,.redeemable-page .primary-button,.redeemable-page .secondary-button,.redeemable-page .upload-button{width:100%}.redeemable-page .modal-actions{align-items:stretch}.redeemable-page .modal-actions .form-message{width:100%}.redeemable-page .upload-control{display:grid;grid-template-columns:1fr;align-items:stretch}.redeemable-page .upload-file-name{white-space:normal}.redeemable-page .status-toggle-row{align-items:flex-start;flex-direction:column}.redeemable-page .status-toggle-control{width:100%;justify-content:space-between}.owner-page .redeemable-modal-backdrop,.manager-page .redeemable-modal-backdrop{box-sizing:border-box!important;align-items:center!important;justify-items:center!important;max-height:100dvh!important;overflow:hidden!important;padding:clamp(.75rem,3svw,1rem)!important}.owner-page .redeemable-page .redeemable-modal,.manager-page .redeemable-page .redeemable-modal{box-sizing:border-box!important;width:100%!important;max-width:min(100%,35rem)!important;max-height:calc(100dvh - clamp(1.5rem,6svw,2rem))!important;display:flex!important;flex-direction:column!important;overflow:hidden!important}.owner-page .redeemable-page [data-redeemable-form],.manager-page .redeemable-page [data-redeemable-form]{display:flex!important;flex-direction:column!important;min-height:0!important;max-height:100%!important}.owner-page .redeemable-page .modal-header,.manager-page .redeemable-page .modal-header{flex:0 0 auto!important;display:flex!important;align-items:center!important;justify-content:space-between!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:.75rem!important;min-height:0!important;padding:.875rem 1rem!important}.owner-page .redeemable-page .modal-header h2,.manager-page .redeemable-page .modal-header h2{min-width:0!important;line-height:1.2!important;overflow-wrap:anywhere!important}.owner-page .redeemable-page .modal-close,.manager-page .redeemable-page .modal-close{flex:0 0 auto!important;width:2rem!important;min-width:2rem!important;max-width:2rem!important;height:2rem!important;min-height:2rem!important;padding:0!important;border-radius:.375rem!important}.owner-page .redeemable-page .modal-body,.manager-page .redeemable-page .modal-body{flex:1 1 auto!important;min-height:0!important;overflow-y:auto!important;overflow-x:hidden!important;-webkit-overflow-scrolling:touch!important}.owner-page .redeemable-page .modal-actions,.manager-page .redeemable-page .modal-actions{flex:0 0 auto!important}}',
      '@media(max-width:640px){.owner-page .redeemable-page,.manager-page .redeemable-page{display:grid!important;gap:14px!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow:visible!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host{align-items:center!important;flex-direction:row!important;flex-wrap:wrap!important;gap:10px!important;width:100%!important;padding-top:8px!important}.owner-page .redeemable-page>.page-toolbar.owner-profile-toolbar-host>.toolbar-actions,.manager-page .redeemable-page>.page-toolbar.manager-profile-toolbar-host>.toolbar-actions{order:2!important;flex:1 0 100%!important;width:100%!important;max-width:100%!important;display:grid!important;grid-template-columns:1fr!important;gap:8px!important;align-items:stretch!important;justify-items:stretch!important;margin:0!important}.owner-page .redeemable-page .redeemable-filter-actions .filter-control,.manager-page .redeemable-page .redeemable-filter-actions .filter-control,.owner-page .redeemable-page .redeemable-filter-actions .system-select-control,.manager-page .redeemable-page .redeemable-filter-actions .system-select-control{width:100%!important;max-width:none!important;min-width:0!important;justify-content:space-between!important}.owner-page .redeemable-page .redeemable-filter-actions .system-select-button,.manager-page .redeemable-page .redeemable-filter-actions .system-select-button{width:100%!important;max-width:none!important;justify-content:space-between!important}.owner-page .redeemable-page .table-panel,.manager-page .redeemable-page .table-panel{width:100%!important;max-width:100%!important;min-width:0!important;border:1px solid #dde1e6!important;border-radius:4px!important;background:#fff!important;box-shadow:0 2px 8px rgba(17,24,39,.05)!important;overflow:hidden!important}.owner-page .redeemable-page .table-header,.manager-page .redeemable-page .table-header{min-height:0!important;height:auto!important;display:flex!important;align-items:stretch!important;justify-content:flex-start!important;flex-direction:column!important;flex-wrap:nowrap!important;gap:12px!important;padding:12px!important;border-bottom:1px solid #dde1e6!important;background:#FFF1F3!important}.owner-page .redeemable-page .table-header>div:first-child,.manager-page .redeemable-page .table-header>div:first-child{display:grid!important;gap:4px!important;width:100%!important;max-width:100%!important;min-width:0!important;flex:0 0 auto!important;justify-items:start!important;text-align:left!important}.owner-page .redeemable-page .table-header h2,.manager-page .redeemable-page .table-header h2{margin:0!important;color:#111827!important;font-size:1rem!important;font-weight:800!important;letter-spacing:0!important;text-align:left!important}.owner-page .redeemable-page .table-count,.manager-page .redeemable-page .table-count{display:block!important;color:#717680!important;font-size:.82rem!important;font-weight:650!important;text-align:left!important}.owner-page .redeemable-page .redeemable-table-actions,.manager-page .redeemable-page .redeemable-table-actions{width:100%!important;max-width:100%!important;min-width:0!important;height:auto!important;min-height:0!important;flex:0 0 auto!important;flex-basis:auto!important;margin-left:0!important;display:flex!important;align-items:stretch!important;justify-content:flex-start!important;flex-direction:column!important;gap:10px!important;flex-wrap:nowrap!important}.owner-page .redeemable-page .redeemable-table-actions .search-field,.manager-page .redeemable-page .redeemable-table-actions .search-field{order:1!important;width:100%!important;max-width:none!important;min-width:0!important;flex:0 0 auto!important}.owner-page .redeemable-page .redeemable-table-actions .search-field input,.manager-page .redeemable-page .redeemable-table-actions .search-field input{width:100%!important;min-width:0!important;flex:1 1 auto!important}.owner-page .redeemable-page .redeemable-table-actions .primary-button,.manager-page .redeemable-page .redeemable-table-actions .primary-button{order:2!important;width:100%!important;max-width:none!important;min-height:38px!important;flex:0 0 auto!important}.owner-page .redeemable-page .table-wrap,.manager-page .redeemable-page .table-wrap{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:auto!important;max-height:560px!important;margin-top:0!important;padding-bottom:6px!important;scrollbar-width:thin!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-x:contain!important}.owner-page .redeemable-page .redeemable-table,.manager-page .redeemable-page .redeemable-table{display:table!important;width:max-content!important;min-width:680px!important;border-collapse:collapse!important;table-layout:auto!important}.owner-page .redeemable-page .redeemable-table thead,.manager-page .redeemable-page .redeemable-table thead{display:table-header-group!important}.owner-page .redeemable-page .redeemable-table tbody,.manager-page .redeemable-page .redeemable-table tbody{display:table-row-group!important}.owner-page .redeemable-page .redeemable-table tr,.manager-page .redeemable-page .redeemable-table tr{display:table-row!important}.owner-page .redeemable-page .redeemable-table th,.owner-page .redeemable-page .redeemable-table td,.manager-page .redeemable-page .redeemable-table th,.manager-page .redeemable-page .redeemable-table td{display:table-cell!important;vertical-align:middle!important;padding:10px 12px!important;white-space:nowrap!important;text-align:left!important}.owner-page .redeemable-page .redeemable-table th,.manager-page .redeemable-page .redeemable-table th{position:sticky!important;top:0!important;z-index:2!important;background:#FFF1F3!important;color:#4b5563!important;font-size:.82rem!important;font-weight:800!important}.owner-page .redeemable-page .redeemable-table td,.manager-page .redeemable-page .redeemable-table td{font-size:.86rem!important;font-weight:500!important}.owner-page .redeemable-page .empty-row td,.manager-page .redeemable-page .empty-row td{text-align:center!important;padding:24px 12px!important}.owner-page .redeemable-page .table-footer[data-redeemable-pagination],.manager-page .redeemable-page .table-footer[data-redeemable-pagination]{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex-direction:row!important;flex-wrap:nowrap!important;width:100%!important;max-width:100%!important;gap:8px!important;padding:10px 12px!important;overflow-x:auto!important;overflow-y:hidden!important;box-sizing:border-box!important;-webkit-overflow-scrolling:touch!important}.owner-page .redeemable-page .table-footer[data-redeemable-pagination] .pager,.owner-page .redeemable-page .table-footer[data-redeemable-pagination] .table-settings,.manager-page .redeemable-page .table-footer[data-redeemable-pagination] .pager,.manager-page .redeemable-page .table-footer[data-redeemable-pagination] .table-settings{display:flex!important;align-items:center!important;justify-content:flex-start!important;flex:0 0 auto!important;width:auto!important;min-width:0!important;gap:6px!important;white-space:nowrap!important;flex-wrap:nowrap!important;margin:0!important}.owner-page .redeemable-page .table-footer[data-redeemable-pagination] .previous-page,.owner-page .redeemable-page .table-footer[data-redeemable-pagination] .next-page,.manager-page .redeemable-page .table-footer[data-redeemable-pagination] .previous-page,.manager-page .redeemable-page .table-footer[data-redeemable-pagination] .next-page{flex:0 0 64px!important;width:64px!important;min-width:64px!important;max-width:64px!important;height:32px!important;min-height:32px!important;padding:0 6px!important;font-size:.8rem!important}.owner-page .redeemable-page .table-footer[data-redeemable-pagination] .small-input,.manager-page .redeemable-page .table-footer[data-redeemable-pagination] .small-input{flex:0 0 42px!important;width:42px!important;min-width:42px!important;max-width:42px!important;height:32px!important;min-height:32px!important;padding:0 6px!important}.owner-page .redeemable-page .table-footer[data-redeemable-pagination] .rows-select,.manager-page .redeemable-page .table-footer[data-redeemable-pagination] .rows-select{flex:0 0 78px!important;width:78px!important;min-width:78px!important;max-width:78px!important;height:32px!important;min-height:32px!important}.redeemable-modal-backdrop{padding:14px}.redeemable-page .modal-body{padding:14px}.redeemable-page .reward-image-preview{min-height:150px}}',
      '@media(max-width:800px){.owner-page .redeemable-page .redeemable-modal-backdrop,.manager-page .redeemable-page .redeemable-modal-backdrop{display:flex!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;width:100vw!important;height:100dvh!important;max-height:100dvh!important;padding:12px!important;overflow:hidden!important}.owner-page .redeemable-page .redeemable-modal-backdrop.hidden,.manager-page .redeemable-page .redeemable-modal-backdrop.hidden{display:none!important}.owner-page .redeemable-page .redeemable-modal,.manager-page .redeemable-page .redeemable-modal{box-sizing:border-box!important;width:min(100%,35rem)!important;max-width:100%!important;height:auto!important;max-height:calc(100dvh - 24px)!important;display:flex!important;flex-direction:column!important;overflow:hidden!important}.owner-page .redeemable-page [data-redeemable-form],.manager-page .redeemable-page [data-redeemable-form]{display:flex!important;flex-direction:column!important;flex:1 1 auto!important;width:100%!important;min-height:0!important;max-height:calc(100dvh - 24px)!important;overflow:hidden!important}.owner-page .redeemable-page .modal-header,.manager-page .redeemable-page .modal-header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex:0 0 auto!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:12px!important;width:100%!important;min-height:0!important;padding:14px 16px!important}.owner-page .redeemable-page .modal-header h2,.manager-page .redeemable-page .modal-header h2{flex:1 1 auto!important;min-width:0!important;margin:0!important;line-height:1.2!important}.owner-page .redeemable-page .modal-header .modal-close,.manager-page .redeemable-page .modal-header .modal-close{display:inline-flex!important;align-items:center!important;justify-content:center!important;flex:0 0 32px!important;width:32px!important;min-width:32px!important;max-width:32px!important;height:32px!important;min-height:32px!important;max-height:32px!important;padding:0!important}.owner-page .redeemable-page .modal-body,.manager-page .redeemable-page .modal-body{flex:1 1 auto!important;min-height:0!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior:contain!important}.owner-page .redeemable-page .modal-actions,.manager-page .redeemable-page .modal-actions{flex:0 0 auto!important}}',
      '@media(min-width:761px) and (max-width:900px){.owner-page .redeemable-page .table-header,.manager-page .redeemable-page .table-header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex-direction:row!important;flex-wrap:wrap!important;gap:10px!important;padding:8px 12px!important}.owner-page .redeemable-page .table-header>div:first-child,.manager-page .redeemable-page .table-header>div:first-child{display:grid!important;gap:4px!important;flex:0 0 auto!important;width:auto!important;min-width:max-content!important}.owner-page .redeemable-page .table-header h2,.manager-page .redeemable-page .table-header h2{margin:0!important;color:#111827!important;font-family:Inter,"Segoe UI",Roboto,-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif!important;font-size:.95rem!important;font-weight:700!important;letter-spacing:0!important;line-height:1.2!important;white-space:nowrap!important}.owner-page .redeemable-page .redeemable-table-actions,.manager-page .redeemable-page .redeemable-table-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;flex-direction:row!important;flex:1 1 auto!important;flex-wrap:wrap!important;gap:8px!important;width:auto!important;min-width:0!important;margin-left:auto!important}.owner-page .redeemable-page .redeemable-table-actions .filter-control,.manager-page .redeemable-page .redeemable-table-actions .filter-control{order:1!important;flex:0 0 auto!important;width:auto!important;min-width:0!important;max-width:none!important;height:38px!important;min-height:38px!important}.owner-page .redeemable-page .redeemable-table-actions .primary-button,.manager-page .redeemable-page .redeemable-table-actions .primary-button{order:2!important;flex:0 0 auto!important;width:auto!important;min-width:0!important;max-width:none!important;height:32px!important;min-height:32px!important;padding:0 10px!important;font-size:.78rem!important;font-weight:400!important;white-space:nowrap!important}.owner-page .redeemable-page .redeemable-table-actions .search-field,.manager-page .redeemable-page .redeemable-table-actions .search-field{order:3!important;flex:0 1 300px!important;width:min(300px,32vw)!important;min-width:220px!important;max-width:300px!important;height:38px!important;min-height:38px!important;margin:0!important}}',
      '@media(min-width:761px) and (max-width:1366px) and (orientation:landscape){.owner-page .redeemable-page .table-header,.manager-page .redeemable-page .table-header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex-direction:row!important;flex-wrap:wrap!important;gap:10px!important}.owner-page .redeemable-page .table-header>div:first-child,.manager-page .redeemable-page .table-header>div:first-child{flex:0 0 auto!important;min-width:max-content!important}.owner-page .redeemable-page .redeemable-table-actions,.manager-page .redeemable-page .redeemable-table-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;flex-direction:row!important;flex-wrap:wrap!important;gap:8px!important;flex:1 1 auto!important;min-width:0!important;width:auto!important;margin-left:auto!important}.owner-page .redeemable-page .redeemable-table-actions .filter-control,.manager-page .redeemable-page .redeemable-table-actions .filter-control,.owner-page .redeemable-page .redeemable-table-actions .primary-button,.manager-page .redeemable-page .redeemable-table-actions .primary-button{flex:0 0 auto!important;width:auto!important;min-width:0!important;max-width:none!important;white-space:nowrap!important}.owner-page .redeemable-page .redeemable-table-actions .primary-button,.manager-page .redeemable-page .redeemable-table-actions .primary-button{height:32px!important;min-height:32px!important;padding:0 10px!important;font-size:.78rem!important;font-weight:400!important}.owner-page .redeemable-page .redeemable-table-actions .search-field,.manager-page .redeemable-page .redeemable-table-actions .search-field{flex:1 1 260px!important;width:clamp(220px,28vw,300px)!important;min-width:220px!important;max-width:300px!important}}',
      '.owner-page .redeemable-page .redeemable-table-actions .primary-button,.manager-page .redeemable-page .redeemable-table-actions .primary-button{font-weight:400!important}',
      '@media(min-width:1025px){.owner-page .redeemable-page,.manager-page .redeemable-page{width:100%!important;max-width:none!important;min-width:0!important;grid-template-columns:minmax(0,1fr)!important}.owner-page .redeemable-page>.page-toolbar,.manager-page .redeemable-page>.page-toolbar,.owner-page .redeemable-page>.table-panel,.manager-page .redeemable-page>.table-panel{width:100%!important;max-width:none!important;min-width:0!important;justify-self:stretch!important;box-sizing:border-box!important}.owner-page .redeemable-page .table-wrap,.manager-page .redeemable-page .table-wrap{width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important}.owner-page .redeemable-page .redeemable-table,.manager-page .redeemable-page .redeemable-table{width:100%!important;min-width:0!important;table-layout:fixed!important}.owner-page .redeemable-page .redeemable-table th:nth-child(1),.owner-page .redeemable-page .redeemable-table td:nth-child(1),.manager-page .redeemable-page .redeemable-table th:nth-child(1),.manager-page .redeemable-page .redeemable-table td:nth-child(1){width:45%!important}.owner-page .redeemable-page .redeemable-table th:nth-child(2),.owner-page .redeemable-page .redeemable-table td:nth-child(2),.manager-page .redeemable-page .redeemable-table th:nth-child(2),.manager-page .redeemable-page .redeemable-table td:nth-child(2){width:22%!important}.owner-page .redeemable-page .redeemable-table th:nth-child(3),.owner-page .redeemable-page .redeemable-table td:nth-child(3),.manager-page .redeemable-page .redeemable-table th:nth-child(3),.manager-page .redeemable-page .redeemable-table td:nth-child(3){width:16%!important}.owner-page .redeemable-page .redeemable-table th:nth-child(4),.owner-page .redeemable-page .redeemable-table td:nth-child(4),.manager-page .redeemable-page .redeemable-table th:nth-child(4),.manager-page .redeemable-page .redeemable-table td:nth-child(4){width:17%!important}.owner-page .redeemable-page .reward-cell,.manager-page .redeemable-page .reward-cell{min-width:0!important}.owner-page .redeemable-page .row-actions,.manager-page .redeemable-page .row-actions{justify-content:flex-start!important;flex-wrap:nowrap!important}}'
    ].join("") + '@media(max-width:640px){.owner-page .redeemable-page .redeemable-table td::before,.manager-page .redeemable-page .redeemable-table td::before{content:none!important;display:none!important}}';
    document.head.appendChild(style);
  }
})();
