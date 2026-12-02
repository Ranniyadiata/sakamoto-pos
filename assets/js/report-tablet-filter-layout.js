(function () {
  "use strict";

  const styleId = "report-tablet-filter-layout";
  const rowBreakClass = "tablet-profile-row-break";
  const tabletQuery = window.matchMedia("(min-width: 761px) and (max-width: 1100px)");
  let scheduled = false;

  function installTabletFilterLayout() {
    const previous = document.getElementById(styleId);
    if (previous) previous.remove();

    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      @media (min-width: 761px) and (max-width: 1100px) {
        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host {
          align-items: flex-start !important;
          column-gap: 12px !important;
          display: flex !important;
          flex-wrap: wrap !important;
          row-gap: 12px !important;
          width: 100% !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host::after,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host::after {
          content: none !important;
          display: none !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > .owner-notification-shell,
        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > .owner-user-card,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .manager-notification-shell,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .manager-user-card {
          order: 1 !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > :is(.report-date-range-picker, .date-picker),
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > :is(.report-date-range-picker, .date-picker) {
          flex: 0 0 auto !important;
          max-width: 100% !important;
          min-width: 0 !important;
          order: 2 !important;
          width: auto !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > .filter-row,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .filter-row {
          display: contents !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > .filter-row > *,
        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > :is(.filter-control, .time-filter),
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .filter-row > *,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > :is(.filter-control, .time-filter) {
          flex: 0 0 auto !important;
          max-width: 100% !important;
          min-width: 112px !important;
          order: 2 !important;
          width: auto !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host .date-control,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .date-control {
          height: 42px !important;
          max-width: 100% !important;
          min-height: 42px !important;
          min-width: 188px !important;
          width: auto !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host .filter-control,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .filter-control {
          box-sizing: border-box !important;
          height: 42px !important;
          max-width: min(240px, 100%) !important;
          min-height: 42px !important;
          width: fit-content !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host .filter-select,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .filter-select {
          max-width: 190px !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host .system-select-button,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .system-select-button {
          max-width: 100% !important;
          min-width: 0 !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }
      }

      @media (min-width: 761px) and (max-width: 1280px) and (orientation: portrait) {
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .filter-row {
          align-items: center !important;
          display: flex !important;
          flex: 1 0 100% !important;
          flex-wrap: wrap !important;
          gap: 8px !important;
          justify-content: flex-start !important;
          min-width: 0 !important;
          order: 2 !important;
          width: 100% !important;
        }

        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > :is(.report-date-range-picker, .date-picker),
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .filter-row > *,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > :is(.filter-control, .time-filter) {
          flex: 0 1 auto !important;
          max-width: 100% !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host :is(.date-control, .filter-control) {
          box-sizing: border-box !important;
          flex: 0 1 auto !important;
          max-width: 100% !important;
          min-width: min(150px, 100%) !important;
          width: fit-content !important;
        }

        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .date-control {
          min-width: min(188px, 100%) !important;
        }

        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .filter-select {
          max-width: none !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .system-select-button {
          max-width: 100% !important;
          min-width: 0 !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }
      }

      @media (min-width: 761px) and (max-width: 1280px) and (orientation: landscape) {
        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host {
          align-items: flex-start !important;
          column-gap: 12px !important;
          display: flex !important;
          flex-wrap: wrap !important;
          row-gap: 12px !important;
          width: 100% !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > .filter-row,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .filter-row {
          align-items: center !important;
          display: contents !important;
          flex: 0 1 auto !important;
          min-width: 0 !important;
          max-width: none !important;
          order: 2 !important;
          width: auto !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > :is(.report-date-range-picker, .date-picker),
        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > .filter-row > *,
        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host > :is(.filter-control, .time-filter),
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > :is(.report-date-range-picker, .date-picker),
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > .filter-row > *,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host > :is(.filter-control, .time-filter) {
          flex: 0 0 auto !important;
          max-width: 100% !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host :is(.date-control, .filter-control),
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host :is(.date-control, .filter-control) {
          box-sizing: border-box !important;
          flex: 0 0 auto !important;
          min-width: max-content !important;
          max-width: 100% !important;
          width: max-content !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host .filter-select,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .filter-select {
          max-width: none !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .report-page .report-toolbar.owner-profile-toolbar-host .system-select-button,
        .manager-page .report-page .report-toolbar.manager-profile-toolbar-host .system-select-button {
          max-width: none !important;
          min-width: 0 !important;
          overflow: visible !important;
          text-overflow: clip !important;
          white-space: nowrap !important;
          width: max-content !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function setImportant(element, property, value) {
    element.style.setProperty(property, value, "important");
  }

  function enforceReceivingReportsOrder() {
    document.querySelectorAll(".owner-page .receiving-reports-page .receiving-reports-toolbar").forEach(function (host) {
      const datePicker = host.querySelector(":scope > .report-date-range-picker, :scope > .date-picker");
      if (datePicker) setImportant(datePicker, "order", "-100");
      Array.from(host.querySelectorAll(":scope > .receiving-reports-filter")).forEach(function (filter, index) {
        setImportant(filter, "order", String(-90 + index));
      });
      const notification = host.querySelector(":scope > .owner-notification-shell");
      const profile = host.querySelector(":scope > .owner-user-card");
      if (notification) setImportant(notification, "order", "100");
      if (profile) setImportant(profile, "order", "101");
    });
  }

  function enforceProfileRowBreak() {
    scheduled = false;
    if (!tabletQuery.matches) {
      document.querySelectorAll("." + rowBreakClass).forEach(function (element) { element.remove(); });
      document.querySelectorAll(".owner-page .report-page .report-toolbar.owner-profile-toolbar-host, .manager-page .report-page .report-toolbar.manager-profile-toolbar-host").forEach(function (host) {
        if (host.matches(".owner-page .sales-summary-live-page .sales-summary-toolbar")) {
          host.querySelectorAll(":scope > .date-picker, :scope > .report-date-range-picker, :scope > .filter-row > *, :scope > .filter-row > .time-filter > .filter-control").forEach(function (element) {
            ["flex", "max-width", "min-width", "order", "width"].forEach(function (property) {
              element.style.removeProperty(property);
            });
          });
        }
        Array.from(host.children).forEach(function (child) { child.style.removeProperty("order"); });
        host.querySelectorAll(":scope > .filter-row").forEach(function (filterRow) {
          filterRow.style.removeProperty("display");
          Array.from(filterRow.children).forEach(function (child) {
            child.style.removeProperty("flex");
            child.style.removeProperty("order");
          });
        });
      });
      enforceReceivingReportsOrder();
      return;
    }

    const ownerPriorityFilterTablet = window.matchMedia("(min-width: 768px) and (max-width: 991px)");

    document.querySelectorAll(".owner-page .report-page .report-toolbar.owner-profile-toolbar-host, .manager-page .report-page .report-toolbar.manager-profile-toolbar-host").forEach(function (host) {
      const isOwnerSalesSummaryToolbar = ownerPriorityFilterTablet.matches && host.matches(".owner-page .sales-summary-live-page .sales-summary-toolbar");
      const isOwnerReceiptsToolbar = ownerPriorityFilterTablet.matches && host.matches(".owner-page .receipts-live-page .receipts-toolbar");
      const isOwnerRedeemedItemsToolbar = ownerPriorityFilterTablet.matches && host.matches(".owner-page .redeemed-items-report .redeemed-items-toolbar, .owner-page .redeemed-items-report > .report-toolbar");
      const isOwnerReceivingReportsToolbar = host.matches(".owner-page .receiving-reports-page .receiving-reports-toolbar");
      const isOwnerPriorityToolbar = isOwnerSalesSummaryToolbar || isOwnerReceiptsToolbar || isOwnerRedeemedItemsToolbar || isOwnerReceivingReportsToolbar;
      let rowBreak = host.querySelector(":scope > .owner-profile-toolbar-break, :scope > .manager-profile-toolbar-break, :scope > ." + rowBreakClass);
      if (!isOwnerPriorityToolbar && host.matches(".owner-page .sales-summary-live-page .sales-summary-toolbar, .owner-page .receipts-live-page .receipts-toolbar, .owner-page .redeemed-items-report .redeemed-items-toolbar, .owner-page .redeemed-items-report > .report-toolbar")) {
        host.querySelectorAll(":scope > .date-picker, :scope > .report-date-range-picker, :scope > .filter-row > *, :scope > .filter-row > .time-filter > .filter-control").forEach(function (element) {
          ["flex", "max-width", "min-width", "order", "width"].forEach(function (property) {
            element.style.removeProperty(property);
          });
        });
      }
      if (isOwnerPriorityToolbar) {
        if (rowBreak) rowBreak.remove();
        Array.from(host.children).forEach(function (child) {
          if (child.matches(".date-picker, .report-date-range-picker")) {
            setImportant(child, "flex", "0 1 auto");
            setImportant(child, "max-width", "100%");
            setImportant(child, "order", "1");
            setImportant(child, "width", "auto");
          } else if (child.matches(".owner-notification-shell, .owner-user-card")) {
            setImportant(child, "order", "5");
          } else {
            setImportant(child, "order", "2");
          }
        });
        host.querySelectorAll(":scope > .filter-row").forEach(function (filterRow) {
          setImportant(filterRow, "display", "contents");
          Array.from(filterRow.children).forEach(function (child) {
            setImportant(child, "flex", "0 1 auto");
            setImportant(child, "max-width", "100%");
            setImportant(child, "min-width", "0");
            setImportant(child, "width", "auto");
            if (child.matches(".time-filter")) {
              setImportant(child, "order", "2");
              const trigger = child.querySelector(":scope > .filter-control");
              if (trigger) {
                setImportant(trigger, "flex", "0 1 auto");
                setImportant(trigger, "max-width", "100%");
                setImportant(trigger, "min-width", "0");
                setImportant(trigger, "width", "auto");
              }
            } else if (child.matches(".filter-control:has([data-employee-filter])")) {
              setImportant(child, "order", "4");
            } else {
              setImportant(child, "order", "3");
            }
          });
        });
        return;
      }
      if (!rowBreak) {
        rowBreak = document.createElement("span");
        rowBreak.className = rowBreakClass;
        rowBreak.setAttribute("aria-hidden", "true");
        host.appendChild(rowBreak);
      }
      if (host.lastElementChild !== rowBreak) host.appendChild(rowBreak);
      setImportant(rowBreak, "display", "block");
      setImportant(rowBreak, "flex", "0 0 100%");
      setImportant(rowBreak, "height", "0");
      setImportant(rowBreak, "margin", "0");
      setImportant(rowBreak, "order", "1");
      setImportant(rowBreak, "padding", "0");
      setImportant(rowBreak, "pointer-events", "none");

      Array.from(host.children).forEach(function (child) {
        if (child === rowBreak) return;
        const isProfileControl = child.matches(".owner-notification-shell, .owner-user-card, .manager-notification-shell, .manager-user-card");
        setImportant(child, "order", isProfileControl ? "1" : "2");
      });

      host.querySelectorAll(":scope > .filter-row").forEach(function (filterRow) {
        setImportant(filterRow, "display", "contents");
        Array.from(filterRow.children).forEach(function (child) {
          setImportant(child, "flex", "0 0 auto");
          setImportant(child, "order", "2");
        });
      });
    });
    enforceReceivingReportsOrder();
  }

  function scheduleEnforce() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(enforceProfileRowBreak);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      window.setTimeout(installTabletFilterLayout, 0);
      window.setTimeout(scheduleEnforce, 0);
      [100, 400, 1000].forEach(function (delay) { window.setTimeout(scheduleEnforce, delay); });
    });
  } else {
    window.setTimeout(installTabletFilterLayout, 0);
    window.setTimeout(scheduleEnforce, 0);
  }

  tabletQuery.addEventListener("change", scheduleEnforce);
  window.addEventListener("resize", scheduleEnforce, { passive: true });
  new MutationObserver(scheduleEnforce).observe(document.documentElement, { childList: true, subtree: true });
})();
