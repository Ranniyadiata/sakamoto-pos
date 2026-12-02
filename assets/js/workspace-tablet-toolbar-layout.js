(function () {
  "use strict";

  const tabletQuery = window.matchMedia("(min-width: 761px) and (max-width: 1366px)");
  const landscapeTabletQuery = window.matchMedia("(min-width: 761px) and (max-width: 1366px) and (orientation: landscape)");
  const styleId = "workspace-tablet-toolbar-layout";
  const rowBreakClass = "tablet-profile-row-break";
  const savedStyles = new WeakMap();
  const touchedElements = new Set();
  let scheduled = false;

  const hostProperties = ["display", "flex-flow", "align-items", "justify-content", "column-gap", "row-gap", "width", "min-width", "max-width"];
  const groupProperties = ["display", "align-items", "justify-content", "flex", "flex-flow", "flex-wrap", "gap", "min-width", "order", "width"];
  const itemProperties = ["flex", "max-width", "min-width", "order", "width"];
  const buttonProperties = ["justify-content", "max-width", "min-width", "overflow", "padding-right", "text-overflow", "white-space", "width"];
  const toolbarGroupSelector = ":scope > .toolbar-group, :scope > .filter-row, :scope > .filter-group, :scope > .po-filters, :scope > .transfer-filters, :scope > .transfer-secondary-filters, :scope > .notification-history-filters";
  const desktopToolbarClass = "sakamoto-owner-desktop-profile-toolbar";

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

  function syncDesktopToolbarClass() {
    document.documentElement.classList.toggle(desktopToolbarClass, usesOwnerDesktopProfileToolbar());
  }

  function remember(element, properties) {
    if (!element) return;
    if (savedStyles.has(element)) {
      const values = savedStyles.get(element);
      properties.forEach(function (property) {
        if (Object.prototype.hasOwnProperty.call(values, property)) return;
        values[property] = {
          value: element.style.getPropertyValue(property),
          priority: element.style.getPropertyPriority(property)
        };
      });
      touchedElements.add(element);
      return;
    }
    const values = {};
    properties.forEach(function (property) {
      values[property] = {
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property)
      };
    });
    savedStyles.set(element, values);
    touchedElements.add(element);
  }

  function setImportant(element, property, value) {
    element.style.setProperty(property, value, "important");
  }

  function restoreElement(element) {
    const values = savedStyles.get(element);
    if (!element || !values) return;
    Object.keys(values).forEach(function (property) {
      const entry = values[property];
      if (entry.value) element.style.setProperty(property, entry.value, entry.priority);
      else element.style.removeProperty(property);
    });
    touchedElements.delete(element);
  }

  function clearTabletToolbarHost(host) {
    if (!host) return;
    host.querySelectorAll(":scope > .owner-profile-toolbar-break, :scope > .manager-profile-toolbar-break, :scope > ." + rowBreakClass).forEach(function (element) {
      element.remove();
    });
    restoreElement(host);
    host.querySelectorAll("*").forEach(restoreElement);
  }

  function fitSelectLabel(control) {
    if (!control || !control.classList || !control.classList.contains("system-select-control")) return;
    const button = control.querySelector(":scope > .system-select-button");
    if (!button) return;

    remember(control, itemProperties);
    remember(button, buttonProperties);

    setImportant(control, "flex", "0 0 auto");
    setImportant(control, "max-width", "100%");
    setImportant(control, "min-width", "max-content");
    setImportant(control, "width", "fit-content");
    setImportant(button, "justify-content", "flex-start");
    setImportant(button, "max-width", "100%");
    setImportant(button, "min-width", "0");
    setImportant(button, "overflow", "visible");
    setImportant(button, "padding-right", "24px");
    setImportant(button, "text-overflow", "clip");
    setImportant(button, "white-space", "nowrap");
    setImportant(button, "width", "max-content");
  }

  function installStyles() {
    const existing = document.getElementById(styleId);
    if (existing) return existing;
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      @media (min-width: 761px) and (max-width: 1366px) {
        .owner-page .owner-profile-toolbar-host,
        .manager-page .manager-profile-toolbar-host {
          box-sizing: border-box !important;
          column-gap: 12px !important;
          row-gap: 12px !important;
          width: 100% !important;
        }

        .owner-page .owner-profile-toolbar-host::after,
        .manager-page .manager-profile-toolbar-host::after {
          content: none !important;
          display: none !important;
        }

        .owner-page .owner-profile-toolbar-host > :is(.owner-notification-shell, .owner-user-card),
        .manager-page .manager-profile-toolbar-host > :is(.manager-notification-shell, .manager-user-card) {
          order: 1 !important;
        }

        .owner-page .owner-profile-toolbar-host > :not(.owner-notification-shell):not(.owner-user-card),
        .owner-page .owner-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) > *,
        .manager-page .manager-profile-toolbar-host > :not(.manager-notification-shell):not(.manager-user-card),
        .manager-page .manager-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) > * {
          flex: 0 0 auto !important;
          max-width: 100% !important;
          min-width: 0 !important;
          order: 2 !important;
          width: auto !important;
        }

        .manager-page .manager-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) {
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

        .owner-page .owner-profile-toolbar-host :is(.filter-control, .date-control, .date-range-button),
        .manager-page .manager-profile-toolbar-host :is(.filter-control, .date-control, .date-range-button) {
          box-sizing: border-box !important;
          height: 42px !important;
          min-height: 42px !important;
          min-width: max-content !important;
          width: fit-content !important;
        }

        .owner-page .owner-profile-toolbar-host .filter-control,
        .manager-page .manager-profile-toolbar-host .filter-control {
          max-width: min(360px, 100%) !important;
        }

        .owner-page .owner-profile-toolbar-host :is(.date-control, .date-range-button),
        .manager-page .manager-profile-toolbar-host :is(.date-control, .date-range-button) {
          max-width: min(300px, 100%) !important;
          min-width: 188px !important;
        }

        .owner-page .owner-profile-toolbar-host .filter-select,
        .manager-page .manager-profile-toolbar-host .filter-select {
          max-width: min(280px, 100%) !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .owner-profile-toolbar-host .system-select-button,
        .manager-page .manager-profile-toolbar-host .system-select-button {
          justify-content: flex-start !important;
          max-width: 100% !important;
          min-width: 0 !important;
          overflow: visible !important;
          padding-right: 24px !important;
          text-overflow: clip !important;
          white-space: nowrap !important;
          width: max-content !important;
        }

        .owner-page .owner-profile-toolbar-host :is(.date-range, .date-picker, .report-date-range-picker),
        .manager-page .manager-profile-toolbar-host :is(.date-range, .date-picker, .report-date-range-picker) {
          flex: 0 0 auto !important;
          max-width: 100% !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .owner-profile-toolbar-host .search-field,
        .manager-page .manager-profile-toolbar-host .search-field {
          flex: 0 1 280px !important;
          max-width: min(320px, 100%) !important;
          min-width: min(180px, 100%) !important;
          width: auto !important;
        }

        html.sakamoto-owner-desktop-profile-toolbar .owner-page .owner-profile-toolbar-host,
        html.sakamoto-owner-desktop-profile-toolbar .manager-page .manager-profile-toolbar-host {
          align-items: center !important;
          display: flex !important;
          flex-flow: row nowrap !important;
          justify-content: flex-start !important;
          width: 100% !important;
        }

        html.sakamoto-owner-desktop-profile-toolbar .owner-page .owner-profile-toolbar-host > :is(.owner-profile-toolbar-break, .tablet-profile-row-break),
        html.sakamoto-owner-desktop-profile-toolbar .manager-page .manager-profile-toolbar-host > :is(.manager-profile-toolbar-break, .tablet-profile-row-break) {
          display: none !important;
        }

        html.sakamoto-owner-desktop-profile-toolbar .owner-page .owner-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters),
        html.sakamoto-owner-desktop-profile-toolbar .manager-page .manager-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) {
          align-items: center !important;
          display: flex !important;
          flex: 1 1 auto !important;
          flex-wrap: nowrap !important;
          justify-content: flex-start !important;
          min-width: 0 !important;
          order: 0 !important;
          width: auto !important;
        }

        html.sakamoto-owner-desktop-profile-toolbar .owner-page .owner-profile-toolbar-host > :is(.owner-notification-shell, .owner-user-card),
        html.sakamoto-owner-desktop-profile-toolbar .manager-page .manager-profile-toolbar-host > :is(.manager-notification-shell, .manager-user-card) {
          flex: 0 0 auto !important;
          order: 0 !important;
        }

        html.sakamoto-owner-desktop-profile-toolbar .owner-page .owner-profile-toolbar-host > .owner-notification-shell,
        html.sakamoto-owner-desktop-profile-toolbar .manager-page .manager-profile-toolbar-host > .manager-notification-shell {
          margin-left: auto !important;
        }
      }

      @media (min-width: 761px) and (max-width: 1366px) and (orientation: portrait) {
        .manager-page .manager-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) {
          align-items: center !important;
          display: flex !important;
          flex: 1 0 100% !important;
          flex-wrap: wrap !important;
          gap: 8px !important;
          justify-content: flex-start !important;
          min-width: 0 !important;
          width: 100% !important;
        }

        .manager-page .manager-profile-toolbar-host > :is(.transfer-filters, .transfer-secondary-filters) {
          display: flex !important;
        }

        .manager-page .manager-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) > * {
          flex: 0 0 auto !important;
          max-width: 100% !important;
          min-width: max-content !important;
          width: auto !important;
        }

        .manager-page .manager-profile-toolbar-host :is(.filter-control, .date-control, .date-range-button) {
          flex: 0 0 auto !important;
          max-width: 100% !important;
          min-width: max-content !important;
          width: fit-content !important;
        }

        .manager-page .manager-profile-toolbar-host :is(.date-control, .date-range-button) {
          min-width: min(188px, 100%) !important;
        }

        .manager-page .manager-profile-toolbar-host .filter-select {
          max-width: none !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .manager-page .manager-profile-toolbar-host .system-select-button {
          justify-content: flex-start !important;
          max-width: 100% !important;
          min-width: 0 !important;
          overflow: visible !important;
          padding-right: 24px !important;
          text-overflow: clip !important;
          white-space: nowrap !important;
          width: max-content !important;
        }
      }

      @media (min-width: 761px) and (max-width: 1280px) and (orientation: landscape) {
        .owner-page .owner-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .notification-history-filters),
        .manager-page .manager-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .notification-history-filters) {
          align-items: center !important;
          display: flex !important;
          flex: 1 1 auto !important;
          flex-wrap: wrap !important;
          gap: 8px !important;
          justify-content: flex-start !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .owner-profile-toolbar-host > :is(.transfer-filters, .transfer-secondary-filters),
        .manager-page .manager-profile-toolbar-host > :is(.transfer-filters, .transfer-secondary-filters) {
          display: flex !important;
        }

        .owner-page .owner-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) > *,
        .manager-page .manager-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .transfer-filters, .transfer-secondary-filters, .notification-history-filters) > * {
          flex: 0 0 auto !important;
          min-width: max-content !important;
          max-width: 100% !important;
          width: auto !important;
        }

        .owner-page .owner-profile-toolbar-host :is(.filter-control, .date-control, .date-range-button),
        .manager-page .manager-profile-toolbar-host :is(.filter-control, .date-control, .date-range-button) {
          flex: 0 0 auto !important;
          min-width: max-content !important;
          max-width: 100% !important;
          width: fit-content !important;
        }

        .owner-page .owner-profile-toolbar-host :is(.filter-control, .date-range-button),
        .manager-page .manager-profile-toolbar-host :is(.filter-control, .date-range-button) {
          gap: 8px !important;
          padding-left: 10px !important;
          padding-right: 12px !important;
        }

        .owner-page .owner-profile-toolbar-host :is(.filter-control, .date-range-button) > svg,
        .manager-page .manager-profile-toolbar-host :is(.filter-control, .date-range-button) > svg {
          flex: 0 0 16px !important;
          height: 16px !important;
          width: 16px !important;
        }

        .owner-page .owner-profile-toolbar-host .filter-control,
        .manager-page .manager-profile-toolbar-host .filter-control {
          max-width: 100% !important;
        }

        .owner-page .owner-profile-toolbar-host .filter-select,
        .manager-page .manager-profile-toolbar-host .filter-select {
          max-width: none !important;
          min-width: 0 !important;
          width: auto !important;
        }

        .owner-page .owner-profile-toolbar-host .system-select-button,
        .manager-page .manager-profile-toolbar-host .system-select-button {
          justify-content: flex-start !important;
          max-width: 100% !important;
          min-width: 0 !important;
          overflow: visible !important;
          padding-right: 24px !important;
          text-overflow: clip !important;
          width: max-content !important;
        }
      }
    `;
    document.head.appendChild(style);
    return style;
  }

  function applyTabletLayout() {
    scheduled = false;
    syncDesktopToolbarClass();
    if (!tabletQuery.matches) {
      document.querySelectorAll("." + rowBreakClass).forEach(function (element) { element.remove(); });
      touchedElements.forEach(function (element) {
        restoreElement(element);
      });
      touchedElements.clear();
      return;
    }

    const layoutStyle = installStyles();
    if (layoutStyle && document.head.lastElementChild !== layoutStyle) document.head.appendChild(layoutStyle);

    document.querySelectorAll(".owner-page .owner-profile-toolbar-host, .manager-page .manager-profile-toolbar-host").forEach(function (host) {
      if (usesOwnerDesktopProfileToolbar() && host.matches(".owner-page .owner-profile-toolbar-host, .manager-page .manager-profile-toolbar-host")) {
        clearTabletToolbarHost(host);
        return;
      }

      remember(host, hostProperties);
      setImportant(host, "display", "flex");
      setImportant(host, "flex-flow", "row wrap");
      setImportant(host, "align-items", "flex-start");
      setImportant(host, "justify-content", "flex-start");
      setImportant(host, "column-gap", "12px");
      setImportant(host, "row-gap", "12px");
      setImportant(host, "width", "100%");
      setImportant(host, "min-width", "0");
      setImportant(host, "max-width", "100%");

      let rowBreak = host.querySelector(":scope > .owner-profile-toolbar-break, :scope > .manager-profile-toolbar-break, :scope > ." + rowBreakClass);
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
        remember(child, itemProperties);
        const isProfileControl = child.matches(".owner-notification-shell, .owner-user-card, .manager-notification-shell, .manager-user-card");
        setImportant(child, "order", isProfileControl ? "1" : "2");
        if (child.matches(".filter-control.system-select-control")) {
          fitSelectLabel(child);
        }
      });

      host.querySelectorAll(toolbarGroupSelector).forEach(function (group) {
        const isOwnerHost = host.matches(".owner-profile-toolbar-host");
        const isManagerHost = host.matches(".manager-profile-toolbar-host");
        const isRoleLandscape = (isOwnerHost || isManagerHost) && landscapeTabletQuery.matches;
        const isManagerPortrait = isManagerHost && !landscapeTabletQuery.matches;
        remember(group, groupProperties);
        if (isManagerHost || (isOwnerHost && isRoleLandscape)) {
          setImportant(group, "display", "flex");
          setImportant(group, "align-items", "center");
          setImportant(group, "justify-content", "flex-start");
          setImportant(group, "flex", isRoleLandscape ? "1 1 auto" : "1 0 100%");
          setImportant(group, "flex-flow", "row wrap");
          setImportant(group, "flex-wrap", "wrap");
          setImportant(group, "gap", (isRoleLandscape || isManagerPortrait) ? "8px" : "12px");
          setImportant(group, "min-width", "0");
          setImportant(group, "order", "2");
          setImportant(group, "width", isRoleLandscape ? "auto" : "100%");
        } else {
          setImportant(group, "display", "flex");
          setImportant(group, "align-items", "center");
          setImportant(group, "justify-content", "flex-start");
          setImportant(group, "flex", "1 1 auto");
          setImportant(group, "flex-flow", "row wrap");
          setImportant(group, "flex-wrap", "wrap");
          setImportant(group, "gap", "8px");
          setImportant(group, "min-width", "0");
          setImportant(group, "order", "2");
          setImportant(group, "width", "auto");
        }
        Array.from(group.children).forEach(function (child) {
          remember(child, itemProperties);
          setImportant(child, "flex", "0 0 auto");
          setImportant(child, "max-width", "100%");
          setImportant(child, "min-width", child.matches(".filter-control, .date-control, .date-range-button") ? "max-content" : "0");
          setImportant(child, "order", "2");
          setImportant(child, "width", "auto");
        });
        if (isRoleLandscape || isManagerPortrait) {
          group.querySelectorAll(":scope > :is(.filter-control, .date-control, .date-range-button, .date-range, .date-picker, .report-date-range-picker)").forEach(function (control) {
            remember(control, itemProperties);
            setImportant(control, "flex", "0 0 auto");
            setImportant(control, "max-width", "100%");
            setImportant(control, "min-width", "max-content");
            setImportant(control, "width", "fit-content");
            fitSelectLabel(control);
          });
        }
      });

      Array.from(host.children).forEach(function (wrapper) {
        if (wrapper === rowBreak || getComputedStyle(wrapper).display !== "contents") return;
        Array.from(wrapper.children).forEach(function (child) {
          remember(child, itemProperties);
          setImportant(child, "order", "2");
        });
      });
    });
  }

  function scheduleApply() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(applyTabletLayout);
  }

  installStyles();
  tabletQuery.addEventListener("change", scheduleApply);
  landscapeTabletQuery.addEventListener("change", scheduleApply);
  window.addEventListener("resize", scheduleApply, { passive: true });
  document.addEventListener("DOMContentLoaded", function () {
    scheduleApply();
    [100, 400, 1000].forEach(function (delay) { window.setTimeout(scheduleApply, delay); });
  });

  new MutationObserver(scheduleApply).observe(document.documentElement, { childList: true, subtree: true });
})();
