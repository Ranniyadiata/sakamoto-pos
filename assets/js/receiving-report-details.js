(function () {
  const evidencePreviewState = {
    zoom: 1,
    x: 0,
    y: 0,
    dragging: false,
    pointerX: 0,
    pointerY: 0
  };

  function start() {
    if (!/\/owner\/reports\/receiving-report-details(?:\.html)?$/i.test(window.location.pathname)) return;
    waitForWorkspace(0);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  function waitForWorkspace(attempt) {
    const page = document.querySelector(".owner-page");
    if (page && window.SakamotoApi && window.SakamotoApi.getReceivingReportDetail) {
      render(page);
      return;
    }
    if (attempt >= 50) return;
    window.setTimeout(function () { waitForWorkspace(attempt + 1); }, 50);
  }

  function render(page) {
    const identifier = new URLSearchParams(window.location.search).get("id");
    page.innerHTML = `
      <section class="report-page receiving-report-details-page" aria-label="Receiving Report Details">
        <section class="receiving-report-details-shell">
          <div class="receiving-report-details-topbar">
            <a class="receiving-report-details-back" href="receiving-reports.html">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg>
              <span>Receiving Reports</span>
            </a>
          </div>
          <div class="receiving-report-details-summary">
            <div class="receiving-report-details-heading">
              <div class="receiving-report-details-title">
                <small>RECEIVING REPORT</small>
                <h1 data-page-title>Receiving Report Details</h1>
                <div class="receiving-report-details-route">
                  <strong data-source-branch>Source Branch</strong>
                  <span>→</span>
                  <strong data-destination-branch>Destination Branch</strong>
                </div>
              </div>
            </div>
            <div class="receiving-report-overview-content" data-overview-content>
              <div class="receiving-report-details-loading compact">
                <strong>${identifier ? "Loading receiving report..." : "No receiving report was selected."}</strong>
              </div>
            </div>
          </div>
          <div data-details-content></div>
        </section>
        <div class="receiving-report-evidence-preview" data-evidence-preview aria-hidden="true">
          <div class="receiving-report-evidence-preview-backdrop" data-close-evidence></div>
          <div class="receiving-report-evidence-preview-dialog" role="dialog" aria-modal="true" aria-label="Photo evidence preview">
            <div class="receiving-report-evidence-preview-toolbar">
              <strong>Photo Evidence</strong>
              <div class="receiving-report-evidence-preview-controls">
                <button type="button" data-evidence-zoom-out aria-label="Zoom out">&minus;</button>
                <span data-evidence-zoom-level>100%</span>
                <button type="button" data-evidence-zoom-in aria-label="Zoom in">&plus;</button>
                <button type="button" data-evidence-zoom-reset>Reset</button>
                <button class="receiving-report-evidence-preview-close" type="button" data-close-evidence aria-label="Close photo preview">&times;</button>
              </div>
            </div>
            <div class="receiving-report-evidence-preview-canvas" data-evidence-preview-canvas>
              <img data-evidence-preview-image src="" alt="Receiving evidence enlarged preview" draggable="false">
            </div>
          </div>
        </div>
      </section>`;

    page.addEventListener("click", function (event) {
      const trigger = event.target.closest("[data-evidence-src]");
      if (trigger) {
        openEvidencePreview(page, trigger.getAttribute("data-evidence-src"));
        return;
      }
      if (event.target.closest("[data-evidence-zoom-in]")) {
        setEvidenceZoom(page, evidencePreviewState.zoom + 0.25);
        return;
      }
      if (event.target.closest("[data-evidence-zoom-out]")) {
        setEvidenceZoom(page, evidencePreviewState.zoom - 0.25);
        return;
      }
      if (event.target.closest("[data-evidence-zoom-reset]")) {
        resetEvidenceView(page);
        return;
      }
      if (event.target.closest("[data-close-evidence]")) {
        closeEvidencePreview(page);
      }
    });
    const previewCanvas = page.querySelector("[data-evidence-preview-canvas]");
    previewCanvas.addEventListener("wheel", function (event) {
      event.preventDefault();
      setEvidenceZoom(page, evidencePreviewState.zoom + (event.deltaY < 0 ? 0.25 : -0.25));
    }, { passive: false });
    previewCanvas.addEventListener("dblclick", function () {
      setEvidenceZoom(page, evidencePreviewState.zoom > 1 ? 1 : 2);
    });
    previewCanvas.addEventListener("pointerdown", function (event) {
      if (evidencePreviewState.zoom <= 1) return;
      evidencePreviewState.dragging = true;
      evidencePreviewState.pointerX = event.clientX;
      evidencePreviewState.pointerY = event.clientY;
      previewCanvas.classList.add("is-dragging");
      previewCanvas.setPointerCapture(event.pointerId);
    });
    previewCanvas.addEventListener("pointermove", function (event) {
      if (!evidencePreviewState.dragging) return;
      evidencePreviewState.x += event.clientX - evidencePreviewState.pointerX;
      evidencePreviewState.y += event.clientY - evidencePreviewState.pointerY;
      evidencePreviewState.pointerX = event.clientX;
      evidencePreviewState.pointerY = event.clientY;
      applyEvidenceTransform(page);
    });
    ["pointerup", "pointercancel"].forEach(function (eventName) {
      previewCanvas.addEventListener(eventName, function () {
        evidencePreviewState.dragging = false;
        previewCanvas.classList.remove("is-dragging");
      });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeEvidencePreview(page);
      if (event.key === "+" || event.key === "=") setEvidenceZoom(page, evidencePreviewState.zoom + 0.25);
      if (event.key === "-") setEvidenceZoom(page, evidencePreviewState.zoom - 0.25);
      if (event.key === "0") resetEvidenceView(page);
    });

    if (identifier) {
      load(page, identifier);
      window.addEventListener("sakamoto:inventory-updated", function () {
        load(page, identifier);
      });
      window.addEventListener("storage", function (event) {
        if (event.key === "sakamotoInventoryUpdatedAt") load(page, identifier);
      });
    }
  }

  async function load(page, identifier) {
    const content = page.querySelector("[data-details-content]");
    const overview = page.querySelector("[data-overview-content]");
    try {
      const result = await window.SakamotoApi.getReceivingReportDetail(identifier);
      const transfer = result.transfer || {};
      page.querySelector("[data-page-title]").textContent = transfer.transferNumber || "Receiving Report Details";
      page.querySelector("[data-source-branch]").textContent = transfer.fromBranch || "Source Branch";
      page.querySelector("[data-destination-branch]").textContent = transfer.toBranch || "Destination Branch";
      content.className = "receiving-report-details-content";
      overview.innerHTML = overviewMarkup(result);
      content.innerHTML = detailSectionsMarkup(result);
    } catch (error) {
      overview.innerHTML = '<div class="receiving-report-details-loading compact error"><strong>Unable to load receiving report</strong><span>' +
        escapeHtml(error.message || "Request failed.") + '</span><a href="receiving-reports.html">Return to Receiving Reports</a></div>';
      content.innerHTML = "";
    }
  }

  function overviewMarkup(result) {
    const transfer = result.transfer || {};
    const issueTotals = (result.items || []).reduce(function (totals, item) {
      totals.damaged += Number(item.damagedQuantity || 0);
      totals.missing += Number(item.missingQuantity || 0);
      totals.remaining += Number(item.remainingQuantity || 0);
      return totals;
    }, { damaged: 0, missing: 0, remaining: 0 });
    const hasIssues = issueTotals.damaged > 0 || issueTotals.missing > 0;
    const fields = [
      ["Ordered By", transfer.sender || transfer.sentBy || "Not recorded"],
      ["Transfer Date", formatDateTime(transfer.transferDate)],
      ["Received By", transfer.receiver || transfer.receivedBy || "Not received"],
      ["Received Date", formatDateTime(transfer.receivedDate) || "Not received"],
      ["Total Items", (result.items || []).length],
      ["Total Sent", transfer.sentQuantity ?? transfer.totalQuantity],
      ["Total Received", transfer.totalReceivedQuantity],
      ["Good", transfer.goodQuantity],
      ["Damaged", transfer.damagedQuantity],
      ["Missing", transfer.missingQuantity]
    ];
    return '<section class="receiving-report-transfer-info"><div class="receiving-report-transfer-info-heading"><h2>Transfer Information</h2></div>' +
      '<div class="receiving-report-detail-grid">' + fields.map(detailFieldMarkup).join("") + "</div></section>" +
      issueSummaryMarkup(issueTotals, hasIssues);
  }

  function detailSectionsMarkup(result) {
    return '<section class="receiving-report-section receiving-report-items-section"><div class="receiving-report-section-heading">' +
        '<div><small>INSPECTION</small><h2>Item Inspection Results</h2></div>' +
        '<span>' + (result.items || []).length + ' item' + ((result.items || []).length === 1 ? "" : "s") + "</span></div>" +
        ((result.items || []).length
          ? result.items.map(itemMarkup).join("")
          : '<div class="receiving-report-details-empty">No receiving inspection items were recorded.</div>') +
      "</section>" +
      '<section class="receiving-report-section receiving-report-timeline-section"><div class="receiving-report-section-heading">' +
        '<div><small>AUDIT TRAIL</small><h2>Receiving Timeline</h2></div></div>' +
        '<div class="receiving-report-timeline">' +
          ((result.timeline || []).length
            ? result.timeline.map(timelineMarkup).join("")
            : '<div class="receiving-report-details-empty">No timeline entries were recorded.</div>') +
        "</div></section>";
  }

  function detailFieldMarkup(field) {
    const value = field[1];
    const displayValue = value === null || value === undefined || String(value).trim() === "" ? "Not recorded" : value;
    return '<div class="receiving-report-detail-field"><span>' + escapeHtml(field[0]) + '</span><strong>' +
      escapeHtml(displayValue) + "</strong></div>";
  }

  function issueSummaryMarkup(totals, hasIssues) {
    if (!hasIssues) {
      return '<div class="receiving-report-issue-summary clear"><strong>No damaged or missing items reported</strong>' +
        '<span>All recorded inspection quantities were received without an exception.</span></div>';
    }
    return '<div class="receiving-report-issue-summary has-issues"><strong>Receiving issues require review</strong>' +
      '<span>' + escapeHtml(formatQuantity(totals.damaged)) + ' damaged • ' +
        escapeHtml(formatQuantity(totals.missing)) + ' missing. Issue items are highlighted below.</span></div>';
  }

  function itemMarkup(item) {
    const damaged = Number(item.damagedQuantity || 0);
    const missing = Number(item.missingQuantity || 0);
    const remaining = Number(item.remainingQuantity || 0);
    const hasIssue = damaged > 0 || missing > 0;
    const status = hasIssue ? "Issue Reported" : remaining > 0 ? "Not Fully Received" : "Received";
    const statusClass = hasIssue ? "issue" : remaining > 0 ? "partial" : "clear";
    const inspections = item.inspections || [];
    return '<article class="receiving-report-item receiving-report-page-item' + (hasIssue ? " has-issue" : "") + '">' +
      '<header class="receiving-report-item-header"><div><strong>' + escapeHtml(item.itemName || "Unnamed Item") + '</strong><small>' +
        escapeHtml([item.barcode, item.category].filter(Boolean).join(" • ")) + '</small></div>' +
        '<span class="receiving-report-item-result ' + statusClass + '">' + status + "</span></header>" +
      '<div class="receiving-report-quantities">' +
        quantityMarkup("Good Quantity", item.goodQuantity, item.unit, "good") +
        quantityMarkup("Damaged Quantity", item.damagedQuantity, item.unit, damaged > 0 ? "damaged" : "") +
        quantityMarkup("Missing Quantity", item.missingQuantity, item.unit, missing > 0 ? "missing" : "") +
        quantityMarkup("Remaining Quantity", item.remainingQuantity, item.unit, remaining > 0 ? "remaining" : "") +
      "</div>" +
      '<div class="receiving-report-inspections">' +
        (inspections.length
          ? inspections.map(function (inspection) { return inspectionMarkup(inspection, hasIssue); }).join("")
          : '<div class="receiving-report-inspection">No detailed inspection entry was recorded.</div>') +
      "</div></article>";
  }

  function quantityMarkup(label, quantity, unit, className) {
    return '<div class="receiving-report-quantity ' + className + '"><span>' + label + '</span><strong>' +
      escapeHtml(formatQuantity(quantity) + " " + String(unit || "pcs").trim()) + "</strong></div>";
  }

  function inspectionMarkup(inspection, itemHasIssue) {
    const evidence = inspection.evidence || [];
    const inspectionHasIssue = Number(inspection.damagedQuantity || 0) > 0 || Number(inspection.missingQuantity || 0) > 0;
    return '<section class="receiving-report-inspection' + (inspectionHasIssue ? " has-issue" : "") + '">' +
      '<div class="receiving-report-inspection-meta"><strong>Inspected by ' + escapeHtml(inspection.inspectedBy || "System") + '</strong>' +
        '<span>' + escapeHtml(formatDateTime(inspection.inspectedAt)) + "</span></div>" +
      (inspectionHasIssue || itemHasIssue
        ? '<div class="receiving-report-discrepancy"><strong>Damage or discrepancy reason</strong><span>' +
          escapeHtml(inspection.issueReason || "No reason was recorded.") + "</span></div>"
        : "") +
      (inspection.inspectionNotes
        ? '<div class="receiving-report-inspection-note"><strong>Inspection notes:</strong> ' + escapeHtml(inspection.inspectionNotes) + "</div>"
        : "") +
      evidenceMarkup(evidence, inspectionHasIssue) +
      "</section>";
  }

  function evidenceMarkup(evidence, requiredForIssue) {
    if (!evidence.length) {
      return '<div class="receiving-report-no-evidence' + (requiredForIssue ? " warning" : "") + '"><strong>Photo Evidence:</strong> None uploaded</div>';
    }
    return '<div class="receiving-report-evidence-block"><strong>Uploaded Photo Evidence</strong><div class="receiving-report-evidence">' +
      evidence.map(function (photo, index) {
        return '<button type="button" data-evidence-src="' + escapeHtml(photo.path) + '" aria-label="Preview evidence photo ' + (index + 1) + '">' +
          '<img src="' + escapeHtml(photo.path) + '" alt="Receiving evidence photo ' + (index + 1) + '"></button>';
      }).join("") + "</div></div>";
  }

  function openEvidencePreview(page, source) {
    if (!source) return;
    const preview = page.querySelector("[data-evidence-preview]");
    const image = page.querySelector("[data-evidence-preview-image]");
    if (!preview || !image) return;
    image.src = source;
    resetEvidenceView(page);
    preview.classList.add("is-open");
    preview.setAttribute("aria-hidden", "false");
    document.body.classList.add("receiving-report-preview-open");
    const closeButton = preview.querySelector(".receiving-report-evidence-preview-close");
    if (closeButton) closeButton.focus();
  }

  function closeEvidencePreview(page) {
    const preview = page.querySelector("[data-evidence-preview]");
    const image = page.querySelector("[data-evidence-preview-image]");
    if (!preview || !preview.classList.contains("is-open")) return;
    preview.classList.remove("is-open");
    preview.setAttribute("aria-hidden", "true");
    document.body.classList.remove("receiving-report-preview-open");
    if (image) image.removeAttribute("src");
  }

  function setEvidenceZoom(page, zoom) {
    const preview = page.querySelector("[data-evidence-preview]");
    if (!preview || !preview.classList.contains("is-open")) return;
    evidencePreviewState.zoom = Math.min(5, Math.max(0.5, zoom));
    if (evidencePreviewState.zoom <= 1) {
      evidencePreviewState.x = 0;
      evidencePreviewState.y = 0;
    }
    applyEvidenceTransform(page);
  }

  function resetEvidenceView(page) {
    evidencePreviewState.zoom = 1;
    evidencePreviewState.x = 0;
    evidencePreviewState.y = 0;
    applyEvidenceTransform(page);
  }

  function applyEvidenceTransform(page) {
    const image = page.querySelector("[data-evidence-preview-image]");
    const level = page.querySelector("[data-evidence-zoom-level]");
    const canvas = page.querySelector("[data-evidence-preview-canvas]");
    if (image) {
      image.style.transform = "translate(" + evidencePreviewState.x + "px, " + evidencePreviewState.y + "px) scale(" + evidencePreviewState.zoom + ")";
    }
    if (level) level.textContent = Math.round(evidencePreviewState.zoom * 100) + "%";
    if (canvas) canvas.classList.toggle("is-zoomed", evidencePreviewState.zoom > 1);
  }

  function timelineMarkup(entry) {
    const meta = [entry.performedBy, entry.branch, formatDateTime(entry.date)].filter(Boolean).join(" • ");
    return '<div class="receiving-report-timeline-entry"><strong>' + escapeHtml(entry.label || "Transfer activity") + "</strong>" +
      (entry.notes ? "<span>" + escapeHtml(entry.notes) + "</span>" : "") +
      "<small>" + escapeHtml(meta) + "</small></div>";
  }

  function formatQuantity(value) {
    const number = Number(value || 0);
    return Number.isInteger(number) ? String(number) : number.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  }

  function formatDateTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("en-PH", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "numeric",
      minute: "2-digit"
    }).format(date);
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      }[character];
    });
  }
})();
