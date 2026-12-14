(function () {
  document.addEventListener("DOMContentLoaded", function () {
    setTimeout(connectAddItemPage, 0);
  });

  function connectAddItemPage() {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;

    const query = new URLSearchParams(window.location.search);
    const editProductId = Number(query.get("id") || 0);
    const editModeRequested = query.get("mode") === "edit";
    const hasValidEditProductId = Number.isInteger(editProductId) && editProductId > 0;
    const isEditMode = editModeRequested && hasValidEditProductId;
    page.dataset.addItemEditMode = isEditMode ? "true" : "false";
    const saveButton = page.querySelector("[data-save-item]");
    const barcodeInput = page.querySelector("#barcode");
    const productCodeInput = page.querySelector("#product-code");
    const categorySelect = page.querySelector("#category");
    const categoryCombobox = page.querySelector("[data-category-combobox]");
    const categoryToggle = page.querySelector("[data-category-toggle]");
    const categoryPanel = page.querySelector("[data-category-panel]");
    const categorySearch = page.querySelector("[data-category-search]");
    const categoryOptions = page.querySelector("[data-category-options]");
    const supplierSelect = page.querySelector("#primary-supplier");
    const pageTitle = page.querySelector(".page-title h1");
    const pageSubtitle = page.querySelector(".page-title span");
    const addCategoryButton = page.querySelector("[data-category-add-option]");
    const discardDraftButton = page.querySelector(".discard-draft-button");
    if (!saveButton || !barcodeInput) return;
    const barcodeCreationMode = page.dataset.barcodeCreationMode === "true";
    const itemListHref = barcodeCreationMode
      ? (page.classList.contains("manager-page") ? "Barcode-management.html" : "barcode.html")
      : (page.classList.contains("manager-page") ? "../Item-list.html" : "../item-list.html");
    const draftStorageKey = getDraftStorageKey(page, isEditMode ? editProductId : null);
    let editProduct = null;
    let existingConversionBatches = [];
    let conversionBatchesLoaded = false;
    let conversionBatchesLoading = null;
    let conversionBatchesError = "";
    let singleBranchLocked = false;
    let lockedBranchId = null;
    let lookupInProgress = false;
    let draftRestoreDone = false;
    let draftSaveTimer = null;
    let suppressDraftSave = false;
    let pendingBarcodeCreationProduct = null;
    let pendingSimilarProduct = null;
    let barcodeLookupTimer = null;
    let activeLookupBarcode = "";
    let lastLookupBarcode = "";
    let lookupRequestId = 0;
    let lastOffAutofill = null;
    const barcodeHintText = barcodeCreationMode ? "Barcode is generated automatically after saving." : "Scan or enter a barcode to automatically fill product information.";

    const status = document.createElement("span");
    status.className = "hint";
    status.classList.add("barcode-lookup-status");
    status.setAttribute("role", "status");
    status.textContent = barcodeHintText;
    barcodeInput.closest(".field").appendChild(status);
    const saveFeedback = document.createElement("span");
    saveFeedback.className = "save-item-feedback";
    saveFeedback.setAttribute("role", "status");
    saveFeedback.setAttribute("aria-live", "polite");
    const formActions = saveButton.closest(".form-actions");
    if (formActions) formActions.insertAdjacentElement("afterend", saveFeedback);
    addBranchSelectionStyles();
    renderBranchSelection(page);

    addSuccessModalStyles();
    addDuplicateModalStyles();
    addCategoryModalStyles();
    const successModal = document.createElement("div");
    successModal.className = "save-confirmation-modal";
    successModal.hidden = true;
    successModal.setAttribute("aria-hidden", "true");
    successModal.innerHTML = [
      '<section class="save-confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="save-confirmation-title">',
        '<div class="save-confirmation-header">',
          '<h2 id="save-confirmation-title">Item saved</h2>',
          '<button class="save-confirmation-close" type="button" aria-label="Close">&times;</button>',
        '</div>',
        '<p data-save-confirmation-message>The item was added to your item list.</p>',
        '<div class="save-confirmation-actions">',
          '<button class="save-confirmation-download" type="button" hidden>Download Image</button>',
          '<button class="save-confirmation-print" type="button" hidden>Print Barcode</button>',
          '<button class="save-confirmation-secondary" type="button">Stay here</button>',
          '<label class="save-confirmation-branch-label" hidden data-new-branch-label>New branch<select data-new-branch-select aria-label="Newly enabled branch"></select></label>',
          '<button class="save-confirmation-secondary" type="button" hidden data-create-branch-purchase-order>Create purchase order</button>',
          '<button class="save-confirmation-button" type="button">View items now</button>',
          '<button class="save-confirmation-close-action" type="button" hidden>Close</button>',
        '</div>',
      '</section>'
    ].join("");
    document.body.appendChild(successModal);
    const barcodeSaveConfirmModal = document.createElement("div");
    barcodeSaveConfirmModal.className = "save-confirmation-modal barcode-save-confirm-modal";
    barcodeSaveConfirmModal.hidden = true;
    barcodeSaveConfirmModal.setAttribute("aria-hidden", "true");
    barcodeSaveConfirmModal.innerHTML = [
      '<section class="save-confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="barcode-save-confirm-title">',
        '<div class="save-confirmation-header">',
          '<h2 id="barcode-save-confirm-title">Save item?</h2>',
          '<button class="save-confirmation-close barcode-save-cancel" type="button" aria-label="Close">&times;</button>',
        '</div>',
        '<p>Are you sure you want to save this item?</p>',
        '<div class="save-confirmation-actions">',
          '<button class="save-confirmation-secondary barcode-save-cancel" type="button">Cancel</button>',
          '<button class="save-confirmation-button barcode-save-confirm" type="button">Yes, Save Item</button>',
        '</div>',
      '</section>'
    ].join("");
    document.body.appendChild(barcodeSaveConfirmModal);
    const variantStockReconciliationModal = document.createElement("div");
    variantStockReconciliationModal.className = "save-confirmation-modal variant-stock-reconciliation-modal";
    variantStockReconciliationModal.hidden = true;
    variantStockReconciliationModal.setAttribute("aria-hidden", "true");
    variantStockReconciliationModal.innerHTML = [
      '<section class="save-confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="variant-stock-reconciliation-title">',
        '<div class="save-confirmation-header">',
          '<h2 id="variant-stock-reconciliation-title">Review stock changes</h2>',
          '<button class="save-confirmation-close" type="button" data-cancel-variant-stock aria-label="Close">&times;</button>',
        '</div>',
        '<div class="variant-stock-reconciliation-content" data-variant-stock-summary>',
          '<p class="variant-stock-reconciliation-intro">Please review the new stock quantities before converting this product into a variant product.</p>',
          '<section class="variant-stock-reconciliation-section">',
            '<h3>Stock Summary</h3>',
            '<div class="variant-stock-reconciliation-stores" data-reconciliation-stores></div>',
          '</section>',
          '<section class="variant-stock-reconciliation-section">',
            '<h3>What happens when you confirm?</h3>',
            '<ul class="variant-stock-reconciliation-outcomes">',
              '<li>The product will be converted into a variant product.</li>',
              '<li>The new variant quantities will become the active inventory.</li>',
              '<li>Any stock difference will be recorded as an inventory adjustment.</li>',
              '<li>Existing batch history, expiration dates, and purchase details will be preserved.</li>',
            '</ul>',
          '</section>',
          '<p class="variant-stock-reconciliation-cancel-note">Cancel to keep the product and its existing inventory unchanged.</p>',
        '</div>',
        '<div class="save-confirmation-actions">',
          '<button class="save-confirmation-secondary" type="button" data-cancel-variant-stock>Cancel</button>',
          '<button class="save-confirmation-button" type="button" data-confirm-variant-stock>Confirm conversion</button>',
        '</div>',
      '</section>'
    ].join("");
    document.body.appendChild(variantStockReconciliationModal);
    const branchAvailabilityConfirmationModal = document.createElement("div");
    branchAvailabilityConfirmationModal.className =
      "save-confirmation-modal variant-stock-reconciliation-modal branch-availability-confirmation-modal";
    branchAvailabilityConfirmationModal.hidden = true;
    branchAvailabilityConfirmationModal.setAttribute("aria-hidden", "true");
    branchAvailabilityConfirmationModal.innerHTML = [
      '<section class="save-confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="branch-availability-confirmation-title">',
        '<div class="save-confirmation-header">',
          '<h2 id="branch-availability-confirmation-title">Review branch availability</h2>',
          '<button class="save-confirmation-close" type="button" data-cancel-branch-addition aria-label="Cancel branch addition">&times;</button>',
        '</div>',
        '<div class="variant-stock-reconciliation-content">',
          '<p class="variant-stock-reconciliation-intro">Review the branches being added. Item availability controls every variant in all registered branches.</p>',
          '<section class="variant-stock-reconciliation-section">',
            '<h3>Branches being added</h3>',
            '<div class="variant-stock-reconciliation-stores" data-branch-addition-summary></div>',
          '</section>',
          '<section class="variant-stock-reconciliation-section">',
            '<h3>What happens when you confirm?</h3>',
            '<ul class="variant-stock-reconciliation-outcomes">',
              '<li>The existing Product ID is used; no duplicate product is created.</li>',
              '<li>The item availability setting controls all variants in every registered branch, including newly added branches.</li>',
              '<li>No stock, batches, purchases, or stock movements are created automatically. Any batches you explicitly entered will be saved.</li>',
              '<li>Existing branch inventory, batch history, sales, and transactions are preserved.</li>',
            '</ul>',
          '</section>',
          '<p class="variant-stock-reconciliation-cancel-note">Cancel to keep the current item availability unchanged.</p>',
        '</div>',
        '<div class="save-confirmation-actions">',
          '<button class="save-confirmation-secondary" type="button" data-cancel-branch-addition>Cancel</button>',
          '<button class="save-confirmation-button" type="button" data-confirm-branch-addition>Confirm branch addition</button>',
        '</div>',
      '</section>'
    ].join("");
    document.body.appendChild(branchAvailabilityConfirmationModal);
    const similarProductModal = document.createElement("div");
    similarProductModal.className = "transfer-action-dialog similar-product-dialog";
    similarProductModal.hidden = true;
    similarProductModal.setAttribute("aria-hidden", "true");
    similarProductModal.innerHTML = [
      '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="similar-product-title">',
        '<div class="transfer-action-header">',
          '<h3 id="similar-product-title">Product Already Exists</h3>',
          '<button class="transfer-action-close" type="button" data-similar-product-cancel aria-label="Close">&times;</button>',
        '</div>',
        '<div class="transfer-action-body">',
          '<dl class="similar-product-summary">',
            '<div><dt>Product:</dt><dd data-similar-product-name></dd></div>',
            '<div><dt>Barcode:</dt><dd data-similar-product-barcode></dd></div>',
          '</dl>',
          '<p>This product already exists in another branch.</p>',
          '<p>Do you want to use the existing product?</p>',
        '</div>',
        '<div class="transfer-action-footer">',
          '<button class="primary-button" type="button" data-similar-product-use>Use Existing</button>',
          '<button class="secondary-button" type="button" data-similar-product-create>Create New</button>',
          '<button class="secondary-button" type="button" data-similar-product-cancel>Cancel</button>',
        '</div>',
      '</section>'
    ].join("");
    document.body.appendChild(similarProductModal);
    const duplicateModal = document.createElement("div");
    duplicateModal.className = "transfer-action-dialog add-item-duplicate-dialog";
    duplicateModal.hidden = true;
    duplicateModal.setAttribute("aria-hidden", "true");
    duplicateModal.innerHTML = [
      '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="duplicate-item-title">',
        '<div class="transfer-action-header">',
          '<h3 id="duplicate-item-title">Item already registered</h3>',
          '<button class="transfer-action-close" type="button" data-close-duplicate-item aria-label="Close">&times;</button>',
        '</div>',
        '<div class="transfer-action-body">',
          '<p data-duplicate-item-message>Item already registered in this branch.</p>',
          '<div class="transfer-action-summary" data-duplicate-item-summary>Use Stock Adjustment to update inventory.</div>',
          '<div class="duplicate-branch-details" data-duplicate-branch-details hidden>',
            '<strong>Existing Branches:</strong>',
            '<ul data-duplicate-branch-list></ul>',
          '</div>',
        '</div>',
        '<div class="transfer-action-footer">',
          '<button class="secondary-button" type="button" data-close-duplicate-item>Cancel</button>',
          '<button class="primary-button" type="button" data-stock-adjustment-link>Stock Adjustment</button>',
        '</div>',
      '</section>'
    ].join("");
    document.body.appendChild(duplicateModal);
    const categoryModal = document.createElement("div");
    categoryModal.className = "transfer-action-dialog add-item-category-dialog";
    categoryModal.hidden = true;
    categoryModal.setAttribute("aria-hidden", "true");
    categoryModal.innerHTML = [
      '<section class="transfer-action-card" role="dialog" aria-modal="true" aria-labelledby="add-category-title">',
        '<div class="transfer-action-header">',
          '<h3 id="add-category-title">Add New Category</h3>',
          '<button class="transfer-action-close" type="button" data-close-category-modal aria-label="Close">&times;</button>',
        '</div>',
        '<div class="transfer-action-body">',
          '<label class="category-modal-field" for="new-category-name">',
            '<span>Category Name</span>',
            '<input id="new-category-name" type="text" autocomplete="off" data-new-category-name>',
          '</label>',
          '<div class="transfer-action-summary" data-category-modal-message hidden></div>',
        '</div>',
        '<div class="transfer-action-footer">',
          '<button class="secondary-button" type="button" data-close-category-modal>Cancel</button>',
          '<button class="primary-button" type="button" data-save-new-category>Save Category</button>',
        '</div>',
      '</section>'
    ].join("");
    document.body.appendChild(categoryModal);
    const successMessage = successModal.querySelector("[data-save-confirmation-message]");
    const viewItemsButton = successModal.querySelector(".save-confirmation-button");
    const downloadBarcodeButton = successModal.querySelector(".save-confirmation-download");
    const printBarcodeButton = successModal.querySelector(".save-confirmation-print");
    const closeActionButton = successModal.querySelector(".save-confirmation-close-action");
    const stayButton = successModal.querySelector(".save-confirmation-secondary");
    const newBranchSelect = successModal.querySelector("[data-new-branch-select]");
    const createBranchPurchaseOrderButton = successModal.querySelector("[data-create-branch-purchase-order]");
    const closeButton = successModal.querySelector(".save-confirmation-close");
    const barcodeSaveConfirmButton = barcodeSaveConfirmModal.querySelector(".barcode-save-confirm");
    const variantStockConfirmButton = variantStockReconciliationModal.querySelector("[data-confirm-variant-stock]");
    const branchAdditionConfirmButton = branchAvailabilityConfirmationModal.querySelector("[data-confirm-branch-addition]");
    let variantStockConfirmResolver = null;
    let branchAdditionConfirmResolver = null;
    const similarProductUseButton = similarProductModal.querySelector("[data-similar-product-use]");
    const similarProductCreateButton = similarProductModal.querySelector("[data-similar-product-create]");
    const stockAdjustmentHref = barcodeCreationMode
      ? (page.classList.contains("manager-page") ? "../inventory-management/add-stock-adjustment.html" : "../inventory/add-stock-adjustment.html")
      : (page.classList.contains("manager-page") ? "../../inventory-management/add-stock-adjustment.html" : "../../inventory/add-stock-adjustment.html");
    const newCategoryInput = categoryModal.querySelector("[data-new-category-name]");
    const categoryModalMessage = categoryModal.querySelector("[data-category-modal-message]");
    const saveNewCategoryButton = categoryModal.querySelector("[data-save-new-category]");
    let loadedCategories = [];
    let generatedBarcodeLabels = [];

    if (!barcodeCreationMode) {
      focusBarcodeField();
      barcodeInput.addEventListener("input", function () {
        if (!isEditMode && productCodeInput && !productCodeInput.readOnly) {
          const scannedBarcode = barcodeInput.value.trim();
          if (productCodeInput.value !== scannedBarcode) {
            productCodeInput.value = scannedBarcode;
            productCodeInput.dispatchEvent(new Event("input", { bubbles: true }));
            productCodeInput.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }

        scheduleBarcodeLookup();
      });
      barcodeInput.addEventListener("change", function () {
        if (barcodeInput.value.trim()) scheduleBarcodeLookup({ immediate: true });
      });
      barcodeInput.addEventListener("keydown", function (event) {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (barcodeInput.value.trim()) lookupBarcode({ force: true, manual: true });
      });
    }

    bindSoldByInventoryBehavior(page);
    bindPricingRequirementBehavior();
    applyStaticRequiredIndicators();
    bindDraftAutosave();
    saveButton.addEventListener("click", saveItem);
    if (discardDraftButton) discardDraftButton.addEventListener("click", discardDraft);
    viewItemsButton.addEventListener("click", goToItemList);
    if (createBranchPurchaseOrderButton) {
      createBranchPurchaseOrderButton.addEventListener("click", function () {
        const storeId = Number(newBranchSelect && newBranchSelect.value);
        if (!Number.isInteger(storeId) || storeId <= 0 || !editProductId) return;
        window.location.href = branchPurchaseOrderUrl(storeId);
      });
    }
    if (downloadBarcodeButton) downloadBarcodeButton.addEventListener("click", downloadGeneratedBarcodeImage);
    if (printBarcodeButton) printBarcodeButton.addEventListener("click", printGeneratedBarcode);
    barcodeSaveConfirmButton.addEventListener("click", confirmBarcodeCreationSave);
    barcodeSaveConfirmModal.addEventListener("click", function (event) {
      if (event.target === barcodeSaveConfirmModal || event.target.closest(".barcode-save-cancel")) {
        closeBarcodeSaveConfirmModal();
      }
    });
    variantStockConfirmButton.addEventListener("click", function () {
      closeVariantStockReconciliationModal(true);
    });
    variantStockReconciliationModal.addEventListener("click", function (event) {
      if (event.target === variantStockReconciliationModal || event.target.closest("[data-cancel-variant-stock]")) {
        closeVariantStockReconciliationModal(false);
      }
    });
    branchAdditionConfirmButton.addEventListener("click", function () {
      closeBranchAvailabilityConfirmation(true);
    });
    branchAvailabilityConfirmationModal.addEventListener("click", function (event) {
      if (event.target === branchAvailabilityConfirmationModal ||
          event.target.closest("[data-cancel-branch-addition]")) {
        closeBranchAvailabilityConfirmation(false);
      }
    });
    similarProductUseButton.addEventListener("click", useSimilarProduct);
    similarProductCreateButton.addEventListener("click", createNewDespiteSimilarProduct);
    similarProductModal.addEventListener("click", function (event) {
      if (event.target === similarProductModal || event.target.closest("[data-similar-product-cancel]")) {
        closeSimilarProductModal();
      }
    });
    stayButton.addEventListener("click", closeSuccessModal);
    closeButton.addEventListener("click", closeSuccessModal);
    if (closeActionButton) closeActionButton.addEventListener("click", closeSuccessModal);
    successModal.addEventListener("click", function (event) {
      if (event.target === successModal) closeSuccessModal();
    });
    duplicateModal.addEventListener("click", function (event) {
      if (event.target === duplicateModal || event.target.closest("[data-close-duplicate-item]")) {
        closeDuplicateModal();
      }
      if (event.target.closest("[data-stock-adjustment-link]")) {
        window.location.href = stockAdjustmentHref;
      }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !duplicateModal.hidden) closeDuplicateModal();
      if (event.key === "Escape" && !categoryModal.hidden) closeCategoryModal();
      if (event.key === "Escape") closeCategoryDropdown();
      if (event.key === "Escape" && !variantStockReconciliationModal.hidden) closeVariantStockReconciliationModal(false);
      if (event.key === "Escape" && !branchAvailabilityConfirmationModal.hidden) {
        closeBranchAvailabilityConfirmation(false);
      }
      if (event.key === "Escape" && successModal.classList.contains("open")) closeSuccessModal();
    });
    bindCategoryCombobox();
    window.addEventListener("sakamoto:categories-updated", function () {
      loadCategories();
    });
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoCategoriesUpdatedAt") loadCategories();
    });
    categoryModal.addEventListener("click", function (event) {
      if (event.target === categoryModal || event.target.closest("[data-close-category-modal]")) {
        closeCategoryModal();
      }
    });
    newCategoryInput.addEventListener("keydown", function (event) {
      if (event.key !== "Enter") return;
      event.preventDefault();
      saveNewCategory();
    });
    saveNewCategoryButton.addEventListener("click", saveNewCategory);
    const categoriesReady = loadCategories();
    const suppliersReady = loadSuppliers();
    const storesReady = loadStores();
    if (editModeRequested && !hasValidEditProductId) {
      showInvalidEditUrl();
      return;
    }
    if (isEditMode) setupEditMode(categoriesReady, suppliersReady, storesReady);
    if (!isEditMode) setupDraftRestore(categoriesReady, suppliersReady, storesReady);

    function focusBarcodeField(selectValue) {
      window.setTimeout(function () {
        if (!document.body.contains(barcodeInput)) return;
        barcodeInput.focus({ preventScroll: true });
        if (selectValue !== false) barcodeInput.select();
      }, 0);
    }

    function scheduleBarcodeLookup(options) {
      if (barcodeCreationMode) return;
      const lookupOptions = options || {};
      const barcode = normalizeLookupBarcode(barcodeInput.value);
      if (barcodeLookupTimer) {
        window.clearTimeout(barcodeLookupTimer);
        barcodeLookupTimer = null;
      }
      if (!barcode) return;
      if (!isLookupBarcodeReady(barcode) && !lookupOptions.immediate) return;
      barcodeLookupTimer = window.setTimeout(function () {
        barcodeLookupTimer = null;
        lookupBarcode({ force: Boolean(lookupOptions.force), manual: Boolean(lookupOptions.manual) });
      }, lookupOptions.immediate ? 0 : 650);
    }

    async function lookupBarcode(options) {
      const lookupOptions = options || {};
      const barcode = normalizeLookupBarcode(barcodeInput.value) || normalizeLookupBarcode(productCodeInput ? productCodeInput.value : "");
      if (!barcode) {
        setStatus("Enter or scan a barcode first.");
        focusBarcodeField(false);
        return;
      }
      if (!isLookupBarcodeReady(barcode) && !lookupOptions.manual) return;
      if (lookupInProgress && activeLookupBarcode === barcode) return;
      if (!lookupOptions.force && lastLookupBarcode === barcode) return;
      if (page.dataset.variantDefinitionsReadOnly === "true" &&
          page.querySelector("[data-variant-batch-group] [data-initial-batch-row]")) {
        setStatus("Remove the current product's opening stock batches before scanning another barcode.");
        return;
      }

      // Every new scan starts clean: drop the previous lookup result so no
      // stale response, field value, message, or loading state can leak in.
      resetOffLookupState();
      const requestId = ++lookupRequestId;
      lookupInProgress = true;
      activeLookupBarcode = barcode;
      setStatus("Searching product information", { loading: true });
      try {
        const product = await window.SakamotoApi.lookupBarcode(barcode);
        if (requestId !== lookupRequestId) return;
        if (normalizeLookupBarcode(barcodeInput.value) !== barcode) return;
        if (!product || (!product.name && !product.barcode && !product.description && !product.brand)) {
          lastLookupBarcode = barcode;
          setStatus("No product information found for this barcode.");
          return;
        }
        const categoryBeforeLookup = categorySelect ? categorySelect.value : "";
        fillProduct(product);
        lastOffAutofill = snapshotOffAutofill(barcode, categoryBeforeLookup);
        lastLookupBarcode = barcode;
        setStatus("Product information found.");
      } catch (error) {
        if (requestId !== lookupRequestId) return;
        if (normalizeLookupBarcode(barcodeInput.value) !== barcode) return;
        lastLookupBarcode = barcode;
        const notFound = /not found|no product found|404/i.test(error && error.message || "");
        const errorMessage = error && typeof error.message === "string" ? error.message.trim() : "";
        setStatus(notFound
          ? "No product information found for this barcode."
          : errorMessage || "Unable to retrieve product information. Please try again.");
      } finally {
        if (requestId === lookupRequestId) {
          lookupInProgress = false;
          activeLookupBarcode = "";
        }
      }
    }

    function resetOffLookupState() {
      // Clear values auto-filled by the previous lookup so the new scan
      // starts from a clean slate. Fields the user edited manually (no
      // longer matching the autofill snapshot) are left untouched.
      if (page.dataset.variantDefinitionsReadOnly === "true" && typeof page.setProductVariants === "function") {
        page.setProductVariants([], false, [], false, { readOnly: false });
      }
      if (lastOffAutofill) {
        clearAutofilledValue("#item-name", lastOffAutofill.itemName);
        clearAutofilledValue("#description", lastOffAutofill.description);
        clearAutofilledValue("#product-code", lastOffAutofill.productCode);
        clearAutofilledCategory(lastOffAutofill.category);
        lastOffAutofill = null;
      }
      page.dataset.offBrand = "";
      page.dataset.offQuantity = "";
      page.dataset.offImageUrl = "";
      page.dataset.offRaw = "";
      page.dataset.offProductId = "";
      page.dataset.offLookupBarcode = "";
    }

    function clearAutofilledValue(selector, autofilledValue) {
      const input = page.querySelector(selector);
      if (!input) return;
      if (!autofilledValue || String(input.value || "") === String(autofilledValue)) input.value = "";
    }

    function snapshotOffAutofill(barcode, categoryBeforeLookup) {
      function currentValue(selector) {
        const element = page.querySelector(selector);
        return element ? String(element.value || "") : "";
      }
      return {
        barcode: barcode,
        itemName: currentValue("#item-name"),
        description: currentValue("#description"),
        productCode: currentValue("#product-code"),
        category: categoryBeforeLookup === "" || categoryBeforeLookup === "No category"
          ? currentValue("#category")
          : ""
      };
    }

    function clearAutofilledCategory(autofilledCategory) {
      if (!categorySelect || !autofilledCategory || categorySelect.value !== autofilledCategory) return;
      categorySelect.value = "No category";
      syncCategorySelectionLabel();
      renderCategoryDropdownOptions();
      categorySelect.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function isLookupBarcodeReady(barcode) {
      return /^\d{8,14}$/.test(String(barcode || ""));
    }

    async function saveItem() {
      if (saveButton.disabled) return;
      try {
        saveFeedback.textContent = "";
        saveFeedback.className = "save-item-feedback";
        const conversionRequested = Boolean(
          isEditMode &&
          editProduct &&
          !editProduct.hasVariants &&
          page.querySelector("[data-variants-enabled]")?.checked
        );
        if (conversionRequested) await loadExistingConversionBatches();
        let product = collectProduct(page, {
          isEditMode: isEditMode,
          editProduct: editProduct,
          conversionBatches: existingConversionBatches
        });
        if (!validateRequiredFields({ variantConversion: conversionRequested })) {
          setSaveFeedback(status.textContent, "error");
          return;
        }
        if (!product.availableAllStores && !product.storeIds.length) {
          const message = "Select at least one branch, or choose available in all branches.";
          setStatus(message);
          setSaveFeedback(message, "error");
          return;
        }
        if (!isEditMode &&
            Number(value(page, "#in-stock") || 0) > 0 &&
            !hasSingleInitialStockStore(product) &&
            Number(product.inStock || 0) === 0) {
          const message = "Enter the opening stock for each selected branch before saving.";
          setStatus(message);
          setSaveFeedback(message, "error");
          return;
        }
        if (!isEditMode) {
          setBusy(saveButton, true, "Checking...");
          const duplicateInfo = await findDuplicateProductInSelectedBranches(product);
          setBusy(saveButton, false, isEditMode ? "Update Item" : "Save Item");
          if (duplicateInfo === null) return;
          if (duplicateInfo.hasDuplicate) {
            showDuplicateModal(duplicateInfo);
            return;
          }
        }
        if (barcodeCreationMode) {
          pendingBarcodeCreationProduct = product;
          openBarcodeSaveConfirmModal();
          return;
        }
        if (conversionRequested) {
          const confirmation = await confirmVariantConversion();
          if (!confirmation) return;
          product.variantConversionConfirmed = true;
          product.variantConversionSummary = confirmation.map(function (store) {
            return {
              storeId: store.storeId,
              existingStock: store.existingStock,
              actualStock: store.actualStock,
              adjustment: store.difference
            };
          });
        }
        const newBranchAssignments = isEditMode && !conversionRequested
          ? getNewBranchAssignments(product)
          : [];
        if (newBranchAssignments.length) {
          const confirmed = await confirmBranchAvailabilityAddition(product, newBranchAssignments);
          if (!confirmed) return;
        }
        await performSaveItem(product, {
          newBranchAssignments: newBranchAssignments
        });
      } catch (error) {
        const message = error && error.message || "Unable to prepare the item update. Please try again.";
        console.error("[product-save] unable to prepare or start item update", error);
        setStatus(message);
        setSaveFeedback(message, "error");
        setBusy(saveButton, false, isEditMode ? "Update Item" : "Save Item");
      }
    }

    function shouldRefreshVariantBatchHistory(product) {
      return Boolean(product && (
        product.variantConversionConfirmed ||
        (product.hasVariants && Array.isArray(product.initialBatches) && product.initialBatches.length)
      ));
    }

    async function loadExistingConversionBatches(productId) {
      if (conversionBatchesLoaded) return existingConversionBatches;
      if (conversionBatchesLoading) return conversionBatchesLoading;
      if (conversionBatchesError) throw new Error(conversionBatchesError);
      if (!window.SakamotoApi.getProductConversionBatches) {
        conversionBatchesError = "Existing batch details cannot be loaded safely. Variant conversion is unavailable.";
        throw new Error(conversionBatchesError);
      }
      const requestedProductId = productId === undefined ? editProductId : Number(productId);
      if (!Number.isInteger(requestedProductId) || requestedProductId <= 0) {
        throw new Error("Saved item id is unavailable. Reload the item before refreshing its variant batches.");
      }
      const displayOnly = page.dataset.hasSavedVariants === "true" ||
        Boolean(editProduct && editProduct.hasVariants);
      if (displayOnly) page.dataset.variantBatchHistoryLoaded = "false";
        conversionBatchesLoading = window.SakamotoApi.getProductConversionBatches(requestedProductId, {
        displayOnly: displayOnly
      })
        .then(function (result) {
          existingConversionBatches = Array.isArray(result.batches) ? result.batches : [];
          conversionBatchesLoaded = true;
          if (displayOnly) page.dataset.variantBatchHistoryLoaded = "true";
          renderExistingConversionBatches(page, existingConversionBatches);
          return existingConversionBatches;
        })
        .catch(function (error) {
          conversionBatchesError = error && error.message || "Unable to load existing batches for conversion.";
          throw new Error(conversionBatchesError);
        })
        .finally(function () {
          conversionBatchesLoading = null;
        });
      return conversionBatchesLoading;
    }

    function confirmVariantConversion() {
      if (!page.getVariantConversionSummary) return Promise.resolve(false);
      const stores = page.getVariantConversionSummary();
      renderVariantStockSummary(
        variantStockReconciliationModal.querySelector("[data-variant-stock-summary]"),
        stores
      );
      variantStockReconciliationModal.hidden = false;
      variantStockReconciliationModal.classList.add("open");
      variantStockReconciliationModal.setAttribute("aria-hidden", "false");
      variantStockConfirmButton.focus();
      return new Promise(function (resolve) {
        variantStockConfirmResolver = function (confirmed) {
          resolve(confirmed ? stores : false);
        };
      });
    }

    function getNewBranchAssignments(product) {
      const originalIds = new Set((parseJson(page.dataset.originalStoreIds) || []).map(Number));
      const targetIds = product.availableAllStores
        ? Array.from(page.querySelectorAll("[data-store-option]")).map(function (checkbox) {
          return Number(checkbox.value);
        })
        : (product.storeIds || []).map(Number);
      const uniqueTargetIds = Array.from(new Set(targetIds)).filter(function (storeId) {
        return Number.isInteger(storeId) && storeId > 0 && !originalIds.has(storeId);
      });
      return uniqueTargetIds.map(function (storeId) {
        const checkbox = Array.from(page.querySelectorAll("[data-store-option]")).find(function (entry) {
          return Number(entry.value) === storeId;
        });
        return {
          id: storeId,
          name: checkbox && checkbox.dataset.storeName || "Branch " + storeId,
          openingStock: product.hasVariants
            ? (product.variants || []).reduce(function (total, variant) {
              const stock = (variant.storeStocks || []).find(function (entry) {
                return Number(entry.storeId ?? entry.store_id) === storeId;
              });
              return total + Number(stock && (stock.inStock ?? stock.in_stock) || 0);
            }, 0)
            : Number(((product.storeStocks || []).find(function (stock) {
              return Number(stock.storeId ?? stock.store_id) === storeId;
            }) || {}).inStock || 0),
          variants: (product.variants || []).map(function (variant) {
            const stock = (variant.storeStocks || []).find(function (entry) {
              return Number(entry.storeId ?? entry.store_id) === storeId;
            });
            return {
              name: variant.name,
              isAvailable: Boolean(product.isAvailable)
            };
          })
        };
      });
    }

    function confirmBranchAvailabilityAddition(product, branches) {
      renderBranchAvailabilitySummary(
        branchAvailabilityConfirmationModal.querySelector("[data-branch-addition-summary]"),
        product,
        branches
      );
      branchAvailabilityConfirmationModal.hidden = false;
      branchAvailabilityConfirmationModal.classList.add("open");
      branchAvailabilityConfirmationModal.setAttribute("aria-hidden", "false");
      branchAdditionConfirmButton.focus();
      return new Promise(function (resolve) {
        branchAdditionConfirmResolver = resolve;
      });
    }

    function renderBranchAvailabilitySummary(summaryRoot, product, branches) {
      summaryRoot.replaceChildren();
      branches.forEach(function (branch) {
        const branchCard = document.createElement("section");
        branchCard.className = "variant-stock-store-summary";
        const heading = document.createElement("h4");
        heading.className = "variant-stock-store-name";
        heading.textContent = branch.name;
        branchCard.appendChild(heading);

        if (product.hasVariants && branch.variants.length) {
          const variantHeading = document.createElement("h5");
          variantHeading.className = "variant-stock-variant-heading";
          variantHeading.textContent = "Variant availability";
          branchCard.appendChild(variantHeading);
          const variantList = document.createElement("ul");
          variantList.className = "variant-stock-variant-list";
          branch.variants.forEach(function (variant) {
            const row = document.createElement("li");
            const name = document.createElement("span");
            name.textContent = variant.name;
            const availability = document.createElement("strong");
            availability.textContent = variant.isAvailable ? "Available" : "Not available";
            row.appendChild(name);
            row.appendChild(availability);
            variantList.appendChild(row);
          });
          branchCard.appendChild(variantList);
        } else {
          const itemAvailability = document.createElement("p");
          itemAvailability.className = "variant-stock-reconciliation-intro";
          itemAvailability.textContent = product.isAvailable
            ? "The item will be available in this branch."
            : "The item will be unavailable for sale in this branch.";
          branchCard.appendChild(itemAvailability);
        }

        const stockNote = document.createElement("p");
        stockNote.className = "variant-stock-reconciliation-intro";
        stockNote.textContent = "Opening stock to record: " + roundBatchQuantity(branch.openingStock || 0);
        branchCard.appendChild(stockNote);
        summaryRoot.appendChild(branchCard);
      });
    }

    function closeBranchAvailabilityConfirmation(confirmed) {
      branchAvailabilityConfirmationModal.classList.remove("open");
      branchAvailabilityConfirmationModal.hidden = true;
      branchAvailabilityConfirmationModal.setAttribute("aria-hidden", "true");
      const resolve = branchAdditionConfirmResolver;
      branchAdditionConfirmResolver = null;
      if (resolve) resolve(confirmed);
    }

    function renderVariantStockSummary(summaryRoot, stores) {
      const storeList = summaryRoot.querySelector("[data-reconciliation-stores]");
      storeList.replaceChildren();

      stores.forEach(function (store) {
        const storeCard = document.createElement("section");
        storeCard.className = "variant-stock-store-summary";

        const storeHeading = document.createElement("h4");
        storeHeading.className = "variant-stock-store-name";
        storeHeading.textContent = store.storeName;
        storeCard.appendChild(storeHeading);

        const stockComparison = document.createElement("div");
        stockComparison.className = "variant-stock-comparison";
        [
          { label: "Previous stock", value: store.existingStock },
          { label: "New total stock", value: store.actualStock }
        ].forEach(function (metric) {
          const metricCard = document.createElement("div");
          metricCard.className = "variant-stock-comparison-metric";
          const label = document.createElement("span");
          label.textContent = metric.label;
          const value = document.createElement("strong");
          value.textContent = String(roundBatchQuantity(metric.value));
          metricCard.appendChild(label);
          metricCard.appendChild(value);
          stockComparison.appendChild(metricCard);
        });
        storeCard.appendChild(stockComparison);

        const variantHeading = document.createElement("h5");
        variantHeading.className = "variant-stock-variant-heading";
        variantHeading.textContent = "New stock per variant";
        storeCard.appendChild(variantHeading);

        const variantList = document.createElement("ul");
        variantList.className = "variant-stock-variant-list";
        store.variants.forEach(function (variant) {
          const variantRow = document.createElement("li");
          const variantName = document.createElement("span");
          variantName.textContent = variant.name;
          const variantStock = document.createElement("strong");
          variantStock.textContent = String(roundBatchQuantity(variant.stock));
          variantRow.appendChild(variantName);
          variantRow.appendChild(variantStock);
          variantList.appendChild(variantRow);
        });
        storeCard.appendChild(variantList);

        const differenceRow = document.createElement("div");
        const difference = roundBatchQuantity(store.difference);
        differenceRow.className = "variant-stock-difference " +
          (difference > 0 ? "is-positive" : difference < 0 ? "is-negative" : "is-zero");
        const differenceDetails = document.createElement("div");
        const differenceLabel = document.createElement("strong");
        differenceLabel.textContent = "Stock difference";
        const adjustmentDescription = document.createElement("span");
        if (difference > 0) {
          adjustmentDescription.textContent = "Inventory increase";
        } else if (difference < 0) {
          adjustmentDescription.textContent = "Inventory decrease";
        } else {
          adjustmentDescription.textContent = "No inventory adjustment";
        }
        differenceDetails.appendChild(differenceLabel);
        differenceDetails.appendChild(adjustmentDescription);
        const differenceValue = document.createElement("strong");
        differenceValue.className = "variant-stock-difference-value";
        differenceValue.textContent = (difference > 0 ? "+" : "") + String(difference);
        differenceRow.appendChild(differenceDetails);
        differenceRow.appendChild(differenceValue);
        storeCard.appendChild(differenceRow);
        storeList.appendChild(storeCard);
      });
    }

    function closeVariantStockReconciliationModal(result) {
      variantStockReconciliationModal.classList.remove("open");
      variantStockReconciliationModal.hidden = true;
      variantStockReconciliationModal.setAttribute("aria-hidden", "true");
      const resolve = variantStockConfirmResolver;
      variantStockConfirmResolver = null;
      if (resolve) resolve(result);
    }

    async function confirmBarcodeCreationSave() {
      const product = pendingBarcodeCreationProduct;
      closeBarcodeSaveConfirmModal();
      if (!product) return;
      if (!product.forceCreateNewProduct && window.SakamotoApi.findSimilarProducts) {
        setBusy(saveButton, true, "Checking...");
        try {
          const result = await window.SakamotoApi.findSimilarProducts(product);
          const similar = (result.products || result.candidates || [])[0];
          if (similar) {
            pendingBarcodeCreationProduct = product;
            showSimilarProductModal(similar);
            setBusy(saveButton, false, "Save Item");
            return;
          }
        } catch (error) {
          setStatus(error.message || "Unable to check for similar products.");
          setBusy(saveButton, false, "Save Item");
          return;
        }
      }
      await performSaveItem(product);
    }

    function openBarcodeSaveConfirmModal() {
      barcodeSaveConfirmModal.classList.add("open");
      barcodeSaveConfirmModal.hidden = false;
      barcodeSaveConfirmModal.setAttribute("aria-hidden", "false");
      barcodeSaveConfirmButton.focus({ preventScroll: true });
    }

    function closeBarcodeSaveConfirmModal() {
      barcodeSaveConfirmModal.classList.remove("open");
      barcodeSaveConfirmModal.hidden = true;
      barcodeSaveConfirmModal.setAttribute("aria-hidden", "true");
      pendingBarcodeCreationProduct = null;
      setBusy(saveButton, false, "Save Item");
    }

    function showSimilarProductModal(product) {
      pendingSimilarProduct = product;
      similarProductModal.querySelector("[data-similar-product-name]").textContent = product.name || product.productName || "";
      similarProductModal.querySelector("[data-similar-product-barcode]").textContent = product.barcode || "";
      similarProductModal.hidden = false;
      similarProductModal.setAttribute("aria-hidden", "false");
      similarProductUseButton.focus({ preventScroll: true });
    }

    function closeSimilarProductModal() {
      similarProductModal.hidden = true;
      similarProductModal.setAttribute("aria-hidden", "true");
      pendingSimilarProduct = null;
      pendingBarcodeCreationProduct = null;
      setBusy(saveButton, false, "Save Item");
    }

    async function useSimilarProduct() {
      if (!pendingBarcodeCreationProduct || !pendingSimilarProduct) return;
      const product = pendingBarcodeCreationProduct;
      product.useExistingProductId = pendingSimilarProduct.id;
      product.autoGenerateBarcode = false;
      product.barcode = pendingSimilarProduct.barcode || "";
      product.barcodeSource = pendingSimilarProduct.barcodeSource || pendingSimilarProduct.barcode_source || "system_generated";
      similarProductModal.hidden = true;
      similarProductModal.setAttribute("aria-hidden", "true");
      await performSaveItem(product);
    }

    async function createNewDespiteSimilarProduct() {
      if (!pendingBarcodeCreationProduct) return;
      const product = pendingBarcodeCreationProduct;
      product.forceCreateNewProduct = true;
      similarProductModal.hidden = true;
      similarProductModal.setAttribute("aria-hidden", "true");
      await performSaveItem(product);
    }

    async function findDuplicateProductInSelectedBranches(product) {
      if (!window.SakamotoApi.getProducts) return { hasDuplicate: false, branches: [], selectedCount: 0 };
      const identifiers = duplicateProductIdentifiers(product);
      const targetBranchIds = selectedTargetBranchIds(product);
      if (!hasDuplicateIdentifier(identifiers) || !targetBranchIds.length) return { hasDuplicate: false, branches: [], selectedCount: targetBranchIds.length };
      try {
        const result = await window.SakamotoApi.getProducts();
        const existingProducts = Array.isArray(result.products) ? result.products : [];
        const branchNamesById = selectedBranchNamesById();
        const duplicateBranches = [];
        existingProducts.forEach(function (existingProduct) {
          if (!matchesDuplicateProduct(existingProduct, identifiers)) return;
          productBranchIds(existingProduct).forEach(function (storeId) {
            if (!targetBranchIds.includes(Number(storeId))) return;
            duplicateBranches.push(branchNameForProductBranch(existingProduct, storeId, branchNamesById));
          });
        });
        return {
          hasDuplicate: duplicateBranches.length > 0,
          branches: uniqueBranchNames(duplicateBranches),
          selectedCount: targetBranchIds.length
        };
      } catch (error) {
        showError(error.message || "Unable to check existing products.");
        return null;
      }
    }

    function duplicateProductIdentifiers(product) {
      return {
        name: normalizeDuplicateProductName(product && (product.name || product.productName)),
        barcode: normalizeDuplicateProductCode(product && product.barcode),
        productCode: normalizeDuplicateProductCode(product && (product.productCode || product.product_code))
      };
    }

    function hasDuplicateIdentifier(identifiers) {
      return Boolean(identifiers && (identifiers.name || identifiers.barcode || identifiers.productCode));
    }

    function matchesDuplicateProduct(existingProduct, identifiers) {
      const existing = duplicateProductIdentifiers(existingProduct);
      return Boolean(
        (identifiers.name && existing.name === identifiers.name) ||
        (identifiers.barcode && (existing.barcode === identifiers.barcode || existing.productCode === identifiers.barcode)) ||
        (identifiers.productCode && (existing.productCode === identifiers.productCode || existing.barcode === identifiers.productCode))
      );
    }

    function normalizeDuplicateProductName(name) {
      return String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
    }

    function normalizeDuplicateProductCode(value) {
      return String(value || "").trim().toLowerCase();
    }

    function selectedTargetBranchIds(product) {
      const ids = productBranchIds(product);
      if (ids.length) return ids;
      if (!product.availableAllStores) return [];
      return uniqueStoresById(parseJson(page.dataset.availableStores) || []).map(function (store) {
        return Number(store.id);
      }).filter(function (id) {
        return Number.isInteger(id) && id > 0;
      });
    }

    function productBranchIds(product) {
      const ids = []
        .concat(product && product.storeIds || [])
        .concat(product && product.store_ids || [])
        .concat((product && (product.storeStocks || product.store_stocks) || []).map(function (stock) {
          return stock && (stock.storeId || stock.store_id);
        }));
      return Array.from(new Set(ids.map(Number).filter(function (id) {
        return Number.isInteger(id) && id > 0;
      })));
    }

    function selectedBranchNamesById() {
      const stores = uniqueStoresById(parseJson(page.dataset.availableStores) || []);
      const names = new Map(stores.map(function (store) {
        return [Number(store.id), store.name];
      }));
      page.querySelectorAll("[data-store-option]").forEach(function (checkbox) {
        const storeId = Number(checkbox.value);
        if (!Number.isInteger(storeId) || storeId <= 0) return;
        names.set(storeId, checkbox.dataset.storeName || names.get(storeId) || ("Branch " + storeId));
      });
      return names;
    }

    function branchNameForProductBranch(product, storeId, branchNamesById) {
      const ids = productBranchIds(product);
      const index = ids.indexOf(Number(storeId));
      const names = []
        .concat(product && product.storeNames || [])
        .concat(product && product.store_names || []);
      return String(names[index] || branchNamesById.get(Number(storeId)) || ("Branch " + storeId)).trim();
    }

    function uniqueBranchNames(names) {
      const seen = new Set();
      return (names || []).map(function (name) {
        return String(name || "").trim();
      }).filter(function (name) {
        const key = name.toLowerCase();
        if (!name || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    async function performSaveItem(product, options) {
      setBusy(saveButton, true, "Saving...");
      setSaveFeedback("Saving item...", "loading");
      try {
        const barcodeProductName = product.name;
        const barcodeBranchName = barcodeCreationMode ? selectedBranchSummary() : "";
        if (barcodeCreationMode) {
          if (product.useExistingProductId) {
            product.autoGenerateBarcode = false;
          } else {
            product.barcode = "";
            product.autoGenerateBarcode = true;
            product.barcodeSource = "system_generated";
            product.barcodeGeneratedAt = "";
          }
        }
        let saveResult = null;
        if (isEditMode && editProduct && window.SakamotoApi.updateProduct) {
          saveResult = await window.SakamotoApi.updateProduct(editProductId, product);
        } else {
          saveResult = await window.SakamotoApi.saveProduct(product);
        }
        const barcodeLabel = barcodeCreationMode && saveResult ? saveResult.barcodeLabel : null;
        const generatedBarcode = barcodeCreationMode
          ? (barcodeLabel && barcodeLabel.barcode || saveResult && saveResult.barcode)
          : product.barcode;
        if (barcodeCreationMode && (!barcodeLabel || !generatedBarcode)) {
          throw new Error("Item was saved, but its barcode details could not be loaded.");
        }
        if (isEditMode && saveResult && Array.isArray(saveResult.variants) && page.setProductVariants) {
          page.setProductVariants(saveResult.variants, saveResult.variants.length > 0, undefined, false);
        }
        let batchRefreshError = "";
        if (saveResult && shouldRefreshVariantBatchHistory(product)) {
          if (product.initialBatches.length) {
            page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
              panel.querySelectorAll("[data-variant-batch-group] [data-initial-batch-row]").forEach(function (row) {
                row.remove();
              });
              updateStoreInventoryPanel(page, panel);
            });
          }
          conversionBatchesLoaded = false;
          conversionBatchesError = "";
          existingConversionBatches = [];
          page.dataset.variantBatchHistoryLoaded = "false";
          page.dispatchEvent(new Event("productvariantschange", { bubbles: true }));
          try {
            await loadExistingConversionBatches(isEditMode ? editProductId : saveResult.id);
          } catch (error) {
            batchRefreshError = error && error.message ||
              "The item was saved, but its batch details could not be refreshed. Reload the page to verify them.";
            console.error("[product-save] item saved but variant batches could not be refreshed", error);
          }
        }
        if (barcodeCreationMode && generatedBarcode) {
          barcodeInput.value = generatedBarcode;
          console.log("[Barcode Generator] Barcode generated", { barcode: generatedBarcode, productName: barcodeProductName });
          console.log("[Barcode Generator] Barcode saved", { barcode: generatedBarcode, productName: barcodeProductName });
          console.log("[Barcode Generator] Product updated", { productId: saveResult && saveResult.id, productName: barcodeProductName });
          console.log("[Barcode Generator] Barcode status updated", { productId: saveResult && saveResult.id, status: "Generated" });
        }
        clearDraft();
        if (!isEditMode) resetAddItemForm({ preserveStores: true });
        const saveMessage = batchRefreshError || (product.variantConversionConfirmed
          ? "Item converted to variants. Stock was reconciled by branch."
          : (isEditMode ? "Item updated successfully." : "Item saved successfully."));
        setSaveFeedback(saveMessage, batchRefreshError ? "error" : "success");
        if (batchRefreshError) {
          setStatus(batchRefreshError);
          showError(batchRefreshError);
        } else if (options && options.newBranchAssignments && options.newBranchAssignments.length) {
          const branchNames = options.newBranchAssignments.map(function (branch) {
            return branch.name;
          }).join(", ");
          const openingStockWasEntered = options.newBranchAssignments.some(function (branch) {
            return Number(branch.openingStock || 0) > 0;
          });
          const branchSaveMessage = "Item updated. Available in " + branchNames + ". " +
            (openingStockWasEntered
              ? "Explicitly entered opening batches were saved."
              : "No opening stock was added automatically.");
          setBusy(saveButton, false, isEditMode ? "Update Item" : "Save Item");
          setStatus(branchSaveMessage);
          setSaveFeedback(branchSaveMessage, "success");
          options.newBranchAssignments.forEach(function (branch) {
            const purchaseOrderLink = document.createElement("a");
            purchaseOrderLink.className = "secondary-button";
            purchaseOrderLink.href = branchPurchaseOrderUrl(branch.id);
            purchaseOrderLink.textContent = "Create purchase order for " + branch.name;
            purchaseOrderLink.setAttribute("aria-label", purchaseOrderLink.textContent);
            saveFeedback.appendChild(document.createTextNode(" "));
            saveFeedback.appendChild(purchaseOrderLink);
          });
        } else {
          setBusy(saveButton, false, isEditMode ? "Update Item" : "Save Item");
          showSuccess(
            barcodeProductName,
            generatedBarcode,
            barcodeBranchName,
            barcodeLabel,
            saveResult && saveResult.registeredToBranches,
            barcodeLabel && barcodeLabel.variantLabels
          );
        }
      } catch (error) {
        if (!isEditMode && isDuplicateItemError(error)) {
          showDuplicateModal();
          setBusy(saveButton, false, "Save Item");
          return;
        }
        const message = error.message || "Unable to save item. Please try again.";
        setSaveFeedback(message, "error");
        showError(message);
        setBusy(saveButton, false, isEditMode ? "Update Item" : "Save Item");
      } finally {
        pendingBarcodeCreationProduct = null;
      }
    }

    function validateRequiredFields(options) {
      clearRequiredWarnings();
      const hasBranchSellingPrice = Boolean(page.querySelector("[data-product-variants]")) ||
        page.dataset.branchSellingPriceLayout === "true";
      const variantConversion = Boolean(options && options.variantConversion);
      const variantsEnabled = Boolean(page.querySelector("[data-variants-enabled]")?.checked);
      const savedVariantInventoryEdit = isEditMode &&
        page.dataset.hasSavedVariants === "true" &&
        variantsEnabled;
      if (!isEditMode || variantConversion || savedVariantInventoryEdit) {
        const batchError = initialBatchValidationError(page);
        if (batchError) {
          setStatus(batchError.message);
          showRequiredWarning(batchError.input, batchError.message);
          batchError.input.focus();
          return false;
        }
      }
      const branchInventoryProvidesPurchaseCosts = Boolean(page.querySelector("[data-branch-inventory]"));
      const openingBatchesProvidePurchaseCosts = (!isEditMode || variantConversion || savedVariantInventoryEdit) &&
        (branchInventoryProvidesPurchaseCosts || hasSelectedOpeningBatches(page));
      const requiredFields = barcodeCreationMode
        ? [
            { selector: "#item-name", label: "Item name" },
            { selector: "#category", label: "Category", invalidValue: "No category" },
            { selector: "#expiration-date", label: "Expiration Date" },
            { selector: "#price", label: "Selling Price" },
            { selector: "#in-stock", label: "In stock" },
            { selector: "#low-stock", label: "Low stock" },
            { selector: "#optimal-stock", label: "Optimal stock" }
          ]
        : [
            { selector: "#item-name", label: "Item name" },
            { selector: "#category", label: "Category", invalidValue: "No category" },
            { selector: "#expiration-date", label: "Expiration Date" },
            { selector: "#price", label: "Selling Price" },
            { selector: "#in-stock", label: "In stock" },
            { selector: "#low-stock", label: "Low stock" },
            { selector: "#optimal-stock", label: "Optimal stock" }
          ];
      if (hasBranchSellingPrice) {
        const optionalSelectors = ["#price", "#low-stock"];
        if (!isEditMode) optionalSelectors.push("#expiration-date");
        optionalSelectors.forEach(function (selector) {
          const fieldIndex = requiredFields.findIndex(function (field) {
            return field.selector === selector;
          });
          if (fieldIndex >= 0) requiredFields.splice(fieldIndex, 1);
        });
      }
      if (variantsEnabled && Number(page.dataset.productVariantCount || 0) < 1) {
        const message = "Add at least one variant before saving.";
        const variantNameInput = page.querySelector("[data-variant-name]");
        setStatus(message);
        if (variantNameInput) {
          showRequiredWarning(variantNameInput, message);
          variantNameInput.focus();
        }
        return false;
      }
      if (variantsEnabled && page.dataset.variantDefinitionsReadOnly === "true") {
        const branchPriceInputs = Array.from(page.querySelectorAll("[data-variant-store-price]"));
        const invalidPrice = branchPriceInputs.find(function (input) {
          const availability = Array.from(page.querySelectorAll("[data-variant-store-availability]")).find(function (checkbox) {
            return checkbox.dataset.variantId === input.dataset.variantId &&
              checkbox.dataset.storeId === input.dataset.storeId;
          });
          const value = String(input.value || "").trim();
          return availability && availability.checked &&
            (!value || !Number.isFinite(Number(value)) || Number(value) < 0);
        });
        if (invalidPrice) {
          const storeName = invalidPrice.dataset.storeName || "selected branch";
          const variantName = invalidPrice.dataset.variantLabel || "variant";
          const message = "Enter a valid selling price for " + variantName + " in " + storeName + ".";
          setStatus(message);
          showRequiredWarning(invalidPrice, message);
          invalidPrice.focus();
          return false;
        }
      }
      if (hasBranchSellingPrice && !variantsEnabled) {
        const selectedBranchRows = Array.from(page.querySelectorAll("[data-store-row]")).filter(function (row) {
          return isVisibleBranchSelectionRow(row) && row.querySelector("[data-store-option]")?.checked;
        });
        if (!selectedBranchRows.length) {
          const message = "Select at least one branch and enter its Selling Price.";
          setStatus(message);
          page.querySelector("[data-store-option]")?.focus();
          return false;
        }
        const missingPrice = selectedBranchRows.find(function (row) {
          const input = row.querySelector('[data-store-field="price"]');
          const rawPrice = String(input && input.value || "").trim();
          return !input || !rawPrice || !Number.isFinite(Number(rawPrice)) || Number(rawPrice) < 0;
        });
        if (missingPrice) {
          const input = missingPrice.querySelector('[data-store-field="price"]');
          const storeName = missingPrice.querySelector("[data-store-option]")?.dataset.storeName || "selected branch";
          const message = "Selling Price is required for " + storeName + ".";
          setStatus(message);
          if (input) {
            showRequiredWarning(input, message);
            input.focus();
          }
          return false;
        }
      }
      if (!isEditMode && page.querySelector("[data-product-variants]")) {
        const manualCost = page.querySelector("#default-purchase-cost");
        const supplierCost = page.querySelector("#cost");
        if (manualCost && supplierCost &&
            String(manualCost.value || "").trim() &&
            String(supplierCost.value || "").trim()) {
          const message = "Choose only one purchase cost source for this item.";
          setStatus(message);
          showRequiredWarning(manualCost, message);
          supplierCost.classList.add("field-error");
          supplierCost.setAttribute("aria-invalid", "true");
          manualCost.focus();
          return false;
        }
      }
      if (variantsEnabled) {
        const priceFieldIndex = requiredFields.findIndex(function (field) {
          return field.selector === "#price";
        });
        if (priceFieldIndex >= 0) requiredFields.splice(priceFieldIndex, 1);
      }
      if (!barcodeCreationMode && !isSystemGeneratedBarcodeEdit()) {
        requiredFields.unshift({ selector: "#product-code", label: "Barcode" });
      }
      if (hasSupplierSelected() && !openingBatchesProvidePurchaseCosts) {
        requiredFields.push({ selector: "#cost", label: "Supplier Cost", message: "Supplier Cost is required when a primary supplier is selected." });
      } else if (!openingBatchesProvidePurchaseCosts) {
        const manualCost = page.querySelector("#default-purchase-cost");
        if (manualCost && !manualCost.disabled) {
          requiredFields.push({ selector: "#default-purchase-cost", label: "Manual Purchase Cost", message: "Manual Purchase Cost is required when no primary supplier is selected." });
        } else if (selectedBranchManualCostMissing()) {
          setStatus("Manual Purchase Cost is required for each selected branch when no primary supplier is selected.");
          const firstMissing = firstSelectedBranchManualCostMissing();
          if (firstMissing) {
            showRequiredWarning(firstMissing, "Manual Purchase Cost is required.");
            firstMissing.focus();
          }
          return false;
        }
      }

      if (barcodeCreationMode) {
        return validateRequiredFieldList(requiredFields) && validateBarcodeCreationBranchStockFields();
      }

      return validateRequiredFieldList(requiredFields);
    }

    function validateBarcodeCreationBranchStockFields() {
      const requiredBranchFields = [
        ["inStock", "In stock"],
        ["lowStock", "Low stock"],
        ["optimalStock", "Optimal stock"]
      ];
      const selectedRows = Array.from(page.querySelectorAll("[data-store-row]")).filter(function (row) {
        return isVisibleBranchSelectionRow(row) && row.querySelector("[data-store-option]")?.checked;
      });
      for (const row of selectedRows) {
        const storeName = row.querySelector("[data-store-option]")?.dataset.storeName || row.querySelector('[data-label="Branch"]')?.textContent?.trim() || "selected branch";
        for (const entry of requiredBranchFields) {
          const control = row.querySelector('[data-store-field="' + entry[0] + '"]');
          if (!control || control.disabled) continue;
          if (String(control.value || "").trim()) continue;
          const message = entry[1] + " is required for " + storeName + ".";
          setStatus(message);
          showRequiredWarning(control, message);
          control.focus();
          return false;
        }
      }
      return true;
    }

    function validateRequiredFieldList(requiredFields) {
      for (const field of requiredFields) {
        const control = page.querySelector(field.selector);
        if (!control || control.disabled) continue;
        const fieldValue = String(control.value || "").trim();
        const isMissing = !fieldValue || (field.invalidValue && fieldValue === field.invalidValue);
        if (!isMissing) continue;

        const message = field.message || (field.label + " is required.");
        setStatus(message);
        showRequiredWarning(control, message);
        (control.id === "category" && categoryToggle ? categoryToggle : control).focus();
        return false;
      }

      return true;
    }

    function bindPricingRequirementBehavior() {
      updatePricingRequirementState();
      if (supplierSelect) {
        supplierSelect.addEventListener("change", updatePricingRequirementState);
      }
    }

    function hasSupplierSelected() {
      return Boolean(String(supplierSelect && supplierSelect.value || "").trim()) &&
        String(supplierSelect.value || "").trim() !== "No supplier" &&
        String(supplierSelect.value || "").trim() !== "Suppliers unavailable";
    }

    function updatePricingRequirementState() {
      const branchSellingPriceHeader = page.querySelector("[data-branch-selling-price-heading]");
      if (branchSellingPriceHeader) {
        setRequiredHeader(
          branchSellingPriceHeader,
          "Selling Price",
          !page.querySelector("[data-variants-enabled]")?.checked
        );
      }
      const supplierCost = page.querySelector("#cost");
      const manualCost = page.querySelector("#default-purchase-cost");
      if (page.dataset.addItemEditMode === "true") {
        setDynamicRequired(supplierCost, false, "Supplier Cost");
        setDynamicRequired(manualCost, false, "Manual Purchase Cost");
        page.querySelectorAll(".store-selection-card th[data-branch-cost-heading]").forEach(function (header) {
          setRequiredHeader(header, "Current Item Cost", false);
        });
        return;
      }
      setDynamicRequired(supplierCost, hasSupplierSelected(), "Supplier Cost");
      const branchInventoryProvidesPurchaseCosts = Boolean(page.querySelector("[data-branch-inventory]"));
      setDynamicRequired(manualCost, !hasSupplierSelected() && !branchInventoryProvidesPurchaseCosts, "Manual Purchase Cost");
      page.querySelectorAll(".store-selection-card th").forEach(function (header) {
        if (header.matches("[data-branch-cost-heading]")) {
          setRequiredHeader(
            header,
            "Manual Purchase Cost",
            !hasSupplierSelected() && !branchInventoryProvidesPurchaseCosts
          );
        }
      });
    }

    function configureEditBranchCosts() {
      if (page.dataset.addItemEditMode !== "true") return;
      const supplierCost = page.querySelector("#cost");
      if (supplierCost) {
        supplierCost.readOnly = true;
        supplierCost.setAttribute("aria-readonly", "true");
      }
      const manualCost = page.querySelector("#default-purchase-cost");
      if (manualCost) {
        manualCost.readOnly = true;
        manualCost.setAttribute("aria-readonly", "true");
      }
      page.querySelectorAll("[data-store-row]").forEach(function (row) {
        const costCell = row.querySelector("[data-current-branch-cost-cell]");
        if (costCell) costCell.dataset.label = "Current Item Cost";
        const costInput = row.querySelector('[data-store-field="defaultPurchaseCost"]');
        if (costInput) {
          costInput.readOnly = true;
          costInput.setAttribute("aria-readonly", "true");
          costInput.setAttribute("aria-label", "Current item cost for " +
            (row.querySelector("[data-store-option]")?.dataset.storeName || "store"));
        }
      });
      const storeCard = page.querySelector(".store-selection-card");
      if (storeCard && !storeCard.querySelector("[data-branch-cost-guidance]")) {
        const note = document.createElement("p");
        note.className = "branch-cost-guidance";
        note.dataset.branchCostGuidance = "true";
        note.textContent = "Current Item Cost is read-only. It updates when you record a supplier or manual purchase in Inventory Management.";
        const heading = storeCard.querySelector(".section-heading");
        if (heading) heading.insertAdjacentElement("afterend", note);
      }
      updatePricingRequirementState();
    }

    function setDynamicRequired(control, required, labelText) {
      if (!control) return;
      control.required = Boolean(required);
      control.setAttribute("aria-required", required ? "true" : "false");
      setRequiredLabel(control.id, labelText, required);
    }

    function applyStaticRequiredIndicators() {
      const requiredEntries = barcodeCreationMode
        ? [
            ["item-name", "Item name"],
            ["category", "Category"],
            ["expiration-date", "Expiration Date"],
            ["price", "Selling Price"],
            ["in-stock", "In stock"],
            ["low-stock", "Low stock"],
            ["optimal-stock", "Optimal stock"]
          ]
        : [
            ["item-name", "Item name"],
            ["category", "Category"],
            ["expiration-date", "Expiration Date"],
            ["price", "Selling Price"],
            ["in-stock", "In stock"],
            ["low-stock", "Low stock"],
            ["optimal-stock", "Optimal stock"]
          ];
      if (page.querySelector("[data-product-variants]") || page.dataset.branchSellingPriceLayout === "true") {
        const priceEntryIndex = requiredEntries.findIndex(function (entry) {
          return entry[0] === "price";
        });
        if (priceEntryIndex >= 0) requiredEntries.splice(priceEntryIndex, 1);
      }
      if (!barcodeCreationMode) {
        setRequiredLabel("product-code", "Barcode", !isSystemGeneratedBarcodeEdit());
      }
      requiredEntries.forEach(function (entry) {
        setRequiredLabel(entry[0], entry[1], true);
      });
    }

    function setRequiredLabel(controlId, labelText, required) {
      const label = page.querySelector('label[for="' + controlId + '"]');
      if (!label) return;
      label.textContent = labelText;
      label.querySelectorAll(".required-marker").forEach(function (marker) {
        marker.remove();
      });
      if (!required) return;
      const marker = document.createElement("span");
      marker.className = "required-marker";
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = "*";
      label.appendChild(marker);
    }

    function setRequiredHeader(header, headerText, required) {
      header.textContent = headerText;
      header.querySelectorAll(".required-marker").forEach(function (marker) {
        marker.remove();
      });
      if (!required) return;
      const marker = document.createElement("span");
      marker.className = "required-marker";
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = "*";
      header.appendChild(marker);
    }

    function selectedBranchManualCostMissing() {
      return Boolean(firstSelectedBranchManualCostMissing());
    }

    function firstSelectedBranchManualCostMissing() {
      const selectedRows = Array.from(page.querySelectorAll("[data-store-row]")).filter(function (row) {
        return isVisibleBranchSelectionRow(row) && row.querySelector("[data-store-option]")?.checked;
      });
      const row = selectedRows.find(function (storeRow) {
        const input = storeRow.querySelector('[data-store-field="defaultPurchaseCost"]');
        return input && String(input.value || "").trim() === "";
      });
      return row ? row.querySelector('[data-store-field="defaultPurchaseCost"]') : null;
    }

    function clearRequiredWarnings() {
      page.querySelectorAll(".required-warning").forEach(function (warning) {
        warning.remove();
      });
      page.querySelectorAll(".field-error").forEach(function (control) {
        control.classList.remove("field-error");
        control.removeAttribute("aria-invalid");
      });
      page.querySelectorAll('[aria-invalid="true"]').forEach(function (control) {
        control.removeAttribute("aria-invalid");
      });
    }

    function showRequiredWarning(control, message) {
      const field = control.closest(".field") || control.closest("td");
      if (!field) return;
      const visibleControl = control.id === "category" && categoryToggle ? categoryToggle : control;
      visibleControl.classList.add("field-error");
      visibleControl.setAttribute("aria-invalid", "true");
      control.setAttribute("aria-invalid", "true");
      const warning = document.createElement("span");
      warning.className = "required-warning";
      warning.textContent = message;
      field.appendChild(warning);
    }

    function fillProduct(product) {
      // Overwrite (not fill-if-empty): the current barcode's data must fully
      // replace the previous lookup result. The previous result was already
      // cleared by resetOffLookupState at lookup start.
      setOffValue("#item-name", product.name);
      setOffValue("#description", product.description);
      setOffValue("#product-code", product.barcode);
      if (product.barcode) setOffValue("#barcode", product.barcode);
      setCategoryIfEmpty(product.category);
      page.dataset.offBrand = product.brand || "";
      page.dataset.offQuantity = product.quantity || "";
      page.dataset.offImageUrl = product.imageUrl || "";
      page.dataset.offRaw = JSON.stringify(product.raw || null);
      page.dataset.offProductId = product.id ? String(product.id) : "";
      page.dataset.offLookupBarcode = product.id && product.barcode
        ? normalizeLookupBarcode(product.barcode)
        : "";
      if (product.id && product.hasVariants && typeof page.setProductVariants === "function") {
        page.setProductVariants(product.variants || [], true, [], false, { readOnly: true });
      }
    }

    function setOffValue(selector, fieldValue) {
      const input = page.querySelector(selector);
      if (!input) return;
      input.value = String(fieldValue || "").trim();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function setValue(selector, value) {
      const input = page.querySelector(selector);
      if (input && value !== undefined && value !== null) input.value = value;
    }

    function setValueIfEmpty(selector, fieldValue) {
      const input = page.querySelector(selector);
      const nextValue = String(fieldValue || "").trim();
      if (!input || !nextValue || String(input.value || "").trim()) return;
      input.value = nextValue;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function setCategoryIfEmpty(categoryName) {
      const nextValue = String(categoryName || "").trim();
      if (!categorySelect || !nextValue || (categorySelect.value && categorySelect.value !== "No category")) return;
      const exists = Array.from(categorySelect.options).some(function (option) {
        return option.value === nextValue;
      });
      if (!exists) {
        const option = document.createElement("option");
        option.value = nextValue;
        option.textContent = nextValue;
        categorySelect.appendChild(option);
      }
      categorySelect.value = nextValue;
      syncCategorySelectionLabel();
      renderCategoryDropdownOptions();
      categorySelect.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function setStatus(message, options) {
      status.textContent = message || "";
      const isErrorMessage = /required|failed|unable|not found|error|invalid/i.test(message || "");
      status.classList.toggle("loading", Boolean(options && options.loading));
      status.classList.toggle("success", !isErrorMessage && /successfully|saved|found|loaded/i.test(message || ""));
      status.classList.toggle("error", isErrorMessage);
      status.style.color = status.classList.contains("success") ? "#267348" : "";
      if (status.classList.contains("error")) status.style.color = "#a11313";
      if (status.classList.contains("loading")) status.style.color = "#4f5f76";
    }

    function setSaveFeedback(message, state) {
      saveFeedback.textContent = message || "";
      saveFeedback.className = "save-item-feedback" + (state ? " " + state : "");
    }

    function showError(message) {
      setStatus(message);
      generatedBarcodeLabels = [];
      successModal.querySelector("#save-confirmation-title").textContent = "Unable to save item";
      successMessage.textContent = message;
      successModal.classList.remove("barcode-success-modal");
      delete successModal.dataset.generatedBarcode;
      delete successModal.dataset.generatedProduct;
      delete successModal.dataset.generatedBranch;
      delete successModal.dataset.generatedPrice;
      delete successModal.dataset.generatedExpirationDate;
      if (downloadBarcodeButton) downloadBarcodeButton.hidden = true;
      if (printBarcodeButton) printBarcodeButton.hidden = true;
      successModal.classList.add("open", "error");
      successModal.hidden = false;
      successModal.setAttribute("aria-hidden", "false");
    }

    function configureNewBranchPurchaseOrderAction(storeIds) {
      const branchLabel = successModal.querySelector("[data-new-branch-label]");
      if (!newBranchSelect || !createBranchPurchaseOrderButton || !branchLabel) return;
      const branches = Array.from(new Set((Array.isArray(storeIds) ? storeIds : []).map(Number).filter(function (storeId) {
        return Number.isInteger(storeId) && storeId > 0;
      }))).map(function (storeId) {
        const checkbox = Array.from(page.querySelectorAll("[data-store-option]")).find(function (input) {
          return Number(input.value) === storeId;
        });
        return {
          id: storeId,
          name: checkbox && checkbox.dataset.storeName || "Branch " + storeId
        };
      });
      branchLabel.hidden = branches.length < 2;
      createBranchPurchaseOrderButton.hidden = branches.length === 0;
      newBranchSelect.innerHTML = branches.map(function (branch) {
        return '<option value="' + escapeHtml(branch.id) + '">' + escapeHtml(branch.name) + "</option>";
      }).join("");
      if (branches.length === 1) {
        createBranchPurchaseOrderButton.textContent = "Create purchase order for " + branches[0].name;
      } else {
        createBranchPurchaseOrderButton.textContent = "Create purchase order";
      }
    }

    function showSuccess(itemName, generatedBarcode, storeName, barcodeLabel, registeredToBranches, variantLabels) {
      if (barcodeCreationMode) {
        const savedBarcode = barcodeLabel && barcodeLabel.barcode || generatedBarcode || "";
        const savedProductName = barcodeLabel && barcodeLabel.productName || itemName || "";
        const savedBranchName = barcodeLabel && barcodeLabel.storeName || storeName || "";
        const savedPrice = barcodeLabel && barcodeLabel.price;
        const savedExpirationDate = barcodeLabel && barcodeLabel.expirationDate;
        generatedBarcodeLabels = [{
          barcode: savedBarcode,
          productName: savedProductName,
          storeName: savedBranchName,
          price: savedPrice,
          expirationDate: savedExpirationDate
        }].concat(Array.isArray(variantLabels) ? variantLabels.map(function (label) {
          return Object.assign({}, label, { storeName: savedBranchName });
        }) : []).filter(function (label) { return Boolean(label.barcode); });
        setStatus("Item successfully added. " + generatedBarcodeLabels.length + " barcode label(s) generated.");
        successModal.querySelector("#save-confirmation-title").textContent = "Barcode Generated Successfully";
        successModal.classList.add("barcode-success-modal");
        successMessage.innerHTML = generatedBarcodeLabels.map(function (label, index) {
          return '<div class="barcode-success-preview"><strong>' + escapeHtml(label.productName || savedProductName) +
            '</strong><canvas class="barcode-success-canvas" data-generated-barcode-label="' + index +
            '" role="img" aria-label="Generated barcode label"></canvas><p class="barcode-success-error" data-barcode-render-error hidden></p></div>';
        }).join("");
        successModal.dataset.generatedBarcode = savedBarcode;
        successModal.dataset.generatedProduct = savedProductName;
        successModal.dataset.generatedBranch = savedBranchName;
        successModal.dataset.generatedPrice = savedPrice === null || savedPrice === undefined ? "" : String(savedPrice);
        successModal.dataset.generatedExpirationDate = savedExpirationDate || "";
        successMessage.querySelectorAll("[data-generated-barcode-label]").forEach(function (barcodeCanvas) {
          const label = generatedBarcodeLabels[Number(barcodeCanvas.dataset.generatedBarcodeLabel)];
          renderBarcodeLabel(barcodeCanvas, label, barcodeCanvas.parentElement.querySelector("[data-barcode-render-error]"));
        });
        if (downloadBarcodeButton) downloadBarcodeButton.hidden = false;
        if (printBarcodeButton) printBarcodeButton.hidden = false;
        if (closeActionButton) closeActionButton.hidden = false;
        stayButton.hidden = true;
        viewItemsButton.hidden = true;
      } else {
        setStatus(isEditMode ? "Item successfully updated." : "Item successfully added.");
        successModal.querySelector("#save-confirmation-title").textContent = isEditMode ? "Item updated" : "Item saved";
        successModal.classList.remove("barcode-success-modal");
        successMessage.textContent = itemName
          ? itemName + (isEditMode ? " was updated." : " was added to your item list.")
          : (isEditMode ? "The item was updated." : "The item was added to your item list.");
        if (downloadBarcodeButton) downloadBarcodeButton.hidden = true;
        if (printBarcodeButton) printBarcodeButton.hidden = true;
        if (closeActionButton) closeActionButton.hidden = true;
        stayButton.hidden = false;
        viewItemsButton.hidden = false;
        configureNewBranchPurchaseOrderAction(registeredToBranches);
        stayButton.textContent = "Stay here";
        viewItemsButton.textContent = "View items now";
      }
      successModal.classList.add("open");
      successModal.classList.remove("error");
      successModal.hidden = false;
      successModal.setAttribute("aria-hidden", "false");
    }

    function printGeneratedBarcode() {
      if (generatedBarcodeLabels.length > 1) {
        printAllGeneratedBarcodes();
        return;
      }
      const barcode = successModal.dataset.generatedBarcode || barcodeInput.value || "";
      if (!barcode) return;
      const productName = successModal.dataset.generatedProduct || value(page, "#item-name") || "Product";
      const storeName = successModal.dataset.generatedBranch || "Sakamoto Convenience Store";
      const price = successModal.dataset.generatedPrice;
      const expirationDate = successModal.dataset.generatedExpirationDate;
      const barcodeConfig = barcodeRenderConfig(barcode);
      const jsBarcodeSrc = window.location.origin + "/assets/vendor/jsbarcode/JsBarcode.all.min.js";
      const printWindow = window.open("", "_blank", "width=520,height=420");
      if (!printWindow) return;
      let redirectedAfterPrint = false;
      const redirectAfterPrint = function () {
        if (redirectedAfterPrint) return;
        redirectedAfterPrint = true;
        window.removeEventListener("message", handlePrintMessage);
        if (printClosedTimer) window.clearInterval(printClosedTimer);
        goToItemList();
      };
      const handlePrintMessage = function (event) {
        if (event.source !== printWindow) return;
        if (!event.data || event.data.type !== "sakamoto:barcode-print-complete") return;
        redirectAfterPrint();
      };
      window.addEventListener("message", handlePrintMessage);
      const printClosedTimer = window.setInterval(function () {
        if (printWindow.closed) redirectAfterPrint();
      }, 500);
      printWindow.document.write(
        '<!doctype html><html><head><title>Print Barcode</title><style>' +
        'body{font-family:Arial,Helvetica,sans-serif;margin:0;padding:24px;background:#f4f4f4;color:#111}' +
        '.toolbar{display:flex;justify-content:flex-end;gap:8px;margin-bottom:16px}.toolbar button{min-height:34px;border:1px solid #333;background:#333;color:#fff;padding:0 12px;cursor:pointer}' +
        '.label{background:#fff;border:1px solid #111;padding:18px 24px;text-align:center;width:360px;margin:0 auto}' +
        '.store{font-size:13px;font-weight:700;margin-bottom:8px}.product{font-size:16px;font-weight:700;margin-bottom:12px}.barcode-image{display:flex;justify-content:center;align-items:center;min-height:108px;margin-bottom:8px}.barcode-svg{width:320px;max-width:100%;height:auto}.code{font-size:18px;font-weight:700;letter-spacing:1px;text-align:center}.secondary{font-size:12px;font-weight:400;color:#6B7280;text-align:center;margin-top:4px}.barcode-error{font-size:12px;color:#b00020;margin-top:8px}' +
        '@page{size:auto;margin:12mm}@media print{body{background:#fff;padding:0}.toolbar{display:none}.label{margin:0 auto;border:0;width:360px;break-inside:avoid}.barcode-svg{width:320px}}' +
        '</style></head><body><div class="toolbar"><button onclick="window.print()">Print</button></div><div class="label"><div class="store">' +
        escapeHtml(storeName) + '</div><div class="product">' + escapeHtml(productName) + '</div><div class="barcode-image" aria-label="Barcode image"><svg id="barcode-svg" class="barcode-svg"></svg></div><div class="code">' +
        escapeHtml(barcode) + '</div><div class="secondary">Price: ' + escapeHtml(formatBarcodePrice(price)) + '</div><div class="secondary">Exp. Date: ' + escapeHtml(formatBarcodeExpirationDate(expirationDate)) + '</div><div class="barcode-error" id="barcode-error" hidden></div></div><script src="' + escapeHtml(jsBarcodeSrc) + '"><\/script><script>(function(){var barcodeValue=' + JSON.stringify(barcode) + ';var barcodeFormat=' + JSON.stringify(barcodeConfig.format) + ';function renderBarcode(){var error=document.getElementById(\"barcode-error\");try{if(!window.JsBarcode)throw new Error(\"Barcode library failed to load.\");JsBarcode(\"#barcode-svg\",barcodeValue,{format:barcodeFormat,width:2,height:92,displayValue:false,margin:0,lineColor:\"#000000\",background:\"#ffffff\"});}catch(err){error.hidden=false;error.textContent=err.message||\"Unable to render barcode.\";}}if(document.readyState===\"loading\"){document.addEventListener(\"DOMContentLoaded\",renderBarcode);}else{renderBarcode();}var sent=false;function notify(){if(sent)return;sent=true;if(window.opener&&!window.opener.closed){window.opener.postMessage({type:\"sakamoto:barcode-print-complete\"},\"*\");}}window.addEventListener(\"afterprint\",function(){notify();try{window.close();}catch(error){}});window.addEventListener(\"beforeunload\",notify);})();<\/script></body></html>'
      );
      printWindow.document.close();
    }

    function printAllGeneratedBarcodes() {
      const labels = generatedBarcodeLabels.filter(function (label) { return Boolean(label.barcode); });
      const printWindow = window.open("", "_blank", "width=800,height=700");
      if (!printWindow || !labels.length) return;
      const cards = labels.map(function (label, index) {
        return '<section class="label"><strong>' + escapeHtml(label.storeName || "Sakamoto Convenience Store") +
          '</strong><h2>' + escapeHtml(label.productName || "Product") + '</h2><svg id="code-' + index + '"></svg><p>' +
          escapeHtml(label.barcode) + '</p><small>Price: ' + escapeHtml(formatBarcodePrice(label.price)) +
          ' | Exp. Date: ' + escapeHtml(formatBarcodeExpirationDate(label.expirationDate)) + '</small></section>';
      }).join("");
      const labelsJson = JSON.stringify(labels).replace(/</g, "\\u003c");
      const jsBarcodeSrc = window.location.origin + "/assets/vendor/jsbarcode/JsBarcode.all.min.js";
      const renderScript = "var labels=" + labelsJson + ";labels.forEach(function(label,index){var code=String(label.barcode||'');JsBarcode('#code-'+index,code,{format:/^\\d{13}$/.test(code)?'EAN13':'CODE128',width:2,height:92,displayValue:false,margin:0});});window.addEventListener('afterprint',function(){try{if(window.opener&&!window.opener.closed)window.opener.focus();window.close();}catch(error){}});window.addEventListener('load',function(){window.print();});";
      printWindow.document.write('<!doctype html><html><head><title>Print Barcode Labels</title><style>body{font:14px Arial,sans-serif;padding:18px}.label{border:1px solid #111;text-align:center;width:340px;padding:18px;margin:0 auto 12mm;break-inside:avoid}.label h2{font-size:17px}.label svg{display:block;width:300px;height:100px;margin:auto}.label p{font-size:16px;font-weight:bold;margin:4px}.label small{color:#555}@media print{body{padding:0}}</style></head><body>' + cards + '<scr' + 'ipt src="' + escapeHtml(jsBarcodeSrc) + '"></scr' + 'ipt><scr' + 'ipt>' + renderScript + '</scr' + 'ipt></body></html>');
      printWindow.document.close();
    }

    function downloadGeneratedBarcodeImage() {
      if (generatedBarcodeLabels.length > 1) {
        generatedBarcodeLabels.forEach(function (label, index) {
          if (!label.barcode) return;
          const canvas = document.createElement("canvas");
          renderBarcodeLabel(canvas, label, null, function () {
            window.setTimeout(function () {
              const filename = (label.productName || "barcode").toLowerCase()
                .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + "-" + label.barcode + ".png";
              const download = document.createElement("a");
              download.href = canvas.toDataURL("image/png");
              download.download = filename;
              document.body.appendChild(download);
              download.click();
              download.remove();
            }, index * 350);
          });
        });
        return;
      }
      const barcode = successModal.dataset.generatedBarcode || "";
      if (!barcode) return;
      const canvas = document.createElement("canvas");
      renderBarcodeLabel(canvas, {
        barcode: barcode,
        storeName: successModal.dataset.generatedBranch,
        productName: successModal.dataset.generatedProduct,
        price: successModal.dataset.generatedPrice,
        expirationDate: successModal.dataset.generatedExpirationDate
      }, successMessage.querySelector("[data-barcode-render-error]"), function () {
          const filenameBase = (successModal.dataset.generatedProduct || "barcode")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "barcode";
          const download = document.createElement("a");
          download.href = canvas.toDataURL("image/png");
          download.download = filenameBase + "-" + barcode + ".png";
          document.body.appendChild(download);
          download.click();
          download.remove();
      });
    }

    function renderBarcodeLabel(canvas, details, errorElement, onRendered) {
      ensureJsBarcode(function (error) {
        if (error) {
          if (errorElement) {
            errorElement.hidden = false;
            errorElement.textContent = error.message || "Unable to load barcode renderer.";
          }
          return;
        }
        try {
          window.SakamotoBarcodeImageRenderer.render(canvas, details);
          if (errorElement) {
            errorElement.hidden = true;
            errorElement.textContent = "";
          }
          if (onRendered) onRendered(canvas);
        } catch (renderError) {
          if (errorElement) {
            errorElement.hidden = false;
            errorElement.textContent = renderError.message || "Unable to render barcode image.";
          }
        }
      });
    }

    function formatBarcodePrice(value) {
      if (value === null || value === undefined || String(value).trim() === "") return "—";
      const price = Number(value);
      return Number.isFinite(price) ? "₱" + price.toFixed(2) : "—";
    }

    function formatBarcodeExpirationDate(value) {
      const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) return "N/A";
      const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      if (Number.isNaN(date.getTime())) return "N/A";
      return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
    }

    function barcodeRenderConfig(rawBarcode) {
      const normalized = String(rawBarcode || "").trim();
      return { format: isValidEan13(normalized) ? "EAN13" : "CODE128" };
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

    function isValidEan13(value) {
      if (!/^\d{13}$/.test(value)) return false;
      const digits = value.split("").map(Number);
      const checksum = digits.slice(0, 12).reduce(function (sum, digit, index) {
        return sum + digit * (index % 2 === 0 ? 1 : 3);
      }, 0);
      return (10 - (checksum % 10)) % 10 === digits[12];
    }

    function selectedBranchSummary() {
      if (page.querySelector("[data-all-stores]")?.checked) return "All Branches";
      const names = Array.from(page.querySelectorAll("[data-store-row]")).filter(function (row) {
        return row.querySelector("[data-store-option]")?.checked;
      }).map(function (row) {
        const label = row.querySelector(".store-option-name, [data-store-name]");
        return String(label ? label.textContent : row.textContent || "").trim().replace(/\s+/g, " ");
      }).filter(Boolean);
      return names.length ? names.join(", ") : "Sakamoto Convenience Store";
    }

    function isDuplicateItemError(error) {
      return /item already registered|duplicate/i.test(error && error.message || "");
    }

    function showDuplicateModal(duplicateInfo) {
      const branches = duplicateInfo && Array.isArray(duplicateInfo.branches) ? duplicateInfo.branches : [];
      const isMultiBranchConflict = branches.length > 0 && Number(duplicateInfo && duplicateInfo.selectedCount || 0) > 1;
      const message = duplicateModal.querySelector("[data-duplicate-item-message]");
      const summary = duplicateModal.querySelector("[data-duplicate-item-summary]");
      const details = duplicateModal.querySelector("[data-duplicate-branch-details]");
      const list = duplicateModal.querySelector("[data-duplicate-branch-list]");
      if (message) {
        message.textContent = isMultiBranchConflict
          ? "This item is already registered in one or more selected branches."
          : "Item already registered in this branch.";
      }
      if (summary) {
        summary.textContent = isMultiBranchConflict
          ? "Uncheck the branch(es) where this item already exists to continue registration."
          : "Use Stock Adjustment to update inventory.";
      }
      if (details && list) {
        details.hidden = !isMultiBranchConflict;
        list.innerHTML = branches.map(function (branchName) {
          return "<li>" + escapeHtml(branchName) + "</li>";
        }).join("");
      }
      setStatus(isMultiBranchConflict
        ? "Item already registered in one or more selected branches."
        : "Item already registered in this branch.");
      duplicateModal.hidden = false;
      duplicateModal.setAttribute("aria-hidden", "false");
      const actionButton = duplicateModal.querySelector("[data-stock-adjustment-link]");
      if (actionButton) actionButton.focus();
    }

    function closeDuplicateModal() {
      duplicateModal.hidden = true;
      duplicateModal.setAttribute("aria-hidden", "true");
      focusBarcodeField(true);
    }

    function goToItemList() {
      window.location.href = itemListHref;
    }

    function branchPurchaseOrderUrl(storeId) {
      const destination = page.classList.contains("manager-page")
        ? "../../inventory-management/add-purchase-order.html"
        : "../../inventory/add-purchase-order.html";
      return destination + "?storeId=" + encodeURIComponent(storeId) +
        "&productId=" + encodeURIComponent(editProductId);
    }

    function closeSuccessModal() {
      successModal.classList.remove("open");
      successModal.classList.remove("error");
      successModal.hidden = true;
      successModal.setAttribute("aria-hidden", "true");
      const innerDialog = successModal.querySelector(".save-confirmation-dialog");
      if (innerDialog) {
        innerDialog.removeAttribute("aria-hidden");
        if ("inert" in innerDialog) innerDialog.inert = false;
      }
      setBusy(saveButton, false, isEditMode ? "Update Item" : "Save Item");
      if (barcodeCreationMode && successModal.classList.contains("barcode-success-modal")) {
        goToItemList();
        return;
      }
      if (barcodeCreationMode) {
        const itemNameInput = page.querySelector("#item-name");
        if (itemNameInput) itemNameInput.focus({ preventScroll: true });
      } else {
        focusBarcodeField(true);
      }
    }

    async function setupDraftRestore(categoriesReady, suppliersReady, storesReady) {
      await Promise.allSettled([categoriesReady, suppliersReady, storesReady]);
      const draft = readDraft();
      if (!draft) {
        draftRestoreDone = true;
        updateDiscardDraftVisibility();
        announceBarcodeCreationReady();
        return;
      }

      suppressDraftSave = true;
      const draftValues = draft.values || {};
      try {
        restoreDraft(draft);
        draftRestoreDone = true;
        updateDiscardDraftVisibility();
        setStatus(barcodeCreationMode && draftValues.barcode ? "Reserved barcode: " + draftValues.barcode : barcodeHintText);
      } finally {
        suppressDraftSave = false;
        announceBarcodeCreationReady();
      }
    }

    function bindDraftAutosave() {
      page.addEventListener("input", scheduleDraftSave);
      page.addEventListener("change", scheduleDraftSave);
      window.addEventListener("beforeunload", saveDraft);
    }

    function scheduleDraftSave() {
      if (isEditMode || suppressDraftSave) return;
      if (draftSaveTimer) window.clearTimeout(draftSaveTimer);
      draftSaveTimer = window.setTimeout(saveDraft, 300);
    }

    function saveDraft() {
      if (isEditMode || suppressDraftSave || !draftRestoreDone) return;
      const draft = collectDraft();
      if (!draft || !draftHasContent(draft)) {
        clearDraft();
        return;
      }

      try {
        window.localStorage.setItem(draftStorageKey, JSON.stringify(draft));
        updateDiscardDraftVisibility();
      } catch (error) {
        setStatus("Unable to save draft in this browser.");
      }
    }

    function readDraft() {
      try {
        const raw = window.localStorage.getItem(draftStorageKey);
        if (!raw) return null;
        const draft = JSON.parse(raw);
        const expectedPage = barcodeCreationMode ? "barcode-creation" : "add-item";
        if (!draft || draft.version !== 1 || draft.page !== expectedPage) return null;
        return draft;
      } catch (error) {
        window.localStorage.removeItem(draftStorageKey);
        return null;
      }
    }

    function clearDraft() {
      if (draftSaveTimer) {
        window.clearTimeout(draftSaveTimer);
        draftSaveTimer = null;
      }
      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch (error) {}
      updateDiscardDraftVisibility();
    }

    function discardDraft() {
      suppressDraftSave = true;
      clearDraft();
      resetAddItemForm();
      suppressDraftSave = true;
      clearRequiredWarnings();
      setStatus(barcodeHintText);
      if (discardDraftButton) discardDraftButton.hidden = true;
      if (!barcodeCreationMode) focusBarcodeField(true);
      suppressDraftSave = false;
    }

    function updateDiscardDraftVisibility() {
      if (!discardDraftButton || isEditMode) return;
      try {
        discardDraftButton.hidden = !window.localStorage.getItem(draftStorageKey);
      } catch (error) {
        discardDraftButton.hidden = true;
      }
    }

    function collectDraft() {
      return {
        version: 1,
        page: barcodeCreationMode ? "barcode-creation" : "add-item",
        savedAt: Date.now(),
        values: {
          barcode: barcodeCreationMode ? "" : value(page, "#barcode"),
          productCode: value(page, "#product-code"),
          itemName: value(page, "#item-name"),
          category: value(page, "#category"),
          categorySearch: categorySearch ? categorySearch.value : "",
          description: value(page, "#description"),
          expirationDate: value(page, "#expiration-date"),
          isAvailable: Boolean(page.querySelector(".check-row input")?.checked),
          soldBy: page.querySelector("input[name='sold-by']:checked")?.parentElement?.textContent?.trim() || "Each",
          price: value(page, "#price"),
          cost: value(page, "#cost"),
          primarySupplier: value(page, "#primary-supplier"),
          productVariantsEnabled: Boolean(page.querySelector("[data-variants-enabled]")?.checked),
          productVariants: page.getProductVariants ? page.getProductVariants() : [],
          branchInventoryBatches: collectBranchInventoryDraft(page),
          inStock: value(page, "#in-stock"),
          lowStock: value(page, "#low-stock"),
          optimalStock: value(page, "#optimal-stock"),
          defaultPurchaseCost: value(page, "#default-purchase-cost"),
          stockUnit: page.querySelector(".stock-unit-select")?.value || "kg",
          allStores: Boolean(page.querySelector("[data-all-stores]")?.checked),
          branches: collectDraftStores(),
          offBrand: page.dataset.offBrand || "",
          offProductId: page.dataset.offProductId || "",
          offLookupBarcode: page.dataset.offLookupBarcode || "",
          offQuantity: page.dataset.offQuantity || "",
          offImageUrl: page.dataset.offImageUrl || "",
          offRaw: page.dataset.offRaw || ""
        }
      };
    }

    function collectDraftStores() {
      return Array.from(page.querySelectorAll("[data-store-row]")).map(function (row) {
        const checkbox = row.querySelector("[data-store-option]");
        const storeId = Number(checkbox && checkbox.value);
        if (!Number.isInteger(storeId) || storeId <= 0) return null;
        return {
          storeId: storeId,
          checked: Boolean(checkbox.checked),
          inStock: row.querySelector('[data-store-field="inStock"]')?.value || "",
          lowStock: row.querySelector('[data-store-field="lowStock"]')?.value || "",
          optimalStock: row.querySelector('[data-store-field="optimalStock"]')?.value || "",
          defaultPurchaseCost: row.querySelector('[data-store-field="defaultPurchaseCost"]')?.value || "",
          price: row.querySelector('[data-store-field="price"]')?.value || ""
        };
      }).filter(Boolean);
    }

    function draftHasContent(draft) {
      const values = draft && draft.values || {};
      const simpleValues = [
        "barcode", "productCode", "itemName", "description", "expirationDate",
        "price", "cost", "inStock", "lowStock", "optimalStock", "defaultPurchaseCost"
      ];
      if (values.category && values.category !== "No category") return true;
      if (values.categorySearch && values.categorySearch !== values.category && values.categorySearch !== "No category") return true;
      if (values.primarySupplier && values.primarySupplier !== "No supplier" && values.primarySupplier !== "Suppliers unavailable") return true;
      if (values.isAvailable === false) return true;
      if (String(values.soldBy || "").toLowerCase().includes("weight")) return true;
      if (values.allStores === false) return true;
      if (values.productVariantsEnabled || (Array.isArray(values.productVariants) && values.productVariants.length)) return true;
      if (Array.isArray(values.branchInventoryBatches) && values.branchInventoryBatches.length) return true;
      if (simpleValues.some(function (key) { return String(values[key] || "").trim(); })) return true;
      return Array.isArray(values.branches) && values.branches.some(function (branch) {
        return branch.checked === false ||
          String(branch.inStock || "").trim() ||
          String(branch.lowStock || "").trim() ||
          String(branch.optimalStock || "").trim() ||
          String(branch.defaultPurchaseCost || "").trim() ||
          String(branch.price || "").trim();
      });
    }

    function restoreDraft(draft) {
      const values = draft.values || {};
      if (!barcodeCreationMode) setValue("#barcode", values.barcode);
      setValue("#product-code", values.productCode);
      setValue("#item-name", values.itemName);
      restoreCategoryValue(values.category, values.categorySearch);
      setValue("#description", values.description);
      setValue("#expiration-date", values.expirationDate);
      setValue("#price", values.price);
      setValue("#cost", values.cost);
      setSelectIfOptionExists("#primary-supplier", values.primarySupplier);
      setValue("#in-stock", values.inStock);
      setValue("#low-stock", values.lowStock);
      setValue("#optimal-stock", values.optimalStock);
      setValue("#default-purchase-cost", values.defaultPurchaseCost);
      setStockUnit(page, values.stockUnit || "kg");
      restoreChecked(".check-row input", values.isAvailable !== false);
      restoreSoldBy(values.soldBy);
      restoreStores(values);
      if (page.setProductVariants) {
        page.setProductVariants(values.productVariants || [], Boolean(values.productVariantsEnabled));
      }
      restoreBranchInventoryDraft(page, values.branchInventoryBatches);
      if (page.querySelector("[data-branch-inventory]")) {
        page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
          updateStoreInventoryPanel(page, panel);
        });
      }
      if ((page.querySelector("[data-product-variants]") || page.dataset.branchSellingPriceLayout === "true") && values.price) {
        page.querySelectorAll("[data-store-row]").forEach(function (row) {
          const checkbox = row.querySelector("[data-store-option]");
          const priceInput = row.querySelector('[data-store-field="price"]');
          if (checkbox?.checked && priceInput && !priceInput.value) priceInput.value = values.price;
        });
      }
      page.dataset.offBrand = values.offBrand || "";
      page.dataset.offQuantity = values.offQuantity || "";
      page.dataset.offImageUrl = values.offImageUrl || "";
      page.dataset.offRaw = values.offRaw || "";
      updatePricingRequirementState();
      syncBranchPreviews(page);
      syncBranchFieldStates(page);
      updateStoreSummary(page);
      updateInventoryQuantityMode(page);
    }

    function announceBarcodeCreationReady() {
      if (!barcodeCreationMode) return;
      window.dispatchEvent(new CustomEvent("sakamoto:barcode-creation-ready"));
    }

    function restoreCategoryValue(category, searchText) {
      const selected = String(category || "No category");
      const hasOption = Array.from(categorySelect.options).some(function (option) {
        return option.value === selected;
      });
      categorySelect.value = hasOption ? selected : "No category";
      syncCategorySelectionLabel();
      if (!hasOption && categorySearch && searchText) {
        categorySearch.value = String(searchText || "");
      }
      renderCategoryDropdownOptions();
    }

    function setSelectIfOptionExists(selector, selectedValue) {
      const select = page.querySelector(selector);
      if (!select || !selectedValue) return;
      const hasOption = Array.from(select.options).some(function (option) {
        return option.value === selectedValue;
      });
      if (hasOption) select.value = selectedValue;
    }

    function restoreChecked(selector, checked) {
      const input = page.querySelector(selector);
      if (input) input.checked = Boolean(checked);
    }

    function restoreSoldBy(soldBy) {
      const normalized = String(soldBy || "").toLowerCase();
      page.querySelectorAll("input[name='sold-by']").forEach(function (radio) {
        const label = radio.parentElement?.textContent?.toLowerCase() || "";
        radio.checked = normalized.includes("weight")
          ? label.includes("weight")
          : label.includes("each");
      });
    }

    function restoreStores(values) {
      const allStoresInput = page.querySelector("[data-all-stores]");
      if (allStoresInput) allStoresInput.checked = Boolean(values.allStores);
      const branches = Array.isArray(values.branches) ? values.branches : [];
      branches.forEach(function (branch) {
        const row = Array.from(page.querySelectorAll("[data-store-row]")).find(function (item) {
          return Number(item.querySelector("[data-store-option]")?.value) === Number(branch.storeId);
        });
        if (!row) return;
        const checkbox = row.querySelector("[data-store-option]");
        if (checkbox) checkbox.checked = Boolean(branch.checked);
        setBranchRowValue(row, "inStock", branch.inStock);
        setBranchRowValue(row, "lowStock", branch.lowStock);
        setBranchRowValue(row, "optimalStock", branch.optimalStock);
        setBranchRowValue(row, "defaultPurchaseCost", branch.defaultPurchaseCost);
        setBranchRowValue(row, "price", branch.price);
      });
    }

    function setBranchRowValue(row, field, fieldValue) {
      const input = row.querySelector('[data-store-field="' + field + '"]');
      if (input && fieldValue !== undefined && fieldValue !== null) input.value = fieldValue;
    }

    function resetAddItemForm(options) {
      const resetOptions = options || {};
      const preservedStores = resetOptions.preserveStores ? snapshotBranchSelection() : null;
      suppressDraftSave = true;
      if (barcodeLookupTimer) {
        window.clearTimeout(barcodeLookupTimer);
        barcodeLookupTimer = null;
      }
      lastLookupBarcode = "";
      lastOffAutofill = null;
      lookupRequestId += 1;
      lookupInProgress = false;
      activeLookupBarcode = "";
      [
        "#barcode", "#product-code", "#item-name", "#description", "#expiration-date",
        "#price", "#cost", "#in-stock", "#low-stock", "#optimal-stock", "#default-purchase-cost"
      ].forEach(function (selector) {
        const input = page.querySelector(selector);
        if (input) input.value = "";
      });
      if (categorySelect) {
        categorySelect.value = "No category";
        syncCategorySelectionLabel();
        renderCategoryDropdownOptions();
      }
      if (supplierSelect) supplierSelect.value = "No supplier";
      if (page.setProductVariants) page.setProductVariants([], false);
      const baseSellingPriceInput = page.querySelector("#price");
      if (baseSellingPriceInput) baseSellingPriceInput.value = "";
      const availableInput = page.querySelector(".check-row input");
      if (availableInput) availableInput.checked = true;
      restoreSoldBy("Each");
      setStockUnit(page, "kg");
      page.dataset.offBrand = "";
      page.dataset.offQuantity = "";
      page.dataset.offImageUrl = "";
      page.dataset.offRaw = "";

      if (preservedStores) {
        restoreBranchSelection(preservedStores);
      } else {
        const allStoresInput = page.querySelector("[data-all-stores]");
        if (allStoresInput) allStoresInput.checked = false;
        page.querySelectorAll("[data-store-row]").forEach(function (row) {
          const checkbox = row.querySelector("[data-store-option]");
          if (checkbox) checkbox.checked = false;
          setBranchRowValue(row, "inStock", "0");
          setBranchRowValue(row, "lowStock", "");
          setBranchRowValue(row, "optimalStock", "");
          setBranchRowValue(row, "defaultPurchaseCost", "");
          setBranchRowValue(row, "price", "");
        });
      }
      resetBranchInventory(page);
      updatePricingRequirementState();
      syncBranchPreviews(page);
      syncBranchFieldStates(page);
      updateStoreSummary(page);
      updateInventoryQuantityMode(page);
      if (barcodeCreationMode) {
        window.dispatchEvent(new CustomEvent("sakamoto:barcode-creation-reset"));
      }
      suppressDraftSave = false;
    }

    function snapshotBranchSelection() {
      return {
        allStores: Boolean(page.querySelector("[data-all-stores]")?.checked),
        branches: collectDraftStores()
      };
    }

    function restoreBranchSelection(selection) {
      const allStoresInput = page.querySelector("[data-all-stores]");
      if (allStoresInput) allStoresInput.checked = Boolean(selection.allStores);
      (selection.branches || []).forEach(function (branch) {
        const row = Array.from(page.querySelectorAll("[data-store-row]")).find(function (item) {
          return Number(item.querySelector("[data-store-option]")?.value) === Number(branch.storeId);
        });
        if (!row) return;
        const checkbox = row.querySelector("[data-store-option]");
        if (checkbox) checkbox.checked = Boolean(branch.checked);
        setBranchRowValue(row, "inStock", "0");
        setBranchRowValue(row, "lowStock", "");
        setBranchRowValue(row, "optimalStock", "");
        setBranchRowValue(row, "defaultPurchaseCost", "");
        setBranchRowValue(row, "price", "");
      });
    }

    async function setupEditMode(categoriesReady, suppliersReady, storesReady) {
      document.title = "Edit Item | Sakamoto POS";
      if (pageTitle) pageTitle.textContent = "Edit Item";
      if (pageSubtitle) pageSubtitle.textContent = "Update product details. Inventory changes are handled in Inventory Management.";
      saveButton.textContent = "Update Item";
      disableInventorySection();
      setStatus("Loading item details...");

      try {
        await Promise.allSettled([categoriesReady, suppliersReady, storesReady]);
        const result = await window.SakamotoApi.getProducts();
        editProduct = (result.products || []).find(function (product) {
          return Number(product.id) === editProductId;
        });

        if (!editProduct) {
          saveButton.disabled = true;
          setStatus("Item not found. Please return to the item list and try again.");
          return;
        }

        fillEditableProduct(editProduct);
        lockExpirationDateForEdit();
        fillInventoryPreview(editProduct);
        if (editProduct.hasVariants) {
          loadExistingConversionBatches().catch(function (error) {
            const message = error && error.message || "Unable to load saved variant batches.";
            setStatus(message);
            setSaveFeedback(message, "error");
          });
        }
        const variantsToggle = page.querySelector("[data-variants-enabled]");
        if (variantsToggle && !editProduct.hasVariants) {
          variantsToggle.addEventListener("change", function () {
            if (!variantsToggle.checked) return;
            setStatus("Loading existing branch batches for variant assignment...");
            loadExistingConversionBatches().then(function () {
              setStatus("");
            }).catch(function (error) {
              const message = error && error.message || "Unable to load existing batches for conversion.";
              setStatus(message);
              setSaveFeedback(message, "error");
            });
          });
        }
        configureEditBranchCosts();
        disableInventorySection();
        setStatus("");
      } catch (error) {
        saveButton.disabled = true;
        setStatus(error.message);
      }
    }

    function showInvalidEditUrl() {
      document.title = "Edit Item | Sakamoto POS";
      if (pageTitle) pageTitle.textContent = "Edit Item";
      if (pageSubtitle) pageSubtitle.textContent = "This edit link is missing a valid item id.";
      saveButton.textContent = "Update Item";
      saveButton.disabled = true;
      setStatus("Invalid edit link. Open the item from the Item List so the URL contains the real numeric item id.");
    }

    function fillEditableProduct(product) {
      page.dataset.hasSavedVariants = String(Boolean(product.hasVariants));
      page.dataset.defaultSellingPrice = product.price === null || product.price === undefined ? "" : String(product.price);
      setValue("#item-name", product.name);
      setValue("#category", product.category || "No category");
      syncCategorySelectionLabel();
      renderCategoryDropdownOptions();
      setValue("#expiration-date", product.expirationDate);
      setValue("#description", product.description);
      setValue("#price", product.price);
      setValue("#cost", product.cost);
      setValue("#product-code", product.productCode);
      setValue("#barcode", product.barcode);
      applyGeneratedBarcodeEditLock(product);
      setValue("#primary-supplier", product.primarySupplier || "No supplier");
      setBranchAvailability(product);

      const availableInput = page.querySelector(".check-row input");
      if (availableInput) {
        availableInput.checked = product.isAvailable !== false;
      }

      const soldByRadios = Array.from(page.querySelectorAll("input[name='sold-by']"));
      soldByRadios.forEach(function (radio) {
        const label = radio.parentElement?.textContent || "";
        radio.checked = product.soldBy === "weight_volume"
          ? label.toLowerCase().includes("weight")
          : label.toLowerCase().includes("each");
      });
      setStockUnit(page, product.stockUnit || "kg");
      updateInventoryQuantityMode(page);

      page.dataset.offBrand = product.offBrand || "";
      page.dataset.offQuantity = product.offQuantity || "";
      page.dataset.offImageUrl = product.offImageUrl || "";
      page.dataset.offRaw = "";
    }

    function lockExpirationDateForEdit() {
      const input = page.querySelector("#expiration-date");
      if (!input) return;
      input.disabled = true;
      input.setAttribute("aria-describedby", "expiration-date-edit-lock");
      input.title = "Expiration date cannot be changed while editing an item.";

      const field = input.closest(".field");
      if (!field || field.querySelector("#expiration-date-edit-lock")) return;
      const hint = document.createElement("p");
      hint.id = "expiration-date-edit-lock";
      hint.className = "hint";
      hint.textContent = "Expiration date cannot be changed while editing an item.";
      field.appendChild(hint);
    }

    function isSystemGeneratedBarcodeEdit() {
      return Boolean(isEditMode && editProduct && editProduct.barcodeSource === "system_generated" && editProduct.barcode);
    }

    function applyGeneratedBarcodeEditLock(product) {
      const isSystemGenerated = product && product.barcodeSource === "system_generated" && product.barcode;
      page.classList.toggle("system-generated-barcode-edit", Boolean(isSystemGenerated));
      page.dataset.systemGeneratedBarcodeEdit = isSystemGenerated ? "true" : "false";
      page.dataset.lockedBarcode = isSystemGenerated ? String(product.barcode || "") : "";
      page.dataset.lockedProductCode = isSystemGenerated ? String(product.productCode || "") : "";
      const barcodeGrid = page.querySelector(".barcode-grid");
      const barcodeField = page.querySelector(".barcode-field");
      const productCodeField = productCodeInput ? productCodeInput.closest(".field") : null;
      if (barcodeGrid) barcodeGrid.classList.toggle("single-barcode-field", Boolean(isSystemGenerated));
      if (barcodeField) barcodeField.classList.toggle("wide", Boolean(isSystemGenerated));
      if (productCodeField) productCodeField.hidden = Boolean(isSystemGenerated);
      [barcodeInput, productCodeInput].forEach(function (input) {
        if (!input) return;
        input.readOnly = Boolean(isSystemGenerated);
        input.toggleAttribute("readonly", Boolean(isSystemGenerated));
        input.classList.toggle("readonly-identifier-input", Boolean(isSystemGenerated));
        if (isSystemGenerated) {
          input.setAttribute("aria-readonly", "true");
          input.setAttribute("title", "System-generated identifiers cannot be edited.");
        } else {
          input.removeAttribute("aria-readonly");
          input.removeAttribute("title");
        }
      });
      if (productCodeInput) productCodeInput.required = !isSystemGenerated;
      setRequiredLabel("product-code", "Barcode", !isSystemGenerated);
      if (isSystemGenerated) {
        setStatus("System-generated barcode is locked. You can update product details only.");
      }
    }

    function fillInventoryPreview(product) {
      const compositeToggle = page.querySelector(".composite-toggle");
      const compositePanel = page.querySelector(".composite-panel");
      const stockPanel = page.querySelector(".stock-panel");

      if (compositeToggle) compositeToggle.checked = Boolean(product.isComposite);
      if (compositePanel) compositePanel.classList.toggle("open", Boolean(product.isComposite));
      if (stockPanel) stockPanel.classList.add("open");

      setValue("#in-stock", product.inStock);
      setValue("#low-stock", product.lowStock);
      setValue("#optimal-stock", product.optimalStock);
      setValue("#default-purchase-cost", product.defaultPurchaseCost);
      if (page.setProductVariants) {
        page.setProductVariants(
          product.variants || [],
          product.hasVariants === true,
          product.storeStocks || [],
          !product.hasVariants
        );
      }
      syncBranchInventoryBranchOptions(page);
    }

    function disableInventorySection() {
      const cards = page.querySelectorAll('.form-card[aria-label="Inventory"], .store-selection-card');
      if (!cards.length) return;

      cards.forEach(function (card) {
        card.classList.add("inventory-readonly");
        if (!card.querySelector(".readonly-note")) {
          const note = document.createElement("p");
          note.className = "readonly-note";
          note.textContent = "Inventory details are locked on this page. Use Inventory Management for stock quantity, adjustments, purchase orders, transfers, and counts.";
          card.querySelector("h2")?.insertAdjacentElement("afterend", note);
        }

        card.querySelectorAll("input, select, textarea, button").forEach(function (control) {
          control.disabled = true;
          control.setAttribute("aria-disabled", "true");
        });
        if (card.matches(".store-selection-card")) {
          lockBranchSelectionControls(card);
        }
      });
    }

    async function loadCategories() {
      if (!categorySelect) return;

      try {
        const result = await window.SakamotoApi.getCategories();
        const selectedValue = categorySelect.value;
        loadedCategories = result.categories || [];
        renderCategoryOptions(selectedValue);
      } catch (error) {
        setStatus(error.message);
      }
    }

    function renderCategoryOptions(selectedValue) {
      categorySelect.innerHTML = '<option>No category</option>' + loadedCategories.map(function (category) {
        return '<option>' + escapeHtml(category.name) + '</option>';
      }).join("");

      if (selectedValue && Array.from(categorySelect.options).some(function (option) {
        return option.value === selectedValue;
      })) {
        categorySelect.value = selectedValue;
      }
      syncCategorySelectionLabel();
      renderCategoryDropdownOptions();
    }

    function bindCategoryCombobox() {
      if (!categoryCombobox || !categoryToggle || !categoryPanel || !categorySearch || !categoryOptions) return;

      categoryToggle.addEventListener("focus", openCategoryDropdown);
      categoryToggle.addEventListener("click", openCategoryDropdown);
      categorySearch.addEventListener("input", function () {
        if (categorySelect && categorySearch.value !== categorySelect.value) {
          categorySelect.value = "No category";
        }
        openCategoryDropdown();
        renderCategoryDropdownOptions();
      });
      categorySearch.addEventListener("keydown", function (event) {
        if (event.key === "ArrowDown") {
          const firstOption = categoryOptions.querySelector("[data-category-value]");
          if (firstOption) {
            event.preventDefault();
            firstOption.focus();
          }
          return;
        }
        if (event.key !== "Enter") return;
        const firstOption = categoryOptions.querySelector("[data-category-value]");
        if (!firstOption) return;
        event.preventDefault();
        selectCategoryValue(firstOption.dataset.categoryValue || "No category");
      });
      categoryOptions.addEventListener("keydown", function (event) {
        if (event.key !== "Enter" && event.key !== " ") return;
        const option = event.target.closest("[data-category-value]");
        if (!option) return;
        event.preventDefault();
        selectCategoryValue(option.dataset.categoryValue || "No category");
      });
      categoryOptions.addEventListener("click", function (event) {
        const option = event.target.closest("[data-category-value]");
        if (!option) return;
        selectCategoryValue(option.dataset.categoryValue || "No category");
      });
      if (addCategoryButton) {
        addCategoryButton.addEventListener("click", function () {
          openCategoryModal(getPendingCategoryText());
        });
      }
      document.addEventListener("click", function (event) {
        if (categoryCombobox.contains(event.target) || categoryModal.contains(event.target)) return;
        closeCategoryDropdown();
      });
      syncCategorySelectionLabel();
      renderCategoryDropdownOptions();
    }

    function openCategoryDropdown() {
      if (!categoryPanel || !categoryToggle || !categoryCombobox) return;
      categoryPanel.hidden = false;
      categoryCombobox.classList.add("is-open");
      categoryToggle.setAttribute("aria-expanded", "true");
      renderCategoryDropdownOptions();
      window.setTimeout(function () {
        if (!categorySearch) return;
        categorySearch.focus();
        categorySearch.select();
      }, 0);
    }

    function closeCategoryDropdown() {
      if (!categoryPanel || !categoryToggle || !categoryCombobox) return;
      categoryPanel.hidden = true;
      categoryCombobox.classList.remove("is-open");
      categoryToggle.setAttribute("aria-expanded", "false");
      syncCategorySelectionLabel();
    }

    function renderCategoryDropdownOptions() {
      if (!categoryOptions) return;
      const selectedValue = categorySelect ? categorySelect.value : "No category";
      const searchValue = String(categorySearch && categorySearch.value || "").trim();
      const query = normalizeCategoryName(searchValue === selectedValue ? "" : searchValue);
      const rows = [];

      if (!query || normalizeCategoryName("No category").includes(query)) {
        rows.push(renderCategoryOption("No category", selectedValue));
      }

      loadedCategories.forEach(function (category) {
        const name = category && category.name ? category.name : "";
        if (!name) return;
        if (query && !normalizeCategoryName(name).includes(query)) return;
        rows.push(renderCategoryOption(name, selectedValue));
      });

      categoryOptions.innerHTML = rows.length
        ? rows.join("")
        : '<div class="category-empty-option">No matching categories.</div>';
    }

    function renderCategoryOption(name, selectedValue) {
      const isSelected = String(name) === String(selectedValue || "No category");
      return '<button class="category-option' + (isSelected ? ' is-selected' : '') + '" type="button" role="option" aria-selected="' + (isSelected ? "true" : "false") + '" data-category-value="' + escapeHtml(name) + '">' + escapeHtml(name) + '</button>';
    }

    function selectCategoryValue(value) {
      if (!categorySelect) return;
      categorySelect.value = value || "No category";
      categorySelect.classList.remove("field-error");
      if (categoryToggle) categoryToggle.classList.remove("field-error");
      categorySelect.dispatchEvent(new Event("change", { bubbles: true }));
      syncCategorySelectionLabel();
      renderCategoryDropdownOptions();
      closeCategoryDropdown();
      if (categoryToggle) categoryToggle.focus();
    }

    function syncCategorySelectionLabel() {
      if (!categorySearch || !categorySelect) return;
      categorySearch.value = categorySelect.value || "No category";
    }

    function getPendingCategoryText() {
      if (!categorySearch || !categorySelect) return "";
      const text = String(categorySearch.value || "").trim();
      return text && text !== categorySelect.value ? text : "";
    }

    function openCategoryModal(prefillName) {
      closeCategoryDropdown();
      hideCategoryModalMessage();
      newCategoryInput.value = String(prefillName || "").trim().replace(/\s+/g, " ");
      categoryModal.hidden = false;
      categoryModal.setAttribute("aria-hidden", "false");
      window.setTimeout(function () {
        newCategoryInput.focus();
        newCategoryInput.select();
      }, 0);
    }

    function closeCategoryModal() {
      categoryModal.hidden = true;
      categoryModal.setAttribute("aria-hidden", "true");
      hideCategoryModalMessage();
      if (categoryToggle) categoryToggle.focus();
    }

    async function saveNewCategory() {
      const name = String(newCategoryInput.value || "").trim().replace(/\s+/g, " ");
      if (!name) {
        showCategoryModalMessage("Category name is required.", true);
        newCategoryInput.focus();
        return;
      }
      const exists = loadedCategories.some(function (category) {
        return normalizeCategoryName(category.name) === normalizeCategoryName(name);
      });
      if (exists) {
        showCategoryModalMessage("A category with that name already exists.", true);
        newCategoryInput.focus();
        newCategoryInput.select();
        return;
      }
      saveNewCategoryButton.disabled = true;
      saveNewCategoryButton.textContent = "Saving...";
      try {
        await window.SakamotoApi.saveCategory({ name: name });
        const result = await window.SakamotoApi.getCategories();
        loadedCategories = result.categories || [];
        renderCategoryOptions(name);
        selectCategoryValue(name);
        announceCategoryChange();
        closeCategoryModal();
        setStatus("Category saved and selected.");
      } catch (error) {
        showCategoryModalMessage(error.message || "Unable to save category.", true);
      } finally {
        saveNewCategoryButton.disabled = false;
        saveNewCategoryButton.textContent = "Save Category";
      }
    }

    function showCategoryModalMessage(message, isError) {
      categoryModalMessage.hidden = false;
      categoryModalMessage.textContent = message;
      categoryModalMessage.classList.toggle("error", Boolean(isError));
    }

    function hideCategoryModalMessage() {
      categoryModalMessage.hidden = true;
      categoryModalMessage.textContent = "";
      categoryModalMessage.classList.remove("error");
    }

    function normalizeCategoryName(value) {
      return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
    }

    function announceCategoryChange() {
      try {
        const updatedAt = String(Date.now());
        window.localStorage.setItem("sakamotoCategoriesUpdatedAt", updatedAt);
        window.dispatchEvent(new CustomEvent("sakamoto:categories-updated", { detail: { updatedAt: updatedAt } }));
      } catch (error) {}
    }

    async function loadSuppliers() {
      const hasBatchInventory = Boolean(page.querySelector("[data-branch-inventory]"));
      if (!supplierSelect && !hasBatchInventory) return;
      if (!window.SakamotoApi.getSuppliers) {
        if (supplierSelect) {
          supplierSelect.innerHTML = '<option>Suppliers unavailable</option>';
          supplierSelect.disabled = true;
        }
        if (hasBatchInventory) {
          page.dataset.initialBatchSuppliers = "[]";
          populateInitialBatchSupplierSelects(page);
          setStatus("Unable to load suppliers. Please check the backend/database connection.");
        }
        return;
      }

      if (supplierSelect) {
        supplierSelect.disabled = true;
        supplierSelect.innerHTML = '<option>Loading suppliers...</option>';
      }
      if (hasBatchInventory) {
        page.dataset.initialBatchSuppliers = "[]";
        populateInitialBatchSupplierSelects(page);
      }

      try {
        const result = await window.SakamotoApi.getSuppliers();
        const suppliers = Array.isArray(result && result.suppliers)
          ? result.suppliers.filter(Boolean)
          : [];
        const activeSuppliers = suppliers.filter(function (supplier) {
          return supplier.isActive !== false && Number(supplier.isActive) !== 0;
        });

        if (hasBatchInventory) {
          page.dataset.initialBatchSuppliers = JSON.stringify(activeSuppliers);
          populateInitialBatchSupplierSelects(page);
        }
        if (supplierSelect) {
          const selectedValue = supplierSelect.value;
          supplierSelect.innerHTML = '<option>No supplier</option>' + suppliers.map(function (supplier) {
            return '<option value="' + escapeHtml(supplier.name) + '">' + escapeHtml(supplier.name) + '</option>';
          }).join("");
          if (selectedValue && Array.from(supplierSelect.options).some(function (option) {
            return option.value === selectedValue;
          })) {
            supplierSelect.value = selectedValue;
          }
          supplierSelect.disabled = false;
        }
        updatePricingRequirementState();
      } catch (error) {
        if (supplierSelect) {
          supplierSelect.innerHTML = '<option>Suppliers unavailable</option>';
          supplierSelect.disabled = true;
        }
        if (hasBatchInventory) {
          page.dataset.initialBatchSuppliers = "[]";
          populateInitialBatchSupplierSelects(page);
        }
        updatePricingRequirementState();
        setStatus("Unable to load suppliers. Please check the backend/database connection.");
      }
    }

    async function loadStores() {
      const storeList = page.querySelector("[data-store-list]");
      const allStoresCheckbox = page.querySelector("[data-all-stores]");
      if (!storeList || !window.SakamotoApi.getStores) return;
      const includeBranchSellingPrice = Boolean(page.querySelector("[data-product-variants]")) ||
        page.dataset.branchSellingPriceLayout === "true";
      const includeBranchManualCost = !includeBranchSellingPrice;
      const includeBranchLowStock = !includeBranchSellingPrice;
      const includeBranchInStock = !includeBranchSellingPrice;
      const lockBranchStockToBatches = Boolean(page.querySelector("[data-branch-inventory]"));
      const storeColumnCount = 3 + Number(includeBranchSellingPrice) + Number(includeBranchInStock) +
        Number(includeBranchManualCost) + Number(includeBranchLowStock);

      storeList.innerHTML = '<tr><td colspan="' + storeColumnCount + '" class="store-selection-empty">Loading branches...</td></tr>';
      try {
        const [result, branchContext] = await Promise.all([
          window.SakamotoApi.getStores(),
          window.SakamotoApi.getCashierBranches()
        ]);
        const branches = filterStoresByAuthorizedBranches(result.stores || [], branchContext.branches || []);
        page.dataset.availableStores = JSON.stringify(branches);
        syncInventoryCardVisibility(page, branches);

        if (!branches.length) {
          storeList.innerHTML = '<tr><td colspan="' + storeColumnCount + '" class="store-selection-empty">No branches available for this account.</td></tr>';
          bindBranchSelection(page);
          return;
        }

        storeList.innerHTML = branches.map(function (branch) {
          return storeRowMarkup(
            branch,
            !canUseAllStores(page, branches) && branches.length === 1,
            includeBranchManualCost,
            includeBranchSellingPrice,
            includeBranchLowStock,
            includeBranchInStock,
            lockBranchStockToBatches
          );
        }).join("");
        syncStoreAvailabilityColumn(page, branches);
        syncBranchSellingPriceVisibility(page);
        if (allStoresCheckbox) {
          allStoresCheckbox.checked = false;
          allStoresCheckbox.closest(".store-all-row").hidden = !canUseAllStores(page, branches);
        }
        bindBranchSelection(page);
        initializeBranchInventoryStores(page, branches);
        updatePricingRequirementState();
        updateInventoryQuantityMode(page);
        if (page.dataset.addItemEditMode === "true") {
          const inventoryCard = page.querySelector('.form-card[aria-label="Inventory"]');
          const storeCard = page.querySelector(".store-selection-card");
          [inventoryCard, storeCard].filter(Boolean).forEach(function (card) {
            card.classList.add("inventory-readonly");
            if (card.matches(".store-selection-card")) lockBranchSelectionControls(card);
            else card.querySelectorAll("input, select, textarea, button").forEach(function (control) {
              control.disabled = true;
              control.setAttribute("aria-disabled", "true");
            });
          });
          if (inventoryCard && !inventoryCard.querySelector(".readonly-note")) {
            const note = document.createElement("p");
            note.className = "readonly-note";
            note.textContent = "Inventory details are locked on this page. Use Inventory Management for stock quantity, adjustments, purchase orders, transfers, and counts.";
            inventoryCard.querySelector("h2")?.insertAdjacentElement("afterend", note);
          }
        }
      } catch (error) {
        storeList.innerHTML = '<tr><td colspan="' + storeColumnCount + '" class="store-selection-empty">Unable to load branches.</td></tr>';
        bindBranchSelection(page);
        setStatus("Unable to load branches. Please check the backend/database connection.");
      }
    }
  }

  function storeRowMarkup(branch, checked, includeManualPurchaseCost, includeSellingPrice, includeLowStock, includeInStock, lockInStockToBatches) {
    const storeName = String(branch && branch.name || "").trim();
    return '' +
      '<tr data-store-row>' +
        '<td data-label="Available" data-branch-availability-cell><input type="checkbox" value="' + escapeHtml(branch.id) + '" data-store-option data-store-name="' + escapeHtml(storeName) + '"' + (checked ? " checked" : "") + ' aria-label="Available in ' + escapeHtml(storeName) + '"></td>' +
        '<td data-label="Branch"><strong>' + escapeHtml(storeName) + '</strong></td>' +
        (includeSellingPrice
          ? '<td data-label="Selling Price" data-branch-selling-price-cell><input class="store-preview-input" data-store-field="price" type="number" min="0" step="0.01" inputmode="decimal" aria-label="Selling Price for ' + escapeHtml(storeName) + '"></td>'
          : "") +
        (includeInStock
          ? '<td data-label="In stock"><input class="store-preview-input" data-store-field="inStock" type="number" min="0" max="999999999.999" step="1" value="0"' +
            (lockInStockToBatches ? ' readonly aria-readonly="true" title="Automatically calculated from Branch Inventory batches"' : "") +
            ' aria-label="In stock for ' + escapeHtml(storeName) + '"></td>'
          : "") +
        (includeLowStock
          ? '<td data-label="Low stock"><input class="store-preview-input" data-store-field="lowStock" type="number" min="0" step="1" aria-label="Low stock for ' + escapeHtml(storeName) + '"></td>'
          : "") +
        '<td data-label="Optimal stock"><input class="store-preview-input" data-store-field="optimalStock" type="number" min="0" step="1" aria-label="Optimal stock for ' + escapeHtml(storeName) + '"></td>' +
        (includeManualPurchaseCost
          ? '<td data-label="Manual Purchase Cost" data-current-branch-cost-cell><input class="store-preview-input" data-store-field="defaultPurchaseCost" type="number" min="0" step="0.01" aria-label="Manual Purchase Cost for ' + escapeHtml(storeName) + '"></td>'
          : "") +
      '</tr>';
  }

  function syncStoreAvailabilityColumn(page, branches) {
    const showAvailability = Array.isArray(branches) && branches.length > 1;
    page.querySelectorAll("[data-branch-availability-heading], [data-branch-availability-cell]").forEach(function (element) {
      element.hidden = !showAvailability;
    });
  }

  function isManagerPage(page) {
    return page.classList.contains("manager-page");
  }

  function canUseAllStores(page, branches) {
    return uniqueStoresById(branches || parseJson(page.dataset.availableStores) || []).length >= 2;
  }

  function isVisibleBranchSelectionRow(row) {
    if (!row) return false;
    const storeCard = row.closest("[data-store-selection-card]");
    return !storeCard || !storeCard.hidden;
  }

  function uniqueStoresById(branches) {
    const seen = new Set();
    return (branches || []).reduce(function (acc, branch) {
      const storeId = Number(branch && branch.id);
      const storeName = String(branch && branch.name || "").trim();
      if (!Number.isInteger(storeId) || storeId <= 0 || !storeName) return acc;
      if (seen.has(storeId)) return acc;
      seen.add(storeId);
      acc.push(Object.assign({}, branch, { id: storeId, name: storeName }));
      return acc;
    }, []);
  }

  function filterStoresByAuthorizedBranches(stores, authorizedBranches) {
    const authorizedBranchIds = new Set(uniqueStoresById(authorizedBranches || []).map(function (branch) {
      return branch.id;
    }));
    return uniqueStoresById(stores || []).filter(function (branch) {
      return authorizedBranchIds.has(branch.id);
    });
  }

  function normalizeLookupBarcode(value) {
    const barcode = String(value ?? "").trim();
    return /^\d+$/.test(barcode) ? barcode : "";
  }

  function collectProduct(page, options) {
    const collectOptions = options || {};
    const isEditMode = Boolean(collectOptions.isEditMode);
    const editProduct = collectOptions.editProduct || null;
    const pageDataset = page.dataset || {};
    const soldBy = page.querySelector("input[name='sold-by']:checked")?.parentElement?.textContent || "Each";
    const availableAllStores = Boolean(page.querySelector("[data-all-stores]")?.checked);
    const lockedBranch = page.querySelector("[data-store-selection-card]")?.hidden
      ? Array.from(page.querySelectorAll("[data-store-option]")).map(function (checkbox) {
        return Number(checkbox.value);
      }).filter(Boolean)
      : [];
    const storeStocks = collectStoreStocks(page);
    const hasBranchSellingPrice = Boolean(page.querySelector("[data-product-variants]")) ||
      page.dataset.branchSellingPriceLayout === "true";
    const hasVariants = Boolean(page.querySelector("[data-variants-enabled]")?.checked);
    const variants = page.getProductVariants ? page.getProductVariants() : [];
    const conversionMode = isEditMode && page.dataset.variantConversionMode === "true" && hasVariants;
    const savedVariantEdit = isEditMode && page.dataset.hasSavedVariants === "true" && hasVariants;
    const initialBatches = !isEditMode || conversionMode || savedVariantEdit
      ? collectInitialBatches(page)
      : [];
    const firstBranchPrice = storeStocks.find(function (stock) {
      return stock.price !== null && stock.price !== undefined;
    })?.price;
    const sellingPrice = hasBranchSellingPrice
      ? (hasVariants ? variants[0]?.price || "" : firstBranchPrice ?? "")
      : value(page, "#price");
    const supplierCost = value(page, "#cost");
    const manualPurchaseCost = value(page, "#default-purchase-cost");
    const originalBranchStocks = new Map(
      (isEditMode && editProduct && Array.isArray(editProduct.storeStocks) ? editProduct.storeStocks : [])
        .map(function (stock) {
          return [Number(stock.storeId ?? stock.store_id), stock];
        })
    );
    storeStocks.forEach(function (stock) {
      if (isEditMode && editProduct) {
        const original = originalBranchStocks.get(Number(stock.storeId));
        if (!hasBranchSellingPrice) stock.price = original ? sellingPrice : null;
        stock.lowStock = original
          ? original.lowStock ?? original.low_stock ?? 0
          : 0;
        stock.optimalStock = original
          ? original.optimalStock ?? original.optimal_stock ?? 0
          : stock.optimalStock;
        stock.supplierCost = original
          ? original.supplierCost ?? original.supplier_cost ?? null
          : null;
        stock.defaultPurchaseCost = original
          ? original.defaultPurchaseCost ?? original.default_purchase_cost ?? null
          : null;
        return;
      }
      stock.supplierCost = supplierCost;
      stock.defaultPurchaseCost = stock.defaultPurchaseCost || manualPurchaseCost;
    });
    if (!isEditMode && !hasVariants) applySingleStoreOpeningInventory(page, storeStocks);
    if (initialBatches.length) {
      const batchTotals = new Map();
      initialBatches.forEach(function (batch) {
        batchTotals.set(batch.storeId, (batchTotals.get(batch.storeId) || 0) + Number(batch.quantity || 0));
      });
      storeStocks.forEach(function (stock) {
        if (batchTotals.has(Number(stock.storeId))) {
          stock.inStock = roundBatchQuantity(batchTotals.get(Number(stock.storeId)));
        }
      });
    }
    const initialStock = storeStocks.length ? sumStoreStock(storeStocks) : value(page, "#in-stock");
    const systemGeneratedEdit = page.dataset.systemGeneratedBarcodeEdit === "true";
    const firstBranchValues = storeStocks.find(function (stock) {
      return Number(stock.inStock || 0) > 0 || Number(stock.lowStock || 0) > 0 || Number(stock.optimalStock || 0) > 0 || Number(stock.defaultPurchaseCost || 0) > 0;
    }) || storeStocks[0] || {};
    return {
      useExistingProductId: page.dataset.offProductId &&
        page.dataset.offLookupBarcode === normalizeLookupBarcode(value(page, "#barcode"))
        ? Number(page.dataset.offProductId)
        : undefined,
      name: value(page, "#item-name"),
      category: value(page, "#category"),
      expirationDate: isEditMode && editProduct
        ? editProduct.expirationDate
        : (initialBatches.map(function (batch) { return batch.expirationDate; }).filter(Boolean).sort()[0] ||
          value(page, "#expiration-date")),
      description: value(page, "#description"),
      isAvailable: Boolean(page.querySelector(".check-row input")?.checked),
      availableAllStores: lockedBranch.length ? false : availableAllStores,
      storeIds: lockedBranch.length ? lockedBranch : (availableAllStores ? [] : Array.from(page.querySelectorAll("[data-store-option]:checked")).map(function (checkbox) {
        return Number(checkbox.value);
      }).filter(Boolean)),
      soldBy: soldBy.toLowerCase().includes("weight") ? "weight_volume" : "each",
      price: sellingPrice,
      cost: isEditMode && editProduct ? editProduct.cost ?? editProduct.supplierCost ?? "" : supplierCost,
      productCode: systemGeneratedEdit ? (page.dataset.lockedProductCode || value(page, "#product-code")) : value(page, "#product-code"),
      barcode: systemGeneratedEdit ? (page.dataset.lockedBarcode || value(page, "#barcode")) : value(page, "#barcode"),
      isComposite: Boolean(page.querySelector(".composite-toggle")?.checked),
      trackStock: true,
      inStock: initialStock,
      lowStock: isEditMode && editProduct
        ? editProduct.lowStock ?? editProduct.low_stock ?? firstBranchValues.lowStock ?? 0
        : value(page, "#low-stock") || firstBranchValues.lowStock || "",
      optimalStock: value(page, "#optimal-stock") || firstBranchValues.optimalStock || "",
      stockUnit: page.querySelector(".stock-unit-select")?.value || "kg",
      primarySupplier: value(page, "#primary-supplier"),
      defaultPurchaseCost: isEditMode && editProduct
        ? (editProduct.defaultPurchaseCost ?? editProduct.default_purchase_cost ?? "")
        : (manualPurchaseCost || firstBranchValues.defaultPurchaseCost || ""),
      perBranchSellingPrice: hasBranchSellingPrice,
      hasVariants: hasVariants,
      variants: variants,
      initialBatches: initialBatches,
      existingBatchSnapshots: conversionMode
        ? collectExistingBatchSnapshots(collectOptions.conversionBatches)
        : [],
      storeStocks: storeStocks,
      offBrand: page.dataset.offBrand || "",
      offQuantity: page.dataset.offQuantity || "",
      offImageUrl: page.dataset.offImageUrl || "",
      offRaw: parseJson(page.dataset.offRaw)
    };
  }

  function hasSingleInitialStockStore(product) {
    return !product.availableAllStores && Array.isArray(product.storeIds) && product.storeIds.length === 1;
  }

  function collectExistingBatchSnapshots(batches) {
    return (batches || []).map(function (batch) {
      return {
        batchId: Number(batch.batchId),
        storeId: Number(batch.storeId),
        recordedQuantity: Number(batch.quantityRemaining)
      };
    });
  }

  function applySingleStoreOpeningInventory(page, storeStocks) {
    if (storeStocks.length !== 1) return;
    const stock = storeStocks[0];
    [
      ["inStock", "#in-stock"],
      ["lowStock", "#low-stock"],
      ["optimalStock", "#optimal-stock"],
      ["defaultPurchaseCost", "#default-purchase-cost"]
    ].forEach(function (entry) {
      const openingValue = value(page, entry[1]);
      if (!openingValue || Number(stock[entry[0]] || 0) > 0) return;
      const number = Number(openingValue);
      if (Number.isFinite(number) && number >= 0) stock[entry[0]] = number;
    });
  }

  function collectStoreStocks(page) {
    const pageDataset = page.dataset || {};
    const conversionStoreIds = new Set(
      pageDataset.addItemEditMode === "true" &&
      (pageDataset.variantConversionMode === "true" || pageDataset.hasSavedVariants === "true") &&
      typeof page.getVariantConversionStores === "function"
        ? page.getVariantConversionStores().map(function (store) { return Number(store.id); })
        : []
    );
    return Array.from(page.querySelectorAll("[data-store-row]")).map(function (row) {
      const checkbox = row.querySelector("[data-store-option]");
      const storeId = Number(checkbox && checkbox.value);
      if (!Number.isInteger(storeId) || storeId <= 0) return null;
      if (!checkbox.checked && !conversionStoreIds.has(storeId)) return null;
      return {
        storeId: storeId,
        inStock: numericBranchValue(row, "inStock"),
        lowStock: numericBranchValue(row, "lowStock"),
        optimalStock: numericBranchValue(row, "optimalStock"),
        defaultPurchaseCost: nullableNumericBranchValue(row, "defaultPurchaseCost"),
        price: nullableNumericBranchValue(row, "price")
      };
    }).filter(Boolean);
  }

  function nullableNumericBranchValue(row, field) {
    const rawValue = row.querySelector('[data-store-field="' + field + '"]')?.value;
    if (rawValue === null || rawValue === undefined || String(rawValue).trim() === "") return null;
    const value = Number(rawValue);
    return Number.isFinite(value) ? Math.max(0, value) : null;
  }

  function numericBranchValue(row, field) {
    const value = Number(row.querySelector('[data-store-field="' + field + '"]')?.value || 0);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  function sumStoreStock(storeStocks) {
    return storeStocks.reduce(function (total, stock) {
      return total + Number(stock.inStock || 0);
    }, 0);
  }

  function collectInitialBatches(page) {
    const pageDataset = page.dataset || {};
    const selectedBranchIds = new Set(Array.from(page.querySelectorAll("[data-store-option]:checked")).map(function (checkbox) {
      return Number(checkbox.value);
    }));
    if (pageDataset.addItemEditMode === "true" &&
        pageDataset.variantConversionMode === "true" &&
        typeof page.getVariantConversionStores === "function") {
      page.getVariantConversionStores().forEach(function (store) {
        selectedBranchIds.add(Number(store.id));
      });
    }
    const batches = [];
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      const storeId = Number(panel.dataset.storeId);
      if (!selectedBranchIds.has(storeId)) return;
      panel.querySelectorAll("[data-initial-batch-row]").forEach(function (row) {
        const source = row.querySelector('[data-initial-batch-field="source"]')?.value || "";
        const supplierSelect = row.querySelector('[data-initial-batch-field="supplierId"]');
        const supplierName = supplierSelect?.selectedOptions?.[0]?.textContent?.trim() || "";
        const purchaseLocation = String(row.querySelector('[data-initial-batch-field="sourceReference"]')?.value || "").trim();
        batches.push({
          storeId: storeId,
          variantName: row.dataset && row.dataset.variantName || null,
          quantity: Number(row.querySelector('[data-initial-batch-field="quantity"]')?.value || 0),
          expirationDate: row.querySelector('[data-initial-batch-field="expirationDate"]')?.value || null,
          unitCost: Number(row.querySelector('[data-initial-batch-field="unitCost"]')?.value || 0),
          sourceType: source,
          supplierId: source === "supplier" && supplierSelect && supplierSelect.value
            ? Number(supplierSelect.value)
            : null,
          sourceReference: source === "supplier" ? supplierName : purchaseLocation
        });
      });
    });
    return batches;
  }

  function hasSelectedOpeningBatches(page) {
    return collectInitialBatches(page).length > 0;
  }

  function collectBranchInventoryDraft(page) {
    const batches = [];
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      const storeId = Number(panel.dataset.storeId);
      panel.querySelectorAll("[data-initial-batch-row]").forEach(function (row) {
        batches.push({
          storeId: storeId,
          variantName: row.dataset && row.dataset.variantName || null,
          variantKey: row.dataset && row.dataset.variantKey || "",
          quantity: row.querySelector('[data-initial-batch-field="quantity"]')?.value || "",
          expirationDate: row.querySelector('[data-initial-batch-field="expirationDate"]')?.value || "",
          unitCost: row.querySelector('[data-initial-batch-field="unitCost"]')?.value || "",
          source: row.querySelector('[data-initial-batch-field="source"]')?.value || "local_grocery",
          supplierId: row.querySelector('[data-initial-batch-field="supplierId"]')?.value || "",
          sourceReference: row.querySelector('[data-initial-batch-field="sourceReference"]')?.value || ""
        });
      });
    });
    return batches;
  }

  function restoreBranchInventoryDraft(page, batches) {
    if (!Array.isArray(batches)) return;
    syncBranchInventoryVariantGroups(page);
    batches.forEach(function (batch) {
      const panel = Array.from(page.querySelectorAll("[data-branch-inventory-panel]")).find(function (entry) {
        return Number(entry.dataset.storeId) === Number(batch.storeId);
      });
      const variantName = String(batch.variantName || "").trim().toLowerCase();
      const list = panel && (variantName
        ? Array.from(panel.querySelectorAll("[data-variant-batch-group]")).find(function (group) {
          return String(group.dataset.variantName || "").trim().toLowerCase() === variantName;
        })?.querySelector("[data-initial-batch-list]")
        : panel.querySelector("[data-base-initial-batch-list]"));
      if (!list) return;
      const row = createInitialBatchRow(page, batch.storeId, batch);
      if (variantName) {
        row.dataset.variantName = batch.variantName;
        row.dataset.variantKey = list.dataset.variantKey || "";
      }
      list.appendChild(row);
      updateStoreInventoryPanel(page, panel);
    });
    syncBranchInventoryBranchOptions(page);
  }

  function resetBranchInventory(page) {
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      panel.querySelectorAll("[data-initial-batch-row]").forEach(function (row) {
        row.remove();
      });
      updateStoreInventoryPanel(page, panel);
    });
    syncBranchInventoryBranchOptions(page);
  }

  function initialBatchValidationError(page) {
    const pageDataset = page.dataset || {};
    const selectedBranchIds = new Set(Array.from(page.querySelectorAll("[data-store-option]:checked")).map(function (checkbox) {
      return Number(checkbox.value);
    }));
    if (pageDataset.addItemEditMode === "true" &&
        pageDataset.variantConversionMode === "true" &&
        typeof page.getVariantConversionStores === "function") {
      page.getVariantConversionStores().forEach(function (store) {
        selectedBranchIds.add(Number(store.id));
      });
    }
    for (const panel of Array.from(page.querySelectorAll("[data-branch-inventory-panel]"))) {
      const storeId = Number(panel.dataset.storeId);
      if (!selectedBranchIds.has(storeId)) continue;
      const storeName = page.querySelector('[data-store-option][value="' + storeId + '"]')?.dataset.storeName || "selected branch";
      for (const row of Array.from(panel.querySelectorAll("[data-initial-batch-row]"))) {
        const variantsEnabled = Boolean(page.querySelector("[data-variants-enabled]")?.checked);
        if (variantsEnabled && !(row.dataset && row.dataset.variantKey)) {
          return {
            input: row.querySelector('[data-initial-batch-field="quantity"]'),
            message: "Add each opening batch under its variant."
          };
        }
        if (!variantsEnabled && row.dataset && row.dataset.variantKey) {
          return {
            input: row.querySelector('[data-initial-batch-field="quantity"]'),
            message: "Remove variant batches before disabling variants."
          };
        }
        const quantityInput = row.querySelector('[data-initial-batch-field="quantity"]');
        const quantityText = String(quantityInput && quantityInput.value || "").trim();
        const quantity = Number(quantityText);
        if (!quantityText || !Number.isFinite(quantity) || quantity <= 0 ||
            (!isWeightVolumeProduct(page) && !Number.isInteger(quantity))) {
          return {
            input: quantityInput,
            message: "Enter a valid batch quantity for " + storeName + "."
          };
        }
        if (quantity > 999999999.999) {
          return {
            input: quantityInput,
            message: "Batch quantity cannot exceed 999,999,999.999 for " + storeName + "."
          };
        }
        const costInput = row.querySelector('[data-initial-batch-field="unitCost"]');
        const costText = String(costInput && costInput.value || "").trim();
        const unitCost = Number(costText);
        if (!costText || !Number.isFinite(unitCost) || unitCost < 0) {
          return {
            input: costInput,
            message: "Enter a valid batch cost for " + storeName + "."
          };
        }
        const sourceInput = row.querySelector('[data-initial-batch-field="source"]');
        const source = String(sourceInput && sourceInput.value || "").trim();
        if (!["supplier", "local_grocery"].includes(source)) {
          return {
            input: sourceInput,
            message: "Choose a purchase source for each batch."
          };
        }
        if (source === "supplier") {
          const supplierInput = row.querySelector('[data-initial-batch-field="supplierId"]');
          if (!Number.isInteger(Number(supplierInput && supplierInput.value)) || Number(supplierInput && supplierInput.value) <= 0) {
            return {
              input: supplierInput,
              message: "Select a registered supplier for this batch."
            };
          }
        } else {
          const locationInput = row.querySelector('[data-initial-batch-field="sourceReference"]');
          if (!String(locationInput && locationInput.value || "").trim()) {
            return {
              input: locationInput,
              message: "Enter where this batch was purchased."
            };
          }
        }
      }
    }
    return null;
  }

  function value(page, selector) {
    return page.querySelector(selector)?.value.trim() || "";
  }

  function bindSoldByInventoryBehavior(page) {
    page.querySelectorAll("input[name='sold-by']").forEach(function (radio) {
      radio.addEventListener("change", function () {
        updateInventoryQuantityMode(page);
      });
    });

    page.querySelectorAll(".stock-unit-select").forEach(function (select) {
      select.addEventListener("change", function () {
        setStockUnit(page, select.value);
      });
    });

    page.querySelectorAll(".stock-quantity-input").forEach(function (input) {
      input.addEventListener("input", function () {
        if (isWeightVolumeProduct(page)) return;
        const number = Number(input.value);
        if (Number.isFinite(number)) input.value = String(Math.max(0, Math.trunc(number)));
      });
    });
    page.addEventListener("input", function (event) {
      const input = event.target;
      if (!input || !isBranchStockQuantityInput(input) || isWeightVolumeProduct(page)) return;
      const number = Number(input.value);
      if (Number.isFinite(number)) input.value = String(Math.max(0, Math.trunc(number)));
    });

    updateInventoryQuantityMode(page);
  }

  function updateInventoryQuantityMode(page) {
    const isWeightVolume = isWeightVolumeProduct(page);
    page.querySelectorAll(".quantity-unit-control").forEach(function (control) {
      control.classList.toggle("units-hidden", !isWeightVolume);
    });
    page.querySelectorAll(".stock-quantity-input").forEach(function (input) {
      input.step = isWeightVolume ? "0.001" : "1";
      input.inputMode = isWeightVolume ? "decimal" : "numeric";
      if (!isWeightVolume && input.value) {
        const number = Number(input.value);
        if (Number.isFinite(number)) input.value = String(Math.max(0, Math.trunc(number)));
      }
    });
    page.querySelectorAll("[data-store-stock-unit-control]").forEach(function (control) {
      control.hidden = !isWeightVolume;
    });
    page.querySelectorAll("[data-store-row] [data-store-field]").forEach(function (input) {
      if (!isBranchStockQuantityInput(input)) return;
      input.step = isWeightVolume ? "0.001" : "1";
      input.inputMode = isWeightVolume ? "decimal" : "numeric";
      if (!isWeightVolume && input.value) {
        const number = Number(input.value);
        if (Number.isFinite(number)) input.value = String(Math.max(0, Math.trunc(number)));
      }
    });
  }

  function isBranchStockQuantityInput(input) {
    const field = input && input.dataset ? input.dataset.storeField : "";
    return field === "inStock" || field === "lowStock" || field === "optimalStock";
  }

  function isWeightVolumeProduct(page) {
    const soldBy = page.querySelector("input[name='sold-by']:checked")?.parentElement?.textContent || "";
    return soldBy.toLowerCase().includes("weight");
  }

  function setStockUnit(page, unit) {
    const normalizedUnit = ["g", "kg", "mL", "L"].includes(unit) ? unit : "kg";
    page.querySelectorAll(".stock-unit-select").forEach(function (select) {
      select.value = normalizedUnit;
    });
  }

  function stockUnitSelectOptions() {
    return '<option value="g">g</option><option value="kg" selected>kg</option><option value="mL">mL</option><option value="L">L</option>';
  }

  function parseJson(text) {
    try {
      return text ? JSON.parse(text) : null;
    } catch (error) {
      return null;
    }
  }

  function setBusy(button, busy, label) {
    button.disabled = busy;
    button.textContent = label;
  }

  function getDraftStorageKey(page, editProductId) {
    const role = page.classList.contains("manager-page") ? "manager" : "owner";
    const prefix = page.dataset.barcodeCreationMode === "true" ? "barcode-creation" : "add-item";
    const mode = editProductId ? "edit-" + editProductId : "new";
    return "sakamoto:" + prefix + "-draft:" + role + ":" + mode;
  }

  function renderBranchSelection(page) {
    if (page.querySelector("[data-store-selection-card]")) return;
    const includeBranchSellingPrice = Boolean(page.querySelector("[data-product-variants]")) ||
      page.dataset.branchSellingPriceLayout === "true";
    const includeBranchManualCost = !includeBranchSellingPrice;
    const includeBranchLowStock = !includeBranchSellingPrice;
    const includeBranchInStock = !includeBranchSellingPrice;
    const storeColumnCount = 3 + Number(includeBranchSellingPrice) + Number(includeBranchInStock) +
      Number(includeBranchManualCost) + Number(includeBranchLowStock);
    const tableInventoryCard = page.querySelector('.form-card[aria-label="Inventory"]');
    if (tableInventoryCard || includeBranchSellingPrice) {
      const tableCard = document.createElement("section");
      tableCard.className = "form-card store-selection-card";
      tableCard.setAttribute("aria-label", "Branch selection");
      tableCard.setAttribute("data-store-selection-card", "");
      tableCard.innerHTML = [
        '<div class="section-heading">',
          '<h2>Branches</h2>',
          '<div class="store-stock-unit-control" data-store-stock-unit-control hidden>',
            '<label for="store-stock-unit">Stock unit</label>',
            '<select id="store-stock-unit" class="stock-unit-select" aria-label="Branch stock unit">' + stockUnitSelectOptions() + '</select>',
          '</div>',
        '</div>',
        (page.dataset.addItemEditMode === "true"
          ? '<p class="branch-availability-note">Selecting a branch makes this existing item available there using the same Product ID. New branch stock stays at zero until recorded through inventory.</p>'
          : ''),
        '<label class="store-all-row">',
          '<input type="checkbox" data-all-stores>',
          '<span>The item is available for sale in all branches</span>',
        '</label>',
        '<div class="store-table-wrap">',
          '<table class="store-selection-table">',
            '<thead><tr><th data-branch-availability-heading>Available</th><th>Branch</th>' +
              (includeBranchSellingPrice ? '<th data-branch-selling-price-heading>Selling Price<span class="required-marker" aria-hidden="true">*</span></th>' : "") +
              (includeBranchInStock ? '<th>In stock</th>' : "") +
              (includeBranchLowStock ? '<th>Low stock</th>' : "") + '<th>Optimal stock</th>' +
              (includeBranchManualCost ? '<th data-branch-cost-heading>Manual Purchase Cost</th>' : "") +
            '</tr></thead>',
            '<tbody data-store-list aria-label="Available stores">',
              '<tr><td colspan="' + storeColumnCount + '" class="store-selection-empty">Loading branches...</td></tr>',
            '</tbody>',
          '</table>',
        '</div>',
        '<p class="store-selection-help">Optimal stock is the target quantity for each branch. Stock below this level will be flagged as below target.</p>',
        '<span data-store-summary hidden>All Branches</span>'
      ].join("");
      const barcodeVariantsAnchor = page.dataset.barcodeCreationMode === "true"
        ? page.querySelector("[data-product-variants]")
        : null;
      const tableAnchor = barcodeVariantsAnchor || tableInventoryCard ||
        page.querySelector('.form-card[aria-label="Basic Item Details"]') ||
        page.querySelector('.form-card[aria-label="Barcode"]');
      if (tableAnchor) tableAnchor.insertAdjacentElement("afterend", tableCard);
      syncBranchSellingPriceVisibility(page);
      bindBranchSelection(page);
      renderBranchInventory(page, tableCard);
      return;
    }
    const barcodeCard = page.querySelector('.form-card[aria-label="Barcode"]');
    const inventoryCard = page.querySelector('.form-card[aria-label="Inventory"]');
    if (!barcodeCard && !inventoryCard) return;

    const card = document.createElement("section");
    card.className = "form-card store-selection-card";
    card.setAttribute("aria-label", "Branch selection");
    card.setAttribute("data-store-selection-card", "");
    card.innerHTML = [
      '<div class="section-heading">',
        "<h2>Branch Selection</h2>",
        '<div class="store-stock-unit-control" data-store-stock-unit-control hidden>',
          '<label for="store-stock-unit">Stock unit</label>',
          '<select id="store-stock-unit" class="stock-unit-select" aria-label="Branch stock unit">' + stockUnitSelectOptions() + '</select>',
        '</div>',
      "</div>",
      '<div class="store-dropdown" data-store-dropdown>',
        '<button class="store-dropdown-button" type="button" data-store-dropdown-button aria-expanded="false">',
          '<span data-store-summary>All Branches</span>',
          '<span aria-hidden="true">▾</span>',
        '</button>',
        '<div class="store-dropdown-panel" data-store-dropdown-panel>',
          '<input class="store-search-input" type="search" data-store-search placeholder="Search branch" aria-label="Search branch">',
          '<div class="store-selection-list" data-store-list aria-label="Available stores">',
            '<label class="store-option store-all-option">',
              '<input type="checkbox" data-all-stores>',
              '<span>All Branches</span>',
            '</label>',
          '</div>',
        '</div>',
      '</div>'
    ].join("");

    if (inventoryCard) {
      inventoryCard.insertAdjacentElement("beforebegin", card);
    } else {
      barcodeCard.insertAdjacentElement("afterend", card);
    }
    bindBranchSelection(page);
  }

  function renderBranchInventory(page, storeCard) {
    const supportsSingleItemBranchInventory = page.dataset.barcodeCreationMode === "true";
    if (page.querySelector("[data-branch-inventory]") ||
        (!page.querySelector("[data-product-variants]") && !supportsSingleItemBranchInventory)) return;
    const card = document.createElement("section");
    card.className = "form-card branch-inventory-card";
    card.setAttribute("aria-label", "Branch Inventory");
    card.setAttribute("data-branch-inventory", "");
    card.hidden = page.dataset.addItemEditMode === "true";
    card.innerHTML = [
      '<div class="section-heading">',
        "<h2>Branch Inventory</h2>",
        '<p class="branch-inventory-help" data-branch-inventory-help>Enter opening stock separately for each batch with a different expiration date. Each batch has its own quantity, expiration date, and purchase cost.</p>',
      "</div>",
      '<div class="branch-inventory-toolbar">',
        '<label for="branch-inventory-store">Branch</label>',
        '<select id="branch-inventory-store" data-branch-inventory-store disabled>',
          '<option value="">Select a branch in Branches above</option>',
        '</select>',
      "</div>",
      '<p class="branch-inventory-empty" data-branch-inventory-empty>Select one or more branches in Branches above to enter opening stock batches.</p>',
      '<div data-branch-inventory-panels></div>',
      '<p class="branch-inventory-batch-notice"><strong>Batch Notice:</strong> Items with the same product and expiration date will share one batch. Different expiration dates require separate batches with individually recorded quantities.</p>'
    ].join("");
    storeCard.insertAdjacentElement("afterend", card);

    const storeSelection = page.querySelector("[data-store-selection-card]");
    if (storeSelection) {
      storeSelection.addEventListener("change", function (event) {
        if (!event.target.matches("[data-store-option], [data-all-stores]")) return;
        syncBranchInventoryBranchOptions(page);
      });
    }
    card.addEventListener("change", function (event) {
      if (event.target.matches("[data-branch-inventory-store]")) {
        showBranchInventoryPanel(page, event.target.value);
        syncBranchInventoryVariantGroups(page);
        return;
      }
      if (event.target.matches("[data-initial-batch-field]")) {
        if (event.target.matches('[data-initial-batch-field="source"]')) {
          updateInitialBatchSourceFields(event.target.closest("[data-initial-batch-row]"));
        }
        updateStoreInventoryPanel(page, event.target.closest("[data-branch-inventory-panel]"));
        return;
      }
    });
    card.addEventListener("input", function (event) {
      if (event.target.matches("[data-initial-batch-field]")) {
        updateStoreInventoryPanel(page, event.target.closest("[data-branch-inventory-panel]"));
        return;
      }
    });
    card.addEventListener("click", function (event) {
      const addButton = event.target.closest("[data-add-initial-batch]");
      if (addButton) {
        if (addButton.disabled) return;
        const panel = addButton.closest("[data-branch-inventory-panel]");
        if (!panel) return;
        const group = addButton.closest("[data-variant-batch-group]");
        const list = group
          ? group.querySelector("[data-initial-batch-list]")
          : panel.querySelector("[data-base-initial-batch-list]");
        if (!list) return;
        const row = createInitialBatchRow(page, panel.dataset.storeId);
        if (group) {
          row.dataset.variantKey = group.dataset.variantKey || "";
          row.dataset.variantName = group.dataset.variantName || "";
        }
        list.appendChild(row);
        updateStoreInventoryPanel(page, panel);
        list.lastElementChild?.querySelector('[data-initial-batch-field="quantity"]')?.focus();
        return;
      }
      const removeButton = event.target.closest("[data-remove-initial-batch]");
      if (removeButton) {
        const panel = removeButton.closest("[data-branch-inventory-panel]");
        removeButton.closest("[data-initial-batch-row]")?.remove();
        updateStoreInventoryPanel(page, panel);
      }
    });
    if (!page.querySelector("[data-branch-inventory-toggle-bound]")) {
      const variantsToggle = page.querySelector("[data-variants-enabled]");
      if (variantsToggle) {
        variantsToggle.addEventListener("change", function () {
          syncBranchInventoryAvailability(page);
        });
        page.setAttribute("data-branch-inventory-toggle-bound", "true");
      }
    }
    page.addEventListener("productvariantschange", function () {
      syncBranchInventoryVariantGroups(page);
      syncBranchInventoryVisibility(page);
      page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
        updateStoreInventoryPanel(page, panel);
      });
    });
    syncBranchInventoryAvailability(page);
    syncBranchInventoryVariantGroups(page);
  }

  function initializeBranchInventoryStores(page, branches) {
    const card = page.querySelector("[data-branch-inventory]");
    const panels = card && card.querySelector("[data-branch-inventory-panels]");
    if (!panels) return;
    panels.innerHTML = (branches || []).map(function (branch) {
      return branchInventoryPanelMarkup(branch);
    }).join("");
    syncBranchInventoryVariantGroups(page);
    syncBranchInventoryBranchOptions(page);
  }

  function syncBranchInventoryVariantGroups(page) {
    const variantsEnabled = Boolean(page.querySelector("[data-variants-enabled]")?.checked);
    const variants = variantsEnabled && typeof page.getProductVariants === "function"
      ? page.getProductVariants()
      : [];
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      const baseHeading = panel.querySelector("[data-base-batch-heading]");
      const baseTable = panel.querySelector("[data-base-batch-table]");
      const groupContainer = panel.querySelector("[data-variant-batch-groups]");
      if (!baseHeading || !baseTable || !groupContainer) return;
      baseHeading.hidden = variantsEnabled;
      baseTable.hidden = variantsEnabled;
      groupContainer.hidden = !variantsEnabled;
      if (!variantsEnabled) return;

      const existingGroups = new Map(
        Array.from(groupContainer.querySelectorAll("[data-variant-batch-group]")).map(function (group) {
          return [String(group.dataset.variantKey), group];
        })
      );
      const orderedGroups = variants.map(function (variant) {
        const key = String(variant.clientKey || variant.id || "");
        let group = existingGroups.get(key);
        if (!group) {
          const wrapper = document.createElement("div");
          wrapper.innerHTML = variantBatchGroupMarkup(panel.dataset.storeId, variant);
          group = wrapper.firstElementChild;
        } else {
          const name = String(variant.name || "");
          group.dataset.variantName = name;
          const heading = group.querySelector(".branch-inventory-batch-heading h3");
          if (heading) heading.textContent = name || "Unnamed variant";
          const list = group.querySelector("[data-initial-batch-list]");
          if (list) list.dataset.variantName = name;
          group.querySelectorAll("[data-initial-batch-row]").forEach(function (row) {
            row.dataset.variantName = name;
          });
        }
        const branchStock = (variant.storeStocks || []).find(function (stock) {
          return Number(stock.storeId ?? stock.store_id) === Number(panel.dataset.storeId);
        });
        const isAvailable = isVariantAvailableInBranch(variant, panel.dataset.storeId);
        const existingQuantity = Number(branchStock && (branchStock.inStock ?? branchStock.in_stock) || 0);
        const hasSavedBatch = Boolean(group.querySelector("[data-saved-variant-batch-row]"));
        const hasExistingInventory = hasSavedBatch || existingQuantity > 0;
        const historyMustLoad = page.dataset.hasSavedVariants === "true";
        const historyLoaded = !historyMustLoad || page.dataset.variantBatchHistoryLoaded === "true";
        const canAddInventory = canAddVariantBranchInventory(
          isAvailable,
          existingQuantity,
          hasSavedBatch,
          historyLoaded
        );
        group.hidden = !isAvailable;
        group.dataset.variantAvailable = String(isAvailable);
        group.dataset.hasExistingInventory = String(hasExistingInventory);
        group.dataset.canAddInventory = String(canAddInventory);
        const addBatchButton = group.querySelector("[data-add-initial-batch]");
        if (addBatchButton) {
          if (hasExistingInventory) {
            addBatchButton.remove();
          } else {
            addBatchButton.disabled = !isAvailable;
            addBatchButton.setAttribute("aria-disabled", String(!isAvailable));
          }
        }
        return group;
      });
      groupContainer.replaceChildren.apply(groupContainer, orderedGroups);
    });
    syncBranchInventoryAvailability(page);
  }

  function branchInventoryPanelMarkup(branch) {
    const storeId = Number(branch.id);
    const storeName = escapeHtml(branch.name);
    return '' +
      '<section class="branch-inventory-panel" data-branch-inventory-panel data-store-id="' + storeId + '" hidden>' +
        '<div class="branch-inventory-summary" aria-live="polite">' +
          '<div class="branch-inventory-summary-item"><span>Total stock</span><strong data-batch-total>0</strong><small>units</small></div>' +
          '<div class="branch-inventory-summary-item"><span>Active batches</span><strong data-batch-active-count>0</strong></div>' +
          '<div class="branch-inventory-summary-item"><span>Expired stock</span><strong data-batch-expired-stock>0</strong><small>units</small></div>' +
          '<div class="branch-inventory-summary-item"><span>Near expiry</span><strong data-batch-near-expiry>0</strong><small>units</small></div>' +
        '</div>' +
        '<section class="variant-opening-batches" data-existing-batch-assignment hidden>' +
          '<div class="branch-inventory-batch-heading"><div><h3>Existing batch history</h3><p>These recorded batches are retained for history. Enter current physical stock as separate batches under each variant below.</p></div></div>' +
          '<div class="store-table-wrap">' +
            '<table class="store-selection-table branch-inventory-table">' +
              '<thead><tr><th>Batch / source</th><th>Recorded remaining</th><th>Expiration date</th><th>Source / condition</th><th>Cost / unit</th></tr></thead>' +
              '<tbody data-existing-batch-list></tbody>' +
            '</table>' +
          '</div>' +
        '</section>' +
        '<div class="branch-inventory-batch-heading" data-base-batch-heading>' +
          '<div><h3>Opening stock batches</h3><p>' + storeName + '</p></div>' +
          '<button class="secondary-button" type="button" data-add-initial-batch data-store-id="' + storeId + '">+ Add stock batch</button>' +
        '</div>' +
        '<div class="store-table-wrap" data-base-batch-table>' +
          '<table class="store-selection-table branch-inventory-table">' +
            '<thead><tr><th>Batch / lot</th><th>Quantity</th><th>Expiration date</th><th>Purchase source</th><th class="batch-source-column">Supplier/Where purchased</th><th class="batch-cost-column">Cost / unit</th><th></th></tr></thead>' +
            '<tbody data-initial-batch-list data-base-initial-batch-list data-store-id="' + storeId + '">' +
              '<tr data-initial-batch-empty><td colspan="7" class="store-selection-empty">No opening batches added.</td></tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
        '<div data-variant-batch-groups hidden></div>' +
      '</section>';
  }

  function renderExistingConversionBatches(page, batches) {
    if (page.dataset.hasSavedVariants === "true") {
      syncBranchInventoryVariantGroups(page);
      const variants = page.getProductVariants ? page.getProductVariants() : [];
      const savedBatches = (batches || []).map(function (batch) {
        const variant = variants.find(function (entry) {
          return Number(entry.id) === Number(batch.variantId);
        });
        const panel = Array.from(page.querySelectorAll("[data-branch-inventory-panel]")).find(function (entry) {
          return Number(entry.dataset.storeId) === Number(batch.storeId);
        });
        const group = panel && Array.from(panel.querySelectorAll("[data-variant-batch-group]")).find(function (entry) {
          return String(entry.dataset.variantKey) === String(variant && (variant.clientKey || variant.id) || "");
        });
        const list = group && group.querySelector("[data-initial-batch-list]");
        if (!variant || !list) {
          throw new Error("Saved batch #" + batch.batchId + " has no matching variant inventory. Reload the product or resolve the batch assignment.");
        }
        return { batch: batch, list: list };
      });
      page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
        const section = panel.querySelector("[data-existing-batch-assignment]");
        const list = panel.querySelector("[data-existing-batch-list]");
        if (section) section.hidden = true;
        if (list) list.replaceChildren();
      });
      savedBatches.forEach(function (entry) {
        entry.list.appendChild(createSavedVariantBatchRow(entry.batch));
      });
      syncBranchInventoryVariantGroups(page);
      page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
        updateStoreInventoryPanel(page, panel);
      });
      return;
    }

    const byStore = new Map();
    (batches || []).forEach(function (batch) {
      const storeId = Number(batch.storeId);
      if (!byStore.has(storeId)) byStore.set(storeId, []);
      byStore.get(storeId).push(batch);
    });
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      const section = panel.querySelector("[data-existing-batch-assignment]");
      const list = panel.querySelector("[data-existing-batch-list]");
      if (!section || !list) return;
      const storeBatches = byStore.get(Number(panel.dataset.storeId)) || [];
      list.replaceChildren();
      section.hidden = storeBatches.length === 0;
      const heading = section.querySelector(".branch-inventory-batch-heading h3");
      const help = section.querySelector(".branch-inventory-batch-heading p");
      if (heading) heading.textContent = "Existing batch history";
      if (help) help.textContent = "These recorded batches are retained for history. Enter current physical stock as separate batches under each variant below.";
      storeBatches.forEach(function (batch) {
        const row = document.createElement("tr");
        row.dataset.conversionHistoryBatchRow = "";
        row.dataset.batchId = String(batch.batchId);
        row.dataset.storeId = String(batch.storeId);
        row.dataset.quantityRemaining = String(batch.quantityRemaining);
        row.dataset.expirationDate = String(batch.expirationDate || "");
        row.dataset.stockCondition = String(batch.stockCondition || "");
        row.dataset.unitCost = String(batch.unitCost || 0);
        const batchDetails = [];
        if (batch.supplierName) batchDetails.push(batch.supplierName);
        if (batch.sourceReference && batch.sourceReference !== batch.supplierName) batchDetails.push(batch.sourceReference);
        if (!batch.supplierName && !batch.sourceReference && batch.supplierId) {
          batchDetails.push("Supplier #" + batch.supplierId);
        }
        [
          "#" + batch.batchId + (batchDetails.length ? " · " + batchDetails.join(" · ") : "")
        ].forEach(function (text) {
          const cell = document.createElement("td");
          cell.textContent = text;
          row.appendChild(cell);
        });
        const quantityCell = document.createElement("td");
        quantityCell.textContent = String(batch.quantityRemaining);
        row.appendChild(quantityCell);
        [
          batch.expirationDate || "No expiration date",
          [batch.sourceType || "Unknown source", batch.stockCondition || "Unknown condition"].join(" · "),
          "₱" + Number(batch.unitCost || 0).toFixed(2)
        ].forEach(function (text) {
          const cell = document.createElement("td");
          cell.textContent = text;
          row.appendChild(cell);
        });
        list.appendChild(row);
      });
    });
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      updateStoreInventoryPanel(page, panel);
    });
  }

  function createSavedVariantBatchRow(batch) {
    const row = document.createElement("tr");
    row.dataset.savedVariantBatchRow = "";
    row.dataset.batchId = String(batch.batchId);
    row.dataset.quantityRemaining = String(batch.quantityRemaining);
    row.dataset.expirationDate = String(batch.expirationDate || "");
    const batchDetails = [];
    if (batch.supplierName) batchDetails.push(batch.supplierName);
    if (batch.sourceReference && batch.sourceReference !== batch.supplierName) batchDetails.push(batch.sourceReference);
    if (!batch.supplierName && !batch.sourceReference && batch.supplierId) {
      batchDetails.push("Supplier #" + batch.supplierId);
    }
    const sourceDetails = [
      batch.sourceType || "Unknown source",
      batch.stockCondition || "Unknown condition"
    ].join(" · ");
    [
      "#" + batch.batchId,
      String(batch.quantityRemaining),
      batch.expirationDate || "No expiration date",
      sourceDetails,
      batchDetails.join(" · ") || "—",
      "₱" + Number(batch.unitCost || 0).toFixed(2),
      ""
    ].forEach(function (text) {
      const cell = document.createElement("td");
      cell.textContent = text;
      row.appendChild(cell);
    });
    return row;
  }

  function variantBatchGroupMarkup(storeId, variant) {
    const key = String(variant.clientKey || variant.id || "");
    const name = String(variant.name || "Unnamed variant");
    return '' +
      '<section class="variant-opening-batches" data-variant-batch-group data-variant-key="' + escapeHtml(key) + '" data-variant-name="' + escapeHtml(name) + '">' +
        '<div class="branch-inventory-batch-heading">' +
          '<div><h3>' + escapeHtml(name) + '</h3><p>Stock: <strong data-variant-batch-total>0</strong> units · Inventory batches</p></div>' +
          '<button class="secondary-button" type="button" data-add-initial-batch data-store-id="' + storeId + '" data-variant-key="' + escapeHtml(key) + '">+ Add stock batch</button>' +
        '</div>' +
        '<div class="store-table-wrap">' +
          '<table class="store-selection-table branch-inventory-table">' +
            '<thead><tr><th>Batch / lot</th><th>Quantity</th><th>Expiration date</th><th>Purchase source</th><th class="batch-source-column">Supplier/Where purchased</th><th class="batch-cost-column">Cost / unit</th><th></th></tr></thead>' +
            '<tbody data-initial-batch-list data-store-id="' + storeId + '" data-variant-key="' + escapeHtml(key) + '" data-variant-name="' + escapeHtml(name) + '">' +
              '<tr data-initial-batch-empty><td colspan="7" class="store-selection-empty">No opening batches added.</td></tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>';
  }

  function isVariantAvailableInBranch(variant, storeId) {
    const stock = (variant.storeStocks || []).find(function (entry) {
      return Number(entry.storeId ?? entry.store_id) === Number(storeId);
    });
    return !stock || (stock.isAvailable !== false && stock.isAvailable !== 0 && stock.isAvailable !== "0");
  }

  function canAddVariantBranchInventory(isAvailable, existingQuantity, hasSavedBatch, historyLoaded) {
    return Boolean(isAvailable) && !hasSavedBatch && Number(existingQuantity || 0) <= 0 &&
      historyLoaded !== false;
  }

  function syncBranchInventoryBranchOptions(page) {
    const card = page.querySelector("[data-branch-inventory]");
    if (!card) return;
    const select = card.querySelector("[data-branch-inventory-store]");
    const empty = card.querySelector("[data-branch-inventory-empty]");
    if (!select) return;
    const selectedStores = branchInventorySelectedStores(page);
    const previousBranchId = select.value;
    select.innerHTML = selectedStores.map(function (branch) {
      return '<option value="' + branch.id + '">' + escapeHtml(branch.name) + '</option>';
    }).join("");
    select.disabled = selectedStores.length === 0;
    if (empty) empty.hidden = selectedStores.length > 0;
    if (!selectedStores.length) {
      showBranchInventoryPanel(page, "");
      syncBranchInventoryAvailability(page);
      page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
        updateStoreInventoryPanel(page, panel);
      });
      return;
    }
    const nextBranchId = selectedStores.some(function (branch) { return String(branch.id) === previousBranchId; })
      ? previousBranchId
      : String(selectedStores[0].id);
    select.value = nextBranchId;
    showBranchInventoryPanel(page, nextBranchId);
    syncBranchInventoryAvailability(page);
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      updateStoreInventoryPanel(page, panel);
    });
  }

  function branchInventorySelectedStores(page) {
    const conversionStores = page.dataset.addItemEditMode === "true" &&
    (page.dataset.variantConversionMode === "true" || page.dataset.hasSavedVariants === "true") &&
      typeof page.getVariantConversionStores === "function"
      ? page.getVariantConversionStores()
      : [];
    const recordedStoreIds = new Set(conversionStores.map(function (store) {
      return Number(store.id);
    }));
    return Array.from(page.querySelectorAll("[data-store-row]")).reduce(function (result, row) {
      const checkbox = row.querySelector("[data-store-option]");
      if (checkbox && (checkbox.checked || recordedStoreIds.has(Number(checkbox.value)))) {
        result.push({ id: Number(checkbox.value), name: checkbox.dataset.storeName || "" });
      }
      return result;
    }, []);
  }

  function syncBranchInventoryAvailability(page) {
    const card = page.querySelector("[data-branch-inventory]");
    if (!card) return;
    syncBranchInventoryVisibility(page);
    const hasSelectedBranch = branchInventorySelectedStores(page).length > 0;
    const readOnlyInventory = page.dataset.hasSavedVariants === "true";
    card.querySelectorAll("input, select, textarea, button").forEach(function (control) {
      const branchSelector = control.matches("[data-branch-inventory-store]");
      const variantBatchGroup = control.closest("[data-variant-batch-group]");
      const batchEntryControl = control.matches(
        "[data-add-initial-batch], [data-initial-batch-field], [data-remove-initial-batch]"
      );
      const canAddVariantInventory = Boolean(
        variantBatchGroup &&
        variantBatchGroup.dataset.canAddInventory === "true" &&
        batchEntryControl
      );
      const disabled = branchSelector
        ? !hasSelectedBranch
        : readOnlyInventory && !canAddVariantInventory;
      control.disabled = disabled;
      if (disabled) control.setAttribute("aria-disabled", "true");
      else control.removeAttribute("aria-disabled");
    });
  }

  function syncBranchInventoryVisibility(page) {
    const card = page.querySelector("[data-branch-inventory]");
    if (!card) return;
    if (page.dataset.addItemEditMode !== "true") {
      card.hidden = false;
      return;
    }

    const variantsEnabled = Boolean(page.querySelector("[data-variants-enabled]")?.checked);
    const variants = variantsEnabled && typeof page.getProductVariants === "function"
      ? page.getProductVariants()
      : [];
    const savedVariantInventory = page.dataset.hasSavedVariants === "true" && variants.length > 0;
    const conversionInventory = page.dataset.variantConversionMode === "true" && variants.length > 0;
    card.hidden = !(savedVariantInventory || conversionInventory);
    const hint = card.querySelector("[data-branch-inventory-help]");
    if (hint && !card.hidden) {
      hint.textContent = savedVariantInventory
        ? "Existing stock and batch history are read-only here. You can add opening batches only for an available variant with no branch stock or batch history; use Inventory Management to change existing inventory."
        : "Enter the actual stock for each variant. Add batches separately and provide the quantity, expiration date, purchase source, supplier, and cost per unit. Existing stock will be used to calculate the stock difference.";
    }
  }

  function showBranchInventoryPanel(page, storeId) {
    page.querySelectorAll("[data-branch-inventory-panel]").forEach(function (panel) {
      panel.hidden = !storeId || String(panel.dataset.storeId) !== String(storeId);
    });
  }

  function createInitialBatchRow(page, storeId, batch) {
    const source = String(batch && batch.source || "local_grocery");
    const costField = source === "supplier" ? "#cost" : "#default-purchase-cost";
    const defaultCost = batch && batch.unitCost !== undefined
      ? batch.unitCost
      : page.querySelector(costField)?.value || "";
    const row = document.createElement("tr");
    row.setAttribute("data-initial-batch-row", "");
    if (batch && batch.variantName) row.dataset.variantName = batch.variantName;
    if (batch && batch.variantKey) row.dataset.variantKey = batch.variantKey;
    row.innerHTML = [
      '<td data-label="Batch / lot"><strong data-initial-batch-label>Opening batch</strong></td>',
      '<td data-label="Quantity"><input class="store-preview-input" type="number" min="0.001" max="999999999.999" step="' + (isWeightVolumeProduct(page) ? "0.001" : "1") + '" inputmode="decimal" data-initial-batch-field="quantity" value="' + escapeHtml(batch && batch.quantity !== undefined ? batch.quantity : "") + '" aria-label="Batch quantity for store ' + escapeHtml(storeId) + '"></td>',
      '<td data-label="Expiration date"><input class="store-preview-input" type="date" data-initial-batch-field="expirationDate" value="' + escapeHtml(batch && batch.expirationDate || "") + '" aria-label="Batch expiration date"></td>',
      '<td data-label="Purchase source">' +
        '<select class="store-preview-input" data-initial-batch-field="source" aria-label="Batch purchase source">' +
          '<option value="supplier"' + (source === "supplier" ? " selected" : "") + '>Supplier</option>' +
          '<option value="local_grocery"' + (source === "local_grocery" ? " selected" : "") + '>Local Grocery / Other Branch</option>' +
        '</select>' +
      '</td>',
      '<td class="batch-source-column" data-label="Supplier/Where purchased">' +
        '<select class="store-preview-input" data-initial-batch-field="supplierId" aria-label="Registered supplier for batch" hidden>' +
          '<option value="">Select a registered supplier</option>' +
        '</select>' +
        '<input class="store-preview-input" type="text" maxlength="80" data-initial-batch-field="sourceReference" placeholder="Where was it purchased?" aria-label="Purchase location for batch" value="' + escapeHtml(batch && batch.sourceReference || "") + '" hidden>' +
      '</td>',
      '<td class="batch-cost-column" data-label="Cost / unit"><input class="store-preview-input" type="number" min="0" step="0.01" inputmode="decimal" data-initial-batch-field="unitCost" value="' + escapeHtml(defaultCost) + '" aria-label="Batch cost per unit"></td>',
      '<td data-label="Actions"><button class="secondary-button" type="button" data-remove-initial-batch aria-label="Remove batch">Remove</button></td>'
    ].join("");
    populateInitialBatchSupplierSelects(page, row);
    const supplierSelect = row.querySelector('[data-initial-batch-field="supplierId"]');
    if (supplierSelect && batch && batch.supplierId) supplierSelect.value = String(batch.supplierId);
    updateInitialBatchSourceFields(row);
    return row;
  }

  function populateInitialBatchSupplierSelects(page, root) {
    let suppliers = [];
    try {
      suppliers = JSON.parse(page.dataset.initialBatchSuppliers || "[]");
    } catch (error) {
      suppliers = [];
    }
    (root || page).querySelectorAll('[data-initial-batch-field="supplierId"]').forEach(function (select) {
      const selectedValue = select.value;
      select.innerHTML = suppliers.length
        ? '<option value="">Select a registered supplier</option>' + suppliers.map(function (supplier) {
          return '<option value="' + escapeHtml(supplier.id) + '">' + escapeHtml(supplier.name) + '</option>';
        }).join("")
        : '<option value="">No active suppliers available</option>';
      select.disabled = suppliers.length === 0;
      if (selectedValue && Array.from(select.options).some(function (option) {
        return option.value === selectedValue;
      })) {
        select.value = selectedValue;
      }
    });
  }

  function updateInitialBatchSourceFields(row) {
    if (!row) return;
    const source = row.querySelector('[data-initial-batch-field="source"]')?.value;
    const supplierSelect = row.querySelector('[data-initial-batch-field="supplierId"]');
    const locationInput = row.querySelector('[data-initial-batch-field="sourceReference"]');
    if (supplierSelect) supplierSelect.hidden = source !== "supplier";
    if (locationInput) locationInput.hidden = source !== "local_grocery";
  }

  function updateStoreInventoryPanel(page, panel) {
    if (!panel) return;
    const storeId = Number(panel.dataset.storeId);
    const rows = Array.from(panel.querySelectorAll("[data-initial-batch-row]"));
    const today = localDateString(new Date());
    const nearDate = new Date();
    nearDate.setDate(nearDate.getDate() + 30);
    const nearDateString = localDateString(nearDate);
    let total = 0;
    let activeCount = 0;
    let expired = 0;
    let nearExpiry = 0;
    rows.forEach(function (row) {
      const label = row.querySelector("[data-initial-batch-label]");
      if (label) label.textContent = "Opening batch";
      const quantity = Number(row.querySelector('[data-initial-batch-field="quantity"]')?.value || 0);
      const expirationDate = String(row.querySelector('[data-initial-batch-field="expirationDate"]')?.value || "").slice(0, 10);
      if (!Number.isFinite(quantity) || quantity <= 0) return;
      total += quantity;
      if (!expirationDate || expirationDate >= today) activeCount += 1;
      if (expirationDate && expirationDate < today) expired += quantity;
      else if (expirationDate && expirationDate <= nearDateString) nearExpiry += quantity;
    });
    const savedRows = Array.from(panel.querySelectorAll("[data-saved-variant-batch-row]"));
    savedRows.forEach(function (row) {
      const quantity = Number(row.dataset.quantityRemaining || 0);
      const expirationDate = String(row.dataset.expirationDate || "").slice(0, 10);
      total += quantity;
      if (!expirationDate || expirationDate >= today) activeCount += 1;
      if (expirationDate && expirationDate < today) expired += quantity;
      else if (expirationDate && expirationDate <= nearDateString) nearExpiry += quantity;
    });
    panel.querySelectorAll("[data-variant-batch-group]").forEach(function (group) {
      const groupRows = Array.from(group.querySelectorAll("[data-initial-batch-row]"));
      const groupSavedRows = Array.from(group.querySelectorAll("[data-saved-variant-batch-row]"));
      const groupTotal = groupRows.reduce(function (sum, row) {
        return sum + Math.max(0, Number(row.querySelector('[data-initial-batch-field="quantity"]')?.value || 0));
      }, 0) + groupSavedRows.reduce(function (sum, row) {
        return sum + Math.max(0, Number(row.dataset.quantityRemaining || 0));
      }, 0);
      const variantTotal = group.querySelector("[data-variant-batch-total]");
      if (variantTotal) variantTotal.textContent = String(roundBatchQuantity(groupTotal));
      const groupEmpty = group.querySelector("[data-initial-batch-empty]");
      if (groupEmpty) groupEmpty.hidden = groupRows.length > 0 || groupSavedRows.length > 0;
    });
    panel.querySelector("[data-batch-total]").textContent = String(roundBatchQuantity(total));
    panel.querySelector("[data-batch-active-count]").textContent = String(activeCount);
    panel.querySelector("[data-batch-expired-stock]").textContent = String(roundBatchQuantity(expired));
    panel.querySelector("[data-batch-near-expiry]").textContent = String(roundBatchQuantity(nearExpiry));
    const emptyRow = panel.querySelector("[data-initial-batch-empty]");
    if (emptyRow) emptyRow.hidden = rows.length > 0;
    const variantsToggle = page.querySelector("[data-variants-enabled]");
    if (variantsToggle) variantsToggle.disabled = Boolean(page.querySelector("[data-initial-batch-row]"));
    syncItemExpirationFromInitialBatches(page);

    const storeRow = Array.from(page.querySelectorAll("[data-store-row]")).find(function (row) {
      return Number(row.querySelector("[data-store-option]")?.value) === storeId;
    });
    const stockInput = storeRow && storeRow.querySelector('[data-store-field="inStock"]');
    if (stockInput) {
      stockInput.value = String(roundBatchQuantity(total));
      stockInput.readOnly = true;
      stockInput.setAttribute("aria-readonly", "true");
      stockInput.title = "Automatically calculated from Branch Inventory batches";
    }
    if (page.querySelector("[data-variants-enabled]")?.checked) {
      const selectedStoreIds = new Set(branchInventorySelectedStores(page).map(function (store) {
        return Number(store.id);
      }));
      const productTotal = Array.from(page.querySelectorAll("[data-branch-inventory-panel]")).reduce(function (sum, storePanel) {
        return selectedStoreIds.has(Number(storePanel.dataset.storeId))
          ? sum + Number(storePanel.querySelector("[data-batch-total]")?.textContent || 0)
          : sum;
      }, 0);
      const productStockInput = page.querySelector("#in-stock");
      if (productStockInput) productStockInput.value = String(roundBatchQuantity(productTotal));
    }
  }

  function syncItemExpirationFromInitialBatches(page) {
    const expirationInput = page.querySelector("#expiration-date");
    if (!expirationInput) return;
    const dates = collectInitialBatches(page).filter(function (batch) {
      return Number(batch.quantity) > 0 && batch.expirationDate;
    }).map(function (batch) {
      return batch.expirationDate;
    }).sort();
    if (dates.length) expirationInput.value = dates[0];
  }

  function roundBatchQuantity(value) {
    return Math.round(Number(value || 0) * 1000) / 1000;
  }

  function localDateString(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function bindBranchSelection(page) {
    const allStoresCheckbox = page.querySelector("[data-all-stores]");
    const storeList = page.querySelector("[data-store-list]");
    const dropdown = page.querySelector("[data-store-dropdown]");
    const dropdownButton = page.querySelector("[data-store-dropdown-button]");
    const searchInput = page.querySelector("[data-store-search]");
    const summary = page.querySelector("[data-store-summary]");
    if (!storeList) return;

    const variantsToggle = page.querySelector("[data-variants-enabled]");
    if (variantsToggle) {
      variantsToggle.onchange = function () {
        syncInventoryCardVisibility(page, parseJson(page.dataset.availableStores) || []);
        syncBranchSellingPriceVisibility(page);
        syncBranchFieldStates(page);
      };
    }

    function sync(resetBranchSelections) {
      const allStoresSelected = Boolean(allStoresCheckbox && allStoresCheckbox.checked);
      storeList.classList.toggle("disabled", allStoresSelected);
      storeList.querySelectorAll("[data-store-option]").forEach(function (checkbox) {
        if (allStoresSelected) {
          checkbox.checked = true;
        } else if (resetBranchSelections) {
          checkbox.checked = false;
        }
        if (checkbox.checked) {
          setDefaultBranchSellingPrice(
            checkbox.closest("[data-store-row]"),
            page.dataset.defaultSellingPrice
          );
        }
        checkbox.disabled = allStoresSelected;
        if (allStoresSelected) checkbox.setAttribute("aria-disabled", "true");
        else checkbox.removeAttribute("aria-disabled");
      });
      updateStoreSummary(page);
      syncBranchPreviews(page);
      syncBranchFieldStates(page);
      syncBranchSellingPriceVisibility(page);
      if (isAddItemEditMode(page)) lockBranchSelectionControls(page);
      page.dispatchEvent(new Event("productbrancheschange", { bubbles: true }));
    }

    function filterStores() {
      const query = String(searchInput?.value || "").trim().toLowerCase();
      storeList.querySelectorAll("[data-store-row]").forEach(function (row) {
        row.hidden = query && !row.textContent.toLowerCase().includes(query);
      });
    }

    if (allStoresCheckbox) {
      allStoresCheckbox.onchange = function () {
        sync(true);
      };
    }
    storeList.querySelectorAll("[data-store-option]").forEach(function (checkbox) {
      checkbox.onchange = function () {
        if (allStoresCheckbox && !checkbox.checked) allStoresCheckbox.checked = false;
        if (checkbox.checked) {
          setDefaultBranchSellingPrice(
            checkbox.closest("[data-store-row]"),
            page.dataset.defaultSellingPrice
          );
        }
        updateStoreSummary(page);
        syncBranchFieldStates(page);
        syncBranchSellingPriceVisibility(page);
        page.dispatchEvent(new Event("productbrancheschange", { bubbles: true }));
      };
    });
    storeList.querySelectorAll("[data-store-row]").forEach(function (row) {
      row.onclick = function (event) {
        if (event.target.closest("input, select, textarea, button, a")) return;
        const checkbox = row.querySelector("[data-store-option]");
        if (!checkbox || checkbox.disabled) return;
        checkbox.checked = !checkbox.checked;
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      };
    });
    if (dropdownButton && dropdown) {
      dropdownButton.onclick = function () {
        const isOpen = dropdown.classList.toggle("open");
        dropdownButton.setAttribute("aria-expanded", String(isOpen));
        if (isOpen) searchInput?.focus();
      };
    }
    if (searchInput) searchInput.oninput = filterStores;
    if (!document.body.dataset.storeDropdownCloseBound) {
      document.body.dataset.storeDropdownCloseBound = "true";
      document.addEventListener("click", function (event) {
        document.querySelectorAll("[data-store-dropdown].open").forEach(function (openDropdown) {
          if (openDropdown.contains(event.target)) return;
          openDropdown.classList.remove("open");
          openDropdown.querySelector("[data-store-dropdown-button]")?.setAttribute("aria-expanded", "false");
        });
      });
    }
    sync(false);
  }

  function syncBranchFieldStates(page) {
    const root = resolveAddItemPage(page);
    if (!root) return;
    const storeCard = root.querySelector("[data-store-selection-card]");
    if (storeCard && storeCard.hidden) {
      storeCard.querySelectorAll("input, select, textarea, button").forEach(function (control) {
        control.disabled = true;
        control.setAttribute("aria-disabled", "true");
      });
      return;
    }
    if (isAddItemEditMode(root)) {
      if (typeof lockBranchSelectionControls === "function") {
        lockBranchSelectionControls(root);
      } else {
        root.querySelectorAll(".store-selection-card input, .store-selection-card select, .store-selection-card textarea, .store-selection-card button").forEach(function (control) {
          control.disabled = true;
          control.setAttribute("aria-disabled", "true");
        });
      }
      return;
    }
    root.querySelectorAll("[data-store-row]").forEach(function (row) {
      const checked = Boolean(row.querySelector("[data-store-option]")?.checked);
      row.querySelectorAll("[data-store-field]").forEach(function (input) {
        if (input.matches('[data-store-field="price"]')) {
          input.disabled = !checked;
          if (!checked) input.setAttribute("aria-disabled", "true");
          else input.removeAttribute("aria-disabled");
          input.required = checked && !Boolean(root.querySelector("[data-variants-enabled]")?.checked);
          input.setAttribute("aria-required", input.required ? "true" : "false");
          return;
        }
        input.disabled = !checked;
        if (!checked) input.setAttribute("aria-disabled", "true");
        else input.removeAttribute("aria-disabled");
      });
    });
  }

  function isAddItemEditMode(root) {
    const page = resolveAddItemPage(root);
    return page && page.dataset && page.dataset.addItemEditMode === "true";
  }

  function resolveAddItemPage(root) {
    if (root && root.dataset && (root.classList?.contains("owner-page") || root.classList?.contains("manager-page"))) {
      return root;
    }
    if (root && root.querySelector) {
      return root.querySelector(".owner-page, .manager-page");
    }
    return document.querySelector(".owner-page, .manager-page");
  }

  function syncInventoryCardVisibility(page, branches) {
    const inventoryCard = page.querySelector('.form-card[aria-label="Inventory"]');
    const storeCard = page.querySelector("[data-store-selection-card]");
    if (!inventoryCard && !storeCard) return;
    const accessibleStores = Array.isArray(branches) ? branches : [];
    const useBranchSection = accessibleStores.length > 0 ||
      Boolean(page.querySelector("[data-product-variants]")) ||
      Boolean(page.querySelector("[data-variants-enabled]")?.checked);

    if (storeCard) {
      storeCard.hidden = !useBranchSection;
      storeCard.querySelectorAll("input, select, textarea, button").forEach(function (control) {
        control.disabled = !useBranchSection;
        if (!useBranchSection) control.setAttribute("aria-disabled", "true");
        else control.removeAttribute("aria-disabled");
      });
    }

    if (!inventoryCard) return;
    inventoryCard.hidden = useBranchSection;
    inventoryCard.querySelectorAll("input, select, textarea, button").forEach(function (control) {
      if (useBranchSection) {
        control.disabled = true;
        control.setAttribute("aria-disabled", "true");
        return;
      }
      if (page.dataset.addItemEditMode === "true" && control.id !== "default-purchase-cost") {
        control.disabled = true;
        control.setAttribute("aria-disabled", "true");
      } else {
        control.disabled = false;
        control.removeAttribute("aria-disabled");
      }
    });
  }

  function allBranchRowsChecked(page) {
    const storeOptions = Array.from(page.querySelectorAll("[data-store-option]"));
    return storeOptions.length > 0 && storeOptions.every(function (checkbox) {
      return checkbox.checked;
    });
  }

  function bindBranchPreviewInputs(page) {
    const root = resolveAddItemPage(page);
    if (!root || root.dataset.storePreviewBound) return;
    root.dataset.storePreviewBound = "true";
    ["#default-purchase-cost", "#in-stock", "#low-stock", "#optimal-stock"].forEach(function (selector) {
      root.querySelector(selector)?.addEventListener("input", function () {
        syncBranchPreviews(root);
      });
    });
  }

  function syncBranchPreviews(page) {
    const root = resolveAddItemPage(page);
    if (!root) return;
    bindBranchPreviewInputs(root);
    const values = {
      "default-purchase-cost": value(root, "#default-purchase-cost"),
      "in-stock": value(root, "#in-stock") || "0",
      "low-stock": value(root, "#low-stock"),
      "optimal-stock": value(root, "#optimal-stock")
    };
    root.querySelectorAll("[data-store-preview]").forEach(function (input) {
      input.value = values[input.dataset.storePreview] || "";
    });
  }

  function updateStoreSummary(root) {
    const summary = root.querySelector("[data-store-summary]");
    const allStoresCheckbox = root.querySelector("[data-all-stores]");
    if (!summary) return;
    if (allStoresCheckbox && allStoresCheckbox.checked) {
      summary.textContent = "All Branches";
      return;
    }
    const selected = Array.from(root.querySelectorAll("[data-store-option]:checked")).map(function (checkbox) {
      return checkbox.dataset.storeName || checkbox.closest(".store-option")?.textContent.trim() || "";
    }).filter(Boolean);
    summary.textContent = selected.length ? selected.join(", ") : "Select stores";
  }

  function setBranchAvailability(product) {
    const page = resolveAddItemPage(document);
    const allStoresCheckbox = page && page.querySelector("[data-all-stores]");
    const storeOptions = Array.from(page ? page.querySelectorAll("[data-store-option]") : []);

    const assignedIds = (product.storeIds || []).concat((product.storeStocks || []).map(function (stock) {
      return stock.storeId ?? stock.store_id;
    }));
    const selectedIds = new Set(assignedIds.map(function (id) {
      return String(id || "");
    }).filter(Boolean));
    const hasBranchSelection = selectedIds.size > 0;

    if (allStoresCheckbox) allStoresCheckbox.checked = product.availableAllStores === true || (!hasBranchSelection && product.availableAllStores !== false);
    if (page && isAddItemEditMode(page)) {
      const existingIds = allStoresCheckbox && allStoresCheckbox.checked
        ? storeOptions.map(function (checkbox) { return String(checkbox.value); })
        : Array.from(selectedIds);
      page.dataset.originalStoreIds = JSON.stringify(existingIds);
      page.dataset.branchAssignmentsReady = "true";
    }
    storeOptions.forEach(function (checkbox) {
      const matchesId = selectedIds.has(String(checkbox.value));
      checkbox.checked = matchesId;
    });
    fillBranchStockFields(product);
    bindBranchSelection(page);
    updateStoreSummary(page);
    if (document.querySelector(".owner-page, .manager-page")?.dataset.addItemEditMode === "true") {
      lockBranchSelectionControls(document);
    }
  }

  function lockBranchSelectionControls(root) {
    const page = resolveAddItemPage(root) || root?.closest?.(".owner-page, .manager-page");
    const controlsRoot = page || root;
    controlsRoot.querySelectorAll(".store-selection-card input, .store-selection-card select, .store-selection-card textarea, .store-selection-card button").forEach(function (control) {
      const storeCheckbox = control.closest("[data-store-row]")?.querySelector("[data-store-option]");
      if (control.matches("[data-store-option]")) {
        const originalStoreIds = new Set(parseJson(page?.dataset.originalStoreIds) || []);
        const assigned = originalStoreIds.has(String(control.value)) ||
          Boolean(page?.querySelector("[data-all-stores]")?.checked);
        const ready = page?.dataset.branchAssignmentsReady === "true";
        control.disabled = !ready || assigned;
        if (control.disabled) control.setAttribute("aria-disabled", "true");
        else control.removeAttribute("aria-disabled");
        return;
      }
      if (control.matches('[data-store-field="optimalStock"]') && storeCheckbox?.checked) {
        const originalStoreIds = new Set(parseJson(page?.dataset.originalStoreIds) || []);
        if (!originalStoreIds.has(String(storeCheckbox.value))) {
          control.disabled = false;
          control.removeAttribute("aria-disabled");
          return;
        }
      }
      if (control.matches('[data-store-field="price"]') && storeCheckbox?.checked && page?.querySelector("[data-product-variants]")) {
        control.disabled = false;
        control.removeAttribute("aria-disabled");
        return;
      }
      control.disabled = true;
      control.setAttribute("aria-disabled", "true");
    });
  }

  function syncBranchSellingPriceVisibility(root) {
    const page = resolveAddItemPage(root);
    if (!page) return;
    const hidden = Boolean(page.querySelector("[data-variants-enabled]")?.checked);
    page.querySelectorAll("[data-branch-selling-price-heading], [data-branch-selling-price-cell]").forEach(function (element) {
      element.hidden = hidden;
    });
    const header = page.querySelector("[data-branch-selling-price-heading]");
    if (header) {
      header.textContent = "Selling Price";
      if (!hidden) {
        const marker = document.createElement("span");
        marker.className = "required-marker";
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = "*";
        header.appendChild(marker);
      }
    }
    page.querySelectorAll('[data-store-field="price"]').forEach(function (input) {
      input.required = !hidden && Boolean(input.closest("[data-store-row]")?.querySelector("[data-store-option]")?.checked);
      input.setAttribute("aria-required", input.required ? "true" : "false");
    });
  }

  function fillBranchStockFields(product) {
    const stocksByBranch = new Map((product.storeStocks || []).map(function (stock) {
      return [String(stock.storeId ?? stock.store_id), stock];
    }));
    document.querySelectorAll("[data-store-row]").forEach(function (row) {
      const storeId = String(row.querySelector("[data-store-option]")?.value || "");
      const stock = stocksByBranch.get(storeId);
      if (!stock) {
        setBranchFieldValue(row, "price", "");
        return;
      }
      setBranchFieldValue(row, "inStock", stock.inStock ?? stock.in_stock ?? 0);
      setBranchFieldValue(row, "lowStock", stock.lowStock ?? stock.low_stock ?? "");
      setBranchFieldValue(row, "optimalStock", stock.optimalStock ?? stock.optimal_stock ?? "");
      setBranchFieldValue(row, "defaultPurchaseCost", stock.defaultPurchaseCost ?? stock.default_purchase_cost ?? "");
      setBranchFieldValue(row, "price", stock.price ?? product.price ?? "");
    });
  }

  function setBranchFieldValue(row, field, nextValue) {
    const input = row.querySelector('[data-store-field="' + field + '"]');
    if (input) input.value = nextValue === null || nextValue === undefined ? "" : String(nextValue);
  }

  function setDefaultBranchSellingPrice(row, defaultPrice) {
    const input = row && row.querySelector('[data-store-field="price"]');
    if (!input || String(input.value || "").trim()) return;
    input.value = defaultPrice === null || defaultPrice === undefined ? "" : String(defaultPrice);
  }

  function addBranchSelectionStyles() {
    if (document.querySelector("#store-selection-styles")) return;
    const style = document.createElement("style");
    style.id = "store-selection-styles";
    style.textContent = `
      .store-selection-card {
        display: grid;
        gap: 12px !important;
        padding: 14px !important;
        overflow: visible;
      }

      .store-selection-card h2 {
        margin: 0;
        color: #222222;
        font-size: 0.95rem;
        font-weight: 700;
      }

      .branch-availability-note {
        margin: 0;
        color: #555555;
        font-size: 0.82rem;
        line-height: 1.4;
      }

      .store-selection-card .section-heading {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 12px !important;
        margin: 0;
        padding-bottom: 6px !important;
        border-bottom: 1px solid #dddddd !important;
      }

      .store-selection-card .store-stock-unit-control {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
        flex: 0 0 auto;
        color: #374151;
        font-size: 0.82rem;
        font-weight: 600;
      }

      .store-selection-card .store-stock-unit-control[hidden] {
        display: none !important;
      }

      .store-selection-card .store-stock-unit-control label {
        margin: 0;
        white-space: nowrap;
        line-height: 1.2;
      }

      .store-selection-card .store-stock-unit-control .stock-unit-select {
        width: 62px !important;
        min-width: 62px !important;
        max-width: 62px !important;
        height: 36px !important;
        padding: 0 20px 0 10px !important;
      }

      .store-all-row {
        min-height: 34px;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 10px !important;
        margin: 0;
        width: fit-content !important;
        max-width: 100% !important;
        color: #222222;
        font-size: 0.86rem;
        font-weight: 400;
      }

      .owner-page .item-form-page .store-all-row input[type="checkbox"],
      .manager-page .item-form-page .store-all-row input[type="checkbox"],
      .owner-page .item-form-page .store-selection-table input[type="checkbox"],
      .manager-page .item-form-page .store-selection-table input[type="checkbox"] {
        width: 18px !important;
        min-width: 18px !important;
        max-width: 18px !important;
        height: 18px !important;
        min-height: 18px !important;
        max-height: 18px !important;
        flex: 0 0 18px !important;
        margin: 0 !important;
        padding: 0 !important;
        accent-color: #70ad47;
      }

      .store-all-row span {
        display: block;
        max-width: 280px;
        line-height: 1.35;
      }

      .store-table-wrap {
        width: 100%;
        overflow-x: auto;
      }

      .store-selection-table {
        width: 100%;
        min-width: 820px;
        border-collapse: collapse;
        table-layout: fixed;
        color: #222222;
        font-size: 0.88rem;
      }

      .form-card .field[hidden],
      .store-selection-table [hidden] {
        display: none !important;
      }

      .branch-cost-guidance {
        margin: 0;
        color: #5f6874;
        font-size: 0.78rem;
        line-height: 1.4;
      }

      .branch-inventory-card {
        display: grid;
        gap: 14px;
      }

      .branch-inventory-card[hidden] {
        display: none !important;
        padding: 16px;
      }

      .branch-inventory-card .section-heading {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        margin: 0;
        padding-bottom: 8px;
        border-bottom: 1px solid #e4e7ec;
      }

      .branch-inventory-card .section-heading h2 {
        margin: 0;
        color: #222222;
        font-size: 0.95rem;
        font-weight: 700;
      }

      .branch-inventory-help,
      .branch-inventory-empty,
      .branch-inventory-batch-heading p {
        margin: 0;
        color: #667085;
        font-size: 0.82rem;
        line-height: 1.45;
      }

      .branch-inventory-batch-notice {
        margin: 0;
        color: #694c0b;
        font-size: 0.8rem;
        line-height: 1.45;
      }

      .branch-inventory-toolbar {
        display: flex;
        align-items: center;
        gap: 12px;
        max-width: 420px;
      }

      .branch-inventory-toolbar label {
        margin: 0;
        color: #475467;
        font-size: 0.84rem;
        font-weight: 600;
        white-space: nowrap;
      }

      .branch-inventory-toolbar select {
        width: 100%;
        min-height: 38px;
        border: 1px solid #d0d5dd;
        border-radius: 6px;
        background: #ffffff;
        padding: 0 10px;
        color: #222222;
        font: inherit;
      }

      .branch-inventory-summary {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        border: 1px solid #e4e7ec;
        border-radius: 6px;
        overflow: hidden;
      }

      .branch-inventory-summary-item {
        display: grid;
        grid-template-columns: 1fr auto;
        align-content: center;
        gap: 4px 8px;
        min-height: 68px;
        padding: 10px 12px;
        border-right: 1px solid #e4e7ec;
      }

      .branch-inventory-summary-item:last-child {
        border-right: 0;
      }

      .branch-inventory-summary-item span {
        grid-column: 1 / -1;
        color: #667085;
        font-size: 0.76rem;
      }

      .branch-inventory-summary-item strong {
        color: #20242a;
        font-size: 1.05rem;
      }

      .branch-inventory-summary-item small {
        align-self: end;
        color: #667085;
        font-size: 0.72rem;
      }

      .branch-inventory-batch-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin: 16px 0 8px;
      }

      .branch-inventory-batch-heading h3 {
        margin: 0 0 3px;
        color: #222222;
        font-size: 0.88rem;
      }

      .branch-inventory-table {
        min-width: 1120px;
      }

      .branch-inventory-table .batch-source-column {
        width: 280px;
        min-width: 280px;
      }

      .branch-inventory-table .batch-cost-column {
        width: 180px;
        min-width: 180px;
        padding-left: 24px !important;
      }

      .branch-inventory-table .store-preview-input {
        min-width: 85px;
      }

      .branch-inventory-table [data-remove-initial-batch] {
        min-height: 30px;
        padding: 4px 8px;
        white-space: nowrap;
      }

      .branch-inventory-panel[hidden],
      .branch-inventory-empty[hidden] {
        display: none !important;
      }

      @media (max-width: 700px) {
        .branch-inventory-card .section-heading,
        .branch-inventory-batch-heading {
          align-items: flex-start;
          flex-direction: column;
        }

        .branch-inventory-toolbar {
          align-items: flex-start;
          flex-direction: column;
          gap: 6px;
          max-width: none;
        }

        .branch-inventory-summary {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .branch-inventory-summary-item:nth-child(2) {
          border-right: 0;
        }

        .branch-inventory-summary-item:nth-child(-n + 2) {
          border-bottom: 1px solid #e4e7ec;
        }
      }

      .save-item-feedback {
        display: block;
        min-height: 1.25em;
        margin-top: 6px;
        font-size: 0.85rem;
      }

      .save-item-feedback.loading { color: #4f5f76; }
      .save-item-feedback.success { color: #267348; }
      .save-item-feedback.error { color: #a11313; }

      .store-selection-table th,
      .store-selection-table td {
        height: 50px;
        border-bottom: 1px solid #e4e4e4;
        padding: 8px 10px;
        text-align: left;
        vertical-align: middle;
      }

      .store-selection-table tbody tr {
        cursor: pointer;
      }

      .store-selection-table tbody tr:has(input:checked) {
        background: #fbfbfb;
      }

      .store-selection-table th {
        height: 52px;
        background: #ffffff !important;
        color: #606b7a;
        font-size: 0.78rem;
        font-weight: 500;
        white-space: nowrap;
      }

      .store-selection-table th:first-child,
      .store-selection-table td:first-child {
        width: 88px;
        padding-left: 10px;
      }

      .store-selection-table th:nth-child(2),
      .store-selection-table td:nth-child(2) {
        width: 150px;
      }

      .store-selection-table td strong {
        font-weight: 400;
      }

      .store-preview-input {
        width: 100% !important;
        min-height: 32px !important;
        border: 0 !important;
        border-bottom: 1px solid #d8dde3 !important;
        border-radius: 0 !important;
        background: transparent !important;
        box-shadow: none !important;
        color: #111827 !important;
        font-size: 0.9rem !important;
        font-weight: 400 !important;
        padding: 2px 0 !important;
      }

      .store-selection-table [data-store-field="inStock"][readonly] {
        background: #f3f4f6 !important;
        color: #64748b !important;
        cursor: not-allowed;
      }

      .store-selection-table .store-preview-input.field-error {
        border-bottom: 2px solid #a11313 !important;
      }

      .store-selection-table .required-warning {
        display: block;
        grid-column: 1 / -1;
      }

      .store-selection-table .store-selection-empty {
        height: 56px;
        padding-left: 24px;
        text-align: left;
      }

      .store-selection-help,
      .store-selection-empty {
        margin: 0;
        color: #667085;
        font-size: 0.88rem;
        font-weight: 550;
      }

      .store-selection-help {
        margin-top: 8px;
      }

      .store-dropdown {
        position: relative;
        min-width: 0;
      }

      .store-dropdown-button {
        width: 100%;
        min-height: 34px;
        border: 1px solid #bdbdbd;
        border-radius: 2px;
        background: #ffffff;
        color: #222222;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 6px 8px;
        font: inherit;
        font-size: 0.9rem;
        font-weight: 400;
        text-align: left;
      }

      .store-dropdown-button span:first-child {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .store-dropdown-panel {
        position: absolute;
        top: calc(100% + 6px);
        left: 0;
        right: 0;
        z-index: 20;
        display: none;
        border: 1px solid #bdbdbd;
        border-radius: 2px;
        background: #ffffff;
        box-shadow: none;
        padding: 8px;
      }

      .store-dropdown.open .store-dropdown-panel {
        display: grid;
        gap: 9px;
      }

      .store-search-input {
        width: 100%;
        min-height: 34px;
        border: 1px solid #bdbdbd;
        border-radius: 2px;
        padding: 0 10px;
        font: inherit;
      }

      .store-selection-list {
        display: grid;
        gap: 7px;
        min-width: 0;
        max-height: 220px;
        overflow: auto;
      }

      .store-selection-list.disabled {
        opacity: 1;
      }

      .store-option {
        min-height: 36px;
        display: flex;
        align-items: center;
        gap: 10px;
        border: 0;
        border-radius: 2px;
        padding: 6px 8px;
        background: #ffffff;
        color: #222222;
        font-size: 0.88rem;
        font-weight: 400;
        min-width: 0;
      }

      .store-option input[type="checkbox"] {
        width: 16px !important;
        min-width: 16px !important;
        max-width: 16px !important;
        height: 16px !important;
        min-height: 16px !important;
        flex: 0 0 16px !important;
        margin: 0 !important;
        padding: 0 !important;
      }

      .store-option:hover {
        background: #eeeeee;
      }

      .store-all-option {
        border-bottom: 1px solid #edf0f3;
        border-radius: 0;
      }

      .store-option span {
        min-width: 0;
        overflow-wrap: anywhere;
      }

      .owner-page .item-form-page .barcode-lookup-status,
      .manager-page .item-form-page .barcode-lookup-status {
        display: block !important;
        margin-top: -2px !important;
        color: #667085 !important;
        font-size: 0.82rem !important;
        font-weight: 400 !important;
        white-space: pre-line !important;
      }

      .owner-page .item-form-page .barcode-lookup-status.loading,
      .manager-page .item-form-page .barcode-lookup-status.loading {
        display: inline-flex !important;
        align-items: center !important;
        color: #4f5f76 !important;
        gap: 7px !important;
      }

      .owner-page .item-form-page .barcode-lookup-status.success,
      .manager-page .item-form-page .barcode-lookup-status.success {
        color: #267348 !important;
      }

      .owner-page .item-form-page .barcode-lookup-status.error,
      .manager-page .item-form-page .barcode-lookup-status.error {
        color: #a11313 !important;
      }

      .owner-page .item-form-page .barcode-lookup-status.loading::before,
      .manager-page .item-form-page .barcode-lookup-status.loading::before {
        content: "";
        width: 12px;
        height: 12px;
        border: 2px solid #cbd5e1;
        border-top-color: #4f5f76;
        border-radius: 999px;
        animation: barcodeLookupSpin 0.75s linear infinite;
        flex: 0 0 auto;
      }

      @keyframes barcodeLookupSpin {
        to { transform: rotate(360deg); }
      }

      @media (max-width: 760px) {
        .store-selection-card .section-heading,
        .store-all-row {
          margin-left: 0;
          margin-right: 0;
        }

        .store-all-row {
          min-height: 34px;
          gap: 10px;
          max-width: 100% !important;
        }

        .store-selection-table {
          min-width: 620px;
        }

        .store-dropdown-panel {
          position: static;
          margin-top: 7px;
          max-height: none;
        }

        .store-selection-list {
          max-height: 180px;
        }
      }

      @media (max-width: 640px) {
        .owner-page .item-form-page .store-selection-card {
          gap: 12px !important;
          padding: 12px !important;
          overflow: hidden !important;
        }

        .owner-page .item-form-page .store-selection-card .section-heading {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) !important;
          align-items: start !important;
          justify-content: stretch !important;
          gap: 8px !important;
          padding-bottom: 10px !important;
        }

        .owner-page .item-form-page .store-selection-card .section-heading h2,
        .owner-page .item-form-page .store-selection-card .section-heading .readonly-note {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          white-space: normal !important;
          word-break: normal !important;
          overflow-wrap: anywhere !important;
          text-align: left !important;
        }

        .owner-page .item-form-page .store-selection-card .section-heading .readonly-note {
          font-size: 0.82rem !important;
          line-height: 1.45 !important;
        }

        .owner-page .item-form-page .store-selection-card .store-stock-unit-control {
          width: 100% !important;
          margin-left: 0 !important;
          justify-content: space-between !important;
        }

        .owner-page .item-form-page .store-all-row {
          width: 100% !important;
          align-items: flex-start !important;
        }

        .owner-page .item-form-page .store-all-row span {
          max-width: none !important;
          min-width: 0 !important;
        }

        .owner-page .item-form-page .store-table-wrap {
          overflow-x: visible !important;
        }

        .owner-page .item-form-page .store-selection-table,
        .owner-page .item-form-page .store-selection-table tbody {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
        }

        .owner-page .item-form-page .store-selection-table {
          display: block !important;
          table-layout: auto !important;
          border-collapse: separate !important;
          border-spacing: 0 !important;
        }

        .owner-page .item-form-page .store-selection-table tbody {
          display: grid !important;
          gap: 10px !important;
        }

        .owner-page .item-form-page .store-selection-table thead {
          display: none !important;
        }

        .owner-page .item-form-page .store-selection-table tr[data-store-row] {
          display: grid !important;
          width: 100% !important;
          min-width: 0 !important;
          grid-template-columns: minmax(0, 1fr) !important;
          gap: 0 !important;
          padding: 0 !important;
          border: 1px solid #e4e8ee !important;
          border-radius: 6px !important;
          background: #ffffff !important;
          overflow: hidden !important;
        }

        .owner-page .item-form-page .store-selection-table th,
        .owner-page .item-form-page .store-selection-table td,
        .owner-page .item-form-page .store-selection-table th:first-child,
        .owner-page .item-form-page .store-selection-table td:first-child,
        .owner-page .item-form-page .store-selection-table th:nth-child(2),
        .owner-page .item-form-page .store-selection-table td:nth-child(2) {
          width: auto !important;
          min-width: 0 !important;
        }

        .owner-page .item-form-page .store-selection-table td {
          display: grid !important;
          grid-template-columns: minmax(92px, 34%) minmax(0, 1fr) !important;
          align-items: center !important;
          gap: 10px !important;
          height: auto !important;
          min-height: 50px !important;
          padding: 10px 12px !important;
          border-bottom: 1px solid #edf0f3 !important;
          text-align: left !important;
          white-space: normal !important;
        }

        .owner-page .item-form-page .store-selection-table td:last-child {
          border-bottom: 0 !important;
        }

        .owner-page .item-form-page .store-selection-table td::before,
        .owner-page .item-form-page .store-selection-table td:first-child::before {
          content: attr(data-label) !important;
          display: block !important;
          flex: none !important;
          min-width: 0 !important;
          color: #56657a !important;
          font-size: 0.72rem !important;
          font-weight: 700 !important;
          letter-spacing: 0.03em !important;
          line-height: 1.25 !important;
          text-align: left !important;
          text-transform: uppercase !important;
          white-space: normal !important;
          word-break: normal !important;
          overflow-wrap: normal !important;
        }

        .owner-page .item-form-page .store-selection-table td strong {
          display: block !important;
          min-width: 0 !important;
          color: #20242a !important;
          font-weight: 700 !important;
          line-height: 1.3 !important;
          overflow-wrap: anywhere !important;
        }

        .owner-page .item-form-page .store-selection-table input[type="checkbox"] {
          justify-self: start !important;
        }

        .owner-page .item-form-page .store-preview-input {
          min-height: 34px !important;
          padding: 4px 0 !important;
        }

        .owner-page .item-form-page .store-selection-table .store-selection-empty {
          display: block !important;
          width: 100% !important;
          padding: 14px 12px !important;
          text-align: left !important;
        }

        .owner-page .item-form-page .store-selection-table .store-selection-empty::before {
          content: "" !important;
          display: none !important;
        }
      }

      @media (max-width: 480px) {
        .store-dropdown-button {
          min-height: 38px;
        }

        .store-search-input {
          min-height: 38px;
        }

        .store-option {
          min-height: 38px;
          font-size: 0.86rem;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function addSuccessModalStyles() {
    if (document.querySelector("#save-confirmation-modal-styles")) return;

    const style = document.createElement("style");
    style.id = "save-confirmation-modal-styles";
    style.textContent = `
      .save-confirmation-modal {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: none;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.25);
        padding: 20px;
      }

      .readonly-identifier-input,
      .readonly-identifier-input:focus {
        background: #f3f5f7 !important;
        color: #4b5563 !important;
        cursor: not-allowed;
        border-color: #d8dde3 !important;
        box-shadow: none !important;
      }

      .barcode-grid.single-barcode-field {
        grid-template-columns: minmax(0, 1fr) !important;
      }

      .barcode-grid.single-barcode-field .barcode-field {
        grid-column: 1 / -1;
      }

      .save-confirmation-modal.open {
        display: flex;
      }

      .save-confirmation-modal.error .save-confirmation-header h2 {
        color: #a11313;
      }

      .save-confirmation-modal.error .save-confirmation-button {
        display: none;
      }

      .save-confirmation-dialog {
        width: min(380px, 100%);
        border: 1px solid #bdbdbd;
        border-radius: 2px;
        background: #ffffff;
        box-shadow: none;
        padding: 0;
      }

      .save-confirmation-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        border-bottom: 1px solid #dddddd;
      }

      .save-confirmation-header h2 {
        margin: 0;
        color: #222222;
        font-size: 0.95rem;
        font-weight: 700;
      }

      .save-confirmation-close {
        width: 28px;
        height: 28px;
        border: 0;
        border-radius: 2px;
        background: transparent;
        color: #333333;
        cursor: pointer;
        font: inherit;
        font-size: 1.25rem;
        line-height: 1;
      }

      .save-confirmation-close:hover {
        background: #eeeeee;
      }

      .save-confirmation-dialog p {
        margin: 0;
        padding: 16px;
        color: #333333;
        font-size: 0.91rem;
        font-weight: 400;
        line-height: 1.45;
      }

      .variant-stock-reconciliation-modal .save-confirmation-dialog {
        display: flex;
        width: min(620px, 100%);
        max-height: calc(100vh - 40px);
        flex-direction: column;
        overflow: hidden;
      }

      .variant-stock-reconciliation-content {
        display: grid;
        gap: 14px;
        overflow: auto;
        padding: 14px 16px;
        color: #333333;
      }

      .variant-stock-reconciliation-intro,
      .variant-stock-reconciliation-content .variant-stock-reconciliation-cancel-note {
        margin: 0;
        padding: 0;
        color: #333333;
        font-size: 0.91rem;
        line-height: 1.45;
      }

      .variant-stock-reconciliation-section {
        display: grid;
        gap: 8px;
      }

      .variant-stock-reconciliation-section h3 {
        margin: 0;
        color: #222222;
        font-size: 0.91rem;
        font-weight: 700;
      }

      .variant-stock-reconciliation-stores {
        display: grid;
        gap: 10px;
      }

      .variant-stock-store-summary {
        display: grid;
        gap: 9px;
        padding: 10px;
        border: 1px solid #dddddd;
        border-radius: 2px;
        background: #ffffff;
      }

      .variant-stock-store-name {
        margin: 0;
        color: #222222;
        font-size: 0.9rem;
        font-weight: 700;
      }

      .variant-stock-comparison {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .variant-stock-comparison-metric {
        display: grid;
        gap: 4px;
        padding: 8px;
        border: 1px solid #dddddd;
        border-radius: 2px;
        background: #f7f7f7;
      }

      .variant-stock-comparison-metric span {
        color: #555555;
        font-size: 0.78rem;
      }

      .variant-stock-comparison-metric strong {
        color: #222222;
        font-size: 0.96rem;
        font-variant-numeric: tabular-nums;
      }

      .variant-stock-variant-heading {
        margin: 0;
        color: #444444;
        font-size: 0.84rem;
      }

      .variant-stock-variant-list,
      .variant-stock-reconciliation-outcomes {
        display: grid;
        gap: 7px;
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .variant-stock-variant-list li {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        color: #333333;
        font-size: 0.86rem;
      }

      .variant-stock-variant-list strong {
        color: #222222;
        font-variant-numeric: tabular-nums;
      }

      .variant-stock-difference {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 8px 10px;
        border: 1px solid #dddddd;
        border-radius: 2px;
        background: #f7f7f7;
        color: #333333;
      }

      .variant-stock-difference > div {
        display: grid;
        gap: 3px;
      }

      .variant-stock-difference > div strong {
        font-size: 0.82rem;
      }

      .variant-stock-difference > div span {
        font-size: 0.76rem;
      }

      .variant-stock-difference-value {
        font-size: 0.96rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .variant-stock-difference.is-positive {
        border-color: #b8d7c1;
        background: #f1f8f3;
        color: #21613a;
      }

      .variant-stock-difference.is-negative {
        border-color: #e4baba;
        background: #fff5f5;
        color: #922b2b;
      }

      .variant-stock-difference.is-zero {
        border-color: #dddddd;
        background: #f7f7f7;
        color: #444444;
      }

      .variant-stock-reconciliation-outcomes {
        padding-left: 19px;
        list-style: disc;
        color: #333333;
        font-size: 0.84rem;
        line-height: 1.45;
      }

      .generated-barcode-value {
        display: block;
        margin-top: 10px;
        padding: 10px 12px;
        border: 1px solid #dddddd;
        background: #f7f7f7;
        color: #111111;
        font-family: Consolas, Monaco, monospace;
        font-size: 1.05rem;
        letter-spacing: 1px;
      }

      .barcode-success-modal .save-confirmation-dialog {
        width: min(420px, 100%);
        border-radius: 4px;
      }

      .barcode-success-modal [data-save-confirmation-message] {
        display: block;
        padding: 18px 16px 16px;
      }

      .barcode-success-preview {
        display: grid;
        justify-items: center;
        gap: 8px;
        padding: 8px;
      }

      .barcode-success-canvas {
        display: block;
        width: 100%;
        max-width: 100%;
        height: auto;
      }

      .barcode-success-error {
        color: #b00020;
        font-size: 0.78rem;
        text-align: center;
      }

      .barcode-success-modal .save-confirmation-actions {
        justify-content: flex-end;
      }

      .save-confirmation-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        padding: 12px 16px 15px;
        border-top: 1px solid #dddddd;
      }

      .save-confirmation-branch-label {
        display: flex;
        align-items: center;
        gap: 6px;
        color: #444444;
        font-size: 0.78rem;
        font-weight: 600;
      }

      .save-confirmation-branch-label[hidden] {
        display: none;
      }

      .save-confirmation-branch-label select {
        min-height: 34px;
        max-width: 180px;
        border: 1px solid #bbbbbb;
        border-radius: 2px;
        background: #ffffff;
        color: #222222;
        font: inherit;
        padding: 0 7px;
      }

      .save-confirmation-secondary,
      .save-confirmation-download,
      .save-confirmation-print,
      .save-confirmation-button,
      .save-confirmation-close-action {
        min-height: 34px;
        border: 1px solid #bbbbbb;
        border-radius: 2px;
        background: #f5f5f5;
        color: #222222;
        cursor: pointer;
        font: inherit;
        font-size: 0.86rem;
        font-weight: 600;
        padding: 0 13px;
      }

      .save-confirmation-print,
      .save-confirmation-button {
        border-color: #333333;
        background: #333333;
        color: #ffffff;
      }

      .save-confirmation-print:hover,
      .save-confirmation-button:hover {
        background: #222222;
      }

      .save-confirmation-download:hover {
        background: #eeeeee;
      }

      .save-confirmation-secondary:hover {
        background: #eeeeee;
      }

      @media (max-width: 520px) {
        .save-confirmation-modal {
          align-items: center !important;
          justify-content: center !important;
          padding: 18px 16px !important;
        }

        .save-confirmation-dialog {
          width: min(340px, calc(100vw - 32px));
          max-height: calc(100vh - 72px);
          margin-top: 0;
          overflow: auto;
        }

        .variant-stock-reconciliation-modal .save-confirmation-dialog {
          width: min(620px, calc(100vw - 32px));
          max-height: calc(100vh - 36px);
        }

        .variant-stock-reconciliation-content {
          gap: 12px;
          padding: 12px;
        }

        .save-confirmation-header {
          padding: 10px 12px;
        }

        .save-confirmation-dialog p {
          padding: 12px;
        }

        .save-confirmation-actions {
          align-items: stretch;
          flex-direction: column;
          gap: 7px;
          padding: 10px 12px 12px;
        }

        .save-confirmation-secondary,
        .save-confirmation-print,
        .save-confirmation-button,
        .save-confirmation-close-action {
          width: 100%;
          min-height: 36px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function addDuplicateModalStyles() {
    if (document.querySelector("#duplicate-item-modal-styles")) return;

    const style = document.createElement("style");
    style.id = "duplicate-item-modal-styles";
    style.textContent = `
      .add-item-duplicate-dialog,
      .similar-product-dialog {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.35);
        padding: 16px;
      }

      .add-item-duplicate-dialog[hidden],
      .similar-product-dialog[hidden] {
        display: none !important;
      }

      .add-item-duplicate-dialog .transfer-action-card,
      .similar-product-dialog .transfer-action-card {
        border: 1px solid #bdbdbd;
        border-radius: 3px;
        background: #ffffff;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
        display: grid;
        overflow: hidden;
      }

      .add-item-duplicate-dialog .transfer-action-card {
        width: min(380px, 100%);
      }

      .similar-product-dialog .transfer-action-card {
        width: min(420px, 100%);
      }

      .add-item-duplicate-dialog .transfer-action-header,
      .add-item-duplicate-dialog .transfer-action-footer,
      .similar-product-dialog .transfer-action-header,
      .similar-product-dialog .transfer-action-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 12px;
      }

      .add-item-duplicate-dialog .transfer-action-header,
      .similar-product-dialog .transfer-action-header {
        border-bottom: 1px solid #dddddd;
      }

      .add-item-duplicate-dialog .transfer-action-header h3,
      .similar-product-dialog .transfer-action-header h3 {
        color: #222222;
        font-size: 1rem;
        font-weight: 700;
        margin: 0;
      }

      .add-item-duplicate-dialog .transfer-action-close,
      .similar-product-dialog .transfer-action-close {
        width: 28px;
        height: 28px;
        border: 1px solid #bbbbbb;
        border-radius: 2px;
        background: #ffffff;
        color: #333333;
        cursor: pointer;
        font: inherit;
        font-size: 1rem;
        line-height: 1;
      }

      .add-item-duplicate-dialog .transfer-action-body,
      .similar-product-dialog .transfer-action-body {
        display: grid;
        gap: 8px;
        padding: 14px 12px;
      }

      .add-item-duplicate-dialog .transfer-action-body p,
      .similar-product-dialog .transfer-action-body p {
        color: #222222;
        font-size: 0.9rem;
        font-weight: 400;
        line-height: 1.4;
        margin: 0;
      }

      .add-item-duplicate-dialog .transfer-action-summary {
        border: 1px solid #dddddd;
        border-radius: 2px;
        background: #f7f7f7;
        color: #444444;
        font-size: 0.84rem;
        font-weight: 400;
        padding: 8px;
      }

      .add-item-duplicate-dialog .duplicate-branch-details {
        display: grid;
        gap: 6px;
        color: #222222;
        font-size: 0.84rem;
      }

      .add-item-duplicate-dialog .duplicate-branch-details[hidden] {
        display: none !important;
      }

      .add-item-duplicate-dialog .duplicate-branch-details ul {
        margin: 0;
        padding-left: 18px;
      }

      .add-item-duplicate-dialog .duplicate-branch-details li + li {
        margin-top: 3px;
      }

      .similar-product-summary {
        display: grid;
        gap: 10px;
        margin: 0;
      }

      .similar-product-summary div {
        display: grid;
        gap: 4px;
      }

      .similar-product-summary div[hidden] {
        display: none !important;
      }

      .similar-product-summary dt {
        color: #444444;
        font-size: 0.84rem;
        font-weight: 700;
      }

      .similar-product-summary dd {
        margin: 0;
        color: #111111;
        font-size: 0.95rem;
        font-weight: 700;
        overflow-wrap: anywhere;
      }

      .add-item-duplicate-dialog .transfer-action-footer,
      .similar-product-dialog .transfer-action-footer {
        border-top: 1px solid #dddddd;
        justify-content: flex-end;
      }

      .similar-product-dialog .transfer-action-footer {
        flex-wrap: nowrap;
        gap: 8px;
      }

      .add-item-duplicate-dialog .transfer-action-footer .primary-button,
      .add-item-duplicate-dialog .transfer-action-footer .secondary-button {
        min-height: 32px !important;
        border-radius: 2px !important;
        font-size: 0.84rem !important;
        font-weight: 600 !important;
        padding: 0 12px !important;
      }

      .similar-product-dialog .transfer-action-footer .primary-button,
      .similar-product-dialog .transfer-action-footer .secondary-button {
        width: auto !important;
        min-width: 0 !important;
        min-height: 30px !important;
        border-radius: 2px !important;
        font-size: 0.84rem !important;
        font-weight: 600 !important;
        line-height: 1 !important;
        padding: 0 10px !important;
        white-space: nowrap;
      }

      @media (max-width: 520px) {
        .add-item-duplicate-dialog,
        .similar-product-dialog {
          align-items: center;
          padding: 18px 16px;
        }

        .add-item-duplicate-dialog .transfer-action-card,
        .similar-product-dialog .transfer-action-card {
          width: min(340px, calc(100vw - 32px));
          max-height: calc(100vh - 72px);
          margin-top: 0;
          overflow: auto;
        }

        .add-item-duplicate-dialog .transfer-action-header,
        .add-item-duplicate-dialog .transfer-action-footer,
        .similar-product-dialog .transfer-action-header,
        .similar-product-dialog .transfer-action-footer {
          padding: 10px 12px;
        }

        .add-item-duplicate-dialog .transfer-action-body,
        .similar-product-dialog .transfer-action-body {
          padding: 12px;
        }

        .add-item-duplicate-dialog .transfer-action-footer {
          align-items: stretch;
          flex-direction: column;
        }

        .similar-product-dialog .transfer-action-footer {
          align-items: center;
          flex-direction: row;
          justify-content: flex-end;
        }

        .add-item-duplicate-dialog .transfer-action-footer .primary-button,
        .add-item-duplicate-dialog .transfer-action-footer .secondary-button {
          width: 100%;
          min-height: 38px !important;
        }

        .similar-product-dialog .transfer-action-footer .primary-button,
        .similar-product-dialog .transfer-action-footer .secondary-button {
          width: auto !important;
          min-height: 30px !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function addCategoryModalStyles() {
    if (document.querySelector("#add-item-category-modal-styles")) return;

    const style = document.createElement("style");
    style.id = "add-item-category-modal-styles";
    style.textContent = `
      .add-item-category-dialog {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.35);
        padding: 16px;
      }

      .add-item-category-dialog[hidden] {
        display: none !important;
      }

      .add-item-category-dialog .transfer-action-card {
        width: min(380px, 100%);
        border: 1px solid #bdbdbd;
        border-radius: 3px;
        background: #ffffff;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
        display: grid;
        overflow: hidden;
      }

      .add-item-category-dialog .transfer-action-header,
      .add-item-category-dialog .transfer-action-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 12px;
      }

      .add-item-category-dialog .transfer-action-header {
        border-bottom: 1px solid #dddddd;
      }

      .add-item-category-dialog .transfer-action-header h3 {
        color: #222222;
        font-size: 1rem;
        font-weight: 700;
        margin: 0;
      }

      .add-item-category-dialog .transfer-action-close {
        width: 28px;
        height: 28px;
        border: 1px solid #bbbbbb;
        border-radius: 2px;
        background: #ffffff;
        color: #333333;
        cursor: pointer;
        font: inherit;
        font-size: 1rem;
        line-height: 1;
      }

      .add-item-category-dialog .transfer-action-body {
        display: grid;
        gap: 8px;
        padding: 14px 12px;
      }

      .add-item-category-dialog .category-modal-field {
        display: grid;
        gap: 7px;
        color: #222222;
        font-size: 0.86rem;
        font-weight: 600;
      }

      .add-item-category-dialog .category-modal-field input {
        min-height: 34px;
        border: 1px solid #bdbdbd;
        border-radius: 2px;
        color: #222222;
        font: inherit;
        padding: 0 10px;
      }

      .add-item-category-dialog .transfer-action-summary.error {
        border-color: #e4b9b9;
        background: #fff6f6;
        color: #a11313;
      }

      .add-item-category-dialog .transfer-action-footer {
        border-top: 1px solid #dddddd;
        justify-content: flex-end;
      }

      .add-item-category-dialog .transfer-action-footer .primary-button,
      .add-item-category-dialog .transfer-action-footer .secondary-button {
        min-height: 32px !important;
        border-radius: 2px !important;
        font-size: 0.84rem !important;
        font-weight: 600 !important;
        padding: 0 12px !important;
      }

      @media (max-width: 520px) {
        .add-item-category-dialog {
          align-items: center;
          padding: 18px 16px;
        }

        .add-item-category-dialog .transfer-action-card {
          width: min(340px, calc(100vw - 32px));
          max-height: calc(100vh - 72px);
          margin-top: 0;
          overflow: auto;
        }

        .add-item-category-dialog .transfer-action-header,
        .add-item-category-dialog .transfer-action-footer {
          padding: 10px 12px;
        }

        .add-item-category-dialog .transfer-action-body {
          padding: 12px;
        }

        .add-item-category-dialog .transfer-action-footer {
          align-items: stretch;
          flex-direction: column;
        }

        .add-item-category-dialog .transfer-action-footer .primary-button,
        .add-item-category-dialog .transfer-action-footer .secondary-button {
          width: 100%;
          min-height: 36px !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  }
})();
