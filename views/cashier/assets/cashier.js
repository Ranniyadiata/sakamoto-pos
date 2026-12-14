(function () {
  const apiBase = resolveApiBase();

  window.SakamotoCashierAccount = {
    refresh: refreshAccountMenus
  };
  initializeAccountMenus();

  function resolveApiBase() {
    if (window.location.protocol === "file:") return "";
    const hostname = String(window.location.hostname || "");
    const port = String(window.location.port || "");
    const apachePort = !port || port === "80" || port === "8080";
    if (apachePort && /\/capstone\//i.test(window.location.pathname)) {
      const host = backendHost(hostname);
      return host ? window.location.protocol + "//" + host + ":3000" : "";
    }
    return "";
  }

  function backendHost(hostname) {
    return hostname.includes(":") && hostname.charAt(0) !== "[" ? "[" + hostname + "]" : hostname;
  }

  const links = [
    {
      label: "Dashboard",
      href: "dashboard.html",
      icon: '<svg viewBox="0 0 24 24"><path d="M4 4h7v7H4z"></path><path d="M13 4h7v7h-7z"></path><path d="M4 13h7v7H4z"></path><path d="M13 13h7v7h-7z"></path></svg>'
    },
    {
      label: "Receipts & Refunds",
      href: "receipts.html",
      icon: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-2-1-2 1-2-1-2 1-2-1-2 1V3z"></path><path d="M9 8h6"></path><path d="M9 12h6"></path><path d="M9 16h4"></path></svg>'
    },
    {
      label: "Held Orders",
      href: "held-orders.html",
      icon: '<svg viewBox="0 0 24 24"><path d="M6 4h12v16H6z"></path><path d="M9 8h6"></path><path d="M9 12h6"></path><path d="M9 16h4"></path></svg>'
    },
    {
      label: "Customer Lookup",
      href: "customers.html",
      icon: '<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>'
    }
  ];

  const currentFile = window.location.pathname.split("/").pop().toLowerCase();
  const user = readUser();
  const mount = document.querySelector("[data-cashier-layout]");
  const currentBranchNameRequests = new WeakMap();
  let logoutTrigger = null;

  if (!mount) return;

  mount.outerHTML = [
    '<aside class="cashier-sidebar">',
    '  <div class="cashier-sidebar-header">',
    '    <a class="cashier-brand" href="dashboard.html">',
    '      <img src="../../assets/images/cropped_circle_image.png" alt="Sakamoto logo">',
    '      <span class="cashier-brand-copy"><strong>Sakamoto POS</strong><span>Cashier Workspace</span></span>',
    '    </a>',
    '    <button class="cashier-menu-button" type="button" aria-label="Toggle sidebar navigation" aria-expanded="true"><span></span><span></span><span></span></button>',
    '  </div>',
    '  <nav class="cashier-nav" aria-label="Cashier navigation">',
    links.map(function (link) {
      const active = currentFile === link.href.toLowerCase() ? " active" : "";
      return '<a class="cashier-nav-link' + active + '" href="' + link.href + '"><span class="cashier-icon">' + link.icon + '</span><span>' + link.label + '</span></a>';
    }).join(""),
    '  </nav>',
    '  <div class="cashier-sidebar-footer">',
    '    <button class="logout-button" type="button" data-cashier-logout>',
    '      <span class="cashier-icon"><svg viewBox="0 0 24 24"><path d="M10 5H5v14h5"></path><path d="M14 8l4 4-4 4"></path><path d="M18 12H9"></path></svg></span>',
    '      Logout',
    '    </button>',
    '  </div>',
    '</aside>'
  ].join("");

  const shell = document.querySelector(".cashier-shell");
  const menuButton = document.querySelector(".cashier-menu-button");

  if (shell && menuButton) {
    menuButton.addEventListener("click", function () {
      const collapsed = shell.classList.toggle("sidebar-collapsed");
      menuButton.setAttribute("aria-expanded", String(!collapsed));
    });
  }

  const sidebarLogout = document.querySelector("[data-cashier-logout]");
  if (sidebarLogout) sidebarLogout.addEventListener("click", confirmAndLogout);

  labelResponsiveTables(document);
  new MutationObserver(function (mutations) {
    if (mutations.some(function (mutation) { return mutation.addedNodes.length; })) {
      labelResponsiveTables(document);
    }
  }).observe(document.body, { childList: true, subtree: true });
  mountFloatingAiChatbot();

  function readUser() {
    try {
      return JSON.parse(localStorage.getItem("sakamotoUser") || sessionStorage.getItem("sakamotoUser")) || {};
    } catch (error) {
      return {};
    }
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      }[char];
    });
  }

  function initializeAccountMenus() {
    const mounts = Array.from(document.querySelectorAll("[data-cashier-account-menu]"));
    if (!mounts.length) return;

    mounts.forEach(function (accountMount, index) {
      const menuId = "cashier-account-menu-" + (index + 1);
      accountMount.innerHTML = accountMenuMarkup(menuId);
      renderAccountContext(accountMount);
      refreshBranchAccess(accountMount);
      refreshCurrentBranchName(accountMount);

      const trigger = accountMount.querySelector("[data-account-menu-trigger]");
      const menu = accountMount.querySelector("[data-account-menu]");
      const logout = accountMount.querySelector("[data-account-logout]");
      const shiftSummary = accountMount.querySelector("[data-shift-summary]");
      const profileSettings = accountMount.querySelector("[data-profile-settings]");

      trigger.addEventListener("click", function (event) {
        event.stopPropagation();
        toggleAccountMenu(accountMount);
      });
      trigger.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        openAccountMenu(accountMount, true);
      });
      menu.addEventListener("keydown", function (event) {
        handleAccountMenuKeydown(event, accountMount);
      });
      menu.addEventListener("click", function (event) {
        if (event.target.closest("[role='menuitem']")) closeAccountMenu(accountMount, false);
      });
      accountMount.addEventListener("focusout", function () {
        window.setTimeout(function () {
          if (!accountMount.contains(document.activeElement)) closeAccountMenu(accountMount, false);
        }, 0);
      });
      if (shiftSummary) {
        shiftSummary.addEventListener("click", function () {
          closeAccountMenu(accountMount, false);
          window.location.href = "shift-summary.html";
        });
      }
      if (profileSettings) {
        profileSettings.addEventListener("click", function () {
          closeAccountMenu(accountMount, false);
          openProfileSettingsModal();
        });
      }
      logout.addEventListener("click", confirmAndLogout);
    });

    document.addEventListener("click", function (event) {
      if (event.target.closest("[data-cashier-account-menu]")) return;
      closeAllAccountMenus(false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeAllAccountMenus(true);
        closeProfileSettingsModal();
      }
    });
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoUser") refreshAccountMenus();
      if (event.key === "sakamotoUser" || event.key === "sakamotoStoresUpdatedAt") refreshAccountBranchData();
    });
    window.addEventListener("sakamoto:stores-changed", refreshAccountBranchData);
  }

  function refreshAccountMenus() {
    document.querySelectorAll("[data-cashier-account-menu]").forEach(renderAccountContext);
  }

  function refreshAccountBranchData() {
    document.querySelectorAll("[data-cashier-account-menu]").forEach(function (accountMount) {
      refreshBranchAccess(accountMount);
      refreshCurrentBranchName(accountMount);
    });
  }

  async function refreshBranchAccess(accountMount) {
    const requestId = (Number(accountMount.dataset.branchRefreshRequest) || 0) + 1;
    accountMount.dataset.branchRefreshRequest = String(requestId);
    if (!window.SakamotoApi || !window.SakamotoApi.getCashierBranches) {
      return;
    }
    try {
      const result = await window.SakamotoApi.getCashierBranches();
      if (Number(accountMount.dataset.branchRefreshRequest) !== requestId) return;
      const user = result && result.user ? result.user : readUser();
      writeUser(result && result.user ? result.user : mergeBranchAccess(user, result || {}));
      renderAccountContext(accountMount);
      refreshCurrentBranchName(accountMount);
    } catch (error) {
      if (Number(accountMount.dataset.branchRefreshRequest) !== requestId) return;
      console.error("Unable to refresh cashier branch access.", error);
    }
  }

  async function refreshCurrentBranchName(accountMount) {
    const user = readUser();
    const storeId = Number(user.activeBranchId || user.active_branch_id || user.branchId || user.branch_id || user.storeId || user.store_id || 0);
    const existingRequest = currentBranchNameRequests.get(accountMount);
    if (existingRequest && existingRequest.storeId === storeId) return existingRequest.promise;

    const requestId = (Number(accountMount.dataset.currentBranchNameRequest) || 0) + 1;
    accountMount.dataset.currentBranchNameRequest = String(requestId);
    const request = (async function () {
      try {
        if (!window.SakamotoApi || !window.SakamotoApi.getStores) throw new Error("Current branch data is unavailable.");
        if (!storeId) throw new Error("Unable to identify the selected current branch.");
        const result = await window.SakamotoApi.getStores();
        if (Number(accountMount.dataset.currentBranchNameRequest) !== requestId) return;
        const branches = Array.isArray(result && result.stores) ? result.stores : [];
        const currentBranch = branches.find(function (branch) {
          return Number(branch && (branch.id || branch.storeId || branch.store_id)) === storeId;
        });
        const name = firstText(currentBranch && currentBranch.name, currentBranch && currentBranch.branchName, currentBranch && currentBranch.branch_name);
        const knownName = firstText(name, user.activeBranchName, user.active_branch_name, user.branchName, user.branch_name, user.storeName, user.store_name);
        if (!knownName) throw new Error("Unable to load the selected current branch.");
        setAccountBranchName(accountMount, knownName);
        renderAccountContext(accountMount);
      } catch (error) {
        if (Number(accountMount.dataset.currentBranchNameRequest) !== requestId) return;
        const knownName = firstText(
          accountMount.dataset.authoritativeBranchName,
          user.activeBranchName,
          user.active_branch_name,
          user.branchName,
          user.branch_name,
          user.storeName,
          user.store_name
        );
        if (knownName) {
          setAccountBranchName(accountMount, knownName);
        } else {
          setAccountBranchName(accountMount, "Unable to load branch");
        }
        console.error("Unable to refresh the current cashier branch.", error);
      }
    })();
    currentBranchNameRequests.set(accountMount, { storeId, promise: request });
    try {
      await request;
    } finally {
      const currentRequest = currentBranchNameRequests.get(accountMount);
      if (currentRequest && currentRequest.promise === request) {
        currentBranchNameRequests.delete(accountMount);
      }
    }
  }

  function setAccountBranchName(accountMount, name) {
    if (!accountMount) return;
    accountMount.dataset.authoritativeBranchName = name;
    const branchTrigger = accountMount.querySelector("[data-account-branch-trigger]");
    if (branchTrigger) branchTrigger.textContent = formatBranchLabel(name);
  }

  function accountMenuMarkup(menuId) {
    return [
      '<div class="account-menu-wrap">',
      '  <button class="account-menu-trigger" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="' + menuId + '" data-account-menu-trigger>',
      '    <span class="account-menu-trigger-icon" aria-hidden="true">&#128205;</span>',
      '    <span class="account-menu-trigger-branch" data-active-branch-name data-account-branch-trigger>Assigned Branch</span>',
      '    <span class="account-menu-caret" aria-hidden="true">&#9662;</span>',
      '  </button>',
      '  <div class="account-dropdown" id="' + menuId + '" role="menu" aria-label="Cashier menu" data-account-menu hidden>',
      '    <div class="account-summary" role="presentation">',
      '      <strong data-account-user>Cashier</strong>',
      '      <small data-account-role>Cashier</small>',
      '    </div>',
      '    <div class="account-menu-separator" role="separator"></div>',
      '    <button class="account-menu-item" type="button" role="menuitem" data-profile-settings>',
      '      <span>Profile Settings</span>',
      '    </button>',
      '    <a class="account-menu-item" href="receipts.html" role="menuitem">',
      '      <span>Receipts &amp; Refunds</span>',
      '    </a>',
      '    <a class="account-menu-item" href="held-orders.html" role="menuitem">',
      '      <span>Hold Transactions</span>',
      '    </a>',
      '    <button class="account-menu-item" type="button" role="menuitem" data-shift-summary>',
      '      <span>Shift Summary</span>',
      '    </button>',
      '    <a class="account-menu-item" href="branch-stock.html" role="menuitem">',
      '      <span>Other Branch Stock</span>',
      '    </a>',
      '    <div class="account-menu-separator" role="separator" data-switch-branch-separator hidden></div>',
      '    <button class="account-menu-item" type="button" role="menuitem" data-change-branch hidden>',
      '      <span>Switch Branch</span>',
      '    </button>',
      '    <div class="account-menu-separator" role="separator"></div>',
      '    <button class="account-menu-item" type="button" role="menuitem" data-lock-screen>',
      '      <span>Lock Screen</span>',
      '    </button>',
      '    <button class="account-menu-item account-menu-logout" type="button" role="menuitem" data-account-logout>',
      '      <span>Logout</span>',
      '    </button>',
      '  </div>',
      '</div>'
    ].join("");
  }

  function renderAccountContext(accountMount) {
    const currentUser = readUser();
    const userName = firstText(
      currentUser.fullName,
      currentUser.full_name,
      currentUser.name,
      currentUser.username,
      currentUser.email,
      "Cashier"
    );
    const role = formatUserRole(currentUser.role || currentUser.userRole || currentUser.user_role || "cashier");
    const branch = firstText(accountMount.dataset.authoritativeBranchName, "Loading branch...");
    const userNode = accountMount.querySelector("[data-account-user]");
    const roleNode = accountMount.querySelector("[data-account-role]");
    const branchTrigger = accountMount.querySelector("[data-account-branch-trigger]");
    const switchBranch = accountMount.querySelector("[data-change-branch]");
    const switchSeparator = accountMount.querySelector("[data-switch-branch-separator]");
    const hasMultipleBranches = assignedBranches(currentUser).length > 1;
    const branchLabel = formatBranchLabel(branch);
    if (userNode) userNode.textContent = userName;
    if (roleNode) roleNode.textContent = role;
    if (branchTrigger) branchTrigger.textContent = branchLabel;
    if (switchBranch) switchBranch.hidden = !hasMultipleBranches;
    if (switchSeparator) switchSeparator.hidden = !hasMultipleBranches;
  }

  async function openProfileSettingsModal() {
    let modal = document.querySelector("[data-cashier-profile-modal]");
    if (!modal) {
      modal = document.createElement("section");
      modal.className = "cashier-profile-modal";
      modal.setAttribute("data-cashier-profile-modal", "");
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-labelledby", "cashier-profile-title");
      modal.innerHTML = [
        '<div class="cashier-profile-backdrop" data-profile-close></div>',
        '<form class="cashier-profile-card" data-profile-form autocomplete="off">',
        '  <div class="cashier-profile-header">',
        '    <div><h2 id="cashier-profile-title">Profile Settings</h2><p>Update your account information.</p></div>',
        '    <button type="button" data-profile-close aria-label="Close profile settings">&times;</button>',
        '  </div>',
        '  <div class="cashier-profile-fields">',
        '    <label><span>Full Name</span><input type="text" autocomplete="off" data-profile-name required></label>',
        '    <label><span>Email Address</span><input type="email" autocomplete="off" data-profile-email required></label>',
        '  </div>',
        '  <div class="cashier-profile-password">',
        '    <h3>Change Password</h3>',
        '    <p>Leave these fields blank if you do not want to change your password.</p>',
        '    <label><span>Current Password</span><input type="password" autocomplete="current-password" data-profile-current-password></label>',
        '    <label><span>New Password</span><input type="password" autocomplete="new-password" data-profile-new-password></label>',
        '    <label><span>Confirm New Password</span><input type="password" autocomplete="new-password" data-profile-confirm-password></label>',
        '  </div>',
        '  <p class="cashier-profile-message" data-profile-message hidden></p>',
        '  <div class="cashier-profile-actions">',
        '    <button class="secondary-button" type="button" data-profile-close>Cancel</button>',
        '    <button class="primary-button" type="submit" data-profile-save><span data-profile-save-label>Save Changes</span><span class="cashier-profile-spinner" aria-hidden="true"></span></button>',
        '  </div>',
        '</form>'
      ].join("");
      document.body.appendChild(modal);
      modal.querySelectorAll("[data-profile-close]").forEach(function (button) {
        button.addEventListener("click", closeProfileSettingsModal);
      });
      modal.querySelector("[data-profile-form]").addEventListener("submit", saveProfileSettings);
    }

    modal.querySelector("[data-profile-name]").value = "";
    modal.querySelector("[data-profile-email]").value = "";
    modal.querySelectorAll("input[type='password']").forEach(function (input) { input.value = ""; });
    modal.classList.add("open");
    document.body.classList.add("cashier-profile-modal-open");
    setProfileSettingsBusy(modal, true, "Loading...");
    setProfileSettingsMessage(modal, "Loading profile...", false);
    let profileLoaded = false;
    try {
      const result = await loadAuthenticatedProfile();
      const currentUser = result.user || {};
      writeUser(Object.assign({}, readUser(), currentUser));
      modal.querySelector("[data-profile-name]").value = firstText(currentUser.fullName, currentUser.full_name);
      modal.querySelector("[data-profile-email]").value = firstText(currentUser.email);
      setProfileSettingsMessage(modal, "", false);
      profileLoaded = true;
      window.setTimeout(function () { modal.querySelector("[data-profile-name]").focus(); }, 0);
    } catch (error) {
      setProfileSettingsMessage(modal, error.message || "Unable to load profile.", true);
    } finally {
      setProfileSettingsBusy(modal, false, "Save Changes");
      if (!profileLoaded) {
        modal.querySelectorAll("input, [data-profile-save]").forEach(function (element) {
          element.disabled = true;
        });
        modal.querySelector("[data-profile-save-label]").textContent = "Unavailable";
      }
    }
  }

  function closeProfileSettingsModal() {
    const modal = document.querySelector("[data-cashier-profile-modal]");
    if (modal) modal.classList.remove("open");
    document.body.classList.remove("cashier-profile-modal-open");
  }

  async function saveProfileSettings(event) {
    event.preventDefault();
    const modal = event.currentTarget.closest("[data-cashier-profile-modal]");
    const user = readUser();
    const fullName = modal.querySelector("[data-profile-name]").value.trim();
    const email = modal.querySelector("[data-profile-email]").value.trim();
    const currentPassword = modal.querySelector("[data-profile-current-password]").value;
    const newPassword = modal.querySelector("[data-profile-new-password]").value;
    const confirmPassword = modal.querySelector("[data-profile-confirm-password]").value;
    const passwordRequested = Boolean(newPassword || confirmPassword);

    if (!fullName) return setProfileSettingsMessage(modal, "Full name is required.", true);
    if (!email || !email.includes("@")) return setProfileSettingsMessage(modal, "Enter a valid email address.", true);
    if (passwordRequested && (!currentPassword || !newPassword || !confirmPassword)) {
      return setProfileSettingsMessage(modal, "Complete all password fields or leave all three blank.", true);
    }
    if (passwordRequested && newPassword.length < 8) {
      return setProfileSettingsMessage(modal, "New password must be at least 8 characters.", true);
    }
    if (passwordRequested && newPassword !== confirmPassword) {
      return setProfileSettingsMessage(modal, "New password and confirmation do not match.", true);
    }

    if (modal.dataset.profileSubmitting === "true") return;
    modal.dataset.profileSubmitting = "true";
    setProfileSettingsBusy(modal, true, "Saving...");
    setProfileSettingsMessage(modal, "Saving changes...", false);
    try {
      const result = await profileRequest("PUT", {
          fullName,
          username: firstText(user.username, user.email),
          email,
          phone: firstText(user.phone, user.contactNumber, user.contact_number),
          currentPassword,
          newPassword,
          confirmPassword
      });
      writeUser(Object.assign({}, user, result.user || {}, {
        fullName,
        full_name: fullName,
        name: fullName,
        email
      }));
      refreshProfileUi(result.user || { fullName, full_name: fullName, email });
      closeProfileSettingsModal();
      showCashierProfileToast(result.passwordChanged || result.password_changed
        ? "Password updated successfully."
        : "Profile updated successfully.");
    } catch (error) {
      setProfileSettingsMessage(modal, error.message || "Unable to save profile settings.", true);
    } finally {
      delete modal.dataset.profileSubmitting;
      setProfileSettingsBusy(modal, false, "Save Changes");
    }
  }

  async function profileRequest(method, payload) {
    const token = localStorage.getItem("sakamotoAuthToken") || sessionStorage.getItem("sakamotoAuthToken") || "";
    const response = await fetch(apiBase + "/api/shared/profile", {
      method,
      headers: Object.assign(
        { Authorization: "Bearer " + token },
        payload ? { "Content-Type": "application/json" } : {}
      ),
      body: payload ? JSON.stringify(payload) : undefined
    });
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      const error = new Error(result.message || (method === "GET" ? "Unable to load profile." : "Unable to save profile settings."));
      error.status = response.status;
      throw error;
    }
    return result;
  }

  async function loadAuthenticatedProfile() {
    try {
      return await profileRequest("GET");
    } catch (profileError) {
      const token = localStorage.getItem("sakamotoAuthToken") || sessionStorage.getItem("sakamotoAuthToken") || "";
      const response = await fetch(apiBase + "/api/auth/session-status", {
        method: "GET",
        headers: token ? { Authorization: "Bearer " + token } : {},
        cache: "no-store"
      });
      const result = await response.json().catch(function () { return {}; });
      if (!response.ok || !result.authenticated || !result.user) {
        throw new Error(result.message || profileError.message || "Unable to load profile.");
      }
      return { user: result.user };
    }
  }

  function setProfileSettingsBusy(modal, busy, label) {
    modal.querySelectorAll("input, button").forEach(function (element) {
      if (!element.matches("[data-profile-close]")) element.disabled = Boolean(busy);
    });
    const saveButton = modal.querySelector("[data-profile-save]");
    const labelNode = modal.querySelector("[data-profile-save-label]");
    saveButton.classList.toggle("loading", Boolean(busy));
    labelNode.textContent = label;
  }

  function refreshProfileUi(user) {
    refreshAccountMenus();
    const name = firstText(user.fullName, user.full_name, user.name);
    const email = firstText(user.email);
    document.querySelectorAll("[data-profile-display-name], [data-user-name], [data-current-user-name]").forEach(function (node) {
      node.textContent = name;
    });
    document.querySelectorAll("[data-profile-email], [data-user-email], [data-current-user-email]").forEach(function (node) {
      if (!node.matches("input")) node.textContent = email;
    });
  }

  function showCashierProfileToast(message) {
    let toast = document.querySelector("[data-cashier-profile-toast]");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "cashier-profile-toast";
      toast.setAttribute("data-cashier-profile-toast", "");
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(showCashierProfileToast.timer);
    showCashierProfileToast.timer = window.setTimeout(function () {
      toast.classList.remove("show");
    }, 3200);
  }

  function setProfileSettingsMessage(modal, message, isError) {
    const node = modal.querySelector("[data-profile-message]");
    node.textContent = message;
    node.hidden = !message;
    node.classList.toggle("error", Boolean(isError));
  }

  function toggleAccountMenu(accountMount) {
    const menu = accountMount.querySelector("[data-account-menu]");
    if (menu.hidden) openAccountMenu(accountMount, false);
    else closeAccountMenu(accountMount, false);
  }

  function openAccountMenu(accountMount, focusFirst) {
    closeAllAccountMenus(false);
    const trigger = accountMount.querySelector("[data-account-menu-trigger]");
    const menu = accountMount.querySelector("[data-account-menu]");
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    if (focusFirst) {
      const first = Array.from(menu.querySelectorAll("[role='menuitem']")).find(function (item) {
        return !item.hidden;
      });
      if (first) first.focus();
    }
  }

  function closeAccountMenu(accountMount, restoreFocus) {
    const trigger = accountMount.querySelector("[data-account-menu-trigger]");
    const menu = accountMount.querySelector("[data-account-menu]");
    if (!trigger || !menu || menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus();
  }

  function closeAllAccountMenus(restoreFocus) {
    document.querySelectorAll("[data-cashier-account-menu]").forEach(function (accountMount) {
      closeAccountMenu(accountMount, restoreFocus);
    });
  }

  function handleAccountMenuKeydown(event, accountMount) {
    const menuItems = Array.from(accountMount.querySelectorAll("[role='menuitem']")).filter(function (item) {
      return !item.hidden;
    });
    if (!menuItems.length) return;
    const currentIndex = menuItems.indexOf(document.activeElement);
    let nextIndex = currentIndex;

    if (event.key === "ArrowDown") nextIndex = currentIndex < menuItems.length - 1 ? currentIndex + 1 : 0;
    else if (event.key === "ArrowUp") nextIndex = currentIndex > 0 ? currentIndex - 1 : menuItems.length - 1;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = menuItems.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      closeAccountMenu(accountMount, true);
      return;
    } else {
      return;
    }

    event.preventDefault();
    menuItems[nextIndex].focus();
  }

  function confirmAndLogout(event) {
    closeAllAccountMenus(false);
    logoutTrigger = event && event.currentTarget || null;
    const modal = logoutConfirmationModal();
    if (modal.dataset.logoutSubmitting === "true") return;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("cashier-profile-modal-open");
    modal.querySelector("[data-logout-confirm]").focus();
  }

  function logoutConfirmationModal() {
    let modal = document.querySelector("[data-cashier-logout-modal]");
    if (modal) return modal;

    modal = document.createElement("section");
    modal.className = "cashier-profile-modal";
    modal.setAttribute("data-cashier-logout-modal", "");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-hidden", "true");
    modal.setAttribute("aria-labelledby", "cashier-logout-title");
    modal.innerHTML = [
      '<div class="cashier-profile-backdrop" data-logout-cancel></div>',
      '<section class="cashier-profile-card logout-confirm-card">',
      '  <header class="cashier-profile-header">',
      '    <div><h2 id="cashier-logout-title">Confirm Logout</h2><p>Are you sure you want to log out of the current POS session?</p></div>',
      '  </header>',
      '  <div class="cashier-profile-actions">',
      '    <button class="secondary-button" type="button" data-logout-cancel>Cancel</button>',
      '    <button class="primary-button" type="button" data-logout-confirm>Log Out</button>',
      '  </div>',
      '</section>'
    ].join("");
    document.body.appendChild(modal);

    modal.querySelectorAll("[data-logout-cancel]").forEach(function (button) {
      button.addEventListener("click", closeLogoutConfirmation);
    });
    modal.querySelector("[data-logout-confirm]").addEventListener("click", logoutCurrentSession);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && modal.classList.contains("open") && modal.dataset.logoutSubmitting !== "true") {
        event.preventDefault();
        closeLogoutConfirmation();
      }
    });
    return modal;
  }

  function closeLogoutConfirmation() {
    const modal = document.querySelector("[data-cashier-logout-modal]");
    if (!modal || modal.dataset.logoutSubmitting === "true") return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("cashier-profile-modal-open");
    if (logoutTrigger && logoutTrigger.isConnected) logoutTrigger.focus();
    else {
      const sidebarLogout = document.querySelector("[data-cashier-logout]");
      if (sidebarLogout) sidebarLogout.focus();
    }
    logoutTrigger = null;
  }

  async function logoutCurrentSession(event) {
    const modal = event.currentTarget.closest("[data-cashier-logout-modal]");
    if (!modal || modal.dataset.logoutSubmitting === "true") return;
    modal.dataset.logoutSubmitting = "true";
    const confirmButton = modal.querySelector("[data-logout-confirm]");
    const cancelButton = modal.querySelector("[data-logout-cancel]:not(.cashier-profile-backdrop)");
    confirmButton.disabled = true;
    confirmButton.textContent = "Logging Out...";
    if (cancelButton) cancelButton.disabled = true;
    try {
      const token = localStorage.getItem("sakamotoAuthToken") || sessionStorage.getItem("sakamotoAuthToken");
      await fetch(apiBase + "/api/auth/logout", {
        method: "POST",
        headers: token ? { Authorization: "Bearer " + token } : {},
        keepalive: true
      }).catch(function () {});
      localStorage.removeItem("sakamotoAuthToken");
      localStorage.removeItem("sakamotoUser");
      localStorage.removeItem("sakamotoOfflineCashierContext");
      sessionStorage.removeItem("sakamotoAuthToken");
      sessionStorage.removeItem("sakamotoUser");
    } catch (error) {}
    window.location.replace(appPath("/views/auth/login.html"));
  }

  function appPath(path) {
    const match = String(window.location.pathname || "").match(/^(\/CAPSTONE)(?:\/|$)/i);
    return match ? match[1] + path : path;
  }

  function firstText() {
    for (const value of arguments) {
      const text = String(value || "").trim();
      if (text) return text;
    }
    return "";
  }

  function firstArrayValue(value) {
    return Array.isArray(value) && value.length ? value[0] : "";
  }

  function writeUser(user) {
    if (!user) return;
    try {
      const value = JSON.stringify(user || {});
      if (window.localStorage.getItem("sakamotoUser")) window.localStorage.setItem("sakamotoUser", value);
      if (window.sessionStorage.getItem("sakamotoUser")) window.sessionStorage.setItem("sakamotoUser", value);
    } catch (error) {}
  }

  function assignedBranches(user) {
    const branches = user.assignedBranches || user.assigned_branches || [];
    if (Array.isArray(branches) && branches.length) {
      return branches.map(function (branch) {
        return { id: Number(branch.id), name: branch.name || ("Branch " + branch.id) };
      }).filter(function (branch) {
        return Number.isInteger(branch.id) && branch.id > 0;
      });
    }
    const ids = user.storeIds || user.store_ids || user.accessibleBranches || user.accessible_branches || [];
    const names = user.storeNames || user.store_names || user.accessibleBranchNames || user.accessible_branch_names || [];
    return (Array.isArray(ids) ? ids : []).map(function (id, index) {
      return { id: Number(id), name: Array.isArray(names) && names[index] ? names[index] : "Branch " + id };
    }).filter(function (branch) {
      return Number.isInteger(branch.id) && branch.id > 0;
    });
  }

  function mergeBranchAccess(user, result) {
    const currentUser = Object.assign({}, user || {});
    const branches = Array.isArray(result.branches) ? result.branches : [];
    if (branches.length) {
      currentUser.assignedBranches = branches.map(function (branch) {
        return { id: branch.id, name: branch.name || ("Branch " + branch.id) };
      });
      currentUser.storeIds = branches.map(function (branch) { return branch.id; });
      currentUser.storeNames = branches.map(function (branch) { return branch.name || ("Branch " + branch.id); });
      currentUser.accessibleBranches = currentUser.storeIds;
      currentUser.accessibleBranchNames = currentUser.storeNames;
    }
    const activeBranch = result.activeBranch || result.active_branch || null;
    if (activeBranch && activeBranch.id) {
      currentUser.activeBranchId = activeBranch.id;
      currentUser.branchId = activeBranch.id;
      currentUser.storeId = activeBranch.id;
    }
    if (activeBranch && activeBranch.name) {
      currentUser.activeBranchName = activeBranch.name;
      currentUser.branchName = activeBranch.name;
      currentUser.storeName = activeBranch.name;
    }
    return currentUser;
  }

  function formatBranchLabel(value) {
    const label = String(value || "").trim();
    if (!label) return "Assigned Branch";
    return /^\d+$/.test(label) ? "Branch " + label : label;
  }

  function formatUserRole(value) {
    const role = String(value || "").trim().toLowerCase();
    if (role === "owner" || role === "admin" || role === "administrator") return "Admin";
    if (role === "manager") return "Manager";
    if (role === "cashier") return "Cashier";
    return role ? role.charAt(0).toUpperCase() + role.slice(1) : "Cashier";
  }

  function mountFloatingAiChatbot() {
    if (!document.querySelector(".cashier-shell")) return;
    const initialize = function () {
      if (!window.SakamotoFloatingAiChatbot) return;
      window.SakamotoFloatingAiChatbot.init({
        role: "cashier",
        prefix: "cashier"
      });
    };

    if (!document.getElementById("sakamoto-floating-ai-chatbot-styles")) {
      const stylesheet = document.createElement("link");
      stylesheet.id = "sakamoto-floating-ai-chatbot-styles";
      stylesheet.rel = "stylesheet";
      stylesheet.href = apiBase + "/assets/css/floating-ai-chatbot.css?v=floating-ai-chatbot-21";
      document.head.appendChild(stylesheet);
    }

    if (window.SakamotoFloatingAiChatbot) {
      initialize();
      return;
    }

    const existingScript = document.getElementById("sakamoto-floating-ai-chatbot-script");
    if (existingScript) {
      existingScript.addEventListener("load", initialize, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = "sakamoto-floating-ai-chatbot-script";
    script.src = apiBase + "/assets/js/floating-ai-chatbot.js?v=floating-ai-chatbot-29&owner-ai-stream-20261129-1&owner-chat-context-20261129-5";
    script.onload = initialize;
    document.head.appendChild(script);
  }

  function labelResponsiveTables(root) {
    (root || document).querySelectorAll("table").forEach(function (table) {
      const headers = Array.from(table.querySelectorAll("thead th")).map(function (header) {
        return header.textContent.trim();
      });
      if (!headers.length) return;
      table.querySelectorAll("tbody tr").forEach(function (row) {
        Array.from(row.children).forEach(function (cell, index) {
          if (cell.tagName.toLowerCase() !== "td" || cell.hasAttribute("data-label")) return;
          cell.setAttribute("data-label", headers[index] || "");
        });
      });
    });
  }

})();
