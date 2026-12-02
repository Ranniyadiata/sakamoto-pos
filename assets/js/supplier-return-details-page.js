(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page || !window.SakamotoApi) return;

    const returnId = new URLSearchParams(window.location.search).get("id");
    page.innerHTML = [
      '<section class="return-details-page" aria-label="Supplier return details">',
        '<div class="return-details-card">',
          '<header class="return-details-topbar">',
            '<button type="button" class="return-back-button" data-return-back>‹ &nbsp; Returns &amp; Claims</button>',
            '<div class="return-details-actions"><div class="return-bulk-actions" data-return-bulk-actions></div></div>',
          '</header>',
          '<div class="return-details-content" data-return-content><div class="return-empty"><h2>Loading return...</h2><p>Please wait while the return details are loaded.</p></div></div>',
        '</div>',
          '<section class="return-calculation" data-return-calculation aria-label="Return calculation" hidden></section>',
        '<p class="return-details-message" data-return-message role="status"></p>',
      '</section>'
    ].join("");
    addStyles();

    const content = page.querySelector("[data-return-content]");
    const message = page.querySelector("[data-return-message]");
    let currentClaims = [];
    page.querySelector("[data-return-back]").addEventListener("click", function () {
      window.location.href = "returns-and-claims.html";
    });
    page.querySelector("[data-return-bulk-actions]").addEventListener("click", handleBulkAction);

    if (!returnId) {
      showError("A return ID is required.");
      return;
    }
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

    function issueLabel(issueType) {
      return {
        damaged: "Damaged",
        expired: "Expired",
        near_expired: "Near Expired",
        missing: "Missing"
      }[issueType] || issueType;
    }

    function statusLabel(status) {
      return {
        pending: "Pending",
        returned: "Returned / Credit Pending",
        refunded: "Refunded / Credited",
        replaced: "Replaced",
        rejected: "Rejected",
        ready_to_complete: "Ready to Complete",
        completed: "Completed"
      }[status] || status;
    }

    function groupStatusLabel(status) {
      return status === "in_progress" ? "In Progress" : statusLabel(status);
    }

    function returnGroupingKey(claim) {
      if (claim.returnGroupId) return String(claim.returnGroupId);
      const claimId = Number(claim.id);
      return Number.isSafeInteger(claimId) && claimId > 0
        ? "RET-" + String(claimId).padStart(8, "0")
        : String(claim.claimNumber || "");
    }

    async function load() {
      content.innerHTML = '<div class="return-empty"><h2>Loading return...</h2><p>Please wait while the return details are loaded.</p></div>';
      const calculation = page.querySelector("[data-return-calculation]");
      if (calculation) {
        calculation.hidden = true;
        calculation.innerHTML = "";
      }
      try {
        const result = await window.SakamotoApi.getSupplierReturnClaims();
        const allClaims = result.claims || [];
        const selectedClaim = findReturnClaim(allClaims, returnId);
        const selectedGroupKey = selectedClaim && returnGroupingKey(selectedClaim);
        const items = allClaims.filter(function (claim) {
          return selectedGroupKey
            ? returnGroupingKey(claim) === selectedGroupKey
            : returnGroupingKey(claim) === returnId;
        });
        if (!items.length) {
          showError("Return record not found, or you do not have access to it.");
          return;
        }
        currentClaims = items;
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
      const totalQuantity = items.reduce(function (sum, item) { return sum + Number(item.quantity || 0); }, 0);
      const returnValue = items.reduce(function (sum, item) {
        return sum + Number(item.quantity || 0) * Number(item.unitCost || 0);
      }, 0);
      const refundTotal = items.reduce(function (sum, item) {
        return sum + (item.status === "refunded" ? Number(item.refundAmount || 0) : 0);
      }, 0);
      const outstandingRefund = window.SakamotoSupplierReturnStatus.outstandingRefund(items);
      const purchaseReferences = Array.from(new Set(items.map(function (item) { return item.purchaseReference; })).values());
      const status = window.SakamotoSupplierReturnStatus.groupStatus(items);
      content.innerHTML = [
        '<section class="return-details-hero">',
          '<div class="return-hero-main">',
            '<h1>' + escapeHtml(returnId) + '</h1>',
            '<div class="return-created-meta"><div><strong>Date:</strong> ' + escapeHtml(date(first.createdAt)) + '</div>',
            '<div><strong>Created by:</strong> ' + escapeHtml(first.createdBy || "—") + '</div>',
            '<div><strong>Items:</strong> ' + items.length + ' &nbsp; <strong>Total quantity:</strong> ' + escapeHtml(totalQuantity) + '</div></div>',
            '<div class="return-info-grid">',
              '<div><strong>Supplier receiving return:</strong><br>' + escapeHtml(first.supplierName) + '</div>',
              '<div><strong>Branch sending return:</strong><br>' + escapeHtml(first.storeName) + '</div>',
              '<div><strong>Purchase reference:</strong><br>' + escapeHtml(purchaseReferences.join(", ")) + '</div>',
              '<div><strong>Return value:</strong><br>' + money(returnValue) + '</div>',
            '</div>',
          '</div>',
          '<aside class="return-progress" aria-label="Return status"><span class="return-status status-' + escapeHtml(status) + '">' + escapeHtml(groupStatusLabel(status)) + '</span>',
            '<div class="return-progress-bar"><span style="width:' + (status === "pending" ? "18" : status === "returned" ? "60" : status === "refunded" || status === "replaced" || status === "completed" ? "100" : "42") + '%"></span></div>',
            '<small>Confirmed refund / credit: ' + money(refundTotal) + '</small>',
            (outstandingRefund > 0 ? '<small>Outstanding refund / credit: ' + money(outstandingRefund) + '</small>' : ''),
          '</aside>',
        '</section>',
        '<section class="return-details-section" aria-label="Returned items">',
          '<h2>Items in This Return</h2>',
          '<div class="return-details-table-wrap" role="region" aria-label="Items in this return" tabindex="0"><table class="return-details-table"><thead><tr>',
            '<th>Item / Issue</th><th>Purchase / Batch</th><th>Quantity</th><th>Unit Cost</th><th>Return Value</th><th>Refund / Credit</th><th>Replacement Received</th>',
          '</tr></thead><tbody>',
          items.map(renderItemRow).join(""),
          '</tbody></table></div>',
        '</section>',
        '<section class="return-cost-summary" aria-label="Return cost summary">',
          '<div class="return-cost-summary-heading"><span>Summary</span><span>Result</span></div>',
          '<dl class="return-cost-summary-rows">',
            '<div class="return-cost-summary-row"><dt>Return Value</dt><dd>' + money(returnValue) + '</dd></div>',
            '<div class="return-cost-summary-row"><dt>Confirmed Refund / Credit</dt><dd>' + money(refundTotal) + '</dd></div>',
          '</dl>',
        '</section>'
      ].join("");
      const calculation = page.querySelector("[data-return-calculation]");
      if (!calculation) throw new Error("Return calculation panel is missing.");
      calculation.innerHTML = renderReturnCalculation(items, returnValue, refundTotal, outstandingRefund);
      calculation.hidden = false;
      renderBulkActions(items);
    }

    function renderReturnCalculation(items, returnValue, refundTotal, outstandingRefund) {
      const quantityText = function (value) {
        return Number(value || 0).toLocaleString("en-PH", { maximumFractionDigits: 3 });
      };
      const returnItemLines = items.map(function (item) {
        const quantity = Number(item.quantity || 0);
        const unitCost = Number(item.unitCost || 0);
        return "<li>" + escapeHtml(item.itemName) + " · " + escapeHtml(issueLabel(item.issueType)) +
          ": " + escapeHtml(quantityText(quantity)) + " " + escapeHtml(item.stockUnit) + " × " +
          money(unitCost) + " original unit cost = " + money(quantity * unitCost) + "</li>";
      }).join("");
      const refundedItems = items.filter(function (item) {
        return item.status === "refunded";
      });
      const confirmedRefundLines = refundedItems.map(function (item) {
        return "<li>" + escapeHtml(item.itemName) + ": " + money(item.refundAmount) + "</li>";
      }).join("");
      const outstandingRefundLines = refundedItems.map(function (item) {
        const expectedRefund = Math.round(
          Number(item.quantity || 0) * Number(item.unitCost || 0) * 100
        ) / 100;
        const outstanding = Math.max(0, expectedRefund - Number(item.refundAmount || 0));
        return "<li>" + escapeHtml(item.itemName) + ": max(0, " + money(expectedRefund) +
          " expected refund − " + money(item.refundAmount) + " confirmed) = " +
          money(outstanding) + " outstanding</li>";
      }).join("");
      const replacementItems = items.filter(function (item) {
        return Number(item.replacementQuantity || 0) > 0;
      });
      const replacementLines = replacementItems.map(function (item) {
        return "<li>" + escapeHtml(item.itemName) + ": " +
          escapeHtml(quantityText(item.replacementQuantity)) + " " + escapeHtml(item.stockUnit) +
          " replacement received</li>";
      }).join("");

      return "<h3>How the return totals are calculated</h3><ul>" +
        "<li><strong>Return Value:</strong> Sum of each claim item's quantity × original unit cost = " +
        money(returnValue) + "." +
        "<ul>" + (returnItemLines || "<li>No claim items are recorded.</li>") + "</ul></li>" +
        "<li><strong>Confirmed Refund / Credit:</strong> Sum of refund amounts recorded on refunded claims = " +
        money(refundTotal) +
        (confirmedRefundLines ? "<ul>" + confirmedRefundLines + "</ul>" : "<p>No refund or credit has been confirmed yet.</p>") +
        "</li>" +
        "<li><strong>Outstanding Refund / Credit:</strong> Sum of max(0, rounded expected refund − confirmed refund) for refunded claims = " +
        money(outstandingRefund) +
        (outstandingRefundLines ? "<ul>" + outstandingRefundLines + "</ul>" : "<p>No outstanding refund or credit balance.</p>") +
        "</li>" +
        "<li><strong>Replacement Received:</strong> Replacements are tracked by item quantity, separately from refund value." +
        (replacementLines ? "<ul>" + replacementLines + "</ul>" : "<p>No replacement quantities have been recorded.</p>") +
        "</li></ul>";
    }

    function renderItemRow(claim) {
      const replacementQuantity = Number(claim.replacementQuantity || 0);
      const remainingReplacementQuantity = Math.max(0, Number((Number(claim.quantity || 0) - replacementQuantity).toFixed(3)));
      return '<tr>' +
        '<td><strong>' + escapeHtml(claim.itemName) + '</strong><small>' + escapeHtml(issueLabel(claim.issueType)) + '</small></td>' +
        '<td>' + escapeHtml(claim.purchaseReference) + '<small>' + (claim.batchId ? "Batch #" + escapeHtml(claim.batchId) : "Missing item report") + '</small></td>' +
        '<td>' + escapeHtml(claim.quantity) + ' ' + escapeHtml(claim.stockUnit) + '</td>' +
        '<td>' + money(claim.unitCost) + '</td>' +
        '<td>' + money(Number(claim.quantity) * Number(claim.unitCost)) + '</td>' +
        '<td>' + (claim.refundAmount === null ? "—" : money(claim.refundAmount)) +
          (claim.refundDate ? '<small>' + escapeHtml(date(claim.refundDate)) + '</small>' : "") + '</td>' +
        '<td>' + (claim.replacementQuantity === null ? "—" : escapeHtml(replacementQuantity) + ' / ' + escapeHtml(claim.quantity) + ' ' + escapeHtml(claim.stockUnit) +
          (remainingReplacementQuantity > 0 ? '<small>' + escapeHtml(remainingReplacementQuantity) + ' remaining</small>' : '') +
          '<small>Batch #' + escapeHtml(claim.replacementBatchId || "—") + ' · ' + escapeHtml(date(claim.replacementReceivedDate)) + '</small>') + '</td>' +
      '</tr>';
    }

    function renderBulkActions(items) {
      const actionHost = page.querySelector("[data-return-bulk-actions]");
      const groupStatus = window.SakamotoSupplierReturnStatus.groupStatus(items);
      const pending = items.filter(function (item) { return item.status === "pending"; });
      const returnable = pending.filter(function (item) { return item.issueType !== "missing"; });
      const receiveActionItems = items.filter(function (item) {
        return item.status === "pending" || item.status === "returned" ||
          (item.status === "refunded" && !window.SakamotoSupplierReturnStatus.isClaimComplete(item));
      });
      actionHost.innerHTML = [
        pending.length ? '<button type="button" class="return-action-button" data-bulk-action="edit">Edit</button>' : "",
        returnable.length ? '<button type="button" class="return-action-button" data-bulk-action="returned">Mark Returned</button>' : "",
        groupStatus === "ready_to_complete"
          ? '<button type="button" class="return-action-button" data-bulk-action="receive">Complete Receiving</button>'
          : receiveActionItems.length
            ? '<button type="button" class="return-action-button" data-bulk-action="receive">Receive</button>'
            : "",
        '<details class="return-more"><summary>More</summary><div class="return-more-menu">' +
            '<button type="button" data-bulk-action="pdf">Save as PDF</button>' +
            '</div></details>'
      ].join("");
    }

    function eligibleClaims(action) {
      return currentClaims.filter(function (claim) {
        if (action === "edit") return claim.status === "pending";
        if (action === "returned") return claim.status === "pending" && claim.issueType !== "missing";
        return false;
      });
    }

    async function handleBulkAction(event) {
      const button = event.target.closest("[data-bulk-action]");
      if (!button) return;
      const action = button.dataset.bulkAction;
      if (action === "pdf") {
        const menu = button.closest("details");
        if (menu) menu.open = false;
        button.disabled = true;
        try {
          await window.SakamotoApi.downloadSupplierReturnPdf(returnId);
        } catch (error) {
          showMessage(error.message || "Unable to download the return PDF.", true);
        } finally {
          button.disabled = false;
        }
        return;
      }
      if (action === "receive") {
        window.location.href = "return-receiving.html?id=" + encodeURIComponent(returnId);
        return;
      }
      const claims = eligibleClaims(action);
      if (!claims.length) {
        showMessage("No items are currently eligible for this action.", true);
        return;
      }
      if (action === "edit") {
        openBulkActionDialog(action, claims);
        return;
      }
      openReturnConfirmation(button, claims);
    }

    function openReturnConfirmation(button, claims) {
      const dialog = document.createElement("div");
      dialog.className = "return-action-overlay";
      dialog.innerHTML = '<section class="return-action-dialog" role="dialog" aria-modal="true" aria-labelledby="return-confirmation-title" aria-describedby="return-confirmation-help">' +
        '<h2 id="return-confirmation-title">Mark Items Returned</h2>' +
        '<p id="return-confirmation-help" class="return-dialog-help">Mark ' + claims.length +
        ' item(s) as returned/shipped? Their listed quantities will be deducted from inventory.</p>' +
        '<ul class="return-confirmation-items">' + claims.map(function (claim) {
          return '<li>' + escapeHtml(claim.itemName) + ' (' + escapeHtml(claim.quantity) + ' ' + escapeHtml(claim.stockUnit) + ')</li>';
        }).join("") + '</ul>' +
        '<div class="return-dialog-buttons"><button type="button" class="return-dialog-cancel">Cancel</button>' +
        '<button type="button" class="return-dialog-submit">Mark Returned</button></div></section>';
      document.body.appendChild(dialog);
      const cancelButton = dialog.querySelector(".return-dialog-cancel");
      const confirmButton = dialog.querySelector(".return-dialog-submit");
      let isClosed = false;
      const close = function () {
        if (isClosed) return;
        isClosed = true;
        document.removeEventListener("keydown", handleKeydown);
        dialog.remove();
        if (button.isConnected) button.focus();
      };
      const handleKeydown = function (keyEvent) {
        if (keyEvent.key === "Escape") close();
      };
      cancelButton.addEventListener("click", close);
      dialog.addEventListener("click", function (dialogEvent) {
        if (dialogEvent.target === dialog) close();
      });
      document.addEventListener("keydown", handleKeydown);
      confirmButton.addEventListener("click", async function () {
        confirmButton.disabled = true;
        cancelButton.disabled = true;
        close();
        await applyBulkAction(button, claims, function () { return { status: "returned" }; });
      });
      confirmButton.focus();
    }

    function openBulkActionDialog(action, claims) {
      const dialog = document.createElement("div");
      dialog.className = "return-action-overlay";
      const fields = '<p class="return-dialog-help">Edit all ' + claims.length + ' pending item quantities. Items already updated are skipped.</p>' +
          '<div class="return-bulk-form-list">' + claims.map(function (claim) {
            return '<label>' + escapeHtml(claim.itemName + " · " + claim.stockUnit) +
              '<input name="quantity-' + escapeHtml(claim.id) + '" type="number" min="0.001" step="0.001" required value="' + escapeHtml(claim.quantity) + '">' +
              '</label>';
          }).join("") + '</div>';
      dialog.innerHTML = '<section class="return-action-dialog" role="dialog" aria-modal="true" aria-labelledby="return-action-title">' +
        '<h2 id="return-action-title">Edit Pending Return Items</h2><p class="return-dialog-item">' +
        claims.length + ' eligible item(s) in return ' + escapeHtml(returnId) +
        '</p><form data-return-action-form>' + fields +
        '<div class="return-dialog-buttons"><button type="button" class="return-dialog-cancel">Cancel</button>' +
        '<button type="submit" class="return-dialog-submit">Save</button></div></form></section>';
      document.body.appendChild(dialog);
      const form = dialog.querySelector("[data-return-action-form]");
      const close = function () { dialog.remove(); };
      dialog.querySelector(".return-dialog-cancel").addEventListener("click", close);
      dialog.addEventListener("click", function (dialogEvent) {
        if (dialogEvent.target === dialog) close();
      });
      form.addEventListener("submit", async function (submitEvent) {
        submitEvent.preventDefault();
        const formData = new FormData(form);
        const values = {};
        formData.forEach(function (value, key) { values[key] = String(value).trim(); });
        const saveButton = form.querySelector(".return-dialog-submit");
        saveButton.disabled = true;
        try {
          const results = await applyBulkUpdates(claims, function (claim) {
            return { status: "edit", quantity: values["quantity-" + claim.id] };
          });
          close();
          await load();
          showBulkResult(action, results);
        } catch (error) {
          window.alert(error.message || "Unable to update return item.");
          saveButton.disabled = false;
        }
      });
      const firstInput = dialog.querySelector("input,textarea");
      if (firstInput) firstInput.focus();
    }

    async function applyBulkAction(button, claims, payloadFactory) {
      button.disabled = true;
      try {
        const results = await applyBulkUpdates(claims, payloadFactory);
        await load();
        showBulkResult(button.dataset.bulkAction, results);
      } catch (error) {
        window.alert(error.message || "Unable to update return item.");
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    }

    async function applyBulkUpdates(claims, payloadFactory) {
      const results = { succeeded: [], failed: [] };
      for (const claim of claims) {
        try {
          await window.SakamotoApi.updateSupplierReturnClaim(claim.id, payloadFactory(claim));
          results.succeeded.push(claim);
        } catch (error) {
          results.failed.push({ claim: claim, error: error.message || "Update failed." });
        }
      }
      return results;
    }

    function showBulkResult(action, results) {
      const labels = {
        edit: "updated",
        returned: "marked returned/shipped",
        replaced: "replacement(s) received",
        refunded: "refund/credit(s) recorded",
        rejected: "rejected"
      };
      const summary = results.succeeded.length + " of " +
        (results.succeeded.length + results.failed.length) + " eligible items " + labels[action] + ".";
      const failures = results.failed.map(function (entry) {
        return entry.claim.itemName + ": " + entry.error;
      });
      showMessage(summary + (failures.length ? " Not completed: " + failures.join(" | ") : ""), failures.length > 0);
    }

    function showMessage(text, isError) {
      message.textContent = text;
      message.classList.toggle("is-error", Boolean(isError));
    }

    function localDateString() {
      const today = new Date();
      return today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" +
        String(today.getDate()).padStart(2, "0");
    }

    function showError(text) {
      const calculation = page.querySelector("[data-return-calculation]");
      if (calculation) {
        calculation.hidden = true;
        calculation.innerHTML = "";
      }
      content.innerHTML = '<div class="return-empty"><h2>Unable to open return</h2><p>' + escapeHtml(text) + '</p><button type="button" data-return-back>Back to Returns &amp; Claims</button></div>';
      content.querySelector("[data-return-back]").addEventListener("click", function () {
        window.location.href = "returns-and-claims.html";
      });
    }

    function addStyles() {
      if (document.getElementById("supplier-return-details-styles")) return;
      const style = document.createElement("style");
      style.id = "supplier-return-details-styles";
      style.textContent = `
        .return-details-page { width:100%; max-width:100%; margin-top:24px!important; color:#111827; }
        .return-details-card { overflow:hidden; width:100%; border:1px solid #d5dbe2; border-radius:6px; background:#fff; box-shadow:0 1px 3px rgba(17,24,39,.08); }
        .return-details-topbar { display:flex; min-height:52px; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; border-bottom:1px solid #e1e5ea; padding:0 20px; }
        .return-back-button,.return-details-actions button { min-height:38px; border:0; background:transparent; color:#111827; font:inherit; font-weight:900; cursor:pointer; padding:0 8px; }
        .return-back-button { font-size:.95rem; }
        .return-details-actions { display:flex; align-items:center; justify-content:flex-end; gap:14px; flex-wrap:wrap; min-width:0; }
        .return-bulk-actions { display:flex; align-items:center; justify-content:flex-end; gap:8px; flex-wrap:wrap; }
        .return-details-actions button { font-size:.88rem; }
        .return-details-actions button:hover,.return-back-button:hover { background:#f3f5f7; }
        .return-details-hero { display:grid; grid-template-columns:minmax(0,1fr) 220px; gap:24px; padding:30px 28px 26px; }
        .return-hero-main h1 { margin:0; color:#111827; font-size:1.75rem; font-weight:800; }
        .return-created-meta { display:grid; gap:3px; margin-top:24px; font-size:.94rem; line-height:1.4; }
        .return-info-grid { display:grid; grid-template-columns:repeat(2,minmax(220px,1fr)); gap:18px 34px; margin-top:28px; font-size:.94rem; line-height:1.5; }
        .return-progress { display:grid; align-content:start; justify-items:start; gap:10px; padding-top:2px; }
        .return-progress-bar { width:100%; height:9px; overflow:hidden; border:1px solid #aeb6c0; border-radius:10px; background:#f2f4f7; }
        .return-progress-bar span { display:block; height:100%; background:#1683e8; }
        .return-progress small { color:#687280; font-size:.8rem; font-weight:700; }
        .return-status { display:inline-block; border-radius:14px; background:#fff0c2; padding:5px 9px; font-size:.78rem; font-weight:800; white-space:nowrap; }
        .status-returned { background:#dcecff; }.status-refunded,.status-replaced,.status-completed { background:#d9f3e3; }.status-ready_to_complete { background:#eaf3ff; }.status-rejected { background:#ffe0e0; }.status-in_progress { background:#e9e7ff; }
        .return-details-section { border-top:1px solid #e1e5ea; padding:22px 24px 0; }
        .return-details-section h2 { margin:0 0 20px; font-size:1.18rem; }
        .return-details-table-wrap { box-sizing:border-box; width:calc(100% + 48px); max-width:none; margin:0 -24px; overflow-x:auto; overflow-y:hidden; overscroll-behavior-x:contain; scrollbar-width:thin; scrollbar-color:#98a2b3 #f2f4f7; }
        .return-details-table-wrap::-webkit-scrollbar { height:10px; }
        .return-details-table-wrap::-webkit-scrollbar-track { background:#f2f4f7; }
        .return-details-table-wrap::-webkit-scrollbar-thumb { border:2px solid #f2f4f7; border-radius:8px; background:#98a2b3; }
        .return-details-table { width:max-content; min-width:1100px; border-collapse:collapse; }
        .return-details-table th,.return-details-table td { border-bottom:1px solid #e1e5ea; padding:13px 15px; color:#111827; font-size:.88rem; text-align:left; vertical-align:top; }
        .return-details-table th { position:sticky; top:0; background:#fff1f3; color:#c8102e; font-weight:800; white-space:nowrap; }
        .return-details-table td small { display:block; margin-top:4px; color:#687280; font-size:.78rem; }
        .return-bulk-form-list { display:grid; gap:10px; max-height:42vh; overflow:auto; }
        .return-bulk-form-list fieldset { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; margin:0; border:1px solid #e1e5ea; border-radius:5px; padding:10px; }
        .return-bulk-form-list legend { padding:0 4px; color:#20242a; font-size:.84rem; font-weight:800; }
        .return-action-button,.return-empty button { min-height:32px; border:0; border-radius:4px; background:#20242a; color:#fff; font:inherit; font-size:.74rem; font-weight:800; cursor:pointer; padding:6px 9px; text-align:left; text-transform:uppercase; }
        .return-action-button:hover { background:#394150; }
        .return-action-button:disabled { opacity:.55; cursor:wait; }
        .return-more { position:relative; display:inline-flex; }
        .return-more summary { min-height:30px; color:#111827; cursor:pointer; font-size:.76rem; font-weight:900; list-style:none; padding:7px 8px; text-transform:uppercase; }
        .return-more summary::-webkit-details-marker { display:none; }
        .return-more-menu { position:absolute; top:calc(100% + 6px); right:0; z-index:1000; display:none; width:220px; gap:2px; border:1px solid #d5dbe2; border-radius:6px; background:#fff; box-shadow:0 12px 28px rgba(17,24,39,.16); padding:6px; }
        .return-more[open] .return-more-menu { display:grid; }
        .return-more-menu button { min-height:32px; border:0; border-radius:3px; background:#fff; color:#20242a; cursor:pointer; font:inherit; font-size:.76rem; font-weight:700; padding:6px 8px; text-align:left; }
        .return-more-menu button:hover { background:#f3f5f7; }
        .return-terminal { color:#79808a; }
        .return-action-overlay { position:fixed; inset:0; z-index:30000; display:grid; place-items:center; overflow:auto; background:rgba(17,24,39,.48); padding:20px; }
        .return-action-dialog { box-sizing:border-box; width:min(480px,100%); max-height:calc(100vh - 40px); overflow:auto; border:1px solid #d5dbe2; border-radius:8px; background:#fff; box-shadow:0 18px 48px rgba(17,24,39,.25); padding:22px; }
        .return-action-dialog h2 { margin:0; font-size:1.15rem; }
        .return-dialog-item { margin:8px 0 16px; color:#667085; font-size:.88rem; font-weight:700; }
        .return-action-dialog form { display:grid; gap:12px; }
        .return-action-dialog label { display:grid; gap:5px; color:#344054; font-size:.82rem; font-weight:700; }
        .return-action-dialog input,.return-action-dialog textarea { box-sizing:border-box; width:100%; min-height:38px; border:1px solid #c8c8c8; border-radius:4px; background:#fff; padding:8px 10px; font:inherit; font-size:.88rem; }
        .return-dialog-help { margin:-4px 0 0; color:#687280; font-size:.78rem; line-height:1.4; }
        .return-dialog-buttons { display:flex; justify-content:flex-end; gap:8px; margin-top:6px; }
        .return-dialog-buttons button { min-height:38px; border:1px solid #c8c8c8; border-radius:4px; background:#fff; color:#20242a; cursor:pointer; font:inherit; font-size:.84rem; font-weight:800; padding:7px 14px; }
        .return-dialog-buttons .return-dialog-submit { border-color:#20242a; background:#20242a; color:#fff; }
        .return-dialog-buttons button:disabled { opacity:.55; cursor:wait; }
        .return-confirmation-items { display:grid; gap:5px; max-height:min(42vh,360px); overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; margin:0; padding:0 10px 0 20px; color:#344054; font-size:.86rem; }
        .return-cost-summary { border-top:1px solid #e5e7eb; padding:14px 0 20px; }
        .return-cost-summary-heading,.return-cost-summary-row { display:grid; grid-template-columns:minmax(0,1fr) minmax(180px,.65fr); align-items:center; }
        .return-cost-summary-heading { min-height:47px; padding:11px 14px; background:#fff1f3; color:#e11d48; font-size:.9rem; font-weight:700; }
        .return-cost-summary-heading span:last-child { text-align:right; }
        .return-cost-summary-rows { margin:0; }
        .return-cost-summary-row { min-height:45px; padding:11px 14px; border-bottom:1px solid #e5e7eb; }
        .return-cost-summary-row dt { color:#111827; font-size:.9rem; font-weight:400; }
        .return-cost-summary-row dd { margin:0; color:#111827; font-size:.9rem; font-weight:400; white-space:nowrap; text-align:right; }
        .return-calculation { display:grid; gap:8px; margin:16px 0 20px; padding:14px 16px; border:1px solid #f5d6a5; border-radius:8px; background:#fff8eb; color:#694b1c; font-size:.88rem; line-height:1.5; }
        .return-calculation h3,.return-calculation p,.return-calculation ul { margin:0; }
        .return-calculation h3,.return-calculation strong { color:#50370f; }
        .return-calculation h3 { font-size:.92rem; }
        .return-calculation ul { display:grid; gap:4px; padding-left:20px; }
        .return-calculation[hidden] { display:none; }
        .return-details-message { min-height:20px; color:#24633b; font-size:.88rem; }
        .return-details-message.is-error { color:#b42318; }
        .return-empty { display:grid; min-height:300px; align-content:center; justify-items:center; gap:8px; padding:30px; text-align:center; }
        .return-empty h2,.return-empty p { margin:0; }
        .return-empty p { color:#687280; }
        @media(max-width:760px) { .return-details-hero { grid-template-columns:1fr; }.return-info-grid { grid-template-columns:1fr; }.return-progress { max-width:260px; }.return-details-topbar { align-items:flex-start; flex-direction:column; padding:10px 12px; }.return-details-actions { width:100%; align-items:flex-start; flex-direction:column-reverse; gap:8px; }.return-bulk-actions { justify-content:flex-start; }.return-more-menu { width:min(220px,calc(100vw - 48px)); }.return-cost-summary { overflow-x:auto; }.return-cost-summary-heading,.return-cost-summary-row { min-width:420px; }.return-bulk-form-list fieldset { grid-template-columns:1fr; } }
        @media print {
          body:has(.return-details-page) { background:#fff!important; }
          body:has(.return-details-page) .owner-sidebar,body:has(.return-details-page) .manager-sidebar,
          body:has(.return-details-page) .owner-header,body:has(.return-details-page) .manager-header,
          body:has(.return-details-page) .return-details-actions,body:has(.return-details-page) .return-action-overlay,
          body:has(.return-details-page) .return-details-message { display:none!important; }
          .return-details-page { margin:0!important; }.return-details-card { border:0; box-shadow:none; }
          .return-details-table-wrap { overflow:visible; }.return-details-table { width:100%; }
        }
      `;
      document.head.appendChild(style);
    }
  });
})();
