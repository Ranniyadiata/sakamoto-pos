(function () {
  if (window.SakamotoModalFocusManager) return;

  const modalRootSelector = [
    "[aria-modal='true']",
    ".modal-overlay",
    ".confirm-modal-backdrop",
    ".customer-modal-backdrop",
    ".store-modal-backdrop",
    ".employee-modal-backdrop",
    ".redeemable-modal-backdrop",
    ".customer-detail-backdrop",
    ".transfer-details-backdrop",
    ".transfer-action-dialog",
    ".adjustment-modal",
    ".receipt-detail-modal",
    ".void-detail-backdrop",
    ".count-modal-backdrop",
    ".save-confirmation-modal",
    ".add-item-duplicate-dialog",
    ".add-item-category-dialog",
    ".receive-overlay",
    ".supplier-notice-overlay",
    ".checkout-modal",
    ".receipt-modal",
    ".product-browser",
    ".gcash-reference-modal",
    ".manager-authorization-modal",
    ".reward-validation-modal",
    ".branch-switch-modal",
    ".cashier-lock-overlay",
    "[class*='modal-backdrop']",
    "[class*='-modal-backdrop']",
    "[class*='-details-backdrop']",
    "[class*='-action-dialog']"
  ].join(",");
  const focusableSelector = [
    "button:not([disabled])",
    "[href]",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
    "[contenteditable='true']"
  ].join(",");
  const modalState = new WeakMap();
  const originalSetAttribute = Element.prototype.setAttribute;
  const originalRemoveAttribute = Element.prototype.removeAttribute;
  let lastOutsideFocus = null;
  let restoreInProgress = false;
  const hiddenOnCloseSelector = [
    ".save-confirmation-modal",
    ".add-item-duplicate-dialog",
    ".add-item-category-dialog",
    ".transfer-action-dialog",
    ".count-modal-backdrop",
    ".checkout-modal",
    ".discount-selection-modal",
    ".gcash-reference-modal",
    ".receipt-modal",
    ".resume-held-modal",
    ".branch-switch-modal",
    ".cashier-lock-overlay",
    ".product-browser",
    "[data-delete-modal]",
    "[data-complete-modal]",
    "[data-regenerate-modal]",
    "[data-selection-warning-modal]",
    "[data-label-print-modal]",
    "[data-delete-barcode-modal]"
  ].join(",");
  const hiddenClassOnCloseSelector = [
    ".store-modal-backdrop",
    ".employee-modal-backdrop",
    ".customer-modal-backdrop",
    ".redeemable-modal-backdrop",
    ".customer-detail-backdrop"
  ].join(",");

  function closestModal(node) {
    return node && node.nodeType === 1 ? node.closest(modalRootSelector) : null;
  }

  function isModalRoot(node) {
    return node && node.nodeType === 1 && node.matches(modalRootSelector);
  }

  function activeElement() {
    try {
      return document.activeElement;
    } catch (error) {
      return null;
    }
  }

  function isFocusable(element) {
    if (!element || element.nodeType !== 1 || !element.isConnected || element.disabled) return false;
    if (element.getAttribute("aria-hidden") === "true") return false;
    if (element.closest("[hidden], [aria-hidden='true'], .hidden")) return false;
    const style = window.getComputedStyle ? window.getComputedStyle(element) : null;
    if (style && (style.display === "none" || style.visibility === "hidden")) return false;
    return element === document.body || element.getClientRects().length > 0;
  }

  function rememberOutsideElement(element) {
    if (isFocusable(element) && !closestModal(element)) lastOutsideFocus = element;
  }

  function stateFor(root) {
    let state = modalState.get(root);
    if (!state) {
      state = { opener: null, lastFocused: null };
      modalState.set(root, state);
    }
    return state;
  }

  function focusElement(element) {
    if (!element) return false;
    restoreInProgress = true;
    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      try {
        element.focus();
      } catch (ignored) {
        restoreInProgress = false;
        return false;
      }
    }
    restoreInProgress = false;
    return true;
  }

  function firstFocusableIn(root) {
    return Array.from(root.querySelectorAll(focusableSelector)).find(isFocusable) || null;
  }

  function safeFallback(root) {
    const state = stateFor(root);
    const candidates = [
      state.opener,
      lastOutsideFocus,
      document.querySelector(".owner-page button, .manager-page button, .cashier-main button, main button"),
      document.querySelector(".owner-page, .manager-page, .cashier-main, main, .cashier-shell"),
      document.body
    ];
    for (const candidate of candidates) {
      if (candidate && candidate !== root && !root.contains(candidate) && isFocusable(candidate)) return candidate;
    }
    if (!document.body.hasAttribute("tabindex")) document.body.setAttribute("tabindex", "-1");
    return document.body;
  }

  function visibleModalOutside(container) {
    return Array.from(document.querySelectorAll(modalRootSelector)).find(function (modal) {
      if (container.contains(modal)) return false;
      if (modal.hidden || modal.getAttribute("aria-hidden") === "true" || modal.classList.contains("hidden")) return false;
      const style = window.getComputedStyle ? window.getComputedStyle(modal) : null;
      if (style && (style.display === "none" || style.visibility === "hidden")) return false;
      return modal.getClientRects().length > 0;
    }) || null;
  }

  function isClosed(root) {
    return root.hidden || root.getAttribute("aria-hidden") === "true" || root.classList.contains("hidden");
  }

  function isVisibleModal(root) {
    if (!isModalRoot(root) || isClosed(root)) return false;
    const style = window.getComputedStyle ? window.getComputedStyle(root) : null;
    if (style && (style.display === "none" || style.visibility === "hidden")) return false;
    return root.getClientRects().length > 0;
  }

  function anyVisibleModalExcept(root) {
    return Array.from(document.querySelectorAll(modalRootSelector)).some(function (modal) {
      return modal !== root && isVisibleModal(modal);
    });
  }

  function topVisibleModal() {
    const modals = Array.from(document.querySelectorAll(modalRootSelector)).filter(isVisibleModal);
    return modals[modals.length - 1] || null;
  }

  function moveFocusOut(root) {
    if (!isModalRoot(root) || restoreInProgress) return;
    const active = activeElement();
    if (active && root.contains(active)) focusElement(safeFallback(root));
  }

  function moveFocusBeforeAriaHidden(container) {
    const active = activeElement();
    if (!active || !container.contains(active)) return;
    if (isModalRoot(container)) {
      moveFocusOut(container);
      return;
    }
    const modal = visibleModalOutside(container);
    if (modal && focusElement(firstFocusableIn(modal) || modal)) return;
    const fallback = document.querySelector(".owner-page, .manager-page, .cashier-main, main, .cashier-shell") || document.body;
    if (!fallback.hasAttribute("tabindex")) fallback.setAttribute("tabindex", "-1");
    focusElement(fallback);
  }

  function rememberModalOpen(root) {
    if (!isModalRoot(root)) return;
    const state = stateFor(root);
    if (!state.opener && isFocusable(lastOutsideFocus)) state.opener = lastOutsideFocus;
    if ("inert" in root) root.inert = false;
  }

  function syncModalState(root) {
    if (!isModalRoot(root)) return;
    if (isClosed(root)) {
      moveFocusOut(root);
      if ("inert" in root) root.inert = true;
    } else {
      rememberModalOpen(root);
    }
  }

  function closeModal(root) {
    if (!isModalRoot(root)) return;
    moveFocusOut(root);
    root.classList.remove("open", "visible", "is-open", "active");
    if (root.matches(hiddenOnCloseSelector)) {
      if ("hidden" in root) root.hidden = true;
    } else if (root.matches(hiddenClassOnCloseSelector)) {
      root.classList.add("hidden");
    }
    if ("inert" in root) root.inert = true;
    originalSetAttribute.call(root, "aria-hidden", "true");
    window.setTimeout(function () {
      if (!anyVisibleModalExcept(root)) document.body.classList.remove("modal-open", "cashier-profile-modal-open", "adjustment-modal-open");
    }, 0);
  }

  Element.prototype.setAttribute = function (name, value) {
    const normalizedName = String(name).toLowerCase();
    const normalizedValue = String(value).toLowerCase();
    if (normalizedName === "aria-hidden" && normalizedValue === "true") moveFocusBeforeAriaHidden(this);
    const result = originalSetAttribute.apply(this, arguments);
    if (normalizedName === "aria-hidden" && isModalRoot(this)) syncModalState(this);
    return result;
  };

  Element.prototype.removeAttribute = function (name) {
    const normalizedName = String(name).toLowerCase();
    const result = originalRemoveAttribute.apply(this, arguments);
    if ((normalizedName === "aria-hidden" || normalizedName === "hidden") && isModalRoot(this)) syncModalState(this);
    return result;
  };

  document.addEventListener("pointerdown", function (event) {
    const target = event.target && event.target.nodeType === 1 ? event.target : null;
    if (!target) return;
    if (closestModal(target)) stateFor(closestModal(target)).lastFocused = target;
    else rememberOutsideElement(target);
  }, true);

  document.addEventListener("click", function (event) {
    const target = event.target && event.target.nodeType === 1 ? event.target : null;
    if (!target) return;
    const closeControl = target.closest("[data-modal-close], [data-close-modal], [data-cancel-modal], .modal-close, .close-modal, .cancel-button, .secondary-button[data-dismiss]");
    if (closeControl) {
      const modal = closestModal(closeControl);
      if (modal) closeModal(modal);
      return;
    }
    const modal = isModalRoot(target) ? target : null;
    if (modal && event.target === modal) closeModal(modal);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const modal = topVisibleModal();
    if (!modal) return;
    event.preventDefault();
    closeModal(modal);
  });

  document.addEventListener("focusin", function (event) {
    const target = event.target && event.target.nodeType === 1 ? event.target : null;
    if (!target) return;
    if (closestModal(target)) stateFor(closestModal(target)).lastFocused = target;
    else rememberOutsideElement(target);
  }, true);

  function startObserver() {
    if (!document.body) return;
    new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        if (isModalRoot(mutation.target)) syncModalState(mutation.target);
      });
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "style", "aria-hidden"]
    });
    document.querySelectorAll(modalRootSelector).forEach(syncModalState);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startObserver, { once: true });
  } else {
    startObserver();
  }

  window.SakamotoModalFocusManager = {
    rememberOpener: rememberOutsideElement,
    beforeHide: moveFocusOut,
    close: closeModal,
    sync: syncModalState,
    selector: modalRootSelector
  };
})();
