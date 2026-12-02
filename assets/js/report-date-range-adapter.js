(function () {
  document.addEventListener("DOMContentLoaded", function () {
    if (!window.SakamotoReportDateRangePicker) return;
    window.SakamotoReportDateRangePicker.injectStyles();
    enhance(document);
    new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        mutation.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) enhance(node);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  });

  function enhance(root) {
    const pickers = [];
    if (root.matches && root.matches(".date-picker")) pickers.push(root);
    if (root.querySelectorAll) root.querySelectorAll(".date-picker").forEach(function (picker) { pickers.push(picker); });
    pickers.forEach(enhancePicker);
  }

  function enhancePicker(picker) {
    if (picker.classList.contains("report-date-range-picker") || picker.dataset.sharedDateAdapter === "true") return;
    const inputs = picker.querySelectorAll('input[type="date"]');
    const popover = picker.querySelector(".date-popover");
    const trigger = picker.querySelector(".date-control, .date-range-button");
    if (!popover || !trigger || inputs.length < 2) return;

    picker.dataset.sharedDateAdapter = "true";
    picker.classList.add("report-date-range-picker");
    trigger.classList.add("date-control");
    trigger.setAttribute("data-date-trigger", "");
    inputs[0].setAttribute("data-start-date", "");
    inputs[1].setAttribute("data-end-date", "");
    let dateLabel = trigger.querySelector("[data-date-label]");
    if (!dateLabel) {
      dateLabel = document.createElement("span");
      dateLabel.setAttribute("data-date-label", "");
      trigger.appendChild(dateLabel);
    }

    let quickRanges = popover.querySelector(".quick-ranges");
    if (!quickRanges) {
      quickRanges = document.createElement("div");
      quickRanges.className = "quick-ranges";
      quickRanges.innerHTML = [
        ["today", "Today"], ["yesterday", "Yesterday"], ["thisWeek", "This Week"], ["lastWeek", "Last Week"],
        ["thisMonth", "This Month"], ["lastMonth", "Last Month"], ["last7", "Last 7 Days"], ["last30", "Last 30 Days"]
      ].map(function (item) {
        return '<button class="quick-range" type="button" data-range="' + item[0] + '">' + item[1] + "</button>";
      }).join("");
      popover.insertBefore(quickRanges, popover.firstChild);
    }

    let manualRange = popover.querySelector(".manual-range");
    if (!manualRange) {
      manualRange = document.createElement("div");
      manualRange.className = "manual-range";
      Array.from(popover.children).filter(function (child) { return child !== quickRanges; }).forEach(function (child) {
        manualRange.appendChild(child);
      });
      popover.appendChild(manualRange);
    }
    const grid = manualRange.querySelector(".date-grid, .manual-grid");
    if (grid) grid.classList.add("manual-grid");
    const applyButton = manualRange.querySelector(".apply-date, [data-date-apply]");
    const cancelButton = manualRange.querySelector(".cancel-date, [data-date-cancel]");
    const defaultsToAllDates = picker.dataset.defaultAllDates === "true";
    if (applyButton) applyButton.setAttribute("data-date-apply", "");
    if (cancelButton) cancelButton.setAttribute("data-date-cancel", "");
    const useDefaultRange = !inputs[0].value && !inputs[1].value;
    if (useDefaultRange && !defaultsToAllDates) {
      const defaultRange = window.SakamotoReportDateRangePicker.getDefaultDateRange();
      inputs[0].value = defaultRange[0];
      inputs[1].value = defaultRange[1];
    }
    let appliedStart = inputs[0].value || "";
    let appliedEnd = inputs[1].value || "";
    updateDateLabel();
    quickRanges.querySelectorAll("[data-range]").forEach(function (button) {
      button.classList.remove("active");
    });

    quickRanges.querySelectorAll("[data-range]").forEach(function (button) {
      if (button.dataset.sharedRangeBound === "true") return;
      button.dataset.sharedRangeBound = "true";
      button.addEventListener("click", function () {
        const range = window.SakamotoReportDateRangePicker.getDateRanges()[button.dataset.range];
        if (!range) return;
        inputs[0].value = range[0];
        inputs[1].value = range[1];
        appliedStart = inputs[0].value || "";
        appliedEnd = inputs[1].value || "";
        updateDateLabel();
        quickRanges.querySelectorAll("[data-range]").forEach(function (item) {
          item.classList.toggle("active", item === button);
        });
        if (applyButton) applyButton.click();
      });
    });
    if (applyButton && applyButton.dataset.sharedApplyBound !== "true") {
      applyButton.dataset.sharedApplyBound = "true";
      applyButton.addEventListener("click", function () {
        const start = inputs[0].value || "";
        const end = inputs[1].value || "";
        if ((!defaultsToAllDates && (!start || !end)) || Boolean(start && end && start > end)) return;
        appliedStart = start;
        appliedEnd = end;
        updateDateLabel();
      });
    }
    if (cancelButton && cancelButton.dataset.sharedCancelBound !== "true") {
      cancelButton.dataset.sharedCancelBound = "true";
      cancelButton.addEventListener("click", function () {
        inputs[0].value = appliedStart;
        inputs[1].value = appliedEnd;
        updateDateLabel();
      }, true);
    }
    if (useDefaultRange && applyButton && !defaultsToAllDates) applyButton.click();

    function updateDateLabel() {
      dateLabel.textContent = appliedStart && appliedEnd
        ? window.SakamotoReportDateRangePicker.formatDateRange(appliedStart, appliedEnd)
        : appliedStart
          ? "From " + window.SakamotoReportDateRangePicker.formatDate(appliedStart)
          : appliedEnd
            ? "To " + window.SakamotoReportDateRangePicker.formatDate(appliedEnd)
            : "All dates";
    }
  }
})();
