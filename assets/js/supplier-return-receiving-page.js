(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;

    const returnId = new URLSearchParams(window.location.search).get("id");
    page.innerHTML = [
      '<section class="return-receiving-page" aria-label="Receive supplier return response">',
        '<header class="return-receiving-heading">',
          '<h1>Receive Supplier Response</h1>',
          '<p>Record and edit supplier responses here. Replacement stock changes are applied only after you complete receiving.</p>',
          '<div class="return-receiving-identity"><span>Return: <strong data-return-number>Loading...</strong></span></div>',
          '<div class="return-receiving-context">',
            '<div><span>Supplier</span><strong data-return-supplier>Loading...</strong></div>',
            '<div><span>Branch</span><strong data-return-branch>Loading...</strong></div>',
            '<div><span>Return date</span><strong data-return-date>Loading...</strong></div>',
            '<div><span>Items</span><strong data-return-item-count>0</strong></div>',
          '</div>',
        '</header>',
        '<section class="return-receiving-content" data-return-receiving-content aria-label="Return items">',
          '<h2>Items</h2>',
          '<p class="return-receiving-content-note">Items must be marked returned before recording a supplier response. Missing-item claims can be processed directly.</p>',
          '<div class="return-receiving-empty"><h2>Loading return...</h2><p>Please wait while the return details are loaded.</p></div>',
        '</section>',
        '<footer class="return-receiving-footer" data-return-receiving-footer>',
          '<p data-completion-state>Saved supplier responses do not change inventory until receiving is completed.</p>',
          '<button type="button" class="return-receiving-complete" data-complete-receiving disabled>Complete Receiving</button>',
        '</footer>',
        '<p class="return-receiving-message" data-return-receiving-message role="status"></p>',
      '</section>'
    ].join("");
    addStyles();

    const content = page.querySelector("[data-return-receiving-content]");
    const message = page.querySelector("[data-return-receiving-message]");
    const completeButton = page.querySelector("[data-complete-receiving]");
    const completionState = page.querySelector("[data-completion-state]");
    let currentClaims = [];

    if (!returnId) {
      showError("A return ID is required.");
      return;
    }

    content.addEventListener("click", handleItemAction);
    completeButton.addEventListener("click", confirmCompleteReceiving);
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
      return "PHP " + Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function date(value) {
      if (!value) return "—";
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? String(value).slice(0, 10) : parsed.toLocaleDateString("en-PH", {
        year: "numeric",
        month: "long",
        day: "numeric"
      });
    }

    function localDateString() {
      const today = new Date();
      return today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" +
        String(today.getDate()).padStart(2, "0");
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

    function canRecordOutcome(claim) {
      return !claim.responseCompletedAt &&
        (claim.status === "returned" || (claim.status === "pending" && claim.issueType === "missing"));
    }

    function claimStateLabel(claim) {
      if (claim.status === "replaced") return "Replacement already recorded";
      if (claim.status === "rejected") return "Claim rejected";
      if (claim.status === "pending" && claim.issueType !== "missing") return "Mark returned first";
      return "Choose supplier response";
    }

    async function load() {
      content.innerHTML = '<div class="return-receiving-empty"><h2>Loading return...</h2><p>Please wait while the return details are loaded.</p></div>';
      try {
        const result = await window.SakamotoApi.getSupplierReturnClaims();
        const claims = result.claims || [];
        const selectedClaim = findReturnClaim(claims, returnId);
        const selectedGroupKey = selectedClaim && returnGroupingKey(selectedClaim);
        const items = claims.filter(function (claim) {
          return selectedGroupKey
            ? returnGroupingKey(claim) === selectedGroupKey
            : returnGroupingKey(claim) === returnId;
        });
        if (!items.length) {
          showError("Return record not found, or you do not have access to it.");
          return;
        }
        render(items);
      } catch (error) {
        showError(error.message || "Unable to load return details.");
      }
    }

    function findReturnClaim(claims, requestedId) {
      const normalizedId = String(requestedId || "");
      const returnNumberMatch = normalizedId.match(/^RET-(\d+)$/i);
      const legacyClaimId = returnNumberMatch ? Number(returnNumberMatch[1]) : 0;
      return claims.find(function (claim) {
        return returnGroupingKey(claim) === normalizedId;
      }) || claims.find(function (claim) {
        return (legacyClaimId && Number(claim.id) === legacyClaimId) ||
          String(claim.claimNumber || "") === normalizedId;
      });
    }

    function render(items) {
      const first = items[0];
      const eligibleCount = items.filter(canRecordOutcome).length;
      currentClaims = items;
      const unresolvedCount = items.filter(function (claim) {
        return !isFinalOutcome(claim);
      }).length;
      const alreadyCompleted = items.every(function (claim) { return Boolean(claim.responseCompletedAt); });
      completeButton.disabled = unresolvedCount > 0 || alreadyCompleted;
      completionState.textContent = alreadyCompleted
        ? "Supplier receiving is complete. Inventory updates have been applied."
        : unresolvedCount
        ? unresolvedCount + " item(s) still need a recorded supplier outcome before you can complete receiving."
        : "All supplier responses are recorded. Review and confirm to apply inventory updates.";
      page.querySelector("[data-return-number]").textContent = returnId;
      page.querySelector("[data-return-supplier]").textContent = first.supplierName || "—";
      page.querySelector("[data-return-branch]").textContent = first.storeName || "—";
      page.querySelector("[data-return-date]").textContent = date(first.createdAt);
      page.querySelector("[data-return-item-count]").textContent = String(items.length);
      content.innerHTML = [
        '<h2>Items</h2>',
        '<p class="return-receiving-content-note">Items must be marked returned before recording a supplier response. Missing-item claims can be processed directly. Replacement stock is added only when you complete receiving.</p>',
        '<div class="return-receiving-table-wrap"><table class="return-receiving-table"><colgroup>',
            '<col style="width:300px"><col style="width:140px"><col style="width:170px"><col style="width:240px">',
          '</colgroup><thead><tr>',
            '<th>Item / Issue</th><th>Quantity</th><th>Return Value</th><th>Action</th>',
          '</tr></thead><tbody>',
          items.map(renderItemRow).join(""),
          '</tbody></table></div>',
        '<p class="return-receiving-eligible-count">' + eligibleCount + ' item(s) eligible for a supplier response</p>'
      ].join("");
    }

    function isFinalOutcome(claim) {
      if (claim.status === "rejected") return true;
      if (claim.status === "replaced") {
        return Number(claim.replacementQuantity || 0) + 0.0001 >= Number(claim.quantity || 0);
      }
      if (claim.status === "refunded") {
        const expectedRefund = Math.round(Number(claim.quantity || 0) * Number(claim.unitCost || 0) * 100) / 100;
        return claim.refundAmount !== null && Number(claim.refundAmount) + 0.005 >= expectedRefund;
      }
      return false;
    }

    function confirmCompleteReceiving() {
      if (!currentClaims.length || currentClaims.some(function (claim) { return !isFinalOutcome(claim); })) return;
      const dialog = document.createElement("div");
      dialog.className = "return-response-confirmation-overlay";
      dialog.innerHTML = '<section class="return-response-confirmation" role="dialog" aria-modal="true" aria-labelledby="return-complete-title" aria-describedby="return-complete-description">' +
        '<h2 id="return-complete-title">Complete Supplier Receiving?</h2>' +
        '<p id="return-complete-description">All supplier responses for return ' + escapeHtml(returnId) +
        ' have been recorded. Confirm to finish receiving and open the return summary.</p>' +
        '<div class="return-response-modal-actions"><button type="button" data-cancel-completion>Cancel</button>' +
        '<button type="button" data-confirm-completion>Complete Receiving</button></div>' +
        '</section>';
      document.body.appendChild(dialog);
      const close = function () {
        dialog.remove();
        completeButton.focus();
      };
      dialog.querySelector("[data-cancel-completion]").addEventListener("click", close);
      dialog.addEventListener("keydown", function (event) {
        if (event.key !== "Escape") return;
        event.preventDefault();
        close();
      });
      dialog.addEventListener("click", function (event) {
        if (event.target === dialog) close();
      });
      dialog.querySelector("[data-confirm-completion]").addEventListener("click", async function (event) {
        const confirmButton = event.currentTarget;
        confirmButton.disabled = true;
        try {
          await window.SakamotoApi.completeSupplierReturnGroup(returnId);
          window.location.href = "return-details.html?id=" + encodeURIComponent(returnId);
        } catch (error) {
          showMessage(error.message || "Unable to complete supplier receiving.", true);
          confirmButton.disabled = false;
        }
      });
      dialog.querySelector("[data-cancel-completion]").focus();
    }

    function renderItemRow(claim) {
      const eligible = canRecordOutcome(claim);
      const itemReturnValue = Number(claim.quantity || 0) * Number(claim.unitCost || 0);
      const receivedQuantity = Number(claim.replacementQuantity || 0);
      const remainingQuantity = Math.max(0, Number((Number(claim.quantity || 0) - receivedQuantity).toFixed(3)));
      const replacementProgress = receivedQuantity > 0
        ? '<small>Replacement received: ' + escapeHtml(receivedQuantity) + ' / ' + escapeHtml(claim.quantity) +
          (remainingQuantity > 0 ? ' · ' + escapeHtml(remainingQuantity) + ' remaining' : '') + '</small>'
        : "";
      const actions = [];
      if (Number(claim.replacementQuantity || 0) > 0 && !claim.responseCompletedAt) {
        actions.push('<button type="button" class="return-receiving-action" data-edit-replacement="' +
          escapeHtml(claim.id) + '">Edit Replacement</button>');
      }
      if (eligible) {
        actions.push('<button type="button" class="return-receiving-action" data-open-response="' +
          escapeHtml(claim.id) + '">' + (receivedQuantity > 0 ? "Add Replacement" : "Supplier Response") + '</button>');
      } else if (claim.status === "refunded" && !claim.responseCompletedAt) {
        actions.push('<button type="button" class="return-receiving-action" data-edit-refund="' +
          escapeHtml(claim.id) + '">Edit Refund / Credit</button>');
      }
      if (!actions.length) actions.push('<span class="return-receiving-state">' + escapeHtml(claimStateLabel(claim)) + '</span>');
      return '<tr data-return-claim-row data-claim-id="' + escapeHtml(claim.id) + '">' +
        '<td><strong>' + escapeHtml(claim.itemName) + '</strong><small>' + escapeHtml(issueLabel(claim.issueType)) + '</small></td>' +
        '<td>' + escapeHtml(claim.quantity) + ' ' + escapeHtml(claim.stockUnit) + replacementProgress + '</td>' +
        '<td>' + money(itemReturnValue) + '</td>' +
        '<td>' + actions.join(" ") + '</td>' +
      '</tr>';
    }

    function handleItemAction(event) {
      const button = event.target.closest("[data-open-response], [data-edit-refund], [data-edit-replacement]");
      if (!button) return;
      const claim = currentClaims.find(function (item) {
        return String(item.id) === (button.dataset.openResponse || button.dataset.editRefund || button.dataset.editReplacement);
      });
      if (claim) openResponseModal(claim, button, Boolean(button.dataset.editRefund), Boolean(button.dataset.editReplacement));
    }

    function openResponseModal(claim, opener, isEditingRefund, isEditingReplacement) {
      const previouslyReceivedQuantity = Number(claim.replacementQuantity || 0);
      const remainingQuantity = Math.max(0, Number((Number(claim.quantity) - previouslyReceivedQuantity).toFixed(3)));
      const partialReplacement = previouslyReceivedQuantity > 0 && !isEditingReplacement;
      const dialog = document.createElement("div");
      dialog.className = "return-response-modal-overlay";
      dialog.innerHTML = '<section class="return-response-modal" role="dialog" aria-modal="true" aria-labelledby="return-response-modal-title">' +
        '<h2 id="return-response-modal-title">' + (isEditingRefund ? "Edit Refund / Credit" : isEditingReplacement ? "Edit Replacement" : "Supplier Response") + '</h2>' +
        '<p class="return-response-modal-item"><strong>' + escapeHtml(claim.itemName) + '</strong> · ' +
        escapeHtml(claim.quantity) + ' ' + escapeHtml(claim.stockUnit) + ' · Return value ' +
        money(Number(claim.quantity) * Number(claim.unitCost)) + '</p>' +
        '<form data-supplier-response-form>' +
          '<label>Supplier response<select name="outcome" data-outcome-select required' + (isEditingRefund || isEditingReplacement ? " disabled" : "") + '>' +
            '<option value="">— Select response —</option>' +
            (partialReplacement || isEditingReplacement ? "" : '<option value="refunded">Refund / Credit</option>') +
            '<option value="replaced">Replacement item</option>' +
          '</select></label>' +
          '<fieldset class="return-response-fields" data-refund-fields hidden disabled>' +
            '<legend>Refund / Credit details</legend>' +
            '<label>Confirmed amount (PHP)<input name="refundAmount" data-refund-amount type="number" min="0" step="0.01" required' +
              (isEditingRefund ? ' value="' + escapeHtml(claim.refundAmount) + '"' : "") + '></label>' +
            '<label>Received date<input name="refundDate" data-refund-date type="date" required value="' +
              escapeHtml(isEditingRefund && claim.refundDate ? claim.refundDate : localDateString()) + '"></label>' +
          '</fieldset>' +
          '<fieldset class="return-response-fields" data-replacement-fields hidden disabled>' +
            '<legend>Replacement item details</legend>' +
            (partialReplacement
              ? '<p class="return-response-modal-item">Previously received: ' + escapeHtml(previouslyReceivedQuantity) + ' ' + escapeHtml(claim.stockUnit) +
                '. Remaining: ' + escapeHtml(remainingQuantity) + ' ' + escapeHtml(claim.stockUnit) + '.</p>'
              : '') +
            '<label>' + (isEditingReplacement ? "Total replacement quantity received" : "Received quantity this delivery") +
              '<input name="replacementQuantity" data-replacement-quantity type="number" min="0.001" max="' +
              escapeHtml(isEditingReplacement ? claim.quantity : remainingQuantity) + '" step="0.001" required value="' +
              escapeHtml(isEditingReplacement ? previouslyReceivedQuantity : remainingQuantity) + '"></label>' +
            '<label>Unit cost (PHP)<input name="replacementUnitCost" data-replacement-cost type="number" min="0" step="0.01" required value="' +
              escapeHtml(claim.replacementUnitCost ?? claim.unitCost) + '"></label>' +
            '<label>Expiry date<input name="replacementExpiryDate" data-replacement-expiry type="date"' +
              (isEditingReplacement ? "" : " required") + ' value="' +
              escapeHtml(claim.replacementExpiryDate || "") + '"></label>' +
            '<label>Received date<input name="replacementReceivedDate" data-replacement-date type="date" required value="' +
              escapeHtml(isEditingReplacement && claim.replacementReceivedDate ? claim.replacementReceivedDate : localDateString()) + '"></label>' +
          '</fieldset>' +
          '<label class="return-response-confirm"><input name="confirmReceived" type="checkbox" required> I confirm this supplier response was actually received.</label>' +
          '<p class="return-response-batch-notice" data-replacement-batch-notice hidden><strong>Batch Notice:</strong> Items with the same product and expiration date will share one batch. Different expiration dates require separate batches with individually recorded quantities.</p>' +
          '<p class="return-response-modal-message" data-response-modal-message role="status"></p>' +
          '<div class="return-response-modal-actions"><button type="button" data-response-cancel>Cancel</button>' +
          '<button type="submit" data-response-save>Save Response</button></div>' +
        '</form></section>';
      document.body.appendChild(dialog);
      const form = dialog.querySelector("[data-supplier-response-form]");
      const cancelButton = dialog.querySelector("[data-response-cancel]");
      const saveButton = dialog.querySelector("[data-response-save]");
      const outcomeSelect = dialog.querySelector("[data-outcome-select]");
      const refundFields = dialog.querySelector("[data-refund-fields]");
      const replacementFields = dialog.querySelector("[data-replacement-fields]");
      const replacementBatchNotice = dialog.querySelector("[data-replacement-batch-notice]");
      let isSaving = false;
      let isClosed = false;
      const close = function () {
        if (isClosed) return;
        isClosed = true;
        document.removeEventListener("keydown", handleKeydown);
        dialog.remove();
        if (opener.isConnected) opener.focus();
      };
      const handleKeydown = function (keyEvent) {
        if (keyEvent.key === "Escape" && !isSaving) close();
      };
      cancelButton.addEventListener("click", close);
      dialog.addEventListener("click", function (dialogEvent) {
        if (dialogEvent.target === dialog) close();
      });
      document.addEventListener("keydown", handleKeydown);
      outcomeSelect.addEventListener("change", function () {
        const isRefund = outcomeSelect.value === "refunded";
        const isReplacement = outcomeSelect.value === "replaced";
        refundFields.hidden = !isRefund;
        refundFields.disabled = !isRefund;
        replacementFields.hidden = !isReplacement;
        replacementFields.disabled = !isReplacement;
        replacementBatchNotice.hidden = !isReplacement;
      });
      if (isEditingRefund) {
        outcomeSelect.value = "refunded";
        refundFields.hidden = false;
        refundFields.disabled = false;
      }
      if (isEditingReplacement) {
        outcomeSelect.value = "replaced";
        replacementFields.hidden = false;
        replacementFields.disabled = false;
        replacementBatchNotice.hidden = false;
      }
      form.addEventListener("submit", async function (submitEvent) {
        submitEvent.preventDefault();
        if (isSaving || !form.reportValidity()) return;
        const outcome = outcomeSelect.value;
        if (!["refunded", "replaced"].includes(outcome)) return;
        const payload = buildPayload(form, outcome, isEditingReplacement);
        const thisDeliveryQuantity = Number(payload.replacementQuantity || 0);
        const remainingAfterReceipt = Math.max(0, Number((
          isEditingReplacement
            ? Number(claim.quantity) - thisDeliveryQuantity
            : remainingQuantity - thisDeliveryQuantity
        ).toFixed(3)));
        isSaving = true;
        saveButton.disabled = true;
        cancelButton.disabled = true;
        const modalMessage = form.querySelector("[data-response-modal-message]");
        modalMessage.textContent = "";
        try {
          const result = await window.SakamotoApi.updateSupplierReturnClaim(claim.id, payload);
          if (outcome === "refunded" && Number(result.refundAmount) !== Number(payload.refundAmount)) {
            throw new Error("The saved refund amount did not match the confirmed amount. Please review and try again.");
          }
          close();
          await load();
          showMessage(outcome === "refunded" && isEditingRefund
            ? "Refund / credit updated for " + claim.itemName + "."
            : isEditingReplacement
              ? "Replacement response updated for " + claim.itemName + "."
            : remainingAfterReceipt > 0
            ? "Partial replacement recorded for " + claim.itemName + ". " + remainingAfterReceipt + " " + claim.stockUnit + " still outstanding."
            : "Supplier response saved for " + claim.itemName + ".", false);
        } catch (error) {
          modalMessage.textContent = error.message || "Unable to save supplier response.";
          isSaving = false;
          saveButton.disabled = false;
          cancelButton.disabled = false;
        }
      });
      outcomeSelect.focus();
    }

    function buildPayload(form, outcome, isEditingReplacement) {
      const payload = { status: outcome };
      if (outcome === "refunded") {
        payload.refundAmount = form.querySelector("[data-refund-amount]").value;
        payload.refundDate = form.querySelector("[data-refund-date]").value;
      } else {
        if (isEditingReplacement) payload.editReplacement = true;
        payload.replacementQuantity = form.querySelector("[data-replacement-quantity]").value;
        payload.replacementUnitCost = form.querySelector("[data-replacement-cost]").value;
        payload.replacementExpiryDate = form.querySelector("[data-replacement-expiry]").value || null;
        payload.replacementReceivedDate = form.querySelector("[data-replacement-date]").value;
      }
      return payload;
    }

    function showMessage(text, isError) {
      message.textContent = text;
      message.classList.toggle("is-error", Boolean(isError));
    }

    function showError(text) {
      content.innerHTML = '<h2>Items</h2><div class="return-receiving-empty"><h3>Unable to receive supplier response</h3><p>' +
        escapeHtml(text) + '</p><a class="return-receiving-back" href="returns-and-claims.html">Back to Returns &amp; Claims</a></div>';
    }

    function addStyles() {
      if (document.getElementById("supplier-return-receiving-styles")) return;
      const style = document.createElement("style");
      style.id = "supplier-return-receiving-styles";
      style.textContent = `
        .return-receiving-page { display:grid; gap:16px; width:100%!important; max-width:none!important; margin:24px 0!important; box-sizing:border-box; overflow:visible; border:0; background:transparent; box-shadow:none; color:#111827; }
        .return-receiving-heading,.return-receiving-content { padding:22px 24px; border:1px solid #dde1e6; border-radius:8px; background:#fff; box-shadow:0 1px 3px rgba(17,24,39,.08); }
        .return-receiving-heading { display:grid; gap:6px; }
        .return-receiving-heading h1 { margin:0; font-size:1.45rem; font-weight:800; }
        .return-receiving-heading > p { margin:0; color:#687280; font-size:.9rem; font-weight:600; }
        .return-receiving-identity { display:flex; flex-wrap:wrap; gap:8px 24px; margin-top:10px; color:#111827; font-size:.9rem; }
        .return-receiving-identity strong,.return-receiving-context strong { font-weight:800; }
        .return-receiving-context { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin-top:14px; padding-top:14px; border-top:1px solid #e5e7eb; }
        .return-receiving-context div { display:grid; gap:4px; min-width:0; }
        .return-receiving-context span { color:#687280; font-size:.78rem; font-weight:700; }
        .return-receiving-context strong { color:#111827; font-size:.9rem; overflow-wrap:anywhere; }
        .return-receiving-content { min-width:0; overflow:visible; padding-bottom:22px; }
        .return-receiving-footer { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:14px 18px; border:1px solid #dde1e6; border-radius:8px; background:#fff; box-shadow:0 1px 3px rgba(17,24,39,.08); }
        .return-receiving-footer p { margin:0; color:#687280; font-size:.84rem; line-height:1.45; }
        .return-receiving-complete { min-height:38px; flex:0 0 auto; border:1px solid #20252b; border-radius:5px; background:#20252b; color:#fff; cursor:pointer; font:inherit; font-size:.84rem; font-weight:800; padding:7px 14px; }
        .return-receiving-complete:disabled { border-color:#c8cdd3; background:#e5e7eb; color:#687280; cursor:not-allowed; }
        .return-receiving-content > h2 { margin:0 0 6px; color:#111827; font-size:1rem; font-weight:800; }
        .return-receiving-content-note { margin:0 0 16px; color:#687280; font-size:.84rem; line-height:1.45; }
        .return-receiving-action { min-height:34px; border:1px solid #d5dbe2; border-radius:6px; background:#fff; color:#20242a; cursor:pointer; font:inherit; font-size:.82rem; font-weight:800; padding:0 12px; white-space:nowrap; }
        .return-receiving-action:hover { background:#f3f5f7; }
        .return-receiving-eligible-count { margin:12px 0 0; color:#687280; font-size:.84rem; }
        .return-receiving-table-wrap { width:100%; min-width:0; overflow-x:auto; overscroll-behavior-x:contain; scrollbar-width:thin; }
        .return-receiving-table-wrap::-webkit-scrollbar { height:8px; }
        .return-receiving-table { width:850px; min-width:850px; border-collapse:collapse; table-layout:fixed; }
        .return-receiving-table th,.return-receiving-table td { padding:14px 16px; border-bottom:1px solid #edf0f3; color:#111827; font-size:.9rem; text-align:left; vertical-align:middle; }
        .return-receiving-table th { background:#fff1f3; color:#4b5563; font-size:.8rem; font-weight:800; text-align:center; white-space:nowrap; }
        .return-receiving-table th:first-child,.return-receiving-table td:first-child { text-align:left; }
        .return-receiving-table td:nth-child(2),.return-receiving-table td:nth-child(3) { text-align:center; }
        .return-receiving-table td { background:#fff; font-weight:600; }
        .return-receiving-table td small { display:block; margin-top:4px; color:#687280; font-size:.78rem; }
        .return-response-modal-overlay { position:fixed; inset:0; z-index:30000; display:grid; place-items:center; overflow:auto; background:rgba(17,24,39,.48); padding:20px; }
        .return-response-confirmation-overlay { position:fixed; inset:0; z-index:31000; display:grid; place-items:center; overflow:auto; background:rgba(17,24,39,.58); padding:20px; }
        .return-response-confirmation-overlay[hidden] { display:none!important; }
        .return-response-confirmation { box-sizing:border-box; display:grid; gap:12px; width:min(440px,100%); border:1px solid #d5dbe2; border-radius:8px; background:#fff; box-shadow:0 18px 48px rgba(17,24,39,.25); padding:22px; }
        .return-response-confirmation h2 { margin:0; color:#111827; font-size:1.1rem; }
        .return-response-confirmation > p { margin:0; color:#475467; font-size:.88rem; line-height:1.45; }
        .return-response-confirmation .return-response-confirmation-detail { padding:10px; border-radius:5px; background:#f7f8fa; color:#20242a; font-weight:700; }
        .return-response-confirmation [data-confirm-completion] { border-color:#20252b; background:#20252b; color:#fff; }
        .return-response-confirmation button:disabled { opacity:.55; cursor:wait; }
        .return-response-modal { box-sizing:border-box; display:grid; gap:12px; width:min(560px,100%); max-height:calc(100vh - 40px); overflow:auto; border:1px solid #d5dbe2; border-radius:8px; background:#fff; box-shadow:0 18px 48px rgba(17,24,39,.25); padding:22px; }
        .return-response-modal h2 { margin:0; color:#111827; font-size:1.15rem; }
        .return-response-modal-item { margin:0; color:#475467; font-size:.86rem; line-height:1.45; }
        .return-response-modal form,.return-response-modal form > label { display:grid; gap:10px; }
        .return-response-modal form > label,.return-response-fields label { color:#344054; font-size:.8rem; font-weight:700; }
        .return-response-modal select,.return-response-fields input { box-sizing:border-box; width:100%; min-height:36px; border:1px solid #c8c8c8; border-radius:4px; background:#fff; padding:7px 9px; font:inherit; font-size:.86rem; font-weight:400; }
        .return-response-fields { display:grid; grid-template-columns:repeat(2,minmax(140px,1fr)); gap:10px; min-width:0; margin:0; border:1px solid #e1e5ea; border-radius:5px; padding:10px; }
        .return-response-fields[hidden] { display:none; }
        .return-response-fields legend { padding:0 5px; color:#20242a; font-size:.82rem; font-weight:800; }
        .return-response-confirm { display:flex!important; grid-template-columns:auto 1fr; align-items:flex-start; gap:8px!important; color:#344054; font-size:.82rem; line-height:1.4; }
        .return-response-confirm input { width:16px; min-height:16px; margin:1px 0 0; }
        .return-response-batch-notice { margin:0; border:1px solid #f2d48c; border-radius:5px; background:#fff9e9; padding:9px 10px; color:#694c0b; font-size:.8rem; line-height:1.45; }
        .return-response-modal-message { margin:0; color:#b42318; font-size:.84rem; }
        .return-response-modal-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:4px; }
        .return-response-modal-actions button { min-height:38px; border:1px solid #c8c8c8; border-radius:4px; background:#fff; color:#20242a; cursor:pointer; font:inherit; font-size:.84rem; font-weight:800; padding:7px 14px; }
        .return-response-modal-actions [data-response-save] { border-color:#20252b; background:#20252b; color:#fff; }
        .return-response-modal-actions button:disabled { opacity:.55; cursor:wait; }
        .return-receiving-state { color:#687280; }
        .return-receiving-message { min-height:20px; margin:0; color:#24633b; font-size:.88rem; }
        .return-receiving-message.is-error { color:#b42318; }
        .return-receiving-empty { display:grid; min-height:260px; align-content:center; justify-items:center; gap:8px; padding:30px; text-align:center; }
        .return-receiving-empty h2,.return-receiving-empty h3,.return-receiving-empty p { margin:0; }
        .return-receiving-empty p { color:#687280; }
        @media(max-width:760px) { .return-receiving-page { margin:12px 0!important; }.return-receiving-heading,.return-receiving-content { padding:14px; }.return-receiving-context { grid-template-columns:repeat(2,minmax(0,1fr)); row-gap:14px; }.return-response-fields { grid-template-columns:1fr; }.return-receiving-footer { align-items:stretch; flex-direction:column; }.return-receiving-complete { width:100%; } }
        @media print { body:has(.return-receiving-page) .owner-sidebar,body:has(.return-receiving-page) .manager-sidebar,body:has(.return-receiving-page) .owner-header,body:has(.return-receiving-page) .manager-header,body:has(.return-receiving-page) .return-response-modal-overlay,body:has(.return-receiving-page) .return-response-confirmation-overlay { display:none!important; } }
      `;
      document.head.appendChild(style);
    }
  });
})();
