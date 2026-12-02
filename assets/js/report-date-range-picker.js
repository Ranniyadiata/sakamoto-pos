(function () {
  window.SakamotoReportDateRangePicker = {
    markup,
    bind,
    getDateRanges,
    getDefaultDateRange,
    parseLocalDate,
    toInputDate,
    formatDate,
    formatDateRange,
    injectStyles
  };
  window.SakamotoReportFilters = {
    fromPage: getReportFilterState
  };

  function getReportFilterState(root) {
    const page = root || document;
    const readValue = function (selector) {
      const control = page.querySelector(selector);
      return control ? control.value : "";
    };
    const isCustomTime = readValue("[data-time-filter]") === "custom";

    return {
      startDate: readValue("[data-start-date]"),
      endDate: readValue("[data-end-date]"),
      storeId: readValue("[data-store-filter]"),
      employeeId: readValue("[data-employee-filter]"),
      startHour: isCustomTime ? readValue("[data-start-hour]") : "",
      endHour: isCustomTime ? readValue("[data-end-hour]") : ""
    };
  }

  function markup(idPrefix, options) {
    const prefix = String(idPrefix || "report");
    const settings = options || {};
    const timeFilterMarkup = settings.includeTimeFilter ? `
            <div class="category-sales-period-filter" aria-label="Time period filter">
              <label for="${prefix}-time-filter">Time period</label>
              <select class="filter-select" id="${prefix}-time-filter" data-time-filter aria-label="Time period" data-menu-skip-selected="true">
                <option value="allDay">All Day</option>
                <option value="custom">Custom Period</option>
              </select>
              <div class="custom-time-controls" data-time-controls hidden aria-label="Custom time range">
                <select class="time-select" data-start-hour aria-label="Start time"></select>
                <span>to</span>
                <select class="time-select" data-end-hour aria-label="End time"></select>
              </div>
            </div>` : "";
    return `
      <div class="date-picker report-date-range-picker">
        <button class="date-control" type="button" data-date-trigger aria-label="Open date range picker" aria-expanded="false">
          <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M3 10h18"></path><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z"></path></svg><span data-date-label></span></span>
        </button>
        <div class="date-popover" data-date-popover aria-label="Date range options">
          <div class="quick-ranges">
            ${[
              ["today", "Today"], ["yesterday", "Yesterday"], ["thisWeek", "This Week"],
              ["lastWeek", "Last Week"], ["thisMonth", "This Month"], ["lastMonth", "Last Month"],
              ["last7", "Last 7 Days"], ["last30", "Last 30 Days"]
            ].map(item => '<button class="quick-range" type="button" data-range="' + item[0] + '">' + item[1] + "</button>").join("")}
          </div>
          <div class="manual-range">
            ${timeFilterMarkup}
            <div class="manual-grid">
              <div class="input-field"><label for="${prefix}-start-date">Start date</label><input id="${prefix}-start-date" type="date" data-start-date></div>
              <div class="input-field"><label for="${prefix}-end-date">End date</label><input id="${prefix}-end-date" type="date" data-end-date></div>
            </div>
            <p class="filter-error" data-filter-error role="alert"></p>
            <div class="date-actions">
              <button class="cancel-date" type="button" data-date-cancel>Cancel</button>
              <button class="apply-date" type="button" data-date-apply>Apply</button>
            </div>
          </div>
        </div>
      </div>`;
  }

  function bind(root, options) {
    const settings = options || {};
    const picker = root.querySelector(".report-date-range-picker");
    if (!picker) return null;
    injectStyles();
    const trigger = picker.querySelector("[data-date-trigger]");
    const startInput = picker.querySelector("[data-start-date]");
    const endInput = picker.querySelector("[data-end-date]");
    const error = picker.querySelector("[data-filter-error]");
    const defaultRange = getDefaultDateRange();
    const initialRange = settings.startDate && settings.endDate
      ? [settings.startDate, settings.endDate]
      : startInput.value && endInput.value
        ? [startInput.value, endInput.value]
        : defaultRange;
    let appliedStart = initialRange[0];
    let appliedEnd = initialRange[1];
    let appliedPreset = settings.activePreset || "";

    setValues(appliedStart, appliedEnd, appliedPreset);

    trigger.addEventListener("click", function () {
      const open = picker.classList.toggle("open");
      trigger.setAttribute("aria-expanded", String(open));
    });
    picker.querySelectorAll("[data-range]").forEach(function (button) {
      button.addEventListener("click", function () {
        const range = getDateRanges()[button.dataset.range];
        if (!range) return;
        apply(range[0], range[1], button.dataset.range);
      });
    });
    picker.querySelector("[data-date-apply]").addEventListener("click", function () {
      if (!startInput.value || !endInput.value || startInput.value > endInput.value) {
        error.textContent = "Choose a valid start and end date.";
        return;
      }
      apply(startInput.value, endInput.value, "");
    });
    picker.querySelector("[data-date-cancel]").addEventListener("click", function () {
      setValues(appliedStart, appliedEnd, appliedPreset);
      close();
    });
    function handleDocumentClick(event) {
      if (!picker.contains(event.target)) close();
    }
    document.addEventListener("click", handleDocumentClick);

    function apply(start, end, preset) {
      appliedStart = start;
      appliedEnd = end;
      appliedPreset = preset || "";
      setValues(start, end, appliedPreset);
      close();
      if (typeof settings.onApply === "function") settings.onApply({ startDate: start, endDate: end, preset: appliedPreset });
    }

    function setValues(start, end, preset) {
      startInput.value = start;
      endInput.value = end;
      error.textContent = "";
      picker.querySelector("[data-date-label]").textContent = start && end
        ? formatDateRange(start, end)
        : (settings.emptyLabel || "All dates");
      picker.querySelectorAll("[data-range]").forEach(button => button.classList.toggle("active", button.dataset.range === preset));
    }

    function close() {
      picker.classList.remove("open");
      trigger.setAttribute("aria-expanded", "false");
    }

    return {
      apply,
      close,
      setValues,
      startInput,
      endInput,
      destroy: function () {
        document.removeEventListener("click", handleDocumentClick);
        close();
      }
    };
  }

  function getDateRanges() {
    const today = getLocalToday();
    const yesterday = addDays(today, -1);
    const thisWeek = addDays(today, today.getDay() === 0 ? -6 : 1 - today.getDay());
    const lastWeek = addDays(thisWeek, -7);
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    return {
      today: [toInputDate(today), toInputDate(today)],
      yesterday: [toInputDate(yesterday), toInputDate(yesterday)],
      yesterdayToday: [toInputDate(yesterday), toInputDate(today)],
      thisWeek: [toInputDate(thisWeek), toInputDate(today)],
      lastWeek: [toInputDate(lastWeek), toInputDate(addDays(lastWeek, 6))],
      thisMonth: [toInputDate(thisMonth), toInputDate(today)],
      lastMonth: [toInputDate(lastMonth), toInputDate(addDays(thisMonth, -1))],
      last7: [toInputDate(addDays(today, -6)), toInputDate(today)],
      last30: [toInputDate(addDays(today, -29)), toInputDate(today)]
    };
  }

  function getDefaultDateRange() {
    return getDateRanges().yesterdayToday;
  }

  function getLocalToday() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function addDays(date, amount) {
    const next = new Date(date);
    next.setDate(next.getDate() + amount);
    return next;
  }

  function toInputDate(value) {
    const date = parseLocalDate(value);
    if (!date) return "";
    return [
      String(date.getFullYear()).padStart(4, "0"),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function parseLocalDate(value) {
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) return null;
      return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const text = String(value || "");
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (dateOnly) {
      const year = Number(dateOnly[1]);
      const month = Number(dateOnly[2]) - 1;
      const day = Number(dateOnly[3]);
      const date = new Date(year, month, day);
      if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
      return date;
    }
    if (!text) return null;
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  function formatDate(value) {
    const date = parseLocalDate(value);
    if (!date) return "";
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }

  function formatDateRange(start, end) {
    return formatDate(start) + " - " + formatDate(end);
  }

  function injectStyles() {
    if (document.getElementById("report-date-range-picker-styles")) return;
    const style = document.createElement("style");
    style.id = "report-date-range-picker-styles";
    style.textContent = `
      .report-date-range-picker{position:relative!important}
      .report-date-range-picker .date-control{
        box-sizing:border-box!important;width:fit-content!important;min-width:0!important;max-width:100%!important;height:42px!important;border:1px solid #d8dde3!important;
        border-radius:8px!important;background:#fff!important;color:#20242a!important;display:inline-flex!important;
        align-items:center!important;justify-content:flex-start!important;gap:10px!important;padding:0 13px!important;
        position:relative!important;cursor:pointer!important;font-size:.9rem!important;font-weight:700!important;
        box-shadow:0 1px 2px rgba(17,24,39,.06)!important
      }
      .report-date-range-picker .date-control>span{
        min-width:0!important;display:inline-flex!important;align-items:center!important;gap:10px!important;white-space:nowrap!important
      }
      .report-date-range-picker .date-control [data-date-label]{
        display:inline!important;visibility:visible!important;opacity:1!important;min-width:0!important;max-width:100%!important
      }
      .report-date-range-picker .date-popover{
        box-sizing:border-box!important;width:min(460px,calc(100vw - 32px))!important;height:auto!important;max-width:none!important;
        min-width:min(420px,calc(100vw - 32px))!important;max-height:min(340px,calc(100vh - 110px))!important;
        position:absolute!important;top:calc(100% + 10px)!important;left:0!important;background:#fff!important;
        border:1px solid #dde1e6!important;border-radius:10px!important;box-shadow:0 18px 42px rgba(17,24,39,.16)!important;
        display:none!important;grid-template-columns:200px minmax(220px,1fr)!important;align-items:start!important;
        gap:0!important;padding:0!important;z-index:14001!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain!important
      }
      .report-date-range-picker.open .date-popover{display:grid!important}
      .report-date-range-picker .quick-ranges{
        box-sizing:border-box!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;
        align-content:start!important;align-self:start!important;gap:4px!important;padding:8px!important;overflow:visible!important;
        border-right:1px solid #edf0f3!important;background:#fafbfc!important
      }
      .report-date-range-picker .quick-range{
        min-width:0!important;min-height:30px!important;height:30px!important;padding:4px 6px!important;text-align:center!important;
        white-space:normal!important;border:1px solid #bfbfbf!important;border-radius:3px!important;background:#fff!important;color:#222!important;
        cursor:pointer!important;font:inherit!important;font-size:.76rem!important;font-weight:700!important
      }
      .report-date-range-picker .quick-range:hover,.report-date-range-picker .quick-range.active{
        border-color:#20242a!important;background:#20242a!important;color:#fff!important
      }
      .owner-page .po-page .report-date-range-picker .quick-range,
      .manager-page .po-page .report-date-range-picker .quick-range{
        font-size:.68rem!important;white-space:nowrap!important
      }
      .report-date-range-picker .manual-range{
        box-sizing:border-box!important;min-width:0!important;padding:8px 10px!important;display:grid!important;gap:6px!important;
        align-content:start!important;align-self:start!important;overflow:visible!important
      }
      .report-date-range-picker .manual-grid{grid-template-columns:1fr!important;gap:6px!important}
      .report-date-range-picker .manual-range .input-field{gap:3px!important}
      .report-date-range-picker .manual-range .input-field label{font-size:.72rem!important}
      .report-date-range-picker .manual-range .input-field input{
        box-sizing:border-box!important;width:100%!important;height:34px!important;border:1px solid #d8dde3!important;
        border-radius:8px!important;background:#fff!important;color:#20242a!important;padding:0 8px!important;
        outline:none!important;font:inherit!important;font-size:.78rem!important
      }
      .report-date-range-picker .manual-range .input-field input:focus{border-color:#20242a!important;box-shadow:0 0 0 3px rgba(32,36,42,.1)!important}
      .report-date-range-picker .date-actions{
        position:static!important;display:flex!important;justify-content:flex-end!important;gap:7px!important;margin-top:0!important;padding:0!important
      }
      .report-date-range-picker .date-actions button{
        position:static!important;flex:0 0 auto!important;width:auto!important;min-width:64px!important;height:30px!important;
        border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;
        cursor:pointer!important;padding:0 9px!important;font:inherit!important;font-size:.78rem!important;font-weight:800!important
      }
      .report-date-range-picker .date-actions .apply-date{border-color:#20242a!important;background:#20242a!important;color:#fff!important}
      .report-date-range-picker .filter-error{margin:0;color:#b42318;font-size:.7rem;font-weight:700}
      .report-date-range-picker .filter-error:empty{display:none!important}
      @media(min-width:961px){
        .owner-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .date-range:has(>.report-date-range-picker),
        .manager-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .date-range:has(>.report-date-range-picker),
        .owner-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker,
        .manager-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker{
          box-sizing:border-box!important;flex:0 0 auto!important;width:max-content!important;min-width:max-content!important;max-width:none!important
        }
        .owner-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control,
        .manager-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control,
        .owner-page .transfer-orders-page .report-date-range-picker>.date-range-button.date-control,
        .manager-page .transfer-orders-page .report-date-range-picker>.date-range-button.date-control{
          box-sizing:border-box!important;display:inline-flex!important;flex:0 0 auto!important;width:max-content!important;min-width:max-content!important;max-width:none!important;
          overflow:visible!important;height:42px!important;min-height:42px!important;
          border:1px solid #d8dde3!important;border-radius:8px!important;background:#fff!important;color:#20242a!important;
          display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;gap:10px!important;padding:0 8px!important;
          position:relative!important;cursor:pointer!important;font-family:Arial,Helvetica,sans-serif!important;font-size:.9rem!important;
          font-weight:700!important;line-height:1.45!important;box-shadow:0 1px 2px rgba(17,24,39,.06)!important
        }
        .owner-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control>span,
        .manager-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control>span{
          flex:0 0 auto!important;width:max-content!important;min-width:max-content!important;max-width:none!important;overflow:visible!important;
          text-overflow:clip!important;white-space:nowrap!important
        }
        .owner-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control>[data-date-label],
        .manager-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control>[data-date-label]{
          flex:0 0 auto!important;width:max-content!important;min-width:max-content!important;max-width:none!important;overflow:visible!important;
          text-overflow:clip!important;white-space:nowrap!important;color:inherit!important;font-family:inherit!important;
          font-size:inherit!important;font-weight:inherit!important;line-height:inherit!important
        }
        .owner-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control>svg,
        .manager-page :is(.po-page,.transfer-orders-page,.adjust-page,.suppliers-page,.history-page) .report-date-range-picker>.date-control>svg,
        .owner-page .transfer-orders-page .report-date-range-picker>.date-range-button.date-control>svg,
        .manager-page .transfer-orders-page .report-date-range-picker>.date-range-button.date-control>svg{
          box-sizing:border-box!important;width:18px!important;height:16px!important;flex:0 0 18px!important;fill:none!important;
          stroke:#e11d48!important;stroke-width:2px!important;stroke-linecap:round!important;stroke-linejoin:round!important
        }
      }
      @media(max-width:760px){
        .report-date-range-picker,.report-date-range-picker .date-control{width:100%!important;min-width:0!important}
        .report-date-range-picker .date-popover{
          left:0!important;width:min(460px,calc(100vw - 24px))!important;min-width:0!important;
          grid-template-columns:1fr!important;max-height:calc(100vh - 90px)!important
        }
        .report-date-range-picker .quick-ranges{border-right:0!important;border-bottom:1px solid #edf0f3!important}
        .report-date-range-picker .manual-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
      }
      @media(max-width:440px){
        .report-date-range-picker .date-popover{left:50%!important;transform:translateX(-50%)!important;width:calc(100vw - 20px)!important}
        .report-date-range-picker .quick-ranges{grid-template-columns:repeat(2,minmax(0,1fr))!important;padding:10px!important}
        .report-date-range-picker .manual-range{padding:11px!important}
        .report-date-range-picker .manual-grid{grid-template-columns:1fr!important}
        .report-date-range-picker .date-actions{justify-content:stretch!important}
        .report-date-range-picker .date-actions button{flex:1 1 0!important;min-width:0!important}
      }`;
    document.head.appendChild(style);
  }
})();
