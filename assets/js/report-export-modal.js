(function () {
  if (window.SakamotoReportExportModal) return;

  function showNoRecords(page, reportName) {
    let backdrop = document.querySelector("[data-report-export-empty-modal]");
    if (!backdrop) {
      injectStyles();
      backdrop = document.createElement("div");
      backdrop.className = "confirm-modal-backdrop report-export-empty-backdrop";
      backdrop.dataset.reportExportEmptyModal = "";
      backdrop.hidden = true;
      backdrop.setAttribute("aria-hidden", "true");

      const dialog = document.createElement("section");
      dialog.className = "confirm-modal report-export-empty-dialog";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "report-export-empty-title");
      dialog.setAttribute("aria-describedby", "report-export-empty-message");

      const title = document.createElement("h2");
      title.id = "report-export-empty-title";
      title.textContent = "No Records to Export";

      const message = document.createElement("p");
      message.id = "report-export-empty-message";
      message.textContent = "There are no " + String(reportName || "report") +
        " records matching the selected filters, so no PDF was downloaded. Adjust the filters and try again.";

      const actions = document.createElement("div");
      actions.className = "confirm-actions";
      const closeButton = document.createElement("button");
      closeButton.className = "primary-button";
      closeButton.type = "button";
      closeButton.textContent = "Close";
      closeButton.addEventListener("click", close);
      actions.appendChild(closeButton);

      dialog.appendChild(title);
      dialog.appendChild(message);
      dialog.appendChild(actions);
      backdrop.appendChild(dialog);
      backdrop.addEventListener("click", function (event) {
        if (event.target === backdrop) close();
      });
      backdrop.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      });
      document.body.appendChild(backdrop);
    }

    function close() {
      if (window.SakamotoModalFocusManager && typeof window.SakamotoModalFocusManager.close === "function") {
        window.SakamotoModalFocusManager.close(backdrop);
      } else {
        backdrop.classList.remove("open");
        backdrop.setAttribute("aria-hidden", "true");
      }
      backdrop.hidden = true;
    }

    const opener = page && page.querySelector("[data-export], [data-export-pdf]");
    if (opener && window.SakamotoModalFocusManager &&
        typeof window.SakamotoModalFocusManager.rememberOpener === "function") {
      window.SakamotoModalFocusManager.rememberOpener(opener);
    }
    backdrop.hidden = false;
    backdrop.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    const closeButton = backdrop.querySelector("button");
    if (closeButton) closeButton.focus();
  }

  function injectStyles() {
    if (document.querySelector("#report-export-empty-modal-styles")) return;
    const style = document.createElement("style");
    style.id = "report-export-empty-modal-styles";
    style.textContent = `
      .report-export-empty-backdrop {
        position: fixed !important;
        inset: 0 !important;
        z-index: 60000 !important;
        display: none !important;
        place-items: center !important;
        box-sizing: border-box !important;
        padding: 16px !important;
        background: rgba(0, 0, 0, 0.28) !important;
      }
      .report-export-empty-backdrop.open {
        display: grid !important;
      }
      .report-export-empty-backdrop[hidden] {
        display: none !important;
      }
      .report-export-empty-dialog {
        display: grid !important;
        gap: 14px !important;
        width: min(460px, 100%) !important;
        max-width: 100% !important;
        max-height: calc(100vh - 32px) !important;
        overflow: auto !important;
        box-sizing: border-box !important;
        margin: auto !important;
        padding: 18px !important;
        border: 1px solid #bfbfbf !important;
        border-radius: 4px !important;
        background: #fff !important;
        color: #222 !important;
        box-shadow: none !important;
      }
      .report-export-empty-dialog h2 {
        margin: 0 !important;
        color: #222 !important;
        font-size: 1rem !important;
        font-weight: 700 !important;
      }
      .report-export-empty-dialog p {
        margin: 0 !important;
        color: #475467 !important;
        font-size: .9rem !important;
        line-height: 1.5 !important;
      }
      .report-export-empty-dialog .confirm-actions {
        display: flex !important;
        justify-content: flex-end !important;
      }
      .report-export-empty-dialog .primary-button {
        width: auto !important;
      }
    `;
    document.head.appendChild(style);
  }

  window.SakamotoReportExportModal = { showNoRecords: showNoRecords };
})();
