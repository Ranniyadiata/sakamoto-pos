(function () {
  const LOCK_STORAGE_KEY = "sakamotoCashierLock";
  const logoPath = "../../assets/images/cropped_circle_image.png";
  const state = {
    locked: false,
    overlay: null,
    clockTimer: null,
    mode: "locked",
    switchAction: "none",
    heldTransaction: null,
    historyGuarded: false,
    historyExitTarget: "",
    historyExitTimer: null,
    autoLockMinutes: 0,
    autoLockTimer: null,
    autoLockActivityBound: false
  };
  const callbacks = {
    hasActiveTransaction: null,
    getActiveTransaction: null,
    clearActiveTransaction: null
  };

  window.SakamotoCashierLock = {
    configure,
    lock,
    isLocked: function () {
      return state.locked;
    }
  };

  initialize();

  function initialize() {
    document.addEventListener("click", handleLockClick);
    document.addEventListener("keydown", handleLockedKeydown, true);
    document.addEventListener("focusin", handleLockedFocus, true);
    window.addEventListener("popstate", handleLockedHistory);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("sakamoto:session-locked", function () {
      activateLock({ skipServer: true, message: "Session is locked. Enter your password to continue." });
      redirectToServerLockDocument();
    });
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoStoresUpdatedAt") refreshLockBranchName();
      if (event.key !== LOCK_STORAGE_KEY) return;
      if (readLockState()) {
        activateLock({ skipServer: true });
        redirectToServerLockDocument();
      }
      else if (state.locked) releaseLock();
    });
    window.addEventListener("sakamoto:stores-changed", refreshLockBranchName);

    const bootstrap = readServerLockBootstrap();
    if (bootstrap.locked) {
      persistLockState(bootstrap.lockedAt);
      activateLock({ skipServer: true });
    } else if (readLockState() && hasAuthToken()) {
      activateLock({ skipServer: true });
    }
    loadAutoLockPreference();
  }

  function configure(options) {
    options = options || {};
    if (typeof options.hasActiveTransaction === "function") callbacks.hasActiveTransaction = options.hasActiveTransaction;
    if (typeof options.getActiveTransaction === "function") callbacks.getActiveTransaction = options.getActiveTransaction;
    if (typeof options.clearActiveTransaction === "function") callbacks.clearActiveTransaction = options.clearActiveTransaction;
    if (options.sessionTimeoutMinutes !== undefined) setAutoLockMinutes(options.sessionTimeoutMinutes);
  }

  function handleLockClick(event) {
    const button = event.target.closest("[data-lock-screen]");
    if (!button) return;
    event.preventDefault();
    closeProfileMenus();
    lock();
  }

  function lock() {
    persistActiveTransactionForReload();
    return activateLock({ skipServer: false });
  }

  async function activateLock(options) {
    options = options || {};
    if (state.locked) {
      showOverlay(options.message || "");
      return;
    }

    state.locked = true;
    persistLockState();
    resetAutoLockTimer();
    showOverlay(options.message || "");

    if (options.skipServer) return;
    if (!window.SakamotoApi || !window.SakamotoApi.lockCashierSession) {
      setMessage("Session is locked locally, but the server API is unavailable.", "danger");
      return;
    }
    try {
      const result = await window.SakamotoApi.lockCashierSession(lockContext());
      if (result && result.lockTime) persistLockState(result.lockTime);
      redirectToServerLockDocument();
    } catch (error) {
      setMessage(error.message || "Unable to record the lock on the server.", "danger");
    }
  }

  async function loadAutoLockPreference() {
    if (!window.SakamotoApi || !window.SakamotoApi.getSecuritySettingsForPOS) {
      setAutoLockMinutes(30);
      return;
    }
    try {
      const result = await window.SakamotoApi.getSecuritySettingsForPOS();
      setAutoLockMinutes(result.settings?.sessionTimeout || 30);
    } catch (error) {
      setAutoLockMinutes(30);
    }
  }

  function setAutoLockMinutes(value) {
    const minutes = Number(value);
    state.autoLockMinutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
    bindAutoLockActivity();
    resetAutoLockTimer();
  }

  function bindAutoLockActivity() {
    if (state.autoLockActivityBound) return;
    state.autoLockActivityBound = true;
    ["click", "keydown", "mousemove", "mousedown", "touchstart", "scroll"].forEach(function (eventName) {
      document.addEventListener(eventName, resetAutoLockTimer, { passive: true, capture: true });
    });
  }

  function resetAutoLockTimer() {
    window.clearTimeout(state.autoLockTimer);
    state.autoLockTimer = null;
    if (!state.autoLockMinutes || state.locked || !hasAuthToken()) return;
    state.autoLockTimer = window.setTimeout(function () {
      if (!state.locked && hasAuthToken()) lock();
    }, state.autoLockMinutes * 60 * 1000);
  }

  function currentBranchId(user) {
    const branchId = user && (user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id);
    return Number(branchId) > 0 ? Number(branchId) : null;
  }

  function plainObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function showOverlay(message) {
    const overlay = ensureOverlay();
    state.mode = "locked";
    state.switchAction = "none";
    state.heldTransaction = null;
    document.body.classList.add("cashier-locked");
    engageHistoryGuard();
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    renderLockedView();
    updateClock();
    window.clearInterval(state.clockTimer);
    state.clockTimer = window.setInterval(updateClock, 1000);
    if (message) setMessage(message, "muted");
    focusFirstLockField();
  }

  function ensureOverlay() {
    if (state.overlay) return state.overlay;
    const overlay = document.createElement("section");
    overlay.className = "cashier-lock-overlay";
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML =
      '<div class="cashier-lock-backdrop" aria-hidden="true"></div>' +
      '<div class="cashier-lock-card" role="document" data-lock-panel></div>';
    document.body.appendChild(overlay);
    state.overlay = overlay;
    return overlay;
  }

  function renderLockedView() {
    state.mode = "locked";
    const panel = lockPanel();
    panel.setAttribute("aria-labelledby", "cashier-lock-title");
    panel.innerHTML =
      '<header class="cashier-lock-header">' +
        '<img class="cashier-lock-logo" src="' + logoPath + '" alt="Branch logo">' +
        '<div class="cashier-lock-store">' +
          '<span>Branch</span>' +
          '<strong data-lock-store-name>Branch unavailable</strong>' +
        '</div>' +
        '<time class="cashier-lock-time" data-lock-time></time>' +
      '</header>' +
      '<div class="cashier-lock-view-heading">' +
        '<div class="cashier-lock-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24"><path d="M7 11V8a5 5 0 0 1 10 0v3"></path><path d="M5 11h14v10H5z"></path><path d="M12 15v3"></path></svg>' +
        '</div>' +
        '<div class="cashier-lock-copy"><h2 id="cashier-lock-title">Session Locked</h2></div>' +
      '</div>' +
      '<div class="cashier-lock-current-user">' +
        '<span>Current User</span>' +
        '<strong data-lock-cashier-name>Cashier</strong>' +
      '</div>' +
      '<form class="cashier-lock-form" data-lock-unlock-form>' +
        '<label class="cashier-lock-field" for="cashier-lock-password">' +
          '<span>Password</span>' +
          '<input id="cashier-lock-password" type="password" autocomplete="current-password" data-lock-password required>' +
        '</label>' +
        '<p class="cashier-lock-message" data-lock-message role="alert" hidden></p>' +
        '<button class="primary-button cashier-lock-full-button" type="submit" data-lock-unlock-submit>Unlock</button>' +
        '<div class="cashier-lock-divider"><span>OR</span></div>' +
        '<button class="ghost-button cashier-lock-full-button" type="button" data-lock-switch-toggle>Switch Account</button>' +
      '</form>';
    renderUserContext();
    updateClock();
    panel.querySelector("[data-lock-unlock-form]").addEventListener("submit", submitUnlock);
    panel.querySelector("[data-lock-switch-toggle]").addEventListener("click", beginSwitchAccount);
  }

  function renderTransactionWarning() {
    state.mode = "transaction";
    const panel = lockPanel();
    panel.setAttribute("aria-labelledby", "cashier-switch-warning-title");
    panel.innerHTML =
      '<div class="cashier-lock-view-heading">' +
        '<div class="cashier-switch-warning-icon" aria-hidden="true">!</div>' +
        '<h2 id="cashier-switch-warning-title">Active Transaction</h2>' +
      '</div>' +
      '<div class="cashier-switch-warning-copy">' +
        '<p>There is an active transaction in progress.</p>' +
        '<p>Switching accounts may interrupt the current transaction.</p>' +
      '</div>' +
      '<p class="cashier-lock-message" data-lock-message role="alert" hidden></p>' +
      '<div class="cashier-switch-decision-actions">' +
        '<button class="primary-button" type="button" data-switch-hold>Hold &amp; Switch</button>' +
        '<button class="danger-button" type="button" data-switch-discard>Switch Without Saving</button>' +
        '<button class="ghost-button" type="button" data-switch-decision-cancel>Cancel</button>' +
      '</div>';
    panel.querySelector("[data-switch-hold]").addEventListener("click", holdAndContinue);
    panel.querySelector("[data-switch-discard]").addEventListener("click", function () {
      state.switchAction = "discard";
      state.heldTransaction = null;
      clearCurrentTransaction();
      renderSwitchView();
      focusFirstLockField();
    });
    panel.querySelector("[data-switch-decision-cancel]").addEventListener("click", function () {
      state.switchAction = "none";
      state.heldTransaction = null;
      renderLockedView();
      focusFirstLockField();
    });
    panel.querySelector("[data-switch-hold]").focus();
  }

  function renderSwitchView() {
    state.mode = "switch";
    const panel = lockPanel();
    panel.setAttribute("aria-labelledby", "cashier-switch-title");
    panel.innerHTML =
      '<div class="cashier-lock-view-heading">' +
        '<div class="cashier-lock-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M19 8v6"></path><path d="M22 11h-6"></path></svg>' +
        '</div>' +
        '<h2 id="cashier-switch-title">Switch Account</h2>' +
      '</div>' +
      '<form class="cashier-lock-form cashier-switch-form" data-lock-switch-form>' +
        '<label class="cashier-lock-field" for="cashier-switch-username">' +
          '<span>Username or Email</span>' +
          '<input id="cashier-switch-username" type="text" autocomplete="username" data-switch-username required>' +
        '</label>' +
        '<label class="cashier-lock-field" for="cashier-switch-password">' +
          '<span>Password</span>' +
          '<input id="cashier-switch-password" type="password" autocomplete="current-password" data-switch-password required>' +
        '</label>' +
        '<p class="cashier-lock-message" data-lock-message role="alert" hidden></p>' +
        '<div class="cashier-lock-actions">' +
          '<button class="primary-button" type="submit" data-switch-submit>Sign In</button>' +
          '<button class="ghost-button" type="button" data-lock-switch-back>Back</button>' +
        '</div>' +
      '</form>';
    panel.querySelector("[data-lock-switch-form]").addEventListener("submit", submitSwitchAccount);
    panel.querySelector("[data-lock-switch-back]").addEventListener("click", function () {
      state.switchAction = "none";
      state.heldTransaction = null;
      renderLockedView();
      focusFirstLockField();
    });
  }

  async function holdAndContinue(event) {
    const button = event.currentTarget;
    const activeTransaction = getActiveTransaction();
    if (!activeTransaction) {
      setMessage("The active transaction could not be prepared for hold.", "danger");
      return;
    }
    if (!window.SakamotoApi || !window.SakamotoApi.holdCashierTransactionForSwitch) {
      setMessage("Hold transaction API is unavailable.", "danger");
      return;
    }

    const context = lockContext();
    setButtonBusy(button, true, "Holding...");
    try {
      const result = await window.SakamotoApi.holdCashierTransactionForSwitch({
        branchId: context.branchId,
        branchName: context.branchName,
        draft: activeTransaction.draft || activeTransaction
      });
      state.switchAction = "held";
      state.heldTransaction = result && result.holdTransaction || null;
      clearCurrentTransaction();
      renderSwitchView();
      focusFirstLockField();
    } catch (error) {
      setButtonBusy(button, false);
      setMessage(error.message || "Unable to hold the active transaction.", "danger");
    }
  }

  async function submitUnlock(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const passwordField = form.querySelector("[data-lock-password]");
    const button = form.querySelector("[data-lock-unlock-submit]");
    const password = passwordField ? passwordField.value : "";
    clearMessage();
    if (!password) {
      setMessage("Password is required.", "danger");
      passwordField.focus();
      return;
    }

    setButtonBusy(button, true, "Unlocking...");
    try {
      if (!window.SakamotoApi || !window.SakamotoApi.unlockCashierSession) throw new Error("Unlock API is unavailable.");
      const result = await window.SakamotoApi.unlockCashierSession({ password: password });
      passwordField.value = "";
      const returnTo = safeCashierPath(result && result.returnTo || serverReturnTo());
      clearLockState();
      if (!isServerRenderedLock()) releaseLock();
      navigateAfterLock(returnTo);
    } catch (error) {
      setMessage(error.message || "Unable to unlock this session.", "danger");
      passwordField.select();
      passwordField.focus();
    } finally {
      setButtonBusy(button, false);
    }
  }

  function beginSwitchAccount() {
    clearMessage();
    state.switchAction = "none";
    if (hasActiveTransaction()) {
      renderTransactionWarning();
      return;
    }
    renderSwitchView();
    focusFirstLockField();
  }

  async function submitSwitchAccount(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const usernameField = form.querySelector("[data-switch-username]");
    const passwordField = form.querySelector("[data-switch-password]");
    const button = form.querySelector("[data-switch-submit]");
    const username = usernameField.value.trim();
    const password = passwordField.value;
    const previousUser = readCurrentUser();

    clearMessage();
    if (!username || !password) {
      setMessage("Username or email and password are required.", "danger");
      (username ? passwordField : usernameField).focus();
      return;
    }

    const activeTransaction = getActiveTransaction();
    if (state.switchAction === "hold" && !activeTransaction) {
      setMessage("The active transaction could not be prepared for hold.", "danger");
      return;
    }

    const context = lockContext();
    const payload = {
      username: username,
      password: password,
      transactionAction: state.switchAction,
      branchId: context.branchId,
      branchName: context.branchName
    };
    if (state.switchAction === "hold") payload.holdDraft = activeTransaction.draft || activeTransaction;
    if (state.switchAction === "held") payload.holdTransaction = state.heldTransaction;

    setButtonBusy(button, true, "Signing In...");
    try {
      if (!window.SakamotoApi || !window.SakamotoApi.switchCashierAccount) {
        throw new Error("Switch account API is unavailable.");
      }
      const result = await window.SakamotoApi.switchCashierAccount(payload);
      clearPreviousCashierDraft(previousUser);
      if (typeof callbacks.clearActiveTransaction === "function") callbacks.clearActiveTransaction(previousUser);
      releaseLock();
      redirectForRole(result && result.user);
    } catch (error) {
      setMessage(error.message || "Unable to switch account.", "danger");
      passwordField.select();
      passwordField.focus();
    } finally {
      setButtonBusy(button, false);
    }
  }

  function releaseLock() {
    const overlay = state.overlay;
    state.locked = false;
    state.mode = "locked";
    state.switchAction = "none";
    state.heldTransaction = null;
    state.historyGuarded = false;
    window.clearInterval(state.clockTimer);
    state.clockTimer = null;
    clearLockState();
    document.body.classList.remove("cashier-locked");
    if (overlay) {
      overlay.hidden = true;
      overlay.setAttribute("aria-hidden", "true");
      lockPanel().innerHTML = "";
    }
    resetAutoLockTimer();
  }

  function renderUserContext() {
    const panel = lockPanel();
    const user = readCurrentUser();
    const cashierName = firstText(user.fullName, user.full_name, user.username, user.email, "Cashier");
    const storeNode = panel.querySelector("[data-lock-store-name]");
    const cashierNode = panel.querySelector("[data-lock-cashier-name]");
    if (storeNode) {
      storeNode.textContent = "Loading branch...";
      refreshLockBranchName();
    }
    if (cashierNode) cashierNode.textContent = cashierName;
  }

  async function refreshLockBranchName() {
    if (!state.overlay || state.overlay.hidden) return;
    const storeNode = state.overlay.querySelector("[data-lock-store-name]");
    if (!storeNode) return;
    const requestId = (Number(storeNode.dataset.branchNameRequest) || 0) + 1;
    storeNode.dataset.branchNameRequest = String(requestId);
    try {
      const user = readCurrentUser();
      const storeId = currentBranchId(user);
      if (!storeId) throw new Error("Unable to identify the current branch.");
      if (!window.SakamotoApi || !window.SakamotoApi.getStores) throw new Error("Current branch data is unavailable.");
      const result = await window.SakamotoApi.getStores();
      if (Number(storeNode.dataset.branchNameRequest) !== requestId) return;
      const stores = Array.isArray(result && result.stores) ? result.stores : [];
      const store = stores.find(function (candidate) {
        return Number(candidate && (candidate.id || candidate.storeId || candidate.store_id)) === storeId;
      });
      const name = firstText(store && store.name, store && store.branchName, store && store.branch_name);
      if (!name) throw new Error("Unable to load the current branch name.");
      storeNode.textContent = name;
    } catch (error) {
      if (Number(storeNode.dataset.branchNameRequest) !== requestId) return;
      storeNode.textContent = "Branch unavailable";
      console.error("Unable to refresh the cashier lock branch name.", error);
    }
  }

  function updateClock() {
    if (!state.overlay || state.overlay.hidden) return;
    const node = lockPanel().querySelector("[data-lock-time]");
    if (!node) return;
    const now = new Date();
    node.dateTime = now.toISOString();
    node.textContent = now.toLocaleString("en-PH", {
      weekday: "short",
      month: "short",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  function lockContext() {
    const user = readCurrentUser();
    const branchIds = user.accessibleBranches || user.accessible_branches || user.storeIds || user.store_ids || [];
    const branchNames = user.accessibleBranchNames || user.accessible_branch_names || user.storeNames || user.store_names || [];
    return {
      branchId: user.branchId || user.branch_id || user.storeId || user.store_id || (Array.isArray(branchIds) ? branchIds[0] : null) || null,
      branchName: user.branchName || user.branch_name || user.storeName || user.store_name || (Array.isArray(branchNames) ? branchNames[0] : null) || null,
      returnTo: currentCashierUrl()
    };
  }

  function hasActiveTransaction() {
    try {
      if (typeof callbacks.hasActiveTransaction === "function" && callbacks.hasActiveTransaction()) return true;
      return Boolean(getActiveTransaction());
    } catch (error) {
      return false;
    }
  }

  function getActiveTransaction() {
    try {
      if (typeof callbacks.getActiveTransaction === "function") {
        const active = callbacks.getActiveTransaction();
        if (active && active.draft && Array.isArray(active.draft.cart) && active.draft.cart.length) return active;
        if (active && Array.isArray(active.cart) && active.cart.length) return active;
      }
      const draft = readBranchdDraftTransaction();
      return draft ? { draft: draft } : null;
    } catch (error) {
      return null;
    }
  }

  function readBranchdDraftTransaction() {
    const user = readCurrentUser();
    const keys = [];
    if (user.id) keys.push("sakamotoCashierDraft:" + user.id);
    if (user.username) keys.push("sakamotoCashierDraft:" + user.username);
    keys.push("sakamotoCashierDraft:cashier");
    for (const key of Array.from(new Set(keys))) {
      const draft = JSON.parse(window.localStorage.getItem(key) || "null");
      if (draft && Array.isArray(draft.cart) && draft.cart.length) return draft;
    }
    return null;
  }

  function clearPreviousCashierDraft(user) {
    try {
      const keys = ["sakamotoCashierDraft:cashier"];
      if (user && user.id) keys.push("sakamotoCashierDraft:" + user.id);
      if (user && user.username) keys.push("sakamotoCashierDraft:" + user.username);
      Array.from(new Set(keys)).forEach(function (key) {
        window.localStorage.removeItem(key);
      });
    } catch (error) {}
  }

  function clearCurrentTransaction() {
    const previousUser = readCurrentUser();
    clearPreviousCashierDraft(previousUser);
    if (typeof callbacks.clearActiveTransaction === "function") callbacks.clearActiveTransaction(previousUser);
  }

  function persistActiveTransactionForReload() {
    try {
      const active = getActiveTransaction();
      const draft = active && (active.draft || active);
      if (!draft || !Array.isArray(draft.cart) || !draft.cart.length) return;
      const user = readCurrentUser();
      const identifier = user.id || user.username || "cashier";
      window.localStorage.setItem("sakamotoCashierDraft:" + identifier, JSON.stringify(draft));
    } catch (error) {}
  }

  function redirectToServerLockDocument() {
    if (isServerRenderedLock()) return;
    navigateAfterLock(currentCashierUrl());
  }

  function currentCashierUrl() {
    const current = window.location.pathname + window.location.search + window.location.hash;
    return current.startsWith("/views/cashier/") ? current : "/views/cashier/dashboard.html";
  }

  function redirectForRole(user) {
    const role = String(user && user.role || "").toLowerCase();
    const redirects = {
      owner: "/views/owner/reports/sales-summary.html",
      manager: "/views/manager/reports/Sales-summary.html",
      cashier: "/views/cashier/dashboard.html",
      customer: "/views/customer/dashboard.html"
    };
    navigateAfterLock(redirects[role] || "/views/auth/login.html");
  }

  function handleLockedKeydown(event) {
    if (!state.locked) return;
    const overlay = state.overlay;
    const insideOverlay = overlay && overlay.contains(event.target);
    if (event.key === "Tab") {
      trapTab(event);
      return;
    }
    if (insideOverlay) {
      const key = String(event.key || "").toLowerCase();
      const allowedTextShortcut = event.ctrlKey && ["a", "c", "v", "x"].includes(key);
      if (event.key === "Escape" || event.metaKey || event.altKey || (event.ctrlKey && !allowedTextShortcut)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    focusFirstLockField();
  }

  function handleLockedHistory(event) {
    if (state.historyExitTarget) {
      const target = state.historyExitTarget;
      state.historyExitTarget = "";
      window.clearTimeout(state.historyExitTimer);
      state.historyExitTimer = null;
      window.location.replace(target);
      return;
    }
    if (!state.locked) return;
    if (event && event.state && event.state.sakamotoLockSentinel) return;
    if (window.history && typeof window.history.forward === "function") {
      window.history.forward();
      return;
    }
    window.location.replace(serverReturnTo());
  }

  function handlePageShow() {
    if (isServerRenderedLock()) {
      verifyServerRenderedLock();
      return;
    }
    if (state.locked || readLockState()) activateLock({ skipServer: true });
  }

  function engageHistoryGuard() {
    if (state.historyGuarded || !window.history || !window.history.replaceState || !window.history.pushState) return;
    try {
      const currentState = window.history.state || {};
      if (currentState.sakamotoLockSentinel) {
        state.historyGuarded = true;
        return;
      }
      const lockUrl = serverReturnTo();
      if (!currentState.sakamotoLockBase) {
        window.history.replaceState(
          Object.assign({}, currentState, { sakamotoLockBase: true }),
          "",
          lockUrl
        );
      }
      window.history.pushState({ sakamotoLockSentinel: true }, "", lockUrl);
      state.historyGuarded = true;
    } catch (error) {}
  }

  function navigateAfterLock(target) {
    const destination = String(target || "/views/auth/login.html");
    const currentState = window.history && window.history.state || {};
    if (
      currentState.sakamotoLockSentinel &&
      window.history &&
      typeof window.history.back === "function"
    ) {
      state.historyExitTarget = destination;
      window.clearTimeout(state.historyExitTimer);
      state.historyExitTimer = window.setTimeout(function () {
        if (!state.historyExitTarget) return;
        const fallbackTarget = state.historyExitTarget;
        state.historyExitTarget = "";
        window.location.replace(fallbackTarget);
      }, 250);
      window.history.back();
      return;
    }
    window.location.replace(destination);
  }

  async function verifyServerRenderedLock() {
    try {
      const response = await fetch("/api/auth/session-status", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      const status = await response.json().catch(function () { return {}; });
      if (!status.authenticated) {
        window.location.replace("/views/auth/login.html");
        return;
      }
      if (!status.locked) {
        clearLockState();
        window.location.replace(serverReturnTo());
        return;
      }
      if (!state.locked) activateLock({ skipServer: true });
    } catch (error) {
      if (!state.locked) activateLock({ skipServer: true });
    }
  }

  function trapTab(event) {
    const overlay = state.overlay;
    if (!overlay || overlay.hidden) return;
    const focusable = Array.from(overlay.querySelectorAll("button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])"))
      .filter(function (node) { return !node.disabled && node.offsetParent !== null; });
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleLockedFocus(event) {
    if (!state.locked || !state.overlay || state.overlay.contains(event.target)) return;
    event.stopImmediatePropagation();
    focusFirstLockField();
  }

  function focusFirstLockField() {
    const panel = state.overlay && lockPanel();
    if (!panel || state.overlay.hidden) return;
    const target = panel.querySelector("input, button");
    if (target) window.setTimeout(function () { target.focus(); }, 0);
  }

  function setMessage(message, tone) {
    const node = state.overlay && lockPanel().querySelector("[data-lock-message]");
    if (!node) return;
    node.textContent = message || "";
    node.className = "cashier-lock-message " + (tone || "muted");
    node.hidden = !message;
  }

  function clearMessage() {
    if (!state.overlay) return;
    const node = lockPanel().querySelector("[data-lock-message]");
    if (!node) return;
    node.textContent = "";
    node.hidden = true;
  }

  function setButtonBusy(button, busy, label) {
    if (!button) return;
    if (busy) {
      button.dataset.originalText = button.textContent;
      button.textContent = label || "Working...";
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalText || button.textContent;
      button.disabled = false;
      delete button.dataset.originalText;
    }
  }

  function lockPanel() {
    return ensureOverlay().querySelector("[data-lock-panel]");
  }

  function persistLockState(lockTime) {
    try {
      const user = readCurrentUser();
      window.localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify({
        locked: true,
        lockTime: lockTime || new Date().toISOString(),
        userId: user.id || null
      }));
    } catch (error) {}
  }

  function readLockState() {
    try {
      const lockState = JSON.parse(window.localStorage.getItem(LOCK_STORAGE_KEY) || "null");
      return lockState && lockState.locked ? lockState : null;
    } catch (error) {
      return null;
    }
  }

  function clearLockState() {
    try {
      window.localStorage.removeItem(LOCK_STORAGE_KEY);
    } catch (error) {}
  }

  function hasAuthToken() {
    if (readServerLockBootstrap().locked) return true;
    try {
      return Boolean(window.localStorage.getItem("sakamotoAuthToken") || window.sessionStorage.getItem("sakamotoAuthToken"));
    } catch (error) {
      return false;
    }
  }

  function readCurrentUser() {
    const bootstrapUser = readServerLockBootstrap().user;
    if (bootstrapUser) return bootstrapUser;
    try {
      return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
    } catch (error) {
      return {};
    }
  }

  function readServerLockBootstrap() {
    const bootstrap = window.__SAKAMOTO_LOCK_BOOTSTRAP__;
    return bootstrap && typeof bootstrap === "object" ? bootstrap : {};
  }

  function isServerRenderedLock() {
    return Boolean(readServerLockBootstrap().serverRendered);
  }

  function serverReturnTo() {
    const returnTo = String(readServerLockBootstrap().returnTo || "");
    return safeCashierPath(returnTo);
  }

  function safeCashierPath(value) {
    const returnTo = String(value || "");
    return returnTo.startsWith("/views/cashier/") ? returnTo : "/views/cashier/dashboard.html";
  }

  function firstText() {
    for (const value of arguments) {
      const text = String(value || "").trim();
      if (text) return text;
    }
    return "";
  }

  function closeProfileMenus() {
    document.querySelectorAll("[data-profile-menu], [data-account-menu]").forEach(function (menu) {
      menu.hidden = true;
    });
    document.querySelectorAll("[data-profile-menu-trigger], [data-account-menu-trigger]").forEach(function (trigger) {
      trigger.setAttribute("aria-expanded", "false");
    });
  }
})();
