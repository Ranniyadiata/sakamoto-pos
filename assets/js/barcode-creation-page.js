(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    page.dataset.barcodeCreationMode = "true";

    function lockBarcodeField() {
      const barcodeInput = page.querySelector("#barcode");
      if (!barcodeInput) return;
      barcodeInput.readOnly = true;
      barcodeInput.disabled = true;
      barcodeInput.placeholder = "Auto-generated after saving";
      barcodeInput.removeAttribute("autofocus");
      barcodeInput.setAttribute("aria-readonly", "true");
      barcodeInput.setAttribute("aria-disabled", "true");
      barcodeInput.classList.add("barcode-readonly-input");
    }

    function preventBarcodeEdit(event) {
      if (event.target && event.target.id === "barcode") {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    function refineBarcodeCreationForm() {
      const legacyInventoryCard = page.querySelector('.form-card[aria-label="Inventory"]');
      if (legacyInventoryCard) legacyInventoryCard.remove();

      const pageHeading = page.querySelector(".page-title h1");
      if (pageHeading) pageHeading.textContent = "Create Barcode";

      const barcodeCard = page.querySelector('.form-card[aria-label="Barcode"]');
      if (barcodeCard) {
        const heading = barcodeCard.querySelector(".section-heading h2");
        if (heading) heading.textContent = "Barcode Information";
      }

      const barcodeStatus = page.querySelector(".barcode-lookup-status");
      if (barcodeStatus) {
        barcodeStatus.textContent = "Barcode will be generated after you confirm and save this item.";
      }

      const barcodeInput = page.querySelector("#barcode");
      if (barcodeInput) {
        barcodeInput.value = "";
        barcodeInput.placeholder = "Auto-generated after saving";
      }

      const productCodeInput = page.querySelector("#product-code");
      if (productCodeInput) {
        const productCodeField = productCodeInput.closest(".field");
        if (productCodeField) productCodeField.remove();
      }

      const barcodeField = page.querySelector(".barcode-field");
      if (barcodeField) {
        barcodeField.classList.add("wide");
      }
      const barcodeGrid = page.querySelector(".barcode-grid");
      if (barcodeGrid) {
        barcodeGrid.classList.add("single-barcode-field");
      }

      const expirationField = page.querySelector(".expiration-date-field");
      const expirationInput = page.querySelector("#expiration-date");
      const expirationToggle = page.querySelector("[data-expiration-toggle-row]");
      if (expirationToggle) expirationToggle.remove();
      if (expirationField && expirationInput) {
        expirationInput.required = true;
        expirationInput.setAttribute("aria-required", "true");
        expirationField.hidden = false;
      }

      [
        "#in-stock",
        "#low-stock",
        "#optimal-stock",
        '[data-store-field="inStock"]',
        '[data-store-field="lowStock"]',
        '[data-store-field="optimalStock"]'
      ].forEach(function (selector) {
        page.querySelectorAll(selector).forEach(function (input) {
          input.required = true;
          input.setAttribute("aria-required", "true");
        });
      });
    }

    lockBarcodeField();
    ["beforeinput", "keydown", "paste", "drop"].forEach(function (eventName) {
      page.addEventListener(eventName, preventBarcodeEdit, true);
    });
    refineBarcodeCreationForm();
    window.setTimeout(lockBarcodeField, 120);
    window.setTimeout(refineBarcodeCreationForm, 120);
    window.setTimeout(lockBarcodeField, 500);
    window.setTimeout(refineBarcodeCreationForm, 500);
    window.setInterval(lockBarcodeField, 1000);
    window.addEventListener("sakamoto:barcode-creation-reset", refineBarcodeCreationForm);

    const itemNameInput = page.querySelector("#item-name");
    if (itemNameInput) itemNameInput.focus({ preventScroll: true });

    const backButton = page.querySelector(".back-button");
    if (backButton) {
      backButton.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.location.href = page.classList.contains("manager-page") ? "Barcode-management.html" : "barcode.html";
      }, true);
    }
  });
})();
